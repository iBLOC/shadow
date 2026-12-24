//! agents.toml — which agents participate in a comparison run.

use crate::agent::{CliAgent, OpenAiAgent};
use serde::{Deserialize, Serialize};

/// Optional judge (LLM-as-judge for `llm-judge` scorers). Any
/// OpenAI-compatible endpoint works; a strong model is recommended —
/// judging with the same small model under test defeats the purpose.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JudgeConfig {
    pub base_url: String,
    pub model: String,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub api_key_env: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentsConfig {
    #[serde(default)]
    pub judge: Option<JudgeConfig>,
    #[serde(default, rename = "agent")]
    pub agents: Vec<AgentSpec>,
}

/// One comparison participant.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "adapter", rename_all = "lowercase")]
pub enum AgentSpec {
    /// The real Shadow-Desktop app, driven through its wdio WebDriver
    /// surface — benchmark doubles as full-stack functional test.
    #[serde(rename = "shadow-desktop")]
    ShadowDesktop {
        name: String,
        #[serde(default = "df_webdriver")]
        webdriver_url: String,
        #[serde(default = "df_app_url")]
        app_url: String,
        #[serde(default = "df_reply_timeout")]
        reply_timeout_secs: u64,
        /// Runner-level per-task wall clock. The desktop adapter's own
        /// reply window (600s) is pointless if the runner kills the
        /// task at the 180s default first — set this to match.
        #[serde(default)]
        task_timeout_secs: Option<u64>,
    },
    /// OpenAI-compatible chat endpoint (shadow embedded neuron, DeepSeek
    /// API, vLLM-hosted open models…).
    OpenAi {
        name: String,
        base_url: String,
        model: String,
        #[serde(default)]
        api_key: Option<String>,
        /// Env var holding the API key (keys stay out of config files).
        #[serde(default)]
        api_key_env: Option<String>,
        #[serde(default = "df_max_tokens")]
        max_tokens: u32,
        #[serde(default = "df_timeout")]
        timeout_secs: u64,
        /// Session-memory tuning. `None` falls back to
        /// `SessionConfig::default()` (no auto-compression,
        /// unlimited tasks, drift detection on).
        #[serde(default)]
        session: Option<SessionConfig>,
        /// One-shot (default) or the agentic tool-calling loop.
        /// `[agent.mode] kind = "agentic" max_steps = 30`.
        #[serde(default)]
        mode: crate::agent::AgentMode,
        /// Runner-level per-task wall clock override (reasoning
        /// models need more than the default; a slow MiMo episode
        /// dies at 180s otherwise).
        #[serde(default)]
        task_timeout_secs: Option<u64>,
    },
    /// Local agent CLI driven on argv (`{prompt}` / `{workdir}`
    /// placeholders): openclaw, pi, dsh (DeepSeek Harness), aider…
    Cli {
        name: String,
        command: Vec<String>,
        #[serde(default = "df_timeout")]
        timeout_secs: u64,
        #[serde(default)]
        task_timeout_secs: Option<u64>,
    },
    /// encephalon 独立栈 A2A endpoint (subject #1 of 2, see
    /// docs/benchmark-positioning.md §0) — POST /a2a/tasks/send with
    /// skill routing. `skill` selects the target lobe.
    Encephalon {
        name: String,
        a2a_base_url: String,
        skill: String,
        #[serde(default = "df_timeout")]
        timeout_secs: u64,
        #[serde(default)]
        session: Option<SessionConfig>,
        #[serde(default)]
        task_timeout_secs: Option<u64>,
    },
    /// In-process zen rule engine (the brain's data gateway) — the deterministic
    /// subject for the rule-engine-smoke suite. Not an LLM: answers
    /// are "notify" / "ignore" from the engine's FEEL evaluation.
    /// Takes no config; the bath-guard rule is registered in code.
    #[serde(rename = "rule-engine")]
    RuleEngine {
        name: String,
        #[serde(default)]
        task_timeout_secs: Option<u64>,
    },
}

fn df_max_tokens() -> u32 {
    512
}
fn df_timeout() -> u64 {
    300
}

fn df_webdriver() -> String {
    "http://127.0.0.1:4445".into()
}
fn df_app_url() -> String {
    "http://localhost:1420".into()
}
fn df_reply_timeout() -> u64 {
    600
}

/// Session-memory configuration for an agent. The bench runner
/// holds one `LocalHippocampusShim` per (agent, suite) pair and
/// uses these thresholds to decide when to compress accumulated
/// `prior_traces` (prefrontal-shaped fixed-template LLM
/// summarization) and when to branch the session (drop the
/// buffer, write a checkpoint, start fresh).
///
/// Defaults are deliberately generous: a typical long-suite run
/// (10–20 tasks, each < 2k tokens of answer) stays well under
/// the compress threshold. Operators tune these in agents-tb.toml
/// per agent if they want to test the threshold behavior.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionConfig {
    /// When `cumulative_tokens` exceeds this, run a compression
    /// pass (sliding window if no `TextSummarizer` is wired, LLM
    /// summarize otherwise). Default 0 = never auto-compress.
    #[serde(default)]
    pub compress_at_tokens: usize,
    /// Target token count for the compressed buffer. The summarizer
    /// is told to keep its reply under this cap. Default 0 = no
    /// target (sliding window halves regardless).
    #[serde(default)]
    pub target_tokens: usize,
    /// After this many tasks in the same session, force a
    /// branch. Default 0 = no max (session runs the full suite).
    #[serde(default)]
    pub branch_at_tasks: usize,
    /// Enable framework-tag-based topic-drift detection. Default
    /// true; off skips drift events entirely.
    #[serde(default = "df_true")]
    pub detect_drift: bool,
}

impl Default for SessionConfig {
    fn default() -> Self {
        Self {
            compress_at_tokens: 0,    // off by default (back-compat)
            target_tokens: 0,
            branch_at_tasks: 0,       // unlimited by default
            detect_drift: true,
        }
    }
}

fn df_true() -> bool {
    true
}

impl AgentSpec {
    pub fn name(&self) -> &str {
        match self {
            AgentSpec::ShadowDesktop { name, .. } => name,
            AgentSpec::OpenAi { name, .. } => name,
            AgentSpec::Cli { name, .. } => name,
            AgentSpec::Encephalon { name, .. } => name,
            AgentSpec::RuleEngine { name, .. } => name,
        }
    }

    /// Runner-level per-task wall clock override. `None` = use the
    /// runner's default. Reasoning models (MiMo) and the desktop
    /// subject both need more than 180s; hard-coding `--timeout` on
    /// every invocation does not scale across mixed-agent sweeps.
    pub fn task_timeout_secs(&self) -> Option<u64> {
        match self {
            AgentSpec::ShadowDesktop { task_timeout_secs, .. }
            | AgentSpec::OpenAi { task_timeout_secs, .. }
            | AgentSpec::Cli { task_timeout_secs, .. }
            | AgentSpec::Encephalon { task_timeout_secs, .. }
            | AgentSpec::RuleEngine { task_timeout_secs, .. } => *task_timeout_secs,
        }
    }

    /// Returns the agent's session-memory configuration, falling
    /// back to `SessionConfig::default()` (no auto-compression,
    /// unlimited tasks, drift detection on) for variants that
    /// don't carry a `session` field.
    pub fn session_config(&self) -> SessionConfig {
        match self {
            AgentSpec::OpenAi { session, .. } => session.clone().unwrap_or_default(),
            AgentSpec::Encephalon { session, .. } => session.clone().unwrap_or_default(),
            // CLI / ShadowDesktop don't carry session today —
            // the runner reads prior_traces from the previous
            // task's stdout / wdio DOM dump respectively, so
            // hippocampus-shaped shim doesn't apply yet. Default
            // values still let the runner work without crashing.
            AgentSpec::Cli { .. } | AgentSpec::ShadowDesktop { .. } => SessionConfig::default(),
            // Deterministic engine — no memory, no drift, no LLM.
            AgentSpec::RuleEngine { .. } => SessionConfig {
                compress_at_tokens: 0,
                target_tokens: 0,
                branch_at_tasks: 0,
                detect_drift: false,
            },
        }
    }

    pub fn into_adapter(self) -> crate::agent::AgentAdapterBox {
        match self {
            AgentSpec::ShadowDesktop {
                name,
                webdriver_url,
                app_url,
                reply_timeout_secs,
                ..
            } => Box::new(crate::desktop_agent::ShadowDesktopAgent::new(
                name,
                webdriver_url,
                app_url,
                reply_timeout_secs,
            )),
            AgentSpec::OpenAi {
                name,
                base_url,
                model,
                api_key,
                api_key_env,
                max_tokens,
                timeout_secs,
                mode,
                // `session` lives on the runner side, not the
                // adapter — the adapter is stateless. The
                // runner reads `AgentSpec::session_config()`
                // and constructs the hippocampus shim from it.
                ..
            } => Box::new(OpenAiAgent {
                name,
                base_url,
                model,
                api_key,
                api_key_env,
                max_tokens,
                timeout_secs,
                mode,
            }),
            AgentSpec::Cli {
                name,
                command,
                timeout_secs,
                ..
            } => Box::new(CliAgent {
                name,
                command,
                timeout_secs,
            }),
            AgentSpec::Encephalon {
                name,
                a2a_base_url,
                skill,
                timeout_secs,
                ..
            } => Box::new(crate::encephalon_agent::EncephalonAgent {
                name,
                a2a_base_url,
                skill,
                timeout_secs,
            }),
            AgentSpec::RuleEngine { .. } => {
                Box::new(crate::rule_engine_agent::RuleEngineAgent::new_bath_guard())
            }
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("IO: {0}")]
    Io(#[from] std::io::Error),
    #[error("TOML: {0}")]
    Toml(#[from] toml::de::Error),
}

impl AgentsConfig {
    pub fn load(path: &std::path::Path) -> Result<Self, ConfigError> {
        let raw = std::fs::read_to_string(path)?;
        Ok(toml::from_str(&raw)?)
    }

    pub fn into_adapters(
        self,
        only: Option<&[String]>,
    ) -> Vec<Box<dyn crate::agent::AgentAdapter>> {
        self.agents
            .into_iter()
            .filter(|a| only.map(|names| names.iter().any(|n| n == a.name())).unwrap_or(true))
            .map(|a| a.into_adapter())
            .collect()
    }

    /// Build the judge client (for `llm-judge` scorers).
    pub fn judge_client(&self) -> Option<OpenAiAgent> {
        self.judge.as_ref().map(|j| OpenAiAgent {
            name: "judge".into(),
            base_url: j.base_url.clone(),
            model: j.model.clone(),
            api_key: j.api_key.clone(),
            api_key_env: j.api_key_env.clone(),
            max_tokens: 256,
            timeout_secs: 120,
            // The judge is a one-shot completion — never the tool loop.
            mode: crate::agent::AgentMode::OneShot,
        })
    }
}

#[cfg(test)]
mod session_config_tests {
    use super::*;

    /// The [agent.session] sub-table in agents-tb.toml must parse
    /// into SessionConfig on the OpenAi variant. Guards the TOML
    /// shape used by deepseek-compress in the long-context run.
    #[test]
    fn openai_session_subtable_parses() {
        let toml = r##"[[agent]]
adapter = "openai"
name = "deepseek-compress"
base_url = "https://api.deepseek.com/v1"
model = "deepseek-chat"
[agent.session]
compress_at_tokens = 1200
target_tokens = 400
branch_at_tasks = 0
detect_drift = false
"##;
        let cfg: AgentsConfig = toml::from_str(toml).expect("parse");
        let s = cfg.agents[0].session_config();
        assert_eq!(s.compress_at_tokens, 1200);
        assert_eq!(s.target_tokens, 400);
        assert_eq!(s.branch_at_tasks, 0);
        assert!(!s.detect_drift);
    }

    /// Agents without a [agent.session] block get the default
    /// (no compression, no branch, drift on).
    #[test]
    fn missing_session_falls_back_to_default() {
        let toml = r##"[[agent]]
adapter = "openai"
name = "deepseek-chat"
base_url = "https://api.deepseek.com/v1"
model = "deepseek-chat"
"##;
        let cfg: AgentsConfig = toml::from_str(toml).expect("parse");
        let s = cfg.agents[0].session_config();
        assert_eq!(s.compress_at_tokens, 0);
        assert!(s.detect_drift);
    }

    /// `[agent.mode] kind = "agentic" max_steps = 30` must reach the
    /// adapter — the agentic scaffold in agents-tb.toml used to be
    /// silently ignored (serde drops unknown fields), so every
    /// "agentic" agent actually ran one-shot.
    #[test]
    fn agent_mode_subtable_parses() {
        let toml = r##"[[agent]]
adapter = "openai"
name = "ds-agentic"
base_url = "https://api.deepseek.com/v1"
model = "deepseek-chat"
[agent.mode]
kind = "agentic"
max_steps = 30
"##;
        let cfg: AgentsConfig = toml::from_str(toml).expect("parse");
        match &cfg.agents[0] {
            AgentSpec::OpenAi { mode, .. } => assert_eq!(
                mode,
                &crate::agent::AgentMode::Agentic { max_steps: 30 }
            ),
            other => panic!("expected openai variant, got {other:?}"),
        }
    }

    /// Per-agent task timeout: the desktop subject needs 600s while
    /// the runner default is 180s — a sweep mixing both died at 180s
    /// (4 tasks at exactly 180.0s, 2026-10-27) before this existed.
    #[test]
    fn task_timeout_override_parses() {
        let toml = r##"[[agent]]
adapter = "shadow-desktop"
name = "desktop"
webdriver_url = "http://127.0.0.1:4445"
app_url = "http://localhost:1420"
reply_timeout_secs = 600
task_timeout_secs = 600
"##;
        let cfg: AgentsConfig = toml::from_str(toml).expect("parse");
        assert_eq!(cfg.agents[0].task_timeout_secs(), Some(600));

        // Absent → None (runner default applies).
        let toml2 = r##"[[agent]]
adapter = "openai"
name = "ds"
base_url = "https://api.deepseek.com/v1"
model = "deepseek-chat"
"##;
        let cfg2: AgentsConfig = toml::from_str(toml2).expect("parse");
        assert_eq!(cfg2.agents[0].task_timeout_secs(), None);
    }

    /// Without a `[agent.mode]` table the adapter stays one-shot.
    #[test]
    fn missing_mode_defaults_to_one_shot() {
        let toml = r##"[[agent]]
adapter = "openai"
name = "ds"
base_url = "https://api.deepseek.com/v1"
model = "deepseek-chat"
"##;
        let cfg: AgentsConfig = toml::from_str(toml).expect("parse");
        match &cfg.agents[0] {
            AgentSpec::OpenAi { mode, .. } => {
                assert_eq!(mode, &crate::agent::AgentMode::OneShot)
            }
            other => panic!("expected openai variant, got {other:?}"),
        }
    }

    /// The `encephalon` adapter key must parse into the `Encephalon`
    /// variant (renamed from `brain` on 2026-10-27). Guards against the
    /// config/code drift that a renamed variant silently reintroduces:
    /// serde would reject the unknown tag at load time.
    #[test]
    fn encephalon_adapter_key_parses() {
        let toml = r##"[[agent]]
adapter = "encephalon"
name = "encephalon-a2a"
a2a_base_url = "http://127.0.0.1:8082"
skill = "chat"
"##;
        let cfg: AgentsConfig = toml::from_str(toml).expect("parse");
        match &cfg.agents[0] {
            AgentSpec::Encephalon { skill, .. } => assert_eq!(skill, "chat"),
            other => panic!("expected encephalon variant, got {other:?}"),
        }
    }
}
