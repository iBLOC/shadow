//! 「无窗口」子进程封装 —— Windows 下所有子进程都带 CREATE_NO_WINDOW。
//!
//! ## 为什么有这一层
//!
//! 桌面端主程序在 release 下是 GUI 子系统
//! （main.rs：windows_subsystem = "windows"）
//! ⇒ ⇒ 它拉起的控制台子进程（git／opencode）会让 Windows 各开一个黑框
//! ⇒ ⇒ 用户逐字看到的：「启动时要弹出四五次命令窗口」。
//!
//! ## 修法
//!
//! CREATE_NO_WINDOW（0x0800_0000）告诉 Windows：这个子进程不要分配控制台
//! ⇒ ⇒ 不弹窗 ⇒ ⇒ 而它的 stdout／stderr／退出码一字不变（管道照样接得上）。
//!
//! ## 非 Windows
//!
//! 这个旗标是 Windows 专有的 ⇒ ⇒ 别的平台保持原样（不加任何旗标）。
//!
//! ## ⚠ 这一层是**兜底**，不是首选（2026-12-25 用户逐字定的口径）
//!
//! 处置外部命令的优先顺序是：
//! ① **能用语言／系统原生 API 拿到结果的** ⇒ ⇒ 直接改成 API 调用、
//!    **把外部命令本身去掉**（例：网卡名／SSID／默认路由那一族已经这么做了
//!    —— 见 `lan_shared::net_native`）；
//! ② **实在需要外部命令** ⇒ ⇒ 优先找**跨平台依赖库**替掉平台专有命令；
//! ③ **以上都不成立、必须保留外部命令** ⇒ ⇒ 才收口到**这一层**。
//!
//! ⇒ ⇒ **Windows 专有的硬编码不许当唯一出路**（桌面端要兼容
//!    macOS／Linux／Windows 三平台）⇒ ⇒ 这一层在非 Windows 面上是**零旗标**
//!    的原样命令 ⇒ ⇒ 不阻塞 Linux／macOS 构建。
//!
//! ## ⚠ 收口纪律（2026-12-25 这一刀）
//!
//! 桌面端 crate 里**每一个** spawn 点都必须经由本模块 ⇒ ⇒ 否则新写的
//! `Command::new` 会绕过封装 ⇒ ⇒ 又一扇黑窗。
//! ⇒ ⇒ 两道防线：**源码级闸**（`scripts/check-desktop-quiet-spawn.mjs`）
//!    ＋ **crate 内单测**（本文件末尾的 `spawn_audit`）。
//! ⇒ ⇒ 闸的单仓可判 ⇒ ⇒ 能进 CI；单测随 `desktop-rust.yml` 跑。

/// CREATE_NO_WINDOW —— Windows 专有：「别给这个子进程开控制台」。
#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 造一个不带控制台窗口的 std::process::Command。
///
/// ⚠️ 只有 Windows 挂旗标 —— 别的平台原样返回（那个旗标在那边不存在）。
pub fn std_command(program: &str) -> std::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = std::process::Command::new(program);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(windows))]
    {
        std::process::Command::new(program)
    }
}

/// 造一个不带控制台窗口的 tokio::process::Command。
pub fn tokio_command(program: &str) -> tokio::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = tokio::process::Command::new(program);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(windows))]
    {
        tokio::process::Command::new(program)
    }
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    /// crate 根（`cargo test` 时由编译期环境变量给出 ⇒ ⇒ 不依赖当前工作目录）。
    fn crate_root() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
    }

    fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                rust_files(&p, out);
            } else if p.extension().and_then(|s| s.to_str()) == Some("rs") {
                out.push(p);
            }
        }
    }

    /// **收口纪律的 crate 内防线** —— 桌面端 src/ 下每一个 spawn 点
    /// （`Command::new(` / `tokio::process::Command::new(`）都必须落在
    /// 本文件里 ⇒ ⇒ 否则它会绕过 CREATE_NO_WINDOW ⇒ ⇒ 又一扇黑窗。
    #[test]
    fn spawn_audit() {
        let src = crate_root().join("src");
        let mut files = Vec::new();
        rust_files(&src, &mut files);
        assert!(
            !files.is_empty(),
            "读不到桌面端源文件（src/ 下零 .rs）⇒ ⇒ 这一格根本没被判定"
        );

        let mut offenders: Vec<String> = Vec::new();
        let mut spawn_points = 0usize;
        for f in &files {
            let name = f
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("<unnamed>")
                .to_string();
            if name == "quiet_process.rs" {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(f) else { continue };
            for (i, line) in text.lines().enumerate() {
                let t = line.trim_start();
                if t.starts_with("//") {
                    continue;
                }
                if t.contains("Command::new(") {
                    spawn_points += 1;
                    offenders.push(format!("{}:{}  {}", name, i + 1, t));
                }
            }
        }
        assert!(
            offenders.is_empty(),
            "子进程 spawn 点必须走 quiet_process（Windows 下无窗口）⇒ ⇒ 下列行直接起了进程：\n{}",
            offenders.join("\n")
        );
        assert_eq!(
            spawn_points, 0,
            "spawn 点计数应当为 0（全部收口）⇒ ⇒ 实测 {}",
            spawn_points
        );
    }

    /// **旗标值钉死** —— CREATE_NO_WINDOW 就是 0x0800_0000（Win32 头文件里的那个）。
    #[cfg(windows)]
    #[test]
    fn windows_flag_is_create_no_window() {
        assert_eq!(
            super::CREATE_NO_WINDOW,
            0x0800_0000u32,
            "CREATE_NO_WINDOW 的值变了 ⇒ ⇒ 不再是「不给子进程分配控制台」那个旗标"
        );
    }

    /// **封装本身在位** —— 模块必须挂在 crate 上（lib.rs 里那行 `mod quiet_process;`）。
    #[test]
    fn quiet_process_is_wired() {
        let lib = std::fs::read_to_string(crate_root().join("src").join("lib.rs"))
            .expect("读不到 lib.rs ⇒ ⇒ 这一格根本没被判定");
        assert!(
            lib.contains("mod quiet_process;"),
            "lib.rs 必须挂上 quiet_process 模块 ⇒ ⇒ 封装不在位 ⇒ ⇒ 收口无处可收"
        );
    }
}
