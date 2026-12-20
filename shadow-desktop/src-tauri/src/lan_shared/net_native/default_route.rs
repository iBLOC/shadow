//! 默认路由那张网卡 —— 分平台后端，对外**一个**接口。
//!
//! ## 为什么要分后端
//!
//! 「此刻实际在用的那张网卡」＝**默认路由**走的那张。
//! ⇒ ⇒ 旧口径用 powershell 的 Get-NetIPConfiguration 读它（⇒ ⇒ 又一个黑框）。
//! ⇒ ⇒ 现在按平台换只读源：
//!
//! - **Windows**：GetIpForwardTable2（Win10 1709+）拿默认路由那一行
//!   ⇒ ⇒ 再用 GetIfTable2 把接口索引换成友好名（别名）。
//! - **Linux**：只读 /proc/net/route（**不起 ip route 子进程**）。
//! - **macOS**：**暂无** ⇒ ⇒ 诚实给 None（见下）。
//!
//! ## ⚠️ macOS 那一格为什么是 None
//!
//! macOS 要读默认路由得走 **PF_ROUTE 路由套接字**（RTM_GETROUTE）
//! ⇒ ⇒ 本机没有 macOS 机器可验 ⇒ ⇒ 宁可诚实给 None（判定 fail-closed），
//! ⇒ ⇒ 也不写一段没验过的代码。有 macOS 机器时补这一支。

/// 读「默认路由那条接口的别名」。
///
/// ⚠️ **读不到就是 None** —— 绝不猜（猜错 ＝ 把自报地址报到别的网卡上）。
pub fn read_default_route_alias() -> Option<String> {
    imp::read_default_route_alias()
}

/// Windows 后端。
#[cfg(windows)]
mod imp {
    use windows::Win32::Foundation::WIN32_ERROR;
    use windows::Win32::NetworkManagement::IpHelper::{
        ConvertInterfaceIndexToLuid, GetIfEntry2, GetIfTable2, GetIpForwardTable2, MIB_IF_ROW2,
        MIB_IF_TABLE2, MIB_IPFORWARD_TABLE2,
    };
    use windows::Win32::NetworkManagement::Ndis::NET_LUID_LH;
    use windows::Win32::Networking::WinSock::AF_INET;

    pub fn read_default_route_alias() -> Option<String> {
        unsafe {
            let mut table: *mut MIB_IPFORWARD_TABLE2 = std::ptr::null_mut();
            if GetIpForwardTable2(AF_INET, &mut table) != WIN32_ERROR(0) || table.is_null() {
                return None;
            }
            let count = (*table).NumEntries as usize;
            let rows = (*table).Table.as_ptr();
            let mut best: Option<(u32, u32)> = None;
            for i in 0..count {
                let row = &*rows.add(i);
                if row.Loopback {
                    continue;
                }
                // 默认路由 ＝ 前缀长度 0（0.0.0.0/0）。
                if row.DestinationPrefix.PrefixLength != 0 {
                    continue;
                }
                // Metric ＝ 路由度量 ＋ 接口度量（内核已合并）。
                if best.map(|(m, _)| row.Metric < m).unwrap_or(true) {
                    best = Some((row.Metric, row.InterfaceIndex));
                }
            }
            let (_, index) = best?;
            alias_for_index(index)
        }
    }

    /// 接口索引 ⇒ 友好名（别名）。
    unsafe fn alias_for_index(index: u32) -> Option<String> {
        let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut table) == WIN32_ERROR(0) && !table.is_null() {
            let count = (*table).NumEntries as usize;
            let rows = (*table).Table.as_ptr();
            for i in 0..count {
                let row = &*rows.add(i);
                if row.InterfaceIndex == index {
                    return Some(utf16_to_string(&row.Alias));
                }
            }
        }
        // 兜底：GetIfTable2 拿不到时，走 LUID 那一支（GetIfEntry2）。
        alias_via_luid(index)
    }

    /// 接口索引 ⇒ LUID ⇒ 友好名。
    unsafe fn alias_via_luid(index: u32) -> Option<String> {
        let mut luid: NET_LUID_LH = std::mem::zeroed();
        if ConvertInterfaceIndexToLuid(index, &mut luid) != WIN32_ERROR(0) {
            return None;
        }
        let mut row = MIB_IF_ROW2 {
            InterfaceLuid: luid,
            ..Default::default()
        };
        if GetIfEntry2(&mut row) != WIN32_ERROR(0) {
            return None;
        }
        Some(utf16_to_string(&row.Alias))
    }

    /// 定长 UTF-16 数组 ⇒ Rust 字符串（到第一个 NUL 为止）。
    fn utf16_to_string(buf: &[u16]) -> String {
        let end = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..end])
    }
}

/// Linux 后端 —— 只读 /proc/net/route。
#[cfg(target_os = "linux")]
mod imp {
    /// 读 /proc/net/route 的默认路由那一行 ⇒ ⇒ 接口名。
    ///
    /// ⚠️ **只读一个文件** —— 不起 ip route 子进程（那也是一扇黑框）。
    pub fn read_default_route_alias() -> Option<String> {
        let text = std::fs::read_to_string("/proc/net/route").ok()?;
        let mut best: Option<(u64, String)> = None;
        for line in text.lines().skip(1) {
            let mut f = line.split_whitespace();
            let iface = f.next()?;
            let destination = f.next()?;
            let gateway = f.next()?;
            let _flags = f.next()?;
            let _refcnt = f.next()?;
            let _use = f.next()?;
            let metric = f.next().and_then(|m| m.parse::<u64>().ok()).unwrap_or(u64::MAX);
            // 目标 00000000 ＝ 默认路由；网关 00000000 ＝ 直连（不是默认路由）。
            if destination != "00000000" || gateway == "00000000" {
                continue;
            }
            if best.as_ref().map(|(m, _)| metric < *m).unwrap_or(true) {
                best = Some((metric, iface.to_string()));
            }
        }
        best.map(|(_, iface)| iface)
    }
}

/// 其它平台（含 macOS）—— 诚实给 None。
#[cfg(not(any(windows, target_os = "linux")))]
mod imp {
    /// ⚠️ macOS 那一格：**还没实现**（见模块头注释）⇒ ⇒ 诚实给 None。
    pub fn read_default_route_alias() -> Option<String> {
        None
    }
}
