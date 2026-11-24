import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FlowsPage } from '../FlowsPage';

// ⚠️ store 用 vi.hoisted 携带（vi.mock 工厂被提升，引用不到普通顶层变量）。
const store = vi.hoisted(() => ({
  flows: [] as Array<{ id: string; name: string; version: string; is_draft: boolean; tags: string[] }>,
  refreshFlows: vi.fn(),
}));

vi.mock('../../stores/telencephalonStore', () => ({
  useTelencephalonStore: (sel: (s: unknown) => unknown) => sel(store),
}));

const runFlow = vi.hoisted(() => vi.fn());
const resumeFlow = vi.hoisted(() => vi.fn());

vi.mock('../../lib/telencephalonClient', () => ({
  telencephalonClient: { runFlow, resumeFlow },
}));

function flow(overrides: Partial<{ id: string; name: string; version: string; tags: string[] }> = {}) {
  return {
    id: overrides.id ?? 'flow-1',
    name: overrides.name ?? 'daily-brief',
    version: overrides.version ?? '3',
    is_draft: false,
    tags: overrides.tags ?? ['morning'],
  };
}

// ⚠️ 全局 setup 的 t 是键透传 ⇒ 断言里用键名（与仓库测试同一约定）。
beforeEach(() => {
  store.flows = [];
  store.refreshFlows.mockReset();
  runFlow.mockReset();
  resumeFlow.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FlowsPage（思维定式）', () => {
  it('空态：无流程时显示空态（标题＋提示），且挂载即拉取一次刷新', () => {
    render(<FlowsPage />);
    expect(screen.getByText('flows.emptyTitle')).toBeInTheDocument();
    expect(screen.getByText('flows.emptyHint')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(store.refreshFlows).toHaveBeenCalledTimes(1);
  });

  it('有流程：表格渲染名称/版本/标签，刷新按钮再拉一次', async () => {
    store.flows = [flow()];
    render(<FlowsPage />);

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('daily-brief')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('morning')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'flows.refresh' }));
    expect(store.refreshFlows).toHaveBeenCalledTimes(2); // 挂载 1 ＋ 手动 1
  });

  it('点运行 ⇒ runFlow 按 **id** 调用并把 outputs 回显出来', async () => {
    store.flows = [flow()];
    // ⚠️ **2026-11-19 P3**：回包是**结构化 outcome**（以前是裸 outputs），
    // 且调用**按 id**（以前按名字 ⇒ ⇒ 服务端没有那条路由 ⇒ ⇒ 404）。
    runFlow.mockResolvedValue({
      status: 'completed',
      outputs: { summary: 'ok-morning' },
    });
    render(<FlowsPage />);

    await userEvent.click(screen.getByRole('button', { name: 'flows.run' }));

    await waitFor(() => expect(runFlow).toHaveBeenCalledTimes(1));
    expect(runFlow).toHaveBeenCalledWith('flow-1', { example: 'input' });
    await waitFor(() =>
      expect(screen.getByText(/summary/)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getByText(/ok-morning/)).toBeInTheDocument(),
    );
  });

  it('运行暂停 ⇒ 界面给「在等什么」＋「回答/放弃」两半（不显示成产出）', async () => {
    store.flows = [flow()];
    // ⚠️ **暂停不是失败** —— 它有**自己的结局** ⇒ ⇒ 界面要把它显示成
    // 「暂停等回答」，而不是把 `outputs` 显示成 undefined/空。
    runFlow.mockResolvedValue({
      status: 'paused',
      outputs: null,
      requestedInput: {
        id: 'int-abc-123',
        reason: 'human_input',
        message: '批准这次写库吗？',
      },
    });
    render(<FlowsPage />);

    await userEvent.click(screen.getByRole('button', { name: 'flows.run' }));

    // ⚠️ 「在等什么」＝ 那句人话（⚠️ 用 getAllByText：暂停面板与结果框
    //    各渲染一次 ⇒ getByText 会因「多个匹配」炸 ⇒ ⇒ 断言**存在**，不钉次数）。
    await waitFor(() =>
      expect(screen.getAllByText(/批准这次写库吗？/).length).toBeGreaterThan(0),
    );
    // ⚠️ **暂停不是产出** ⇒ ⇒ 那一格不许显示成 `outputs`。
    expect(screen.queryByText(/summary/)).not.toBeInTheDocument();
    // ⚠️ 暂停给了「回答/放弃」两半 ⇒ ⇒ 用户有下一步可做（不是死路）。
    expect(screen.getByRole('button', { name: 'flows.answer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'flows.abandon' })).toBeInTheDocument();
  });

  it('运行暂停但没带 message ⇒ 落回那句「暂停等回答」的标签（不许空白）', async () => {
    store.flows = [flow()];
    runFlow.mockResolvedValue({
      status: 'paused',
      outputs: null,
      requestedInput: { id: 'int-xyz-789', reason: 'human_input' },
    });
    render(<FlowsPage />);

    await userEvent.click(screen.getByRole('button', { name: 'flows.run' }));

    // ⚠️ 没有 message ⇒ ⇒ 界面得**说清这是暂停**（落回标签），
    //    不许渲染成一片空白（失败长得像成功那一族）。
    await waitFor(() =>
      expect(screen.getAllByText(/flows\.paused/).length).toBeGreaterThan(0),
    );
  });

  it('运行失败 ⇒ 错误原话回显（不静默）', async () => {
    store.flows = [flow()];
    runFlow.mockRejectedValue(new Error('brain offline'));
    render(<FlowsPage />);

    await userEvent.click(screen.getByRole('button', { name: 'flows.run' }));

    await waitFor(() => expect(screen.getByText(/brain offline/)).toBeInTheDocument());
  });

  // ⚠️ **2026-11-20**：按钮在 ≠ 回答发得出去 ⇒ ⇒ 这一条量的是**那一发**
  //   （键盘入框 → 点回答 → `resumeFlow` 带着**那枚 id** 与回答被调用）。
  it('暂停 ⇒ 回答 ⇒ resumeFlow 带着**那枚 id**与回答被调用（钥匙逐字带回去）', async () => {
    store.flows = [flow()];
    runFlow.mockResolvedValue({
      status: 'paused',
      outputs: null,
      requestedInput: {
        id: 'int-abc-123',
        reason: 'human_input',
        message: '批准这次写库吗？',
      },
    });
    resumeFlow.mockResolvedValue({
      status: 'completed',
      outputs: { summary: 'written' },
    });
    render(<FlowsPage />);

    await userEvent.click(screen.getByRole('button', { name: 'flows.run' }));
    await waitFor(() => expect(runFlow).toHaveBeenCalledTimes(1));

    await userEvent.type(screen.getByPlaceholderText('flows.answerPlaceholder'), 'yes');
    await userEvent.click(screen.getByRole('button', { name: 'flows.answer' }));

    await waitFor(() => expect(resumeFlow).toHaveBeenCalledTimes(1));
    // ⚠️ **那枚 id 必须逐字带回去** —— 现编一枚 ⇒ ⇒ 服务端 404（「答的不是那一次」）。
    expect(resumeFlow).toHaveBeenCalledWith('flow-1', 'int-abc-123', 'resolved', 'yes');
    // ⚠️ 答完 ⇒ ⇒ 结局显示成产出（不是还停在暂停）。
    await waitFor(() => expect(screen.getByText(/written/)).toBeInTheDocument());
  });

  it('暂停 ⇒ 放弃 ⇒ resumeFlow 带 `cancelled`（不是答了）', async () => {
    store.flows = [flow()];
    runFlow.mockResolvedValue({
      status: 'paused',
      outputs: null,
      requestedInput: { id: 'int-abc-123', reason: 'human_input', message: '批准这次写库吗？' },
    });
    resumeFlow.mockResolvedValue({ status: 'cancelled', outputs: null });
    render(<FlowsPage />);

    await userEvent.click(screen.getByRole('button', { name: 'flows.run' }));
    await waitFor(() => expect(runFlow).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: 'flows.abandon' }));

    await waitFor(() => expect(resumeFlow).toHaveBeenCalledTimes(1));
    expect(resumeFlow).toHaveBeenCalledWith('flow-1', 'int-abc-123', 'cancelled', undefined);
  });
});
