import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 记账工具 —— 「订单截图 → VLM 抽字段 → **用户确认** → 写本体」那条链的
 * 客户端一半。
 *
 * ⚠️ 这里钉三件事：
 * ① `bookkeeping_record` **必须** `requiresApproval`（确认是本能力的安全阀）；
 * ② 必填三格（direction / amount / occurred_at）进 JSON Schema；
 * ③ 参数读不出来 → **明确失败**，不许悄悄记一笔错的。
 */

vi.mock('../telencephalonClient', () => ({
  telencephalonClient: {
    createBookkeepingEntry: vi.fn(),
    listBookkeepingEntries: vi.fn(),
  },
}));

import { desktopClientTools } from '../clientTools';
import { telencephalonClient } from '../telencephalonClient';

const client = telencephalonClient as unknown as {
  createBookkeepingEntry: ReturnType<typeof vi.fn>;
  listBookkeepingEntries: ReturnType<typeof vi.fn>;
};

const ENTRY = {
  id: 'bookkeeping:8f14e45f-ceea-467a-9e4b-3a1b2c3d4e5f',
  direction: 'expense',
  amount: 35.5,
  currency: 'CNY',
  merchant: '麦当劳',
  occurredAt: '2026-11-29T12:30',
  category: 'food',
};

beforeEach(() => {
  // jsdom 不一定带 `crypto.randomUUID` ⇒ 判据给一个固定值
  // （幂等键的形状只要是个字符串就够这一层判）。
  vi.stubGlobal('crypto', {
    randomUUID: () => '8f14e45f-ceea-467a-9e4b-3a1b2c3d4e5f',
  });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('bookkeeping_record', () => {
  it('要求用户先批准（确认才写）', () => {
    const tool = desktopClientTools.lookup('bookkeeping_record');
    expect(tool).toBeDefined();
    expect(tool!.requiresApproval).toBe(true);
  });

  it('必填三格进 JSON Schema', () => {
    const params = desktopClientTools.lookup('bookkeeping_record')!.parameters as {
      required?: string[];
    };
    expect(params.required).toEqual(
      expect.arrayContaining(['direction', 'amount', 'occurred_at']),
    );
  });

  it('把参数映射成草稿（带幂等键）并回一句回执', async () => {
    client.createBookkeepingEntry.mockResolvedValue(ENTRY);
    const tool = desktopClientTools.lookup('bookkeeping_record')!;

    const result = (await tool.execute(
      {
        direction: 'expense',
        amount: 35.5,
        occurred_at: '2026-11-29T12:30',
        merchant: '麦当劳',
        category: 'food',
        note: '午饭',
      },
      {},
    )) as { report: string; entry: typeof ENTRY };

    expect(client.createBookkeepingEntry).toHaveBeenCalledTimes(1);
    expect(client.createBookkeepingEntry.mock.calls[0][0]).toMatchObject({
      clientEntryId: '8f14e45f-ceea-467a-9e4b-3a1b2c3d4e5f',
      direction: 'expense',
      amount: 35.5,
      occurredAt: '2026-11-29T12:30',
      merchant: '麦当劳',
      category: 'food',
      note: '午饭',
    });
    expect(result.entry).toEqual(ENTRY);
    expect(result.report).toContain('recorded:');
    expect(result.report).toContain('bookkeeping:');
  });

  it('金额读不出来 ⇒ 明确失败（不猜、不写）', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_record')!;
    await expect(
      tool.execute({ direction: 'expense', occurred_at: '2026-11-29' }, {}),
    ).rejects.toThrow(/amount/);
    expect(client.createBookkeepingEntry).not.toHaveBeenCalled();
  });

  it('没有日期 ⇒ 明确失败（不许拿今天顶替）', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_record')!;
    await expect(
      tool.execute({ direction: 'expense', amount: 35.5 }, {}),
    ).rejects.toThrow(/occurred_at/);
    expect(client.createBookkeepingEntry).not.toHaveBeenCalled();
  });

  it('方向不在词表里 ⇒ 明确失败', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_record')!;
    await expect(
      tool.execute(
        { direction: 'spent', amount: 35.5, occurred_at: '2026-11-29' },
        {},
      ),
    ).rejects.toThrow(/direction/);
    expect(client.createBookkeepingEntry).not.toHaveBeenCalled();
  });
});

describe('bookkeeping_list', () => {
  it('只读（不需要确认）', () => {
    const tool = desktopClientTools.lookup('bookkeeping_list');
    expect(tool).toBeDefined();
    // 字段是可选的：没写＝不需要批准（与 `requiresApproval: false` 同义）。
    expect(tool!.requiresApproval).toBeFalsy();
  });

  it('把月汇总与明细写成一句给模型看的报告', async () => {
    client.listBookkeepingEntries.mockResolvedValue({
      month: '2026-11',
      months: ['2026-11'],
      entries: [ENTRY],
      summary: [{ currency: 'CNY', expense: 35.5, income: 0, count: 1 }],
    });
    const tool = desktopClientTools.lookup('bookkeeping_list')!;
    const result = (await tool.execute({ month: '2026-11' }, {})) as {
      report: string;
    };

    expect(client.listBookkeepingEntries).toHaveBeenCalledWith({ month: '2026-11' });
    expect(result.report).toContain('2026-11');
    expect(result.report).toContain('CNY expense 35.50');
    expect(result.report).toContain('麦当劳');
  });
});

describe('bookkeeping_record 的幂等键与证据图', () => {
  it('同一次工具调用的重试复用 clientEntryId；不同调用各一个', async () => {
    let seq = 0;
    vi.stubGlobal('crypto', {
      randomUUID: () => `uuid-${++seq}`,
    });
    client.createBookkeepingEntry.mockResolvedValue(ENTRY);
    const tool = desktopClientTools.lookup('bookkeeping_record')!;
    const args = { direction: 'expense', amount: 35.5, occurred_at: '2026-11-29' };

    await tool.execute(args, { toolCallId: 'call-1' });
    await tool.execute(args, { toolCallId: 'call-1' });
    await tool.execute(args, { toolCallId: 'call-2' });

    const ids = client.createBookkeepingEntry.mock.calls.map(
      (c: unknown[]) => (c[0] as { clientEntryId: string }).clientEntryId,
    );
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('当轮图片归档后，草稿带 evidenceArtifactId（证据图）', async () => {
    const { setTurnAttachmentArtifactIds } = await import('../chatAttachmentArtifacts');
    setTurnAttachmentArtifactIds(['doc-7']);
    client.createBookkeepingEntry.mockResolvedValue(ENTRY);
    const tool = desktopClientTools.lookup('bookkeeping_record')!;

    await tool.execute(
      { direction: 'expense', amount: 35.5, occurred_at: '2026-11-29' },
      { toolCallId: 'call-evidence' },
    );

    const draft = client.createBookkeepingEntry.mock.calls[0][0] as {
      evidenceArtifactId?: string;
    };
    expect(draft.evidenceArtifactId).toBe('doc-7');
    setTurnAttachmentArtifactIds([]);
  });
});
