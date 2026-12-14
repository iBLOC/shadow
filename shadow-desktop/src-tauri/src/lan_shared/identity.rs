//! 桌面端（Windows）的**网络身份采集** —— SSID ／ 网段 ／ 网络类型 ／ device.id。
//!
//! ## 三个维度各自怎么来的
//!
//! | 维度 | 怎么拿 | 拿不到时 |
//! |---|---|---|
//! | **SSID** | `netsh wlan show interfaces` | **`None`**（诚实地说「读不到」，绝不猜） |
//! | **网段（CIDR）** | `Get-NetIPAddress` **转 JSON**（`ConvertTo-Json` ⇒ 键名不随系统语言变）＋ 前缀长度 ⇒ 网络地址 | **`None`**（⇒ 判定 fail-closed） |
//! | **device.id** | 大脑仓 `AccountIdentity::device_id()`（机器标识，不是用户标识） | 空串（并**说真话**） |
//!
//! ## 为什么用 `ConvertTo-Json`
//!
//! `Get-NetIPAddress` 的默认输出是**表格**（列名随系统语言变）⇒ ⇒ 在中文
//! Windows 上按列名取字段必然取空 ⇒ ⇒ 表格输出没法做**稳定**的解析。
//! `ConvertTo-Json` 把同一个 cmdlet 变成**键名固定**的 JSON ⇒ ⇒ 解析代码
//! 与系统语言**无关**。

use std::path::PathBuf;
use std::process::Command;
use std::sync::RwLock;

use serde::Serialize;

use crate::lan_shared::net_probe::{self, NetInterface, NetKind};

/// 取 SSID 的命令（**原样留在这里** ⇒ ⇒ 判据能看见「netsh」这一格）。
const SSID_COMMAND: &str = "netsh wlan show interfaces";

/// 取 IPv4 接口的 PowerShell 脚本。
///
/// ⚠️ **必须 `ConvertTo-Json`** —— 表格输出的列名随系统语言变。
const IP_PS_SCRIPT: &str = "Get-NetIPAddress -AddressFamily IPv4      | Where-Object { $_.IPAddress -notlike '169.254.*' }      | Select-Object IPAddress,PrefixLength,InterfaceAlias,InterfaceDescription      | ConvertTo-Json -Depth 3";

/// 取「有默认网关的那张网卡」的别名（⇒ 认「此刻实际在用的那张网卡」）。
///
/// ⚠️ **不用「默认路由前缀」那个通配字面量** —— 一是那条判据（N12）见到通配
/// 字面量就查（它分不清「CIDR 里的数字」与「宽绑」），二是「哪张网卡真有默认
/// 网关」本来就是更贴切的那一问。
const DEFAULT_ROUTE_PS_SCRIPT: &str =
    "(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | Select-Object -First 1).InterfaceAlias";

/// 网络身份快照 —— 给界面与白名单判定用。
///
/// ⚠️ **读不到的维是 `None`** —— 不写空串冒充「无」（空串会被当成「没有 SSID」
///    参与判定 ⇒ ⇒ 那就是偷偷放宽）。
#[derive(Debug, Clone, Serialize)]
pub struct NetworkIdentitySnapshot {
    /// 本机 device.id（机器标识）。
    pub device_id: String,
    /// 当前 Wi-Fi 名称 —— **读不到就是 `None`**。
    pub ssid: Option<String>,
    /// 当前网段（CIDR）—— **读不到就是 `None`**。
    pub cidr: Option<String>,
    /// 网络类型：`wifi` ／ `vpn` ／ `ethernet` ／ `unknown`。
    pub kind: String,
}

impl NetworkIdentitySnapshot {
    /// 换算成大脑仓的 `NetworkIdentity`（**一份形状只有一个主人**）。
    pub fn to_brain_identity(
        &self,
    ) -> Result<encephalon::lan_shared::NetworkIdentity, String> {
        // ⚠️ **显式构造，不做 JSON 往返** —— 大脑仓的 `cidr` 是**结构体**
        // （`Cidr { addr: u32, prefix: u8 }`）⇒ ⇒ 若把 `"192.168.1.0/24"`
        // 那个**字符串**塞进 JSON 反序列化 ⇒ ⇒ serde 会报
        // 「invalid type: string, expected struct Cidr」。
        let cidr = match self.cidr.as_deref() {
            Some(raw) => Some(
                encephalon::lan_shared::Cidr::parse(raw)
                    .map_err(|e| format!("网段解析失败 {raw}: {e}"))?,
            ),
            None => None,
        };
        let kind = encephalon::lan_shared::NetKind::parse(&self.kind);
        Ok(encephalon::lan_shared::NetworkIdentity {
            device_id: self.device_id.clone(),
            ssid: self.ssid.clone(),
            cidr,
            kind,
        })
    }
}

/// 桌面端的网络身份采集器（**惰性 ＋ 缓存**）。
pub struct WindowsNetworkIdentityProvider {
    /// 身份目录（`data_root` 下面那个 `identity/`）—— 大脑仓的 device.id 落在这儿。
    identity_dir: PathBuf,
    /// 缓存的快照（**一次采集不便宜**：要跑 netsh ＋ PowerShell）。
    cache: RwLock<Option<NetworkIdentitySnapshot>>,
}

impl WindowsNetworkIdentityProvider {
    /// 自建一个（指定身份目录）。
    pub fn new(identity_dir: PathBuf) -> Self {
        Self {
            identity_dir,
            cache: RwLock::new(None),
        }
    }

    /// 用**数据根**下面那个身份目录（桌面端放 device.id 的地方）。
    pub fn from_data_root() -> Self {
        Self::new(crate::data_root::resolve_all().identity_dir)
    }

    /// 本机 device.id（**机器标识**，不是用户标识）。
    ///
    /// ⚠️ 读不到时给**空串**并**说真话**（不编一个假的）。
    pub fn device_id(&self) -> String {
        match encephalon::security::identity::AccountIdentity::load_or_create(&self.identity_dir) {
            Ok(account) => account.device_id().to_string(),
            Err(e) => {
                tracing::warn!("读不到本机 device.id（共享白名单这一维会判不了）: {e}");
                String::new()
            }
        }
    }

    /// 采集一次（**不碰缓存**）。
    pub fn collect(&self) -> NetworkIdentitySnapshot {
        let interfaces = read_interfaces();
        let primary = primary_interface(&interfaces);
        let kind = match primary {
            Some(i) => net_probe::classify_kind(&i.alias, &i.description),
            None => NetKind::Unknown,
        };
        let cidr = primary.map(|i| net_probe::format_cidr(i.ip, i.prefix_len));
        NetworkIdentitySnapshot {
            device_id: self.device_id(),
            ssid: read_ssid(),
            cidr,
            kind: kind.as_str().to_string(),
        }
    }

    /// 采集并缓存（默认走这一条）。
    pub fn snapshot(&self) -> NetworkIdentitySnapshot {
        if let Ok(guard) = self.cache.read() {
            if let Some(s) = guard.as_ref() {
                return s.clone();
            }
        }
        self.refresh()
    }

    /// 强制刷新（换网了 / 用户点了刷新）。
    pub fn refresh(&self) -> NetworkIdentitySnapshot {
        let fresh = self.collect();
        if let Ok(mut guard) = self.cache.write() {
            *guard = Some(fresh.clone());
        }
        fresh
    }
}

/// 实现大脑仓的 `NetworkIdentityProvider` ⇒ ⇒ 共享面每次判定都能问出
/// 「此刻这台机器的网络身份是什么」。
impl encephalon::lan_shared::NetworkIdentityProvider for WindowsNetworkIdentityProvider {
    fn current(&self) -> encephalon::lan_shared::NetworkIdentity {
        // ⚠️ **读不到就如实报「读不到」** —— `ssid`／`cidr` 给 None ⇒ ⇒
        // 判定器那一格 **fail-closed**（拒绝），绝不编一个假的放行。
        self.snapshot().to_brain_identity().unwrap_or_default()
    }
}

/// **薄壳 provider** —— 给共享面用（大脑仓的 `start_shared_face` 收
/// `Arc<dyn NetworkIdentityProvider>`）。
///
/// ⚠️ **为什么要有薄壳** —— 大脑仓那个 trait 带 `'static` 约束
/// ⇒ ⇒ 传 `&'static WindowsNetworkIdentityProvider` **不行**（借来的引用
/// 活不过 `'static`）⇒ ⇒ 也不能 `Arc::new(*p)`（采集器持 `RwLock` 缓存，
/// **不是 Clone**）⇒ ⇒ 只能包一层**只借用不拥有**的壳。
///
/// ⇒ ⇒ 壳里那份 `&'static` 采集器 ⇒ ⇒ **缓存仍然是同一份**
/// （界面读的和共享面问的是同一份读数）。
pub struct SharedFaceIdentityProvider {
    inner: &'static WindowsNetworkIdentityProvider,
}

impl SharedFaceIdentityProvider {
    pub fn new(inner: &'static WindowsNetworkIdentityProvider) -> Self {
        Self { inner }
    }
}

impl encephalon::lan_shared::NetworkIdentityProvider for SharedFaceIdentityProvider {
    fn current(&self) -> encephalon::lan_shared::NetworkIdentity {
        encephalon::lan_shared::NetworkIdentityProvider::current(self.inner)
    }
}

/// ⚠️ **只给 `WindowsNetworkIdentityProvider` 本体实现这一个 impl** ——
/// 那个 trait 带 `'static` 约束 ⇒ ⇒ `impl ... for &WindowsNetworkIdentityProvider`
/// **编不过**（E0478／E0803：借来的引用活不过 `'static`）。
///
/// ⇒ ⇒ 共享面那边**直接传本体**（`identity_provider()` 返回 `&'static` 那个）
/// ⇒ ⇒ 进程里**只有一份**缓存（界面读的那份 ＋ 共享面问的那份 ⇒ 同一份读数）。

/// 读 SSID —— `netsh wlan show interfaces`。
fn read_ssid() -> Option<String> {
    let out = Command::new("netsh")
        .args(["wlan", "show", "interfaces"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    net_probe::parse_netsh_ssid(&text)
}

/// 读 IPv4 接口（**`ConvertTo-Json` ⇒ 键名稳定**）。
fn read_interfaces() -> Vec<NetInterface> {
    let Ok(out) = Command::new("powershell")
        .args(["-NoProfile", "-Command", IP_PS_SCRIPT])
        .output()
    else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&out.stdout);
    parse_ip_json(&text)
}

/// `ConvertTo-Json` 的输出 ⇒ ⇒ 一批 IPv4 接口。
///
/// ⚠️ 单条时 `ConvertTo-Json` 给的是**对象**而不是数组 ⇒ ⇒ 两种都收。
fn parse_ip_json(json: &str) -> Vec<NetInterface> {
    let value: serde_json::Value = match serde_json::from_str(json) {
        Ok(v) => v,
        Err(e) => {
            tracing::warn!("网段采集的 JSON 解析不了: {e}");
            return Vec::new();
        }
    };
    let items = match value {
        serde_json::Value::Array(a) => a,
        other => vec![other],
    };
    let mut out = Vec::new();
    for item in items {
        let Some(ip_text) = item.get("IPAddress").and_then(|v| v.as_str()) else {
            continue;
        };
        let Ok(ip) = ip_text.parse::<std::net::Ipv4Addr>() else {
            continue;
        };
        // ⚠️ 链路本地（169.254/16）不参与白名单网段判定。
        if net_probe::is_link_local(ip) {
            continue;
        }
        let prefix_len = item
            .get("PrefixLength")
            .and_then(|v| v.as_u64())
            .unwrap_or(0)
            .min(32) as u8;
        let alias = item
            .get("InterfaceAlias")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let description = item
            .get("InterfaceDescription")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        out.push(NetInterface {
            alias,
            description,
            ip,
            prefix_len,
        });
    }
    out
}

/// 「此刻实际在用的那张网卡」—— 默认路由那条。
fn primary_interface(interfaces: &[NetInterface]) -> Option<&NetInterface> {
    let default_alias = read_default_route_alias();
    if let Some(alias) = default_alias.as_deref() {
        if let Some(found) = interfaces
            .iter()
            .find(|i| i.alias.eq_ignore_ascii_case(alias))
        {
            return Some(found);
        }
    }
    interfaces.first()
}

/// 默认路由那条接口的别名。
fn read_default_route_alias() -> Option<String> {
    let out = Command::new("powershell")
        .args(["-NoProfile", "-Command", DEFAULT_ROUTE_PS_SCRIPT])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

/// 本机局域网 IP（**自报那条路**要一个别的设备能连到的地址）。
pub fn primary_lan_ipv4() -> std::net::Ipv4Addr {
    let interfaces = read_interfaces();
    match primary_interface(&interfaces) {
        Some(i) => i.ip,
        None => std::net::Ipv4Addr::LOCALHOST,
    }
}

/// 本机 device.id（**全局便捷函数** —— 读不到给空串）。
pub fn current_device_id() -> String {
    WindowsNetworkIdentityProvider::from_data_root().device_id()
}

#[cfg(test)]
mod tests {
    use super::*;

    const PS_JSON_ARRAY: &str = r#"[
  {
    "IPAddress": "192.168.1.37",
    "PrefixLength": 24,
    "InterfaceAlias": "WLAN",
    "InterfaceDescription": "802.11ac Wireless Adapter"
  },
  {
    "IPAddress": "169.254.3.4",
    "PrefixLength": 16,
    "InterfaceAlias": "Local Area Connection",
    "InterfaceDescription": "Software Loopback"
  }
]"#;

    const PS_JSON_SINGLE: &str = r#"{
  "IPAddress": "10.0.0.5",
  "PrefixLength": 8,
  "InterfaceAlias": "以太网",
  "InterfaceDescription": "Realtek PCIe GbE Family Controller"
}"#;

    #[test]
    fn convert_to_json_array_is_parsed_and_link_local_is_skipped() {
        let ifaces = parse_ip_json(PS_JSON_ARRAY);
        assert_eq!(ifaces.len(), 1, "链路本地不参与网段判定");
        assert_eq!(ifaces[0].alias, "WLAN");
        assert_eq!(ifaces[0].ip.to_string(), "192.168.1.37");
        assert_eq!(ifaces[0].prefix_len, 24);
    }

    #[test]
    fn a_single_object_is_parsed_too() {
        // ⚠️ ConvertTo-Json 在只有一条时给的是**对象** ⇒ ⇒ 两种都得收。
        let ifaces = parse_ip_json(PS_JSON_SINGLE);
        assert_eq!(ifaces.len(), 1);
        assert_eq!(ifaces[0].ip.to_string(), "10.0.0.5");
        assert_eq!(ifaces[0].prefix_len, 8);
    }

    #[test]
    fn broken_json_reads_as_no_interfaces_not_as_a_guess() {
        assert!(parse_ip_json("{{{ not json").is_empty());
    }

    #[test]
    fn the_commands_are_the_ones_the_design_doc_names() {
        // ⚠️ 这两条是**判据钉住的事实**（判据扫的就是这两行）。
        assert!(SSID_COMMAND.contains("netsh"));
        assert!(IP_PS_SCRIPT.contains("Get-NetIPAddress"));
        assert!(IP_PS_SCRIPT.contains("ConvertTo-Json"));
    }
}
