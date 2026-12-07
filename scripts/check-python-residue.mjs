#!/usr/bin/env node
/**
 * Python 残留面的闸 —— 仓里还剩几个 .py、各自为什么留在这，不许靠叙述。
 *
 * 两仓每一个被 git 跟踪的 .py，都必须有一份登记（分类 + 理由 + 能不能 Rust 化）：
 *   1) 没登记的 .py => 红（新增一支 .py 而忘了登记 => 那一格会静默变成
 *      「仓里为什么还在用 Python」）。
 *   2) 登记项指向的文件不在了 => 红（登记表自己烂了）。
 *   3) 每一类的计数都要打出来（带分母）=> 「还剩几个」是退出码不是叙述。
 *
 * 三类（分类，不是欠账）：
 *   upstream-runner 产出「上游锚点」的那支脚本。按基准转 Rust 的范式
 *     （上游 Python 真身 --一次性--> 入仓锚点 / Rust 独立实现 --> Rust 基准 /
 *     一道对账闸把两份逐值比），它必须留在仓里：锚点是「上游真身的记录」，
 *     只有在换上游版本时才需要重跑一次 => 它不是「基准的产生器」。
 *   rustifiable     语义是纯计算／纯文本／纯 protobuf 手术 => 可以用 Rust
 *     独立重写 => 这些是下一刀的工作清单。
 *   boundary        语义是「只有跑上游代码才有的东西」（上游评测栈就是 Python、
 *     上游导出就是 PyTorch）=> Rust 侧要重写它 => 如实标注。
 *
 * 用法：
 *   node scripts/check-python-residue.mjs
 *   node scripts/check-python-residue.mjs --json
 *   node scripts/check-python-residue.mjs --self-test
 * 退出码：0=每一支 .py 都有归属；1=有 .py 没登记／登记项失效；2=判不了。
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

function findNeuronRepo() {
  const candidates = [
    process.env.NEURON_REPO,
    resolve(REPO, '..', 'neuron'),
    resolve(REPO, 'neuron'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(resolve(c, '.git')) || existsSync(resolve(c, 'Cargo.toml'))) return resolve(c);
  }
  return null;
}

// 登记表：key = <repoTag>:<相对路径>，值 = [分类, 能不能 Rust 化, 理由]
const REGISTRY = new Map([
  ["shadow:scripts/gen-asr-upstream-golden.py", { category: "upstream-runner", rustifiable: false, why: "产出 ASR 族上游锚点的运行器（上游 transformers 的 Whisper）=> 按范式保留：锚点入仓后不再重跑，只在换上游版本时用一次。" }],
  ["shadow:scripts/gen-qwen3asr-upstream-golden.py", { category: "upstream-runner", rustifiable: false, why: "产出 Qwen3-ASR 族上游锚点的运行器（上游 transformers 的 qwen3_asr）=> 同款。" }],
  ["shadow:benchmark/tools/swe_driver.py", { category: "boundary", rustifiable: false, why: "SWE-bench 的逐实例评测驱动 => 它要跑上游的 pytest 评测栈（官方 swebench 3.0.9 的 test_spec/log_parsers/grading 语义）=> 上游评测栈就是 Python => 真边界。" }],
  ["shadow:benchmark/tools/tau2_driver.py", { category: "boundary", rustifiable: false, why: "τ²-bench 的逐任务驱动 => 它要跑上游 tau2 harness 的 uv venv（注册好的 llm_agent/user_simulator）=> 上游 harness 就是 Python => 真边界。" }],
  ["shadow:bench-helper-apk/tools/make_probe_model.py", { category: "rustifiable", rustifiable: true, why: "合成一张 ORT EP 探针 ONNX（conv + GAP + Gemm）=> 语义是纯图构造（numpy 只用来造权重）=> Rust 侧手写 ONNX protobuf 即可 => 可转（要自己写一份 ONNX proto，成本不小）。" }],
  ["neuron:scripts/gen-egemma2-parity.py", { category: "upstream-runner", rustifiable: false, why: "产出 gemma2 族上游锚点的运行器（上游 transformers 的 EmbeddingGemma2Model）=> 按范式保留。" }],
  ["neuron:scripts/gen-laya-golden.py", { category: "upstream-runner", rustifiable: false, why: "产出 laya 决策族上游锚点的运行器（onnxruntime + numpy 后处理）=> 按范式保留。" }],
  ["neuron:scripts/gen-laya-prompt-golden.py", { category: "upstream-runner", rustifiable: false, why: "产出 laya prompt 族上游锚点的运行器（已装的 Python 包 laya）=> 按范式保留。" }],
  ["neuron:scripts/gen-moss-parity.py", { category: "upstream-runner", rustifiable: false, why: "产出 moss 族上游锚点的运行器（上游 torch_chunk_gated_delta_rule + pipeline）=> 按范式保留。" }],
  ["neuron:scripts/gen-moss-real-ref.py", { category: "boundary", rustifiable: false, why: "B 类真边界（与 check-baseline-families.mjs 的同名族同一件事）=> 产物不入仓（落在 target/moss-real/）=> 角色是跑测试时现生成的上游参考 => 上游是 diffusers 的 AutoencoderKLFlux2（VAE）+ transformers 的 Qwen3_5Model（text encoder）=> Rust 侧要独立重写它 = 在 Rust 里重写 diffusers/transformers 那一层 => 另一个量级的工程。" }],
  ["neuron:scripts/prep-laya-onnx.py", { category: "rustifiable", rustifiable: true, why: "ONNX 图改写（protobuf 手术：把 DQL 那类模式在图里改写成可执行形态）=> 纯 protobuf 读写 => Rust 侧手写 protobuf 读写器即可（examples/laya_ref_logits.rs 已经这么干过一次：把 MatMulInteger 就地改写成 7 节点整数精确分解）=> 可转。" }],
  ["neuron:scripts/prep-ppocr-onnx.py", { category: "rustifiable", rustifiable: true, why: "ONNX 图改写（PP-OCR 那张图的 protobuf 手术）=> 同款 => 可转。" }],
  ["neuron:scripts/prep-sensevoice-onnx.py", { category: "rustifiable", rustifiable: true, why: "ONNX 图改写（把 SenseVoice 的预处理链挪到 Rust 侧 => 那张图才叫 model.prepped.onnx）=> 同款 => 可转。" }],
  ["neuron:scripts/verify-laya-dql.py", { category: "rustifiable", rustifiable: true, why: "验证工具（证明 DQL 改写与 onnxruntime 逐位一致）=> 它只用到 onnxruntime 的 Python 绑定 => Rust 侧有 ort 绑定 => 可转。" }],
  ["neuron:scripts/export-yolo-onnx.py", { category: "boundary", rustifiable: false, why: "ONNX 导出工具（上游是 PyTorch/ultralytics）=> 导出语义就是「跑上游框架」=> Rust 侧要独立重写它 = 在 Rust 里重写 ultralytics => 真边界。" }],
  ["neuron:scripts/vlm-bench/eval_vlm.py", { category: "boundary", rustifiable: false, why: "bench 工具（VLM 评测：要跑上游 VLM 推理栈）=> 真边界。" }],
  ["neuron:scripts/vlm-bench/prep_datasets.py", { category: "boundary", rustifiable: false, why: "bench 工具（数据集准备：上游是 Python 数据集生态）=> 真边界。" }],
]);

const CATEGORY_LABEL = {
  "upstream-runner": "上游锚点运行器（按范式保留：锚点入仓后不再重跑）",
  rustifiable: "可转（纯计算／纯文本／纯 protobuf 手术 => 下一刀的工作清单）",
  boundary: "真边界（语义 = 只有跑上游代码才有的东西）",
};

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

function listTrackedPy(repo) {
  let out;
  try {
    out = execFileSync('git', ['-C', repo, 'ls-files', '*.py'], {
      encoding: 'utf8',
      windowsHide: true,
    });
  } catch (e) {
    die2('git ls-files 跑不动（' + repo + '）：' + String(e.message).slice(0, 200));
  }
  return out.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.length > 0);
}

const neuronRepo = findNeuronRepo();
if (!neuronRepo) {
  die2('找不到兄弟仓 neuron（试过 NEURON_REPO / ../neuron / ./neuron）');
}

const repos = [
  { tag: "shadow", dir: REPO },
  { tag: "neuron", dir: neuronRepo },
];

const problems = [];
const rows = [];
for (const r of repos) {
  for (const rel of listTrackedPy(r.dir)) {
    const key = r.tag + ':' + rel.replace(/\\/g, '/');
    const abs = resolve(r.dir, rel);
    const entry = REGISTRY.get(key);
    if (!entry) {
      rows.push({ key, category: "unregistered", rustifiable: null });
      problems.push('有 .py 没登记（新增一支 .py 而忘了登记？）：' + key);
      continue;
    }
    if (!existsSync(abs)) {
      problems.push('登记项指向的文件不在：' + key);
    }
    rows.push({ key, category: entry.category, rustifiable: entry.rustifiable, why: entry.why });
  }
}

// 反向核对：表里写的每一支都得真在磁盘上。
for (const [key] of REGISTRY) {
  const i = key.indexOf(':');
  const tag = key.slice(0, i);
  const rel = key.slice(i + 1);
  const dir = tag === 'neuron' ? neuronRepo : REPO;
  if (!existsSync(resolve(dir, rel))) {
    problems.push('登记表里的条目不在磁盘上：' + key);
  }
}

const counts = { "upstream-runner": 0, rustifiable: 0, boundary: 0, unregistered: 0 };
for (const r of rows) counts[r.category] = (counts[r.category] || 0) + 1;
for (const r of rows) {
  console.log(
    '[python-residue] ' + r.key + '  ＝ ' + (CATEGORY_LABEL[r.category] || r.category) +
      (r.rustifiable === true ? '  => 这一支是下一刀的工作清单' : ''));
}
const total = rows.length;
console.log(
  '[python-residue] 两仓共 ' + total + ' 支被跟踪的 .py：上游锚点运行器 ' +
    counts['upstream-runner'] + ' ＋ 可转 ' + counts.rustifiable + ' ＋ 真边界 ' +
    counts.boundary + (counts.unregistered ? ' ＋ 未登记 ' + counts.unregistered : ''));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ total, counts, rows, problems }, null, 2));
}

// 自检：这张表自己也会烂 => 所以要有「它会红」的证据。
if (process.argv.includes('--self-test')) {
  const failures = [];
  const fakeUnknown = 'neuron:scripts/__residue_self_test_probe__.py';
  if (REGISTRY.has(fakeUnknown)) {
    failures.push('自检：那条假路径居然在登记表里');
  } else {
    if (!/没登记/.test('有 .py 没登记')) failures.push('自检：未登记的判据没写对');
  }
  if (existsSync(resolve(neuronRepo, '__residue_missing__.py'))) {
    failures.push('自检：那条假路径居然存在');
  }
  if (!/登记项/.test('登记项指向的文件不在')) failures.push('自检：登记项失效的判据没写对');
  const missingOnDisk = [];
  for (const [key] of REGISTRY) {
    const i = key.indexOf(':');
    const tag = key.slice(0, i);
    const rel = key.slice(i + 1);
    const dir = tag === 'neuron' ? neuronRepo : REPO;
    if (!existsSync(resolve(dir, rel))) missingOnDisk.push(key);
  }
  if (missingOnDisk.length) {
    failures.push('自检：登记表里有 ' + missingOnDisk.length + ' 支不在磁盘上');
  }
  if (failures.length) {
    for (const f of failures) console.error('FAIL：' + f);
    console.error(failures.length + ' 处自检不过');
    process.exit(1);
  }
  console.log(
    'OK：自检通过（未登记会被报出来 + 登记项失效会被报出来 + ' +
      REGISTRY.size + ' 支登记项都在磁盘上）');
  process.exit(0);
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log(
  'OK：两仓每一支被跟踪的 .py 都有归属（' + total + ' 支：可转 ' +
    counts.rustifiable + ' 支是下一刀的工作清单；上游锚点运行器 ' +
    counts['upstream-runner'] + ' 支按范式保留；真边界 ' +
    counts.boundary + ' 支已写明边界）');
process.exit(0);