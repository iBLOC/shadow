//! **桌面端的数据根** —— release 档用户数据的唯一落点。
//!
//! ## 为什么有这个模块（2026-12-13）
//!
//! 用户逐字：「**后续打包的 release 版本不会删除用户的数据就可以了**」
//! —— 于是定下**硬规则**：
//!
//! > **用户数据不得落在安装目录。**
//!
//! 理由是结构性的：**升级时安装目录会被整体替换** ⇒ ⇒ 落在那儿的东西
//! ＝ 升级即丢。而 2026-12-12 之前的桌面端**恰好**把日志写在
//! `<exe 同目录>/logs`（实测：`%LOCALAPPDATA%\Shadow Desktop\logs\`，
//! 3 MB）⇒ ⇒ 那一格**已经**踩在规则上了。
//!
//! ## 两条档
//!
//! | 档 | 数据根 | 什么时候 |
//! |---|---|---|
//! | **release（默认）** | `%APPDATA%\shadow`（用户级） | 永远 |
//! | **便携（显式）** | `<exe 同目录>/data` | **安装目录里有 `PORTABLE_MARKER` 标记文件** |
//!
//! ⚠️ **exe 同目录只留给显式便携模式** —— 它不是「默认值」，是「用户明确
//! 要求的形状」（U 盘随身带 ⇒ 数据跟着走 ⇒ 那时数据在 exe 同目录才是对的）。
//!
//! ## 「老位置优先」—— 换根 ≠ 搬数据
//!
//! ⚠️ 本模块**只改「读哪个文件」，不搬任何东西**：
//!
//! * `identity/`、`secrets.db`、`admin.key` —— **绝不探老位置、绝不搬**
//!   （两份 identity 的 sha256 不同 ⇒ 搬错 ＝ **换账号**）。
//! * `providers.json`、`flows/`、`model-defaults.json`、`lance/`
//!   —— 老位置**有就用老的**（读老位置 ＝ 零风险：文件还在原地）；
//!   新根里没有才落新根。
//!
//! ## 迁移入口
//!
//! `migrate_to_data_root`：**复制 → 校验 → 切换 → 旧目录保留**
//! （用户 2026-12-12 定的形状）。设置页接它（前端不在本刀的文件归属内，
//! ⇒ ⇒ 这里留好命令与文档，界面那一格是另一刀）。

use std::path::{Path, PathBuf};

/// **便携模式的标记文件名** —— 放在**安装目录**（exe 同目录）。
///
/// ⚠️ 必须是**空文件**：它只是一个「用户明确要便携」的开关。
pub const PORTABLE_MARKER: &str = "shadow-portable.marker";

/// **用户级数据根** —— `%APPDATA%\shadow`（Windows）／`~/.config/shadow`（其它）。
///
/// ⚠️ 这**就是**今天桌面端一半数据已经在的地方（`admin.key` / `config.json` /
/// `control-plane.db` / `secrets.db` / `lance/`）⇒ ⇒ 定它当 release 数据根
/// ⇒ ⇒ **老用户那批数据一个字节都不用动**。
pub fn user_data_dir() -> PathBuf {
    dirs::config_dir()
        .map(|d| d.join("shadow"))
        .unwrap_or_else(|| std::env::temp_dir().join("shadow"))
}

/// exe 所在目录（安装目录）。
pub fn exe_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
}

/// **便携模式被显式请求了吗** —— 安装目录里有标记文件才算。
pub fn portable_requested() -> bool {
    exe_dir()
        .map(|d| d.join(PORTABLE_MARKER).exists())
        .unwrap_or(false)
}

/// **数据根** —— release 档＝用户级目录；便携档＝exe 同目录的 `data/`。
///
/// ⚠️ **迁移后的「切换」也在这条链上**（`data-root.json`）：设置页点完
/// 「迁移」⇒ ⇒ 这里记下新根 ⇒ ⇒ 下次启动就用它。
pub fn root() -> PathBuf {
    if let Some(p) = explicit_root() {
        return p;
    }
    if portable_requested() {
        if let Some(d) = exe_dir() {
            return d.join("data");
        }
    }
    user_data_dir()
}

/// **「切换」记录** —— `<user_data_dir>/data-root.json` 里写着 `{"root": "..."}`。
fn explicit_root() -> Option<PathBuf> {
    let path = user_data_dir().join("data-root.json");
    let text = std::fs::read_to_string(path).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    let s = v.get("root")?.as_str()?.trim();
    if s.is_empty() {
        return None;
    }
    let p = PathBuf::from(s);
    if p.is_absolute() {
        Some(p)
    } else {
        None
    }
}

/// **老位置（用户级）** —— 2026-12-13 之前桌面端与大脑用过的那些目录。
///
/// ⚠️ 这一族**全是用户级**（不在安装目录里）⇒ ⇒ 指过去是零风险的。
pub fn legacy_user_roots() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Some(h) = dirs::home_dir() {
        // 大脑那一族：providers.json / identity / flows / logs / model-defaults
        v.push(h.join(".local").join("share").join("shadow"));
        // 桌面端那一族：providers.json（旧本地注册表）/ results
        v.push(h.join(".shadow"));
    }
    v
}

/// **老位置优先**：新根里没有、老位置有 ⇒ 用老位置（**只改读哪个文件，不搬**）。
pub fn resolve_existing(preferred: &Path, rel: &str) -> PathBuf {
    if preferred.exists() {
        return preferred.to_path_buf();
    }
    for legacy in legacy_user_roots() {
        let cand = legacy.join(rel);
        if cand.exists() {
            return cand;
        }
    }
    preferred.to_path_buf()
}

/// **老布局：exe 同目录**（便携时代的 `<exe>/lance`、`<exe>/logs`）。
///
/// ⚠️ **那一族在安装目录里** ⇒ ⇒ 升级会被替换 ⇒ ⇒ 只在「那份真的存在」时
/// 指过去（免得用户的记忆「看起来消失」），并且**大声说**它该被迁走。
pub fn legacy_install_dir_candidate(rel: &str) -> Option<PathBuf> {
    let cand = exe_dir()?.join(rel);
    if cand.exists() {
        Some(cand)
    } else {
        None
    }
}

/// **这一刀解析出来的全部落点** —— 一份快照，方便日志与界面显示。
#[derive(Debug, Clone)]
pub struct ResolvedPaths {
    pub root: PathBuf,
    pub portable: bool,
    pub providers_file: PathBuf,
    pub flow_dir: PathBuf,
    pub model_defaults_file: PathBuf,
    pub log_dir: PathBuf,
    pub identity_dir: PathBuf,
    pub tasks_file: PathBuf,
    pub config_file: PathBuf,
    pub admin_key_file: PathBuf,
    pub control_plane_db: PathBuf,
    pub memory_root: PathBuf,
    pub results_dir: PathBuf,
}

/// **解析全部落点** —— 纯函数（除读盘探测外没有副作用）。
pub fn resolve_all() -> ResolvedPaths {
    let root = root();
    let portable = portable_requested();

    // ⚠️ **身份／密钥／钥匙三样绝不探老位置** —— 搬错 ＝ 换账号。
    let identity_dir = root.join("identity");
    let admin_key_file = root.join("admin.key");
    // 控制面 ＝ 本地 libSQL 文件；密钥仓库 ＝ 大脑按「同目录 secrets.db」推导。
    let control_plane_db = root.join("control-plane.db");

    // ⚠️ 老位置优先（只改读哪个文件，不搬）—— 这几样是「内容」不是「身份」。
    let providers_file = resolve_existing(&root.join("providers.json"), "providers.json");
    let flow_dir = resolve_existing(&root.join("flows"), "flows");
    let model_defaults_file =
        resolve_existing(&root.join("model-defaults.json"), "model-defaults.json");

    // ⚠️ 日志：**永远**在数据根 —— 旧布局把它写在安装目录 ⇒ 升级即丢。
    let log_dir = root.join("logs");

    // 记忆（海马体 Lance）：数据根优先 ⇒ 老位置 ⇒ **老便携布局**（要喊）。
    let mut memory_root = resolve_existing(&root.join("lance"), "lance");
    if memory_root == root.join("lance") && !memory_root.exists() {
        if let Some(old) = legacy_install_dir_candidate("lance") {
            memory_root = old;
        }
    }

    // ⚠️ **先算出来再进结构体字面量** —— 字面量里的字段是**按书写顺序**求值的
    //    ⇒ ⇒ `root,` 那一行会把 `root` **move 走** ⇒ ⇒ 后面再 `root.join(..)`
    //    就是「借用已移动的值」⇒ ⇒ 编译红（E0382）。
    let tasks_file = root.join("tasks.json");
    let config_file = root.join("config.json");
    let results_dir = root.join("results");

    ResolvedPaths {
        root,
        portable,
        providers_file,
        flow_dir,
        model_defaults_file,
        log_dir,
        identity_dir,
        tasks_file,
        config_file,
        admin_key_file,
        control_plane_db,
        memory_root,
        results_dir,
    }
}

/// **把大脑要用的落点全部显式指出来** —— 不让大脑自己回落。
///
/// ⚠️ **为什么必须显式**（2026-12-13 取证）：桌面端内嵌脑面读
/// `ENCEPHALON_PROVIDERS_FILE`，没设就回落 `std::env::var("HOME")` ⇒ ⇒
/// **Windows 上没有 `HOME`** ⇒ ⇒ 回落成 `"."` ⇒ ⇒ 相对进程工作目录
/// ⇒ ⇒ 每次启动读一个**从未存在**的空目录 ⇒ ⇒ 用户看到的「供应商信息空了」。
///
/// ⇒ ⇒ 显式设置之后：**桌面端内嵌脑面与独立脑面并不是同一份注册表**
/// ⇒ ⇒ 哪些碰巧一致、哪些**会分叉**、哪些**根本不是同一份** ⇒ ⇒ 详见
/// 设计文档 §9（「两份脑面落点的分裂」）⇒ ⇒ 那张表**不许**被写成承诺。
pub fn install_brain_env() -> ResolvedPaths {
    let p = resolve_all();
    // ⚠️ **只在宿主没指过时才指**（运维显式指定的赢）—— 与
    // `main.rs` 里 `ENCEPHALON_TASKS_FILE` 同一纪律。
    set_env_if_absent("ENCEPHALON_PROVIDERS_FILE", &p.providers_file);
    set_env_if_absent("ENCEPHALON_FLOW_DIR", &p.flow_dir);
    set_env_if_absent("ENCEPHALON_MODEL_DEFAULTS_FILE", &p.model_defaults_file);
    set_env_if_absent("ENCEPHALON_LOG_DIR", &p.log_dir);
    set_env_if_absent("ENCEPHALON_IDENTITY_DIR", &p.identity_dir);
    set_env_if_absent("ENCEPHALON_TASKS_FILE", &p.tasks_file);
    p
}

fn set_env_if_absent(key: &str, value: &Path) {
    if std::env::var_os(key).is_some() {
        tracing::debug!(key = key, "env var already set by the operator — keeping it");
        return;
    }
    std::env::set_var(key, value);
    tracing::info!(
        key = key,
        path = %value.display(),
        "desktop pinned the brain's data path (no brain-side guessing)"
    );
}

/// **迁移（复制 → 校验 → 切换 → 旧目录保留）** 的结果。
#[derive(Debug, Clone, serde::Serialize)]
pub struct MigrationReport {
    /// 复制过去的条目：`<相对名> (字节数)`
    pub copied: Vec<String>,
    /// 校验失败的条目（**不**算成功）
    pub failed: Vec<String>,
    /// **跳过**的条目（已在目标处存在 ⇒ 不覆盖）
    pub skipped: Vec<String>,
    /// 旧目录（**保留**了，只是不再被使用）
    pub legacy_root: String,
    /// 新根
    pub new_root: String,
}

/// **迁移哪些东西** —— **排除** identity／secrets／admin.key。
///
/// ⚠️ 这三样**搬了 ＝ 换账号**（两份 identity 的 sha256 不同）⇒ ⇒ 迁移
/// **不许碰它们**（用户 2026-12-13 逐字：「不许搬 identity／secrets／admin.key」）。
const NEVER_MIGRATED: [&str; 3] = ["identity", "secrets.db", "admin.key"];

/// **把老位置的数据复制到数据根** —— 复制 → 校验 → 切换 → 旧目录保留。
pub fn migrate_to_data_root(legacy_root: &Path, new_root: &Path) -> Result<MigrationReport, String> {
    // ⚠️ 「切换记录」写在**真实用户目录**里 —— 那是 app 下次启动找得到它的地方。
    migrate_with_override(legacy_root, new_root, &override_file_path())
}

/// **「切换记录」的落点** —— `<用户数据根>/data-root.json`。
pub fn override_file_path() -> PathBuf {
    user_data_dir().join("data-root.json")
}

/// 迁移本体 —— 「切换记录」的落点**由调用方给**。
///
/// ⚠️ **为什么把落点做成参数**（2026-12-13 真撞）：单测直接调
/// `migrate_to_data_root` ⇒ ⇒ 它把「切换记录」写进**真实的**
/// `%APPDATA%\shadow\data-root.json` ⇒ ⇒ 内容指向一个**临时目录**
/// ⇒ ⇒ 下一次从这个分支出的包一启动 ⇒ ⇒ 数据根指向那个已被系统清掉的
/// 临时目录 ⇒ ⇒ **用户的记忆/身份「看起来全没了」** ⇒ ⇒ 那正是本刀要防的
/// 那种伤害 ⇒ ⇒ 判据**不许**写真实用户目录 ⇒ ⇒ 单测走这个入口（落点给临时
/// 目录）⇒ ⇒ 生产行为一字不变。
fn migrate_with_override(
    legacy_root: &Path,
    new_root: &Path,
    override_file: &Path,
) -> Result<MigrationReport, String> {
    std::fs::create_dir_all(new_root).map_err(|e| format!("create {}: {e}", new_root.display()))?;
    let mut report = MigrationReport {
        copied: Vec::new(),
        failed: Vec::new(),
        skipped: Vec::new(),
        legacy_root: legacy_root.display().to_string(),
        new_root: new_root.display().to_string(),
    };
    let entries = std::fs::read_dir(legacy_root)
        .map_err(|e| format!("read {}: {e}", legacy_root.display()))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if NEVER_MIGRATED.contains(&name.as_str()) {
            report.skipped.push(format!("{name}（**不许搬** —— 搬了就是换账号）"));
            continue;
        }
        let from = entry.path();
        let to = new_root.join(&name);
        if to.exists() {
            report.skipped.push(name);
            continue;
        }
        match copy_verified(&from, &to) {
            Ok(bytes) => report.copied.push(format!("{name}（{bytes} 字节）")),
            Err(e) => report.failed.push(format!("{name}：{e}")),
        }
    }
    // 切换：**旧目录保留**（不删）—— 用户明写「旧目录保留」。
    if !report.failed.is_empty() {
        return Err(format!(
            "有 {} 项没校验过 ⇒ **不切换**（旧数据仍在原处，未被动过）：{}",
            report.failed.len(),
            report.failed.join("；")
        ));
    }
    write_root_override(override_file, new_root)?;
    Ok(report)
}

/// **「切换」记录** —— 写到**给定**的那个文件里。
fn write_root_override(path: &Path, root: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("create {}: {e}", parent.display()))?;
    }
    let body = serde_json::json!({ "root": root.display().to_string() });
    std::fs::write(&path, serde_json::to_string_pretty(&body).unwrap_or_default())
        .map_err(|e| format!("write {}: {e}", path.display()))
}

/// **复制 + 校验** —— 校验＝字节数一致（文件）或逐文件字节一致（目录）。
fn copy_verified(from: &Path, to: &Path) -> Result<u64, String> {
    let meta = std::fs::symlink_metadata(from).map_err(|e| format!("stat: {e}"))?;
    if meta.is_file() {
        let bytes = std::fs::copy(from, to).map_err(|e| format!("copy: {e}"))?;
        let src_len = std::fs::metadata(from).map(|m| m.len()).unwrap_or(0);
        let dst_len = std::fs::metadata(to).map(|m| m.len()).unwrap_or(0);
        if src_len != dst_len {
            return Err(format!("校验不过：源 {src_len} 字节，目标 {dst_len} 字节"));
        }
        Ok(bytes)
    } else if meta.is_dir() {
        std::fs::create_dir_all(to).map_err(|e| format!("mkdir: {e}"))?;
        let mut total = 0u64;
        for entry in std::fs::read_dir(from).map_err(|e| format!("read: {e}"))?.flatten() {
            let child_to = to.join(entry.file_name());
            total += copy_verified(&entry.path(), &child_to)?;
        }
        Ok(total)
    } else {
        Err("既不是文件也不是目录（符号链接等）—— 不迁".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("shadow-dataroot-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// **硬规则**：release 档的数据根**不许**在安装目录里。
    #[test]
    fn the_release_root_is_a_user_level_directory() {
        let root = user_data_dir();
        assert!(root.is_absolute(), "数据根必须是绝对路径：{}", root.display());
        assert!(root.ends_with("shadow"), "数据根必须是 shadow 那一族：{}", root.display());
        // ⚠️ Windows 上 = %APPDATA%\shadow（Roaming）⇒ ⇒ 升级／卸载都不动它。
        if cfg!(windows) {
            let roaming = std::env::var("APPDATA").unwrap_or_default();
            assert!(
                root.starts_with(&roaming),
                "Windows 上数据根必须在 %APPDATA% 下（实际 {}，APPDATA {}）",
                root.display(),
                roaming
            );
        }
    }

    /// **便携档必须由标记文件显式打开** —— 不是默认。
    #[test]
    fn portable_mode_needs_the_marker_file() {
        // 这台机器上没有标记文件 ⇒ ⇒ 走 release 档。
        if !portable_requested() {
            assert_eq!(root(), user_data_dir());
        }
    }

    /// **迁移不许碰 identity／secrets／admin.key** —— 搬了就是换账号。
    #[test]
    fn the_migration_refuses_to_move_the_identity_and_the_keys() {
        let legacy = tmp("legacy");
        let target = tmp("target");
        std::fs::create_dir_all(legacy.join("identity")).unwrap();
        std::fs::write(legacy.join("identity").join("account.key"), b"ACCOUNT").unwrap();
        std::fs::write(legacy.join("secrets.db"), b"SECRETS").unwrap();
        std::fs::write(legacy.join("admin.key"), b"ADMIN").unwrap();
        std::fs::write(legacy.join("providers.json"), b"PROVIDERS").unwrap();

        // ⚠️ **走带「落点」的入口** —— 「切换记录」写到**临时目录**里 ⇒ ⇒
        //    判据**绝不**碰真实的 `%APPDATA%\shadow`（2026-12-13 真撞：
        //    原来直接调 `migrate_to_data_root` ⇒ ⇒ 把真实数据根写成了
        //    一个指向临时目录的「切换记录」⇒ ⇒ 那会让下一个包启动时
        //    **数据看起来全没了**）。
        let report = migrate_with_override(&legacy, &target, &target.join("data-root.json"))
            .expect("migration should succeed");
        assert!(report.failed.is_empty(), "没有校验失败项：{:?}", report.failed);
        // 三样**不许**出现在新根里。
        assert!(!target.join("identity").exists(), "identity 不许被搬");
        assert!(!target.join("secrets.db").exists(), "secrets 不许被搬");
        assert!(!target.join("admin.key").exists(), "admin.key 不许被搬");
        // 普通数据搬过去了。
        assert!(target.join("providers.json").exists(), "providers 要搬");
        // **旧目录保留**。
        assert!(legacy.join("identity").join("account.key").exists(), "旧目录要保留");
        assert!(legacy.join("providers.json").exists(), "旧目录要保留");
    }

    /// **「切换记录」必须落在用户数据根里** —— app 下次启动要能在那儿找到它。
    ///
    /// ⚠️ **只读断言** —— 这条判据**不许**写文件（写到真实用户目录就是污染）。
    #[test]
    fn the_switch_record_lives_in_the_user_data_dir() {
        let p = override_file_path();
        assert!(p.is_absolute(), "切换记录的落点必须是绝对路径：{}", p.display());
        assert_eq!(
            p.file_name().and_then(|s| s.to_str()),
            Some("data-root.json"),
            "切换记录就叫 data-root.json"
        );
        assert_eq!(
            p.parent(),
            Some(user_data_dir().as_path()),
            "切换记录必须与用户数据根同目录 —— 否则 app 找不到它"
        );
    }

    /// **迁移是「复制」不是「移动」** —— 旧目录一个字节都不许少。
    #[test]
    fn the_migration_copies_and_never_moves() {
        let legacy = tmp("legacy2");
        let target = tmp("target2");
        std::fs::write(legacy.join("providers.json"), b"PAYLOAD").unwrap();
        migrate_with_override(&legacy, &target, &target.join("data-root.json")).expect("migration");
        assert_eq!(std::fs::read(legacy.join("providers.json")).unwrap(), b"PAYLOAD");
        assert_eq!(std::fs::read(target.join("providers.json")).unwrap(), b"PAYLOAD");
    }
}
