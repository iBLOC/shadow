import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';

// ⚠️ **admin 钥匙要 mock**（P3）：`adminHeaders()` 在拿不到钥匙时**故意
// 不带头**（空串会把门骗开）⇒ ⇒ 测试环境里没有 Tauri ⇒ ⇒ 不 mock 就
// 断言不到那个头 ⇒ ⇒ 「runFlow 带 admin 钥匙」那一格就测不到。
vi.mock('../adminToken', () => ({
  adminHeaders: async () => ({ 'X-Admin-Token': 'test-admin-token' }),
  getAdminToken: async () => 'test-admin-token',
  __resetAdminTokenCache: () => {},
}));

describe('TelencephalonClient flow API', () => {
  let mockFetch: ReturnType<typeof vi.fn>;
  let client: import('../telencephalonClient').TelencephalonClient;

  beforeEach(async () => {
    mockFetch = vi.fn();
    global.fetch = mockFetch;
    const { TelencephalonClient } = await import('../telencephalonClient');
    client = new TelencephalonClient({ baseUrl: 'http://localhost:60080' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('listFlows', () => {
    it('calls GET /api/flows with query params', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          { id: 'flow-1', name: 'TestFlow', version: '1.0.0', is_draft: false, tags: ['test'] },
        ],
      });

      const result = await client.listFlows({ name: 'TestFlow', tag: 'test', isDraft: false });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows?name=TestFlow&tag=test&is_draft=false',
        expect.any(Object),
      );
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('TestFlow');
    });

    it('calls GET /api/flows without params when none provided', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [],
      });

      await client.listFlows();

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows',
        expect.any(Object),
      );
    });
  });

  describe('createFlow', () => {
    it('POSTs the flow body and returns FlowDefinition', async () => {
      const flowDef = {
        id: 'new-flow',
        name: 'NewFlow',
        version: '0.1.0',
        schema_version: '1.0',
        nodes: [],
        edges: [],
        inputs: [],
        outputs: [],
      };
      mockFetch.mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => flowDef,
      });

      const result = await client.createFlow(flowDef as any);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(flowDef),
        }),
      );
      expect(result.id).toBe('new-flow');
    });
  });

  describe('getFlow', () => {
    it('calls GET /api/flows/{id}', async () => {
      const flowDef = { id: 'flow-123', name: 'Test', version: '1.0', schema_version: '1.0' };
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => flowDef,
      });

      const result = await client.getFlow('flow-123');

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows/flow-123',
        expect.any(Object),
      );
      expect(result.id).toBe('flow-123');
    });
  });

  describe('runFlow', () => {
    // ⚠️ **2026-11-19 P3：形状一次性切换** —— 以前这里钉的是
    // `POST /api/flows/by-name/{name}/invoke` ⇒ ⇒ **服务端没有那条路由**
    // ⇒ ⇒ 桌面的 flow run **今天是 404**（而且还漏了 admin 钥匙 ⇒ 403）。
    // ⇒ ⇒ 现在与服务端、与移动端**同一条路**（按 id）＋ **带 admin 钥匙**
    // ＋ 回包是**结构化 outcome**。
    it('calls POST /api/flows/{id}/run with inputs and the admin credential', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: 'completed', outputs: { result: 'done' } }),
      });

      const result = await client.runFlow('flow-123', { input1: 'value1' }, { sessionId: 'sess-123' });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows/flow-123/run',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ inputs: { input1: 'value1' }, session_id: 'sess-123' }),
        }),
      );
      // ⚠️ **门型 `auto` ⇒ POST ⇒ admin** ⇒ ⇒ 少递那把钥匙就是 403。
      const [, init] = mockFetch.mock.calls[0];
      expect((init.headers as Record<string, string>)['X-Admin-Token']).toBe(
        'test-admin-token',
      );
      expect(result.status).toBe('completed');
      expect(result.outputs).toEqual({ result: 'done' });
    });

    it('reads the paused outcome (official interruptId included)', async () => {
      // ⚠️ **暂停不是失败** —— 它有**自己的结局** ⇒ ⇒ 客户端要认得它，
      // 而且**那枚 id**（resume 要配的钥匙）不许丢。
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'paused',
          requestedInput: {
            id: 'int-abc-123',
            reason: 'human_input',
            message: '批准这次写库吗？',
          },
        }),
      });

      const result = await client.runFlow('flow-123', {});

      expect(result.status).toBe('paused');
      expect(result.outputs).toBeNull();
      expect(result.requestedInput?.id).toBe('int-abc-123');
      expect(result.requestedInput?.message).toBe('批准这次写库吗？');
    });
  });

  describe('listDrafts', () => {
    it('calls GET /api/flows/draft and unwraps the flow of each draft', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          drafts: [
            {
              flow: { id: 'draft-1', name: 'Draft1', version: '0.1.0', schema_version: '1.0' },
              provenance: { source: 'trace-1' },
            },
          ],
        }),
      });

      const result = await client.listDrafts();

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows/draft',
        expect.any(Object),
      );
      expect(result).toHaveLength(1);
      // ⚠️ **必须解包 `flow`** —— 服务端回的是 `[{flow, provenance}]`
      // ⇒ ⇒ 不解包的话 id/name/version 全是 undefined（界面显示「未命名」）。
      expect(result[0].id).toBe('draft-1');
    });

    it('handles response as array directly', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          {
            flow: { id: 'draft-2', name: 'Draft2', version: '0.1.0', schema_version: '1.0' },
            provenance: { source: 'trace-2' },
          },
        ],
      });

      const result = await client.listDrafts();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('draft-2');
    });
  });

  describe('promoteDraft', () => {
    it('POSTs to /api/flows/draft/{id}/promote and returns FlowDefinition', async () => {
      const promoted = { id: 'flow-promoted', name: 'Promoted', version: '1.0.0', schema_version: '1.0' };
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => promoted,
      });

      const result = await client.promoteDraft('draft-123');

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows/draft/draft-123/promote',
        expect.objectContaining({
          method: 'POST',
          body: '{}',
        }),
      );
      expect(result.id).toBe('flow-promoted');
    });
  });

  describe('rejectDraft', () => {
    it('POSTs to /api/flows/draft/{id}/reject', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 204,
      });

      await client.rejectDraft('draft-456');

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:60080/api/flows/draft/draft-456/reject',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });
});
