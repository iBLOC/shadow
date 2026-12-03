import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';

const { telencephalonState } = vi.hoisted(() => ({
  telencephalonState: { connection: { baseUrl: 'http://localhost:8085' } },
}));

vi.mock('../platform', () => ({
  // ⚠️ `isTauri` 也要给 —— client 现在会走 `lib/adminToken.ts`（读 admin 钥匙）
  // ⇒ ⇒ 而 adminToken 判「是不是 Tauri」用的就是它 ⇒ ⇒ 少了它 ⇒ TypeError。
  isTauri: () => false,
  prefrontalUrl: () => 'http://localhost:8085',
}));

vi.mock('../telencephalonClient', () => ({
  telencephalonClient: { setBaseUrl: vi.fn() },
  // ⚠️ 2026-12-03：client 现在**还要** `parseTelencephalonErrorCode`
  //   （端脑那枚数字码）⇒ ⇒ mock 少给这个导出 ⇒ ⇒ **整个模块 import 就炸**
  //   ⇒ ⇒ 那一整个文件的判据全红 ⇒ ⇒ 通形:**mock 要跟上 client 的依赖**。
  parseTelencephalonErrorCode: (body: string): number | undefined => {
    try {
      const parsed = JSON.parse(body) as { error?: { code?: number } };
      const code = parsed?.error?.code;
      return typeof code === 'number' ? code : undefined;
    } catch {
      return undefined;
    }
  },
}));

vi.mock('../../stores/telencephalonStore', () => ({
  useTelencephalonStore: {
    getState: () => ({
      connection: telencephalonState.connection,
      setBaseUrl: (url: string) => { telencephalonState.connection.baseUrl = url; },
    }),
  },
}));

describe('prefrontalClient', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    telencephalonState.connection.baseUrl = 'http://localhost:8085';
    mockFetch = vi.fn();
    global.fetch = mockFetch;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('telencephalon-aware baseUrl', () => {
    it('accepts custom baseUrl override', async () => {
      const { PrefrontalClient } = await import('../prefrontalClient');
      const client = new PrefrontalClient('http://custom:9090');
      mockFetch.mockResolvedValue({
        ok: true, status: 200, statusText: 'OK',
        json: async () => ({ status: 'ok' }),
        text: async () => '{"status":"ok"}',
      });
      await client.healthCheck();
      expect(mockFetch).toHaveBeenCalledWith(
        'http://custom:9090/health',
        expect.any(Object),
      );
    });

    it('falls back to platform prefrontalUrl when no telencephalon override', async () => {
      const { PrefrontalClient } = await import('../prefrontalClient');
      const client = new PrefrontalClient();
      mockFetch.mockResolvedValue({
        ok: true, status: 200, statusText: 'OK',
        json: async () => ({ status: 'ok' }),
        text: async () => '{"status":"ok"}',
      });
      await client.healthCheck();
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8085/health',
        expect.any(Object),
      );
    });
  });

  describe('A2A delegation', () => {
    it('delegateToPeer sends POST /api/a2a/delegate with peer_id, message, wait', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({
          text: 'Delegated response from peer',
          task_id: 'task-123',
          state: 'completed',
        }),
      });

      const { prefrontalClient } = await import('../prefrontalClient');
      const result = await prefrontalClient.delegateToPeer('peer-uuid', 'Hello peer', true);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8085/api/a2a/delegate',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            peer_id: 'peer-uuid',
            message: 'Hello peer',
            wait: true,
          }),
        })
      );
      expect(result.text).toBe('Delegated response from peer');
      expect(result.task_id).toBe('task-123');
      expect(result.state).toBe('completed');
    });

    it('delegateToPeer waits=false for fire-and-forget mode', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({
          text: '',
          task_id: 'task-456',
          state: 'queued',
        }),
      });

      const { prefrontalClient } = await import('../prefrontalClient');
      const result = await prefrontalClient.delegateToPeer('peer-uuid', 'Run async task', false);

      const call = mockFetch.mock.calls[0];
      expect(JSON.parse(call[1].body as string)).toEqual({
        peer_id: 'peer-uuid',
        message: 'Run async task',
        wait: false,
      });
      expect(result.state).toBe('queued');
    });

    it('returns error shape on failure', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({
          error: {
            code: 'invalid_request',
            message: 'Peer not found',
            param: 'peer_id',
          },
        }),
      });

      const { prefrontalClient } = await import('../prefrontalClient');
      await expect(
        prefrontalClient.delegateToPeer('invalid-peer', 'test', true)
      ).rejects.toThrow('HTTP 400');
    });

    it('getA2ATask fetches GET /api/a2a/peers/{peer_id}/tasks/{task_id}', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Map([['content-type', 'application/json']]),
        // ⚠️ 夹具必须是**服务端真回包**的形状：平台的 `protocol::Task`
        //    ⇒ `{id, status:{state, message, timestamp}}`（`state` **大写**）。
        // ⚠️ 以前这里手抄的是 `{task_id, state, result:{text}}` —— 服务端**不这么回**
        //    ⇒ ⇒ 那测的是「夹具自己」，不是真链路。
        json: async () => ({
          id: 'task-789',
          status: { state: 'COMPLETED', message: 'Task result', timestamp: 1793870000 },
          history: [],
        }),
      });

      const { prefrontalClient } = await import('../prefrontalClient');
      const result = await prefrontalClient.getA2ATask('peer-uuid', 'task-789');

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8085/api/a2a/peers/peer-uuid/tasks/task-789',
        expect.objectContaining({ method: 'GET' })
      );
      expect(result.id).toBe('task-789');
      expect(result.status.state).toBe('COMPLETED');
      expect(result.status.message).toBe('Task result');
    });

    it('cancelA2ATask sends DELETE /api/a2a/peers/{peer_id}/tasks/{task_id}/cancel', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Map([['content-type', 'application/json']]),
        // ⚠️ 服务端回的是 **`null`**（`cancel_a2a_task` 序列化 `()`）
        //    ⇒ ⇒ **不是** `{success:true}`。
        json: async () => null,
      });

      const { prefrontalClient } = await import('../prefrontalClient');
      const result = await prefrontalClient.cancelA2ATask('peer-uuid', 'task-789');

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8085/api/a2a/peers/peer-uuid/tasks/task-789/cancel',
        expect.objectContaining({ method: 'DELETE' })
      );
      expect(result).toBeNull();
    });
  });
});