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
 * ⚠ ③ **临时芯片**：显示**当前生效的那一档**，且**临时覆盖优先于**
 *   设置里的默认档。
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

  it('❶ 芯片显示**当前默认档**（默认＝openui）', () => {
    renderChat();
    const chip = screen.getByTestId('conversation-render-tier');
    // ⚠ 2026-12-24 19:3x 用户逐字「可以默认openui」⇒ ⇒ 芯片默认显示 openui。
    expect(chip.getAttribute('data-tier')).toBe('openui');
    expect(chip.getAttribute('data-overridden')).toBe('false');
  });

  it('❷ 设置里的默认档**改了就跟着变**（芯片显示设置那一档）', () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    renderChat();
    const chip = screen.getByTestId('conversation-render-tier');
    expect(chip.getAttribute('data-tier')).toBe('openui');
  });

  it('❸ **临时覆盖优先于默认档**（默认 openui ＋ 覆盖 text ⇒ 生效的是 text）', async () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    useChatDisplayStore.getState().setRenderTierOverride('text');
    renderChat();
    const chip = screen.getByTestId('conversation-render-tier');
    expect(chip.getAttribute('data-tier')).toBe('text');
    expect(chip.getAttribute('data-overridden')).toBe('true');
    // ⚠ **覆盖优先**也得**真的**改掉这一轮的行为 ⇒ ⇒ text 档不注入。
    sendHello();
    await waitForTurn();
    expect(captured[0].content[0].text ?? '').not.toContain('OpenUI Lang program');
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
