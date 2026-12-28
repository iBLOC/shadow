// @vitest-environment jsdom
/**
 * 聊天记录时间线 —— **桌面端第一刀的形态判据**（规格 §8）。
 *
 * 钉的是**形态**（不是源码形状）：
 * ① **没有**新建会话入口 ② 入口即那条一直在的聊天 ③ 按需向上加载（触发 ＋ 节流 ＋ 追加顺序）
 * ④ 检索命中 ⇒ **定位到时间线上那一条并高亮** ⑤ 三态（空态／无历史／加载失败）
 * ⑥ 多选 ⇒ **复制为聊天记录 JSON**（可解析 ＋ 字段齐全 ＋ 版本在）
 * ⑦ 发问走**同一条输入框**（不另开面板）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StrictMode } from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import { ConversationPage } from '../ConversationPage';
import { useConversationStore } from '../../stores/conversationStore';
import { useChatDisplayStore } from '../../stores/chatDisplayStore';
import { fillCrossEndTemplate } from '../../lib/crossEndTemplate';
import zhCn from '../../i18n/zh-CN.json';


/**
 * ⚠️ **真文案**（仓里 zh-CN.json 的那几句）—— 用 vi.hoisted 带进来，
 * ⇒ ⇒ mock 工厂里**不许引用 import**（那会 TDZ）⇒ ⇒ 只能在这里备好。
 */
const { REAL } = vi.hoisted(() => ({
  REAL: {
    'chatTimeline.selectionCount': '已选 {count} 条',
    'chatTimeline.copySelectionJson': '复制为聊天记录 JSON',
    'chatTimeline.exitSelection': '退出多选',
    'chatTimeline.title': '聊天记录',
    'chatTimeline.emptyTitle': '还没有聊天记录',
    'chatTimeline.noHistory': '没有更早的了',
    'chatTimeline.loadingOlder': '正在取更早的…',
    'chatTimeline.loadFailed': '历史没取到：{error}',
    'chatTimeline.retry': '重试',
    'chatTimeline.recallHitsTitle': '引用了这些',
    'chatTimeline.recallUnavailable': '这一格还答不了：历史检索还没接上',
    'chatTimeline.recallUnavailableHint': '先往上翻，或等接口就绪',
    'chatTimeline.notLoadedYet': '这条还没加载到，先往上翻',
  } as Record<string, string>,
}));

const { fetchHistory, recallSession, runTurn, clipboard, historyCalls } = vi.hoisted(() => ({
  fetchHistory: vi.fn(),
  recallSession: vi.fn(),
  runTurn: vi.fn(),
  clipboard: { writeText: vi.fn(async (_text: string) => undefined) },
  historyCalls: [] as unknown[][],
}));

vi.mock('../../lib/encephalonClient', () => {
  class EncephalonError extends Error {
    status: number;
    body: string;
    constructor(status: number, body: string, message: string) {
      super(message);
      this.name = 'EncephalonError';
      this.status = status;
      this.body = body;
    }
  }
  return {
    composeSystemPrompt: (custom?: string) => (custom ?? '').trim(),
    EncephalonError,
    encephalonClient: {
      setBaseUrl: vi.fn(),
      getBaseUrl: () => 'http://127.0.0.1:60080',
      readHeaders: async () => ({}),
      createConversation: vi.fn(async () => ({ id: 'c-new' })),
      ingestTrace: vi.fn(async () => undefined),
      readAsrReadiness: vi.fn(async () => null),
      fetchSessionHistory: fetchHistory,
      recallSession: recallSession,
    },
  };
});

/**
 * ⚠️ **这一份 i18n 换真文案**（仓里的 zh-CN.json）⇒ ⇒ 断言落在
 * **界面上那一句话**，而不是键名 ⇒ ⇒ 「已选 N 条」这种带数量的句子
 * ⇒ ⇒ 也就能真验（键透传的话永远验不到）。
 */
vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string) => REAL[key] ?? key,
    i18n: { language: 'zh' },
  }),
}));

vi.mock('../../lib/agui/conversationTurn', () => ({
  runAguiTurn: runTurn,
}));

function page(items: unknown[], hasMore: boolean, next: string | null) {
  return {
    items,
    next_cursor: next,
    prev_cursor: null,
    has_more: hasMore,
    degraded_sources: [],
  };
}

function canonical(id: string, content: string, createdAt: string) {
  return {
    id,
    session_id: 'sess-1',
    role: 'user',
    content,
    created_at: createdAt,
    speaker: null,
    seq: null,
    artifact_ids: null,
  };
}

function renderChat() {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <Routes>
        <Route path="/chat" element={<ConversationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** 这一台机器上**那条一直在的聊天**（正本会话 id ＝ sess-1）。 */
function seedStream(messages: unknown[] = []) {
  useConversationStore.setState({
    conversations: [
      {
        id: 'conv-1',
        kind: 'text' as const,
        title: 'chat history',
        messages: messages as never[],
        createdAt: new Date('2026-12-28T00:00:00Z'),
        updatedAt: new Date('2026-12-28T00:00:00Z'),
        sessionId: 'sess-1',
      },
    ],
    activeConversationId: 'conv-1',
  });
}

function send(text: string) {
  const input = screen.getByPlaceholderText('conversation.placeholder');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });
}

beforeEach(() => {
  historyCalls.length = 0;
  fetchHistory.mockReset();
  recallSession.mockReset();
  runTurn.mockReset();
  clipboard.writeText.mockClear();
  localStorage.clear();
  if (
    typeof globalThis.crypto === 'undefined' ||
    typeof globalThis.crypto.randomUUID !== 'function'
  ) {
    let n = 0;
    Object.defineProperty(globalThis, 'crypto', {
      value: { randomUUID: () => 'test-uuid-' + ++n },
      configurable: true,
      writable: true,
    });
  }
  Object.defineProperty(navigator, 'clipboard', {
    value: clipboard,
    configurable: true,
  });
  useChatDisplayStore.setState({
    showTokenStats: false,
    renderTier: 'auto',
    renderTierOverride: null,
    messageRenderTier: {},
  });
  recallSession.mockResolvedValue({
    outcome: 'no_match',
    hits: [],
    sources_used: [],
    degraded_sources: [],
  });
  runTurn.mockImplementation(
    async (
      _client: unknown,
      _request: unknown,
      sink: { onTextDelta: (delta: string, acc: string) => void },
    ) => {
      sink.onTextDelta('ok', 'ok');
      return { text: 'ok', firstDeltaAt: Date.now(), toolCalls: [], surfaces: [] };
    },
  );
});

describe('① 没有新建会话入口', () => {
  it('侧栏那一列整个没了：没有新建、没有归档箱、没有搜索框', async () => {
    fetchHistory.mockResolvedValue(page([], false, null));
    seedStream([]);
    renderChat();
    await waitFor(() => expect(fetchHistory).toHaveBeenCalled());
    expect(screen.queryByTestId('conversation-new-button')).toBeNull();
    expect(screen.queryByTestId('conversation-archive-box-toggle')).toBeNull();
    expect(screen.queryByPlaceholderText('conversation.searchPlaceholder')).toBeNull();
  });
});

describe('② 入口即那条一直在的聊天', () => {
  it('打开就是正本里的历史（不必先挑一条）', async () => {
    fetchHistory.mockResolvedValue(
      page([canonical('m1', '我们昨天聊了什么', '2026-12-28T00:00:00Z')], false, null),
    );
    seedStream([]);
    renderChat();
    expect(await screen.findByText('我们昨天聊了什么')).toBeTruthy();
    expect(screen.getByTestId('chat-timeline')).toBeTruthy();
    expect(screen.getByTestId('chat-timeline-bar')).toBeTruthy();
  });
});

describe('③ 按需向上加载', () => {
  it('滚到顶部 ⇒ 取更早一页；游标原样传（不构造）', async () => {
    fetchHistory.mockImplementation(async (_sid: string, query: { before?: string }) => {
      historyCalls.push([query]);
      if (query && query.before) {
        return page([canonical('m0', '更早的那条', '2026-12-27T00:00:00Z')], false, null);
      }
      return page([canonical('m1', '较新的一条', '2026-12-28T00:00:00Z')], true, 'cur-1');
    });
    seedStream([]);
    renderChat();
    await screen.findByText('较新的一条');
    const timeline = screen.getByTestId('chat-timeline');
    fireEvent.scroll(timeline);
    await screen.findByText('更早的那条');
    const older = historyCalls.find((c) => (c[0] as { before?: string }).before);
    expect(older).toBeTruthy();
    expect((older![0] as { before: string }).before).toBe('cur-1');
  });

  it('更早的插在**前面**（顺序保持从旧到新）', async () => {
    fetchHistory.mockImplementation(async (_sid: string, query: { before?: string }) => {
      if (query && query.before) {
        return page([canonical('m0', '更早的那条', '2026-12-27T00:00:00Z')], false, null);
      }
      return page([canonical('m1', '较新的一条', '2026-12-28T00:00:00Z')], true, 'cur-1');
    });
    seedStream([]);
    renderChat();
    await screen.findByText('较新的一条');
    fireEvent.scroll(screen.getByTestId('chat-timeline'));
    await screen.findByText('更早的那条');
    const rows = Array.from(
      document.querySelectorAll('[data-message-id]'),
    ).map((n) => (n as HTMLElement).dataset.messageId);
    expect(rows).toEqual(['m0', 'm1']);
  });
});

describe('④ 检索命中 ⇒ 定位并高亮', () => {
  it('点引用 ⇒ 跳到时间线上那一条并高亮', async () => {
    fetchHistory.mockResolvedValue(
      page([canonical('m1', '我们昨天聊了什么', '2026-12-28T00:00:00Z')], false, null),
    );
    recallSession.mockResolvedValue({
      outcome: 'hits',
      hits: [
        {
          message_id: 'm1',
          session_id: 'sess-1',
          role: 'user',
          created_at: '2026-12-28T00:00:00Z',
          seq: null,
          snippet: '我们昨天聊了什么',
        },
      ],
      sources_used: [],
      degraded_sources: [],
    });
    seedStream([]);
    renderChat();
    await screen.findByText('我们昨天聊了什么');
    send('我们昨天聊了什么');
    const hit = await screen.findByTestId('chat-recall-hit');
    fireEvent.click(hit);
    await waitFor(() => {
      const row = document.querySelector('[data-message-id="m1"]');
      expect(row?.className).toContain('ring-2');
    });
  });

  it('检索口还没就绪 ⇒ 诚实的降级状态（**不假装能答**）', async () => {
    fetchHistory.mockResolvedValue(page([], false, null));
    recallSession.mockRejectedValue(new Error('recall endpoint not available yet'));
    seedStream([]);
    renderChat();
    await waitFor(() => expect(fetchHistory).toHaveBeenCalled());
    send('我们昨天聊了什么');
    await screen.findByTestId('chat-recall-unavailable');
    expect(screen.queryByTestId('chat-recall-hits')).toBeNull();
  });
});

describe('⑤ 三态', () => {
  it('空态：一条消息都没有', async () => {
    fetchHistory.mockResolvedValue(page([], false, null));
    seedStream([]);
    renderChat();
    await screen.findByTestId('chat-timeline-empty');
  });

  it('无历史：已到顶（has_more=false）', async () => {
    fetchHistory.mockResolvedValue(
      page([canonical('m1', '有的那条', '2026-12-28T00:00:00Z')], false, null),
    );
    seedStream([]);
    renderChat();
    await screen.findByTestId('chat-timeline-at-top');
  });

  it('加载失败：一条**可重试**的失败条（不是空列表）', async () => {
    fetchHistory.mockRejectedValue(new Error('history page carries no items array'));
    seedStream([]);
    renderChat();
    await screen.findByTestId('chat-timeline-load-error');
    expect(screen.getByTestId('chat-timeline-retry')).toBeTruthy();
    expect(screen.queryByTestId('chat-timeline-empty')).toBeNull();
  });
});

describe('⑥ 多选 ⇒ 复制为聊天记录 JSON', () => {
  it('勾选后复制 ⇒ 剪贴板里是一份**能解析**的 v2 信封', async () => {
    fetchHistory.mockResolvedValue(
      page(
        [
          canonical('m1', '第一条', '2026-12-28T00:00:00Z'),
          canonical('m2', '第二条', '2026-12-28T00:00:01Z'),
        ],
        false,
        null,
      ),
    );
    seedStream([]);
    renderChat();
    await screen.findByText('第一条');
    fireEvent.click(screen.getByTestId('chat-timeline-selection-toggle'));
    const boxes = screen.getAllByTestId('chat-timeline-select');
    fireEvent.click(boxes[1]);
    fireEvent.click(screen.getByTestId('chat-timeline-copy-selection'));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalled());
    const raw = clipboard.writeText.mock.calls[0][0] as unknown as string;
    const parsed = JSON.parse(raw);
    expect(parsed.schema).toBe('shadow.chat.conversation');
    expect(parsed.schema_version).toBe(2);
    expect(parsed.selection.message_ids).toEqual(['m2']);
    expect(parsed.messages[0].id).toBe('m2');
    expect(parsed.messages[0].created_at).toBeTruthy();
    expect(parsed.messages[0].cited_by).toEqual([]);
    expect(parsed.messages[0].reply_to).toBeNull();
  });
});

describe('⑧ 插值口径 —— 跨端单括号（Flutter ARB 的写法）', () => {
  it('「已选 N 条」在界面上是**真的数字**，不是 {count} 字面量', async () => {
    fetchHistory.mockResolvedValue(
      page([canonical('m1', '第一条', '2026-12-28T00:00:00Z')], false, null),
    );
    seedStream([]);
    renderChat();
    await screen.findByText('第一条');
    fireEvent.click(screen.getByTestId('chat-timeline-selection-toggle'));
    fireEvent.click(screen.getAllByTestId('chat-timeline-select')[0]);
    // ① 值本身用**单括号**（与移动端 ARB 逐字同形 ⇒ 闸 W3 会对账）
    expect(zhCn.chatTimeline.selectionCount).toBe('已选 {count} 条');
    // ② 调用点替换（纯函数 ⇒ 单测钉住）
    expect(fillCrossEndTemplate(zhCn.chatTimeline.selectionCount, { count: 1 })).toBe('已选 1 条');
    // ③ 页面**确实**走那个替换点（不许把 {count} 显示给用户）
    const pageSource = readFileSync(join(__dirname, '..', 'ConversationPage.tsx'), 'utf8');
    expect(pageSource).toContain("fillCrossEndTemplate(t('chatTimeline.selectionCount')");
    const bar = screen.getByTestId('chat-timeline-selection-bar');
    expect(bar.textContent).not.toContain('{count}');
  });
});

describe('⑦ 发问走同一条输入框', () => {
  it('同一个输入框 ⇒ 既发出去也去检索', async () => {
    fetchHistory.mockResolvedValue(page([], false, null));
    seedStream([]);
    renderChat();
    await waitFor(() => expect(fetchHistory).toHaveBeenCalled());
    send('我们昨天聊了什么');
    await waitFor(() => expect(runTurn).toHaveBeenCalled());
    expect(recallSession).toHaveBeenCalledWith('sess-1', { question: '我们昨天聊了什么' });
  });
});

describe('⑧ 幂等护栏 —— 读口被拉两遍不许翻倍', () => {
  it('同一页被拉两遍（dev 下 StrictMode 双跑 effect）⇒ 每条消息只出现一次', async () => {
    // ⚠️ 每次调用都返回**同一页** ⇒ ⇒ 读口被拉两遍 ⇒ ⇒ 追加两次 ⇒ ⇒ 就是那个翻倍场景。
    fetchHistory.mockImplementation(async () =>
      page(
        [
          canonical('m1', '第一条', '2026-12-28T00:00:00Z'),
          canonical('m2', '第二条', '2026-12-28T00:01:00Z'),
          canonical('m3', '第三条', '2026-12-28T00:02:00Z'),
        ],
        false,
        null,
      ),
    );
    seedStream([]);
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/chat']}>
          <Routes>
            <Route path="/chat" element={<ConversationPage />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    await screen.findByText('第一条');
    // ⚠️ **读口确实被拉了两遍** —— 这一格证明护栏**真的被触发**过
    //   ⇒ ⇒ 不是「没触发所以没翻倍」的假绿。
    expect(fetchHistory.mock.calls.length).toBeGreaterThanOrEqual(2);
    const rows = Array.from(document.querySelectorAll('[data-message-id]'));
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.getAttribute('data-message-id'))).toEqual(['m1', 'm2', 'm3']);
  });
});
