//! **「内嵌前端在不在」那一格** —— release 档缺 dist ⇒ ⇒ **直接编译失败**。
//!
//! ⚠️ **为什么要有这道门**（2026-12-22 真机事故那一刀）：
//! `tauri.conf.json` 的 `frontendDist` 指向 `../dist`
//! ⇒ ⇒ dist **不在**时，tauri 那边**不报错** —— 它只是**没有内嵌前端**
//! ⇒ ⇒ 出来的 exe 在运行时**回落 devUrl**（`http://localhost:1420`）
//! ⇒ ⇒ 而那台 dev server 若还开着（实测有一台 12-20 起就一直挂着的）
//! ⇒ ⇒ 界面会加载**别人**的前端 ⇒ ⇒ 「大脑起不来」那句话是**假的**
//! ⇒ ⇒ 而那个 exe **看起来完全正常**（能启动、有窗口）⇒ ⇒ **失败长得像成功**。
//!
//! ⇒ ⇒ 所以：**release 档缺 dist ⇒ ⇒ 不许编出那个 exe** ⇒ ⇒ 编译期就红。
//!
//! ⚠️ **为什么单独一个文件** —— 它**不依赖 `tauri_build`**
//! ⇒ ⇒ 可以被 `rustc --test` **单独编、单独跑**（判据直接钉它 ⇒ ⇒ 不必等整仓编译）
//! ⇒ ⇒ 而 `build.rs` 用 `include!` 把**同一份**实现拿进去
//! ⇒ ⇒ **一处写、两处读** ⇒ ⇒ 不会漂。

use std::path::{Path, PathBuf};

/// dist 的落点 —— **必须与 `tauri.conf.json` 的 `frontendDist` 一致**
/// （`../dist`，相对 `src-tauri/`）。
pub fn frontend_dist_dir(manifest_dir: &Path) -> PathBuf {
    // ⚠️ **用 `parent()` 而不是 `join("..")`** —— 后者不做路径归一
    // ⇒ ⇒ 落点会写成 `…/src-tauri/../dist` ⇒ ⇒ 判据自己的对照会假红。
    // ⇒ ⇒ `parent()` 得到的正是 `../dist`（相对 `src-tauri/`）的归一形态。
    manifest_dir.parent().unwrap_or(manifest_dir).join("dist")
}

/// **release 档 ⇒ ⇒ 内嵌前端必须在那儿。**
///
/// · `Ok(())` ⇒ 放行；
/// · `Err(msg)` ⇒ **编译期就该红的那句话**（不许编出那个 exe）。
///
/// ⚠️ **debug 档不拦** —— 开发形态走 `pnpm dev`（devUrl）是**正常**的。
pub fn ensure_release_frontend_present(
    profile: &str,
    manifest_dir: &Path,
) -> Result<(), String> {
    if profile != "release" {
        return Ok(());
    }
    let dist = frontend_dist_dir(manifest_dir);
    let index = dist.join("index.html");
    if index.exists() {
        return Ok(());
    }
    Err(format!(
        "release 构建缺内嵌前端（{} 不存在）\n         ⇒ ⇒ 编出来的 exe **没有**前端 ⇒ ⇒ 运行时回落 devUrl（http://localhost:1420）\n         ⇒ ⇒ 那台 dev server 若还开着 ⇒ ⇒ 界面加载的是**别人**的前端\n         ⇒ ⇒ 「大脑起不来」那句话是假的（2026-12-22 真机实测）。\n         ⇒ ⇒ 先跑：cd shadow-desktop && pnpm build（= tsc -b && vite build）",
        index.display()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 一枚**干净的**临时 `src-tauri` 目录（⇒ 它的 `../dist` 也在同一个临时根下）。
    fn temp_manifest(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "shadow-build-gate-{}-{}",
            name,
            std::process::id()
        ));
        let manifest = root.join("src-tauri");
        std::fs::create_dir_all(&manifest).expect("临时目录建不出来");
        manifest
    }

    /// ⚠️ 测试函数名**用英文 snake_case** —— 与桌面端 `src-tauri/src` 里的判据同惯例
    /// （Rust 标识符不许 `**`／空格／全角括号 ⇒ ⇒ 写中文长句会编不过）。
    #[test]
    fn debug_profile_is_not_blocked() {
        let manifest = temp_manifest("debug");
        // ⚠️ **故意没有 dist** ⇒ ⇒ debug 档照样放行。
        assert!(ensure_release_frontend_present("debug", &manifest).is_ok());
    }

    #[test]
    fn release_without_dist_is_rejected() {
        let manifest = temp_manifest("release-missing");
        let err = ensure_release_frontend_present("release", &manifest)
            .expect_err("release 档缺 dist 必须是红的");
        // ⚠️ **错话要说清是哪一件缺了** ⇒ ⇒ 读日志的人不用猜。
        assert!(err.contains("内嵌前端"), "错话里得说清缺的是内嵌前端：{}", err);
        assert!(err.contains("pnpm build"), "错话里得给出那条重试命令：{}", err);
    }

    #[test]
    fn release_with_dist_is_allowed() {
        let manifest = temp_manifest("release-present");
        let dist = frontend_dist_dir(&manifest);
        std::fs::create_dir_all(&dist).expect("dist 建不出来");
        std::fs::write(dist.join("index.html"), "<html></html>").expect("index.html 写不下去");
        assert!(ensure_release_frontend_present("release", &manifest).is_ok());
    }

    #[test]
    fn dist_dir_matches_tauri_conf() {
        let manifest = Path::new("/repo/shadow-desktop/src-tauri");
        assert_eq!(
            frontend_dist_dir(manifest),
            Path::new("/repo/shadow-desktop/dist")
        );
    }
}
