import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Button } from '../ui';
import { Badge } from '../ui/badge';
import { Progress } from '../ui/progress';
import { encephalonClient } from '../../lib/encephalonClient';
import type { NeuronPullJob } from '../../lib/encephalonClient';
// ⚠️ **失败分型** —— neuron 报什么就说什么（空间不足 / 网络失败 /
//    校验失败 / 源不可达 / 其他）⇒ ⇒ 不许合成一句「下载失败」。
import { neuronFailureKindLabel } from '../../lib/neuronModelSurface';
// ⚠️ **重试走既有那条发起路径** —— 客户端**不许**自己造下载请求 ⇒ ⇒
//    「重试」＝ 拿可得面那一行重新发起（服务端命中**整文件跳过 ＋ 断点续传**）。
import { useModelDownloadStore } from '../../stores/modelDownloadStore';
// ⚠️ **百分比只有一把尺** —— 与模型页表格／本机引擎面板共用同一份口径。
import { pullPercent } from '../../lib/pullPercent';

/**
 * ⚠️ **这个文件现在只剩「任务行」与两个纯函数的重导出** ——
 * 2026-12-18「客户端只消费 neuron 模型面」那一刀把**客户端自带的那张
 * 静态模型表**（`lib/modelDownloadService.ts` 的 `AVAILABLE_MODELS`）
 * 连同**浏览器下载器**（fetch ＋ IndexedDB）与**客户端删除器**一起拆了 ⇒ ⇒
 * 目录面改由 **neuron 的支持面／可得面**供给（见
 * `pages/ModelDownloadPage.tsx`）⇒ ⇒ 这一份「目录卡」不再需要。
 *
 * ⚠️ **文件路径不许改** —— 既有闸
 * （`scripts/check-neuron-model-download.mjs` 的 N13）按**路径**认这三处
 * 百分比消费方 ⇒ ⇒ 改名会把那一格判成红。
 */

// ⚠️ **ASR 自动注册的两个纯函数搬去 lib** —— 状态层（store）要调它们，
// 而 store 不该 import components ⇒ ⇒ 搬进 `lib/neuronAsrRegister.ts`。
// 这里**重导出**是为了不打断既有测试的 import 路径。
export {
  entryForPullJob,
  registerAsrEngineIfNeeded,
} from '../../lib/neuronAsrRegister';

/**
 * **一条下载任务行**（进度／取消／**失败分型**）。
 *
 * ⚠️ **百分比只有一把尺**（`lib/pullPercent.ts`）—— 服务端算好的优先；
 * 算不出 ⇒ ⇒ **不显示**（不拿字节数冒充）。
 */
export function PullJobRow({
  job,
  onChanged,
}: {
  job: NeuronPullJob;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  // ⚠️ **「校验中」也算「在跑」** —— neuron's 状态词表是
  //    `pending|in_progress|verifying|completed|failed|cancelled`
  //    ⇒ ⇒ 漏掉 `verifying` ⇒ ⇒ 进度条藏起来（服务端那一档给的是 ~99%）
  //    ⇒ ⇒ 小窗/页面正中只剩一行空白 ⇒ ⇒ 用户读成「卡死」。
  const active =
    job.status === 'pending' ||
    job.status === 'in_progress' ||
    job.status === 'verifying';
  // ⚠️ **终态也把条留着** —— 摘要算完 ⇒ ⇒ 条自己走到 100% ＋「已完成」徽章
  //    ⇒ ⇒ 用户看得见「它跑完了」⇒ ⇒ 不是「条忽然不见了」。
  //    （**取消按钮不在这一档** —— 跑完了没得取消。）
  const showBar = active || job.status === 'completed';
  const pct = pullPercent(job);
  // ⚠️ **失败分型** —— 空间不足 / 网络失败 / 校验失败 / 源不可达 / 其他，
  //    **分型先亮**，neuron 的原话再亮（两句话，不合成一句）。
  const kindLabel = neuronFailureKindLabel(job.failure_kind, t);

  /**
   * **重试** —— 失败**可重试**（neuron 说了算：retryable）⇒ ⇒ 按钮给
   * 「重试」而不是「从头下载」（服务端走**整文件跳过 ＋ 断点续传**⇒ ⇒ 重试
   * **接着下**，不是从头再来）。
   *
   * ⚠️ **重试＝重新发起那一次下载**（既有 startDownload 那条路）⇒ ⇒
   *    客户端**不许**自己造下载请求、也不许自己搬字节 ⇒ ⇒ 续传那一格
   *    **归服务端**。
   */
  const retry = useCallback(async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      const store = useModelDownloadStore.getState();
      // ⚠️ **按 engine ＋ reference 对上可得面那一条** —— 拿不到 ⇒ ⇒
      //    「重试」发不出去（不许自己拼一条下载请求）。
      // ⚠️ **源前缀不同也算同一条** —— 用户点名的那一源（`huggingface:…`）
      //    与目录面那一条的默认源（`hf-mirror:…`）**指的是同一个仓库**
      //    ⇒ ⇒ 只比 reference 逐字 ⇒ ⇒ 手动挑过源的那次失败**重试不了**。
      const repoOf = (ref: string) => {
        const i = ref.indexOf(':');
        return i >= 0 ? ref.slice(i + 1) : ref;
      };
      const want = repoOf(job.reference);
      const entry = (store.available ?? []).find((e) => {
        if (e.engine !== job.engine) return false;
        const have = e.download?.reference ?? '';
        return have === job.reference || (want !== '' && repoOf(have) === want);
      });
      if (!entry) {
        setRetryError(t('neuronCatalog.retryUnavailable'));
        return;
      }
      await store.startDownload(entry);
      onChanged();
    } catch (e) {
      setRetryError(e instanceof Error ? e.message : String(e));
    } finally {
      setRetrying(false);
    }
  }, [job.engine, job.reference, onChanged, t]);

  const cancel = useCallback(async () => {
    setCancelling(true);
    try {
      await encephalonClient.neuron.pullCancel(job.job_id);
      onChanged();
    } finally {
      setCancelling(false);
    }
  }, [job.job_id, onChanged]);

  return (
    <div
      className="space-y-1 rounded-md border border-border p-2"
      data-testid={`neuron-pull-${job.job_id}`}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate">
          {job.engine}/{job.reference}
          {job.current_file ? ` · ${job.current_file}` : ''}
        </span>
        {job.status === 'failed' ? (
          <Badge variant="destructive">{t('neuronCatalog.failed')}</Badge>
        ) : job.status === 'completed' ? (
          <Badge variant="success">{t('neuronCatalog.done')}</Badge>
        ) : job.status === 'cancelled' ? (
          <Badge variant="secondary">{t('neuronCatalog.cancelled')}</Badge>
        ) : job.status === 'verifying' ? (
          // ⚠️ **内部状态不许裸吐给用户** —— 「verifying」是 neuron's 内部词
          //    ⇒ ⇒ 界面说「校验中」（那一档进度条照实画 ~99%）。
          <Badge variant="secondary">{t('neuronCatalog.verifying')}</Badge>
        ) : job.status === 'in_progress' ? (
          <Badge variant="secondary">{t('neuronCatalog.downloading')}</Badge>
        ) : job.status === 'pending' ? (
          <Badge variant="secondary">{t('neuronCatalog.queued')}</Badge>
        ) : (
          // ⚠️ **认不出的状态照实显示**（不许静悄悄消失 —— 那是「说了假话」）。
          <span className="text-muted-foreground">{job.status}</span>
        )}
      </div>
      {showBar && pct != null && <Progress value={pct} />}
      {showBar && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {job.bytes_downloaded.toLocaleString()}
            {job.total_bytes ? ` / ${job.total_bytes.toLocaleString()}` : ''}
            {pct != null ? ` · ${pct}%` : ''}
          </span>
          {active && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void cancel()}
              disabled={cancelling}
              icon={cancelling ? <X className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
            >
              {t('neuronCatalog.cancel')}
            </Button>
          )}
        </div>
      )}
      {kindLabel && <div className="text-xs text-destructive">{kindLabel}</div>}
      {job.error && (
        <div className="text-xs text-destructive break-all">{job.error}</div>
      )}
      {/* ⚠️ **失败可重试 ⇒ ⇒ 给「重试」** —— 服务端契约：失败**可重试**
          （重试接着下，不是从头再来）⇒ ⇒ 按钮是「重试」，不是「从头下载」。
          ⚠️ **服务端说不可重试 ⇒ ⇒ 不给这个按钮**（不许客户端自己乐观）。 */}
      {job.status === 'failed' && job.retryable === true && (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void retry()}
            disabled={retrying}
          >
            {t('neuronCatalog.retry')}
          </Button>
          {retryError && (
            <span className="text-xs text-destructive break-all">{retryError}</span>
          )}
        </div>
      )}
    </div>
  );
}
