import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConversationPage } from '../../src/pages/ConversationPage';
import { useConversationStore } from '../../src/stores/conversationStore';
import { useChatDisplayStore } from '../../src/stores/chatDisplayStore';

/**
 * ⚠️ **这一份判据在 2026-12-28 那把里换了口径** —— 原来这个文件钉的是
 * 「侧栏有标题／有新建按钮／有搜索框／没选中时给『选择或创建』那句」。
 * ⇒ ⇒ 现在「会话」这个用户概念**已退役**（规格 §2／§4）⇒ ⇒ 这一族判据
 * 反过来钉：**那些东西不许再出现**，而且**入口就是那条一直在的聊天**。
 *
 * ⚠️ 键透传（t 返键名）⇒ ⇒ 这里量的是**键的生死**，不是文案 ⇒ ⇒
 * 真文案那一层在 tests/e2e/conversation-flow.test.tsx（真 i18n）。
 */
const { fetchHistory } = vi.hoisted(() => ({ fetchHistory: vi.fn() }));

vi.mock('../../src/lib/encephalonClient', () => {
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
      recallSession: vi.fn(async () => ({
        outcome: 'no_match',
        hits: [],
        sources_used: [],
        degraded_sources: [],
      })),
    },
  };
});

vi.mock('../../src/lib/agui/conversationTurn', () => ({
  runAguiTurn: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh' },
  }),
}));

function historyPage(items: unknown[], hasMore = false, next: string | null = null) {
  return {
    items,
    next_cursor: next,
    prev_cursor: null,
    has_more: hasMore,
    degraded_sources: [],
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <Routes>
        <Route path="/chat" element={<ConversationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchHistory.mockReset();
  fetchHistory.mockResolvedValue(historyPage([]));
  useConversationStore.setState({
    conversations: [
      {
        id: 'conv-1',
        kind: 'text' as const,
        title: 'chat history',
        messages: [] as never[],
        createdAt: new Date('2026-12-28T00:00:00Z'),
        updatedAt: new Date('2026-12-28T00:00:00Z'),
        sessionId: 'sess-1',
      },
    ],
    activeConversationId: 'conv-1',
  });
  useChatDisplayStore.setState({
    showTokenStats: false,
    renderTier: 'auto',
    renderTierOverride: null,
    messageRenderTier: {},
  });
});

describe('ConversationPage —— 会话概念已退役（键级）', () => {
  it('侧栏那一列整个没了：没有标题、没有新建、没有归档箱、没有搜索框', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());

    expect(screen.queryByText('conversation.title')).toBeNull();
    expect(screen.queryByTestId('conversation-archive-box-toggle')).toBeNull();
    expect(screen.queryByPlaceholderText('conversation.searchPlaceholder')).toBeNull();
    expect(screen.queryByRole('button', { name: /conversation\.newChat/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /conversation\.createMenu/i })).toBeNull();
  });

  it('没有「选择或创建」那句 —— 入口就是那条一直在的聊天', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());

    expect(screen.queryByText('conversation.selectOrCreate')).toBeNull();
    expect(screen.getByText('chatTimeline.title')).toBeInTheDocument();
  });

  it('没有会话条目容器（store 里有会话也不长成列表）', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());

    expect(screen.queryByTestId('conversation-item-text')).toBeNull();
    expect(screen.queryByTestId('conversation-running-badge')).toBeNull();
  });

  it('渲染不崩', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline-bar')).toBeInTheDocument());
    expect(screen.getByTestId('chat-timeline')).toBeInTheDocument();
  });
});
