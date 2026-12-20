/**
 * 「按能力分档的默认模型」—— **纯逻辑**（无 React、无网络）。
 *
 * ## 为什么单独成文件
 *
 * ⚠️ 移动端有一份**同名**的 Dart 实现（`brain_model_source_provider.dart`
 * 里的 `capabilityCandidatesByCapability` / `mergeCapabilityDefaultsForPush`
 * ⇒ ⇒ 两边的算法必须**一模一样** ⇒ ⇒ 否则「界面显示的当前值」跟「实际
 * 生效的」会分叉 ⇒ ⇒ 失败长得像成功。
 * ⇒ ⇒ 改一边的时候，另一边要跟着改（这里每条规则都写成了可单测的形状）。
 *
 * ## 数据从哪来
 *
 * - **能力词表 ＋ 当前默认值** ⇒ ⇒ 大脑（`GET
 *   /api/encephalon/lobes/capability-defaults`）⇒ ⇒ 大脑是单一真源，
 *   客户端不自己造词。
 * - **候选模型** ⇒ ⇒ 大脑供应商目录里每条模型的 `capability` 标注 ⇒ ⇒
 *   与「这条模型是什么类型」是同一份数据 ⇒ ⇒ 界面不会自相矛盾。
 *
 * ## id 归一（2026-12-20 真机读数驱动）
 *
 * ⚠️ **neuron 的 id 只有一份归一实现**（[neuronBareId]）⇒ ⇒ 本文件里凡是要
 * 「把 id 变成大脑/neuron 认的那个形状」的地方，都走它 ⇒ ⇒ 不许各写一份。
 */

// ⚠️ **唯一那一份归一**（2026-12-20）—— 引擎段词表 + 「只有第一段是引擎段
// 才剥」的规则都住在那儿 ⇒ ⇒ 本文件只委托、不重写。
import { neuronBareId } from './neuronModelId';

/** 某一档能力下的一条候选模型。 */
export interface CapabilityModelCandidate {
  /**
   * **上游模型 id** —— 大脑按 id 选引擎（`asr_registry.runtime_for(id)`）
   * ⇒ ⇒ 这里必须存**大脑认的那个 id**，不是显示名。
   */
  id: string;

  /** 显示名（供应商名 · 模型名）—— 只给人看。 */
  label: string;

  /**
   * 这条候选来自**云供应商**（OpenAI 兼容的 HTTP 面）还是**内置 neuron
   * 目录**（本地权重，`provider_type === 'neuron'`）。
   *
   * ⚠️ 为什么分：asr/tts 档并目录面 id 时，**只有云供应商的 id 大脑真的
   * 解析得到**（先查云供应商模型表 ⇒ 代理云端）；内置目录的本地 id
   * （`whisper-base` 那套）要**注册**了才能用 ⇒ ⇒ 并进来就是「存得进去、
   * 用不了」（2026-11-09 实测根因——别让它回来）。
   */
  cloud: boolean;

  /**
   * **盘上真的有吗**（大脑那一条 `available`）—— **只对本地那一半**
   * 有意义（云模型不在本机跑 ⇒ 大脑那边恒 true）。
   *
   * ⚠️ **false ＝ 目录里有、还没下载** ⇒ ⇒ 选了也跑不起来（大脑按 id 去
   * 引擎注册表找 ⇒ 没下载就没注册 ⇒ `ModelNotRegistered`）⇒ ⇒ **不许进
   * 下拉**（2026-12-06 用户逐字：「生成图片的模型我没有下载 mossimage
   * 但是还是能选是为什么」）。
   *
   * ⚠️ **undefined ＝ 大脑没给这字段**（旧版大脑）⇒ ⇒ 照旧可选 —— 「判不了」
   * 不许被当成「没有」。
   */
  available?: boolean;

  /**
   * **模型形态**（llm / vlm / slm / vslm）—— 大脑算的那一列。
   *
   * ⚠️ 没有它 ＝ **大脑还没给**（旧版大脑）⇒ ⇒ 退回「模态 → 能力档」那一层。
   */
  modelClass?: string;

  /** **输入模态**（旧版大脑只有形态、没有模态时用这一层）。 */
  inputModalities: string[];
}

/**
 * 大脑供应商目录里的一条模型（**只取我们要的那几个字段**）。
 *
 * ⚠️ 两种形状都读：synapse 目录那份是**单个** `capability`（字符串），
 * 大脑自己那份是 `capabilities` **数组** ⇒ ⇒ 只认一种 ⇒ ⇒ 另一半会
 * **静默丢成 null** ⇒ ⇒ 界面上分不出「这条是聊天模型还是语音模型」。
 */
export interface CatalogModelEntry {
  id?: string;
  model_id?: string;
  name?: string;
  /**
   * **盘上真的有吗**（大脑那一列）—— 内置 neuron 目录的条目才有意义。
   *
   * ⚠️ 没这个字段 ＝ **不知道** ⇒ ⇒ 按「可用」处理（「判不了」不许当成
   * 「没有」）。
   */
  available?: boolean;
  display_name?: string;
  capability?: string;
  capabilities?: string[];
  /**
   * **输入模态**（`text` / `image` / `audio` / `video` / `pdf`）——
   * 大脑读面算出来的（上游 → 出厂清单 → 兜底 `text`）。
   *
   * ⚠️ **「能不能看图」判的是它**（不是能力档）—— 官方文档里逐字写着全模态
   * 的那一族（MiMo v2.6 …）能力档**全**是 `llm` ⇒ ⇒ 只看能力档 ⇒ ⇒ 它们
   * 全被当纯文本模型（用户原话）。
   */
  input_modalities?: string[];
  /**
   * **模型形态**（llm / vlm / slm / vslm）—— **大脑算的**（单一真源在
   * synapse 的 `providers::model_class` ⇒ ⇒ 由输入模态推出来）。
   *
   * ⚠️ 客户端**不许**自己再推一遍（推两遍 ⇒ ⇒ 两份真相 ⇒ ⇒ 必漂）。
   */
  model_class?: string;
}

/** 大脑供应商目录里的一家。 */
export interface CatalogProviderEntry {
  name?: string;
  /** `openai` / `openai_compatible` / `neuron`（内置目录）……—— 分「云/本地」用。 */
  provider_type?: string;
  models?: CatalogModelEntry[];
}

/** 取一条模型的**第一个**能力词（两种形状都读；没有 ⇒ null）。 */
export function firstCapabilityOf(model: CatalogModelEntry): string | null {
  const single = model.capability;
  if (typeof single === 'string' && single.trim()) {
    return single.trim().toLowerCase();
  }
  const caps = model.capabilities;
  if (Array.isArray(caps)) {
    for (const c of caps) {
      if (typeof c === 'string' && c.trim()) return c.trim().toLowerCase();
    }
  }
  return null;
}

/** 模型 id（两种字段名都读）。 */
export function modelIdOf(model: CatalogModelEntry): string {
  return (model.id ?? model.model_id ?? '').trim();
}

/**
 * 把供应商目录里的模型**按能力分组**。
 *
 * ⚠️ **没有能力标注的模型不进任何一档**（不猜）—— 一个看不懂的词下面挂
 * 一堆模型，比没有这一行更糟。
 * ⚠️ **空 id 不进候选** —— 大脑按 id 选引擎 ⇒ ⇒ 空 id 必失败 ⇒ ⇒ 界面
 * 不能给用户一个「选了必失败」的选项。
 * ⚠️ **同一个 id 在两个供应商下 ⇒ 只留一条**。
 */
export function capabilityCandidatesByCapability(
  providers: CatalogProviderEntry[],
): Record<string, CapabilityModelCandidate[]> {
  const out: Record<string, CapabilityModelCandidate[]> = {};
  for (const p of providers ?? []) {
    // ⚠️ 内置 neuron 目录（`provider_type === 'neuron'`）的 id 是**本地
    // 权重**（要注册了才能用），云供应商的 id 大脑能按 id 代理 ⇒ 分开记。
    const cloud = (p.provider_type ?? '').trim().toLowerCase() !== 'neuron';
    for (const m of p.models ?? []) {
      const cap = firstCapabilityOf(m);
      if (!cap) continue;
      const rawId = modelIdOf(m);
      if (!rawId) continue;
      // ⚠️ **只有内置 neuron 目录那半过归一**（2026-12-20 真机读数驱动）——
      // 云供应商的 id 是**上游自己的**（`mimo-v2.6-flash`）⇒ ⇒ **原样**
      // ⇒ ⇒ 剥了就是把它指向另一枚模型（失败长得像成功）。
      // ⇒ ⇒ 内置目录那半的 id 形如 `llm/Qwen/Qwen3-0.6B` ⇒ ⇒ 按引擎段词表
      // 剥（脑面现在给的是**裸 id** ⇒ ⇒ 幂等；将来给带前缀也能对上）。
      const id = cloud ? rawId : neuronBareId(rawId);
      const list = out[cap] ?? (out[cap] = []);
      if (list.some((c) => c.id === id)) continue;
      const modelName = (m.name ?? m.display_name ?? '').trim() || id;
      const providerName = (p.name ?? '').trim();
      list.push({
        id,
        label: providerName ? `${providerName} · ${modelName}` : modelName,
        cloud,
        // ⚠️ **盘上真的有吗** —— 内置目录那一条带的是 neuron's
        // `available`（大脑从 `catalog_models_from_state` 原样搬的）
        // ⇒ ⇒ 不带上它 ⇒ ⇒ 没下载的权重照样进下拉（2026-12-06 那一刀）。
        available: typeof m.available === 'boolean' ? m.available : undefined,
        // ⚠️ **形态与模态都带上**（2026-11-23）—— 「能不能看图」判的是
        // **这一枚模型** ⇒ ⇒ 少了这份 ⇒ ⇒ 枕叶那一档**看不见**全模态那一族。
        modelClass:
          typeof m.model_class === 'string' && m.model_class.trim()
            ? m.model_class.trim().toLowerCase()
            : undefined,
        inputModalities: (m.input_modalities ?? [])
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().toLowerCase()),
      });
    }
  }
  return out;
}

/**
 * 构造「要下发给大脑的那一份」分档默认。
 *
 * ⚠️ 大脑那一面是**整份替换** ⇒ ⇒ 基线必须是「本地副本 ∪ 大脑当前值」
 * ⇒ ⇒ 只拿一份去发 ⇒ ⇒ 会把**另一边**已有的档位抹掉。
 *
 * ⚠️ 改的那一档：空值 ⇒ ⇒ **删掉这一档**（不是「配成空串」—— 空串在大脑
 * 那边会被 400 拒掉）。
 */
export function mergeCapabilityDefaultsForPush(
  local: Record<string, string>,
  remote: Record<string, string>,
  capability: string,
  model: string | null | undefined,
): Record<string, string> {
  const next: Record<string, string> = { ...(local ?? {}), ...(remote ?? {}) };
  // ⚠️ **下发前归一**（2026-12-20 真机读数驱动）—— 写进大脑的那个值
  // **必须先过唯一那一份归一** ⇒ ⇒ 只有第一段是引擎段才剥 ⇒ ⇒
  // 云 id（`mimo-v2.6-flash`）与带组织前缀的本地 id（`Qwen/Qwen3-0.6B`）
  // **一个字都不动** ⇒ ⇒ 不把坏形状灌回大脑。
  const id = neuronBareId((model ?? '').trim());
  if (!id) {
    delete next[capability];
  } else {
    next[capability] = id;
  }
  return next;
}
/**
 * **一键修复**：把「此刻用不了」的那几档**重置成「不指定」**。
 *
 * ⚠️ **为什么要有这一格**（2026-12-20 真机读数驱动）：判据说真话之后，
 * 剩下的那一批是**真的用不了**（权重没下载 / 模型被删了 / 大脑整条链没
 * 服务这一档）⇒ ⇒ 只报一条红字 ＝ 把活留给用户 ⇒ ⇒ 用户要么逐档手选、
 * 要么一直看着那条红条 ⇒ ⇒ 这一格给一个**一键出口**。
 *
 * ⚠️ **删掉那一档**（不是「配成空串」—— 空串在大脑那边会被 400 拒掉）
 * ⇒ ⇒ 与 [mergeCapabilityDefaultsForPush] 同一语义。
 *
 * ⚠️ **基线仍是「本地副本 ∪ 大脑当前值」** —— 大脑那一面是**整份替换**
 * ⇒ ⇒ 只发「要清的那几档」⇒ ⇒ 会把别的档位抹掉。
 *
 * ⚠️ 与移动端 `clearedCapabilityDefaults` **逐字同源**。
 */
export function clearedCapabilityDefaults(
  local: Record<string, string>,
  remote: Record<string, string>,
  capabilities: readonly string[],
): Record<string, string> {
  const next: Record<string, string> = { ...(local ?? {}), ...(remote ?? {}) };
  for (const cap of capabilities ?? []) {
    const key = (cap ?? '').trim();
    if (!key) continue;
    delete next[key];
  }
  return next;
}

/* ────────────────────────────────────────────────────────────────────────────
 * 「**此刻能不能用**」—— 目录面 ≠ 已注册面（2026-11-09 实测的根因）
 *
 * ⚠️⚠️ **这是两套不同的 id 命名空间**：
 * · 客户端候选来自**目录面**（`GET /models/providers` ⇒ neuron's
 *   `catalog_models_from_state`）⇒ ⇒ asr 的 id 形如 `whisper-base` /
 *   `whisper-tiny` / `sensevoice-small`，tts 形如 `voxcpm2` /
 *   `voxcpm-0.5b`；
 * · 大脑**真的解析引擎**时用的是**已注册面**（`asr_registry.runtime_for(id)`
 *   ⇒ ⇒ 精确匹配 `RegisteredAsr.model_id`）⇒ ⇒ id 来自部署的注册动作
 *   （env 开关 / `config.registrations` / 运行期注册）⇒ ⇒ 形如
 *   `whisper-model` / `sensevoice-small` / `voxcpm-model` / `voxcpm2`。
 *
 * ⇒ ⇒ 两套**只有 `sensevoice-small` 与 `voxcpm2` 恰好同名** ⇒ ⇒ 用户从
 * 目录面挑一个 `whisper-base` ⇒ ⇒ 大脑按那个 id **永远解析不到** ⇒ ⇒
 * **存得进去、用不了**（失败长得像成功）。
 *
 * ⇒ ⇒ 所以：**哪几档按引擎 id 解析**（大脑说了算：`engine_resolved`）、
 * **那些档此刻注册了哪些 id**（大脑说了算：`registered`）—— 客户端照它
 * 渲染，**不许**拿目录面冒充「此刻能用」。
 * ──────────────────────────────────────────────────────────────────────────── */

/** 大脑说的「哪几档按引擎 id 解析」＋「那些档此刻注册了哪些 id」。 */
export interface EngineResolvedInfo {
  /**
   * **按引擎 id 解析**的能力词（如 `asr` / `tts`）—— 大脑说了算。
   *
   * ⚠️ **不在这个表里的档 ⇒ 不按引擎 id 解析**（走供应商路由）⇒ ⇒ 那一档
   * 的候选仍然是目录面那套 id（那是它该用的命名空间）。
   */
  engineResolved: string[];

  /**
   * 那些档**此刻已注册**的引擎 id（能力词 → id 列表）。
   *
   * ⚠️ **空列表 = 这台大脑此刻没有已注册的引擎**（不是「没有这个能力」）。
   */
  registered: Record<string, string[]>;

  /**
   * **大脑此刻服务的那几档**（能力词）—— 大脑说了算（`served`）。
   *
   * ⚠️ 「词表里有」与「大脑服务」是**两句话**：大脑明说**不服务**的档
   * （比如 `vad`）客户端要能说清「这一档现在调不了」⇒ ⇒ 否则给用户一个
   * 必然失败的选项（**存得进去、用不了**）。
   *
   * ⚠️⚠️ **`video_gen` 现在是大脑服务的那一档**（2026-11-17，大脑自己有
   * 视频门面）⇒ ⇒ 新版大脑的 `served` 里有它 ⇒ ⇒ 客户端据此放行。
   *
   * ⚠️ **空/缺失 ＝ 旧版大脑没这个字段** ⇒ ⇒ 退回产品事实
   * （[TELEENCEPHALON_UNSERVED_TIERS]），**不许**当成「全都服务」。
   */
  served?: string[];

  /**
   * 「**全局默认有人读**」的那几档（大脑 `global_default_consumed`）—— 大脑说了算。
   *
   * ⚠️ **旧版大脑没这个字段** ⇒ ⇒ 缺席（客户端退回旧口径：`engineResolved`）。
   */
  globalDefaultConsumed?: string[];
}

/** 下拉框里的一条可选项。 */
export interface CapabilityCandidateOption {
  /** 大脑认的那个 id。 */
  id: string;

  /** 显示名。 */
  label: string;

  /**
   * **此刻这台大脑能不能真的用它**。
   *
   * ⚠️ 对**按引擎 id 解析**的档 ⇒ ⇒ 恒为 `true`（能列出来的都已注册）
   * ⇒ ⇒ 对**不按引擎 id 解析**的档 ⇒ ⇒ 恒为 `true`（那一档的可用性不由
   * 注册表决定 ⇒ ⇒ 不许在这里说「不可用」—— 那是另一套说法）。
   *
   * ⚠️ **除非大脑不服务这一档**（2026-11-16）—— 「词表里有」与「大脑
   * 服务」是两句话 ⇒ ⇒ 大脑明说不服务的档 ⇒ ⇒ 那一档的候选一律
   * `false`（不许给用户一个必然失败的选项）。
   */
  usableNow: boolean;

  /**
   * **模型形态**（llm / vlm / slm / vslm）—— 大脑算的那一列。
   *
   * ⚠️ 「能不能看图」的权威（见 [isVisionCapableOption]）—— 没有它
   * （旧版大脑）⇒ ⇒ 退回模态 / 能力档那一层。
   */
  modelClass?: string;

  /** **输入模态** —— 形态那一列缺席时的第二判据。 */
  inputModalities: string[];
}

/**
 * **按引擎 id 解析、但目录面的 id 大脑也解析得到**的那几档。
 *
 * ⚠️ 三档全收（2026-11-14，小米 MiMo 那刀后）—— 大脑的分流现在是「先查
 * **云供应商模型表** ⇒ 命中就代理云端；否则才进本地引擎注册表」：
 * · `image_gen`：`api/images.rs` 一直有云腿 ⇒ 目录面里标了 `image_gen` 的
 *   云模型 id 在那一档**真的能用**；
 * · `asr` / `tts`：`api/voice.rs` 2026-11-14 起补上了同一形状的云腿
 *   （`/audio/transcriptions` / `/audio/speech`，key 不出大脑）⇒ 供应商目录
 *   里标了这两档的云模型 id（小米 MiMo 的 `mimo-v2.5-tts` / `mimo-v2.5-asr`）
 *   同样**真的能用**。
 *
 * ⚠️ 历史教训仍然成立（2026-11-09 实测的根因）：**voice 只认本地注册表的
 * 年代**，目录面 id 收进来就是「存得进去、用不了」⇒ ⇒ 那一刀把 asr/tts
 * 挡在外面是对的；**云腿落地之后**，挡在外面就成了「用户少看到一半能用的
 * 模型」⇒ ⇒ 两刀是一对，缺谁都不行。
 *
 * ⚠️ 与移动端 `brain_model_source_provider.dart` 的 `catalogResolvedTiers`
 * **必须一模一样**（两端纯模块同源，改一边就改另一边）。
 */
/**
 * **大脑整条链没有服务路径的那几档**（产品事实，不随大脑版本变）。
 *
 * ⚠️ `video_gen`：**老**大脑没有视频门面（官方那套是**两步**：创建 ⇒
 * 查询，不是一次 POST）⇒ ⇒ 旧版大脑那一档的候选一律标「此刻用不了」。
 *
 * ⚠️⚠️ **新版大脑（2026-11-17 起）自己有门面**（大脑代理官方那两步）⇒ ⇒
 * 它的 `served` 里**有** `video_gen` ⇒ ⇒ **以大脑为准** ⇒ ⇒ 这一档
 * 自动放行。
 *
 * ⚠️ **只当兜底** —— 大脑若下发了 `served`（哪几档它真服务），以大脑
 * 为准（那是单一真源）⇒ ⇒ 大脑加门面，这一档自动放行（**不需要改这里**）。
 *
 * ⚠️ 与移动端 `brain_model_source_provider.dart` 的
 * `encephalonUnservedTiers` **必须一模一样**（两端纯模块同源）。
 */
export const TELEENCEPHALON_UNSERVED_TIERS: ReadonlySet<string> = new Set([
  'video_gen',
]);

/**
 * 大脑此刻服务这一档吗。
 *
 * ⚠️ 判据的顺序：**大脑说的为准**（`served`）→ ⇒ 没有才退回产品事实
 * （[TELEENCEPHALON_UNSERVED_TIERS]）⇒ ⇒ 旧版大脑不会让 `video_gen`
 * 变成「可用」，新版大脑会（它有门面了）⇒ ⇒ **两端不用各改一次**。
 */
export function isServedCapability(cap: string, info?: EngineResolvedInfo): boolean {
  const served = info?.served;
  if (Array.isArray(served) && served.length > 0) return served.includes(cap);
  return !TELEENCEPHALON_UNSERVED_TIERS.has(cap);
}

/* ────────────────────────────────────────────────────────────────────────────
 * 「**全局默认有人读**」—— 大脑那份清单（2026-11-23 桌面端补上这一格）
 *
 * ⚠️ **判据是大脑说的「全局默认有人读」那份清单**（`global_default_consumed`）
 * ⇒ ⇒ 大脑加一个读者，客户端自动跟着变（大脑那一份是**单一真源**）。
 *
 * ⚠️ **三档来源，逐级回退**（与移动端 `brain_model_source_provider.dart` 的
 * `_globalDefaultReaders` **逐字同源** —— 两端不许各造一份口径）：
 * - 大脑说了（哪怕是**空列表**）⇒ ⇒ **以它为准**（空列表＝「一档都没人读」）；
 * - 大脑**没说**（旧版大脑没这个字段）⇒ ⇒ 退回 `engine_resolved`；
 * - 连 `engine_resolved` 都是空 ⇒ ⇒ **不替它判**（全部候选档）。
 *
 * ⚠️ **为什么不能拿 `engine_resolved` 当唯一判据** —— 那一列说的是「这一档
 * 的默认模型**按引擎 id 到注册表**解析」⇒ ⇒ **视频生成与翻译都不按引擎 id
 * 解析**（视频走云供应商、翻译就是一枚对话模型）⇒ ⇒ 用那一列当代理 ⇒ ⇒
 * 视频与翻译**拿不到全局下拉**（用户原话：「全局视频模型 翻译模型 也需要
 * 支持配置」）⇒ ⇒ **存得进去、没人读**＝失败长得像成功。
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * 「全局默认有人读」那份清单 —— 三档来源，逐级回退。
 *
 * ⚠️ **大脑说了（哪怕是空列表）⇒ ⇒ 以它为准**。
 */
export function globalDefaultReaders(
  globalDefaultConsumed: string[] | undefined,
  engineResolved: string[] | undefined,
  capabilities: string[] | undefined,
): Set<string> {
  if (globalDefaultConsumed !== undefined && globalDefaultConsumed !== null) {
    return new Set(globalDefaultConsumed);
  }
  if ((engineResolved ?? []).length > 0) return new Set(engineResolved);
  return new Set(capabilities ?? []);
}

/**
 * 某一档的**全局默认**大脑真的有人读吗。
 *
 * ⚠️ **判据只有大脑那一份清单** —— 客户端不许自己造名单（名单漂移 ＝ 界面
 * 说「跟全局」而大脑压根不读 ⇒ ⇒ **失败长得像成功**）。
 */
export function tierHasGlobalDefaultReader(
  capability: string,
  globalDefaultConsumed: string[] | undefined,
  engineResolved: string[] | undefined,
  capabilities: string[] | undefined,
): boolean {
  return globalDefaultReaders(
    globalDefaultConsumed,
    engineResolved,
    capabilities,
  ).has(capability);
}

/**
 * 「**对话**」那一档的能力词 —— 与移动端 `chatCapability` **同一个拼法**。
 *
 * ⚠️ **它被排除在「分档默认」那两张表之外** —— 对话档的全局默认走**路由面**
 * （`default_model`）⇒ ⇒ 两个面各管各的（大脑那份名单里也**没有**它）。
 */
export const CHAT_CAPABILITY = 'llm';

/**
 * 分档默认里**大脑真的会读**的那几档（不含对话档）。
 *
 * ⚠️ 与移动端 `consumedCapabilityTiers` **逐字同源** —— 两端不许各造一份。
 *
 * ⚠️ **顺序跟大脑的词表走**（客户端不自己排序）。
 */
export function consumedCapabilityTiers(
  capabilities: string[] | undefined,
  globalDefaultConsumed: string[] | undefined,
  engineResolved: string[] | undefined,
): string[] {
  const consumed = globalDefaultReaders(
    globalDefaultConsumed,
    engineResolved,
    capabilities,
  );
  return (capabilities ?? []).filter(
    (cap) => cap !== CHAT_CAPABILITY && consumed.has(cap),
  );
}

/**
 * 分档默认里**大脑不读**的那几档（要拿去告诉用户「这几类暂时没得选」）。
 *
 * ⚠️ 与 [consumedCapabilityTiers] **互补**：词表 − 对话档 − 有读者的档。
 *
 * ⚠️ **大脑没说哪几档有读者**（新字段缺席 ＋ 旧字段也是空）⇒ ⇒ **空列表**
 * （**不许编一句「这几类没人读」**）。
 */
export function unconsumedCapabilityTiers(
  capabilities: string[] | undefined,
  globalDefaultConsumed: string[] | undefined,
  engineResolved: string[] | undefined,
): string[] {
  if (
    globalDefaultConsumed === undefined ||
    globalDefaultConsumed === null
  ) {
    if ((engineResolved ?? []).length === 0) return [];
  }
  const consumed = globalDefaultReaders(
    globalDefaultConsumed,
    engineResolved,
    capabilities,
  );
  return (capabilities ?? []).filter(
    (cap) => cap !== CHAT_CAPABILITY && !consumed.has(cap),
  );
}

/**
 * ⚠️ **`video_gen` 在列**（2026-11-21）—— 大脑 `api/videos.rs` 的门面走
 * 「先查云供应商模型表 ⇒ 命中代理云端」这同一条分流（与 images/voice 逐字
 * 同形）⇒ ⇒ 目录面标了 `video_gen` 的云模型 id 真的能用；不在列时能力页
 * 连那一行都凑不齐（用户原话：「视频模型……无法被选择」）。
 */
export const CATALOG_RESOLVED_TIERS: ReadonlySet<string> = new Set([
  'image_gen',
  'asr',
  'tts',
  'video_gen',
]);

/**
 * [CATALOG_RESOLVED_TIERS] 之中，目录面**只并「云供应商」条目**的那几档。
 *
 * ⚠️ `asr` / `tts` 在列：内置 neuron 目录的本地 id（`whisper-base` /
 * `voxcpm2` 那套）大脑按 id **解析不到**（那是另一套命名空间——已注册面
 * 才算数）⇒ ⇒ 并进来就是「存得进去、用不了」（2026-11-09 实测根因）。
 * 云供应商的 id（小米 MiMo 的 `mimo-v2.5-tts`）走云端代理 ⇒ 真的能用。
 * ⚠️ `image_gen` **不在**：内置目录的 imagegen 条目（`moss-image`）在
 * imagegen 注册表那套同名 ⇒ 维持原状（整档并）。
 *
 * ⚠️ 与移动端 `brain_model_source_provider.dart` 的 `cloudOnlyUnionTiers`
 * **必须一模一样**（两端纯模块同源，改一边就改另一边）。
 */
/**
 * ⚠️ **`video_gen` 在列**（2026-11-21）—— 视频档**没有本地引擎命名空间**
 * （`videos.rs` 只查云供应商表；内置目录若混进本地 id ⇒ 存得进去、必失败）
 * ⇒ ⇒ 只并云供应商条目。
 */
export const CLOUD_ONLY_UNION_TIERS: ReadonlySet<string> = new Set([
  'asr',
  'tts',
  'video_gen',
]);

/**
 * **neuron 运行期注册表里的一条**（大脑 `GET /api/encephalon/neuron/preview/models`
 * 的 `models[]` 元素）—— 只取客户端要的那两个字段。
 *
 * ⚠️ **形状是 neuron's 原样**（`capability` / `model_id`）⇒ ⇒ 不许客户端
 * 自己改名（改名 ⇒ 两端解析不到同一份数据）。
 */
export interface NeuronRegisteredSummary {
  capability: string;
  model_id: string;
}

/**
 * **注册面按能力档分组**（`model_id` **原样**）——
 * neuron's 运行期注册表 ⇒ ⇒ **大脑解析引擎时查的那张表**。
 *
 * ⚠️ **原样不剥** —— 它**就是**注册表的形状（真机逐字：`qwen3-0.6b`）
 * ⇒ ⇒ 剥了前缀就点不亮那一行（`llm/qwen3-0.6b` 不在表里）。
 *
 * ⚠️ **同一档里同一个 id 只留一条** —— 注册表可能重复登记。
 */
export function neuronRegisteredByCapability(
  models: readonly NeuronRegisteredSummary[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const m of models ?? []) {
    const cap = (m?.capability ?? '').trim().toLowerCase();
    const id = (m?.model_id ?? '').trim();
    if (!cap || !id) continue;
    const list = out[cap] ?? (out[cap] = []);
    if (!list.includes(id)) list.push(id);
  }
  return out;
}

/**
 * **本地目录 id 能不能当候选** —— 「目录 id 不许直接当模型 id」这一条规则。
 *
 * ⚠️ **规则**（2026-12-20 真机读数驱动，两条都成立才放行）：
 * ① 该 id **出现在该档的注册面**（neuron 运行期注册表）里 ⇒ ⇒ 放行
 *    （大脑按 id 解析得到）；
 * ② 该档**没有**注册面条目 ⇒ ⇒ 放行（这一档靠 neuron's **懒注册**把
 *    「盘上有」变成「消费时解析得到」—— embedding/rerank 见
 *    `neuron/src/embedding/registry.rs` 的 `runtime_for`；llm 那条腿的懒
 *    注册只覆盖 candle/safetensors，见 `neuron/src/llm/registry.rs`）。
 * ⇒ ⇒ 两条都不成立 ⇒ ⇒ **不许**进候选（存得进去、用不了）。
 *
 * ⚠️ **为什么 llm 档按注册表收窄** —— 真机逐字（2026-12-20）：目录面 id 是
 * `Qwen/Qwen3-0.6B`，注册表里是 `qwen3-0.6b` ⇒ ⇒ 目录 id **解析不到**
 * ⇒ ⇒ llm 档**不再出现** `Qwen/Qwen3-0.6B` ⇒ ⇒ 改出现注册面那一枚。
 *
 * ⚠️ **为什么 embedding 档不动** —— 它**没有**注册面条目（走规则②）
 * ⇒ ⇒ 「盘上有」那一批照旧（上一刀 bdef280b 的成果，不许退回去）。
 *
 * ⚠️ **读不到注册面 ⇒ 全部放行**（退化口径）—— 读不到 ≠ 没有 ⇒ ⇒ 宁可多给
 * 候选，也别把整张卡的下拉清空。
 */
export function neuronLocalIdAllowed(
  cap: string,
  id: string,
  neuronRegistered: Record<string, string[]> = {},
): boolean {
  const reg = neuronRegistered[cap] ?? [];
  if (reg.length === 0) return true;
  return reg.includes(id);
}

/**
 * 每档的**可选项** —— 大脑说哪几档按引擎 id 解析，就按哪套命名空间取。
 *
 * ⚠️ **按引擎 id 解析的档 ⇒ 候选取「已注册面」**（不是目录面）—— 目录面
 * 里的 id 大脑解析不到 ⇒ ⇒ 列出来就是「选了必然失败」⇒ ⇒ 那是另一种
 * 撒谎（**失败长得像成功**的界面面）。
 * ⚠️ **不按引擎 id 解析的档 ⇒ 候选取目录面**（原样，不许被这一刀改掉）。
 * ⚠️ 已注册的 id 若同时在目录面里 ⇒ ⇒ **显示名用目录面那份**（同一个 id
 * 两套显示名更让人困惑）。
 * ⚠️ **[CATALOG_RESOLVED_TIERS] 那几档（asr / tts / image_gen）是两套的
 * 并集** —— 它们既有本地引擎注册表、又有云供应商那条腿 ⇒ 只给一半 ⇒
 * 用户少看到一半能用的模型。
 */
export function capabilityOptionsByCapability(
  catalog: Record<string, CapabilityModelCandidate[]>,
  info: EngineResolvedInfo,
  opts?: {
    /**
     * **盘上有的本地模型**（按能力档分组，裸名 id）—— 与移动端
     * `localOnDiskIdsByCapability` **逐字同源**。
     *
     * ⚠️ **为什么要有这一层**（2026-12-06 那一刀查出来的）：asr/tts 档的
     * 目录面本地条目被 [CLOUD_ONLY_UNION_TIERS] 挡掉（大脑按 id 解析 ⇒
     * 内置目录那套 id 要**注册**了才解析得到）⇒ ⇒ 「已注册面」在产品里
     * 是**空的**（没人设 `NEURON_TTS_RUNTIME`）⇒ ⇒ **下载完的本地模型
     * 一格都进不去** ⇒ ⇒ 用户装了 42 MB 的 `vits-zh-aishell3` 却在下拉
     * 里看不见它（移动端 2026-12-04 补过这一段，桌面端**一直没补**
     * ⇒ ⇒ 两端不同形）。
     *
     * ⚠️ **判据是「盘上有」**（neuron 目录面 `/v1/models` 的
     * `available` ＋ 体量）⇒ ⇒ 大脑的懒注册让「盘上有 ⇒ 消费时解析
     * 得到」成立 ⇒ ⇒ 这一层与移动端同一把尺。
     */
    localOnDisk?: Record<string, string[]>;
    /**
     * **neuron 运行期注册表**（按能力档分组，`model_id` **原样**）——
     * 来自大脑 `GET /api/encephalon/neuron/preview/models`。
     *
     * ⚠️ **这就是「注册面」** —— neuron's `server/dispatch.rs`
     * `resolve_llm_target` 真正去查的那张表 ⇒ ⇒ **候选 id 必须取它**
     * （2026-12-20 真机逐字：注册表里是 `qwen3-0.6b`，目录面里是
     * `Qwen/Qwen3-0.6B` ⇒ ⇒ 剥前缀也解决不了 ⇒ ⇒ 只能换源）。
     *
     * ⚠️ **原样不剥** —— 它**就是**注册表的形状 ⇒ ⇒ 剥了就点不亮那一行。
     */
    neuronRegistered?: Record<string, string[]>;
  },
): Record<string, CapabilityCandidateOption[]> {
  const engineResolved = new Set(info?.engineResolved ?? []);
  const registered = info?.registered ?? {};
  const localOnDisk = opts?.localOnDisk ?? {};
  const neuronRegistered = opts?.neuronRegistered ?? {};
  // ⚠️ **注册面 = engine_resolved ∪ `registered` 的键**（2026-11-21）——
  // 大脑只为 `REGISTRY_BACKED` 那几档下发键 ⇒ ⇒ 键本身就是「这一档有
  // 注册表」的声明。旧口径只认 engine_resolved（asr / tts / image_gen）
  // ⇒ ⇒ embedding / rerank 的候选永远合成不出来 ⇒ ⇒ 海马体两档
  // 「契约通了、候选没通」（用户原话：「rerank embedding 模型等等都
  // 无法被选择」）。与移动端 `capabilityOptionsByCapability` 同一口径。
  const registeredFace = new Set([...engineResolved, ...Object.keys(registered)]);
  const out: Record<string, CapabilityCandidateOption[]> = {};

  /**
   * **这条候选此刻可不可选** —— 判据是大脑那一列 `available`（盘上真有吗）。
   *
   * ⚠️ **只管本地那一半**（内置 neuron 目录）—— 云模型不在本机跑 ⇒ 大脑
   * 那边恒 true ⇒ ⇒ 这一格对云条目**永远放行**。
   * ⚠️ **undefined ＝ 大脑没给这字段** ⇒ ⇒ **放行**（「判不了」不许被当成
   * 「没有」）。
   *
   * ⚠️⚠️ **2026-12-06 用户逐字**：「生成图片的模型我没有下载 mossimage
   * 但是还是能选」⇒ ⇒ 根因就是**这一格没有** ⇒ ⇒ 目录面里「还没下载」的
   * 本地权重被整档并进下拉 ⇒ ⇒ 选它 ⇒ ⇒ 出图时大脑按 id 去引擎注册表找
   * ⇒ ⇒ 没下载就没注册 ⇒ ⇒ `ModelNotRegistered`（**存得进去、用不了**）。
   */
  const selectable = (c: CapabilityModelCandidate): boolean =>
    c.cloud || c.available !== false;

  /**
   * **一条候选的形状**（注册面／盘上那批用同一把尺）—— 显示名优先取目录面
   * 那份（同一个 id 两套显示名更让人困惑），取不到就用 id 自己。
   */
  const shapeOf = (cap: string, id: string): CapabilityCandidateOption => {
    const hit = (catalog?.[cap] ?? []).find((c) => c.id === id);
    return {
      id,
      label: hit?.label ?? id,
      usableNow: isServedCapability(cap, info),
      modelClass: hit?.modelClass,
      inputModalities: hit?.inputModalities ?? [],
    };
  };

  /** 本地目录 id 的准入判据（与 [neuronLocalIdAllowed] 同一份）。 */
  const localIdAllowed = (cap: string, id: string): boolean =>
    neuronLocalIdAllowed(cap, id, neuronRegistered);

  for (const [cap, list] of Object.entries(catalog ?? {})) {
    // ⚠️ **大脑不服务这一档 ⇒ 一律标「此刻用不了」**（2026-11-16）——
    // 「词表里有」≠「大脑能调」⇒ ⇒ 否则给用户一个必然失败的选项
    // （**存得进去、用不了**）。
    const served = isServedCapability(cap, info);
    if (!registeredFace.has(cap)) {
      const seen = new Set<string>();
      const options: CapabilityCandidateOption[] = [];
      for (const c of list ?? []) {
        if (!selectable(c)) continue;
        // ⚠️ **本地（内置目录）那半的 id 要过「注册面/懒注册」这一关**
        // （2026-12-20）⇒ ⇒ 云供应商的 id 一律放行（大脑按 id 代理云端）
        // ⇒ ⇒ 内置目录的本地 id 要么在注册面里、要么这一档没有注册面
        // （走懒注册）⇒ ⇒ 否则就是「存得进去、用不了」。
        if (!c.cloud && !localIdAllowed(cap, c.id)) continue;
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        options.push({
          id: c.id,
          label: c.label,
          usableNow: served,
          modelClass: c.modelClass,
          inputModalities: c.inputModalities ?? [],
        });
      }
      // ⚠️ **注册面那批也并进来**（2026-12-20）—— 目录面里**根本没有**那些
      // id（注册表里是 `qwen3-0.6b`，目录面给的是 `Qwen/Qwen3-0.6B`）
      // ⇒ ⇒ 不并 ⇒ ⇒ 「本地已注册的模型在下拉里看不见」。
      for (const id of neuronRegistered[cap] ?? []) {
        if (seen.has(id)) continue;
        seen.add(id);
        options.push(shapeOf(cap, id));
      }
      out[cap] = options;
      continue;
    }
    const ids = registered[cap] ?? [];
    const labels = new Map((list ?? []).map((c) => [c.id, c.label]));
    const options = ids.map((id) => ({
      id,
      label: labels.get(id) ?? id,
      usableNow: served,
      // ⚠️ **已注册的那个 id** ⇒ ⇒ 形态按 **id** 回目录面取（同一个 id 在
      // 目录面里有一份形态）—— 取不到 ⇒ ⇒ 空（界面退回旧口径）。
      modelClass: (list ?? []).find((c) => c.id === id)?.modelClass,
      inputModalities: (list ?? []).find((c) => c.id === id)?.inputModalities ?? [],
    }));
    if (CATALOG_RESOLVED_TIERS.has(cap)) {
      const seen = new Set(options.map((o) => o.id));
      for (const c of list ?? []) {
        if (seen.has(c.id)) continue;
        // ⚠️ asr/tts 只并**云供应商**条目 —— 内置目录的本地 id 大脑解析
        // 不到（[CLOUD_ONLY_UNION_TIERS]）。image_gen 整档并（原状）。
        if (CLOUD_ONLY_UNION_TIERS.has(cap) && !c.cloud) continue;
        // ⚠️ **本地目录 id 也要过「注册面/懒注册」这一关**（2026-12-20）
        // ⇒ ⇒ 与上面那条同源 ⇒ ⇒ 两处不会漂。
        if (!c.cloud && !localIdAllowed(cap, c.id)) continue;
        // ⚠️ **没下载的本地权重不许进下拉**（2026-12-06 那一刀）—— 云条目
        // 恒放行；本地条目 `available === false` ⇒ 挡掉。
        if (!selectable(c)) continue;
        options.push({
          id: c.id,
          label: c.label,
          usableNow: served,
          modelClass: c.modelClass,
          inputModalities: c.inputModalities ?? [],
        });
      }
    }
    // ⚠️⚠️ **盘上有的本地模型也并进来**（2026-12-04「选得到已下载的本地
    // 模型」，桌面端 2026-12-06 补齐 ⇒ ⇒ 与移动端
    // `brain_model_source_provider.dart` **逐字同源**）—— neuron 的懒
    // 注册让「盘上有」⇒「消费时解析得到」成立 ⇒ ⇒ 只取已注册面 ⇒ ⇒
    // 「下载完就能选」落空。id 用**裸名**（与已注册面同一形状）⇒ ⇒ 下拉里
    // 显示的就是下发链点名的那个。
    {
      const seen = new Set(options.map((o) => o.id));
      for (const id of localOnDisk[cap] ?? []) {
        if (seen.has(id)) continue;
        // ⚠️ **同一条规则**（目录 id 不许直接当模型 id，2026-12-20）—— 这一档
        // 有注册面条目时 ⇒ ⇒ 盘上那枚也必须**注册面里有它**才算数。
        if (!localIdAllowed(cap, id)) continue;
        options.push({
          id,
          label: id,
          usableNow: served,
          // ⚠️ **同一个 id 在目录面里有一份形态/模态** ⇒ ⇒ 取不到 ⇒ ⇒ 空
          // （界面退回旧口径）⇒ ⇒ 不许这里自己再推一遍（推两遍 ⇒ ⇒ 必漂）。
          modelClass: (catalog?.[cap] ?? []).find((c) => c.id === id)?.modelClass,
          inputModalities:
            (catalog?.[cap] ?? []).find((c) => c.id === id)?.inputModalities ?? [],
        });
      }
    }
    out[cap] = options;
  }

  // ⚠️ **翻译那一档：候选＝对话模型那批**（显式映射，与移动端逐字同源）——
  // 翻译模型**就是一枚对话模型**（颞叶是拿它打 `/v1/chat/completions` 的）
  // ⇒ ⇒ 候选必须取**目录面里 `llm` 那一档**（对话模型那批）⇒ ⇒ 这是
  // **说得出理由**的映射，不是「找不到就随便塞」。
  //
  // ⚠️ **大脑自己没有翻译端点** —— 服务它的是**颞叶进程** ⇒ ⇒ 大脑的
  // `served` 里有它（2026-11-22）⇒ ⇒ 候选**可用**（不许标成「此刻用不了」
  // ⇒ ⇒ 那会让用户以为翻译模型选不了＝失败长得像成功）。
  const chatCandidates = catalog?.llm ?? [];
  out.translation = (chatCandidates ?? [])
    .filter((c) => selectable(c))
    // ⚠️ **翻译那一档的候选就是对话模型** ⇒ ⇒ 它跟 llm 档**共用一把尺**
    // （2026-12-20）⇒ ⇒ llm 档被收窄掉的本地目录 id（注册面里没有它）
    // ⇒ ⇒ 也不许在翻译那一行重新冒出来（否则换个地方又是「用不了」）。
    .filter((c) => c.cloud || localIdAllowed(CHAT_CAPABILITY, c.id))
    .map((c) => ({
      id: c.id,
      label: c.label,
      usableNow: isServedCapability('translation', info),
      modelClass: c.modelClass,
      inputModalities: c.inputModalities ?? [],
    }));

  // ⚠️ **注册面档、但目录面里没有这一档** ⇒ ⇒ 也要列出来（已注册的
  // id 是唯一真相 ⇒ ⇒ 它可能压根不在供应商目录里，比如部署注册的自建 id）。
  for (const cap of registeredFace) {
    if (out[cap]) continue;
    const ids = registered[cap] ?? [];
    // ⚠️ **盘上本地 id 同样并**（与移动端逐字同源）—— 目录面没有这一档时
    // **不能**因为「已注册为空」就整档跳过（本地候选是从 neuron 目录面
    // 来的，不在 `registered` 里）。
    // ⚠️ **同一条规则**（目录 id 不许直接当模型 id，2026-12-20）—— 这一档有
    // 注册面条目时 ⇒ ⇒ 盘上那枚也必须注册面里有它才算数。
    const locals = (localOnDisk[cap] ?? []).filter((id) =>
      localIdAllowed(cap, id),
    );
    // ⚠️ **注册面那批也并**（2026-12-20）—— 目录面没有这一档时也一样
    // ⇒ ⇒ 「本地已注册的模型」在哪儿都要看得见。
    const regs = neuronRegistered[cap] ?? [];
    if (ids.length === 0 && locals.length === 0 && regs.length === 0) continue;
    const shape = (id: string) => ({
      id,
      label: id,
      usableNow: isServedCapability(cap, info),
      // ⚠️ **同一个 id 在目录面里有一份形态/模态** ⇒ ⇒ 取不到 ⇒ ⇒ 空
      // （界面退回旧口径）⇒ ⇒ 不许这里自己再推一遍（推两遍 ⇒ ⇒ 必漂）。
      modelClass: (catalog?.[cap] ?? []).find((c) => c.id === id)?.modelClass,
      inputModalities: (catalog?.[cap] ?? []).find((c) => c.id === id)?.inputModalities ?? [],
    });
    out[cap] = [
      ...ids.map(shape),
      ...regs.filter((id) => !ids.includes(id)).map(shape),
      ...locals
        .filter((id) => !ids.includes(id) && !regs.includes(id))
        .map(shape),
    ];
  }

  return out;
}

/**
 * **这一条候选「能不能看图」** —— 枕叶那一档的候选口径。
 *
 * ⚠️ **判据的顺序**（2026-11-23）：**形态**（大脑算的，单一真源在 synapse）
 * → ⇒ **模态**（旧版大脑没给形态时）→ ⇒ **能力档**（再旧一档的大脑）。
 *
 * ⚠️ **为什么不能只看能力档**（用户原话）：官方文档里逐字写着全模态的那
 * 一族（MiMo v2.6 / Gemini / Qwen-Omni …）能力档**全是 `llm`** ⇒ ⇒ 只看
 * 能力档 ⇒ ⇒ 它们全被当纯文本模型 ⇒ ⇒ 用户传图直接 400。
 *
 * ⚠️ **与移动端 `chatCategoryOf` 同一口径**（两端纯模块同源）。
 */
export function isVisionCapableOption(option: {
  modelClass?: string;
  inputModalities?: string[];
}): boolean {
  const shape = (option?.modelClass ?? '').trim().toLowerCase();
  if (shape === 'vlm' || shape === 'vslm') return true;
  if (shape === 'llm' || shape === 'slm') return false;
  // ⚠️ **形态不知道 ⇒ 看模态**（旧版大脑）。
  const modalities = option?.inputModalities ?? [];
  return modalities.some((m) => m === 'image' || m === 'video');
}

/**
 * **当前默认值里，此刻用不了的那几档**（要拿去提醒用户）。
 *
 * ⚠️ 只对**按引擎 id 解析**的档说「用不了」—— 那一档的 id 必须已注册，
 * 否则大脑一调用就报「按那个 id 找不到」⇒ ⇒ **存得进去、用不了**。
 * ⚠️ **不按引擎 id 解析的档不在这里说**（那是供应商路由的事 ⇒ ⇒ 客户端
 * 没有依据判断 ⇒ ⇒ 不许编）—— **除非大脑明说它不服务那一档**
 * （`served`，2026-11-16 加的 `video_gen` 就是这一格：词表里有、大脑
 * 整条链没有服务路径 ⇒ ⇒ 这一格**有依据**）。
 * ⚠️ **别把「能用」报成「用不了」**：[CATALOG_RESOLVED_TIERS] 那几档的
 * 目录面 id 大脑也解析得到（走云端代理）⇒ 传了 [catalog] 就一并放行。
 */
export function unusableCapabilityDefaults(
  defaults: Record<string, string>,
  info: EngineResolvedInfo,
  catalog: Record<string, CapabilityModelCandidate[]> = {},
  opts?: {
    /**
     * **盘上有的本地模型**（按能力档分组，裸名 id）—— 与移动端
     * `localOnDiskIdsByCapability` **逐字同源**。
     *
     * ⚠️ **为什么这一格必须有**（2026-12-20 真机读数驱动）：「已注册面」是
     * **消费时**才填的（neuron 的懒注册：`try_register_downloaded` ⇒ 盘上有
     * 就地注册）⇒ ⇒ **页面加载那一刻**注册表里往往还没有这枚 ⇒ ⇒ 拿它当
     * 「能不能跑」的判据 ⇒ ⇒ **报假红条**。
     *
     * ⚠️ **真机逐字**（2026-12-20 01:39 桌面端截图）：「向量模型 ·
     * wemm-embedding-2b」被报成「这台大脑还没注册 —— 设置存住了，但引擎
     * 注册前跑不起来」⇒ ⇒ 而**盘上真的有**那份权重（2,227,999,488 B，
     * 两件并排）⇒ ⇒ 真机 POST `/v1/embeddings`（model=
     * `wemm-embedding-2b`）⇒ ⇒ **2048 维、26 s 出结果** ⇒ ⇒
     * **那条路本来就能跑** ⇒ ⇒ 红条是**假话**（失败长得像成功的反面：
     * 能跑却报「跑不起来」）。
     *
     * ⚠️ **判据与下拉候选同源**（这一条是纪律）：下拉里给的就是「已注册面
     * ∪ 盘上那批」⇒ ⇒ 红条必须用**同一把尺** ⇒ ⇒ 否则「下拉里有、下面
     * 却说它用不了」＝自相矛盾。
     */
    localOnDisk?: Record<string, string[]>;
    /**
     * **neuron 运行期注册表**（按能力档分组，`model_id` **原样**）——
     * 与下拉候选**同一个来源**（见
     * [capabilityOptionsByCapability] 的同名选项）。
     *
     * ⚠️ **判据同源**（纪律）：红条与下拉必须用**同一把尺** ⇒ ⇒ 候选口径
     * 改了它跟着走 ⇒ ⇒ 不会「下拉里有、下面却标它用不了」。
     */
    neuronRegistered?: Record<string, string[]>;
  },
): { capability: string; modelId: string }[] {
  const engineResolved = new Set(info?.engineResolved ?? []);
  const registered = info?.registered ?? {};
  const neuronRegistered = opts?.neuronRegistered ?? {};
  // ⚠️ **注册面 = engine_resolved ∪ `registered` 的键**（与
  // [capabilityOptionsByCapability] 同一口径，2026-11-21）——
  // embedding / rerank 配了个注册表里没有的 id 同样用不了，必须报得出来。
  const registeredFace = new Set([...engineResolved, ...Object.keys(registered)]);
  const out: { capability: string; modelId: string }[] = [];
  for (const [cap, modelId] of Object.entries(defaults ?? {})) {
    const id = (modelId ?? '').trim();
    if (!id) continue;
    // ⚠️ **大脑不服务这一档** ⇒ ⇒ 配了也跑不起来（不论它是不是按引擎 id
    // 解析的档）⇒ ⇒ 要报出来（这一格**有依据**：大脑自己说的）。
    if (!isServedCapability(cap, info)) {
      out.push({ capability: cap, modelId: id });
      continue;
    }
    if (!registeredFace.has(cap)) continue;
    const ids = registered[cap] ?? [];
    if (ids.includes(id)) continue;
    // ⚠️⚠️ **「盘上有」⇒ 放行**（2026-12-20 真机读数驱动）—— neuron's
    // 懒注册（`try_register_downloaded`）让「盘上有」⇒「消费时解析得到」
    // 成立 ⇒ ⇒ **注册表此刻没有它** ≠「跑不起来」⇒ ⇒ 真机实测：
    // 注册表为空时 POST `/v1/embeddings` 照样回 2048 维向量。
    //
    // ⚠️ **判据与下拉候选同源** —— 下拉里给的就是「已注册面 ∪ 盘上那批」
    // ⇒ ⇒ 红条必须用同一把尺 ⇒ ⇒ 否则「下拉里有、下面却说它用不了」。
    const localOnDisk = opts?.localOnDisk ?? {};
    // ⚠️ **「盘上有」⇒ 放行**（2026-12-20 真机读数驱动）—— neuron's
    // 懒注册（`try_register_downloaded`）让「盘上有」⇒「消费时解析得到」
    // 成立 ⇒ ⇒ **注册表此刻没有它** ≠「跑不起来」⇒ ⇒ 真机实测：
    // 注册表为空时 POST `/v1/embeddings` 照样回 2048 维向量。
    //
    // ⚠️ **这一格对本地 llm 同样成立** ⇒ ⇒ 「盘上有但未注册」的本地 llm
    // **不许误报红**（报红＝把能跑的说成跑不起来＝假话）。
    // ⚠️ **对话档（llm）不许只凭「盘上有」放行**（2026-12-20 真机读数驱动）
    // ⇒ neuron's llm 那条腿的**懒注册只覆盖 candle/safetensors**
    //   （neuron/src/llm/registry.rs:110-124 ⇒ 要 model.safetensors）
    // ⇒ ⇒ 盘上有**不保证**解析得到 ⇒ ⇒ 真机逐字：目录面 `llm/Qwen/Qwen3-0.6B`
    //   与注册表 `qwen3-0.6b` 是**两枚** ⇒ ⇒ 点名前者＝404
    //   （`no engine registered for model 'llm/Qwen/Qwen3-0.6B'`）
    // ⇒ ⇒ 这一档按**注册面**判 ⇒ ⇒ 红条**说真话**（并给一键修复出口）
    // ⚠️ **其它档照旧**（embedding/rerank/asr/tts 走 neuron's 懒注册 ⇒ 「盘上有」
    //   ⇒「消费时解析得到」成立）⇒ ⇒ **不许**把这一格普遍收紧（会误报红）
    if (
      (localOnDisk[cap] ?? []).includes(id) &&
      (cap !== CHAT_CAPABILITY ||
        neuronLocalIdAllowed(cap, id, neuronRegistered))
    ) {
      continue;
    }
    if (
      CATALOG_RESOLVED_TIERS.has(cap) &&
      (catalog[cap] ?? []).some(
        (c) =>
          c.id === id &&
          // ⚠️ asr/tts 的目录面放行只对**云供应商**的 id 成立（内置目录的
          // 本地 id 大脑解析不到 ⇒ 照旧要报）。
          (!CLOUD_ONLY_UNION_TIERS.has(cap) || c.cloud) &&
          // ⚠️ **与下拉候选同一把尺**（2026-12-20）—— 本地目录 id 还要过
          // 「注册面/懒注册」这一关 ⇒ ⇒ 两处不会漂 ⇒ ⇒ 不会「下拉里没有、
          // 下面却说有候选」那种自相矛盾。
          (c.cloud || neuronLocalIdAllowed(cap, c.id, neuronRegistered)),
      )
    ) {
      continue;
    }
    out.push({ capability: cap, modelId: id });
  }
  return out;
}

/** 桌面端的 durable 副本键（与移动端那份**不是**同一个存储，仅供重下发用）。 */
export const CAPABILITY_DEFAULTS_STORAGE_KEY = 'brain_capability_defaults';

/** 读 durable 副本（坏数据 ⇒ 空表，不许把设置页卡死）。 */
export function readCapabilityDefaultsSnapshot(): Record<string, string> {
  try {
    const raw = globalThis.localStorage?.getItem(CAPABILITY_DEFAULTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

/** 写 durable 副本的结果 —— **存没存住要分得清**。 */
export interface SnapshotWriteResult {
  /** 真的落盘了吗。 */
  ok: boolean;

  /** 没落盘的原因（ok 为 false 时有）。 */
  error?: string;
}

/**
 * 写 durable 副本。
 *
 * ⚠️ **返回「存没存住」，不许静默吞掉** —— 大脑那份是权威、本地这份只是
 * 「重启后重下发」的缓存 ⇒ ⇒ 写进不去**不等于**这次设置没生效 ⇒ ⇒ 但界面
 * **必须说真话**（「已下发到大脑，但本地副本没存住 ⇒ 重启后这一档会回到
 * 默认」）⇒ ⇒ 否则用户以为「持久了」，重启一次设置全丢 ⇒ ⇒ **失败长得像
 * 成功**。
 *
 * ⚠️ **不抛错** —— 大脑那边已经写成功了 ⇒ ⇒ 抛错会把「**已经生效**」说
 * 成「全失败」⇒ ⇒ 调用方会重试（白重发一遍）⇒ ⇒ 那是另一种撒谎。
 */
export function writeCapabilityDefaultsSnapshot(
  defaults: Record<string, string>,
): SnapshotWriteResult {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(defaults ?? {})) {
    if (typeof v === 'string' && v.trim()) clean[k] = v.trim();
  }
  try {
    const storage = globalThis.localStorage;
    // ⚠️ **没有 localStorage**（SSR / 无 DOM 的测试环境）⇒ ⇒ 那也是
    // 「没存住」⇒ ⇒ 不许用一个可选链把它悄悄吞成「存住了」。
    if (!storage) {
      return { ok: false, error: 'localStorage is not available' };
    }
    storage.setItem(CAPABILITY_DEFAULTS_STORAGE_KEY, JSON.stringify(clean));
    return { ok: true };
  } catch (e) {
    // 存不进去（隐私模式 / 配额满）⇒ ⇒ **说清没存住**，别假装。
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
