//! 审计 —— **契约 §5**（字段逐格、落点、什么不许落）。
//!
//! ## 落点
//!
//! 契约 §5.2：**落在提供方（A）那台机器上，只有 A 落** ⇒ ⇒ 本模块
//! 落**本机自己**的那些行 ⇒ ⇒ 不落对端那一侧的行（免得两台各有一份、
//! 互相矛盾）。
//!
//! ## 落盘
//!
//! `<data_root>/lan-shared-audit.jsonl` —— **追加式 JSONL**，一行一条
//! ⇒ ⇒ 与 `lan-shared.json`／`lan-shared-pairs.key` **同目录、不同文件**
//! ⇒ ⇒ 审计文件**不含凭据** ⇒ ⇒ 可以被备份。
//!
//! ## 什么不许落（契约 §5.2 ＋ §8.3 F9）
//!
//! `pair_secret`／`x-shadow-pair-sig`／**配对码明文**／nonce —— 一个都不许。
//! ⇒ ⇒ 本模块**结构上**就没有这些字段（写不进去）⇒ ⇒ 另外再加一道
//! **读的时候的兜底扫描**（万一有人手改了文件 ⇒ 那一行直接不返回）。

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// **审计文件的名字**（契约 §5.2 点名的那一个）。
pub const AUDIT_FILE: &str = "lan-shared-audit.jsonl";

/// **网络那一格**（契约 §5.1）—— 拿不到的维写「读不到」，不写空串冒充「无」。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct AuditNetwork {
    /// `wifi` ／ `vpn` ／ `ethernet` ／ `unknown`。
    pub kind: String,
    /// 当前 Wi-Fi 名称 —— 读不到就是 `null`。
    pub ssid: Option<String>,
    /// 当前网段 —— 读不到就是 `null`。
    pub cidr: Option<String>,
    /// **SSID 此刻在不在**（读不到 ⇒ false）。
    pub ssid_present: bool,
}

/// **审计的一行**（契约 §5.1 的九格）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AuditRow {
    /// RFC3339 UTC —— 判定时刻。
    pub at: String,
    /// **对端 `device.id`**（不是 IP）。
    pub actor: String,
    /// `pair_claim` ／ `pair_decide` ／ `pair_revoke` ／ `infer`。
    pub action: String,
    /// 这次用到的能力词；`pair_*` 那些为 `null`。
    pub capability: Option<String>,
    /// `allowed` ／ `denied`。
    pub result: String,
    /// 拒绝时给 `reason` 码（契约 §4.4）。
    pub reason: Option<String>,
    /// 网络那一格。
    pub network: AuditNetwork,
    /// **哪一把配对**（新增格）。
    pub pair_id: Option<String>,
    /// 与 `/lan/infer` 响应的 `request_id` 逐字相同（新增格）。
    pub request_id: Option<String>,
    /// 这次用了哪个模型（新增格，仅 `infer`）。
    pub model: Option<String>,
}

impl AuditRow {
    /// 新建一行（时间戳与网络那一格由调用方给）。
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        actor: String,
        action: &str,
        capability: Option<String>,
        result: &str,
        reason: Option<String>,
        network: AuditNetwork,
        pair_id: Option<String>,
        request_id: Option<String>,
        model: Option<String>,
    ) -> Self {
        Self {
            at: crate::lan_shared::pairing::now_rfc3339(),
            actor,
            action: action.to_string(),
            capability,
            result: result.to_string(),
            reason,
            network,
            pair_id,
            request_id,
            model,
        }
    }
}

/// **审计里不许出现的那几个词**（兜底扫描用 —— 契约 §5.2 ＋ §8.3 F9）。
const FORBIDDEN_IN_AUDIT: [&str; 5] = [
    "pair_secret",
    "pair_sig",
    "x-shadow-pair-sig",
    "admin_token",
    "private_key",
];

/// 审计文件落在哪儿。
pub fn audit_path(root: &Path) -> PathBuf {
    root.join(AUDIT_FILE)
}

/// **追加一行**（追加式 JSONL ⇒ 一行一条 ⇒ 崩了也不会毁掉前面的）。
///
/// ⚠️ **写盘失败 ⇒ 说真话**（返回 Err）⇒ ⇒ 不静默吞掉（审计丢了就是丢了）。
pub fn append(root: &Path, row: &AuditRow) -> Result<(), String> {
    let path = audit_path(root);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("建数据根失败 {}: {e}", parent.display()))?;
    }
    let line = serde_json::to_string(row).map_err(|e| format!("审计行序列化失败: {e}"))?;
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("开审计文件失败 {}: {e}", path.display()))?;
    use std::io::Write;
    writeln!(file, "{line}").map_err(|e| format!("写审计失败 {}: {e}", path.display()))
}

/// **读最近的若干行**（**只读**、**只返回本机自己落的**、**不含凭据**）。
///
/// ⚠️ **返回顺序**：**最新在前**（界面直接显示前 N 条）。
pub fn read(root: &Path, limit: usize) -> Result<Vec<AuditRow>, String> {
    let path = audit_path(root);
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        // ⚠️ **读不到 ⇒ 空列表**（不是「有问题」）⇒ ⇒ 空审计是正常的开局。
        Err(_) => return Ok(Vec::new()),
    };
    let mut rows: Vec<AuditRow> = Vec::new();
    for line in text.lines().rev() {
        if rows.len() >= limit {
            break;
        }
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        // ⚠️ **兜底**：这一行里出现了凭据 ⇒ **不返回**（契约 §5.2）。
        let lowered = line.to_lowercase();
        if FORBIDDEN_IN_AUDIT.iter().any(|w| lowered.contains(w)) {
            continue;
        }
        match serde_json::from_str::<AuditRow>(line) {
            Ok(row) => rows.push(row),
            // ⚠️ 坏行 ⇒ 跳过（**不整份失败** ⇒ 一行坏字不该让整份审计读不出来）。
            Err(_) => continue,
        }
    }
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(action: &str) -> AuditRow {
        AuditRow::new(
            "device-3f2a91c4d0b7e5a8".to_string(),
            action,
            None,
            "allowed",
            None,
            AuditNetwork {
                kind: "wifi".to_string(),
                ssid: Some("HomeWiFi".to_string()),
                cidr: Some("192.168.1.0/24".to_string()),
                ssid_present: true,
            },
            Some("p-0001".to_string()),
            None,
            None,
        )
    }

    #[test]
    fn the_row_has_the_nine_contract_fields() {
        let r = row("pair_decide");
        let v = serde_json::to_value(&r).expect("能序列化");
        for field in [
            "at",
            "actor",
            "action",
            "capability",
            "result",
            "reason",
            "network",
            "pair_id",
            "request_id",
            "model",
        ] {
            assert!(v.get(field).is_some(), "缺这一格：{field}");
        }
    }

    #[test]
    fn the_audit_round_trips_and_returns_the_newest_first() {
        let dir = std::env::temp_dir().join(format!("shadow-lan-audit-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        append(&dir, &row("pair_claim")).expect("能写");
        append(&dir, &row("pair_decide")).expect("能写");
        let rows = read(&dir, 10).expect("能读");
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].action, "pair_decide", "最新在前");
        assert_eq!(rows[1].action, "pair_claim");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_row_carrying_a_credential_is_never_returned() {
        let dir = std::env::temp_dir().join(format!("shadow-lan-audit-bad-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("建目录");
        std::fs::write(
            audit_path(&dir),
            "{\"actor\":\"x\",\"pair_secret\":\"deadbeef\",\"action\":\"infer\",\"result\":\"allowed\",\"at\":\"2026-12-14T00:00:00Z\",\"network\":{}}\n",
        )
        .expect("能写");
        let rows = read(&dir, 10).expect("能读");
        assert!(rows.is_empty(), "带凭据的行不许返回：{rows:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_missing_audit_file_reads_as_an_empty_list() {
        let dir = std::env::temp_dir().join("shadow-lan-audit-none-xyz");
        let _ = std::fs::remove_dir_all(&dir);
        assert!(read(&dir, 10).expect("读得到").is_empty());
    }
}
