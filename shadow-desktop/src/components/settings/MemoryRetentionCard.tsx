import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Loader2, Save, AlertTriangle } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { telencephalonClient } from '../../lib/telencephalonClient';
import type { ConfigEntry } from '../../lib/telencephalonClient';

/**
 * **记忆保留**设置 —— 「多久之后自动忘记」。
 *
 * ⚠️ **真相源是端脑的配置中心**（`memory` 段 / `retention_days`），不是本地
 * 配置：端脑在**遗忘清扫**与**召回面**两处都读这一格
 * （`telencephalon/src/memory_policy.rs`）⇒ ⇒ 「多久遗忘」只有一个主人。
 *
 * ⚠️ **两层语义，界面上必须分开说**（否则用户以为「保存了就等于删了」）：
 *   1. **立刻**：过了保留期的记忆**不再被想起**（召回面与记忆列表都筛）；
 *   2. **下一轮清扫**：那些行**从盘上删掉**（间隔默认一小时）。
 *
 * ⚠️ **留空 ＝ 永不自动忘记**（0 或缺省都是这个意思）—— 这是**从前的行为**
 * ⇒ ⇒ 不给已经在用的用户添行为变化；一个写坏的值也**不会**把记忆全忘掉
 * （端脑那边对 0／负数／非法值一律回落「永不过期」）。
 */

const SECTION = 'memory';
const KEY_RETENTION_DAYS = 'retention_days';

/** 读回来的值 → 输入框里的文本（`0`／缺失 ＝ 空 ＝ 永不自动忘记）。 */
function retentionTextOf(entries: ConfigEntry[]): string {
  const hit = entries.find((e) => e.key === KEY_RETENTION_DAYS);
  if (!hit) return '';
  const v = hit.value;
  const days = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(days) || days <= 0) return '';
  return String(Math.floor(days));
}

export function MemoryRetentionCard() {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<ConfigEntry[] | null>(null);
  const [unreadable, setUnreadable] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [days, setDays] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setUnreadable('');
    try {
      const view = await telencephalonClient.neuron.configSection(SECTION);
      setEntries(view.entries);
      setDays(retentionTextOf(view.entries));
    } catch (e) {
      setUnreadable(e instanceof Error ? e.message : String(e));
      setEntries(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** ⚠️ **非法输入就地拒绝**（不许「写下去再说」）—— 端脑那边会回落永不过期，
   *  但界面上让用户以为「设了 3 天」而其实没设，比直接说「填错了」糟。 */
  const validate = (): string | null => {
    const raw = days.trim();
    if (raw === '') return null;
    if (!/^\d+$/.test(raw)) return t('settings.memoryRetention.invalid');
    const n = Number(raw);
    if (n <= 0) return t('settings.memoryRetention.invalid');
    if (n > 3650) return t('settings.memoryRetention.tooLarge');
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      setSaved(false);
      return;
    }
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const raw = days.trim();
      if (raw === '') {
        // 空 ＝ 永不自动忘记 ⇒ 把这一格**删掉**（缺省就是永不过期）。
        await telencephalonClient.neuron.deleteConfig(SECTION, KEY_RETENTION_DAYS);
      } else {
        await telencephalonClient.neuron.putConfig(
          SECTION,
          KEY_RETENTION_DAYS,
          Number(raw),
        );
      }
      setSaved(true);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="h-4 w-4" />
          {t('settings.memoryRetention.title')}
        </CardTitle>
        <CardDescription>{t('settings.memoryRetention.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('settings.memoryRetention.loading')}
          </div>
        ) : unreadable ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" />
              {t('settings.memoryRetention.unreadable')}
            </div>
            <div className="text-xs text-muted-foreground">{unreadable}</div>
            <Button size="sm" variant="outline" onClick={() => void load()}>
              {t('settings.memoryRetention.retry')}
            </Button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {entries && entries.some((e) => e.key === KEY_RETENTION_DAYS) ? (
                <Badge variant="secondary">{t('settings.memoryRetention.enabled')}</Badge>
              ) : (
                <Badge variant="outline">{t('settings.memoryRetention.disabled')}</Badge>
              )}
              <span>{t('settings.memoryRetention.emptyMeansNever')}</span>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  value={days}
                  placeholder={t('settings.memoryRetention.placeholder')}
                  onChange={(e) => {
                    setDays(e.target.value);
                    setSaved(false);
                    setError('');
                  }}
                />
              </div>
              <Button onClick={() => void save()} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span className="ml-2">{t('settings.memoryRetention.save')}</span>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t('settings.memoryRetention.takesEffect')}</p>
            {error && (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            )}
            {saved && (
              <p className="text-xs text-muted-foreground">{t('settings.memoryRetention.saved')}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
