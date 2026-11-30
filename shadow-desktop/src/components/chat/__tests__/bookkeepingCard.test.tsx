import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToolCallMessageCard } from '../ToolCallMessageCard';
import type { ToolCallMessage } from '../../../types';

/**
 * 「待入账」卡片 —— 用户点确认**之前**要看清这一笔。
 *
 * ⚠️ 全局 i18n mock 是**键透传** ⇒ ⇒ 断言落在键上（与既有页面判据同一口径）。
 */

function call(overrides: Partial<ToolCallMessage> = {}): ToolCallMessage {
  return {
    id: 'c1',
    name: 'bookkeeping_record',
    args: {
      direction: 'expense',
      amount: 35.5,
      currency: 'CNY',
      merchant: '麦当劳',
      occurred_at: '2026-11-29T12:30',
      category: 'food',
      note: '午饭',
    },
    status: 'awaiting-approval',
    ...overrides,
  };
}

describe('记账卡片', () => {
  it('待入账：展示这笔账的关键字段，批准/拒绝都在', async () => {
    const onApprove = vi.fn();
    const onDeny = vi.fn();
    render(
      <ToolCallMessageCard call={call()} onApprove={onApprove} onDeny={onDeny} />,
    );

    expect(screen.getByTestId('bookkeeping-card')).toBeInTheDocument();
    expect(screen.getByText('bookkeeping.card.pending')).toBeInTheDocument();
    expect(screen.getByText('35.50')).toBeInTheDocument();
    expect(screen.getByText('CNY')).toBeInTheDocument();
    expect(screen.getByText('麦当劳')).toBeInTheDocument();
    expect(screen.getByText('2026-11-29T12:30')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('bookkeeping-card-approve'));
    await waitFor(() => expect(onApprove).toHaveBeenCalledTimes(1));
    // 批准那颗按钮会把状态切到「提交中」；等它回落后再点拒绝。
    await waitFor(() =>
      expect(screen.getByTestId('bookkeeping-card-deny')).not.toBeDisabled(),
    );

    fireEvent.click(screen.getByTestId('bookkeeping-card-deny'));
    await waitFor(() => expect(onDeny).toHaveBeenCalledTimes(1));
  });

  it('缺必填（金额）⇒ 点名缺哪格，批准按钮禁用', () => {
    render(
      <ToolCallMessageCard
        call={call({
          args: { direction: 'expense', occurred_at: '2026-11-29' },
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
      />,
    );

    expect(screen.getByTestId('bookkeeping-card-missing')).toBeInTheDocument();
    expect(screen.getByTestId('bookkeeping-card-missing').textContent).toContain(
      'amount',
    );
    expect(screen.getByTestId('bookkeeping-card-approve')).toBeDisabled();
  });

  it('已入账：显示账目 id', () => {
    render(
      <ToolCallMessageCard
        call={call({
          status: 'succeeded',
          result: {
            report: 'recorded: …',
            entry: { id: 'bookkeeping:abc' },
          },
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
      />,
    );

    expect(screen.getByText('bookkeeping.card.committed')).toBeInTheDocument();
    expect(screen.getByText('bookkeeping:abc')).toBeInTheDocument();
    expect(screen.queryByTestId('bookkeeping-card-approve')).not.toBeInTheDocument();
  });

  it('失败：端脑原话逐字落在界面上', () => {
    render(
      <ToolCallMessageCard
        call={call({
          status: 'failed',
          errorText: 'hippo teach_triple returned 502: boom',
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
      />,
    );

    expect(screen.getByText('bookkeeping.card.failed')).toBeInTheDocument();
    expect(
      screen.getByText('hippo teach_triple returned 502: boom'),
    ).toBeInTheDocument();
  });
});
