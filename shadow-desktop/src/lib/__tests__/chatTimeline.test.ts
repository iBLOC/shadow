/**
 * 时间线模型 —— 纯逻辑判据（§3.1／§3.3／§3.4／§5.3）。
 *
 * ⚠️ **判的是行为，不是源码形状**：
 * · 读口形状不认识 ⇒ **报错**，不是空列表（§13.6）；
 * · 「已到顶」**只认** has_more（§13.4）；
 * · 正本 ⨯ 本地缓存**不许**变成两份真相源（§3.4）。
 */
import { describe, it, expect } from 'vitest';

import {
  HISTORY_PAGE_LIMIT,
  HistoryShapeError,
  RecallUnavailableError,
  appendHistoryPage,
  hitSnippet,
  initialTimelineView,
  isSameMessage,
  locateByMessageId,
  mergeTimeline,
  needsOlderLoad,
  parseHistoryPage,
  parseRecallResponse,
  timelineEntryCreatedAt,
  timelineEntryId,
  timelineTopLine,
  type CanonicalMessage,
  type LocalMessageLike,
} from '../chatTimeline';

const canonical = (id: string, createdAt: string, content = 'hi'): CanonicalMessage => ({
  id,
  session_id: 'sess-1',
  role: 'user',
  content,
  created_at: createdAt,
  speaker: null,
  seq: null,
  artifact_ids: null,
});

const local = (id: string, timestamp: string, content = 'hi'): LocalMessageLike => ({
  id,
  role: 'user',
  content,
  timestamp,
});

describe('读口 —— 严格形状校验（§13.3／§13.6）', () => {
  it('合法信封解析出正本页', () => {
    const page = parseHistoryPage({
      items: [canonical('m1', '2026-12-28T00:00:00Z')],
      next_cursor: 'cur-1',
      prev_cursor: null,
      has_more: true,
      degraded_sources: ['vector'],
    });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].id).toBe('m1');
    expect(page.next_cursor).toBe('cur-1');
    expect(page.has_more).toBe(true);
    expect(page.degraded_sources).toEqual(['vector']);
  });

  it('形状不认识 ⇒ 报错，**不是**空列表', () => {
    expect(() => parseHistoryPage({})).toThrow(HistoryShapeError);
    expect(() => parseHistoryPage([])).toThrow(HistoryShapeError);
    expect(() => parseHistoryPage(null)).toThrow(HistoryShapeError);
  });

  it('一条消息缺 id／角色不认识 ⇒ 报错', () => {
    expect(() => parseHistoryPage({ items: [{ role: 'user', content: 'x', created_at: 'z' }] })).toThrow(
      HistoryShapeError,
    );
    expect(() =>
      parseHistoryPage({ items: [{ id: 'm1', role: 'robot', content: 'x', created_at: 'z' }] }),
    ).toThrow(HistoryShapeError);
  });
});

describe('问句检索 —— 三态严格区分（§14.4）', () => {
  it('hits ＋ 空 hits 是非法格 ⇒ 判红', () => {
    expect(() => parseRecallResponse({ outcome: 'hits', hits: [] })).toThrow(RecallUnavailableError);
  });

  it('no_match ＋ 空 hits 是合法格', () => {
    const res = parseRecallResponse({ outcome: 'no_match', hits: [] });
    expect(res.outcome).toBe('no_match');
    expect(res.hits).toHaveLength(0);
  });

  it('outcome 不认识 ⇒ 判红（不许当「没找到」）', () => {
    expect(() => parseRecallResponse({ outcome: 'maybe', hits: [] })).toThrow(RecallUnavailableError);
  });

  it('命中必须带正本消息 id', () => {
    expect(() => parseRecallResponse({ outcome: 'hits', hits: [{ snippet: 'x' }] })).toThrow(
      RecallUnavailableError,
    );
  });
});

describe('翻页 —— 页边界只认服务端（§13.4）', () => {
  const page = (hasMore: boolean, next: string | null, ids: string[]) => ({
    items: ids.map((id, i) => canonical(id, '2026-12-28T00:00:0' + i + 'Z')),
    next_cursor: next,
    prev_cursor: null,
    has_more: hasMore,
    degraded_sources: [],
  });

  it('往上翻 ⇒ 更早的插在**前面**，顺序保持「从旧到新」', () => {
    let view = appendHistoryPage(initialTimelineView(), page(true, 'cur-2', ['m5', 'm6']), 'newer');
    view = appendHistoryPage(view, page(false, null, ['m3', 'm4']), 'older');
    expect(view.messages.map((m) => m.id)).toEqual(['m3', 'm4', 'm5', 'm6']);
  });

  it('has_more=false ⇒ 已到顶；has_more=true ⇒ 还没到顶', () => {
    const atTop = appendHistoryPage(initialTimelineView(), page(false, null, ['m1']), 'newer');
    expect(atTop.atTop).toBe(true);
    const notTop = appendHistoryPage(initialTimelineView(), page(true, 'cur-1', ['m1']), 'newer');
    expect(notTop.atTop).toBe(false);
    expect(notTop.olderCursor).toBe('cur-1');
  });

  it('has_more 为真但**没有游标** ⇒ 也算到顶（不许假装还能翻）', () => {
    const view = appendHistoryPage(initialTimelineView(), page(true, null, ['m1']), 'newer');
    expect(view.atTop).toBe(true);
  });
});

describe('幂等与会话两道护栏（2026-12-28 出包那轮真渲染实拍后补）', () => {
  const pageOf = (ids: string[]) => ({
    items: ids.map((id, i) => canonical(id, '2026-12-28T00:00:0' + i + 'Z')),
    next_cursor: 'cur-1',
    prev_cursor: null,
    has_more: true,
    degraded_sources: [],
  });

  it('同一页被追加两次 ⇒ 消息不翻倍（逐字幂等）', () => {
    const p = pageOf(['m1', 'm2', 'm3']);
    const once = appendHistoryPage(initialTimelineView(), p, 'newer');
    const twice = appendHistoryPage(once, p, 'newer');
    expect(once.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(twice.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(twice.messages).toHaveLength(3);
  });

  it('往上翻的那一页被追加两次 ⇒ 同样不翻倍', () => {
    const p = pageOf(['m0']);
    let view = appendHistoryPage(initialTimelineView(), pageOf(['m1']), 'newer');
    view = appendHistoryPage(view, p, 'older');
    view = appendHistoryPage(view, p, 'older');
    expect(view.messages.map((m) => m.id)).toEqual(['m0', 'm1']);
  });

  it('同一页里重复的 id ⇒ 只留一条（不许两条同 id 的消息并排）', () => {
    const dup = {
      ...pageOf(['m1']),
      items: [canonical('m1', '2026-12-28T00:00:00Z'), canonical('m1', '2026-12-28T00:00:00Z')],
    };
    const view = appendHistoryPage(initialTimelineView(), dup, 'newer');
    expect(view.messages.map((m) => m.id)).toEqual(['m1']);
  });

  it('会话换了 ⇒ 整份换掉（不许两个会话混进同一条时间线）', () => {
    const a = appendHistoryPage(initialTimelineView(), pageOf(['a1']), 'newer', 'sess-A');
    expect(a.sessionId).toBe('sess-A');
    const b = appendHistoryPage(a, pageOf(['b1', 'b2']), 'newer', 'sess-B');
    expect(b.messages.map((m) => m.id)).toEqual(['b1', 'b2']);
    expect(b.sessionId).toBe('sess-B');
  });

  it('会话换过以后回来的「更早一页」⇒ 陈旧回包直接丢弃', () => {
    const b = appendHistoryPage(initialTimelineView(), pageOf(['b1']), 'newer', 'sess-B');
    const stale = appendHistoryPage(b, pageOf(['a0']), 'older', 'sess-A');
    expect(stale.messages.map((m) => m.id)).toEqual(['b1']);
    expect(stale.loadingOlder).toBe(false);
  });
});

describe('顶部那一行 —— 三态（§5.3）', () => {
  it('加载中／到顶／失败 各有各的样子', () => {
    const base = initialTimelineView();
    expect(timelineTopLine({ ...base, loadingOlder: true }).kind).toBe('loading');
    expect(timelineTopLine({ ...base, state: 'ready', atTop: true }).kind).toBe('at_top');
    expect(timelineTopLine({ ...base, error: 'boom' }).kind).toBe('error');
  });
});

describe('引用 → 定位（§14.5／C4）', () => {
  it('找得到 ⇒ 返回下标；找不着 ⇒ null', () => {
    const msgs = [canonical('m1', '2026-12-28T00:00:00Z'), canonical('m2', '2026-12-28T00:00:01Z')];
    expect(locateByMessageId(msgs, 'm2')).toBe(1);
    expect(locateByMessageId(msgs, 'm9')).toBeNull();
    expect(needsOlderLoad(msgs, 'm2')).toBe(false);
    expect(needsOlderLoad(msgs, 'm9')).toBe(true);
  });

  it('片段来自命中本身（前端不自己摘正文）', () => {
    expect(
      hitSnippet({
        message_id: 'm1',
        session_id: 's',
        role: 'user',
        created_at: 'z',
        snippet: '  我们昨天聊了   什么  ',
      }),
    ).toBe('我们昨天聊了 什么');
  });
});

describe('正本 ⨯ 本地缓存 —— 不许变成两份真相源（§3.4）', () => {
  it('配得上的 ⇒ 富渲染取本地那份，身份取正本那份', () => {
    const entries = mergeTimeline(
      [canonical('m1', '2026-12-28T00:00:00Z', '你好')],
      [local('local-1', '2026-12-28T00:00:00.200Z', '你好')],
    );
    expect(entries).toHaveLength(1);
    expect(timelineEntryId(entries[0])).toBe('m1');
    expect(entries[0].local?.id).toBe('local-1');
  });

  it('本地里**更新的**那几轮 ⇒ 进时间线（还没落正本）', () => {
    const entries = mergeTimeline(
      [canonical('m1', '2026-12-28T00:00:00Z', '你好')],
      [
        local('local-1', '2026-12-28T00:00:00.200Z', '你好'),
        local('local-2', '2026-12-28T00:05:00Z', '后来这句'),
      ],
    );
    expect(entries.map(timelineEntryId)).toEqual(['m1', 'local-2']);
  });

  it('本地里**更早**的那些 ⇒ 不进（归正本翻页给，不许两份真相）', () => {
    const entries = mergeTimeline(
      [canonical('m5', '2026-12-28T01:00:00Z', '新的')],
      [local('local-1', '2026-12-27T01:00:00Z', '旧的')],
    );
    expect(entries.map(timelineEntryId)).toEqual(['m5']);
  });

  it('正本一条都没有 ⇒ 本地那些全进（空与有不是一件事）', () => {
    const entries = mergeTimeline([], [local('local-1', '2026-12-27T01:00:00Z', '旧的')]);
    expect(entries.map(timelineEntryId)).toEqual(['local-1']);
  });

  it('配对靠「角色 ＋ 正文 ＋ 时间窗」', () => {
    expect(
      isSameMessage(
        canonical('m1', '2026-12-28T00:00:00Z', '你好'),
        local('l1', '2026-12-28T00:00:01Z', '你好'),
      ),
    ).toBe(true);
    expect(
      isSameMessage(
        canonical('m1', '2026-12-28T00:00:00Z', '你好'),
        local('l1', '2026-12-28T00:00:01Z', '别的'),
      ),
    ).toBe(false);
  });

  it('时间那一格取正本那份', () => {
    const entries = mergeTimeline(
      [canonical('m1', '2026-12-28T00:00:00Z', '你好')],
      [local('local-1', '2026-12-28T00:00:00.200Z', '你好')],
    );
    expect(timelineEntryCreatedAt(entries[0])).toBe('2026-12-28T00:00:00Z');
  });
});

describe('页大小（§13.5）', () => {
  it('默认 50，上限 200', () => {
    expect(HISTORY_PAGE_LIMIT).toBe(50);
  });
});
