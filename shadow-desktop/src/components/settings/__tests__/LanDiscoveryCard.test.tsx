// @vitest-environment jsdom
/**
 * 「局域网大脑发现」卡片 —— 四条钉死：
 *
 * ① 读到的开关回填出来（默认**关** —— 默认姿态是回环，不是局域网）；
 * ② 保存 ⇒ 命令带 `enabled` 实参发出去，且「重启后生效」说出来；
 * ③ Rust 侧报错 ⇒ **说出来**（不吞 —— 吞了就是「点了保存没反应」）；
 * ④ web 构建（命令不可用）⇒ 表照常渲染、保存**明确报**不可用。
 *
 * ⚠️ 与 `ZitiClientCard.test.tsx` 同一族纪律：**加载错与保存错分开**
 * （保存失败时表必须留着能改了重试）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const invokeState = vi.hoisted(() => ({
  stored: { enabled: false } as Record<string, unknown>,
  invokeCalls: [] as Array<{ cmd: string; args?: Record<string, unknown> }>,
  failNextSaveWith: null as string | null,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock('../../../lib/tauriSafe', () => ({
  safeInvoke: async (cmd: string) => {
    if (cmd === 'lan_discovery_get_config') return invokeState.stored;
    throw new Error('unexpected command: ' + cmd);
  },
  safeInvokeOrThrow: async (cmd: string, args?: Record<string, unknown>) => {
    invokeState.invokeCalls.push({ cmd, args });
    if (cmd === 'set_lan_discovery_enabled') {
      if (invokeState.failNextSaveWith) {
        const msg = invokeState.failNextSaveWith;
        invokeState.failNextSaveWith = null;
        throw new Error(msg);
      }
      invokeState.stored = { enabled: Boolean(args?.enabled) };
      return invokeState.stored;
    }
    throw new Error('unexpected command: ' + cmd);
  },
}));

import { LanDiscoveryCard } from '../LanDiscoveryCard';
import {
  DEFAULT_LAN_DISCOVERY_CONFIG,
  getLanDiscoveryConfig,
  setLanDiscoveryEnabled,
} from '../../../lib/lanDiscoveryConfig';

beforeEach(() => {
  invokeState.stored = { enabled: false };
  invokeState.invokeCalls = [];
  invokeState.failNextSaveWith = null;
});

describe('LanDiscoveryCard —— 「局域网大脑发现」的开关', () => {
  it('① 默认是关的（默认姿态＝回环，不是局域网）', async () => {
    render(<LanDiscoveryCard />);
    await waitFor(() =>
      expect(screen.getByTestId('lan-discovery-enabled')).not.toBeChecked(),
    );
    expect(screen.getByTestId('lan-discovery-badge').textContent).toBe(
      'settings.lanDiscovery.badgeOff',
    );
  });

  it('①b 库层：读回来的开关是布尔（producer 的形状）', async () => {
    invokeState.stored = { enabled: true };
    const read = await getLanDiscoveryConfig();
    expect(read.enabled).toBe(true);
    expect(DEFAULT_LAN_DISCOVERY_CONFIG.enabled).toBe(false);
  });

  it('② 保存 ⇒ 命令带 enabled 实参，且「重启后生效」说出来', async () => {
    const user = userEvent.setup();
    render(<LanDiscoveryCard />);
    await waitFor(() => screen.getByTestId('lan-discovery-enabled'));

    await user.click(screen.getByTestId('lan-discovery-enabled'));
    await user.click(screen.getByTestId('lan-discovery-save'));

    await waitFor(() => expect(screen.getByTestId('lan-discovery-saved')).toBeTruthy());
    const save = invokeState.invokeCalls.find((c) => c.cmd === 'set_lan_discovery_enabled');
    expect(save).toBeTruthy();
    expect(save?.args).toEqual({ enabled: true });
  });

  it('②b 库层：保存的回包带值（存完开关不许被清回「关」）', async () => {
    const written = await setLanDiscoveryEnabled(true);
    expect(written.enabled).toBe(true);
  });

  it('③ Rust 报错 ⇒ 说出来（不吞）且不出「已保存」', async () => {
    const user = userEvent.setup();
    render(<LanDiscoveryCard />);
    await waitFor(() => screen.getByTestId('lan-discovery-enabled'));

    invokeState.failNextSaveWith = '这台机器没有可用的配置目录';
    await user.click(screen.getByTestId('lan-discovery-enabled'));
    await user.click(screen.getByTestId('lan-discovery-save'));

    await waitFor(() =>
      expect(screen.getByTestId('lan-discovery-error').textContent).toContain(
        '配置目录',
      ),
    );
    expect(screen.queryByTestId('lan-discovery-saved')).toBeNull();
  });

  it('④ web 构建（命令不可用）⇒ 表照常渲染；保存明确报不可用', async () => {
    const user = userEvent.setup();
    render(<LanDiscoveryCard />);
    await waitFor(() => screen.getByTestId('lan-discovery-enabled'));

    invokeState.failNextSaveWith =
      'Tauri command "set_lan_discovery_enabled" is not available in the web build';
    await user.click(screen.getByTestId('lan-discovery-save'));
    await waitFor(() =>
      expect(screen.getByTestId('lan-discovery-error').textContent).toContain(
        'not available in the web build',
      ),
    );
  });

  it('⑤ 明文 HTTP 的警示必须在界面上（LAN 直连的凭据在网内可见）', async () => {
    render(<LanDiscoveryCard />);
    await waitFor(() => screen.getByTestId('lan-discovery-enabled'));
    expect(screen.getByText('settings.lanDiscovery.securityHint')).toBeTruthy();
    expect(screen.getByText('settings.lanDiscovery.credentialHint')).toBeTruthy();
  });
});
