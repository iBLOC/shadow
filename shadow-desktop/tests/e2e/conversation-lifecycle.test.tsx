import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConversationPage } from '../../src/pages/ConversationPage';
import { useConversationStore } from '../../src/stores/conversationStore';
import { useChatDisplayStore } from '../../src/stores/chatDisplayStore';

/**
 * ⚠️⚠️ **这一族整份换口径**（2026-12-28）——
 *
 * 原来这个文件钉的是「会话列表的生命周期」：**新建／切换／高亮／删除／
 * 搜索过滤／欢迎空态／消息显示**。⇒ ⇒ 现在「会话」这个**用户概念已退役**
 * （规格 §2／§4／§6.2）⇒ ⇒ 这一族**逐条反过来钉**：
 *
 *   旧判据（钉「它在」）        →  新判据（钉「它不许在」）
 *   ─────────────────────────────────────────────────────────────
 *   选择或创建那句               →  那句不再出现（入口即历史）
 *   新建按钮                     →  新建入口不存在
 *   侧栏标题                     →  侧栏标题不存在
 *   搜索框                       →  搜索框不存在（发问走同一个输入框）
 *   会话列表条目                 →  条目不存在（store 里有也不长成列表）
 *   每会话消息计数               →  计数不存在
 *   点条目切会话                 →  没有可点的条目
 *   删除会话按钮                 →  删除按钮不存在
 *   欢迎空态                     →  空态改说「还没有聊天记录」
 *   消息显示                     →  **保留**：消息仍然直接上屏（入口即历史）
 *
 * ⇒ ⇒ **一条旧判据都不少** ⇒ ⇒ 只是从「钉它在」改成「钉它不在」。
 */
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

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

function historyPage(items: unknown[], hasMore = false, next: string | null = null) {
  return {
    items,
    next_cursor: next,
    prev_cursor: null,
    has_more: hasMore,
    degraded_sources: [],
  };
}

function localMessage(id: string, role: 'user' | 'assistant', content: string) {
  return { id, role, content, timestamp: new Date('2026-12-28T00:00:00Z') };
}

function seedConversations(
  conversations: unknown[],
  activeConversationId: string | null,
) {
  useConversationStore.setState({
    conversations: conversations as never[],
    activeConversationId,
  });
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
  useChatDisplayStore.setState({
    showTokenStats: false,
    renderTier: 'auto',
    renderTierOverride: null,
    messageRenderTier: {},
  });
});

describe('会话概念不得复活（退役回归网）', () => {
  it('没有「选择或创建」那句 —— 入口即历史', async () => {
    seedConversations([], null);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByText(/selectOrCreate/i)).toBeNull();
    expect(screen.queryByText(/conversation\.selectOrCreate/i)).toBeNull();
  });

  it('没有新建入口', async () => {
    seedConversations([], null);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /newChat|新建|createMenu/i })).toBeNull();
  });

  it('没有侧栏标题', async () => {
    seedConversations([], null);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByText(/conversation\.title/i)).toBeNull();
    expect(screen.queryByTestId('conversation-title')).toBeNull();
  });

  it('没有搜索框 —— 发问走同一个输入框', async () => {
    seedConversations([], null);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByPlaceholderText(/searchPlaceholder/i)).toBeNull();
  });

  it('没有会话列表条目（store 里有会话也不长成列表）', async () => {
    seedConversations(
      [
        {
          id: 'conv-1',
          kind: 'text',
          title: 'Hello World',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      null,
    );
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByText('Hello World')).toBeNull();
    expect(screen.queryByTestId('conversation-item-text')).toBeNull();
  });

  it('没有每会话消息计数', async () => {
    seedConversations(
      [
        {
          id: 'conv-2',
          kind: 'text',
          title: 'Test Conv',
          messages: [localMessage('msg-1', 'user', 'Hello')],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      null,
    );
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByText(/conversation\.messages/i)).toBeNull();
  });

  it('没有可点的会话条目（点不到 ⇒ 切不了会话）', async () => {
    seedConversations(
      [
        {
          id: 'conv-3',
          kind: 'text',
          title: 'Clickable',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      null,
    );
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByText('Clickable')).toBeNull();
  });

  it('没有删除会话的按钮', async () => {
    seedConversations(
      [
        {
          id: 'conv-4',
          kind: 'text',
          title: 'Deletable',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      null,
    );
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
  });

  it('没有归档箱', async () => {
    seedConversations([], null);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());
    expect(screen.queryByTestId('conversation-archive-box-toggle')).toBeNull();
  });

  it('没有「欢迎」空态 —— 空态改说「还没有聊天记录」', async () => {
    seedConversations(
      [
        {
          id: 'conv-welcome',
          kind: 'text',
          title: 'New Chat',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      'conv-welcome',
    );
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline-empty')).toBeInTheDocument());
    expect(screen.queryByText(/conversation\.welcome/i)).toBeNull();
  });
});

describe('入口即那条一直在的聊天（消息面保留）', () => {
  it('消息直接上屏 —— 不用先建会话', async () => {
    seedConversations(
      [
        {
          id: 'conv-msgs',
          kind: 'text',
          title: 'Messages',
          messages: [
            localMessage('m1', 'user', 'Hello!'),
            localMessage('m2', 'assistant', 'How can I help?'),
          ],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      'conv-msgs',
    );
    renderPage();

    await waitFor(() => expect(screen.getByText('Hello!')).toBeInTheDocument());
    expect(screen.getByText('How can I help?')).toBeInTheDocument();
  });

  it('输入框一直在', async () => {
    seedConversations(
      [
        {
          id: 'conv-input',
          kind: 'text',
          title: 'Input Test',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      'conv-input',
    );
    renderPage();

    await waitFor(() =>
      expect(screen.getByPlaceholderText(/conversation\.placeholder/i)).toBeInTheDocument(),
    );
  });

  it('输入提示一直在', async () => {
    seedConversations(
      [
        {
          id: 'conv-hint',
          kind: 'text',
          title: 'Hint Test',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      'conv-hint',
    );
    renderPage();

    await waitFor(() =>
      expect(screen.getByText(/conversation\.pressEnter/i)).toBeInTheDocument(),
    );
  });
});

describe('聊天记录页面（代替原来的「会话页」）', () => {
  it('页面在场：顶栏是聊天记录，时间线在', async () => {
    seedConversations([], null);
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline-bar')).toBeInTheDocument());
    expect(screen.getByTestId('chat-timeline')).toBeInTheDocument();
    expect(screen.getByText('chatTimeline.title')).toBeInTheDocument();
  });

  it('发问走同一个输入框 —— 不另开面板', async () => {
    seedConversations(
      [
        {
          id: 'conv-ask',
          kind: 'text',
          title: 'Ask',
          messages: [],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
      'conv-ask',
    );
    renderPage();

    await waitFor(() =>
      expect(screen.getByTestId('chat-timeline-ask-hint')).toBeInTheDocument(),
    );
    // ⚠️ 还没问 ⇒ 检索栏**不占位**（不预先摆一条空面板在界面上）
    expect(screen.queryByTestId('chat-timeline-recall')).toBeNull();
    expect(screen.queryByTestId('chat-recall-panel')).toBeNull();
    // **只有一个输入框** —— 发问与发消息共用它（不另开检索面板）
    expect(screen.getAllByPlaceholderText(/conversation\.placeholder/i).length).toBe(1);
  });
});
