//! 编码任务派发 —— **ACP client 形态**（stdio 子进程）。
//!
//! # 这一刀换掉了什么
//!
//! **旧形态**（opencode_manager.rs，**本刀一行不动**）：桌面端自己起
//! opencode serve --port N（自选端口、自开监听面），再用 HTTP
//! POST /session + POST /session/{id}/message 派活。
//!
//! **新形态**（本模块）：桌面端当 **ACP client**，起 **stdio 子进程**
//! （opencode acp / mcode acp），协议面走家族既有的
//! synapse::acp::AcpClient（**815 行，已提交**）——
//! **不手写 JSON-RPC，不自建协议适配层**。
//!
//! # 三个不可省的形状
//!
//! 1. **无端口**：ACP 子进程不开网络端口 ⇒ agent 表里**没有** host/port 格；
//! 2. **权限面留位**：AcpPermissionBroker 是插槽，默认实现
//!    DenyAllPermissions（**一律不预批**）—— 第二档「问用户确认卡」
//!    只换 broker 实现，不改编活路径；
//! 3. **失败态可分类**：AcpDispatchError 逐类可区分（未知 agent /
//!    起不来 / 没终态 / agent 报错 / 超时 / 被取消）。
//!
//! # 复用与自建的边界
//!
//! * **复用**：协议层（synapse::acp::AcpClient）、事件翻译
//!   （synapse::adk::stream::AgentStreamEvent）、子进程托管；
//! * **桌面端自己写的**：agent 表、事件再包装、权限插槽、错误分类、
//!   超时 —— 这就是「接线」（第一档，5–10 人日那一档）；
//! * **不写**：任何 JSON-RPC 帧、方法名、握手代码。

use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use synapse::acp::{AcpAgentSpec, AcpClient, AcpError};
use synapse::adk::stream::AgentStreamEvent;
use synapse::schema::Content;

/// 终态文本前缀 —— 家族 client 把停止原因包成这一句。
const FINISH_PREFIX: &str = "[ACP prompt finished: ";
/// 终态文本前缀 —— 家族 client 把 agent 侧错误包成这一句。
const ERROR_PREFIX: &str = "[ACP error: ";

/// 单次派活的默认超时（秒）—— 编码任务可能跑很久，但必须有上限。
fn default_timeout_secs() -> u64 {
    600
}

/// 桌面端 agent 表里的一条。
///
/// ⚠️ **这里没有 host / port 格** —— ACP 是 stdio 子进程形态，
///    **不开网络端口**（旧形态的 portpicker + serve 那一格整体消失）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AcpAgentEntry {
    /// 派活时用的 agent id（opencode / mcode / …）。
    pub id: String,
    /// 可执行文件名（走 PATH 查找）或绝对路径。
    pub command: String,
    /// 子命令与参数（逐字传给子进程）。
    pub args: Vec<String>,
    /// 注入子进程的环境变量（叠在继承的环境之上）。
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    /// 单次派活的超时（秒）。
    #[serde(default = "default_timeout_secs")]
    pub timeout_secs: u64,
}

impl AcpAgentEntry {
    /// 转成家族既有的启动描述（协议层由它接手，本模块不碰）。
    pub fn to_spec(&self) -> AcpAgentSpec {
        let mut spec = AcpAgentSpec::new(self.id.clone(), self.command.clone());
        spec = spec.args(self.args.iter().cloned());
        for (k, v) in &self.env {
            spec = spec.env(k, v);
        }
        spec
    }
}

/// 桌面端默认 agent 表 —— **只放 ACP 原生那两个**（报告 §7.1）。
///
/// * opencode ⇒ opencode acp（**本机已装**，但不在 PATH）
/// * mcode   ⇒ mcode acp（**原生 ACP**，本机 CLI 未装 ⇒ 装机缺口，不是接口缺口）
///
/// ⚠️ **Claude Code / Codex 不在这张表里** —— 它们自身没有 ACP 入口，
///    要经第三方适配器（@zed-industries/claude-code-acp / codex-agent-acp）
///    ⇒ ⇒ 适配器的获取、版本钉、崩溃归一是**第三档**（3–5 人日）。
/// ⚠️ **ZCode 不接** —— 它的出口是自有 ZCode Protocol，接它就得自写翻译层
///    ⇒ ⇒ 与「不自建外部协议适配层」这条硬约束正面冲突。
pub fn default_agents() -> Vec<AcpAgentEntry> {
    vec![
        AcpAgentEntry {
            id: "opencode".to_string(),
            command: "opencode".to_string(),
            args: vec!["acp".to_string()],
            env: BTreeMap::new(),
            timeout_secs: default_timeout_secs(),
        },
        AcpAgentEntry {
            id: "mcode".to_string(),
            command: "mcode".to_string(),
            args: vec!["acp".to_string()],
            env: BTreeMap::new(),
            timeout_secs: default_timeout_secs(),
        },
    ]
}

/// 派活过程中冒出来的事件（给前端的流式面）。
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AcpEvent {
    /// 文本增量。
    TokenDelta { agent: String, text: String },
    /// 工具开始。
    ToolStart { agent: String, tool: String },
    /// 工具结束。
    ToolEnd { agent: String, tool: String },
    /// 权限判定 —— **记录这一格**；今天强制力仍在协议层（家族 client 对
    /// agent 的权限请求回的是错误，不是放行）⇒ ⇒ 不宣称桌面端已能拦权限。
    Permission {
        agent: String,
        tool: String,
        decision: AcpPermissionDecision,
    },
    /// 终态：最终文本 ＋ 停止原因。
    Final {
        agent: String,
        text: String,
        stop_reason: Option<String>,
    },
    /// 出错。
    Error { agent: String, message: String },
}

/// 一次派活的结果。
#[derive(Debug, Clone, Serialize)]
pub struct AcpDispatchOutcome {
    /// 派给了哪个 agent。
    pub agent: String,
    /// 最终文本（累起来的 token 增量；agent 没吐增量时退回终态文本）。
    pub text: String,
    /// agent 报出来的工具名（按开始顺序）。
    pub tool_calls: Vec<String>,
    /// 停止原因（EndTurn / Cancelled / …）—— 干净收尾才有。
    pub stop_reason: Option<String>,
    /// 本次派活的墙钟耗时（毫秒）。
    pub duration_ms: u64,
    /// 完整事件流（流式面回放用）。
    pub events: Vec<AcpEvent>,
    /// 被默认 broker 记为「不预批」的工具名。
    pub permission_denied: Vec<String>,
}

/// 派活失败 —— **逐类可区分**，前端能据此给不同的失败出口。
#[derive(Debug, thiserror::Error)]
pub enum AcpDispatchError {
    /// 表里没有这个 agent（错误里带已知列表，省一次猜）。
    #[error("unknown ACP agent {0} (known: {1})")]
    AgentNotFound(String, String),

    /// **起不来**：子进程没起来 / 握手前就断了。
    /// 典型原因：命令没装、不在 PATH、装的是别的同名程序。
    #[error("failed to start ACP agent {agent}: {reason}")]
    Connect { agent: String, reason: String },

    /// **没终态**：流结束了但没有 Final 事件。
    /// 典型原因：子进程中途退出、协议层把请求回成了错误。
    #[error("ACP agent {0} closed the stream without a terminal event")]
    NoFinalEvent(String),

    /// **agent 侧报错**。
    #[error("ACP agent {agent} reported an error: {reason}")]
    AgentError { agent: String, reason: String },

    /// **超时**。
    #[error("ACP agent {agent} timed out after {timeout_ms} ms")]
    Timeout { agent: String, timeout_ms: u64 },

    /// **被取消**。
    #[error("ACP dispatch to {0} was cancelled")]
    Cancelled(String),
}

/// 一次权限请求（ACP session/request_permission 的形状）。
///
/// ⚠️ **本刀只把形状留住，不实现回包** —— 第二档（3–5 人日）才接
///    「问用户确认卡」。今天协议层的请求由家族 client 回成错误
///    （fail-closed），**没有任何地方硬编码成放行**。
#[derive(Debug, Clone, Serialize)]
pub struct AcpPermissionRequest {
    /// 谁要的。
    pub agent: String,
    /// 要动哪个工具。
    pub tool: String,
    /// 协议原始载荷（第二档接真请求时用）。
    pub raw: serde_json::Value,
}

/// 权限判定结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AcpPermissionDecision {
    /// 这一次放行。
    Allow,
    /// 这个工具以后都放行。
    AllowAlways,
    /// 拒绝。
    Deny,
}

/// 权限插槽 —— 第二档换实现即可，**派活路径一行不改**。
pub trait AcpPermissionBroker: Send + Sync {
    /// 判一次。
    fn decide(&self, request: &AcpPermissionRequest) -> AcpPermissionDecision;
}

/// 默认 broker —— **一律不预批**（fail-closed）。
///
/// ⚠️ 刻意**不是** Allow：把权限硬编码成放行，那是最容易骗过自己的写法。
pub struct DenyAllPermissions;

impl AcpPermissionBroker for DenyAllPermissions {
    fn decide(&self, _request: &AcpPermissionRequest) -> AcpPermissionDecision {
        AcpPermissionDecision::Deny
    }
}

/// 桌面端的 ACP 派活器。
#[derive(Clone)]
pub struct AcpDispatcher {
    agents: Arc<BTreeMap<String, AcpAgentEntry>>,
    broker: Arc<dyn AcpPermissionBroker>,
}

impl AcpDispatcher {
    /// 用给定 agent 表与权限插槽建一个派活器。
    pub fn new(agents: Vec<AcpAgentEntry>, broker: Arc<dyn AcpPermissionBroker>) -> Self {
        let mut map = BTreeMap::new();
        for entry in agents {
            map.insert(entry.id.clone(), entry);
        }
        Self {
            agents: Arc::new(map),
            broker,
        }
    }

    /// 默认 agent 表 ＋ 默认 broker（一律不预批）。
    pub fn with_defaults() -> Self {
        Self::new(default_agents(), Arc::new(DenyAllPermissions))
    }

    /// 已知 agent id（有序）。
    pub fn agent_ids(&self) -> Vec<String> {
        self.agents.keys().cloned().collect()
    }

    /// 整张 agent 表（给 Tauri 面 / 前端用）。
    pub fn agents(&self) -> Vec<AcpAgentEntry> {
        self.agents.values().cloned().collect()
    }

    /// 派一个活，收最终结果（不吐流式事件）。
    pub async fn dispatch(
        &self,
        agent_id: &str,
        task: &str,
    ) -> Result<AcpDispatchOutcome, AcpDispatchError> {
        self.dispatch_streaming(agent_id, task, |_| {}).await
    }

    /// 派一个活，边跑边吐事件，收最终结果。
    ///
    /// 全程被 agent 自己的超时兜住（tokio::time::timeout）——
    /// 子进程起不来 / 中途死掉 / 不回终态，**都有各自的错误类**。
    pub async fn dispatch_streaming(
        &self,
        agent_id: &str,
        task: &str,
        mut on_event: impl FnMut(&AcpEvent),
    ) -> Result<AcpDispatchOutcome, AcpDispatchError> {
        let entry = self
            .agents
            .get(agent_id)
            .cloned()
            .ok_or_else(|| {
                AcpDispatchError::AgentNotFound(agent_id.to_string(), self.known_ids())
            })?;

        let timeout = Duration::from_secs(entry.timeout_secs.max(1));
        let started = Instant::now();

        // —— 起 stdio 子进程（**无端口**）——
        let client = AcpClient::connect(entry.to_spec()).await.map_err(|e| match e {
            AcpError::Cancelled => AcpDispatchError::Connect {
                agent: agent_id.to_string(),
                reason: "the agent process exited before the handshake finished (is the command installed and on PATH?)".to_string(),
            },
            AcpError::Sdk(err) => AcpDispatchError::Connect {
                agent: agent_id.to_string(),
                reason: err.to_string(),
            },
        })?;

        // —— 发任务（session/new + session/prompt 由家族 client 内部做）——
        let mut stream = client
            .session()
            .prompt(task.to_string())
            .await
            .map_err(|e| match e {
                AcpError::Cancelled => AcpDispatchError::Connect {
                    agent: agent_id.to_string(),
                    reason: "the agent process exited before the prompt could be sent (is the command installed and on PATH?)".to_string(),
                },
                AcpError::Sdk(err) => AcpDispatchError::Connect {
                    agent: agent_id.to_string(),
                    reason: err.to_string(),
                },
            })?;

        let drive = async {
            let mut text = String::new();
            let mut tool_calls: Vec<String> = Vec::new();
            let mut permission_denied: Vec<String> = Vec::new();
            let mut stop_reason: Option<String> = None;
            let mut events: Vec<AcpEvent> = Vec::new();
            let mut saw_final = false;

            while let Some(ev) = stream.next().await {
                match ev {
                    AgentStreamEvent::TokenDelta { agent, delta } => {
                        text.push_str(&delta);
                        let event = AcpEvent::TokenDelta { agent, text: delta };
                        on_event(&event);
                        events.push(event);
                    }
                    AgentStreamEvent::ToolStart { agent, name, .. } => {
                        if !name.is_empty() {
                            tool_calls.push(name.clone());
                        }
                        // —— 权限面留位：这一格今天由默认 broker 记「不预批」——
                        let decision = self.broker.decide(&AcpPermissionRequest {
                            agent: agent.clone(),
                            tool: name.clone(),
                            raw: serde_json::Value::Null,
                        });
                        if decision == AcpPermissionDecision::Deny && !name.is_empty() {
                            permission_denied.push(name.clone());
                        }
                        let start = AcpEvent::ToolStart {
                            agent: agent.clone(),
                            tool: name.clone(),
                        };
                        on_event(&start);
                        events.push(start);
                        let permission = AcpEvent::Permission {
                            agent,
                            tool: name,
                            decision,
                        };
                        on_event(&permission);
                        events.push(permission);
                    }
                    AgentStreamEvent::ToolEnd { agent, name, .. } => {
                        let event = AcpEvent::ToolEnd { agent, tool: name };
                        on_event(&event);
                        events.push(event);
                    }
                    AgentStreamEvent::Final { agent, message } => {
                        saw_final = true;
                        let final_text = message_text(&message);
                        if let Some(reason) = extract_stop_reason(&final_text) {
                            stop_reason = Some(reason);
                        } else if final_text.starts_with(ERROR_PREFIX) {
                            return Err(AcpDispatchError::AgentError {
                                agent,
                                reason: final_text
                                    .trim_start_matches(ERROR_PREFIX)
                                    .trim_end_matches(']')
                                    .trim()
                                    .to_string(),
                            });
                        }
                        let event = AcpEvent::Final {
                            agent,
                            text: final_text,
                            stop_reason: stop_reason.clone(),
                        };
                        on_event(&event);
                        events.push(event);
                    }
                    AgentStreamEvent::Error { agent, error } => {
                        return Err(AcpDispatchError::AgentError {
                            agent,
                            reason: format!("{error:?}"),
                        });
                    }
                    _ => {}
                }
            }

            if !saw_final {
                // 流结束了但没有终态 ⇒ 子进程多半中途死了。
                return Err(AcpDispatchError::NoFinalEvent(agent_id.to_string()));
            }

            Ok(AcpDispatchOutcome {
                agent: agent_id.to_string(),
                text,
                tool_calls,
                stop_reason,
                duration_ms: 0,
                events,
                permission_denied,
            })
        };

        match tokio::time::timeout(timeout, drive).await {
            Err(_) => Err(AcpDispatchError::Timeout {
                agent: agent_id.to_string(),
                timeout_ms: timeout.as_millis() as u64,
            }),
            Ok(Err(e)) => Err(e),
            Ok(Ok(mut outcome)) => {
                outcome.duration_ms = started.elapsed().as_millis() as u64;
                Ok(outcome)
            }
        }
    }

    /// 已知 agent id 列表（错误信息用）。
    fn known_ids(&self) -> String {
        let ids: Vec<&str> = self.agents.keys().map(|s| s.as_str()).collect();
        if ids.is_empty() {
            "(none)".to_string()
        } else {
            ids.join(", ")
        }
    }
}

/// 把家族 client 的终态消息摊平成纯文本。
fn message_text(message: &synapse::schema::Message) -> String {
    match &message.content {
        Content::Text(s) => s.clone(),
        Content::Parts(parts) => parts
            .iter()
            .filter_map(|p| p.text.clone())
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

/// 从终态文本里把停止原因抠出来。
///
/// 家族 client 把终态包成 "[ACP prompt finished: EndTurn]"
/// ⇒ ⇒ 这里把它还原成 EndTurn。
fn extract_stop_reason(final_text: &str) -> Option<String> {
    let inner = final_text.strip_prefix(FINISH_PREFIX)?.strip_suffix(']')?;
    let reason = inner.trim().to_string();
    if reason.is_empty() {
        None
    } else {
        Some(reason)
    }
}

/// 桌面端的 agent_type ⇒ ACP agent id 映射。
///
/// ⚠️ 只映射**协议面已经就位**的那几个：
/// * opencode ⇒ opencode（原生 ACP）
/// * mcode   ⇒ mcode（原生 ACP）
/// ⚠️ claude / codex ⇒ **第三档**才接（要经第三方适配器）；
/// ⚠️ openclaw / custom ⇒ 没有 ACP 入口。
pub fn acp_agent_id_for(agent_type: &str) -> Option<&'static str> {
    match agent_type {
        "opencode" => Some("opencode"),
        "mcode" => Some("mcode"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_agents_are_native_acp_only() {
        let agents = default_agents();
        assert_eq!(agents.len(), 2);
        assert_eq!(agents[0].id, "opencode");
        assert_eq!(agents[1].id, "mcode");
        for a in &agents {
            assert_eq!(a.args, vec!["acp".to_string()], "{} must spawn the acp subcommand", a.id);
        }
    }

    #[test]
    fn agent_entry_has_no_host_or_port_field() {
        // 无端口是 ACP 形态的**结构事实**：字段表里不许出现 host / port / url。
        let json = serde_json::to_value(&default_agents()[0]).expect("serialize");
        let keys: Vec<String> = json
            .as_object()
            .expect("object")
            .keys()
            .cloned()
            .collect();
        for banned in ["host", "port", "url", "base_url"] {
            assert!(
                !keys.iter().any(|k| k == banned),
                "ACP agent entry must not carry a {banned} field (keys: {keys:?})"
            );
        }
    }

    #[test]
    fn stop_reason_extraction() {
        assert_eq!(
            extract_stop_reason("[ACP prompt finished: EndTurn]"),
            Some("EndTurn".to_string())
        );
        assert_eq!(extract_stop_reason("regular assistant text"), None);
        assert_eq!(extract_stop_reason("[ACP prompt finished: ]"), None);
    }

    #[test]
    fn default_broker_denies_everything() {
        let broker = DenyAllPermissions;
        let request = AcpPermissionRequest {
            agent: "opencode".to_string(),
            tool: "write_file".to_string(),
            raw: serde_json::Value::Null,
        };
        assert_eq!(
            broker.decide(&request),
            AcpPermissionDecision::Deny,
            "the default broker must never pre-approve a permission"
        );
    }

    #[tokio::test]
    async fn unknown_agent_is_reported_with_known_list() {
        let dispatcher = AcpDispatcher::with_defaults();
        let err = dispatcher.dispatch("nope", "hi").await.unwrap_err();
        match err {
            AcpDispatchError::AgentNotFound(id, known) => {
                assert_eq!(id, "nope");
                assert!(known.contains("opencode"), "known list must be helpful: {known}");
            }
            other => panic!("unexpected error: {other:?}"),
        }
    }

    #[tokio::test]
    async fn missing_binary_fails_instead_of_returning_empty_success() {
        let dispatcher = AcpDispatcher::new(
            vec![AcpAgentEntry {
                id: "missing".to_string(),
                command: "shadow-acp-no-such-binary-20261220".to_string(),
                args: vec!["acp".to_string()],
                env: BTreeMap::new(),
                timeout_secs: 30,
            }],
            Arc::new(DenyAllPermissions),
        );
        let err = dispatcher.dispatch("missing", "hi").await.unwrap_err();
        // 起不来 / 没终态 都算失败 —— **绝不能**是 Ok。
        assert!(
            matches!(
                err,
                AcpDispatchError::Connect { .. } | AcpDispatchError::NoFinalEvent(_)
            ),
            "unexpected error class: {err:?}"
        );
    }

    #[test]
    fn agent_type_mapping_covers_native_acp_only() {
        assert_eq!(acp_agent_id_for("opencode"), Some("opencode"));
        assert_eq!(acp_agent_id_for("mcode"), Some("mcode"));
        assert_eq!(acp_agent_id_for("claude"), None);
        assert_eq!(acp_agent_id_for("codex"), None);
        assert_eq!(acp_agent_id_for("openclaw"), None);
    }
}
