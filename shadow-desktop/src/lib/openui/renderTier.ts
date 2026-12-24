/**
 * 「**默认渲染档**」—— 对话正文按哪一档渲染（2026-12-23 桌面端那一刀）。
 *
 * ## 这一份文件是**枚举的唯一真相源**
 *
 * ⚠ 三处消费点（对话页芯片／设置页下拉／对话页渲染分支）都从这儿取值
 * ⇒ ⇒ 将来要加一档 ⇒ ⇒ **只改这一行**（`RENDER_TIERS`）。
 *
 * ## 三个取值
 *
 * · `auto`   —— **今天的行为**：不注入 OpenUI 规则；模型要是自己吐了一段
 *                程序，仍然按 OpenUI 面画（**不猜正文** ⇒ 三协议分流仍按
 *                字段／按槽位 ⇒ 不许改成「按正文猜」）。
 * · `openui` —— **完整的 OpenUI 方案**：每一轮都注入官方规则提示词
 *                （模型被要求回程序）⇒ ⇒ 程序按面画。
 * · `text`   —— **正文当普通文本**：不注入程序规则；模型吐出来的程序
 *                **按原文显示**（不画成面）⇒ ⇒ 这是「我要看原文」那一档。
 *
 * ⚠ **A2UI 不在这个枚举里** —— A2UI 是**脑经 AG-UI activity 主动画的**
 * （占气泡下那一条）⇒ ⇒ 它不是正文的呈现方式 ⇒ ⇒ 「默认」对它无语义。
 *
 * ## 默认值收在**一个常量**里
 *
 * ⚠ `DEFAULT_RENDER_TIER` 是全仓**唯一**的默认值出处 ⇒ ⇒ 用户定了
 * 「默认档取 auto 还是 openui」⇒ ⇒ **改这一行**即可（不许散落到别处）。
 *
 * ✅ **那一格已裁决（2026-12-24 19:3x，用户逐字「可以默认openui」）** ⇒ ⇒
 * 值＝ **`openui`** ⇒ ⇒ 改的就是**这一行**（下面那一格的值）。
 */

/**
 * ⚠ **全部合法取值** —— 将来加一档 = **只改这一行**。
 *
 * ⚠ 类型由它**推出来**（不是手写第二份 union）⇒ ⇒ 加值不会漏掉类型。
 */
export const RENDER_TIERS = ['auto', 'openui', 'text'] as const;

/** 「渲染档」的类型 —— 由 `RENDER_TIERS` 推得（不手写第二份）。 */
export type RenderTier = (typeof RENDER_TIERS)[number];

/**
 * ⚠ **默认值（全仓唯一出处）** —— 用户 2026-12-23 11:5x 逐字：
 * 「在设置页面设置默认使用完整的openui方案」⇒ ⇒ 这一格待用户裁决
 * （auto ＝ 今天的行为／openui ＝ 那句话的字面读法）⇒ ⇒ **先收在常量里**，
 * 裁决之后**只改这一行**。
 *
 * ✅ **已裁决（2026-12-24 19:3x，用户逐字「可以默认openui」）** ⇒ ⇒ 翻成
 * **`openui`**（＝ 2026-12-23 那句话的**字面读法**）⇒ ⇒ 改的就是**这一行**。
 *
 * ⚠ **老用户盘上落过的那一档照旧** —— 已落盘的 `renderTier`（auto／text）
 * **不被改写**（persist 复原优先于默认值）⇒ ⇒ 「默认」只管**没选过**的那些
 * 会话／新用户 ⇒ ⇒ 这一刀是「给还没选过的人定默认」，不是「给所有人改档」。
 */
export const DEFAULT_RENDER_TIER: RenderTier = 'openui';

/**
 * ⚠ **历史消息那一档** —— 盘上的老消息／本会话之前发的消息**没有**
 * 「到达时那一档」⇒ ⇒ 一律按**今天的行为**画。
 *
 * ⚠ **为什么它独立于 `DEFAULT_RENDER_TIER`**：切档**只影响后续消息**
 * ⇒ ⇒ 切到 text 之后，盘上那些老的程序消息**仍然画成面**（观感不许突变）
 * ⇒ ⇒ 所以这一格**不能**跟着默认值翻。
 *
 * ⚠ **2026-12-24 默认值翻成 openui 之后，这一格仍然留在 `auto`** —— 依据
 * 就是上面这一段（**它独立于默认值**）⇒ ⇒ 「切档只影响后续消息」这条不许
 * 被「默认值变了」顺手破掉 ⇒ ⇒ 老消息**照旧画成面**（观感不许突变）。
 * ⚠ 它与 `auto` 的差别只在**注入**（`auto` 不注入规则）⇒ ⇒ 老消息本来就是
 * 已经收到的字节 ⇒ ⇒ 注入那一格对它们**本来就没有语义**。
 */
export const HISTORY_RENDER_TIER: RenderTier = 'auto';

/** 这一串是不是一个合法取值。 */
export function isRenderTier(value: unknown): value is RenderTier {
  return (
    typeof value === 'string' &&
    (RENDER_TIERS as readonly string[]).includes(value)
  );
}

/**
 * 归一 —— **不认识的值一律回落到默认值**。
 *
 * ⚠ 这一格是「老 persist 数据缺字段」与「盘上存了坏值」的**同一把尺**：
 * 旧用户盘上的数据没有这个字段 ⇒ ⇒ `undefined` ⇒ ⇒ 落回默认值
 * ⇒ ⇒ 界面不会读到 `undefined`（那会让下拉框显示空白 ⇒ 失败长得像成功）。
 */
export function normalizeRenderTier(value: unknown): RenderTier {
  return isRenderTier(value) ? value : DEFAULT_RENDER_TIER;
}

/**
 * **生效的那一档** —— **临时覆盖（对话内芯片）优先于设置里的默认档**。
 *
 * ⚠ 覆盖为 `null` ／ `undefined` ＝「没有覆盖」⇒ ⇒ 跟默认档走。
 */
export function effectiveRenderTier(
  defaultTier: RenderTier,
  override: RenderTier | null | undefined,
): RenderTier {
  return isRenderTier(override) ? override : normalizeRenderTier(defaultTier);
}

/**
 * 这一档**要不要注入** OpenUI 的官方规则提示词。
 *
 * ⚠ 只有 `openui` 注入 ⇒ ⇒ `auto`（今天的行为）与 `text` 都不注入
 * ⇒ ⇒ 「text 档不该注入程序规则」这一条就落在这里。
 */
export function injectsOpenUiInstruction(tier: RenderTier): boolean {
  return tier === 'openui';
}

/**
 * 这一档**允不允许**把程序画成面。
 *
 * ⚠ `text` 是**旁路**（程序按原文显示）⇒ ⇒ 其余两档都画成面。
 *
 * ⚠ 「这段文字是不是程序」由**官方语法规则的第一条**判
 * （`looksLikeOpenUiProgram`）⇒ ⇒ 本仓**不猜正文**。
 */
export function allowsProgramSurface(tier: RenderTier): boolean {
  return tier !== 'text';
}
