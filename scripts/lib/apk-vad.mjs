/**
 * 「APK 里那份大脑运行时**带没带 VAD 那条腿**」的判据 —— **纯函数**（判据与 I/O 分离）。
 *
 * ## 为什么要有这一格
 *
 * `check-apk-surface.mjs` 是**一致性闸**（APK 里那份 `.so` ↔ `jniLibs` 那份逐字节相同）
 * ⇒ ⇒ 它判的是「两份一样」，**不是**「VAD 那条腿在不在」⇒ ⇒ 两份**都是旧的**时它照样绿。
 * ⇒ ⇒ 必须**单独判「VAD 在不在」**（与声纹那一格同纪律：一致 ≠ 有那条腿）。
 *
 * ## ⚠⚠️ 判别符的挑选 —— **这一格最容易翻车**
 *
 * | 判别符 | 判的是 | 能不能当判据 |
 * |--------|--------|--------------|
 * | `no sherpa VAD onnx graph in` | **sherpa VAD 腿编进包里没有** | ✅ **真判别符** |
 * | `silero_vad.onnx` | **源码里的常量名** | ❌ 假判据 |
 * | `silero-vad` | **家族 id 字面量** | ❌ 假判据 |
 *
 * ⚠️ `silero_vad.onnx` 为什么是**假判据**：它同时出现在
 * ① `vad::sherpa::VAD_REQUIRED_FILES`／`VAD_GRAPH_SETS`（要 sherpa 才有），
 * ② **`models/source.rs` 的下载白名单 `"vad" => Some(&["silero_vad.onnx"])`（与 sherpa 无关！）**
 * ⇒ ⇒ **没编 sherpa 的包里也命中它** ⇒ ⇒ 拿它判 ⇒ ⇒ **那道闸会恒绿**。
 * ⇒ ⇒ 真判别符是那句**报错原文** —— 它只可能从 sherpa VAD 那条腿的代码里冒出来。
 *
 * ⚠ **计数不是判据**（与声纹那一格同纪律）：只看「**有没有**」（> 0），
 * **不看「几个」** ⇒ ⇒ 否则换个 strip 工具就假红。
 */

/** 必含的判别符 —— **任一为 0 ⇒ ⇒ VAD 那条腿没进包**。 */
export const VAD_REQUIRED = [
  {
    needle: 'no sherpa VAD onnx graph in',
    why: 'neuron `vad::sherpa::from_dir` 的**报错原文** —— 只有 sherpa VAD 腿编进包里时，这个字面量才在二进制里',
  },
];

/**
 * **假判据**（刻意列出来，是为了让人看见它为什么不能用）。
 *
 * ⚠ 拿其中任何一条当判据 ⇒ ⇒ 那道闸**恒绿** ⇒ ⇒ 「`.so` 里出现过 VAD 的字样
 * ⇒ ⇒ VAD 那条腿在」是**假推论**。
 */
export const VAD_DECOY = [
  {
    needle: 'silero_vad.onnx',
    why: '**源码常量**（`VAD_REQUIRED_FILES`／`VAD_GRAPH_SETS`）＋ **与 sherpa 无关的下载白名单**（`models/source.rs`）⇒ ⇒ **没编 sherpa 的包里也命中** ⇒ ⇒ 不能当判据',
  },
  {
    needle: 'silero-vad',
    why: '**家族 id 字面量**（注册表／规格表里都有）⇒ ⇒ 判的是「配置里提到它」，不是「引擎在不在」',
  },
];

/**
 * neuron 认的 VAD 图集合 —— **与 `vad::sherpa::VAD_GRAPH_SETS` 同一个口径**。
 *
 * ⚠ 这份表**抄自 neuron 的源码常量** ⇒ ⇒ 改了那边这边会漂 ⇒ ⇒
 * ⇒ ⇒ 所以 `judgeVadLayout` 判的是**形状**（图名在这张表里），
 * ⇒ ⇒ 真正的「引擎认不认」由 **neuron 那边的加载面**负责（同一个真相源）。
 */
export const VAD_GRAPH_SETS = [['silero_vad.onnx'], ['silero_vad_v5.onnx']];

/** VAD 那一族的家族 id —— neuron 的注册表只认这一个（`infer_vad_registration`）。 */
export const VAD_FAMILY_ID = 'silero-vad';

/**
 * 判一份 `.so` 的扫描结果够不够（**纯函数**）。
 *
 * @param {Record<string, number>} counts 判别符 → 命中次数
 * @returns {{ok: boolean, missing: string[], present: string[]}}
 */
export function judgeVad(counts) {
  const missing = [];
  const present = [];
  for (const r of VAD_REQUIRED) {
    const n = counts[r.needle] || 0;
    if (n > 0) present.push(r.needle);
    else missing.push(r.needle);
  }
  return { ok: missing.length === 0, missing, present };
}

/**
 * 判清单里那条权重的**路径形状**对不对 —— neuron 找的是 `<模型根>/vad/<家族 id>/<图>`。
 *
 * ⚠ **这一格是「拷对了」的另一半**：
 * ⚠ ① `vad::resolve_vad_model_dir`（加载面）＝ `<模型根>/vad/<模型 id>/`；
 * ⚠ ② `VadRuntimeRegistry::try_register_downloaded`（登记面）＝ **同一个形状**；
 * ⚠ ⇒ ⇒ 摊平（`models/silero_vad.onnx`）⇒ ⇒ **两处都找不到**
 * ⚠ ⇒ ⇒ 「拷了」与「能用」**两件事** ⇒ ⇒ **失败长得像成功**。
 *
 * @param {string} weightFile 清单里那条的 `file`（相对模型根）
 * @returns {{ok: boolean, problems: string[]}}
 */
export function judgeVadLayout(weightFile) {
  const problems = [];
  const m = /^models\/vad\/([^/]+)\/([^/]+)$/.exec(String(weightFile || ''));
  if (!m) {
    problems.push(
      `清单里的路径 ${weightFile} 不符合 <模型根>/vad/<家族 id>/<图> 的形状（neuron 的加载面与登记面都按这个找）`
    );
    return { ok: false, problems };
  }
  const family = m[1];
  const graph = m[2];
  if (family !== VAD_FAMILY_ID) {
    problems.push(`家族 id 是 ${family}，neuron 的注册表只认 ${VAD_FAMILY_ID}（引擎不猜）`);
  }
  if (!VAD_GRAPH_SETS.some((set) => set.includes(graph))) {
    problems.push(`图名 ${graph} 不在 neuron's VAD_GRAPH_SETS 里（${VAD_GRAPH_SETS.map((s) => s.join('|')).join('、')}）`);
  }
  return { ok: problems.length === 0, problems };
}

/**
 * **剥掉 Kotlin 的注释**（块注释 ＋ 行注释）—— 让源码面的判据**只对代码开火**。
 *
 * ⚠ 行注释的 `//` 判定：**前面紧挨着冒号的不算**（`http://` 这种）——
 * ⇒ ⇒ 否则会把 URL 截断成半行（虽不影响本判据，但会让别的源码面判据读到半行）。
 *
 * @param {string} src
 * @returns {string}
 */
export function stripKotlinComments(src) {
  let s = String(src || '');
  s = s.replace(/\/\*[\s\S]*?\*\//g, ''); // 块注释
  s = s.replace(/(^|[^:])\/\/[^\n]*/g, '$1'); // 行注释（URL 里的 // 不算）
  return s;
}

/**
 * 判「拷贝那一格接上了吗」—— Kotlin 源码面（**纯函数**）。
 *
 * ⚠ 三个格，缺一不可：
 * ① **点名**：Kotlin 里写出了那条资产的完整相对路径（不点名 ⇒ 不会拷）；
 * ② **保路径**：拷贝目标不许被**摊平**（摊平 ⇒ neuron 找不到 ⇒ 失败长得像成功）；
 * ③ **落点自洽**：摊平检测通过后，落点必须**正好**是 neuron 找的那个位置。
 *
 * @param {string} text BuiltinModels.kt 的源码
 * @param {string} weightFile 清单里那条的 `file`
 * @returns {{ok: boolean, problems: string[]}}
 */
export function judgeVadKotlin(text, weightFile) {
  const problems = [];
  const src = String(text || '');
  const file = String(weightFile || '');
  if (!src.includes(file)) {
    problems.push(`BuiltinModels.kt 里**没有**点名 ${file} ⇒ ⇒ 那份权重不会被拷出去`);
    return { ok: false, problems };
  }
  // ⚠ **摊平检测** —— `substringAfterLast('/')` 是**把路径压成文件名**的形状。
  //
  // ⚠⚠️ **必须先剥注释再判**（2026-12-17 自检逮到的一处假红）：BuiltinModels.kt 的
  // 文件头**注释里就写着**那个函数的来龙去脉（`asset.substringAfterLast('/')`）
  // ⇒ ⇒ 不剥注释 ⇒ ⇒ 判据会**对着自己的说明文字开火** ⇒ ⇒ 假红
  // ⇒ ⇒ 「判据自己被自己的注释绊倒」＝**尺子坏了**（读的人会以为产品有缺陷）。
  const code = stripKotlinComments(src);
  if (/substringAfterLast\s*\(/.test(code)) {
    problems.push(
      'BuiltinModels.kt 里用了 `substringAfterLast` ⇒ ⇒ 拷贝**摊平**了路径' +
        ' ⇒ ⇒ VAD 那种带子目录的权重会落在 <模型根>/ 根下 ⇒ ⇒ neuron **找不到**' +
        ' ⇒ ⇒ 「拷了」与「能用」两件事（失败长得像成功）'
    );
  }
  // ⚠ **接线** —— 拷贝那一格必须**调**那个纯函数（`BuiltinModelPaths.relativeToModelRoot`）
  //    ⇒ ⇒ 否则 JVM 单测（`BuiltinModelPathsTest`）钉的是一份**没人调**的副本
  //    ⇒ ⇒ **灯没接线**（「判据钉住一份没人调的函数」＝「尺子量的是别的东西」）。
  if (!/BuiltinModelPaths\s*\.\s*relativeToModelRoot\s*\(/.test(code)) {
    problems.push(
      'BuiltinModels.kt 的拷贝那一格**没有调** `BuiltinModelPaths.relativeToModelRoot`' +
        ' ⇒ ⇒ JVM 单测钉的那份**没人调** ⇒ ⇒ 灯没接线'
    );
  }
  // ⚠ **落点自洽** —— 保路径时，落点＝去掉 `models/` 前缀后的相对路径。
  const rel = file.replace(/^models\//, '');
  const expected = `vad/${VAD_FAMILY_ID}/`;
  if (!rel.startsWith(expected)) {
    problems.push(`落点 ${rel} 不在 ${expected} 底下 ⇒ ⇒ 与 neuron 的加载面／登记面口径不一致`);
  }
  return { ok: problems.length === 0, problems };
}
