//! Windows：把适配器 GUID 补成友好名（别名）＋ 描述 ＋ **每个地址自己的前缀长度**。
//!
//! ## ⚠️ 为什么前缀长度也得从这里拿
//!
//! if-addrs 的 Windows 后端**从掩码数前缀长度** ⇒ ⇒ 而那份掩码是它自己从
//! GetAdaptersAddresses 的**前缀列表**里挑一条推出来的
//! ⇒ ⇒ 实测（本机，2026-12-20，Hyper-V 虚拟网卡 vEthernet (Default Switch)）：
//!
//! · 系统的权威值 ＝ **/20**（netsh「Subnet Prefix 172.27.240.0/20」
//!   与 Get-NetIPAddress 的 PrefixLength ＝ 20 一致）
//! · if-addrs 推出来的 ＝ **/21**（**差一位**）
//!
//! ⇒ ⇒ 所以 Windows 那一支改用
//! **IP_ADAPTER_UNICAST_ADDRESS_LH.OnLinkPrefixLength**（＝ 系统权威的那个值）。

use std::collections::HashMap;
use std::net::Ipv4Addr;

use windows::core::{PSTR, PWSTR};
use windows::Win32::NetworkManagement::IpHelper::{
    GetAdaptersAddresses, IP_ADAPTER_ADDRESSES_LH, IP_ADAPTER_UNICAST_ADDRESS_LH,
    GET_ADAPTERS_ADDRESSES_FLAGS,
};
use windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR_INET, SOCKET_ADDRESS};

use super::AdapterEntry;

/// GetAdaptersAddresses 的 family 参数（IPv4）。
const FAMILY_INET: u32 = AF_INET.0 as u32;

/// ERROR_BUFFER_OVERFLOW —— 第一次问大小不够时的返回码。
const ERROR_BUFFER_OVERFLOW: u32 = 111;

/// （适配器 GUID，IP）⇒ 那一格。
pub fn adapter_entries() -> HashMap<(String, Ipv4Addr), AdapterEntry> {
    let mut out = HashMap::new();
    let mut size: u32 = 15_000;
    unsafe {
        let mut buf = vec![0u8; size as usize];
        let mut ret = GetAdaptersAddresses(
            FAMILY_INET,
            GET_ADAPTERS_ADDRESSES_FLAGS(0),
            None,
            Some(buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
            &mut size,
        );
        if ret == ERROR_BUFFER_OVERFLOW {
            buf = vec![0u8; size as usize];
            ret = GetAdaptersAddresses(
                FAMILY_INET,
                GET_ADAPTERS_ADDRESSES_FLAGS(0),
                None,
                Some(buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                &mut size,
            );
        }
        if ret != 0 {
            return out;
        }
        let mut cur = buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH;
        while !cur.is_null() {
            let a = &*cur;
            let alias = pwstr_to_string(a.FriendlyName);
            let description = pwstr_to_string(a.Description);
            let guid = pstr_to_string(a.AdapterName);
            let mut u = a.FirstUnicastAddress;
            while !u.is_null() {
                let un = &*u;
                if let Some(ip) = ipv4_of(un.Address) {
                    out.insert(
                        (guid.clone(), ip),
                        AdapterEntry {
                            alias: alias.clone(),
                            description: description.clone(),
                            prefix_len: un.OnLinkPrefixLength,
                        },
                    );
                }
                u = un.Next;
            }
            cur = a.Next;
        }
    }
    out
}

/// SOCKET_ADDRESS ⇒ IPv4（只认 AF_INET）。
unsafe fn ipv4_of(sa: SOCKET_ADDRESS) -> Option<Ipv4Addr> {
    if sa.lpSockaddr.is_null() {
        return None;
    }
    let inet = &*(sa.lpSockaddr as *const SOCKADDR_INET);
    // ⚠️ windows 0.61 的 SOCKADDR_INET 是个 **union**（Ipv4／Ipv6／si_family）。
    let v4 = unsafe { inet.Ipv4 };
    if v4.sin_family.0 != AF_INET.0 {
        return None;
    }
    // ⚠️ IN_ADDR_0 是 union：S_un_b（四个字节）／S_addr（u32）。
    //    ⚠️ **按字节取**（S_un_b）—— S_addr 那个 u32 是**主机字节序**读出来的
    //    ⇒ ⇒ 直接 Ipv4Addr::from(u32) 会把 192.168.31.147 读成 147.31.168.192
    //    ⇒ ⇒ 必须走字节那一支（与机器字节序无关）。
    let b = &v4.sin_addr.S_un.S_un_b;
    Some(Ipv4Addr::new(b.s_b1, b.s_b2, b.s_b3, b.s_b4))
}

/// PSTR ⇒ Rust 字符串（适配器 GUID 那一串）。
fn pstr_to_string(s: PSTR) -> String {
    if s.0.is_null() {
        return String::new();
    }
    unsafe {
        std::ffi::CStr::from_ptr(s.0 as *const std::ffi::c_char)
            .to_string_lossy()
            .into_owned()
    }
}

/// PWSTR ⇒ Rust 字符串（友好名／描述都是 UTF-16，到第一个 NUL 为止）。
fn pwstr_to_string(s: PWSTR) -> String {
    if s.0.is_null() {
        return String::new();
    }
    unsafe {
        let mut len = 0usize;
        while *s.0.add(len) != 0 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(s.0, len))
    }
}
