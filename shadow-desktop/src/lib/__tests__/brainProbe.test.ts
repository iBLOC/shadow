/**
 * 大脑探活 —— **上界**与**形状**。
 *
 * ## 为什么要有这个文件
 *
 * `telencephalonClient.health()` 抛的是一句**字符串** ⇒ ⇒ 「问不到」与
 * 「服务端答了但不是 200」在调用方眼里是同一件事 ⇒ ⇒ 而这一跳**挂住**
 * 的时候，那个 `await` 永远不返回 ⇒ ⇒ 重试循环整个冻住 ⇒ ⇒
 * 「10 秒上界」永远轮不到检查 ⇒ ⇒ 门永远转圈（用户被锁死）。
 *
 * ⇒ ⇒ 这一跳自己发 fetch、自己带**上界**、自己报**形状**。
 *
 * ## 三条不许省的判据
 *
 * ❶ **形态决定打哪条路**（web ⇒ 身份面；Tauri ⇒ 模型面）；
 * ❷ **与 `telencephalonClient.health()` 逐字同一条路**（同形态下 URL
 *    **完全相同**）⇒ ⇒ 复制的那份规则不许漂移；
 * ❸ **挂住也有答案**（上界到了 ⇒ ⇒ `timeout` ⇒ ⇒ 调用方不被冻住）。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const tauri = vi.hoisted(() => ({ flag: false }));

vi.mock('../platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../platform')>();
  return { ...actual, isTauri: () => tauri.flag };
});

// ⚠️ admin token 在 web 形态拿不到 ⇒ 免掉 @tauri-apps 的 import。
vi.mock('../adminToken', () => ({
  getAdminToken: async () => undefined,
  adminHeaders: async () => ({}),
  __resetAdminTokenCache: () => {},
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

const { probeBrain, brainProbeUrl, BRAIN_PROBE_TIMEOUT_MS } = await import('../brainProbe');
const { telencephalonClient } = await import('../telencephalonClient');

function reply(status: number, body: unknown = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : ''),
  } as unknown as Response;
}

function urls(): string[] {
  return mockFetch.mock.calls.map((c) => String(c[0]));
}

describe('探活 —— 形态决定打哪条路', () => {
  it('❶ web 形态 ⇒ 身份面 /.well-known/agent.json', () => {
    expect(brainProbeUrl('http://brain.test', false)).toBe(
      'http://brain.test/.well-known/agent.json',
    );
  });

  it('❶ Tauri 形态 ⇒ 模型面 /api/telencephalon/status', () => {
    expect(brainProbeUrl('http://brain.test', true)).toBe(
      'http://brain.test/api/telencephalon/status',
    );
  });
});

describe('探活 —— 与 client.health() 同一条路（不许漂移）', () => {
  beforeEach(() => {
    telencephalonClient.setBaseUrl('http://brain.test');
  });

  it('❷ web 形态 ⇒ 两边打的 URL **逐字相同**', async () => {
    mockFetch.mockResolvedValue(reply(200, { id: 'telencephalon' }));

    await telencephalonClient.health();
    const clientUrl = urls()[urls().length - 1];

    await probeBrain({ baseUrl: 'http://brain.test', tauri: false });
    const probeUrl = urls()[urls().length - 1];

    expect(probeUrl).toBe(clientUrl);
  });

  it('❷ Tauri 形态 ⇒ 两边打的 URL **逐字相同**', async () => {
    tauri.flag = true;
    mockFetch.mockResolvedValue(reply(200, { neuron_reachable: false }));

    await telencephalonClient.health();
    const clientUrl = urls()[urls().length - 1];

    await probeBrain({ baseUrl: 'http://brain.test', tauri: true });
    const probeUrl = urls()[urls().length - 1];

    expect(probeUrl).toBe(clientUrl);
  });
});

describe('探活 —— 上界与形状', () => {
  it('❸ 这一跳**挂住** ⇒ ⇒ 上界到了也有答案（**不许**冻住调用方）', async () => {
    // ⚠️ **永远不答**的 fetch ⇒ ⇒ 没有上界的话，`await` 永不返回
    // ⇒ ⇒ 门会永远转圈。
    mockFetch.mockImplementation(() => new Promise<Response>(() => {}));

    const started = Date.now();
    const result = await probeBrain({ baseUrl: 'http://brain.test', timeoutMs: 60 });
    const elapsed = Date.now() - started;

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.kind).toBe('timeout');
    expect(elapsed).toBeLessThan(2_000);
  });

  it('❹ 连接层失败 ⇒ **connection**（⇒ 「问不到」，不是「起不来」）', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));

    const result = await probeBrain({ baseUrl: 'http://brain.test' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('connection');
      expect(result.message).toContain('network down');
    }
  });

  it('❺ 服务端答了但不是 200 ⇒ **http** ＋ 状态码（⇒ 「它活着，它说不行」）', async () => {
    mockFetch.mockResolvedValue(reply(503, 'brain not up'));

    const result = await probeBrain({ baseUrl: 'http://brain.test' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('http');
      expect(result.status).toBe(503);
      expect(result.message).toContain('503');
    }
  });

  it('❻ 401 ⇒ **http** ＋ 401（⇒ 大脑活着，只是没给钥匙）', async () => {
    mockFetch.mockResolvedValue(reply(401, 'unauthorized'));

    const result = await probeBrain({ baseUrl: 'http://brain.test' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('http');
      expect(result.status).toBe(401);
    }
  });

  it('❼ 200 ⇒ 就绪', async () => {
    mockFetch.mockResolvedValue(reply(200, { id: 'telencephalon' }));

    const result = await probeBrain({ baseUrl: 'http://brain.test' });

    expect(result.ok).toBe(true);
  });

  it('❽ 影子锁**递出去**（⇒ 读门的那把钥匙）', async () => {
    mockFetch.mockResolvedValue(reply(200, {}));

    await probeBrain({ baseUrl: 'http://brain.test', shadowKey: 'sk-test' });

    const headers = (mockFetch.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers['X-Shadow-Key']).toBe('sk-test');
  });

  it('❾ 默认上界是 3 秒（**每一跳**，不是「等多久」）', () => {
    expect(BRAIN_PROBE_TIMEOUT_MS).toBe(3_000);
  });
});
