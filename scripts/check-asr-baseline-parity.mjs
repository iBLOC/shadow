#!/usr/bin/env node
// **基准的对账闸**（ASR 族）—— Rust 产出的基准 vs 上游产出的锚点，逐条**词级**对照。
//
// ## 为什么有这道闸
//
// 上游 transformers 的 Whisper 是 **Python** 实现 ⇒ ⇒ 「与上游一致」需要一份
// **由上游产生**的锚点 ⇒ ⇒ 但**基准的产生器不必是 Python**：
// neuron's examples/whisper_ref_forward.rs 是一份**独立的 Rust 实现**（自己写
// log-mel 特征、encoder、decoder、贪心解码、GPT-2 BPE；**不碰产品代码、不碰
// candle_transformers**）⇒ ⇒ 于是形成三段：
//
//   上游 Python（真身）──一次性──▶ fixtures/neuron-asr-upstream-golden.json
//                                        （**锚点，入仓，不再由任何生成器覆盖**）
//   Rust 独立实现 ─────────────▶ fixtures/neuron-asr-rust-golden.json
//                                        （**Rust 产出的基准**）
//   本闸 ────────────────────▶ 两份**逐条词级对账**
//
// ⇒ ⇒ 好处：pipeline 全面 Rust 化（仓里这一族不再需要 Python 环境），而与上游
// 的链接**不是靠「以后还跑 Python」**，是靠**这份一次性对账的读数**焊死的。
//
// ⚠️ **锚点那份文件不许被 Rust 工具覆盖**（它是上游真身的记录）—— Rust 工具写的
// 是另一份（neuron-asr-rust-golden.json）⇒ ⇒ 两份都在，对账才有意义。
//
// ## 口径：**词级**对照，但**默认严格**（逐词全等）
//
// ⚠️ **这一条闸比的是「Rust 独立实现」对「上游锚点」** ⇒ ⇒ 它**不是**在比
//   「产品的 candle 腿」对「上游」⇒ ⇒ 那条比较住在
//   **neuron/tests/asr_upstream_parity.rs**，口径是**宽松**的（允许差 1 个词），
//   因为那两套实现**确实**会在个别词上不同 —— 上游 transformers 给
//   "The tribal **thief** then called for the boy …"，neuron's candle 腿给
//   "The tribal **chief** then called for the boy …" ⇒ ⇒ 那是**解码口径差**，
//   不是「算错」。
//
// ⚠️ **但那条宽松口径不该被搬到这里** —— 本闸比的是**两份本该逐字相同的**东西：
//   上游 transformers 的转写 与 一份**独立重写**的 Rust 实现 ⇒ ⇒ 今天实测
//   **四条全为 diff=0**（tiny/en 17 词、tiny/zh 6 词、base/en 16 词、base/zh 4 词，
//   逐词全等）⇒ ⇒ 那就没有理由留「差 1 个词」的余量 ⇒ ⇒ **默认判据＝逐词全等**。
//   （**实测**：把 base/en 换掉 1 个词后，默认口径当场红；用 `--tolerant`
//   才放行 ⇒ ⇒ 那条余量还在，但它**默认不生效**。）
//
// ⚠️ **为什么不许用「包含」这种松口径** ⇒ ⇒ 「上游句子是本支的子串」在语音识别里
// 几乎总是真的 ⇒ ⇒ 那样这条判据**恒绿** ⇒ ⇒ 空检。
//
// 用法：
//   node scripts/check-asr-baseline-parity.mjs            # 默认：逐词全等
//   node scripts/check-asr-baseline-parity.mjs --tolerant # 宽松：允许差 ≤1 词
//
// 退出码：0＝对得上；1＝对不上；2＝判不了（文件不在／读不出来）。

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const UPSTREAM = resolve(REPO, 'fixtures', 'neuron-asr-upstream-golden.json');
const RUST = resolve(REPO, 'fixtures', 'neuron-asr-rust-golden.json');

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

/**
 * **词级对照** —— 返回 (词数, 差异词数, 共同词数, 左侧词数, 右侧词数)。
 *
 * ⚠️ 口径与 neuron/tests/asr_upstream_parity.rs 的 word_diff 一致：先按非字母数字
 * 切词（Unicode 感知：Rust 的 char::is_alphanumeric 覆盖 CJK）⇒ ⇒ 标点差异不算
 * 差异 ⇒ ⇒ 只看**词**这一层。
 */
function wordDiff(a, b) {
  const words = (s) =>
    String(s)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 0)
      .map((w) => w.toLowerCase());
  const wa = words(a);
  const wb = words(b);
  const n = Math.max(wa.length, wb.length);
  let diff = 0;
  let same = 0;
  for (let i = 0; i < n; i++) {
    if (wa[i] !== undefined && wb[i] !== undefined && wa[i] === wb[i]) same += 1;
    else diff += 1;
  }
  return { n, diff, same, lenA: wa.length, lenB: wb.length };
}

// ⚠️ `--tolerant`：把判据放宽到「允许差 ≤1 个词」⇒ ⇒ **默认不开**。
const TOLERANT = process.argv.includes('--tolerant');

const up = readJson(UPSTREAM, '上游锚点');
const rs = readJson(RUST, 'Rust 基准');

const upModels = up.models || {};
const rsModels = rs.models || {};
const ids = Object.keys(upModels);
if (!ids.length) die2('上游锚点里没有模型条目');

const problems = [];
for (const id of ids) {
  const upRow = upModels[id] || {};
  const rsRow = rsModels[id];
  if (!rsRow) {
    problems.push(id + '：Rust 基准里没有这一枚');
    continue;
  }
  const samples = Object.keys(upRow);
  if (!samples.length) {
    problems.push(id + '：上游锚点里这一枚没有语种条目');
    continue;
  }
  for (const sample of samples) {
    const upstreamText = upRow[sample];
    const rustText = rsRow[sample];
    if (typeof rustText !== 'string') {
      problems.push(id + '/' + sample + '：Rust 基准里没有这一条');
      continue;
    }
    const { n, diff, same, lenA, lenB } = wordDiff(upstreamText, rustText);
    // ⚠️ **默认逐词全等**（diff 必须 0）⇒ ⇒ 宽松口径（≤1 词，且共同词过半）
    //   **只给 `--tolerant`** ⇒ ⇒ 那条余量是**产品的 candle 腿**那一对比较的口径，
    //   不是本闸这一对的。
    const ok = TOLERANT
      ? n > 0 && lenA === lenB && diff <= 1 && same * 2 >= n
      : n > 0 && lenA === lenB && diff === 0;
    console.log(
      '[asr-baseline-parity] ' +
        id +
        '/' +
        sample +
        ' words=' +
        n +
        ' diff=' +
        diff +
        ' same=' +
        same +
        ' (上游 ' +
        lenA +
        ' 词 / 本支 ' +
        lenB +
        ' 词) => ' +
        (ok ? 'OK' : 'FAIL')
    );
    console.log('    上游：' + upstreamText);
    console.log('    本支：' + rustText);
    if (!ok) {
      problems.push(
        id +
          '/' +
          sample +
          '：' +
          (TOLERANT
            ? '词数 ' +
              lenB +
              ' ≠ 上游的 ' +
              lenA +
              '，或差异 ' +
              diff +
              ' > 1，或共同词没过半（' +
              same +
              '/' +
              n +
              '）'
            : '词数 ' +
              lenB +
              ' ≠ 上游的 ' +
              lenA +
              '，或逐词不等（差异 ' +
              diff +
              ' 个词，严格口径要求 0）')
      );
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log(
  TOLERANT
    ? 'OK：Rust 基准与上游锚点逐条词级对得上（宽松口径：词数相同 ＋ 差异 ≤ 1 ＋ 共同词过半）'
    : 'OK：Rust 基准与上游锚点逐条**逐词全等**（词数相同 ＋ 差异 0）'
);
process.exit(0);
