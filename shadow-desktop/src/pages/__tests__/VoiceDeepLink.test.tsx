import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

import { ConversationPage } from '../ConversationPage';
import { useConversationStore } from '../../stores/conversationStore';
import { useChatDisplayStore } from '../../stores/chatDisplayStore';
import { desktopNav } from '../../navigation/nav.g';

/**
 * ⚠️ **深链 /voice —— 判据面（2026-11-23）**
 *
 * ## 这一刀钉的是什么
 *
 * 用户逐字：「现在的模式不再需要 webrtc 了吧 都是 http 了」⇒ ⇒ 桌面端那条
 * **另起一间的语音页**（VoicePage.tsx，整页挂在 companionModeStore 上 ⇒ ⇒
 * 走 WebRTC 的 `/api/sessions/{id}/ws` ⇒ ⇒ **端脑没有这条路由** ⇒ ⇒ 死的）
 * 整条拆掉 ⇒ ⇒ `/voice` **不再是另一个页面**，而是**对话页的长对话态**
 * ⇒ ⇒ 与移动端 2026-11-16 同款（那一刀删的是不记记忆的 VoiceConversationScreen）。
 *
 * ## 四条判据各钉一格
 *
 * ❶ **深链进来就是长对话** —— 量的是**初值**（`useState(() => pathname === '/voice')`）
 *    ⇒ ⇒ 不是「点那枚电话图标才切过去」。
 * ❷ **退得出，而且路径也得回** —— 退出长对话 ⇒ ⇒ 路径要回 `/conversation`
 *    ⇒ ⇒ 否则地址栏还停在 `/voice` ⇒ ⇒ **刷新又回到长对话态** ⇒ ⇒ 用户退不掉。
 * ❸ **普通对话页不受影响**（对照格）⇒ ⇒ 打字框照常在。
 * ❹ **生成物不许漏吐 `alsoRoutes`** —— 这一刀**真撞过**：`NavItem.alsoRoutes`
 *    在类型上是**必填**，而生成器**没吐** ⇒ ⇒ 二十几处 TS2741 ⇒ ⇒ 桌面端**编不过**。
 *    ⇒ ⇒ 这一条把「生成器必须跟着类型走」钉死。
 */

vi.mock('../../lib/telencephalonClient', () => {
  return {
    composeSystemPrompt: (custom?: string) => (custom ?? '').trim(),
    telencephalonClient: {
      setBaseUrl: vi.fn(),
      getBaseUrl: () => 'http://127.0.0.1:60080',
      readHeaders: async () => ({}),
      createConversation: vi.fn(async () => ({ id: 'c1' })),
    },
  };
});

/** 长对话条上那枚「退出」钮 —— i18n 是**键透传**（全局 setup）⇒ ⇒ 键就是它的名字。 */
const EXIT_LABEL = 'longConversation.exit';
/** 打字输入框的占位符（同一把键透传）。 */
const INPUT_PLACEHOLDER = 'conversation.placeholder';

/** 路径探针 —— 量「退出后地址栏停在哪」。 */
function PathProbe() {
  const location = useLocation();
  return <span data-testid="path">{location.pathname}</span>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PathProbe />
      <Routes>
        <Route path="/voice" element={<ConversationPage />} />
        <Route path="/conversation" element={<ConversationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('深链 /voice ⇒ 对话页的长对话态', () => {
  beforeEach(() => {
    localStorage.clear();
    useChatDisplayStore.setState({ showTokenStats: false });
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
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => '',
        json: async () => [],
        body: {
          getReader: () => ({
            read: async () => ({ done: true, value: undefined }),
          }),
        },
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('❶ 深链进来 ⇒ **初值**就是长对话（打字框不在场）', () => {
    renderAt('/voice');
    expect(screen.getByLabelText(EXIT_LABEL)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(INPUT_PLACEHOLDER)).toBeNull();
  });

  it('❷ 退出长对话 ⇒ 打字框回来，**路径也回 /conversation**', async () => {
    renderAt('/voice');
    expect(screen.getByLabelText(EXIT_LABEL)).toBeInTheDocument();
    screen.getByLabelText(EXIT_LABEL).click();
    expect(await screen.findByPlaceholderText(INPUT_PLACEHOLDER)).toBeInTheDocument();
    expect(screen.queryByLabelText(EXIT_LABEL)).toBeNull();
    // ⚠️ **路径也得回** —— 否则地址栏停在 /voice ⇒ ⇒ 刷新又回到长对话态
    // ⇒ ⇒ 用户「退出」了，刷新却又被拉回去。
    //
    // ⚠️ **必须用 waitFor** —— 点击之后是**两拍**（先退长对话态、再导航）
    // ⇒ ⇒ 紧跟着断言路径会**读到上一拍** ⇒ ⇒ 判据自己会飘 ⇒ ⇒ 那种红
    // ⇒ ⇒ **长得像真 bug，其实是自己写错**（第一版就踩了：还原后偶发红）。
    await waitFor(() =>
      expect(screen.getByTestId('path').textContent).toBe('/conversation'),
    );
  });

  it('❸ 普通对话页 ⇒ 打字框在场、长对话条不在场（对照格）', () => {
    renderAt('/conversation');
    expect(screen.getByPlaceholderText(INPUT_PLACEHOLDER)).toBeInTheDocument();
    expect(screen.queryByLabelText(EXIT_LABEL)).toBeNull();
  });
});

describe('导航生成物：深链别名不许漏', () => {
  it('❹ 「对话」那一项管着 /voice（侧栏高亮靠它）', () => {
    const chat = desktopNav.sections
      .flatMap((s) => s.items)
      .find((i) => i.route === '/conversation');
    expect(chat).toBeDefined();
    expect(chat?.alsoRoutes).toContain('/voice');
  });

  it('❹ 每一项都带 alsoRoutes（生成器不许漏吐 ⇒ ⇒ 否则 TS2741 编译红）', () => {
    const all = [
      ...desktopNav.sections.flatMap((s) => s.items),
      ...desktopNav.footer,
      ...desktopNav.conversationModes,
    ];
    expect(all.length).toBeGreaterThan(0);
    for (const item of all) {
      expect(Array.isArray(item.alsoRoutes)).toBe(true);
    }
  });
});
