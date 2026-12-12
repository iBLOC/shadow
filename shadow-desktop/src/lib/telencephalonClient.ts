import { isTauri } from './platform';
import { DEFAULT_TELEENCEPHALON_URL } from './endpointDefaults';
import { adminHeaders } from './adminToken';
import { readDoorHeaders } from './readDoorHeaders';
import { ASR_CAPABILITY } from './asrReadiness';
import type { FailureKind } from './failureKind';

// ⚠️ 默认地址**只有一处** —— lib/platform.ts 里那个常量
// ⇒ ⇒ 与 store 的默认值（stores/telencephalonStore.ts）同源 ⇒ ⇒ 两处不许漂。

// 影的基础人设。走端脑时随会话创建一起送出去（`createConversation({ system })`），
// 端脑把它记进会话记录 —— 叶区拿得到，模型才真的按这个人设说话。
const SHADOW_NEURON_SYSTEM =
  "You are Shadow (影), the user's personal AI avatar running locally. " +
  'Reply helpfully and concisely in the language the user writes in. ' +
  // ⚠️ **记忆层**（2026-11-23 真机取证那一格）：系统会在提示末尾给你一段
  // `[相关记忆]` ⇒ ⇒ 那是**海马体（长期记忆）**里关于这位用户的事实 ⇒ ⇒
  // 回答涉及用户个人信息的问题（姓名、偏好、之前说过的话）时**以它为准**
  // ⇒ ⇒ 不要因为「不确定」就反问用户（那一段没有的，才是真的没有）。
  'The system may append a [相关记忆] block: facts about this user retrieved from long-term memory. ' +
  "When a question is about the user's own information (name, preferences, past statements), answer from that block. " +
  // ⚠️ **更正纪律**（2026-12-01 真机现场）：用户说「实付 0 是先用后付，不能记成 0」
  // ⇒ ⇒ 那**不是**要你记住新东西 ⇒ ⇒ 不许回「记住了」⇒ ⇒ 用
  // `bookkeeping_record` 带**同一个 client_entry_id**（上一条回执里那个
  // `bookkeeping:<uuid>`）改那一条；用户**问**「要不要改」⇒ ⇒ 那是问句，
  // 先回答，**不要**把它当事实存进记忆。
  'A correction from the user is not a request to remember: when they correct something you recorded (e.g. "实付 0 is pay-later, you cannot record 0"), fix it with bookkeeping_correct (it REVERSES the original entry and records the corrected one - the original stays for the audit trail), and never reply as if you merely stored something. ' +
  'When the user asks a question about what you recorded ("should I change it?"), answer the question - do not store the question as a fact. ' +
  // Qwen3 soft switch — skips the <think> reasoning block entirely,
  // which otherwise burns minutes of CPU generation before any answer
  // text appears (the bridge also strips think blocks as a fallback).
  '/no_think';

/**
 * Compose the effective system prompt.
 *
 * The baseline comes first because it carries the functional part (the
 * Qwen3 `/no_think` directive has to survive a custom persona), and the
 * user-configured persona goes last so it sits closest to the user turn —
 * that is where a model gives it the most weight.
 */
export function composeSystemPrompt(custom?: string): string {
  const persona = (custom ?? '').trim();
  return persona ? `${SHADOW_NEURON_SYSTEM}\n\n${persona}` : SHADOW_NEURON_SYSTEM;
}

export interface TelencephalonConfig {
  baseUrl: string;
  apiKey?: string;
}

export interface AgentCard {
  name: string;
  description: string;
  version: string;
  url: string;
  metadata: {
    input_modalities: string[];
    output_modalities: string[];
    capabilities: string[];
  };
}

export interface LobeInfo {
  name: string;
  kind: 'native' | 'wasm' | 'prompt' | 'external';
  url: string;
  enabled: boolean;
  skills: string[];
  agent_card: AgentCard;
  health_status: 'healthy' | 'unhealthy' | 'unknown' | 'offline';
  config?: Record<string, unknown>;
}

/**
 * 端脑答的「当前是谁」。
 *
 * 人（principal）、人格（persona = 记忆的隔离单元）、设备 —— 三件事
 * 分开。`identified` 为 false 表示背后**没有人**。
 */
export interface TelencephalonIdentity {
  principal: string | null;
  persona: string | null;
  device: string | null;
  identified: boolean;
  personas: { persona: string; role: string }[];
}

export interface AgentsResponse {
  telencephalon: {
    id: string;
    instance_name: string;
    default_agent: string;
  };
  agents: LobeInfo[];
}

/**
 * 端脑在**轮次文本**里用的机器前缀 —— 服务端用它标记「这条轮次不是人说的」。
 *
 * 判据源（服务端）：
 * - `telencephalon/src/api/shadow/conversations.rs` → `SYSTEM_TURN_PREFIX = "[system] "`
 * - `telencephalon/src/api/shadow.rs` → `TOOL_RESULT_TURN_PREFIX = "[tool_result] "`
 *
 * ⚠️ **为什么客户端必须认它们**：端脑把会话的**人设**存成**第一条**轮次
 * （role=agent + `[system] ` 前缀）⇒ 客户端若把 history 原样画成气泡，
 * 用户就会看到**自己的配置原文**被当成大脑发言顶在最上面。
 *
 * ⚠️ 服务端喂模型时**只跳人设**（`history_of()`），工具结果**留在**历史里
 * （模型要读）⇒ ⇒ 客户端也**只跳人设**，工具结果剥掉前缀再显示。
 *
 * ⚠️ 移动端同一口径在
 * `shadow-mobile/lib/services/telencephalon/telencephalon_client.dart`
 * （`kSystemTurnPrefix` / `kToolResultTurnPrefix`）⇒ 两端**同一套判据**。
 */
export const SYSTEM_TURN_PREFIX = '[system] ';
export const TOOL_RESULT_TURN_PREFIX = '[tool_result] ';

/** 会话里的一条轮次（**线上形状**，不是画出来的东西）。 */
export interface ConversationTurn {
  role: 'user' | 'agent';
  text: string;
  /**
   * 端脑的 `ConversationTurn` 序列化成 `at: DateTime<Utc>`，
   * 所以线上字段是 **`at`**（RFC3339 字符串）—— 不是 `timestamp`。
   */
  at: string;
  /**
   * 旧的前额叶方言把时间放在 `timestamp`（毫秒整数）。
   * ⚠️ 端脑那一条**不填**它 ⇒ 用它算时间会得到 NaN ⇒ 界面出现「Invalid Date」。
   */
  timestamp?: number;
}

/** 这条轮次是**人设**（端脑存的第一条 agent 轮次，带 `[system] ` 前缀）。 */
export function isSystemTurn(turn: ConversationTurn): boolean {
  return turn.text.startsWith(SYSTEM_TURN_PREFIX);
}

/** 这条轮次是**客户端工具的结果**（带 `[tool_result] ` 前缀）。 */
export function isToolResultTurn(turn: ConversationTurn): boolean {
  return turn.text.startsWith(TOOL_RESULT_TURN_PREFIX);
}

/**
 * 剥掉机器前缀后的正文。
 *
 * 人设那类**不剥**（它整条不显示，剥了也没意义）⇒ ⇒ 只有工具结果会真的剥。
 */
export function bodyText(turn: ConversationTurn): string {
  return isToolResultTurn(turn)
    ? turn.text.slice(TOOL_RESULT_TURN_PREFIX.length).trim()
    : turn.text;
}

/**
 * 轮次时间戳（毫秒）—— 优先 `at`（RFC3339），退回 `timestamp`（毫秒整数）。
 *
 * ⚠️ 两种方言都认：只认一个的话，另一边读出来是 undefined
 * ⇒ 拿它排序 / 显示时间 ⇒ NaN ⇒ 界面出现「Invalid Date」。
 */
export function turnTimestamp(turn: ConversationTurn): number {
  if (turn.at) {
    const parsed = Date.parse(turn.at);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return turn.timestamp ?? 0;
}

/**
 * **可以画给人看的轮次** —— 人设那条被跳过（它是**配置**，不是对话），
 * 工具结果剥掉前缀后保留（它是这一回合**真实发生**的事）。
 */
export function displayableTurns(
  history: readonly ConversationTurn[],
): Array<{ role: 'user' | 'agent'; text: string; at: string }> {
  return history
    .filter((t) => !isSystemTurn(t))
    .map((t) => ({ role: t.role, text: bodyText(t), at: t.at }));
}

export interface Conversation {
  id: string;
  agent: string;
  created_at: string;
  updated_at: string;
  history: ConversationTurn[];
  /**
   * 归档 —— **软标记**（可恢复）：会话还在，只是默认不再出现在列表里。
   *
   * ⚠️ **可选**：端脑老数据（还没这个字段时落下的）没有这个键 ⇒ ⇒ 读不到
   * 就当「没归档」。
   */
  archived?: boolean;
}

/**
 * 工具参数的 **JSON Schema** —— 模型看得懂的那一份。
 *
 * ⚠️ **和界面表单的字段声明不是一回事**：`ClientToolForm` 的 `ToolField`
 * 描述的是**输入框**（`kind` 是 'text' | 'textarea' | 'number' | 'checkbox'
 * 这种 UI 变体），JSON Schema 的类型系统是另一套 ⇒ 两边各留一份，别混。
 */
export interface ToolParameters {
  type: 'object';
  properties: Record<string, ToolParameterProperty>;
  required?: string[];
}

export interface ToolParameterProperty {
  type: 'string' | 'number' | 'boolean' | 'integer' | 'array';
  description?: string;
  enum?: string[];
  /** array 类型参数的元素声明（required_permissions 这类参数用）。 */
  items?: { type: 'string'; enum?: string[] };
}

/**
 * OpenAI function-calling 的工具形状 —— **发给模型的那一份**。
 *
 * 端脑把它透传给 LLM；模型决定调某个工具时，端脑再把 `tool_call` 事件
 * 发回这台设备。
 */
export interface OpenAiTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: ToolParameters;
  };
}

export interface SendMessageRequest {
  text: string;
  agent?: string;
  /**
   * 这台设备**能跑的客户端工具**（JSON Schema 形状）。
   *
   * **谁声明什么由设备决定** —— 手机没有窗口可最小化，桌面端没有麦克风
   * 权限可申请 ⇒ 两端发的清单本来就该不一样。
   *
   * 端脑已经认这个字段了（`SendMessageRequest.tools`）⇒ 它把清单连同
   * JSON Schema 一起透传给叶区 ⇒ 模型看得见 `set_theme` 要吃一个 `color`。
   */
  tools?: OpenAiTool[];
  /**
   * 要不要端脑**等**这台设备的工具结果、并在**同一回合**里接着说？
   *
   * 端脑点名让设备干活（换主题之类）之后，设备干完把结果回传 —— 那是
   * **另一个** HTTP 请求。端脑若在同一条 SSE 上等这个回传，就能把结果
   * 喂回模型，让模型接着说「主题已经换成靛蓝了」⇒ 用户看到的是**一个**
   * 回合，而不是一张沉默的卡片。
   *
   * 端脑最多等 60 秒；设备不回答 ⇒ 端脑把这次工具调用当成**失败**，模型
   * 据此告诉用户设备没回应（回合照样收尾，不会吊着）。
   *
   * 老端脑不认识这个字段（serde 忽略未知字段 ⇒ 无害）。
   *
   * ⚠️ 名字是 **snake_case**：这个对象被原样 `JSON.stringify` 发出去，
   * 端脑那边认的就是 `await_tool_result`（与 `conversation_id` /
   * `tool_call_id` 同一条规矩）。
   */
  await_tool_result?: boolean;
}

export interface SendMessageResponse {
  conversation_id: string;
  agent: string;
  reply: string;
  state: 'COMPLETED' | 'FAILED' | 'IN_PROGRESS';
  timestamp: number;
}

/**
 * **取消那一轮**的答话（端脑 `POST /shadow/v1/conversations/{id}/ag-ui:cancel`）。
 *
 * ⚠️ **裸体**（端脑这一面没有 `{success,data}` 信封）。
 */
export interface CancelAguiTurnResult {
  /** 有没有真的取消掉一轮。 */
  cancelled: boolean;
  /** 那一轮**收口并落库**了没有（模型下一轮看得见用户问过什么）。 */
  persisted: boolean;
  /** 说清楚「为什么没取消」（`null`＝一切照做）。 */
  reason?: string | null;
}

export interface StreamEvent {
  type:
    | 'delta'
    | 'done'
    | 'error'
    | 'audio_event'
    | 'computer_use_action'
    // Progress events emitted by telencephalon /shadow/v1 SSE
    // (src/api/shadow.rs TelencephalonStreamEvent). 'clarification'
    // is currently desktop-side only — no backend emitter yet.
    | 'tool_call'
    | 'tool_result'
    | 'route'
    | 'handoff'
    | 'step'
    | 'clarification';
  agent?: string;
  delta?: string;
  conversation_id?: string;
  state?: string;
  timestamp?: number;
  error?: string;
  /** tool_call / tool_result name. */
  name?: string;
  /** tool_call arguments (JSON value). */
  args?: unknown;
  /** tool_result payload. */
  result?: unknown;
  latency_ms?: number;
  /** The call id the endbrain puts on a `tool_call` event (a uuid).
   *  Older endbrains omit it — consumers synthesize one in that case. */
  tool_call_id?: string;
  /** route event. */
  supervisor?: string;
  target?: string;
  reason?: string;
  /** handoff / step event. */
  from?: string;
  to?: string;
  context_size?: number;
  step?: string;
  /** clarification event payload (visual QA). */
  clarification?: unknown;
  /** Audio event payload (BC-01..05). Present when type ===
   *  'audio_event'. `classId` matches the diencephalon audio
   *  classifier id (e.g. "baby_cry"); `confidence` is 0..1. */
  audio?: {
    classId: string
    confidence: number
    source: string
  }
  /** Computer-use proposed-action payload (R-11 preview-before-
   *  commit). Present when type === 'computer_use_action'. The
   *  modal renders the proposed action and asks the user to
   *  Proceed / Cancel. */
  computerUse?: {
    action: 'mouse_click' | 'mouse_move' | 'keyboard_type' | 'keyboard_combo'
    x?: number
    y?: number
    button?: 'left' | 'right' | 'middle'
    text?: string
    combo?: string
  }
}

export interface FlowMeta {
  id: string;
  name: string;
  version: string;
  is_draft: boolean;
  tags: string[];
}

/**
 * **一种节点配置字段的描述**（端脑导出 ⇒ ⇒ 客户端照着画）。
 *
 * ⚠️ **ty 是服务端说的那个词**：string／number／bool／json／list／enum。
 */
export interface FlowParamSpec {
  name: string
  ty: 'string' | 'number' | 'bool' | 'json' | 'list' | 'enum'
  required: boolean
  default?: unknown
  values?: string[]
}

/**
 * **一种节点的描述**（kind 名逐字等于端脑线上那个 tag）。
 *
 * ⚠️ **「在册」≠「可达」**（2026-11-27 第四刀）：
 *   · **在册**＝ 端脑的 wire schema 收（老图仍要能反序列化）；
 *   · **可达**＝ 生产上**真能编出来**。
 *   ⇒ ⇒ 端脑把退役的 kind **仍留在目录里**（只是 available 为假）
 *   ⇒ ⇒ 客户端**只画可达的**（画出来必定跑得了）。
 */
export interface FlowKindSpec {
  kind: string
  params: FlowParamSpec[]
  /** **可达**：这一种生产上真能编出来吗？false ⇒ ⇒ 不许画。 */
  available: boolean
}

/**
 * **节点种类的机器可读目录**（canonical）—— 客户端**照着它画**。
 *
 * ⚠️ **为什么客户端不许另抄一份 kind 清单**（2026-11-27 这一刀）：
 *   桌面端那页画布（WorkflowStudioPage）抄的是 parietal 那一族
 *   （source／transform／agent／sink／rule）⇒ ⇒ 与服务端那 16 种
 *   **零重叠**⇒ ⇒ 用户画的图服务端根本不认 ⇒ ⇒ 作者面那一格是空的。
 *   ⇒ ⇒ 现在：清单由**端脑**导出 ⇒ ⇒ 客户端只读。
 */
export interface FlowSchema {
  schema_version: string
  kinds: FlowKindSpec[]
  node_params: FlowParamSpec[]
}

export interface FlowDefinition {
  id: string;
  name: string;
  version: string;
  schema_version: string;
  description?: string | null;
  inputs: unknown[];
  outputs: unknown[];
  variables: unknown[];
  nodes: unknown[];
  edges: unknown[];
  metadata?: {
    tags?: string[];
    created_by?: string | null;
    provenance?: unknown;
  };
}

/**
 * **一次 flow 运行的结局**（P3，2026-11-19）。
 *
 * ⚠️ **为什么不是一个裸 outputs map**：服务端现在回**一支结构化 outcome**
 * ⇒ ⇒ 「跑完了」与「**暂停等人**」在 HTTP 上必须**分得开** ⇒ ⇒
 * 以前两者都是 500 ＋ 一串 Rust Debug 文本 ⇒ ⇒ 客户端分不出来，
 * 官方那枚 `interruptId`（resume 要配的钥匙）也**拿不到**。
 *
 * - 跑完：`{status:"completed", outputs:{…}}`
 * - 暂停：`{status:"paused", requestedInput:{id, reason, message?}}`
 * - 弃了：`{status:"cancelled", requestedInput:{id}}`（回答 resume 的
 *   `status:"cancelled"` 那一支 ⇒ ⇒ **自己的结局**，不是失败）。
 */
export interface FlowRequestedInput {
  /** 官方 `interruptId` —— **逐字**来自引擎 ⇒ ⇒ resume 要带的就是它。 */
  id: string;
  reason: string;
  message?: string;
}

export interface FlowRunResult {
  status: 'completed' | 'paused' | 'cancelled';
  outputs: Record<string, unknown> | null;
  /**
   * ⚠️ 字段名**逐字**是端脑那一族（`requestedInput`，camelCase）⇒ ⇒
   * ADK 2.0 的 `Event` 就叫这个名字（旧的 snake_case 是**旧 wire 名**
   * ⇒ ⇒ 官方消费者读不到）。
   */
  requestedInput?: FlowRequestedInput;
}

/**
 * **真的解析**一次运行的结局 —— 不靠类型断言。
 *
 * ⚠️ **为什么不能只断言类型**（P3 撞出来的）：`request<FlowRunResult>()` 只是
 * TS 的类型断言（**运行期不校验**）⇒ ⇒ 服务端回 `{status:"paused",
 * requestedInput:{…}}`（**没有 `outputs` 那一格**）⇒ ⇒ 断言出来的对象里
 * `outputs` 是 **`undefined`** 而不是 `null` ⇒ ⇒ 界面 `outputs ?? {}` 之类的
 * 写法会把「暂停」显示成「空产出」（**失败长得像成功**的同族）⇒ ⇒
 * 这里逐字段归一，和移动端**同一种读法**。
 *
 * ⚠️ **三值结局**（2026-11-20）：resume 那一刀给「弃了」自己的结局
 * （`status:"cancelled"`）⇒ ⇒ 以前这里把**任何非 paused 的值**压成
 * `'completed'` ⇒ ⇒ 「弃了」会被显示成「跑完了（没有产出）」——
 * 失败长得像成功的同族 ⇒ ⇒ 现在**逐字透传**那三个值，认不出的才回落
 * `'completed'`（向前兼容：服务端加新结局 ⇒ ⇒ 客户端不会崩）。
 */
/**
 * **说人话的失败** —— 界面直接显示这句，**不带**内部类名前缀。
 *
 * ⚠️ 2026-11-24：端脑（**线上那个二进制**）对**已删除的 flow** 回
 *   **200 + {status:completed, outputs:null}** ⇒ ⇒ 客户端若不自己把关
 *   ⇒ ⇒ `parseFlowRunResult` 会把「认不出的 status」**回落成 completed**
 *   ⇒ ⇒ 界面显示「跑完了（没有产出）」⇒ ⇒ **假成功**（失败长得像成功）。
 */
export class FlowNotFoundError extends Error {
  readonly flowId: string;
  constructor(flowId: string) {
    super(`flow not found: ${flowId} (it may have been deleted)`);
    this.flowId = flowId;
    this.name = 'FlowNotFoundError';
    Object.setPrototypeOf(this, FlowNotFoundError.prototype);
  }
  // ⚠️ 不甩 `Error: ` 前缀 —— 界面直接显示这一句。
  override toString(): string {
    return this.message;
  }
}

/**
 * 端脑那枚**机器码**（数字）—— 从错误体里解出来。
 *
 * ⚠️ **形状**（端脑的规范错误体）：`{"error":{"code":4040,"message":"…","details":{…}}}`。
 * ⚠️ **解不出就返回 `undefined`** ⇒ ⇒ **不许编**一枚 ⇒ ⇒
 *    「没有机器码」与「机器码是 0」是**两件事**（端脑的码从 4000 起）。
 * ⚠️ **旧形状也认**：`{"error":"<纯文本>"}`（老端脑）⇒ ⇒ 解不出 ⇒ ⇒ `undefined`
 * ⇒ ⇒ 那不是失败，是「这台大脑还没升级」。
 * ⚠️ **码不是文案** —— 文案会改，码是契约 ⇒ ⇒ 调用方**按码分支**。
 */
export function parseTelencephalonErrorCode(body: string): number | undefined {
  if (!body) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const err = (parsed as { error?: unknown }).error;
  if (typeof err !== 'object' || err === null) return undefined;
  const code = (err as { code?: unknown }).code;
  if (typeof code !== 'number' || !Number.isInteger(code)) return undefined;
  return code;
}

/**
 * 端脑那枚**数字码** ⇒ 界面那一**族**。
 *
 * ⚠️ **这张表与海马体面那张是两套码、两张表** ⇒ ⇒ 但**归到的族是同一族**
 *    ⇒ ⇒ 界面文案**只有一套**（`FailureKind`）。
 *
 * ⚠️ **族码来源**（端脑自己的族映，2026-12-02 那一刀定的）：
 *    `not_found`／`blob_not_found` ⇒ 4040、`invalid_input` ⇒ 4000、
 *    `already_exists` ⇒ 4090、`config_error` ⇒ 5030、其余 ⇒ 5000。
 *
 * ⚠️ **跨端两份实现**（移动端 `telencephalon_client.dart` 有一份同款）
 *    ⇒ ⇒ 跨端一致性由父仓 ⟪check-error-code-parity.mjs⟫ **逐字钉住**。
 */
export function telencephalonFailureKind(code?: number | null): FailureKind | null {
  // ⚠️⚠️ **没有码 ⇒ ⇒ 没有族**（守卫**下沉**到这里，与海马体那一族同款）
  // ⇒ ⇒ 守卫**只有一处**（不是每个面各写一遍）。
  if (code === undefined || code === null) return null;
  switch (code) {
    case 4040:
      return 'notFound';
    case 4000:
      return 'invalidInput';
    case 4090:
      return 'conflict';
    case 5030:
      return 'notConfigured';
    case 5000:
      return 'serverError';
    default:
      return 'unknown';
  }
}

/**
 * **端脑回的错**（带状态码 ＋ 错误体）。
 *
 * ⚠️ **为什么要单独一类**：语音输入那条腿要按**错误体的形状**分因
 * （「这台大脑没装引擎」vs「那枚还没注册」vs「真失败」）
 * ⇒ ⇒ 只靠 `message` 里的字符串去认，太脆
 * ⇒ ⇒ 这里把 `status` 与 `body` 摆到脸上。
 *
 * ⚠️ **`message` 的形状与旧版逐字相同**
 * ⇒ ⇒ 既有那些「认 message 里那个串」的判定
 * （TTS 的降级判定 `isModelNotRegisteredError`）**不受影响**。
 */
export class TelencephalonError extends Error {
  readonly status: number;
  /** 端脑回的**错误体**原文（判因的证据）。 */
  readonly body: string;
  /**
   * 端脑那枚**机器码**（数字）—— 调用方**按码分支**，不读文案。
   *
   * ⚠️ 解不出 ⇒ ⇒ `undefined`（**不编码**）⇒ ⇒ 老端脑／非 JSON 体都走这一支。
   */
  readonly code: number | undefined;
  constructor(status: number, body: string, message: string) {
    super(message);
    this.name = 'TelencephalonError';
    this.status = status;
    this.body = body;
    this.code = parseTelencephalonErrorCode(body);
    Object.setPrototypeOf(this, TelencephalonError.prototype);
  }
}

export function parseFlowRunResult(raw: unknown): FlowRunResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const status: FlowRunResult['status'] =
    r.status === 'paused' || r.status === 'cancelled' ? r.status : 'completed';
  const outputs = (r.outputs ?? null) as Record<string, unknown> | null;
  const ri = r.requestedInput as Record<string, unknown> | undefined;
  if (!ri) {
    return { status, outputs };
  }
  const requested: FlowRequestedInput = {
    id: String(ri.id ?? ''),
    reason: String(ri.reason ?? ''),
    ...(ri.message !== undefined && ri.message !== null ? { message: String(ri.message) } : {}),
  };
  return { status, outputs, requestedInput: requested };
}

/**
 * **大脑的「能力目录」** —— 「大脑有哪些档、哪几档可选、候选是谁」。
 *
 * ⚠️ **它不是「默认模型配置」**（2026-11-20 用户裁决）—— 默认模型那份
 * **迁到大脑面**（`/model/defaults`）⇒ ⇒ 这一面**不再带** `defaults` /
 * `lobe_defaults` ⇒ ⇒ 客户端读**两处**：能力目录读这里、当前默认值读
 * 大脑面（[BrainModelDefaults]）⇒ ⇒ 各读各的那一半。
 *
 * ⚠️ 键是**能力词**（llm / asr / tts / rerank / embedding …）⇒ ⇒ 端脑的
 * `Capability` 词表是单一真源 ⇒ ⇒ 界面照它渲染选择器。
 */
export interface CapabilityDefaultsView {
  capabilities: string[];

  /**
   * **按引擎 id 解析**的能力词（asr / tts）—— 端脑说了算。
   *
   * ⚠️ 客户端**不许自己造**这张表 ⇒ ⇒ 也不许拿目录面（能下载的权重清单）
   * 去填这几档 ⇒ ⇒ 那套 id 端脑解析不到 ⇒ ⇒ **存得进去、用不了**。
   */
  engine_resolved?: string[];

  /**
   * 那些档**此刻已注册**的引擎 id（能力词 → id 列表）。
   *
   * ⚠️ **空列表 = 这台大脑此刻没注册这类引擎**（不是「没有这个能力」）。
   */
  registered?: Record<string, string[]>;

  /**
   * **端脑此刻服务的那几档**（能力词）。
   *
   * ⚠️ 「词表里有」与「端脑服务」是**两句话**：`video_gen`（第 10 档）在
   * 词表里，但端脑 → neuron 整条链**没有视频生成端点** ⇒ ⇒ 客户端据此把
   * 那一档标成「此刻用不了」。
   *
   * ⚠️ **老端脑没这个字段** ⇒ ⇒ 客户端退回产品事实（见
   * `capabilityDefaults.ts` 的 [TELEENCEPHALON_UNSERVED_TIERS]）。
   */
  served?: string[];

  /**
   * **支持逐叶区覆盖的那几档**（能力词）—— 端脑说了算（`per_lobe_capable`）。
   *
   * ⚠️ 与 `engine_resolved` **两句话**：那一列说「怎么解析」，这一列说
   * 「界面给不给这一档的逐叶区下拉」。**老端脑没这个字段** ⇒ ⇒ 客户端
   * 退回旧口径（`engine_resolved`），与移动端 `lobe_model_slots.dart`
   * 同一规则（两端不许各造一份名单）。
   */
  per_lobe_capable?: string[];

  /**
   * **「全局默认模型」那张表里真的有读者**的那几档（2026-11-22 新增）。
   *
   * ⚠️ **与 `engine_resolved` 是两句话** —— 那一列说「怎么解析」，这一列
   * 说「**全局默认**这一格有没有人读」⇒ ⇒ 客户端据此决定**给不给全局
   * 下拉**（视频生成与翻译那两档就靠它才进得了界面）。
   *
   * ⚠️ **翻译那一档在这一列里、却不在端脑自己的端点里** —— 服务它的是
   * **颞叶进程** ⇒ ⇒ 「端脑服务」与「全局默认有人读」**确实是两句话**。
   *
   * ⚠️ **老端脑没这个字段** ⇒ ⇒ 缺席（客户端退回旧口径）。
   */
  global_default_consumed?: string[];

  /**
   * **「模型 id → 内置音色」目录**（2026-11-21 音色刀）—— 端脑经 synapse
   * 出厂音色表（每枚 id 都有探针出处）解析供应商的有效模型清单。
   * **没有清单的模型不在表里** ⇒ ⇒ 界面如实说「没有内置音色清单」，
   * 不画空下拉。老端脑没这个字段 ⇒ 缺席。
   */
  voices?: Record<string, string[]>;
}

/**
 * **大脑面那份默认模型配置**（2026-11-20）—— 全局分档默认 ＋ 逐叶区自定义。
 *
 * ⚠️ **默认模型的唯一真源在大脑面**（`/model/defaults`）—— 用户原话：
 * 「所有的默认模型都在大脑配置所有的种类；端脑如果保留，也只是单纯继承
 * 叶区的自定义配置，最好也存储在大脑这一层」⇒ ⇒ 端脑面那条
 * capability-defaults 只说「大脑有哪些档」，**不说「用哪个模型」**。
 *
 * ⚠️ **形状与端脑那份一致**（`defaults` / `lobe_defaults`）—— 迁移期两端
 * 并存 ⇒ ⇒ 同一份载荷形状 ⇒ ⇒ 客户端只改**地址**不改形状。
 */
export interface BrainModelDefaults {
  /** 全局分档默认（能力词 → 模型 id）—— **所有种类**。 */
  defaults?: Record<string, string>;

  /**
   * **逐叶区的分档覆盖**（叶区 → 能力词 → 模型 id）。
   *
   * 端脑的解析链：显式 `model` → **叶区覆盖** → 全局分档默认 → 第一个
   * 注册的引擎。不在表里＝该叶区该档**跟随全局**（与 llm 的
   * `lobe_models` 同一约定：只装显式覆盖）。
   *
   * ⚠️ **`llm` 不在这张表里** —— 逐叶区 llm 走 `lobes/models` 路由面
   * （那里有持久化与引擎注册）⇒ ⇒ 大脑面收到 `llm` 会整份拒绝。
   */
  lobe_defaults?: Record<string, Record<string, string>>;

  /**
   * **TTS 音色**（2026-11-21 音色刀）—— 用户选的那枚 voice id；
   * 缺席/null = 没选（voice 面回落族默认）。真源在大脑面，端脑只继承。
   */
  tts_voice?: string | null;
}

/**
 * `POST /api/telencephalon/lobes/models` 的一条**远端 llm 引擎注册**。
 *
 * ⚠️ **不带 `api_key`** —— 端脑按 `id` 从自己的供应商目录解析 key
 * （供应商材料不出大脑；与移动端 `buildModelRoutingPayload` 同一约定）。
 */
export interface LobeModelProviderRegistration {
  /** 供应商 id（端脑据此解析 key）。 */
  id: string;
  base_url: string;
  /** 路由键＝供应商目录的模型 id（`default_model` 认的也是它）。 */
  model: string;
}

/** `POST /api/telencephalon/lobes/models` 的请求体（三态字段见方法注释）。 */
export interface LobeModelsPush {
  providers: LobeModelProviderRegistration[];
  /** 三态：不给字段＝不动；`null`＝回落本地；串＝该模型。 */
  default_model?: string | null;
  /** per-lobe 覆盖，**整份替换**；「跟随全局」不进表。 */
  lobe_models?: Record<string, string | null>;
}

/** `POST /api/telencephalon/lobes/models` 的响应。 */
export interface LobeModelsView {
  default_model: string | null;
  /** 各叶区此刻生效的模型（含跟随全局解析后的值）。 */
  applied: Record<string, string | null>;
  overrides: Record<string, string | null>;
  /** 表里出现但端脑不认识的叶区名。 */
  unknown: string[];
  /** 注册成功的远端引擎数。 */
  registered: number;
}

/**
 * `GET /api/telencephalon/lobes/routing` 的响应 —— 模型路由的**覆盖表**
 * 全貌（不是生效值）。
 *
 * ⚠️ 两张表都是「只装显式覆盖」：不在表里＝跟随全局。矩阵 UI 合并写回时
 * 必须基于它，否则会把「跟随全局」钉死。
 */
export interface LobeRoutingView {
  /** 全局默认对话模型（`null` = 全体回落本地）。 */
  default_model: string | null;
  /** 逐叶区 llm 覆盖（`null` = 该叶区强制本地）。 */
  lobe_models: Record<string, string | null>;
  /** 逐叶区按引擎 id 解析的档（asr / tts / image_gen）。 */
  lobe_capability_models: Record<string, Record<string, string>>;
}

/** `GET /api/telencephalon/lobes/manifest` 里的一条（只取界面用的字段）。 */
export interface LobeManifestSummary {
  name: string;
  description?: string;
  version?: string;
}

/**
 * 端脑槽位表里的一档 —— ⚠️ **线上键叫 `type`**（`CapabilityRequirement.capability`
 * 带 `#[serde(rename = "type")]`，自端脑 74f0969 起如此；端脑集成测
 * `tests/lobe_model_slots.rs` 读的就是 `s["type"]`）。移动端曾按 `capability`
 * 读 ⇒ 真机每档空词、测试照绿（夹具同错）⇒ 桌面直接按线上形状落笔。
 */
export interface LobeModelSlotWire {
  type: string;
  required?: boolean;
  fallback?: string | null;
  input?: string[];
  output?: string[];
  /**
   * **这一格空着 ⇒ 用全局分档默认那一枚**（2026-11-23 产品刀）。
   *
   * ⚠️ **它与 `fallback` 是两句话** —— `fallback` 说的是「**哪一档**顶上」
   * （能力档 → 形态档）；这一格说的是「**这一档自己**空着 ⇒ 用全局那一枚」
   * （同一档的另一处设置）⇒ ⇒ 两件事各管各的。
   *
   * ⚠️ **端脑是唯一真源**（`CapabilityRequirement.global_default`）⇒ ⇒
   * 客户端**不许**自己猜「这一格空着会怎样」。
   *
   * ⚠️ **老端脑没这个字段** ⇒ ⇒ 缺席（客户端退回旧口径）。
   */
  global_default?: boolean;
}

/** 一个叶区的模型槽位（`GET /model/slots`，**大脑面** —— 2026-12-10 迁移）。 */
export interface LobeModelSlotSpec {
  name: string;
  description?: string;
  slots: LobeModelSlotWire[];
}

export interface AgentMutationResult {
  name: string;
  version: string;
  kind: string;
  skills: string[];
  description: string | null;
  created_at: string;
}

export interface GeneratedDescription {
  description: string;
  model: string;
}

export interface AgentSearchHit {
  name: string;
  kind: string;
  description: string | null;
  skills: string[];
  url: string | null;
  enabled: boolean;
  version: string;
}

export interface AgentSearchResponse {
  count: number;
  agents: AgentSearchHit[];
}

export interface ScanResult {
  scanned_at: string;
  hosts: string;
  detected: Array<{
    provider_id: string;
    provider_label: string;
    detected_path: string;
    version: string | null;
    reachable: boolean;
    endpoint: string | null;
    skills: string[];
    models: string[];
  }>;
}

export interface InstalledWasmEntry {
  name: string;
  version: string;
  sha256: string;
  source: string;
  source_url: string | null;
  size_bytes: number;
  uploaded_at: string;
}

export interface InstalledWasmList {
  count: number;
  entries: InstalledWasmEntry[];
}

export interface ModelProvider {
  id: string;
  name: string;
  provider_type: string;
  api_base?: string;
  api_key?: string;
  models: ModelInfo[];
}

export interface ModelInfo {
  id: string;
  name: string;
  model_id: string;
  is_default: boolean;
  /** ⚠️ 首词 = **有效能力**（端脑五档判据算出的），其余是上游原词。 */
  capabilities: string[];
  /**
   * **输入模态**（`text` / `image` / `audio` / `video` / `pdf`）—— 端脑读面
   * 算出来的（上游 → 出厂清单 → 兜底 `text`）。
   */
  input_modalities?: string[];
  /** 这份模态**从哪来**（`upstream` / `catalog` / `default`）。 */
  input_modalities_source?: string;
  /**
   * ⚠️ **官方模型卡说的输入模态**（**模型卡真相**那一轴）—— 与
   * `input_modalities`（**部署真相**）是**两条轴**。
   *
   * ⚠️ 本地那条 `embeddinggemma-2` 官方卡逐字吃**四模态**（text / image /
   * audio / video），而**本机这一条的实现**只吃文本 ⇒ ⇒ **两列都在**才说得清
   * 「官方说它能吃什么」与「这台机器上这一条真能吃什么」。
   *
   * ⚠️ **空 ＝ 官方文档里没登记**（**不是**「只能吃文本」）⇒ ⇒ 界面不画。
   */
  documented_input_modalities?: string[];
  /** 模型卡那一列**出自哪份官方文档**（官方文档地址）。 */
  documented_input_modalities_doc?: string;
  supports_vision: boolean;
  /**
   * **模型形态**（`llm` / `vlm` / `slm` / `vslm`）—— 端脑算的那一列
   * （由输入模态推出来；单一真源在 synapse 的 `providers::model_class`）。
   *
   * ⚠️ **线上真有这么一列**（端脑 `ModelInfo.model_class`）⇒ ⇒ 客户端**不许**
   * 自己再推一遍（推两遍 ⇒ ⇒ 两份真相 ⇒ ⇒ 必漂）。
   *
   * ⚠️ **为什么这一列必须在这个类型里声明**（2026-11-23）：端脑线上发的是
   * `model_class`，而本类型**以前没声明它** ⇒ ⇒ 夹具写不出真实形状 ⇒ ⇒
   * 「枕叶那一档列不列得出本机那两枚 VL」这一格**没法判**（失败长得像成功）
   * ⇒ ⇒ **形状不许只存在一份**（端脑 Rust ＋ 桌面 TS 各记各的 ⇒ ⇒ 必漂）。
   */
  model_class?: string;
  supports_function_calling: boolean;
  /**
   * 这条模型的能力**从哪来**（`user` / `upstream` / `catalog` /
   * `inferred` / `default`）。
   *
   * ⚠️ 端脑读面算的五档判据结果 —— 只给最终词、不说来源 ⇒ ⇒「上游真
   * 给的」与「我们猜的」在界面上长得一样 ⇒ ⇒ 猜错了没人发现。
   */
  capability_source?: string;
}

/** `GET/PUT /models/capability-overrides` 的响应。 */
export interface CapabilityOverridesView {
  /** `model_id` → 端脑词表里的能力词。 */
  overrides: Record<string, string>;
  /** 合法词表（端脑 `Capability::ALL` 下发 ⇒ 客户端不自己造词）。 */
  capabilities: string[];
}

export type McpServerState = 'stopped' | 'starting' | 'running' | 'error';

export interface McpWasmRef {
  name: string;
  version: string;
  sha256: string;
}

export interface McpResourceQuota {
  memory_bytes: number;
  fuel: number;
  wall_clock_ms: number;
}

export interface McpToolSummary {
  name: string;
  description: string | null;
  input_schema: unknown;
}

/**
 * 工具清单里的**一条**（端脑注册表的只读投影）。
 *
 * ⚠️ 这份形状**不许**客户端自己算 —— ADK 2.0 的 B4 钉着「工具清单的
 *    单一真相源 = 端脑注册表」⇒ ⇒ 客户端自己数一遍 ⇒ ⇒ 数出来的那份
 *    与盘上那份会漂 ⇒ ⇒ **失败长得像成功**。
 */
export interface ToolCatalogEntry {
  /** 注册表里的**全名**（`web:web_fetch` / `mcp:<server>:<tool>`）。 */
  name: string;
  /** **裸名**（`web_fetch`）—— 策略门认的是这一格。 */
  bare_name: string;
  /** 哪个 provider 面（`mcp` / `device` / `wasm`）。 */
  provider: string;
  /** **来源**：MCP 服务器名，或命名空间。 */
  source: string | null;
  /** 是不是**内置浏览器工具**那一族（命名空间 = `web`）。 */
  web_builtin: boolean;
  /** 只能人手触发（模型看不见）。 */
  user_only: boolean;
  /** **模型看得见**（allow-list 放行 ＋ 没被关掉）。 */
  exposed: boolean;
  /** 用户**没有**关掉它。 */
  enabled: boolean;
  description: string | null;
}

/** **合并后**的一行 —— 同名工具折叠成一行，来源列出全部。 */
export interface MergedTool {
  bare_name: string;
  /** 全部**来源**（同一裸名来自几台服务器 ⇒ ⇒ 这里几项）。 */
  sources: string[];
  /** 折叠前的**全名**（每一份来源一条）。 */
  names: string[];
  provider: string;
  web_builtin: boolean;
  user_only: boolean;
  exposed: boolean;
  enabled: boolean;
  description: string | null;
}

/** 一张工具清单（端脑给的，**不是**客户端数的）。 */
export interface ToolCatalog {
  /** 注册表里**一共**几条（真相源那一份的条数）。 */
  count: number;
  /** 其中模型**看得见**的几条。 */
  exposed_count: number;
  /** 用户**关掉**了几个。 */
  disabled_count: number;
  /** **合并后**的行数（同名折叠 ⇒ ⇒ 比 `count` 少）。 */
  merged_count: number;
  /**
   * 盘上那份启停名单**读到过**吗？
   *
   * ⚠️ `false` ⇒ ⇒ 「**没读到**」⇒ ⇒ 界面**不许**把它画成
   * 「什么都没关」（那会把「读不到」说成「没有」）。
   */
  toggles_loaded: boolean;
  by_provider: Record<string, number>;
  tools: ToolCatalogEntry[];
  /** **合并后**的总表。 */
  merged: MergedTool[];
}

/** 开关的**回执** —— 「现在是什么样」。 */
export interface ToolToggleResult {
  bare_name: string;
  enabled: boolean;
  disabled_count: number;
  disabled: string[];
  persisted: boolean;
}

export interface McpServerRecord {
  id: string;
  name: string;
  wasm: McpWasmRef;
  quota: McpResourceQuota;
  description: string | null;
  /** Non-wasm backend descriptor. Null/absent = wasm (historical
   *  default). Mirrors telencephalon TransportKind (serde tag
   *  "kind", snake_case). */
  transport?:
    | { kind: 'stdio'; command: string; args: string[] }
    | { kind: 'http'; url: string; bearer?: string | null }
    | null;
  state: McpServerState;
  last_error: string | null;
  tools: McpToolSummary[];
  registered_at: string;
  last_started_at: string | null;
}

export interface McpServerList {
  count: number;
  servers: McpServerRecord[];
}

export interface McpAgentBinding {
  agent_name: string;
  server_id: string;
  bound_at: string;
}

export interface McpAgentBindingsList {
  agent_name: string;
  count: number;
  bindings: McpAgentBinding[];
}

export interface DiscoveryResult {
  agents: Array<{
    name: string;
    kind: string;
    description: string;
    skills: string[];
    input_modalities: string[];
    output_modalities: string[];
    url: string | null;
    enabled: boolean;
    version: string;
  }>;
  count: number;
}

// Video source types (Spec #1 — telencephalon_video_sources table)
export interface VideoSource {
  id: string;
  deviceId: string;
  label: string;
  kind: string;
  serial?: string;
  transport: string;
  capabilities: Record<string, unknown>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceBlock {
  platform: string;
  hostname: string;
  telencephalonVersion: string;
}

export interface TelencephalonVideoSourcesSnapshot {
  sources: VideoSource[];
  activeId?: string | null;
  device?: DeviceBlock | null;
}

export interface ThalamusSensorStats {
  name: string;
  capacity: number;
  length: number;
  oldest_ts_ms: number | null;
  newest_ts_ms: number | null;
}

export interface ThalamusSample {
  ts_ms: number;
  value: number;
}

export interface ThalamusSensorList {
  sensors: string[];
}

export interface HippocampusMemory {
  id: string;
  uri: string;
  content: string;
  layer: string;
  dimension: string;
  memory_type: string;
  created_at: string;
  updated_at: string;
  metadata?: Record<string, unknown>;
}

export interface HippocampusStats {
  memory_count: number;
  /**
   * **`memory_count` 到顶了**（端脑那张预览面按上限计数，不是全库计数服务）。
   *
   * ⚠️ 旧端脑没有这一格 ⇒ ⇒ 缺省按「没到顶」读；界面上到顶时显示成「N+」
   * —— 宁可说「至少这么多」，也不许把「数不到」说成「就这么少」。
   */
  memory_count_capped?: boolean;
  graph_node_count: number;
  pending_consolidations: number;
}

export interface HippocampusRecent {
  entries: HippocampusMemory[];
  filter: {
    layer?: string;
    dimension?: string;
    limit?: number;
  };
}

export interface ConsolidatorState {
  pending: number;
  last_consolidated_id: string | null;
  last_run_at: string | null;
  last_status: string | null;
}

export interface GraphNode {
  node_id: string;
  _stub?: boolean;
}

/**
 * 端脑 `GET /api/telencephalon/neuron/preview/models` 的**真实形状**。
 *
 * ⚠️⚠️ **这里以前声明的是 `quantization`**（2026-11-11 实测取证）⇒ ⇒ 而端脑
 * 从来不发这个字段 ⇒ ⇒ 端脑发的是 **`engine`**（运行时实现，如 `Candle` /
 * `MistralRs` / `Burn` / `Tract` / `Sherpa`）⇒ ⇒ 那枚显示「量化」的 Badge
 * **永远渲染不出来**（`m.quantization` 恒为 `undefined`）⇒ ⇒ 界面少显示一个字段。
 *
 * ⚠️ **口径**：`preview/models` 说的是「**此刻已注册的引擎**」⇒ ⇒ 所以这里那个
 * 字段是**引擎实现**，**不是**量化档位 ⇒ ⇒ 「量化」是**另一个集合**的字段
 * （下载面 `modelDownloadService` 的 `quantization`，那份不归这里管）。
 */
export interface NeuronModelSummary {
  capability: string;
  model_id: string;
  /** 运行时实现（端脑 `impl_id` 的 Debug 形式，如 `Candle` / `MistralRs`）。 */
  engine: string;
}

export interface NeuronModelsResponse {
  models: NeuronModelSummary[];
}

export interface NeuronStats {
  running: boolean;
  models_loaded: number;
}

/**
 * neuron **目录条目**（`GET /v1/models` 的 `data[]` 元素）—— 与移动端
 * `NeuronCatalogEntry.fromJson` 同一份线上形状（两端一个解析口径）。
 */
export interface NeuronCatalogEntry {
  /** `engine/model`（如 `candle/moss-image`）—— engine 前缀要去掉才是 pull 的 id。 */
  id: string;
  engine: string;
  /** **盘上真的有吗** —— false ＝ 目录里有、还没下载。 */
  available: boolean;
  size_bytes?: number;
  /** 盘上**几个文件**（大脑自报）—— 用来判「available 是不是在说假话」。 */
  file_count?: number;
  /** 默认仓库（`huggingface:owner/repo`）—— 直接当 pull 的 reference。 */
  default_repo?: string;
  /**
   * **落点**（大脑自报：这条模型下载后会落在哪个目录）—— 注册时
   * **原样递给端脑**（`pathOrRepo`）⇒ ⇒ 运行时才知道去哪儿找权重。
   *
   * ⚠️ 真机读数（2026-11-25）：`asr/whisper-base` 那条的 `path` 逐字是
   * `/data/user/0/com.ibloc.shadow/files/models/asr/whisper-base`。
   */
  path?: string;
  /**
   * **引擎档**（candle / mistralrs / litert / …）—— 大脑自报的真
   * **AsrImpl 名**。
   *
   * ⚠️⚠️ **不许拿 `engine` 顶替它** —— `engine` 是**引擎族**
   * （`asr` 那一类），而注册面要的是**具体实现名**
   * ⇒ ⇒ 真机读数：`engine_impl=candle` ⇒ ⇒ 注册面 **200**；
   * `sherpa`／`tract` 那一族在这个 build 里没编进去 ⇒ ⇒ **500
   * 「Invalid ASR engine」**。
   *
   * ⚠️ 与移动端 `NeuronCatalogEntry.engineImpl` **逐字同源**。
   */
  engine_impl?: string;
  /**
   * **这一枚本机能不能服务**（大脑自报）—— `false` ＝ **那一族引擎没编进
   * 这一版产物** ⇒ ⇒ 这一枚在这台机器上起不来（权重在盘上也不行）。
   *
   * ⚠️ **undefined ＝ 端脑没给这一列**（老端脑）⇒ ⇒ 照旧可选（「判不了」
   * 不许被当成「没有」）。
   *
   * ⚠️ **真源是编译期事实**（各档自己的 `*Impl::parse`）⇒ ⇒ 客户端只搬运，
   * 不自己造一张「哪些模型不支持」的表（会漂）。
   *
   * ⚠️ 与移动端 `NeuronCatalogEntry.supported` **逐字同源**。
   */
  supported?: boolean;
  /**
   * **端脑给的理由**（人话）—— 不许客户端自己编一句：编的那句会把「没编
   * 进来」说成「内存不够」⇒ ⇒ **把一个事实说成另一个事实**。
   */
  unsupported_reason?: string;
  capabilities: string[];
}

/**
 * **盘上真有吗** —— 界面据此说「已下载」。
 *
 * ⚠️ **真机读数（2026-11-25）**：`available=true` **不等于**盘上有权重
 * —— 那台脑上 `available=true` 而 `size_bytes=0`／`file_count=0`
 * ⇒ ⇒ 那个目录**是空的** ⇒ ⇒ 拿 `available` 说「已下载」＝**说假话**
 * ⇒ ⇒ 用户点完「下载」看到一枚绿勾，却什么也没拿到。
 *
 * ⚠️ **只在大脑**明确**说「零字节 ＋ 零文件」时才降级**；字段没填（null）
 * ⇒ ⇒ 保留旧口径 ⇒ ⇒ 不许在别的设备上把真的说成没有。
 *
 * ⚠️ 与移动端 `NeuronCatalogEntry.isOnDisk` **逐字同源**。
 */
export function neuronCatalogOnDisk(entry: {
  available: boolean;
  size_bytes?: number;
  file_count?: number;
}): boolean {
  return (
    entry.available && !(entry.size_bytes === 0 && entry.file_count === 0)
  );
}

/**
 * **目录条目的裸名 id** —— 去掉 engine 前缀（`asr/x` → `x`；`llm/a/b` →
 * `a/b`，按**第一个**斜杠拆）。
 *
 * ⚠️ 与移动端 `NeuronCatalogEntry.modelId` **逐字同源** ⇒ ⇒ 两端下发链
 * 点名的 id 是同一个 ⇒ ⇒ 「界面显示的」与「端脑解析的」不会分叉。
 */
export function neuronModelId(id: string): string {
  const s = (id ?? '').trim();
  const i = s.indexOf('/');
  return i >= 0 ? s.slice(i + 1) : s;
}

/**
 * **盘上有的本地模型，按能力档分组**（裸名 id）—— 与移动端
 * `localOnDiskIdsByCapability` **逐字同源**。
 *
 * ⚠️ **为什么要有这一层**（2026-12-04 用户逐字，移动端先补，桌面端
 * 2026-12-06 补齐）：asr/tts 那两档的目录面本地条目**被挡在候选外**
 * （端脑按 id 解析 ⇒ 内置目录那套 id 要**注册**了才解析得到）⇒ ⇒
 * 「已注册面」在产品里是**空的**（没人设 `NEURON_TTS_RUNTIME`）⇒ ⇒
 * 「下载完就能选」落空 ⇒ ⇒ 用户装了 42 MB 的 `vits-zh-aishell3` 却在下拉
 * 里看不见它。
 *
 * ⚠️ **判据只有一把尺**（`neuronCatalogOnDisk`）⇒ ⇒ 「目录里有、目录是
 * 空的」那种空目录**不算**（真机读数：available=true 而 size_bytes=0／
 * file_count=0 ⇒ 那个目录**是空的**）。
 */
export function localOnDiskIdsByCapability(
  entries: readonly NeuronCatalogEntry[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const entry of entries ?? []) {
    if (!neuronCatalogOnDisk(entry)) continue;
    // ⚠️⚠️ **目录面说「这一档不能服务」⇒ ⇒ 不许进候选**（2026-12-08
    // 「WeVisOne 注册失败」那一刀，桌面端同日补齐）—— 权重在盘上、但**那一族
    // 引擎没编进这一版产物** ⇒ ⇒ 选了也起不来。
    //
    // ⚠️ **判不了（`supported == null`）⇒ ⇒ 放行**（「不判」≠「判成不行」）。
    if (entry?.supported === false) continue;
    const id = neuronModelId(entry.id);
    if (!id) continue;
    for (const cap of entry.capabilities ?? []) {
      const c = (cap ?? '').trim().toLowerCase();
      if (!c) continue;
      const list = out[c] ?? (out[c] = []);
      if (!list.includes(id)) list.push(id);
    }
  }
  return out;
}

/**
 * **目录面说「这一档不能服务」的模型**（裸名 id → 原因）—— 2026-12-08
 * 「WeVisOne 注册失败」那一刀（桌面端同日补齐）。
 *
 * ⚠️ **真源是 neuron's `/v1/models` 的 `supported` / `unsupported_reason`**
 * ⇒ ⇒ 那一面说的是**编译期事实**（这一族引擎编没编进这一版产物）⇒ ⇒
 * 客户端只搬运 ⇒ ⇒ 不自己造一张「哪些模型不支持」的表（会漂）。
 *
 * ⚠️ **键是裸名 id**（去掉第一段前缀，`llm/tencent/WeVisOne-VL-2B` ⇒ ⇒
 * `tencent/WeVisOne-VL-2B`）—— 与 [neuronModelId]、与候选面的 id **同一
 * 形状** ⇒ ⇒ 两边能对上。
 *
 * ⚠️ **只有 `supported === false` 才算**（`true`／缺席都不算）⇒ ⇒
 * 「判不了」不许被当成「不支持」。
 *
 * ⚠️ 与移动端 `brainUnsupportedByIdProvider` **逐字同源**。
 */
export function neuronUnsupportedById(
  entries: readonly NeuronCatalogEntry[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of entries ?? []) {
    if (entry?.supported !== false) continue;
    const id = neuronModelId(entry.id);
    if (!id) continue;
    const reason = (entry.unsupported_reason ?? '').trim();
    out[id] =
      reason ||
      "this device's build does not include the engine this model needs";
  }
  return out;
}

/**
 * **这条目录条目要不要注册成 ASR 引擎** —— 纯函数。
 *
 * ⚠️ **引擎名不猜**：目录条目自带 `engine_impl`（大脑自报的真 AsrImpl
 * 名）⇒ ⇒ 不许客户端自己拼一个。
 *
 * ⚠️ **能力词要认 `asr`** —— 条目的 `capabilities` 里没有它 ⇒ ⇒
 * 不注册（那一枚不是语音识别的）。
 *
 * ⚠️ 与移动端 `shouldRegisterAsrEngine` **逐字同源** ⇒ ⇒ 两端不许
 * 各判各的（一端注册一端不注册 ⇒ ⇒ 「下载完能不能转写」两端不一致）。
 */
export function shouldRegisterAsrEngine(entry: {
  capabilities?: readonly string[];
  engine_impl?: string;
}): boolean {
  const caps = (entry.capabilities ?? []).map((c) =>
    (c ?? '').trim().toLowerCase(),
  );
  const engine = (entry.engine_impl ?? '').trim();
  return caps.includes('asr') && engine.length > 0;
}

/** 一个下载任务（`GET /v1/models/pull` 的 `data[]` 元素）。 */
export interface NeuronPullJob {
  job_id: string;
  /** pending / in_progress / completed / failed / cancelled */
  status: string;
  reference: string;
  engine: string;
  bytes_downloaded: number;
  total_bytes?: number;
  /** ⚠️ **服务端算好的百分比**（0..100）—— 分母＝这份计划要下多少字节；
   *  算不出时为 undefined（**不编**一个假的）。 */
  percent?: number;
  current_file?: string;
  error?: string;
}

export interface SubsystemTokenResponse {
  token: string;
  scopes: string[];
  expires_at_unix: number;
}

/**
 * **图片生成请求** —— 与端脑门面（`POST /api/telencephalon/images/generations`）
 * 同形（OpenAI Images 近似族 + neuron 扩展）。
 *
 * ⚠️ neuron 扩展字段（negative_prompt / steps / …）是**可选**：显式给了才
 * 往云上游转发（不把本地默认值强塞给不认识的供应商）；本地分支端脑自己补
 * 默认（1024×1024 / 50 步 / CFG 3.0）。
 */
export interface GenerateImageRequest {
  prompt: string;
  /** 模型 id 覆盖；不给 ⇒ `image_gen` 分档默认（云端或本地端脑自己分流）。 */
  model?: string;
  /**
   * **哪个叶区在用**（如 `occipital` —— 视觉那一叶）⇒ ⇒ 端脑先查该叶区的
   * `image_gen` 覆盖，再回落全局分档默认。不传 ＝ 走全局。
   */
  lobe?: string;
  /** 1..=4。 */
  n?: number;
  /** `"WxH"`，须为 16 的倍数、≤ 2048（本地管线的约束）。 */
  size?: string;
  /** 仅支持 `b64_json`（缺省即它）。 */
  response_format?: string;
  negative_prompt?: string;
  steps?: number;
  guidance_scale?: number;
  seed?: number;
  max_sequence_length?: number;
}

export interface GenerateImageDatum {
  b64_json: string;
  /** `"WxH"`（实际出图的尺寸）。 */
  size: string;
  /** 实际用的种子（请求没给 ⇒ 端脑采的）。 */
  seed: number;
}

export interface GenerateImageResponse {
  created: number;
  data: GenerateImageDatum[];
}

/**
 * **视频生成请求** —— 与端脑门面（`POST /api/telencephalon/videos/generations`）同形。
 *
 * ⚠️ 官方那套是**两步**（创建 ⇒ 查询）⇒ ⇒ 端脑也是两张路由 ⇒ ⇒ 这里也是
 * 两个方法（`generateVideo` / `queryVideo`）⇒ ⇒ 客户端轮询端脑、端脑轮询
 * 供应商（**端脑不落状态** ⇒ ⇒ 零新增存储）。
 */
export interface GenerateVideoRequest {
  /** 提示词（必填）。 */
  prompt: string;
  /** 模型 id 覆盖；不给 ⇒ `video_gen` 分档默认。 */
  model?: string;
  /** 首帧图（公网 URL / data URI）。 */
  first_frame_image_url?: string;
  /** 尾帧图。 */
  last_frame_image_url?: string;
  /** 480P / 768P / 2K（缺省 768P —— 四个官方模型都支持它）。 */
  resolution?: string;
  /** 4..=15 秒（缺省 5）。 */
  duration?: number;
  /** adaptive / 16:9 / …（**文生视频不许 adaptive**）。 */
  ratio?: string;
}

/** 创建成功（上游只给 task_id ⇒ ⇒ 状态是 `queued`）。 */
export interface GenerateVideoResponse {
  task_id: string;
  status: string;
  /** 端脑**实际用的**模型 id（查询时要拿它回去定位供应商）。 */
  model: string;
}

/** 一个视频任务的当前状态。 */
export interface VideoTaskResponse {
  task_id: string;
  /** queued / running / succeeded / failed / cancelled（上游的枚举）。 */
  status: string;
  model?: string;
  /** 成功时的产物链接（**有时效** ⇒ ⇒ 要及时下载或转存）。 */
  url?: string;
  /** 失败时的上游原话。 */
  error?: string;
  resolution?: string;
  duration?: number;
  ratio?: string;
}

/** **记账**：入账草稿（客户端工具 → 端脑写路由）。 */
export interface BookkeepingEntryDraft {
  /** 幂等键（客户端生成 UUID）—— 重试落在同一个本体主体上。 */
  clientEntryId: string;
  direction: 'expense' | 'income';
  amount: number;
  currency?: string;
  merchant?: string;
  /** ISO 8601：`YYYY-MM-DD` 或 `YYYY-MM-DDTHH:MM[:SS]`。 */
  occurredAt: string;
  category?: string;
  note?: string;
  /** 关联人（收货人 / 下单人）—— 落成本体里的**人实体**。 */
  person?: string;
  /** 地点（收货地址 / 门店）—— 落成本体里的**地点实体**。 */
  place?: string;
  /** 冲正自（更正那条路：新笔指回被冲的那一笔）。 */
  reverses?: string;
  /** 证据图（订单/收据截图归档后的 artifactId；由客户端从当轮附件带）。 */
  evidenceArtifactId?: string;
}

/** 一条**已入账**的账目（本体主体 `bookkeeping:<uuid>`）。 */
export interface BookkeepingEntry {
  id: string;
  direction: string;
  amount: number;
  currency: string;
  merchant?: string;
  occurredAt: string;
  category: string;
  note?: string;
  /** 这一笔冲的是哪一笔（只有「更正」产生的冲正笔带这一格）。 */
  reverses?: string;
  /** 这一笔**已被哪一笔冲正**（读面从 `bookkeeping_reverses` 反推）⇒ ⇒
   *  界面能把「原笔＋冲正笔」折成一组。 */
  reversedBy?: string;
  /** 证据图（artifactId）—— 有就点得开原图。 */
  evidence?: string;
  /** 这一笔已软撤（回收站里）；正常那一面不会返回它。 */
  deleted?: boolean;
}

/** 按币种分组的月度汇总（**不跨币种求和**）。 */
export interface BookkeepingSummaryRow {
  currency: string;
  expense: number;
  income: number;
  count: number;
}

/** 账目读面（从本体派生）。 */
export interface BookkeepingLedger {
  month: string;
  /** 有账目的月份（降序）—— 切月用。 */
  months: string[];
  entries: BookkeepingEntry[];
  summary: BookkeepingSummaryRow[];
}

/**
 * 配置中心的一条配置（`GET /api/telencephalon/config/{section}` 的 `entries[]`）。
 *
 * ⚠️ **`secret` 的条目读回是掩码**（`***`）—— 回写时原样送回即保留原值
 * （服务端 `config_center/policy.rs` 认这个约定）。
 */
export interface ConfigEntry {
  key: string;
  value: unknown;
  secret?: boolean;
  version?: number;
  updated_at?: string;
  updated_by?: string;
}

/** 一个配置段（读回来带「何时生效」）。 */
/**
 * **完全重置所有记忆**的回包（端脑 `memory_reset::ResetOutcome`）。
 *
 * ⚠️ **字段是蛇形**（端脑那边是 `serde::Serialize` 默认的 snake_case）⇒ ⇒
 *   客户端不许自己改成驼峰 ⇒ ⇒ 两端读的是同一份形状。
 * ⚠️ **两个数都要有**（删掉的／没删掉的）⇒ ⇒ 「清掉了」与「清不掉」在
 *   界面上**长得不一样**（失败要说真话）。
 */
export interface MemoryResetOutcome {
  /** 这一轮清的是哪个租户（＝当前身份派生的那个桶）。
   */
  tenant: string;
  deleted_memories: number;
  failed_memories: number;
  deleted_triples: number;
  failed_triples: number;
  deleted_graph_nodes: number;
  failed_graph_nodes: number;
  /** 列举到上限了 ⇒ ⇒ 可能还有没列出来的 ⇒ ⇒ 不许说「全清空了」。
   */
  capped: boolean;
}

/** 三个库 wipe 的回包（海马体 `handlers_wipe.rs`）—— 删掉的行数说真话。 */
export interface WipeOutcome {
  tenant: string;
  wiped: number;
}

export interface ConfigSectionView {
  section: string;
  entries: ConfigEntry[];
  /** `restart` 等 —— **「已保存」不等于「已生效」**，界面照它说。 */
  applies_when: string;
}

/** 写一条配置的回包（脱敏后的那条 ＋ 何时生效）。 */
/** **换存储的目标**（与 `hippocampus` 段那 7 个键一一对应）。 */
export interface StorageMigrationTarget {
  uri: string;
  endpoint?: string;
  region?: string;
  access_key?: string;
  secret_key?: string;
  allow_http?: boolean;
  copy_if_not_exists?: string;
}

/** 迁移状态（`idle` = 没有记录）。 */
export interface StorageMigrationStatus {
  state: 'idle' | 'copying' | 'flipping' | 'done' | 'failed' | 'aborted';
  src?: string;
  dst?: string;
  /** 数据集名 → `pending` / `done` / `skipped`。 */
  datasets?: Record<string, string>;
  datasets_done?: number;
  datasets_total?: number;
  bytes_total?: number;
  bytes_done?: number;
  current?: string | null;
  error?: string | null;
  cleanup_failures?: string[];
  restart_required?: boolean;
  started_at?: string;
  finished_at?: string | null;
}

/** 发起迁移的三种回答（见后端 `POST` 的形状）。 */
export interface StorageMigrationStartResult {
  /** `false` = 源里没有数据（第一次配置）⇒ 配置已经切了，只差重启。 */
  needs_migration: boolean;
  restart_required?: boolean;
  state?: string;
  src?: string;
  dst?: string;
}

/** `GET …/hippocampus/preview/storage-defaults` —— 「留空会落到哪」。 */
export interface StorageDefaultsView {
  /** 不填 `storage_uri` 时的**本地**落点（`null` = 这个构建没有记忆体）。 */
  local_default_root: string | null;
  /** 这个进程此刻实际打开的那个根（含控制面覆盖）。 */
  active_uri: string | null;
}

export interface ConfigWriteResult extends ConfigEntry {
  applies_when: string;
}

export class Telencephalon412Error extends Error {
  constructor(public reason: string) {
    super(reason);
    this.name = 'Telencephalon412Error';
  }
}

/**
 * 一条提醒 —— 端脑的**通知收件箱**里的一条。
 *
 * ⚠️ 形状与端脑 `lobes::notification_inbox::Notification` 对齐
 * （`notification_type` 是端脑的枚举字面量，不是随便编的字符串）。
 */
export interface ReminderNotification {
  /** 通知自己的编号（拿它去 ack）。 */
  id: string;
  /** 任务号 —— 端脑分配的事实。 */
  task_id: string;
  task_title: string;
  notification_type: 'Reminder' | 'Overdue' | 'NeedsConfirmation';
  message: string;
  timestamp: string;
  due_time?: string | null;
}

export class TelencephalonClient {
  private baseUrl: string;
  private apiKey?: string;

  // ---- 通信链路：大脑 → 端脑 → 叶区 ----------------------------------
  //
  // 桌面对话**不再**直连 neuron。端脑的 HTTP 面由 sidecar 挂在
  // 127.0.0.1:60080（`src-tauri/src/telencephalon_http.rs`），形状与独立运行的
  // 端脑完全一致：会话 / agent 走 `/shadow/v1/*`，叶区是端脑进程内的
  // native lobe（temporal / prefrontal / parietal）。
  //
  // 直连 neuron 的老路（`streamMessageNeuron` + `neuron_infer`）已经删掉 ——
  // 那条路绕过端脑和叶区，意图路由、工具、flow 全都不在链路上，
  // 桌面端因此永远收不到 `tool_call` 事件。

  constructor(config: Partial<TelencephalonConfig> = {}) {
    this.baseUrl = config.baseUrl ?? DEFAULT_TELEENCEPHALON_URL;
    this.apiKey = config.apiKey;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  /**
   * 设置端脑的 shadow key（`X-Shadow-Key`）。
   *
   * ⚠️ **必须和 store 同步** —— `setBaseUrl` 一直有同步，`setApiKey` 之前只改了
   * store ⇒ client 永远拿不到 key ⇒ 所有走 `request()` 的请求**都不带** header
   * ⇒ 一旦端脑配了 `shadow.api_key`（非开发模式），客户端全量 401。
   */
  setApiKey(apiKey: string): void {
    this.apiKey = apiKey || undefined;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * 当前带出去的 shadow key（`undefined` = 不带 header = 开发模式）。
   *
   * 主要给测试与调试用 —— 之前没有 getter ⇒ 「client 到底有没有拿到 key」
   * 这件事**无法从外部观察**，只能靠猜。
   */
  getApiKey(): string | undefined {
    return this.apiKey;
  }

  /**
   * 读面的**全部**钥匙 —— 影子锁 ∪ admin token。
   *
   * ⚠️ **一条规则、一处实现**：客户端递的凭据集合必须与**门形**一致 ——
   * 门认哪几把，客户端就递哪几把（读门 = **影子锁 ∪ admin token**，
   * 判据源 `telencephalon/src/api/door_policy.txt` ⇒ 实现
   * `security/api_key.rs::verify_read_credential`）。
   *
   * ⇒ 以前**读面**只递 `X-Admin-Token` ⇒ ⇒ 在「客户端手里只有影子锁」的
   * 形态上 ⇒ 读面 **401** ⇒ 而同一张面的另一发（走 `request()`）**读得到**
   * ⇒ ⇒ ⇒ 「列表读得到、状态页读不到」—— 同一个客户端、同一张面，两处矛盾。
   *
   * ⚠️ 拿不到就**不带**那个头（绝不塞空串）⇒ 理由见 `lib/readDoorHeaders.ts`。
   */
  async readHeaders(): Promise<Record<string, string>> {
    return readDoorHeaders(this.apiKey);
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((init?.headers as Record<string, string>) ?? {}),
      // ⚠️ **读面的全部钥匙**（影子锁 ∪ admin token）—— 一条规则、一处实现。
      //
      // admin 面那把钥匙的来历（sidecar 生成并持久化 ⇒ 前端问它要
      // `getAdminToken()`；端脑原来的「`dev-admin-key` 认任何人」后门），
      // 以及两条不许省的纪律（**空串会把门骗开** / **空白值在 JS 里是 truthy**），
      // 见 `lib/readDoorHeaders.ts`。
      ...(await this.readHeaders()),
      };
    const resp = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      // ⚠️ **带状态码与错误体**（不是只有一句 message）⇒ ⇒ 语音那条腿要按
      // **体的形状**分因（「没装引擎」≠「端脑转写失败」）。
      // ⚠️ message 的**形状与旧版逐字相同** ⇒ ⇒ 既有判定不受影响。
      throw new TelencephalonError(
        resp.status,
        text,
        `telencephalon ${resp.status}: ${text || resp.statusText}`,
      );
    }
    if (resp.status === 204) return undefined as T;
    return resp.json() as Promise<T>;
  }

  async health(): Promise<{ status: string; addr: string }> {
    if (isTauri()) {
      // 探**端脑**而不是 neuron —— 连通性指示器要反映的是
      // 「大脑 → 端脑 → 叶区」这条链。端脑的 status 端点同时回报
      // neuron 是否可达（`neuron_reachable`）和可用模型数。
      const r = await fetch(`${this.baseUrl}/api/telencephalon/status`, {
        // ⚠️ 读门 = **影子锁 ∪ admin token** ⇒ 两把都递
        // （哪把拿不到就不带那个头 ⇒ 端脑回 401 并说清原因）。
        headers: await this.readHeaders(),
      });
      if (!r.ok) throw new Error(`telencephalon health ${r.status}: ${r.statusText}`);
      return r.json();
    }
    return this.request('/.well-known/agent.json');
  }

  /**
   * 当前是谁 —— 人 / 人格 / 设备。
   *
   * 端脑答的是「这台机器（或这次请求）属于谁」。`identified` 为 false
   * 表示背后没有人（机器还没账号、请求也没带凭证）。
   */
  async getIdentity(): Promise<TelencephalonIdentity> {
    return this.request('/shadow/v1/identity');
  }

  async listAgents(): Promise<AgentsResponse> {
    return this.request('/shadow/v1/agents');
  }

  async getAgent(name: string): Promise<{ name: string; agent_card: AgentCard; health_status: string }> {
    return this.request(`/shadow/v1/agents/${encodeURIComponent(name)}`);
  }

  async createConversation(opts: { agent?: string; system?: string } = {}): Promise<Conversation> {
    return this.request('/shadow/v1/conversations', {
      method: 'POST',
      body: JSON.stringify(opts),
    });
  }

  async getConversation(id: string): Promise<Conversation> {
    return this.request(`/shadow/v1/conversations/${encodeURIComponent(id)}`);
  }

  /**
   * 列会话。
   *
   * ⚠️ **默认只列未归档的** —— 归档过的会话不在默认列表里（这正是「归档」
   * 的意义）⇒ ⇒ 归档箱要**显式问**：`archivedOnly: true`。
   */
  async listConversations(
    opts: { includeArchived?: boolean; archivedOnly?: boolean } = {},
  ): Promise<Conversation[]> {
    const params = new URLSearchParams();
    if (opts.includeArchived) params.set('include_archived', 'true');
    if (opts.archivedOnly) params.set('archived_only', 'true');
    const query = params.toString();
    const path = '/shadow/v1/conversations' + (query ? '?' + query : '');
    return this.request(path);
  }

  /**
   * 归档（软）—— 会话还在，只是离开默认列表。
   *
   * ⚠️ **写门（admin token）**：归档/删除改状态、删数据 ⇒ ⇒ 不在读门后面
   * （判据源 `telencephalon/src/api/door_policy.txt`）⇒ ⇒ 拿不到 admin
   * token 就没有这把钥匙 ⇒ 端脑回 401 并说清原因（不是静默失败）。
   */
  async archiveConversation(id: string): Promise<Conversation> {
    return this.request(`/shadow/v1/conversations/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      headers: await adminHeaders(),
    });
  }

  /** 取消归档 —— 把会话放回默认列表。 */
  async unarchiveConversation(id: string): Promise<Conversation> {
    return this.request(`/shadow/v1/conversations/${encodeURIComponent(id)}/unarchive`, {
      method: 'POST',
      headers: await adminHeaders(),
    });
  }

  /**
   * **物理删除**一个会话 —— 连带删掉海马体里的那份（会话行 + 全部消息）。
   *
   * ⚠️ 不可逆 ⇒ ⇒ 界面上要先跟用户确认。
   */
  async deleteConversation(id: string): Promise<{ deleted: boolean; id: string }> {
    return this.request(`/shadow/v1/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await adminHeaders(),
    });
  }

  async sendMessage(conversationId: string, req: SendMessageRequest): Promise<SendMessageResponse> {
    return this.request(`/shadow/v1/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  /**
   * **停止正在跑的那一轮** —— `POST /shadow/v1/conversations/{id}/ag-ui:cancel`。
   *
   * ⚠️ **为什么必须有这一跳**：端脑这一侧**原本没有「取消」这个动作**
   * ⇒ ⇒ 客户端能做的只是「断开 SSE」⇒ ⇒ 服务端**不知道**用户按了停止
   * ⇒ ⇒ 那次推理照跑、结果被丢弃 ⇒ ⇒ 「停止」在用户那边像是停了、
   * 在服务端却**没停**。
   *
   * ⇒ ⇒ 这一跳让端脑**真的取消**那一轮（**在飞的那次 LLM 请求被 drop**）
   * ⇒ ⇒ 并且**把被取消的那一轮落库** ⇒ ⇒ **模型下一轮看得见用户问过什么**
   * ⇒ ⇒ 「打断」才真是插话，而不是换题。
   *
   * ⚠️ **端脑这一面没有信封**（`{success,data}` 那套是 prefrontal 的方言）
   * ⇒ ⇒ 答的是**裸体** ⇒ ⇒ 这里**不许**去读 `env.success`。
   *
   * ⚠️ **「没有在跑的轮」不是错** ⇒ ⇒ 端脑答 `cancelled: false` ⇒ ⇒
   * 客户端**不要**把它当故障弹红框（「我按了停止，它说没有在跑」不是错）。
   */
  async cancelAguiTurn(conversationId: string): Promise<CancelAguiTurnResult> {
    return this.request(
      `/shadow/v1/conversations/${encodeURIComponent(conversationId)}/ag-ui:cancel`,
      { method: 'POST' },
    );
  }

  async *streamMessage(
    conversationId: string,
    req: SendMessageRequest,
  ): AsyncGenerator<StreamEvent> {
    // ⚠️⚠️ **这条 SSE 路由在 shadow 门后面** ⇒ 端脑的读门 =
    // **shadow ∪ admin**（security::api_key::verify_read_credential）
    // ⇒ ⇒ 两把都递（哪把拿不到就不带那个头 ⇒ 端脑会 401 并说清原因）。
    // ⇒ ⇒ 只递 admin 的话，桌面端**递不出 shadow key**时对话流全 401
    // （**门掐断主人** —— 自己把自己的大脑锁在外面）。
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(await this.readHeaders()),
    };
    const resp = await fetch(
      `${this.baseUrl}/shadow/v1/conversations/${encodeURIComponent(conversationId)}/messages:stream`,
      { method: 'POST', headers, body: JSON.stringify(req) },
    );
    if (!resp.ok || !resp.body) {
      let errorMsg = `telencephalon stream ${resp.status}: ${resp.statusText}`;
      try {
        const errorBody = await resp.text();
        if (errorBody) {
          const parsed = JSON.parse(errorBody);
          if (parsed.error && parsed.error.message) {
            errorMsg = parsed.error.message;
            if (parsed.error.hint) {
              errorMsg += ` (${parsed.error.hint})`;
            }
          }
        }
      } catch {
        // ignore parse errors
      }
      throw new Error(errorMsg);
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        try {
          yield JSON.parse(data) as StreamEvent;
        } catch {
          /* skip malformed */
        }
      }
    }
  }

  /**
   * Report a **client-side tool** result back to telencephalon.
   *
   * The brain's `tool_call` event arrives here → the desktop runs the
   * tool (change the theme, …) → the result goes back → telencephalon
   * feeds it to the model, so the model knows the theme actually
   * changed. Without this step the brain waits forever for a result
   * that never arrives.
   *
   * Endpoint: `POST /shadow/v1/conversations/{id}/tool-results`
   *
   * ⚠️ Callers must still catch this and report "result not
   * delivered" rather than let it take the whole conversation down.
   * A 404 here now means the **conversation id** is wrong (or the
   * brain is an older build that predates this route) — the route
   * itself has shipped on the telencephalon side.
   */
  async reportToolResult(
    conversationId: string,
    req: { name: string; toolCallId?: string; result: unknown; ok?: boolean },
  ): Promise<void> {
    const body: Record<string, unknown> = {
      name: req.name,
      result: req.result,
      ok: req.ok ?? true,
    };
    if (req.toolCallId) body.tool_call_id = req.toolCallId;
    await this.request(
      `/shadow/v1/conversations/${encodeURIComponent(conversationId)}/tool-results`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  /**
   * 把**本机真实跑出来的**工具轨迹喂给端脑的「思维定式」闭环
   * （POST /api/flows/traces/ingest）—— learner 会把成功轨迹蒸馏成
   * flow 草稿（人工 promote/reject 后成为可复用的思维定式）。
   * ⚠️ 失败轨迹也照喂（轨迹行里 `ok: false`）—— 意图检索要能
   * 避开已知的失败路径、复用成功的。
   *
   * ⚠️ **写门（admin token）**：与 flow 管理同一族 ⇒ 递 admin 钥匙
   * （与移动端 `_adminPost` 同一档）。调用方负责 fire-and-forget
   * （catch 不外抛）—— 数据面永远不能挡住对话面。
   */
  async ingestTrace(req: {
    source: string;
    trajectory: Array<{ tool: string; ok: boolean; at: string }>;
    userInput?: string;
    intentSignature?: string;
  }): Promise<void> {
    const body: Record<string, unknown> = {
      source: req.source,
      trajectory: req.trajectory,
    };
    if (req.userInput) body.user_input = req.userInput;
    if (req.intentSignature) body.intent_signature = req.intentSignature;
    await this.request('/api/flows/traces/ingest', {
      method: 'POST',
      headers: await adminHeaders(),
      body: JSON.stringify(body),
    });
  }


  async listFlows(opts: { name?: string; tag?: string; isDraft?: boolean } = {}): Promise<FlowMeta[]> {
    const params = new URLSearchParams();
    if (opts.name) params.set('name', opts.name);
    if (opts.tag) params.set('tag', opts.tag);
    if (opts.isDraft !== undefined) params.set('is_draft', String(opts.isDraft));
    const qs = params.toString();
    const path = `/api/flows${qs ? `?${qs}` : ''}`;
    return this.request<FlowMeta[]>(path);
  }

  async getFlow(id: string): Promise<FlowDefinition> {
    return this.request<FlowDefinition>(`/api/flows/${encodeURIComponent(id)}`);
  }

  /**
   * **节点种类的机器可读目录**（canonical）—— 客户端**照着它画**。
   *
   * ⚠️ **读面就够了**（door_policy：GET /api/flows/* ⇒ auto ⇒ read）
   *   ⇒ ⇒ 这一格不需要 admin 钥匙 ⇒ ⇒ 画布在只读形态下也能开。
   */
  async getFlowSchema(): Promise<FlowSchema> {
    return this.request<FlowSchema>('/api/flows/schema');
  }

  async createFlow(flow: FlowDefinition): Promise<FlowDefinition> {
    return this.request<FlowDefinition>('/api/flows', {
      method: 'POST',
      body: JSON.stringify(flow),
    });
  }

  /**
   * 跑一条 flow —— **按 id**（P3，2026-11-19）。
   *
   * ⚠️ **为什么不再按名字**：以前打的是 `/api/flows/by-name/{name}/invoke`
   * ⇒ ⇒ **服务端根本没有这条路由**（端点地图那一行是 `missing`）⇒ ⇒
   * 桌面的 flow run **今天是 404** ⇒ ⇒ 而且它还**漏了 admin 钥匙**
   * （门型 `auto` ⇒ POST ⇒ admin）⇒ ⇒ 即便补上路由也会 403。
   * ⇒ ⇒ 现在与服务端、与移动端**同一条路**（`POST /api/flows/{id}/run`），
   * 且**带 admin 钥匙**。`FlowMeta` 本来就带 `id` ⇒ ⇒ 零额外往返。
   */
  async runFlow(
    flowId: string,
    inputs: Record<string, unknown>,
    opts: { sessionId?: string } = {},
  ): Promise<FlowRunResult> {
    // ⚠️ **发 run 前先确认这条 flow 还在**（2026-11-24，与移动端**同构**）。
    //   为什么必须：端脑对**已删除的 flow** 回 **200 + completed + outputs=null**
    //   ⇒ ⇒ 这里**没有异常可抛** ⇒ ⇒ `parseFlowRunResult` 把它当成功
    //   ⇒ ⇒ 界面显示「跑完了（没有产出）」⇒ ⇒ **假成功**。
    // ⇒ ⇒ 这一格只能由客户端把关 ⇒ ⇒ 查不到就**明确说出来**。
    await this.assertFlowExists(flowId);
    const body: Record<string, unknown> = { inputs };
    if (opts.sessionId) body.session_id = opts.sessionId;
    const raw = await this.request<unknown>(
      `/api/flows/${encodeURIComponent(flowId)}/run`,
      {
        method: 'POST',
        headers: await adminHeaders(),
        body: JSON.stringify(body),
      },
    );
    return parseFlowRunResult(raw);
  }

  /**
   * **确认这条 flow 还在** —— 不在就**明确抛出来**（不许静默）。
   *
   * ⚠️ 用**单条查询**（`GET /api/flows/{id}`）而不是列表 ⇒ ⇒
   *   「按 id 跑」那条路**零额外往返**地多一次存在性确认。
   */
  private async assertFlowExists(flowId: string): Promise<void> {
    try {
      await this.request<unknown>(`/api/flows/${encodeURIComponent(flowId)}`);
    } catch (e) {
      // ⚠️ **只把 404 说成「flow 不存在」** —— 网络断了／401／500 都不是这件事
      //   ⇒ ⇒ 原样抛出去（**不许谎报**，那会把真因盖掉）。
      const msg = String((e as Error)?.message ?? e);
      if (msg.indexOf('telencephalon 404') >= 0) {
        throw new FlowNotFoundError(flowId);
      }
      throw e;
    }
  }

  /**
   * **回答一次暂停**（2026-11-20）—— 官方 `ResumeEntry` 家族。
   *
   * ⚠️ **键名逐字官方**（camelCase）：`interruptId` / `status` / `payload`
   * ⇒ ⇒ 与 AG-UI 那条腿（`RunAgentInput.resume`）**同一套词汇** ⇒ ⇒
   * 服务端按 `interruptId` **配对**（配不上 ⇒ 404 点名那枚 id）。
   *
   * ⚠️ **钥匙**：那枚 id **逐字**来自暂停那次的 `requestedInput.id` ——
   * 现编一枚 ⇒ ⇒ 服务端 404（那不是「暂停丢了」，是「答的不是那一次」）。
   *
   * ⚠️ 门型与 run 同一把（`auto` ⇒ POST ⇒ admin）⇒ ⇒ 带 admin 钥匙。
   */
  async resumeFlow(
    flowId: string,
    interruptId: string,
    status: 'resolved' | 'cancelled',
    payload?: unknown,
  ): Promise<FlowRunResult> {
    const raw = await this.request<unknown>(
      `/api/flows/${encodeURIComponent(flowId)}/resume`,
      {
        method: 'POST',
        headers: await adminHeaders(),
        body: JSON.stringify({
          resume: [{ interruptId, status, ...(payload !== undefined ? { payload } : {}) }],
        }),
      },
    );
    return parseFlowRunResult(raw);
  }

  async listDrafts(): Promise<FlowDefinition[]> {
    // ⚠️ 服务端回的是 `[{flow, provenance}]` ⇒ ⇒ **必须解包 `flow`** ——
    // 以前直接把数组当 FlowDefinition[] ⇒ ⇒ id/name/version 全是 undefined
    // ⇒ ⇒ 界面显示「未命名」（失败长得像成功）。
    const resp = await this.request<
      { flow: FlowDefinition; provenance?: unknown }[] | { drafts?: { flow: FlowDefinition }[] }
    >('/api/flows/draft');
    const rows = Array.isArray(resp) ? resp : (resp.drafts ?? []);
    return rows.map((row) => row.flow);
  }

  async promoteDraft(draftId: string): Promise<FlowDefinition> {
    return this.request<FlowDefinition>(
      `/api/flows/draft/${encodeURIComponent(draftId)}/promote`,
      {
        method: 'POST',
        headers: await adminHeaders(),
        // ⚠️ **对象**，不是字符串 `'{}'`（以前那串字面量当 body 发出去 ⇒
        //    服务端收到的是 JSON 字符串而不是对象 ⇒ ⇒ 静悄悄不生效）。
        body: JSON.stringify({}),
      },
    );
  }

  async rejectDraft(draftId: string): Promise<void> {
    const resp = await fetch(`${this.baseUrl}/api/flows/draft/${encodeURIComponent(draftId)}/reject`, {
      method: 'POST',
      headers: {
        ...(await adminHeaders()),
        ...(this.apiKey ? { 'X-Shadow-Key': this.apiKey } : {}),
      },
    });
    // ⚠️ **失败不许静悄悄**（以前这个 fetch **从不看 `resp.ok`** ⇒ ⇒ 500
    //    也当成功 ⇒ ⇒ 「点了没反应」＝「不知道成没成」）。
    if (!resp.ok) {
      throw new Error(`reject draft failed: ${resp.status}`);
    }
  }

  async createPromptAgent(req: {
    name: string;
    version?: string;
    system_prompt: string;
    description?: string;
    skills?: string[];
    model_provider?: string;
    model_name?: string;
    /**
     * **这个 agent 需要哪几类模型**（llm / asr / tts …）。
     *
     * ⚠️ 词表是端脑的 `Capability`（**单一真源**）⇒ ⇒ 不认识的词会被
     * 端脑**整个拒绝**（不会一半生效、一半被丢掉）⇒ ⇒ 界面照那份词表
     * 渲染选择器，不许自己另造一套词。
     */
    required_capabilities?: string[];
  }): Promise<AgentMutationResult> {
    return this.request<AgentMutationResult>('/api/telencephalon/admin/agents/create', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async registerExternalAgent(req: {
    name: string;
    endpoint: string;
    description?: string;
    skills?: string[];
    version?: string;
    provider_type?: string;
    /**
     * **这个 agent 需要哪几类模型**（llm / asr / tts …）—— 与
     * [createPromptAgent] 同一个键、同一个语义。
     */
    required_capabilities?: string[];
  }): Promise<AgentMutationResult> {
    return this.request<AgentMutationResult>('/api/telencephalon/admin/agents/register', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async generateAgentDescription(systemPrompt: string): Promise<GeneratedDescription> {
    return this.request<GeneratedDescription>(
      '/api/telencephalon/admin/agents/generate-description',
      {
        method: 'POST',
        body: JSON.stringify({ system_prompt: systemPrompt }),
      },
    );
  }

  async scanExternalAgents(): Promise<ScanResult> {
    return this.request<ScanResult>('/api/telencephalon/agents/scan', { method: 'POST' });
  }

  async syncExternalAgent(providerId: string): Promise<AgentMutationResult> {
    return this.request<AgentMutationResult>(
      `/api/telencephalon/agents/sync/${encodeURIComponent(providerId)}`,
      { method: 'POST' }
    );
  }

  async discoverAgents(): Promise<DiscoveryResult> {
    return this.request<DiscoveryResult>('/api/telencephalon/agents/discover');
  }

  // ⚠️ **旧的路径是 `/api/cortex/admin/agents/install`** —— 服务端早已改名，
  // 那个路由**根本不存在** ⇒ ⇒ 还在用旧路径的老脚本会 404 ⇒ ⇒ 以这里为准。
  async listInstalledWasm(): Promise<InstalledWasmList> {
    return this.request<InstalledWasmList>('/api/telencephalon/admin/agents/installed');
  }

  async deleteWasm(name: string, version: string): Promise<void> {
    await this.request<void>(
      `/api/telencephalon/admin/agents/${encodeURIComponent(name)}/${encodeURIComponent(version)}`,
      { method: 'DELETE' },
    );
  }

  async listProviders(): Promise<ModelProvider[]> {
    return this.request<ModelProvider[]>('/models/providers');
  }
  /**
   * **读「这台大脑的 asr 档现在指向谁」** —— 一层封装（端脑的
   * `provider_for_model` 那套分流）。
   *
   * ⚠️ **读两处** —— 缺一格就会判错：
   * ① **大脑面** `/model/defaults` ⇒ asr 档当前指着的 id
   *    （默认模型的唯一真源在大脑面 —— 端脑面那条 capability-defaults
   *    **已下线** ⇒ ⇒ 打它会 404）；
   * ② **端脑面** `/models/providers` ⇒ 哪些 id 属于**云供应商**
   *    （`provider_type !== 'neuron'`）⇒ ⇒ 云腿只会命中这些
   *    （端脑的 `provider_for_model` 只在云供应商里找 —— 内置条目不在
   *    存储里 ⇒ ⇒ 天然不会命中）；
   * ③ **读不到就回落** —— 任一格读失败 ⇒ ⇒ 返回 `null` ⇒ ⇒ 调用方
   *    走「本地模型」那个出口（那一格**永远存在**）⇒ ⇒ 不许因此说
   *    「云腿不可用」。
   */
  async readAsrReadiness(): Promise<{
    tierModelId: string;
    cloudModelIds: string[];
  } | null> {
    try {
      const [defaults, providers] = await Promise.all([
        this.getBrainModelDefaults(),
        this.listProviders(),
      ]);
      const tierModelId = (defaults?.defaults?.[ASR_CAPABILITY] ?? '').trim();
      // ⚠️ **云 id 的口径 = 端脑那套分流**（`provider_for_model` 只在云
      // 供应商里找）⇒ ⇒ 内置 neuron 目录的本地 id 不算云。
      const cloudModelIds: string[] = [];
      for (const p of providers ?? []) {
        const type = (p.provider_type ?? '').trim().toLowerCase();
        if (type === 'neuron') continue;
        for (const m of p.models ?? []) {
          const id = (m.id ?? '').trim();
          if (id) cloudModelIds.push(id);
        }
      }
      return { tierModelId, cloudModelIds };
    } catch {
      // ⚠️ **判不了 ≠ 没有** —— 读不到就说读不到（返回 null）⇒ ⇒ 调用方
      // 回落本地出口 ⇒ ⇒ 绝不许在这里编一个「云腿不可用」。
      return null;
    }
  }

  async searchAgents(opts: { skill?: string; q?: string } = {}): Promise<AgentSearchResponse> {
    const params = new URLSearchParams();
    if (opts.skill) params.set('skill', opts.skill);
    if (opts.q) params.set('q', opts.q);
    const qs = params.toString();
    return this.request<AgentSearchResponse>(
      `/api/telencephalon/agents/search${qs ? `?${qs}` : ''}`,
    );
  }

  async updateLobeConfig(name: string, config: Record<string, unknown>): Promise<void> {
    await this.request<void>(
      `/api/telencephalon/agents/${encodeURIComponent(name)}/config`,
      {
        method: 'PATCH',
        body: JSON.stringify({ config }),
      },
    );
  }

  async listMcpServers(): Promise<McpServerList> {
    return this.request<McpServerList>('/api/telencephalon/mcp/servers');
  }

  async getMcpServer(id: string): Promise<McpServerRecord> {
    return this.request<McpServerRecord>(
      `/api/telencephalon/mcp/servers/${encodeURIComponent(id)}`,
    );
  }

  async getMcpServerTools(id: string): Promise<McpToolSummary[]> {
    return this.request<McpToolSummary[]>(
      `/api/telencephalon/mcp/servers/${encodeURIComponent(id)}/tools`,
    );
  }

  async listMcpServersForAgent(agentName: string): Promise<McpAgentBindingsList> {
    return this.request<McpAgentBindingsList>(
      `/api/telencephalon/mcp/agents/${encodeURIComponent(agentName)}/servers`,
    );
  }

  async getAgentMcpTools(agentName: string): Promise<McpToolSummary[]> {
    return this.request<McpToolSummary[]>(
      `/api/telencephalon/mcp/agents/${encodeURIComponent(agentName)}/tools`,
    );
  }

  async createMcpServer(req: {
    name: string;
    wasm?: McpWasmRef;
    quota?: McpResourceQuota;
    description?: string;
    transport?: {
      kind: 'stdio';
      command: string;
      args: string[];
      env?: Record<string, string>;
    } | {
      kind: 'http';
      url: string;
      bearer?: string;
    };
  }): Promise<McpServerRecord> {
    return this.request<McpServerRecord>('/api/telencephalon/admin/mcp/servers', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async deleteMcpServer(id: string): Promise<void> {
    await this.request<void>(
      `/api/telencephalon/admin/mcp/servers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  async startMcpServer(id: string): Promise<McpServerRecord> {
    return this.request<McpServerRecord>(
      `/api/telencephalon/admin/mcp/servers/${encodeURIComponent(id)}/start`,
      { method: 'POST' },
    );
  }

  async stopMcpServer(id: string): Promise<McpServerRecord> {
    return this.request<McpServerRecord>(
      `/api/telencephalon/admin/mcp/servers/${encodeURIComponent(id)}/stop`,
      { method: 'POST' },
    );
  }

  /**
   * 工具清单 —— **端脑注册表那一份的投影**。
   *
   * ⚠️ **读门**（影子锁 ∪ admin token）⇒ ⇒ `request()` 递的那两把钥匙
   *    就够了 ⇒ ⇒ 这里**不**另加 header。
   */
  async listTools(): Promise<ToolCatalog> {
    return this.request<ToolCatalog>('/api/telencephalon/tools');
  }

  /**
   * 开／关**一个**工具 —— **真的**（模型从此看不见它）。
   *
   * ⚠️ 这是**写**（改的是「这台大脑给模型看什么」）⇒ ⇒ 落**写门**
   *    （admin token）⇒ ⇒ 端脑那条路由在 `/api/telencephalon/admin/` 底下。
   * ⚠️ `request()` 递的读面钥匙里**含** admin token ⇒ ⇒ 不用另加。
   */
  async setToolToggle(bareName: string, enabled: boolean): Promise<ToolToggleResult> {
    return this.request<ToolToggleResult>('/api/telencephalon/admin/tools/toggle', {
      method: 'POST',
      body: JSON.stringify({ bare_name: bareName, enabled }),
    });
  }

  async bindMcpServerToAgent(agentName: string, serverId: string): Promise<McpAgentBinding> {
    return this.request<McpAgentBinding>(
      `/api/telencephalon/admin/mcp/agents/${encodeURIComponent(agentName)}/servers/${encodeURIComponent(serverId)}`,
      { method: 'POST' },
    );
  }

  async unbindMcpServerFromAgent(agentName: string, serverId: string): Promise<void> {
    await this.request<void>(
      `/api/telencephalon/admin/mcp/agents/${encodeURIComponent(agentName)}/servers/${encodeURIComponent(serverId)}`,
      { method: 'DELETE' },
    );
  }

  // Voice methods
  /**
   * **大脑 ASR** —— `model` 不给就用端脑那档（asr）的**分档默认**。
   *
   * ⚠️ 端脑现在**真的按 id 选引擎**（以前这个字段收下就丢 ⇒ ⇒ 实际跑的
   * 永远是「第一个注册的引擎」）⇒ ⇒ 给了不存在的 id 会**明确报错**，
   * 不会静默换一个引擎。
   *
   * ⚠️ **`lobe` 决定「用哪个叶区的语音模型」**：端脑的解析链是
   * 显式 `model` → **该叶区的 asr 覆盖** → 全局分档默认 → 第一个注册的
   * 引擎。不传 ＝ 走全局（旧行为）。
   *
   * ⚠️ **不是 `conversation_id`**（2026-11-13 订正）：端脑**没有**
   * 「会话 → 叶区」这张映射 ⇒ ⇒ 发 `conversation_id` 只会被 serde
   * 静默丢掉 ⇒ ⇒ 看着像配了、其实没生效（失败长得像成功）。调用方
   * 是**哪个叶区的耳朵**，就直说哪个叶区。
   */
  async transcribeAudio(
    audio: string,
    format: string = 'webm',
    language: string = 'zh',
    model?: string,
    lobe?: string,
  ): Promise<{ text: string }> {
    return this.request<{ text: string }>('/api/telencephalon/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify({
        audio,
        format,
        language,
        ...(model ? { model } : {}),
        ...(lobe ? { lobe } : {}),
      }),
    });
  }

  /**
   * **大脑 TTS** —— `model` 不给就用端脑那档（tts）的**分档默认**。
   *
   * `lobe` 语义同 {@link transcribeAudio}（叶区覆盖优先于全局）。
   *
   * ⚠️ **voice 不给就不递**（2026-11-21 音色刀）—— 端脑 voice 面的解析序
   * 是「显式 voice → 大脑面继承的 tts_voice → 族默认」⇒ ⇒ 这里写死一枚
   * （旧版默认 'alloy'）会把用户在能力页选的音色**整个吞掉**
   * （失败长得像成功：界面说选了，出声还是默认那枚）。
   */
  async synthesizeSpeech(
    text: string,
    voice?: string,
    model?: string,
    lobe?: string,
  ): Promise<Blob> {
    const trimmedVoice = (voice ?? '').trim();
    const response = await fetch(`${this.baseUrl}/api/telencephalon/voice/synthesize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await adminHeaders()),
      },
      body: JSON.stringify({
        text,
        ...(trimmedVoice ? { voice: trimmedVoice } : {}),
        ...(model ? { model } : {}),
        ...(lobe ? { lobe } : {}),
      }),
    });

    if (!response.ok) {
      // ⚠️ **带出端脑原话**（错误体是 {error:{code,message}}）——
      // 只报 statusText 的话，上层「模型没注册 ⇒ 降级 Web Speech」的
      // 判定认不出它（失败长得像成功）。
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Speech synthesis failed: HTTP ${response.status} ${response.statusText} ${detail}`.trim(),
      );
    }

    return response.blob();
  }

  /**
   * **图片生成**（`image_gen` 档的门面）—— 云供应商的模型走**端脑代理**
   * （key 不出大脑），本地模型走**内嵌 neuron 的 imagegen 注册表**；
   * `model` 不给就用 `image_gen` 分档默认。
   *
   * ⚠️ 门是 **admin**（与 voice 同一把尺 ⇒ `request()` 递的那把）。
   * ⚠️ **显式类型参数**（`request<GenerateImageResponse>(…)`）⇒ ⇒ 才进得了
   * 契约清单（见 getCapabilityDefaults 的注释）。
   */
  async generateImage(req: GenerateImageRequest): Promise<GenerateImageResponse> {
    return this.request<GenerateImageResponse>('/api/telencephalon/images/generations', {
      method: 'POST',
      body: JSON.stringify({
        prompt: req.prompt,
        ...(req.model ? { model: req.model } : {}),
        ...(req.lobe ? { lobe: req.lobe } : {}),
        ...(req.n != null ? { n: req.n } : {}),
        ...(req.size ? { size: req.size } : {}),
        ...(req.response_format ? { response_format: req.response_format } : {}),
        ...(req.negative_prompt ? { negative_prompt: req.negative_prompt } : {}),
        ...(req.steps != null ? { steps: req.steps } : {}),
        ...(req.guidance_scale != null ? { guidance_scale: req.guidance_scale } : {}),
        ...(req.seed != null ? { seed: req.seed } : {}),
        ...(req.max_sequence_length != null
          ? { max_sequence_length: req.max_sequence_length }
          : {}),
      }),
    });
  }

  /**
   * **视频生成**（`video_gen` 档的门面）—— 云供应商的模型走**端脑代理**
   * （key 不出大脑）；`model` 不给就用 `video_gen` 分档默认。
   *
   * ⚠️ 官方那套是**两步** ⇒ ⇒ 这里只是**第一步**（创建）⇒ ⇒ 产物要再调
   * `queryVideo` 取。
   *
   * ⚠️ 门是 **admin**（与 voice / 出图同一把尺 ⇒ `request()` 递的那把）。
   */
  async generateVideo(req: GenerateVideoRequest): Promise<GenerateVideoResponse> {
    return this.request<GenerateVideoResponse>('/api/telencephalon/videos/generations', {
      method: 'POST',
      body: JSON.stringify({
        prompt: req.prompt,
        ...(req.model ? { model: req.model } : {}),
        ...(req.first_frame_image_url ? { first_frame_image_url: req.first_frame_image_url } : {}),
        ...(req.last_frame_image_url ? { last_frame_image_url: req.last_frame_image_url } : {}),
        ...(req.resolution ? { resolution: req.resolution } : {}),
        ...(req.duration != null ? { duration: req.duration } : {}),
        ...(req.ratio ? { ratio: req.ratio } : {}),
      }),
    });
  }

  /**
   * **查回一个视频任务**（第二步）。
   *
   * ⚠️ **`model` 是必带的** —— 端脑**不落状态** ⇒ ⇒ 要靠它找回「哪个供应
   * 商」⇒ ⇒ 少了它端脑会**响亮报错**（它不会瞎问一家 ⇒ ⇒ 那会问到别人
   * 的任务上去）。
   */
  async queryVideo(taskId: string, model: string): Promise<VideoTaskResponse> {
    return this.request<VideoTaskResponse>(
      `/api/telencephalon/videos/generations/${encodeURIComponent(taskId)}?model=${encodeURIComponent(model)}`,
    );
  }

  /**
   * **入账**（`POST /shadow/v1/bookkeeping/entries`，**写门**）。
   *
   * ⚠️ 只有用户在本机点了「允许」才会走到这里（客户端工具
   * `bookkeeping_record` 声明了 `requiresApproval`）—— 这一层不替用户
   * 做决定，只把校验过的草稿交给端脑写进**本体**。
   */
  async createBookkeepingEntry(
    draft: BookkeepingEntryDraft,
  ): Promise<BookkeepingEntry> {
    return this.request<BookkeepingEntry>('/shadow/v1/bookkeeping/entries', {
      method: 'POST',
      body: JSON.stringify(draft),
    });
  }

  /**
   * **账目读面**（`GET /shadow/v1/bookkeeping/entries`，读门）。
   *
   * 端脑从本体三元组**派生**（不建第二份存储）：按月过滤、按币种分组。
   * `month` 缺省 ⇒ 当前月；`direction` 缺省 ⇒ 收支都要。
   */
  async listBookkeepingEntries(
    query: { month?: string; direction?: string; deleted?: boolean } = {},
  ): Promise<BookkeepingLedger> {
    const qs = new URLSearchParams();
    if (query.month) qs.set('month', query.month);
    if (query.direction) qs.set('direction', query.direction);
    // ⚠️ `deleted=1` 那一面是**回收站**（只列软撤的账目）；缺省＝正常那一面。
    if (query.deleted) qs.set('deleted', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<BookkeepingLedger>(
      `/shadow/v1/bookkeeping/entries${suffix}`,
    );
  }

  /**
   * **删除**一笔账（`DELETE /shadow/v1/bookkeeping/entries/{id}`，写门）。
   *
   * ⚠️ **软撤**（不是硬删）：端脑写一格 `bookkeeping_deleted` ⇒ ⇒ 这一笔
   * 进**回收站**（读面 `?deleted=1`）⇒ ⇒ **删错了能捞回来**。
   * 彻底抹掉走 {@link purgeBookkeepingEntry}（不可恢复）。
   */
  async deleteBookkeepingEntry(id: string): Promise<BookkeepingEntry> {
    return this.request<BookkeepingEntry>(
      `/shadow/v1/bookkeeping/entries/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  /**
   * **恢复**一笔软撤的账（`POST /shadow/v1/bookkeeping/entries/{id}/restore`）。
   */
  async restoreBookkeepingEntry(id: string): Promise<BookkeepingEntry> {
    return this.request<BookkeepingEntry>(
      `/shadow/v1/bookkeeping/entries/${encodeURIComponent(id)}/restore`,
      { method: 'POST' },
    );
  }

  /**
   * **彻底抹掉**一笔账（`DELETE .../{id}/purge`，写门）—— 硬删、不可恢复。
   * 只给回收站里的「彻底删除」用。
   */
  async purgeBookkeepingEntry(
    id: string,
  ): Promise<{ id: string; purged: number }> {
    return this.request<{ id: string; purged: number }>(
      `/shadow/v1/bookkeeping/entries/${encodeURIComponent(id)}/purge`,
      { method: 'DELETE' },
    );
  }

  /**
   * **冲正**一笔账（`POST /shadow/v1/bookkeeping/entries/{id}/reverse`，写门）。
   *
   * 写一条**反向**新笔并把 `bookkeeping_reverses` 指回原笔；原笔不动。
   * `clientEntryId` 是幂等键（同一次「更正」的重试复用同一个）。
   */
  async reverseBookkeepingEntry(
    id: string,
    body: { clientEntryId: string; occurredAt?: string; note?: string },
  ): Promise<BookkeepingEntry> {
    return this.request<BookkeepingEntry>(
      `/shadow/v1/bookkeeping/entries/${encodeURIComponent(id)}/reverse`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  /**
   * **大脑的「能力目录」** —— 「大脑有哪些档、哪几档可选、候选是谁」。
   *
   * ⚠️ **它不是「默认模型配置」**（2026-11-20 用户裁决）—— 默认模型那份
   * **迁到大脑面**（`/model/defaults`）⇒ ⇒ 这一面只说「有哪些档」⇒ ⇒
   * **两件事分居两面**，客户端读两处，各读各的那一半。
   *
   * ⚠️ 键是**能力词**（llm / asr / tts / rerank / embedding …）⇒ ⇒ 端脑的
   * `Capability` 词表是单一真源 ⇒ ⇒ 界面照它渲染选择器。
   */
  async getCapabilityDefaults(): Promise<CapabilityDefaultsView> {
    // ⚠️ **显式类型参数**（`this.request<CapabilityDefaultsView>(…)`）——
    // ⇒ ⇒ 契约清单的抓取脚本认的是 `request<T>(` 这个形状 ⇒ ⇒ 写成
    // `this.request(` 就**抓不到** ⇒ ⇒ 这个端点就**不在清单里** ⇒ ⇒
    // 端点漂移（端脑哪天少这条路由）永远抓不到。
    return this.request<CapabilityDefaultsView>(
      '/api/telencephalon/lobes/capability-catalog',
    );
  }

  /**
   * **读大脑面那份默认模型配置** —— 全局分档默认 ＋ 逐叶区自定义。
   *
   * ⚠️ **默认模型的唯一真源在大脑面**（`/model/defaults`）—— 用户原话：
   * 「所有的默认模型都在大脑配置所有的种类」⇒ ⇒ 这一面**替代**端脑面那条
   * capability-defaults（那条已下线）⇒ ⇒ 客户端读它。
   */
  async getBrainModelDefaults(): Promise<BrainModelDefaults> {
    // ⚠️ **显式类型参数** ⇒ ⇒ 才进得了契约清单（端点漂移才抓得到）。
    return this.request<BrainModelDefaults>('/model/defaults');
  }

  /**
   * 写**大脑面那份默认模型配置**（写门 ⇒ 要 admin 钥匙 ⇒ `request()` 递的那把）。
   *
   * ⚠️ **`defaults` 整份替换** —— 下发的是全量 ⇒ ⇒ 两端不会各留一半。
   *
   * ⚠️ **`lobeDefaults` 是可加段**（2026-11-13）：不带 ⇒ 大脑面**不动**
   * 已有的逐叶区表（旧客户端/只要改全局的调用方不该顺手抹掉叶区选择）；
   * 带了 ⇒ 整份替换那张表（空对象 = 清空 ⇒ 全部叶区回到跟随全局）。
   */
  async setBrainModelDefaults(
    defaults: Record<string, string>,
    lobeDefaults?: Record<string, Record<string, string>>,
    // ⚠️ **音色三态**（2026-11-21）—— 包装对象把三件事分开：
    // 参数缺席（undefined）⇒ 键不带（不动）；`{value: null}` ⇒ 键出现
    // 且为 null（清空，回落族默认）；`{value: 'x'}` ⇒ 替换成那一枚。
    // 与大脑面 `Option<Option<String>>`（配 deserialize_with）逐字同形。
    ttsVoice?: { value: string | null },
  ): Promise<BrainModelDefaults> {
    // ⚠️ 同上：**显式类型参数** ⇒ ⇒ 才进得了契约清单。
    //
    // ⚠️⚠️ **线形 = 平铺两格**（2026-11-20 真撞）—— `defaults` 与
    // `lobe_defaults` 各是**一张表**（不再包一层）⇒ ⇒ 与大脑面那份同形。
    //
    // ⚠️ **三态** —— `lobeDefaults` 不传 ⇒ **键不带**（缺席＝不动）；
    // 显式空对象 ⇒ 键**出现**（＝清空）⇒ ⇒ 两者必须**长得不一样**。
    return this.request<BrainModelDefaults>('/model/defaults', {
      method: 'PUT',
      body: JSON.stringify({
        defaults,
        ...(lobeDefaults !== undefined ? { lobe_defaults: lobeDefaults } : {}),
        ...(ttsVoice !== undefined ? { tts_voice: ttsVoice.value } : {}),
      }),
    });
  }

  /**
   * 写**分档默认模型** —— **转发大脑面**。
   *
   * ⚠️⚠️ **它现在打的是大脑面那条路由**（2026-11-20）—— 端脑面那份
   * capability-defaults **下线**了（「所有的默认模型都在大脑配置所有的种类」
   * —— 用户裁决）⇒ ⇒ 端脑那份存储的身份变成「**继承来的值**」⇒ ⇒
   * 客户端**只**写大脑面 ⇒ ⇒ 大脑面写完**继承**给端脑 ⇒ ⇒ 端脑读到的
   * 就是那份。
   *
   * ⚠️ **为什么保留这个方法名** —— 调用方（模型页）认的是「设置分档默认」
   * 这个**动作**⇒ ⇒ 动作没变，只是**落点**从端脑挪到了大脑面。
   */
  async setCapabilityDefaults(
    defaults: Record<string, string>,
    lobeDefaults?: Record<string, Record<string, string>>,
  ): Promise<BrainModelDefaults> {
    return this.setBrainModelDefaults(defaults, lobeDefaults);
  }

  /**
   * **llm 路由的真消费面**（`POST /api/telencephalon/lobes/models`）——
   * 把云供应商模型**注册成 neuron 的远端 llm 引擎**＋设**全局默认**；
   * per-lobe 覆盖整份替换（不在表里＝跟随全局）。
   *
   * ⚠️ **key 不出大脑**：请求体只递供应商 `id`（端脑按 id 从自己的供应商
   * 目录解析 key —— 与移动端 `buildModelRoutingPayload` 同一约定）。
   * ⚠️ **`default_model` 三态**：字段不出现＝不动；`null`＝回落本地；
   * 串＝该模型。`lobe_models` 只装显式覆盖（「跟随全局」不进表）。
   * ⚠️ 显式类型参数 ⇒ 进契约清单（端点漂移才抓得到）。
   */
  async setLobeModels(req: LobeModelsPush): Promise<LobeModelsView> {
    return this.request<LobeModelsView>('/api/telencephalon/lobes/models', {
      method: 'POST',
      body: JSON.stringify({
        providers: req.providers,
        ...(req.default_model !== undefined
          ? { default_model: req.default_model }
          : {}),
        ...(req.lobe_models ? { lobe_models: req.lobe_models } : {}),
      }),
    });
  }

  /**
   * **模型能力的人工覆盖**（`model_id` → 端脑词表里的词）—— 用户最终
   * 裁决，压过上游标注与自动判定。
   *
   * ⚠️ 按 `model_id` **全局**：同一模型在多家供应商下改一次全生效（能力
   * 是**模型**的属性，不是供应商的）。
   * ⚠️ 与 `fetch-models` 分开存（那个整份替换 `provider.models` ⇒ ⇒ 写进
   * 模型的标注必被冲掉）。
   */
  async listCapabilityOverrides(): Promise<CapabilityOverridesView> {
    return this.request<CapabilityOverridesView>(
      '/models/capability-overrides',
    );
  }

  /**
   * 写人工覆盖（**增量合并**：只动 `patch` 里出现的 `model_id`）。
   *
   * `null` = **删掉这条覆盖**（回到自动判定）。
   * ⚠️ 写门是 admin（改了会影响分档与叶区匹配）。
   */
  async putCapabilityOverrides(
    patch: Record<string, string | null>,
  ): Promise<CapabilityOverridesView> {
    return this.request<CapabilityOverridesView>(
      '/models/capability-overrides',
      {
        method: 'PUT',
        body: JSON.stringify({ overrides: patch }),
      },
    );
  }

  /**
   * **模型路由全貌**（只读）—— 叶区 × 类型的矩阵要合并写回，就必须先读到
   * **当前那份覆盖表**（不是生效值：生效值回填会把「跟随全局」钉死）。
   *
   * ⚠️ 路径是 `lobes/routing`（只读），与写面 `lobes/models`（POST）分开。
   * ⚠️ 显式类型参数 ⇒ 进契约清单。
   */
  async getLobeRouting(): Promise<LobeRoutingView> {
    return this.request<LobeRoutingView>('/api/telencephalon/lobes/routing');
  }

  /** **原生叶区清单**（名字 ＋ 描述）—— 端脑注册了哪些就显示哪些。 */
  async getLobeManifests(): Promise<LobeManifestSummary[]> {
    const body = await this.request<{ lobes?: LobeManifestSummary[] }>(
      '/api/telencephalon/lobes/manifest',
    );
    return body.lobes ?? [];
  }

  /**
   * **叶区模型槽位表**（逐叶区：这一叶区需要哪几档）。
   *
   * ⚠️ **叶区列表的真源是这张表**，不是注册叶区清单 —— 海马体**不是**
   * 注册叶区（没有 native lobe 实现），它的「向量 / 重排」两档却全靠这张
   * 表被界面看见（2026-11-21；端脑 2026-11-20 就加了行，两端页面当时
   * 都按注册叶区遍历 ⇒ 那张卡根本没渲染 ⇒ 用户原话「rerank embedding
   * 等等都无法被选择」）。
   *
   * ⚠️ **2026-12-10「槽位表迁移到大脑中」** —— 这条端点原先在端脑面
   * （`/api/telencephalon/lobes/model-slots`）⇒ ⇒ 端脑面那条**下线**了
   * ⇒ ⇒ 读到它是 **404** ⇒ ⇒ 客户端只读大脑面这一条。
   */
  async getLobeModelSlots(): Promise<LobeModelSlotSpec[]> {
    const body = await this.request<{ lobes?: LobeModelSlotSpec[] }>(
      '/model/slots',
    );
    return body.lobes ?? [];
  }

  // Task methods
  async getTasks(): Promise<any[]> {
    return this.request<any[]>('/api/telencephalon/tasks');
  }

  /**
   * 新建一条端脑任务。
   *
   * ⚠️ **线上形状是蛇形**（端脑 `CreateTaskRequest` 收 `due_time`）⇒ ⇒
   * 以前这里把入参**整个**发出去 ⇒ ⇒ serde **静默丢掉** `dueTime` 那个键
   * ⇒ ⇒ 建出来的任务**永远没有截止时间**（移动端发的是 `due_time` ✔）。
   * ⇒ ⇒ 这一刀按**线上形状显式拼**请求体（不照抄入参）。
   */
  async createTask(task: {
    title: string;
    description?: string;
    dueTime?: string;
    priority?: string;
    tags?: string[];
  }): Promise<any> {
    const body: Record<string, unknown> = { title: task.title };
    if (task.description !== undefined) body.description = task.description;
    if (task.dueTime) body.due_time = task.dueTime;
    if (task.priority) body.priority = task.priority;
    if (task.tags) body.tags = task.tags;
    return this.request<any>('/api/telencephalon/tasks', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /**
   * 确认（或拒绝）一条端脑任务。
   *
   * ⚠️ **请求体里带上 `task_id`**（对齐移动端）—— 端脑**两样都收**：
   * **路径里那个才是规范来源**（处理器会用它覆盖请求体那个）⇒ ⇒ 不带也认
   * （端脑侧那条 `#[serde(default)]` 就是为这件事加的）。
   */
  async confirmTask(taskId: string, confirmed: boolean, modifications?: any): Promise<any> {
    return this.request<any>(`/api/telencephalon/tasks/${taskId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ task_id: taskId, confirmed, modifications }),
    });
  }

  /**
   * **改**一条端脑任务（标题／状态／优先级／截止时间）。
   *
   * ⚠️ **只改给了的字段**（没给的字段服务端不动）⇒ ⇒ 与移动端同一语义。
   * ⚠️ **线上形状是蛇形**：入参用 `dueTime`（客户端口径），
   * **发出去**是 `due_time`（端脑 `TaskUpdateBody` 认的那个）。
   */
  async updateTask(
    taskId: string,
    fields: {
      title?: string;
      status?: string;
      priority?: string;
      dueTime?: string;
    },
  ): Promise<any> {
    const body: Record<string, string> = {};
    if (fields.title) body.title = fields.title;
    if (fields.status) body.status = fields.status;
    if (fields.priority) body.priority = fields.priority;
    if (fields.dueTime) body.due_time = fields.dueTime;
    return this.request<any>(
      `/api/telencephalon/tasks/${encodeURIComponent(taskId)}/update`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  /** 删掉一条端脑任务（端脑回 **204**）。 */
  async deleteTask(taskId: string): Promise<void> {
    await this.request<void>(
      `/api/telencephalon/tasks/${encodeURIComponent(taskId)}`,
      { method: 'DELETE' },
    );
  }

  /**
   * 未确认的提醒 —— 端脑的**通知收件箱**（客户端轮询的就是它）。
   *
   * ⚠️ **读门**（影子锁 ∪ admin token）—— `request()` 已经把两把都带上。
   */
  async listNotifications(): Promise<ReminderNotification[]> {
    return this.request<ReminderNotification[]>('/api/telencephalon/notifications');
  }

  /**
   * 确认提醒（= 「已经送到用户眼前了」）。
   *
   * ⚠️ **写门**（admin token）⇒ ⇒ 影子锁开不了它 ⇒ ⇒ 别人不能替你的
   * 客户端把提醒标记成已送达。
   */
  async ackNotifications(ids: string[]): Promise<void> {
    await this.request('/api/telencephalon/notifications/ack', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  }

  // Video source methods (Spec #1)
  async listVideoSources(): Promise<TelencephalonVideoSourcesSnapshot> {
    return this.request<TelencephalonVideoSourcesSnapshot>('/api/telencephalon/video-sources');
  }

  async putVideoSources(
    snapshot: TelencephalonVideoSourcesSnapshot,
    ifMatch: string,
  ): Promise<string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'If-Match': ifMatch,
    };
    const resp = await fetch(`${this.baseUrl}/api/telencephalon/video-sources`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
        ...(await adminHeaders()),
      },
      body: JSON.stringify(snapshot),
    });
    if (resp.status === 412) {
      throw new Telencephalon412Error('video-sources ETag mismatch');
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`putVideoSources ${resp.status}: ${text || resp.statusText}`);
    }
    return resp.headers.get('ETag') || '';
  }

  thalamus = {
    listSensors: (): Promise<string[]> =>
      this.request<ThalamusSensorList>('/api/telencephalon/thalamus/preview/sensors').then((r) => r.sensors),
    getStats: (name: string): Promise<ThalamusSensorStats> =>
      this.request<ThalamusSensorStats>(`/api/telencephalon/thalamus/preview/sensors/${encodeURIComponent(name)}/stats`),
    tail: (name: string, limit?: number): Promise<ThalamusSample[]> => {
      const qs = limit ? `?limit=${limit}` : '';
      return this.request<{ samples: ThalamusSample[] }>(
        `/api/telencephalon/thalamus/preview/sensors/${encodeURIComponent(name)}/tail${qs}`
      ).then((r) => r.samples);
    },
    query: (template: string, sensor: string, limit?: number): Promise<ThalamusSample[]> => {
      const body: Record<string, unknown> = { template, sensor };
      if (limit) body.limit = limit;
      return this.request<{ samples?: ThalamusSample[] }>('/api/telencephalon/thalamus/preview/query', {
        method: 'POST',
        body: JSON.stringify(body),
      }).then((r) => r.samples ?? []);
    },
    register: (req: { name: string; kind?: string; capacity?: number }): Promise<{ name: string }> =>
      this.request<{ name: string }>('/api/telencephalon/thalamus/manage/sensors', {
        method: 'POST',
        body: JSON.stringify(req),
      }),
    deregister: (name: string): Promise<void> =>
      this.request<void>(`/api/telencephalon/thalamus/manage/sensors/${encodeURIComponent(name)}`, {
        method: 'DELETE',
      }),
    updateConfig: (name: string, cfg: { capacity: number }): Promise<void> =>
      this.request<void>(`/api/telencephalon/thalamus/manage/sensors/${encodeURIComponent(name)}/config`, {
        method: 'PUT',
        body: JSON.stringify(cfg),
      }),
  };

  hippocampus = {
    stats: (): Promise<HippocampusStats> =>
      this.request<HippocampusStats>('/api/telencephalon/hippocampus/preview/stats'),
    recent: (opts: { layer?: string; dimension?: string; limit?: number } = {}): Promise<HippocampusRecent> => {
      const params = new URLSearchParams();
      if (opts.layer) params.set('layer', opts.layer);
      if (opts.dimension) params.set('dimension', opts.dimension);
      if (opts.limit) params.set('limit', String(opts.limit));
      const qs = params.toString();
      return this.request<HippocampusRecent>(`/api/telencephalon/hippocampus/preview/recent${qs ? `?${qs}` : ''}`);
    },
    consolidator: (): Promise<ConsolidatorState> =>
      this.request<ConsolidatorState>('/api/telencephalon/hippocampus/preview/consolidator'),
    graphNode: (nodeId: string): Promise<GraphNode> =>
      this.request<GraphNode>(`/api/telencephalon/hippocampus/preview/graph/${encodeURIComponent(nodeId)}`),

    /**
     * **存储落点的默认地址**（2026-11-13）—— 设置页要显示「留空会落到哪」。
     *
     * ⚠️ 由**大脑**回答（宿主目录 ＋ 平台默认算出来的事实）⇒ ⇒ 客户端自己
     * 拼一个默认位置，界面显示的地方与真正落盘的地方可能不是同一个。
     */
    storageDefaults: (): Promise<StorageDefaultsView> =>
      this.request<StorageDefaultsView>(
        '/api/telencephalon/hippocampus/preview/storage-defaults',
      ),
  };

  neuron = {
    models: (): Promise<NeuronModelSummary[]> =>
      this.request<NeuronModelsResponse>('/api/telencephalon/neuron/preview/models').then((r) => r.models),
    stats: (): Promise<NeuronStats> =>
      this.request<NeuronStats>('/api/telencephalon/neuron/preview/stats'),

    /**
     * **配置中心**（`/api/telencephalon/config/*`）—— 记忆存储的落点就写在这里。
     *
     * ⚠️ 读不到控制面是 **503**（`config_centre_unavailable`），不是 404、
     * 也不是「空列表」⇒ ⇒ 界面必须把「读不到」与「没配过」分开说。
     * ⚠️ **显式泛型**（`request<…>`）⇒ 才进得了契约清单。
     */
    configSection: (section: string): Promise<ConfigSectionView> =>
      this.request<ConfigSectionView>(
        `/api/telencephalon/config/${encodeURIComponent(section)}`,
      ),

    /** 写一条（`secret: true` ⇒ 服务端密封入库、读回掩码）。 */
    putConfig: (
      section: string,
      key: string,
      value: unknown,
      opts?: { secret?: boolean },
    ): Promise<ConfigWriteResult> =>
      this.request<ConfigWriteResult>(
        `/api/telencephalon/config/${encodeURIComponent(section)}/${encodeURIComponent(key)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ value, secret: opts?.secret ?? false }),
        },
      ),

    /**
     * **完全重置所有记忆**（`POST /api/telencephalon/hippocampus/admin/memory/reset`）。
     *
     * ⚠️ **写门（admin token）** —— 这一格会删数据 ⇒ ⇒ 不在读门后面
     * （判据源 `telencephalon/src/api/door_policy.txt`）。
     * ⚠️ **口令逐字** —— 端脑那边只认「完全重置」／「RESET ALL」⇒ ⇒
     *   客户端**不许**自己兜底塞一个 ⇒ ⇒ 界面上没打对 ⇒ ⇒ 就是打不出去。
     */
    resetAllMemories: async (confirm: string): Promise<MemoryResetOutcome> => {
      const headers = await adminHeaders();
      return this.request<MemoryResetOutcome>(
        '/api/telencephalon/hippocampus/admin/memory/reset',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ confirm }),
        },
      );
    },

    /**
     * **清空声纹库**（`POST /hippocampus/api/graph/visual/voiceprints/wipe`，
     * 写门 admin）—— 2026-12-05 用户逐字：声纹库也要支持清理。
     * ⚠️ **口令逐字** —— 海马体只认「完全删除」／「DELETE ALL」。
     */
    wipeVoiceprints: async (
      tenantId: string,
      confirm: string
    ): Promise<WipeOutcome> => {
      const headers = await adminHeaders();
      return this.request<WipeOutcome>(
        '/hippocampus/api/graph/visual/voiceprints/wipe',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ tenantId, confirm }),
        },
      );
    },

    /** **清空人脸库**（脸 ＋ person 关联两半一起清）。 */
    wipeFaces: async (
      tenantId: string,
      confirm: string
    ): Promise<WipeOutcome> => {
      const headers = await adminHeaders();
      return this.request<WipeOutcome>('/hippocampus/api/graph/visual/faces/wipe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ tenantId, confirm }),
      });
    },

    /** **清空文件索引**（只清资料库的索引；用户的原文件不归这张面管）。 */
    wipeDocuments: async (
      tenantId: string,
      confirm: string
    ): Promise<WipeOutcome> => {
      const headers = await adminHeaders();
      return this.request<WipeOutcome>('/hippocampus/api/documents/wipe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ tenantId, confirm }),
      });
    },

    /** 删一条（切后端后清掉不再适用的键）。 */
    deleteConfig: (section: string, key: string): Promise<{ removed: boolean }> =>
      this.request<{ removed: boolean }>(
        `/api/telencephalon/config/${encodeURIComponent(section)}/${encodeURIComponent(key)}`,
        { method: 'DELETE' },
      ),

    /**
     * **记忆存储换根**（`/api/telencephalon/hippocampus/storage-migration`）。
     *
     * ⚠️ 为什么不在 `configSection` 里直接写 `storage_uri`：换根＝**搬数据**
     * ＋**改配置**＋**重启** 三件事，顺序错了会丢数据（先切配置再搬 ⇒ 崩了
     * 就指向一个空库）⇒ ⇒ 由大脑做，客户端只发起和看进度。
     *
     * ⚠️ **迁移期 `/hippocampus/*` 与 `/shadow/v1/conversations*` 一律 503**
     * （`storage_migration_in_progress`）⇒ ⇒ 界面必须弹阻塞提示。
     */
    storageMigration: (): Promise<StorageMigrationStatus> =>
      this.request<StorageMigrationStatus>(
        '/api/telencephalon/hippocampus/storage-migration',
      ),

    startStorageMigration: (
      target: StorageMigrationTarget,
    ): Promise<StorageMigrationStartResult> =>
      this.request<StorageMigrationStartResult>(
        '/api/telencephalon/hippocampus/storage-migration',
        { method: 'POST', body: JSON.stringify(target) },
      ),

    cancelStorageMigration: (): Promise<{ cancel_requested: boolean }> =>
      this.request<{ cancel_requested: boolean }>(
        '/api/telencephalon/hippocampus/storage-migration/cancel',
        { method: 'POST' },
      ),

    /**
     * neuron **目录面**（`GET /v1/models`，neuron 路由挂在脑面根上）——
     * **全量**（含「目录里有、还没下载」的条目）。
     *
     * ⚠️ 与 `/models/providers` 里内置条目的读视图是**两份形状**：这边带
     * `engine`／`default_repo`（发起下载要用的两样）⇒ 那边没有 ⇒
     * 「下载面」的数据源是**这一份**（与移动端 NeuronDownloadSheet 同源）。
     */
    catalog: (): Promise<NeuronCatalogEntry[]> =>
      this.request<{ data: NeuronCatalogEntry[] }>('/v1/models').then((r) => r.data ?? []),

    /**
     * 发起下载（`POST /v1/models/pull`）—— **异步任务**（202 Accepted ＋
     * job_id）⇒ `request()` 对 2xx 都放行 ⇒ 不用单独写。
     *
     * ⚠️ `reference` 用目录条目的 `default_repo`（`huggingface:owner/repo`）；
     * `id` 用**去掉 engine 前缀**的模型 id（与移动端 `modelId` 同一刀法）。
     */
    pull: (req: { reference: string; engine: string; id: string }): Promise<string> =>
      this.request<{ job_id: string }>('/v1/models/pull', {
        method: 'POST',
        body: JSON.stringify(req),
      }).then((r) => r.job_id),

    /** 下载任务列表（进度轮询用）。 */
    pullJobs: (): Promise<NeuronPullJob[]> =>
      this.request<{ data: NeuronPullJob[] }>('/v1/models/pull').then((r) => r.data ?? []),

    /** 取消一个下载任务（`DELETE /v1/models/pull/{job_id}`）。 */
    pullCancel: (jobId: string): Promise<void> =>
      this.request<void>(
        `/v1/models/pull/${encodeURIComponent(jobId)}`,
        { method: 'DELETE' },
      ),

    /**
     * **注册一枚能力模型**（端脑的注册面
     * `POST /api/telencephalon/neuron/admin/model`）—— **写门** ⇒ ⇒ 带
     * admin 钥匙（`request()` 已经带上了）。
     *
     * ⚠️ **字段名是 camelCase**（端脑的 `ModelRegistration` 是
     * `#[serde(rename_all = "camelCase")]`）⇒ ⇒ snake_case 会被 serde
     * 挡在 **400「missing field modelId」** ⇒ ⇒ **那一格会探不成**
     * （尺子没对着被测物）。
     *
     * ⚠️ **引擎名不许猜**：目录条目自带 `engine_impl`（大脑自报的真
     * AsrImpl 名）⇒ ⇒ 真机读数：`candle`／`whisper` ⇒ ⇒ **200**；
     * `sherpa`／`tract` 那一族在这个 build 里没编进去 ⇒ ⇒ 端脑回
     * **500「Invalid ASR engine: unknown AsrImpl: X」** ⇒ ⇒ **失败要
     * 带出去**（不许换个引擎名糊过去）。
     *
     * ⚠️ 与移动端 `neuronRegisterModel` **逐字同源** ⇒ ⇒ 两端同一份
     * 请求形状。
     */
    registerModel: (req: {
      capability: string;
      modelId: string;
      engine: string;
      pathOrRepo?: string;
    }): Promise<void> =>
      this.request<unknown>('/api/telencephalon/neuron/admin/model', {
        method: 'POST',
        body: JSON.stringify({
          capability: req.capability,
          modelId: req.modelId,
          engine: req.engine,
          ...(req.pathOrRepo ? { pathOrRepo: req.pathOrRepo } : {}),
        }),
      }).then(() => undefined),
  };

  issueSubsystemToken = async (
    scopes: string[],
    ttlSeconds?: number
  ): Promise<SubsystemTokenResponse> => {
    // Telencephalon replaced the legacy subsystem-token sidecar command
    // Tauri command with an HTTP admin endpoint.
    //
    // ⚠️ **这里不再有 `?? 'dev-admin-key'`** —— 那个字面量打进前端产物 ⇒
    // 它从来就不是秘密；而端脑那边曾经有一条「expected 恰好是它 ⇒ **认任何
    // 人**」的后门 ⇒ ⇒ 等于「谁都能进 admin 面」。
    //
    // ⇒ 钥匙由 `request()` 统一带上（它问 sidecar 要：生成 + 持久化的那把）。
    const body: Record<string, unknown> = { scopes };
    if (ttlSeconds !== undefined) body.ttl_seconds = ttlSeconds;
    return this.request<SubsystemTokenResponse>(
      '/api/telencephalon/admin/token',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  };
}

export const telencephalonClient = new TelencephalonClient();