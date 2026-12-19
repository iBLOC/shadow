//! 桌面端的**网络身份采集** —— SSID ／ 网段 ／ 网络类型 ／ device.id。
//!
//! ## 三个维度各自怎么来的
//!
//! | 维度 | 怎么拿 | 拿不到时 |
//! |---|---|---|
//! | **SSID** | **原生 API**（Windows：Win32 WLAN API；Linux：nl80211） | **`None`**（诚实地说「读不到」，绝不猜） |
//! | **网段（CIDR）** | **`if-addrs`**（跨平台）＋ 前缀长度 ⇒ 网络地址 | **`None`**（⇒ 判定 fail-closed） |
//! | **device.id** | 大脑仓 `AccountIdentity::device_id()`（机器标识，不是用户标识） | 空串（并**说真话**） |
//!
//! ## ⚠️ 为什么不再用外部命令
//!
//! 旧口径用 `powershell`（网卡 IP ／ 默认路由别名）＋ `netsh`（SSID）
//! ⇒ ⇒ 每次启动都让 Windows **各开一扇黑框**（用户逐字：「启动时要弹出四五次命令窗口」）
//! ⇒ ⇒ 而且 `netsh` 的输出是**本地化文本** ⇒ ⇒ 中文 Windows 上 SSID 那一维**一直读不到**。
//!
//! ⇒ ⇒ 现在三个维度**全部走原生读数**（`lan_shared::net_native`）—— **一个子进程都不起**。

use std::path::PathBuf;
use std::sync::RwLock;

use serde::Serialize;

use crate::lan_shared::net_native;
use crate::lan_shared::net_probe::{self, NetInterface, NetKind};

// ⚠️ **这里没有「命令」了** —— 三个维度各自走**原生读数**（`net_native`）：
// 网卡与地址 ＝ `if-addrs`；默认路由那张网卡 ＝ 分平台后端（Windows：
// `GetIpForwardTable2`；Linux：只读 `/proc/net/route`）；SSID ＝ Win32 WLAN API／nl80211。
//
// ⇒ ⇒ **启动路径上这一族读数一个子进程都不起**（⇒ ⇒ 不再有「弹出命令窗口」）。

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

/// 读 SSID —— **原生 API**（Windows：Win32 WLAN API；Linux：nl80211）。
fn read_ssid() -> Option<String> {
    net_native::read_ssid()
}

/// 读 IPv4 接口 —— **`if-addrs`**（跨平台；Windows 那一支另补别名／描述）。
fn read_interfaces() -> Vec<NetInterface> {
    net_native::read_interfaces()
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

/// 默认路由那条接口的别名 —— **原生读数**（分平台后端）。
fn read_default_route_alias() -> Option<String> {
    net_native::read_default_route_alias()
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

    /// ⚠️ **真机读数**（不是夹具）—— 把三个维度**打印出来**。
    ///
    /// ⇒ ⇒ 用途：改前／改后各跑一遍 ⇒ ⇒ **逐字比对**（网卡列表／默认路由
    ///     别名／SSID／那张真正在用的网卡）。
    /// ⇒ ⇒ **不断言具体值**（具体值随机器变 ⇒ ⇒ 断言它就等于把读数钉死在
    ///     某一台机器上）⇒ ⇒ 只断言**形状不变式**。
    #[test]
    fn the_live_readings_are_printable_and_consistent() {
        let interfaces = read_interfaces();
        let default_alias = read_default_route_alias();
        let ssid = read_ssid();
        let primary = primary_interface(&interfaces);

        // 形状不变式 ❶：默认路由那张网卡**必须在**网卡列表里
        // （对得上 ⇒ ⇒ 别名口径在「读列表」与「读默认路由」两边一致）。
        if let Some(alias) = default_alias.as_deref() {
            assert!(
                interfaces
                    .iter()
                    .any(|i| i.alias.eq_ignore_ascii_case(alias)),
                "默认路由别名 {alias} 不在网卡列表里 ⇒ 别名口径不一致"
            );
        }

        // 形状不变式 ❷：选中的那张网卡**必须**来自列表本身（不许凭空造）。
        if let Some(p) = primary {
            assert!(interfaces.iter().any(|i| i.ip == p.ip && i.alias == p.alias));
        }

        println!("READING_INTERFACES_BEGIN");
        for i in &interfaces {
            println!("IF|{}|{}|{}|{}", i.alias, i.ip, i.prefix_len, i.description);
        }
        println!("READING_INTERFACES_END");
        println!(
            "READING_DEFAULT_ROUTE_ALIAS={}",
            default_alias.as_deref().unwrap_or("<none>")
        );
        println!(
            "READING_PRIMARY={}",
            primary
                .map(|i| format!("{}|{}", i.alias, i.ip))
                .unwrap_or_else(|| "<none>".to_string())
        );
        println!("READING_SSID={}", ssid.as_deref().unwrap_or("<none>"));
    }
}
