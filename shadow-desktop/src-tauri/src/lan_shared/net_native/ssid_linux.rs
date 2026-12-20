//! Linux：**nl80211**（netlink）—— 只读，不起 iw／wpa_cli 子进程。
//!
//! ## 怎么走
//!
//! ❶ CTRL_CMD_GETFAMILY 问出 nl80211 这个**族 id**（netlink 的族 id 是动态分配的
//!   ⇒ ⇒ 不能写死）。
//! ❷ NL80211_CMD_GET_SCAN ＋ NLM_F_DUMP ⇒ ⇒ 拿**内核缓存的扫描结果**（不发扫描请求）。
//! ❸ 在 BSS 条目里找 **status == associated** 的那一个 ⇒ ⇒ 它的
//!   information elements 里 **tag 0** 就是 SSID。
//!
//! ## ⚠️ 常量出处
//!
//! 全部出自内核 uapi 头（include/uapi/linux/nl80211.h、genetlink.h、netlink.h）
//! ⇒ ⇒ **不是手打的**。

use std::os::raw::{c_int, c_void};

/// NLMSG_ALIGNTO —— netlink 对齐单位。
const NLMSG_ALIGNTO: usize = 4;
/// NLMSG_MIN_TYPE —— 最小消息类型（GENL_ID_CTRL 就是它）。
const NLMSG_MIN_TYPE: u16 = 0x10;
/// GENL_ID_CTRL —— 通用 netlink 的**控制族**。
const GENL_ID_CTRL: u16 = NLMSG_MIN_TYPE;
/// CTRL_CMD_GETFAMILY —— 「这个族叫什么？」
const CTRL_CMD_GETFAMILY: u8 = 3;
/// CTRL_ATTR_FAMILY_ID —— 回复里的族 id。
const CTRL_ATTR_FAMILY_ID: u16 = 1;
/// CTRL_ATTR_FAMILY_NAME —— 请求里的族名。
const CTRL_ATTR_FAMILY_NAME: u16 = 2;
/// NL80211_CMD_GET_SCAN —— 取扫描结果（dump ＝ 内核缓存）。
const NL80211_CMD_GET_SCAN: u8 = 32;
/// NL80211_CMD_NEW_SCAN_RESULTS —— dump 的每一条结果。
const NL80211_CMD_NEW_SCAN_RESULTS: u8 = 34;
/// NL80211_ATTR_BSS —— 一条 BSS 条目。
const NL80211_ATTR_BSS: u16 = 47;
/// NL80211_BSS_INFORMATION_ELEMENTS —— BSS 里的信息元素（SSID 在里面）。
const NL80211_BSS_INFORMATION_ELEMENTS: u16 = 6;
/// NL80211_BSS_STATUS —— BSS 的连接状态。
const NL80211_BSS_STATUS: u16 = 9;
/// NL80211_BSS_STATUS_ASSOCIATED —— 「已关联」＝ 当前连着的那个。
const NL80211_BSS_STATUS_ASSOCIATED: u32 = 1;
/// NLM_F_REQUEST —— 请求。
const NLM_F_REQUEST: u16 = 0x01;
/// NLM_F_DUMP —— 取全部（而不是一条）。
const NLM_F_DUMP: u16 = 0x300;
/// NLMSG_DONE —— dump 结束标记。
const NLMSG_DONE: u16 = 3;
/// NLMSG_ERROR —— 出错。
const NLMSG_ERROR: u16 = 2;

/// netlink 消息头。
#[repr(C)]
struct NlMsgHdr {
    nlmsg_len: u32,
    nlmsg_type: u16,
    nlmsg_flags: u16,
    nlmsg_seq: u32,
    nlmsg_pid: u32,
}

/// netlink 属性头。
#[repr(C)]
struct NlAttr {
    nla_len: u16,
    nla_type: u16,
}

/// 通用 netlink 消息头。
#[repr(C)]
struct GenlMsgHdr {
    cmd: u8,
    version: u8,
    reserved: u16,
}

/// 读当前连着的 WiFi 名（SSID）。
pub fn read_ssid() -> Option<String> {
    unsafe {
        let fd = libc::socket(libc::AF_NETLINK, libc::SOCK_RAW, libc::NETLINK_GENERIC);
        if fd < 0 {
            return None;
        }
        let result = read_ssid_via(fd);
        libc::close(fd);
        result
    }
}

unsafe fn read_ssid_via(fd: c_int) -> Option<String> {
    let mut addr: libc::sockaddr_nl = std::mem::zeroed();
    addr.nl_family = libc::AF_NETLINK as libc::sa_family_t;
    addr.nl_pid = 0;
    addr.nl_groups = 0;
    if libc::bind(
        fd,
        &addr as *const _ as *const libc::sockaddr,
        std::mem::size_of::<libc::sockaddr_nl>() as u32,
    ) < 0
    {
        return None;
    }
    let family = resolve_family(fd)?;
    dump_scan_for_associated_ssid(fd, family)
}

/// 问出 nl80211 的族 id（netlink 的族 id 是动态分配的 ⇒ ⇒ 不能写死）。
unsafe fn resolve_family(fd: c_int) -> Option<u16> {
    let name = b"nl80211\0";
    let mut payload: Vec<u8> = Vec::new();
    payload.extend_from_slice(&[CTRL_CMD_GETFAMILY, 1, 0, 0]);
    let attr_len = 4 + name.len();
    payload.extend_from_slice(&(attr_len as u16).to_ne_bytes());
    payload.extend_from_slice(&CTRL_ATTR_FAMILY_NAME.to_ne_bytes());
    payload.extend_from_slice(name);
    align_to_4(&mut payload);

    let mut msg: Vec<u8> = Vec::new();
    msg.extend_from_slice(&((16 + payload.len()) as u32).to_ne_bytes());
    msg.extend_from_slice(&GENL_ID_CTRL.to_ne_bytes());
    msg.extend_from_slice(&NLM_F_REQUEST.to_ne_bytes());
    msg.extend_from_slice(&1u32.to_ne_bytes());
    msg.extend_from_slice(&0u32.to_ne_bytes());
    msg.extend_from_slice(&payload);

    if libc::send(fd, msg.as_ptr() as *const c_void, msg.len(), 0) < 0 {
        return None;
    }

    let mut buf = vec![0u8; 8192];
    let n = libc::recv(fd, buf.as_mut_ptr() as *mut c_void, buf.len(), 0);
    if n <= 0 {
        return None;
    }
    parse_family_id(&buf[..n as usize])
}

/// 从回复里取 CTRL_ATTR_FAMILY_ID。
fn parse_family_id(buf: &[u8]) -> Option<u16> {
    if buf.len() < 16 + 4 {
        return None;
    }
    let hdr = unsafe { std::ptr::read_unaligned(buf.as_ptr() as *const NlMsgHdr) };
    let end = (hdr.nlmsg_len as usize).min(buf.len());
    let mut off = 16 + 4;
    while off + 4 <= end {
        let attr = unsafe { std::ptr::read_unaligned(buf.as_ptr().add(off) as *const NlAttr) };
        let len = attr.nla_len as usize;
        if len < 4 {
            break;
        }
        if attr.nla_type == CTRL_ATTR_FAMILY_ID && off + 6 <= end {
            return Some(u16::from_ne_bytes([buf[off + 4], buf[off + 5]]));
        }
        off += align_to_4_usize(len);
    }
    None
}

/// dump 扫描结果 ⇒ ⇒ 找「已关联」那一条的 SSID。
unsafe fn dump_scan_for_associated_ssid(fd: c_int, family: u16) -> Option<String> {
    let mut msg: Vec<u8> = Vec::new();
    msg.extend_from_slice(&20u32.to_ne_bytes());
    msg.extend_from_slice(&family.to_ne_bytes());
    msg.extend_from_slice(&(NLM_F_REQUEST | NLM_F_DUMP).to_ne_bytes());
    msg.extend_from_slice(&2u32.to_ne_bytes());
    msg.extend_from_slice(&0u32.to_ne_bytes());
    msg.extend_from_slice(&[NL80211_CMD_GET_SCAN, 0, 0, 0]);

    if libc::send(fd, msg.as_ptr() as *const c_void, msg.len(), 0) < 0 {
        return None;
    }

    let mut buf = vec![0u8; 16384];
    loop {
        let n = libc::recv(fd, buf.as_mut_ptr() as *mut c_void, buf.len(), 0);
        if n <= 0 {
            return None;
        }
        let n = n as usize;
        let mut off = 0usize;
        while off + 16 <= n {
            let hdr = std::ptr::read_unaligned(buf.as_ptr().add(off) as *const NlMsgHdr);
            let len = hdr.nlmsg_len as usize;
            if len < 16 {
                return None;
            }
            let msg_end = (off + len).min(n);
            if hdr.nlmsg_type == NLMSG_DONE || hdr.nlmsg_type == NLMSG_ERROR {
                return None;
            }
            if off + 20 <= msg_end {
                let genl =
                    std::ptr::read_unaligned(buf.as_ptr().add(off + 16) as *const GenlMsgHdr);
                if genl.cmd == NL80211_CMD_NEW_SCAN_RESULTS {
                    if let Some(s) = ssid_from_new_scan_results(&buf[off + 20..msg_end]) {
                        return Some(s);
                    }
                }
            }
            off += align_to_4_usize(len);
        }
    }
}

/// 一条 NL80211_CMD_NEW_SCAN_RESULTS ⇒ ⇒ 找「已关联」那一条的 SSID。
fn ssid_from_new_scan_results(attrs: &[u8]) -> Option<String> {
    let mut off = 0usize;
    while off + 4 <= attrs.len() {
        let attr = unsafe { std::ptr::read_unaligned(attrs.as_ptr().add(off) as *const NlAttr) };
        let len = attr.nla_len as usize;
        if len < 4 {
            break;
        }
        if attr.nla_type == NL80211_ATTR_BSS {
            let end = (off + len).min(attrs.len());
            if end > off + 4 {
                if let Some(s) = ssid_from_bss(&attrs[off + 4..end]) {
                    return Some(s);
                }
            }
        }
        off += align_to_4_usize(len);
    }
    None
}

/// 一条 BSS ⇒ ⇒ 状态是「已关联」时取它的 SSID。
fn ssid_from_bss(bss: &[u8]) -> Option<String> {
    let mut status: Option<u32> = None;
    let mut ies: Option<&[u8]> = None;
    let mut off = 0usize;
    while off + 4 <= bss.len() {
        let attr = unsafe { std::ptr::read_unaligned(bss.as_ptr().add(off) as *const NlAttr) };
        let len = attr.nla_len as usize;
        if len < 4 {
            break;
        }
        let start = off + 4;
        let end = (off + len).min(bss.len());
        match attr.nla_type {
            NL80211_BSS_STATUS => {
                if end >= start + 4 {
                    status = Some(u32::from_ne_bytes([
                        bss[start],
                        bss[start + 1],
                        bss[start + 2],
                        bss[start + 3],
                    ]));
                }
            }
            NL80211_BSS_INFORMATION_ELEMENTS => {
                if end >= start {
                    ies = Some(&bss[start..end]);
                }
            }
            _ => {}
        }
        off += align_to_4_usize(len);
    }
    if status != Some(NL80211_BSS_STATUS_ASSOCIATED) {
        return None;
    }
    ssid_from_ies(ies?)
}

/// 信息元素 ⇒ ⇒ **tag 0** 就是 SSID。
fn ssid_from_ies(ies: &[u8]) -> Option<String> {
    let mut off = 0usize;
    while off + 2 <= ies.len() {
        let tag = ies[off];
        let len = ies[off + 1] as usize;
        if off + 2 + len > ies.len() {
            break;
        }
        if tag == 0 {
            let text = String::from_utf8_lossy(&ies[off + 2..off + 2 + len])
                .trim()
                .to_string();
            if !text.is_empty() {
                return Some(text);
            }
        }
        off += 2 + len;
    }
    None
}

fn align_to_4(v: &mut Vec<u8>) {
    while v.len() % NLMSG_ALIGNTO != 0 {
        v.push(0);
    }
}

fn align_to_4_usize(n: usize) -> usize {
    (n + NLMSG_ALIGNTO - 1) & !(NLMSG_ALIGNTO - 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_ssid_is_the_tag_zero_information_element() {
        // 一段真实的 IE 片段：tag 1（速率）＋ tag 0（SSID）。
        let ies = [0x01u8, 0x04, 0x82, 0x84, 0x8b, 0x96, 0x00, 0x06, b'H', b'o', b'm', b'e', b'W', b'i', b'F', b'i'];
        assert_eq!(ssid_from_ies(&ies).as_deref(), Some("HomeWiFi"));
    }

    #[test]
    fn an_empty_ssid_reads_as_none_not_as_a_guess() {
        assert_eq!(ssid_from_ies(&[0x00, 0x00]), None);
    }

    #[test]
    fn a_truncated_element_does_not_read_past_the_buffer() {
        assert_eq!(ssid_from_ies(&[0x00, 0x20, b'A']), None);
    }
}
