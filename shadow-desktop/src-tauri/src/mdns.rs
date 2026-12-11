//! mDNS —— 局域网**发现**（`mdns-sd`，纯 Rust，跨平台）。
//!
//! ## 它现在只做一件事：**共鸣设备发现**
//!
//! ⚠️ **用户裁定（2026-12-04）**：**局域网发现整条删除**（逐字：「局域网发现是
//! 十分不安全的删除这个功能」）⇒ ⇒ 桌面端**不再自报** `_ibloc-brain._tcp`，
//! 脑面**只**绑回环（`telencephalon_http::BIND_ADDR` ⇒ 端口 0）⇒ ⇒ 局域网里的设备
//! 既扫不到这台机器、也连不上它 ⇒ ⇒ 「能不能被发现」与「能不能被连上」这两件
//! 事**都不再成立**（不是「关着不成立」，是**根本没有这一格**）。
//!
//! ⇒ ⇒ 留下的只有**共鸣那条 browse 路径**（`_shadow._tcp`）—— 设备发现
//! **只在零信任开启时可用**（门控在 `pages/DiscoveryPage.tsx`）。
//!
//! ## 为什么共鸣这条 browse 必须活着
//!
//! 共鸣设备发现走的就是它（[`browse_services`] / [`discover_resonance`]）
//! ⇒ ⇒ 设备发现那一格的门是「零信任开没开」，**不是**「这条路还在不在」。
//!
//! ## ⚠️ TXT 里**绝不放密钥**
//!
//! `check-secret-plaintext.mjs` 专门扫 mDNS TXT 记录 —— 凭据走门（手机的配置槽），
//! 不走广播。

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

/// 共鸣设备发现的服务类型 —— **共鸣那条 browse 路径**用它。
pub const RESONANCE_SERVICE_TYPE: &str = "_shadow._tcp";

/// mdns-sd 要求带 `.local.` 后缀的完整类型域。
fn local_type(service_type: &str) -> String {
    format!("{service_type}.local.")
}

/// browse 一个服务类型，收 `timeout` 内解析出的实例（按名字去重）。
///
/// ⚠️ **共鸣设备发现走的就是这一条**（`discover_resonance` / `resolve_service`）
/// ⇒ ⇒ 它是本模块**唯一**的活路径 ⇒ ⇒ 它的真 roundtrip 见测试
/// `resonance_advertise_then_browse_finds_it`。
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_type_appends_suffix_once() {
        assert_eq!(local_type(RESONANCE_SERVICE_TYPE), "_shadow._tcp.local.");
    }

    #[test]
    fn discovered_from_extracts_name_host_port() {
        // ⚠️ 必须是 **slice**（`&txt[..]`）—— 直接写 `&[...]` 会被推导成
        //    **数组引用**（`&[T; 1]`）⇒ ⇒ mdns-sd 的 `IntoTxtProperties`
        //    只为 `&[T]` 实现 ⇒ ⇒ 编译期报 E0277（实测踩到）。
        let txt: Vec<(String, String)> = vec![("role".to_string(), "telencephalon".to_string())];
        let info = ServiceInfo::new(
            &local_type(RESONANCE_SERVICE_TYPE),
            "TEST-BOX",
            "test-box",
            "127.0.0.1",
            45999,
            &txt[..],
        )
        .unwrap();
        let d = discovered_from(&info);
        assert_eq!(d.name, "TEST-BOX");
        assert_eq!(d.port, 45999);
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
    /// ⚠️ 这一格是**共鸣那条 browse 路径**的**真**证据 —— 单元测试验的只是
    ///    构造形状（`discovered_from`），而「广播出去的东西真的能被另一台
    ///    daemon 解析出来」只能真跑。
    ///
    /// ⚠️ **失败不许装死**：扫不到就**红**（不 skip、不 catch 成空）⇒ ⇒
    ///    「这台机器的 mDNS 栈坏了」不会被读成「没扫到设备」。
    ///
    /// ⚠️ 这里**手写**那个注册（不是调本模块的函数）—— 桌面端**不再自报**
    ///    （局域网发现整条删除）⇒ ⇒ 生产路径里**没有** advertise 那一族 ⇒ ⇒
    ///    测试里自造一个，只为证明 browse 那条路真的活着。
    #[tokio::test]
    async fn resonance_advertise_then_browse_finds_it() {
        let txt: Vec<(String, String)> = vec![
            ("role".to_string(), "telencephalon".to_string()),
            ("ver".to_string(), "1".to_string()),
        ];
        let service = ServiceInfo::new(
            &local_type(RESONANCE_SERVICE_TYPE),
            "RESONANCE-BOX",
            "resonance-box",
            "127.0.0.1",
            45999,
            &txt[..],
        )
        .unwrap()
        .enable_addr_auto();
        let daemon = ServiceDaemon::new().expect("mDNS daemon 起不来");
        let fullname = service.get_fullname().to_string();
        daemon
            .register(service)
            .expect("自报必须成功（这台机器的 mDNS 栈坏了也要红）");
        assert!(fullname.contains(RESONANCE_SERVICE_TYPE));

        // 扫（同进程另一台 daemon ⇒ 真走网络栈）。
        let found = browse_services(RESONANCE_SERVICE_TYPE, Duration::from_secs(6))
            .await
            .expect("browse 必须成功");
        let mine = found
            .iter()
            .find(|s| s.port == 45999)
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
