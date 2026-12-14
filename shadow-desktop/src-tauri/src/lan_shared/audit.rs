//! 审计 —— **只读查询**转调大脑仓那一侧（落点唯一，契约 §5.2）。
//!
//! ## 谁写审计
//!
//! ⚠️ 契约 §5.2：**只有 A（提供方）落**，B 侧落的**不能证明「谁给了什么」**。
//! ⚠️ 契约 §8.3 **F8**：审计的**写入点必须在大脑仓那一侧**（不在客户端侧）。
//! ⇒ ⇒ 桌面端**只读、只查** ⇒ ⇒ **不写**审计行。
//!
//! ## 十格（契约 §5.1）
//!
//! `at`｜`actor`｜`action`｜`capability`｜`result`｜`reason`｜
//! `network`｜`pair_id`｜`request_id`｜`model`
//!
//! ⚠️ 字段名与**大脑仓那一处逐字相同**（前端 `LanAuditRow` 也一样）⇒ ⇒
//!    不许在这里另起一套。

use encephalon::lan_shared::AuditRecord;

use super::bridge;

/// **审计文件名**（大脑仓那一处是唯一真相源）。
pub const AUDIT_FILE: &str = encephalon::lan_shared::AUDIT_FILE_NAME;

/// **只读查询**（最近 N 条，新的在前）—— **只返回本机自己落的**。
///
/// ⚠️ **兜底过滤**：即使某一层漏了过滤，**带凭据的行也不许出这一格**
///    （契约 §8.3 F9）。
pub fn recent(limit: usize) -> Vec<AuditRecord> {
    bridge::api()
        .audit_recent(limit.clamp(1, 1000))
        .into_iter()
        .filter(|row| !row_carries_a_credential(row))
        .collect()
}

/// **这一行带没带凭据**（密钥／签名／码明文／nonce）。
///
/// ⚠️ 判法＝把整行序列化成文本再找禁止串 ⇒ ⇒ **任何字段**里混进来都算。
pub fn row_carries_a_credential(row: &AuditRecord) -> bool {
    let text = serde_json::to_string(row).unwrap_or_default();
    FORBIDDEN_IN_AUDIT.iter().any(|needle| text.contains(needle))
}

/// **审计里不许出现的那些**（契约 §5.2）。
pub const FORBIDDEN_IN_AUDIT: [&str; 5] = [
    "pair_secret",
    "x-shadow-pair-sig",
    "pair_sig",
    "x-shadow-nonce",
    "otp",
];

#[cfg(test)]
mod tests {
    use super::*;
    use encephalon::lan_shared::NetworkSnapshot;

    fn row() -> AuditRecord {
        AuditRecord {
            at: "2026-12-14T00:00:00Z".into(),
            actor: "device-b".into(),
            action: "pair_decide".into(),
            capability: None,
            result: "allowed".into(),
            reason: None,
            network: NetworkSnapshot::from_identity(&encephalon::lan_shared::NetworkIdentity {
                device_id: "device-a".into(),
                ssid: None,
                cidr: None,
                kind: encephalon::lan_shared::NetKind::Unknown,
            }),
            pair_id: Some("p-0001".into()),
            request_id: None,
            model: None,
        }
    }

    /// **十格齐**（契约 §5.1）。
    #[test]
    fn the_audit_row_carries_the_ten_fields() {
        let r = row();
        assert_eq!(r.actor, "device-b");
        assert_eq!(r.action, "pair_decide");
        assert_eq!(r.result, "allowed");
        assert!(r.pair_id.is_some());
        assert!(r.request_id.is_none());
        assert!(r.model.is_none());
    }

    /// **带凭据的行一律出不去**（契约 §8.3 F9）。
    #[test]
    fn a_row_carrying_a_credential_is_never_returned() {
        let mut r = row();
        // ⚠️ 故意把禁止串塞进 reason ⇒ ⇒ 兜底过滤必须挡住它。
        r.reason = Some("pair_secret=abc".into());
        assert!(row_carries_a_credential(&r));
    }

    /// **正常行放行**（兜底过滤不许误伤）。
    #[test]
    fn an_ordinary_row_passes_the_filter() {
        assert!(!row_carries_a_credential(&row()));
    }

    /// **禁止串清单覆盖契约点的那几样**。
    #[test]
    fn the_forbidden_list_covers_the_contract_named_ones() {
        assert!(FORBIDDEN_IN_AUDIT.contains(&"pair_secret"));
        assert!(FORBIDDEN_IN_AUDIT.contains(&"x-shadow-pair-sig"));
    }
}
