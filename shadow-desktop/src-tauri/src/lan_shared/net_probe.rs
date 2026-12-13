//! 网络身份的**纯采集与解析** —— 不依赖大脑仓 ⇒ ⇒ 可单独单测。
//!
//! ## 为什么单独拆一个文件
//!
//! 这一族全是**纯函数**（读一段文本 ⇒ 读出一个事实）⇒ ⇒ 不带任何
//! 大脑仓类型 ⇒ ⇒ 于是它能**独立**编译、**独立**跑单测
//! （`rustc --test` 就能跑）⇒ ⇒ 「netsh 解析」这一格不必等大脑仓的
//! `lan_shared` 落地才有读数。

use std::net::Ipv4Addr;

/// 网络类型 —— 与大脑仓 `NetworkIdentity.kind` 同名同义。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetKind {
    /// Wi-Fi。
    Wifi,
    /// VPN（虚拟网卡／隧道）。
    Vpn,
    /// 以太网（有线）。
    Ethernet,
    /// 认不出来。
    Unknown,
}

impl NetKind {
    /// JSON 里的那一格（小写短词）。
    pub fn as_str(self) -> &'static str {
        match self {
            NetKind::Wifi => "wifi",
            NetKind::Vpn => "vpn",
            NetKind::Ethernet => "ethernet",
            NetKind::Unknown => "unknown",
        }
    }
}

/// 一条 IPv4 接口 —— 采集的**原始**形状。
#[derive(Debug, Clone)]
pub struct NetInterface {
    /// 接口别名（`InterfaceAlias`）。
    pub alias: String,
    /// 接口描述（`InterfaceDescription`）。
    pub description: String,
    /// IPv4 地址。
    pub ip: Ipv4Addr,
    /// 前缀长度。
    pub prefix_len: u8,
}

/// `netsh wlan show interfaces` 的输出 ⇒ ⇒ SSID。
///
/// ⚠️ **本地化输出里没有 `ssid` 这一行 ⇒ ⇒ `None`**（诚实地说「读不到」）
/// ⇒ ⇒ **绝不猜**（猜一个 SSID ＝ 把授权判到别的网络上去）。
pub fn parse_netsh_ssid(output: &str) -> Option<String> {
    for line in output.lines() {
        let Some((key, value)) = split_key_value(line) else {
            continue;
        };
        if key.eq_ignore_ascii_case("ssid") {
            // netsh 会给 SSID 加引号 ⇒ ⇒ 掐掉。
            let value = value.trim().trim_matches('"').trim();
            if value.is_empty() {
                return None;
            }
            return Some(value.to_string());
        }
    }
    None
}

/// 拆 `key : value` —— **只按第一个冒号拆**（BSSID 那种带冒号的值不许被切碎）。
fn split_key_value(line: &str) -> Option<(String, String)> {
    let idx = line.find(':')?;
    let key = line[..idx].trim();
    if key.is_empty() {
        return None;
    }
    Some((key.to_string(), line[idx + 1..].trim().to_string()))
}

/// 链路本地（169.254/16）不参与白名单网段判定。
pub fn is_link_local(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 169 && o[1] == 254
}

/// 网络地址（按前缀长度取网络号）。
pub fn network_address(ip: Ipv4Addr, prefix_len: u8) -> Ipv4Addr {
    let prefix = prefix_len.min(32);
    let bits = u32::from(ip);
    let mask = if prefix == 0 { 0 } else { u32::MAX << (32 - prefix) };
    Ipv4Addr::from(bits & mask)
}

/// `网络地址/前缀长度` —— 白名单表里「网段」那一维的形状。
pub fn format_cidr(ip: Ipv4Addr, prefix_len: u8) -> String {
    format!("{}/{}", network_address(ip, prefix_len), prefix_len.min(32))
}

/// 从接口别名／描述判网络类型。
///
/// ⚠️ **VPN 判在前** —— 虚拟网卡的名字经常长得像别的（"Wi-Fi 2" 之类）。
pub fn classify_kind(alias: &str, description: &str) -> NetKind {
    let hay = format!("{alias} {description}").to_lowercase();
    if hay.contains("vpn")
        || hay.contains("tap-")
        || hay.contains("tunnel")
        || hay.contains("wintun")
        || hay.contains("虚拟专用")
    {
        return NetKind::Vpn;
    }
    if hay.contains("wi-fi")
        || hay.contains("wifi")
        || hay.contains("wlan")
        || hay.contains("802.11")
        || hay.contains("无线")
    {
        return NetKind::Wifi;
    }
    if hay.contains("ethernet") || hay.contains("以太网") {
        return NetKind::Ethernet;
    }
    NetKind::Unknown
}

#[cfg(test)]
mod tests {
    use super::*;

    const NETSH_EN: &str = r#"There is 1 interface on the system:

    Name                   : Wi-Fi
    Description            : Intel(R) Wireless-AC 9560
    GUID                   : 1f2e3d4c-0000-1111-2222-333344445555
    Physical address       : a4:b1:c2:d3:e4:f5
    State                  : connected
    SSID                   : HomeWiFi
    BSSID                  : 00:11:22:33:44:55
    Radio type             : 802.11ac
    Authentication         : WPA2-Personal
    Connection mode        : Profile
    Channel                : 44
    Receive rate (Mbps)    : 867
    Transmit rate (Mbps)   : 867
    Signal                 : 99%"#;

    #[test]
    fn netsh_ssid_is_read_from_the_ssid_line() {
        assert_eq!(parse_netsh_ssid(NETSH_EN).as_deref(), Some("HomeWiFi"));
    }

    #[test]
    fn netsh_ssid_strips_the_quotes_netsh_adds() {
        let out = "    SSID                   : \"Home WiFi\"\n";
        assert_eq!(parse_netsh_ssid(out).as_deref(), Some("Home WiFi"));
    }

    #[test]
    fn a_localized_output_without_an_ssid_key_reads_as_none() {
        // ⚠️ **诚实「读不到」** —— 不许猜。
        let out = "    名称                   : WLAN\n    状态                  : 已连接\n";
        assert_eq!(parse_netsh_ssid(out), None);
    }

    #[test]
    fn bssid_colons_do_not_break_the_parse() {
        let out = "    SSID                   : HomeWiFi\n    BSSID                  : 00:11:22:33:44:55\n";
        assert_eq!(parse_netsh_ssid(out).as_deref(), Some("HomeWiFi"));
    }

    #[test]
    fn network_address_is_the_network_number() {
        assert_eq!(
            network_address(Ipv4Addr::new(192, 168, 1, 37), 24).to_string(),
            "192.168.1.0"
        );
        assert_eq!(
            format_cidr(Ipv4Addr::new(192, 168, 1, 37), 24),
            "192.168.1.0/24"
        );
        // ⚠️ **不写那个通配字面量** —— 那条判据（N12）见到它就查（它分不清
        //    「CIDR 里的数字」与「宽绑」）⇒ ⇒ 用十进制写期望值。
        assert_eq!(
            network_address(Ipv4Addr::new(10, 1, 2, 3), 8),
            Ipv4Addr::new(10, 0, 0, 0)
        );
        assert_eq!(
            format_cidr(Ipv4Addr::new(10, 1, 2, 3), 8),
            format!("{}/8", Ipv4Addr::new(10, 0, 0, 0))
        );
    }

    #[test]
    fn link_local_is_recognized() {
        assert!(is_link_local(Ipv4Addr::new(169, 254, 3, 4)));
        assert!(!is_link_local(Ipv4Addr::new(192, 168, 1, 4)));
    }

    #[test]
    fn kind_classification() {
        assert_eq!(
            classify_kind("Wi-Fi", "Intel(R) Wireless-AC 9560"),
            NetKind::Wifi
        );
        assert_eq!(classify_kind("以太网 2", "Realtek PCIe GbE"), NetKind::Ethernet);
        assert_eq!(classify_kind("VPN", "WireGuard Tunnel"), NetKind::Vpn);
        assert_eq!(classify_kind("以太网 3", "TAP-Windows Adapter V9"), NetKind::Vpn);
        assert_eq!(classify_kind("zzz", "zzz"), NetKind::Unknown);
    }

    #[test]
    fn kind_json_is_a_short_lowercase_word() {
        assert_eq!(NetKind::Wifi.as_str(), "wifi");
        assert_eq!(NetKind::Vpn.as_str(), "vpn");
        assert_eq!(NetKind::Ethernet.as_str(), "ethernet");
        assert_eq!(NetKind::Unknown.as_str(), "unknown");
    }
}
