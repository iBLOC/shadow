#!/usr/bin/env node
// **基准的对账闸**（向量化族）—— Rust 产出的基准 vs 上游产出的锚点，逐值比。
//
// ## 为什么有这道闸
//
// 上游 sentence-transformers / transformers 是 **Python** 实现 ⇒ ⇒ 「与上游逐值
// 一致」需要一个**由上游产生**的锚点 ⇒ ⇒ 但**基准的产生器不必是 Python**：
// neuron's examples/bert_ref_forward.rs 是一份**独立的 Rust 实现**（朴素算术，
// 不复用产品代码、连 candle 的 BertModel 也没用）。
//
// ⇒ ⇒ 于是形成三段：
//   上游 Python（真身）──一次性──▶ fixtures/neuron-embedding-upstream-golden.json
//                                        （**锚点，入仓，不再由任何生成器覆盖**）
//   Rust 独立实现 ─────────────▶ fixtures/neuron-embedding-rust-golden.json
//                                        （**Rust 产出的基准**）
//   本闸 ────────────────────▶ 两份**逐值对账**
//
// ⇒ ⇒ 好处：pipeline 全面 Rust 化（仓里不再需要 Python 环境），而与上游的链接
// **不是靠「以后还跑 Python」**，是靠**这份一次性对账的读数**焊死的。
//
// ⚠️ **锚点那份文件不许被 Rust 工具覆盖**（它是上游真身的记录）—— Rust 工具写的是
// 另一份（neuron-embedding-rust-golden.json）⇒ ⇒ 两份都在，对账才有意义。
//
// 用法：
//   node scripts/check-embedding-baseline-parity.mjs
//
// 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来）。

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const UPSTREAM = resolve(REPO, 'fixtures', 'neuron-embedding-upstream-golden.json');
const RUST = resolve(REPO, 'fixtures', 'neuron-embedding-rust-golden.json');
const TOL = 5e-3;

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

const up = readJson(UPSTREAM, '上游锚点');
const rs = readJson(RUST, 'Rust 基准');

const problems = [];
const ids = Object.keys(up.models || {});
if (!ids.length) die2('上游锚点里没有模型条目');

for (const id of ids) {
  const a = up.models[id];
  const b = rs.models && rs.models[id];
  if (!b) {
    problems.push(id + '：Rust 基准里没有这一枚');
    continue;
  }
  if (a.dim !== b.dim) {
    problems.push(id + '：维度 ' + b.dim + ' ≠ 上游的 ' + a.dim);
    continue;
  }
  if (a.pooling !== b.pooling) {
    problems.push(id + '：池化口径 ' + b.pooling + ' ≠ 上游的 ' + a.pooling);
    continue;
  }
  if (!Array.isArray(b.vector) || b.vector.length !== a.vector.length) {
    problems.push(id + '：向量长度与上游不一致');
    continue;
  }
  let maxd = 0;
  let argmax = -1;
  for (let i = 0; i < a.vector.length; i++) {
    const d = Math.abs(a.vector[i] - b.vector[i]);
    if (d > maxd) {
      maxd = d;
      argmax = i;
    }
  }
  console.log(
    '[embedding-baseline-parity] ' +
      id +
      ' dim=' +
      a.dim +
      ' pooling=' +
      a.pooling +
      ' max|diff|=' +
      maxd +
      ' @' +
      argmax
  );
  if (!(maxd <= TOL)) {
    problems.push(id + '：与上游逐值最大差 ' + maxd + ' 超 ' + TOL + '（Rust 独立实现与上游分叉）');
  }
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log('OK：Rust 基准与上游锚点逐值一致（容差 ' + TOL + '）');
process.exit(0);
