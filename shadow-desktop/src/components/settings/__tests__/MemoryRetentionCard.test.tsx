import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRetentionCard } from '../MemoryRetentionCard';
import { telencephalonClient } from '../../../lib/telencephalonClient';
import type { ConfigEntry } from '../../../lib/telencephalonClient';

// ⚠️ stub 还原纪律（与仓库其它 vitest 同一条）：不还原会泄漏给同 worker
// 的后续文件 ⇒ 失败长得像成功。
afterEach(() => {
  vi.restoreAllMocks();
});

// ⚠️ 全局 setup 把 `react-i18next` 的 `t` 做成**键透传** ⇒ 断言里用的是键名。

function entry(key: string, value: unknown, secret = false): ConfigEntry {
  return { key, value, secret };
}

function mockSection(entries: ConfigEntry[]) {
  return vi
    .spyOn(telencephalonClient.neuron, 'configSection')
    .mockResolvedValue({ section: 'memory', entries, applies_when: 'now' });
}

describe('MemoryRetentionCard（记忆保留）', () => {
  it('配过 30 天 ⇒ 读回来显示 30，并标「已启用」', async () => {
    const read = mockSection([entry('retention_days', 30)]);

    render(<MemoryRetentionCard />);

    const input = (await screen.findByRole('spinbutton')) as HTMLInputElement;
    expect(input.value).toBe('30');
    expect(screen.getByText('settings.memoryRetention.enabled')).toBeInTheDocument();
    // ⚠️ 替身真被调用过（不许「装配了读数但没人证明走了这条路径」）。
    expect(read).toHaveBeenCalledWith('memory');
  });

  it('没配 ⇒ 输入框空 ＋ 标「未启用」＋ 写着「留空＝永不自动忘记」', async () => {
    mockSection([]);

    render(<MemoryRetentionCard />);

    const input = (await screen.findByRole('spinbutton')) as HTMLInputElement;
    expect(input.value).toBe('');
    expect(screen.getByText('settings.memoryRetention.disabled')).toBeInTheDocument();
    expect(
      screen.getByText('settings.memoryRetention.emptyMeansNever'),
    ).toBeInTheDocument();
  });

  it('填 30 保存 ⇒ 写的是**数字** 30（不是字符串「30」）', async () => {
    mockSection([]);
    const put = vi
      .spyOn(telencephalonClient.neuron, 'putConfig')
      .mockResolvedValue({ applied: 'now' } as never);

    render(<MemoryRetentionCard />);
    const input = await screen.findByRole('spinbutton');
    await userEvent.type(input, '30');
    await userEvent.click(screen.getByRole('button', { name: /settings.memoryRetention.save/i }));

    await waitFor(() => expect(put).toHaveBeenCalled());
    // ⚠️ 端脑那一格解析数字与数字串都认 ⇒ 但**写面**必须给数字（形状一致）。
    expect(put).toHaveBeenCalledWith('memory', 'retention_days', 30);
    expect(screen.getByText('settings.memoryRetention.saved')).toBeInTheDocument();
  });

  it('留空保存 ⇒ 删掉那一格（空 ＝ 永不自动忘记，不是写 0）', async () => {
    mockSection([entry('retention_days', 30)]);
    const del = vi
      .spyOn(telencephalonClient.neuron, 'deleteConfig')
      .mockResolvedValue({ removed: true } as never);
    const put = vi.spyOn(telencephalonClient.neuron, 'putConfig');

    render(<MemoryRetentionCard />);
    const input = (await screen.findByRole('spinbutton')) as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole('button', { name: /settings.memoryRetention.save/i }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('memory', 'retention_days'));
    // ⚠️ **不许**改成 PUT 0 —— 0 在端脑那边也解释成「永不过期」，但盘上多一条
    // 没意义的行 ⇒ ⇒ 「没配」与「配成 0」不该是同一格。
    expect(put).not.toHaveBeenCalled();
  });

  it('非法输入（0）⇒ 就地拒绝、一次写都不发（不许「写下去再说」）', async () => {
    mockSection([]);
    const put = vi.spyOn(telencephalonClient.neuron, 'putConfig');
    const del = vi.spyOn(telencephalonClient.neuron, 'deleteConfig');

    render(<MemoryRetentionCard />);
    const input = await screen.findByRole('spinbutton');
    // ⚠️ 用 `0` 而不是 `abc`：`<input type="number">` 在浏览器/jsdom 里**根本不收**
    //   非数字字符 ⇒ ⇒ 打 `abc` 等于没输入 ⇒ ⇒ 那条断言量到的就不是「非法值被拒」。
    await userEvent.type(input, '0');
    await userEvent.click(screen.getByRole('button', { name: /settings.memoryRetention.save/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'settings.memoryRetention.invalid',
    );
    expect(put).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it('读不到控制面 ⇒ 说「读不到」并给重试，不许画成「未启用」', async () => {
    const read = vi
      .spyOn(telencephalonClient.neuron, 'configSection')
      .mockRejectedValue(
        new Error('telencephalon 503: config centre unavailable'),
      );

    render(<MemoryRetentionCard />);

    // ⚠️ 同上：503 那条路走没走过，得有人证明 ⇒ ⇒ spy 留下来 ＋ 断言它被调用。
    await waitFor(() => expect(read).toHaveBeenCalledWith('memory'));
    expect(
      await screen.findByText('settings.memoryRetention.unreadable'),
    ).toBeInTheDocument();
    // ⚠️ 这一格是全部意义：503 不许画成「没配过」。
    expect(screen.queryByText('settings.memoryRetention.disabled')).toBeNull();
  });
});
