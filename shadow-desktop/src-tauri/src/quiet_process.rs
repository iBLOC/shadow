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
        let mut cmd = tokio::process::Command::new(program);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(windows))]
    {
        tokio::process::Command::new(program)
    }
}
