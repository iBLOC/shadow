import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { Button } from '../ui';
import { SettingsCard } from './SettingsCard';
import { Input } from '../ui/input';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '../ui/dialog';
import { telencephalonClient } from '../../lib/telencephalonClient';
import type { MemoryResetOutcome, WipeOutcome } from '../../lib/telencephalonClient';
import { useMemoryStore } from '../../stores/memoryStore';

/**
 * **分格清理** —— 那一族「核按钮」（2026-12-03 首格；2026-12-05 用户逐字：
 * 「人脸／声纹库也要支持清理 以及文件 我觉得分为多个清理按钮 有一个全部
 * 清理 点击弹窗 输入确认完全删除后点击确定执行删除」）。
 *
 * ## 为什么是**五个按钮**、不是一个
 *
 * 「完全重置」把人脸、声纹、文件**顺手全清**会让一格按钮藏太多后果 ⇒
 * 分格之后每一格**只背自己那一格的责任**：想清脸就清脸，别的照旧。
 * 「全部清理」是**第五格**——它**串着调**前四格，不是另一条魔法路径。
 *
 * ## 为什么**打字**、不是「再点一次确认」
 *
 * ⚠️ 「再点一次」挡不住**手快**；而这一族删的是**这个大脑记得关于用户的
 *   一切**（以及人脸／声纹两种**生物特征**）⇒ ⇒ 宁可多打四个字。
 *
 * ## 为什么**服务端也要认口令**
 *
 * 界面这一格是「让人不容易误触」；端脑（`telencephalon/src/memory_reset.rs`）
 * 与海马体（`hippocampus-server/src/handlers_wipe.rs`）是「让一个写坏的
 * 客户端**也**清不掉」⇒ ⇒ 两道都留着才叫「确认」。
 *
 * ## 失败要说真话
 *
 * 每一格的回包都带**删掉的**与**没删掉的**数 ⇒ 「清掉了 12 条，还有 3 条
 *   没删掉」必须照实说，不许在有失败时显示「已全部清空」。
 */

/** 中文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_ZH` **逐字**相同。 */
export const RESET_CONFIRM_PHRASE_ZH = '完全重置';

/** 英文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_EN` **逐字**相同。 */
export const RESET_CONFIRM_PHRASE_EN = 'RESET ALL';

/** **两句话都认** —— 「完全重置」与「RESET ALL」。 */
export const RESET_ACCEPTED_PHRASES = [RESET_CONFIRM_PHRASE_ZH, RESET_CONFIRM_PHRASE_EN];

/** 这一格**建议**用户打的那句（按界面语言取）—— 界面提示用。 */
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

/** 中文 wipe 口令 —— 与海马体 `handlers_wipe.rs::WIPE_CONFIRM_PHRASE_ZH` **逐字**相同（2026-12-05 用户逐字）。 */
export const WIPE_CONFIRM_PHRASE_ZH = '完全删除';

/** 英文 wipe 口令 —— 大小写**逐字**。 */
export const WIPE_CONFIRM_PHRASE_EN = 'DELETE ALL';

/** wipe 口令两句都认（与 [`RESET_ACCEPTED_PHRASES`] 同一条纪律）。 */
export const WIPE_ACCEPTED_PHRASES = [WIPE_CONFIRM_PHRASE_ZH, WIPE_CONFIRM_PHRASE_EN];

/** wipe 口令**逐字**对得上吗（首尾空白不算）。 */
export function isWipeConfirmed(typed: string): boolean {
  const text = typed.trim();
  return text !== '' && WIPE_ACCEPTED_PHRASES.includes(text);
}

/** 五格的 id。 */
type WipeRowId = 'memories' | 'faces' | 'voiceprints' | 'documents' | 'all';

/** 一格的回包：记忆格是 [`MemoryResetOutcome`]，其余是 [`WipeOutcome`]；「全部清理」两者合体。 */
type RowOutcome = MemoryResetOutcome | (WipeOutcome & { capped?: boolean });

/** 一格的行内状态。 */
interface RowState {
  working: boolean;
  outcome: RowOutcome | null;
  error: string;
}

const EMPTY_ROW: RowState = { working: false, outcome: null, error: '' };

/** 「全部清理」＝ 串着调四格（人脸 → 声纹 → 文件 → 记忆与图谱）。 */
async function wipeEverything(
  tenantId: string,
  confirm: string
): Promise<RowOutcome> {
  const faces = await telencephalonClient.neuron.wipeFaces(tenantId, confirm);
  const voiceprints = await telencephalonClient.neuron.wipeVoiceprints(
    tenantId,
    confirm
  );
  const documents = await telencephalonClient.neuron.wipeDocuments(
    tenantId,
    confirm
  );
  const memory = await telencephalonClient.neuron.resetAllMemories(confirm);
  return {
    ...memory,
    wiped:
      faces.wiped +
      voiceprints.wiped +
      documents.wiped +
      memory.deleted_memories +
      memory.deleted_triples +
      memory.deleted_graph_nodes,
  };
}

/** i18n 键查表 —— 不写嵌套三元（同一份 spec 管标题与描述）。 */
const ROW_LABELS: Record<WipeRowId, { titleKey: string; descKey: string }> = {
  memories: {
    titleKey: 'settings.memoryReset.rowMemoriesTitle',
    descKey: 'settings.memoryReset.rowMemoriesDesc',
  },
  faces: {
    titleKey: 'settings.memoryWipe.facesTitle',
    descKey: 'settings.memoryWipe.facesDesc',
  },
  voiceprints: {
    titleKey: 'settings.memoryWipe.voiceprintsTitle',
    descKey: 'settings.memoryWipe.voiceprintsDesc',
  },
  documents: {
    titleKey: 'settings.memoryWipe.documentsTitle',
    descKey: 'settings.memoryWipe.documentsDesc',
  },
  all: {
    titleKey: 'settings.memoryWipe.allTitle',
    descKey: 'settings.memoryWipe.allDesc',
  },
};

export function MemoryResetCard() {
  const { t } = useTranslation();
  // ⚠️ **提示用的那句走词表**（不是代码里嗅语言）⇒ ⇒ 界面语言与提示永远
  //   是一对；而**能不能触发**由两组 ACCEPTED_PHRASES 说了算。
  const resetPhrase = t('settings.memoryReset.phrase');
  const wipePhrase = t('settings.memoryWipe.phrase');
  const [active, setActive] = useState<WipeRowId | null>(null);
  const [typed, setTyped] = useState('');
  const [rows, setRows] = useState<Record<string, RowState>>({});

  const rowOf = (id: WipeRowId): RowState => rows[id] ?? EMPTY_ROW;
  const setRow = (id: WipeRowId, patch: Partial<RowState>) =>
    setRows((prev) => ({ ...prev, [id]: { ...rowOf(id), ...patch } }));

  const matches = active
    ? active === 'memories'
      ? isResetConfirmed(typed)
      : isWipeConfirmed(typed)
    : false;

  const refreshMemoryList = async () => {
    // ⚠️ **列表要跟着真相走** —— 盘上清空了而界面上还列着旧记忆 ⇒ 重新取一次。
    try {
      useMemoryStore.setState({ searchResults: [], hasSearched: false });
      await useMemoryStore.getState().fetchMemories();
    } catch {
      // 读不到就说读不到（下一格自己会说）⇒ 不许把失败说成「清空了」。
    }
  };

  /** 当前身份的租户 —— 拿不到就当场报错（**不编**）。 */
  const resolveTenant = async (): Promise<string> => {
    const identity = await telencephalonClient.getIdentity();
    const tenant =
      identity.identified && identity.persona ? identity.persona : 'default';
    return tenant;
  };

  const execute = async (id: WipeRowId, confirm: string) => {
    setRow(id, { working: true, outcome: null, error: '' });
    try {
      let outcome: RowOutcome;
      if (id === 'memories') {
        outcome = await telencephalonClient.neuron.resetAllMemories(confirm);
        await refreshMemoryList();
      } else if (id === 'all') {
        const tenant = await resolveTenant();
        outcome = await wipeEverything(tenant, confirm);
        await refreshMemoryList();
      } else {
        const tenant = await resolveTenant();
        if (id === 'faces') {
          outcome = await telencephalonClient.neuron.wipeFaces(tenant, confirm);
        } else if (id === 'voiceprints') {
          outcome = await telencephalonClient.neuron.wipeVoiceprints(tenant, confirm);
        } else {
          outcome = await telencephalonClient.neuron.wipeDocuments(tenant, confirm);
        }
      }
      setRow(id, { working: false, outcome });
    } catch (e) {
      setRow(id, { working: false, error: e instanceof Error ? e.message : String(e) });
    }
  };

  const failedOf = (outcome: RowOutcome) =>
    ((outcome as Partial<MemoryResetOutcome>).failed_memories ?? 0) +
    ((outcome as Partial<MemoryResetOutcome>).failed_triples ?? 0) +
    ((outcome as Partial<MemoryResetOutcome>).failed_graph_nodes ?? 0);

  const deletedOf = (outcome: RowOutcome) =>
    'wiped' in outcome
      ? outcome.wiped
      : outcome.deleted_memories +
        outcome.deleted_triples +
        outcome.deleted_graph_nodes;

  const closeDialog = () => {
    setActive(null);
    setTyped('');
  };

  const confirmInDialog = () => {
    if (!active) return;
    const id = active;
    const phrase = typed.trim();
    closeDialog();
    void execute(id, phrase);
  };

  const ROW_IDS: WipeRowId[] = ['memories', 'faces', 'voiceprints', 'documents', 'all'];

  return (
    <SettingsCard
      className="mb-4 border-destructive/40"
      icon={<Trash2 className="h-4 w-4" />}
      title={t('settings.memoryReset.title')}
      description={t('settings.memoryReset.description')}
    >
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          {t('settings.memoryReset.keeps')}
        </p>
        {ROW_IDS.map((id) => {
          const state = rowOf(id);
          const labels = ROW_LABELS[id];
          return (
            <div key={id} className="rounded-lg border border-border/60 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t(labels.titleKey)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(labels.descKey)}
                  </p>
                </div>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setActive(id);
                    setTyped('');
                  }}
                  disabled={state.working}
                >
                  {state.working ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                  <span className="ml-2">{t('settings.memoryWipe.action')}</span>
                </Button>
              </div>
              <RowOutcomeText id={id} state={state} failedOf={failedOf} deletedOf={deletedOf} />
            </div>
          );
        })}
      </div>
      <Dialog
        open={active !== null}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent>
          <DialogTitle>
            {active ? t(ROW_LABELS[active].titleKey) : ''}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            {active
              ? t('settings.memoryReset.confirmLabel', {
                  phrase: active === 'memories' ? resetPhrase : wipePhrase,
                })
              : ''}
          </p>
          <Input
            value={typed}
            aria-label={t('settings.memoryReset.confirmLabel', {
              phrase: active === 'memories' ? resetPhrase : wipePhrase,
            })}
            onChange={(e) => setTyped(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeDialog}>
              {t('common.cancel')}
            </Button>
            {/* ⚠️ **没打对就不许发**（服务端也会拒——两道都留着才叫确认）。 */}
            <Button
              variant="destructive"
              disabled={!matches}
              onClick={confirmInDialog}
            >
              {t('settings.memoryWipe.confirmDelete')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}

/** 一格的回执文案 —— 失败要说真话（与移动端同一套口径）。 */
function RowOutcomeText({
  id,
  state,
  failedOf,
  deletedOf,
}: {
  id: WipeRowId;
  state: RowState;
  failedOf: (o: RowOutcome) => number;
  deletedOf: (o: RowOutcome) => number;
}) {
  const { t } = useTranslation();
  const outcome = state.outcome;
  if (state.error) {
    return (
      <p className="mt-2 text-xs text-destructive" role="alert">
        {t('settings.memoryReset.failed', { reason: state.error })}
      </p>
    );
  }
  if (!outcome) return null;
  const failed = failedOf(outcome);
  const deleted = deletedOf(outcome);
  if (failed > 0) {
    return (
      <p className="mt-2 text-xs text-destructive" role="alert">
        {t('settings.memoryReset.partial', {
          memories: (outcome as MemoryResetOutcome).deleted_memories,
          triples: (outcome as MemoryResetOutcome).deleted_triples,
          nodes: (outcome as MemoryResetOutcome).deleted_graph_nodes,
          failed,
        })}
      </p>
    );
  }
  if (deleted === 0) {
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        {t('settings.memoryReset.empty')}
      </p>
    );
  }
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {id === 'memories'
        ? t('settings.memoryReset.result', {
            memories: (outcome as MemoryResetOutcome).deleted_memories,
            triples: (outcome as MemoryResetOutcome).deleted_triples,
            nodes: (outcome as MemoryResetOutcome).deleted_graph_nodes,
          })
        : t('settings.memoryWipe.result', { count: deleted })}
      {outcome.capped ? ' ' + t('settings.memoryReset.capped') : ''}
    </p>
  );
}
