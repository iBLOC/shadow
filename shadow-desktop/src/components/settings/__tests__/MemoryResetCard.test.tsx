import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryResetCard,
  RESET_CONFIRM_PHRASE_ZH,
  RESET_CONFIRM_PHRASE_EN,
  isResetConfirmed,
} from '../MemoryResetCard';
import { telencephalonClient } from '../../../lib/telencephalonClient';
import type { MemoryResetOutcome } from '../../../lib/telencephalonClient';

// ⚠️ stub 还原纪律（与仓库其它 vitest 同一条）：不还原会泄漏给同 worker
// 的后续文件 ⇒ 失败长得像成功。
afterEach(() => {
  vi.restoreAllMocks();
});

// ⚠️ 全局 setup 把 `react-i18next` 的 `t` 做成**键透传** ⇒ 断言里用的是键名。

function outcome(patch: Partial<MemoryResetOutcome> = {}): MemoryResetOutcome {
  return {
    tenant: 'persona-x',
    deleted_memories: 0,
    failed_memories: 0,
    deleted_triples: 0,
    failed_triples: 0,
    deleted_graph_nodes: 0,
    failed_graph_nodes: 0,
    capped: false,
    ...patch,
  };
}

/** 那个「完全重置」按钮 —— 用它的可访问名找（文案是键透传）。 */
function resetButton(): HTMLElement {
  return screen.getByRole('button', { name: /settings\.memoryReset\.action/i });
}

describe('MemoryResetCard（完全重置所有记忆）', () => {
  it('没打口令 ⇒ 按钮不许亮，端脑一次都没被叫', async () => {
    const reset = vi.spyOn(telencephalonClient.neuron, 'resetAllMemories');

    render(<MemoryResetCard />);

    expect(resetButton()).toBeDisabled();
    await userEvent.click(resetButton());
    expect(reset).not.toHaveBeenCalled();
  });

  it('打了「完全重置」⇒ 按钮才亮，端脑收到**逐字**那一句', async () => {
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockResolvedValue(outcome({ deleted_memories: 7 }));

    render(<MemoryResetCard />);
    const input = screen.getByRole('textbox');
    await userEvent.type(input, RESET_CONFIRM_PHRASE_ZH);

    expect(resetButton()).toBeEnabled();
    await userEvent.click(resetButton());

    await waitFor(() => expect(reset).toHaveBeenCalledTimes(1));
    // ⚠️ **逐字**（服务端也只认逐字）⇒ ⇒ 客户端不许自己改写它。
    expect(reset).toHaveBeenCalledWith(RESET_CONFIRM_PHRASE_ZH);
    expect(screen.getByText('settings.memoryReset.result')).toBeInTheDocument();
  });

  it('「差不多」的口令不算数（少字 / 大小写不同）⇒ 按钮仍不许亮', async () => {
    const reset = vi.spyOn(telencephalonClient.neuron, 'resetAllMemories');

    render(<MemoryResetCard />);
    const input = screen.getByRole('textbox');

    await userEvent.type(input, '重置');
    expect(resetButton()).toBeDisabled();

    await userEvent.clear(input);
    await userEvent.type(input, RESET_CONFIRM_PHRASE_EN.toLowerCase());
    expect(resetButton()).toBeDisabled();

    expect(reset).not.toHaveBeenCalled();
  });

  it('英文那句（RESET ALL）也能触发 ⇒ 英文界面下不用打中文', async () => {
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockResolvedValue(outcome());

    render(<MemoryResetCard />);
    await userEvent.type(screen.getByRole('textbox'), RESET_CONFIRM_PHRASE_EN);
    await userEvent.click(resetButton());

    await waitFor(() => expect(reset).toHaveBeenCalledWith(RESET_CONFIRM_PHRASE_EN));
  });

  it('有没删掉的 ⇒ 必须说「还有没删掉」，不许显示成「已清空」', async () => {
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockResolvedValue(outcome({ deleted_memories: 12, failed_memories: 3 }));

    render(<MemoryResetCard />);
    await userEvent.type(screen.getByRole('textbox'), RESET_CONFIRM_PHRASE_ZH);
    await userEvent.click(resetButton());

    // ⚠️ 替身真被调用过（2026-12-04：这条原来把 spy 装上就丢 ⇒ 外面拿不到那个 mock
    //    ⇒ 闸判「替身空转」；注入式实测它**不是恒绿**〔改掉 mock 的结果 ⇒ 用例红〕
    //    ⇒ ⇒ 真正的缺口是「没人证明替身走过这条路」⇒ ⇒ 这里把 spy 留下来并断言它被调用。
    await waitFor(() => expect(reset).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText('settings.memoryReset.partial'),
    ).toBeInTheDocument();
    // ⚠️ **失败不许长得像成功** —— 「已清空」那一行不许同时出现。
    expect(screen.queryByText('settings.memoryReset.result')).toBeNull();
  });

  it('端脑报错 ⇒ 如实说「清不掉」，不许说成清空了', async () => {
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockRejectedValue(
        new Error('telencephalon 401: missing or invalid admin token'),
      );

    render(<MemoryResetCard />);
    await userEvent.type(screen.getByRole('textbox'), RESET_CONFIRM_PHRASE_ZH);
    await userEvent.click(resetButton());

    // ⚠️ 同上：失败那一格也要证明「真的叫过端脑」⇒ ⇒ spy 留下来 ＋ 断言它被调用。
    await waitFor(() => expect(reset).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'settings.memoryReset.failed',
    );
    expect(screen.queryByText('settings.memoryReset.result')).toBeNull();
    expect(screen.queryByText('settings.memoryReset.empty')).toBeNull();
  });

  it('口令判定：只有那两句逐字算数', () => {
    expect(isResetConfirmed(RESET_CONFIRM_PHRASE_ZH)).toBe(true);
    expect(isResetConfirmed(RESET_CONFIRM_PHRASE_EN)).toBe(true);
    expect(isResetConfirmed('  ' + RESET_CONFIRM_PHRASE_ZH + '  ')).toBe(true);
    expect(isResetConfirmed('reset all')).toBe(false);
    expect(isResetConfirmed('完全重置。')).toBe(false);
    expect(isResetConfirmed('')).toBe(false);
    expect(isResetConfirmed('   ')).toBe(false);
  });
});
