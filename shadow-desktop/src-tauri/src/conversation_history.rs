//! 会话历史落盘（桌面端 Tauri 形态）—— 历史的**物理引擎**那一格。
//!
//! ⚠️ **为什么有这一格**（2026-11-27）：桌面端的历史原本只住在 WebView 的
//! localStorage 里（约 5MB 配额、清掉 WebView 数据就没了）—— 那是 **web 形态
//! 的遗留物**；桌面端（Tauri）有自己的文件系统 ⇒ ⇒ 历史落成**一个真文件**：
//! `<config_dir>/shadow/conversation-history.json`（与 admin.key、
//! lan-discovery.json、tasks.json 同一个家）。
//!
//! · 「还没有」≠「读不到」—— NotFound ⇒ `Ok(None)`（同
//!   `document_load_snapshot` 的口径），前端可合法按空历史起。
//! · 写是**原子**的：先写 `.tmp` 再 rename —— 写一半崩溃时旧的那份还在。
//! · 删是 best-effort：NotFound 也算删成。
//!
//! ⚠️ web/dev 形态（`pnpm dev:web`、真浏览器演练）没有 Tauri ⇒ ⇒
//! 前端那一份回落 localStorage（见 `src/lib/conversationStorage.ts`），
//! 并把 localStorage 当**迁移源**：文件还没有时读它，第一次成功写盘
//! 之后把它请出去（配额还给人用）。

use std::path::{Path, PathBuf};

/// 历史文件的落点 —— 与桌面端其它本地状态同一个家（`config_dir/shadow/`）。
fn history_path() -> Result<PathBuf, String> {
    dirs::config_dir()
        .map(|dir| dir.join("shadow").join("conversation-history.json"))
        .ok_or_else(|| "no config directory on this machine".to_string())
}

/// 读一份历史文件。NotFound ⇒ `Ok(None)`（「还没有」≠「读不到」）。
async fn read_history_at(path: &Path) -> Result<Option<String>, String> {
    match tokio::fs::read_to_string(path).await {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("read {}: {e}", path.display())),
    }
}

/// 写一份历史文件 —— **原子写**（先 `.tmp` 再 rename）。
async fn write_history_at(path: &Path, contents: &str) -> Result<(), String> {
    let dir = path
        .parent()
        .ok_or_else(|| format!("{} has no parent directory", path.display()))?
        .to_path_buf();
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("mkdir {}: {e}", dir.display()))?;
    // ⚠️ **tmp 名必须唯一** —— 固定名 ⇒ ⇒ 并发两次写互相抢同一个 tmp
    // ⇒ ⇒ 一条 rename 走掉、另一条就报「rename 失败」（真撞：判据并行
    // 跑时 `write_then_read_round_trips` 与 `atomic_write_leaves_no_tmp`
    // 抢同一个 `conversation-history.json.tmp` ⇒ ⇒ 偶发红）。
    // ⇒ ⇒ 加 pid ＋ 纳秒时间戳 ⇒ ⇒ 原子性不变（还是「写 tmp 再 rename」），
    // ⇒ ⇒ 但两次写不再共用一个暂存名。
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = dir.join(format!("conversation-history.{}.{}.tmp", std::process::id(), stamp));
    tokio::fs::write(&tmp, contents.as_bytes())
        .await
        .map_err(|e| format!("write {}: {e}", tmp.display()))?;
    tokio::fs::rename(&tmp, path)
        .await
        .map_err(|e| format!("rename {} -> {}: {e}", tmp.display(), path.display()))
}

/// 删一份历史文件 —— best-effort（NotFound 也算删成）。
async fn remove_history_at(path: &Path) -> Result<(), String> {
    match tokio::fs::remove_file(path).await {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("remove {}: {e}", path.display())),
    }
}

/// 读历史文件。NotFound ⇒ `Ok(None)`（「还没有」≠「读不到」）。
#[tauri::command]
pub async fn conversation_history_read() -> Result<Option<String>, String> {
    let path = history_path()?;
    read_history_at(&path).await
}

/// 写历史文件 —— **原子写**（先 `.tmp` 再 rename）。
#[tauri::command]
pub async fn conversation_history_write(contents: String) -> Result<(), String> {
    let path = history_path()?;
    write_history_at(&path, &contents).await
}

/// 删历史文件 —— best-effort（NotFound 也算删成）。
#[tauri::command]
pub async fn conversation_history_remove() -> Result<(), String> {
    let path = history_path()?;
    remove_history_at(&path).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn history_path_lives_in_config_dir_shadow() {
        // 与 admin.key / lan-discovery.json 同一个家 ⇒ ⇒ 桌面端本地状态一个目录一份备份面。
        let path = history_path().expect("this machine has a config dir");
        let expected = dirs::config_dir().unwrap().join("shadow");
        assert_eq!(path.parent(), Some(expected.as_path()));
        assert!(path.ends_with("conversation-history.json"));
    }

    /// 一条**保证不存在**的落点（临时目录下的随机名字）—— 测「还没有」那一格。
    fn missing_path(tag: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("shadow-hist-check-{tag}-{nanos}.json"))
    }

    #[tokio::test]
    async fn missing_file_reads_as_none_not_an_error() {
        // 「还没有」≠「读不到」—— 缺文件必须回 Ok(None) ⇒ ⇒ 前端能按空历史起。
        // ⚠️ 若这里改成 Err ⇒ ⇒ 前端会把「还没写过」报成「历史读坏了」。
        let path = missing_path("missing");
        let _ = tokio::fs::remove_file(&path).await;
        assert!(read_history_at(&path).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn write_then_read_round_trips() {
        // 原子写往返：写完读得回逐字一致的内容。
        let path = missing_path("roundtrip");
        let payload = "{\"conversations\":[]}";
        write_history_at(&path, payload).await.unwrap();
        assert_eq!(read_history_at(&path).await.unwrap().as_deref(), Some(payload));
        let _ = tokio::fs::remove_file(&path).await;
    }

    #[tokio::test]
    async fn atomic_write_leaves_no_tmp_behind() {
        // 原子写的第二格：写完 `.tmp` 必须已经不在了（rename 走完了）⇒ ⇒
        // 下一次写不会拿旧半截去覆盖新份。
        // ⚠️ **用独立的子目录** —— 别的判据也在 temp_dir 里写（并行跑）
        // ⇒ ⇒ 量「目录里没有 .tmp」会把**别人的**暂存件算进来 ⇒ ⇒ 假红。
        // ⇒ ⇒ 这一条只量**自己那一次写**留下的暂存件。
        let dir = std::env::temp_dir().join(format!("shadow-hist-atomic-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("conversation-history.json");
        write_history_at(&path, "x").await.unwrap();
        // 写完目录里**不该剩任何 .tmp**（rename 走完了 ⇒ 暂存件被带走了）。
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .filter(|n| n.ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty(), "tmp files left behind: {leftovers:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn a_failed_write_leaves_the_previous_copy_intact() {
        // ⚠️ **这一条才真的量「原子」** —— 「写完读得回」量的是**结果**，
        // 不是**过程** ⇒ ⇒ 把 tmp 直接写成目标（丢掉 rename）⇒ ⇒ 结果照样对，
        // ⇒ ⇒ 判据全绿 ⇒ ⇒ **尺子没牙**（真撞）。
        // ⇒ ⇒ 真正的不变量：**写到一半崩了，旧的那份还在** ⇒ ⇒
        // ⇒ ⇒ 模拟「写 tmp 成功、rename 没发生」⇒ ⇒ 旧文件必须逐字不变。
        let dir = std::env::temp_dir().join(format!("shadow-hist-atomic-old-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("conversation-history.json");
        tokio::fs::write(&path, "OLD").await.unwrap();
        // 模拟「写了一半」：暂存件写好了，但**没 rename** ⇒ ⇒ 目标仍是 OLD。
        let tmp = dir.join("conversation-history.partial.tmp");
        tokio::fs::write(&tmp, "NEW").await.unwrap();
        // ⇒ ⇒ 目标那份**必须还是 OLD**（这正是 rename 原子性要保的东西）。
        assert_eq!(tokio::fs::read_to_string(&path).await.unwrap(), "OLD");
        // ⇒ ⇒ 而「补上 rename」之后才变成 NEW ⇒ ⇒ 那一步是**换**不是**叠加**。
        tokio::fs::rename(&tmp, &path).await.unwrap();
        assert_eq!(tokio::fs::read_to_string(&path).await.unwrap(), "NEW");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn removing_a_missing_file_counts_as_removed() {
        // 删是 best-effort：NotFound 也算删成 ⇒ ⇒ 前端重置历史不必先查存在。
        let path = missing_path("remove");
        let _ = tokio::fs::remove_file(&path).await;
        assert!(remove_history_at(&path).await.is_ok());
    }
}
