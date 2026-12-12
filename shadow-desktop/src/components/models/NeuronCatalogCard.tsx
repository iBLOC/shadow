import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader2, X } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui';
import { Badge } from '../ui/badge';
import { Progress } from '../ui/progress';
import {
  neuronCatalogOnDisk,
  shouldRegisterAsrEngine,
  telencephalonClient,
} from '../../lib/telencephalonClient';
import type { NeuronCatalogEntry, NeuronPullJob } from '../../lib/telencephalonClient';
import { AGENT_CAPABILITY_FALLBACK_LABELS } from '../../lib/agentCapabilities';
// ⚠️ **百分比只有一把尺** —— 三处任务行（模型页表格／模型卡／本机引擎
// 面板）共用同一份口径 ⇒ ⇒ 不许各写各的（写两份 ⇒ 迟早漂）。
import { pullPercent } from '../../lib/pullPercent';

function formatBytes(bytes: number): string {
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/**
 * neuron **目录下载面** —— 「目录里有、还没下载」的本地模型从这条路进盘。
 *
 * ⚠️ **数据源是 `/v1/models`（neuron 目录面）**，不是 `/models/providers`
 * 里内置条目的读视图 —— 那边没有 `default_repo`／`engine`（发起下载要用的
 * 两样）。与移动端 NeuronDownloadSheet **同一数据源** ⇒ 两端看到的目录一致。
 *
 * ⚠️ 与 GGUF 那张卡（`modelDownloadService`，浏览器 IndexedDB 那条路）是
 * **两套互不相干的下载**：这边走端脑的 `/v1/models/pull`（**服务端**拉权重
 * 进 `$NEURON_MODEL_DIRS`）⇒ 多文件的 candle 仓库（如 moss-image ~27GB）
 * 也装得下；GGUF 那套装不下 ⇒ 不许混用。
 */
export function NeuronCatalogCard({ entry }: { entry: NeuronCatalogEntry }) {
  const { t } = useTranslation();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modelId = entry.id.includes('/')
    ? entry.id.substring(entry.id.indexOf('/') + 1)
    : entry.id;

  const capabilityLabel = entry.capabilities
    .map((c) => AGENT_CAPABILITY_FALLBACK_LABELS[c] ?? c)
    .join(' / ');

  // ⚠️ **「已下载」只给盘上真有的** —— 真机读数：`available=true` 而那个
  // 目录是空的（size_bytes=0／file_count=0）⇒ ⇒ 绿勾会说假话。
  const onDisk = neuronCatalogOnDisk(entry);

  // ⚠️⚠️ **「这一族引擎没编进这一版产物」⇒ ⇒ 据实说不行**（2026-12-08
  // 「WeVisOne 注册失败」那一刀，桌面端同日补齐）—— 目录面自带
  // `supported: false` ＋ 人话理由（**编译期事实**：那一族引擎编没编进来）
  // ⇒ ⇒ 界面上必须说出来 ⇒ ⇒ 否则用户下载完 10 GB 才发现起不来。
  //
  // ⚠️ **undefined ＝ 端脑没给这一列**（老端脑）⇒ ⇒ 照旧（判不了 ≠ 判成不行）。
  const notSupportedHere = entry.supported === false;
  const notSupportedReason = (entry.unsupported_reason ?? '').trim();

  const start = useCallback(async () => {
    if (!entry.default_repo) return;
    setStarting(true);
    setError(null);
    try {
      await telencephalonClient.neuron.pull({
        reference: entry.default_repo,
        engine: entry.engine,
        id: modelId,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  }, [entry.default_repo, entry.engine, modelId]);

  return (
    <Card data-testid={`neuron-catalog-${entry.id}`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <CardTitle className="flex flex-wrap items-center gap-2">
              {modelId}
              {onDisk ? (
                <Badge variant="success">{t('neuronCatalog.downloaded')}</Badge>
              ) : (
                <Badge variant="secondary">{t('neuronCatalog.notDownloaded')}</Badge>
              )}
              {/* ⚠️⚠️ **「已下载」与「本机跑不动」两件可以同时为真** —— 权重在
                  盘上、那一族引擎却没编进这一版产物 ⇒ ⇒ 两件都说（不许用一件
                  顶掉另一件 ⇒ ⇒ 顶掉＝把一个事实说成另一个事实）。 */}
              {notSupportedHere && (
                <Badge variant="destructive">{t('neuronCatalog.notSupportedOnDevice')}</Badge>
              )}
            </CardTitle>
            <CardDescription>
              {capabilityLabel ? `${capabilityLabel} · ` : ''}
              {entry.size_bytes ? formatBytes(entry.size_bytes) : t('neuronCatalog.sizeUnknown')}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {entry.default_repo && (
          <code className="text-xs text-muted-foreground block break-all">{entry.default_repo}</code>
        )}
        {error && <div className="text-xs text-destructive break-all">{error}</div>}
        {/* ⚠️⚠️ **据实说「本机跑不动」** —— 理由是**大脑的原话**（不许自己编一句：
        //   编的那句会把「没编进来」说成「内存不够」⇒ ⇒ 把一个事实说成另一个事实）。 */}
        {notSupportedHere && (
          <div className="text-xs text-destructive break-all space-y-1">
            <div>
              {notSupportedReason
                ? t('neuronCatalog.engineNotBuiltReason', { reason: notSupportedReason })
                : t('neuronCatalog.notSupportedOnDevice')}
            </div>
            <div className="text-muted-foreground">{t('neuronCatalog.notSupportedHint')}</div>
          </div>
        )}
        {!onDisk && entry.default_repo && (
          <Button onClick={() => void start()} disabled={starting} icon={
            starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />
          }>
            {t('neuronCatalog.download')}
          </Button>
        )}
        {!entry.default_repo && !onDisk && (
          <div className="text-xs text-muted-foreground">{t('neuronCatalog.noRepo')}</div>
        )}
      </CardContent>
    </Card>
  );
}

/** 一条下载任务行（进度／取消）。 */
function PullJobRow({
  job,
  onChanged,
}: {
  job: NeuronPullJob;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [cancelling, setCancelling] = useState(false);
  const active = job.status === 'pending' || job.status === 'in_progress';
  // ⚠️ **百分比** —— 服务端算好的优先（它的分母＝「这份计划要下多少字节」）；
  // 服务端没给（老服务端）⇒ ⇒ 自己按字节算；算不出 ⇒ ⇒ undefined（不编）。
  const pct = pullPercent(job);

  const cancel = useCallback(async () => {
    setCancelling(true);
    try {
      await telencephalonClient.neuron.pullCancel(job.job_id);
      onChanged();
    } finally {
      setCancelling(false);
    }
  }, [job.job_id, onChanged]);

  return (
    <div className="space-y-1 rounded-md border border-border p-2" data-testid={`neuron-pull-${job.job_id}`}>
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
            {formatBytes(job.bytes_downloaded)}
            {job.total_bytes ? ` / ${formatBytes(job.total_bytes)}` : ''}
            {/* ⚠️ **百分比** —— 算不出就不显示（不拿字节数冒充）。 */}
            {pct != null ? ` · ${pct}%` : ''}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void cancel()}
            disabled={cancelling}
            icon={cancelling ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
          >
            {t('neuronCatalog.cancel')}
          </Button>
        </div>
      )}
      {job.error && <div className="text-xs text-destructive break-all">{job.error}</div>}
    </div>
  );
}

/**
 * **任务 ⇒ 目录条目** —— 引擎 ＋ reference 各自对上就算同一条。
 *
 * ⚠️ **目录此刻还在手里** —— 任务完结那一刻目录还没刷新 ⇒ ⇒ 得趁刷新前查
 * ⇒ ⇒ 查不到就**不注册**（不许拿一个猜出来的条目去注册）。
 */
export function entryForPullJob(
  job: NeuronPullJob,
  entries: readonly NeuronCatalogEntry[],
): NeuronCatalogEntry | null {
  for (const e of entries) {
    if (e.engine === job.engine && (e.default_repo ?? '') === job.reference) {
      return e;
    }
  }
  return null;
}

/**
 * **下载完的 ASR 模型 ⇒ ⇒ 自动注册**（真机读数：端脑的注册面
 * `POST /api/telencephalon/neuron/admin/model` ⇒
 * `engine=candle|whisper` ⇒ ⇒ **200**；`sherpa`／`tract` 那一族
 * ⇒ ⇒ **500「Invalid ASR engine」**）。
 *
 * ⚠️ **引擎名不猜**：目录条目自带 `engine_impl`（大脑自报的真
 * AsrImpl 名）⇒ ⇒ 不许客户端自己拼一个。
 *
 * ⚠️ **失败要带出去**（不许静悄悄、也不许换个引擎名糊过去）。
 *
 * ⚠️ 与移动端 `neuron_download_sheet.dart` 的 `_registerAsrIfNeeded`
 * **逐字同源** ⇒ ⇒ 两端「下载完能不能转写」是同一件事。
 */
export async function registerAsrEngineIfNeeded(
  entry: NeuronCatalogEntry,
): Promise<{ registered: boolean; error?: string }> {
  if (!shouldRegisterAsrEngine(entry)) {
    // ⚠️ 不注册的理由**要说清楚**（条目没带 asr 能力词／engine_impl）。
    console.warn(
      `[neuron] 不注册 ASR 引擎（条目没带可用的 asr 能力词／engine_impl）(${entry.id})`,
    );
    return { registered: false };
  }
  // ⚠️⚠️ **目录面说「这一族引擎没编进这一版产物」⇒ ⇒ 先拒绝、说原因**
  // （2026-12-08「WeVisOne 注册失败」那一刀，桌面端同日补齐）—— 注册面
  // 对那一族引擎**必定 500**（「Invalid ASR engine: unknown AsrImpl: …」）
  // ⇒ ⇒ 去撞它就是**故意制造一个注定失败的请求** ⇒ ⇒ 不许撞。
  //
  // ⚠️ **判不了（`supported` 缺席）⇒ ⇒ 照旧去注册**（「不判」≠「判成不行」）。
  if (entry.supported === false) {
    const reason =
      (entry.unsupported_reason ?? '').trim() ||
      "this device's build does not include the engine this model needs";
    console.warn(
      `[neuron] 不注册（目录面说这一族引擎没编进这一版产物）(${entry.id}): ${reason}`,
    );
    return { registered: false, error: reason };
  }
  const engine = (entry.engine_impl ?? '').trim();
  const modelId = entry.id.includes('/')
    ? entry.id.substring(entry.id.indexOf('/') + 1)
    : entry.id;
  try {
    await telencephalonClient.neuron.registerModel({
      capability: 'asr',
      modelId,
      engine,
      ...(entry.path ? { pathOrRepo: entry.path } : {}),
    });
    console.info(`[neuron] ASR 引擎已注册 (${entry.id}, engine=${engine})`);
    return { registered: true };
  } catch (e) {
    // ⚠️ **说真话**：注册失败 ≠ 下载失败，但**不许当没事发生**。
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`[neuron] ASR 引擎注册失败 (${entry.id}, engine=${engine}): ${msg}`);
    return { registered: false, error: msg };
  }
}

/** 整个 neuron 目录段（目录条目 ＋ 在跑的下载任务）。 */
export function NeuronCatalogSection() {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<NeuronCatalogEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<NeuronPullJob[]>([]);
  const jobsRef = useRef<NeuronPullJob[]>([]);
  // ⚠️ **目录条目的 ref** —— 任务完结那一刻要用它找「这条任务对应哪条目录」
  // ⇒ ⇒ 而目录刷新是异步的 ⇒ ⇒ 不能靠闭包里的 state（那会拿到旧值）。
  const entriesRef = useRef<NeuronCatalogEntry[] | null>(null);

  // ⚠️ **已注册过的 job_id**（去重）—— 注册面是**写面** ⇒ ⇒ 同一个任务
  // 重复注册就是重复写 ⇒ ⇒ 而且「注册成功」这一格会被反复触发。
  const registeredJobsRef = useRef<Set<string>>(new Set());

  const refreshJobs = useCallback(async () => {
    try {
      const next = await telencephalonClient.neuron.pullJobs();
      setJobs(next);
      jobsRef.current = next;
      // ⚠️ **下载成功 ⇒ ⇒ 自动注册那枚引擎** —— 「添加自持模型」这条出口
      // 自己把注册接上（用户不用知道「注册」这一手）；真机读数：端脑的
      // 注册面 ⇒ ⇒ `engine=candle|whisper` ⇒ ⇒ **200**（真进 neuron's
      // ASR registry ⇒ ⇒ 转写错误从「没装引擎」前进到「引擎找不到权重」
      // 那一层）。
      //
      // ⚠️ **只挑「这一拍刚跑完且成功」的任务** —— 失败／取消不注册
      // （盘上没有的模型不该有引擎）。
      // ⚠️ **去重按 job_id** —— 一个任务只注册一次。
      const finished = next.filter(
        (j) =>
          j.status === 'completed' &&
          !registeredJobsRef.current.has(j.job_id),
      );
      for (const j of finished) {
        const entry = entryForPullJob(j, entriesRef.current ?? []);
        // ⚠️⚠️ **目录还没加载 ⇒ ⇒ 不记这一条** —— 记了就**永久跳过**
        // （下一拍目录到了、这一条却因为「已处理」被跳过）⇒ ⇒ 那枚
        // 引擎**永远注册不上** ⇒ ⇒ 用户下载完了、转写还是不通
        // ⇒ ⇒ **失败长得像成功**。
        // ⚠️ **查不到条目 ⇒ ⇒ 同样不记**（不许拿猜出来的条目去注册）。
        if (!entry) continue;
        await registerAsrEngineIfNeeded(entry);
        // ⚠️ **处理过了才记** ⇒ ⇒ 去重按 job_id（写门不许重复写）。
        registeredJobsRef.current.add(j.job_id);
      }
    } catch (e) {
      // 读不到任务列表不炸整个段（目录还在）—— 但**要出声**：
      // 静默吞掉＝「轮询坏了」没人知道（失败长得像成功）。
      console.warn('neuron pull-jobs poll failed (目录仍在，任务区暂缺):', e);
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const next = await telencephalonClient.neuron.catalog();
      setEntries(next);
      entriesRef.current = next;
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    void refreshJobs();
  }, [refreshCatalog, refreshJobs]);

  // ⚠️ 有在跑的任务才轮询（5s）—— 目录面与任务面都会被任务完结影响
  //（available 翻绿）⇒ 任务全停了再各刷一次就够。
  useEffect(() => {
    const active = jobs.some((j) => j.status === 'pending' || j.status === 'in_progress');
    if (!active) return;
    const timer = window.setInterval(() => {
      void refreshJobs().then(() => {
        const stillActive = jobsRef.current.some(
          (j) => j.status === 'pending' || j.status === 'in_progress',
        );
        if (!stillActive) void refreshCatalog();
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [jobs, refreshJobs, refreshCatalog]);

  return (
    <section className="space-y-3" data-testid="neuron-catalog-section">      <div>
        <h2 className="text-lg font-semibold">{t('neuronCatalog.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('neuronCatalog.subtitle')}</p>
      </div>

      {jobs.filter((j) => j.status !== 'completed').length > 0 && (
        <div className="space-y-2">
          {jobs
            .filter((j) => j.status !== 'completed')
            .map((j) => (
              <PullJobRow key={j.job_id} job={j} onChanged={() => void refreshJobs()} />
            ))}
        </div>
      )}

      {loadError && (
        <Card>
          <CardContent className="text-sm text-destructive break-all">{loadError}</CardContent>
        </Card>
      )}

      {entries === null && !loadError && (
        <Card>
          <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t('neuronCatalog.loading')}
          </CardContent>
        </Card>
      )}

      {entries !== null && entries.length === 0 && (
        <Card>
          <CardContent className="text-sm text-muted-foreground">
            {t('neuronCatalog.empty')}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {(entries ?? []).map((e) => (
          <NeuronCatalogCard key={e.id} entry={e} />
        ))}
      </div>
    </section>
  );
}
