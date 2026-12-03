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
    reverseBookkeepingEntry: vi.fn(),
    deleteBookkeepingEntry: vi.fn(),
    restoreBookkeepingEntry: vi.fn(),
    purgeBookkeepingEntry: vi.fn(),
  },
}));

import { desktopClientTools } from '../clientTools';
import { telencephalonClient } from '../telencephalonClient';

const client = telencephalonClient as unknown as {
  createBookkeepingEntry: ReturnType<typeof vi.fn>;
  listBookkeepingEntries: ReturnType<typeof vi.fn>;
  reverseBookkeepingEntry: ReturnType<typeof vi.fn>;
  deleteBookkeepingEntry: ReturnType<typeof vi.fn>;
  restoreBookkeepingEntry: ReturnType<typeof vi.fn>;
  purgeBookkeepingEntry: ReturnType<typeof vi.fn>;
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

describe('bookkeeping_correct', () => {
  // ⚠️ **更正＝冲正＋新笔**（2026-12-01 用户裁定）—— 与 UI 那条路**逐字
  // 同形**：① 冲正原笔（写反向新笔、原笔**不动**、留痕）② 再记一条新的。
  // ⇒ ⇒ 不许就地改写原笔（那会绕过「更正留痕」这条裁定）。
  it('要求用户先批准（更正＝两次写）', () => {
    const tool = desktopClientTools.lookup('bookkeeping_correct');
    expect(tool).toBeDefined();
    expect(tool!.requiresApproval).toBe(true);
  });

  it('两跳：先冲正原笔、再记一条新的', async () => {
    client.reverseBookkeepingEntry.mockResolvedValue({ id: ENTRY.id });
    client.createBookkeepingEntry.mockResolvedValue({
      ...ENTRY,
      amount: 8.9,
    });

    const tool = desktopClientTools.lookup('bookkeeping_correct')!;
    const result = (await tool.execute(
      {
        entry_id: ENTRY.id,
        direction: 'expense',
        amount: 8.9,
        occurred_at: '2026-11-30',
        category: 'shopping',
      },
      {},
    )) as { report: string; reversed: string };

    expect(client.reverseBookkeepingEntry).toHaveBeenCalledTimes(1);
    expect(client.reverseBookkeepingEntry.mock.calls[0][0]).toBe(ENTRY.id);
    // 冲正笔落在**原日期**（同月配平）。
    expect(client.reverseBookkeepingEntry.mock.calls[0][1]).toMatchObject({
      occurredAt: '2026-11-30',
    });
    expect(client.createBookkeepingEntry).toHaveBeenCalledTimes(1);
    expect(client.createBookkeepingEntry.mock.calls[0][0]).toMatchObject({
      direction: 'expense',
      amount: 8.9,
      occurredAt: '2026-11-30',
      category: 'shopping',
    });
    expect(result.reversed).toBe(ENTRY.id);
    expect(result.report).toContain('corrected:');
  });

  it('缺 entry_id ⇒ 明确失败（不许猜要改哪一条）', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_correct')!;
    await expect(
      tool.execute(
        { direction: 'expense', amount: 8.9, occurred_at: '2026-11-30' },
        {},
      ),
    ).rejects.toThrow(/entry_id/);
    expect(client.reverseBookkeepingEntry).not.toHaveBeenCalled();
    expect(client.createBookkeepingEntry).not.toHaveBeenCalled();
  });

  it('金额不合法 ⇒ 一次写都不发', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_correct')!;
    await expect(
      tool.execute(
        {
          entry_id: ENTRY.id,
          direction: 'expense',
          amount: 0,
          occurred_at: '2026-11-30',
        },
        {},
      ),
    ).rejects.toThrow(/amount/);
    expect(client.reverseBookkeepingEntry).not.toHaveBeenCalled();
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

describe('bookkeeping_delete', () => {
  // ⚠️ **回收站三操作**（2026-12-03）—— 账目页退场之后的写面承接：
  // delete＝软撤（可捞回）／restore＝捞回／purge＝彻底抹掉（不可恢复）。
  // ⚠️ 与 bookkeeping_correct 的分工：记**错**了走 correct（冲正留痕）；
  // 这笔**不该存在**才走 delete。
  it('要求用户先批准（三档都是写）', () => {
    const tool = desktopClientTools.lookup('bookkeeping_delete');
    expect(tool).toBeDefined();
    expect(tool!.requiresApproval).toBe(true);
  });

  it('action=delete ⇒ 软撤（进回收站）', async () => {
    client.deleteBookkeepingEntry.mockResolvedValue(undefined);
    const tool = desktopClientTools.lookup('bookkeeping_delete')!;
    const result = (await tool.execute(
      { entry_id: ENTRY.id, action: 'delete' },
      {},
    )) as { report: string; action: string; entry_id: string };

    expect(client.deleteBookkeepingEntry).toHaveBeenCalledTimes(1);
    expect(client.deleteBookkeepingEntry).toHaveBeenCalledWith(ENTRY.id);
    expect(client.purgeBookkeepingEntry).not.toHaveBeenCalled();
    expect(result.action).toBe('delete');
    expect(result.entry_id).toBe(ENTRY.id);
    expect(result.report).toContain('trash');
  });

  it('action=restore ⇒ 捞回', async () => {
    client.restoreBookkeepingEntry.mockResolvedValue(undefined);
    const tool = desktopClientTools.lookup('bookkeeping_delete')!;
    const result = (await tool.execute(
      { entry_id: ENTRY.id, action: 'restore' },
      {},
    )) as { report: string; action: string };

    expect(client.restoreBookkeepingEntry).toHaveBeenCalledWith(ENTRY.id);
    expect(result.report).toContain('restored');
  });

  it('action=purge ⇒ 彻底抹掉（模型必须先确认过）', async () => {
    client.purgeBookkeepingEntry.mockResolvedValue(undefined);
    const tool = desktopClientTools.lookup('bookkeeping_delete')!;
    const result = (await tool.execute(
      { entry_id: ENTRY.id, action: 'purge' },
      {},
    )) as { report: string; action: string };

    expect(client.purgeBookkeepingEntry).toHaveBeenCalledWith(ENTRY.id);
    expect(client.deleteBookkeepingEntry).not.toHaveBeenCalled();
    expect(result.report).toContain('permanently');
  });

  it('action 不在词表 ⇒ 一次写都不发', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_delete')!;
    await expect(
      tool.execute({ entry_id: ENTRY.id, action: 'remove' }, {}),
    ).rejects.toThrow(/action/);
    expect(client.deleteBookkeepingEntry).not.toHaveBeenCalled();
    expect(client.restoreBookkeepingEntry).not.toHaveBeenCalled();
    expect(client.purgeBookkeepingEntry).not.toHaveBeenCalled();
  });

  it('缺 entry_id ⇒ 明确失败（不许猜要删哪一条）', async () => {
    const tool = desktopClientTools.lookup('bookkeeping_delete')!;
    await expect(
      tool.execute({ action: 'delete' }, {}),
    ).rejects.toThrow(/entry_id/);
    expect(client.deleteBookkeepingEntry).not.toHaveBeenCalled();
  });
});

describe('bookkeeping_list 的回收站面', () => {
  it('deleted=true ⇒ 列回收站（恢复/彻底删除前先看得见）', async () => {
    client.listBookkeepingEntries.mockResolvedValue({
      month: '2026-12',
      months: ['2026-12'],
      entries: [],
      summary: [],
    });
    const tool = desktopClientTools.lookup('bookkeeping_list')!;
    await tool.execute({ deleted: true }, {});
    expect(client.listBookkeepingEntries).toHaveBeenCalledWith({ deleted: true });
  });
});
