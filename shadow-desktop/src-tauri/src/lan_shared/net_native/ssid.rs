//! WiFi SSID —— 分平台后端，对外**一个**接口。
//!
//! ## 为什么换掉 netsh
//!
//! 旧口径用 netsh wlan show interfaces ⇒ ⇒ 那是**本地化文本**
//! ⇒ ⇒ 中文 Windows 上那一行不是 ssid ⇒ ⇒ 解析器**一直返回 None**
//! ⇒ ⇒ 而且 netsh 自己就是**一扇黑框**。
//!
//! ## 现在的口径
//!
//! - **Windows**：Win32 **WLAN API**（wlanapi.dll）—— 枚举接口 → 取当前连接的
//!   SSID ⇒ ⇒ **与系统语言无关**（拿到的是原始字节）。
//! - **Linux**：**nl80211**（netlink，只读，不起 iw／wpa_cli 子进程）。
//! - **macOS**：**暂无** ⇒ ⇒ 诚实给 None。
//!
//! ## ⚠️ 读不到就是 None
//!
//! 猜一个 SSID ＝ 把授权判到别的网络上去 ⇒ ⇒ 宁可读不到。

/// 读当前连着的 WiFi 名（SSID）。
pub fn read_ssid() -> Option<String> {
    #[cfg(windows)]
    {
        super::ssid_windows::read_ssid()
    }
    #[cfg(target_os = "linux")]
    {
        super::ssid_linux::read_ssid()
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        None
    }
}
