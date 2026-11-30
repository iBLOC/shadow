import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Loader2, Receipt, RefreshCw } from 'lucide-react';

import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { telencephalonClient } from '../lib/telencephalonClient';
import type {
  BookkeepingEntry,
  BookkeepingLedger,
  BookkeepingSummaryRow,
} from '../lib/telencephalonClient';

function directionLabel(direction: string, t: (key: string) => string): string {
  return direction === 'income'
    ? t('bookkeeping.direction.income')
    : t('bookkeeping.direction.expense');
}

function categoryLabel(category: string, t: (key: string) => string): string {
  return t(`bookkeeping.category.${category}`);
}

function money(value: number): string {
  return value.toFixed(2);
}

/**
 * **账目页** —— 本体派生出来的记账视图。
 *
 * ⚠️ **这一页不自己算数**：月过滤、按币种汇总、月份列表全部来自端脑
 * `GET /shadow/v1/bookkeeping/entries`（从本体三元组派生）⇒ ⇒ 两端看到的
 * 是**同一份数字**；客户端只负责排版。
 *
 * ⚠️ **读不出来就说真话**：没有账目是空态；端脑/海马体读失败是错误态
 * 并带原话 —— 两者不许混成一句「暂无数据」。
 */
export function BookkeepingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [ledger, setLedger] = useState<BookkeepingLedger | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextMonth: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const next = await telencephalonClient.listBookkeepingEntries(
        nextMonth ? { month: nextMonth } : {},
      );
      setLedger(next);
      setMonth(next.month);
    } catch (err) {
      // 原话保留 —— 页面下方原样展示（不塞进 i18n 插值）。
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  const monthOptions = Array.from(
    new Set([...(ledger?.months ?? []), ledger?.month].filter((m): m is string => !!m)),
  );

  return (
    <div className="page" data-testid="bookkeeping-page">
      <header className="page-header">
        <div>
          <h1 className="flex items-center gap-2">
            <Receipt className="h-6 w-6" />
            {t('bookkeeping.title')}
          </h1>
          <p className="subtitle">{t('bookkeeping.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          {monthOptions.length > 0 ? (
            <Select
              value={month ?? undefined}
              onValueChange={(value) => {
                setMonth(value);
                void load(value);
              }}
            >
              <SelectTrigger className="w-36" data-testid="bookkeeping-month">
                <SelectValue placeholder={t('bookkeeping.month')} />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Button
            variant="outline"
            onClick={() => void load(month)}
            disabled={loading}
            icon={
              loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )
            }
          >
            {t('bookkeeping.retry')}
          </Button>
        </div>
      </header>

      {error ? (
        <Card className="border-destructive/40 bg-destructive/5" data-testid="bookkeeping-error">
          <CardContent className="flex flex-col gap-2 p-4">
            <span className="text-sm font-semibold text-destructive">
              {t('bookkeeping.loadError')}
            </span>
            {/* 原话逐字落在界面上。 */}
            <span className="break-words text-xs text-destructive/90">{error}</span>
            <div>
              <Button variant="outline" size="sm" onClick={() => void load(month)}>
                {t('bookkeeping.retry')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : loading && !ledger ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('bookkeeping.loading')}
        </div>
      ) : ledger ? (
        <>
          <section
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            data-testid="bookkeeping-summary"
          >
            {ledger.summary.length === 0 ? (
              <Card className="sm:col-span-2 lg:col-span-3">
                <CardContent className="p-4 text-sm text-muted-foreground">
                  {t('bookkeeping.summaryEmpty')}
                </CardContent>
              </Card>
            ) : (
              ledger.summary.map((row) => (
                <SummaryCard key={row.currency} row={row} t={(key) => t(key)} />
              ))
            )}
          </section>

          {ledger.entries.length === 0 ? (
            <Card data-testid="bookkeeping-empty">
              <CardContent className="flex flex-col items-start gap-3 p-6">
                <span className="text-sm font-medium text-foreground">
                  {t('bookkeeping.empty')}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t('bookkeeping.emptyHint')}
                </span>
                <Button size="sm" onClick={() => navigate('/chat')}>
                  {t('bookkeeping.goChat')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="divide-y divide-border p-0">
                {ledger.entries.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} t={(key) => t(key)} />
                ))}
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}

function SummaryCard({
  row,
  t,
}: {
  row: BookkeepingSummaryRow;
  t: (key: string) => string;
}) {
  return (
    <Card data-testid={`bookkeeping-summary-${row.currency}`}>
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">{row.currency}</span>
          <span className="text-[11px] text-muted-foreground">
            {t('bookkeeping.count')} {row.count}
          </span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <span className="text-destructive">
            {t('bookkeeping.expense')} {money(row.expense)}
          </span>
          <span className="text-success">
            {t('bookkeeping.income')} {money(row.income)}
          </span>
          <span className="text-foreground">
            {t('bookkeeping.balance')} {money(row.income - row.expense)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function EntryRow({
  entry,
  t,
}: {
  entry: BookkeepingEntry;
  t: (key: string) => string;
}) {
  const income = entry.direction === 'income';
  return (
    <div
      className="flex items-center justify-between gap-3 px-4 py-3"
      data-testid="bookkeeping-entry"
    >
      <div className="min-w-0 flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <Badge variant={income ? 'success' : 'warning'} size="sm">
            {directionLabel(entry.direction, t)}
          </Badge>
          <span className="truncate text-sm font-medium text-foreground">
            {entry.merchant || '—'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{entry.occurredAt}</span>
          <span>·</span>
          <span>{categoryLabel(entry.category, t)}</span>
          {entry.note ? (
            <>
              <span>·</span>
              <span className="truncate">{entry.note}</span>
            </>
          ) : null}
        </div>
      </div>
      <div
        className={`shrink-0 text-right text-sm font-semibold tabular-nums ${
          income ? 'text-success' : 'text-destructive'
        }`}
      >
        {income ? '+' : '−'}
        {money(entry.amount)}
        <span className="ml-1 text-xs font-normal text-muted-foreground">
          {entry.currency}
        </span>
      </div>
    </div>
  );
}
