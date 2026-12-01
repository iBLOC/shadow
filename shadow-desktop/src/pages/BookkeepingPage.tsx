import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Loader2, Pencil, Receipt, RefreshCw, Trash2 } from 'lucide-react';

import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Input } from '../components/ui/input';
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
  // 行内操作：哪一行在忙（删除/更正）＋ 那一次的原话失败（不与读失败混）。
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  /**
   * **撤回一笔**（硬删，用户已在行内二次确认过）。删完重读 —— 数字只有
   * 派生那一份，页面不自己扣减。
   */
  const handleDelete = useCallback(
    async (id: string) => {
      setBusyId(id);
      setActionError(null);
      try {
        await telencephalonClient.deleteBookkeepingEntry(id);
        await load(month);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyId(null);
      }
    },
    [load, month],
  );

  /**
   * **更正一笔**：先**冲正**原笔（写反向新笔、原笔不动），再记一条新的。
   * 冲正笔的 `reverses` 指回原笔 ⇒ ⇒ 账目页看得见「哪一笔被冲了」。
   */
  const handleCorrect = useCallback(
    async (entry: BookkeepingEntry, patch: CorrectPatch) => {
      setBusyId(entry.id);
      setActionError(null);
      try {
        await telencephalonClient.reverseBookkeepingEntry(entry.id, {
          // 冲正笔落在**原日期**（同月配平）；幂等键每次更正生成一次。
          clientEntryId: crypto.randomUUID(),
          occurredAt: entry.occurredAt,
          note: `${t('bookkeeping.reverses')} ${entry.id}`,
        });
        await telencephalonClient.createBookkeepingEntry({
          clientEntryId: crypto.randomUUID(),
          direction: patch.direction,
          amount: patch.amount,
          currency: entry.currency,
          merchant: patch.merchant || undefined,
          occurredAt: patch.occurredAt,
          category: patch.category || undefined,
          note: patch.note || undefined,
          evidenceArtifactId: entry.evidence,
        });
        await load(month);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyId(null);
      }
    },
    [load, month, t],
  );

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
          {actionError ? (
            <Card
              className="border-destructive/40 bg-destructive/5"
              data-testid="bookkeeping-action-error"
            >
              <CardContent className="flex flex-col gap-1 p-3">
                <span className="text-xs font-semibold text-destructive">
                  {t('bookkeeping.actionFailed')}
                </span>
                <span className="break-words text-xs text-destructive/90">{actionError}</span>
              </CardContent>
            </Card>
          ) : null}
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
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    busy={busyId === entry.id}
                    onDelete={handleDelete}
                    onCorrect={handleCorrect}
                    t={(key) => t(key)}
                  />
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

/** 更正表单的改动（用户改完之后的整组值）。 */
interface CorrectPatch {
  direction: 'expense' | 'income';
  amount: number;
  merchant: string;
  occurredAt: string;
  category: string;
  note: string;
}

function EntryRow({
  entry,
  busy,
  onDelete,
  onCorrect,
  t,
}: {
  entry: BookkeepingEntry;
  busy: boolean;
  onDelete: (id: string) => Promise<void>;
  onCorrect: (entry: BookkeepingEntry, patch: CorrectPatch) => Promise<void>;
  t: (key: string) => string;
}) {
  const income = entry.direction === 'income';
  // 删除是**两步**（硬删不可恢复）：先点「删除」⇒ 行内出现确认。
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<CorrectPatch>({
    direction: entry.direction === 'income' ? 'income' : 'expense',
    amount: entry.amount,
    merchant: entry.merchant ?? '',
    occurredAt: entry.occurredAt,
    category: entry.category,
    note: entry.note ?? '',
  });
  const amountInvalid = !Number.isFinite(form.amount) || form.amount <= 0;

  return (
    <div className="flex flex-col gap-2 px-4 py-3" data-testid="bookkeeping-entry">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <Badge variant={income ? 'success' : 'warning'} size="sm">
              {directionLabel(entry.direction, t)}
            </Badge>
            <span className="truncate text-sm font-medium text-foreground">
              {entry.merchant || '—'}
            </span>
            {entry.reverses ? (
              <Badge variant="outline" size="sm" data-testid="bookkeeping-reverses">
                {t('bookkeeping.reverses')}
              </Badge>
            ) : null}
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
        <div className="flex items-center gap-2">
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
          <Button
            variant="ghost"
            size="sm"
            data-testid="bookkeeping-correct"
            disabled={busy || editing}
            onClick={() => {
              setConfirming(false);
              setEditing((v) => !v);
            }}
            icon={<Pencil className="h-3.5 w-3.5" />}
          >
            {t('bookkeeping.correct')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            data-testid="bookkeeping-delete"
            disabled={busy || confirming}
            onClick={() => {
              setEditing(false);
              setConfirming(true);
            }}
            icon={<Trash2 className="h-3.5 w-3.5" />}
          >
            {t('bookkeeping.delete')}
          </Button>
        </div>
      </div>

      {confirming ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded border border-destructive/40 bg-destructive/5 px-3 py-2"
          data-testid="bookkeeping-delete-confirm"
        >
          <span className="text-xs text-destructive">
            {t('bookkeeping.deleteConfirm')}
          </span>
          <Button
            variant="destructive"
            size="sm"
            data-testid="bookkeeping-delete-yes"
            disabled={busy}
            onClick={() => void onDelete(entry.id)}
          >
            {t('bookkeeping.deleteYes')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
            {t('bookkeeping.cancel')}
          </Button>
        </div>
      ) : null}

      {editing ? (
        <div className="flex flex-col gap-2" data-testid="bookkeeping-correct-form">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={form.direction}
              onValueChange={(value) =>
                setForm((f) => ({ ...f, direction: value as CorrectPatch['direction'] }))
              }
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="expense">{t('bookkeeping.direction.expense')}</SelectItem>
                <SelectItem value="income">{t('bookkeeping.direction.income')}</SelectItem>
              </SelectContent>
            </Select>
            <Input
              className="w-28"
              data-testid="bookkeeping-correct-amount"
              value={form.amount}
              onChange={(e) =>
                setForm((f) => ({ ...f, amount: Number(e.target.value) }))
              }
            />
            <span className="text-xs text-muted-foreground">{entry.currency}</span>
            <Input
              className="w-40"
              placeholder={t('bookkeeping.merchant')}
              value={form.merchant}
              onChange={(e) => setForm((f) => ({ ...f, merchant: e.target.value }))}
            />
            <Input
              className="w-44"
              data-testid="bookkeeping-correct-date"
              value={form.occurredAt}
              onChange={(e) => setForm((f) => ({ ...f, occurredAt: e.target.value }))}
            />
            <Input
              className="w-32"
              placeholder={t('bookkeeping.categoryLabel')}
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-64 flex-1"
              placeholder={t('bookkeeping.note')}
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
            <Button
              size="sm"
              data-testid="bookkeeping-correct-save"
              disabled={busy || amountInvalid || form.occurredAt.trim() === ''}
              onClick={() => void onCorrect(entry, form)}
            >
              {t('bookkeeping.save')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
              {t('bookkeeping.cancel')}
            </Button>
          </div>
          {/* 更正＝冲正＋新笔：把这件事说给用户听（不悄悄改历史）。 */}
          <span className="text-[11px] text-muted-foreground">
            {t('bookkeeping.correctHint')}
          </span>
        </div>
      ) : null}
    </div>
  );
}
