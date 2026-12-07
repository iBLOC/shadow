#!/usr/bin/env node
// **基准的对账闸**（MOSS-Image 族）—— Rust 产出的基准 vs 上游产出的锚点，逐值比。
//
// ## 为什么有这道闸
//
// 上游 MOSS-Image 的两个真身都是 **Python**：
//
//   * GDN chunk kernel —— transformers.models.qwen3_5.modeling_qwen3_5::torch_chunk_gated_delta_rule；
//   * DiT —— 模型仓 OpenMOSS-Team/MOSS-Image-Base 里的 pipeline_moss_image.py::MOSSImageTransformer。
//
// ⇒ ⇒ 「与上游逐值一致」需要一个**由上游产生**的锚点 ⇒ ⇒ 但**基准的产生器不必是
// Python**：neuron's examples/moss_ref_forward.rs 是一份**独立的 Rust 实现**
// （不引用任何产品代码、不碰 src/imagegen/ 下的 candle 移植，连 candle 都没用）。
//
// ⇒ ⇒ 于是形成三段：
//   上游 Python（真身）──一次性──▶ neuron/src/imagegen/moss_image/testdata/moss_*_parity.safetensors
//                                        （**锚点，入仓，不再由任何生成器覆盖**）
//   Rust 独立实现 ─────────────▶ …/moss_*_parity_rust.safetensors（**Rust 产出的基准**）
//   本闸 ────────────────────▶ 两份**逐值对账**
//
// ⚠️ **锚点那份文件不许被 Rust 工具覆盖**（它是上游真身的记录）—— Rust 工具写的是
// 另一份 ⇒ ⇒ 两份都在，对账才有意义。
//
// ## 容差口径
//
// 与 neuron 仓 src/imagegen/moss_image/parity.rs **同口径**：参考量级取
// max|上游值|，判据是 **相对误差** max|diff| / max|上游值| < 1e-4。
// （上游夹具是 fp32 CPU PyTorch 跑的，neuron 自己跑的是 candle 的 fp32 CPU 后端，
//  两者只差在求和顺序上 ⇒ ⇒ 必须是相对容差；绝对容差会被夹具的数值量级带偏。）
//
// 用法：
//   node scripts/check-moss-baseline-parity.mjs
//
// 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来）。

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const NEURON = resolve(REPO, '..', 'neuron');
const TESTDATA = resolve(NEURON, 'src', 'imagegen', 'moss_image', 'testdata');

// 与 neuron 仓 src/imagegen/moss_image/parity.rs 同口径的相对容差。
const TOL_REL = 1e-4;

const FAMILIES = [
  { name: 'gdn', upstream: 'moss_gdn_parity.safetensors', rust: 'moss_gdn_parity_rust.safetensors' },
  { name: 'dit', upstream: 'moss_dit_parity.safetensors', rust: 'moss_dit_parity_rust.safetensors' },
];

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

/** 最小 safetensors 读取器（只支持 F32；格式：8 字节头长 + JSON 头 + 数据段）。 */
function readSafeTensors(path, what) {
  if (!existsSync(path)) die2(what + ' 不在：' + path);
  let buf;
  try {
    buf = readFileSync(path);
  } catch (e) {
    die2(what + ' 读不出来：' + String(e.message).slice(0, 200));
  }
  if (buf.length < 8) die2(what + ' 太短，不是 safetensors：' + path);
  const headerLen = Number(buf.readBigUInt64LE(0));
  let header;
  try {
    header = JSON.parse(buf.toString('utf8', 8, 8 + headerLen));
  } catch (e) {
    die2(what + ' 的 JSON 头读不出来：' + String(e.message).slice(0, 200));
  }
  const base = 8 + headerLen;
  const out = new Map();
  for (const [name, meta] of Object.entries(header)) {
    if (name === '__metadata__') continue;
    if (meta.dtype !== 'F32') die2(what + ' 里的 ' + name + ' 不是 F32（是 ' + meta.dtype + '）');
    const [start, end] = meta.data_offsets;
    const count = (end - start) / 4;
    const data = new Float32Array(count);
    for (let i = 0; i < count; i++) data[i] = buf.readFloatLE(base + start + i * 4);
    out.set(name, { shape: meta.shape, data });
  }
  return out;
}

/** 与 parity.rs 同口径：max|diff| 与参考量级 max|上游值| 的比值。 */
function compare(a, b) {
  if (a.length !== b.length) return null;
  let maxAbs = 0;
  let maxRef = 0;
  let argmax = -1;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > maxAbs) {
      maxAbs = d;
      argmax = i;
    }
    const m = Math.abs(b[i]);
    if (m > maxRef) maxRef = m;
  }
  const rel = maxRef > 0 ? maxAbs / maxRef : maxAbs;
  return { maxAbs, maxRef, rel, argmax };
}

const problems = [];
for (const fam of FAMILIES) {
  const up = readSafeTensors(resolve(TESTDATA, fam.upstream), fam.name + ' 上游锚点');
  const rs = readSafeTensors(resolve(TESTDATA, fam.rust), fam.name + ' Rust 基准');

  for (const key of up.keys()) {
    if (!rs.has(key)) {
      problems.push(fam.name + '：Rust 基准里没有 ' + key);
      continue;
    }
    const a = up.get(key);
    const b = rs.get(key);
    if (a.shape.join(',') !== b.shape.join(',')) {
      problems.push(
        fam.name + '：' + key + ' 的形状 ' + b.shape.join('x') + ' ≠ 上游的 ' + a.shape.join('x')
      );
      continue;
    }
    const c = compare(b.data, a.data);
    if (c === null) {
      problems.push(fam.name + '：' + key + ' 的元素数与上游不一致');
      continue;
    }
    const flag = c.rel < TOL_REL ? 'OK ' : 'BAD';
    console.log(
      '[moss-baseline-parity] ' +
        fam.name +
        ' ' +
        flag +
        ' ' +
        key +
        ' max|diff|=' +
        c.maxAbs.toExponential(3) +
        ' |upstream|max=' +
        c.maxRef.toExponential(3) +
        ' rel=' +
        c.rel.toExponential(3) +
        ' @' +
        c.argmax
    );
    if (!(c.rel < TOL_REL)) {
      problems.push(
        fam.name +
          '：' +
          key +
          ' 与上游逐值相对误差 ' +
          c.rel.toExponential(3) +
          ' 超 ' +
          TOL_REL +
          '（Rust 独立实现与上游分叉）'
      );
    }
  }
  for (const key of rs.keys()) {
    if (!up.has(key)) {
      problems.push(fam.name + '：Rust 基准里多出 ' + key + '（上游锚点没有）');
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log('OK：Rust 基准与上游锚点逐值一致（相对容差 ' + TOL_REL + '）');
process.exit(0);
