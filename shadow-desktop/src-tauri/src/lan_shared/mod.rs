//! 局域网大脑共享 —— 桌面宿主的**第 0 刀地基**。
//!
//! ## 脑面仍然只听回环；共享面是**另一张**面
//!
//! | 面 | 绑定 | 何时起 |
//! |---|---|---|
//! | **脑面**（既有，`crate::encephalon_http`） | **回环 ＋ 端口 0** | 既有 |
//! | **共享面**（本模块） | **宽绑 ＋ 端口 0**（另拿一个口） | **仅当用户显式开启共享** |
//!
//! ⚠️ **脑面那一格一个字都不许动** ⇒ ⇒ 共享面**另起一个监听**
//! ⇒ ⇒ 两张面互不污染（判据 B1／B2／B3 钉着这三条）。
//!
//! ## 白名单＝三维合取（设备 × 网段 × SSID）
//!
//! 判定本身住在**大脑仓**（`AuthTable::decide`）—— 本模块只负责
//! ① **采集**那三维（`identity`）、② **存取**那张表（`table`）、
//! ③ **起停**共享面与自报（`face`）。
//!
//! ## 默认关
//!
//! 「共享开着没有」这个开关落在**数据根**下面，**默认 false**
//! ⇒ ⇒ 桌面端启动时**不广播**、**不开**共享面 ⇒ ⇒ 局域网里看不到这台机器
//! ⇒ ⇒ 只有用户**显式开启**之后，共享面才起来、自报才开始。

pub mod audit;
pub mod capability;
pub mod client;
pub mod credential;
pub mod face;
pub mod identity;
pub mod net_probe;
pub mod pairing;
pub mod table;

pub use audit::{AuditNetwork, AuditRow};
pub use capability::route_table;
pub use face::{SharedFaceManager, SharedFaceSnapshot};
pub use identity::{
    NetworkIdentitySnapshot, SharedFaceIdentityProvider, WindowsNetworkIdentityProvider,
};
pub use net_probe::NetKind;
pub use table::{SharingSettings, SharingStore, DEFAULT_SHARING_ENABLED};

use std::sync::OnceLock;

/// 进程里那**一份**共享面（默认**空的** ⇒ 默认没有共享面）。
static SHARED_FACE: OnceLock<SharedFaceManager> = OnceLock::new();

/// 进程里那**一份**网络身份采集器（惰性 ＋ 缓存）。
static IDENTITY: OnceLock<WindowsNetworkIdentityProvider> = OnceLock::new();

/// 共享面那一份。
pub fn shared_face() -> &'static SharedFaceManager {
    SHARED_FACE.get_or_init(SharedFaceManager::new)
}

/// 网络身份采集器那一份。
pub fn identity_provider() -> &'static WindowsNetworkIdentityProvider {
    IDENTITY.get_or_init(WindowsNetworkIdentityProvider::from_data_root)
}

/// 状态 —— 给界面看的那一格。
pub async fn status_json() -> serde_json::Value {
    let store = SharingStore::from_data_root();
    let settings = store.load_settings();
    let face = shared_face().snapshot();
    let identity = identity_provider().snapshot();
    let table = store.load_table();
    serde_json::json!({
        "running": face.running,
        "addr": face.addr,
        "identity": {
            "device_id": identity.device_id,
            "ssid": identity.ssid,
            "cidr": identity.cidr,
            "kind": identity.kind,
        },
        "entries": table.entries.len(),
        "sharing_enabled": settings.sharing_enabled,
    })
}

/// 网络身份 —— 只读展示（**读不到的维是 null**，不写空串冒充「无」）。
pub fn identity_json() -> serde_json::Value {
    let identity = identity_provider().snapshot();
    serde_json::json!({
        "device_id": identity.device_id,
        "ssid": identity.ssid,
        "cidr": identity.cidr,
        "kind": identity.kind,
    })
}

/// 白名单条目列表（大脑仓那一族的 JSON 形状）。
pub fn list_json() -> serde_json::Value {
    let store = SharingStore::from_data_root();
    let table = store.load_table();
    serde_json::to_value(&table.entries).unwrap_or_else(|_| serde_json::Value::Array(Vec::new()))
}

/// 「把当前对端加入白名单」—— **一键**（用户**从不**手输网段）。
///
/// ⚠️ 条目由大脑仓的 `suggest_entry` 生成 ⇒ ⇒ `require` 只写**当前实际
/// 拿得到的维度**（拿不到 SSID ⇒ 那一维不写进去 ⇒ 降级被**记在条目上**）。
pub fn add_current_peer(
    peer_device_id: String,
    peer_name: Option<String>,
) -> Result<serde_json::Value, String> {
    let store = SharingStore::from_data_root();
    let mut table = store.load_table();
    let identity = identity_provider()
        .snapshot()
        .to_brain_identity()
        .map_err(|e| format!("拿不到本机网络身份: {e}"))?;
    // ⚠️ `suggest_entry` 是 `&self` 方法（大脑仓那一侧）⇒ ⇒ 先有一张空表当宿主。
    let mut entry =
        encephalon::lan_shared::AuthTable::default().suggest_entry(&peer_device_id, &identity);
    if let Some(name) = peer_name {
        entry.note = Some(name);
    }
    table.entries.push(entry);
    store.save_table(table)?;
    Ok(list_json())
}

/// 删一条白名单条目。
///
/// ⚠️ **离开白名单网络不许删条目**（那是第 0 刀纪律）—— 这一条只删**用户显式
/// 点的**那一条。
pub fn remove_entry(entry_id: String) -> Result<serde_json::Value, String> {
    let store = SharingStore::from_data_root();
    let mut table = store.load_table();
    let before = table.entries.len();
    table.entries.retain(|e| e.id != entry_id);
    if table.entries.len() == before {
        return Err(format!("白名单里没有这一条: {entry_id}"));
    }
    store.save_table(table)?;
    Ok(list_json())
}

/// 开关共享 —— **默认关**；开 ⇒ 起共享面 ＋ 开始自报；关 ⇒ 停自报 ＋ 停面。
pub async fn set_enabled(enabled: bool) -> Result<serde_json::Value, String> {
    let store = SharingStore::from_data_root();
    if enabled {
        // ⚠️ **先起面，再落开关** —— 起不来 ⇒ 开关不许留在「开」那一边
        // （否则界面说「开着」而实际上没有共享面 ⇒ 失败长得像成功）。
        start_shared_face().await?;
        store.save_settings(&SharingSettings {
            sharing_enabled: true,
        })?;
    } else {
        stop_shared_face();
        store.save_settings(&SharingSettings {
            sharing_enabled: false,
        })?;
    }
    Ok(status_json().await)
}

/// 起共享面 ＋ 自报。
async fn start_shared_face() -> Result<std::net::SocketAddr, String> {
    let store = SharingStore::from_data_root();
    let table = store.load_table();
    // ⚠️ 传**本体**（`identity_provider()` 给的是 `&'static`）⇒ ⇒ Arc 的
    // `'static` 约束才成立（借一个 `&T` 当 `Box` ⇒ 编不过）。
    let provider = std::sync::Arc::new(SharedFaceIdentityProvider::new(identity_provider()));
    let instance_name = instance_name();
    shared_face()
        .start(true, table, provider, &instance_name)
        .await
}

/// 停共享面 ＋ 撤自报。
fn stop_shared_face() {
    shared_face().stop();
}

/// mDNS 实例名（**这台机器**在那张局域网里的名字）。
pub fn instance_name() -> String {
    let id = identity_provider().device_id();
    let short: String = id.chars().take(8).collect();
    if short.is_empty() {
        "shadow-desktop".to_string()
    } else {
        format!("shadow-{short}")
    }
}

/// 扫局域网里的对端大脑。
///
/// ⚠️ **TXT 里没有凭据** ⇒ ⇒ 扫到的只有 device.id／端口／能力摘要。
pub async fn browse_peers(timeout_ms: u64) -> Result<serde_json::Value, String> {
    let timeout = std::time::Duration::from_millis(timeout_ms.clamp(200, 10_000));
    let services = crate::mdns::browse_brain(timeout).await?;
    let peers: Vec<serde_json::Value> = services
        .iter()
        .map(|s| {
            let device_id = s
                .txt_records
                .get("device_id")
                .cloned()
                .or_else(|| s.txt_records.get("deviceId").cloned());
            // ⚠️ **能力摘要在 TXT 里的键是 `caps`**（契约 §6.3 ④ ＋ 大脑仓
            //    `advertise.rs` 的 `txt.insert("caps", ...)`）⇒ ⇒ 先读它，
            //    再退回旧键名（老版本自报过的那一个）。
            let capabilities = s
                .txt_records
                .get("caps")
                .or_else(|| s.txt_records.get("capabilities"))
                .map(|raw| {
                    raw.split(',')
                        .map(|c| c.trim().to_string())
                        .filter(|c| !c.is_empty())
                        .collect::<Vec<String>>()
                })
                .unwrap_or_default();
            serde_json::json!({
                "name": s.name,
                "host": s.host,
                "port": s.port,
                "device_id": device_id,
                "capabilities": capabilities,
            })
        })
        .collect();
    // ⚠️ **地址簿**（本端自用）—— ⇒ ⇒ 消费侧才知道该往哪个地址发请求。
    //    顺带把 mDNS 自报的能力摘要**过滤**一遍：没有路由的那一档不许出现。
    let store = pairing::PairingStore::from_data_root();
    for peer in &peers {
        let Some(device_id) = peer.get("device_id").and_then(|v| v.as_str()) else {
            continue;
        };
        let _ = store.remember_peer(&pairing::PeerAddress {
            device_id: device_id.to_string(),
            name: peer.get("name").and_then(|v| v.as_str()).map(|s| s.to_string()),
            host: peer.get("host").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            port: peer.get("port").and_then(|v| v.as_u64()).unwrap_or(0) as u16,
        });
    }
    Ok(serde_json::Value::Array(peers))
}

// ── 第 1 刀：配对 ＋ 能力项授权 ＋ 消费侧请求客户端 ──────────────────────
//
// ⚠️ **命令名与 JSON 键名逐字照契约 §6.1／§6.3** ⇒ ⇒ 前端那一份
//    （`lanSharedClient.ts`）与桌面端这一份**不许各写一套**。
//
// ⚠️ **契约 §6.1 只列了 6 条**，本端多出 3 条（`lan_shared_pair_claim`／
//    `lan_shared_audit_list`／`lan_shared_capabilities`）—— 理由见交付报告：
//   ❶ §2.3 步 2 与 §2.5 步 4 是**消费侧**的动作，§6.1 的清单里**没有**对应的
//      入口 ⇒ ⇒ 桌面端要当使用方，就**必须**有一条「认领并等票据」的命令。
//   ❷ §5.3 要求「提供一个只读查询」⇒ ⇒ 本端给的是 `lan_shared_audit_list`。
//   ❸ §4.2 要求能力词表**与大脑仓同源** ⇒ ⇒ 本端给的是
//      `lan_shared_capabilities`（界面从它拿词表，不在前端硬编码）。

/// **生成一次性码**（契约 §2.2）—— 本地生成，**不发网络**。
pub fn pair_begin(ttl_seconds: Option<u64>) -> Result<serde_json::Value, String> {
    let store = pairing::PairingStore::from_data_root();
    let begin = store.issue_code(ttl_seconds)?;
    serde_json::to_value(begin).map_err(|e| format!("序列化失败: {e}"))
}

/// **本机待确认的认领**（契约 §2.4）。
pub fn pair_claims() -> Result<serde_json::Value, String> {
    let store = pairing::PairingStore::from_data_root();
    let claims = store.list_claims()?;
    serde_json::to_value(claims).map_err(|e| format!("序列化失败: {e}"))
}

/// **人工确认 ＋ 能力勾选**（契约 §2.4）。
///
/// ⚠️ `decision` **只允许** `"approve"` 或 `"deny"`；`approve` 时
/// `grants` **必填**（缺 ⇒ Err，**不许默认全开**）。
pub fn pair_decide(
    claim_id: String,
    decision: String,
    grants: Option<serde_json::Value>,
) -> Result<(), String> {
    let parsed: Option<pairing::Grants> = match grants {
        Some(v) => Some(serde_json::from_value(v).map_err(|e| format!("能力项形状不对: {e}"))?),
        None => None,
    };
    let store = pairing::PairingStore::from_data_root();
    store.decide(&claim_id, &decision, parsed)
}

/// **已建立的配对**（提供方那一侧的授权表，契约 §6.3 ⑥）。
pub fn pair_list() -> Result<serde_json::Value, String> {
    let store = pairing::PairingStore::from_data_root();
    let grants = store.list_grants()?;
    serde_json::to_value(grants).map_err(|e| format!("序列化失败: {e}"))
}

/// **吊销一把配对**（契约 §3.3）—— **立即生效**。
pub fn pair_revoke(pair_id: String) -> Result<(), String> {
    let store = pairing::PairingStore::from_data_root();
    store.revoke(&pair_id)
}

/// **消费侧：认领并等票据**（契约 §2.3 步 2 ＋ §2.5 步 4）。
pub async fn pair_claim(
    peer_device_id: String,
    code: String,
) -> Result<serde_json::Value, String> {
    let store = pairing::PairingStore::from_data_root();
    let peer = store
        .peer_address(&peer_device_id)
        .ok_or_else(|| format!("找不到那台对端的地址（{peer_device_id}）⇒ ⇒ 先扫一次局域网"))?;
    let outcome = client::claim_pair(&store, &peer, &code, Vec::new()).await?;
    serde_json::to_value(outcome).map_err(|e| format!("序列化失败: {e}"))
}

/// **消费侧：调用对端的共享推理**（契约 §6.4）—— **带五枚头 ＋ 签名串**。
pub async fn peer_infer(
    peer_device_id: String,
    capability: String,
    body: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let store = pairing::PairingStore::from_data_root();
    client::peer_infer(&store, &peer_device_id, &capability, &body).await
}

/// **审计的只读查询**（契约 §5.3）—— 只返回本机自己落的、不含凭据的行。
pub fn audit_list(limit: u64) -> Result<serde_json::Value, String> {
    let store = pairing::PairingStore::from_data_root();
    let rows = audit::read(store.root(), limit.clamp(1, 1000) as usize)?;
    serde_json::to_value(rows).map_err(|e| format!("序列化失败: {e}"))
}

/// **能力项词表 ＋ 路由映射**（契约 §4.2）—— 界面从这一份取，**不在前端硬编码**。
pub fn capabilities() -> Result<serde_json::Value, String> {
    Ok(serde_json::json!({
        "capabilities": capability::route_table(),
        "memory_modes": capability::MEMORY_MODES_V1,
        "routes": {
            "infer": capability::SHARED_ROUTE_INFER,
            "pair_claim": capability::SHARED_ROUTE_PAIR_CLAIM,
            "pair_claim_poll": capability::SHARED_ROUTE_PAIR_CLAIM_POLL,
        },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 共享面那一族的地基路由（**大脑仓那一侧提供**）。
    const SHARED_STATUS_PATH: &str = "/lan/status";
    /// 对端 device.id 放在这个头里（**大脑仓那一侧读**）。
    const PEER_DEVICE_HEADER: &str = "x-shadow-device-id";

    #[test]
    fn the_brain_face_is_still_loopback_and_port_zero() {
        // ⚠️ **共享面不许顶掉脑面** —— 脑面那一格必须还是「回环 ＋ 端口 0」。
        let bind = crate::encephalon_http::BIND_ADDR;
        assert!(bind.ip().is_loopback(), "脑面必须只绑回环");
        assert_eq!(bind.port(), 0, "脑面端口必须是系统当场分配的 0");
    }

    #[test]
    fn sharing_is_off_by_default() {
        let store = SharingStore::from_data_root();
        // ⚠️ 读不到 ⇒ 关着（fail-closed）。
        let settings = store.load_settings();
        assert_eq!(
            settings.sharing_enabled, DEFAULT_SHARING_ENABLED,
            "共享默认关 —— 这一格是地基"
        );
    }

    /// **白名单满足 ⇒ 放行** ＋ **白名单不满足 ⇒ 拒绝**（真跑）。
    ///
    /// ⚠️ 这两条走的是**产品那条路**：真起一张共享面、真发一个请求。
    #[tokio::test]
    async fn whitelist_satisfied_is_allowed_and_unknown_peer_is_denied() {
        use encephalon::lan_shared::AuthTable;

        // 对端身份＝本机的网络身份（SSID／网段拿不到就只按 device 维判）。
        let identity = identity_provider()
            .snapshot()
            .to_brain_identity()
            .expect("拿得到本机网络身份");

        // 一条**只按 device 维**的条目（白名单不满足的那一维是 device）。
        let mut table = AuthTable::default();
        table
            .entries
            .push(table.suggest_entry("peer-allowed", &identity));

        let handle = encephalon::lan_shared::start_shared_face(
            table,
            std::sync::Arc::new(SharedFaceIdentityProvider::new(identity_provider())),
        )
        .await
        .expect("共享面必须起得来");
        let addr = handle.addr;
        // ⚠️ **监听是宽绑（通配地址），但客户端不能连那个通配地址**
        // （Windows 上报 10049 AddrNotAvailable）⇒ ⇒ 同一个端口、
        // 换回环地址去连 ⇒ ⇒ 验的还是**那张共享面**。
        // （⚠️ 这里**不写那个字面量** —— 仓内宽绑闸按字面量扫源码，
        //  注释里出现也会被判红 ⇒ ⇒ 宽绑那一格只由大脑仓那一处负责。）
        let target = std::net::SocketAddr::new(
            std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST),
            addr.port(),
        );
        let url = format!("http://{target}{SHARED_STATUS_PATH}");
        let client = reqwest::Client::new();

        // ① 白名单满足 ⇒ **200**。
        let ok = client
            .get(&url)
            .header(PEER_DEVICE_HEADER, "peer-allowed")
            .send()
            .await
            .expect("请求必须发得出去");
        assert_eq!(ok.status(), 200, "白名单满足 ⇒ 放行");

        // ② 白名单不满足（对端没进白名单）⇒ **403 ＋ 中文原因**。
        let denied = client
            .get(&url)
            .header(PEER_DEVICE_HEADER, "peer-unknown")
            .send()
            .await
            .expect("请求必须发得出去");
        assert_eq!(denied.status(), 403, "白名单不满足 ⇒ 拒绝");
        let body: serde_json::Value = denied
            .json()
            .await
            .unwrap_or(serde_json::Value::Null);
        // ⚠️ **响应体有两格**（大脑仓那一侧定义）：
        //   · `error`  ＝ **中文原因**（人看的那一格）
        //   · `reason` ＝ **机器代号**（`no_entry` 那一格）
        // ⇒ ⇒ 中文断言查 `error`，代号断言查 `reason`。
        let error = body
            .get("error")
            .and_then(|r| r.as_str())
            .unwrap_or_default();
        let code = body
            .get("reason")
            .and_then(|r| r.as_str())
            .unwrap_or_default();
        assert!(
            error.contains("白名单"),
            "拒绝必须说清为什么（中文原因）: {body}"
        );
        assert_eq!(code, "no_entry", "机器代号也要在: {body}");
    }
}
