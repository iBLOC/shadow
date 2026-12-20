//! ACP 测试替身（**agent 侧**）—— 真协议、真 stdio、真子进程。
//!
//! ⚠️ **形状抄自家族既有的 prefrontal/src/bin/acp_stub_agent.rs**（73 行）
//!    ⇒ ⇒ 用的是官方 SDK（agent_client_protocol），**不是手写 JSON-RPC**。
//! ⚠️ 它是**测试替身**，不是产品代码：只在探针 crate 里存在。
//!
//! 对每个 prompt 回一条 ACP-STUB-ECHO: <prompt text> 的 agent_message_chunk，
//! 然后 EndTurn。

use agent_client_protocol::schema::v1::{
    AgentCapabilities, ContentBlock, ContentChunk, InitializeRequest, InitializeResponse,
    NewSessionRequest, NewSessionResponse, PromptRequest, PromptResponse, SessionId,
    SessionNotification, SessionUpdate, StopReason, TextContent,
};
use agent_client_protocol::{Agent, Client, ConnectionTo, Responder, Stdio};

fn prompt_text(request: &PromptRequest) -> String {
    request
        .prompt
        .iter()
        .filter_map(|block| match block {
            ContentBlock::Text(text) => Some(text.text.clone()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[tokio::main]
async fn main() -> agent_client_protocol::Result<()> {
    Agent
        .builder()
        .name("acp-stub-agent")
        .on_receive_request(
            async |request: InitializeRequest,
                   responder: Responder<InitializeResponse>,
                   _connection: ConnectionTo<Client>| {
                responder.respond(
                    InitializeResponse::new(request.protocol_version)
                        .agent_capabilities(AgentCapabilities::new()),
                )
            },
            agent_client_protocol::on_receive_request!(),
        )
        .on_receive_request(
            async |_request: NewSessionRequest,
                   responder: Responder<NewSessionResponse>,
                   _connection: ConnectionTo<Client>| {
                responder.respond(NewSessionResponse::new(SessionId::new("acp-stub-session")))
            },
            agent_client_protocol::on_receive_request!(),
        )
        .on_receive_request(
            async |request: PromptRequest,
                   responder: Responder<PromptResponse>,
                   connection: ConnectionTo<Client>| {
                let text = prompt_text(&request);
                let echo = format!("ACP-STUB-ECHO: {text}");
                connection.send_notification(SessionNotification::new(
                    request.session_id.clone(),
                    SessionUpdate::AgentMessageChunk(ContentChunk::new(ContentBlock::Text(
                        TextContent::new(echo),
                    ))),
                ));
                responder.respond(PromptResponse::new(StopReason::EndTurn))
            },
            agent_client_protocol::on_receive_request!(),
        )
        .connect_to(Stdio::new())
        .await
}
