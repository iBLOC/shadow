/**
 * **「这台大脑的语音识别档现在能不能真的转写」** —— 一条可读的判据。
 *
 * ## 为什么要有这一刀
 *
 * ⚠️ 上一刀把「两个出口」补齐了（添加云供应商 / 下载本地模型）⇒ ⇒ 但
 * **「添加云供应商」那个出口只走了一半**：
 *
 * · 真机读数（2026-11-25，mock OpenAI 兼容上游）：端脑的 voice 面
 *   **有云腿**（`api/voice.rs` 的 `effective_voice_model` ⇒
 *   `provider_for_model` ⇒ 代理云端）⇒ ⇒ **云 ASR 是真的**。
 * · 但云腿要**先解析出一个 id**（显式 model → 叶区覆盖 → **全局 asr 档**）
 *   ⇒ ⇒ **asr 档没指 ⇒ 云腿根本不会被触发** ⇒ ⇒ 用户加完供应商，
 *   **还是** `NoRegisteredModel`。
 *
 * ⇒ ⇒ **「加供应商」与「指档」是两步** ⇒ ⇒ 只给第一-step 的出口
 * ⇒ ⇒ 是**半出口**（跳过去帮不上忙）⇒ ⇒ 那正是「假出口」那一族。
 *
 * ## 这一刀补什么
 *
 * ⚠️ **不是**再加一个按钮 ⇒ ⇒ 是让客户端**能读出**「还差哪一格」⇒ ⇒
 * 出口的文案与去处**跟着那一格走**：
 *
 * · asr 档**指着一枚云模型** ⇒ ⇒ 云腿会命中 ⇒ ⇒ 「加供应商」这一步
 *   做完就通了 ⇒ ⇒ 出口指向**供应商页**。
 * · asr 档**没指**（或指着一枚**这台大脑没有**的模型）⇒ ⇒ 差的是
 *   **指档**那一格 ⇒ ⇒ 出口要指向**能指档的那一页**（能力档卡）。
 * · 指针**本地引擎** ⇒ ⇒ 云腿不会命中 ⇒ ⇒ 差的是**注册**那一格 ⇒ ⇒
 *   指向**本地模型页**。
 *
 * ## 口径
 *
 * ⚠️ **判不了 ≠ 没有** —— 读不到分档默认 ⇒ ⇒ 一律回落「本地模型」那个
 * 出口（那一格**永远存在**）⇒ ⇒ 不许因此说「云腿不可用」。
 *
 * ⚠️ 与移动端 `lib/services/asr/asr_readiness.dart` **逐字同源**
 * ⇒ ⇒ 两端不许各说各话。
 */

/** **能力档**（端脑的 `Capability` 词表）。 */
export const ASR_CAPABILITY = 'asr';

/** **这台大脑的 asr 档现在是什么状态**。 */
export type AsrTierState =
  /** **指着一枚云模型** —— 云腿会命中它（端脑先查云供应商模型表）。 */
  | 'cloud'
  /** **指着一枚本地引擎** —— 要那枚引擎**已注册**才跑得起来。 */
  | 'local'
  /** **没指**（空表 / 那一档缺席）—— 云腿不会被触发。 */
  | 'unset';

/** **这一档判出来是什么** —— 判据的全部输出。 */
export interface AsrReadiness {
  /** asr 档的状态。 */
  tier: AsrTierState;
  /** **当前指着的模型 id**（没指 ⇒ 空串）。 */
  modelId: string;
  /**
   * **「加供应商」这一步做完就通了吗** ——
   * 只有 tier==='cloud' 才是 true。
   *
   * ⚠️ 这是**给出口用的那一格** ⇒ ⇒ 判错 ⇒ ⇒ 给用户一个跳过去
   * 仍然不通的出口 ⇒ ⇒ 假出口。
   */
  cloudExitCompletes: boolean;
}

/**
 * **判这台大脑的 asr 档现在指向谁** —— 纯函数（零 IO）。
 *
 * ⚠️ **云模型怎么认** —— 靠**供应商目录**（`GET /models/providers`）里
 * 那枚 id 属于**云供应商**（`provider_type !== 'neuron'`）⇒ ⇒
 * 内置 neuron 目录的本地 id（`whisper-base` 那一套）**不算**云。
 *
 * ⚠️ **这是「端脑那套分流」的同一判据** —— 端脑的
 * `provider_for_model` 只在**云供应商**里找（内置条目不在存储里）⇒ ⇒
 * 客户端必须用**同一个口径**判 ⇒ ⇒ 不许自己另造一套。
 */
export function asrTierStateOf(
  modelId: string | null | undefined,
  cloudModelIds: readonly string[],
): AsrTierState {
  const id = (modelId ?? '').trim();
  if (!id) return 'unset';
  const cloud = new Set((cloudModelIds ?? []).map((x) => (x ?? '').trim()));
  return cloud.has(id) ? 'cloud' : 'local';
}

/**
 * **把 asr 档状态与云候选合成一条判据**。
 *
 * ⚠️ **空档 ⇒ 回落本地** —— 读不到 / 没指 ⇒ ⇒ 「下载本地模型」那个出口
 * 永远可用 ⇒ ⇒ 绝不给用户一个「两头都没有」的死界面。
 */
export function asrReadiness(
  modelId: string | null | undefined,
  cloudModelIds: readonly string[],
): AsrReadiness {
  const tier = asrTierStateOf(modelId, cloudModelIds);
  return {
    tier,
    modelId: (modelId ?? '').trim(),
    cloudExitCompletes: tier === 'cloud',
  };
}

/**
 * ⚠️ **这里曾经有过一个「云出口该指向哪」的判据** —— 已被真机读数
 * **推翻**（2026-11-25，MIX4，界面级）。
 *
 * ❌ **那个前提是错的**：它主张「档没指 ⇒ ⇒ 云出口先指能力档页」
 * ⇒ ⇒ 但那一页的「语音识别」下拉里**只有**供应商目录里的模型
 * ⇒ ⇒ **一个云供应商都没有 ⇒ ⇒ 那一格根本无从指起**
 * （真机逐字：下拉只有「不指定」）⇒ ⇒ 「先指档，再谈供应商」把顺序说反了。
 *
 * ✅ **现在的口径**：**「添加云供应商」这一枚钮永远落供应商页**（钮上的字
 * 就是它的承诺）⇒ ⇒ 「指档」是**另一格**，由**另一枚钮**承担。
 */
