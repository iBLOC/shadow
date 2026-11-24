import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TelencephalonClient, FlowNotFoundError } from '../telencephalonClient';

type Call = { url: string; method: string };

describe('TelencephalonClient：run 的存在性校验（不许假成功）', () => {
  const calls: Call[] = [];
  // ⚠️ 用**状态码**而不是布尔 ⇒ ⇒ 负控要卡在「真因所在的那一格」：
  //   404 ⇒ flow 不存在；500 ⇒ 端脑自己坏了 ⇒ ⇒ **不许**谎报成「不存在」。
  let getStatus = 200;

  beforeEach(() => {
    calls.length = 0;
    getStatus = 200;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        const method = String((init && init.method) || 'GET');
        calls.push({ url, method });
        if (method === 'POST') {
          return new Response(JSON.stringify({ status: 'completed', outputs: { ok: true } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (getStatus !== 200) {
          return new Response(getStatus === 404 ? 'flow not found' : 'boom', {
            status: getStatus,
          });
        }
        return new Response(JSON.stringify({ id: 'flow-1', name: 'demo', version: '0.1.0' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('flow 已删除 ⇒ 抛 FlowNotFoundError 且**绝不发** POST run', async () => {
    getStatus = 404;
    const c = new TelencephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    await expect(c.runFlow('flow-1', {})).rejects.toBeInstanceOf(FlowNotFoundError);
    expect(calls.some((x) => x.method === 'POST')).toBe(false);
  });

  it('flow 还在 ⇒ 正常 POST run（不许把正路堵死）', async () => {
    const c = new TelencephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    const r = await c.runFlow('flow-1', { a: 1 });
    expect(r.status).toBe('completed');
    expect(calls.some((x) => x.method === 'POST' && x.url.endsWith('/api/flows/flow-1/run'))).toBe(true);
  });

  it('失败文案不甩内部类名', async () => {
    getStatus = 404;
    const c = new TelencephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    const err = await c.runFlow('flow-1', {}).catch((e) => e as Error);
    expect(String(err)).not.toContain('Error:');
    expect(String(err)).toContain('flow not found');
  });

  it('存在性校验收到 500 ⇒ 原样抛（**不许**谎报成「flow 不存在」）', async () => {
    // ⚠️ **只有 404 才说明「这条 flow 没了」** ⇒ ⇒ 500 是**别的事**
    //   （端脑自己崩了）⇒ ⇒ 原样抛出去 ⇒ ⇒ **不许**谎报成「flow 不存在」
    //   —— 谎报会把真因盖掉 ⇒ ⇒ 用户会去删一条**还在**的 flow。
    getStatus = 500;
    const c = new TelencephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    const err = await c.runFlow('flow-1', {}).catch((e) => e as Error);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(FlowNotFoundError);
    expect(String(err)).toContain('500');
    expect(calls.some((x) => x.method === 'POST')).toBe(false);
  });
});
