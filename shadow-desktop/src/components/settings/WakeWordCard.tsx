/**
 * **唤醒（关键词）那一格** —— 设置页里被推后又**加回来**的那一格。
 *
 * ## 为什么把它加回来
 *
 * ⚠️ 2026-11-23 那一刀把「唤醒词」与「Agent 名称」两格**整格推后**
 * （注释明写「将来做唤醒词时**一起**加回来」）⇒ ⇒ 今天这一刀把它们
 * **加回来**，而且是**原生侧真的在跑**的那一种（不是浏览器
 * `SpeechRecognition`——那一路在打包桌面端里既不离线也不可靠）。
 *
 * ## 这一格回答用户四个问题
 *
 * ❶ **它叫什么？** —— 名字输入框（≤ 8 字，与会议接入规格同一条）。
 * ❷ **我还有哪些叫法？** —— 别名（候选词）。
 * ❸ **现在开着吗？** —— 状态读数（**原生侧**报，不许前端自己猜）。
 * ❹ **为什么没反应？** —— 错误码 ⇒ ⇒ 人话（**说真话**：麦克风没权限／
 *    权重没装／这台平台还没做，三件事三句话，不许含糊成「唤醒失败」）。
 *
 * ## ⚠️ 没有「开关」
 *
 * 这一格**不许**有「启用关键词唤醒」那个开关 —— 用户逐字：「数字形象存在
 * 意味着**始终开启**」⇒ ⇒ 开关在**形象**那一格，不在这里。
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, Plus, X } from 'lucide-react';

import { SettingsCard } from './SettingsCard';
import { Badge } from '../ui';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { useWakeStore, wakeCandidates } from '../../stores/wakeStore';
import { useDeviceStore } from '../../stores/deviceStore';
import { DEFAULT_DEVICE_ID } from '../../lib/devices';
import {
  fetchWakeStatus,
  pushWakeConfig,
  type WakeStatus,
} from '../../lib/wakeListener';
import { MAX_WAKE_NAME_LEN } from '../../lib/wakeName';

/**
 * **错误码 ⇒ 词表键** —— 界面按**码**选话术，不靠文案猜。
 *
 * ⚠️ 键是**动态**的 ⇒ ⇒ i18n 完备性闸判不了 ⇒ ⇒ 兜底靠
 * 「两份词表逐键对齐」（另一道判据钉它）。
 */
export const WAKE_ERROR_I18N_KEY: Record<string, string> = {
  WAKE_MIC_UNAVAILABLE: 'settings.wakeWord.errors.micUnavailable',
  WAKE_MIC_PERMISSION_DENIED: 'settings.wakeWord.errors.micPermissionDenied',
  WAKE_MODEL_MISSING: 'settings.wakeWord.errors.modelMissing',
  WAKE_ASR_FAILED: 'settings.wakeWord.errors.asrFailed',
  WAKE_UNSUPPORTED_PLATFORM: 'settings.wakeWord.errors.unsupportedPlatform',
  WAKE_CAPTURE_FAILED: 'settings.wakeWord.errors.captureFailed',
  WAKE_NOT_CONFIGURED: 'settings.wakeWord.errors.notConfigured',
};

export function WakeWordCard() {
  const { t } = useTranslation();
  const name = useWakeStore((s) => s.name);
  const aliases = useWakeStore((s) => s.aliases);
  const setName = useWakeStore((s) => s.setName);
  const addAlias = useWakeStore((s) => s.addAlias);
  const removeAlias = useWakeStore((s) => s.removeAlias);

  const [draftName, setDraftName] = useState(name);
  const [draftAlias, setDraftAlias] = useState('');
  const [status, setStatus] = useState<WakeStatus | null>(null);
  // ⚠️ **麦克风那一栏直接读设备 store** —— 设备选择是那一格的事
  //    ⇒ ⇒ 这里不自己再解析一遍持久化 ⇒ ⇒ 两边不会漂。
  const micId = useDeviceStore((s) => s.selection?.microphone ?? DEFAULT_DEVICE_ID);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await fetchWakeStatus();
    if (next) setStatus(next);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  const save = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setName(draftName);
      await pushWakeConfig();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [draftName, refresh, setName]);

  const addCandidate = useCallback(async () => {
    const value = draftAlias.trim();
    if (!value) return;
    addAlias(value);
    setDraftAlias('');
    await pushWakeConfig();
  }, [addAlias, draftAlias]);

  const dropCandidate = useCallback(
    async (value: string) => {
      removeAlias(value);
      await pushWakeConfig();
    },
    [removeAlias],
  );

  const candidates = wakeCandidates({ name, aliases });
  const errorKey = status?.lastErrorCode
    ? WAKE_ERROR_I18N_KEY[status.lastErrorCode]
    : undefined;

  return (
    <SettingsCard
      testId="wake-word-card"
      icon={<Mic size={16} />}
      title={t('settings.wakeWord.title')}
      badge={
        <Badge
          variant={status?.state === 'listening' ? 'success' : 'secondary'}
          size="sm"
          data-testid="wake-word-badge"
        >
          {status?.state === 'listening'
            ? t('settings.wakeWord.statusListening')
            : status?.state === 'error'
              ? t('settings.wakeWord.statusError')
              : t('settings.wakeWord.statusIdle')}
        </Badge>
      }
      description={t('settings.wakeWord.description')}
    >
      {/* ❶ 名字 */}
      <div className="flex flex-col gap-2">
        <label className="text-xs text-muted-foreground" htmlFor="wake-word-name">
          {t('settings.wakeWord.nameLabel')}
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="wake-word-name"
            data-testid="wake-word-name-input"
            value={draftName}
            maxLength={MAX_WAKE_NAME_LEN}
            placeholder={t('settings.wakeWord.namePlaceholder')}
            onChange={(e) => setDraftName(e.target.value)}
          />
          <Button
            data-testid="wake-word-save"
            disabled={busy}
            onClick={() => void save()}
          >
            {t('settings.wakeWord.save')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t('settings.wakeWord.nameHint')}
        </p>
      </div>

      {/* ❷ 别名 */}
      <div className="mt-4 flex flex-col gap-2">
        <label className="text-xs text-muted-foreground" htmlFor="wake-word-alias">
          {t('settings.wakeWord.aliasesLabel')}
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="wake-word-alias"
            data-testid="wake-word-alias-input"
            value={draftAlias}
            maxLength={MAX_WAKE_NAME_LEN}
            placeholder={t('settings.wakeWord.aliasesPlaceholder')}
            onChange={(e) => setDraftAlias(e.target.value)}
          />
          <Button
            data-testid="wake-word-alias-add"
            variant="outline"
            onClick={() => void addCandidate()}
          >
            <Plus className="h-4 w-4" />
            {t('settings.wakeWord.aliasesAdd')}
          </Button>
        </div>
        {aliases.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-testid="wake-word-alias-empty">
            {t('settings.wakeWord.aliasesEmpty')}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2" data-testid="wake-word-alias-list">
            {aliases.map((alias) => (
              <li key={alias} className="flex items-center gap-1 text-xs">
                <span className="rounded border border-border px-2 py-1">{alias}</span>
                <button
                  type="button"
                  aria-label={t('settings.wakeWord.aliasesRemove')}
                  data-testid={`wake-word-alias-remove-${alias}`}
                  onClick={() => void dropCandidate(alias)}
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ❸ 候选词（这一格真正拿去匹配的东西） */}
      <div className="mt-4 flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          {t('settings.wakeWord.candidatesLabel')}
        </span>
        <span className="text-sm text-foreground" data-testid="wake-word-candidates">
          {candidates.join('、')}
        </span>
      </div>

      {/* ❹ 麦克风那一格（与唤醒名字**一起**加回来的那一格） */}
      <div className="mt-4 flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          {t('settings.wakeWord.micLabel')}
        </span>
        <span className="text-sm text-foreground" data-testid="wake-word-mic">
          {micId === DEFAULT_DEVICE_ID
            ? t('settings.wakeWord.micDefault')
            : micId}
        </span>
        <span className="text-xs text-muted-foreground">
          {t('settings.wakeWord.micHint')}
        </span>
      </div>

      {/* ❺ 状态 ＋ 上一轮结局 ＋ 错误（说真话） */}
      <div className="mt-4 flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          {t('settings.wakeWord.statusLabel')}
        </span>
        <span className="text-xs text-muted-foreground" data-testid="wake-word-outcome">
          {status?.lastOutcome
            ? t(`settings.wakeWord.outcome.${status.lastOutcome}`)
            : t('settings.wakeWord.outcome.none')}
        </span>
        {errorKey && (
          <span
            className="text-xs text-destructive"
            data-testid="wake-word-error"
            data-error-code={status?.lastErrorCode}
          >
            {t(errorKey)}
          </span>
        )}
        {error && (
          <span className="text-xs text-destructive" data-testid="wake-word-save-error">
            {error}
          </span>
        )}
      </div>

      {/* ⚠️ 「始终开启」那句话要说在明面上 —— 用户不该猜它什么时候开着。 */}
      <p className="mt-4 text-xs text-muted-foreground" data-testid="wake-word-always-on">
        {t('settings.wakeWord.alwaysOn')}
      </p>
    </SettingsCard>
  );
}
