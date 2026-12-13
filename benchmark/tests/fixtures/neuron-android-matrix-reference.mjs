#!/usr/bin/env node
/**
 * ⚠️ **这是对照物（oracle），不是生产路径。**
 *
 * ## 它是什么
 *
 * 矩阵推导的**旧 Node 实现**（逐字保留）⇒ ⇒ 它的唯一用途是给
 * `benchmark/tests/neuron_android_matrix_test.rs` 当**判据的对照物**：
 * 「Rust 推导 == 这份 Node 推导」⇒ ⇒ 这一条才证明「推导归一」没有丢东西。
 *
 * ## 它**不是**什么
 *
 * · **不是**生产推导源 —— 生产推导只有一份，在 Rust 侧
 *   （`benchmark/src/neuron_android_matrix.rs` ⇒ `bench neuron-android-matrix`），
 *   生产入口是 `scripts/gen-neuron-android-matrix.mjs`（**薄包装**，只调 Rust）。
 * · **不是**闸 —— 闸走的是 Rust 那一份（`--check` 与生产同一份代码）。
 *
 * ## 为什么留着一份旧实现
 *
 * 迁移要证明「换实现没换口径」⇒ ⇒ 需要一个**独立于 Rust** 的对照物
 * ⇒ ⇒ 而仓里已提交的矩阵（golden）会随 neuron 源码演进而过期
 * ⇒ ⇒ 拿 golden 当对照物，等于把「Rust 复刻得对不对」与「neuron 有没有长出新东西」
 * 混成一件事 ⇒ ⇒ 判据就失去了承重能力。
 *
 * ⚠️ 本文件**不许**被生产脚本调用；改 Rust 推导时，改完必须让判据重新变绿。
 */
/**
 * 生成 Android 端「模型 × 后端 × 加速开关」测试矩阵 —— 从 **neuron 的真实支持列表** 推导
 * ============================================================================
 *
 * ## 口径（用户 2026-12-07 逐字裁决）
 *
 *   · **后端＝neuron 自己暴露出来的后端**（源码里的 §engine_impl§），**不是**宿主工程
 *     （shadow-mobile 的 Android 侧、bench-helper-apk）在外面自己拼的 MNN / LiteRT
 *     集成 ⇒ ⇒ 这张表里没有 MNN、没有 LiteRT。
 *   · **加速开关＝neuron 自己的环境开关**（NEURON_DEVICE / NEURON_LLM_DTYPE /
 *     NEURON_MISTRALRS_ISQ / NEURON_USE_FLASH_ATTN）⇒ ⇒ 「不加速 vs 加速」这一组对照
 *     由 neuron 决定，不由 Android 宿主直接调 QNN / SNPE 库。
 *
 * ## 「支持模型」的两个来源，必须合起来看
 *
 *   1. §src/models/supported.rs§ 的 §SupportedModel::info()§ —— neuron 编译期认得的
 *      **每一枚模型**（id / 能力槽 / 引擎实现 / 架构族）。
 *   2. §src/bench/model_matrix.rs§ 的 §Capability::engines()§ ＋ §model_ids_for()§ ——
 *      neuron 自己那份「**同一个模型 × 每个能服务它的后端**」的矩阵（该文件原话：
 *      *the same weights, on every backend that can serve them*）。
 *
 * ⇒ ⇒ 只看 (1) 会漏掉「同一枚模型在另一个后端上也有一份登记」（yolov8n 同时有 tract
 *      与 ort；sensevoice-small 同时有 sherpa 与 tract；minicpm5-1b 同时有 candle 与
 *      mistralrs）⇒ ⇒ 只看 (2) 会漏掉大部分模型 ⇒ ⇒ 取并集。
 *
 * ## 出处不许编造
 *
 * §benchmark/suites/neuron-android-backends.json§ 里每条出处写成 §域:路径§ 或
 * §域:路径:行号(标识)§ ⇒ ⇒ 生成器逐条**回源核对**（文件在不在、行号越不越界、标识在
 * 不在那几行里出现）⇒ ⇒ 对不上就**报错退出**（退出码 2）。
 *
 * ## 用法
 *
 *   node scripts/gen-neuron-android-matrix.mjs            # 生成（写盘）
 *   node scripts/gen-neuron-android-matrix.mjs --check    # 只校验：与仓里的矩阵不一致 ⇒ 退出 1
 *   node scripts/gen-neuron-android-matrix.mjs --neuron <dir>
 *
 * neuron 目录找法（优先级）：§--neuron <dir>§ ⇒ 环境变量 §NEURON_DIR§ ⇒ 仓库同级目录
 * §../neuron§ ⇒ §C:\Projects\iBLOC\neuron§。
 *
 * ## 退出码
 *
 *   0 = 生成或校验通过；1 = 矩阵过期（校验不一致）；2 = 判不了（找不到 neuron 源码 /
 *        出处回源失败）—— **「闸崩了」与「闸判红」必须分得开**。
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const HOST = resolve(REPO, '..'); // 同级目录：bench-tools / neuron 都在这儿

const MATRIX_PATH = join(REPO, 'benchmark', 'suites', 'neuron-android-matrix.json');
const MATRIX_DOC_PATH = join(REPO, 'benchmark', 'docs', 'neuron-android-matrix.md');
const BACKENDS_PATH = join(REPO, 'benchmark', 'suites', 'neuron-android-backends.json');
// ⚠️ **「实测权重件」登记面**（C 段）—— 与后端目录**同目录**。
const RUNTIME_MODELS_PATH = join(REPO, 'benchmark', 'suites', 'neuron-android-runtime-models.json');

const CHANGES_PATH = join(REPO, 'benchmark', 'suites', 'neuron-change-manifest.json');
const CHANNELS_PATH = join(REPO, 'scripts', 'neuron-channels.json');

const T = String.fromCharCode(96);

// ---------------------------------------------------------------------------
// 0. 参数与定位
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const out = { check: false, neuron: null, out: MATRIX_PATH, doc: MATRIX_DOC_PATH };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') out.check = true;
    else if (a === '--neuron') out.neuron = argv[++i];
    else if (a === '--out') out.out = resolve(argv[++i]);
    else if (a === '--doc') out.doc = resolve(argv[++i]);
    else {
      console.error('unknown arg: ' + a);
      process.exit(2);
    }
  }
  return out;
}

function locateNeuron(explicit) {
  const candidates = [
    explicit,
    process.env.NEURON_DIR,
    resolve(REPO, '..', 'neuron'),
    'C:\\Projects\\iBLOC\\neuron',
  ].filter(Boolean);
  for (const c of candidates) {
    const dir = resolve(c);
    if (existsSync(join(dir, 'src', 'models', 'supported.rs'))) return dir;
  }
  return null;
}

function readText(path) {
  return readFileSync(path, 'utf8');
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

// ---------------------------------------------------------------------------
// 1. 解析 neuron 源码 —— 真源
// ---------------------------------------------------------------------------

function parseSupportedModels(src) {
  const re = /Self::([A-Za-z0-9_]+)\s*=>\s*SupportedModelInfo\s*\{([\s\S]*?)\n\s{12}\},/g;
  const out = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    const body = m[2];
    const id = /id:\s*"([^"]+)"/.exec(body);
    const engine = /engine:\s*EngineType::(\w+)/.exec(body);
    const impl = /engine_impl:\s*"([^"]+)"/.exec(body);
    const families = /families:\s*&\[([^\]]*)\]/.exec(body);
    if (!id || !engine || !impl) continue;
    out.push({
      variant: m[1],
      id: id[1],
      capability: engine[1].toLowerCase(),
      engine_impl: impl[1],
      families: families
        ? families[1].split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean)
        : [],
      source: 'neuron:src/models/supported.rs@(id: "' + id[1] + '")',
      // ⚠️ **两类登记要显式分开**（C 段）：`registry` ＝ neuron 登记面里那一枚；
      //    `runtime-only` ＝ **实测权重件**（真机上跑出读数、但不在登记面）。
      registration: 'registry',
    });
  }
  return out;
}

/**
 * 解析「**实测权重件**」登记面（C 段）。
 *
 * ⚠️ **为什么单独一份登记面**（而不是登记进 neuron 的 supported.rs）：
 *    neuron 侧的登记面是**模型级**的（一枚 id 一枚模型）；而这一层是**同一枚模型的
 *    另一个量化档**（qwen2.5-0.5b 的 q4_k_m / q4_0 / q8_0）⇒ ⇒ 登记成「模型」
 *    ⇒ ⇒ `/v1/models` 里会多出几枚**假模型** ⇒ ⇒ 正确的登记层是**权重件**那一层
 *    ⇒ ⇒ 但矩阵的格子形状里**没有**权重维度 ⇒ ⇒ 于是这一层在矩阵里长成
 *    **另一类模型行**（`registration` ＝ `runtime-only`）⇒ ⇒ 那一档才有格子、
 *    才跑得出读数 ⇒ ⇒ 否则真机跑出来的那几行在矩阵里**没有对应的格子**
 *    （`matrix_cell_id` 悬空 ⇒ ⇒ 表里对不上账）。
 */
function parseRuntimeModels(src) {
  const models = [];
  const problems = [];
  let doc;
  try {
    doc = JSON.parse(src);
  } catch (e) {
    return { models, problems: ['「实测权重件」登记面解析失败：' + e.message] };
  }
  for (const entry of (doc && doc.models) || []) {
    const id = entry.id || '';
    const capability = entry.capability || '';
    const engineImpl = entry.engine_impl || '';
    if (!id || !capability || !engineImpl) {
      problems.push('「实测权重件」登记面里有一条缺字段（id / capability / engine_impl）：' + id);
      continue;
    }
    models.push({
      model: {
        variant: id,
        id,
        capability,
        engine_impl: engineImpl,
        families: entry.families || [],
        source: (entry.source && entry.source[0]) || '',
        registration: 'runtime-only',
      },
      note: entry.reason || '',
      citations: entry.source || [],
    });
  }
  return { models, problems };
}

function parseCapabilityEngines(src) {

  const out = {};
  const re = /Capability::(\w+)\s*=>\s*&\[([\s\S]*?)\n\s{12}\],/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const engines = [];
    const ere = /id:\s*"([^"]+)",\s*\n\s*feature:\s*"([^"]+)"/g;
    let e;
    while ((e = ere.exec(m[2])) !== null) engines.push({ id: e[1], feature: e[2] });
    out[m[1]] = {
      engines,
      // ⚠️ **稳定引用**（`路径@(标识)`）而不是行号 ⇒ ⇒ neuron 挪一行代码
      // 不会把出处变成「失效的链接」（行号会漂，标识不会）。
      source:
        'neuron:src/bench/model_matrix.rs@(' +
        (engines.length ? 'id: "' + engines[0].id + '"' : 'Capability::' + m[1]) +
        ')',
    };
  }
  return out;
}

function parseModelIdsFor(src) {
  const out = [];
  const re =
    /\(Capability::(\w+),\s*"([^"]+)"\)((?:\s*\|\s*\(Capability::\w+,\s*"[^"]+"\))*)\s*=>\s*&\[([^\]]*)\]/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const cap = m[1];
    const engines = [m[2]];
    const altRe = /"([^"]+)"/g;
    let a;
    while ((a = altRe.exec(m[3] || '')) !== null) engines.push(a[1]);
    const ids = (m[4].match(/"([^"]+)"/g) || []).map((s) => s.replace(/"/g, ''));
    for (const engine of engines) {
      for (const id of ids) {
        out.push({
          capability: cap,
          engine,
          model: id,
          source: 'neuron:src/bench/model_matrix.rs@("' + id + '")',
        });
      }
    }
  }
  return out;
}

function parseAccelKnobs(src) {
  const out = {};
  for (const name of ['NEURON_LLM_DTYPE', 'NEURON_MISTRALRS_ISQ', 'NEURON_USE_FLASH_ATTN']) {
    if (src.includes(name)) out[name] = 'neuron:src/accel.rs@(' + name + ')';
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1b. 后端在 neuron 里的**接线状态** —— 从源码判，不靠手写
// ---------------------------------------------------------------------------

/** 分派面（运行时选腿的地方）：这里有分支 ⇒ 这个后端**跑得起来**。 */
const DISPATCH_FACE = ['src/server/state.rs', 'src/capabilities/catalog.rs'];
/** 登记面（登记「打算有哪个后端」的地方）：这里有 ⇒ 登记了，但未必接线。 */
const REGISTRY_FACE = ['src/bench/model_matrix.rs', 'src/models/supported.rs'];

function faceText(neuronDir, files) {
  return files.map((f) => readText(join(neuronDir, f))).join('\n');
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 分派面里有没有这个引擎的**选择器分支**（Some("x") / "x" =>）。 */
function hasSelectorLiteral(text, id) {
  const e = escapeRe(id);
  return new RegExp('Some\\(\\s*"' + e + '"\\s*\\)').test(text) ||
    new RegExp('"' + e + '"\\s*=>').test(text);
}

/** 登记面里有没有这个引擎（id: "x" / engine_impl: "x"）。 */
function hasRegistryLiteral(text, id) {
  const e = escapeRe(id);
  return new RegExp('id:\\s*"' + e + '"').test(text) ||
    new RegExp('engine_impl:\\s*"' + e + '"').test(text);
}

/**
 * 分派面里某个选择器分支的**位置**（`Some("x") =>` 或 `"x" =>`）。
 */
function dispatchArmPosition(text, selector) {
  const needle = 'Some("' + selector + '")';
  let from = 0;
  for (;;) {
    const p = text.indexOf(needle, from);
    if (p < 0) break;
    const after = text.slice(p + needle.length);
    if (after.replace(/^[ \t\r\n\v\f]*/, '').startsWith('=>')) return p;
    from = p + needle.length;
  }
  const quoted = '"' + selector + '"';
  from = 0;
  for (;;) {
    const p = text.indexOf(quoted, from);
    if (p < 0) break;
    const after = text.slice(p + quoted.length);
    if (after.replace(/^[ \t\r\n\v\f]*/, '').startsWith('=>')) return p;
    from = p + quoted.length;
  }
  return null;
}

/**
 * 分派面里某个选择器分支**上面**的 `#[cfg(feature = "X")]` 门（**自下而上**收集）。
 *
 * ⚠️ **为什么承重**：neuron 的分派分支**可能被 feature 门挡着**
 *    （例如 `#[cfg(feature = "candle")] Some("mage_vl") => {`）⇒ ⇒ 那条分支
 *    **在没带那个 feature 的构建里压根不存在**⇒ ⇒ 钉它等于钉了个**没人认的值**
 *    ⇒ ⇒ 而 `/v1/test/pin` 的读回是**请求的**那一档⇒ ⇒ 读回**照样对得上**
 *    ⇒ ⇒ **假绿**⇒ ⇒ 这一格必须知道它要哪个 feature。
 */
function dispatchBranchCfgFeatures(text, selector) {
  const at = dispatchArmPosition(text, selector);
  if (at === null) return null;
  const lines = text.slice(0, at).split('\n');
  const feats = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = lines[i].trim();
    if (!t) continue;
    if (t.startsWith('#[cfg(')) {
      const m = /feature = "([^"]+)"/.exec(t);
      if (m) feats.push(m[1]);
      continue;
    }
    break;
  }
  feats.reverse();
  return feats;
}

/**
 * 三档：
 *  · wired    —— 分派面里有选择器分支 ⇒ 运行时跑得起来；
 *  · reserved —— 登记面里有、但分派面里没有 ⇒ ⇒ **登记了，运行时没接线**；
 *  · absent   —— 两边都没有 ⇒ ⇒ neuron 里根本没这个后端。
 */
function classifyWiring(backendId, dispatchText, registryText) {
  if (hasSelectorLiteral(dispatchText, backendId)) return 'wired';
  if (hasRegistryLiteral(registryText, backendId)) return 'reserved';
  return 'absent';
}

// ---------------------------------------------------------------------------
// 2. 出处回源核对
// ---------------------------------------------------------------------------

function domainRoot(domain, neuronDir) {
  if (domain === 'neuron') return neuronDir;
  if (domain === 'host') return HOST;
  return REPO;
}

/** 出处 → 磁盘上的文件（解析不出／文件不在 ⇒ null）。 */
function citationFile(citation, neuronDir) {
  const at = /^([a-z]+):([^@]+)@\((.+)\)$/.exec(citation);
  let domain;
  let relPath;
  if (at) {
    domain = at[1];
    relPath = at[2];
  } else {
    const m = /^([a-z]+):([^:]+?)(?::(\d+))?(?:\(([^)]*)\))?$/.exec(citation);
    if (!m) return null;
    domain = m[1];
    relPath = m[2];
  }
  const file = resolve(domainRoot(domain, neuronDir), relPath);
  return existsSync(file) ? file : null;
}

function verifyCitation(citation, neuronDir) {
  // ⚠️ **两种出处形式** ——
  //   · `域:路径@(标识)`：**稳定引用**。判定只看「那个文件里**还有没有**这段标识」
  //     ⇒ ⇒ 手写出处一律用它 ⇒ ⇒ 源码挪行（插删几行）不会让出处失效。
  //   · `域:路径:行号(标识)`：旧形式。**行号只作导航**，判定仍看标识在不在
  //     ⇒ ⇒ neuron 改一行代码不会把矩阵判成过期（这正是本条规则存在的理由：
  //     上一版按「行号 ±8 行窗口」判 ⇒ ⇒ 自己插几行就把自己判红了）。
  const at = /^([a-z]+):([^@]+)@\((.+)\)$/.exec(citation);
  let domain;
  let relPath;
  let ident;
  if (at) {
    domain = at[1];
    relPath = at[2];
    ident = at[3];
  } else {
    const m = /^([a-z]+):([^:]+?)(?::(\d+))?(?:\(([^)]*)\))?$/.exec(citation);
    if (!m) return { ok: false, why: '出处格式不认识：' + citation };
    domain = m[1];
    relPath = m[2];
    ident = m[4];
  }
  const file = citationFile(citation, neuronDir);
  if (!file) return { ok: false, why: '出处文件不存在：' + citation };
  const text = readText(file);
  if (ident && !text.includes(ident)) {
    return { ok: false, why: '出处标识在 ' + citation + ' 指向的文件里找不到：' + ident };
  }
  return { ok: true };
}

function verifyAllCitations(citations, neuronDir, where) {
  const bad = [];
  for (const c of citations || []) {
    const v = verifyCitation(c, neuronDir);
    if (!v.ok) bad.push(where + ': ' + v.why);
  }
  return bad;
}

// ---------------------------------------------------------------------------
// 3. 组矩阵
// ---------------------------------------------------------------------------

/** 能力槽 → neuron 的运行时选择开关（生产路径就是它；benchmark 用它固定后端）。 */
function runtimeEnvFor(capability) {
  const map = {
    llm: 'NEURON_LLM_RUNTIME',
    tts: 'NEURON_TTS_RUNTIME',
    asr: 'NEURON_ASR_RUNTIME',
    rerank: 'NEURON_RERANK_RUNTIME',
    embedding: 'NEURON_EMBEDDING_RUNTIME',
    vision: 'NEURON_VISION_RUNTIME',
    chronos2: 'NEURON_CHRONOS2_RUNTIME',
    decision: 'NEURON_DECISION_RUNTIME',
  };
  return map[capability] || null;
}


/** 加速开关目录（后端目录里的 accel_knobs）—— 全局一份，accelApplies 与 staticStatus 共用。 */
let KNOB_CACHE = new Map();

/** 平台表 —— 每个平台指到渠道表里的哪些渠道 ＋ 该平台的机器事实。 */
const PLATFORMS = [
  { id: 'android', label: 'Android 基准机（三星 Z Fold 5 / SM8550 / Android 15）', channels: ['mobile-android'], host_kind: 'adb' },
  { id: 'windows', label: 'Windows 开发机（RTX 3090 24 GiB / CUDA 13.4）', channels: ['desktop-cpu', 'desktop-gpu'], host_kind: 'local' },
];

/**
 * 某个加速开关在某个渠道上成不成立。
 * ⚠️ 「GPU 档」不是跨平台的一个档（渠道表的 discipline 原话）⇒ ⇒ device=vulkan 只在
 * Android 渠道成立、device=cuda 只在 gpu_backend=cuda 的渠道成立 ⇒ ⇒ 两边的 GPU 数字
 * 不许并成同一行呈现。
 */
function accelApplies(accelId, channel, platform) {
  const sw = KNOB_CACHE.get(accelId);
  if (!sw) return false;
  // ⚠️ 目录里可以写死这一族加速档只属于哪个平台（MNN 那一族只做 Android）⇒ ⇒
  // 「这个开关在 Windows 上有没有」由**目录**说了算，不由生成器猜。
  if (sw.platforms && !sw.platforms.includes(platform.id)) return false;
  if (sw.knob === 'device') {
    const value = accelId.split('=')[1];
    if (value === 'cpu') return true;
    if (value === 'vulkan') return platform.id === 'android';
    if (value === 'cuda') return channel.gpu_backend === 'cuda';
    return false;
  }
  if (sw.knob === 'flash-attn') {
    return (channel.neuron_features || []).includes('flash-attn');
  }
  return true;
}

/** host 上有没有这枚模型的权重（Windows 侧就在本机的模型库里）。 */
function hostHasModel(capability, modelId) {
  const home = process.env.USERPROFILE || process.env.HOME || '';
  if (!home) return false;
  return existsSync(resolve(home, '.neuron', 'models', capability, modelId));
}

function staticStatus({ backend, accel, channel, platform, model }) {
  // ⓪ **后端在 neuron 里的接线状态**（由生成器从源码判定，见 classifyWiring）。
  //    这是最根本的一层：后端没接线 ⇒ ⇒ 渠道带不带 feature、权重在不在，都不改变
  //    「这一格今天跑不起来」这个事实 ⇒ ⇒ 原因必须说清是**哪一层**卡住的，
  //    不许把「没接线」写成「渠道没这个 feature」（那是次要的、可以补的）。
  const wiring = backend.wiring_derived || 'wired';
  // ⚠️ **后端目录里的 `model_notes` 要在所有分支都能用** —— 那一段写的是「这枚模型在
  //   这一族里的实情」（例如 llama.cpp 那一枚 GGUF **手机装不下**：最小档 66.4 GB）
  //   ⇒ ⇒ 它是**格子级**的事实 ⇒ ⇒ 不许只挂在「没接线」那一支上。
  const note = (backend.model_notes || {})[model.id];
  if (wiring === 'absent') {
    return {
      status: 'not-in-neuron',
      reason: 'neuron 源码里没有这个后端（登记面与分派面都找不到它）⇒ ⇒ 这一格不存在',
    };
  }
  if (wiring === 'reserved') {
    return {
      status: 'not-wired',
      reason:
        (backend.wiring_reason || 'neuron 只登记了这个后端位，运行时未接线') +
        (note ? '｜' + note : '') +
        '｜渠道 ' + channel.id + ' 就算带上 feature 也跑不起来（缺的是接线，不是 feature）',
    };
  }
  // ⚠️ **产品渠道带了什么** ≠ **bench 侧那份独立 neuron 实例带了什么** ⇒ ⇒
  //   后端目录里的 `bench_features` ＝ bench 侧实例**额外**开的档（产品链没转发
  //   的那几档，就靠它才能在设备上真跑）⇒ ⇒ 两个集合取并集才是「这一格跑不跑得起来」。
  // tier bench features: accel switch catalog bench_features = cargo features THIS tier needs
  //   (e.g. MNN opencl/vulkan/npu tiers need mnn-vulkan) => union with backend level.
  const tierBench = (KNOB_CACHE.get(accel) || {}).bench_features || [];
  const benchOnly = [...new Set([...(backend.bench_features || []), ...tierBench])].filter(
    (f) => !(channel.neuron_features || []).includes(f)
  );
  const available = new Set([...(channel.neuron_features || []), ...benchOnly]);
  const missing = (backend.neuron_features || []).filter((f) => !available.has(f));
  if (missing.length) {
    return {
      status: 'not-in-channel',
      reason:
        '渠道 ' + channel.id + ' 不含 neuron feature：' + missing.join(', ') +
        '（要跑这一格得先出带这些 feature 的构建）',
    };
  }
  if (backend.id === 'litert') {
    return {
      status: 'not-on-android',
      reason: 'LiteRT-LM 的运行时产物今天只有 Windows 版，Android 侧没有可跑产物',
    };
  }
  // ⓷' **后端级「这一档在本平台**不成立**」** —— 逐条登记在后端目录的
  //    `not_on_platform_accels` 里（**目录说了算**，生成器不猜）。
  //
  // ⚠️ **为什么与「回落」要分开**：产物里**根本没有那个后端**（例如 llama.cpp 的
  //    Vulkan 后端压根没编进去 ⇒ 产物里查不到 `vkCreateInstance` /`ggml_vk`）
  //    ⇒ ⇒ 那一格**不是**「跑出了但回落 CPU」⇒ ⇒ 它是「这一档在 Android 上不成立」
  //    ⇒ ⇒ 记成回落 ⇒ ⇒ **失败长得像成功**（表里会多出一行 CPU 数字冒充 GPU 档）。
  for (const entry of backend.not_on_platform_accels || []) {
    if (entry.accel === accel && entry.platform === platform.id) {
      return {
        status: 'not-on-android',
        reason: entry.reason || '该加速档在本平台不成立',
      };
    }
  }
  const knob = KNOB_CACHE.get(accel);
  if (knob && knob.android_available === false && platform.id === 'android') {
    return { status: 'not-on-android', reason: knob.android_reason || '该加速开关在本平台不可用' };
  }
  if (platform.id === 'windows') {
    // ⚠️ **格子级的实情（model_notes）在这里也要带** —— 否则「模型族实现变体」那一族
    //    （例如 Mage-VL：它的分片**不在** `~/.neuron/models/<能力槽>/<模型 id>`
    //    那个布局里）在 windows 侧只剩一句**指错方向**的「本机模型库里没有这枚权重」。
    const suffix = note ? '｜' + note : '';
    return hostHasModel(model.capability, model.id)
      ? { status: 'ready', reason: '本机模型库里就有这枚权重' + suffix }
      : {
          status: 'needs-assets',
          reason:
            '本机模型库里没有这枚权重（~/.neuron/models/' + model.capability + '/' + model.id + '）' + suffix,
        };
  }
  return {
    status: 'needs-device-weights',
    reason:
      '设备上还没有这枚模型的权重（app 私有目录 release 包不可写；bench 侧用独立 neuron 实例）' +
      (note ? '｜' + note : '') +
      (benchOnly.length
        ? '｜这一档靠 **bench 侧独立 neuron 实例**额外开的 ' + benchOnly.join('、') +
          '（产品渠道 ' + channel.id + ' 今天还没带 ⇒ ⇒ 那一跳登记在 known_gaps）'
        : ''),
    product_channel_ready: benchOnly.length === 0,
    bench_only_features: benchOnly,
  };
}

/**
 * 后端目录里的「**模型族实现变体**」（`engine_impl_variants`）。
 *
 * ⚠️ **「变体」不是「后端」**：它是某个后端引擎**内部**的一支实现 ⇒ ⇒ 落在那个后端的
 * 轴上，但**保留自己的加速档口径与分派目标**（钉错了 ⇒ ⇒ 跑到通用腿 ⇒ ⇒ 假读数）。
 * 例：`mage_vl` 是 **candle 引擎**里的 Mage-VL 实现（neuron 侧
 * `NEURON_LLM_RUNTIME=mage_vl` 选的是 candle 引擎内部的那一支，**不是**换一个后端；
 * 那一族随 `candle` 这个 Cargo feature 编译 ⇒ ⇒ **没有** `mage_vl` 这个 feature）。
 */
function parseEngineImplVariants(backend) {
  const out = [];
  const specs = backend.engine_impl_variants;
  if (!specs || typeof specs !== 'object') return out;
  for (const implId of Object.keys(specs)) {
    const s = specs[implId] || {};
    out.push([
      implId,
      {
        label: s.label || '',
        dispatch: s.dispatch || '',
        runtime_env: s.runtime_env || '',
        neuron_features: s.neuron_features || [],
        accel_rule: s.accel_rule || '',
        status_note: s.status_note || '',
        source: s.source || [],
      },
    ]);
  }
  return out;
}

/** `engine_impl` ⇒ **后端轴上的条目 id**（**归位规则**）。 */
function axisBackendOf(backendsList, variants, engineImpl) {
  if (backendsList.some((b) => b.id === engineImpl)) return engineImpl;
  const hit = variants.find(([implId]) => implId === engineImpl);
  return hit ? hit[1] : null;
}

/** `engine_impl` ⇒ 后端轴 id 的**归位表**。 */
function buildAxisMap(models, modelIdsFor, backendsList, variants) {
  const map = new Map();
  const ids = [...models.map((m) => m.engine_impl), ...modelIdsFor.map((r) => r.engine)];
  for (const id of ids) {
    if (!map.has(id)) {
      const axis = axisBackendOf(backendsList, variants, id);
      if (axis) map.set(id, axis);
    }
  }
  return map;
}

/** 变体索引里找「这个 engine_impl 在这个后端上的变体」。 */
function findVariant(variants, engineImpl, hostBackend) {
  const hit = variants.find(([implId, host]) => implId === engineImpl && host === hostBackend);
  return hit ? hit[2] : null;
}

function buildCells(models, capEngines, modelIdsFor, backends, channels, variants, runtimeNotes) {
  // ⚠️ **键是「(模型 id, 后端轴 id)」** —— 不是光模型 id：同一个 id 可能落在
  //    **两条不同的后端轴**上（登记面那枚 `minicpm5-2b` 走 candle；实测权重件
  //    那一枚 `minicpm5-2b` 是 GGUF，走 llama.cpp）⇒ ⇒ 只按 id 索引 ⇒ ⇒ 后者
  //    会把前者的引擎实现/能力槽顶掉 ⇒ ⇒ 那一格的 `neuron_engine_impl` 就是错的
  //    ⇒ ⇒ **假读数**。
  const neuronsByKey = new Map();
  // ⚠️ **id 兜底那张表保留着**：neuron 自己那份 `model_ids_for()` 会把**同一枚模型**
  //    配到**另一个后端**上（例如 `minicpm5-1b` 在 supported.rs 里是 candle，
  //    但 neuron 的矩阵说 mistralrs 也能服务它）⇒ ⇒ 那一格的模型信息按 id 拿
  //    ⇒ ⇒ 与既有行为一致（不许顺手改口径）。
  const neuronsById = new Map();
  const pairs = new Map();
  const addPair = (modelId, backendId, source) => {
    const key = modelId + '|' + backendId;
    if (!pairs.has(key)) pairs.set(key, { model: modelId, backend: backendId, sources: [] });
    const p = pairs.get(key);
    if (source && !p.sources.includes(source)) p.sources.push(source);
  };
  // ⚠️ **归位**：模型自己的 `engine_impl` 可能是某个后端的**模型族实现变体**
  //    （例如 `mage_vl` ⇒ 落在 `candle` 那条轴上）⇒ ⇒ 格子形态是
  //    「模型 × 后端 × 加速档」，不是「模型 × 实现 × 档」。
  const axisMap = buildAxisMap(models, modelIdsFor, backends.backends, variants);
  for (const m of models) {
    const axis = axisMap.get(m.engine_impl) || m.engine_impl;
    neuronsByKey.set(m.id + '|' + axis, m);
    if (!neuronsById.has(m.id)) neuronsById.set(m.id, m);
  }
  for (const m of models) addPair(m.id, axisMap.get(m.engine_impl) || m.engine_impl, m.source);
  for (const row of modelIdsFor) addPair(row.model, axisMap.get(row.engine) || row.engine, row.source);

  const cells = [];
  for (const platform of PLATFORMS) {
    const platformChannels = channels.channels.filter((c) => platform.channels.includes(c.id));
    for (const channel of platformChannels) {
      for (const pair of pairs.values()) {
        const model = neuronsByKey.get(pair.model + '|' + pair.backend) || neuronsById.get(pair.model);
        const backend = backends.backends.find((b) => b.id === pair.backend);
        if (!backend || !model) continue;
        // ⚠️ **变体那一族的加速档另有口径** —— 它**不读** NEURON_DEVICE
        //    （设备是运行时自选）⇒ ⇒ 那一档按**渠道的设备档**记
        //    （CUDA 渠道 ⇒ device=cuda；其余 ⇒ device=cpu）⇒ ⇒ 每格恰好一档。
        const variant = findVariant(variants, model.engine_impl, pair.backend);
        const accelList =
          variant && variant.accel_rule === 'channel-device'
            ? ['device=' + (channel.gpu_backend || 'cpu')]
            : backend.accel_switches || [];
        for (const accel of accelList) {
          if (!accelApplies(accel, channel, platform)) continue;
          // ⚠️ **变体那一族的实情**（status_note）挂进这一格后端条目的
          //    `model_notes[模型 id]` ⇒ ⇒ `staticStatus` 的**每一支**都会带上。
          let backendForCell = backend;
          // ⚠️ **「实测权重件」那一枚的实情**（不在 neuron 登记面）⇒ ⇒
          //    挂进这一格后端条目的 `model_notes[模型 id]` ⇒ ⇒ 每一支
          //    status 都会带上它 ⇒ ⇒ 格子里查得到「这一枚是实测才发现的」
          //    ⇒ ⇒ 不会把「实测」读成「登记支持」。
          const runtimeNote = runtimeNotes ? runtimeNotes.get(pair.model + '|' + pair.backend) : null;
          if (runtimeNote && !((backendForCell.model_notes || {})[model.id])) {
            backendForCell = Object.assign({}, backendForCell, {
              model_notes: Object.assign({}, backendForCell.model_notes || {}, {
                [model.id]: runtimeNote,
              }),
            });
          }
          if (variant) {
            if (variant.status_note && !((backendForCell.model_notes || {})[model.id])) {
              backendForCell = Object.assign({}, backendForCell, {
                model_notes: Object.assign({}, backendForCell.model_notes || {}, {
                  [model.id]: variant.status_note,
                }),
              });
            }
            // ⚠️ **变体那一族要哪个 feature**，由**它自己那条分支上面的门**说了算
            //    （neuron: `#[cfg(feature = "candle")] Some("mage_vl") => {`）
            //    ⇒ ⇒ 渠道必须带那些 feature ⇒ ⇒ 缺了就判「不在渠道里」。
            if ((variant.neuron_features || []).length) {
              backendForCell = Object.assign({}, backendForCell, {
                neuron_features: variant.neuron_features.slice(),
              });
            }
          }
          // 这一格要钉的 neuron **分派目标**（⚠️ 与后端轴**不是**一回事）。
          const dispatch = variant && variant.dispatch ? variant.dispatch : pair.backend;
          const st = staticStatus({ backend: backendForCell, accel, channel, platform, model });
          const knobSpec = KNOB_CACHE.get(accel) || {};
          cells.push({
            id: platform.id + ':' + channel.id + ':' + pair.model + '@' + pair.backend + '/' + accel,
            platform: platform.id,
            channel: channel.id,
            channel_gpu_backend: channel.gpu_backend || null,
            model: pair.model,
            capability: model.capability,
            backend: pair.backend,
            backend_family: backend.family,
            accel,
            accel_kind: knobSpec.kind || 'off',
            accel_env: knobSpec.env || null,
            runtime_env: runtimeEnvFor(model.capability),
            neuron_engine_impl: model.engine_impl,
            // ⚠️ **这一格钉在哪个 neuron 分派目标上** —— 通常 == backend；但
            //    「模型族实现变体」那一格**不是**（后端轴是 candle，实现是 mage_vl）
            //    ⇒ ⇒ 钉成 candle 会跑到**通用腿**上。
            neuron_dispatch: dispatch,
            status: st.status,
            status_reason: st.reason,
            product_channel_ready: st.product_channel_ready !== false,
            bench_only_features: st.bench_only_features || [],
            // ⚠️ **变体那一族还要带上变体自己的出处** —— 否则这一格的出处里
            //    只剩宿主后端那几条 ⇒ ⇒ 「为什么这枚模型落在 candle 那条轴上」
            //    （即「它是 candle 引擎里的 Mage-VL 实现」）在格子里**查不到**。
            source: pair.sources
              .concat(backend.source)
              .concat(variant ? variant.source : []),
          });
        }
      }
    }
  }
  cells.sort((a, b) =>
    a.platform === b.platform
      ? a.channel === b.channel
        ? a.model === b.model
          ? a.backend === b.backend
            ? a.accel.localeCompare(b.accel)
            : a.backend.localeCompare(b.backend)
          : a.model.localeCompare(b.model)
        : a.channel.localeCompare(b.channel)
      : a.platform.localeCompare(b.platform)
  );
  return cells;
}

function renderDoc(matrix) {
  const L = [];
  L.push('# Android 测试矩阵 —— neuron 支持的模型 × 后端 × 加速开关');
  L.push('');
  L.push('> ⚠️ **这份清单是生成的**，别手改 —— 改 ' + T + 'scripts/gen-neuron-android-matrix.mjs' + T);
  L.push('> 或 ' + T + 'benchmark/suites/neuron-android-backends.json' + T + '，然后重跑生成器。');
  L.push('> 校验：' + T + 'node scripts/gen-neuron-android-matrix.mjs --check' + T + '。');
  L.push('');
  L.push('> 口径：**后端＝neuron 自己暴露的后端**（源码里的 ' + T + 'engine_impl' + T + '）；');
  L.push('> **加速开关＝neuron 自己的环境开关**。宿主侧不拼 MNN / LiteRT 后端。');
  L.push('');
  L.push('生成时间：' + matrix.generated_at);
  L.push('');
  L.push('## 基准机');
  L.push('');
  L.push('| 项 | 值 |');
  L.push('|---|---|');
  const d = matrix.device;
  L.push('| 序列号 | ' + T + d.serial + T + ' |');
  L.push('| 机型 | ' + d.model + '（' + d.codename + '） |');
  L.push('| SoC | ' + d.soc + ' |');
  L.push('| 系统 | Android ' + d.android + ' |');
  L.push('| 加速库 | ' + d.accel_libraries.join('、') + ' |');
  L.push('');
  for (const n of d.notes || []) L.push('- ' + n);
  L.push('');
  L.push('## 矩阵从哪几份真实列表推导出来');
  L.push('');
  L.push('| # | 来源 | 取什么 |');
  L.push('|---|---|---|');
  for (const s of matrix.sources) L.push('| ' + s.id + ' | ' + T + s.path + T + ' | ' + s.what + ' |');
  L.push('');
  L.push('## 平台与渠道（档）');
  L.push('');
  L.push('| 平台 | 渠道（档） | 宿主 | neuron feature | gpu_backend | 格数 |');
  L.push('|---|---|---|---|---|---|');
  for (const p of matrix.platforms) {
    for (const cid of p.channels) {
      const ch = matrix.channels.find((c) => c.id === cid);
      const n = matrix.cells.filter((c) => c.platform === p.id && c.channel === cid).length;
      L.push('| ' + p.id + ' | ' + cid + ' | ' + (ch ? ch.host : '?') + ' | ' + (ch ? ch.neuron_features.join('、') : '?') + ' | ' + (ch && ch.gpu_backend ? ch.gpu_backend : '—') + ' | ' + n + ' |');
    }
  }
  L.push('');
  L.push('## 格子总览（分平台）');
  L.push('');
  L.push('| 平台 | 状态 | 格数 |');
  L.push('|---|---|---|');
  for (const p of matrix.platforms) {
    const byStatus = {};
    for (const c of matrix.cells.filter((x) => x.platform === p.id)) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    for (const [k, v] of Object.entries(byStatus).sort()) L.push('| ' + p.id + ' | ' + k + ' | ' + v + ' |');
  }
  L.push('');
  L.push('## 后端与加速开关目录');
  L.push('');
  L.push('| 后端 | 加速开关 | 需要 feature | bench 侧额外开的档 | 接线 | 出处 |');
  L.push('|---|---|---|---|---|---|');
  for (const b of matrix.backends) {
    L.push(
      '| ' + T + b.id + T + ' | ' + b.accel_switches.map((a) => T + a + T).join('、') +
        ' | ' + (b.neuron_features || []).join('、') +
        ' | ' + ((b.bench_features || []).length ? (b.bench_features || []).join('、') : '—') +
        ' | ' + b.source.map((s) => T + s + T).join('<br>') + ' |'
    );
  }
  L.push('');
  L.push('> ⚠️ **「需要 feature」与「bench 侧额外开的档」是两个集合** —— 前者＝**产品渠道**今天带了什么（渠道表 `neuron_features`）；',
  '> 后者＝**bench 侧那份独立 neuron 实例**额外开的档（产品链还没转发 ⇒ ⇒ 那一跳登记在 `scripts/neuron-channels.json` 的 `known_gaps`）⇒ ⇒',
  '> 所以「bench 侧额外开的档」非空的后端：**格子是能跑的**（bench 侧跑），但格子的 `product_channel_ready` ＝ false（产品渠道今天还没带 ⇒ ⇒ 不许当成出货能力）。');
  L.push('## 格子总览');
  L.push('');
  const byStatus = {};
  for (const c of matrix.cells) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
  L.push('| 状态 | 格数 |');
  L.push('|---|---|');
  for (const [k, v] of Object.entries(byStatus).sort()) L.push('| ' + k + ' | ' + v + ' |');
  L.push('| **合计** | **' + matrix.cells.length + '** |');
  L.push('');
  L.push('## 全量清单（模型 × 后端 × 加速）');
  L.push('');
  L.push('| 平台 | 渠道 | 模型 | 能力 | 后端 | 加速 | 状态 | 原因 | 依据 |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const c of matrix.cells) {
    L.push(
      '| ' + c.platform + ' | ' + c.channel + ' | ' + T + c.model + T + ' | ' + c.capability + ' | ' + T + c.backend + T + ' | ' + T + c.accel + T +
        ' | ' + c.status + ' | ' + c.status_reason + ' | ' +
        c.source.map((s) => T + s + T).join('<br>') + ' |'
    );
  }
  L.push('');
  L.push('## 模型的完整清单（来自 ' + T + 'SupportedModel::info()' + T + '）');
  L.push('');
  L.push('| 模型 id | 能力槽 | neuron 的引擎 | 架构族 | 出处 |');
  L.push('|---|---|---|---|---|');
  for (const m of matrix.models) {
    L.push(
      '| ' + T + m.id + T + ' | ' + m.capability + ' | ' + T + m.engine_impl + T + ' | ' +
        (m.families.join(', ') || '—') + ' | ' + T + m.source + T + ' |'
    );
  }
  L.push('');
  return L.join('\n');
}

// ---------------------------------------------------------------------------
// 5. 主流程
// ---------------------------------------------------------------------------

function main() {
  const args = parseArgs(process.argv);
  const neuronDir = locateNeuron(args.neuron);
  if (!neuronDir) {
    console.error(
      '[neuron-android-matrix] 找不到 neuron 源码目录 ⇒ 判不了（退出码 2）。\n' +
        '  试法：--neuron <dir> 或环境变量 NEURON_DIR，或把 neuron 放在仓库同级目录。'
    );
    process.exit(2);
  }

  const supportedSrc = readText(join(neuronDir, 'src', 'models', 'supported.rs'));
  const matrixSrc = readText(join(neuronDir, 'src', 'bench', 'model_matrix.rs'));
  const accelSrc = readText(join(neuronDir, 'src', 'accel.rs'));
  const configSrc = readText(join(neuronDir, 'src', 'config.rs'));

  const models = parseSupportedModels(supportedSrc);
  const capEngines = parseCapabilityEngines(matrixSrc);
  const modelIdsFor = parseModelIdsFor(matrixSrc);
  const accelKnobs = parseAccelKnobs(accelSrc);

  if (!models.length) {
    console.error('[neuron-android-matrix] supported.rs 解析出 0 枚模型 ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  if (!modelIdsFor.length) {
    console.error('[neuron-android-matrix] model_matrix.rs 解析出 0 行 ⇒ 判不了（退出码 2）');
    process.exit(2);
  }

  const backends = JSON.parse(readText(BACKENDS_PATH));
  const channels = JSON.parse(readText(CHANNELS_PATH));
  // ⚠️ **neuron 侧的改动清单** —— 这一刀有一半改动**不在 shadow 工作树里**（在 neuron 仓）
  // ⇒ ⇒ 清单必须跟着矩阵走（矩阵 → 报告 → 架构文档）⇒ ⇒ 接手的人才知道还要带 neuron。
  const changes = existsSync(CHANGES_PATH) ? JSON.parse(readText(CHANGES_PATH)) : null;
  const knobs = new Map(Object.entries(backends.accel_switches || {}));
  KNOB_CACHE = knobs; // buildCells 里的 accelApplies 用的是这一份

  // ---- 出处回源核对 ----
  const problems = [];

  // ---- 后端接线状态：从 neuron 源码判，再与目录里的声明对账 ----
  // ⚠️ 目录里手写的 wiring 只是**声明**；判定以源码为准 ⇒ ⇒ 声明过期 ⇒ 判不了
  //（退出码 2）⇒ ⇒ 不许让「目录说有、源码没有」这种不一致悄悄活着。
  const dispatchText = faceText(neuronDir, DISPATCH_FACE);
  const registryText = faceText(neuronDir, REGISTRY_FACE);
  for (const b of backends.backends) {
    b.wiring_derived = classifyWiring(b.id, dispatchText, registryText);
    const declared = b.wiring || 'wired';
    if (declared !== b.wiring_derived) {
      problems.push(
        'backend ' + b.id + ' 的接线声明（' + declared + '）与源码判定（' +
          b.wiring_derived + '）不一致 ⇒ ⇒ 目录里的 wiring 字段过期了（neuron 侧接线状态变了）'
      );
    }
  }

  // ---- 「**实测权重件**」那一层（C 段）----
  //
  // ⚠️ **它在另一个文件里**（`neuron-android-runtime-models.json`，与后端目录同目录）
  //    ⇒ ⇒ **不是**从 neuron 源码解析的（neuron 源码里**没有**它们 —— 那正是这一层
  //    存在的理由）⇒ ⇒ 出处指向**真机实测快照**（neuron 仓里提交的那份 run）。
  const runtimeModels = [];
  if (existsSync(RUNTIME_MODELS_PATH)) {
    const parsed = parseRuntimeModels(readText(RUNTIME_MODELS_PATH));
    problems.push(...parsed.problems);
    runtimeModels.push(...parsed.models);
    for (const rm of runtimeModels) {
      problems.push(...verifyAllCitations(rm.citations, neuronDir, '实测权重件 ' + rm.model.id));
      if (!backends.backends.some((b) => b.id === rm.model.engine_impl)) {
        problems.push('实测权重件 ' + rm.model.id + ' 的 engine_impl ' + rm.model.engine_impl + ' 不在后端目录里');
      }
      if (models.some((m) => m.id === rm.model.id && m.engine_impl === rm.model.engine_impl)) {
        problems.push('实测权重件 ' + rm.model.id + ' 与登记面里那一枚撞了（同一个 id ＋ 同一个后端）⇒ ⇒ 两枚格子会撞');
      }
    }
  }

  // ---- 模型族实现变体（engine_impl ⇒ 宿主后端） ----
  //
  // ⚠️ **「变体」不是「后端」**：它是某个后端引擎**内部**的一支实现 ⇒ ⇒ 落在那个
  // 后端的轴上，但**保留自己的加速档口径与分派目标**（钉错了 ⇒ ⇒ 跑到通用腿 ⇒ ⇒ 假读数）。
  const variants = [];
  for (const b of backends.backends) {
    for (const [implId, v] of parseEngineImplVariants(b)) {
      variants.push([implId, b.id, v]);
    }
  }

  for (const b of backends.backends) {
    problems.push(...verifyAllCitations(b.source, neuronDir, 'backend ' + b.id));
  }
  // 改动清单里的每个锚点都要在 neuron 源码里**回源核对** ⇒ ⇒ 清单不许与源码脱节。
  if (changes) {
    for (const c of changes.changes || []) {
      for (const a of c.anchors || []) {
        problems.push(
          ...verifyAllCitations(['neuron:' + c.file + '@(' + a + ')'], neuronDir, '改动清单 ' + c.file)
        );
      }
    }
  }
  for (const [id, sw] of knobs) {
    problems.push(...verifyAllCitations(sw.source, neuronDir, 'accel ' + id));
  }
  // 后端目录里的每个后端，必须真的是 neuron 源码里的一个 engine_impl。
  const neuronEngineIds = new Set([
    ...Object.values(capEngines).flatMap((c) => c.engines.map((e) => e.id)),
    ...modelIdsFor.map((r) => r.engine),
    ...models.map((m) => m.engine_impl),
  ]);
  for (const b of backends.backends) {
    if (!neuronEngineIds.has(b.id)) {
      problems.push('backend ' + b.id + ' 不是 neuron 源码里的任何一个后端（engine_impl）');
    }
  }
  // ---- 模型族实现变体对账 ----
  for (const [implId, host, v] of variants) {
    if (!neuronEngineIds.has(implId)) {
      problems.push('变体 ' + implId + ' 不是 neuron 源码里的任何一个 engine_impl');
    }
    if (v.dispatch && !neuronEngineIds.has(v.dispatch)) {
      problems.push(
        '变体 ' + implId + ' 的分派目标 ' + v.dispatch + ' 不是 neuron 源码里的任何一个 engine_impl'
      );
    }
    if (!backends.backends.some((b) => b.id === host)) {
      problems.push('变体 ' + implId + ' 的宿主后端 ' + host + ' 不在后端目录里');
    }
    // ⚠️ **分派目标必须是 neuron 分派面里真的有的选择器分支** ⇒ ⇒ 否则钉它
    //    等于钉了个**没人认的值** ⇒ ⇒ 而 `/v1/test/pin` 的读回是**请求的**
    //    那一档（不是引擎实际用的那一档）⇒ ⇒ 读回**照样对得上** ⇒ ⇒ **假绿**。
    if (v.dispatch && !hasSelectorLiteral(dispatchText, v.dispatch)) {
      problems.push(
        '变体 ' + implId + ' 的分派目标 ' + v.dispatch +
          ' 在 neuron 的分派面里没有选择器分支 ⇒ ⇒ 钉它等于钉了个没人认的值'
      );
    }
    // ⚠️ **分支上面那几道 feature 门**必须与目录里声明的 `neuron_features`
    //    **是同一个集合** ⇒ ⇒ 渠道缺了那个 feature ⇒ ⇒ 那一格**根本不存在**。
    if (v.dispatch) {
      const gates = dispatchBranchCfgFeatures(dispatchText, v.dispatch);
      if (gates) {
        const a = gates.slice().sort();
        const b = (v.neuron_features || []).slice().sort();
        if (a.join(',') !== b.join(',')) {
          problems.push(
            '变体 ' + implId + ' 的分派目标 ' + v.dispatch + ' 在源码里的 feature 门是 [' +
              gates.join(', ') + ']，目录里声明的是 [' + (v.neuron_features || []).join(', ') +
              '] ⇒ ⇒ 两者必须是同一个集合'
          );
        }
      }
    }
    problems.push(...verifyAllCitations(v.source, neuronDir, '变体 ' + implId));
  }
  // `channel-device` 口径：矩阵覆盖到的每一个渠道都要能落出一个**已定义**的加速档。
  for (const platform of PLATFORMS) {
    for (const channel of channels.channels) {
      if (!platform.channels.includes(channel.id)) continue;
      const accelId = 'device=' + (channel.gpu_backend || 'cpu');
      for (const [implId, , v] of variants) {
        if (v.accel_rule === 'channel-device' && !knobs.has(accelId)) {
          problems.push(
            '变体 ' + implId + ' 在渠道 ' + channel.id + ' 上要落的加速档 ' + accelId + ' 没有定义'
          );
        }
      }
    }
  }
  // neuron 的每一个 engine_impl，都必须在这张目录里有对应条目（不许漏）。
  //
  // ⚠️ 「在目录里」有两种形态：① 自己就是后端轴上的一条；② 是某个后端的
  //    **模型族实现变体**（例如 `mage_vl` ⇒ candle 那一族里的 Mage-VL 实现）
  //    ⇒ ⇒ 两种都算「在目录里」⇒ ⇒ 两者都不是才是真缺口。
  for (const m of models) {
    if (!axisBackendOf(backends.backends, variants, m.engine_impl)) {
      problems.push('neuron 的后端 ' + m.engine_impl + '（模型 ' + m.id + '）不在 Android 后端目录里');
    }
  }
  // 后端引用的每个加速开关都必须有定义（不许「后端说 device=cuda、目录里没有」）。
  for (const b of backends.backends) {
    for (const a of b.accel_switches || []) {
      if (!knobs.has(a)) problems.push('backend ' + b.id + ' 引用了未定义的加速开关 ' + a);
    }
  }
  for (const id of knobs.keys()) {
    if (!backends.backends.some((b) => (b.accel_switches || []).includes(id))) {
      problems.push('加速开关 ' + id + ' 没有任何后端用它');
    }
  }
  // 加速开关用到的环境变量，必须在 neuron 源码里真的存在。
  for (const [id, sw] of knobs) {
    const varName = (sw.env || '').split('=')[0];
    if (varName && !accelSrc.includes(varName) && !configSrc.includes(varName)) {
      problems.push('加速开关 ' + id + ' 的环境变量 ' + varName + ' 在 neuron 源码里找不到');
    }
  }
  // 加速开关的**取值**必须真的被 neuron 认（不许目录里写一个 neuron 根本没有的档）。
  for (const [id, sw] of knobs) {
    if (!sw.values_source) continue;
    const file = citationFile(sw.values_source, neuronDir);
    if (!file) {
      problems.push('加速开关 ' + id + ' 的 values_source 指向的文件不存在：' + sw.values_source);
      continue;
    }
    const value = id.includes('=') ? id.split('=')[1] : null;
    if (value && !readText(file).includes('"' + value + '"')) {
      problems.push(
        '加速开关 ' + id + ' 的取值 ' + value + ' 在 ' + sw.values_source +
          ' 指向的文件里找不到 ⇒ ⇒ neuron 不认这一档'
      );
    }
  }

  if (problems.length) {
    console.error('[neuron-android-matrix] 出处回源核对没过 ⇒ 判不了（退出码 2）：');
    for (const p of problems) console.error('  - ' + p);
    process.exit(2);
  }

  // ---- 组矩阵 ----
  const mobileChannel = channels.channels.find((c) => c.id === 'mobile-android');
  const mobileFeatures = new Set(mobileChannel ? mobileChannel.neuron_features : []);
  const neuronsById = new Map(models.map((m) => [m.id, m]));

  const pairs = new Map();
  const addPair = (modelId, backendId, source) => {
    const key = modelId + '|' + backendId;
    if (!pairs.has(key)) pairs.set(key, { model: modelId, backend: backendId, sources: [] });
    const p = pairs.get(key);
    if (source && !p.sources.includes(source)) p.sources.push(source);
  };
  const axisMap = buildAxisMap(models, modelIdsFor, backends.backends, variants);
  for (const m of models) addPair(m.id, axisMap.get(m.engine_impl) || m.engine_impl, m.source);
  for (const row of modelIdsFor) addPair(row.model, axisMap.get(row.engine) || row.engine, row.source);

  // ⚠️ **「实测权重件」那一层并进模型轴**（C 段）⇒ ⇒ 顺序是「先登记、后实测」
  //    ⇒ ⇒ 模型轴的顺序也把两类分开 ⇒ ⇒ 读者一眼能看出哪几枚是实测才发现的。
  const registryModelCount = models.length;
  const runtimeNotes = new Map();
  for (const rm of runtimeModels) {
    models.push(rm.model);
    // ⚠️ **键是「(模型 id, 后端轴 id)」** —— 不是光 id：登记面那枚 `minicpm5-2b`
    //    与实测权重件那一枚**同 id** ⇒ ⇒ 只按 id 挂实情 ⇒ ⇒ 登记面那几格也会
    //    挂上「这一枚是实测权重件」⇒ ⇒ **说错话**。
    const axis = axisBackendOf(backends.backends, variants, rm.model.engine_impl) || rm.model.engine_impl;
    runtimeNotes.set(rm.model.id + '|' + axis, rm.note);
  }

  const cells = buildCells(models, capEngines, modelIdsFor, backends, channels, variants, runtimeNotes);
  cells.sort((a, b) =>
    a.model === b.model
      ? a.backend === b.backend
        ? a.accel.localeCompare(b.accel)
        : a.backend.localeCompare(b.backend)
      : a.model.localeCompare(b.model)
  );

  const matrix = {
    schema: 'shadow.neuron-android-matrix/2',
    generated_at: new Date().toISOString(),
    generator: 'scripts/gen-neuron-android-matrix.mjs',
    neuron_dir: neuronDir,
    device: backends.device,
    platforms: PLATFORMS,
    channels: channels.channels.map((c) => ({
      id: c.id,
      host: c.host,
      platforms: c.platforms,
      neuron_features: c.neuron_features,
      gpu_backend: c.gpu_backend || null,
    })),
    sources: [
      { id: 'S1', path: 'neuron:src/models/supported.rs', what: 'neuron 编译期支持的**每一枚模型**（' + T + 'SupportedModel::info()' + T + '：id / 能力槽 / 引擎实现 / 架构族）' },
      { id: 'S2', path: 'neuron:src/bench/model_matrix.rs', what: 'neuron 自己那份「**同一个模型 × 每个能服务它的后端**」矩阵（' + T + 'Capability::engines()' + T + ' ＋ ' + T + 'model_ids_for()' + T + '）' },
      { id: 'S3', path: 'neuron:src/accel.rs', what: 'neuron 的加速开关字面量（' + T + 'NEURON_LLM_DTYPE' + T + ' / ' + T + 'NEURON_MISTRALRS_ISQ' + T + ' / ' + T + 'NEURON_USE_FLASH_ATTN' + T + '）' },
      { id: 'S4', path: 'neuron:src/config.rs', what: '设备选择枚举（' + T + 'DeviceSelection' + T + '：Auto / Cpu / Nvidia / Apple / Vulkan）与 ' + T + 'NEURON_DEVICE' + T },
      { id: 'S5', path: 'neuron:src/server/state.rs', what: '按能力槽选运行时的那一段（' + T + 'NEURON_LLM_RUNTIME' + T + ' / ' + T + 'NEURON_ASR_RUNTIME' + T + ' / … ⇒ 后端固定入口的落点）' },
      { id: 'S6', path: 'shadow:scripts/neuron-channels.json', what: '渠道表 —— 移动端渠道（mobile-android）带哪些 neuron feature ⇒ 哪些格子今天就编得出来' },
      { id: 'S7', path: 'shadow:benchmark/suites/neuron-android-backends.json', what: 'Android 后端/加速目录（每条出处都回源核对过）' },
      { id: 'S8', path: 'shadow:benchmark/suites/neuron-android-runtime-models.json', what: '「**实测权重件**」登记面（C 段）—— 真机上跑出读数、但**不在 neuron 登记面**的那些 GGUF 权重件（出处指向真机实测快照）' },
    ],
    accel_knobs: accelKnobs,
    neuron_changes: changes,
    neuron_capability_engines: capEngines,
    models,
    backends: backends.backends,
    accel_switches: backends.accel_switches,
    cells,
    stats: {
      models: models.length,
      registry_models: registryModelCount,
      runtime_only_models: runtimeModels.length,
      model_backend_pairs: new Set(cells.map((c) => c.model + '|' + c.backend)).size,
      cells: cells.length,
      ready: cells.filter((c) => c.status === 'ready').length,
    },
  };

  const json = JSON.stringify(matrix, null, 2) + '\n';

  if (args.check) {
    if (!existsSync(MATRIX_PATH)) {
      console.error('[neuron-android-matrix] 仓里没有矩阵文件 ⇒ 判红（退出码 1）');
      process.exit(1);
    }
    // ⚠️ 归一化四处**不该判红**的噪声：① 生成时间戳；② 出处里的**行号**
    // （neuron 挪一行代码不该让矩阵判成过期 ⇒ ⇒ 行号在引用形式里只作导航）；
    // ③ **行尾**（CRLF ↔ LF）；④ **本机绝对路径**（`neuron_dir`）。
    //
    // ⚠️ **③ 是承重面，不是装饰** —— 本仓 `core.autocrlf=true`
    // ⇒ ⇒ 仓里所有 blob 都是 LF，但**工作树**在 Windows 上检出成 **CRLF**
    // ⇒ ⇒ 而本对照物比的是**原始文本**（不是解析后的 JSON）⇒ ⇒ 不归一行尾：
    //   · Windows 工作树（CRLF）比自己的推导（LF）⇒ ⇒ **恒红**（假红）；
    //   · Rust 侧比的是**解析后的 JSON** ⇒ ⇒ 行尾无关 ⇒ ⇒ 恒绿。
    // ⇒ ⇒ 两道闸的结论就此分叉 ⇒ ⇒ 判据
    //   `the_check_verdict_matches_the_node_reference` 当场红（「Rust=0 Node=1」）⇒ ⇒
    //   **「闸的结论一致」这一格要求两边对**同一份内容**给出同一结论** ⇒ ⇒ 行尾必须先归一。
    //    （与 `scripts/lib/eol.mjs` 同一套口径：**生成物一律 LF 落盘，比对时归一行尾**。）
    //
    // ⚠️ **④ 同样承重，而且比 ③ 更深一层** —— `neuron_dir` 是**本机绝对路径**
    // （哪棵 neuron 树被推导了）⇒ ⇒ 两侧定位到**不同的树**时（显式参数／`NEURON_DIR`／
    // 同级目录／兜底路径，四条候选里命中哪条取决于**本机长什么样**）
    // ⇒ ⇒ 两边写出来的 `neuron_dir` 字段**逐字不同** ⇒ ⇒ 逐字比当场红。
    // 而 Rust 侧的 `normalize()` **把 `neuron_dir` 这个键整个删掉**再比
    // ⇒ ⇒ 同一份内容 ⇒ ⇒ Rust 恒绿 ／ Node 恒红 ⇒ ⇒ **两道闸结论分叉**
    // ⇒ ⇒ 判据当场红（「Rust=0 Node=1」）。
    // ⇒ ⇒ 归一口径必须**与 Rust 侧同款**（删键／替值 ⇒ ⇒ 比的是「同一份内容」）。
    const strip = (s) =>
      s
        .replace(/\r\n/g, '\n')
        .replace(/"generated_at": "[^"]*"/, '"generated_at": "<stamp>"')
        .replace(/"neuron_dir": "[^"]*"/, '"neuron_dir": "<abs-dir>"')
        .replace(/((?:neuron|shadow|host):[^"]*?):\d+\(/g, '$1:(');
    if (strip(readText(MATRIX_PATH)) !== strip(json)) {
      console.error(
        '[neuron-android-matrix] 仓里的矩阵与当前 neuron 源码推导出的不一致 ⇒ 判红（退出码 1）\n' +
          '  修法：node scripts/gen-neuron-android-matrix.mjs'
      );
      process.exit(1);
    }
    console.log('[neuron-android-matrix] 矩阵与当前 neuron 源码一致 ✔');
    return;
  }

  mkdirSync(dirname(args.out), { recursive: true });
  writeFileSync(args.out, json, 'utf8');
  mkdirSync(dirname(args.doc), { recursive: true });
  writeFileSync(args.doc, renderDoc(matrix), 'utf8');
  console.log(
    '[neuron-android-matrix] 写入 ' + args.out + '\n' +
      '[neuron-android-matrix] 写入 ' + args.doc + '\n' +
      '[neuron-android-matrix] 模型 ' + matrix.stats.models + ' 枚 · 模型×后端 ' +
      matrix.stats.model_backend_pairs + ' 组 · 格子 ' + matrix.stats.cells + ' 个'
  );
}

main();
