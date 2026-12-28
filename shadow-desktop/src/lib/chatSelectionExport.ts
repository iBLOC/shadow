/**
 * 多选 → 「复制为聊天记录 JSON」—— **导出器（客户端这一半）**。
 *
 * ## 它与既有 schema 的关系（**不许造第三套并存的真相源**）
 *
 * 既有：\`shadow.chat.conversation\`（v1）—— \`lib/chatDebugJson.ts:22-30\`，
 * 移动端孪生 \`lib/utils/chat_debug_json.dart:34-40\`。
 *
 * 本刀：**沿用同一族 schema，出新版（v2）** ⇒ \`schema\` 名字**不变**，
 * \`schema_version\` **1 → 2**（v2 相对 v1 **改了字段**：时间戳键统一 ＋ 多选语义
 * ⇒ 按既有规矩「改了/删了字段才升」）。
 *
 * **迁移说明（写进本文件，也写进规格 §5.6）**：
 * · v1 桌面用 \`messages[].timestamp\`、移动用 \`messages[].created_at\` —— 两端本来
 *   就不一致 ⇒ v2 **统一为 \`created_at\`**（RFC3339 UTC，与正本同名，§13.2）；
 * · v2 新增 \`selection\`、\`conversation.selected_count\`，每条消息新增
 *   \`id\`／\`session_id\`／\`seq\`／\`speaker\`／\`artifact_ids\`／\`reply_to\`／
 *   \`source\`／\`cited_by\`；
 * · v1 的 \`conversation\` 信封**保留**；
 * · **唯一的破坏点**：依赖 \`timestamp\` 的消费方需改读 \`created_at\`。
 *
 * ## 纪律
 *
 * · **字段名与正本逐字一致**（§14.7：客户端不许自己拼平行字段）；
 * · \`reply_to\` **由服务端导出器算**（§13.2 缺口③）⇒ ⇒ 本刀**不自己算**
 *   ⇒ 该字段**可为 null**，**不臆造**；
 * · \`cited_by\` **只写客户端确实收到过的检索事实** ⇒ 没发生过 ⇒ **空数组**；
 * · **排序**：\`seq\` 升序（§14.7）；无 \`seq\` ⇒ 时间升序、同时间按**稳定序**
 *   ⇒ ⇒ **同一组 id 两次导出逐字节相同**（§14.8 判据⑫）。
 */

import type { CanonicalMessage } from './chatTimeline';
import {
  CHAT_DEBUG_CONVERSATION_SCHEMA,
  CHAT_DEBUG_SOURCE_DESKTOP,
  CHAT_SELECTION_SCHEMA_VERSION,
} from './chatDebugJson';

/**
 * 导出 schema 族名 —— **沿用**，不新增第三个。
 *
 * ⚠️ **唯一真相源在 lib/chatDebugJson.ts**（那一族 schema 的名字与版本都在那里）
 * ⇒ ⇒ 这里只**改名导出**，**不重写一遍字符串** ⇒ ⇒ 不给「同一族 schema」造第二份定义。
 */
export const CHAT_EXPORT_SCHEMA = CHAT_DEBUG_CONVERSATION_SCHEMA;
/** 导出信封版本（v1 → v2：改了字段）。 */
export const CHAT_EXPORT_SCHEMA_VERSION = CHAT_SELECTION_SCHEMA_VERSION;
/** 复制来源（两端同 schema，靠这个字段区分）。 */
export const CHAT_EXPORT_SOURCE_DESKTOP = CHAT_DEBUG_SOURCE_DESKTOP;

/** 一次检索引用的事实（**只写确实发生过的**）。 */
export interface RecallCitationFact {
  /** 用户当时问的那句。 */
  question: string;
  /** 检索结果的三态（§14.4）。 */
  outcome: 'hits' | 'no_history' | 'no_match';
  /** 这次检索发生的时间（RFC3339 UTC）。 */
  at: string;
}

/** 一条被检索引用过的消息。 */
export interface CitedByFact {
  messageId: string;
  facts: RecallCitationFact[];
}

/** 导出用的消息格（正本字段名 ＋ 关联元数据）。 */
export interface ExportableMessage extends CanonicalMessage {
  /** 图片引用（正本 \`artifact_ids\`）。 */
  artifactIds: string[];
  /** 回复目标（**服务端导出器算**；前端不算 ⇒ 可为 null）。 */
  replyTo: string | null;
  /** 被检索引用的事实（空数组 ＝ 没发生过）。 */
  citedBy: RecallCitationFact[];
  /** 稳定序（**同时间**时用它定序 ⇒ ⇒ 导出可复现）。 */
  stableIndex: number;
}

/** 导出的信封（v2）。 */
export interface ChatSelectionExport {
  schema: string;
  schema_version: number;
  source: string;
  copied_at: string;
  selection: {
    mode: 'selected' | 'all';
    message_ids: string[];
    count: number;
  };
  conversation: {
    session_id: string | null;
    agent: string | null;
    title: string | null;
    message_count: number;
    selected_count: number;
    created_at: string | null;
    updated_at: string | null;
  };
  messages: Array<{
    id: string;
    session_id: string;
    role: string;
    content: string;
    created_at: string;
    seq: number | null;
    speaker: string | null;
    artifact_ids: string[];
    reply_to: string | null;
    cited_by: RecallCitationFact[];
    source: { kind: string; session_id: string; message_id: string };
  }>;
}

/** 正本时间（RFC3339 UTC）—— 缺 created_at 时给个**空的**而不是假时间。 */
function isoOrNull(value: string | undefined | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * 多选导出的**排序**（§14.7：按 \`seq\` 升序）。
 *
 * ⚠️ 无 \`seq\` 时按**时间**升序；同时间按**稳定序**（界面顺序）⇒ ⇒
 * **同一组 id 两次导出逐字节相同**。
 */
export function sortForExport(messages: readonly ExportableMessage[]): ExportableMessage[] {
  return [...messages].sort((a, b) => {
    const sa = typeof a.seq === 'number' ? a.seq : null;
    const sb = typeof b.seq === 'number' ? b.seq : null;
    if (sa !== null && sb !== null && sa !== sb) return sa - sb;
    const ta = Date.parse(a.created_at);
    const tb = Date.parse(b.created_at);
    const va = Number.isNaN(ta) ? 0 : ta;
    const vb = Number.isNaN(tb) ? 0 : tb;
    if (va !== vb) return va - vb;
    return a.stableIndex - b.stableIndex;
  });
}

/**
 * 造一份 v2 导出（**对象**，不是拼起来的字符串 ⇒ ⇒ 能被别的工具直接消费）。
 *
 * @param selected 被勾选的消息（**全选**时传全部）
 * @param allCount  这一段一共多少条（\`message_count\`）
 */
export function buildChatSelectionExport({
  selected,
  allCount,
  sessionId = null,
  agent = null,
  title = null,
  createdAt = null,
  updatedAt = null,
  citedBy = [],
  copiedAt = new Date(),
  mode = 'selected',
}: {
  selected: readonly ExportableMessage[];
  allCount: number;
  sessionId?: string | null;
  agent?: string | null;
  title?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  citedBy?: readonly CitedByFact[];
  copiedAt?: Date;
  mode?: 'selected' | 'all';
}): ChatSelectionExport {
  const factsById = new Map<string, RecallCitationFact[]>();
  for (const fact of citedBy) {
    const list = factsById.get(fact.messageId) ?? [];
    list.push(...fact.facts);
    factsById.set(fact.messageId, list);
  }
  const ordered = sortForExport(selected);
  return {
    schema: CHAT_EXPORT_SCHEMA,
    schema_version: CHAT_EXPORT_SCHEMA_VERSION,
    source: CHAT_EXPORT_SOURCE_DESKTOP,
    copied_at: copiedAt.toISOString(),
    selection: {
      mode,
      message_ids: ordered.map((m) => m.id),
      count: ordered.length,
    },
    conversation: {
      session_id: sessionId,
      agent,
      title,
      message_count: allCount,
      selected_count: ordered.length,
      created_at: isoOrNull(createdAt),
      updated_at: isoOrNull(updatedAt),
    },
    messages: ordered.map((m) => ({
      id: m.id,
      session_id: m.session_id,
      role: m.role,
      content: m.content,
      created_at: isoOrNull(m.created_at) ?? m.created_at,
      seq: typeof m.seq === 'number' ? m.seq : null,
      speaker: m.speaker ?? null,
      artifact_ids: m.artifactIds ?? [],
      // ⚠️ **前端不算 reply_to**（§13.2 缺口③）⇒ 原样带出（可为 null）。
      reply_to: m.replyTo ?? null,
      cited_by: factsById.get(m.id) ?? [],
      source: {
        kind: 'conversation',
        session_id: m.session_id,
        message_id: m.id,
      },
    })),
  };
}

/** 导出 → JSON 文本（**给人贴回去**的那一份）。 */
export function chatSelectionExportToJson(exported: ChatSelectionExport): string {
  return JSON.stringify(exported, null, 2);
}
