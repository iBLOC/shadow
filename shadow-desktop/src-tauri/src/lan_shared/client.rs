//! 消费侧请求客户端 —— **契约 §2.3／§2.5（认领与取票据）＋ §6.4（调用共享推理）**。
//!
//! ## 它发什么
//!
//! | 路由 | 方法 | 用途 |
//! |---|---|---|
//! | `POST /lan/pair/claim` | 认领（带一次性码） |
//! | `GET /lan/pair/claim/{claim_id}` | 轮询票据 |
//! | `POST /lan/infer` | 调用对端的共享推理（**带五枚头**） |
//!
//! ## 五枚头（契约 §3.4，逐字）
//!
//! ```text
//! x-shadow-device-id: device-3f2a91c4d0b7e5a8
//! x-shadow-pair-id:   p-0001
//! x-shadow-timestamp: 1765716000
//! x-shadow-nonce:     3f2a91c4d0b7e5a8c1d2e3f4051627384
//! x-shadow-pair-sig:  9c1d…（64 位小写十六进制）
//! ```
//!
//! ⚠️ **`x-shadow-device-id` 装的是「发起方自己的 device.id」**
//! ⇒ ⇒ 提供方拿它与授权表里的 `peer_device_id` 逐字比对（契约 §3.1／§3.5 第 8 步）
//! ⇒ ⇒ 这就是**绑定密钥之后的可信身份**。
//!
//! ⚠️ **契约 §2.5 那句「`peer_device_id`（A 的）用于签名的 peer_device_id 段」
//! 与 §3.4／§3.5 冲突** —— §3.5 写死「该段**取自请求头**，不是从表里查」
//! ⇒ ⇒ 本实现按 **§3.5**（取自请求头 ＝ 发起方自己的 id）⇒ ⇒ 见交付报告里的
//! 「契约内部矛盾」那一节。
//!
//! ## 重试（契约 §2.6，逐条）
//!
//! * `code_invalid` ⇒ ⇒ **可立即重试**，但**同一个码最多 5 次**；第 6 次 ⇒ 429。
//! * `429` ⇒ ⇒ 退避 **30 秒**再试，**最多 3 次**。
//! * `409/410` ⇒ ⇒ **不可重试** ⇒ ⇒ 必须回 A 取新码。
//! * 网络层失败 ⇒ ⇒ 退避 **1s → 2s → 4s**，最多 3 次。

use std::time::Duration;

use serde_json::{json, Value};

use super::credential;
use super::pairing::Ticket;
use super::tickets::{ConsumerStore, ConsumerTicket, PeerAddress};

/// **同一个码最多试几次**（契约 §2.6）。
pub const CODE_ATTEMPTS: usize = 5;
/// **429 的退避秒数**（契约 §2.6）。
pub const RATE_LIMIT_BACKOFF_SECONDS: u64 = 30;
/// **429 最多退避几次**（契约 §2.6）。
pub const RATE_LIMIT_ATTEMPTS: usize = 3;
/// **网络层失败的退避阶梯**（契约 §2.6）。
pub const NETWORK_BACKOFF_SECONDS: [u64; 3] = [1, 2, 4];
/// **轮询的默认间隔**（契约 §2.6）。
pub const DEFAULT_POLL_AFTER_MS: u64 = 1500;
/// **轮询的总时长上限**（契约 §2.6 —— 与码 TTL 同长）。
pub const POLL_BUDGET_SECONDS: u64 = 120;

/// **取票前置条件那一枚头**（`x-shadow-claim-secret`）。
///
/// ⚠️ **契约 §2.5 那条轮询路由没写这枚头** —— 但大脑仓那一侧的**在飞面**把它加上了
///    （取票必须出示**对端持有的那把认领凭据** ⇒ ⇒ 只凭 claim_id 一律不给票）⇒ ⇒
///    ⇒ **本端两版都能跑**：**对端发了认领凭据 ⇒ ⇒ 带上；没发 ⇒ ⇒ 不带**
///    ⇒ ⇒ 契约那一版（§2.3 响应里没有 `claim_secret`）照样通。
pub const HEADER_CLAIM_SECRET: &str = "x-shadow-claim-secret";

/// **对端共享面的基址**。
pub fn base_url(peer: &PeerAddress) -> String {
    format!("http://{}:{}", peer.host, peer.port)
}

/// **对端报回来的错**（两格形状：`error` 中文 ＋ `reason` 机器代号，契约 §4.4）。
#[derive(Debug, Clone, PartialEq)]
pub struct PeerError {
    /// HTTP 状态码。
    pub status: u16,
    /// 机器代号。
    pub reason: String,
    /// 中文原因。
    pub message: String,
}

impl PeerError {
    /// 从响应体里读那两格（读不到 ⇒ 给一句兜底，但不编 `reason`）。
    fn from_body(status: u16, body: &Value) -> Self {
        let reason = body
            .get("reason")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown")
            .to_string();
        let message = body
            .get("error")
            .and_then(|v| v.as_str())
            .unwrap_or("对端拒绝了这次请求")
            .to_string();
        Self {
            status,
            reason,
            message,
        }
    }

    /// 人读的一行。
    pub fn to_line(&self) -> String {
        format!("{}（{}，HTTP {}）", self.message, self.reason, self.status)
    }
}

/// **认领的结果**（消费侧看到的）。
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct ClaimOutcome {
    /// `pc-0001`。
    pub claim_id: String,
    /// `pending` ／ `granted` ／ `denied` ／ `expired`。
    pub state: String,
    /// 到期时刻。
    pub expires_at: String,
    /// 机器代号（denied／expired 时有）。
    pub reason: Option<String>,
    /// 对端（提供方）的 device.id。
    pub peer_device_id: Option<String>,
    /// 对端的实例名。
    pub peer_instance_name: Option<String>,
    /// 配对号（granted 时有）。
    pub pair_id: Option<String>,
    /// 对端勾给我们的能力。
    pub grants: Option<super::pairing::Grants>,
}

/// **认领响应里那把「认领凭据」**（**有就收着，没有就没有** —— 不自己编）。
///
/// ⚠️ **契约 §2.3 的响应形状里没有这一格** ⇒ ⇒ 契约那一版对端 ⇒ ⇒ `None`
///    ⇒ ⇒ 轮询时就不带那枚头；大脑仓在飞面那一版会发 ⇒ ⇒ 带上 ⇒ ⇒ 两版都通。
fn claim_secret_of(body: &Value) -> Option<String> {
    body.get("claim_secret")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

/// **轮询请求**（带不带认领凭据 ⇒ ⇒ 取决于对端有没有发）。
fn poll_request(
    client: &reqwest::Client,
    url: &str,
    claim_secret: Option<&str>,
) -> reqwest::RequestBuilder {
    let mut request = client.get(url);
    if let Some(secret) = claim_secret {
        request = request.header(HEADER_CLAIM_SECRET, secret);
    }
    request
}

/// **认领并等票据**（契约 §2.3 步 2 ＋ §2.5 步 4）。
pub async fn claim_pair(
    store: &ConsumerStore,
    peer: &PeerAddress,
    code: &str,
    requested: Vec<String>,
) -> Result<ClaimOutcome, String> {
    let client = reqwest::Client::new();
    let url = format!("{}/lan/pair/claim", base_url(peer));
    let device_id = super::identity_provider().device_id();
    let body = json!({
        "code": code.trim(),
        "device_id": device_id,
        "device_name": super::instance_name(),
        "requested": requested,
    });

    // ── 认领（带重试纪律）─────────────────────────────────────────
    let mut code_attempts = 0usize;
    let mut rate_limit_attempts = 0usize;
    // ⚠️ **循环里直接把响应体交出去** ⇒ ⇒ 后面那两个字段只从这一份里取
    //    （免得「先赋值后覆盖」那种 never-read 警告）。
    let claimed: Value = loop {
        let response = client
            .post(&url)
            .header("content-type", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("连不上对端（{}）", e))?;
        let status = response.status().as_u16();
        let payload: Value = response.json().await.unwrap_or(Value::Null);
        if status == 200 {
            break payload;
        }
        let err = PeerError::from_body(status, &payload);
        match err.reason.as_str() {
            // ⚠️ **可立即重试**，但**同一个码最多 5 次**；第 6 次 ⇒ ⇒ 429。
            "code_invalid" => {
                code_attempts += 1;
                if code_attempts >= CODE_ATTEMPTS {
                    return Err(format!(
                        "配对码不对（同一��码已试 {} 次）⇒ ⇒ 回对端重新取码",
                        code_attempts
                    ));
                }
            }
            // ⚠️ **退避 30 秒**再试，**最多 3 次**。
            "too_many_claims" => {
                rate_limit_attempts += 1;
                if rate_limit_attempts >= RATE_LIMIT_ATTEMPTS {
                    return Err("尝试过于频繁，请稍后再试（已退避重试 3 次）".to_string());
                }
                tokio::time::sleep(Duration::from_secs(RATE_LIMIT_BACKOFF_SECONDS)).await;
            }
            // ⚠️ **409/410 不可重试** ⇒ ⇒ 必须回 A 取新码。
            "code_used" | "code_expired" => return Err(err.to_line()),
            _ => return Err(err.to_line()),
        }
    };

    let claim_id = claimed
        .get("claim_id")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let poll_after_ms = claimed
        .get("poll_after_ms")
        .and_then(|v| v.as_u64())
        .unwrap_or(DEFAULT_POLL_AFTER_MS);
    // ⚠️ **认领凭据**（对端发了就收着）⇒ ⇒ 轮询时出示 ⇒ ⇒ 那一版对端才给票。
    let claim_secret = claim_secret_of(&claimed);

    // ── 轮询票据（契约 §2.5；总时长 ≤ 120s）───────────────────────
    let poll_url = format!("{}/lan/pair/claim/{}", base_url(peer), claim_id);
    let deadline = std::time::Instant::now() + Duration::from_secs(POLL_BUDGET_SECONDS);
    loop {
        if std::time::Instant::now() >= deadline {
            return Err("对方没有确认（轮询超过 120 秒）".to_string());
        }
        let response = poll_request(&client, &poll_url, claim_secret.as_deref())
            .send()
            .await
            .map_err(|e| format!("连不上对端（{}）", e))?;
        let status = response.status().as_u16();
        let payload: Value = response.json().await.unwrap_or(Value::Null);
        if status != 200 {
            let err = PeerError::from_body(status, &payload);
            return Err(err.to_line());
        }
        let state = payload
            .get("state")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown")
            .to_string();
        match state.as_str() {
            "granted" => {
                let ticket: Ticket = serde_json::from_value(
                    payload.get("ticket").cloned().unwrap_or(Value::Null),
                )
                .map_err(|e| format!("票据读不懂: {e}"))?;
                // ⚠️ **票据里有凭据** ⇒ ⇒ 只落**消费侧私有的票据簿**
                //    （授权表里**不含凭据**）⇒ ⇒ 落点与 brainside 那一侧**分开**。
                store.put_ticket(ConsumerTicket {
                    pair_id: ticket.pair_id.clone(),
                    pair_secret: ticket.pair_secret.clone(),
                    // ⚠️ **A 的 device.id**（契约 §2.5／L218）⇒ ⇒ 消费侧拿它寻址。
                    peer_device_id: ticket.peer_device_id.clone(),
                    peer_instance_name: ticket.peer_instance_name.clone(),
                    grants: ticket.grants.clone(),
                    issued_at: ticket.issued_at.clone(),
                    expires_at: ticket.expires_at.clone(),
                    network_scope: ticket.network_scope.clone(),
                })?;
                return Ok(ClaimOutcome {
                    claim_id,
                    state,
                    expires_at: ticket.expires_at.clone(),
                    reason: None,
                    peer_device_id: Some(ticket.peer_device_id.clone()),
                    peer_instance_name: ticket.peer_instance_name.clone(),
                    pair_id: Some(ticket.pair_id.clone()),
                    grants: Some(ticket.grants.clone()),
                });
            }
            "denied" => {
                return Ok(ClaimOutcome {
                    claim_id,
                    state,
                    expires_at: String::new(),
                    reason: Some(
                        payload
                            .get("reason")
                            .and_then(|v| v.as_str())
                            .unwrap_or("owner_denied")
                            .to_string(),
                    ),
                    peer_device_id: None,
                    peer_instance_name: None,
                    pair_id: None,
                    grants: None,
                })
            }
            "expired" => {
                return Ok(ClaimOutcome {
                    claim_id,
                    state,
                    expires_at: String::new(),
                    reason: Some("claim_expired".to_string()),
                    peer_device_id: None,
                    peer_instance_name: None,
                    pair_id: None,
                    grants: None,
                })
            }
            // ⚠️ **unknown 是终态**（契约 §2.5／§2.6：认领不存在 ⇒ ⇒ 不给票）
            //    ⇒ ⇒ 不许空转到 120 秒超时 ⇒ ⇒ 把机器代号带出来。
            "unknown" => {
                let reason = payload
                    .get("reason")
                    .and_then(|v| v.as_str())
                    .unwrap_or("claim_not_found")
                    .to_string();
                return Err(format!("对端不认这次认领（{reason}）⇒ ⇒ 重新走一次配对"));
            }
            _ => {
                tokio::time::sleep(Duration::from_millis(poll_after_ms)).await;
            }
        }
    }
}

/// **调用对端的共享推理**（契约 §6.4）—— **带五枚头 ＋ 签名串**。
pub async fn peer_infer(
    store: &ConsumerStore,
    peer_device_id: &str,
    capability: &str,
    body: &Value,
) -> Result<Value, String> {
    let peer = store
        .peer_address(peer_device_id)
        .ok_or_else(|| format!("找不到那台对端的地址（{peer_device_id}）⇒ ⇒ 先扫一次局域网"))?;
    let ticket = store
        .ticket_for_peer(peer_device_id)
        .ok_or_else(|| format!("没有那台对端的配对票据（{peer_device_id}）⇒ ⇒ 先配对"))?;
    if ticket.expires_at.is_empty() || super::pairing::is_expired(&ticket.expires_at) {
        return Err("那把配对已过期（票据到期）".to_string());
    }

    // ⚠️ **body 的原始字节**（压缩前）⇒ ⇒ 签名覆盖的是它。
    let mut payload = body.clone();
    if payload.get("capability").is_none() {
        payload["capability"] = json!(capability);
    }
    let bytes = serde_json::to_vec(&payload).map_err(|e| format!("请求体序列化失败: {e}"))?;
    let body_digest = credential::body_sha256_hex(&bytes);

    // ⚠️ **五枚头**（契约 §3.4）。
    let device_id = super::identity_provider().device_id();
    let timestamp = credential::now_unix().to_string();
    let nonce = credential::generate_nonce();
    let pair_id = ticket.pair_id.clone();

    // ⚠️ **签名字符串逐字节**（契约 §3.5）⇒ ⇒ 头里是什么就签什么。
    let canonical = credential::canonical_string(
        "POST",
        super::capability::SHARED_ROUTE_INFER,
        "",
        &body_digest,
        &timestamp,
        &nonce,
        &pair_id,
        &device_id,
    );
    let signature = credential::sign_request(&ticket.pair_secret, &canonical)?;

    let url = format!("{}{}", base_url(&peer), super::capability::SHARED_ROUTE_INFER);
    let client = reqwest::Client::new();
    let mut attempt = 0usize;
    loop {
        let result = client
            .post(&url)
            .header("content-type", "application/json")
            .header(credential::HEADER_DEVICE_ID, &device_id)
            .header(credential::HEADER_PAIR_ID, &pair_id)
            .header(credential::HEADER_TIMESTAMP, &timestamp)
            .header(credential::HEADER_NONCE, &nonce)
            .header(credential::HEADER_PAIR_SIG, &signature)
            .body(bytes.clone())
            .send()
            .await;
        let response = match result {
            Ok(r) => r,
            Err(e) => {
                // ⚠️ **网络层失败 ⇒ ⇒ 退避 1s → 2s → 4s，最多 3 次**。
                attempt += 1;
                if attempt > NETWORK_BACKOFF_SECONDS.len() {
                    return Err(format!("连不上对端（{e}）"));
                }
                tokio::time::sleep(Duration::from_secs(NETWORK_BACKOFF_SECONDS[attempt - 1])).await;
                continue;
            }
        };
        let status = response.status().as_u16();
        let payload: Value = response.json().await.unwrap_or(Value::Null);
        if status == 200 {
            return Ok(payload);
        }
        let err = PeerError::from_body(status, &payload);
        return Err(err.to_line());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(dir: &std::path::Path) -> ConsumerStore {
        ConsumerStore::with_root(dir.to_path_buf())
    }

    #[test]
    fn the_base_url_points_at_the_shared_face_port() {
        let peer = PeerAddress {
            device_id: "device-a".to_string(),
            name: Some("shadow-a".to_string()),
            host: "192.168.1.37".to_string(),
            port: 51234,
        };
        assert_eq!(base_url(&peer), "http://192.168.1.37:51234");
    }

    #[test]
    fn the_error_carries_the_two_contract_cells() {
        let body = json!({"error": "这项能力没有授权给对端", "reason": "capability_not_granted"});
        let err = PeerError::from_body(403, &body);
        assert_eq!(err.reason, "capability_not_granted");
        assert_eq!(err.message, "这项能力没有授权给对端");
        assert!(err.to_line().contains("capability_not_granted"));
    }

    #[test]
    fn the_retry_ladder_is_the_one_the_contract_pins() {
        assert_eq!(CODE_ATTEMPTS, 5);
        assert_eq!(RATE_LIMIT_BACKOFF_SECONDS, 30);
        assert_eq!(RATE_LIMIT_ATTEMPTS, 3);
        assert_eq!(NETWORK_BACKOFF_SECONDS, [1, 2, 4]);
        assert_eq!(DEFAULT_POLL_AFTER_MS, 1500);
        assert_eq!(POLL_BUDGET_SECONDS, 120);
    }

    /// **认领凭据：对方给了就带，没给就不带**（两版对端都通）。
    ///
    /// ⚠️ **契约 §2.3 的认领响应里没有 `claim_secret`** ⇒ ⇒ 契约那一版 ⇒ ⇒ 不带；
    ///    大脑仓在飞面那一版发了 ⇒ ⇒ 带上（它要凭这个才给票）⇒ ⇒ 本端**不编造**。
    #[test]
    fn the_claim_secret_is_only_sent_when_the_peer_gave_one() {
        let contract_shape = json!({
            "claim_id": "pc-0001",
            "state": "pending",
            "expires_at": "2026-12-14T03:44:00Z",
            "poll_after_ms": 1500,
        });
        assert_eq!(claim_secret_of(&contract_shape), None, "契约那一版没有这一格");
        let hardened_shape = json!({
            "claim_id": "pc-0001",
            "state": "pending",
            "expires_at": "2026-12-14T03:44:00Z",
            "poll_after_ms": 1500,
            "claim_secret": "8f14e45fceea167a5a36dedd4bea2543",
        });
        assert_eq!(
            claim_secret_of(&hardened_shape),
            Some("8f14e45fceea167a5a36dedd4bea2543".to_string())
        );

        let client = reqwest::Client::new();
        let url = "http://127.0.0.1:1/lan/pair/claim/pc-0001";
        let with = poll_request(&client, url, Some("8f14e45fceea167a5a36dedd4bea2543"))
            .build()
            .expect("请求建得起来");
        assert_eq!(
            with.headers()
                .get(HEADER_CLAIM_SECRET)
                .and_then(|v| v.to_str().ok()),
            Some("8f14e45fceea167a5a36dedd4bea2543"),
            "对端给了认领凭据 ⇒ ⇒ 轮询必须出示"
        );
        let without = poll_request(&client, url, None)
            .build()
            .expect("请求建得起来");
        assert!(
            without.headers().get(HEADER_CLAIM_SECRET).is_none(),
            "对端没给认领凭据 ⇒ ⇒ 不许自己编一枚"
        );
    }

    #[test]
    fn a_missing_ticket_is_refused_before_any_request() {
        let dir = std::env::temp_dir().join(format!("shadow-lan-client-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let s = store(&dir);
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("能建运行时");
        let out = rt.block_on(peer_infer(
            &s,
            "device-unknown",
            "llm",
            &json!({"input": {}}),
        ));
        assert!(out.is_err());
        assert!(out.unwrap_err().contains("找不到那台对端的地址"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
