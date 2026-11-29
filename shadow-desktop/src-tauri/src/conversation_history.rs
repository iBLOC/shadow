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

/// 历史文件的落点 —— 与桌面端其它本地状态同一个家（`config_dir/shadow/`）。
fn history_path() -> Result<std::path::PathBuf, String> {
    dirs::config_dir()
        .map(|dir| dir.join("shadow").join("conversation-history.json"))
        .ok_or_else(|| "no config directory on this machine".to_string())
}

/// 读历史文件。NotFound ⇒ `Ok(None)`（「还没有」≠「读不到」）。
#[tauri::command]
pub async fn conversation_history_read() -> Result<Option<String>, String> {
    let path = history_path()?;
    match tokio::fs::read_to_string(&path).await {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("read {}: {e}", path.display())),
    }
}

/// 写历史文件 —— **原子写**（先 `.tmp` 再 rename）。
#[tauri::command]
pub async fn conversation_history_write(contents: String) -> Result<(), String> {
    let path = history_path()?;
    let dir = path
        .parent()
        .ok_or_else(|| format!("{} has no parent directory", path.display()))?
        .to_path_buf();
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("mkdir {}: {e}", dir.display()))?;
    let tmp = dir.join("conversation-history.json.tmp");
    tokio::fs::write(&tmp, contents.as_bytes())
        .await
        .map_err(|e| format!("write {}: {e}", tmp.display()))?;
    tokio::fs::rename(&tmp, &path)
        .await
        .map_err(|e| format!("rename {} -> {}: {e}", tmp.display(), path.display()))
}

/// 删历史文件 —— best-effort（NotFound 也算删成）。
#[tauri::command]
pub async fn conversation_history_remove() -> Result<(), String> {
    let path = history_path()?;
    match tokio::fs::remove_file(&path).await {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("remove {}: {e}", path.display())),
    }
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
}