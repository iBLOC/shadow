/**
 * 「主动消息」的**投递面** —— 客户端只负责「送到用户眼前」。
 *
 * ## ⚠️ 客户端**不判**该不该说
 *
 * 「值不值得打扰用户」是**前额叶评估器**的活（`src/proactive/evaluator.rs`
 * 那一族）⇒ ⇒ 客户端**不许**出现置信度、冷却、时段那类判定
 * ⇒ ⇒ **一条到了客户端的通知 ⇒ ⇒ 前额叶已经判过「值得说」**。
 *
 * ## 两条投递路 —— **两件都要**（2026-12-23 用户逐字拍板）
 *
 * - **会话内消息**（用户正看着界面时 ⇒ ⇒ 它落在对话流里）；
 * - **系统通知**（窗口藏着时 ⇒ ⇒ 它是唯一能穿透桌面的出口）。
 *
 * ⚠️ **这里原来是「二选一」**（按窗口可见性挑一条：可见 ⇒ 会话内消息／
 * 藏着 ⇒ 系统通知）⇒ ⇒ 用户 2026-12-23 13:4x 逐字拍板「**两件都要**」
 * ⇒ ⇒ **两条都发**（窗口正看着时**也**弹系统通知）。
 * ⇒ ⇒ **可见性不再参与路由**（`notify.ts` 那一把尺仍在 ⇒ ⇒ 但它只服务
 * 「窗口藏着才发通知」那一族通知 ⇒ ⇒ 本文件**不再问**它）。
 *
 * ## ⚠️ 一条送不出去**不许**连累另一条
 *
 * 两条路**各自**兜住自己的异常 ⇒ ⇒ 会话内那一条抛了 ⇒ ⇒ 系统通知**照样**
 * 发；反之亦然 ⇒ ⇒ **用户至少还有一个出口**。
 *
 * ## ⚠️ ack 口径 —— **两条都失败**才算「没送到用户眼前」
 *
 * - **两条都失败** ⇒ ⇒ 返回 `false` ⇒ ⇒ 收件箱那条**不 ack**
 *   ⇒ ⇒ 下一轮轮询还会拿到它 ⇒ ⇒ 「用户没看见的消息」**不会**静默消失
 *   （失败长得像成功那一族）。
 * - **只有一条成功** ⇒ ⇒ 返回 `true` ⇒ ⇒ **照既有语义 ack**
 *   （用户至少在一个出口看到了它 ⇒ ⇒ 不重复投）。
 *
 * ⚠️ **这一格是用户 2026-12-23 13:4x 那一刀的口径**（不是「更严」也不是
 * 「更松」）⇒ ⇒ 一条成功的**半投递**也 ack ⇒ ⇒ 那一半失败**不会**在下一轮
 * 重投 ⇒ ⇒ 所以**半投递要看得见**（⇒ ⇒ `onChannelFailure` 那一格把它说出去）。
 */

import { useConversationStore } from '../stores/conversationStore';

/** 大脑那面「主动消息」的类型字面量（与脑仓 `NotificationType::Proactive` 对齐）。 */
export const PROACTIVE_NOTIFICATION_TYPE = 'Proactive';

/** 一条通知的最小形状（**不与某个 client 类绑死** ⇒ 好测）。 */
export interface ProactiveNotification {
  id?: string;
  notification_type?: string;
  task_title?: string;
  message?: string;
}

/** 投递面有**几条路**（每一路独立兜错 ⇒ ⇒ 一条炸了不连累另一条）。 */
export type ProactiveChannel = 'conversation' | 'system';

/** 这一条是不是「主动消息」。 */
export function isProactiveNotification(n: { notification_type?: string } | null | undefined): boolean {
  return n?.notification_type === PROACTIVE_NOTIFICATION_TYPE;
}

/** 投递面要用的那些口（**注入** ⇒ ⇒ 单测不碰 Tauri、不碰 store）。 */
export interface ProactiveDeliveryPorts {
  /** 送进当前会话（**会话内消息**）⇒ ⇒ 返回 `true` ＝ 真送出去了。 */
  appendToConversation(text: string): boolean;
  /** 弹系统通知 ⇒ ⇒ 返回 `true` ＝ 真发出去了。 */
  notify(title: string, body: string): Promise<boolean>;
  /** 系统通知的标题。 */
  notificationTitle: string;
  /**
   * 某一条路送失败了（**可选**）⇒ ⇒ 「失败要说真话」。
   *
   * ⚠️ **为什么要有它** —— 「半投递」（一条成功、一条失败）**照 ack 口径
   * 会 ack** ⇒ ⇒ 那一半失败**不会**在下一轮重投 ⇒ ⇒ 不说出去就**静默丢失**
   * ⇒ ⇒ 这一格把它报到调用方（桌面端接 `console.warn`）。
   */
  onChannelFailure?: (channel: ProactiveChannel, error: unknown) => void;
}

/** 送到用户眼前 —— **只做投递，不做判断**。 */
export async function deliverProactiveNotification(
  n: ProactiveNotification,
  ports: ProactiveDeliveryPorts,
): Promise<boolean> {
  const body = (n.message ?? '').trim() || (n.task_title ?? '').trim();
  // ⚠️ **没有正文 ⇒ 送不出去** ⇒ ⇒ 不 ack（下一轮再来）。
  if (!body) return false;

  // ❶ **会话内消息** —— 先送（用户正看着界面时它是主出口）。
  const conversationOk = await deliverToConversation(body, ports);
  // ❷ **系统通知** —— **一定也送**（窗口藏着时它是唯一能穿透桌面的出口）。
  const systemOk = await deliverToSystemNotification(body, ports);

  // ⚠️ **ack 口径** —— 两条都失败才算「没送到用户眼前」。
  return conversationOk || systemOk;
}

/** ❶ 会话内消息那一条路 —— **它炸了不许连累另一条**。 */
async function deliverToConversation(
  body: string,
  ports: ProactiveDeliveryPorts,
): Promise<boolean> {
  try {
    const ok = ports.appendToConversation(body);
    if (!ok) {
      reportChannelFailure(ports, 'conversation', new Error('会话内消息没有落进去'));
    }
    return ok;
  } catch (e) {
    reportChannelFailure(ports, 'conversation', e);
    return false;
  }
}

/** ❷ 系统通知那一条路 —— **它炸了不许连累另一条**。 */
async function deliverToSystemNotification(
  body: string,
  ports: ProactiveDeliveryPorts,
): Promise<boolean> {
  try {
    const ok = await ports.notify(ports.notificationTitle, body);
    if (!ok) {
      reportChannelFailure(ports, 'system', new Error('系统通知没有发出去'));
    }
    return ok;
  } catch (e) {
    reportChannelFailure(ports, 'system', e);
    return false;
  }
}

/** 报失败 —— **报告本身不许把投递带崩**。 */
function reportChannelFailure(
  ports: ProactiveDeliveryPorts,
  channel: ProactiveChannel,
  error: unknown,
): void {
  try {
    ports.onChannelFailure?.(channel, error);
  } catch {
    /* 报告失败不许连累投递 */
  }
}

/**
 * 把一条主动消息**落进当前会话** —— 返回 `true` ＝ 真落进去了。
 *
 * ⚠️ **没有当前会话就送不出去** ⇒ ⇒ 返回 `false`（不 ack ⇒ 下一轮再来）。
 */
export function appendProactiveToConversation(text: string): boolean {
  const { activeConversationId, conversations, addMessage } = useConversationStore.getState();
  if (!activeConversationId) return false;
  const conversation = conversations.find((c) => c.id === activeConversationId);
  if (!conversation) return false;
  addMessage(activeConversationId, {
    id: `proactive-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role: 'assistant',
    content: text,
    timestamp: new Date(),
  });
  return true;
}
