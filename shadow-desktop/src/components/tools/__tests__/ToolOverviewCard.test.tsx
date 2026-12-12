// @vitest-environment jsdom
/**
 * 「工具总览」卡这一刀的四格牙：
 *
 * ❶ **数字来自端脑**（不是客户端自己数一遍）—— 端脑给 5 / 3 / 2 / 1 ⇒ ⇒
 *    卡上就是那四个数 ⇒ ⇒ 「客户端自己数」那种假绿被排除。
 * ❷ **合并**：两台服务器提供**同名**工具 ⇒ ⇒ 折叠成**一行**、来源**两项**
 *    ⇒ ⇒ 「注册表条目数」与「去重后的行数」是**两个数** ⇒ ⇒ 界面不混成一句。
 * ❸ **开关是真开关**：点一下 ⇒ ⇒ **真的打端脑那个写面**（裸名 ＋ 反过来的
 *    开关）⇒ ⇒ **重读清单** ⇒ ⇒ 「模型看得见」那一格跟着少 ⇒ ⇒
 *    不是客户端本地的一个布尔。
 * ❹ **读不到 ≠ 0**：清单读不到 ⇒ ⇒ 出错条 ⇒ ⇒ **不画**「0 个工具」。
 *    另：启停名单**没读到**（`toggles_loaded=false`）⇒ ⇒ 单独一行提醒。
 *
 * ⚠️ 替身不是摆设（R5）：`setToolToggle` / `stopMcpServer` 的调用**逐条**
 *    读回断言 —— 「替身生不生效」直接决定判据红绿。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const calls = vi.hoisted(() => ({
  listTools: [] as unknown[],
  toggle: [] as Array<[string, boolean]>,
  stop: [] as string[],
  start: [] as string[],
}));

vi.mock('../../../lib/telencephalonClient', () => ({
  telencephalonClient: {
    listTools: vi.fn(async () => {
      calls.listTools.push('called');
      return catalog();
    }),
    listMcpServers: vi.fn(async () => ({
      servers: [
        {
          id: 'srv-ha',
          name: 'ha',
          state: 'running',
          description: null,
          wasm: { name: '', version: '', sha256: '' },
          quota: {},
          tools: [],
          registered_at: '2026-12-08T00:00:00Z',
          last_started_at: null,
          last_error: null,
        },
      ],
    })),
    setToolToggle: vi.fn(async (bare: string, enabled: boolean) => {
      calls.toggle.push([bare, enabled]);
      return { bare_name: bare, enabled, disabled_count: 1, disabled: [bare], persisted: true };
    }),
    stopMcpServer: vi.fn(async (id: string) => {
      calls.stop.push(id);
      return {};
    }),
    startMcpServer: vi.fn(async (id: string) => {
      calls.start.push(id);
      return {};
    }),
  },
}));

import { ToolOverviewCard } from '../ToolOverviewCard';

function catalog(overrides: Record<string, unknown> = {}) {
  return {
    count: 5,
    exposed_count: 2,
    disabled_count: 1,
    merged_count: 3,
    toggles_loaded: true,
    by_provider: { mcp: 4, device: 1, wasm: 0 },
    tools: [],
    merged: [
      {
        bare_name: 'web_fetch',
        sources: ['web'],
        names: ['web:web_fetch'],
        provider: 'mcp',
        web_builtin: true,
        user_only: false,
        exposed: true,
        enabled: true,
        description: '抓一个网页',
      },
      {
        // ⚠️ **同名**来自两台服务器 ⇒ ⇒ 折叠成一行、来源两项。
        bare_name: 'light_on',
        sources: ['ha', 'hb'],
        names: ['mcp:ha:light_on', 'mcp:hb:light_on'],
        provider: 'mcp',
        web_builtin: false,
        user_only: false,
        exposed: false,
        enabled: false,
        description: null,
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  calls.listTools.length = 0;
  calls.toggle.length = 0;
  calls.stop.length = 0;
  calls.start.length = 0;
});

describe('ToolOverviewCard：工具总览', () => {
  it('数字来自端脑：5 / 3 / 2 / 1 —— 不是客户端自己数一遍', async () => {
    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getByTestId('tools.total')).toBeInTheDocument());
    expect(screen.getByTestId('tools.total').textContent).toBe('5');
    expect(screen.getByTestId('tools.merged').textContent).toBe('3');
    expect(screen.getByTestId('tools.exposed').textContent).toBe('2');
    expect(screen.getByTestId('tools.disabled').textContent).toBe('1');
  });

  it('合并：同名工具折叠成一行、来源两项 —— 「条目数」与「行数」是两个数', async () => {
    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getByTestId('tools.merged')).toBeInTheDocument());
    // ⚠️ 同名的 `light_on` 只出现**一次**（折叠成一行）。
    expect(screen.getAllByText('light_on')).toHaveLength(1);
    // ⚠️ 两个来源**都在**（ha / hb）。
    expect(screen.getAllByText('ha').length).toBeGreaterThan(0);
    expect(screen.getAllByText('hb').length).toBeGreaterThan(0);
    // ⚠️ 而「注册表条目数」仍然是 5 ⇒ ⇒ 两个数都在 ⇒ 不混成一句。
    expect(screen.getByTestId('tools.total').textContent).toBe('5');
    expect(screen.getByTestId('tools.merged').textContent).toBe('3');
  });

  it('开关是真开关：点一下 ⇒ 真打端脑那个写面 ⇒ 清单重读 ⇒ 「模型看得见」跟着少', async () => {
    const client = await import('../../../lib/telencephalonClient');
    const listTools = vi.mocked(client.telencephalonClient.listTools);
    // ⚠️ 第一读：看得见 2 个；改完之后第二读：看得见 1 个。
    listTools
      .mockResolvedValueOnce(catalog() as never)
      .mockResolvedValueOnce(catalog({ exposed_count: 1, disabled_count: 2 }) as never);

    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getByTestId('tools.exposed')).toBeInTheDocument());
    expect(screen.getByTestId('tools.exposed').textContent).toBe('2');

    const sw = screen.getByRole('switch', { name: 'tools.switchTool:web_fetch' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);

    await waitFor(() => expect(calls.toggle.length).toBe(1));
    expect(calls.toggle[0]).toEqual(['web_fetch', false]);
    // ⚠️ **重读**清单 ⇒ ⇒ 那一格跟着少（不是客户端自己减的）。
    await waitFor(() => expect(screen.getByTestId('tools.exposed').textContent).toBe('1'));
    expect(listTools).toHaveBeenCalledTimes(2);
  });

  it('按 MCP 开关：点那个来源 ⇒ 真打 start/stop ⇒ 不是本地的一个布尔', async () => {
    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getByTestId('tools.merged')).toBeInTheDocument());
    // ⚠️ `ha` 那一台是 running ⇒ ⇒ 点它 ⇒ ⇒ 停它。
    fireEvent.click(screen.getByRole('button', { name: 'tools.switchServer:ha' }));
    await waitFor(() => expect(calls.stop.length).toBe(1));
    expect(calls.stop[0]).toBe('srv-ha');
    expect(calls.start.length).toBe(0);
  });

  it('父页面说「MCP 世界变了」⇒ ⇒ 本卡重读清单（卡与下面那份列表不会说两样）', async () => {
    const client = await import('../../../lib/telencephalonClient');
    const listTools = vi.mocked(client.telencephalonClient.listTools);
    const { rerender } = render(<ToolOverviewCard revision={0} />);
    await waitFor(() => expect(screen.getByTestId('tools.total')).toBeInTheDocument());
    expect(listTools).toHaveBeenCalledTimes(1);
    // ⚠️ **承重**：父页面动过 MCP 世界（停/启了一台）⇒ ⇒ 本卡必须重读
    //    ⇒ ⇒ 不重读 ⇒ ⇒ 卡上留着旧数字 ⇒ ⇒ 而端脑已经是新数字
    //    ⇒ ⇒ 两处说法不一样 ⇒ ⇒ **失败长得像成功**。
    rerender(<ToolOverviewCard revision={1} />);
    await waitFor(() => expect(listTools).toHaveBeenCalledTimes(2));
  });

  it('服务器清单读不到 ⇒ ⇒ 出声 ⇒ ⇒ 不装成「没有服务器」（那一格不许静悄悄消失）', async () => {
    const client = await import('../../../lib/telencephalonClient');
    vi.mocked(client.telencephalonClient.listMcpServers).mockRejectedValueOnce(
      new Error('telencephalon 401: {"error":"telencephalon_door_closed"}'),
    );
    render(<ToolOverviewCard />);
    // ⚠️ **承重**：服务器清单在 **admin 门**后面、工具清单在**读门**后面
    //    ⇒ ⇒ 只拿得到读门钥匙时 ⇒ ⇒ 服务器清单那一半 401 ⇒ ⇒
    //    以前 `setServers([])` ⇒ ⇒ 「按 MCP 开关」那一格**整个没了、
    //    而卡面不出一声** ⇒ ⇒ 「读不到」被画成「没有」⇒ ⇒
    //    **失败长得像成功** ⇒ ⇒ 现在必须**出声**。
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.getAllByText('tools.serversUnread').length).toBeGreaterThan(0);
    // ⚠️ **端脑原话**要带出去（不许只说「读不到」）
    expect(screen.getAllByText(/telencephalon_door_closed/).length).toBeGreaterThan(0);
    // ⚠️ 而**清单那一半照旧说话**（服务器清单读不到 ⇒ 不许把工具数也抹掉）
    expect(screen.getByTestId('tools.total').textContent).toBe('5');
  });

  it('读不到 ≠ 0：清单读不到 ⇒ 出错条 ⇒ 不画「0 个工具」', async () => {
    const client = await import('../../../lib/telencephalonClient');
    vi.mocked(client.telencephalonClient.listTools).mockRejectedValueOnce(
      new Error('telencephalon 503: tool_registry_unreachable'),
    );
    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByText(/tool_registry_unreachable/)).toBeInTheDocument();
    // ⚠️ **没有**「0 个工具」这一格。
    expect(screen.queryByTestId('tools.total')).toBeNull();
  });

  it('启停名单没读到 ⇒ 单独一行提醒（开关那一格不可信）', async () => {
    const client = await import('../../../lib/telencephalonClient');
    vi.mocked(client.telencephalonClient.listTools).mockResolvedValueOnce(
      catalog({ toggles_loaded: false }) as never,
    );
    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.getAllByText('tools.togglesUnread').length).toBeGreaterThan(0);
  });

  // ⚠️ **承重**：**动作失败**不许拿「清单读不到」顶替
  //（2026-12-08 真浏览器实测撞出来的）。
  it('动作失败 ⇒ ⇒ 说的是「这次改动没生效」⇒ ⇒ 不许说成「清单读不到」', async () => {
    const client = await import('../../../lib/telencephalonClient');
    vi.mocked(client.telencephalonClient.setToolToggle).mockRejectedValueOnce(
      new Error('telencephalon 401: {"error":"telencephalon_door_closed","door":"admin"}'),
    );
    render(<ToolOverviewCard />);
    await waitFor(() => expect(screen.getByTestId('tools.total')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('switch', { name: 'tools.switchTool:web_fetch' }));
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));

    // ⚠️ **承重**：说的是**动作**失败 ⇒ ⇒ 而**不是**「清单读不到」
    //（只拿读门钥匙时写门 401 ⇒ ⇒ 清单那四个数**明明照旧**）。
    expect(screen.getAllByText('tools.actionFailed').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('tools.loadFailed')).toHaveLength(0);
    // ⚠️ **端脑原话**要带出去（门型、路径都在里面）
    expect(screen.getAllByText(/telencephalon_door_closed/).length).toBeGreaterThan(0);
    // ⚠️ 清单那一半**照旧说真话**（读到了就还是那四个数）
    expect(screen.getByTestId('tools.total').textContent).toBe('5');
    expect(screen.getByTestId('tools.exposed').textContent).toBe('2');
  });
});
