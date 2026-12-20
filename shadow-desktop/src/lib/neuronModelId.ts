/**
 * **neuron 的 id 归一** —— **一份实现**（2026-12-20 真机读数驱动）。
 * ============================================================================
 *
 * ⚠️ **为什么归一成一份** —— 客户端原本有**三份**「剥引擎前缀」的实现：
 * · 这一份的 `pullIdFor`（pull 提交面）；
 * · `lib/encephalonClient.ts` 的 `neuronModelId`（**无条件剥第一段**）；
 * · `lib/neuronAsrRegister.ts` 里手写的第三份。
 * ⇒ ⇒ 三份各改各的 ⇒ ⇒ 一处修了一处忘 ⇒ ⇒ 下发链的 id 形状会漂
 * ⇒ ⇒ 失败长得像成功（存进去了、跑起来却是另一枚）。
 * ⇒ ⇒ 现在**只有这一份**（[neuronBareId]）⇒ ⇒ 其余全是它的委托。
 *
 * ## 规则：**只有第一段命中引擎段词表时才剥掉第一段**，其余原样。
 *
 * ⚠️ **为什么不能「无条件剥第一段」**（这一刀修的真故障）：
 * neuron's 目录面给的 id 形如 `<引擎段>/<名字>`（`llm/Qwen/Qwen3-0.6B`）
 * ⇒ ⇒ 剥掉引擎段是**对的**；
 * ⚠️ 但**第二段是命名空间**（`Qwen/`、`microsoft/`）⇒ ⇒ 无条件剥会把
 * `Qwen/Qwen3-0.6B` 变成 `Qwen3-0.6B`（丢了组织前缀）⇒ ⇒ 落盘 id 对不上
 * 目录面那一行 ⇒ ⇒ 「下成功却以额外行浮现、原行永远显示未下载」。
 *
 * ⚠️ **为什么 llm 档必须按「注册面」取 id**（真机逐字，2026-12-20）：
 * neuron's **目录面** id 是 `llm/Qwen/Qwen3-0.6B`，而**运行期注册表**里是
 * `qwen3-0.6b`（**全小写、无命名空间**）⇒ ⇒ **剥前缀解决不了这一枚**
 * （大小写＋命名空间差异仍在）⇒ ⇒ 候选 id 必须取**注册面**，不是目录面。
 */

/**
 * neuron's 目录面 id 的**引擎段词表**（真机逐字，2026-12-20 实测 `GET /v1/models`）。
 *
 * ⚠️ **只有这 9 段**：`asr` `embedding` `imagegen` `llm` `ocr` `rerank`
 * `tts` `vad` `vision`。
 * ⇒ ⇒ 第一段**不在这张表里** ⇒ ⇒ 它是**命名空间**（`Qwen/`、`microsoft/`）
 * ⇒ ⇒ **不许剥**（剥了就是丢组织前缀）。
 *
 * ⚠️ **大小写敏感** —— neuron's 引擎段一律小写（实测逐字）⇒ ⇒ 大写的
 * `LLM/`、`Qwen/` 一律按「命名空间」对待 ⇒ ⇒ 原样保留。
 */
export const NEURON_ENGINE_SEGMENTS: ReadonlySet<string> = new Set([
  'asr',
  'embedding',
  'imagegen',
  'llm',
  'ocr',
  'rerank',
  'tts',
  'vad',
  'vision',
]);

/**
 * **裸 id** —— 只有第一段是**引擎段**时才剥掉第一段，其余**原样**。
 *
 * ⚠️ 逐字口径（判据就照这四条）：
 * · `llm/Qwen/Qwen3-0.6B` ⇒ `Qwen/Qwen3-0.6B`（剥引擎段、留命名空间）；
 * · `embedding/all-minilm-l6-v2` ⇒ `all-minilm-l6-v2`；
 * · `Qwen/Qwen3-0.6B` ⇒ **原样**（第一段是命名空间，不是引擎段）；
 * · `microsoft/Mage-VL` / `mimo-v2.6-flash` ⇒ **原样**（云 id 不许碰）。
 *
 * ⚠️ 空串／无斜杠 ⇒ **原样**（不许猜）。
 */
export function neuronBareId(id: string): string {
  const s = (id ?? '').trim();
  const i = s.indexOf('/');
  if (i < 0) return s;
  if (!NEURON_ENGINE_SEGMENTS.has(s.slice(0, i))) return s;
  return s.slice(i + 1);
}

/**
 * `/v1/models/pull` 应提交的 id —— **只剥引擎前缀、保留命名空间**。
 *
 * ⚠️ **委托给 [neuronBareId]** —— 这一份是**唯一**的归一实现 ⇒ ⇒
 * 「两个面板共用一份」这句话从今天起**是真的**（以前这一份与
 * `encephalonClient.ts` 那一份**判据不同** ⇒ ⇒ 两处会漂）。
 *
 * ⚠️ **不再拿 `row.engine` 判断** —— 目录条目的 `engine` 字段是**实现名**
 * （`candle`／`sherpa`／`whisper`），而 id 的第一段是**引擎段**
 * （`asr`／`llm` …）⇒ ⇒ 两者**对不上** ⇒ ⇒ 拿它判断会漏剥 ⇒ ⇒
 * 判据统一走引擎段词表（[NEURON_ENGINE_SEGMENTS]）。
 *
 * @param row 目录面/可得面的一行（只要 `id`；`engine` 保留是为了旧调用方不破）。
 */
export function pullIdFor(row: { id: string; engine: string }): string {
  return neuronBareId(row.id);
}
