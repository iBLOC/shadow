#!/usr/bin/env node
// **基准的对账闸**（Laya prompt grammar 族）—— Rust 产出的基准 vs 上游产出的锚点，逐值比。
//
// ## 为什么有这道闸
//
// Laya prompt grammar 这一族的上游是 **Python** 实现（已安装的 laya 0.3.20
// 包，laya/common.py：serialize_state / render_criterion /
// render_options / build_sequence）⇒ ⇒ 「与上游逐值一致」需要一个
// **由上游产生**的锚点 ⇒ ⇒ 但**基准的产生器不必是 Python**：neuron's
// examples/laya_prompt_ref.rs 是一份**独立的 Rust 实现**（自己写
// serialize_state / render_criterion / render_options / build_sequence /
// normalise，**不碰产品代码**，连 src/decision/prompt.rs 都没 import）。
//
// ⇒ ⇒ 于是形成三段：
//   上游 Python（真身）──一次性──▶ neuron/tests/fixtures/laya_prompt_golden.json
//                                        （**锚点，入仓，不再由任何生成器覆盖**）
//   Rust 独立实现 ─────────────▶ neuron/tests/fixtures/laya_prompt_rust_golden.json
//                                        （**Rust 产出的基准**）
//   本闸 ────────────────────▶ 两份**逐值对账**
//
// ⇒ ⇒ 好处：pipeline 全面 Rust 化（仓里不再需要 Python 环境），而与上游的链接
// **不是靠「以后还跑 Python」**，是靠**这份一次性对账的读数**焊死的。
//
// ⚠️ **锚点那份文件不许被 Rust 工具覆盖**（它是上游真身的记录）—— Rust 工具写的是
// 另一份（laya_prompt_rust_golden.json）⇒ ⇒ 两份都在，对账才有意义。
//
// ## 容差口径：为什么是**严格相等**而不是容差
//
// 这一族的四个字段（rendered_options / state_text / input_ids /
// marker_pos）全是**离散值**：文本与整数 id ⇒ ⇒ 「差 0.5 个 token」这种
// 说法在这族里**不存在** ⇒ ⇒ 判定必须是**逐字符 / 逐 id 全等** ⇒ ⇒
// **不设容差**（浮点那套容差尺子在这一族是错的尺子）。
//
// ## 用法
//
//   node scripts/check-laya-prompt-baseline-parity.mjs
//   node scripts/check-laya-prompt-baseline-parity.mjs --neuron C:\Projects\iBLOC\neuron
//
// 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来／JSON 解析失败）。

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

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

// The neuron repo holds both files: the upstream anchor (produced by the
// installed Python laya package) and the Rust baseline (produced by
// examples/laya_prompt_ref.rs).
let NEURON = resolve(REPO, '..', 'neuron');
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--neuron' && argv[i + 1]) {
    NEURON = resolve(argv[i + 1]);
    i++;
  } else {
    console.error('unknown argument: ' + argv[i]);
    process.exit(2);
  }
}

const UPSTREAM = resolve(NEURON, 'tests', 'fixtures', 'laya_prompt_golden.json');
const RUST = resolve(NEURON, 'tests', 'fixtures', 'laya_prompt_rust_golden.json');

// The four discrete fields this family compares. Discrete values => strict
// equality, no tolerance.
const FIELDS = ['rendered_options', 'state_text', 'input_ids', 'marker_pos'];

const up = readJson(UPSTREAM, '上游锚点');
const rs = readJson(RUST, 'Rust 基准');

const upCases = up && Array.isArray(up.cases) ? up.cases : null;
const rsCases = rs && Array.isArray(rs.cases) ? rs.cases : null;
if (!upCases) die2('上游锚点里没有 cases 数组');
if (!rsCases) die2('Rust 基准里没有 cases 数组');
if (!upCases.length) die2('上游锚点里没有 case');

const problems = [];

// ---- case 名单与顺序 -----------------------------------------------------
if (upCases.length !== rsCases.length) {
  problems.push(
    'case 数量不一致：上游 ' + upCases.length + ' vs Rust ' + rsCases.length
  );
}
const n = Math.min(upCases.length, rsCases.length);
for (let i = 0; i < n; i++) {
  const a = upCases[i] && upCases[i].name;
  const b = rsCases[i] && rsCases[i].name;
  if (a !== b) {
    problems.push(
      'case #' + (i + 1) + ' 名单/顺序不一致：上游 ' + JSON.stringify(a) +
        ' vs Rust ' + JSON.stringify(b)
    );
  }
}

// ---- 逐 case 逐字段 ------------------------------------------------------
function sameValue(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

for (let i = 0; i < n; i++) {
  const a = upCases[i];
  const b = rsCases[i];
  const name = (b && b.name) || (a && a.name) || ('#' + (i + 1));
  if (!a || !b) continue;
  for (const field of FIELDS) {
    if (!(field in a)) {
      problems.push(name + '：上游锚点里没有字段 ' + field);
      continue;
    }
    if (!(field in b)) {
      problems.push(name + '：Rust 基准里没有字段 ' + field);
      continue;
    }
    if (!sameValue(a[field], b[field])) {
      problems.push(
        name + '：' + field + ' 与上游不一致 —— 上游 ' +
          JSON.stringify(a[field]) + ' vs Rust ' + JSON.stringify(b[field])
      );
    }
  }
}

console.log(
  '[laya-prompt-baseline-parity] cases=' + rsCases.length +
    ' fields=' + FIELDS.join('/') +
    ' 口径=严格相等（离散值，不设容差）'
);

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log('OK：Rust 基准与上游锚点逐值一致（' + rsCases.length + ' 个 case，严格相等）');
process.exit(0);
