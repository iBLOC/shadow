import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Card, CardContent, CardHeader, CardTitle, Loading } from '@/components/ui';
import {
  CHAT_CAPABILITY,
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  consumedCapabilityTiers,
  engineNotBuiltCapabilityDefaults,
  isServedCapability,
  mergeCapabilityDefaultsForPush,
  readCapabilityDefaultsSnapshot,
  unconsumedCapabilityTiers,
  unusableCapabilityDefaults,
  writeCapabilityDefaultsSnapshot,
  type CapabilityCandidateOption,
  type EngineResolvedInfo,
} from '@/lib/capabilityDefaults';
import {
  localOnDiskIdsByCapability,
  neuronUnsupportedById,
  telencephalonClient,
  type ModelProvider,
} from '@/lib/telencephalonClient';

/**
 * 「**按能力分档**的默认模型」卡 —— 每一类能力各有一个默认模型。
 *
 * ## 为什么要有这张卡
 *
 * ⚠️ 以前「默认模型」只有**一个**槽（文本）⇒ ⇒ 「语音识别用哪个模型」
 * 「语音合成用哪个模型」这件事**界面上没人管** ⇒ ⇒ 端脑只能拿「第一个
 * 注册的引擎」⇒ ⇒ 用户选的语音模型**根本没人用**（失败长得像成功）。
 *
 * 现在每一类能力各有一个默认模型（端脑的 `Capability` 词表是单一真源，
 * 客户端照它渲染、不自己造词）。
 *
 * ## 写路径
 *
 * ⚠️ **先端脑、后本地**：端脑收下了才写 durable 副本 ⇒ ⇒ 端脑拒了（那个
 * 模型 id 没注册）而本地已经记下 ⇒ ⇒ 界面显示「已应用」⇒ ⇒ **失败长得像
 * 成功**。
 *
 * ⚠️ 下发的是**整份**（端脑那一面是整份替换）⇒ ⇒ 基线必须是「本地副本 ∪
 * 端脑当前值」⇒ ⇒ 否则会把另一边已有的档位抹掉。
 */
export function CapabilityDefaultsCard({
  /** 父级 bump 这个数 ⇒ 整卡重拉（同页其它面改了数据源后要看得见）。
   *  0（缺省）＝只按挂载拉一次，行为不变。 */
  refreshSignal = 0,
}: {
  refreshSignal?: number;
}) {
  const { t } = useTranslation();
  const [capabilities, setCapabilities] = useState<string[]>([]);
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [candidates, setCandidates] = useState<
    Record<string, CapabilityCandidateOption[]>
  >({});
  // ⚠️ **端脑说的「哪几档按引擎 id 解析」＋「那些档此刻注册了哪些 id」**
  // ⇒ ⇒ 没有它，客户端只能拿目录面那套 id 去填 asr/tts ⇒ ⇒ 端脑永远解析
  // 不到 ⇒ ⇒ **存得进去、用不了**（失败长得像成功）。
  // ⚠️⚠️ **目录面说「这一族引擎没编进这一版产物」的映射**（裸名 id → 原因）
  //   —— 「当前默认值」那一格要用它（2026-12-09「当前默认值」那一刀）：
  //   默认值指向那一族 ⇒ ⇒ 「还没注册」是**假的**（它永远注册不上）⇒ ⇒
  //   得单独说第三种原因 ⇒ ⇒ 混进「还没注册」＝骗人。
  const [unsupportedById, setUnsupportedById] = useState<Record<string, string>>({});
  const [engineInfo, setEngineInfo] = useState<EngineResolvedInfo>({
    engineResolved: [],
    registered: {},
  });
  // ⚠️ **llm 档的路由注册要用供应商明细**（id/base_url/模型归属）——
  // 分档卡的 llm 行选了云模型 ⇒ 顺手把它注册成远端引擎（见 apply）。
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  // ⚠️ **音色目录与当前音色**（2026-11-21 音色刀）—— 目录来自端脑
  // capability-catalog 的 `voices`（synapse 出厂表，探针出处）；当前值
  // 来自大脑面 `tts_voice`（唯一真源）。
  const [voices, setVoices] = useState<Record<string, string[]>>({});
  const [ttsVoice, setTtsVoice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // ⚠️⚠️ **读两处**（2026-11-20）—— 能力目录在**端脑**面、当前默认
      // 值在**大脑面**（用户裁决：「所有的默认模型都在大脑配置所有的种类」）
      // ⇒ ⇒ 混成一处读 ⇒ ⇒ 目录面那份**不带** `defaults` ⇒ ⇒ 界面读到
      // 空表（失败长得像成功）⇒ ⇒ 这里各读各的那一半。
      const [view, defaultsView, providers] = await Promise.all([
        telencephalonClient.getCapabilityDefaults(),
        telencephalonClient.getBrainModelDefaults(),
        telencephalonClient.listProviders(),
      ]);
      const remote = defaultsView.defaults ?? {};
      setCapabilities(view.capabilities ?? []);
      setDefaults(remote);
      setProviders(providers);
      // ⚠️ **音色两半**（2026-11-21）—— 目录在端脑面、当前值在大脑面。
      setVoices(view.voices ?? {});
      setTtsVoice(defaultsView.tts_voice ?? null);
      // ⚠️ **目录面只是「有哪些模型可以下载」** ⇒ ⇒ 按引擎 id 解析的那两档
      // ⇒ ⇒ 候选取**已注册面**（端脑真解析引擎用的那套 id）⇒ ⇒ 否则用户
      // 选一个端脑永远解析不到的 id ⇒ ⇒ 存得进去、用不了。
      const info: EngineResolvedInfo = {
        engineResolved: view.engine_resolved ?? [],
        registered: view.registered ?? {},
        // ⚠️ **端脑说服务哪几档**（2026-11-16）—— 「词表里有」与「端脑
        // 服务」是两句话 ⇒ ⇒ 视频那一档端脑整条链没有服务路径。
        served: view.served ?? [],
        // ⚠️ **端脑说「全局默认有人读」的那几档**（2026-11-22）—— 单一真源 ⇒ ⇒
        // 「没人读的那几档」不许给下拉（给了个没人用的下拉 ＝ 失败长得像成功）。
        globalDefaultConsumed: view.global_default_consumed,
      };
      setEngineInfo(info);
      // ⚠️ **chat→llm 的别名已撤**（2026-11-13 晚）：端脑**读面**做了词表
      // 归一（`normalize_word`）⇒ ⇒ 云模型到客户端时 `capabilities[0]`
      // 已经是 `llm` ⇒ ⇒ 这里按词直分组就够了。
      // 撤掉客户端补丁的意义：**两端不再各写一份归一**（移动端的 Dart
      // 孪生也就不会与桌面漂开）。
      // ⚠️ **盘上有的本地模型也要并进来**（2026-12-06 桌面端补齐 ⇒ ⇒ 与
      // 移动端 **逐字同源**）—— asr/tts 那两档的目录面本地条目被
      // 「端脑按 id 解析」挡在外面 ⇒ ⇒ 产品里「已注册面」是空的 ⇒ ⇒
      // 下载完的本地模型一格都进不去（`vits-zh-aishell3` 那一档）。
      // ⚠️ **读不到 ⇒ 只少候选，不许把整张卡拖死**（读不到 ≠ 没有）。
      let localOnDisk: Record<string, string[]> = {};
      // ⚠️⚠️ **「这一族引擎没编进这一版产物」的那些也不许进下拉**
      // （2026-12-08「WeVisOne 注册失败」那一刀，桌面端同日补齐）——
      // 目录面自带 `supported`／`unsupported_reason`（编译期事实）⇒ ⇒
      // 客户端只搬运 ⇒ ⇒ 读不到 ⇒ 空表（判不了 ≠ 判成不支持）。
      let unsupported: Record<string, string> = {};
      try {
        const catalog = await telencephalonClient.neuron.catalog();
        localOnDisk = localOnDiskIdsByCapability(catalog);
        unsupported = neuronUnsupportedById(catalog);
      } catch {
        localOnDisk = {};
        unsupported = {};
      }
      // ⚠️ **「当前默认值」那一格也要用这张表** ⇒ ⇒ 抬成 state（渲染时要）。
      setUnsupportedById(unsupported);
      setCandidates(
        capabilityOptionsByCapability(
          capabilityCandidatesByCapability(providers),
          info,
          { localOnDisk, unsupportedById: unsupported },
        ),
      );

      // ⚠️ **端脑刚重启 ⇒ 它的运行态槽是空的** ⇒ ⇒ 而本机还留着 durable
      // 副本 ⇒ ⇒ 这时候把副本**再下发一遍**（与移动端「开机下发」同一
      // 套路）⇒ ⇒ 否则用户会发现「重启一次，设置全没了」。
      const snapshot = readCapabilityDefaultsSnapshot();
      if (Object.keys(remote).length === 0 && Object.keys(snapshot).length > 0) {
        try {
          await telencephalonClient.setCapabilityDefaults(snapshot);
          setDefaults(snapshot);
        } catch (e) {
          // ⚠️ 重下发失败**要说真话**（不是静默吞掉）⇒ ⇒ 但不挡住界面。
          setError(String(e));
        }
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ⚠️ refreshSignal 由父级 bump ⇒ 同页其它面（加供应商／拉模型清单）
  // 改了数据源后，这一卡的重拉不靠重新挂载（2026-12-03 同页陈旧那一刀）。
  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  // ⚠️ **哪些档的当前默认值此刻用不了** —— 端脑说「按引擎 id 解析」的
  // 那些档，其 id 必须已注册 ⇒ ⇒ 没注册就是「配了也跑不起来」。
  // ⚠️ 但 `image_gen` 那一档另有**云供应商模型表**那条腿（端脑 images
  // 门面按 id 先查云端）⇒ ⇒ 把目录面一并传进去，别把「能用」报成
  // 「用不了」（与移动端同一判据，见 `CATALOG_RESOLVED_TIERS`）。
  const unusable = unusableCapabilityDefaults(
    defaults,
    engineInfo,
    capabilityCandidatesByCapability(providers),
  );
  // ⚠️⚠️ **第三种原因：「这一族引擎没编进这一版产物」**（2026-12-09
  //   「当前默认值」那一刀）—— 前两种是「端脑不服务这一档」与「那个 id
  //   还没注册」⇒ ⇒ 这一种是**永远注册不上**⇒ ⇒ 混进「还没注册」⇒ ⇒
  //   用户以为「注册一下引擎就好了」⇒ ⇒ 那是假的 ⇒ ⇒ 分开说。
  const notBuilt = engineNotBuiltCapabilityDefaults(defaults, unsupportedById);
  const notBuiltIds = new Set(notBuilt.map((u) => u.modelId));
  // ⚠️ **「用不了」有两种原因**（2026-11-16）—— 分开说，不许混成一句：
  // ① 端脑**不服务**这一档（词表里有、背后没有调用入口 ⇒ 视频那一档）；
  // ② 端脑服务这一档、但那个模型 id **还没注册**。
  // ⇒ ⇒ 混成一句 ⇒ 用户以为「注册一下引擎就好了」⇒ ⇒ 对视频那一档来说
  // 那是不可能的（端脑整条链没有视频生成端点）。
  const unserved = unusable.filter(
    (u) =>
      !isServedCapability(u.capability, engineInfo) && !notBuiltIds.has(u.modelId),
  );
  const notRegistered = unusable.filter(
    (u) => isServedCapability(u.capability, engineInfo) && !notBuiltIds.has(u.modelId),
  );
  // ⚠️ **哪几档的全局默认端脑真的有人读**（端脑那份清单是**单一真源**）⇒ ⇒
  // 没人读的那几档**不给下拉**（只说一句实话）⇒ ⇒ 与移动端**同一口径**
  // （见 capabilityDefaults.ts 里那两个同源函数）。
  // ⚠️ **这一档的标签**（那一行与下面那句注记**用同一份** —— 两处各写一遍
  // ⇒ ⇒ 两处说的话会漂）⇒ ⇒ 认得出的能力词走中文兜底，认不出的原样显示。
  const labelOf = (cap: string): string =>
    CAPABILITY_FALLBACK_LABELS[cap]
      ? t(`capabilityDefaults.${cap}`, CAPABILITY_FALLBACK_LABELS[cap])
      : t(`capabilityDefaults.${cap}`, cap);
  const tiers = consumedCapabilityTiers(
    capabilities,
    engineInfo.globalDefaultConsumed,
    engineInfo.engineResolved,
  );
  const notRead = unconsumedCapabilityTiers(
    capabilities,
    engineInfo.globalDefaultConsumed,
    engineInfo.engineResolved,
  );

  const apply = useCallback(
    async (capability: string, model: string) => {
      setSaving(capability);
      setError(null);
      setNotice(null);
      const next = mergeCapabilityDefaultsForPush(
        readCapabilityDefaultsSnapshot(),
        defaults,
        capability,
        model,
      );
      try {
        // ⚠️ **先端脑** —— 端脑收下了才落本地。
        await telencephalonClient.setCapabilityDefaults(next);
        // ⚠️ **llm 档的路由真消费面是 `lobes/models`**（capability-defaults
        // 的 llm 分档不进会话路由 —— 真机读数：钉了也路由不变）⇒ ⇒ 选了
        // 云模型就把它**注册成远端引擎＋设全局默认**（key 不出大脑，端脑按
        // 供应商 id 自己解析）；清空 ⇒ `default_model: null`（回落本地）；
        // 内置权重模型（builtin-neuron，无独立供应商端点）⇒ 不动路由 ——
        // 它的引擎要等权重下载后才注册，这里不替它做主。
        if (capability === 'llm') {
          const owner = model
            ? providers.find(
                (p) =>
                  p.id !== 'builtin-neuron' &&
                  !!p.api_base &&
                  (p.models ?? []).some((m) => m.id === model),
              )
            : undefined;
          if (model && owner) {
            // ⚠️ **路由键是「上游模型 id」（`model_id`），不是供应商目录的
            // 复合 id** —— 真机读数：注册成目录 id ⇒ 上游回 `Model not
            // exist`（移动端 `upstreamModelIdOf` 的语义就是它）。
            const upstream =
              owner.models.find((m) => m.id === model)?.model_id?.trim() ||
              model;
            await telencephalonClient.setLobeModels({
              providers: [
                { id: owner.id, base_url: owner.api_base!, model: upstream },
              ],
              default_model: upstream,
            });
          } else if (!model) {
            await telencephalonClient.setLobeModels({
              providers: [],
              default_model: null,
            });
          }
        }
        // ⚠️ **本地副本存没存住，要说真话** —— 端脑那份已经是权威了 ⇒ ⇒
        // 存不住 ≠ 这次没生效；但「重启后这一档会回到默认」**必须让用户
        // 知道** ⇒ ⇒ 否则用户以为「持久了」⇒ ⇒ 失败长得像成功。
        const write = writeCapabilityDefaultsSnapshot(next);
        setDefaults(next);
        setNotice(
          write.ok
            ? t('capabilityDefaults.applied')
            : t('capabilityDefaults.appliedButNotCached') +
                (write.error ? ' (' + write.error + ')' : ''),
        );
      } catch (e) {
        // ⚠️ 说真话：把端脑的原话带出来（它会说清是「键不认识」还是
        // 「模型没注册」）⇒ ⇒ 不许只弹一句「失败」。
        setError(`${t('capabilityDefaults.failed')}: ${String(e)}`);
      } finally {
        setSaving(null);
      }
    },
    [defaults, providers, t],
  );

  /**
   * **下发音色**（2026-11-21 音色刀）—— 只动大脑面第三格 `tts_voice`；
   * defaults 两张表原样合并带上（整份替换语义下不许抹掉别处的配置）。
   * 选空串 ⇒ 显式 null（清空，回落族默认）；选一枚 ⇒ 替换。
   */
  const applyVoice = useCallback(
    async (voice: string) => {
      setSaving('tts_voice');
      setError(null);
      setNotice(null);
      // ⚠️ **只动第三格** —— defaults 两张表原样并集带上（远端优先），
      // 不许借音色写入顺手改/删任何一档（整份替换语义）。
      const next = { ...readCapabilityDefaultsSnapshot(), ...defaults };
      try {
        const trimmed = voice.trim();
        const view = await telencephalonClient.setBrainModelDefaults(
          next,
          undefined,
          { value: trimmed || null },
        );
        setTtsVoice(view.tts_voice ?? null);
        setNotice(t('capabilityDefaults.applied'));
      } catch (e) {
        setError(`${t('capabilityDefaults.failed')}: ${String(e)}`);
      } finally {
        setSaving(null);
      }
    },
    [defaults, t],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('capabilityDefaults.title')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {t('capabilityDefaults.hint')}
        </p>

        {error && (
          <Alert variant="destructive">
            <p className="text-sm">{error}</p>
          </Alert>
        )}
        {notice && !error && (
          <p className="text-sm text-muted-foreground">{notice}</p>
        )}

        {/* ⚠️ **当前默认值此刻用不了** ⇒ ⇒ 必须说出来 ——
            「存得进去、用不了」若界面不吭声 ⇒ ⇒ 用户以为配好了 ⇒ ⇒
            真到用语音时才发现 503 ⇒ ⇒ 失败长得像成功。 */}
        {unserved.length > 0 && (
          <Alert variant="destructive">
            <p className="text-sm">{t('capabilityDefaults.unservedNow')}</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {unserved.map((u) => (
                <li key={u.capability}>
                  {t(`capabilityDefaults.${u.capability}`, u.capability)} · {u.modelId}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {notRegistered.length > 0 && (
          <Alert variant="destructive">
            <p className="text-sm">{t('capabilityDefaults.unusableNow')}</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {notRegistered.map((u) => (
                <li key={u.capability}>
                  {t(`capabilityDefaults.${u.capability}`, u.capability)} · {u.modelId}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {/* ⚠️⚠️ **第三族：「这一族引擎没编进这一版产物」** —— 单独一条，
            不许混进「还没注册」⇒ ⇒ 用户以为注册一下就好 ⇒ ⇒ 那是假的。
            每行下面带**大脑的原话**（逐字，不许自己编一句）。 */}
        {notBuilt.length > 0 && (
          <Alert variant="destructive">
            <p className="text-sm">{t('capabilityDefaults.engineNotBuiltNow')}</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {notBuilt.map((u) => (
                <li key={`${u.capability}:${u.modelId}`}>
                  {t(`capabilityDefaults.${u.capability}`, u.capability)} · {u.modelId}
                  {u.reason ? (
                    <div className="text-muted-foreground break-all">{u.reason}</div>
                  ) : null}
                </li>
              ))}
            </ul>
          </Alert>
        )}

        {isLoading ? (
          <Loading text={t('common.loading')} />
        ) : capabilities.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('capabilityDefaults.empty')}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {capabilities.map((cap) => {
              // ⚠️ **端脑不读这一档 ⇒ ⇒ 不给下拉**（选了没人用）⇒ ⇒
              // **对话档（`llm`）除外** —— 它的全局默认走**路由面**
              // （`default_model`）⇒ ⇒ 端脑那份名单里本来就没有它。
              if (cap !== CHAT_CAPABILITY && !tiers.includes(cap)) return null;
              const value = defaults[cap] ?? '';
              const list = candidates[cap] ?? [];
              // ⚠️ **当前值不在候选里也要显示出来** —— 那个模型可能已经被
              // 删了，也可能是本地权重 ⇒ ⇒ 抹掉它 = 静默改掉用户设置。
              const known = list.some((c) => c.id === value);
              return (
                <label key={cap} className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{labelOf(cap)}</span>
                  <select
                    className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                    value={value}
                    disabled={saving === cap}
                    onChange={(e) => void apply(cap, e.target.value)}
                  >
                    <option value="">{t('capabilityDefaults.unset')}</option>
                    {list.map((c) => (
                      <option key={c.id} value={c.id} disabled={!c.usableNow}>
                        {c.label}
                        {/* ⚠️ **不可用的候选要自己说出来** —— 只把它标成
                            disabled，用户只会以为「这个模型没了」⇒ ⇒ 补一句
                            原因（端脑不服务这一档 ⇒ ⇒ 选了也调不通）。 */}
                        {!c.usableNow
                          ? ` — ${t('capabilityDefaults.optionUnserved')}`
                          : ''}
                      </option>
                    ))}
                    {value && !known && <option value={value}>{value}</option>}
                  </select>
                </label>
              );
            })}
          </div>
        )}

        {/* ⚠️ **端脑不读的那几档 ⇒ ⇒ 说出来**（不是悄悄藏掉）—— 用户会找
            「向量模型去哪了」⇒ ⇒ 一句话点清「这几类暂时没得选」⇒ ⇒ 与移动端
            同一句口径（两端不许各写一句）。 */}
        {!isLoading && notRead.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {t('capabilityDefaults.tiersNotRead', {
              tiers: notRead.map((cap) => labelOf(cap)).join(' / '),
            })}
          </p>
        )}

        {/* ⚠️ **TTS 音色行**（2026-11-21 音色刀）—— 跟着 tts 档的当前
            模型走：有内置清单 ⇒ 下拉；没有 ⇒ 一句状态话（不画空下拉）。
            用户原话「每个 tts 模型都有内置的音色……无法被选择」。 */}
        {!isLoading && (defaults['tts'] ?? '') !== '' && (
          (voices[defaults['tts']] ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t('capabilityDefaults.voiceNoList', { model: defaults['tts'] })}
            </p>
          ) : (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">
                {t('capabilityDefaults.voice', '音色')}
              </span>
              <select
                className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                value={ttsVoice ?? ''}
                disabled={saving === 'tts_voice'}
                onChange={(e) => void applyVoice(e.target.value)}
              >
                <option value="">{t('capabilityDefaults.voiceUnset')}</option>
                {(voices[defaults['tts']] ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
                {/* ⚠️ 现音色不在清单里也显示（换模型后）——抹掉它＝静默改设置。 */}
                {ttsVoice &&
                  !(voices[defaults['tts']] ?? []).includes(ttsVoice) && (
                    <option value={ttsVoice}>{ttsVoice}</option>
                  )}
              </select>
              {ttsVoice &&
                !(voices[defaults['tts']] ?? []).includes(ttsVoice) && (
                  <span className="text-xs text-destructive">
                    {t('capabilityDefaults.voiceNotInList', {
                      voice: ttsVoice,
                      model: defaults['tts'],
                    })}
                  </span>
                )}
            </label>
          )
        )}
      </CardContent>
    </Card>
  );
}

/**
 * 能力词的**兜底显示**（认得出的能力走 i18n 键）。
 *
 * ⚠️ **认不出的词原样显示**（不吞）—— 端脑加了新能力时，界面也要能看见
 * 它，而不是把它悄悄藏起来。
 */
const CAPABILITY_FALLBACK_LABELS: Record<string, string> = {
  llm: '文本模型',
  asr: '语音识别',
  tts: '语音合成',
  vad: '语音活动检测',
  rerank: '重排模型',
  embedding: '向量模型',
  vision: '视觉模型',
  forecast: '预测模型',
  image_gen: '图片生成',
  // ⚠️ **第 10 档**（2026-11-16）—— 视频生成有自己的桶了。
  video_gen: '视频生成',
};
