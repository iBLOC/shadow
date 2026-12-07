#!/usr/bin/env node
/**
 * **基准的对账闸**（laya 决策族）—— Rust 产出的基准 vs 上游产出的锚点，逐值比。
 *
 * ## 三段式（与 embedding／gemma2 两族同款）
 *
 *   上游 Python（onnxruntime 跑同一张 ONNX ＋ numpy 的后处理公式）──一次性──▶
 *     neuron/tests/fixtures/laya_decision_golden.json （**锚点，入仓，不再被任何生成器覆盖**）
 *   Rust 独立实现（neuron: examples/laya_ref_logits.rs）──────────▶
 *     neuron/tests/fixtures/laya_decision_rust_golden.json （**Rust 产出的基准**）
 *   本闸 ─────────────────────────────────────────────────▶ 两份**逐值对账**
 *
 * ## 这一族特有的两件事
 *
 * ❶ **图改写是承重的**：onnxruntime 的 `MatMulInteger` CPU kernel **不算精确整数乘**
 *   （上游实测 5–25% 相对误差）⇒ ⇒ 两侧都把 `MatMulInteger` 改成显式的
 *   Cast/Sub/MatMul 整数精确分解（实测各 **100** 个节点）⇒ ⇒ 图改写漏了，两边
 *   就不是同一张图 ⇒ ⇒ 对账会红。Rust 侧的实现是**手写 protobuf 读写**（不引
 *   `onnx`／`prost` 依赖），直接改 ONNX 的 `ModelProto` 字节。
 *
 * ❷ **输入张量必须逐位相同**：本族的输入是 RNG 合成的 ⇒ ⇒ 两边若抽到不同的
 *   随机数，输出就必然不同 ⇒ ⇒ 对账**先**比输入（逐元素）⇒ ⇒ 不一致直接判
 *   「判不了」（不是「对不上」）⇒ ⇒ 因为那是两次运行没抽到同一批东西，而不是
 *   实现分叉。
 *
 * ## 容差口径：**绝对 + 相对双档**（不是照抄产品那份）
 *
 * ⚠️ **照抄会没有牙**：产品 `neuron/tests/decision_parity.rs` 的 `close()` 是
 * `|got-want| <= tol*max(|want|,1.0)`，tol = **0.25** ⇒ ⇒ 那个 0.25 是**给
 * tract-vs-onnxruntime 的浮点噪声**留的余量（实测底噪 1.65e-1）⇒ ⇒ 但**这一对
 * 比较不是那一对** ⇒ ⇒ 这里是 **onnxruntime-vs-onnxruntime**（同一张图、同一
 * 个引擎、连 RNG 抽的输入都逐位相同）⇒ ⇒ 实测差异是 **0**（max_abs = 0.000000e+0）。
 *
 * ⇒ ⇒ 照抄 0.25 的话：把某个 logits 分量 +0.5（want≈3.0 ⇒ 阈值 0.25×3.0 = 0.75）
 *   ⇒ ⇒ **照样绿** ⇒ ⇒ 那不是有牙的闸（实测：确实没红）。
 *
 * ⇒ ⇒ 所以本闸用**双档**：绝对档按**这一对的实测噪声底**定（= 0 ⇒ ⇒ 给一个
 * 极小的绝对余量），相对档兜住 act_logits 那 1e3 量级 ⇒ ⇒ 两个口径都过才绿。
 *
 * 用法：
 *   node scripts/check-laya-decision-baseline-parity.mjs
 *
 * 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来／输入不同）。
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const NEURON = resolve(REPO, '..', 'neuron');

const UPSTREAM = resolve(NEURON, 'tests', 'fixtures', 'laya_decision_golden.json');
const RUST = resolve(NEURON, 'tests', 'fixtures', 'laya_decision_rust_golden.json');

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}
function readJson(p, what) {
  if (!existsSync(p)) die2(what + ' 不在：' + p);
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    die2(what + ' 读不出来：' + String(e.message).slice(0, 200));
  }
}

/** Flattens a JSON array of numbers. */
function flatten(value) {
  const out = [];
  (function walk(v) {
    if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'number') out.push(v);
  })(value);
  return out;
}

/** Counts the leaves where two JSON trees differ. */
function countDifferences(left, right) {
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return Math.max(left.length, right.length);
    let n = 0;
    for (let i = 0; i < left.length; i++) n += countDifferences(left[i], right[i]);
    return n;
  }
  return left === right ? 0 : 1;
}

const up = readJson(UPSTREAM, '上游锚点');
const rs = readJson(RUST, 'Rust 基准');

/**
 * 夹具里记的那个 tol（0.25）是**产品那份**的口径（tract-vs-ORT 的噪声余量）
 * ⇒ ⇒ **不适用于本闸这一对**（onnxruntime-vs-onnxruntime，实测差异 0）⇒ ⇒
 * 本闸用自己的一对容差。
 *
 * 绝对档：这一对的实测噪声底是 **0**（同引擎同图同输入）⇒ ⇒ 留一个极小的余量
 *        给 f64 的末位抖动；任何**语义**分叉都会远大于它。
 * 相对档：act_logits 是 ~1e3 量级 ⇒ ⇒ 相对误差那一档兜住它。
 */
const TOL_ABS = 1e-9;
const TOL_REL = 1e-9;

if (!Array.isArray(up.numerics) || !Array.isArray(rs.numerics)) {
  die2('两份里缺 numerics 组');
}
if (up.numerics.length !== rs.numerics.length) {
  die2(
    'numerics 组长度不同：上游 ' + up.numerics.length + ' vs Rust ' + rs.numerics.length
  );
}

const problems = [];
let checked = 0;
let outside = 0;
let worstAbs = 0;
let worstRel = 0;

for (let i = 0; i < rs.numerics.length; i++) {
  const a = up.numerics[i];
  const b = rs.numerics[i];
  const name = b.name || ('case_' + i);

  // The inputs are the RNG's output: they must be identical, or the two
  // runs did not draw the same tensors (that is 'cannot judge', not
  // 'disagrees').
  for (const field of ['input_ids', 'attention_mask', 'marker_pos', 'marker_mask', 'qtype']) {
    if (!(field in a.inputs) || !(field in b.inputs)) continue;
    const diff = countDifferences(a.inputs[field], b.inputs[field]);
    if (diff > 0) {
      die2(
        name + '：输入张量 ' + field + ' 有 ' + diff + ' 处不同 ⇒ ⇒ 两边没抽到同一批输入'
      );
    }
  }

  for (const field of ['logits', 'act_logits']) {
    const want = flatten(a.outputs[field]);
    const got = flatten(b.outputs[field]);
    if (want.length !== got.length) {
      problems.push(name + '：' + field + ' 宽度不同（上游 ' + want.length + ' vs Rust ' + got.length + '）');
      continue;
    }
    for (let k = 0; k < want.length; k++) {
      const abs = Math.abs(got[k] - want[k]);
      const rel = abs / Math.max(Math.abs(want[k]), 1);
      checked++;
      if (abs > worstAbs) worstAbs = abs;
      if (rel > worstRel) worstRel = rel;
      if (abs > TOL_ABS && rel > TOL_REL) {
        outside++;
        if (outside <= 5) {
          console.error(
            '  ' + name + ': ' + field + '[' + k + '] got ' + got[k] + ' want ' + want[k] +
              ' (abs ' + abs.toExponential(3) + ', rel ' + rel.toExponential(3) + ')'
          );
        }
      }
    }
  }

  console.log(
    '[laya-decision-baseline-parity] ' + name + ' 输入逐位相同 ✔  ' +
      'reference_gemm=' + (a.reference_gemm || up.reference_gemm || '?')
  );
}

// The postprocess group: the same formula, so the probabilities must match.
if (Array.isArray(up.postprocess) && Array.isArray(rs.postprocess)) {
  if (up.postprocess.length !== rs.postprocess.length) {
    problems.push(
      'postprocess 组长度不同：上游 ' + up.postprocess.length + ' vs Rust ' + rs.postprocess.length
    );
  } else {
    for (let i = 0; i < rs.postprocess.length; i++) {
      const a = up.postprocess[i];
      const b = rs.postprocess[i];
      for (const field of ['expected_probs', 'expected_act_probs']) {
        const want = flatten(a[field]);
        const got = flatten(b[field]);
        if (want.length !== got.length) {
          problems.push(b.name + '：' + field + ' 宽度不同');
          continue;
        }
        for (let k = 0; k < want.length; k++) {
          const abs = Math.abs(got[k] - want[k]);
          checked++;
          if (abs > worstAbs) worstAbs = abs;
          const rel = abs / Math.max(Math.abs(want[k]), 1);
          if (abs > TOL_ABS && rel > TOL_REL) {
            outside++;
          }
        }
      }
    }
  }
}

console.log(
  '[laya-decision-baseline-parity] checked=' + checked +
    ' max_abs=' + worstAbs.toExponential(6) +
    ' worst_relative=' + worstRel.toExponential(6) +
    ' (绝对 ≤ ' + TOL_ABS.toExponential(1) + ' 且 相对 ≤ ' + TOL_REL.toExponential(1) + ')'
);

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
if (outside > 0) {
  console.error('FAIL：' + outside + ' 处超出容差');
  process.exit(1);
}
console.log('OK：Rust 基准与上游锚点逐值一致（输入逐位相同 ＋ 数值在容差内）');
process.exit(0);
