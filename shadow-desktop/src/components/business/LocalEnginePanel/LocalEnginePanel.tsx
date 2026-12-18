import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, EmptyState, Loading } from '../../ui';
import {
  CheckCircle, XCircle, Download,
  Trash, Package, RefreshCw, X, Loader2, AlertCircle, Ban, KeyRound
} from 'lucide-react';
import { encephalonClient } from '../../../lib/encephalonClient';
import { ModelInputModalities } from '../ModelInputModalities';
// ⚠️ **能力档从 neuron 派生** —— 不许客户端写死一份档表（会藏掉 neuron's
//    另外五档：decision / ocr / imagegen / vad / music）。
import { modelCapabilityTabs } from '../../models/modelCapabilityTabs';
import type { ModelCapabilityTab } from '../../models/modelCapabilityTabs';
import {
  NEURON_FALLBACK_CAPABILITY,
  neuronCapabilityWords,
  neuronRemovalOutcomeLabel,
} from '../../../lib/neuronModelSurface';
// ⚠️ **百分比只有一把尺** —— 与模型页表格／模型卡共用同一份口径。
import { pullPercent } from '../../../lib/pullPercent';

// ⚠️ **一张面，一个地址**（2026-11-02 起）——
// 本地模型（`/v1/models*`）由**大脑那张面**转发（neuron's route table
// 挂在脑面的根上）⇒ ⇒ 客户端**不需要**知道 neuron's 端口。
//
// ⚠️ **base 在「函数里」求值** —— 用户改了大脑地址（store 的
// `connection.baseUrl`）⇒ ⇒ 这一页必须跟着改 ⇒ ⇒ 模块级常量在 import
// 时就定死了 ⇒ ⇒ 改完设置，这一页还在打老地址。

// ⚠️ **档名不再是一份写死的联合类型** —— 档表由 **neuron 的支持面**派生。
type ModelType = string;

interface SourceRef {
  id: string;
  endpoint?: string;
  reference: string;
}

interface EngineModel {
  id: string;
  object: string;
  created: number;
  owned_by: string;
  engine: string;
  engine_impl: string;
  capabilities: string[];
  available: boolean;
  path?: string;
  size_bytes?: number;
  file_count?: number;
  sources: SourceRef[];
  source: string;
  default_repo?: string;
  is_default?: boolean;
  /** ⚠️ **输入模态**（2026-11-24）—— 这条模型**吃什么**。
   *
   * ⚠️ 来自 neuron's `/v1/models` 那一面（**引擎自报** ＝ 部署真相）⇒ ⇒
   * **词已是 canonical 那一套**（text / image / audio / video / pdf）⇒ ⇒
   * 客户端**只认这一套** ⇒ ⇒ 界面这一格不会空着。
   *
   * ⚠️ **空数组 ＝ 引擎没说**（**不是**「只能吃文本」）⇒ ⇒ 界面不画徽章
   * （不许拿空数组画一个空徽章 ⇒ ⇒ 那是在骗人）。
   */
  input_modalities?: string[];
  /** 那份模态从哪来（`upstream` ＝ 引擎自报）⇒ ⇒ 悬停可见。 */
  input_modalities_source?: string;
}

interface ModelDownloadTask {
  job_id: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled' | string;
  engine: string;
  reference: string;
  started_at: string;
  finished_at: string | null;
  bytes_downloaded: number;
  total_bytes: number | null;
  /** ⚠️ **服务端算好的百分比**（分母＝「这份计划要下多少字节」）⇒ ⇒
   *  服务端给了就以它为准；没给（老服务端）⇒ ⇒ 按字节自己算；两边都没有
   *  ⇒ ⇒ **没有百分比**（不许拿字节数冒充）。 */
  percent?: number | null;
  current_file: string;
  error: string | null;
  model_id?: string;
}

// ⚠️ **档表不再写死** —— 由 **neuron 的支持面**派生（见 `loadTabs`）。

// ⚠️ **id 口径搬进 lib**（2026-12-18「客户端只消费 neuron 模型面」那一刀）
// —— 两个面板共用**同一把尺** ⇒ ⇒ 一处修了一处忘的事不许再发生。
// 这里**重导出**是为了不打断既有测试的 import 路径。
import { pullIdFor } from '../../../lib/neuronModelId';
export { pullIdFor };

export function LocalEnginePanel() {
  const { t } = useTranslation();
  const [models, setModels] = useState<EngineModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeType, setActiveType] = useState<ModelType>('');
  // ⚠️ **能力档表由 neuron 派生** —— 见 `loadTabs`。
  const [tabs, setTabs] = useState<ModelCapabilityTab[]>([]);
  // ⚠️ **删除回执**（neuron 报的三态）。
  const [notice, setNotice] = useState<string | null>(null);
  // Keyed by `job_id` (server-authoritative id, not model id, so
  // concurrent downloads of the same model don't collide).
  const [jobs, setJobs] = useState<Record<string, ModelDownloadTask>>({});
  const [downloadTarget, setDownloadTarget] = useState<EngineModel | null>(null);
  // Display label for each job — tracked separately from the
  // server payload so we can show "Llama 3 8B" instead of the
  // raw `llm/llama-3-8b` engine-qualified id.
  const [jobLabels, setJobLabels] = useState<Record<string, string>>({});

  // Fetch models filtered by current engine type via the neuron API.
  // The API response already groups entries that share the same
  // (engine, id) across multiple repositories into a single row
  // whose `sources` lists each repo separately.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      const r = await fetch(`${BRAIN_BASE}/v1/models?engine=${activeType}`, {
        // ⚠️ **门罩住整张面**（2026-11-03）⇒ ⇒ `/v1/*` 现在也在门型表管辖内
        // ⇒ ⇒ 不递钥匙就是 401 ⇒ ⇒ 带读门的全部钥匙（影子锁 ∪ admin token）。
        headers: await encephalonClient.readHeaders(),
      });
      if (r.status === 404) { setModels([]); return; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = await r.json();
      setModels(body.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'unreachable');
    } finally {
      setLoading(false);
    }
  }, [activeType]);

  useEffect(() => { load(); }, [load]);

  // ⚠️ **能力档从 neuron's 支持面派生** —— 客户端写死六档 ⇒ ⇒ ocr /
  //    decision / imagegen / vad / music 五档被客户端藏起来了。
  const loadTabs = useCallback(async () => {
    try {
      const supported = await encephalonClient.neuron.supported();
      const words = neuronCapabilityWords(supported);
      const next = modelCapabilityTabs(
        words.length > 0 ? words : [NEURON_FALLBACK_CAPABILITY],
      );
      setTabs(next);
      setActiveType((cur) =>
        next.some((tab) => tab.key === cur) ? cur : (next[0]?.key ?? ''),
      );
    } catch (e) {
      // ⚠️ 读不到 ⇒ ⇒ 兜底一档（不画客户端自造的清单）。
      const fallback = modelCapabilityTabs([NEURON_FALLBACK_CAPABILITY]);
      setTabs(fallback);
      setActiveType((cur) => (cur ? cur : fallback[0].key));
    }
  }, []);

  useEffect(() => { void loadTabs(); }, [loadTabs]);

  const handleRelease = async (modelId: string, engine: string) => {
    try {
      // ⚠️ **删除走 neuron's 删除面**（`POST /v1/models/delete`）—— 客户端
      //    **不许**自己删盘上的文件 ⇒ ⇒ 也不许用老 registry 面（那一面只
      //    **注销**，**不删文件**）。
      const bareId = modelId.startsWith(`${engine}/`)
        ? modelId.slice(engine.length + 1)
        : modelId;
      const report = await encephalonClient.neuron.deleteModel({
        id: bareId,
        engine,
      });
      setNotice(neuronRemovalOutcomeLabel(report.outcome, t));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Fetch the live job list from neuron, deduped by job_id. Also
  // captures a friendly model label the first time we see a job.
  const refreshJobs = useCallback(async () => {
    try {
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      const r = await fetch(`${BRAIN_BASE}/v1/models/pull`, {
        headers: await encephalonClient.readHeaders(),
      });
      if (!r.ok) return;
      const body = await r.json();
      const list: ModelDownloadTask[] = body.data ?? [];
      setJobs(() => {
        const next: Record<string, ModelDownloadTask> = {};
        for (const job of list) {
          next[job.job_id] = job;
        }
        return next;
      });
      setJobLabels(prev => {
        const next: Record<string, string> = { ...prev };
        for (const job of list) {
          if (!next[job.job_id]) {
            // Fall back to the reference tail (last path segment)
            // until the user clicks a download again.
            next[job.job_id] = job.reference.split(':').pop() || job.reference;
          }
        }
        return next;
      });
    } catch { /* non-fatal */ }
  }, []);

  // Initial fetch + interval polling. Polling rate is dynamic:
  // tighter (1s) when something is in flight, relaxed (5s) when idle.
  useEffect(() => {
    refreshJobs();
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      refreshJobs();
      const anyActive = Object.values(jobs).some(j =>
        j.status === 'pending' || j.status === 'in_progress'
      );
      if (timer) clearInterval(timer);
      timer = setInterval(tick, anyActive ? 1000 : 5000);
    };
    tick();

    return () => { if (timer) clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshJobs]);

  // After any job transitions to completed, refresh the catalog
  // so the card flips from "supported" to "installed".
  useEffect(() => {
    const completedCount = Object.values(jobs).filter(
      j => j.status === 'completed'
    ).length;
    if (completedCount > 0) {
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  const cancelJob = async (jobId: string) => {
    try {
      const BRAIN_BASE = encephalonClient.getBaseUrl();
      await fetch(`${BRAIN_BASE}/v1/models/pull/${jobId}`, {
        method: 'DELETE',
        // ⚠️ 取消下载是**写操作** ⇒ ⇒ 落写门（admin）⇒ ⇒ 必须带 admin token。
        headers: await encephalonClient.readHeaders(),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    refreshJobs();
  };

  const clearFinished = () => {
    setJobs(prev => {
      const next: Record<string, ModelDownloadTask> = {};
      const activeIds = new Set<string>();
      for (const [id, job] of Object.entries(prev)) {
        if (job.status === 'pending' || job.status === 'in_progress') {
          next[id] = job;
          activeIds.add(id);
        }
      }
      // Drop labels whose job is no longer in the queue.
      setJobLabels(labels =>
        Object.fromEntries(Object.entries(labels).filter(([id]) => activeIds.has(id)))
      );
      return next;
    });
  };

  // Server already returns models filtered by engine type — no client filtering needed.
  const available = models.filter(m => m.available);
  const supported = models.filter(m => !m.available);

  // Jobs that are still active — used to disable the download
  // button on supported cards.
  const activeJobModelIds = new Set(
    Object.values(jobs)
      .filter(j => j.status === 'pending' || j.status === 'in_progress')
      .map(j => j.model_id)
      .filter((id): id is string => Boolean(id))
  );

  const activeJobs = Object.values(jobs).filter(
    j => j.status === 'pending' || j.status === 'in_progress'
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Model type tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1">
        {tabs.map(tab => (
          <button
            key={tab.key}
            className={`flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              activeType === tab.key
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => setActiveType(tab.key)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Refresh button (search removed — only supported models shown) */}
      <div className="flex items-center justify-end">
        <Button variant="ghost" size="icon" onClick={load} aria-label={t('common.refresh')}>
          <RefreshCw size={16} />
        </Button>
      </div>

      {/* Error display */}
      {/* ⚠️ **删除回执**（neuron 的三态）—— 说真话，不画成「删掉了」。 */}
      {notice && (
        <div className="rounded-md border border-border bg-muted p-3 text-sm text-foreground">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
          {error}
        </div>
      )}

      {/* Download queue */}
      {(activeJobs.length > 0 || Object.keys(jobs).length > 0) && (
        <DownloadQueue
          jobs={Object.values(jobs)}
          labels={jobLabels}
          onCancel={cancelJob}
          onClearFinished={clearFinished}
        />
      )}

      {/* Loading state */}
      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loading text={t('models.loadingModelList')} />
        </div>
      )}

      {/* Available models (downloaded) */}
      {!loading && available.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-foreground">{t('models.installedModels')}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.map(model => (
              <InstalledModelCard
                key={model.id}
                model={model}
                onRelease={() => handleRelease(model.id, model.engine)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Supported models (not downloaded) */}
      {!loading && supported.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-foreground">{t('models.recommendedModels')}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {supported.map(model => (
              <SupportedModelCard
                key={model.id}
                model={model}
                isDownloading={activeJobModelIds.has(model.id)}
                onDownload={() => setDownloadTarget(model)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && available.length === 0 && supported.length === 0 && (
        <EmptyState
          icon={<Package size={48} />}
          title={t('models.noModelsOfType')}
          description={t('models.noModelsOfTypeDesc')}
        />
      )}

      {/* Download dialog with source repo selection */}
      {downloadTarget && (
        <DownloadModelDialog
          model={downloadTarget}
          onClose={() => setDownloadTarget(null)}
          onSubmit={async (source, reference) => {
            const target = downloadTarget;
            setDownloadTarget(null);
            try {
              const BRAIN_BASE = encephalonClient.getBaseUrl();
              const r = await fetch(`${BRAIN_BASE}/v1/models/pull`, {
                method: 'POST',
                // ⚠️ 触发下载是**写操作** ⇒ ⇒ 落写门（admin）⇒ ⇒ 带 admin token。
                headers: {
                  'Content-Type': 'application/json',
                  ...(await encephalonClient.readHeaders()),
                },
                body: JSON.stringify({
                  id: pullIdFor(target),
                  engine: target.engine,
                  reference,
                  source,
                }),
              });
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              const body = await r.json();
              // Tag the new job with the human-readable model id so
              // the queue row can show it immediately (the next poll
              // refresh from server will reconcile).
              setJobLabels(prev => ({ ...prev, [body.job_id]: target.id }));
              setJobs(prev => ({
                ...prev,
                [body.job_id]: {
                  job_id: body.job_id,
                  status: 'pending',
                  engine: target.engine,
                  reference,
                  started_at: new Date().toISOString(),
                  finished_at: null,
                  bytes_downloaded: 0,
                  total_bytes: null,
                  current_file: '',
                  error: null,
                  model_id: target.id,
                },
              }));
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
          }}
        />
      )}
    </div>
  );
}

/// Visual representation of a single download job. Renders a
/// progress bar when bytes are flowing, plus status / error text
/// and a cancel button for active jobs.
function DownloadJobRow({ job, label, onCancel }: {
  job: ModelDownloadTask;
  label: string;
  onCancel: (jobId: string) => void;
}) {
  const { t } = useTranslation();
  const isActive = job.status === 'pending' || job.status === 'in_progress';
  const isDone = job.status === 'completed';
  const isFailed = job.status === 'failed' || job.status === 'cancelled';

  // ⚠️ **百分比只有一把尺** —— 服务端算好的优先（分母＝「这份计划要下多少
  // 字节」）；服务端没给（老服务端）⇒ ⇒ 按字节自己算；算不出 ⇒ ⇒ undefined
  // （**不拿字节数冒充百分比** —— 假百分比比没有更坏）。
  const pct = pullPercent(job);
  const downloadedMB = (job.bytes_downloaded / 1024 / 1024).toFixed(1);
  const totalMB = job.total_bytes ? (job.total_bytes / 1024 / 1024).toFixed(1) : '?';

  const statusColor =
    isDone ? 'text-green-600' :
    isFailed ? (job.status === 'cancelled' ? 'text-muted-foreground' : 'text-red-500') :
    'text-blue-600';

  const StatusIcon =
    isDone ? CheckCircle :
    job.status === 'cancelled' ? Ban :
    isFailed ? XCircle :
    Loader2;

  return (
    <div className="rounded-md border border-border bg-background p-3">
      <div className="flex items-start gap-3">
        <StatusIcon
          size={16}
          className={`mt-0.5 flex-shrink-0 ${statusColor} ${isActive && !isDone ? 'animate-spin' : ''}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium text-foreground">{label}</span>
            <span className={`text-xs font-medium ${statusColor}`}>
              {isActive ? t('models.downloading') :
               isDone ? t('models.installed') :
               job.status === 'cancelled' ? t('models.cancelled') :
               t('models.failed')}
              {isActive && pct != null ? ` · ${pct}%` : ''}
            </span>
          </div>

          <div className="mt-1 truncate font-mono text-xs text-muted-foreground">
            {job.current_file || job.reference}
          </div>

          {(isActive || isDone) && (
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full transition-all ${isDone ? 'bg-green-500' : 'bg-blue-500'}`}
                  style={{ width: `${pct ?? 0}%` }}
                />
              </div>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {downloadedMB} / {totalMB} MB
              </span>
            </div>
          )}

          {job.error && (
            <div className="mt-1 flex flex-col gap-2">
              <div className="flex items-start gap-1 text-xs text-red-500">
                <AlertCircle size={12} className="mt-0.5 flex-shrink-0" />
                <span className="break-all">{job.error}</span>
              </div>
              {job.error.includes('401') && (
                <div className="flex items-center gap-2 rounded-md border border-yellow-500/30 bg-yellow-500/5 px-3 py-2 text-xs text-yellow-600 dark:text-yellow-300">
                  <KeyRound size={14} className="flex-shrink-0" />
                  <span>{t('models.gatedModelHint')}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.location.href = '/settings'}
                    className="ml-auto"
                  >
                    {t('models.goToSettings')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {isActive && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onCancel(job.job_id)}
            aria-label={t('models.cancelDownload')}
            title={t('models.cancelDownload')}
          >
            <X size={14} />
          </Button>
        )}
      </div>
    </div>
  );
}

/// Floating-ish panel listing all download jobs (active + recent).
/// Persists across type-tab switches because it's rendered in the
/// parent `LocalEnginePanel` (not inside the type-tab scoped data).
function DownloadQueue({ jobs, labels, onCancel, onClearFinished }: {
  jobs: ModelDownloadTask[];
  labels: Record<string, string>;
  onCancel: (jobId: string) => void;
  onClearFinished: () => void;
}) {
  const { t } = useTranslation();
  const active = jobs.filter(j => j.status === 'pending' || j.status === 'in_progress');
  const finished = jobs.filter(j => j.status !== 'pending' && j.status !== 'in_progress');
  const hasFinished = finished.length > 0;

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {t('models.downloadQueue')}
          {active.length > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-500/15 px-1.5 text-xs font-medium text-blue-600">
              {active.length}
            </span>
          )}
        </h3>
        {hasFinished && (
          <Button variant="ghost" size="sm" onClick={onClearFinished}>
            {t('models.clearFinished')}
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {/* Active first (sorted by started_at desc from server) */}
        {jobs
          .slice()
          .sort((a, b) => (a.started_at < b.started_at ? 1 : -1))
          .map(job => (
            <DownloadJobRow
              key={job.job_id}
              job={job}
              label={labels[job.job_id] ?? job.reference.split(':').pop() ?? job.reference}
              onCancel={onCancel}
            />
          ))}
      </div>
    </div>
  );
}

/// Maps the neuron `engine_impl` string to a friendly label and
/// accent colour so the underlying runtime is immediately visible
/// on every card.
function RuntimeBadge({ impl }: { impl: string }) {
  if (!impl) return null;
  const meta: Record<string, { label: string; color: string }> = {
    candle:   { label: 'candle',   color: 'bg-blue-500/10  text-blue-700  dark:text-blue-300  border-blue-500/30' },
    burn:     { label: 'burn',     color: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30' },
    mistralrs:{ label: 'mistralrs',color: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30' },
    litert:   { label: 'litert',   color: 'bg-pink-500/10  text-pink-700  dark:text-pink-300  border-pink-500/30' },
    ort:      { label: 'ort',      color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
    ultralytics:{ label: 'ultralytics', color: 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 border-yellow-500/30' },
  };
  const m = meta[impl] ?? { label: impl, color: 'bg-muted text-muted-foreground border-border' };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium ${m.color}`}
      title={`底层引擎 / runtime: ${impl}`}
    >
      ⚙ {m.label}
    </span>
  );
}

function InstalledModelCard({ model, onRelease }: {
  model: EngineModel;
  onRelease: () => void;
}) {
  const { t } = useTranslation();
  const sizeStr = model.size_bytes
    ? `${(model.size_bytes / 1024 / 1024).toFixed(0)} MB`
    : '';

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-medium text-foreground">{model.id}</h4>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <RuntimeBadge impl={model.engine_impl} />
          {/* ⚠️ **输入模态**（2026-11-24）—— 这条模型吃什么（`/v1/models`
              那一列，**词已是 canonical 那一套**）＋ 那份模态从哪来。 */}
          <ModelInputModalities
            modalities={model.input_modalities}
            source={model.input_modalities_source}
          />
          </div>
        </div>
        {sizeStr && <Badge variant="outline" size="sm">{sizeStr}</Badge>}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <CheckCircle size={12} className="text-green-500" />
        <span>{t('models.installed')}</span>
      </div>
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" icon={<Trash size={14} />} onClick={onRelease}>
          {t('models.releaseModel')}
        </Button>
      </div>
    </div>
  );
}

function SupportedModelCard({ model, isDownloading, onDownload }: {
  model: EngineModel;
  isDownloading: boolean;
  onDownload: () => void;
}) {
  const { t } = useTranslation();
  const sourceBadge = (id: string) => {
    if (id === 'modelscope') return { label: 'ModelScope', emoji: '🔧' };
    if (id === 'hf-mirror') return { label: 'HF Mirror', emoji: '🪞' };
    if (id === 'huggingface') return { label: 'HuggingFace', emoji: '🤗' };
    return { label: id, emoji: '📦' };
  };

  // Render each source on its own badge — multiple badges if the
  // model is offered on multiple repositories.
  const sourceBadges = (model.sources ?? []).map(s => {
    const b = sourceBadge(s.id);
    return (
      <Badge key={s.id} variant="outline" size="sm">
        {b.emoji} {b.label}
      </Badge>
    );
  });

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-medium text-foreground">{model.id}</h4>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <RuntimeBadge impl={model.engine_impl} />
          {/* ⚠️ **输入模态**（2026-11-24）—— 这条模型吃什么（`/v1/models`
              那一列，**词已是 canonical 那一套**）＋ 那份模态从哪来。 */}
          <ModelInputModalities
            modalities={model.input_modalities}
            source={model.input_modalities_source}
          />
          </div>
        </div>
        <div className="flex flex-shrink-0 flex-wrap justify-end gap-1">
          {sourceBadges}
        </div>
      </div>
      {model.default_repo && (
        <div className="text-xs text-muted-foreground truncate">
          {model.default_repo}
        </div>
      )}
      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          icon={<Download size={14} />}
          loading={isDownloading}
          onClick={onDownload}
        >
          {t('models.download')}
        </Button>
      </div>
    </div>
  );
}

function DownloadModelDialog({ model, onClose, onSubmit }: {
  model: EngineModel;
  onClose: () => void;
  onSubmit: (sourceId: string, reference: string) => void;
}) {
  const { t } = useTranslation();
  const availableSources = model.sources ?? [];

  const [selectedSource, setSelectedSource] = useState(() => {
    if (model.default_repo) {
      const match = availableSources.find(s => s.reference === model.default_repo);
      if (match) return match.id;
    }
    return availableSources[0]?.id ?? '';
  });

  const sourceName = (id: string) =>
    id === 'modelscope' ? 'ModelScope'
    : id === 'hf-mirror' ? 'HF Mirror'
    : id === 'huggingface' ? 'HuggingFace'
    : id;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      {/* ⚠️ **已换成 Radix Dialog**（2026-12-15 · 桌面端浮层统一那刀）——
          自制 modal 之前是「fixed ＋ flex 居中」的两层裸 div：**没有阴影、
          没有焦点陷阱、Esc 不关、点外不关** ⇒ ⇒ 浮层没有「浮起来」的那口气。
          现在走仓里既有的 ui/dialog 原语 ⇒ ⇒ portal ＋ 遮罩 ＋ Esc ＋ 点外关闭
          ＋ 焦点管理一次到位；阴影用 `shadow-lg` ⇒ ⇒ 解析到
          var(--shadow-elevation-lg)（Tailwind boxShadow 已被覆盖成全档令牌）。 */}
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('models.downloadTitle')}</DialogTitle>
        </DialogHeader>

        <div className="rounded-md border border-border bg-muted p-3 text-sm">
          <div className="font-medium text-foreground">{model.id}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <RuntimeBadge impl={model.engine_impl} />
            <Badge variant="outline" size="sm">{model.engine}</Badge>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-sm text-muted-foreground">{t('models.selectRepo')}</label>
          <div className="flex flex-col gap-2">
            {availableSources.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                {t('models.noRepoAvailable')}
              </div>
            ) : (
              availableSources.map(s => (
                <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-background p-3 hover:bg-muted/30">
                  <input
                    type="radio"
                    name="source"
                    value={s.id}
                    checked={selectedSource === s.id}
                    onChange={(e) => setSelectedSource(e.target.value)}
                    className="h-4 w-4"
                  />
                  <div className="flex-1">
                    <div className="text-sm font-medium text-foreground">{sourceName(s.id)}</div>
                    <div className="font-mono text-xs text-muted-foreground truncate">{s.reference}</div>
                  </div>
                  {s.reference === model.default_repo && (
                    <span className="text-xs text-muted-foreground">({t('models.default')})</span>
                  )}
                </label>
              ))
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            icon={<Download size={14} />}
            onClick={() => {
              const src = availableSources.find(s => s.id === selectedSource);
              if (src) onSubmit(src.id, src.reference);
            }}
            disabled={!selectedSource}
          >
            {t('models.download')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
