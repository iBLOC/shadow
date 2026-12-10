import { browser, expect } from '@wdio/globals';
import '../wdio-hooks';
import { classifyBrainFaceResponse } from '../../support/brain-face-probe';

const APP_URL = 'http://localhost:1420';

describe('Tauri startup smoke', () => {
  it('serves the desktop UI at root', async () => {
    await browser.url(APP_URL);
    const title = await browser.getTitle();
    expect(title).toContain('Shadow');
  });

  it('exposes the Tauri internals bridge', async () => {
    await browser.url(APP_URL);
    const hasTauri = await browser.execute(() => {
      // Tauri 2 injects window.__TAURI_INTERNALS__ at runtime.
      return typeof (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined';
    });
    expect(hasTauri).toBe(true);
  });

  // ⚠️⚠️ **判据换掉了**（2026-12-10 随机端口那一刀 ＋ 用户前提纠正）：
  //   ① **端口是随机的** ⇒ ⇒ 写死 60080 打不到**自己的**脑面（那个口上坐的
  //      是本机**另一张真的端脑面**）⇒ ⇒ 那个口上的答案是**别人的**。
  //   ② **/health 这条路由脑面压根没有** ⇒ ⇒ `/healthz` 与 `/encephalon/health`
  //      **只**挂在独立大脑 server 上 ⇒ ⇒ 脑面对它们回 404 **是正常的**
  //      ⇒ ⇒ **404 不能用来判定「这不是脑面」**。
  //   ⇒ ⇒ 判据改成：打**脑面真实存在**的路由 ⇒ ⇒ 200 **或**门表的 401 都算「在」。
  it('reaches the brain face on its **actual** port (and it is really a brain face)', async () => {
    const base = (process.env.SHADOW_TELENCEPHALON_URL ?? '').replace(/\/$/, '');
    expect(base, '夹具必须知道脑面在哪个口 ⇒ ⇒ 端口是随机的').not.toBe('');

    const probe = await browser.execute(async (url: string) => {
      const r = await fetch(url);
      const body = await r.text();
      return { status: r.status, body };
    }, `${base}/api/telencephalon/status`);

    const verdict = classifyBrainFaceResponse(probe.status, probe.body);
    expect(verdict.ok, `脑面判据：${verdict.reason}`).toBe(true);
  });
});