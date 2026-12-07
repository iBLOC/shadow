#!/usr/bin/env node
// **基准的对账闸**（Qwen3-ASR 族）—— Rust 产出的基准 vs 上游产出的锚点，逐条对账。
//
// ## 为什么有这道闸
//
// 上游 transformers 的 Qwen3-ASR 是 **Python** 实现 ⇒ ⇒ 「与上游一致」需要一个
// **由上游产生**的锚点 ⇒ ⇒ 但**基准的产生器不必是 Python**：
// neuron 的 examples/qwen3asr_ref_forward.rs 是一份**独立的 Rust 实现**
// （AuT 音频塔 + 多模态投影器 + Qwen3 0.6B 自回归解码全部自己写，
// 不碰产品代码、不碰 candle-transformers 的模型塔、不碰 llama.cpp）。
//
// ⇒ ⇒ 于是形成三段：
//   上游 Python（真身）──一次性──▶ fixtures/neuron-qwen3asr-upstream-golden.json
//                                        （**锚点，入仓，不再由任何生成器覆盖**）
//   Rust 独立实现 ─────────────▶ fixtures/neuron-qwen3asr-rust-golden.json
//                                        （**Rust 产出的基准**）
//   本闸 ────────────────────▶ 两份**逐条对账**
//
// ⇒ ⇒ 好处：pipeline 全面 Rust 化（仓里这一族不再需要 Python 环境），
// 而与上游的链接**不是靠「以后还跑 Python」**，是靠**这份一次性对账的读数**焊死的。
//
// ⚠️ **锚点那份文件不许被 Rust 工具覆盖**（它是上游真身的记录）—— Rust 工具写的是
// 另一份（neuron-qwen3asr-rust-golden.json）⇒ ⇒ 两份都在，对账才有意义。
//
// ## 判定口径（**默认逐词全等**）
//
// 模型先出语言再出转写：language <NAME><asr_text>transcript。
//   * language 段：**严格相等**（语种判错就是错）。
//   * asr_text 段：**默认逐词全等**（词数相同 ＋ 每个词都相同 ⇒ ⇒ 差异必须 0）。
//
// ⚠️ **为什么默认是严格的那一档**（2026-12-07 实测）：本闸比的是「**Rust 独立实现**」
//   对「**上游锚点**」⇒ ⇒ 两份本该逐字相同 ⇒ ⇒ 今天实测 en 16 词／zh 1 词，
//   **差异 0** ⇒ ⇒ 那就没有理由留余量 ⇒ ⇒ 宽松口径（允许差 ≤1 词）**收进
//   `--tolerant`**（它量的是**另一对比较**：产品的 llamacpp 腿对上游，住在
//   neuron/tests/qwen3_asr_upstream_parity.rs —— 那一对确实会差一个词）。
//   ⇒ ⇒ 与 ASR（Whisper）族那道闸**同一口径**（别让两族各用一把尺子）。
//
// 用法：
//   node scripts/check-qwen3asr-baseline-parity.mjs            # 默认：逐词全等
//   node scripts/check-qwen3asr-baseline-parity.mjs --tolerant # 宽松：允许差 ≤1 词
//
// 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来）。

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const UPSTREAM = resolve(REPO, 'fixtures', 'neuron-qwen3asr-upstream-golden.json');
const RUST = resolve(REPO, 'fixtures', 'neuron-qwen3asr-rust-golden.json');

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

// 拆 language <NAME><asr_text>transcript —— 与仓内判据同一套口径。
function splitReply(raw) {
  const body = String(raw || '')
    .trim()
    .trimStart('<|im_start|>assistant')
    .trimEnd('<|im_end|>')
    .trim();
  const i = body.indexOf('<asr_text>');
  if (i < 0) return { language: null, text: body };
  const prefix = body.slice(0, i).trim();
  const text = body.slice(i + '<asr_text>'.length).trim();
  const m = /^language\s+(.*)$/.exec(prefix);
  const name = m ? m[1].trim() : '';
  return { language: name === '' ? null : name, text };
}

function words(s) {
  return String(s || '').split(/\s+/).filter((w) => w.length > 0);
}

// 词级口径：词数相同 ＋ 差异词 ≤ 1 ＋ 共同词占多数。
function wordParity(a, b) {
  const wa = words(a);
  const wb = words(b);
  if (wa.length !== wb.length) {
    return {
      ok: false,
      why: 'word count differs: upstream ' + wa.length + ' words vs rust ' + wb.length + ' words',
    };
  }
  let diff = 0;
  let same = 0;
  for (let i = 0; i < wa.length; i++) {
    if (wa[i] === wb[i]) same++;
    else diff++;
  }
  // ⚠️ **默认逐词全等**（差异必须 0）；宽松口径（≤1 词且共同词过半）只给
  //   `--tolerant` ⇒ ⇒ 那条余量是**产品的 llamacpp 腿**那一对比较的口径。
  if (TOLERANT) {
    if (diff > 1) {
      return { ok: false, why: diff + ' differing words (at most 1 is allowed)' };
    }
    if (same * 2 < wa.length) {
      return { ok: false, why: 'shared words are not the majority: ' + same + '/' + wa.length };
    }
  } else if (diff !== 0) {
    return { ok: false, why: diff + ' differing words (strict mode requires 0)' };
  }
  return { ok: true, count: wa.length, diff, same };
}

// ⚠️ `--tolerant`：把判据放宽到「允许差 ≤1 个词」⇒ ⇒ **默认不开**。
const TOLERANT = process.argv.includes('--tolerant');

const up = readJson(UPSTREAM, '上游锚点');
const rs = readJson(RUST, 'Rust 基准');

const upResults = up && up.results;
if (!upResults || typeof upResults !== 'object') die2('上游锚点里没有 results');
const rsResults = rs && rs.results;
if (!rsResults || typeof rsResults !== 'object') die2('Rust 基准里没有 results');

const keys = Object.keys(upResults);
if (!keys.length) die2('上游锚点里没有语种条目');

const problems = [];
for (const key of keys) {
  const upRaw = upResults[key];
  const rsRaw = rsResults[key];
  if (typeof rsRaw !== 'string') {
    problems.push(key + '：Rust 基准里没有这一条');
    continue;
  }
  const a = splitReply(upRaw);
  const b = splitReply(rsRaw);

  // ① language 段：严格相等
  const langOk = a.language === b.language;
  console.log(
    '[qwen3asr-baseline-parity] ' +
      key +
      ' language upstream=' +
      JSON.stringify(a.language) +
      ' rust=' +
      JSON.stringify(b.language) +
      ' => ' +
      (langOk ? 'OK' : 'DIFF')
  );
  if (!langOk) {
    problems.push(
      key + '：language 不一致（上游 ' + JSON.stringify(a.language) + ' vs Rust ' + JSON.stringify(b.language) + '）'
    );
  }

  // ② asr_text 段：词级口径
  const p = wordParity(a.text, b.text);
  if (p.ok) {
    console.log(
      '[qwen3asr-baseline-parity] ' + key + ' asr_text words=' + p.count + ' diff=' + p.diff + ' same=' + p.same + ' => OK'
    );
  } else {
    console.log('[qwen3asr-baseline-parity] ' + key + ' asr_text => FAIL：' + p.why);
    problems.push(key + '：' + p.why);
  }
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log(
  TOLERANT
    ? 'OK：Rust 基准与上游锚点逐条对得上（language 严格相等 ＋ asr_text 宽松词级）'
    : 'OK：Rust 基准与上游锚点逐条对得上（language 严格相等 ＋ asr_text 逐词全等）'
);
process.exit(0);
