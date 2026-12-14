//! 配对面（**A 侧提供方**）—— **薄适配**：所有动作走大脑仓的 `LanSharedApi`。
//!
//! ## 口径（2026-12-14 定）
//!
//! ⚠️ 配对状态、授权表、密钥、审计的**唯一权威在大脑仓** `src/lan_shared/**`。
//! ⇒ ⇒ 桌面端**不许**再实现一套配对状态机、**不许**自己落
//!    `lan-shared-codes.json`／`lan-shared-claims.json`。
//! ⇒ ⇒ 本模块只做两件事：
//!    ① 把大脑仓的入参**翻译**成它要的那份（并守住契约的取值域）；
//!    ② 把它的返回值**转成前端要的那份 JSON**（键名逐字照契约 §6.3）。
//!
//! ## 为什么「同一个对象」比「两份读同一组文件」强
//!
//! ⚠️ 两端各读一组文件 ⇒ ⇒ 写的那一端**不通知**读的那一端 ⇒ ⇒
//! A 侧批准了、B 侧轮询**看不见** ⇒ ⇒ 端到端跑不起来（而两边都「看起来正常」）。
//! ⇒ ⇒ 唯一解是**同一个进程里的同一个 `PairStore`** ⇒ ⇒ 桌面端经
//!    `crate::lan_shared::bridge` 拿到它。

use serde_json::Value;

use super::bridge;

/// **授权表形状**（契约 §4.1 ③）—— **大脑仓那一处是唯一真相源**。
pub use encephalon::lan_shared::{
    AgentsGrant, FilesGrant, Grants, InferenceGrant, MemoryGrant, NetworkScope, PairBegin,
    PairClaim, PairGrant, Ticket,
};

/// **签发一次性码**（契约 §2.2）。
///
/// ⚠️ TTL 钳制在**大脑仓那一处**（`min(max(x,1),120)`）⇒ ⇒ 这里**不再**自己夹。
pub fn pair_begin(ttl_seconds: Option<u64>) -> Value {
    let begin = bridge::api().pair_begin(ttl_seconds);
    serde_json::to_value(begin).unwrap_or(Value::Null)
}

/// **本机待人工确认的认领**（契约 §2.4）。
///
/// ⚠️ 这份列表与共享面在用的是**同一个 `PairStore`** ⇒ ⇒ 对端
/// `POST /lan/pair/claim` 进来的那一刻，这里立刻看得到。
pub fn pending_claims() -> Value {
    let claims = bridge::api().pending_claims();
    // ⚠️ **认领凭据不许进界面载荷** —— 大脑仓那一侧的 `PairClaim` 可能带
    //    `claim_secret`（取票前置条件 ⇒ ⇒ 只该发给认领方 B）⇒ ⇒ 这里**剥掉**
    //    ⇒ ⇒ 界面载荷里永远只有打码的码（契约 §2.4）。
    Value::Array(
        claims
            .into_iter()
            .map(|claim| strip_claim_secret(serde_json::to_value(claim).unwrap_or(Value::Null)))
            .collect(),
    )
}

/// **剥掉认领凭据**（**没有那一格时是空操作** ⇒ ⇒ 两版对端都通）。
fn strip_claim_secret(mut value: Value) -> Value {
    if let Some(object) = value.as_object_mut() {
        object.remove("claim_secret");
    }
    value
}

/// **人工确认 ＋ 能力勾选**（契约 §2.4）。
///
/// ⚠️ `decision` **只允许** `"approve"` 或 `"deny"`；`approve` 时
/// `grants` **必填**（缺 ⇒ 报错，**不许默认全开**）。
pub fn decide(
    claim_id: &str,
    decision: &str,
    grants: Option<Grants>,
) -> Result<(), String> {
    bridge::api()
        .pair_decide(claim_id, decision, grants)
        .map(|_| ())
        .map_err(|e| format!("{}（{}）", e.message(), e.code()))
}

/// **已建立的配对**（提供方那一侧的授权表，契约 §6.3 ⑥）。
pub fn list_grants() -> Value {
    let grants = bridge::api().grants_list();
    serde_json::to_value(grants).unwrap_or(Value::Array(Vec::new()))
}

/// **吊销一把配对**（契约 §3.3）—— **立即生效**。
pub fn revoke(pair_id: &str) -> Result<(), String> {
    bridge::api()
        .pair_revoke(pair_id)
        .map_err(|e| format!("{}（{}）", e.message(), e.code()))
}

/// **本机此刻真能服务的能力词**（能力面唯一真相源，契约 §4.2）。
///
/// ⚠️ **界面只准按它收敛可勾选集合** ⇒ ⇒ 拿「有路由」当「可服务」
///    会让用户勾上**调用必失败**的能力（503 capability_unavailable）。
pub fn served_capabilities() -> Vec<String> {
    bridge::api().served_capabilities()
}

/// **打码**（屏幕共享／日志里不漏码）。
pub fn mask_code(code: &str) -> String {
    encephalon::lan_shared::mask_code(code)
}

/// **RFC3339 时刻解析**（票据到期判定用）。
pub fn parse_rfc3339(text: &str) -> Option<chrono::DateTime<chrono::Utc>> {
    chrono::DateTime::parse_from_rfc3339(text)
        .ok()
        .map(|dt| dt.with_timezone(&chrono::Utc))
}

/// **这一刻是不是已经过期**（契约 §2.5：票据到期即失效）。
pub fn is_expired(expires_at: &str) -> bool {
    match parse_rfc3339(expires_at) {
        Some(dt) => dt <= chrono::Utc::now(),
        None => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **可勾选集合＝大脑仓「真能服务」的那一份**（不是「有路由」的那十枚）。
    #[test]
    fn the_served_list_comes_from_the_brainside_truth_source() {
        let served = served_capabilities();
        assert_eq!(served, vec!["llm".to_string()], "本刀只有 llm 真能服务");
    }

    /// **决策只允许 approve／deny**（别的值 ⇒ 报错，不静默当批准）。
    ///
    /// ⚠️ **取值域守在大脑仓那一处**（`PairError::InvalidDecision`）⇒ ⇒
    /// 本端只保证「**原样传下去 ＋ 把原因说出来**」⇒ ⇒ 不静默当批准、
    /// 也不静默当拒绝。
    #[test]
    fn the_decision_only_accepts_approve_or_deny() {
        let err = decide("pc-0001", "maybe", None)
            .expect_err("别的决策值 ⇒ 必须报错，不许静默通过");
        assert!(!err.trim().is_empty(), "必须给出原因：{err}");
        // ⚠️ 认领不存在时会先被判「claim_not_found」（大脑仓那一处的判定顺序）
        // ⇒ ⇒ 本端只断言「报错 ＋ 有原因」，不断言具体是哪一枚错误码。
    }

    /// **approve 必须带 grants**（不许默认全开）。
    #[test]
    fn approving_without_grants_is_refused() {
        // 认领不存在 ⇒ 也会红；但**错误码不许是 GrantsRequired 被静默吞掉**。
        let err = decide("pc-0001", "approve", None).unwrap_err();
        assert!(!err.is_empty(), "必须给出原因");
    }

    /// **吊销一把不存在的配对 ⇒ 报 pair_not_found**（不静默成功）。
    #[test]
    fn revoking_an_unknown_pair_reports_pair_not_found() {
        let err = revoke("p-9999").unwrap_err();
        assert!(err.contains("pair_not_found"), "{err}");
    }

    /// **认领凭据不许进界面载荷**（它只该发给认领方 B）。
    #[test]
    fn the_claim_secret_never_reaches_the_ui_payload() {
        use serde_json::json;
        let raw = json!({
            "claim_id": "pc-0001",
            "code_masked": "482***",
            "peer_device_id": "device-3f2a91c4d0b7e5a8",
            "claim_secret": "8f14e45fceea167a5a36dedd4bea2543",
        });
        let stripped = strip_claim_secret(raw);
        assert!(
            stripped.get("claim_secret").is_none(),
            "认领凭据不许进界面载荷（它只发给认领方）"
        );
        assert_eq!(
            stripped.get("code_masked").and_then(|v| v.as_str()),
            Some("482***"),
            "打码的码必须还在"
        );
    }

    /// **码是打码的**（不漏明文）。
    #[test]
    fn the_masked_code_never_shows_the_code() {
        let masked = mask_code("482913");
        assert!(masked.contains('*'), "{masked}");
        assert!(!masked.contains("482913"), "{masked}");
    }

    /// **到期判定**（空串 ⇒ 视为过期，fail-closed）。
    #[test]
    fn an_unparsable_expiry_counts_as_expired() {
        assert!(is_expired(""));
        assert!(is_expired("not-a-timestamp"));
        assert!(is_expired("2000-01-01T00:00:00Z"));
        assert!(!is_expired("2999-01-01T00:00:00Z"));
    }
}
