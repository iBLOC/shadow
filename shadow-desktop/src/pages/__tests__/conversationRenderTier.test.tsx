// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import { ConversationPage } from '../ConversationPage';
import { useConversationStore } from '../../stores/conversationStore';
import { useChatDisplayStore } from '../../stores/chatDisplayStore';
import { DEFAULT_RENDER_TIER } from '../../lib/openui/renderTier';

/**
 * 「**默认渲染档**」的三个消费点（2026-12-23 桌面端那一刀）。
 *
 * ## 这一格钉的是**行为**，不是源码形状
 *
 * ⚠ ① **注入**：openui 档把官方规则提示词随那一轮的用户内容发出去；
 *   auto／text 档**不注入**（auto ＝ 不注入规则那一档）。
 * ⚠ ② **渲染分支**：text 档是**旁路**（程序按原文显示，不画成面）；
 *   auto 档照画成面（＝今天的行为）。
 * ⚠ ③ **临时覆盖**：机制**仍在**（`renderTierOverride` 优先于设置里的
 *   默认档）⇒ ⇒ 但**主界面上那枚芯片撤了**（2026-12-27 用户逐字）⇒ ⇒
 *   渲染档**只在设置页**里设。
 *
 * ⚠ **怎么抓「那一轮真的发出去的内容」**：把 AG-UI 那一轮换成一个探针
 * ⇒ ⇒ 断言落在**请求体**上（而不是落在「源码里有没有那个词」）。
 */

/** 探针：每一轮真正发出去的内容。 */
const { captured } = vi.hoisted(() => ({
  captured: [] as { content: { type: string; text?: string }[] }[],
}));

/** 一段**合法**的 OpenUI 程序（官方语法：第一行就是 `root =`）。 */
const PROGRAM = 'root = TaskCard("Ship the release", null, "in_progress", "high")';

vi.mock('../../lib/encephalonClient', () => ({
  composeSystemPrompt: (custom?: string) => (custom ?? '').trim(),
  encephalonClient: {
    setBaseUrl: vi.fn(),
    getBaseUrl: () => 'http://127.0.0.1:60080',
    readHeaders: async () => ({}),
    createConversation: vi.fn(async () => ({ id: 'c1' })),
  },
}));

/**
 * ⚠ **把 AG-UI 那一轮换成探针** —— 页面只管界面 ⇒ ⇒ 这一层换掉不影响
 * ⇒ ⇒ 页面其余的行为（发消息、落气泡、渲染分支）。
 */
vi.mock('../../lib/agui/conversationTurn', () => ({
  runAguiTurn: vi.fn(
    async (
      _client: unknown,
      request: { content: { type: string; text?: string }[] },
      sink: { onTextDelta: (delta: string, acc: string) => void },
    ) => {
      captured.push({ content: request.content });
      sink.onTextDelta(PROGRAM, PROGRAM);
      return {
        text: PROGRAM,
        firstDeltaAt: Date.now(),
        toolCalls: [],
        surfaces: [],
      };
    },
  ),
}));

/** 打字输入框的占位符（测试里 i18n 是**键透传** ⇒ ⇒ 键就是它的名字）。 */
const INPUT_PLACEHOLDER = 'conversation.placeholder';

function renderChat() {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <Routes>
        <Route path="/chat" element={<ConversationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** 打字 ＋ 回车发送（**走的是页面唯一那条发送路**）。 */
function sendHello() {
  const input = screen.getByPlaceholderText(INPUT_PLACEHOLDER);
  fireEvent.change(input, { target: { value: '你好' } });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });
}

/** 那一轮真的发出去没有（等它落）。 */
async function waitForTurn() {
  await waitFor(() => expect(captured.length).toBeGreaterThan(0));
}

describe('默认渲染档 —— 三个消费点', () => {
  beforeEach(() => {
    captured.length = 0;
    localStorage.clear();
    // ⚠ **jsdom 未必有 randomUUID** ⇒ ⇒ 补一个（消息 id 是它生成的）。
    if (
      typeof globalThis.crypto === 'undefined' ||
      typeof globalThis.crypto.randomUUID !== 'function'
    ) {
      let n = 0;
      Object.defineProperty(globalThis, 'crypto', {
        value: { randomUUID: () => `test-uuid-${++n}` },
        configurable: true,
        writable: true,
      });
    }
    useChatDisplayStore.setState({
      showTokenStats: false,
      renderTier: DEFAULT_RENDER_TIER,
      renderTierOverride: null,
      messageRenderTier: {},
    });
    useConversationStore.setState({
      conversations: [
        {
          id: 'conv-1',
          kind: 'text' as const,
          title: 'test',
          createdAt: new Date(),
          updatedAt: new Date(),
          messages: [],
          sessionId: 'c1',
        },
      ],
      activeConversationId: 'conv-1',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('❶ 主界面上**不再有**那枚渲染档芯片（渲染档只在设置页里设）', () => {
    renderChat();
    // ⚠️ 2026-12-27 用户逐字：「删掉主界面上的『完整 OpenUI』渲染档芯片／
    // 按钮」⇒ ⇒ 主界面**一个字都不许有**（不许换成别的小控件继续留着）。
    expect(screen.queryByTestId('conversation-render-tier')).toBeNull();
    // ⚠️ **不许换个地方又长出来** —— 设置页那一枚**保留**（那是设置，不是
    // 主界面）⇒ ⇒ 但**对话页**里不许再有渲染档的入口。
    expect(screen.queryByLabelText('conversation.renderTierLabel')).toBeNull();
  });

  it('❷ 设置里改默认档 ⇒ ⇒ 主界面**依然没有**那枚芯片', () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    renderChat();
    expect(screen.queryByTestId('conversation-render-tier')).toBeNull();
    expect(screen.queryByLabelText('conversation.renderTierLabel')).toBeNull();
  });

  it('❸ **临时覆盖机制仍在**（入口撤了，机制不许跟着没）', async () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    useChatDisplayStore.getState().setRenderTierOverride('text');
    renderChat();
    // ⚠ **覆盖优先**得**真的**改掉这一轮的行为 ⇒ ⇒ text 档不注入。
    sendHello();
    await waitForTurn();
    expect(captured[0].content[0].text ?? '').not.toContain('OpenUI Lang program');
    // ⚠ 主界面上**没有**任何渲染档入口（覆盖是 store 里的状态，不靠芯片显示）。
    expect(screen.queryByTestId('conversation-render-tier')).toBeNull();
  });

  it('❹ **openui 档 ⇒ ⇒ 注入**官方规则提示词（随那一轮的用户内容发出去）', async () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    renderChat();
    sendHello();
    await waitForTurn();
    const first = captured[0].content[0];
    expect(first.text ?? '').toContain('Answer this turn as an OpenUI Lang program');
    // ⚠ 用户真正问的那句**仍在最后**（提示词放在最前面）。
    expect(captured[0].content[captured[0].content.length - 1].text ?? '').toBe('你好');
  });

  it('❺ **auto 档 ⇒ ⇒ 不注入**（这一档仍在 ＋ 行为一个字没改）', async () => {
    useChatDisplayStore.getState().setRenderTier('auto');
    renderChat();
    sendHello();
    await waitForTurn();
    expect(captured[0].content[0].text ?? '').not.toContain('OpenUI Lang program');
    expect(captured[0].content[0].text ?? '').toBe('你好');
  });

  it('❻ **text 档 ⇒ ⇒ 渲染分支走旁路**（程序按原文显示，不画成面）', async () => {
    useChatDisplayStore.getState().setRenderTier('text');
    renderChat();
    sendHello();
    await waitForTurn();
    // ⚠ **程序没有被当 OpenUI 画**（没有那张 TaskCard）。
    await waitFor(() => expect(screen.getByText(PROGRAM)).toBeInTheDocument());
    expect(screen.queryByTestId('openui-task-card')).toBeNull();
  });

  it('❼ **auto 档 ⇒ ⇒ 程序照画成面**（这一档仍在 ＋ 行为一个字没改）', async () => {
    useChatDisplayStore.getState().setRenderTier('auto');
    renderChat();
    sendHello();
    await waitForTurn();
    await waitFor(() => expect(screen.getByTestId('openui-task-card')).toBeInTheDocument());
  });
});
