//! 动作库管理 —— 桌面端 **核心那一层**（零 Tauri 依赖）。
//!
//! 契约：**mirage 侧「动作库管理接口」那一刀**（mirage 仓
//! `docs/2026-12-19-motion-library.md` §2）—— 那一族接口**长在 mirage 实例上**
//! （桌面端走 rlib 直用 ⇒ ⇒ **不是**一个独立的 `MotionLibrary` 类型）：
//!
//! | mirage 接口 | 干什么 |
//! |---|---|
//! | `motion_library_open(Option<&Path>) -> Result<(), MotionStoreError>` | 打开库（`None` ＝ 默认根） |
//! | `motion_library_root() -> &Path` | 库根目录 |
//! | `motion_library_list() -> Vec<MotionEntry>` | 清单（内置在前、用户在后） |
//! | `motion_library_register(&Path) -> Result<MotionEntry, MotionStoreError>` | 导入（**拷进库根，源文件不动**） |
//! | `motion_library_delete(&str) -> Result<(), MotionStoreError>` | 删除（只对用户条目） |
//! | `motion_library_rename(&str, &str) -> Result<(), MotionStoreError>` | 改名（只对用户条目） |
//!
//! ⚠️ **能力在 mirage 侧** —— 库根目录、清单、导入、删除、改名**全在 mirage**
//!    ⇒ ⇒ 桌面端**不许**自己管目录、自己解 `.mirage-motion`、自己算校验
//!    ⇒ ⇒ 这一层只做三件事：**收命令**、**把重活儿扔到阻塞线程池**、**回结果**。
//!
//! ⚠️ **错误分型透出** —— mirage 那一族错误有三个变体
//!    （`NotInstalled`／`OutOfScope`／`Failed`）⇒ ⇒ 这一层**照着分型透出去**
//!    ⇒ ⇒ 界面能分别处理「本来就没有」（安静跳过）／「越界」（安全事件）／
//!    「真失败」（原因原文）⇒ ⇒ **不许合成一句「导入失败」**。
//!
//! ⚠️ **这一层零 Tauri 依赖** —— 与 `mirage_avatar_core.rs` 同一个道理
//!    ⇒ ⇒ 探针 crate 能直接 include **这一份**（验的是桌面端真正用的代码）。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use mirage_core::motion_store::{MotionEntry, MotionOrigin, MotionStoreError};
use mirage_embed::Mirage;
use serde::Serialize;

/// 失败分型 —— **mirage 那一族错误照原样透出**（界面按它分派，不自己猜）。
///
/// ⚠️ **为什么分四族而不是一句「操作失败」** ——
///    「那条没装」（安静跳过）／「越界」（安全事件）／「真失败」（原因原文）／
///    「桌面端这一格自己不行」（接口起不来／暂存写不下去）
///    ⇒ ⇒ 这四件事**处置完全不同** ⇒ ⇒ 合成一句 ⇒ ⇒ 用户只看到一句废话。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MotionLibraryErrorKind {
    /// 「那条没装」—— 库里没有它，或文件已经不在位。
    ///
    /// ⚠️ **这不是失败** —— 它是「本来就没有」⇒ ⇒ 宿主可以**安静地跳过**。
    NotInstalled,
    /// 「那个路径不在动作库里」—— 越界。
    ///
    /// ⚠️ **这是安全事件** —— 「宿主给一个 id 就能删任意文件」那类洞的封口
    ///    ⇒ ⇒ 界面要说清「那个路径不在动作库里」。
    OutOfScope,
    /// 真失败（文件太大／格式不合法／磁盘写坏了／显示名是空的……）。
    ///
    /// ⚠️ **原因原文透给用户** —— mirage 说了哪一处不对，就显示哪一处。
    Failed,
    /// **桌面端这一格自己的失败**（动作库接口起不来／暂存文件写不下去）。
    Unavailable,
}

impl MotionLibraryErrorKind {
    /// 这一族的**词形**（前端那一把尺也认它）。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NotInstalled => "not_installed",
            Self::OutOfScope => "out_of_scope",
            Self::Failed => "failed",
            Self::Unavailable => "unavailable",
        }
    }
}

/// 一次失败 —— **分型 ＋ 真实原因**（mirage 侧的原话，一字不改）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionLibraryError {
    /// 失败分型（界面按它分派）。
    pub kind: MotionLibraryErrorKind,
    /// **真实原因** —— mirage 侧的原话，一字不改地透给界面。
    pub message: String,
}

impl MotionLibraryError {
    /// 造一个「桌面端这一格自己不行」的失败。
    pub fn unavailable(message: impl Into<String>) -> Self {
        Self {
            kind: MotionLibraryErrorKind::Unavailable,
            message: message.into(),
        }
    }

    /// **把 mirage 那一族错误照原样分型透出**（不许合成一句）。
    pub fn from_store(e: MotionStoreError) -> Self {
        let kind = match &e {
            MotionStoreError::NotInstalled(_) => MotionLibraryErrorKind::NotInstalled,
            MotionStoreError::OutOfScope(_) => MotionLibraryErrorKind::OutOfScope,
            MotionStoreError::Failed(_) => MotionLibraryErrorKind::Failed,
        };
        Self {
            kind,
            // ⚠️ **原文透出** —— mirage 说了哪一处不对，就显示哪一处。
            message: e.reason().to_string(),
        }
    }
}

impl std::fmt::Display for MotionLibraryError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}：{}", self.kind.as_str(), self.message)
    }
}

/// 库里的一条动作 —— 与 mirage 侧 `MotionEntry` **逐字段对应**。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionLibraryEntryDto {
    /// 稳定身份（内置与用户**同域唯一** ⇒ ⇒ 播放就按它）。
    pub id: String,
    /// 显示名（**原样**，可以是中文；用户条目可改）。
    pub display_name: String,
    /// 来源：`builtin`（内置）／`user`（用户库）。
    pub origin: String,
    /// 库里的文件名（**内置那七条没有文件** ⇒ ⇒ 空串）。
    pub file_name: String,
    /// 文件的完整路径（内置条目是空路径）。
    pub path: String,
    /// 字节数（内置那条是**资产字节数**）。
    pub size_bytes: u64,
    /// 时长（毫秒）。
    pub duration_ms: u32,
    /// 名义帧率。
    pub fps: u32,
    /// 覆盖了几根骨。
    pub bone_count: u32,
    /// 几个关键帧。
    pub key_count: u32,
    /// 语义标签。
    pub tags: Vec<String>,
    /// 文件**此刻**在不在位（有人在库外把它删了 ⇒ ⇒ 这一条是「未安装」）。
    pub installed: bool,
}

/// 库根目录 —— **mirage 说了算**（客户端不拼路径）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionLibraryRootDto {
    pub root: String,
}

/// 清单 —— **外加两处「真话」**（不许静默缺一块）。
///
/// ⚠️ **为什么带这两个原因** ——
///    · `builtin_error`：内置那七条**读不出来**时，mirage 只把原因存着
///      ⇒ ⇒ 不报出来 ⇒ ⇒ 界面看着像「库里只有用户那几条」
///      ⇒ ⇒ **静默缺失长得像成功** ⇒ ⇒ 这一格必须报出来。
///    · `load_error`：索引读不出来时 mirage **不动它**（不许拿空账覆盖用户的东西）
///      ⇒ ⇒ 同样必须报出来。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionLibraryListDto {
    /// 全部条目（**内置在前、用户在后** —— 顺序由 mirage 定）。
    pub entries: Vec<MotionLibraryEntryDto>,
    /// 内置库读不出来时的原因（没有就是没事）。
    pub builtin_error: Option<String>,
    /// 索引读不出来时的原因（没有就是没事）。
    pub load_error: Option<String>,
    /// 生效的库根目录。
    pub root: String,
}

/// mirage 的一条 → 界面的一条。
fn to_dto(entry: &MotionEntry) -> MotionLibraryEntryDto {
    MotionLibraryEntryDto {
        id: entry.id.clone(),
        display_name: entry.display_name.clone(),
        // ⚠️ **来源用 mirage 的码位**（0 ＝ 内置／1 ＝ 用户库）
        //    ⇒ ⇒ 桌面端不自己猜「哪条是内置的」。
        origin: match entry.origin {
            MotionOrigin::Builtin => "builtin",
            MotionOrigin::User => "user",
        }
        .to_string(),
        file_name: entry.file_name.clone(),
        path: entry.path.to_string_lossy().to_string(),
        size_bytes: entry.size_bytes,
        duration_ms: entry.duration_ms,
        fps: entry.fps,
        bone_count: entry.bone_count,
        key_count: entry.key_count,
        tags: entry.tags.clone(),
        installed: entry.installed,
    }
}

/// 动作库宿主 —— **进程里那一份 mirage**（占位渲染器 ⇒ ⇒ **零 GPU 代价**）。
///
/// ⚠️ **为什么另起一个 mirage 实例** —— 动作库那一族全是**文件与账**的事
///    （列／导入／删／改名）⇒ ⇒ **不需要 GPU** ⇒ ⇒ 数字人起不来的时候
///    （模型没找到／GPU 不行）动作库那一页**照常能用**
///    ⇒ ⇒ 这一份用 `Mirage::new`（占位渲染器）建。
///    ⚠️ **预览走的是另一份**（数字人那个真渲染器）—— 它播之前会**重开一次库**
///    ⇒ ⇒ 刚导入的那条此刻才在账上（见 `mirage_avatar_core.rs`）。
fn library() -> Result<&'static Arc<Mutex<Mirage>>, MotionLibraryError> {
    static LIB: OnceLock<Result<Arc<Mutex<Mirage>>, String>> = OnceLock::new();
    match LIB.get_or_init(|| {
        Mirage::new(16, 16, 16_000)
            .map(|m| Arc::new(Mutex::new(m)))
            .map_err(|e| e.to_string())
    }) {
        Ok(m) => Ok(m),
        Err(why) => Err(MotionLibraryError::unavailable(format!(
            "动作库接口起不来：{why}"
        ))),
    }
}

/// **动手前先重开一次库** —— 库是**磁盘上的账**。
///
/// ⚠️ **为什么每次都重开** —— 别的进程／上一次会话都可能改过它
///    ⇒ ⇒ 拿着构造那一刻的快照去写 ⇒ ⇒ 会覆盖用户的东西
///    ⇒ ⇒ 每次动手前先重读一遍索引（`motion_library_open(None)` ＝ 默认根）。
///
/// ⚠️ **为什么是 `None`** —— 库根**由 mirage 决定**（环境变量 → LOCALAPPDATA
///    → HOME → 临时目录）⇒ ⇒ 桌面端**不许**自己拼路径 ⇒ ⇒ 这里只传 `None`。
fn with_library<T>(
    f: impl FnOnce(&mut Mirage) -> Result<T, MotionLibraryError>,
) -> Result<T, MotionLibraryError> {
    let m = library()?;
    let mut guard = m.lock().unwrap_or_else(|e| e.into_inner());
    let mirage = &mut *guard;
    mirage
        .motion_library_open(None)
        .map_err(MotionLibraryError::from_store)?;
    f(mirage)
}

/// **库根目录** —— mirage 说了算（客户端不拼路径）。
pub fn root() -> Result<MotionLibraryRootDto, MotionLibraryError> {
    with_library(|mirage| {
        Ok(MotionLibraryRootDto {
            root: mirage.motion_library_root().to_string_lossy().to_string(),
        })
    })
}

/// **清单** —— 内置在前、用户在后（顺序由 mirage 定）。
pub fn list() -> Result<MotionLibraryListDto, MotionLibraryError> {
    with_library(|mirage| {
        let entries: Vec<MotionLibraryEntryDto> =
            mirage.motion_library_list().iter().map(to_dto).collect();
        let store = mirage.motion_store();
        Ok(MotionLibraryListDto {
            entries,
            builtin_error: store.builtin_error().map(str::to_string),
            load_error: store.load_error().map(str::to_string),
            root: mirage.motion_library_root().to_string_lossy().to_string(),
        })
    })
}

/// **导入一个动作文件** —— 校验、复制、登记**全在 mirage**。
///
/// ⚠️ **失败时给的是 mirage 的原话**（不是「导入失败」四个字）。
pub fn register(source: &Path) -> Result<MotionLibraryEntryDto, MotionLibraryError> {
    with_library(|mirage| {
        let entry = mirage
            .motion_library_register(source)
            .map_err(MotionLibraryError::from_store)?;
        Ok(to_dto(&entry))
    })
}

/// **删掉一条** —— 内置那七条由 mirage 拒（界面照它的话显示）。
pub fn delete(id: &str) -> Result<(), MotionLibraryError> {
    with_library(|mirage| {
        mirage
            .motion_library_delete(id)
            .map_err(MotionLibraryError::from_store)
    })
}

/// **改显示名** —— 改的是**名字**，不是 id（id 是身份，不许改）。
pub fn rename(id: &str, display_name: &str) -> Result<(), MotionLibraryError> {
    with_library(|mirage| {
        mirage
            .motion_library_rename(id, display_name)
            .map_err(MotionLibraryError::from_store)
    })
}

/// **暂存那一份字节** —— 前端（webview）拿不到文件的**真实路径**
///    （Tauri v2 的 `input[type=file]` 不给路径）⇒ ⇒ 客户端只做一件事：
///    **把字节原样落成一个临时文件**，再把**那个路径**交给 mirage 的 register。
///
/// ⚠️ **客户端不碰格式** —— 不解魔数、不解轨、不算摘要、不看扩展名
///    ⇒ ⇒ 「这是不是一个合法的 `.mirage-motion`」**由 mirage 判**
///    ⇒ ⇒ 判不过时界面显示的是 **mirage 的原话**。
pub fn stage_import(file_name: &str, bytes: &[u8]) -> Result<PathBuf, MotionLibraryError> {
    // ⚠️ **只取文件名那一段** —— 前端给的是文件名，不许它决定写到哪。
    let base = Path::new(file_name)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "import.mirage-motion".to_string());
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("shadow-motion-import-{}-{stamp}", std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| {
        MotionLibraryError::unavailable(format!("暂存目录建不起来：{e}"))
    })?;
    let path = dir.join(base);
    std::fs::write(&path, bytes)
        .map_err(|e| MotionLibraryError::unavailable(format!("暂存文件写不下去：{e}")))?;
    Ok(path)
}

/// 清掉暂存 —— **只清客户端自己那一份**。
///
/// ⚠️ **库里的那一份是 mirage 复制的** ⇒ ⇒ 删暂存不动库、也不动源文件
///    ⇒ ⇒ 若 mirage 侧改成「原地登记」（不复制），这一行要删（交付文档已记）。
pub fn drop_staged(path: &Path) {
    if let Some(dir) = path.parent() {
        let _ = std::fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_error_families_are_not_collapsed() {
        // ⚠️ **三族不许合成一句** —— 处置完全不同。
        let not_installed = MotionLibraryError::from_store(MotionStoreError::NotInstalled(
            "动作库里没有 u_x".into(),
        ));
        let out_of_scope = MotionLibraryError::from_store(MotionStoreError::OutOfScope(
            "x.mirage-motion 不在动作库目录里面".into(),
        ));
        let failed = MotionLibraryError::from_store(MotionStoreError::Failed(
            "x.mirage-motion 不是合法的 .mirage-motion".into(),
        ));
        assert_eq!(not_installed.kind, MotionLibraryErrorKind::NotInstalled);
        assert_eq!(out_of_scope.kind, MotionLibraryErrorKind::OutOfScope);
        assert_eq!(failed.kind, MotionLibraryErrorKind::Failed);
        // ⚠️ **原因原文一字不改地透出去**。
        assert_eq!(not_installed.message, "动作库里没有 u_x");
        assert!(out_of_scope.message.contains("不在动作库目录里面"));
        assert_eq!(not_installed.kind.as_str(), "not_installed");
    }

    #[test]
    fn the_client_error_is_its_own_family() {
        let e = MotionLibraryError::unavailable("暂存文件写不下去：磁盘满了");
        assert_eq!(e.kind, MotionLibraryErrorKind::Unavailable);
        assert!(e.message.contains("磁盘满了"));
    }

    #[test]
    fn the_staged_file_is_written_verbatim() {
        // ⚠️ **字节原样落盘** —— 客户端不解、不改、不算校验。
        let bytes: Vec<u8> = vec![0, 1, 2, 250, 251, 252];
        let path = stage_import("x.mirage-motion", &bytes).expect("暂存要写得下去");
        let read = std::fs::read(&path).expect("暂存要读得回来");
        assert_eq!(read, bytes, "暂存的那一份必须与送进来的一模一样");
        drop_staged(&path);
        assert!(!path.exists(), "暂存用完要清掉");
    }

    #[test]
    fn the_staged_file_name_cannot_escape_its_directory() {
        // ⚠️ **前端给的文件名不许决定写到哪** —— 只取最后一段。
        let path = stage_import("../../evil.mirage-motion", b"x").expect("暂存要写得下去");
        let name = path.file_name().expect("要有文件名");
        assert_eq!(name, "evil.mirage-motion");
        assert_eq!(
            path.parent().and_then(|p| p.parent()),
            Some(std::env::temp_dir().as_path()),
            "暂存必须落在临时目录里"
        );
        drop_staged(&path);
    }
}
