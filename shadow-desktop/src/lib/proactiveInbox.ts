/**
 * 「主动消息」的**投递面** —— 客户端只负责「送到用户眼前」。
 *
 * ## ⚠️ 客户端**不判**该不该说
 *
 * 「值不值得打扰用户」是**前额叶评估器**的活（`src/proactive/evaluator.rs`
 * 那一族）⇒ ⇒ 客户端**不许**出现置信度、冷却、时段那类判定
 * ⇒ ⇒ **一条到了客户端的通知 ⇒ ⇒ 前额叶已经判过「值得说」**。
 *
 * ## 两条投递路（按窗口可见性）
 *
 * - **窗口可见** ⇒ ⇒ **会话内消息**（用户正看着界面 ⇒ 弹系统通知是打扰）；
 * - **窗口藏着（托盘）** ⇒ ⇒ **系统通知**（那是唯一能穿透桌面的出口）。
 *
 * ## ⚠️ 送不出去就**不确认**
 *
 * 返回 `false` ⇒ ⇒ 收件箱那条**不 ack** ⇒ ⇒ 下一轮轮询还会拿到它
 * ⇒ ⇒ 「用户没看见的消息」**不会**静默消失（失败长得像成功那一族）。
 */

import { useConversationStore } from '../stores/conversationStore';

/** 大脑那面「主动消息」的类型字面量（与端脑 `NotificationType::Proactive` 对齐）。 */
export const PROACTIVE_NOTIFICATION_TYPE = 'Proactive';

/** 一条通知的最小形状（**不与某个 client 类绑死** ⇒ 好测）。 */
export interface ProactiveNotification {
  id?: string;
  notification_type?: string;
  task_title?: string;
  message?: string;
}

/** 这一条是不是「主动消息」。 */
export function isProactiveNotification(n: { notification_type?: string } | null | undefined): boolean {
  return n?.notification_type === PROACTIVE_NOTIFICATION_TYPE;
}

/** 投递面要用的那些口（**注入** ⇒ ⇒ 单测不碰 Tauri、不碰 store）。 */
export interface ProactiveDeliveryPorts {
  /** 窗口可见吗（可见 ⇒ 不弹系统通知）。 */
  isWindowVisible(): Promise<boolean>;
  /** 送进当前会话（**会话内消息**）⇒ ⇒ 返回 `true` ＝ 真送出去了。 */
  appendToConversation(text: string): boolean;
  /** 弹系统通知 ⇒ ⇒ 返回 `true` ＝ 真发出去了。 */
  notify(title: string, body: string): Promise<boolean>;
  /** 系统通知的标题。 */
  notificationTitle: string;
}

/** 送到用户眼前 —— **只做投递，不做判断**。 */
export async function deliverProactiveNotification(
  n: ProactiveNotification,
  ports: ProactiveDeliveryPorts,
): Promise<boolean> {
  const body = (n.message ?? '').trim() || (n.task_title ?? '').trim();
  // ⚠️ **没有正文 ⇒ 送不出去** ⇒ ⇒ 不 ack（下一轮再来）。
  if (!body) return false;

  const visible = await ports.isWindowVisible();
  if (visible) {
    // ⚠️ **会话内消息** —— 用户正看着界面 ⇒ 弹通知是打扰。
    return ports.appendToConversation(body);
  }
  // ⚠️ **窗口藏着** ⇒ ⇒ 系统通知（唯一能穿透桌面的出口）。
  return ports.notify(ports.notificationTitle, body);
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
