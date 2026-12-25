import { useCallback, useEffect, useMemo, useState } from 'react';
import { NativeSelect } from '../ui/native-select';
import { useTranslation } from 'react-i18next';
import { Alert, Card, CardContent, CardHeader, CardTitle, Loading } from '@/components/ui';
import {
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  isVisionCapableOption,
  neuronRegisteredByCapability,
  tierHasGlobalDefaultReader,
} from '@/lib/capabilityDefaults';
import { neuronBareId } from '@/lib/neuronModelId';
// ⚠️⚠️ **路由面 durable 副本 ＋ 重放**（2026-12-25 真机读数驱动）—— 脑面
// 那份「全局默认模型」是**内存态** ⇒ ⇒ 脑面一重启就归零 ⇒ ⇒ 对话就又发
// `llm/Qwen/Qwen3-0.6B` ⇒ ⇒ 404 no_engine_for_model。
import { writeBrainModelRoutingSnapshot } from '@/lib/brainModelRouting';
import { findRoutingOwner } from '@/lib/brainModelRoutingReplay';
// ⚠️ **叶区显示名**（2026-11-22）—— 大脑给的是英文原名 ⇒ ⇒ 这里显示本地化名字。
import { lobeDisplayName, lobeRawName } from '@/lib/lobeLabels';
import {
  localOnDiskIdsByCapability,
  encephalonClient,
  type BrainModelDefaults,
  type CapabilityDefaultsView,
  type LobeModelSlotSpec,
  type LobeRoutingView,
  type ModelProvider,
} from '@/lib/encephalonClient';

/**
 * 桌面端这份逐叶区覆盖的 **durable 副本键**（仅供「大脑重启后重下发」用）。
 *
 * ⚠️ 大脑那张表是**内存态**（与全局分档默认同一模式）⇒ ⇒ 大脑进程重启
 * 一次就空了 ⇒ ⇒ 没有副本 = 「重启一次，叶区设置全丢」（失败长得像成功）。
 * 移动端把它存在自己的路由设置里、开机重放；桌面端用 localStorage 这一份。
 */
const LOBE_DEFAULTS_STORAGE_KEY = 'brain_lobe_capability_defaults';

function readLobeSnapshot(): Record<string, Record<string, string>> {
  try {
    const raw = globalThis.localStorage?.getItem(LOBE_DEFAULTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, Record<string, string>> = {};
    for (const [lobe, caps] of Object.entries(parsed as Record<string, unknown>)) {
      if (!caps || typeof caps !== 'object' || Array.isArray(caps)) continue;
      const one: Record<string, string> = {};
      for (const [cap, id] of Object.entries(caps as Record<string, unknown>)) {
        if (typeof id === 'string' && id.trim()) one[cap] = id.trim();
      }
      if (Object.keys(one).length > 0) out[lobe] = one;
    }
    return out;
  } catch {
    return {};
  }
}

/** 写 durable 副本 —— **存不住要说真话**（返回 false 时界面会提示）。 */
function writeLobeSnapshot(table: Record<string, Record<string, string>>): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.setItem(LOBE_DEFAULTS_STORAGE_KEY, JSON.stringify(table));
    return true;
  } catch {
    return false;
  }
}

/**
 * 「**每个叶区用什么模型**」矩阵 —— 叶区 × 模型类型，每格各选各的。
 *
 * ## 为什么要有这张卡
 *
 * 模型使用的**最小单位是叶区**：全局默认只说「没单独指定的叶区用哪个」，
 * 而「颞叶的语音识别换一个引擎」「枕叶出图换一个引擎」是**逐叶区**的事。
 * 能力页以前只有**全局**一维 ⇒ ⇒ 用户只能让所有叶区共用一个模型
 * ⇒ ⇒ 与「按大脑分区调度」这件事对不上。
 *
 * ## 两条写路径（各归各的面，别混）
 *
 * - **文本模型（llm）** ⇒ `POST /lobes/models` 的 `lobe_models`（三态：
 *   不在表里＝跟随全局；`null`＝强制本地；串＝该模型）。这一面还负责
 *   **把云模型注册成 neuron 的远端引擎** —— 所以它必须留在路由面。
 * - **语音识别 / 语音合成 / 图片生成** ⇒ `PUT /lobes/capability-defaults`
 *   的 `lobe_defaults`（大脑 voice / images 面带 `lobe` 时先查这一格）。
 *
 * ⚠️ **两张表都是「只装显式覆盖」** —— 从 `GET /lobes/routing` 读回当前
 * 覆盖表再合并写回。「跟随全局」**不进表**（把生效值回填会把「跟随全局」
 * 钉死：改全局默认时那些叶区不再跟着走）。
 *
 * ## 叶区列表与档行的真源（2026-11-21 这一刀）
 *
 * ⚠️ **叶区列表来自大脑的槽位表**（`GET /lobes/model-slots`），**不是**
 * 注册叶区清单 —— 海马体不是注册叶区（没有 native lobe 实现），它的
 * 「向量 / 重排」两档却全靠这张表被界面看见；按注册清单遍历 ⇒ 那张卡
 * **根本不渲染**（用户原话：「rerank embedding 模型等等都无法被选择」）。
 *
 * ⚠️ **每个叶区画哪几行 = 它自己声明的槽位**，不再拿全局 `engine_resolved`
 * 硬套每个叶区（那正是「前额叶底下冒语音识别」的根因，移动端 2026-11-19
 * 已修，桌面这一格漂移至今——两端同病，先后而已）。
 *
 * ## 候选取哪一面
 *
 * - 支持逐叶区覆盖的档（大脑 `per_lobe_capable`；旧版大脑没这字段 ⇒ 退回
 *   `engine_resolved` 旧口径）⇒ 候选走 `capabilityOptionsByCapability`
 *   （已注册面 ＋ 目录面云腿的并集，与 `CapabilityDefaultsCard` 同一套
 *   合成——2026-11-14「只给一半 ⇒ 用户少看到一半能用的模型」那一课的
 *   口径）。**video_gen** 的候选是目录面云 id（大脑 `videos.rs` 云腿真
 *   解析得到）。
 * - llm ⇒ 供应商目录里标 `llm` 的模型（与 `CapabilityDefaultsCard` 的
 *   组合层别名同一口径）。
 */
export function LobeModelMatrixCard({
  /** 父级 bump 这个数 ⇒ 整卡重拉（同页其它面改了数据源后要看得见）。
   *  0（缺省）＝只按挂载拉一次，行为不变。 */
  refreshSignal = 0,
}: {
  refreshSignal?: number;
}) {
  const { t } = useTranslation();
  const [lobes, setLobes] = useState<LobeModelSlotSpec[]>([]);
  const [routing, setRouting] = useState<LobeRoutingView | null>(null);
  const [capabilityView, setCapabilityView] = useState<CapabilityDefaultsView | null>(
    null,
  );
  // ⚠️ **大脑面那份默认模型配置**（2026-11-20）—— 默认模型的**唯一真源**
  // ⇒ ⇒ 与能力目录（脑面那一半）**分开存** ⇒ ⇒ 混在一处 ⇒ ⇒ 界面读到
  // 空表（失败长得像成功）。
  const [defaultsView, setDefaultsView] = useState<BrainModelDefaults | null>(null);
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  // ⚠️ **盘上有的本地模型**（按能力档分组）—— 与移动端同一把尺（2026-12-06
  // 桌面端补齐）⇒ ⇒ 叶区那一档的下拉与全局默认那张卡**看到同一批**。
  const [localOnDisk, setLocalOnDisk] = useState<Record<string, string[]>>({});
  // ⚠️ **neuron 运行期注册表**（2026-12-20 真机读数驱动）—— 候选 id 必须取
  // **它**（大脑解析引擎时查的那张表）⇒ ⇒ 目录面 id 与注册表 id 不是一回事
  // ⇒ ⇒ 不取注册面 ⇒ ⇒ 本地已注册的模型在这一张卡里看不见。
  const [neuronRegistered, setNeuronRegistered] = useState<
    Record<string, string[]>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // ⚠️⚠️ **读两处**（2026-11-20）—— 能力目录在**大脑**面、当前默认
      // 值在**大脑面**（用户裁决：「所有的默认模型都在大脑配置所有的种类」）
      // ⇒ ⇒ 混成一处读 ⇒ ⇒ 目录面那份**不带** `defaults` ⇒ ⇒ 界面读到
      // 空表（失败长得像成功）⇒ ⇒ 这里各读各的那一半。
      const [lobeList, routingView, caps, defaultsView, providerList] = await Promise.all([
        encephalonClient.getLobeModelSlots(),
        encephalonClient.getLobeRouting(),
        encephalonClient.getCapabilityDefaults(),
        encephalonClient.getBrainModelDefaults(),
        encephalonClient.listProviders(),
      ]);
      setLobes(lobeList);
      setRouting(routingView);
      setCapabilityView(caps);
      setDefaultsView(defaultsView);
      setProviders(providerList);
      // ⚠️ **盘上那批本地模型** —— 读不到 ⇒ 只少候选（不许把整张卡拖死）。
      try {
        setLocalOnDisk(localOnDiskIdsByCapability(await encephalonClient.neuron.catalog()));
      } catch {
        setLocalOnDisk({});
      }
      // ⚠️ **注册面**（neuron 运行期注册表）—— 读不到 ⇒ 只少候选（同一处理）。
      try {
        setNeuronRegistered(
          neuronRegisteredByCapability(await encephalonClient.neuron.models()),
        );
      } catch {
        setNeuronRegistered({});
      }
      setLoaded(true);

      // ⚠️ **逐叶区那张表来自大脑面**（默认模型的唯一真源）⇒ ⇒ 不是脑面
      // 那条 capability-defaults（那条已下线）。
      const remoteLobeTable = defaultsView.lobe_defaults ?? {};
      const snapshot = readLobeSnapshot();
      if (
        Object.keys(remoteLobeTable).length === 0 &&
        Object.keys(snapshot).length > 0
      ) {
        try {
          const view = await encephalonClient.setCapabilityDefaults(
            defaultsView.defaults ?? {},
            snapshot,
          );
          setDefaultsView(view);
        } catch (e) {
          // 重下发失败**要说真话**，但不挡住界面。
          setError(String(e));
        }
      } else if (Object.keys(remoteLobeTable).length > 0) {
        // 大脑那份是权威 ⇒ 顺手把副本对齐（别的客户端写的也镜像下来）。
        writeLobeSnapshot(remoteLobeTable);
      }
    } catch (e) {
      // ⚠️ **读不到 ≠ 没有**（三态）—— 错误已经进 `error` 那条 Alert；
      // 这时**不许**再把空态画出来（「读不到」与「没有」同屏是这一族
      // 最老的坑：㔖/㔛 两条都记过）。
      setLobes([]);
      setLoaded(false);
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

  /**
   * 支持逐叶区覆盖的档（大脑 `per_lobe_capable` 说了算）。
   *
   * ⚠️ **旧版大脑没这个字段 ⇒ 退回旧口径**（`engine_resolved`）—— 与移动端
   * `lobe_model_slots.dart` 逐字同规则；两端各造一份名单就是漂移的开始。
   */
  const perLobeCapable = useMemo(
    () =>
      capabilityView?.per_lobe_capable ??
      capabilityView?.engine_resolved ??
      [],
    [capabilityView],
  );

  /**
   * llm 的候选（本地权重 ＋ 云模型）。
   *
   * ⚠️ **不在这里做 `chat`→`llm` 别名**（2026-11-13 晚随 㔢 撤）：大脑**读面**
   * 已做词表归一（`api/providers.rs::normalize_word`）⇒ ⇒ 云模型到客户端时
   * 就是 `llm` ⇒ ⇒ 客户端按词直分组即可。以前在这一层合并一次 = **两端各写
   * 一份归一**（Dart 孪生没有那份 ⇒ ⇒ 桌面能选、手机选不了那样的漂）——
   * 与 `CapabilityDefaultsCard` 同一处决定。
   */
  const llmOptions = useMemo(
    () =>
      capabilityOptionsByCapability(
        capabilityCandidatesByCapability(providers),
        {
          engineResolved: [],
          registered: {},
        },
        // ⚠️ **同一份合成**（2026-12-20 真机读数驱动）—— 与
        // `CapabilityDefaultsCard` 那张卡**逐字同源** ⇒ ⇒ 补传「盘上那批」
        // ＋「**注册面**那批」⇒ ⇒ 本地**已注册**的模型在这一张卡里看得见
        // （以前这里只有脑面供应商目录那一半 ⇒ ⇒ 一个本地模型都看不见）。
        { localOnDisk, neuronRegistered },
      )['llm'] ?? [],
    [providers, localOnDisk, neuronRegistered],
  );

  /**
   * 非 llm 档的候选 —— 与 `CapabilityDefaultsCard` **同一套合成**
   * （已注册面 ∪ 目录面云腿；`video_gen` 的候选正是目录面那批云视频模型，
   * 只读注册面就永远是空下拉 ⇒ 「选不上」的另一半根因）。
   */
  const tierOptions = useMemo(
    () =>
      capabilityOptionsByCapability(
        capabilityCandidatesByCapability(providers),
        {
          engineResolved: capabilityView?.engine_resolved ?? [],
          registered: capabilityView?.registered ?? {},
          served: capabilityView?.served,
        },
        // ⚠️ **注册面也一起给**（2026-12-20）—— 候选 id 必须取注册表那张面
        // ⇒ ⇒ 与全局默认那张卡**同一把尺**。
        { localOnDisk, neuronRegistered },
      ),
    [providers, capabilityView, localOnDisk, neuronRegistered],
  );

  /** 某叶区某引擎档的**覆盖**（空串 = 跟随全局）。
   *
   *  ⚠️ 读的是**大脑面**那份 `lobe_defaults`（默认模型的唯一真源）——
   *  ⚠️ **不是**能力目录那份（能力目录是脑面那一半，不带默认值）。 */
  const overrideOf = (lobe: string, cap: string): string =>
    defaultsView?.lobe_defaults?.[lobe]?.[cap] ?? '';

  /** 全局分档默认（给「跟随全局」那一行显示当前值）。 */
  const globalDefaultOf = (cap: string): string =>
    defaultsView?.defaults?.[cap] ?? '';

  /** 某叶区 llm 的覆盖：`undefined` = 跟随全局；`null` = 强制本地。 */
  const lobeLlmOf = (lobe: string): string | null | undefined =>
    routing?.lobe_models?.[lobe];

  /**
   * 写**某个叶区某一档引擎**（asr / tts / image_gen）的覆盖。
   *
   * ⚠️ **先重读当前视图再合并** —— 这一面是整份替换，拿页面打开时那份
   * 当基线会把别处（另一台设备 / 移动端）刚写的叶区覆盖抹掉。
   */
  const applyEngineTier = useCallback(
    async (lobe: string, cap: string, modelId: string) => {
      setSaving(`${lobe}:${cap}`);
      setError(null);
      setNotice(null);
      try {
        const fresh = await encephalonClient.getBrainModelDefaults();
        const merged: Record<string, Record<string, string>> = {};
        for (const [name, caps] of Object.entries(fresh.lobe_defaults ?? {})) {
          merged[name] = { ...caps };
        }
        const one = merged[lobe] ?? {};
        if (modelId) {
          one[cap] = modelId;
        } else {
          delete one[cap];
        }
        if (Object.keys(one).length > 0) {
          merged[lobe] = one;
        } else {
          delete merged[lobe];
        }
        const view = await encephalonClient.setCapabilityDefaults(
          fresh.defaults ?? {},
          merged,
        );
        setDefaultsView(view);
        // ⚠️ **存不住要说真话** —— 大脑那份已经生效了（这是权威），但下次
        // 大脑重启时这一格会回到默认 ⇒ ⇒ 不许假装持久住了。
        const cached = writeLobeSnapshot(merged);
        setNotice(
          cached
            ? t('lobeModelMatrix.applied')
            : t('lobeModelMatrix.appliedButNotCached'),
        );
      } catch (e) {
        // ⚠️ 说真话：大脑的原话（键不认识 / 叶区不认识 / llm 不许进这张表）。
        setError(`${t('lobeModelMatrix.failed')}: ${String(e)}`);
      } finally {
        setSaving(null);
      }
    },
    [t],
  );

  /**
   * 写**全局默认**的对话模型（路由面 `default_model`）——
   *
   * ⚠️⚠️ **这一格以前在界面上不存在**（2026-12-25 真机读数驱动）——
   * 这一卡只画**逐叶区**的 llm 下拉（`applyLobeLlm`）⇒ ⇒ 「全局那一张」
   * （`CapabilityDefaultsCard` 的 llm 行）写的是**分档表**那一格 ⇒ ⇒ 而
   * 脑仓那份清单 `global_default_consumed` **不含 llm** ⇒ ⇒ **没人读**
   * ⇒ ⇒ 真正消费它的**路由面 `default_model`** 在这张卡上**不可改**
   * ⇒ ⇒ 用户配了 mimo、会话照样发 `llm/Qwen/Qwen3-0.6B` ⇒ ⇒ 404。
   *
   * ⚠️ **路由键是「上游模型 id」（`model_id`）** —— 注册成目录 id ⇒ ⇒ 上游
   // 回 `Model not exist`。
   *
   * ⚠️ **找不到 owner ⇒ ⇒ 说真话**（不许静默跳过 ⇒ 失败长得像成功）。
   */
  const applyGlobalLlm = useCallback(
    async (value: string) => {
      setSaving('global:llm');
      setError(null);
      setNotice(null);
      try {
        if (!value) {
          // ⚠️ **清空 ⇒ ⇒ 回落本地**（`default_model: null`）。
          await encephalonClient.setLobeModels({
            providers: [],
            default_model: null,
          });
          // ⚠️ **清空也要落副本** —— 否则副本里还留着上一枚 ⇒ ⇒ 重启后
          // 又被重放回来 ⇒ ⇒ 「清空了却复活」。
          writeBrainModelRoutingSnapshot({ defaultModel: '' });
          setRouting((prev) =>
            prev ? { ...prev, default_model: null } : prev,
          );
          setNotice(t('lobeModelMatrix.applied'));
          return;
        }
        const owner = findRoutingOwner(providers, value);
        if (!owner) {
          // ⚠️⚠️ **说真话** —— 这一格以前根本不存在 ⇒ ⇒ 用户以为配了
          // ⇒ ⇒ 而路由面一个字节都没写 ⇒ ⇒ 失败长得像成功。
          setError(
            t('capabilityDefaults.routingOwnerMissing', { model: value }),
          );
          return;
        }
        const upstream =
          owner.models?.find((m) => m.id === value)?.model_id?.trim() || value;
        const view = await encephalonClient.setLobeModels({
          providers: [
            { id: owner.id, base_url: owner.api_base!, model: upstream },
          ],
          default_model: upstream,
        });
        setRouting((prev) =>
          prev ? { ...prev, default_model: view.default_model } : prev,
        );
        // ⚠️ **durable 副本** —— 脑面重启后靠它恢复（见 brainModelRouting.ts）。
        const routingWrite = writeBrainModelRoutingSnapshot({
          defaultModel: upstream,
        });
        setNotice(
          routingWrite.ok
            ? t('lobeModelMatrix.applied')
            : t('capabilityDefaults.routingNotCached') +
                (routingWrite.error
                  ? ` (${routingWrite.error})`
                  : ''),
        );
      } catch (e) {
        // ⚠️ 说真话：大脑的原话（键不认识 / 装不下 / 门不开）。
        setError(`${t('lobeModelMatrix.failed')}: ${String(e)}`);
      } finally {
        setSaving(null);
      }
    },
    [providers, t],
  );

  /**
   * 写**某个叶区**的对话模型覆盖（`''` = 跟随全局、`'__local__'` = 强制本地）。
   *
   * ⚠️ 同样是「读当前覆盖表 → 合并 → 整份下发」。
   */
  const applyLobeLlm = useCallback(
    async (lobe: string, value: string) => {
      setSaving(`${lobe}:llm`);
      setError(null);
      setNotice(null);
      try {
        const fresh = await encephalonClient.getLobeRouting();
        const merged: Record<string, string | null> = {
          ...(fresh.lobe_models ?? {}),
        };
        if (value === '') {
          delete merged[lobe];
        } else if (value === '__local__') {
          merged[lobe] = null;
        } else {
          // ⚠️ **下发前归一**（2026-12-20 真机读数驱动）—— 只有第一段是引擎段
          // 才剥 ⇒ ⇒ 云 id（`mimo-v2.6-flash`）与组织前缀 id
          // （`Qwen/Qwen3-0.6B`）**一个字都不动**。
          merged[lobe] = neuronBareId(value);
        }
        // ⚠️ `providers: []` = 不注册新引擎；`default_model` 不给 = 不动全局。
        const view = await encephalonClient.setLobeModels({
          providers: [],
          lobe_models: merged,
        });
        setRouting((prev) =>
          prev ? { ...prev, lobe_models: view.overrides ?? merged } : prev,
        );
        if ((view.unknown ?? []).length > 0) {
          setError(
            t('lobeModelMatrix.unknownLobes', { lobes: view.unknown.join(', ') }),
          );
        } else {
          setNotice(t('lobeModelMatrix.applied'));
        }
      } catch (e) {
        setError(`${t('lobeModelMatrix.failed')}: ${String(e)}`);
      } finally {
        setSaving(null);
      }
    },
    [t],
  );

  const globalLlm = routing?.default_model ?? '';

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('lobeModelMatrix.title')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          {t('lobeModelMatrix.hint')}
        </p>

        {error && (
          <Alert variant="destructive">
            <p className="text-sm">{error}</p>
          </Alert>
        )}
        {notice && !error && (
          <p className="text-sm text-muted-foreground">{notice}</p>
        )}

        {isLoading ? (
          <Loading text={t('common.loading')} />
        ) : !loaded ? null : lobes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('lobeModelMatrix.empty')}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {/* ⚠️⚠️ **全局默认对话模型**（2026-12-25 真机读数驱动）—— 这一格
                以前**不存在** ⇒ ⇒ 界面上无处可配 ⇒ ⇒ 而真正消费它的
                **路由面 `default_model`** 在脑仓是**内存态**（脑面一重启就
                归零）⇒ ⇒ 对话就又发 `llm/Qwen/Qwen3-0.6B` ⇒ ⇒ 404。
                ⇒ ⇒ **这一格是「全局那一张」的真落点**（能力档卡那一行写
                的分档表 `defaults.llm` 脑仓**没有人读**）。 */}
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">
                {t('lobeModelMatrix.globalLlm', '全局默认对话模型')}
              </span>
              <NativeSelect
                className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                value={globalLlm}
                disabled={saving === 'global:llm'}
                onChange={(e) => void applyGlobalLlm(e.target.value)}
              >
                <option value="">{t('lobeModelMatrix.followGlobalLocal')}</option>
                {llmOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            {lobes.map((lobe) => {
              // ⚠️ **行 = 这一叶区自己声明的槽位**（大脑槽位表）—— 不再
              // 拿全局名单硬套每个叶区；llm 走路由面、其余档走分档面。
              const llmSlot = lobe.slots.find((s) => s.type === 'llm');
              const tierSlots = lobe.slots.filter((s) => s.type !== 'llm');
              // ⚠️ **这一叶区的对话模型要能看图 ⇒ ⇒ 下拉只列能看图的那一类**
              // （大脑槽位表说它的 `input` 里带 `image`）—— 用户原话：
              // 「llm 不能兼容成 vlm」⇒ ⇒ 给一个纯文本模型当选项
              // ＝ 给一个**必然失败**的选项（失败长得像成功）。
              //
              // ⚠️ **「能看图」判的是输入模态／形态**（不是能力档）——
              // 官方文档里逐字写着全模态的那一族（MiMo v2.6 …）能力档**全是**
              // `llm` ⇒ ⇒ 只看能力档 ⇒ ⇒ 枕叶那一档**永远看不见**它们
              // （2026-11-23）。
              const llmNeedsVision = (llmSlot?.input ?? []).includes('image');
              const llmOptionsForLobe = llmNeedsVision
                ? llmOptions.filter((o) => isVisionCapableOption(o))
                : llmOptions;
              return (
              <section key={lobe.name} className="rounded-md border border-input p-3">
                <h4 className="text-sm font-medium">{lobeDisplayName(t, lobe.name)}</h4>
                {/* ⚠️ **机器原名也留着**（2026-11-22）—— 与设置页同一规则
                    （译名做标题、真名做副行）⇒ ⇒ 两端说法一致。 */}
                {lobeRawName(t, lobe.name) && (
                  <p className="font-mono text-xs text-muted-foreground">
                    {lobeRawName(t, lobe.name)}
                  </p>
                )}
                {lobe.description && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    {lobe.description}
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {llmSlot && (
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="font-medium">
                      {t('capabilityDefaults.llm', '文本模型')}
                    </span>
                    <NativeSelect
                      className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                      value={
                        lobeLlmOf(lobe.name) === undefined
                          ? ''
                          : lobeLlmOf(lobe.name) === null
                            ? '__local__'
                            : (lobeLlmOf(lobe.name) as string)
                      }
                      disabled={saving === `${lobe.name}:llm`}
                      onChange={(e) => void applyLobeLlm(lobe.name, e.target.value)}
                    >
                      <option value="">
                        {globalLlm
                          ? t('lobeModelMatrix.followGlobalWith', { model: globalLlm })
                          : t('lobeModelMatrix.followGlobalLocal')}
                      </option>
                      <option value="__local__">{t('lobeModelMatrix.forceLocal')}</option>
                      {llmOptionsForLobe.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                  )}

                  {tierSlots.map((slot) => {
                    const cap = slot.type;
                    // ⚠️ **给不给下拉由大脑说了算**（`per_lobe_capable`）；
                    // 没有候选也不画空下拉（「选了没人用」＝失败长得像成功），
                    // 只给一句状态说明。
                    const droppable = perLobeCapable.includes(cap);
                    const options = tierOptions[cap] ?? [];
                    // ⚠️ **「这一格空着 ⇒ 用全局那一枚」**（2026-11-23 产品刀）——
                    // 大脑在**槽位表**里**逐格**声明（`global_default`）⇒ ⇒ 那是
                    // 「这一格空着会怎样」的**权威**（客户端不许自己猜）。
                    const slotUsesGlobalDefault = slot.global_default === true;
                    // ⚠️ **这一档的全局默认大脑有没有人读**（`global_default_consumed`
                    // —— 大脑那份清单是**单一真源**）⇒ ⇒ 用来**核**上面那句声明：
                    // 槽位说「空着用全局」、清单说「没人读」⇒ ⇒ 两边对不上 ⇒ ⇒
                    // 界面**不许**装懂（那正是「失败长得像成功」）。
                    const globalIsRead = tierHasGlobalDefaultReader(
                      cap,
                      capabilityView?.global_default_consumed,
                      capabilityView?.engine_resolved,
                      capabilityView?.capabilities,
                    );
                    if (!droppable) {
                      return (
                        <p key={cap} className="text-xs text-muted-foreground">
                          {t('lobeModelMatrix.tierNotPerLobe', {
                            tier: t(`capabilityDefaults.${cap}`, cap),
                          })}
                        </p>
                      );
                    }
                    if (options.length === 0) {
                      return (
                        <p key={cap} className="text-xs text-muted-foreground">
                          {t('lobeModelMatrix.noRegisteredEngine', {
                            tier: t(`capabilityDefaults.${cap}`, cap),
                          })}
                        </p>
                      );
                    }
                    const override = overrideOf(lobe.name, cap);
                    const globalValue = globalDefaultOf(cap);
                    const known = options.some((o) => o.id === override);
                    return (
                      <label key={cap} className="flex flex-col gap-1 text-sm">
                        <span className="font-medium">
                          {t(`capabilityDefaults.${cap}`, cap)}
                        </span>
                        <NativeSelect
                          className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
                          value={override}
                          disabled={saving === `${lobe.name}:${cap}`}
                          onChange={(e) =>
                            void applyEngineTier(lobe.name, cap, e.target.value)
                          }
                        >
                          <option value="">
                            {slotUsesGlobalDefault
                              ? globalIsRead
                                ? globalValue
                                  ? t('lobeModelMatrix.slotUsesGlobalDefault', {
                                      model: globalValue,
                                    })
                                  : t('lobeModelMatrix.slotUsesGlobalButGlobalEmpty')
                                : t('lobeModelMatrix.slotGlobalNotRead')
                              : globalValue
                                ? t('lobeModelMatrix.followGlobalWith', {
                                    model: globalValue,
                                  })
                                : t('lobeModelMatrix.followGlobalLocal')}
                          </option>
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.label}
                            </option>
                          ))}
                          {/* ⚠️ 当前值不在候选里也显示（引擎可能已注销）——
                              抹掉它 = 静默改掉用户设置。 */}
                          {override && !known && (
                            <option value={override}>{override}</option>
                          )}
                        </NativeSelect>
                      </label>
                    );
                  })}
                </div>
              </section>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
