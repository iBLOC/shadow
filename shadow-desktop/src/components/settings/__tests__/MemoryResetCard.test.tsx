import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryResetCard,
  RESET_CONFIRM_PHRASE_ZH,
  RESET_CONFIRM_PHRASE_EN,
  WIPE_CONFIRM_PHRASE_ZH,
  isResetConfirmed,
  isWipeConfirmed,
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

/** 五行的「清理」按钮（顺序＝记忆/人脸/声纹/文件/全部清理）。 */
function rowButtons(): HTMLElement[] {
  return screen.getAllByRole('button', { name: /settings\.memoryWipe\.action/i });
}

/** 打开第 [index] 行的确认弹窗。 */
async function openDialog(user: ReturnType<typeof userEvent.setup>, index: number) {
  await user.click(rowButtons()[index]);
  // 弹窗里的输入框（整卡此时唯一的 textbox）。
  return screen.getByRole('textbox');
}

async function confirmInDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getByRole('button', { name: /settings\.memoryWipe\.confirmDelete/i })
  );
}

describe('MemoryResetCard（分格清理）', () => {
  it('没打对口令 ⇒ 确定钮不许亮，一次都没发（wipe 格不认「完全重置」对）', async () => {
    const user = userEvent.setup();
    const wipe = vi.spyOn(telencephalonClient.neuron, 'wipeFaces');

    render(<MemoryResetCard />);

    await openDialog(user, 1); // 人脸那一格。
    await user.type(screen.getByRole('textbox'), RESET_CONFIRM_PHRASE_ZH);

    const confirm = screen.getByRole('button', {
      name: /settings\.memoryWipe\.confirmDelete/i,
    });
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(wipe).not.toHaveBeenCalled();
  });

  it('人脸格打了「完全删除」⇒ 海马体收到租户＋**逐字**那句', async () => {
    const user = userEvent.setup();
    const wipe = vi
      .spyOn(telencephalonClient.neuron, 'wipeFaces')
      .mockResolvedValue({ tenant: 'persona-x', wiped: 2 });
    vi.spyOn(telencephalonClient, 'getIdentity').mockResolvedValue({
      identified: true,
      persona: 'persona-x',
      principal: 'p1',
      device: 'd1',
      personas: [],
    } as Awaited<ReturnType<typeof telencephalonClient.getIdentity>>);

    render(<MemoryResetCard />);
    await openDialog(user, 1);
    await user.type(screen.getByRole('textbox'), WIPE_CONFIRM_PHRASE_ZH);
    expect(
      screen.getByRole('button', { name: /settings\.memoryWipe\.confirmDelete/i })
    ).toBeEnabled();
    await confirmInDialog(user);

    await waitFor(() => expect(wipe).toHaveBeenCalledTimes(1));
    // ⚠️ **逐字**（服务端只认逐字）⇒ ⇒ 客户端不许自己改写它。
    expect(wipe).toHaveBeenCalledWith('persona-x', WIPE_CONFIRM_PHRASE_ZH);
    expect(
      await screen.findByText('settings.memoryWipe.result')
    ).toBeInTheDocument();
  });

  it('记忆格认「完全重置」对 ⇒ 发的是那句原话；失败照实说', async () => {
    const user = userEvent.setup();
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockResolvedValue(outcome({ deleted_memories: 12, failed_memories: 3 }));
    vi.spyOn(telencephalonClient, 'getIdentity').mockResolvedValue({
      identified: false,
      persona: null,
      principal: null,
      device: 'd1',
      personas: [],
    } as Awaited<ReturnType<typeof telencephalonClient.getIdentity>>);

    render(<MemoryResetCard />);
    await openDialog(user, 0);
    await user.type(screen.getByRole('textbox'), RESET_CONFIRM_PHRASE_ZH);
    await confirmInDialog(user);

    await waitFor(() => expect(reset).toHaveBeenCalledTimes(1));
    expect(reset).toHaveBeenCalledWith(RESET_CONFIRM_PHRASE_ZH);
    expect(
      await screen.findByText('settings.memoryReset.partial')
    ).toBeInTheDocument();
    expect(screen.queryByText('settings.memoryReset.result')).toBeNull();
  });

  it('「全部清理」＝ 串着调四格（不是另一条魔法路径）', async () => {
    const user = userEvent.setup();
    const wipeFaces = vi
      .spyOn(telencephalonClient.neuron, 'wipeFaces')
      .mockResolvedValue({ tenant: 'persona-x', wiped: 2 });
    const wipeVoiceprints = vi
      .spyOn(telencephalonClient.neuron, 'wipeVoiceprints')
      .mockResolvedValue({ tenant: 'persona-x', wiped: 1 });
    const wipeDocuments = vi
      .spyOn(telencephalonClient.neuron, 'wipeDocuments')
      .mockResolvedValue({ tenant: 'persona-x', wiped: 4 });
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockResolvedValue(outcome({ deleted_memories: 7 }));
    vi.spyOn(telencephalonClient, 'getIdentity').mockResolvedValue({
      identified: true,
      persona: 'persona-x',
      principal: 'p1',
      device: 'd1',
      personas: [],
    } as Awaited<ReturnType<typeof telencephalonClient.getIdentity>>);

    render(<MemoryResetCard />);
    await openDialog(user, 4);
    await user.type(screen.getByRole('textbox'), WIPE_CONFIRM_PHRASE_ZH);
    await confirmInDialog(user);

    await waitFor(() => expect(reset).toHaveBeenCalledTimes(1));
    expect(wipeFaces).toHaveBeenCalledTimes(1);
    expect(wipeVoiceprints).toHaveBeenCalledTimes(1);
    expect(wipeDocuments).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledWith(WIPE_CONFIRM_PHRASE_ZH);
    expect(
      await screen.findByText('settings.memoryWipe.result')
    ).toBeInTheDocument();
  });

  it('英文那句（RESET ALL）在记忆格也能触发 ⇒ 英文界面下不用打中文', async () => {
    const user = userEvent.setup();
    const reset = vi
      .spyOn(telencephalonClient.neuron, 'resetAllMemories')
      .mockResolvedValue(outcome());

    render(<MemoryResetCard />);
    await openDialog(user, 0);
    await user.type(screen.getByRole('textbox'), RESET_CONFIRM_PHRASE_EN);
    await confirmInDialog(user);

    await waitFor(() => expect(reset).toHaveBeenCalledWith(RESET_CONFIRM_PHRASE_EN));
  });

  it('口令判定：两对各自逐字算数，互不串格', () => {
    expect(isResetConfirmed(RESET_CONFIRM_PHRASE_ZH)).toBe(true);
    expect(isResetConfirmed(RESET_CONFIRM_PHRASE_EN)).toBe(true);
    expect(isResetConfirmed('reset all')).toBe(false);
    expect(isResetConfirmed('完全删除')).toBe(false);
    expect(isWipeConfirmed(WIPE_CONFIRM_PHRASE_ZH)).toBe(true);
    expect(isWipeConfirmed('delete all')).toBe(false);
    expect(isWipeConfirmed('完全重置')).toBe(false);
    expect(isWipeConfirmed('')).toBe(false);
    expect(isResetConfirmed('   ')).toBe(false);
  });
});
