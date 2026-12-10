import { describe, expect, it, vi, beforeEach } from 'vitest';
import { stateReset } from '../state-reset';

describe('stateReset', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    process.env.SHADOW_TEST_ADMIN_TOKEN = 'test-token';
    // ⚠️ **脑面端口是随机的** ⇒ ⇒ 夹具的 `global-setup` 会把**实际**的口
    //    放进这个环境变量 ⇒ ⇒ 这里也**不许**写死 60080。
    process.env.SHADOW_TELENCEPHALON_URL = 'http://127.0.0.1:54321';
  });

  it('POSTs to telencephalon admin endpoint with defaults', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve('{}'),
    });
    vi.stubGlobal('fetch', mock);

    await stateReset();

    expect(mock).toHaveBeenCalledTimes(1);
    const [url, opts] = mock.mock.calls[0];
    // ⚠️ **打的是夹具给的那个口** ⇒ ⇒ 不是写死的 60080
    expect(url).toBe('http://127.0.0.1:54321/api/telencephalon/admin/test/reset');
    expect(opts.method).toBe('POST');
    expect(opts.headers['X-Admin-Token']).toBe('test-token');
    const body = JSON.parse(opts.body);
    expect(body).toEqual({
      agents: true,
      conversations: true,
      mcp: true,
      lance: true,
      re_seed_default_lobes: true,
    });
  });

  it('merges flag overrides', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true, status: 200, text: () => Promise.resolve('{}'),
    });
    vi.stubGlobal('fetch', mock);

    await stateReset({ agents: false });

    const body = JSON.parse(mock.mock.calls[0][1].body);
    expect(body.agents).toBe(false);
    expect(body.conversations).toBe(true);
  });

  it('throws when telencephalon returns non-ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 500, text: () => Promise.resolve('boom'),
    }));

    await expect(stateReset()).rejects.toThrow(/stateReset failed.*500/);
  });

  it('**不知道脑面在哪个口** ⇒ ⇒ 如实报错（不许蒙一个口）', async () => {
    delete process.env.SHADOW_TELENCEPHALON_URL;
    const mock = vi.fn();
    vi.stubGlobal('fetch', mock);

    await expect(stateReset()).rejects.toThrow(/SHADOW_TELENCEPHALON_URL/);
    // ⚠️ **不许**已经发出请求了 ⇒ ⇒ 蒙一个口 = 打**别人的大脑**
    expect(mock).not.toHaveBeenCalled();
  });
});