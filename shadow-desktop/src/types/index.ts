// ====================
// Agent Types - Extended
// ====================

// Agent Category: Built-in vs External
export type AgentCategory = 'built-in' | 'external';

// Built-in Agent roles
export type BuiltInRole = 'planner' | 'coordinator' | 'executor';

// External Agent types
export type ExternalAgentType = 'opencode' | 'openclaw' | 'claude' | 'custom' | 'mcp';

// Communication protocol
export type AgentProtocol = 'a2a' | 'opencode' | 'openclaw' | 'mcp';

// Agent Interface
export interface Agent {
  id: string;
  name: string;
  category: AgentCategory;
  // Built-in specific
  role?: BuiltInRole;
  planLogic?: string;
  // External specific
  externalType?: ExternalAgentType;
  protocol?: AgentProtocol;
  endpoint?: string;
  apiKey?: string;
  // Model configuration
  modelConfig?: AgentModelConfig;
  // Common
  status: 'online' | 'offline' | 'busy';
  description?: string;
  capabilities: string[];
  createdAt: Date;
  updatedAt: Date;
}

// Legacy alias for backward compatibility
export interface LegacyAgent {
  id: string;
  name: string;
  type: 'opencode' | 'openclaw' | 'claude' | 'custom';
  endpoint?: string;
  apiKey?: string;
  status: 'online' | 'offline' | 'busy';
  description?: string;
  capabilities: string[];
  createdAt: Date;
  updatedAt: Date;
}

// ====================
// A2A Protocol Types
// ====================

export type A2AMessageType = 'request' | 'response' | 'notification';

export interface A2AMessage {
  id: string;
  type: A2AMessageType;
  method: string;
  params: Record<string, unknown>;
  from: string;  // agent ID
  to: string;    // agent ID
  correlationId?: string;
  timestamp: string;
}

// Task delegation
export interface TaskDelegate {
  id: string;
  taskId: string;
  goal: string;
  context: Record<string, unknown>;
  fileLinks: FileLink[];
  deadline?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
}

// Task result
export interface TaskResult {
  taskId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: string;
  error?: string;
  fileLinks: FileLink[];
  completedAt?: string;
}

// ====================
// File Link Types (Active Authorization)
// ====================

export type FileLinkPermission = 'read' | 'write' | 'read-write';

export interface FileLink {
  id: string;
  path: string;
  permission: FileLinkPermission;
  expiresAt: string;
  token: string;
  createdBy: string;
}

export interface FileLinkRequest {
  paths: string[];
  permission: FileLinkPermission;
  expiresIn: number;  // seconds
}

// ====================
// Storage Types (neon + S3)
// ====================

export type StorageBackend = 's3' | 'oss' | 'minio' | 'local';

export interface StorageConfig {
  backend: StorageBackend;
  // S3/OSS config
  bucket?: string;
  endpoint?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  // Local config
  basePath?: string;
}

export interface FileMetadata {
  key: string;
  size: number;
  contentType: string;
  lastModified: string;
  etag: string;
}

export interface UploadResult {
  path: string;
  etag: string;
  size: number;
}

export interface AgentTask {
  id: string;
  agentId: string;
  title: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: string;
  error?: string;
  createdAt: Date;
  completedAt?: Date;
}

// Conversation Types

/** Media kind of a unified-inbox session. The same Conversation entity
 *  serves both AI-attended chat (text) and "recording mode" (audio/video,
 *  AI replies suppressed — purely capture then summarize).
 *  Persisted state predating this field defaults to 'text'. */
export type ConversationKind = 'text' | 'audio' | 'video';

export type RecordingMode = 'audio' | 'video';

/**
 * **触发源** —— 形象动作是被什么触发的。
 *
 * ⚠️ 只有这两种：用户**发了一条消息**，或用户的**说话被识别出来**
 * ⇒ ⇒ （mirage 侧 `UserEvent` 的两档，逐字对齐）。
 */
export type AvatarActionSource = 'message' | 'speech';

/**
 * **一次形象动作的回执** —— 「转没转」的**可核读数**。
 *
 * ⚠️ **形状来自 mirage 侧**（客户端只照抄，不自己解释）——
 *   · `motion_id` ＝ 真转了的那条动作（没转 ⇒ null）；
 *   · `reason` ＝ 没转的原因码（1 防抖／2 冷却／3 同动作去重／4 动作库里没有）；
 *   · `error` ＝ **连问都没问到**（调不动 mirage 侧）—— 与「没转」**不是一回事**。
 */
export interface AvatarActionRecord {
  /** 触发源（发消息／说话）。 */
  source: AvatarActionSource;
  /** 触发它的那条消息 id（说话那一路没有 ⇒ null）。 */
  trigger_message_id: string | null;
  /** 转了没有（mirage 侧判的，客户端不判）。 */
  triggered: boolean;
  /** 没转的原因码（转了 ⇒ null）。 */
  reason: number | null;
  /** 动作 id（例如 turn_around）—— 没转 ⇒ null。 */
  motion_id: string | null;
  /** 什么时候上报的（ISO 8601，UTC）。 */
  at: string;
  /** 连问都没问到时的实话（不许静悄悄）。 */
  error?: string;
}

export interface Conversation {
  id: string;
  agentId?: string;
  sessionId?: string;  // Prefrontal session ID
  title: string;
  messages: Message[];
  createdAt: Date;
  updatedAt: Date;
  /**
   * 归档 —— **软标记**（可恢复）：会话还在，只是离开默认列表。
   *
   * ⚠️ 老数据（localStorage 里早于这个字段的）没有它 ⇒ ⇒ 读不到就是没归档。
   */
  archived?: boolean;
  /** Media modality. Drives main-pane rendering and the sidebar icon.
   *  - 'text'  → chat composer + AI stream (existing ConversationPage path)
   *  - 'audio' → RecordingPanel with `recording_start { mode: 'audio' }`
   *  - 'video' → RecordingPanel with `recording_start { mode: 'video' }` */
  kind?: ConversationKind;
  /** Recording-only bookkeeping (mirrors RecordingSession in tauri lib.rs).
   *  `recordingWallclockStartMs` drives the live elapsed timer when the
   *  recording is still active (recordingEndedAt === null). Only set when
   *  kind === 'audio' | 'video'. */
  recordingStartedAt?: string;
  recordingEndedAt?: string | null;
  recordingWallclockStartMs?: number;
  /**
   * **形象动作的账** —— 这一轮会话里每一次「形象动没动」的回执。
   *
   * ⚠️ **只留最近的**（见 `lib/avatarAction.ts` 的上限）⇒ ⇒ 历史文件不会无限长。
   * ⚠️ **不渲染** —— 形象自己转身是自然交互 ⇒ ⇒ 那一格只做记录，
   *   **不许**在界面上加提示／横幅／气泡。
   */
  avatar_actions?: AvatarActionRecord[];
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  attachments?: Attachment[];
  /** ChatBI structured payload (if the assistant response is a chart query result). */
  chatbi?: import('../lib/chatbi/guards').ChatBiPayload;
  /** visual_qa clarification chip (when the user must pick a source). */
  visual_qa_clarification?: VisualQaClarification;
  /** Feishu share card (DOC-03). Surfaced when a task's workbook
   *  has just been published to Feishu via document_publish_feishu. */
  feishu_published?: FeishuPublished;
  /** Audio event chip (BC-01..05 baby-cry monitoring). Surfaced
   *  when the encephalon SSE stream emits an audio_event for this
   *  conversation. */
  audio_event?: AudioEventMessage;
  /** Token volume + generation speed measured while this assistant
   *  reply streamed (client-side estimate — see lib/tokenStats.ts).
   *  Rendered under the bubble when the user enables token stats. */
  token_stats?: MessageTokenStats;
  /** A client-side tool call — the brain asked *this device* to do
   *  something (change the theme, ask the user a question, …). Rendered
   *  as a tool card instead of a text bubble. */
  tool_call?: ToolCallMessage;
  /**
   * 这一轮由 **AG-UI 承载**画出来的 A2UI 面（官方 `ACTIVITY_SNAPSHOT`）。
   *
   * ⚠️ 载荷是**官方 activity 的 content**（A2UI v1.0 的 ops 数组）⇒ ⇒
   * 零翻译 ⇒ ⇒ 大脑不合规就是官方 SDK 拒（客户端如实报出来）。
   */
  a2ui_surface?: A2uiSurfaceMessage;
  /**
   * ⚠️ **这一轮被用户按停了**（不是出错）。
   *
   * ⚠️ **为什么要有这一格**：停止之后半截回复**留着**（用户看得见它）⇒ ⇒
   * 但要**标出来** ⇒ ⇒ 否则界面会让人以为它**跑完了** ⇒ ⇒ **界面在说假话**。
   *
   * ⚠️ 与「出错」**分开**：「出错」是**红色**的一条错误气泡；「按停」是
   * **这一条回复自己**带一个「已停止」的标。
   */
  stopped?: boolean;
}

/**
 * AG-UI 承载的那块面（官方 `ACTIVITY_SNAPSHOT` 的载荷）。
 *
 * ⚠️ `messages` 是**官方 ops 数组**（每条一条 A2UI v1.0 消息）⇒ ⇒
 * 直接喂官方 `MessageProcessor` 即可。
 */
export interface A2uiSurfaceMessage {
  /** 官方 activity 的 messageId（`a2ui-surface-<surfaceId>`）。 */
  messageId: string;
  /** 官方 activity 的 content（A2UI v1.0 的 ops 数组）。 */
  messages: unknown[];
}

/** A client-side tool call's lifecycle. */
export type ToolCallStatus =
  /** Just arrived, nothing has run yet. */
  | 'pending'
  /** Running right now. */
  | 'running'
  /** Waiting for the user to approve before it runs. */
  | 'awaiting-approval'
  /** Waiting for the user to fill something in before it runs. */
  | 'awaiting-input'
  /** Ran successfully. */
  | 'succeeded'
  /** Failed — the tool threw, or the brain asked for something this
   *  device can't do. */
  | 'failed';

/** A client-side tool call (the brain named a tool; this device runs it). */
export interface ToolCallMessage {
  /**
   * Call id. The brain carries **no** call id on the wire today
   * (`EncephalonStreamEvent::ToolCall` has no such field) ⇒ the
   * client synthesizes one so the card and the result report line up.
   */
  id: string;
  /** Tool name. */
  name: string;
  /** Tool description (from the client-side registry; unknown tools
   *  have none). */
  description?: string;
  /** Tool arguments. */
  args: Record<string, unknown>;
  status: ToolCallStatus;
  /** Execution result (on success). */
  result?: unknown;
  /** Failure reason (on failure). */
  errorText?: string;
  /** Execution duration (ms). */
  latencyMs?: number;
  /**
   * Whether the result made it back to the brain.
   *
   * "Ran locally" and "the brain knows" are **two** things — showing
   * them as one would hide the case where the theme changed locally
   * but the model is still waiting for the result.
   */
  reported?: boolean;
  /**
   * 结果**怎么**回到大脑。
   *
   * ⚠️ `'endpoint'` = 走 `/tool-results` 旁路（legacy 路）；
   * `'inline'` = **随下一次请求**带回去（AG-UI 路）⇒ ⇒ 卡片上的措辞
   * **不许**写「已回传大脑」—— 那句话在 inline 这一路上**是假的**
   * ⇒ ⇒ 「说谎的界面」和「失败长得像成功」是同一族病。
   *
   * ⚠️ `'local'` = **叶区自己**跑的工具（大脑内部执行，比如 `web_fetch`）
   * ⇒ ⇒ 结果**已经在这一轮**被模型用掉了 ⇒ ⇒ **不是**「随下一轮带回去」
   * ⇒ ⇒ 卡片上的措辞必须说「这一轮已生效」。
   */
  delivery?: 'endpoint' | 'inline' | 'local';
  /** Why the result didn't make it back to the brain. */
  reportErrorText?: string;
}

export interface MessageTokenStats {
  /** Estimated token count of the reply text. */
  tokens: number;
  /** Wall-clock ms from first streamed delta to completion. */
  durationMs: number;
  /** tokens / (durationMs / 1000); 0 when the reply was not streamed. */
  tokensPerSecond: number;
}

export interface FeishuPublished {
  taskId: string;
  title: string;
  /** The Feishu share URL (spreadsheet_token-derived). */
  url: string;
}

export interface AudioEventMessage {
  classId: string;
  confidence: number;
  source: string;
  timestamp?: number;
}

export interface VisualQaClarification {
  kind: string;
  candidates: Array<{
    deviceId?: string;
    deviceLabel: string;
    sourceId: string;
    hostLabel?: string;
  }>;
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  url?: string;
}

// Skill Types
export interface Skill {
  id: string;
  name: string;
  description: string;
  category: 'built-in' | 'custom' | 'installed';
  enabled: boolean;
  config?: Record<string, unknown>;
  icon?: string;
}

export interface SkillExecution {
  id: string;
  skillId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  input: Record<string, unknown>;
  output?: unknown;
  startedAt: Date;
  completedAt?: Date;
}

// Task Board Types
export interface TaskBoardColumn {
  id: string;
  title: string;
  order: number;
}

export type AgentType = 'planner' | 'coordinator' | 'executor' | 'reviewer' | 'opencode';

export interface AgentModelConfig {
  provider: string;
  modelId: string;
  apiBase?: string;
  apiKey?: string;
}

export interface OpenCodeConfig {
  endpoint?: string;
  port?: number;
  autoLaunch?: boolean;
  autoInstall?: boolean;
}

export type WorkflowPhase = 'backlog' | 'planning' | 'running' | 'review' | 'done';

export interface PlanStep {
  order: number;
  description: string;
  agentType: AgentType;
  targetFile?: string;
}

export interface TaskContext {
  taskId: string;
  worktreePath: string;
  sessionId?: string;
  branchName: string;
  baseBranch: string;
}

export interface TaskApproval {
  required: boolean;
  approvedAt?: Date;
  approvedBy?: string;
  autoApproved: boolean;
  rejectReason?: string;
}

export interface FileDiff {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  diff: string;
}

export interface AgentExecutionResult {
  diff: FileDiff[];
  summary?: string;
  reviewComments?: string[];
}

export interface Task {
  id: string;
  title: string;
  description: string;
  columnId: string;
  order: number;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  type: 'normal' | 'scheduled';
  tags: string[];
  assignee?: string;
  dueDate?: Date;
  scheduledAt?: Date;
  cronExpression?: string;
  repeatType?: 'once' | 'daily' | 'weekly' | 'monthly';
  agentId?: string;
  conversationId?: string;
  createdAt: Date;
  updatedAt: Date;
  memories?: string[];
  workflowPhase?: WorkflowPhase;
  plan?: {
    steps: PlanStep[];
    estimatedTime?: string;
    requiredAgents: string[];
  };
  context?: TaskContext;
  approval?: TaskApproval;
  result?: TaskResult;
  completedAt?: Date;
}

export interface OpenCodeInstance {
  id: string;
  port: number;
  status: 'starting' | 'running' | 'stopped' | 'error';
  processId?: number;
  error?: string;
}

// ── ACP 派活面（编码任务派给外部编码 agent，stdio 子进程形态）────────────
// ⚠️ **没有 port / endpoint** —— ACP 子进程不开网络端口。
export interface AcpAgentEntry {
  id: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  timeout_secs: number;
}

export type AcpPermissionDecision = 'allow' | 'allow_always' | 'deny';

export type AcpEvent =
  | { kind: 'token_delta'; agent: string; text: string }
  | { kind: 'tool_start'; agent: string; tool: string }
  | { kind: 'tool_end'; agent: string; tool: string }
  | { kind: 'permission'; agent: string; tool: string; decision: AcpPermissionDecision }
  | { kind: 'final'; agent: string; text: string; stop_reason: string | null }
  | { kind: 'error'; agent: string; message: string };

export interface AcpDispatchOutcome {
  agent: string;
  text: string;
  tool_calls: string[];
  stop_reason: string | null;
  duration_ms: number;
  events: AcpEvent[];
  permission_denied: string[];
}

export interface ScheduledTask extends Task {
  type: 'scheduled';
  scheduledAt: Date;
  cronExpression?: string;
  repeatType: 'once' | 'daily' | 'weekly' | 'monthly';
  lastRunAt?: Date;
  nextRunAt?: Date;
  enabled: boolean;
}

// Memory Types (from hippocampus)
export interface Memory {
  id: string;
  uri: string;
  content: string;
  dimension: 'User' | 'Agent' | 'Session' | 'Resources';
  layer: 'L0' | 'L1' | 'L2';
  sessionId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SearchResult {
  memory: Memory;
  score: number;
  /**
   * **主导的那一格**（对这条命中的分数贡献最大的那格）。
   * ⚠️ 2026-12-22：旧服务端只报「第一个命中的那一格」⇒ ⇒ 向量通道的贡献看不见。
   */
  source: 'Keyword' | 'Vector' | 'Graph';
  /** **所有**命中这条记忆的通道（并集，按贡献降序）—— 2026-12-22 新增。 */
  sources?: Array<'Keyword' | 'Vector' | 'Graph'>;
}
