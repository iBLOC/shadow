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
  const active = job.status === 'pending' || job.status === 'in_progress';
  const pct = pullPercent(job);
  // ⚠️ **失败分型** —— 空间不足 / 网络失败 / 校验失败 / 源不可达 / 其他，
  //    **分型先亮**，neuron 的原话再亮（两句话，不合成一句）。
  const kindLabel = neuronFailureKindLabel(job.failure_kind, t);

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
        ) : (
          <span className="text-muted-foreground">{job.status}</span>
        )}
      </div>
      {active && pct != null && <Progress value={pct} />}
      {active && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {job.bytes_downloaded.toLocaleString()}
            {job.total_bytes ? ` / ${job.total_bytes.toLocaleString()}` : ''}
            {pct != null ? ` · ${pct}%` : ''}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void cancel()}
            disabled={cancelling}
            icon={cancelling ? <X className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
          >
            {t('neuronCatalog.cancel')}
          </Button>
        </div>
      )}
      {kindLabel && <div className="text-xs text-destructive">{kindLabel}</div>}
      {job.error && (
        <div className="text-xs text-destructive break-all">{job.error}</div>
      )}
    </div>
  );
}
