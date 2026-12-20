/**
 * **形象动作的账** —— 「转没转」以后要能核读。
 *
 * ## 这一族在补什么
 *
 * ⚠️ 2026-12-20 那次现场：用户在桌面端发「转个圈我看看」⇒ ⇒ 桌宠**到底转没转**
 *   没人说得清 —— 因为**回执被 `void` 掉了**（`notifyAvatarUserEvent` 的结果
 *   没人接）⇒ ⇒ mirage 侧判出来的「转了没／为什么没转」**一个字都没留下**
 *   ⇒ ⇒ 事发当时那一格**永久不可核读**（失败长得像成功那一族）。
 *
 * ## 这一层只做两件事
 *
 * ❶ 把回执**原样**落成一条账（动作 id／原因码／时间／触发源／是哪个会话哪条消息）。
 * ❷ 让那一格**以后读得到** —— 账跟着会话走 ⇒ ⇒ 与消息落在**同一个文件**里
 *    （桌面端会话历史：`conversation-history.json`）⇒ ⇒ 取证时一处就够。
 *
 * ⚠️ **客户端不许自己判「要不要转」** —— 判定在 mirage 侧（防抖 → 同动作去重
 *   → 冷却，三道闸都在那儿）⇒ ⇒ 这一层**照抄**回执，一个动作 id 都不许自己造
 *   （客户端连「转圈」这个 id 都该不知道）。
 *
 * ⚠️ **不许在界面加提示** —— 形象自己转身是自然交互 ⇒ ⇒ 这一格**只做记录**：
 *   不弹横幅、不加气泡、不改文案。
 */
import { useConversationStore } from '../stores/conversationStore';
import type { AvatarActionRecord, AvatarActionSource } from '../types';
import {
  AVATAR_USER_EVENT_REASONS,
  type AvatarCall,
  type AvatarUserEventOutcome,
} from './mirageAvatar';

/** 账的长度上限 —— 只留最近这些（历史文件不该无限长）。 */
export const AVATAR_ACTION_LEDGER_LIMIT = 100;

/**
 * 回执 ⇒ ⇒ 一条账（**纯函数**）。
 *
 * ⚠️ **照抄，不加工** —— 动作 id 与原因码都**原样**来自 mirage 侧
 * ⇒ ⇒ 客户端不认得哪个 id、也不自己解释哪个码。
 * ⚠️ **调不动也要留痕** —— 报错写进 `error` ⇒ ⇒ 「没转」与「没问成」分得开。
 */
export function buildAvatarActionRecord(
  source: AvatarActionSource,
  outcome: AvatarCall<AvatarUserEventOutcome>,
  options: { at?: string; triggerMessageId?: string | null } = {},
): AvatarActionRecord {
  const at = options.at ?? new Date().toISOString();
  const triggerMessageId = options.triggerMessageId ?? null;
  if (!outcome.ok) {
    return {
      source,
      trigger_message_id: triggerMessageId,
      triggered: false,
      reason: null,
      motion_id: null,
      at,
      error: outcome.reason,
    };
  }
  const value = outcome.value;
  return {
    source,
    trigger_message_id: triggerMessageId,
    triggered: value.triggered === true,
    reason: value.reason ?? null,
    motion_id: value.motionId ?? null,
    at,
  };
}

/**
 * 回执 ⇒ ⇒ **记进这个会话的账**。
 *
 * ⚠️ **记不上也不算失败** —— 动作已经报过了 ⇒ ⇒ 这一格只是留痕
 * ⇒ ⇒ 记不上时**说真话**（console 一行），**不许**反过来把动作弄坏。
 */
export function recordAvatarAction(
  source: AvatarActionSource,
  outcome: AvatarCall<AvatarUserEventOutcome>,
  options: { conversationId?: string | null; triggerMessageId?: string | null } = {},
): AvatarActionRecord {
  const record = buildAvatarActionRecord(source, outcome, {
    triggerMessageId: options.triggerMessageId ?? null,
  });
  appendAvatarAction(record, options.conversationId ?? null);
  return record;
}

/** 账 ⇒ ⇒ **一句话**（为什么转了／为什么没转）。 */
export function describeAvatarAction(record: AvatarActionRecord): string {
  if (record.error) {
    return `形象动作没问成：${record.error}`;
  }
  if (record.triggered) {
    return `形象动了：${record.motion_id ?? '(动作 id 未知)'}（${record.source} @ ${record.at}）`;
  }
  const reason =
    record.reason != null ? AVATAR_USER_EVENT_REASONS[record.reason] : '原因不明';
  return `形象没动：${reason}（${record.source} @ ${record.at}）`;
}

/**
 * 把一条账**追加**到会话上（会话 id 不给 ⇒ ⇒ 落当前会话）。
 *
 * ⚠️ **只留最近的** —— 超过上限就丢最旧的 ⇒ ⇒ 历史文件不会无限长。
 */
function appendAvatarAction(
  record: AvatarActionRecord,
  conversationId: string | null,
): boolean {
  try {
    const store = useConversationStore.getState();
    const id = conversationId ?? store.activeConversationId;
    if (!id) return false;
    const conversation = store.conversations.find((c) => c.id === id);
    if (!conversation) return false;
    const ledger = [...(conversation.avatar_actions ?? []), record];
    store.updateConversation(id, {
      avatar_actions: ledger.slice(-AVATAR_ACTION_LEDGER_LIMIT),
    });
    return true;
  } catch (err) {
    // ⚠️ **说真话** —— 记不上要出声（但**不许**把动作本身弄坏）。
    console.warn('avatar action ledger append failed', err);
    return false;
  }
}
