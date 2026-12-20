//! 桌面端 **ACP 派活面** —— 承载级探针（真起 stdio 子进程跑通一趟）。
//!
//! ⚠️ **它 include 的是桌面端真正用的那份文件** —— #[path] 指到
//!    shadow-desktop/src-tauri/src/acp_dispatch.rs
//!    ⇒ ⇒ 验的不是「抄一份的实现」，是**产物里那一行**。
//!
//! ⚠️ 真机那一格用的是**真的 ACP agent 子进程**：探针 crate 自己的
//!    acp_stub_agent（官方 SDK 写的 agent 侧替身，走真 stdio 管道、
//!    真 initialize 握手、真 session/new + session/prompt）。

#[path = "../../src-tauri/src/acp_dispatch.rs"]
mod acp_dispatch;

use std::collections::BTreeMap;
use std::sync::Arc;

use acp_dispatch::{
    AcpAgentEntry, AcpDispatchError, AcpDispatcher, AcpPermissionBroker, AcpPermissionDecision,
    AcpPermissionRequest, DenyAllPermissions,
};

/// 判据台账 —— 最后一条红就退非 0。
struct Judge {
    failures: Vec<String>,
    checks: usize,
}

impl Judge {
    fn new() -> Self {
        Self {
            failures: Vec::new(),
            checks: 0,
        }
    }

    fn check(&mut self, name: &str, ok: bool, detail: String) {
        self.checks += 1;
        println!("[{}] {name} —— {detail}", if ok { "PASS" } else { "FAIL" });
        if !ok {
            self.failures.push(name.to_string());
        }
    }

    fn observe(&self, name: &str, detail: String) {
        println!("[OBSERVE] {name} —— {detail}");
    }
}

fn entry(id: &str, command: &str, args: &[&str], timeout_secs: u64) -> AcpAgentEntry {
    AcpAgentEntry {
        id: id.to_string(),
        command: command.to_string(),
        args: args.iter().map(|s| s.to_string()).collect(),
        env: BTreeMap::new(),
        timeout_secs,
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn acp_dispatch_probe() {
    let mut judge = Judge::new();

    // —— C1: 默认 agent 表 —— 只有 ACP 原生那两个，且都是 acp 子命令 ——
    let dispatcher = AcpDispatcher::with_defaults();
    let ids = dispatcher.agent_ids();
    judge.check(
        "C1-default-agent-table",
        // ⚠️ 派活器内部是 **BTreeMap** ⇒ ⇒ id 列表是**字典序**（不是插入序）
        //    ⇒ ⇒ 这条判据盯的是「集合 ＋ 确定性」，不是「谁写在前面」。
        ids == vec!["mcode".to_string(), "opencode".to_string()],
        format!("agent ids = {ids:?}"),
    );
    let all_acp = dispatcher
        .agents()
        .iter()
        .all(|a| a.args == vec!["acp".to_string()]);
    judge.check(
        "C1b-default-agents-spawn-acp-subcommand",
        all_acp,
        format!("agents = {:?}", dispatcher.agents()),
    );

    // —— C2: 未知 agent 报错带已知列表 ——
    let err = dispatcher.dispatch("nope", "hi").await.unwrap_err();
    let c2 = matches!(&err, AcpDispatchError::AgentNotFound(id, known) if id == "nope" && known.contains("opencode"));
    judge.check(
        "C2-unknown-agent-reports-known-list",
        c2,
        format!("error = {err}"),
    );

    // —— C3: 默认权限 broker 一律不预批 ——
    let decision = DenyAllPermissions.decide(&AcpPermissionRequest {
        agent: "opencode".to_string(),
        tool: "write_file".to_string(),
        raw: serde_json::Value::Null,
    });
    judge.check(
        "C3-default-broker-denies",
        decision == AcpPermissionDecision::Deny,
        format!("decision = {decision:?}"),
    );

    // —— C4: **真机** —— 真起一个 stdio 子进程（stub agent）跑通一趟 ——
    let stub_path = env!("CARGO_BIN_EXE_acp_stub_agent");
    let stub = AcpDispatcher::new(
        vec![entry("stub", stub_path, &[], 60)],
        Arc::new(DenyAllPermissions),
    );
    let mut seen: Vec<String> = Vec::new();
    let task = "hello-acp-probe";
    let outcome = stub
        .dispatch_streaming("stub", task, |ev| {
            seen.push(match ev {
                acp_dispatch::AcpEvent::TokenDelta { text, .. } => format!("token:{text}"),
                acp_dispatch::AcpEvent::ToolStart { tool, .. } => format!("tool_start:{tool}"),
                acp_dispatch::AcpEvent::ToolEnd { tool, .. } => format!("tool_end:{tool}"),
                acp_dispatch::AcpEvent::Permission { tool, decision, .. } => {
                    format!("permission:{tool}:{decision:?}")
                }
                acp_dispatch::AcpEvent::Final { text, stop_reason, .. } => {
                    format!("final:{}:{:?}", text, stop_reason)
                }
                acp_dispatch::AcpEvent::Error { message, .. } => format!("error:{message}"),
            })
        })
        .await;

    match outcome {
        Ok(outcome) => {
            judge.check(
                "C4a-real-subprocess-roundtrip",
                outcome.text.contains("ACP-STUB-ECHO"),
                format!(
                    "text = {:?} | stop_reason = {:?} | duration_ms = {}",
                    outcome.text, outcome.stop_reason, outcome.duration_ms
                ),
            );
            judge.check(
                "C4b-stop-reason-extracted",
                outcome.stop_reason.as_deref() == Some("EndTurn"),
                format!("stop_reason = {:?}", outcome.stop_reason),
            );
            let has_token = seen.iter().any(|s| s.starts_with("token:"));
            let has_final = seen.iter().any(|s| s.starts_with("final:"));
            judge.check(
                "C4c-streaming-events-delivered",
                has_token && has_final,
                format!("events = {:?}", seen),
            );
        }
        Err(e) => {
            judge.check(
                "C4a-real-subprocess-roundtrip",
                false,
                format!("dispatch failed: {e} | events = {seen:?}"),
            );
        }
    }

    // —— C5: **失败态** —— 命令不存在 ⇒ 必须报错，绝不能是「空成功」 ——
    let missing = AcpDispatcher::new(
        vec![entry(
            "missing",
            "shadow-acp-no-such-binary-20261220",
            &["acp"],
            30,
        )],
        Arc::new(DenyAllPermissions),
    );
    match missing.dispatch("missing", "hi").await {
        Ok(outcome) => judge.check(
            "C5-missing-binary-fails",
            false,
            format!("expected an error, got Ok(text={:?})", outcome.text),
        ),
        Err(e) => {
            let classified = matches!(
                e,
                AcpDispatchError::Connect { .. }
                    | AcpDispatchError::NoFinalEvent(_)
                    | AcpDispatchError::Timeout { .. }
                    | AcpDispatchError::Cancelled(_)
            );
            judge.check(
                "C5-missing-binary-fails",
                classified,
                format!("error class = {}", e),
            );
        }
    }

    // —— C6: **真 opencode** —— 绝对路径起真的 opencode-cli.exe acp ——
    //    这一格是**观察**，不是判据（要模型与认证才能跑完）；
    //    但**握手**本身能不能成，是真读数。
    let opencode_bin = "C:/Users/87462/AppData/Local/Programs/@opencode-aidesktop/resources/opencode-cli.exe";
    if std::path::Path::new(opencode_bin).exists() {
        let real = AcpDispatcher::new(
            vec![entry("opencode-real", opencode_bin, &["acp"], 25)],
            Arc::new(DenyAllPermissions),
        );
        match real.dispatch("opencode-real", "reply with the single word: ok").await {
            Ok(outcome) => judge.observe(
                "C6-real-opencode",
                format!(
                    "ROUNDTRIP_OK text={:?} stop_reason={:?} duration_ms={}",
                    outcome.text, outcome.stop_reason, outcome.duration_ms
                ),
            ),
            Err(e) => judge.observe("C6-real-opencode", format!("FAILED class={}", e)),
        }
    } else {
        judge.observe(
            "C6-real-opencode",
            "SKIPPED: binary not found on this machine".to_string(),
        );
    }

    println!(
        "PROBE_SUMMARY checks={} failures={} failures_list={:?}",
        judge.checks,
        judge.failures.len(),
        judge.failures
    );
    assert!(
        judge.failures.is_empty(),
        "probe failures: {:?}",
        judge.failures
    );
}
