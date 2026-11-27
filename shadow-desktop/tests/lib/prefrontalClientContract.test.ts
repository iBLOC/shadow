import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/platform', () => ({
  prefrontalUrl: () => 'http://localhost:8085',
}));

const telencephalonState: { connection: { baseUrl: string } } = {
  connection: { baseUrl: 'http://localhost:8085' },
};

vi.mock('../../src/stores/telencephalonStore', () => ({
  useTelencephalonStore: {
    getState: () => ({
      connection: telencephalonState.connection,
      setBaseUrl: (url: string) => { telencephalonState.connection.baseUrl = url; },
    }),
  },
}));

type MockFetch = ReturnType<typeof vi.fn>;

function okJson(data: unknown) {
  return Promise.resolve({
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Map([['content-type', 'application/json']]),
    json: async () => data,
    text: async () => JSON.stringify(data),
  });
}

function errorResponse(status: number, statusText: string, body?: unknown) {
  return Promise.resolve({
    ok: false,
    status,
    statusText,
    headers: new Map([['content-type', 'application/json']]),
    json: async () => body ?? { error: { message: statusText } },
    text: async () => JSON.stringify(body ?? { error: { message: statusText } }),
  });
}

describe('PrefrontalClient contract tests', () => {
  let mockFetch: MockFetch;
  let client: import('../../src/lib/prefrontalClient').PrefrontalClient;
  let PrefrontalClient: typeof import('../../src/lib/prefrontalClient').PrefrontalClient;

  beforeEach(async () => {
    telencephalonState.connection.baseUrl = 'http://localhost:8085';
    mockFetch = vi.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    const mod = await import('../../src/lib/prefrontalClient');
    PrefrontalClient = mod.PrefrontalClient;
    client = new PrefrontalClient('http://localhost:8085');
  });

  function expectRequest(
    method: string,
    path: string,
    // ⚠️ **body 的类型不是 unknown** —— 它是 `JSON.parse` 出来的**请求体**
    //   ⇒ ⇒ 标成 `Record<string, unknown>` ⇒ ⇒ 回调里 `b.fetch_card` 才拿得到
    //   ⇒ ⇒ （标成 unknown ⇒ ⇒ 每个 `b.xxx` 都得先转型 ⇒ ⇒ 那是闸在赶人绕路）
    bodyMatcher?: (body: Record<string, unknown>) => void,
  ) {
    expect(mockFetch).toHaveBeenCalledWith(
      `http://localhost:8085${path}`,
      expect.objectContaining({
        method,
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      }),
    );
    if (bodyMatcher && mockFetch.mock.calls.length > 0) {
      const lastCall = mockFetch.mock.calls[mockFetch.mock.calls.length - 1];
      const body = JSON.parse(lastCall[1].body as string);
      bodyMatcher(body);
    }
  }

  describe('sessions', () => {
    it('healthCheck sends GET /health', async () => {
      mockFetch.mockResolvedValue(okJson({ status: 'ok' }));
      const result = await client.healthCheck();
      expect(result).toBe(true);
      expectRequest('GET', '/health');
    });

    it('healthCheck returns false on error', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));
      const result = await client.healthCheck();
      expect(result).toBe(false);
    });

    it('createSession sends POST /api/sessions with name', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          success: true,
          data: { id: 'ses-1', createdAt: '2026-01-01T00:00:00Z' },
        }),
      );
      const session = await client.createSession('test-session');
      expect(session.id).toBe('ses-1');
      expectRequest('POST', '/api/sessions', (b) => {
        expect(b).toEqual({ name: 'test-session' });
      });
    });

    it('createSession sends POST /api/sessions without name', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          success: true,
          data: { id: 'ses-2', createdAt: '2026-01-01T00:00:00Z' },
        }),
      );
      const session = await client.createSession();
      expect(session.id).toBe('ses-2');
      expectRequest('POST', '/api/sessions', (b) => {
        expect(b).toEqual({ name: undefined });
        expect(b).not.toHaveProperty('name');
      });
    });

    it('listSessions sends GET /api/sessions', async () => {
      mockFetch.mockResolvedValue(
        okJson({ success: true, data: [{ id: 'ses-1' }, { id: 'ses-2' }] }),
      );
      const sessions = await client.listSessions();
      expect(sessions).toHaveLength(2);
      expectRequest('GET', '/api/sessions');
    });

    it('getSession sends GET /api/sessions/:id', async () => {
      mockFetch.mockResolvedValue(okJson({ id: 'ses-1', name: 'test', createdAt: '2026-01-01T00:00:00Z' }));
      const session = await client.getSession('ses-1');
      expect(session.id).toBe('ses-1');
      expectRequest('GET', '/api/sessions/ses-1');
    });

    it('deleteSession sends DELETE /api/sessions/:id', async () => {
      mockFetch.mockResolvedValue(okJson(null));
      await client.deleteSession('ses-1');
      expectRequest('DELETE', '/api/sessions/ses-1');
    });

    it('addSessionMessage sends POST /api/sessions/:id/messages', async () => {
      mockFetch.mockResolvedValue(okJson(null));
      await client.addSessionMessage('ses-1', 'user', 'Hello');
      expectRequest('POST', '/api/sessions/ses-1/messages', (b) => {
        expect(b).toEqual({ role: 'user', content: 'Hello' });
      });
    });

    it('processMessage sends POST /api/sessions/:id/process', async () => {
      mockFetch.mockResolvedValue(okJson({ response: 'Hi there' }));
      const result = await client.processMessage('ses-1', 'Hello', true);
      expect(result.response).toBe('Hi there');
      expectRequest('POST', '/api/sessions/ses-1/process', (b) => {
        expect(b).toEqual({ message: 'Hello', useTools: true });
      });
    });
  });

  describe('providers', () => {
    it('listProviders sends GET /api/providers', async () => {
      mockFetch.mockResolvedValue(okJson([{ type: 'openai', baseUrl: 'https://api.openai.com' }]));
      const providers = await client.listProviders();
      expect(providers).toHaveLength(1);
      expectRequest('GET', '/api/providers');
    });

    it('addProvider sends POST /api/providers with provider config', async () => {
      mockFetch.mockResolvedValue(okJson(null));
      const provider = { type: 'openai', baseUrl: 'https://api.openai.com', apiKey: 'sk-xxx', model: 'gpt-4' };
      await client.addProvider(provider);
      expectRequest('POST', '/api/providers', (b) => {
        expect(b).toEqual(provider);
      });
    });

    it('deleteProvider sends DELETE /api/providers/:type', async () => {
      mockFetch.mockResolvedValue(okJson(null));
      await client.deleteProvider('openai');
      expectRequest('DELETE', '/api/providers/openai');
    });

    it('listModelProviders sends GET /api/model-providers', async () => {
      mockFetch.mockResolvedValue(okJson([{ type: 'ollama', baseUrl: 'http://localhost:11434' }]));
      const providers = await client.listModelProviders();
      expect(providers).toHaveLength(1);
      expectRequest('GET', '/api/model-providers');
    });
  });

  describe('agents and tasks', () => {
    /**
     * ⚠️ **旧方言不许回来** —— `/api/agents` 这一面今天**不存在**
     * （端脑的 agent 列表在 `GET /shadow/v1/agents`，已登记在
     * `scripts/client-endpoint-map.txt`）⇒ ⇒ 客户端上**不许**再有
     * `listAgents` / `getAgent` ⇒ ⇒ 这条把它们钉住。
     */
    it('客户端上**不许**再有 listAgents / getAgent（旧方言不许回来）', () => {
      const c = client as unknown as Record<string, unknown>;
      expect(c.listAgents).toBeUndefined();
      expect(c.getAgent).toBeUndefined();
    });

    it('listTasks sends GET /hippocampus/api/tasks', async () => {
      mockFetch.mockResolvedValue(okJson([{ id: 'task-1', status: 'completed' }]));
      const tasks = await client.listTasks();
      expect(tasks).toHaveLength(1);
      expectRequest('GET', '/hippocampus/api/tasks?tenantId=default');
    });

    it('getTask sends GET /hippocampus/api/tasks/:tenant/:id', async () => {
      mockFetch.mockResolvedValue(okJson({ id: 'task-1', status: 'running', message: 'Processing' }));
      const task = await client.getTask('default', 'task-1');
      expect(task.status).toBe('running');
      expectRequest('GET', '/hippocampus/api/tasks/default/task-1');
    });

    it('rejects with HTTP error for non-ok responses', async () => {
      mockFetch.mockResolvedValue(errorResponse(404, 'Not Found'));
      await expect(client.listTasks()).rejects.toThrow('HTTP 404');
    });
  });

  describe('skills, MCP, memory, conversations', () => {
    it('listSkills sends GET /api/skills', async () => {
      mockFetch.mockResolvedValue(okJson([{ name: 'code-review' }]));
      const skills = await client.listSkills();
      expect(skills).toHaveLength(1);
      expectRequest('GET', '/api/skills');
    });

    it('listMcpServers sends GET /api/mcp/servers', async () => {
      mockFetch.mockResolvedValue(okJson([{ name: 'filesystem', command: 'npx' }]));
      const servers = await client.listMcpServers();
      expect(servers).toHaveLength(1);
      expectRequest('GET', '/api/mcp/servers');
    });

    // 记忆的读写**不再**走 PrefrontalClient —— 它打的是
    // `/api/memory/search`，而海马体没有这个端点（搜索是 `POST
    // /api/search`）。记忆统一走 `src/lib/hippocampusClient.ts`
    // （端脑的 `/hippocampus/api/*`）。

    it('listConversations sends GET /api/conversations', async () => {
      mockFetch.mockResolvedValue(okJson([{ id: 'conv-1' }]));
      const convs = await client.listConversations();
      expect(convs).toHaveLength(1);
      expectRequest('GET', '/api/conversations');
    });
  });

  describe('A2A delegation', () => {
    it('listA2APeers sends GET /api/a2a/peers', async () => {
      mockFetch.mockResolvedValue(okJson({ count: 1, data: [{ id: 'peer-1' }] }));
      const peers = await client.listA2APeers();
      expect(peers.count).toBe(1);
      expectRequest('GET', '/api/a2a/peers');
    });

    it('registerA2APeer sends POST /api/a2a/peers', async () => {
      mockFetch.mockResolvedValue(okJson({ id: 'peer-1' }));
      await client.registerA2APeer('peer-1', 'http://peer:8082', true);
      expectRequest('POST', '/api/a2a/peers', (b) => {
        expect(b).toEqual({ id: 'peer-1', url: 'http://peer:8082', fetch_card: true });
      });
    });

    it('registerA2APeer defaults fetchCard to true', async () => {
      mockFetch.mockResolvedValue(okJson({ id: 'peer-1' }));
      await client.registerA2APeer('peer-1', 'http://peer:8082');
      expectRequest('POST', '/api/a2a/peers', (b) => {
        expect(b.fetch_card).toBe(true);
      });
    });

    it('delegateToPeer sends POST /api/a2a/delegate', async () => {
      mockFetch.mockResolvedValue(okJson({ text: 'done', task_id: 't-1', state: 'completed' }));
      const result = await client.delegateToPeer('peer-1', 'do thing', true);
      expect(result.state).toBe('completed');
      expectRequest('POST', '/api/a2a/delegate', (b) => {
        expect(b).toEqual({ peer_id: 'peer-1', message: 'do thing', wait: true });
      });
    });

    it('getA2ATask sends GET /api/a2a/peers/:id/tasks/:taskId', async () => {
      // ⚠️⚠️ **回包形状 = 平台的 protocol::Task**（`{id, status:{state,message,timestamp}}`）
      //   —— **不是** `{task_id, state, result}`：服务端 `get_a2a_task` 把对端的
      //   `tasks/get` 结果**原样转述** ⇒ ⇒ 原来这里 mock 的是**服务端从不返回的形状**
      //   ⇒ ⇒ `task.result?.text` 断言的是一个**不存在的键** ⇒ ⇒ 假覆盖。
      mockFetch.mockResolvedValue(okJson({ id: 't-1', status: { state: 'COMPLETED', message: 'done' } }));
      const task = await client.getA2ATask('peer-1', 't-1');
      expect(task.id).toBe('t-1');
      expect(task.status.state).toBe('COMPLETED');
      expect(task.status.message).toBe('done');
      expectRequest('GET', '/api/a2a/peers/peer-1/tasks/t-1');
    });

    it('cancelA2ATask sends DELETE /api/a2a/peers/:id/tasks/:taskId/cancel', async () => {
      // ⚠️ 服务端 `cancel_a2a_task` 回的是 **null**（它把 `()` 序列化了）
      //   ⇒ ⇒ **没有** success 字段 ⇒ ⇒ 原来断言的 `result.success` 落空。
      mockFetch.mockResolvedValue(okJson(null));
      const result = await client.cancelA2ATask('peer-1', 't-1');
      expect(result).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8085/api/a2a/peers/peer-1/tasks/t-1/cancel',
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  describe('session migration', () => {
    it('exportSession sends GET /api/sessions/:id/export', async () => {
      mockFetch.mockResolvedValue(okJson({ messages: [] }));
      const exported = await client.exportSession('ses-1');
      expect(exported).toEqual({ messages: [] });
      expectRequest('GET', '/api/sessions/ses-1/export');
    });

    it('prepareMigration sends GET /api/sessions/:id/migrate', async () => {
      mockFetch.mockResolvedValue(okJson({ ready_for_migration: true, session_id: 'ses-1', payload: {}, size_bytes: 100 }));
      const result = await client.prepareMigration('ses-1');
      expect(result.ready_for_migration).toBe(true);
      expectRequest('GET', '/api/sessions/ses-1/migrate');
    });

    it('importSession sends POST /api/sessions/import with payload', async () => {
      mockFetch.mockResolvedValue(okJson({ id: 'ses-imported' }));
      const payload = { messages: [] };
      await client.importSession(payload, { newId: true });
      expectRequest('POST', '/api/sessions/import', (b) => {
        expect(b).toEqual({ payload, new_id: true });
      });
    });

    it('importSession defaults newId to true', async () => {
      mockFetch.mockResolvedValue(okJson({ id: 'ses-imported' }));
      await client.importSession({ messages: [] });
      expectRequest('POST', '/api/sessions/import', (b) => {
        expect(b.new_id).toBe(true);
      });
    });
  });

  describe('auth token', () => {
    it('setAuthToken adds Authorization header', async () => {
      mockFetch.mockResolvedValue(okJson({ status: 'ok' }));
      client.setAuthToken('my-token');
      await client.healthCheck();
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8085/health',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer my-token' }),
        }),
      );
    });

    it('clearAuthToken removes Authorization header', async () => {
      mockFetch.mockResolvedValue(okJson({ status: 'ok' }));
      client.setAuthToken('my-token');
      client.clearAuthToken();
      await client.healthCheck();
      const callHeaders = mockFetch.mock.calls[0][1].headers;
      expect(callHeaders).not.toHaveProperty('Authorization');
    });
  });
});
