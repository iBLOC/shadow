//! 网卡与地址 —— 跨平台（if-addrs 一份代码三平台）。
//!
//! ## 为什么是 if-addrs
//!
//! 它是纯 Rust 的、无子进程、跨平台（Windows／Linux／macOS）的网卡地址枚举
//! ⇒ ⇒ 替掉旧口径里那两个 powershell 进程。
//!
//! ## ⚠️ Windows 上要额外补别名／描述
//!
//! if-addrs 的 Windows 后端调 GetAdaptersAddresses 时带了
//! GAA_FLAG_SKIP_FRIENDLY_NAME ⇒ ⇒ 它给的 name 是适配器 GUID
//! ⇒ ⇒ 「别名」（以太网／eth0）与「描述」得另外补
//! ⇒ ⇒ Windows 那一支用 GetAdaptersAddresses（同一个 GUID）补上（见 win_adapters）。

use std::collections::HashMap;
use std::net::Ipv4Addr;

use if_addrs::get_if_addrs;

use crate::lan_shared::net_probe::{self, NetInterface};

/// 读本机 IPv4 接口（跨平台）。
///
/// ⚠️ 只取 IPv4（与旧口径一致）｜链路本地（169.254/16）不参与白名单网段判定。
pub fn read_interfaces() -> Vec<NetInterface> {
    let Ok(addrs) = get_if_addrs() else {
        tracing::warn!("读网卡地址失败（if-addrs）");
        return Vec::new();
    };

    let entries = adapter_entries();

    let mut out = Vec::new();
    for iface in addrs {
        let if_addrs::IfAddr::V4(v4) = iface.addr else {
            continue;
        };
        if net_probe::is_link_local(v4.ip) {
            continue;
        }
        let (alias, description, prefix_len) = match entries.get(&(iface.name.clone(), v4.ip)) {
            Some(e) => (e.alias.clone(), e.description.clone(), e.prefix_len),
            None => (
                iface.name.clone(),
                String::new(),
                prefix_len_from_netmask(v4.netmask),
            ),
        };
        out.push(NetInterface {
            alias,
            description,
            ip: v4.ip,
            prefix_len,
        });
    }
    out
}

/// 掩码 ⇒ 前缀长度（255.255.255.0 ⇒ 24）。
fn prefix_len_from_netmask(netmask: Ipv4Addr) -> u8 {
    u32::from(netmask).count_ones() as u8
}

/// 非 Windows：别名就是接口名本身（eth0／en0）⇒ ⇒ 没有要补的。
#[cfg(not(windows))]
fn adapter_entries() -> HashMap<(String, Ipv4Addr), super::AdapterEntry> {
    HashMap::new()
}

/// Windows：别名／描述／**每个地址自己的前缀长度**都取原生值。
#[cfg(windows)]
fn adapter_entries() -> HashMap<(String, Ipv4Addr), super::AdapterEntry> {
    super::win_adapters::adapter_entries()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_contiguous_netmask_maps_to_its_prefix_len() {
        assert_eq!(prefix_len_from_netmask(Ipv4Addr::new(255, 255, 255, 0)), 24);
        assert_eq!(prefix_len_from_netmask(Ipv4Addr::new(255, 255, 240, 0)), 20);
        assert_eq!(prefix_len_from_netmask(Ipv4Addr::new(255, 0, 0, 0)), 8);
        assert_eq!(prefix_len_from_netmask(Ipv4Addr::new(0, 0, 0, 0)), 0);
    }

    #[test]
    fn the_live_reading_never_contains_link_local() {
        // ⚠️ 这一格是真机读数（不是夹具）⇒ ⇒ 只断言形状，不断言具体值
        //    （具体值随机器变 ⇒ ⇒ 断言它就等于把读数钉死在某一台机器上）。
        let ifaces = read_interfaces();
        for i in &ifaces {
            assert!(!net_probe::is_link_local(i.ip), "链路本地不参与白名单网段判定");
            assert!(i.prefix_len <= 32);
        }
    }
}
