//! 配对 —— **契约 §2 的七态状态机 ＋ §3 的每配对一把密钥 ＋ §4 的能力项授权表**。
//!
//! ## 状态机（契约 §2.1 的**状态表**为准 —— 那张表有 8 行 ⇒ ⇒ 8 态，
//! 每个态都有唯一出口）
//!
//! ```text
//! S0 idle        → pair_begin        → S1 code_issued
//! S1 code_issued → 被人认领          → S2 claimed
//! S2 claimed     → 人工批准          → S3 granted ／ 拒绝 → S6 denied
//! S3 granted    → 票据被取走        → S4/S5 paired
//! S4/S5 paired   → 显式吊销          → S7 revoked（终态）
//! ```
//!
//! ## 落点（**契约 §3.2／§5.2 点名的那些路径**）
//!
//! | 文件 | 内容 | 谁读 |
//! |---|---|---|
//! | `lan-shared-grants.json` | **授权表**（不含凭据） | 本机 ＋ 大脑仓那一侧 |
//! | `lan-shared-pairs.key` | **每配对一把密钥**（`pair_id=secret` 逐行） | 本机 ＋ 大脑仓那一侧 |
//! | `lan-shared-audit.jsonl` | **审计**（追加式 JSONL） | 本机（界面可读） |
//! | `lan-shared-codes.json` | 已发出的**一次性码**（本刀补充：契约未点名） | 本机 ＋ 大脑仓那一侧 |
//! | `lan-shared-claims.json` | **认领**与票据元数据（本刀补充：契约未点名） | 本机 ＋ 大脑仓那一侧 |
//! | `lan-shared-peers.json` | 对端**地址簿**（本刀补充：本端自用） | 本机 |
//!
//! ## ⭐ 接缝（**为什么落盘而不是进程内互调**）
//!
//! 契约要求 `POST /lan/pair/claim` 与 `GET /lan/pair/claim/{claim_id}` 这两条
//! **共享面路由**由**大脑仓那一侧**（服务端那一笔并行任务）提供，而**能力勾选、
//! 批准、吊销**是**桌面端的本地动作**（契约 §2.4 的两条 Tauri 命令）。
//!
//! ⇒ ⇒ 两边**必须在同一份状态上**对齐，而**依赖方向是「桌面端 → 大脑仓」**
//! ⇒ ⇒ 大脑仓那一侧**不能反过来调本模块** ⇒ ⇒ **唯一说得通的接缝就是落盘**：
//! 两边读**同一组文件**（同一组路径、同一组形状）⇒ ⇒ 不破依赖方向，
//! 也不需要进程内互调。
//!
//! ⚠️ **本模块是桌面端这一侧的实现** ⇒ ⇒ 大脑仓那一侧落地时，
//! **必须按本文件头注释里的路径与形状读写同一组文件**（否则两边会各记一份）。
//!
//! ## 白名单语义（**一个字都不改**）
//!
//! 契约 §7 不变量 5：离开白名单网络即不共享、回到即恢复（**冻结而非撤销**）
//! ⇒ ⇒ 本模块**不动**白名单表 ⇒ ⇒ 授权冻结那一格仍由大脑仓那道门负责。

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::audit::{self, AuditNetwork, AuditRow};
use super::capability;
use super::credential::{generate_pair_secret, PAIR_CODE_TTL_SECONDS};

/// **授权表**（契约 §3.2 点名的那个文件名）—— **不含凭据**。
pub const GRANTS_FILE: &str = "lan-shared-grants.json";
/// **每配对一把密钥**（契约 §3.2 点名的那个文件名）—— `pair_id=secret` 逐行。
pub const PAIRS_KEY_FILE: &str = "lan-shared-pairs.key";
/// **已发出的一次性码**（本刀补充：契约未点名这一份落点）。
pub const CODES_FILE: &str = "lan-shared-codes.json";
/// **认领与票据元数据**（本刀补充：契约未点名这一份落点）。
pub const CLAIMS_FILE: &str = "lan-shared-claims.json";
/// **对端地址簿**（本刀补充：本端自用，契约未涉及）。
pub const PEERS_FILE: &str = "lan-shared-peers.json";

/// **配对 TTL**（契约 §3.3）—— 默认 30 天。
pub const PAIR_TTL_SECONDS: u64 = 30 * 24 * 60 * 60;

/// **配对码的位数**（契约 §2.2）—— 6 位十进制，零填充。
pub const PAIR_CODE_DIGITS: usize = 6;

// ── 时间（小工具）─────────────────────────────────────────────────────────

/// **此刻的 RFC3339 UTC**（契约 §2.2 那一串形状：`2026-12-14T03:44:00Z`）。
pub fn now_rfc3339() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// **N 秒之后**（同一形状）。
pub fn plus_seconds(seconds: u64) -> String {
    (chrono::Utc::now() + chrono::Duration::seconds(seconds as i64))
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// **解析 RFC3339**（读不到 ⇒ `None`）。
pub fn parse_rfc3339(text: &str) -> Option<chrono::DateTime<chrono::Utc>> {
    chrono::DateTime::parse_from_rfc3339(text)
        .ok()
        .map(|d| d.with_timezone(&chrono::Utc))
}

/// **到期了没有**（**读不到 ⇒ 视为到期** ⇒ fail-closed）。
pub fn is_expired(expires_at: &str) -> bool {
    match parse_rfc3339(expires_at) {
        Some(t) => t <= chrono::Utc::now(),
        None => true,
    }
}

// ── 数据形状（契约 §6.3 ⑤⑥⑦）─────────────────────────────────────────

/// **能力项授权表**（契约 §4.1 ③ ＋ §6.3 ⑦）—— **四个键一个不少**。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct Grants {
    /// 模型推理：勾了哪些能力词。
    #[serde(default)]
    pub inference: InferenceGrant,
    /// 模型文件分发（第 3 刀）—— **本刀只留形状**。
    #[serde(default)]
    pub files: FilesGrant,
    /// 记忆区（第 2 刀）—— **本刀只留形状**；**v1 只给读**。
    #[serde(default)]
    pub memory: MemoryGrant,
    /// 逐个 agent（第 3 刀）—— **本刀只留形状**。
    #[serde(default)]
    pub agents: AgentsGrant,
}

/// **模型推理那一档**。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct InferenceGrant {
    /// 授权的能力词（契约 §4.2 那 11 枚里的一部分）。
    #[serde(default)]
    pub capabilities: Vec<String>,
}

/// **模型文件分发那一档**（第 3 刀）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct FilesGrant {
    /// 授权分发的模型 id。
    #[serde(default)]
    pub model_ids: Vec<String>,
}

/// **记忆区那一档**（第 2 刀）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct MemoryGrant {
    /// 授权的记忆区。
    #[serde(default)]
    pub zones: Vec<String>,
    /// 授权的模式 —— **v1 只允许 `read`**（契约 §7 不变量 4）。
    #[serde(default)]
    pub modes: Vec<String>,
}

/// **逐个 agent 那一档**（第 3 刀）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct AgentsGrant {
    /// 授权的 agent 名字。
    #[serde(default)]
    pub names: Vec<String>,
}

/// **一条待确认的认领**（契约 §6.3 ⑤）—— **码在这里是打码的**。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct PairClaim {
    /// `pc-0001`。
    pub claim_id: String,
    /// **打码后的码**（契约 §2.4：`"482***"`）。
    pub code_masked: String,
    /// 对方**自称**的 device.id（这一步还不建立身份）。
    pub peer_device_id: String,
    /// 对方的实例名（仅供人读）。
    pub peer_name: Option<String>,
    /// 对方**想要**的能力词（**只是请求，不是授权**）。
    pub requested: Vec<String>,
    /// `pending` ／ `granted` ／ `denied` ／ `expired`。
    pub state: String,
    /// 认领时刻。
    pub created_at: String,
    /// 到期时刻（与配对码同长）。
    pub expires_at: String,
}

/// **授权表的一行**（契约 §6.3 ⑥）—— **不含凭据**。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct PairGrant {
    /// `p-0001`（**与白名单条目 id 是两个池** —— 契约 §4.1 ①）。
    pub pair_id: String,
    /// 对端 device.id。
    pub peer_device_id: String,
    /// 对端实例名（人读）。
    pub peer_instance_name: Option<String>,
    /// 授权的能力项。
    pub grants: Grants,
    /// 下发时刻。
    pub issued_at: String,
    /// 到期时刻（配对 TTL，默认 30 天）。
    pub expires_at: String,
    /// 吊销时刻（未吊销 ⇒ `null`）。
    pub revoked_at: Option<String>,
    /// `active` ／ `revoked`。
    pub state: String,
}

/// **票据**（契约 §2.5）—— ⚠️ **里面有凭据** ⇒ ⇒ 只在共享面上点对点传。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct Ticket {
    /// `p-0001`。
    pub pair_id: String,
    /// **那把密钥**（64 位小写十六进制）。
    pub pair_secret: String,
    /// **A 的** device.id（消费侧记下来：它是谁给我算力的）。
    pub peer_device_id: String,
    /// A 的实例名。
    pub peer_instance_name: String,
    /// A 勾选的能力。
    pub grants: Grants,
    /// 下发时刻。
    pub issued_at: String,
    /// 到期时刻。
    pub expires_at: String,
    /// 绑定**当前网络条件**（契约 §2.5）。
    pub network_scope: NetworkScope,
}

/// **票据的网络范围**（契约 §2.5）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct NetworkScope {
    /// `device+cidr+ssid`。
    pub mode: String,
    /// 网段。
    pub cidr: Option<String>,
    /// Wi-Fi 名称。
    pub ssid: Option<String>,
}

/// **发起配对的结果**（契约 §2.2）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct PairBegin {
    /// **6 位十进制数字**（零填充）。
    pub code: String,
    /// RFC3339 UTC。
    pub expires_at: String,
    /// 实际生效的 TTL（**必是 120 或更小**）。
    pub ttl_seconds: u64,
}

/// **对端地址**（本端自用 —— mDNS 扫到的那一台）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct PeerAddress {
    /// 对端 device.id。
    pub device_id: String,
    /// 对端实例名。
    pub name: Option<String>,
    /// 主机地址。
    pub host: String,
    /// **共享面**的端口（mDNS 自报的那个）。
    pub port: u16,
}

// ── 认领失败的原因（契约 §2.6 ＋ §4.4）──────────────────────────────

/// **认领失败的那几种**（每一种对应契约里的一枚 `reason`）。
#[derive(Debug, Clone, PartialEq)]
pub enum ClaimError {
    /// 码不对（位数对、值不对）⇒ ⇒ **可立即重试**（限流内）。
    CodeInvalid,
    /// 码已被用过 ⇒ ⇒ **不可重试**。
    CodeUsed,
    /// 码过期 ⇒ ⇒ **不可重试**。
    CodeExpired,
    /// 尝试过于频繁 ⇒ ⇒ **退避 30s** 再试。
    TooManyClaims,
}

impl ClaimError {
    /// **机器代号**（契约 §4.4）。
    pub fn reason(&self) -> &'static str {
        match self {
            ClaimError::CodeInvalid => "code_invalid",
            ClaimError::CodeUsed => "code_used",
            ClaimError::CodeExpired => "code_expired",
            ClaimError::TooManyClaims => "too_many_claims",
        }
    }

    /// **中文原因**（契约 §4.4 —— 响应体两格之一）。
    pub fn message(&self) -> &'static str {
        match self {
            ClaimError::CodeInvalid => "配对码不对",
            ClaimError::CodeUsed => "配对码已被使用",
            ClaimError::CodeExpired => "配对码已过期",
            ClaimError::TooManyClaims => "尝试过于频繁，请稍后再试",
        }
    }

    /// **HTTP 状态码**（契约 §2.6 那一列）。
    pub fn http_status(&self) -> u16 {
        match self {
            ClaimError::CodeInvalid => 400,
            ClaimError::CodeUsed => 409,
            ClaimError::CodeExpired => 410,
            ClaimError::TooManyClaims => 429,
        }
    }
}

// ── 落盘的文件形状 ──────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct CodesFile {
    #[serde(default)]
    codes: Vec<CodeRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct CodeRecord {
    code: String,
    created_at: String,
    expires_at: String,
    /// `code_issued` ／ `claimed` ／ `used`。
    state: String,
    used: bool,
    claim_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct ClaimsFile {
    #[serde(default)]
    claims: Vec<ClaimRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct ClaimRecord {
    claim_id: String,
    code_masked: String,
    /// ⚠️ **明文码只落本地这一份**（不进审计、不进日志、不进 mDNS）。
    #[serde(default)]
    code: String,
    peer_device_id: String,
    peer_name: Option<String>,
    requested: Vec<String>,
    state: String,
    created_at: String,
    expires_at: String,
    /// 批准后生成的票据**元数据**（**不含密钥** ⇒ 密钥只在 pairs.key 里）。
    ticket: Option<TicketMeta>,
}

/// **票据的元数据**（= 票据减去那把密钥）。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct TicketMeta {
    pub pair_id: String,
    pub peer_device_id: String,
    pub peer_instance_name: String,
    pub grants: Grants,
    pub issued_at: String,
    pub expires_at: String,
    pub network_scope: NetworkScope,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct GrantsFile {
    /// **提供方**那一侧的授权表（我们给了谁什么）。
    #[serde(default)]
    grants: Vec<PairGrant>,
    /// **使用方**那一侧的票据（谁给了我们什么）。
    #[serde(default)]
    tickets: Vec<PairGrant>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PeersFile {
    #[serde(default)]
    peers: Vec<PeerAddress>,
}

// ── 存储 ────────────────────────────────────────────────────────────────

/// **配对那一份状态**（数据根下面那几样东西）。
pub struct PairingStore {
    root: PathBuf,
    /// 审计里那一格「网络」—— 构造时取一次快照。
    network: AuditNetwork,
}

impl PairingStore {
    /// 自建一个（指定数据根 ＋ 指定网络那一格）。
    pub fn with_network(root: PathBuf, network: AuditNetwork) -> Self {
        Self { root, network }
    }

    /// 用**数据根**（release 档＝`%APPDATA%\shadow`）。
    pub fn from_data_root() -> Self {
        let identity = super::identity_provider().snapshot();
        let network = AuditNetwork {
            kind: identity.kind.clone(),
            ssid: identity.ssid.clone(),
            cidr: identity.cidr.clone(),
            ssid_present: identity.ssid.is_some(),
        };
        Self::with_network(crate::data_root::root(), network)
    }

    /// 数据根。
    pub fn root(&self) -> &Path {
        &self.root
    }

    fn path(&self, name: &str) -> PathBuf {
        self.root.join(name)
    }

    fn write_json<T: Serialize>(&self, name: &str, value: &T) -> Result<(), String> {
        let path = self.path(name);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("建数据根失败 {}: {e}", parent.display()))?;
        }
        let text = serde_json::to_string_pretty(value).map_err(|e| format!("序列化失败: {e}"))?;
        std::fs::write(&path, text).map_err(|e| format!("写 {} 失败: {e}", path.display()))
    }

    fn read_json<T: for<'a> Deserialize<'a> + Default>(&self, name: &str) -> T {
        let path = self.path(name);
        let text = match std::fs::read_to_string(&path) {
            Ok(t) => t,
            // ⚠️ **读不到 ⇒ 空值**（不是「有问题」）⇒ ⇒ 开局是空的。
            Err(_) => return T::default(),
        };
        serde_json::from_str(&text).unwrap_or_default()
    }

    // ── 密钥文件（`pair_id=secret` 逐行）──────────────────────────

    /// **读那把密钥**（读不到 ⇒ `None`；**空密钥不算一把**）。
    pub fn secret_for(&self, pair_id: &str) -> Option<String> {
        let path = self.path(PAIRS_KEY_FILE);
        let text = std::fs::read_to_string(&path).ok()?;
        for line in text.lines() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let Some((id, secret)) = line.split_once('=') else {
                continue;
            };
            if id.trim() == pair_id {
                let secret = secret.trim().to_string();
                if secret.is_empty() {
                    // ⚠️ **空密钥不算一把**（fail-closed：空 ⇒ 拒绝）。
                    return None;
                }
                return Some(secret);
            }
        }
        None
    }

    /// **写那把密钥**（Unix 下 0600；Windows 靠同目录 ACL —— 照 admin_token 的做法）。
    fn write_secret(&self, pair_id: &str, secret: &str) -> Result<(), String> {
        let path = self.path(PAIRS_KEY_FILE);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("建数据根失败 {}: {e}", parent.display()))?;
        }
        let mut lines: Vec<String> = match std::fs::read_to_string(&path) {
            Ok(t) => t
                .lines()
                .map(|l| l.trim().to_string())
                .filter(|l| !l.is_empty() && !l.starts_with(&format!("{pair_id}=")))
                .collect(),
            Err(_) => Vec::new(),
        };
        lines.push(format!("{pair_id}={secret}"));
        std::fs::write(&path, lines.join("\n")).map_err(|e| format!("写密钥文件失败: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(())
    }

    // ── 步 1：发起（A 侧，本地，不发网络）───────────────────────────

    /// **生成一次性码**（契约 §2.2）。
    ///
    /// ⚠️ **TTL 不许超过 120** ⇒ ⇒ 大于 120 一律夹到 120（**不许延长**）。
    pub fn issue_code(&self, ttl_seconds: Option<u64>) -> Result<PairBegin, String> {
        let ttl = ttl_seconds
            .unwrap_or(PAIR_CODE_TTL_SECONDS)
            .min(PAIR_CODE_TTL_SECONDS);
        let code = generate_code();
        let expires_at = plus_seconds(ttl);
        let mut file: CodesFile = self.read_json(CODES_FILE);
        file.codes.push(CodeRecord {
            code: code.clone(),
            created_at: now_rfc3339(),
            expires_at: expires_at.clone(),
            state: "code_issued".to_string(),
            used: false,
            claim_id: None,
        });
        self.write_json(CODES_FILE, &file)?;
        Ok(PairBegin {
            code,
            expires_at,
            ttl_seconds: ttl,
        })
    }

    /// **认领**（B → A；**接缝**：大脑仓那一侧的 `POST /lan/pair/claim` 调这一格）。
    ///
    /// ⚠️ **一条码只能用一次** ⇒ ⇒ `S1 → S2` 是一次性的。
    pub fn claim_code(
        &self,
        code: &str,
        peer_device_id: &str,
        peer_name: Option<String>,
        requested: Vec<String>,
    ) -> Result<PairClaim, ClaimError> {
        let mut file: CodesFile = self.read_json(CODES_FILE);
        let now = now_rfc3339();
        // ⚠️ **按下标改**（不拿可变借用）⇒ ⇒ 后面读长度不与借用打架。
        let Some(idx) = file.codes.iter().position(|c| c.code == code.trim()) else {
            // ⚠️ **位数对、值不对 ⇒ code_invalid**（可立即重试，限流内）。
            return Err(ClaimError::CodeInvalid);
        };
        if file.codes[idx].used {
            // ⚠️ **已用过 ⇒ 不可重试** ⇒ ⇒ 必须回 A 取新码。
            return Err(ClaimError::CodeUsed);
        }
        if is_expired(&file.codes[idx].expires_at) {
            return Err(ClaimError::CodeExpired);
        }
        // ❶ 这把码就此作废（一次性）。
        let expires_at = file.codes[idx].expires_at.clone();
        let claim_id = format!("pc-{:04}", file.codes.len() + 1);
        file.codes[idx].used = true;
        file.codes[idx].state = "claimed".to_string();
        file.codes[idx].claim_id = Some(claim_id.clone());
        self.write_json(CODES_FILE, &file)
            .map_err(|_| ClaimError::CodeInvalid)?;

        // ❷ 记下这条认领（S2 claimed —— 等 A 的人工确认）。
        let mut claims: ClaimsFile = self.read_json(CLAIMS_FILE);
        claims.claims.push(ClaimRecord {
            claim_id: claim_id.clone(),
            code_masked: mask_code(code),
            code: code.trim().to_string(),
            peer_device_id: peer_device_id.to_string(),
            peer_name: peer_name.clone(),
            requested,
            state: "pending".to_string(),
            created_at: now.clone(),
            expires_at: expires_at.clone(),
            ticket: None,
        });
        self.write_json(CLAIMS_FILE, &claims)
            .map_err(|_| ClaimError::CodeInvalid)?;

        // ❸ 审计（契约 §5.1：`pair_claim`）。
        let _ = audit::append(
            &self.root,
            &AuditRow::new(
                peer_device_id.to_string(),
                "pair_claim",
                None,
                "allowed",
                None,
                self.network.clone(),
                None,
                None,
                None,
            ),
        );

        Ok(PairClaim {
            claim_id,
            code_masked: mask_code(code),
            peer_device_id: peer_device_id.to_string(),
            peer_name,
            requested: Vec::new(),
            state: "pending".to_string(),
            created_at: now,
            expires_at,
        })
    }

    /// **待确认的认领**（契约 §2.4 的 `lan_shared_pair_claims`）。
    pub fn list_claims(&self) -> Result<Vec<PairClaim>, String> {
        let claims: ClaimsFile = self.read_json(CLAIMS_FILE);
        let mut out: Vec<PairClaim> = Vec::new();
        for c in claims.claims {
            if c.state != "pending" {
                continue;
            }
            if is_expired(&c.expires_at) {
                continue;
            }
            out.push(PairClaim {
                claim_id: c.claim_id,
                code_masked: c.code_masked,
                peer_device_id: c.peer_device_id,
                peer_name: c.peer_name,
                requested: c.requested,
                state: c.state,
                created_at: c.created_at,
                expires_at: c.expires_at,
            });
        }
        Ok(out)
    }

    /// **人工确认 ＋ 能力勾选**（契约 §2.4 的 `lan_shared_pair_decide`）。
    ///
    /// ⚠️ **A 侧必须有人工确认** ⇒ ⇒ 没有「码对了就自动连」的路径。
    pub fn decide(
        &self,
        claim_id: &str,
        decision: &str,
        grants: Option<Grants>,
    ) -> Result<(), String> {
        // ⚠️ **decision 只允许 approve / deny** ⇒ ⇒ 其它值一律 Err
        // （不静默当拒绝，也不静默当批准）。
        let approve = match decision {
            "approve" => true,
            "deny" => false,
            other => {
                return Err(format!(
                    "decision 只允许 \"approve\" 或 \"deny\"（收到的是 \"{other}\"）"
                ))
            }
        };
        let mut claims: ClaimsFile = self.read_json(CLAIMS_FILE);
        // ⚠️ **按下标改**（写盘时不持着那条可变借用）⇒ ⇒ 不与借用打架。
        let Some(idx) = claims.claims.iter().position(|c| c.claim_id == claim_id) else {
            return Err(format!("认领不存在：{claim_id}"));
        };
        if claims.claims[idx].state != "pending" {
            return Err(format!(
                "这一条认领已经处理过了（{state}）",
                state = claims.claims[idx].state
            ));
        }
        if !approve {
            // ❶ **拒绝** ⇒ ⇒ S6 denied（**不留下可用凭据**）。
            claims.claims[idx].state = "denied".to_string();
            let actor = claims.claims[idx].peer_device_id.clone();
            self.write_json(CLAIMS_FILE, &claims)?;
            let _ = audit::append(
                &self.root,
                &AuditRow::new(
                    actor,
                    "pair_decide",
                    None,
                    "denied",
                    Some("owner_denied".to_string()),
                    self.network.clone(),
                    None,
                    None,
                    None,
                ),
            );
            return Ok(());
        }

        // ❷ **批准** ⇒ ⇒ grants **必填**（缺 ⇒ Err，**不许默认全开**）。
        let grants = grants.ok_or_else(|| "批准时必须给出能力项授权（不许默认全开）".to_string())?;
        validate_grants(&grants)?;

        // ❸ 发一把**新的**密钥（每配对一把）＋ 一枚**新的** pair_id。
        let pair_id = self.next_pair_id()?;
        let secret = generate_pair_secret();
        self.write_secret(&pair_id, &secret)?;

        let issued_at = now_rfc3339();
        let expires_at = plus_seconds(PAIR_TTL_SECONDS);
        let peer_device_id = claims.claims[idx].peer_device_id.clone();
        let peer_name = claims.claims[idx].peer_name.clone();

        let mut grants_file: GrantsFile = self.read_json(GRANTS_FILE);
        grants_file.grants.push(PairGrant {
            pair_id: pair_id.clone(),
            peer_device_id: peer_device_id.clone(),
            peer_instance_name: peer_name.clone(),
            grants: grants.clone(),
            issued_at: issued_at.clone(),
            expires_at: expires_at.clone(),
            revoked_at: None,
            state: "active".to_string(),
        });
        self.write_json(GRANTS_FILE, &grants_file)?;

        // ❹ 票据元数据挂在认领上（**密钥不在这里** ⇒ 只在 pairs.key 里）。
        claims.claims[idx].state = "granted".to_string();
        claims.claims[idx].ticket = Some(TicketMeta {
            pair_id: pair_id.clone(),
            peer_device_id: peer_device_id.clone(),
            peer_instance_name: peer_name.clone().unwrap_or_default(),
            grants: grants.clone(),
            issued_at: issued_at.clone(),
            expires_at: expires_at.clone(),
            network_scope: NetworkScope {
                mode: "device+cidr+ssid".to_string(),
                cidr: self.network.cidr.clone(),
                ssid: self.network.ssid.clone(),
            },
        });
        self.write_json(CLAIMS_FILE, &claims)?;

        // ❺ 审计（契约 §5.1：`pair_decide`）。
        let _ = audit::append(
            &self.root,
            &AuditRow::new(
                peer_device_id,
                "pair_decide",
                None,
                "allowed",
                None,
                self.network.clone(),
                Some(pair_id),
                None,
                None,
            ),
        );
        Ok(())
    }

    /// **已建立的配对**（提供方那一侧的授权表）。
    pub fn list_grants(&self) -> Result<Vec<PairGrant>, String> {
        let file: GrantsFile = self.read_json(GRANTS_FILE);
        Ok(file.grants)
    }

    /// **吊销一把配对**（契约 §3.3）—— **立即生效**（不等 TTL）。
    pub fn revoke(&self, pair_id: &str) -> Result<(), String> {
        let mut file: GrantsFile = self.read_json(GRANTS_FILE);
        let Some(row) = file.grants.iter_mut().find(|g| g.pair_id == pair_id) else {
            return Err(format!("找不到这把配对：{pair_id}"));
        };
        if row.state == "revoked" {
            return Err(format!("这把配对已经吊销过了：{pair_id}"));
        }
        let at = now_rfc3339();
        row.revoked_at = Some(at.clone());
        row.state = "revoked".to_string();
        let actor = row.peer_device_id.clone();
        self.write_json(GRANTS_FILE, &file)?;
        // 审计（契约 §5.1：`pair_revoke`）。
        let _ = audit::append(
            &self.root,
            &AuditRow::new(
                actor,
                "pair_revoke",
                None,
                "allowed",
                None,
                self.network.clone(),
                Some(pair_id.to_string()),
                None,
                None,
            ),
        );
        Ok(())
    }

    /// **票据**（消费侧取；**同一个 claim_id 重复取 ⇒ 同一张票据**，契约 §2.6 幂等）。
    pub fn ticket_for_claim(&self, claim_id: &str) -> Option<Ticket> {
        let claims: ClaimsFile = self.read_json(CLAIMS_FILE);
        let record = claims.claims.iter().find(|c| c.claim_id == claim_id)?;
        let meta = record.ticket.clone()?;
        let secret = self.secret_for(&meta.pair_id)?;
        Some(Ticket {
            pair_id: meta.pair_id,
            pair_secret: secret,
            peer_device_id: meta.peer_device_id,
            peer_instance_name: meta.peer_instance_name,
            grants: meta.grants,
            issued_at: meta.issued_at,
            expires_at: meta.expires_at,
            network_scope: meta.network_scope,
        })
    }

    /// **认领现在是什么态**（消费侧轮询用）。
    pub fn claim_state(&self, claim_id: &str) -> Option<(String, Option<String>)> {
        let claims: ClaimsFile = self.read_json(CLAIMS_FILE);
        let record = claims.claims.iter().find(|c| c.claim_id == claim_id)?;
        let reason = if record.state == "denied" {
            Some("owner_denied".to_string())
        } else if record.state == "expired" {
            Some("claim_expired".to_string())
        } else {
            None
        };
        Some((record.state.clone(), reason))
    }

    // ── 消费侧：票据与地址簿 ───────────────────────────────────────

    /// **存一张票据**（消费侧）—— 密钥**只**进 pairs.key，授权表里**不含凭据**。
    pub fn store_ticket(&self, ticket: &Ticket) -> Result<(), String> {
        let mut file: GrantsFile = self.read_json(GRANTS_FILE);
        file.tickets.retain(|t| t.pair_id != ticket.pair_id);
        file.tickets.push(PairGrant {
            pair_id: ticket.pair_id.clone(),
            peer_device_id: ticket.peer_device_id.clone(),
            peer_instance_name: Some(ticket.peer_instance_name.clone()),
            grants: ticket.grants.clone(),
            issued_at: ticket.issued_at.clone(),
            expires_at: ticket.expires_at.clone(),
            revoked_at: None,
            state: "active".to_string(),
        });
        self.write_json(GRANTS_FILE, &file)?;
        self.write_secret(&ticket.pair_id, &ticket.pair_secret)
    }

    /// **那台对端的票据**（消费侧调用共享推理时要用的那一把）。
    pub fn ticket_for_peer(&self, peer_device_id: &str) -> Option<Ticket> {
        let file: GrantsFile = self.read_json(GRANTS_FILE);
        let row = file
            .tickets
            .iter()
            .find(|t| t.peer_device_id == peer_device_id && t.state == "active")?;
        let secret = self.secret_for(&row.pair_id)?;
        Some(Ticket {
            pair_id: row.pair_id.clone(),
            pair_secret: secret,
            peer_device_id: row.peer_device_id.clone(),
            peer_instance_name: row.peer_instance_name.clone().unwrap_or_default(),
            grants: row.grants.clone(),
            issued_at: row.issued_at.clone(),
            expires_at: row.expires_at.clone(),
            network_scope: NetworkScope {
                mode: "device+cidr+ssid".to_string(),
                cidr: self.network.cidr.clone(),
                ssid: self.network.ssid.clone(),
            },
        })
    }

    /// **记下一个对端的地址**（mDNS 扫到的那一台）。
    pub fn remember_peer(&self, peer: &PeerAddress) -> Result<(), String> {
        let mut file: PeersFile = self.read_json(PEERS_FILE);
        file.peers.retain(|p| p.device_id != peer.device_id);
        file.peers.push(peer.clone());
        self.write_json(PEERS_FILE, &file)
    }

    /// **那台对端的地址**（消费侧调用时要用的）。
    pub fn peer_address(&self, device_id: &str) -> Option<PeerAddress> {
        let file: PeersFile = self.read_json(PEERS_FILE);
        file.peers.into_iter().find(|p| p.device_id == device_id)
    }

    /// **下一枚 pair_id**（`p-0001` 那种形状）。
    ///
    /// ⚠️ **与白名单条目 id 是两个池**（契约 §4.1 ①）⇒ ⇒ 取号时**避开**白名单
    /// 那一池已经用掉的 id ⇒ ⇒ 两池不会撞号。
    fn next_pair_id(&self) -> Result<String, String> {
        let file: GrantsFile = self.read_json(GRANTS_FILE);
        let mut used: HashSet<String> = HashSet::new();
        for g in file.grants.iter().chain(file.tickets.iter()) {
            used.insert(g.pair_id.clone());
        }
        // ⚠️ **白名单那一池的 id 也算已用**（它们长得可能一模一样）。
        let table = super::table::SharingStore::new(self.root.clone()).load_table();
        for e in table.entries {
            used.insert(e.id);
        }
        for n in 1..10_000u32 {
            let candidate = format!("p-{n:04}");
            if !used.contains(&candidate) {
                return Ok(candidate);
            }
        }
        Err("配对号取不动了（p-0001..p-9999 全被占）".to_string())
    }
}

// ── 小工具 ──────────────────────────────────────────────────────────────

/// **6 位十进制码**（零填充）。
fn generate_code() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 4];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    let n = u32::from_le_bytes(bytes) % 1_000_000;
    format!("{n:0width$}", width = PAIR_CODE_DIGITS)
}

/// **打码**（契约 §2.4：`"482***"`）⇒ ⇒ 屏幕共享／日志里不漏码。
pub fn mask_code(code: &str) -> String {
    let head: String = code.chars().take(3).collect();
    format!("{head}***")
}

/// **授权表的合法性**（契约 §4.2 ＋ §7 不变量 4）。
fn validate_grants(grants: &Grants) -> Result<(), String> {
    for word in &grants.inference.capabilities {
        if !capability::is_known(word) {
            return Err(format!("未知的能力项：{word}"));
        }
        if capability::shared_route(word).is_none() {
            return Err(format!("这一项能力没有共享面路由，不许授权：{word}"));
        }
    }
    for mode in &grants.memory.modes {
        // ⚠️ **记忆 v1 只给读** ⇒ ⇒ 出现 write 即违约。
        if mode != "read" {
            return Err(format!("记忆区 v1 只给读（不许 {mode}）"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(dir: &Path) -> PairingStore {
        PairingStore::with_network(
            dir.to_path_buf(),
            AuditNetwork {
                kind: "wifi".to_string(),
                ssid: Some("HomeWiFi".to_string()),
                cidr: Some("192.168.1.0/24".to_string()),
                ssid_present: true,
            },
        )
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "shadow-lan-pair-{tag}-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn grants_of(words: &[&str]) -> Grants {
        Grants {
            inference: InferenceGrant {
                capabilities: words.iter().map(|w| w.to_string()).collect(),
            },
            ..Grants::default()
        }
    }

    #[test]
    fn the_code_is_six_digits_and_the_ttl_never_exceeds_one_hundred_and_twenty() {
        let dir = temp_dir("begin");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        assert_eq!(begin.code.len(), 6);
        assert!(begin.code.chars().all(|c| c.is_ascii_digit()));
        assert_eq!(begin.ttl_seconds, 120);
        // ⚠️ **不许延长** ⇒ ⇒ 大于 120 一律夹到 120。
        let shorter = s.issue_code(Some(30)).expect("发得出码");
        assert_eq!(shorter.ttl_seconds, 30);
        let longer = s.issue_code(Some(600)).expect("发得出码");
        assert_eq!(longer.ttl_seconds, 120, "不许延长 TTL");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_claim_is_single_use_and_the_masked_code_never_shows_the_code() {
        let dir = temp_dir("claim");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        let claim = s
            .claim_code(&begin.code, "device-peer", Some("shadow-peer".into()), vec!["llm".into()])
            .expect("认领成立");
        assert_eq!(claim.state, "pending");
        assert_eq!(claim.code_masked, format!("{}***", &begin.code[..3]));
        assert!(!claim.code_masked.contains(&begin.code), "列表里不许出现明文码");
        // ⚠️ **一条码只能用一次** ⇒ ⇒ 再来一次 ⇒ code_used。
        let again = s.claim_code(&begin.code, "device-peer", None, vec![]);
        assert_eq!(again, Err(ClaimError::CodeUsed));
        // ⚠️ **码不对** ⇒ ⇒ code_invalid（可立即重试）。
        let wrong = s.claim_code("000000", "device-peer", None, vec![]);
        assert_eq!(wrong, Err(ClaimError::CodeInvalid));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_full_flow_grants_lists_and_revokes() {
        let dir = temp_dir("flow");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        let claim = s
            .claim_code(&begin.code, "device-peer", Some("shadow-peer".into()), vec!["llm".into()])
            .expect("认领成立");
        // 待确认的认领看得见。
        let claims = s.list_claims().expect("列得出");
        assert_eq!(claims.len(), 1);
        assert_eq!(claims[0].claim_id, claim.claim_id);

        // ⚠️ **批准时 grants 必填**（不许默认全开）。
        assert!(s.decide(&claim.claim_id, "approve", None).is_err());
        // ⚠️ **decision 只允许 approve / deny**。
        assert!(s.decide(&claim.claim_id, "maybe", Some(grants_of(&["llm"]))).is_err());

        s.decide(&claim.claim_id, "approve", Some(grants_of(&["llm", "embedding"])))
            .expect("批准成立");
        let grants = s.list_grants().expect("列得出");
        assert_eq!(grants.len(), 1);
        assert_eq!(grants[0].peer_device_id, "device-peer");
        assert_eq!(grants[0].state, "active");
        assert!(grants[0].revoked_at.is_none());
        assert_eq!(grants[0].grants.inference.capabilities.len(), 2);
        // ⚠️ **授权表里不许有凭据**（契约 §3.2 ＋ §8.3 F11）。
        let raw = std::fs::read_to_string(dir.join(GRANTS_FILE)).expect("读得到");
        assert!(!raw.contains("pair_secret"), "授权表里不许有密钥");
        // 密钥**只**在 pairs.key 里。
        assert!(s.secret_for(&grants[0].pair_id).is_some());

        // 票据（消费侧要取的那一张）。
        let ticket = s.ticket_for_claim(&claim.claim_id).expect("票据在");
        assert_eq!(ticket.pair_id, grants[0].pair_id);
        assert_eq!(ticket.pair_secret.len(), 64);

        // 吊销 ⇒ 立即生效。
        s.revoke(&grants[0].pair_id).expect("吊销成立");
        let after = s.list_grants().expect("列得出");
        assert_eq!(after[0].state, "revoked");
        assert!(after[0].revoked_at.is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn denying_leaves_no_usable_credential() {
        let dir = temp_dir("deny");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        let claim = s
            .claim_code(&begin.code, "device-peer", None, vec![])
            .expect("认领成立");
        s.decide(&claim.claim_id, "deny", None).expect("拒绝成立");
        assert!(s.list_grants().expect("列得出").is_empty(), "拒绝不留凭据");
        assert!(s.secret_for("p-0001").is_none());
        assert!(s.list_claims().expect("列得出").is_empty(), "处理过的不再是待确认");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn memory_v1_refuses_write() {
        let dir = temp_dir("memory");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        let claim = s
            .claim_code(&begin.code, "device-peer", None, vec![])
            .expect("认领成立");
        let mut grants = grants_of(&["llm"]);
        grants.memory.modes = vec!["write".to_string()];
        assert!(s.decide(&claim.claim_id, "approve", Some(grants)).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_capability_without_a_shared_route_cannot_be_granted() {
        let dir = temp_dir("route");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        let claim = s
            .claim_code(&begin.code, "device-peer", None, vec![])
            .expect("认领成立");
        // ⚠️ **video_gen 没有共享面路由** ⇒ ⇒ 不许授权。
        assert!(s
            .decide(&claim.claim_id, "approve", Some(grants_of(&["video_gen"])))
            .is_err());
        // ⚠️ **未知的能力词** ⇒ ⇒ 不许授权。
        assert!(s
            .decide(&claim.claim_id, "approve", Some(grants_of(&["imagegen"])))
            .is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_consumer_side_stores_the_ticket_and_keeps_the_secret_out_of_the_table() {
        let dir = temp_dir("consumer");
        let s = store(&dir);
        let ticket = Ticket {
            pair_id: "p-0001".to_string(),
            pair_secret: "ab".repeat(32),
            peer_device_id: "device-a".to_string(),
            peer_instance_name: "shadow-a".to_string(),
            grants: grants_of(&["llm"]),
            issued_at: now_rfc3339(),
            expires_at: plus_seconds(PAIR_TTL_SECONDS),
            network_scope: NetworkScope {
                mode: "device+cidr+ssid".to_string(),
                cidr: Some("192.168.1.0/24".to_string()),
                ssid: Some("HomeWiFi".to_string()),
            },
        };
        s.store_ticket(&ticket).expect("存得下");
        let got = s.ticket_for_peer("device-a").expect("取得到");
        assert_eq!(got.pair_id, "p-0001");
        assert_eq!(got.pair_secret, ticket.pair_secret);
        let raw = std::fs::read_to_string(dir.join(GRANTS_FILE)).expect("读得到");
        assert!(!raw.contains("abab"), "授权表里不许有密钥");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_audit_records_the_decision_and_the_revoke() {
        let dir = temp_dir("audit");
        let s = store(&dir);
        let begin = s.issue_code(None).expect("发得出码");
        s.claim_code(&begin.code, "device-peer", None, vec![])
            .expect("认领成立");
        let claim = s.list_claims().expect("列得出").remove(0);
        s.decide(&claim.claim_id, "approve", Some(grants_of(&["llm"])))
            .expect("批准成立");
        let pair_id = s.list_grants().expect("列得出")[0].pair_id.clone();
        s.revoke(&pair_id).expect("吊销成立");
        let rows = audit::read(&dir, 50).expect("读得到");
        let actions: Vec<&str> = rows.iter().map(|r| r.action.as_str()).collect();
        assert!(actions.contains(&"pair_claim"), "{actions:?}");
        assert!(actions.contains(&"pair_decide"), "{actions:?}");
        assert!(actions.contains(&"pair_revoke"), "{actions:?}");
        // ⚠️ 审计里不许有明文码。
        let raw = std::fs::read_to_string(dir.join(audit::AUDIT_FILE)).expect("读得到");
        assert!(!raw.contains(&begin.code), "审计里不许有明文码");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
