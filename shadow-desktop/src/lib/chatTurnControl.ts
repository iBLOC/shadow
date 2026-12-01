/**
 * 「一轮对话的控制面」—— **等待回复期间**用户能做的事，全在这一份里。
 *
 * ## 它解决什么
 *
 * 端上原本只有两个状态：「空闲」与「在飞」⇒ ⇒ 在飞的时候：
 *
 * · 移动端长按消息的「撤销」**第一行就是 `if (state.isLoading) return;`**
 *   ⇒ ⇒ 点了**什么都不会发生**（写死的空操作）；
 * · 两端**都没有**可中止那一轮的按钮 ⇒ ⇒ 想停只能杀进程；
 * · 两端**都不能**在等待期发下一条（桌面端那条 Enter 键的路还**绕过了**
 *   被禁用的发送钮 ⇒ ⇒ 真会并发发两条 ⇒ ⇒ `isLoading` 那个单一 boolean
 *   被第二条提前熄灭 ⇒ ⇒ 「正在回复」的指示灯说假话）。
 *
 * ⇒ ⇒ 这一份把「一轮的生命周期」收成**可判据的纯状态机**：
 * `idle → running → cancelling → idle`，外加一条**有序队列**。
 *
 * ## 两种发送模式（用户可以选）
 *
 * | 模式 | 等待期再发一条 | 语义 |
 * |---|---|---|
 * | `queue`（**默认**） | 进队列，等这一轮跑完自动发 | 不丢消息；误触不会掐掉正在跑的推理 |
 * | `interrupt` | 先取消当前轮，再立刻发这一条 | 插话；被取消的那一轮**仍然进模型上下文**（端脑落了库）⇒ ⇒ 模型接得上上一句 |
 *
 * ⚠️ **默认是 `queue`** —— 安全默认：用户**按了发送就该有反应**，而
 * 「打断」会掐掉正在跑的推理 ⇒ ⇒ 那是**要显式选的**动作。
 *
 * ## 队列里那条「立即发送」＝ 推入打断
 *
 * 队列项带一个「立即发送」⇒ ⇒ 点了就**取消当前轮**并**先发它**
 * ⇒ ⇒ 队列里其余的**保持原顺序**（不因为插队而乱序）。
 *
 * ## 「停止」之后队列怎么办
 *
 * **自动发队首**（用户 2026-11-26 裁定）—— 「停止」＝ 这一轮结束 ⇒ ⇒
 * 轮到队列了 ⇒ ⇒ 队首立刻发。与「排队＝等前一轮结束就发」的定义自洽。
 *
 * ⚠️ **打断是另一条路**：打断＝取消当前轮 ＋ **立刻发那条新的** ⇒ ⇒
 * 队列**不**在这一刻自动发（新的那条优先）⇒ ⇒ 队列等新那条跑完再发。
 *
 * ## 为什么是**纯函数**
 *
 * 桌面端那一页**零判据覆盖**（一千多行，直接读 `telencephalonClient`）⇒ ⇒
 * 逻辑落在这里才能逐条钉住；移动端有一份**逐字同口径**的 Dart 版
 * （`shadow-mobile/lib/chat/chat_turn_control.dart`）⇒ ⇒ 两端判据跑同一条规则。
 */

import type { AguiContentPart } from './agui/types';

/** **用户选的发送模式**。 */
export type ChatSendMode = 'queue' | 'interrupt';

/** **一轮对话走到哪一步了**。 */
export type ChatTurnPhase =
  /** 没有轮次在飞。 */
  | 'idle'
  /** 有一轮在飞（等回复）。 */
  | 'running'
  /** **正在取消**那一轮（等端脑收口并落库）⇒ ⇒ 界面要显示「正在取消…」。 */
  | 'cancelling';

/** **排队中的一条消息**（用户按了发送、但还没发出去的那一句）。 */
export interface QueuedChatMessage {
  /** 这一条自己的 id（界面上标「排队中」与「立即发送」要用）。 */
  id: string;
  /** 用户按发送时打的那句话。 */
  text: string;
  /** 这一轮的内容（文本 ＋ 内联附件）—— 与真正发出去的那份**同形**。 */
  content: AguiContentPart[];
  /**
   * 这一轮用户发的图在资料库里的 artifactId（发送那一刻归档）。
   * 排队那一条带着它 ⇒ ⇒ 被发出来时气泡仍然按引用画、工具仍然拿得到证据。
   */
  artifactIds?: string[];
}

/** **一轮对话的控制面状态**。 */
export interface ChatTurnState {
  /** 用户选的发送模式（默认 `queue`）。 */
  mode: ChatSendMode;
  /** 这一轮走到哪一步了。 */
  phase: ChatTurnPhase;
  /** **排队中**的消息（有序）⇒ ⇒ 队首先发。 */
  queue: QueuedChatMessage[];
  /** 正在跑的那一轮的 id（`null`＝没有轮次在飞）。 */
  activeId: string | null;
}

/** **默认状态**：空闲 ＋ 排队模式 ＋ 队列空。 */
export function initialChatTurnState(): ChatTurnState {
  return { mode: 'queue', phase: 'idle', queue: [], activeId: null };
}

/**
 * 用户按了发送 ⇒ ⇒ **该走哪条路**？
 *
 * - 空闲 ⇒ ⇒ 直接发；
 * - 在飞 ＋ `queue` ⇒ ⇒ **进队列**（界面出现「排队中」）；
 * - 在飞 ＋ `interrupt` ⇒ ⇒ **取消当前轮，然后立刻发这一条**。
 */
export type SendEffect =
  | { kind: 'start'; message: QueuedChatMessage }
  | { kind: 'enqueue' }
  | { kind: 'cancel-then-start'; message: QueuedChatMessage };

export interface SendDecision {
  /** 判定之后的状态。 */
  state: ChatTurnState;
  /** 界面要照着做的动作。 */
  effect: SendEffect;
}

/** 判定「按发送」到底该做什么（**纯函数** ⇒ 可判据）。 */
export function decideSend(
  state: ChatTurnState,
  message: QueuedChatMessage,
): SendDecision {
  if (state.phase === 'idle') {
    return {
      state: { ...state, phase: 'running', activeId: message.id },
      effect: { kind: 'start', message },
    };
  }
  if (state.mode === 'interrupt') {
    // ⚠️ **打断不改队列** ⇒ ⇒ 队列里其余的保持原顺序（不因为插队而乱序）。
    return {
      state: { ...state, phase: 'cancelling' },
      effect: { kind: 'cancel-then-start', message },
    };
  }
  return {
    state: { ...state, queue: [...state.queue, message] },
    effect: { kind: 'enqueue' },
  };
}

/**
 * 队列里那条「立即发送」⇒ ⇒ **推入打断**（取消当前轮 → 先发它）。
 *
 * ⚠️ **队列里其余的保持原顺序** ⇒ ⇒ 插队不许把队列打乱。
 */
export type PromoteEffect =
  | { kind: 'start'; message: QueuedChatMessage }
  | { kind: 'cancel-then-start'; message: QueuedChatMessage }
  /** **队列里没有这一条** ⇒ ⇒ 什么都不做（**不许编一条出来**）。 */
  | { kind: 'not-found' };

export interface PromoteDecision {
  state: ChatTurnState;
  effect: PromoteEffect;
}

/** 判定「立即发送」到底该做什么（**纯函数** ⇒ 可判据）。 */
export function decidePromote(
  state: ChatTurnState,
  queueId: string,
): PromoteDecision {
  const target = state.queue.find((q) => q.id === queueId);
  // ⚠️ **找不到就是找不到** ⇒ ⇒ 不许编一条出来（那会让用户以为在发别的）。
  if (!target) {
    return { state, effect: { kind: 'not-found' } };
  }
  const rest = state.queue.filter((q) => q.id !== queueId);
  if (state.phase === 'idle') {
    return {
      state: { ...state, phase: 'running', activeId: target.id, queue: rest },
      effect: { kind: 'start', message: target },
    };
  }
  return {
    state: { ...state, phase: 'cancelling', queue: rest },
    effect: { kind: 'cancel-then-start', message: target },
  };
}

/**
 * 队列里那条「移除」⇒ ⇒ 从队列里删掉。
 *
 * ⚠️ **不碰正在跑的那一轮** ⇒ ⇒ 「移除」只管队列。
 */
export function removeQueued(state: ChatTurnState, queueId: string): ChatTurnState {
  return { ...state, queue: state.queue.filter((q) => q.id !== queueId) };
}

/**
 * 用户按了「停止」⇒ ⇒ **进入「正在取消」**（界面显示「正在取消…」）。
 *
 * ⚠️ **为什么要有这一格**：取消要**等端脑收口并落库**（不然「打断」之后
 * 模型看不见上一问）⇒ ⇒ 那几百毫秒里界面必须**有话说** ⇒ ⇒ 否则看起来
 * 像「按了没反应」。
 */
export function beginCancel(state: ChatTurnState): ChatTurnState {
  if (state.phase === 'idle') return state;
  return { ...state, phase: 'cancelling' };
}

/**
 * 这一轮**收口**了（跑完 / 被停止 / 出错）⇒ ⇒ **轮到谁**？
 *
 * ⚠️ **自动发队首**（用户 2026-11-26 裁定）——「停止」＝ 这一轮结束
 * ⇒ ⇒ 轮到队列了 ⇒ ⇒ 队首立刻发。
 */
export interface TurnFinish {
  state: ChatTurnState;
  /** 下一条要发的（队列里轮到的）—— `null`＝没得发了。 */
  next: QueuedChatMessage | null;
}

/** 收口那一轮并算出下一条（**纯函数** ⇒ 可判据）。 */
export function finishTurn(state: ChatTurnState): TurnFinish {
  const next = state.queue.length > 0 ? state.queue[0] : null;
  return {
    state: {
      ...state,
      phase: next ? 'running' : 'idle',
      activeId: next ? next.id : null,
      queue: next ? state.queue.slice(1) : state.queue,
    },
    next,
  };
}

/** 切发送模式。 */
export function setSendMode(state: ChatTurnState, mode: ChatSendMode): ChatTurnState {
  return { ...state, mode };
}

/**
 * **关掉**当前那一轮，**但不自动发队首**。
 *
 * ⚠️ **为什么要有这一格**：**打断**是「取消当前轮 ＋ 立刻发那条新的」⇒ ⇒
 * 这一轮收口时**不该**顺手把队首也发出去 ⇒ ⇒ 否则用户那条新的**排在队首
 * 后面**⇒ ⇒ 「打断」变成了「插队到队尾」⇒ ⇒ 看起来像没生效。
 *
 * ⇒ ⇒ 队列**保持原顺序**（新那条跑完之后，队首再上）。
 */
export function closeTurn(state: ChatTurnState): ChatTurnState {
  return { ...state, phase: 'idle', activeId: null };
}

/** 有没有轮次在飞（**界面判「正在回复」的唯一口径**）。 */
export function isTurnBusy(state: ChatTurnState): boolean {
  return state.phase !== 'idle';
}
