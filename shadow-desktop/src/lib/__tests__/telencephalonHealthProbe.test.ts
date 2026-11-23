/**
 * 探活契约 —— 钉**「哪种形态打哪条路」**。
 *
 * ## 为什么要有这个
 *
 * 「等大脑就绪」那道门（AppInitializer）靠 `telencephalonStore.refreshStatus()`
 * ⇒ ⇒ 也就是靠 `telencephalonClient.health()`。而 **health() 有两个分支**：
 *
 * - **web 形态** ⇒ 打 `/.well-known/agent.json`（**身份面**）
 * - **Tauri 形态** ⇒ 打 `/api/telencephalon/status`（**模型面**）
 *
 * ⇒ ⇒ 同一个「就绪」，在两种形态下**指向不同的面** ⇒ ⇒ 所以
 * 「web 形态验到了」**不许**替 Tauri 形态背书 —— 而这一条**以前没有判据钉着**
 * ⇒ ⇒ 谁把哪个分支改反了，**全量测试都不会红**。
 *
 * ## 真机出处
 *
 * 2026-11-23 三星 SM-F946U 上那颗端脑**同时**服务这两条路（实测都 200）：
 * `/.well-known/agent.json` 回身份，`/api/telencephalon/status` 回
 * `{neuron_reachable:false, actual_models_count:0, available_models:[]}`。
 * ⇒ ⇒ **端脑活着 ≠ 探活路径相同** ⇒ ⇒ 钉住「分支选哪条路」这件事有真机物证。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ⚠️ 形态开关 —— 只有这两个分支会因形态而异。
const tauri = vi.hoisted(() => ({ flag: false }));

vi.mock('../platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../platform')>();
  return { ...actual, isTauri: () => tauri.flag };
});

// ⚠️ admin token 在 web 形态拿不到 ⇒ 这一格**不走 Tauri** ⇒ 免掉 @tauri-apps 的 import。
vi.mock('../adminToken', () => ({
  adminHeaders: () => ({}),
  getAdminToken: async () => undefined,
}));

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  tauri.flag = false;
  mockFetch.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const { telencephalonClient } = await import('../telencephalonClient');

function lastUrl(): string {
  const calls = mockFetch.mock.calls;
  return String(calls[calls.length - 1][0]);
}

describe('探活契约 —— 形态决定打哪条路', () => {
  it('web 形态 ⇒ 打身份面 /.well-known/agent.json（**不打**模型面）', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'telencephalon' }),
      text: async () => '',
    });
    await telencephalonClient.health();
    expect(lastUrl()).toContain('/.well-known/agent.json');
    expect(lastUrl()).not.toContain('/api/telencephalon/status');
  });

  it('Tauri 形态 ⇒ 打模型面 /api/telencephalon/status（**不打**身份面）', async () => {
    tauri.flag = true;
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        neuron_reachable: false,
        actual_models_count: 0,
        available_models: [],
      }),
      text: async () => '',
    });
    await telencephalonClient.health();
    expect(lastUrl()).toContain('/api/telencephalon/status');
    expect(lastUrl()).not.toContain('/.well-known/agent.json');
  });

  it('Tauri 形态探活非 2xx ⇒ ⇒ **抛错**（原话说出来，不静默吞掉）', async () => {
    tauri.flag = true;
    mockFetch.mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'unavailable',
      json: async () => ({}),
      text: async () => 'brain not up',
    });
    await expect(telencephalonClient.health()).rejects.toThrow(/503/);
  });
});
