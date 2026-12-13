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

pub mod face;
pub mod identity;
pub mod net_probe;
pub mod table;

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
fn instance_name() -> String {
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
            let capabilities = s
                .txt_records
                .get("capabilities")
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
    Ok(serde_json::Value::Array(peers))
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
