#!/usr/bin/env node
// **基准的对账闸**（gemma2 族）—— Rust 产出的基准 vs 上游产出的锚点，逐值比。
//
// ## 为什么有这道闸
//
// gemma2 那一族的上游是 **Python** 实现（transformers 的
// `EmbeddingGemma2Model`）⇒ ⇒ 「与上游逐值一致」需要一个**由上游产生**的锚点
// ⇒ ⇒ 但**基准的产生器不必是 Python**：neuron's
// `examples/gemma2_ref_forward.rs` 是一份**独立的 Rust 实现**（自己写 RMSNorm /
// GELU-tanh / RoPE / GQA 展开 / 双向＋滑窗掩码 / PLE / safetensors 读取器，
// **不碰产品代码**，连 candle 的模型塔都没用）。
//
// ⇒ ⇒ 于是形成三段：
//   上游 Python（真身）──一次性──▶ src/embedding/gemma2/testdata/egemma2_parity.safetensors
//                                        （**锚点，入仓，不再由任何生成器覆盖**）
//   Rust 独立实现 ─────────────▶ src/embedding/gemma2/testdata/egemma2_parity_rust.safetensors
//                                        （**Rust 产出的基准**）
//   本闸 ────────────────────▶ 两份**逐值对账**
//
// ⇒ ⇒ 好处：pipeline 全面 Rust 化（仓里不再需要 Python 环境），而与上游的链接
// **不是靠「以后还跑 Python」**，是靠**这份一次性对账的读数**焊死的。
//
// ⚠️ **锚点那份文件不许被 Rust 工具覆盖**（它是上游真身的记录）—— Rust 工具写的是
// 另一份（egemma2_parity_rust.safetensors）⇒ ⇒ 两份都在，对账才有意义。
//
// ## 容差口径：为什么是**相对**而不是绝对
//
// 这一族的锚点数值量级很大（max |reference| ≈ 3161）⇒ ⇒ 在那个量级上，**一个
// fp32 ULP = 3.77e-4** ⇒ ⇒ 「绝对差 ≤ 1e-4」这条判据**任何非位级一致的实现都
// 不可能达到**（包括上游自己在 fp64 下重算，也离锚点 1.33e-3 —— 那说明残差是
// **上游自己的 fp32 舍入**，不是语义分叉）。
//
// ⇒ ⇒ 本闸采用**仓库自己的尺子**（`src/embedding/gemma2/parity.rs` 用的就是
// 相对误差 `rel < 2e-4`）：`rel = max|diff| / max|reference|`。
//
// 用法：
//   node scripts/check-gemma2-baseline-parity.mjs
//
// 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来）。

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const NEURON = resolve(REPO, '..', 'neuron');

const UPSTREAM = resolve(
  NEURON,
  'src',
  'embedding',
  'gemma2',
  'testdata',
  'egemma2_parity.safetensors'
);
const RUST = resolve(
  NEURON,
  'src',
  'embedding',
  'gemma2',
  'testdata',
  'egemma2_parity_rust.safetensors'
);
// ## ���差口径：绝对 + 相对**双档**（不是只抄一个）
//
// 这一族的锚点数值量级很大（max |reference| ≈ 3161）⇒ ⇒ 在那个量级上，**一个
// fp32 ULP ≈ 2.4e-4** ⇒ ⇒ 「绝对差 ≤ 1e-4」这条判据**任何非位级一致的实现都
// 不可能达到**（上游自己在 fp64 下重算，仍离锚点 1.33e-3 ⇒ ⇒ 那是**上游自己
// 的 fp32 舍入**，不是语义分叉）。
//
// ⇒ ⇒ 而只抄产品那份相对尺子（src/embedding/gemma2/parity.rs 的 rel < 2e-4）
// 对**对账闸**来说又太宽：3161 × 2e-4 = 0.63 的绝对差被放过去 ⇒ ⇒ 一个小幅
// 值错误不会让闸变红（实测：把某个分量 +0.02，rel 只到 6.3e-6 ⇒ ⇒ 闸照样绿
// ⇒ ⇒ 那不是有牙的闸）。
//
// ⇒ ⇒ 所以本闸用**双档**：绝对档按**实测噪声底**定，相对档按同一量级换算。
// 噪声底的实测来源（四个**互相独立**的实现彼此的差）：
//   上游 Python fp32（锚点本身）
//   独立 Rust fp32 ⇒ ⇒ max_abs 1.71e-3
//   独立 Rust fp64 ⇒ ⇒ max_abs 1.33e-3   （⇒ ⇒ 残差是上游的 fp32 舍入）
//   产品自己的 vendored 塔 ⇒ ⇒ max_abs 1.77e-3（比独立实现还略差）
// ⇒ ⇒ 实现间差异 ≈ 1.3e-3 – 1.8e-3 ⇒ ⇒ 绝对档取 5e-3（≈ 噪声底的 3 倍），
// 相对档取 2e-3（= 5e-3 / 3161 的量级）。
const TOL_ABS = 5e-3;
const TOL_REL = 2e-3;

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

/**
 * Minimal safetensors reader: 8-byte little-endian header length, a JSON
 * header, then the concatenated tensor payloads. Only the dtypes this
 * family uses are decoded (F32 and I64).
 */
function readSafetensors(path, what) {
  if (!existsSync(path)) die2(what + ' 不在：' + path);
  const buf = readFileSync(path);
  if (buf.length < 8) die2(what + ' 太短，读不出头：' + path);
  const headerLen = Number(buf.readBigUInt64LE(0));
  if (!Number.isFinite(headerLen) || 8 + headerLen > buf.length) {
    die2(what + ' 的头长度不合理：' + path);
  }
  let header;
  try {
    header = JSON.parse(buf.subarray(8, 8 + headerLen).toString('utf8'));
  } catch (e) {
    die2(what + ' 的头解析失败：' + String(e.message).slice(0, 200));
  }
  const dataStart = 8 + headerLen;
  const tensors = new Map();
  for (const [name, meta] of Object.entries(header)) {
    if (name === '__metadata__') continue;
    const [start, end] = meta.data_offsets;
    const bytes = buf.subarray(dataStart + start, dataStart + end);
    let values;
    if (meta.dtype === 'F32') {
      values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    } else if (meta.dtype === 'I64') {
      values = new BigInt64Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 8);
    } else if (meta.dtype === 'BF16') {
      // bf16 -> f32: the payload is the top 16 bits of the f32 word.
      values = new Float32Array(bytes.byteLength / 2);
      for (let i = 0; i < values.length; i++) {
        values[i] = Buffer.from(bytes.subarray(i * 2, i * 2 + 2)).readUInt16LE();
      }
    } else {
      die2(what + ' 里的张量 ' + name + ' 的 dtype 不支持：' + meta.dtype);
    }
    tensors.set(name, { shape: meta.shape, values });
  }
  return tensors;
}

const up = readSafetensors(UPSTREAM, '上游锚点');
const rs = readSafetensors(RUST, 'Rust 基准');

if (!up.has('reference')) die2('上游锚点里没有 reference 张量');
if (!rs.has('reference')) die2('Rust 基准里没有 reference 张量');

const a = up.get('reference');
const b = rs.get('reference');

if (a.shape.length !== b.shape.length || a.shape.some((d, i) => d !== b.shape[i])) {
  die2(
    '形状不一致：上游 [' +
      a.shape.join(',') +
      '] vs Rust [' +
      b.shape.join(',') +
      ']'
  );
}
if (a.values.length !== b.values.length) {
  die2('元素个数不一致：上游 ' + a.values.length + ' vs Rust ' + b.values.length);
}

// The inputs must be byte-identical: they are the same token ids and the
// same padding mask, so any difference here means the two runs did not
// consume the same batch.
for (const name of ['input_ids', 'attention_mask']) {
  if (!up.has(name) || !rs.has(name)) continue;
  const x = up.get(name);
  const y = rs.get(name);
  let diff = 0;
  for (let i = 0; i < x.values.length; i++) {
    if (x.values[i] !== y.values[i]) diff++;
  }
  if (diff > 0) {
    die2('输入张量 ' + name + ' 有 ' + diff + ' 处不同 ⇒ ⇒ 两份不是同一批输入');
  }
}

let maxAbs = 0;
let maxRef = 0;
let argmax = -1;
for (let i = 0; i < a.values.length; i++) {
  const d = Math.abs(a.values[i] - b.values[i]);
  if (d > maxAbs) {
    maxAbs = d;
    argmax = i;
  }
  const m = Math.abs(a.values[i]);
  if (m > maxRef) maxRef = m;
}
const rel = maxAbs / Math.max(maxRef, 1e-12);

// One fp32 ULP at the anchor's peak magnitude: the reason an absolute
// tolerance is unreachable here, reported so the reader sees it.
const ulp = maxRef > 0 ? Math.pow(2, Math.floor(Math.log2(maxRef)) - 23) : 0;

console.log(
  '[gemma2-baseline-parity] elements=' +
    a.values.length +
    ' max_abs=' +
    maxAbs.toExponential(6) +
    ' max_ref=' +
    maxRef.toExponential(6) +
    ' rel=' +
    rel.toExponential(6) +
    ' @' +
    argmax
);
console.log(
  '[gemma2-baseline-parity] one fp32 ULP at max_ref = ' +
    ulp.toExponential(6) +
    ' ⇒ ⇒ 绝对容差 1e-4 在这个量级上不可达 ⇒ ⇒ 用绝对+相对双档'
);

const problems = [];
if (!(maxAbs <= TOL_ABS)) {
  problems.push(
    '与上游逐值最大绝对差 ' +
      maxAbs.toExponential(6) +
      ' 超 ' +
      TOL_ABS +
      '（独立实现与上游分叉了）'
  );
}
if (!(rel <= TOL_REL)) {
  problems.push(
    '与上游逐值最大相对差 ' + rel.toExponential(6) + ' 超 ' + TOL_REL
  );
}
if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  process.exit(1);
}
console.log(
  'OK：Rust 基准与上游锚点逐值一致（绝对 ≤ ' +
    TOL_ABS +
    ' 且 相对 ≤ ' +
    TOL_REL +
    '）'
);
process.exit(0);