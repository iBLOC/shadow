import { useCallback, useEffect, useState } from 'react';
import { NativeSelect } from '../ui/native-select';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Loading } from '@/components/ui';
import {
  CHAT_CAPABILITY,
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  clearedCapabilityDefaults,
  consumedCapabilityTiers,
  isServedCapability,
  mergeCapabilityDefaultsForPush,
  neuronRegisteredByCapability,
  readCapabilityDefaultsSnapshot,
  unconsumedCapabilityTiers,
  unusableCapabilityDefaults,
  writeCapabilityDefaultsSnapshot,
  type CapabilityCandidateOption,
  type EngineResolvedInfo,
} from '@/lib/capabilityDefaults';
import { neuronBareId } from '@/lib/neuronModelId';
// ⚠️ **路由面 durable 副本**（2026-12-25 真机读数驱动）—— 路由面那份
// `default_model` 在脑仓是**内存态** ⇒ ⇒ 脑面一重启就归零 ⇒ ⇒ 必须有
// 副本 ＋ 开机重放（移动端同款：`brain_model_routing`）。
import { writeBrainModelRoutingSnapshot } from '@/lib/brainModelRouting';
import {
  localOnDiskIdsByCapability,
  encephalonClient,
  type ModelProvider,
} from '@/lib/encephalonClient';

/**
 * 「**按能力分档**的默认模型」卡 —— 每一类能力各有一个默认模型。
 *
 * ## 为什么要有这张卡
 *
 * ⚠️ 以前「默认模型」只有**一个**槽（文本）⇒ ⇒ 「语音识别用哪个模型」
 * 「语音合成用哪个模型」这件事**界面上没人管** ⇒ ⇒ 大脑只能拿「第一个
 * 注册的引擎」⇒ ⇒ 用户选的语音模型**根本没人用**（失败长得像成功）。
 *
 * 现在每一类能力各有一个默认模型（大脑的 `Capability` 词表是单一真源，
 * 客户端照它渲染、不自己造词）。
 *
 * ## 写路径
 *
 * ⚠️ **先大脑、后本地**：大脑收下了才写 durable 副本 ⇒ ⇒ 大脑拒了（那个
 * 模型 id 没注册）而本地已经记下 ⇒ ⇒ 界面显示「已应用」⇒ ⇒ **失败长得像
 * 成功**。
 *
 * ⚠️ 下发的是**整份**（大脑那一面是整份替换）⇒ ⇒ 基线必须是「本地副本 ∪
 * 大脑当前值」⇒ ⇒ 否则会把另一边已有的档位抹掉。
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
  // ⚠️ **大脑说的「哪几档按引擎 id 解析」＋「那些档此刻注册了哪些 id」**
  // ⇒ ⇒ 没有它，客户端只能拿目录面那套 id 去填 asr/tts ⇒ ⇒ 大脑永远解析
  // 不到 ⇒ ⇒ **存得进去、用不了**（失败长得像成功）。
  const [engineInfo, setEngineInfo] = useState<EngineResolvedInfo>({
    engineResolved: [],
    registered: {},
  });
  // ⚠️ **盘上有的本地模型**（2026-12-20 真机读数驱动）—— 「已注册面」是
  // **消费时**才填的（neuron 的懒注册）⇒ ⇒ 拿它当「能不能跑」的判据 ⇒ ⇒
  // **报假红条**（「向量模型 · wemm-embedding-2b」真机 2048 维能跑却被
  // 标成「还没注册」）⇒ ⇒ 红条必须与下拉候选**同源**（「已注册面 ∪ 盘上
  // 那批」）⇒ ⇒ 否则「下拉里有、下面却标它用不了」＝自相矛盾。
  const [localOnDisk, setLocalOnDisk] = useState<Record<string, string[]>>({});
  // ⚠️ **neuron 运行期注册表**（2026-12-20 真机读数驱动）—— 候选 id 必须取
  // **它**（大脑解析引擎时查的那张表）⇒ ⇒ 目录面 id 与注册表 id 不是一回事
  // （目录面 `Qwen/Qwen3-0.6B` vs 注册表 `qwen3-0.6b`）⇒ ⇒ 不取注册面
  // ⇒ ⇒ 选出来的 id 大脑**解析不到**（404 no engine registered）。
  const [neuronRegistered, setNeuronRegistered] = useState<
    Record<string, string[]>
  >({});
  // ⚠️ **llm 档的路由注册要用供应商明细**（id/base_url/模型归属）——
  // 分档卡的 llm 行选了云模型 ⇒ 顺手把它注册成远端引擎（见 apply）。
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  // ⚠️ **音色目录与当前音色**（2026-11-21 音色刀）—— 目录来自大脑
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
      // ⚠️⚠️ **读两处**（2026-11-20）—— 能力目录在**大脑**面、当前默认
      // 值在**大脑面**（用户裁决：「所有的默认模型都在大脑配置所有的种类」）
      // ⇒ ⇒ 混成一处读 ⇒ ⇒ 目录面那份**不带** `defaults` ⇒ ⇒ 界面读到
      // 空表（失败长得像成功）⇒ ⇒ 这里各读各的那一半。
      const [view, defaultsView, providers] = await Promise.all([
        encephalonClient.getCapabilityDefaults(),
        encephalonClient.getBrainModelDefaults(),
        encephalonClient.listProviders(),
      ]);
      const remote = defaultsView.defaults ?? {};
      setCapabilities(view.capabilities ?? []);
      setDefaults(remote);
      setProviders(providers);
      // ⚠️⚠️ **脑面非空 ⇒ 把脑面值写回本地副本**（2026-12-20 真机读数驱动，
      // **残留默认的根除点**）——
      // 存量副本里有一枚**残留默认**（`embedding:wemm-embedding-2b`，2048 维）
      // 而脑面早已是 `all-minilm-l6-v2`（384 维）⇒ ⇒ 副本**只在脑面全空时**
      // 才被重下发 ⇒ ⇒ 脑面一旦被清空，wemm 就会被灌回去 ⇒ ⇒ 记忆库维度
      // 再次对不上（潜伏复发路径）。
      // ⇒ ⇒ **脑面是权威** ⇒ ⇒ 脑面非空就把副本**对齐** ⇒ ⇒ 残留默认自动消失。
      // ⚠️ **脑面全空 ⇒ 不动副本** —— 那是「大脑重启后靠副本恢复」的救援路径
      // ⇒ ⇒ 这一格必须留着。
      if (Object.keys(remote).length > 0) {
        writeCapabilityDefaultsSnapshot(remote);
      }
      // ⚠️ **音色两半**（2026-11-21）—— 目录在脑面、当前值在大脑面。
      setVoices(view.voices ?? {});
      setTtsVoice(defaultsView.tts_voice ?? null);
      // ⚠️ **目录面只是「有哪些模型可以下载」** ⇒ ⇒ 按引擎 id 解析的那两档
      // ⇒ ⇒ 候选取**已注册面**（大脑真解析引擎用的那套 id）⇒ ⇒ 否则用户
      // 选一个大脑永远解析不到的 id ⇒ ⇒ 存得进去、用不了。
      const info: EngineResolvedInfo = {
        engineResolved: view.engine_resolved ?? [],
        registered: view.registered ?? {},
        // ⚠️ **大脑说服务哪几档**（2026-11-16）—— 「词表里有」与「大脑
        // 服务」是两句话 ⇒ ⇒ 视频那一档大脑整条链没有服务路径。
        served: view.served ?? [],
        // ⚠️ **大脑说「全局默认有人读」的那几档**（2026-11-22）—— 单一真源 ⇒ ⇒
        // 「没人读的那几档」不许给下拉（给了个没人用的下拉 ＝ 失败长得像成功）。
        globalDefaultConsumed: view.global_default_consumed,
      };
      setEngineInfo(info);
      // ⚠️ **chat→llm 的别名已撤**（2026-11-13 晚）：大脑**读面**做了词表
      // 归一（`normalize_word`）⇒ ⇒ 云模型到客户端时 `capabilities[0]`
      // 已经是 `llm` ⇒ ⇒ 这里按词直分组就够了。
      // 撤掉客户端补丁的意义：**两端不再各写一份归一**（移动端的 Dart
      // 孪生也就不会与桌面漂开）。
      // ⚠️ **盘上有的本地模型也要并进来**（2026-12-06 桌面端补齐 ⇒ ⇒ 与
      // 移动端 **逐字同源**）—— asr/tts 那两档的目录面本地条目被
      // 「大脑按 id 解析」挡在外面 ⇒ ⇒ 产品里「已注册面」是空的 ⇒ ⇒
      // 下载完的本地模型一格都进不去（`vits-zh-aishell3` 那一档）。
      // ⚠️ **读不到 ⇒ 只少候选，不许把整张卡拖死**（读不到 ≠ 没有）。
      let localOnDisk: Record<string, string[]> = {};
      try {
        localOnDisk = localOnDiskIdsByCapability(await encephalonClient.neuron.catalog());
      } catch {
        localOnDisk = {};
      }
      // ⚠️ **注册面**（neuron 运行期注册表）—— 候选 id 必须取它（2026-12-20）
      // ⇒ ⇒ 目录面 id 与注册表 id **不是一回事**（`Qwen/Qwen3-0.6B` vs
      // `qwen3-0.6b`）⇒ ⇒ 剥前缀也解决不了 ⇒ ⇒ 只能换源。
      // ⚠️ **读不到 ⇒ 只少候选，不许把整张卡拖死**（与 `localOnDisk` 同一处理：
      // 读不到 ≠ 没有）。
      let neuronRegistered: Record<string, string[]> = {};
      try {
        neuronRegistered = neuronRegisteredByCapability(
          await encephalonClient.neuron.models(),
        );
      } catch {
        neuronRegistered = {};
      }
      setNeuronRegistered(neuronRegistered);
      // ⚠️ **同一份数据要喂两处**（2026-12-20）—— 下拉候选（哪几枚能选）
      // 与红条判据（哪几档此刻用不了）**必须同源** ⇒ ⇒ 两处各算一份 ⇒ ⇒
      // 迟早漂 ⇒ ⇒ 漂了就是「下拉里有、下面却标它用不了」。
      setLocalOnDisk(localOnDisk);
      setCandidates(
        capabilityOptionsByCapability(
          capabilityCandidatesByCapability(providers),
          info,
          { localOnDisk, neuronRegistered },
        ),
      );

      // ⚠️ **大脑刚重启 ⇒ 它的运行态槽是空的** ⇒ ⇒ 而本机还留着 durable
      // 副本 ⇒ ⇒ 这时候把副本**再下发一遍**（与移动端「开机下发」同一
      // 套路）⇒ ⇒ 否则用户会发现「重启一次，设置全没了」。
      const snapshot = readCapabilityDefaultsSnapshot();
      if (Object.keys(remote).length === 0 && Object.keys(snapshot).length > 0) {
        try {
          // ⚠️ **先归一再下发**（2026-12-20 真机读数驱动）—— 别把坏形状灌回
          // 大脑 ⇒ ⇒ 只有第一段是引擎段才剥 ⇒ ⇒ 云 id（`mimo-v2.6-flash`）
          // 与组织前缀 id（`Qwen/Qwen3-0.6B`）**一个字都不动**。
          const normalized: Record<string, string> = {};
          for (const [k, v] of Object.entries(snapshot)) {
            normalized[k] = neuronBareId(v);
          }
          await encephalonClient.setCapabilityDefaults(normalized);
          setDefaults(normalized);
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

  // ⚠️ **哪些档的当前默认值此刻用不了** —— 大脑说「按引擎 id 解析」的
  // 那些档，其 id 必须已注册 ⇒ ⇒ 没注册就是「配了也跑不起来」。
  // ⚠️ 但 `image_gen` 那一档另有**云供应商模型表**那条腿（大脑 images
  // 门面按 id 先查云端）⇒ ⇒ 把目录面一并传进去，别把「能用」报成
  // 「用不了」（与移动端同一判据，见 `CATALOG_RESOLVED_TIERS`）。
  const unusable = unusableCapabilityDefaults(
    defaults,
    engineInfo,
    capabilityCandidatesByCapability(providers),
    // ⚠️ **「盘上有」那一批要放行**（2026-12-20）—— 与下拉候选同源。
    // ⚠️ **注册面也一起给**（2026-12-20）—— 判据与候选**同一把尺**
    // ⇒ ⇒ 候选口径改了它跟着走 ⇒ ⇒ 两处不会漂。
    { localOnDisk, neuronRegistered },
  );
  // ⚠️ **「用不了」有两种原因**（2026-11-16）—— 分开说，不许混成一句：
  // ① 大脑**不服务**这一档（词表里有、背后没有调用入口 ⇒ 视频那一档）；
  // ② 大脑服务这一档、但那个模型 id **还没注册**。
  // ⇒ ⇒ 混成一句 ⇒ 用户以为「注册一下引擎就好了」⇒ ⇒ 对视频那一档来说
  // 那是不可能的（大脑整条链没有视频生成端点）。
  const unserved = unusable.filter(
    (u) => !isServedCapability(u.capability, engineInfo),
  );
  const notRegistered = unusable.filter(
    (u) => isServedCapability(u.capability, engineInfo),
  );
  // ⚠️ **哪几档的全局默认大脑真的有人读**（大脑那份清单是**单一真源**）⇒ ⇒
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

  // ⚠️ **一键修复**（2026-12-20 真机读数驱动）—— 红条里剩下那一批是**真的**
  // 用不了（权重没下载 / 模型被删了 / 大脑整条链没服务这一档）⇒ ⇒ 只报一条
  // 红字 ＝ 把活留给用户 ⇒ ⇒ 给一个「重置成不指定」的一键出口（**换成可用
  // 项**由下拉承担 —— 那一格给的就是此刻能用的候选）。
  const repairUnusable = useCallback(async () => {
    // ⚠️ **点击那一刻重新问一遍**（不许拿渲染时的旧名单）⇒ ⇒ 判据与下拉
    // 同源 ⇒ ⇒ 清的就是「此刻真的用不了」那几档。
    const flagged = unusableCapabilityDefaults(
      defaults,
      engineInfo,
      capabilityCandidatesByCapability(providers),
      // ⚠️ **与下拉候选同一把尺**（含注册面）—— 一键修复清的就是「此刻真的
      // 用不了」那几档 ⇒ ⇒ 判据不许与下拉分叉。
      { localOnDisk, neuronRegistered },
    );
    const targets = Array.from(new Set(flagged.map((u) => u.capability)));
    if (targets.length === 0) return;
    setSaving('repair');
    setError(null);
    setNotice(null);
    // ⚠️ **基线＝本地副本 ∪ 大脑当前值**（大脑那一面是**整份替换** ⇒ ⇒ 只发
    // 要清的那几档 ⇒ ⇒ 会把别的档位抹掉）。
    const next = clearedCapabilityDefaults(
      readCapabilityDefaultsSnapshot(),
      defaults,
      targets,
    );
    try {
      // ⚠️ **先大脑、后本地**（同 apply 那条纪律）—— 大脑收下了才落本地。
      await encephalonClient.setCapabilityDefaults(next);
      const write = writeCapabilityDefaultsSnapshot(next);
      setDefaults(next);
      setNotice(
        write.ok
          ? t('capabilityDefaults.repaired', { count: targets.length })
          : t('capabilityDefaults.appliedButNotCached') +
              (write.error ? ' (' + write.error + ')' : ''),
      );
    } catch (e) {
      // ⚠️ 说真话：把大脑的原话带出来。
      setError(`${t('capabilityDefaults.failed')}: ${String(e)}`);
    } finally {
      setSaving(null);
    }
  }, [defaults, engineInfo, providers, localOnDisk, neuronRegistered, t]);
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
        // ⚠️ **先大脑** —— 大脑收下了才落本地。
        await encephalonClient.setCapabilityDefaults(next);
        // ⚠️⚠️ **llm 档的路由真消费面是 `lobes/models`**（capability-defaults
        // 的 llm 分档不进会话路由 —— 真机读数：钉了也路由不变）⇒ ⇒ 选了
        // 云模型就把它**注册成远端引擎＋设全局默认**（key 不出大脑，大脑按
        // 供应商 id 自己解析）；清空 ⇒ `default_model: null`（回落本地）；
        // 内置权重模型（builtin-neuron，无独立供应商端点）⇒ 不动路由 ——
        // 它的引擎要等权重下载后才注册，这里不替它做主。
        //
        // ⚠️⚠️ **这一格失败必须说真话**（2026-12-25 真机读数驱动）——
        // 以前「找不到 owner ⇒ 这一步**静默跳过**」⇒ ⇒ 界面照样显示「已
        // 应用」⇒ ⇒ 而**路由面一个字节都没写**⇒ ⇒ 会话取值回落第三档
        // `get_available_model()` ⇒ ⇒ 它把**目录面 id 原样**带出去
        // （`llm/Qwen/Qwen3-0.6B`）⇒ ⇒ neuron 注册面是裸名 `qwen3-0.6b`
        // ⇒ ⇒ `404 no_engine_for_model` ⇒ ⇒ 「配了 mimo 却发 Qwen」。
        // ⇒ ⇒ **静默跳过 = 失败长得像成功** ⇒ ⇒ 这一格要么真写上，要么
        // **把话说明白**（不许装成功）。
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
            await encephalonClient.setLobeModels({
              providers: [
                { id: owner.id, base_url: owner.api_base!, model: upstream },
              ],
              default_model: upstream,
            });
            // ⚠️⚠️ **durable 副本（2026-12-25 真机读数驱动）** ——
            // 路由面那份 `default_model` 在脑仓是**内存态**
            // （`set_global_default_model` 只写内存）⇒ ⇒ **脑面一重启就
            // 归零** ⇒ ⇒ 会话又回落 `get_available_model()` ⇒ ⇒ 又发出
            // `llm/Qwen/Qwen3-0.6B`。
            // ⇒ ⇒ **副本 ＋ 开机重放**（移动端 `brain_model_routing` ＋
            // `_applyModelRouting` 那三件套）才是「重启后还在」的那一半。
            const routingWrite = writeBrainModelRoutingSnapshot({
              defaultModel: upstream,
            });
            if (!routingWrite.ok) {
              // ⚠️ **说真话** —— 脑面已经写成功了 ⇒ ⇒ 抛错会把「已生效」
              // 说成「全失败」⇒ ⇒ 这里只**提醒**（界面会显示这一句）。
              setError(
                t('capabilityDefaults.routingNotCached') +
                  (routingWrite.error ? ` (${routingWrite.error})` : ''),
              );
            }
          } else if (!model) {
            await encephalonClient.setLobeModels({
              providers: [],
              default_model: null,
            });
            // ⚠️ **清空也要落副本** —— 否则副本里还留着上一枚 ⇒ ⇒ 重启后
            // 又被重放回来 ⇒ ⇒ 「清空了却复活」（失败长得像成功）。
            writeBrainModelRoutingSnapshot({ defaultModel: '' });
          } else {
            // ⚠️⚠️ **选了模型却找不到它的供应商 ⇒ ⇒ 必须说真话**
            // （2026-12-25 真机读数驱动）—— 这一格以前是**静默跳过**
            // ⇒ ⇒ 界面显示「已应用」⇒ ⇒ 而路由面**一个字节都没写**
            // ⇒ ⇒ 会话照样发 `llm/Qwen/Qwen3-0.6B`。
            // ⇒ ⇒ **本地权重模型**（builtin-neuron 那半）走这一格是正常的
            // ⇒ ⇒ 但那也要说清楚「这一枚走本地引擎，路由面不动」。
            setError(
              t('capabilityDefaults.routingOwnerMissing', {
                model,
              }),
            );
          }
        }
        // ⚠️ **本地副本存没存住，要说真话** —— 大脑那份已经是权威了 ⇒ ⇒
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
        // ⚠️ 说真话：把大脑的原话带出来（它会说清是「键不认识」还是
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
        const view = await encephalonClient.setBrainModelDefaults(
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
        {/* ⚠️ **一键修复**（2026-12-20）—— 判据说真话之后，红条里这一批
            是**真的**用不了 ⇒ ⇒ 只报一条红字 ＝ 把活留给用户 ⇒ ⇒ 给一个
            「重置成不指定」的一键出口（换成可用项由下拉承担）。 */}
        {unusable.length > 0 && (
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={saving === 'repair'}
              onClick={() => void repairUnusable()}
            >
              {t('capabilityDefaults.repairUnusable')}
            </Button>
          </div>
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
              // ⚠️ **大脑不读这一档 ⇒ ⇒ 不给下拉**（选了没人用）⇒ ⇒
              // **对话档（`llm`）除外** —— 它的全局默认走**路由面**
              // （`default_model`）⇒ ⇒ 大脑那份名单里本来就没有它。
              if (cap !== CHAT_CAPABILITY && !tiers.includes(cap)) return null;
              const value = defaults[cap] ?? '';
              const list = candidates[cap] ?? [];
              // ⚠️ **当前值不在候选里也要显示出来** —— 那个模型可能已经被
              // 删了，也可能是本地权重 ⇒ ⇒ 抹掉它 = 静默改掉用户设置。
              const known = list.some((c) => c.id === value);
              return (
                <label key={cap} className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{labelOf(cap)}</span>
                  <NativeSelect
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
                            原因（大脑不服务这一档 ⇒ ⇒ 选了也调不通）。 */}
                        {!c.usableNow
                          ? ` — ${t('capabilityDefaults.optionUnserved')}`
                          : ''}
                      </option>
                    ))}
                    {value && !known && <option value={value}>{value}</option>}
                  </NativeSelect>
                </label>
              );
            })}
          </div>
        )}

        {/* ⚠️ **大脑不读的那几档 ⇒ ⇒ 说出来**（不是悄悄藏掉）—— 用户会找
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
              <NativeSelect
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
              </NativeSelect>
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
 * ⚠️ **认不出的词原样显示**（不吞）—— 大脑加了新能力时，界面也要能看见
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
