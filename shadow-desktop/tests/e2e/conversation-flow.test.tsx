import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConversationPage } from '../../src/pages/ConversationPage';
import { useConversationStore } from '../../src/stores/conversationStore';
import { useChatDisplayStore } from '../../src/stores/chatDisplayStore';

/**
 * ⚠️ **真文案**（仓里 zh-CN.json 那几句话）—— 键透传的话，测出来的只是
 * 「键在不在」，**量不到用户真正看到的那句话** ⇒ ⇒ 这里把 react-i18next
 * 覆盖回真模块，断言落在**界面上那一句话**上。
 *
 * ⚠️ 原来这个文件钉的是「侧栏有标题／有新建按钮／有搜索框／新建能被点」
 * ⇒ ⇒ 「会话」这个用户概念**已退役**（2026-12-28）⇒ ⇒ 这一族反过来钉：
 * **界面上不许再出现「会话」这类字**，入口就是那条一直在的聊天。
 */
vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return { ...actual };
});

import '../../src/i18n';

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

describe('Conversation Flow E2E —— 入口即历史（真文案）', () => {
  it('顶栏那句话是「聊天记录」，不是「会话」', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline-bar')).toBeInTheDocument());

    expect(screen.getAllByText('聊天记录').length).toBeGreaterThan(0);
    expect(screen.queryByText('会话')).toBeNull();
  });

  it('空态那两句是「还没有聊天记录」＋「说第一句就行，历史会一直留在这儿」', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline-empty')).toBeInTheDocument());

    expect(screen.getAllByText('还没有聊天记录').length).toBeGreaterThan(0);
    expect(screen.getAllByText('说第一句就行，历史会一直留在这儿').length).toBeGreaterThan(0);
  });

  it('界面上不出现「会话」两个字（禁用词表实查的第一层）', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());

    expect(document.body.textContent ?? '').not.toContain('会话');
    expect(document.body.textContent ?? '').not.toContain('新建对话');
    expect(document.body.textContent ?? '').not.toContain('会话列表');
    expect(document.body.textContent ?? '').not.toContain('归档箱');
  });

  it('入口即历史：正本里那条消息直接上屏，**不用先建会话**', async () => {
    fetchHistory.mockResolvedValue(
      historyPage([canonical('m1', '我们昨天聊了什么', '2026-12-28T00:00:00Z')]),
    );

    renderPage();

    await waitFor(() => expect(screen.getByText('我们昨天聊了什么')).toBeInTheDocument());
    expect(screen.queryByText('还没有聊天记录')).toBeNull();
  });

  it('没有新建入口，也没有搜索框 —— 只有那一个输入框', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('chat-timeline')).toBeInTheDocument());

    expect(screen.queryByPlaceholderText('搜索对话')).toBeNull();
    expect(screen.queryByPlaceholderText('搜索会话')).toBeNull();
    expect(screen.getByPlaceholderText('输入消息...')).toBeInTheDocument();
  });
});
