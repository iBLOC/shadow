/**
 * **端脑的注册面**（`POST /api/telencephalon/neuron/admin/model`）—— 请求形状。
 *
 * ⚠️ **字段名是 camelCase**（端脑的 `ModelRegistration` 是
 * `#[serde(rename_all = "camelCase")]`）⇒ ⇒ snake_case 会被 serde 挡在
 * **400「missing field modelId」** ⇒ ⇒ **那一格会探不成**（尺子没对着
 * 被测物）⇒ ⇒ 这一族钉的是**发出去的体逐字长什么样**。
 *
 * ⚠️ **引擎名不猜** —— 用目录条目自带的 `engine_impl`（大脑自报的真
 * AsrImpl 名）⇒ ⇒ 真机读数：`candle`／`whisper` ⇒ ⇒ **200**；
 * `sherpa`／`tract` 那一族在这个 build 里没编进去 ⇒ ⇒ **500「Invalid ASR
 * engine」** ⇒ ⇒ **失败要带出去**（不许换个引擎名糊过去）。
 *
 * ⚠️ 与移动端 `test/telencephalon_client_test.dart` **逐字同源**。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

// ⚠️ **admin 钥匙要 mock** —— 端脑的注册面是**写门** ⇒ ⇒ 拿不到钥匙时
// **故意不带那个头**（空串会把门骗开）⇒ ⇒ 不 mock 就断言不到那个头
// ⇒ ⇒ 「带 admin 钥匙」那一格就测不到。
vi.mock('../adminToken', () => ({
  adminHeaders: async () => ({ 'X-Admin-Token': 'the-real-admin-key' }),
  getAdminToken: async () => 'the-real-admin-key',
  __resetAdminTokenCache: () => {},
}));

import { TelencephalonClient } from '../telencephalonClient';

afterEach(() => {
  vi.restoreAllMocks();
});

function mockFetchOk(body: unknown = { status: 'ok' }) {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('neuron 注册面 —— 请求形状', () => {
  it('❶ POST 到端脑那条注册路由，**体逐字是 camelCase**', async () => {
    const fetchMock = mockFetchOk();
    const client = new TelencephalonClient({ baseUrl: 'http://brain.test' });
    await client.neuron.registerModel({
      capability: 'asr',
      modelId: 'whisper-base',
      engine: 'candle',
      pathOrRepo: '/data/user/0/x/files/models/asr/whisper-base',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'http://brain.test/api/telencephalon/neuron/admin/model',
    );
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string);
    // ⚠️ **写门 ⇒ ⇒ admin 钥匙必须带上**（端脑的注册面在 admin 门后面 ⇒ ⇒
    // 没带 ⇒ ⇒ 端脑回 401 ⇒ ⇒ 客户端报的是「注册失败」而真因是「少钥匙」）。
    const headers = (init.headers ?? {}) as Record<string, string>;
    expect(headers['X-Admin-Token']).toBe('the-real-admin-key');
    // ⚠️ **camelCase**（不是 snake_case）—— 端脑的 serde 只认这一套。
    expect(body.capability).toBe('asr');
    expect(body.modelId).toBe('whisper-base');
    expect(body.engine).toBe('candle');
    expect(body.pathOrRepo).toBe('/data/user/0/x/files/models/asr/whisper-base');
    // ⚠️ **不许出现 snake_case 的那一份**（端脑会当「多出来的字段」）。
    expect('model_id' in body).toBe(false);
    expect('path_or_repo' in body).toBe(false);
  });

  it('❷ **落点没有 ⇒ ⇒ 那个键就不带**（不是空串）', async () => {
    const fetchMock = mockFetchOk();
    const client = new TelencephalonClient({ baseUrl: 'http://brain.test' });
    await client.neuron.registerModel({
      capability: 'asr',
      modelId: 'whisper-base',
      engine: 'candle',
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect('pathOrRepo' in body).toBe(false);
  });

  it('❸ **非 2xx ⇒ ⇒ 抛错**（失败要带出去，不许静悄悄）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response('{"error":"Invalid ASR engine"}', { status: 500 }),
      ),
    );
    const client = new TelencephalonClient({ baseUrl: 'http://brain.test' });
    await expect(
      client.neuron.registerModel({
        capability: 'asr',
        modelId: 'sensevoice-small',
        engine: 'sherpa',
      }),
    ).rejects.toThrow();
  });
});