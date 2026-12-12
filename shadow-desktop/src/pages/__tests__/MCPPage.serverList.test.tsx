// @vitest-environment jsdom
/**
 * 「进页面就该看到服务器」这一格 —— 承重。
 *
 * ⚠️ **以前 `MCPPage` 从不在进页面时取服务器清单**（只在「刷新」钮上取）
 *    ⇒ ⇒ 那一页永远停在「加载中……」⇒ ⇒ **根本看不到**服务器。
 *
 * ⚠️ 为什么这一格要钉住（它跟「工具总览」卡是**同一页**）：
 *    卡里的「按 MCP 开关」把某台服务器**停掉**之后 ⇒ ⇒ 同一页里
 *    必须有一个能把它**启回来**的地方 ⇒ ⇒ 下面那份列表**得在**。
 *    ⇒ ⇒ 否则卡说「停掉了」、下面说「加载中」⇒ ⇒ **失败长得像成功**。
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

vi.mock('../../stores/telencephalonStore', () => ({
  useTelencephalonStore: (sel: (s: { status: string }) => unknown) =>
    sel({ status: 'running' }),
}));

const calls = vi.hoisted(() => ({ list: 0 }));

vi.mock('../../lib/telencephalonClient', () => ({
  telencephalonClient: {
    listMcpServers: vi.fn(async () => {
      calls.list += 1;
      return {
        servers: [
          {
            id: 'srv-a',
            name: 'probe-a',
            description: null,
            wasm: { name: 'unused', version: '0', sha256: 'unused' },
            quota: {},
            transport: { kind: 'stdio', command: 'node', args: ['probe.mjs'] },
            state: 'running',
            last_error: null,
            tools: [],
            registered_at: '2026-12-08T00:00:00Z',
            last_started_at: null,
          },
        ],
      };
    }),
    getMcpServerTools: vi.fn(async () => []),
    listTools: vi.fn(async () => ({
      count: 0,
      exposed_count: 0,
      disabled_count: 0,
      merged_count: 0,
      toggles_loaded: true,
      by_provider: {},
      tools: [],
      merged: [],
    })),
    setToolToggle: vi.fn(async () => ({
      bare_name: '',
      enabled: true,
      disabled_count: 0,
      disabled: [],
      persisted: true,
    })),
    createMcpServer: vi.fn(async () => ({})),
    deleteMcpServer: vi.fn(async () => undefined),
    startMcpServer: vi.fn(async () => ({})),
    stopMcpServer: vi.fn(async () => ({})),
  },
}));

import { MCPPage } from '../MCPPage';

describe('MCPPage：服务器列表进页面就要有', () => {
  it('渲染即取一次服务器清单 ⇒ ⇒ 服务器出现，「加载中……」不再挂着', async () => {
    render(<MCPPage />);
    await waitFor(() => expect(calls.list).toBeGreaterThan(0));
    // 「工具总览」卡也画出来了（它在同一页 ⇒ 下面那份列表得跟着在）
    await waitFor(() => expect(screen.getByTestId('tools.total')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('probe-a')).toBeInTheDocument());
    expect(screen.queryByText(/common\.loading/)).not.toBeInTheDocument();
  });

  it('下面那份管理区启/停一台 ⇒ ⇒ **卡片也重读清单**（两处不会说两样）', async () => {
    const client = await import('../../lib/telencephalonClient');
    const listTools = vi.mocked(client.telencephalonClient.listTools);
    render(<MCPPage />);
    await waitFor(() => expect(screen.getByTestId('tools.total')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('probe-a')).toBeInTheDocument());
    const before = listTools.mock.calls.length;
    // 展开那台服务器 ⇒ ⇒ 点「停止」
    fireEvent.click(screen.getByRole('heading', { name: 'probe-a' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'mcp.stop' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'mcp.stop' }));
    // ⚠️ **承重**：本页改了 MCP 世界 ⇒ ⇒ 卡片**必须**跟着重读
    //    ⇒ ⇒ 不重读 ⇒ ⇒ 卡上留着旧数字 ⇒ ⇒ 而端脑已经是新数字
    //    ⇒ ⇒ 两处说法不一样 ⇒ ⇒ **失败长得像成功**。
    await waitFor(() => expect(listTools.mock.calls.length).toBeGreaterThan(before));
  });
});
