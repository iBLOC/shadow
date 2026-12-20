import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Trash2, HardDrive, Cpu, AlertCircle } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui';
import { Badge } from '../components/ui/badge';
// ⚠️ **输入模态**（2026-11-16）—— 「这条模型吃什么」＋ 来源。
import { ModelInputModalities } from '../components/business/ModelInputModalities';
import { stopModelDownloadPolling, useModelDownloadStore } from '../stores/modelDownloadStore';
// ⚠️ **档名来自 neuron，图标来自客户端那张开放表** —— 未知档走兜底图标
//    ＋ 原样显示词（不许静悄悄消失）。
import { modelCapabilityTabs } from '../components/models/modelCapabilityTabs';
// ⚠️ **任务行只有一份** —— 与模型卡共用同一实现 ⇒ ⇒
//    进度与**失败分型**只有一处渲染逻辑（两处 ⇒ ⇒ 迟早漂）。
import { PullJobRow } from '../components/models/NeuronCatalogCard';
import {
  encephalonClient,
  type NeuronAvailableEntry,
  type NeuronCatalogEntry,
  type NeuronCategoryFace,
  type NeuronModelSource,
  type NeuronSupportedEntry,
} from '../lib/encephalonClient';
import {
  NEURON_FALLBACK_CAPABILITY,
  neuronCategoryById,
  neuronCategoryLabel,
  neuronCategoryOf,
  neuronLocalTypeIds,
  neuronRemovalOutcomeLabel,
  neuronTypeOf,
  neuronUnavailableBadge,
  neuronUnavailableReasonFor,
} from '../lib/neuronModelSurface';

function formatBytes(bytes: number): string {
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/**
 * **源选择对话框** —— 候选源由 **neuron 的源清单面**给（按优先级排 ＝
 * 回退顺序）。
 *
 * ⚠️ **客户端不许自己排源、不许自己试哪个通** ⇒ ⇒ 这一格只做「让用户
 * 挑一个」；**不挑**就递空 `source` ⇒ ⇒ 让 **neuron** 按优先级回退
 * （回退是服务端的行为；客户端自己实现回退 ⇒ ⇒ 两边一个通一个不通
 * ⇒ ⇒ 用户看到的「下不下来」取决于客户端的实现细节）。
 */
function SourcePickerDialog({
  entry,
  onClose,
  onPick,
}: {
  entry: NeuronAvailableEntry;
  onClose: () => void;
  onPick: (source: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const [sources, setSources] = useState<NeuronModelSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await encephalonClient.neuron.sources(
          entry.model_id,
          entry.engine,
        );
        if (!cancelled) setSources(list);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [entry.engine, entry.model_id]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('neuronCatalog.pickSource')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 max-h-80 overflow-auto">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="neuron-source"
              checked={picked === ''}
              onChange={() => setPicked('')}
            />
            {t('neuronCatalog.sourceAuto')}
          </label>
          {error && (
            <div className="text-xs text-destructive break-all">{error}</div>
          )}
          {sources === null && !error && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {t('neuronCatalog.loading')}
            </div>
          )}
          {(sources ?? []).map((s) => (
            <label
              key={s.source_id}
              className="flex items-center gap-2 text-sm"
              data-testid={`neuron-source-${s.source_id}`}
            >
              <input
                type="radio"
                name="neuron-source"
                checked={picked === s.source_id}
                onChange={() => setPicked(s.source_id)}
              />
              <span className="truncate">
                {s.source_id}
                <span className="text-muted-foreground"> · {s.repo}</span>
              </span>
              {!s.reachable && (
                <span className="text-xs text-destructive">
                  {t('neuronCatalog.sourceUnreachable')}
                </span>
              )}
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {t('neuronCatalog.cancel')}
          </Button>
          <Button onClick={() => onPick(picked === '' ? undefined : picked)}>
            {t('neuronCatalog.download')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** 可得面里的一条（下载／删除）＋ 目录面补的「吃什么」那一列。 */
function AvailableRow({
  entry,
  catalogEntry,
  onDownload,
  onRemove,
}: {
  entry: NeuronAvailableEntry;
  /** 目录面里同一条（补「输入模态 ＋ 来源」）—— 读不到就是没有。 */
  catalogEntry?: NeuronCatalogEntry;
  onDownload: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const onDisk = entry.state === 'downloaded' || entry.on_disk === true;
  return (
    <Card data-testid={`neuron-available-${entry.id}`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <CardTitle className="flex flex-wrap items-center gap-2">
              {entry.model_id}
              {onDisk ? (
                <Badge variant="success">{t('neuronCatalog.downloaded')}</Badge>
              ) : (
                <Badge variant="secondary">{t('neuronCatalog.notDownloaded')}</Badge>
              )}
              {/* ⚠️ **「这条模型吃什么」＋ 来源** —— 来源只有目录面有 ⇒ ⇒
                  目录面读不到时这一格**空着**（说「不知道」而不是说「只能吃文本」）。 */}
              <ModelInputModalities
                modalities={catalogEntry?.input_modalities}
                source={catalogEntry?.input_modalities_source ?? undefined}
              />
            </CardTitle>
            <CardDescription>
              {entry.engine}
              {entry.engine_impl ? ` · ${entry.engine_impl}` : ''}
              {entry.quantization ? ` · ${entry.quantization}` : ''}
              {entry.size_bytes ? ` · ${formatBytes(entry.size_bytes)}` : ''}
            </CardDescription>
          </div>
          <HardDrive className="h-4 w-4 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* ⚠️ **落点由 neuron 给** —— 客户端不许自己拼路径。 */}
        {entry.download?.target_path && (
          <code className="text-xs text-muted-foreground block break-all">
            {entry.download.target_path}
          </code>
        )}
        <div className="flex gap-2">
          {!onDisk && (
            <Button onClick={onDownload} icon={<Download className="h-4 w-4" />}>
              {t('neuronCatalog.download')}
            </Button>
          )}
          {onDisk && (
            <Button
              variant="outline"
              onClick={onRemove}
              icon={<Trash2 className="h-4 w-4" />}
            >
              {t('neuronCatalog.remove')}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * **「下不了的那族」里的一条** —— 名字来自 neuron's 的分类轴 ＋ 理由用
 * neuron's 的**原话**。
 *
 * ⚠️ **客户端不许自己编一句** —— 「为什么下不了」那一格是 neuron's 的
 *    话（旧大脑没有分类面时才退回支持面那两个原因字段）。
 */
function UnavailableCard({
  entry,
  categories,
}: {
  entry: NeuronSupportedEntry;
  categories: NeuronCategoryFace | null;
}) {
  const { t } = useTranslation();
  return (
    <Card data-testid={`neuron-unavailable-${entry.id}`}>
      <CardContent className="space-y-1 text-sm">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4" />
          <span className="font-mono">{entry.model_id}</span>
          {/* ⚠️ **名字来自 neuron's 分类轴** —— 客户端不自己编一句。 */}
          <Badge variant="secondary">
            {neuronUnavailableBadge(entry, categories, t)}
          </Badge>
        </div>
        {/* ⚠️ **理由用 neuron's 的原话**（分类面给的优先）。 */}
        <div className="text-xs text-muted-foreground break-all">
          {neuronUnavailableReasonFor(entry, categories, t)}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * **本地模型页** —— **资产管理**（装了什么、能下什么、占多少盘）。
 *
 * ⚠️ **这一页不再有「客户端自带的那张表」** —— 能力档从 **支持面**派生，
 * 条目从 **可得面**读 ⇒ ⇒ 用户看得见的每一个模型都是 neuron 说的
 * ⇒ ⇒ 客户端**没有第二个真相来源**。
 * ⚠️ **「下不了的那族」也要露出来** —— 支持面里 `supported:false` 与
 * `downloadable:false` 的条目**带原因** ⇒ ⇒ 界面照着 neuron's 的原话
 * 显示 ⇒ ⇒ 用户不会以为「换个 loader 就能跑」。
 *
 * ⚠️ **这一页与「默认模型」页分开**（2026-12-18 拆三页那一刀）——
 * 「装了什么」是**资产管理**，「每种能力默认用哪个」是**行为配置**
 * ⇒ ⇒ 两类操作的心智模型不同 ⇒ ⇒ 混在一屏容易误点。
 */
export function LocalModelsPage() {
  const { t } = useTranslation();
  const available = useModelDownloadStore((s) => s.available);
  const supported = useModelDownloadStore((s) => s.supported);
  const catalog = useModelDownloadStore((s) => s.catalog);
  // ⚠️ **类型面**（neuron 的 `GET /v1/models/categories`）—— 档位的唯一来源。
  const categories = useModelDownloadStore((s) => s.categories);
  const categoriesError = useModelDownloadStore((s) => s.categoriesError);
  const jobs = useModelDownloadStore((s) => s.jobs);
  const loadError = useModelDownloadStore((s) => s.loadError);
  const init = useModelDownloadStore((s) => s.init);
  const refresh = useModelDownloadStore((s) => s.refresh);
  const startDownload = useModelDownloadStore((s) => s.startDownload);
  const removeDownload = useModelDownloadStore((s) => s.removeDownload);

  const [capability, setCapability] = useState<string>('');
  const [sourceTarget, setSourceTarget] = useState<NeuronAvailableEntry | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void init();
    // ⚠️ **页面卸载 ⇒ ⇒ 停表**（不空转）⇒ ⇒ 但 store 是**模块级单例**
    //    ⇒ ⇒ 下次进页必须**重新起表**（`init()` 里起）⇒ ⇒ 两边配套。
    return () => {
      stopModelDownloadPolling();
    };
  }, [init]);

  // ⚠️ **档位＝neuron 的类型面**（`GET /v1/models/categories`）—— 客户端
  //    **不许**再从 `capabilities`／`engine` 两个字面自己派生 ⇒ ⇒ 那样会把
  //    支持面里 `engine_impl="cloud"` 的那几行（「仅云端 API、没有开放
  //    权重」）派生成一档「Cloud」⇒ ⇒ 那一档点进去是空的（可得面里没有
  //    它们）⇒ ⇒ 用户看见一个空档位，还以为「这产品有一档云端模型」。
  //
  // ⚠️ **类型面读不到 ⇒ 退回一档 `llm`**（施工单 D6）—— 兜底那一档是
  //    **「读不到」的退路**，不是「类型」的来源 ⇒ ⇒ 页面同时给一句提示
  //    （说真话），条目照常列出来 ⇒ ⇒ 不许把整页画成「没有模型」。
  //    ⚠️ **不许再从 `capabilities`／`engine` 派生档位** —— 那会把
  //    `engine_impl="cloud"` 的那几行派生成一档「Cloud」⇒ ⇒ 那一档
  //    点进去是空的 ⇒ ⇒ 用户看见一个空档位，还以为「这产品有一档云端
  //    模型在这里」。
  const tabs = useMemo(
    () =>
      modelCapabilityTabs(
        categories
          ? neuronLocalTypeIds(categories)
          : [NEURON_FALLBACK_CAPABILITY],
      ),
    [categories],
  );

  useEffect(() => {
    if (capability === '' && tabs.length > 0) setCapability(tabs[0].key);
  }, [capability, tabs]);

  // ⚠️ **目录面按 id 索引** —— 可得面与目录面用**同一个 id 口径**
  //    （`engine/裸名`）⇒ ⇒ 两张面能对上一行。
  const catalogById = useMemo(() => {
    const map = new Map<string, NeuronCatalogEntry>();
    for (const entry of catalog ?? []) map.set(entry.id, entry);
    return map;
  }, [catalog]);

  // ⚠️ **按类型面归档**（施工单 D7）—— 可得面条目**不带**类型 ⇒ ⇒ 查
  //    类型面的 `model_types` 表 ⇒ ⇒ 类型**只**由 neuron 说了算。
  //    ⚠️ **类型面读不到 ⇒ 退回旧口径**（按 `engine` 过滤）—— 那一台大脑
  //    还没有 `/v1/models/categories` ⇒ ⇒ 页面同时给一句提示 ⇒ ⇒ 不许
  //    把整页画成「没有模型」。
  const rows = useMemo(() => {
    if (capability === '') return available;
    if (categories) {
      return available.filter(
        (e) => neuronTypeOf(categories, e.id) === capability,
      );
    }
    return available.filter((e) => e.engine === capability);
  }, [available, categories, capability]);

  // ⚠️ **类型面没给类型的那几条** —— 不许静悄悄消失（用户会以为「这台
  //    大脑没有这枚模型」⇒ ⇒ 其实只是 neuron 没分类它）。
  const untyped = useMemo(() => {
    if (!categories) return [] as NeuronAvailableEntry[];
    return available.filter((e) => neuronTypeOf(categories, e.id) === '');
  }, [available, categories]);
  // ⚠️ **「下不了的那族」** —— 支持面里带原因的那些行。
  const unavailable: NeuronSupportedEntry[] = useMemo(
    () =>
      supported.filter(
        (e) => e.supported === false || e.downloadable === false,
      ),
    [supported],
  );

  // ⚠️ **那一族按分类轴分节**（施工单 D8）—— `local === false` 的三族
  //    （仅云端 API／硬件不够／架构不支持）**各自一节** ⇒ ⇒ 这三族
  //    **不进**本地模型页的档位，但**要露出来** ＋ 带 neuron's 的原话
  //    理由（用户有权知道「为什么这一族在这儿」）。
  //    ⚠️ **分类面没给分类的那些 ⇒ 留在旧的那一节**（不许静悄悄消失）。
  const unavailableGroups = useMemo(() => {
    const localRows: NeuronSupportedEntry[] = [];
    const families = new Map<string, NeuronSupportedEntry[]>();
    const order: string[] = [];
    for (const e of unavailable) {
      const catId = (neuronCategoryOf(categories, e.id)?.category ?? '').trim();
      const cat = catId ? neuronCategoryById(categories, catId) : undefined;
      if (cat && cat.local === false) {
        if (!families.has(catId)) {
          families.set(catId, []);
          order.push(catId);
        }
        families.get(catId)!.push(e);
      } else {
        localRows.push(e);
      }
    }
    return {
      local: localRows,
      families: order.map((id) => ({ id, entries: families.get(id) ?? [] })),
    };
  }, [unavailable, categories]);
  // ⚠️ **「校验中」那一行不许整行消失** —— 漏掉 `verifying` ⇒ ⇒
  //    摘要算完之前那一行看不见 ⇒ ⇒ 用户读成「什么都没发生」。
  const activeJobs = Object.values(jobs).filter(
    (j) =>
      j.status === 'pending' ||
      j.status === 'in_progress' ||
      j.status === 'verifying' ||
      j.status === 'failed' ||
      // ⚠️ **终态也留着那一行** —— 摘要算完 ⇒ ⇒ 用户要看得见「它走到 100%
      //    ＋『已完成』」⇒ ⇒ 这一行不许在完成那一瞬整行消失。
      j.status === 'completed',
  );

  const doDownload = async (entry: NeuronAvailableEntry, source?: string) => {
    try {
      await startDownload(entry, source);
      setNotice(null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };

  const doRemove = async (entry: NeuronAvailableEntry) => {
    try {
      const report = await removeDownload(entry);
      // ⚠️ **删除回执三态** —— 「本来就没装」是幂等成功，不是失败。
      setNotice(neuronRemovalOutcomeLabel(report.outcome, t));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{t('localModels.title')}</h1>
          <p className="subtitle">{t('localModels.subtitle')}</p>
        </div>
      </header>

      {loadError && (
        <Card>
          <CardContent className="space-y-2">
            <div className="text-sm text-destructive break-all">{loadError}</div>
            <Button variant="outline" onClick={() => void refresh()}>
              {t('neuronCatalog.retry')}
            </Button>
          </CardContent>
        </Card>
      )}

      {notice && (
        <Card>
          <CardContent className="flex items-center gap-2 text-sm">
            <AlertCircle className="h-4 w-4" />
            <span className="break-all">{notice}</span>
          </CardContent>
        </Card>
      )}

      {/* ⚠️ **类型面读不到** —— 说真话（不是「这台大脑没有类型」）。
          ⚠️ **别拖垮别的面** —— 下载／删除照常用（那一面是独立的路由）。 */}
      {categoriesError && (
        <Card>
          <CardContent className="space-y-2">
            <div className="text-sm text-destructive break-all">
              {t('neuronCatalog.typeFaceUnavailable')}
            </div>
            <div className="text-xs text-muted-foreground break-all">
              {categoriesError}
            </div>
            <Button variant="outline" onClick={() => void refresh()}>
              {t('neuronCatalog.retry')}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ⚠️ **在跑的任务**（进度 ＋ **失败分型**）—— 与模型卡同一实现。 */}
      {activeJobs.length > 0 && (
        <section className="space-y-2 mb-4">
          {activeJobs.map((j) => (
            <PullJobRow key={j.job_id} job={j} onChanged={() => void refresh()} />
          ))}
        </section>
      )}

      {/* ⚠️ **能力档＝neuron 说什么就是什么** —— 不许客户端藏掉某一档。 */}
      <div className="flex flex-wrap gap-2 mb-4">
        {tabs.map((tab) => (
          <Button
            key={tab.key}
            size="sm"
            variant={tab.key === capability ? 'default' : 'outline'}
            onClick={() => setCapability(tab.key)}
          >
            {tab.icon}
            {tab.label}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((e) => (
          <AvailableRow
            key={e.id}
            entry={e}
            catalogEntry={catalogById.get(e.id)}
            onDownload={() => setSourceTarget(e)}
            onRemove={() => void doRemove(e)}
          />
        ))}
      </div>

      {/* ⚠️ **类型面没给类型的那几条** —— 不许静悄悄消失（用户会以为
          「这台大脑没有这枚模型」⇒ ⇒ 其实只是 neuron 没分类它）。 */}
      {untyped.length > 0 && (
        <section className="mt-6 space-y-2">
          <h2 className="text-lg font-semibold">
            {t('neuronCatalog.typeUnknownTitle')}
          </h2>
          {untyped.map((e) => (
            <Card key={`untyped-${e.id}`}>
              <CardContent className="space-y-1 text-sm">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4" />
                  <span className="font-mono">{e.model_id}</span>
                  <Badge variant="secondary">
                    {t('neuronCatalog.typeUnknown')}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {/* ⚠️ **「下不了的那族」也要露出来**（neuron 给了原因就照着显示）。 */}
      {unavailableGroups.local.length > 0 && (
        <section className="mt-6 space-y-2">
          <h2 className="text-lg font-semibold">{t('neuronCatalog.unavailableTitle')}</h2>
          {unavailableGroups.local.map((e) => (
            <UnavailableCard key={`unsupported-${e.id}`} entry={e} categories={categories} />
          ))}
        </section>
      )}

      {/* ⚠️ **分类轴上 `local === false` 的族各自一节**（施工单 D8）——
          三族（仅云端 API／硬件不够／架构不支持）**不进**本地档位，
          但**要露出来** ＋ 每条带 neuron's 的原话理由。 */}
      {unavailableGroups.families.map((fam) => (
        <section key={`family-${fam.id}`} className="mt-6 space-y-2">
          <h2 className="text-lg font-semibold">
            {neuronCategoryLabel(fam.id, t)}
          </h2>
          {fam.entries.map((e) => (
            <UnavailableCard key={`family-${e.id}`} entry={e} categories={categories} />
          ))}
        </section>
      ))}
      {sourceTarget && (
        <SourcePickerDialog
          entry={sourceTarget}
          onClose={() => setSourceTarget(null)}
          onPick={(source) => {
            const entry = sourceTarget;
            setSourceTarget(null);
            void doDownload(entry, source);
          }}
        />
      )}
    </div>
  );
}
