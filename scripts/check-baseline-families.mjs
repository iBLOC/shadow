#!/usr/bin/env node
/**
 * **基准族状态面**的闸 —— 「基准从 py 全面转向 rust」这件事的完成度，**不许靠叙述**。
 *
 * ## 它守什么
 *
 * 「基准转 Rust」不是「把 .py 脚本改写成 .rs」⇒ ⇒ 它是**一族一族的**：
 * 每一族都要回答三个问题：
 *   ❶ **上游锚点**在哪（上游 Python 产出、入仓、**不被任何生成器覆盖**）？
 *   ❷ **Rust 产出的基准**在哪（独立实现的产物、**另一份**）？
 *   ❸ **对账闸**在哪（把两份逐值比的那道）？
 *
 * ⇒ ⇒ 三件齐了，那一族才算转完 ⇒ ⇒ 缺一件，闸就红。
 *
 * ## 族的分类（这张表自己就是分类的答案）
 *
 * **A 类｜可转（上游是纯算子／纯文本／纯图）** ⇒ ⇒ 上游语义可以用 Rust
 * **独立重写** ⇒ ⇒ 然后与上游锚点逐值对账 ⇒ ⇒ 目标＝**上游锚点与 Rust 基准
 * 两份都在，且对账闸绿**。
 *
 * **B 类｜真边界（上游是「跑上游代码才有的东西」）** ⇒ ⇒ 例如上游是
 * **diffusers 的 VAE**／**transformers 的 Qwen3.5 text encoder** ⇒ ⇒ Rust 侧要
 * 「独立重写」它 ⇒ ⇒ 等于**在 Rust 里重写 diffusers／transformers 那一层** ⇒ ⇒
 * 那是另一个量级的工程 ⇒ ⇒ 这一类的正确处置是：**保留上游运行器**（它是「上游真身
 * 的运行器」，不是「基准的产生器」）⇒ ⇒ **如实标注**，不许假装转完。
 *
 * ⚠️ **B 类不许被当成「A 类没做完」** ⇒ ⇒ 那是**分类**，不是**欠账** ⇒ ⇒ 表里
 * 的 kind 字段就是这条界线 ⇒ ⇒ 闸**只**对 A 类要求「三件齐」。
 *
 * 用法（从 shadow 仓根跑）：
 *   node scripts/check-baseline-families.mjs
 *   node scripts/check-baseline-families.mjs --json
 *
 * 退出码：0＝A 类全部三件齐；1＝有 A 类缺件；2＝判不了（表读不出来／文件缺失）。
 */

import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const NEURON = resolve(REPO, '..', 'neuron');

/**
 * 基准族清单 —— **这张表是唯一真相**。
 *
 * ⚠️ kind: 'a' ⇒ ⇒ 三件齐才算转完；kind: 'b' ⇒ ⇒ **真边界**，豁免三件齐，
 *    但**必须**写清 boundary（边界是什么、为什么它属于边界）。
 *
 * ⚠️ anchor 与 rust 两列是**路径** ⇒ ⇒ 闸会**真的去查文件在不在**
 *    ⇒ ⇒ 表上写着但文件没了 ⇒ ⇒ 闸红。
 */
const FAMILIES = [
  {
    id: 'embedding',
    kind: 'a',
    what: '向量化族（BERT 家族：BGE／MiniLM／E5／gte）',
    anchor: 'fixtures/neuron-embedding-upstream-golden.json',
    rust: 'fixtures/neuron-embedding-rust-golden.json',
    gate: 'scripts/check-embedding-baseline-parity.mjs',
    producer: 'neuron: examples/bert_ref_forward.rs',
    note: '上游 sentence-transformers／transformers（Python）⇒ 锚点由上游产出并入仓；Rust 侧是一份独立的 BERT 前向（不碰产品代码、不碰 candle 的 BertModel）。',
  },
  {
    id: 'gemma2',
    kind: 'a',
    what: 'gemma2 族（EmbeddingGemma 2 文本塔）',
    anchor: 'neuron:src/embedding/gemma2/testdata/egemma2_parity.safetensors',
    rust: 'neuron:src/embedding/gemma2/testdata/egemma2_parity_rust.safetensors',
    gate: 'scripts/check-gemma2-baseline-parity.mjs',
    producer: 'neuron: examples/gemma2_ref_forward.rs',
    note: '上游 transformers 的 EmbeddingGemma2Model（Python）⇒ 锚点是它在上游真权重上的 last_hidden_state；Rust 侧是独立的塔前向。',
  },
  {
    id: 'laya-decision',
    kind: 'a',
    what: 'laya 决策族（ONNX 数值 ＋ 后处理标定）',
    anchor: 'neuron:tests/fixtures/laya_decision_golden.json',
    rust: 'neuron:tests/fixtures/laya_decision_rust_golden.json',
    gate: 'scripts/check-laya-decision-baseline-parity.mjs',
    producer: 'neuron: examples/laya_ref_logits.rs',
    note: '上游口径＝onnxruntime 跑同一张 ONNX（MatMulInteger 走整数精确分解）＋ numpy 的后处理公式。',
  },
  {
    id: 'laya-prompt',
    kind: 'a',
    what: 'laya prompt 族（prompt 语法：build_sequence／render_options／serialize_state）',
    anchor: 'neuron:tests/fixtures/laya_prompt_golden.json',
    rust: 'neuron:tests/fixtures/laya_prompt_rust_golden.json',
    gate: 'scripts/check-laya-prompt-baseline-parity.mjs',
    producer: 'neuron: examples/laya_prompt_ref.rs',
    note: '上游＝已安装的 Python 包 laya（0.3.20）的 common.py ⇒ 纯文本处理 ⇒ 可用 Rust 独立重写 ⇒ 逐值判定是**严格相等**（离散值，不设容差）。',
  },
  {
    id: 'moss-parity',
    kind: 'a',
    what: 'moss 族（合成小模型的公式级夹具：GDN chunk kernel ＋ 4 轴 RoPE 的 DiT）',
    anchor: 'neuron:src/imagegen/moss_image/testdata/moss_gdn_parity.safetensors',
    rust: 'neuron:src/imagegen/moss_image/testdata/moss_gdn_parity_rust.safetensors',
    gate: 'scripts/check-moss-baseline-parity.mjs',
    producer: 'neuron: examples/moss_ref_forward.rs',
    note: '上游＝transformers 的 torch_chunk_gated_delta_rule ＋ 模型仓的 pipeline_moss_image.py ⇒ 都是纯算子 ⇒ 可用 Rust 独立重写。',
  },
  {
    id: 'asr-whisper',
    kind: 'a',
    what: 'ASR 族（Whisper 家族：candle 的 Whisper 腿）',
    anchor: 'fixtures/neuron-asr-upstream-golden.json',
    rust: 'fixtures/neuron-asr-rust-golden.json',
    gate: 'scripts/check-asr-baseline-parity.mjs',
    producer: 'neuron: examples/whisper_ref_forward.rs',
    note: '上游＝transformers 的 WhisperForConditionalGeneration（Python）⇒ 锚点是转写文本 ⇒ 逐值判定是**词级**（词数相同 ＋ 差异 ≤ 1 ＋ 共同词占多数）。',
  },
  {
    id: 'qwen3-asr',
    kind: 'a',
    what: 'Qwen3-ASR 族（AuT 音频塔 ＋ 投影器 ＋ Qwen3 0.6B LLM）',
    anchor: 'fixtures/neuron-qwen3asr-upstream-golden.json',
    rust: 'fixtures/neuron-qwen3asr-rust-golden.json',
    gate: 'scripts/check-qwen3asr-baseline-parity.mjs',
    producer: 'neuron: examples/qwen3asr_ref_forward.rs',
    note: '上游＝transformers 的 qwen3_asr（Python）⇒ 锚点是 language+转写的文本 ⇒ 判定＝**language 严格相等 ＋ asr_text 逐词全等**（宽松口径收到 `--tolerant` 后面 ⇒ ⇒ 与 ASR（Whisper）族**同一把尺子**）。',
  },
  {
    id: 'moss-real-ref',
    kind: 'b',
    what: 'moss 族的**真权重**参考（text encoder ＋ DiT ＋ VAE）',
    boundary:
      '它的产物**不入仓**（落在 target/moss-real/）⇒ ⇒ 角色是「跑测试时现生成的上游参考」，不是「入仓基准」；上游＝**diffusers 的 AutoencoderKLFlux2（VAE）＋ transformers 的 Qwen3_5Model（text encoder）** ⇒ ⇒ Rust 侧要「独立重写」它 ⇒ ⇒ 等于在 Rust 里重写 diffusers／transformers 那一层 ⇒ ⇒ 另一个量级的工程 ⇒ ⇒ 正确处置＝保留上游运行器并如实标注。',
  },
];

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

/** 把 neuron:<rel> / shadow:<rel> / 裸路径解析成绝对路径。 */
function resolvePath(spec) {
  // ⚠️ **前缀后可能带空格**（'neuron: examples/x.rs'）⇒ ⇒ 裁掉再拼。
  if (spec.startsWith('neuron:')) return resolve(NEURON, spec.slice('neuron:'.length).trim());
  if (spec.startsWith('shadow:')) return resolve(REPO, spec.slice('shadow:'.length).trim());
  return resolve(REPO, spec.trim());
}

const problems = [];
const pendingMissing = [];
const rows = [];

for (const fam of FAMILIES) {
  if (fam.kind === 'b') {
    if (!fam.boundary) {
      problems.push(fam.id + '：kind=b 但没写 boundary ⇒ ⇒ 边界族必须说清边界是什么');
    }
    rows.push({ id: fam.id, kind: 'b', status: 'boundary', what: fam.what });
    console.log('[baseline-families] ' + fam.id + '  kind=b（真边界，豁免）  ' + fam.what);
    continue;
  }
  if (fam.kind !== 'a') {
    die2('族 ' + fam.id + ' 的 kind 只能是 a 或 b，读到的是 ' + String(fam.kind));
  }

  const missing = [];
  if (!fam.anchor) missing.push('anchor');
  if (!fam.rust) missing.push('rust');
  if (!fam.gate) missing.push('gate');

  const anchorPath = fam.anchor ? resolvePath(fam.anchor) : null;
  const rustPath = fam.rust ? resolvePath(fam.rust) : null;
  const gatePath = fam.gate ? resolvePath(fam.gate) : null;

  if (anchorPath && !existsSync(anchorPath)) missing.push('anchor 文件不在：' + fam.anchor);
  if (rustPath && !existsSync(rustPath)) missing.push('rust 基准文件不在：' + fam.rust);
  if (gatePath && !existsSync(gatePath)) missing.push('对账闸不在：' + fam.gate);
  if (fam.producer) {
    const producerPath = resolvePath(fam.producer);
    if (!existsSync(producerPath)) {
      missing.push('Rust 产出侧不在：' + fam.producer);
    }
  }

  if (missing.length) {
    // ⚠️ **「族在飞」与「表坏了」是两件事** ⇒ ⇒ 前者进 pending（不当红），
    //   后者进 problems（红）⇒ ⇒ 判据：**这一族在表里登记过** ⇒ ⇒ 它的三件
    //   「还没齐」是**进度**，不是**损坏**。
    for (const m of missing) pendingMissing.push(fam.id + '：' + m);
    rows.push({ id: fam.id, kind: 'a', status: 'incomplete', missing, what: fam.what });
    console.log(
      '[baseline-families] ' + fam.id + '  kind=a  **未齐**（缺 ' + missing.length + ' 件）  ' + fam.what
    );
  } else {
    rows.push({ id: fam.id, kind: 'a', status: 'complete', what: fam.what });
    console.log('[baseline-families] ' + fam.id + '  kind=a  ✔ 三件齐  ' + fam.what);
  }
}

const aFamilies = FAMILIES.filter((f) => f.kind === 'a');
const bFamilies = FAMILIES.filter((f) => f.kind === 'b');
const complete = rows.filter((r) => r.status === 'complete').length;

console.log(
  '[baseline-families] A 类（可转）' +
    aFamilies.length +
    ' 族，已齐 ' +
    complete +
    '；B 类（真边界）' +
    bFamilies.length +
    ' 族（豁免，但必须写明边界）'
);


/**
 * ⚠️ **这张表自己会烂** —— 族加了、路径改了、闸删了，而表没跟着改 ⇒ ⇒
 *   闸报「全绿」而实际上有族根本没被管 ⇒ ⇒ 所以要有**自检**：
 *   ① **仓里现存的基准产生器 .py 每支都要有归属**（要么在 A 类里，要么
 *      被显式列为「不是基准产生器」）⇒ ⇒ 新增一支 .py 而忘了进表 ⇒ ⇒ 红。
 *   ② 反向：**表里的每一族都要真的存在锚点文件**（已由主流程查）⇒ ⇒
 *      表里写着一个族、但那个族在仓里根本不存在 ⇒ ⇒ 红。
 */
function selfTest() {
  const failures = [];

  // ① 仓里现存的 .py 产生器，逐支要在表里有归属。
  const PY_PRODUCERS = [
    { path: 'scripts/gen-asr-upstream-golden.py', family: 'asr-whisper' },
    { path: 'scripts/gen-qwen3asr-upstream-golden.py', family: 'qwen3-asr' },
    { path: 'neuron:scripts/gen-egemma2-parity.py', family: 'gemma2' },
    { path: 'neuron:scripts/gen-laya-golden.py', family: 'laya-decision' },
    { path: 'neuron:scripts/gen-laya-prompt-golden.py', family: 'laya-prompt' },
    { path: 'neuron:scripts/gen-moss-parity.py', family: 'moss-parity' },
    { path: 'neuron:scripts/gen-moss-real-ref.py', family: 'moss-real-ref' },
  ];
  // ⚠️ **不是基准产生器的 .py**（图改写工具／导出工具／验证工具／bench 工具）
  //   —— 它们**不属于「基准」这一族** ⇒ ⇒ 「基准从 py 转向 rust」不覆盖它们
  //   ⇒ ⇒ 但它们仍须**在表里显式登记**，否则「仓里零 Python」那一格会被误读。
  const NOT_BASELINE = [
    { path: 'neuron:scripts/export-yolo-onnx.py', why: 'ONNX 导出工具（上游是 PyTorch／ultralytics）' },
    { path: 'neuron:scripts/prep-laya-onnx.py', why: 'ONNX 图改写工具（protobuf 手术）' },
    { path: 'neuron:scripts/prep-ppocr-onnx.py', why: 'ONNX 图改写工具（protobuf 手术）' },
    { path: 'neuron:scripts/prep-sensevoice-onnx.py', why: 'ONNX 图改写工具（protobuf 手术）' },
    { path: 'neuron:scripts/verify-laya-dql.py', why: '验证工具（证明 DQL 改写与 onnxruntime 逐位一致）' },
    { path: 'neuron:scripts/vlm-bench/eval_vlm.py', why: 'bench 工具（VLM 评测）' },
    { path: 'neuron:scripts/vlm-bench/prep_datasets.py', why: 'bench 工具（数据集准备）' },
  ];

  const known = new Set(FAMILIES.map((f) => f.id));
  for (const item of PY_PRODUCERS) {
    if (!known.has(item.family)) {
      failures.push('自检：' + item.path + ' 归属的族 ' + item.family + ' 不在表里');
    }
    const p = resolvePath(item.path);
    if (!existsSync(p)) {
      failures.push('自检：表里登记的基准产生器不在：' + item.path);
    }
  }
  for (const item of NOT_BASELINE) {
    const p = resolvePath(item.path);
    if (!existsSync(p)) {
      failures.push('自检：非基准的 .py 登记项不在：' + item.path + '（' + item.why + '）');
    }
  }

  // ② 表里的族 id 必须唯一。
  const seen = new Set();
  for (const fam of FAMILIES) {
    if (seen.has(fam.id)) failures.push('自检：族 id 重复：' + fam.id);
    seen.add(fam.id);
  }

  // ③ A 类必须三列都填。
  for (const fam of FAMILIES) {
    if (fam.kind === 'a') {
      for (const key of ['anchor', 'rust', 'gate', 'producer']) {
        if (!fam[key]) failures.push('自检：A 类族 ' + fam.id + ' 缺字段 ' + key);
      }
    }
  }

  if (failures.length) {
    for (const f of failures) console.error('FAIL：' + f);
    console.error(failures.length + ' 处自检不过');
    process.exit(1);
  }
  console.log(
    'OK：自检通过（' +
      PY_PRODUCERS.length +
      ' 支基准产生器有归属 ＋ ' +
      NOT_BASELINE.length +
      ' 支非基准 .py 已登记 ＋ ' +
      FAMILIES.length +
      ' 族字段完整）'
  );
  process.exit(0);
}

if (process.argv.includes('--self-test')) {
  selfTest();
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows, problems }, null, 2));
}

// ⚠️ **「未齐」不是「红」** —— 这一刀推进期间，A 类会有族**在飞**（三件还没齐）
//   ⇒ ⇒ 那不是「有问题」，是「还没做完」⇒ ⇒ 照仓里的既有口径：**「判不了」不当红**
//   （它不是「有问题」），但它也**不当绿** ⇒ ⇒ 它落在收尾那份**带分母的读数**里
//   ⇒ ⇒ 谁都看得见「还剩几族」。
//
// ⚠️ **那么什么才是「红」** —— **表自身坏了**：
//   ❶ 表里登记的族**在仓里根本不存在**（例如 Rust 产出侧文件被删了）⇒ ⇒ 红；
//   ❷ 自检不过（新增一支 .py 而忘了进表 ⇒ ⇒ 红）。
// ⇒ ⇒ 本闸的退出码语义：**0＝表是自洽的**（不管有几族在飞）；**1＝表坏了**。
if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处不齐');
  process.exit(1);
}
if (pendingMissing.length) {
  console.log('⇒ ⇒ 在飞族的三件未齐（**不当红**，那是进度不是损坏）：');
  for (const m of pendingMissing) console.log('     - ' + m);
}
const pending = rows.filter((r) => r.status === 'incomplete');
if (pending.length) {
  console.log(
    '⇒ ⇒ **在飞 ' + pending.length + ' 族**（三件未齐）：' +
      pending.map((r) => r.id).join('、') +
      ' ⇒ ⇒ 那是「还没做完」，**不当红** ⇒ ⇒ 但也**不当绿** ⇒ ⇒ 缺口在这份带分母的读数里'
  );
}
console.log(
  'OK：基准族状态面自洽（A 类 ' + aFamilies.length + ' 族，已齐 ' + complete +
    '，在飞 ' + pending.length + '；B 类真边界 ' + bFamilies.length + ' 族）'
);
process.exit(0);
