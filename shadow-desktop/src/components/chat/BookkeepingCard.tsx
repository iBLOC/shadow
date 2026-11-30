import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { ToolCallMessage } from '../../types';

const DIRECTIONS = ['expense', 'income'] as const;
const CATEGORIES = [
  'food',
  'transport',
  'shopping',
  'housing',
  'entertainment',
  'medical',
  'education',
  'salary',
  'red_packet',
  'refund',
  'other',
] as const;

export interface BookkeepingCardProps {
  call: ToolCallMessage;
  onApprove?: () => void | Promise<void>;
  onDeny?: () => void | Promise<void>;
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function argText(args: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = text(args[key]);
    if (value) return value;
  }
  return undefined;
}

function amountOf(args: Record<string, unknown>): number | null {
  const raw = typeof args.amount === 'number' ? args.amount : Number(args.amount);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

/** 缺哪几格 —— 与端脑 `Validated::new` 的必填三格同一口径。 */
function missingFields(args: Record<string, unknown>): string[] {
  const missing: string[] = [];
  const direction = argText(args, 'direction')?.toLowerCase();
  if (!direction || !(DIRECTIONS as readonly string[]).includes(direction)) {
    missing.push('direction');
  }
  if (amountOf(args) === null) missing.push('amount');
  if (!argText(args, 'occurred_at', 'occurredAt')) missing.push('occurred_at');
  return missing;
}

/** 成功回执里的账目 id（端脑回的是 `{ entry: { id } }`）。 */
function committedEntryId(result: unknown): string | undefined {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return undefined;
  const entry = (result as { entry?: unknown }).entry;
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const id = (entry as { id?: unknown }).id;
    if (typeof id === 'string' && id !== '') return id;
  }
  const id = (result as { id?: unknown }).id;
  return typeof id === 'string' && id !== '' ? id : undefined;
}

function directionLabel(
  direction: string | undefined,
  t: (key: string) => string,
): string {
  if (direction && (DIRECTIONS as readonly string[]).includes(direction)) {
    return t(`bookkeeping.direction.${direction}`);
  }
  return '—';
}

function categoryLabel(
  category: string | undefined,
  t: (key: string) => string,
): string {
  if (category && (CATEGORIES as readonly string[]).includes(category)) {
    return t(`bookkeeping.category.${category}`);
  }
  return category ?? '—';
}

/**
 * **待入账 / 已入账 / 入账失败** 卡片 —— 记账工具的唯一界面。
 *
 * ⚠️ **确认这一格是本能力的安全阀**：批准之前什么都不写（`execute` 才发
 * POST）；缺必填三格时批准按钮**禁用**并点名缺哪格 —— 不许让用户批准一张
 * 注定失败的账。
 *
 * ⚠️ **失败要原话说出来**：`errorText` 不经过 i18n 插值（词表会把原因
 * 吃掉），原样落在界面上。
 */
export function BookkeepingCard({ call, onApprove, onDeny }: BookkeepingCardProps) {
  const { t } = useTranslation();
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const args = call.args;
  const missing = missingFields(args);
  const amount = amountOf(args);
  const currency = argText(args, 'currency')?.toUpperCase() ?? 'CNY';
  const direction = argText(args, 'direction')?.toLowerCase();
  const occurredAt = argText(args, 'occurred_at', 'occurredAt');
  const merchant = argText(args, 'merchant');
  const category = argText(args, 'category')?.toLowerCase();
  const note = argText(args, 'note');
  const entryId = committedEntryId(call.result);

  const isPending =
    call.status === 'pending' ||
    call.status === 'running' ||
    call.status === 'awaiting-approval';
  const isDone = call.status === 'succeeded';
  const isFailed = call.status === 'failed';

  async function handleApprove() {
    if (!onApprove) return;
    setSubmitting('approve');
    setSubmitError(null);
    try {
      await onApprove();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(null);
    }
  }

  async function handleDeny() {
    if (!onDeny) return;
    setSubmitting('deny');
    setSubmitError(null);
    try {
      await onDeny();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <Card
      className={cn(
        'my-2',
        call.status === 'awaiting-approval' && 'border-warning/40 bg-warning/5',
        isDone && 'border-success/40 bg-success/5',
        isFailed && 'border-destructive/40 bg-destructive/5',
      )}
      data-testid="bookkeeping-card"
      data-status={call.status}
    >
      <CardContent className="flex flex-col gap-3 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {isFailed ? (
              <AlertCircle className="h-4 w-4 text-destructive" />
            ) : isDone ? (
              <Check className="h-4 w-4 text-success" />
            ) : (
              <AlertCircle className="h-4 w-4 text-warning" />
            )}
            <span className="text-sm font-semibold text-foreground">
              {isFailed
                ? t('bookkeeping.card.failed')
                : isDone
                  ? t('bookkeeping.card.committed')
                  : t('bookkeeping.card.pending')}
            </span>
          </div>
          <Badge variant={direction === 'income' ? 'success' : 'warning'} size="sm">
            {directionLabel(direction, (key) => t(key))}
          </Badge>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="text-2xl font-semibold tabular-nums text-foreground">
            {amount === null ? '—' : amount.toFixed(2)}
            <span className="ml-1 text-sm font-normal text-muted-foreground">{currency}</span>
          </div>
          {occurredAt ? (
            <span className="text-xs text-muted-foreground">{occurredAt}</span>
          ) : null}
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">{t('bookkeeping.card.merchant')}</dt>
          <dd className="truncate text-foreground">{merchant ?? '—'}</dd>
          <dt className="text-muted-foreground">{t('bookkeeping.card.category')}</dt>
          <dd className="text-foreground">{categoryLabel(category, (key) => t(key))}</dd>
          {note ? (
            <>
              <dt className="text-muted-foreground">{t('bookkeeping.card.note')}</dt>
              <dd className="break-words text-foreground">{note}</dd>
            </>
          ) : null}
          {isDone && entryId ? (
            <>
              <dt className="text-muted-foreground">{t('bookkeeping.card.entryId')}</dt>
              <dd className="break-all font-mono text-[11px] text-muted-foreground">
                {entryId}
              </dd>
            </>
          ) : null}
        </dl>

        {call.status === 'awaiting-approval' && missing.length > 0 ? (
          <div
            className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive"
            data-testid="bookkeeping-card-missing"
          >
            {t('bookkeeping.card.missing')}
            {missing.join(', ')}
          </div>
        ) : null}

        {isFailed && call.errorText ? (
          <div
            className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive"
            data-testid="bookkeeping-card-error"
          >
            {/* 原话不经过 i18n 插值 —— 原因必须逐字落在界面上。 */}
            {call.errorText}
          </div>
        ) : null}

        {submitError ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
            {submitError}
          </div>
        ) : null}

        {call.status === 'awaiting-approval' ? (
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDeny}
              disabled={submitting !== null}
              icon={
                submitting === 'deny' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <X className="h-4 w-4" />
                )
              }
              data-testid="bookkeeping-card-deny"
            >
              {t('clientTools.deny')}
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={handleApprove}
              disabled={submitting !== null || missing.length > 0}
              icon={
                submitting === 'approve' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )
              }
              data-testid="bookkeeping-card-approve"
            >
              {t('bookkeeping.card.confirm')}
            </Button>
          </div>
        ) : null}

        {isPending && call.status === 'running' ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t('bookkeeping.card.writing')}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
