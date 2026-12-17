import { AguiDriver } from './driver';
import type { AguiClient } from './client';
import type { AguiToolCall } from './driver';
import type { AguiContentPart, AguiMessage, AguiTool } from './types';
import type { A2uiMessage } from '../a2uiProtocol';
import type { ClientToolOutcome } from './toolOutcomeGate';

/**
 * 一轮对话的**运输层无关**驱动 —— 页面只跟这层说话。
 *
 * ⚠️ **为什么要这一层**：页面那一千行里原本直接读 `encephalonClient.streamMessage`
 * 的事件 ⇒ ⇒ 换协议就得改那一大块 ⇒ ⇒ 而**那一页零判据覆盖** ⇒ ⇒ 换线＝盲改。
 * ⇒ ⇒ 这一层把「一轮里发生了什么」收进**可判据**的地方（文本累积／工具闭环／
 * 失败原话），页面只负责界面。
 */
export interface ConversationTurnSink {
  /** 文本增量（**逐字**）＋ 累积文本（界面自己拼气泡）。 */
  onTextDelta(delta: string, accumulated: string): void;
  /** 大脑点了名 ⇒ ⇒ 界面执行设备工具 ⇒ ⇒ **交回结局**（成功/失败都要交）。 */
  onToolCall(call: AguiToolCall): Promise<ClientToolOutcome>;
  /** 设备工具失败（**已经**交回大脑了，这里只是让界面标出来）。 */
  onToolFailed(call: AguiToolCall, error: string): void;
  /** lobe 那边自己跑的工具结果（走 CUSTOM）。 */
  onToolResult(name: string, result: unknown): void;
  /**
   * **AG-UI 承载的那块 A2UI 面**（官方 `ACTIVITY_SNAPSHOT`）。
   *
   * ⚠️ 可选：没接就不画（但那等于「面静默消失」⇒ ⇒ 界面在说谎）。
   */
  onA2uiSurface?(ops: A2uiMessage[], messageId: string): void;
}

export interface ConversationTurnRequest {
  conversationId: string;
  /** 这一轮的用户内容（文本 ＋ 内联附件）。 */
  content: AguiContentPart[];
  /**
   * **前面几轮**带过的图 ⇒ ⇒ 这一轮要再带一次的那些 part。
   *
   * ⚠️ **为什么**（2026-12-17 这一刀 · 桌面端那一半）：大脑那边的**对话史只有
   * 文字** ⇒ ⇒ 用户上一轮发的那张图**不在下一轮的上下文里** ⇒ ⇒ 模型看不见它
   * ⇒ ⇒ 「图发出去了、对话里却没有」⇒ ⇒ **失败长得像成功**。
   * ⇒ ⇒ 字节在资料库 ⇒ ⇒ 大脑只记引用 ⇒ ⇒ **得由客户端再带一次**。
   */
  carriedMedia?: AguiContentPart[];
  /** 这台设备会干的工具（AG-UI 的扁平形状）。 */
  tools?: AguiTool[];
}

export interface ConversationTurnResult {
  /** 这一轮累积的文本。 */
  text: string;
  /** 第一个增量到达的时刻（null ＝ 这一轮一个字都没有）。 */
  firstDeltaAt: number | null;
  /** 这一轮里被点名执行过的设备工具。 */
  toolCalls: { id: string; name: string; ok: boolean }[];
  /** 这一轮里由 **AG-UI 承载**画出来的面（每条一格）。 */
  surfaces: A2uiMessage[][];
}

/**
 * 跑一轮（AG-UI）。
 *
 * ⚠️ **失败不许长得像成功**：RUN_ERROR ⇒ ⇒ 抛，且**带上大脑的原话**；
 * 流没跑完就断 ⇒ ⇒ 抛（driver 那一层兜着）⇒ ⇒ 界面不会把半截回复当成完成。
 */
export async function runAguiTurn(
  client: AguiClient,
  request: ConversationTurnRequest,
  sink: ConversationTurnSink,
  opts?: { signal?: AbortSignal; maxContinuations?: number },
): Promise<ConversationTurnResult> {
  const toolCalls: { id: string; name: string; ok: boolean }[] = [];
  const surfaces: A2uiMessage[][] = [];
  const driver = new AguiDriver({
    client,
    executeTool: async (call: AguiToolCall): Promise<ClientToolOutcome> => {
      const outcome = await sink.onToolCall(call);
      toolCalls.push({ id: call.toolCallId, name: call.toolCallName, ok: outcome.ok });
      return outcome;
    },
    ...(opts?.maxContinuations != null
      ? { maxContinuations: opts.maxContinuations }
      : {}),
  });
  // ⚠️ **这一轮的内容 ＝ 本轮的 ＋ 前面几轮带过的图**（与移动端逐字同口径）：
  //   大脑的会话史只留文字 ⇒ ⇒ 上一轮那张图不在下一轮的上下文里 ⇒ ⇒ 模型看不见
  //   它 ⇒ ⇒ 「图发出去了、对话里却没有」⇒ ⇒ 失败长得像成功。
  const content: AguiContentPart[] = [
    ...request.content,
    ...(request.carriedMedia ?? []),
  ];
  const messages: AguiMessage[] = [{ role: 'user', content }];
  let text = '';
  let firstDeltaAt: number | null = null;
  for await (const ev of driver.streamTurn(
    request.conversationId,
    // ⚠️ **工具清单要带上** ⇒ ⇒ 模型才知道这台设备会什么（少了它 ⇒ 设备工具静默失灵）。
    { messages, ...(request.tools ? { tools: request.tools } : {}) },
    opts?.signal,
  )) {
    switch (ev.kind) {
      case 'text':
        text += ev.delta;
        if (firstDeltaAt === null) firstDeltaAt = Date.now();
        sink.onTextDelta(ev.delta, text);
        break;
      case 'tool_failed':
        sink.onToolFailed(ev.call, ev.error);
        break;
      case 'tool_result':
        sink.onToolResult(ev.name, ev.result);
        break;
      case 'a2ui_surface':
        // ⚠️ **面随这一轮的话走** —— 落在对话流里，不是另开一块面板。
        surfaces.push(ev.ops);
        sink.onA2uiSurface?.(ev.ops, ev.messageId);
        break;
      default:
        break;
    }
  }
  return { text, firstDeltaAt, toolCalls, surfaces };
}
