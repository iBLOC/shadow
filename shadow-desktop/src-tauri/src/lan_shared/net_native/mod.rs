//! 「原生读数」—— 把启动路径上的外部命令换成跨平台库／系统 API。
//!
//! ## 为什么要换
//!
//! 旧实现用三个外部命令读网络身份：
//! powershell（网卡 IP ／ 默认路由别名）＋ netsh（WiFi SSID）
//! ⇒ ⇒ 每次启动都让 Windows 各开一个黑框（用户逐字：「启动时要弹出四五次命令窗口」）
//! ⇒ ⇒ 而且 netsh 的输出是本地化文本 ⇒ ⇒ 中文 Windows 上 SSID 那一维一直读不到。
//!
//! ## 现在的口径
//!
//! | 读数 | 跨平台那一档 | Windows | Linux | macOS |
//! |---|---|---|---|---|
//! | **网卡与地址** | if-addrs（三平台同一份） | 同左 ＋ GetAdaptersAddresses 补别名／描述 | 同左 | 同左 |
//! | **默认路由那张网卡** | —— | GetIpForwardTable2 ＋ GetIfTable2 | 只读 /proc/net/route | 暂无 ⇒ 诚实给 None |
//! | **WiFi SSID** | —— | Win32 WLAN API | nl80211（netlink，只读，不起子进程） | 暂无 ⇒ 诚实给 None |
//!
//! ## 三条纪律
//!
//! ❶ 读不到就是 None —— 绝不猜（猜一个 SSID ＝ 把授权判到别的网络上去）。
//! ❷ Windows 专有的东西只准待在 cfg(windows) 里 —— windows／windows-sys
//!    这两个依赖只在 Windows 那一支出现 ⇒ ⇒ Linux／macOS 编译面不受影响。
//! ❸ 不起任何子进程 —— 这一族读数没有一条靠外部命令。

pub mod default_route;
pub mod interfaces;
pub mod ssid;

#[cfg(windows)]
mod win_adapters;

#[cfg(windows)]
mod ssid_windows;

#[cfg(target_os = "linux")]
mod ssid_linux;

pub use default_route::read_default_route_alias;
pub use interfaces::read_interfaces;
pub use ssid::read_ssid;

/// 一个适配器的**某个 IPv4 地址**那一格（跨平台共用这一份形状）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterEntry {
    /// 友好名（＝「别名」，例如「以太网」／「eth0」）。
    pub alias: String,
    /// 适配器描述（例如「Realtek PCIe GbE Family Controller」）。
    pub description: String,
    /// **这个地址自己的**前缀长度（系统的权威值）。
    pub prefix_len: u8,
}
