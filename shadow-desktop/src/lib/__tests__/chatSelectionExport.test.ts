/**
 * 多选 → 复制为聊天记录 JSON（v2 信封）—— 判据（§5.6／C5）。
 *
 * ⚠️ **判的是契约**：
 * · schema **沿用** shadow.chat.conversation（**不新增第三个 schema 名**）；
 * · 版本 1 → 2（改了字段才升）；
 * · 字段名与正本**逐字一致**；
 * · reply_to **前端不算**（可为 null，不臆造）；
 * · cited_by **只写真发生过的**（没发生 ⇒ 空数组）；
 * · 同一组 id 两次导出 ⇒ messages 段**逐字节相同**。
 */
import { describe, it, expect } from 'vitest';

import {
  CHAT_EXPORT_SCHEMA,
  CHAT_EXPORT_SCHEMA_VERSION,
  CHAT_EXPORT_SOURCE_DESKTOP,
  buildChatSelectionExport,
  chatSelectionExportToJson,
  sortForExport,
  type ExportableMessage,
} from '../chatSelectionExport';
import { CHAT_DEBUG_CONVERSATION_SCHEMA, CHAT_SELECTION_SCHEMA_VERSION } from '../chatDebugJson';

const msg = (id: string, seq: number | null, createdAt: string, content = '你好'): ExportableMessage => ({
  id,
  session_id: 'sess-1',
  role: 'user',
  content,
  created_at: createdAt,
  speaker: null,
  seq,
  artifact_ids: null,
  artifactIds: [],
  replyTo: null,
  citedBy: [],
  stableIndex: 0,
});

describe('schema —— 沿用，不造第三套（§5.6）', () => {
  it('族名与既有 v1 导出**同一个**', () => {
    expect(CHAT_EXPORT_SCHEMA).toBe(CHAT_DEBUG_CONVERSATION_SCHEMA);
    expect(CHAT_EXPORT_SCHEMA).toBe('shadow.chat.conversation');
  });

  it('版本 1 → 2（唯一真相源在 chatDebugJson.ts）', () => {
    expect(CHAT_EXPORT_SCHEMA_VERSION).toBe(2);
    expect(CHAT_EXPORT_SCHEMA_VERSION).toBe(CHAT_SELECTION_SCHEMA_VERSION);
  });

  it('来源标识两端同形', () => {
    expect(CHAT_EXPORT_SOURCE_DESKTOP).toBe('shadow-desktop');
  });
});

describe('v2 信封 —— 字段齐全（§5.6）', () => {
  const exported = buildChatSelectionExport({
    selected: [msg('m2', 2, '2026-12-28T00:00:02Z'), msg('m1', 1, '2026-12-28T00:00:01Z')],
    allCount: 2,
    sessionId: 'sess-1',
    title: '聊天记录',
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:02Z',
  });

  it('信封那几个键都在', () => {
    expect(exported.schema).toBe('shadow.chat.conversation');
    expect(exported.schema_version).toBe(2);
    expect(exported.source).toBe('shadow-desktop');
    expect(typeof exported.copied_at).toBe('string');
    expect(exported.selection.count).toBe(2);
    expect(exported.selection.message_ids).toEqual(['m1', 'm2']);
    expect(exported.conversation.session_id).toBe('sess-1');
    expect(exported.conversation.selected_count).toBe(2);
    expect(exported.conversation.message_count).toBe(2);
  });

  it('每条消息的字段名与正本逐字一致', () => {
    const m = exported.messages[0];
    expect(Object.keys(m)).toEqual([
      'id',
      'session_id',
      'role',
      'content',
      'created_at',
      'seq',
      'speaker',
      'artifact_ids',
      'reply_to',
      'cited_by',
      'source',
    ]);
    expect(m.source.kind).toBe('conversation');
    expect(m.source.message_id).toBe(m.id);
  });

  it('reply_to 前端不算 ⇒ 原样留空（不臆造）', () => {
    expect(exported.messages[0].reply_to).toBeNull();
  });

  it('cited_by 没发生过 ⇒ 空数组（不编）', () => {
    expect(exported.messages[0].cited_by).toEqual([]);
  });

  it('确实发生过检索 ⇒ 才写进去', () => {
    const withFacts = buildChatSelectionExport({
      selected: [msg('m1', 1, '2026-12-28T00:00:01Z')],
      allCount: 1,
      citedBy: [
        {
          messageId: 'm1',
          facts: [{ question: '我们昨天聊了什么', outcome: 'hits', at: '2026-12-28T01:00:00Z' }],
        },
      ],
    });
    expect(withFacts.messages[0].cited_by).toHaveLength(1);
    expect(withFacts.messages[0].cited_by[0].question).toBe('我们昨天聊了什么');
  });
});

describe('排序与可复现（§14.7／§14.8）', () => {
  it('按 seq 升序', () => {
    const ordered = sortForExport([
      msg('m3', 3, '2026-12-28T00:00:03Z'),
      msg('m1', 1, '2026-12-28T00:00:01Z'),
      msg('m2', 2, '2026-12-28T00:00:02Z'),
    ]);
    expect(ordered.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
  });

  it('没有 seq ⇒ 时间升序、同时间按稳定序', () => {
    const a = { ...msg('m2', null, '2026-12-28T00:00:01Z'), stableIndex: 2 };
    const b = { ...msg('m1', null, '2026-12-28T00:00:01Z'), stableIndex: 1 };
    const c = { ...msg('m0', null, '2026-12-28T00:00:00Z'), stableIndex: 0 };
    expect(sortForExport([a, b, c]).map((m) => m.id)).toEqual(['m0', 'm1', 'm2']);
  });

  it('同一组 id 两次导出 ⇒ messages 段**逐字节相同**', () => {
    const picked = [msg('m1', 1, '2026-12-28T00:00:01Z'), msg('m2', 2, '2026-12-28T00:00:02Z')];
    const one = buildChatSelectionExport({
      selected: picked,
      allCount: 2,
      copiedAt: new Date('2026-12-28T03:00:00Z'),
    });
    const two = buildChatSelectionExport({
      selected: picked,
      allCount: 2,
      copiedAt: new Date('2026-12-28T09:00:00Z'),
    });
    expect(JSON.stringify(one.messages)).toBe(JSON.stringify(two.messages));
    expect(chatSelectionExportToJson(one)).toContain('"schema_version": 2');
  });
});
