import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui';
import { Input } from '../ui/input';
import { telencephalonClient } from '../../lib/telencephalonClient';
import type { MemoryResetOutcome } from '../../lib/telencephalonClient';
import { useMemoryStore } from '../../stores/memoryStore';

/**
 * **完全重置所有记忆** —— 那个「核按钮」（2026-12-03）。
 *
 * ## 用户要的是什么（逐字）
 *
 * 「设置中加入完全重置所有记忆的功能需要用户打字完全重置确认触发」
 *
 * ⇒ ⇒ **打字确认是这一格的定义**，不是装饰：没打对 ⇒ ⇒ 按钮不许亮。
 *
 * ## 为什么**打字**、不是「再点一次确认」
 *
 * ⚠️ 「再点一次」挡不住**手快**（它挡的是「手滑」）；而这一格删的是**这个
 *   大脑记得关于用户的一切** ⇒ ⇒ 宁可多打四个字 ⇒ ⇒ 也不许「点两下就没了」。
 *
 * ## 为什么**服务端也要认这句口令**
 *
 * 界面这一格是「让人不容易误触」；端脑那一格（`telencephalon/src/
 * memory_reset.rs`）是「让一个写坏的客户端**也**清不掉」⇒ ⇒ 两道都留着
 * 才叫「确认」⇒ ⇒ 判据（父仓 `check-memory-reset-surface.mjs`）钉住两处。
 *
 * ## 失败要说真话
 *
 * 回包带**删掉的**与**没删掉的**两个数 ⇒ ⇒ 「清掉了 12 条，还有 3 条没删掉」
 *   必须**照实说** ⇒ ⇒ 不许在有失败时显示「已全部清空」。
 */

/** 中文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_ZH` **逐字**相同。 */
export const RESET_CONFIRM_PHRASE_ZH = '完全重置';

/** 英文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_EN` **逐字**相同。 */
export const RESET_CONFIRM_PHRASE_EN = 'RESET ALL';

/**
 * **两句话都认** —— 「完全重置」（用户逐字要的那句）与「RESET ALL」。
 *
 * ⚠️ **为什么两个都认**：用户逐字要的是「打字『完全重置』确认」⇒ ⇒ 这一句
 *   在**任何界面语言下**都必须能打出来 ⇒ ⇒ 而英文界面下让用户打中文也不
 *   合理 ⇒ ⇒ 两句都收 ⇒ ⇒ **逐字**仍然逐字（「差不多」一律不算）。
 */
export const RESET_ACCEPTED_PHRASES = [RESET_CONFIRM_PHRASE_ZH, RESET_CONFIRM_PHRASE_EN];

/**
 * 这一格**建议**用户打的那句（按界面语言取）—— 界面提示用。
 *
 * ⚠️ **建议 ≠ 唯一**：这句只是提示；能触发的是 [`RESET_ACCEPTED_PHRASES`]。
 */
export function resetConfirmPhrase(language: string): string {
  return language.toLowerCase().startsWith('zh')
    ? RESET_CONFIRM_PHRASE_ZH
    : RESET_CONFIRM_PHRASE_EN;
}

/** 打出来的话**逐字**落在收的那几句里吗（首尾空白不算）。 */
export function isResetConfirmed(typed: string): boolean {
  const text = typed.trim();
  return text !== '' && RESET_ACCEPTED_PHRASES.includes(text);
}

export function MemoryResetCard() {
  const { t } = useTranslation();
  // ⚠️ **提示用的那句走词表**（不是代码里嗅语言）⇒ ⇒ 界面语言与提示永远
  //   是一对 ⇒ ⇒ 而**能不能触发**由 [`RESET_ACCEPTED_PHRASES`] 说了算
  //   （两句都认 ⇒ ⇒ 用户逐字要的那句「完全重置」在任何语言下都能打出来）。
  const phrase = t('settings.memoryReset.phrase');
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<MemoryResetOutcome | null>(null);
  const [error, setError] = useState('');

  const matches = isResetConfirmed(typed);
  const failed =
    (outcome?.failed_memories ?? 0) +
    (outcome?.failed_triples ?? 0) +
    (outcome?.failed_graph_nodes ?? 0);
  const deleted =
    (outcome?.deleted_memories ?? 0) +
    (outcome?.deleted_triples ?? 0) +
    (outcome?.deleted_graph_nodes ?? 0);

  const reset = async () => {
    // ⚠️ **没打对就不许发**（服务端也会拒，但界面这一层是「让人不容易误触」）。
    if (!matches || working) return;
    setWorking(true);
    setError('');
    setOutcome(null);
    try {
      const result = await telencephalonClient.neuron.resetAllMemories(typed.trim());
      setOutcome(result);
      // ⚠️ **列表要跟着真相走** —— 盘上清空了而界面上还列着旧记忆 ⇒ ⇒
      //   「界面说的」与「盘上发生的」不是一回事 ⇒ ⇒ 重新取一次。
      try {
        useMemoryStore.setState({ searchResults: [], hasSearched: false });
        await useMemoryStore.getState().fetchMemories();
      } catch {
        // ⚠️ 读不到就说读不到（下一格自己会说）⇒ ⇒ 不许把失败说成「清空了」。
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Card className="mb-4 border-destructive/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trash2 className="h-4 w-4" />
          {t('settings.memoryReset.title')}
        </CardTitle>
        <CardDescription>{t('settings.memoryReset.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          {t('settings.memoryReset.keeps')}
        </p>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Input
              value={typed}
              placeholder={t('settings.memoryReset.confirmPlaceholder', { phrase })}
              aria-label={t('settings.memoryReset.confirmLabel', { phrase })}
              onChange={(e) => {
                setTyped(e.target.value);
                setError('');
              }}
              disabled={working}
            />
          </div>
          <Button
            variant="destructive"
            onClick={() => void reset()}
            disabled={!matches || working}
          >
            {working ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            <span className="ml-2">
              {working
                ? t('settings.memoryReset.working')
                : t('settings.memoryReset.action')}
            </span>
          </Button>
        </div>
        {typed.trim() !== '' && !matches && (
          <p className="text-xs text-muted-foreground">
            {t('settings.memoryReset.mismatch')}
          </p>
        )}
        {error && (
          <p className="text-xs text-destructive" role="alert">
            {t('settings.memoryReset.failed', { reason: error })}
          </p>
        )}
        {outcome && failed > 0 && (
          <p className="text-xs text-destructive" role="alert">
            {t('settings.memoryReset.partial', {
              memories: outcome.deleted_memories,
              triples: outcome.deleted_triples,
              nodes: outcome.deleted_graph_nodes,
              failed,
            })}
          </p>
        )}
        {outcome && failed === 0 && deleted === 0 && (
          <p className="text-xs text-muted-foreground">
            {t('settings.memoryReset.empty')}
          </p>
        )}
        {outcome && failed === 0 && deleted > 0 && (
          <p className="text-xs text-muted-foreground">
            {t('settings.memoryReset.result', {
              memories: outcome.deleted_memories,
              triples: outcome.deleted_triples,
              nodes: outcome.deleted_graph_nodes,
            })}
          </p>
        )}
        {outcome?.capped && (
          <p className="text-xs text-muted-foreground">
            {t('settings.memoryReset.capped')}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
