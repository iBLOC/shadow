/**
 * 「APK 里那份端脑运行时**带没带声纹那条腿**」的判据 —— **纯函数**（判据与 I/O 分离）。
 *
 * ## 为什么要有这一格（2026-11-26 实测）
 *
 * `check-apk-surface.mjs` 是**产物级一致性闸**（入口／JNI 符号／`DT_NEEDED`／
 * 「APK 里那份 ↔ `jniLibs` 那份逐字节相同」）。
 *
 * ⚠️ **它当年给「没有海马体」的旧 APK 放了绿灯** ⇒ ⇒ 「**一致 ≠ 有海马体**」
 * ⇒ ⇒ 必须**单独判「海马体在不在」**（那是 `check-apk-hippocampus.mjs` 干的事）。
 *
 * ⇒ ⇒ **声纹这一族一模一样**：APK 里那份 `.so` 与 `jniLibs` 那份**逐字节相同**
 * ⇒ ⇒ 一致性闸看着绿 ⇒ ⇒ 而两份**都是旧的** ⇒ ⇒ 那份旧的**根本没有声纹那条腿**
 * ⇒ ⇒ 装到手机上声纹**整个不存在**（App 照常起来 ⇒ ⇒ **失败长得像成功**）。
 *
 * ## ⚠⚠️ 判别符的挑选 —— **这一格最容易翻车**
 *
 * | 判别符 | 旧 `.so`（**没有**声纹腿） | 新 `.so`（**有**声纹腿） |
 * |--------|--------------------------|------------------------|
 * | `campplus.onnx`     | **0** | ≥ 1 |
 * | `speaker-embedding` | **命中** | 命中 |
 *
 * ⇒ ⇒ `speaker-embedding` 是**假判据**（旧包里**也命中** ⇒ ⇒ 拿它判 ⇒ ⇒ **恒绿**）
 * ⇒ ⇒ 真判别符是 `campplus.onnx` —— 它是 neuron 的 `BUILTIN_MODEL_FILE`
 * （声纹权重名）⇒ ⇒ **那一条档没编进包里时，这个字面量根本不在二进制里**。
 *
 * ⚠ **计数不是判据**（与海马体那条同纪律）：只看「**有没有**」（> 0），
 * **不看「几个」** ⇒ ⇒ 否则换个 strip 工具就假红。
 */

/** 必含的判别符 —— **任一为 0 ⇒ ⇒ 声纹那条腿没进包**。 */
export const VOICEPRINT_REQUIRED = [
  {
    needle: 'campplus.onnx',
    why: 'neuron 的声纹权重名（`BUILTIN_MODEL_FILE`）—— **`speaker-embedding` 那一档没编进包里时，这个字面量根本不在二进制里**',
  },
];

/**
 * **假判据**（刻意列出来，是为了让人看见它为什么不能用）。
 *
 * ⚠ 它在**没有声纹腿**的旧 `.so` 里**也命中** ⇒ ⇒ 拿它当判据 ⇒ ⇒ **那道闸会恒绿**
 * ⇒ ⇒ 「`.so` 里出现 `speaker-embedding` ⇒ ⇒ 声纹那条腿在」是**假推论**。
 */
export const VOICEPRINT_DECOY = [
  {
    needle: 'speaker-embedding',
    why: '**档名本身**（能力表／feature 名等字符串）⇒ ⇒ **旧包（没有声纹腿）里也命中** ⇒ ⇒ **不能当判据**',
  },
];

/**
 * 判一份 `.so` 的扫描结果够不够（**纯函数**）。
 *
 * @param {Record<string, number>} counts 判别符 → 命中次数
 * @returns {{ok: boolean, missing: string[], present: string[]}}
 */
export function judgeVoiceprint(counts) {
  const missing = [];
  const present = [];
  for (const r of VOICEPRINT_REQUIRED) {
    const n = counts[r.needle] || 0;
    if (n > 0) present.push(r.needle);
    else missing.push(r.needle);
  }
  return { ok: missing.length === 0, missing, present };
}
