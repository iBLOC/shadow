// @vitest-environment jsdom
/**
 * 设备发现页的**零信任门控** —— 三条钉死（2026-12-04）。
 *
 * 用户逐字：「只有有了零信任才有设备发现，否则就只有本机」⇒ ⇒
 *
 * ① **零信任没开** ⇒ 不自动扫描、没有「手动添加」、没有扫描按钮，只说清**为什么**；
 * ② **零信任开了** ⇒ 那一格全在（进面即扫、有扫描按钮、有手动添加）；
 * ③ **还在读（加载中）** ⇒ **按不可用处理**（fail-closed）——
 *    「还没判」不许被画成「可以」。
 *
 * ⚠️ 深链进来同样受门控（门在组件里，不在导航里）⇒ ⇒ 本文件直接渲染组件，
 * 钉的就是**深链那一格**。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const state = vi.hoisted(() => ({
  zeroTrustEnabled: false,
  // true = 配置那一格永远不落地（「还在读」）。
  pending: false,
  calls: [] as string[],
}));

vi.mock('../../lib/tauriSafe', () => ({
  safeInvoke: async (cmd: string) => {
    state.calls.push(cmd);
    if (cmd === 'ziti_client_get_config') {
      if (state.pending) {
        // ⚠️ 永远不落地 ⇒ ⇒ 「还在读」那一态。
        return new Promise(() => {});
      }
      return { enabled: state.zeroTrustEnabled, identity_path: '', service: '' };
    }
    if (cmd === 'ziti_client_runtime_mode') return state.zeroTrustEnabled;
    if (cmd === 'discover_resonance') return [];
    return undefined;
  },
  safeInvokeOrThrow: async () => ({}),
}));

import { DiscoveryPage } from '../DiscoveryPage';

beforeEach(() => {
  state.zeroTrustEnabled = false;
  state.pending = false;
  state.calls = [];
});

/** 扫过没有（共鸣那条 discover 命令）。 */
function scanned(): boolean {
  return state.calls.includes('discover_resonance');
}

describe('DiscoveryPage —— 设备发现只在零信任开启时可用', () => {
  it('① 零信任没开 ⇒ 不扫描、没有扫描按钮、没有「手动添加」，只说清为什么', async () => {
    state.zeroTrustEnabled = false;
    render(<DiscoveryPage />);

    const notice = await screen.findByTestId('discovery-zero-trust-required');
    expect(notice).toBeInTheDocument();
    // ⚠️ **状态可判**（机器不看文案）⇒ ⇒ data-state 写死这一档。
    expect(notice.getAttribute('data-state')).toBe('disabled');
    expect(screen.getByText('discovery.zeroTrustRequired')).toBeInTheDocument();

    // 没有扫描按钮（页头那颗 + 空态那颗，都不许在）。
    expect(screen.queryByRole('button', { name: 'discovery.startScan' })).toBeNull();
    // 没有「手动添加」。
    expect(screen.queryByRole('button', { name: 'discovery.manualAdd' })).toBeNull();

    // ⚠️ **不许后台照扫**（把按钮藏起来、后台照扫 ⇒ ⇒「看不见」但仍在做）。
    await waitFor(() => expect(scanned()).toBe(false));
  });

  it('② 零信任开了 ⇒ 那一格全在（进面即扫、有扫描按钮、有手动添加）', async () => {
    state.zeroTrustEnabled = true;
    render(<DiscoveryPage />);

    // 进面即拉（第一次扫描）。
    await waitFor(() => expect(scanned()).toBe(true));
    // 没有「不可用」那一行。
    expect(screen.queryByTestId('discovery-zero-trust-required')).toBeNull();
    // 扫描按钮在（空态那颗）＋ 手动添加在。
    expect(screen.getAllByRole('button', { name: 'discovery.startScan' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'discovery.manualAdd' })).toBeInTheDocument();
  });

  it('③ 还在读（加载中）⇒ 按不可用处理（fail-closed），不许先放开', async () => {
    state.pending = true;
    render(<DiscoveryPage />);

    const notice = await screen.findByTestId('discovery-zero-trust-required');
    // ⚠️ 「还没判」这一档与「判了 ⇒ 关」那一档**分开**（不是一个意思）。
    expect(notice.getAttribute('data-state')).toBe('loading');
    expect(screen.queryByRole('button', { name: 'discovery.startScan' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'discovery.manualAdd' })).toBeNull();
    await waitFor(() => expect(scanned()).toBe(false));
  });
});
