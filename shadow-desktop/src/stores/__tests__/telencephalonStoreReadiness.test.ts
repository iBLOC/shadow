/**
 * 就绪口径 —— 钉**「什么算大脑就绪」**。
 *
 * ## 为什么要有这个
 *
 * 「等大脑就绪」那道门（AppInitializer）只问 store 一句：
 * `status === 'running'` 吗？⇒ ⇒ 而 `refreshStatus()` 把
 * **探活只要回 200** 就置成 `'running'` ⇒ ⇒ **它不看 `neuron_reachable`**。
 *
 * ⇒ ⇒ 真实含义是：**「就绪」＝「那条探活路回 200」**，
 * **不是**「模型配好了」⇒ ⇒ 一台**脑活着但一个模型都没配**的机器上，
 * 那道门**照样秒放行** ⇒ ⇒ 后面「检查模型配置」那一格才去说「没配模型」。
 *
 * ⇒ ⇒ 这一格以前**没有判据钉着** ⇒ ⇒ 谁把口径改成「要 neuron_reachable」
 * （或者反过来），**全量测试都不会红**。
 *
 * ## 真机出处
 *
 * 2026-11-23 三星 SM-F946U 上那颗端脑实测：
 * `GET /api/telencephalon/status` 回 **200**，body 是
 * `{neuron_reachable:false, actual_models_count:0, available_models:[]}`
 * ⇒ ⇒ 与这一条断言的形状**逐字一致**。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/adminToken', () => ({
  adminHeaders: () => ({}),
  getAdminToken: async () => undefined,
}));

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  mockFetch.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const { useTelencephalonStore } = await import('../telencephalonStore');

describe('就绪口径 —— 探活回 200 就放行', () => {
  it('探活回 200（哪怕 body 说 neuron_reachable:false / 一条模型都没配）⇒ ⇒ 判就绪 ⇒ ⇒ 门会放行', async () => {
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
    await useTelencephalonStore.getState().refreshStatus();
    expect(useTelencephalonStore.getState().status).toBe('running');
    expect(useTelencephalonStore.getState().error).toBeNull();
  });

  it('探活失败 ⇒ ⇒ 判不可达 **并且记下原因**（不许静默）⇒ ⇒ 门继续等', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'unavailable',
      json: async () => ({}),
      text: async () => 'brain not up',
    });
    await useTelencephalonStore.getState().refreshStatus();
    expect(useTelencephalonStore.getState().status).toBe('unreachable');
    expect(useTelencephalonStore.getState().error).toContain('503');
  });
});
