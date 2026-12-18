import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ProvidersPage } from '../ProvidersPage';
import { LegacyProvidersPage } from '../LegacyProvidersPage';
import { encephalonClient } from '../../lib/encephalonClient';

/**
 * ⚠️ **「供应商接入」这一页有两条腿**（2026-12-18 拆三页那一刀）：
 *    桌面（Tauri）走 **Tauri 命令**；web 构建走**大脑面**那一支
 *    （旧「模型管理」页里那半张云供应商表，已归位到 `/providers`）。
 * ⇒ ⇒ 分派在**路由层**（`App.tsx` 那条 `/providers` 路由）
 * ⇒ ⇒ 两个页面组件**各自不判环境** ⇒ ⇒ 判据测各自那一腿时**不用**先声明「我是桌面」。
 *
 * ⚠️ **两条腿不许串台** —— 桌面腿**一个大脑面请求都不许打**；
 *    web 腿**一个 Tauri 命令都不许打** ⇒ ⇒ 否则「页面全好」掩盖了「打错面」。
 */

const invokeMock = vi.fn();
const fetchMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

beforeEach(() => {
  invokeMock.mockReset();
  fetchMock.mockReset();
  invokeMock.mockImplementation((cmd: string) => {
    if (cmd === 'provider_presets') return Promise.resolve([]);
    if (cmd === 'provider_list') return Promise.resolve([]);
    return Promise.resolve(null);
  });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ([
      {
        id: 'legacy-p1',
        name: 'Legacy Cloud Co',
        base_url: 'https://api.example.com/v1',
        api_standard: 'openai',
        enabled: true,
        models: [],
      },
    ]),
  });
  vi.spyOn(encephalonClient, 'listCapabilityOverrides').mockResolvedValue({
    overrides: {},
    capabilities: ['llm', 'asr', 'tts', 'embedding', 'image_gen'],
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('「供应商接入」两条腿的分派与承重', () => {
  it('❶ 路由层按构建分派（两条腿都被路由点名）', () => {
    const appSource = readFileSync(join(__dirname, '..', '..', 'App.tsx'), 'utf8');
    expect(appSource).toContain('isTauri() ? <ProvidersPage /> : <LegacyProvidersPage />');
    expect(appSource).toContain('path="providers"');
  });

  it('❷ 桌面那一腿：走 Tauri 命令，一个大脑面请求都不许打', async () => {
    render(<ProvidersPage />);
    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('provider_presets');
    });
    expect(invokeMock).toHaveBeenCalledWith('provider_list');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('❸ web 那一腿：走大脑面，一个 Tauri 命令都不许打', async () => {
    render(<LegacyProvidersPage />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/models/providers'))).toBe(true);
    expect(invokeMock).not.toHaveBeenCalled();
    // ⇒ ⇒ 承重：那张云供应商表真的渲染出来了（不是一片空白）。
    expect(await screen.findByText('Legacy Cloud Co')).toBeTruthy();
  });
});
