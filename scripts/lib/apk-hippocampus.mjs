/**
 * 「APK 里那份端脑运行时**带没带海马体**」的判据 —— **纯函数**（判据与 I/O 分离）。
 *
 * ## 为什么要有这一格（2026-11-17 实测）
 *
 * `check-apk-surface.mjs` 是**产物级一致性闸**，它查的是：入口是不是正牌 App、
 * JNI 符号齐不齐、`DT_NEEDED` 齐不齐、APK 里那份 ↔ `jniLibs` 那份逐字节相同。
 *
 * ⚠️ **它当年给那个「**没有海马体**」的旧 APK 放了绿灯** —— 因为那一版 APK 里的
 * `.so` 与 `jniLibs` 那份**逐字节相同**（两份都是旧的）⇒ ⇒ 一致性闸看着绿，
 * 而装到手机上**海马体整个不在** ⇒ ⇒ **「失败长得像成功」的第三副面孔**。
 *
 * ⇒ ⇒ 一致 ≠ 有海马体 ⇒ ⇒ 必须**单独判「海马体在不在」**。
 *
 * ## ⚠️⚠️ 判别符的挑选 —— **这一格最容易翻车**（2026-11-17 实测）
 *
 * 最直觉的判据是扫 `/hippocampus`（路由路径）⇒ ⇒ **错的**：
 *
 *   · 旧 `.so`（165,119,224 B，**没有海马体**）里 `/hippocampus` 命中 **15** 处；
 *   · 新 `.so`（299,608,568 B，**有海马体**）里命中 **22** 处。
 *
 * ⇒ ⇒ **两边都有** ⇒ ⇒ 它命中的是**门型表里的字面量**
 *   （`telencephalon/src/api/door_policy.txt` 那行 `/hippocampus/*  *  auto`
 *   被 `include_str!` 进二进制）⇒ ⇒ **它根本不是判别项**。
 *
 * ⇒ ⇒ 真正能分开的是**海马体自己那几个 crate 的符号**：
 *
 * | 判别符            | 旧 `.so` | 新 `.so` |
 * |-------------------|---------|---------|
 * | `hippocampus_server`  | **0** | **5**   |
 * | `hippocampus-server`  | **0** | **40**  |
 * | `hippocampus-storage` | **0** | **26**  |
 * | `lance-core`          | **0** | **23**  |
 * | `lance-encoding`      | **0** | **104** |
 *
 * ⇒ ⇒ 「旧 = 0」这一列是**负控**（差分对照）⇒ ⇒ 这一族判据**有牙**。
 */

/** 必含的判别符 —— **任一为 0 ⇒ ⇒ 海马体没进包**。 */
export const HIPPO_REQUIRED = [
  { needle: 'hippocampus_server', why: '海马体**服务端** crate（`hippocampus-server`）的 Rust 符号前缀' },
  { needle: 'hippocampus-storage', why: '海马体**存储层** crate' },
  { needle: 'lance-core', why: '**Lance 存储内核**（海马体的落盘层）' },
];

/**
 * **假判据**（刻意列出来，是为了让人看见它为什么不能用）。
 *
 * ⚠️ 它在**没有海马体**的旧包里也命中 15 处 ⇒ ⇒ 拿它当判据 ⇒ ⇒ **那道闸会恒绿**
 * ⇒ ⇒ 「`.so` 里出现 `/hippocampus` ⇒ ⇒ 路由挂上了」是**假推论**。
 */
export const HIPPO_DECOY = [
  { needle: '/hippocampus', why: '**门型表里的字面量**（`door_policy.txt` 被 include_str! 进二进制）⇒ ⇒ 旧包（无海马体）里也有 15 处 ⇒ ⇒ **不能当判据**' },
];

/**
 * 判一份 `.so` 的扫描结果够不够（**纯函数**）。
 *
 * @param {Record<string, number>} counts 判别符 → 命中次数
 * @returns {{ok: boolean, missing: string[], present: string[]}}
 */
export function judgeHippocampus(counts) {
  const missing = [];
  const present = [];
  for (const r of HIPPO_REQUIRED) {
    const n = counts[r.needle] || 0;
    if (n > 0) present.push(r.needle);
    else missing.push(r.needle);
  }
  return { ok: missing.length === 0, missing, present };
}
