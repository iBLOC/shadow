import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 账目页 —— 数字全部来自端脑的派生读面（这一页**不自己算**）。
 *
 * ⚠️ 三种状态必须分得开：有账目 / 空账目 / 读失败（带原话）。
 */

vi.mock('../../lib/telencephalonClient', () => ({
  telencephalonClient: {
    listBookkeepingEntries: vi.fn(),
  },
}));

import { BookkeepingPage } from '../BookkeepingPage';
import { telencephalonClient } from '../../lib/telencephalonClient';

const client = telencephalonClient as unknown as {
  listBookkeepingEntries: ReturnType<typeof vi.fn>;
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
});
