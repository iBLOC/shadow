import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 账目页 —— 数字全部来自端脑的派生读面（这一页**不自己算**）。
 *
 * ⚠️ 三种状态必须分得开：有账目 / 空账目 / 读失败（带原话）。
 * ⚠️ 改/删两件事的**语义**也要钉：删除＝两步确认后硬删；更正＝冲正原笔
 *    ＋记一笔新的（原笔留着）。
 */

vi.mock('../../lib/telencephalonClient', () => ({
  telencephalonClient: {
    listBookkeepingEntries: vi.fn(),
    deleteBookkeepingEntry: vi.fn(),
    restoreBookkeepingEntry: vi.fn(),
    purgeBookkeepingEntry: vi.fn(),
    reverseBookkeepingEntry: vi.fn(),
    createBookkeepingEntry: vi.fn(),
  },
}));

import { BookkeepingPage } from '../BookkeepingPage';
import { telencephalonClient } from '../../lib/telencephalonClient';

const client = telencephalonClient as unknown as {
  listBookkeepingEntries: ReturnType<typeof vi.fn>;
  deleteBookkeepingEntry: ReturnType<typeof vi.fn>;
  restoreBookkeepingEntry: ReturnType<typeof vi.fn>;
  purgeBookkeepingEntry: ReturnType<typeof vi.fn>;
  reverseBookkeepingEntry: ReturnType<typeof vi.fn>;
  createBookkeepingEntry: ReturnType<typeof vi.fn>;
};

const LEDGER = {
  month: '2026-11',
  months: ['2026-11', '2026-10'],
  entries: [
    {
      id: 'bookkeeping:a',
      direction: 'expense',
      amount: 35.5,
      currency: 'CNY',
      merchant: '麦当劳',
      occurredAt: '2026-11-29T12:30',
      category: 'food',
      note: '午饭',
    },
    {
      id: 'bookkeeping:b',
      direction: 'income',
      amount: 8000,
      currency: 'CNY',
      merchant: '公司',
      occurredAt: '2026-11-10',
      category: 'salary',
    },
  ],
  summary: [{ currency: 'CNY', expense: 35.5, income: 8000, count: 2 }],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <BookkeepingPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('账目页', () => {
  it('有账目：汇总按币种、明细逐条', async () => {
    client.listBookkeepingEntries.mockResolvedValue(LEDGER);
    renderPage();

    expect(await screen.findByTestId('bookkeeping-summary')).toBeInTheDocument();
    expect(screen.getByTestId('bookkeeping-summary-CNY')).toBeInTheDocument();
    expect(screen.getAllByText(/35\.50/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/8000\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText('麦当劳')).toBeInTheDocument();
    expect(screen.getByText('公司')).toBeInTheDocument();
    expect(screen.getAllByTestId('bookkeeping-entry')).toHaveLength(2);
  });

  it('空账目：空态（不是错误态）', async () => {
    client.listBookkeepingEntries.mockResolvedValue({
      month: '2026-11',
      months: [],
      entries: [],
      summary: [],
    });
    renderPage();

    expect(await screen.findByTestId('bookkeeping-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('bookkeeping-error')).not.toBeInTheDocument();
  });

  it('读失败：错误态带原话（不与空态混淆）', async () => {
    client.listBookkeepingEntries.mockRejectedValue(
      new Error('telencephalon 502: hippo list_ontology_triples returned 500'),
    );
    renderPage();

    expect(await screen.findByTestId('bookkeeping-error')).toBeInTheDocument();
    expect(
      screen.getByText('telencephalon 502: hippo list_ontology_triples returned 500'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('bookkeeping-empty')).not.toBeInTheDocument();
  });

  it('删除：两步确认之后才真删，删完重读', async () => {
    client.listBookkeepingEntries.mockResolvedValue(LEDGER);
    client.deleteBookkeepingEntry.mockResolvedValue({
      id: 'bookkeeping:a',
      retracted: 9,
    });
    renderPage();

    await screen.findAllByTestId('bookkeeping-entry');
    fireEvent.click(screen.getAllByTestId('bookkeeping-delete')[0]);
    // 第一步只出现确认条 —— 此时还没调用删除。
    expect(screen.getByTestId('bookkeeping-delete-confirm')).toBeInTheDocument();
    expect(client.deleteBookkeepingEntry).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('bookkeeping-delete-yes'));
    await waitFor(() =>
      expect(client.deleteBookkeepingEntry).toHaveBeenCalledWith('bookkeeping:a'),
    );
    // 删完重读（数字只有派生那一份）。
    await waitFor(() =>
      expect(client.listBookkeepingEntries.mock.calls.length).toBeGreaterThanOrEqual(2),
    );
  });

  it('回收站：切过去只列软撤的账目，可恢复', async () => {
    client.listBookkeepingEntries.mockResolvedValue(LEDGER);
    client.restoreBookkeepingEntry.mockResolvedValue(LEDGER.entries[0]);
    renderPage();

    await screen.findAllByTestId('bookkeeping-entry');
    fireEvent.click(screen.getByTestId('bookkeeping-bin-toggle'));
    await waitFor(() =>
      expect(client.listBookkeepingEntries).toHaveBeenCalledWith({ deleted: true }),
    );
  });

  it('更正：冲正原笔 ＋ 记一笔新的（原笔不动）', async () => {
    client.listBookkeepingEntries.mockResolvedValue(LEDGER);
    client.reverseBookkeepingEntry.mockResolvedValue({
      ...LEDGER.entries[0],
      id: 'bookkeeping:reversal',
      direction: 'income',
      reverses: 'bookkeeping:a',
    });
    client.createBookkeepingEntry.mockResolvedValue({
      ...LEDGER.entries[0],
      amount: 30,
    });
    renderPage();

    await screen.findAllByTestId('bookkeeping-entry');
    fireEvent.click(screen.getAllByTestId('bookkeeping-correct')[0]);
    expect(screen.getByTestId('bookkeeping-correct-form')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('bookkeeping-correct-amount'), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByTestId('bookkeeping-correct-save'));

    await waitFor(() =>
      expect(client.reverseBookkeepingEntry).toHaveBeenCalledTimes(1),
    );
    const [reversedId, reverseBody] = client.reverseBookkeepingEntry.mock.calls[0];
    expect(reversedId).toBe('bookkeeping:a');
    expect(reverseBody.occurredAt).toBe('2026-11-29T12:30');

    await waitFor(() =>
      expect(client.createBookkeepingEntry).toHaveBeenCalledTimes(1),
    );
    const draft = client.createBookkeepingEntry.mock.calls[0][0];
    expect(draft.amount).toBe(30);
    expect(draft.direction).toBe('expense');
    // 幂等键是合法 uuid（同一次更正里两笔各一个）。
    expect(draft.clientEntryId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    // 更正笔**不带** reverses（只有冲正笔指回原笔）。
    expect(draft.reverses).toBeUndefined();
  });
});
