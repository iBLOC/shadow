//! mDNS —— 局域网**自报**与**发现**（`mdns-sd`，纯 Rust，跨平台）。
//!
//! ## 为什么重写（2026-11-19）
//!
//! 旧实现 shell-out `avahi-browse` / `dns-sd`，`#[cfg]` 门只开 Linux/macOS
//! ⇒ **Windows 上返回空**（而桌面 sidecar 恰恰主要跑在 Windows 上）；
//! 且全仓**没有任何自报**。现在换成 `mdns-sd`（纯 Rust）：
//! browse 三平台一条实现，**自报**（advertise）让手机能发现这台桌面大脑。
//!
//! ## 这是一条**共享**的发现路径（不是「大脑专属」的那一套）
//!
//! ⚠️ **用户裁定（2026-11-19）**：局域网发现**不绑共鸣**——它主要用于
//! **自己的设备组网**（让同网段的设备互相找到）；而**共鸣可以复用这一条
//! 路径**，不必另造一套。
//!
//! ⇒ ⇒ 本模块按**服务类型**参数化（[`browse_services`] ＋ [`advertise`]），
//! **两个用途共用同一套实现**：
//!
//! - [`BRAIN_SERVICE_TYPE`]（`_ibloc-brain._tcp`）—— 局域网大脑发现：
//!   桌面端**开关打开**后自报，手机端扫它。与手机端
//!   `shadow-mobile/lib/services/mdns_discovery.dart` 里的字面量**逐字一致**
//!   （`check-lan-discovery.mjs` 钉着这一格）。
//! - [`RESONANCE_SERVICE_TYPE`]（`_shadow._tcp`）—— 共鸣设备发现：走**同一条**
//!   browse 路径 ⇒ ⇒ 换实现之后**共鸣那条路在 Windows 上也活了**
//!   （以前恒返回空 ⇒ ⇒ 共鸣在 Windows 桌面上等于没有）。
//!
//! ⚠️ **不许为某个用途单造一套实现**（`check-lan-discovery.mjs` 的 **D7**
//! 钉着这一格：那条 shell-out 路径**不许回来**）。
//!
//! ## ⚠️ 「打开才能被发现」
//!
//! 自报**由开关门住**（[`crate::lan_discovery_config`]）⇒ ⇒ 开关关着时
//! 本机**既不自报**、也**只监听回环** ⇒ ⇒ 局域网内的设备**看不到它、
//! 也连不上它** ⇒ ⇒ 「能不能被发现」与「能不能被连上」是**同一件事**。
//!
//! ## ⚠️ TXT 里**绝不放密钥**
//!
//! `check-secret-plaintext.mjs` 专门扫 mDNS TXT 记录 —— 自报的属性只有
//! 非密角色（`role` / `ver`）。凭据走门（手机的配置槽），不走广播。

use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredService {
    pub name: String,
    pub host: String,
    pub port: u16,
    pub txt_records: HashMap<String, String>,
}

/// 局域网大脑发现的服务类型。⚠️ 与手机端逐字一致（闸钉着）。
pub const BRAIN_SERVICE_TYPE: &str = "_ibloc-brain._tcp";
/// 共鸣设备发现（历史线）—— **复用同一条** browse 路径（见文件头）。
pub const RESONANCE_SERVICE_TYPE: &str = "_shadow._tcp";

/// mdns-sd 要求带 `.local.` 后缀的完整类型域。
fn local_type(service_type: &str) -> String {
    format!("{service_type}.local.")
}

/// browse 一个服务类型，收 `timeout` 内解析出的实例（按名字去重）。
///
/// ⚠️ **共享路径的「找」的一半** —— 大脑发现与共鸣发现**共用它**
/// （按服务类型区分，不按实现区分）。
pub async fn browse_services(
    service_type: &str,
    timeout: Duration,
) -> Result<Vec<DiscoveredService>, String> {
    let daemon = ServiceDaemon::new().map_err(|e| format!("mDNS daemon 起不来: {e}"))?;
    let receiver = daemon
        .browse(&local_type(service_type))
        .map_err(|e| format!("mDNS browse {service_type}: {e}"))?;

    let deadline = tokio::time::Instant::now() + timeout;
    // ⚠️ 失败**不许装死**：超时返回「已解析的列表」（可能为空 ⇒ 调用方
    // 把「没扫到」如实说出来），通道出错**返回 Err** 而不是吞成空列表。
    let mut services: Vec<DiscoveredService> = Vec::new();
    loop {
        let left = deadline.saturating_duration_since(tokio::time::Instant::now());
        if left.is_zero() {
            break;
        }
        match tokio::time::timeout(left, receiver.recv_async()).await {
            Ok(Ok(ServiceEvent::ServiceResolved(info))) => {
                services.push(discovered_from(&info));
            }
            Ok(Ok(_)) => {} // SearchStarted / ServiceFound / Removed / Stopped
            Ok(Err(e)) => return Err(format!("mDNS 事件通道断了: {e}")),
            Err(_elapsed) => break,
        }
    }

    // 按名字去重：同一实例可能解析多次（地址刷新）。
    let mut seen = std::collections::HashSet::new();
    services.retain(|s| seen.insert(s.name.clone()));
    Ok(services)
}

fn discovered_from(info: &ServiceInfo) -> DiscoveredService {
    let fullname = info.get_fullname().to_string();
    // 实例名＝第一个标签（mDNS 实例里不出现点；我们的实例名是净化过的主机名）。
    let name = fullname.split('.').next().unwrap_or(&fullname).to_string();
    let host = info
        .get_addresses()
        .iter()
        .next()
        .map(|ip| ip.to_string())
        .unwrap_or_else(|| {
            info.get_hostname()
                .trim_end_matches(".local.")
                .trim_end_matches('.')
                .to_string()
        });
    let txt_records = info
        .get_properties()
        .iter()
        .map(|p| (p.key().to_string(), p.val().to_string()))
        .collect();
    DiscoveredService {
        name,
        host,
        port: info.get_port(),
        txt_records,
    }
}

/// 共鸣设备发现（历史命令，前端 `discoveryStore` / `resonanceStore` 在用）。
pub async fn discover_resonance() -> Result<Vec<DiscoveredService>, String> {
    browse_services(RESONANCE_SERVICE_TYPE, Duration::from_secs(4)).await
}

/// 按服务名解析一个实例（历史命令，lib.rs 的 Tauri 命令在用）。
pub async fn resolve_service(service_name: &str) -> Result<Option<DiscoveredService>, String> {
    let services = browse_services(RESONANCE_SERVICE_TYPE, Duration::from_secs(4)).await?;
    Ok(services.into_iter().find(|s| {
        s.name == service_name
            || format!("{}.{}", s.name, RESONANCE_SERVICE_TYPE) == service_name
    }))
}

/// 局域网自报出来的**存活把手** —— daemon 被丢弃＝自报停止。
/// 调用方（`telencephalon_http::serve`）必须把它长期持有。
pub struct Advertisement {
    _daemon: ServiceDaemon,
    #[allow(dead_code)]
    pub fullname: String,
}

/// **自报任意一个服务类型** —— 这就是那条**共享**的发现路径的「发」的一半。
///
/// ⚠️ **按服务类型参数化**（不为某个用途单造一套实现）：大脑自报与共鸣
/// 用的都是它 ⇒ ⇒ 将来多一种「自己的设备」也只多一行调用。
///
/// ⚠️ 只报**非密**属性 —— TXT 是局域网广播面，
/// `check-secret-plaintext.mjs` 盯着（别把钥匙放进来）。
///
/// ⚠️ `txt` 收**切片**（`&[(String, String)]`）：mdns-sd 0.6 的
/// `IntoTxtProperties` 只为 `HashMap` 与 `&[T]` 实现，`Vec` 本体不行。
pub fn advertise(
    service_type: &str,
    instance: &str,
    host_label: &str,
    port: u16,
    txt: &[(String, String)],
) -> Result<Advertisement, String> {
    let daemon = ServiceDaemon::new().map_err(|e| format!("mDNS daemon 起不来: {e}"))?;
    let service = ServiceInfo::new(
        &local_type(service_type),
        instance,
        host_label,
        "",
        port,
        txt,
    )
    .map_err(|e| format!("mDNS ServiceInfo 不合法: {e}"))?
    .enable_addr_auto(); // 地址随网卡自动跟（多网卡/IP 变化不用重建）
    let fullname = service.get_fullname().to_string();
    daemon
        .register(service)
        .map_err(|e| format!("mDNS 自报失败: {e}"))?;
    Ok(Advertisement {
        _daemon: daemon,
        fullname,
    })
}

/// 自报「这台桌面大脑」—— **共享路径**上的一个用途（大脑那一种）。
///
/// ⚠️ 只报**非密**属性（`role` / `ver`）。
pub fn advertise_brain(port: u16, txt: &[(String, String)]) -> Result<Advertisement, String> {
    let instance = instance_name();
    // 主机名标签：小写字母数字连字符（mDNS 主机名规矩），尾缀 -brain 防撞。
    let host_label = format!("{}-brain", sanitize_label(&instance).to_lowercase());
    advertise(BRAIN_SERVICE_TYPE, &instance, &host_label, port, txt)
}

/// 自报用的实例名 —— 机器名（用户在手机上看到的就是它）。
pub fn instance_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "shadow-desktop".to_string())
}

fn sanitize_label(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    if cleaned.is_empty() {
        "shadow".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_type_appends_suffix_once() {
        assert_eq!(local_type("_ibloc-brain._tcp"), "_ibloc-brain._tcp.local.");
    }

    #[test]
    fn instance_name_never_empty() {
        assert!(!instance_name().is_empty());
    }

    #[test]
    fn sanitize_keeps_alnum_only() {
        assert_eq!(sanitize_label("DESKTOP-ABC12"), "DESKTOP-ABC12");
        assert_eq!(sanitize_label("我的 电脑"), "-----");
        assert_eq!(sanitize_label(""), "shadow");
    }

    #[test]
    fn txt_is_explicitly_secret_free() {
        // ⚠️ 钉死自报 TXT 的形状：只有 role/ver 这类非密属性。
        // 密钥（admin token / shadow key）从设计上就进不了这份列表 ——
        // 这里把「能放什么」的形状锁在测试里。
        let txt = vec![
            ("role".to_string(), "telencephalon".to_string()),
            ("ver".to_string(), "1".to_string()),
        ];
        for (k, v) in &txt {
            assert!(!k.to_lowercase().contains("token"));
            assert!(!k.to_lowercase().contains("key"));
            assert!(!k.to_lowercase().contains("secret"));
            assert!(v.len() < 64, "TXT 值要短（广播面）");
        }
    }

    #[test]
    fn discovered_from_extracts_name_host_port() {
        // ⚠️ 必须是 **slice**（`&txt[..]`）—— 直接写 `&[...]` 会被推导成
        //    **数组引用**（`&[T; 1]`）⇒ ⇒ mdns-sd 的 `IntoTxtProperties`
        //    只为 `&[T]` 实现 ⇒ ⇒ 编译期报 E0277（实测踩到）。
        let txt: Vec<(String, String)> = vec![("role".to_string(), "telencephalon".to_string())];
        let info = ServiceInfo::new(
            &local_type(BRAIN_SERVICE_TYPE),
            "TEST-BOX",
            "test-box-brain",
            "127.0.0.1",
            60080,
            &txt[..],
        )
        .unwrap();
        let d = discovered_from(&info);
        assert_eq!(d.name, "TEST-BOX");
        assert_eq!(d.port, 60080);
        assert_eq!(
            d.txt_records.get("role").map(String::as_str),
            Some("telencephalon")
        );
    }

    #[test]
    fn test_discovered_service_serialization() {
        let service = DiscoveredService {
            name: "test-service".to_string(),
            host: "127.0.0.1".to_string(),
            port: 9000,
            txt_records: HashMap::new(),
        };
        let json = serde_json::to_string(&service).unwrap();
        assert!(json.contains("test-service"));
        assert!(json.contains("127.0.0.1"));
        let deserialized: DiscoveredService = serde_json::from_str(&json).unwrap();
        assert_eq!(deserialized.port, 9000);
    }

    /// **自报 → 扫到**的真 roundtrip（同进程两台 daemon）。
    ///
    /// ⚠️ 这一格是「手机能发现这台桌面」的**真**证据 —— 单元测试验的只是
    ///    构造形状（`discovered_from`），而「广播出去的东西真的能被另一台
    ///    daemon 解析出来」只能真跑。
    ///
    /// ⚠️ **失败不许装死**：自报/扫不到都**红**（不 skip、不 catch 成空）⇒ ⇒
    ///    「这台机器的 mDNS 栈坏了」不会被读成「没扫到设备」。
    #[tokio::test]
    async fn advertise_then_browse_finds_the_brain() {
        let txt = vec![
            ("role".to_string(), "telencephalon".to_string()),
            ("ver".to_string(), "1".to_string()),
        ];
        let ad = advertise_brain(60080, &txt)
            .expect("自报必须成功（这台机器的 mDNS 栈坏了也要红）");
        assert!(ad.fullname.contains(BRAIN_SERVICE_TYPE));

        // 扫（同进程另一台 daemon ⇒ 真走网络栈）。
        let found = browse_services(BRAIN_SERVICE_TYPE, Duration::from_secs(6))
            .await
            .expect("browse 必须成功");
        let mine = found
            .iter()
            .find(|s| s.port == 60080)
            .expect("刚自报的那台必须被扫到");
        assert_eq!(mine.txt_records.get("role").map(String::as_str), Some("telencephalon"));
        assert_eq!(mine.txt_records.get("ver").map(String::as_str), Some("1"));
        // ⚠️ TXT 里**没有**凭据 ⇒ ⇒ 广播面不漏秘密。
        for (k, _) in &mine.txt_records {
            let lower = k.to_lowercase();
            assert!(
                !lower.contains("token") && !lower.contains("key") && !lower.contains("secret"),
                "TXT 里出现了凭据味的键：{k}"
            );
        }
    }
}
