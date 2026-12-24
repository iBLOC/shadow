/**
 * 「刷新探活期间 `status` 不许变」—— 这一格以前**没有尺子**。
 *
 * ## 为什么要有这个
 *
 * 侧栏状态栏画的是全局 `status`：`running` 绿点／`starting` 黄点脉冲「连接中」／
 * `unreachable` 红点。而 `refreshStatus()` 过去**在探活之前**就把 `status` 写成
 * `'starting'` ⇒ ⇒ 每切一次页（AppInitializer 的 pathname effect）状态栏跳一次、
 * 设置页每 5 秒轮询也跳一次 ⇒ ⇒ 「切页时大脑状态栏闪动」。
 *
 * ⇒ ⇒ 治法＝**只有首次探活写 `'starting'`**，之后再探期间**保持上一次的状态**。
 *
 * ## 钉住的是哪几格
 *
 * · 首次探活**仍**写 `'starting'`（真实首次启动态不许被削掉）；
 * · 再次探活**在结果落定前**，`status` **不许变**（不许跳回 `'starting'`）；
 * · 探活失败**照旧**落 `'unreachable'`（不许因为「保持上一次」把失败藏起来）。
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

const { useEncephalonStore } = await import('../encephalonStore');

/**
 * 一次**可以手动放行**的探活 ⇒ ⇒ 能在「探活还在飞」的窗口里读 `status`。
 *
 * ⚠️ **为什么用「放行」而不是 `mockResolvedValue`** —— 那样探活**当场**就返回了 ⇒ ⇒
 * ⇒ 「刷新期间」那个窗口**根本不存在** ⇒ ⇒ 钉不住「不许变」这一格。
 */
function pendingFetch() {
  let release!: (value: unknown) => void;
  const gate = new Promise((resolve) => { release = resolve; });
  mockFetch.mockImplementation(() => gate);
  return { release };
}

/** 探活回 200 的响应形状（与仓内既有 store 判据同款）。 */
function okResponse() {
  return {
    ok: true,
    status: 200,
    json: async () => ({ id: 'encephalon' }),
    text: async () => '',
  };
}

describe('刷新探活期间 status 不许变（切页闪动那一刀）', () => {
  beforeEach(() => {
    // ⚠️ **每条用例都从「还没探过活」的初态起** —— 本 store 是模块级单例 ⇒ ⇒
    // ⇒ ⇒ 不复位的话，上一条用例的结论会漏进下一条。
    useEncephalonStore.setState({ status: 'stopped', lastCheck: null, error: null });
  });

  it('首次探活 ⇒ ⇒ 仍写 starting（真实首次启动态不许被削掉）', async () => {
    const { release } = pendingFetch();
    const pending = useEncephalonStore.getState().refreshStatus();
    expect(useEncephalonStore.getState().status).toBe('starting');
    release(okResponse());
    await pending;
    expect(useEncephalonStore.getState().status).toBe('running');
  });

  it('再次探活 ⇒ ⇒ 探活还在飞时 status 不许变（不许跳回 starting）', async () => {
    useEncephalonStore.setState({ status: 'running', lastCheck: new Date() });
    const { release } = pendingFetch();
    const pending = useEncephalonStore.getState().refreshStatus();
    expect(useEncephalonStore.getState().status).toBe('running');
    expect(useEncephalonStore.getState().status).not.toBe('starting');
    release(okResponse());
    await pending;
    expect(useEncephalonStore.getState().status).toBe('running');
  });

  it('探活失败 ⇒ ⇒ 照旧落 unreachable（不许因为「保持上一次」把失败藏起来）', async () => {
    useEncephalonStore.setState({ status: 'running', lastCheck: new Date() });
    const { release } = pendingFetch();
    const pending = useEncephalonStore.getState().refreshStatus();
    release({
      ok: false,
      status: 503,
      statusText: 'unavailable',
      json: async () => ({}),
      text: async () => 'brain not up',
    });
    await pending;
    expect(useEncephalonStore.getState().status).toBe('unreachable');
    expect(useEncephalonStore.getState().error).toContain('503');
  });
});