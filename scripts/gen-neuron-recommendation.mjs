#!/usr/bin/env node
/**
 * **最优引擎推荐 artifact** 生成器 —— 从**统一表**（546 格那套）派生。
 *
 * ## 它是什么
 *
 * 「这一格跑多快」是**观测**（统一表的行）⇒ ⇒ 「这一格该被选」是**结论**
 * ⇒ ⇒ 结论的对象不是格子，而是「平台 × 渠道 × **模型族**」⇒ ⇒ 它是**独立
 * artifact**（schema `neuron.engine-recommendation/1`），**不塞进既有 cell 维度**。
 *
 * ## 口径（三条）
 *
 * 1. **只从有真读数的候选里选** ⇒ ⇒ 一个可用的候选都没有 ⇒ ⇒ **没有推荐**（不假绿）。
 * 2. **不跨量化档说「引擎 A 比引擎 B 快」** ⇒ ⇒ 候选之间量化档／dtype 不同
 *    ⇒ ⇒ 结论只能读成「这两套端到端方案里哪套快」⇒ ⇒ `reason` 里**必须**写明。
 * 3. **平台结论分列** ⇒ ⇒ 键里带 `platform` ＋ `channel` ⇒ ⇒ Windows 的
 *    CUDA 与 Android 的 QNN 不合并。
 *
 * ## 版本戳从哪来（**真值，不估算**）
 *
 * 每一行读数都带「读数出处：run <run id>」⇒ ⇒ 那个 run 的 `run.json` 里有
 * `device{}`（机型／SoC／ABI）与 `neuron{commit}` ⇒ ⇒
 *
 * - **平台戳** ← 那个 run 的 `device{}`（os／arch 由 ABI 推，CPU 型号＝SoC）；
 * - **neuron 戳** ← 那个 commit 的 `Cargo.toml` 版本 ＋ `Cargo.lock` 里**当时**的
 *   引擎 crate 版本（`git show <commit>:Cargo.lock` ⇒ ⇒ 是**那一版真用的**引擎版本，
 *   不是今天树上的版本）；
 * - **构建指纹** ← bench 当时**没有记录** ⇒ ⇒ 如实留空 ⇒ ⇒ neuron 侧判为
 *   「判不了是否过期」⇒ ⇒ **不假装它是 current**。
 *
 * ## 用法
 *
 *   node scripts/gen-neuron-recommendation.mjs [--unified <json>] [--out <json>]
 *                                              [--neuron <dir>] [--snapshots <dir>]
 *                                              [--md-out <md>]
 *                                              [--neuron-snapshot <json>] [--check]
 *
 * ## `--check` 的三种结局（**不许假红**）
 *
 * - **✅ 一致**（退出码 0）—— 逐字比过了。
 * - **❌ 对不上**（退出码 1）—— **数据面**就不同 ⇒ ⇒ 该重新生成。
 * - **⚠️ 判不了**（退出码 2）—— 数据面一致，但**版本戳那一面**当场取不到
 *   （缺 `--neuron`／`--snapshots` ⇒ ⇒ 跑快照与引擎版本取不到）⇒ ⇒ 逐字比不了
 *   ⇒ ⇒ **这不是「对不上」** ⇒ ⇒ **不要**按「重新生成」处理（那会把版本戳洗成空）。
 *
 * ## 默认值（**能自动认出来就不用人给**）
 *
 * `--neuron` 默认从**上层**找兄弟仓 `neuron`（`../neuron` → `../../neuron` → …，
 * 找到带 `Cargo.toml` 的那层为止）⇒ ⇒ `--snapshots` 默认
 * `../neuron/docs/benchmarks/data` ⇒ ⇒ 在家族布局里**不带参数**跑 `--check` 也能
 * 拿到**真判**（而不是因为取不到版本戳就假红）。写模式同理：取不到版本戳 ⇒ ⇒
 * **拒绝写**（除非显式 `--allow-stamp-less`）⇒ ⇒ 免得把已记好的版本戳洗成空。
 * 退出码：0 = 生成/校验通过；1 = 对不上（当场判红）；
 * 2 = 判不了（统一表／运行时模型表读不到／版本戳那一面取不到）。
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

export const RECOMMENDATION_SCHEMA = 'neuron.engine-recommendation/1';

/**
 * **引擎 ⇒ 它背后那个 crate** —— 与 neuron 的 `build.rs` 里 `ENGINE_CRATES`
 * **同一份映射** ⇒ ⇒ 两边说的「引擎版本」是同一件事。
 */
export const ENGINE_CRATES = {
  candle: ['candle-core', 'candle-nn', 'candle-transformers'],
  llamacpp: ['llama-cpp-2'],
  mistralrs: ['mistralrs', 'mistralrs-core'],
  litert: ['litert-lm'],
  mnn: ['mnn-rs'],
  ort: ['ort'],
  tract: ['tract-onnx'],
  sherpa: ['sherpa-onnx-sys'],
};

function parseArgs(argv) {
  const out = {
    unified: join(REPO, 'benchmark', 'suites', 'neuron-unified-table.json'),
    runtimeModels: join(REPO, 'benchmark', 'suites', 'neuron-android-runtime-models.json'),
    out: join(REPO, 'benchmark', 'suites', 'neuron-engine-recommendation.json'),
    neuronSnapshot: null,
    // ⚠️ **能自动认出来就不用人给** —— 家族布局里 neuron 是 shadow 的**兄弟仓**
    // ⇒ ⇒ 不带参数跑 `--check` 也能取到版本戳 ⇒ ⇒ 不会因为「取不到戳」就假红。
    neuron: findSiblingNeuron(),
    snapshots: null,
    allowStampLess: false,
    mdOut: null,
    check: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--unified') out.unified = resolve(argv[++i]);
    else if (a === '--runtime-models') out.runtimeModels = resolve(argv[++i]);
    else if (a === '--out') out.out = resolve(argv[++i]);
    else if (a === '--neuron-snapshot') out.neuronSnapshot = resolve(argv[++i]);
    else if (a === '--neuron') out.neuron = resolve(argv[++i]);
    else if (a === '--snapshots') out.snapshots = resolve(argv[++i]);
    else if (a === '--md-out') out.mdOut = resolve(argv[++i]);
    else if (a === '--check') out.check = true;
    else if (a === '--allow-stamp-less') out.allowStampLess = true;
    else { console.error('unknown arg: ' + a); process.exit(2); }
  }
  // ⇒ ⇒ `--snapshots` 默认跟着 `--neuron` 走（**能自动认出来就不用人给**）
  if (!out.snapshots && out.neuron) {
    const cand = join(out.neuron, 'docs', 'benchmarks', 'data');
    if (existsSync(cand)) out.snapshots = cand;
  }
  return out;
}

// ── git 取值（**只取真值，取不到就是 null**） ──────────────

/** `git show <commit>:<path>` —— 取不到（commit 不在仓里）⇒ ⇒ null。 */
export function gitShow(repo, commit, path) {
  if (!repo || !commit) return null;
  try {
    return execFileSync('git', ['-C', repo, 'show', commit + ':' + path], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

/** Cargo.lock ⇒ crate 名 ⇒ 版本。 */
export function cargoLockVersions(lockText) {
  const out = new Map();
  if (!lockText) return out;
  const lines = lockText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*name\s*=\s*"([^"]+)"\s*$/.exec(lines[i]);
    if (!m) continue;
    for (let j = i + 1; j < lines.length && j < i + 12; j++) {
      if (/^\s*\[\[package\]\]/.test(lines[j])) break;
      const v = /^\s*version\s*=\s*"([^"]+)"\s*$/.exec(lines[j]);
      if (v) { if (!out.has(m[1])) out.set(m[1], v[1]); break; }
    }
  }
  return out;
}

/** Cargo.toml 的 `[package]` 段里的版本。 */
export function cargoTomlVersion(tomlText) {
  if (!tomlText) return null;
  const lines = tomlText.split(/\r?\n/);
  let inPackage = false;
  for (const line of lines) {
    if (/^\s*\[[^\]]+\]\s*$/.test(line)) {
      inPackage = /^\s*\[package\]\s*$/.test(line);
      continue;
    }
    if (inPackage) {
      const v = /^\s*version\s*=\s*"([^"]+)"/.exec(line);
      if (v) return v[1];
    }
  }
  const any = /^\s*version\s*=\s*"([^"]+)"/m.exec(tomlText);
  return any ? any[1] : null;
}

/** 引擎 ⇒ 「crate 版本 + crate 版本 …」（**那一版真用的**）。 */
export function engineVersions(lockVersions) {
  const out = {};
  for (const [engine, crates] of Object.entries(ENGINE_CRATES)) {
    const parts = [];
    for (const c of crates) {
      const v = lockVersions.get(c);
      if (v) parts.push(c + ' ' + v);
    }
    if (parts.length > 0) out[engine] = parts.join(' + ');
  }
  return out;
}

// ── 读数出处（run）与快照 ────────────────────────────────

/** 这一行的读数出自哪个 run（从 notes 的「读数出处」那一句里取）。 */
export function sourceRunOf(row) {
  const notes = Array.isArray(row.notes) ? row.notes : [];
  for (const n of notes) {
    const m = /读数出处：run\s+([^\s（(]+)/.exec(String(n));
    if (m) return m[1];
  }
  for (const s of row.sources || []) {
    const m = /run\s+([^\s（(]+)/.exec(String(s));
    if (m) return m[1];
  }
  return null;
}

/** 那个 run 的 `run.json`（取不到 ⇒ ⇒ null ⇒ ⇒ 平台戳/neuron 戳如实留空）。 */
export function loadRunJson(snapshotsDir, platform, runId) {
  if (!snapshotsDir || !platform || !runId) return null;
  const p = join(snapshotsDir, platform, runId, 'run.json');
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/** Android 的 ABI ⇒ Rust 那边认的 arch（`std::env::consts::ARCH` 的取值）。 */
export function archFromAbi(abi) {
  const a = String(abi || '').toLowerCase();
  if (a.startsWith('arm64') || a.includes('aarch64')) return 'aarch64';
  if (a.includes('x86_64') || a.includes('amd64')) return 'x86_64';
  if (a.includes('armeabi-v7a') || a === 'arm') return 'arm';
  if (a.includes('x86')) return 'x86';
  return null;
}

/** 那个 run 的设备 ⇒ 平台戳（**只填真记录的，没记的就是 null**）。 */
export function platformStamp(platform, device) {
  const d = device || {};
  return {
    os: platform || null,
    arch: archFromAbi(d.abi),
    logical_cpus: null,
    cpu_model: d.soc ? String(d.soc) : null,
    accelerator: null,
    device: d,
  };
}

/** 那个 run 的 neuron commit ⇒ neuron 戳（含**当时**的引擎版本）。 */
export function neuronStamp(neuronRepo, runJson) {
  const n = (runJson && runJson.neuron) || {};
  const commit = n.commit || null;
  const lock = gitShow(neuronRepo, commit, 'Cargo.lock');
  const toml = gitShow(neuronRepo, commit, 'Cargo.toml');
  const versions = cargoLockVersions(lock);
  return {
    version: cargoTomlVersion(toml) || null,
    // bench 当时**没有记录**构建指纹 ⇒ ⇒ 留空（诚实）⇒ ⇒ neuron 侧判「判不了」。
    build_fingerprint: '',
    profile: null,
    features: [],
    commit: commit,
    dirty: n.dirty === undefined ? null : n.dirty,
    engines: engineVersions(versions),
  };
}

// ── 模型族 / 可选性 ──────────────────────────────────────

/** 量化后缀集合（来自**实测权重件登记面** ⇒ 不是手挑的）。 */
export function quantizationSuffixes(runtimeModelsPath) {
  if (!existsSync(runtimeModelsPath)) return new Set();
  const j = JSON.parse(readFileSync(runtimeModelsPath, 'utf8'));
  const set = new Set();
  for (const m of j.models || []) {
    if (m.quantization) set.add(String(m.quantization).toLowerCase());
  }
  return set;
}

/** 统一表的一行 ⇒ 模型族（剥掉末尾的量化后缀）。 */
export function familyOf(model, quants) {
  const m = String(model);
  for (const q of quants) {
    const suffix = '-' + q;
    if (m.toLowerCase().endsWith(suffix)) return m.slice(0, m.length - suffix.length);
  }
  return m;
}

/**
 * 这一行**能不能进排名**。
 *
 * ⚠️ **答错的不许被推荐**：families 里「可用但答错」（`correctness.verdict =
 * mismatch`）那一档**不进排名** ⇒ ⇒ 那一档仍然出现在候选表里（带它的判定），
 * 但**不许**成为推荐 ⇒ ⇒ 「跑得快但答错」不会变成一条推荐。
 */
export function isSelectable(row) {
  if (!row.measurement) return false;
  if (row.availability === 'unavailable') return false;
  const verdict = row.correctness && row.correctness.verdict;
  if (verdict === 'fail' || verdict === 'error' || verdict === 'mismatch') return false;
  if (typeof row.measurement.tokens_per_s_median !== 'number') return false;
  return true;
}

/** 权重件身份（**真字段**：字节数在 `total_bytes`，摘要在 `total_sha256`）。 */
export function weightIdentity(row) {
  const w = row.weight || {};
  const files = Array.isArray(w.files) ? w.files : [];
  let bytes = w.total_bytes;
  if (typeof bytes !== 'number') {
    const sum = files.reduce((a, f) => a + (typeof f.bytes === 'number' ? f.bytes : 0), 0);
    bytes = files.length > 0 ? sum : 0;
  }
  let sha = w.total_sha256 || (files[0] && files[0].sha256) || null;
  // ⚠️ **文件清单**：只比「目录总字节」是**假红**（目录里还有 config／tokenizer／README
  // ⇒ ⇒ 几乎每一格都会被判成 weight_changed）⇒ ⇒ 记下**权重件自己的那些文件**，
  // 让复核能逐文件比。
  const weightFiles = (Array.isArray(w.files) ? w.files : []).map((f) => ({
    name: f.name,
    bytes: typeof f.bytes === 'number' ? f.bytes : 0,
    sha256_prefix: f.sha256 ? String(f.sha256).slice(0, 16) : null,
  }));
  return {
    artifact_id: row.weight_id || row.model,
    sha256_prefix: sha ? String(sha).slice(0, 16) : null,
    bytes: bytes,
    quantization: row.quantization ?? w.quantization ?? null,
    dtype: row.dtype ?? w.dtype ?? null,
    files: weightFiles,
  };
}

/** 这一格落在哪个能力槽下（llm / llamacpp / …）⇒ ⇒ neuron 自己能复核它。 */
export function slotOf(row) {
  const b = String(row.backend || '').toLowerCase();
  if (b === 'llamacpp') return 'llamacpp';
  return row.capability || 'llm';
}

// ── 派生 ──────────────────────────────────────────────────

/**
 * 从统一表派生推荐 artifact。
 *
 * `opts.neuronRepo`   —— neuron 仓根（用 `git show` 取**那一版**的引擎版本）；
 * `opts.snapshotsDir` —— neuron 的 `docs/benchmarks/data`（各平台 run.json）；
 */
export function derive(unified, runtimeModelsPath, opts = {}) {
  const quants = quantizationSuffixes(runtimeModelsPath);
  const neuronRepo = opts.neuronRepo || null;
  const snapshotsDir = opts.snapshotsDir || null;

  const groups = new Map();
  for (const row of unified.rows || []) {
    const family = familyOf(row.model, quants);
    const key = [row.platform, row.channel, family].join(':');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const entries = [];
  for (const [key, rows] of [...groups.entries()].sort()) {
    const measured = rows.filter((r) => r.measurement);
    const selectable = measured.filter(isSelectable);
    // ⇒ ⇒ **没有可用的真读数 ⇒ ⇒ 没有推荐**（不假绿）
    if (selectable.length === 0) continue;

    // 排序口径：tok/s 中位数高者赢 ⇒ ⇒ 同分比 TTFT 低者 ⇒ ⇒ 再同比内存小者。
    const bySpeed = (a, b) => {
      const at = a.measurement.tokens_per_s_median ?? -1;
      const bt = b.measurement.tokens_per_s_median ?? -1;
      if (bt !== at) return bt - at;
      const att = a.measurement.ttft_ms_median ?? Infinity;
      const btt = b.measurement.ttft_ms_median ?? Infinity;
      if (att !== btt) return att - btt;
      return (a.measurement.peak_rss_bytes ?? Infinity) - (b.measurement.peak_rss_bytes ?? Infinity);
    };
    const ranked = [...selectable].sort(bySpeed);
    const winner = ranked[0];

    // 候选表 = **所有有真读数的格**（含正确性不过的）⇒ ⇒ 客户端能看见为什么落选。
    const rest = measured.filter((r) => !isSelectable(r)).sort(bySpeed);
    const candidates = [...ranked, ...rest];

    const quantsDiffer =
      new Set(ranked.map((r) => String(r.quantization ?? 'unknown').toLowerCase())).size > 1 ||
      new Set(ranked.map((r) => String(r.dtype ?? 'unknown').toLowerCase())).size > 1;

    const family = familyOf(winner.model, quants);
    const winnerRun = sourceRunOf(winner);
    const winnerRunJson = loadRunJson(snapshotsDir, winner.platform, winnerRun);
    const pStamp = platformStamp(winner.platform, winnerRunJson && winnerRunJson.device);
    const nStamp = neuronStamp(neuronRepo, winnerRunJson);

    const reps = Array.isArray(winner.measurement.reps) ? winner.measurement.reps.length : null;
    const reasonBits = [
      '**实测**中位数：tok/s ' + fmt(winner.measurement.tokens_per_s_median) +
      '、TTFT ' + fmt(winner.measurement.ttft_ms_median) + ' ms' +
      (winner.measurement.peak_rss_bytes != null
        ? '、峰值常驻 ' + (winner.measurement.peak_rss_bytes / 1048576).toFixed(1) + ' MiB'
        : '、峰值常驻未测到'),
      '候选数 ' + ranked.length + '（按 tok/s 中位数排序）' +
      (reps ? '，每格重复 ' + reps + ' 次取中位数' : ''),
    ];
    if (ranked.length === 1) {
      reasonBits.push(
        '⚠️ 这一族目前**只有 1 个可用的候选** ⇒ ⇒ 这是「本族现在只有这一套可跑方案」，**不是**「它比别的快」'
      );
    }
    if (quantsDiffer) {
      reasonBits.push(
        '⚠️ **候选之间的量化档／dtype 不同** ⇒ ⇒ 这是「端到端方案」的对比，**不是**纯引擎对比 ⇒ ⇒ 结论只能读成「这几套方案里哪套快」'
      );
    }
    if (winner.availability === 'partial') {
      reasonBits.push(
        '⚠️ 这一格是 **partial**（加速档回落：' +
        (winner.accel_fallback_reason || '未给出原因') + '）'
      );
    }
    const wrongOnes = measured.filter((r) => {
      const v = r.correctness && r.correctness.verdict;
      return v === 'mismatch' || v === 'fail' || v === 'error';
    });
    if (wrongOnes.length > 0) {
      reasonBits.push(
        '⚠️ 有 ' + wrongOnes.length + ' 个候选**没答对**（correctness=' +
        (wrongOnes[0].correctness && wrongOnes[0].correctness.verdict) +
        '）⇒ ⇒ 它们不进排名（可推荐的那一档必须答对），但仍留在候选表里带着判定'
      );
    }
    if (winner.accel_effective === false) {
      reasonBits.push('⚠️ 钉的加速档**没生效**（accel_effective=false）');
    }
    // ⚠️ **争用下的读数要自己说出来** —— 测量期间本机 CPU 接近满载 ⇒ ⇒ 这一格
    // 不是「空闲机上的产品读数」⇒ ⇒ 理由里必须写明（不写就是拿争用数当干净数说）。
    const busy = winner.measurement.cpu_busy_percent;
    if (typeof busy === 'number' && busy >= 95) {
      const samples = (winner.measurement.tokens_per_s_samples || []).filter((s) => typeof s === 'number' && s > 0);
      const spread = samples.length > 1 ? Math.max(...samples) / Math.min(...samples) : null;
      reasonBits.push(
        '⚠️ 测量期间**本机 CPU 占用 ' + busy.toFixed(1) + '%** ⇒ ⇒ 这一格是**争用下**的读数' +
        (spread ? '（同格样本最大/最小 ≈ ' + spread.toFixed(1) + '×）' : '') +
        ' ⇒ ⇒ 要一条**干净**的产品读数，得在空闲机上重测'
      );
    }
    const unmeasured = winner.measurement.unmeasured || [];
    if (unmeasured.length > 0) {
      reasonBits.push('未测到：' + unmeasured.slice(0, 2).join('；'));
    }

    const entryNotes = [
      '这一档的结论只覆盖 **' + winner.platform + ' / ' + winner.channel + '** ⇒ ⇒ 别的平台不共用这一条',
      '落选的候选也带读数 ⇒ ⇒ 客户端能自己复核为什么是它赢',
    ];
    if (!winnerRunJson) {
      entryNotes.push(
        '⚠️ 读数出处的 run 快照（' + (winnerRun || '未标注') + '）没找到 ⇒ ⇒ 平台戳与 neuron 戳里**当场取不到**的字段留空'
      );
    }
    if (!nStamp.build_fingerprint) {
      entryNotes.push(
        '⚠️ 产出时**没有记录构建指纹**（那一轮 bench 没记）⇒ ⇒ neuron 侧只能判「是否已过期＝判不了」⇒ ⇒ 需重测确认'
      );
    }
    const otherRuns = [
      ...new Set(candidates.map((r) => sourceRunOf(r)).filter((r) => r && r !== winnerRun)),
    ];
    if (otherRuns.length > 0) {
      entryNotes.push(
        '⚠️ 本档的候选来自**不同轮 run**（' + otherRuns.join('、') + '）⇒ ⇒ 各候选的引擎版本戳**逐候选**记在 candidates 里'
      );
    }

    entries.push({
      id: key,
      platform: winner.platform,
      channel: winner.channel,
      model: family,
      capability: winner.capability,
      recommended: {
        backend: winner.backend,
        accel: winner.accel,
        weight: Object.assign(weightIdentity(winner), {
          lookup: { slot: slotOf(winner), model_id: winner.model },
        }),
        reason: reasonBits.join('；'),
        evidence_cell: winner.cell_id,
      },
      candidates: candidates.map((r) => {
        const runId = sourceRunOf(r);
        const rj = loadRunJson(snapshotsDir, r.platform, runId);
        const rs = neuronStamp(neuronRepo, rj);
        return {
          backend: r.backend,
          accel: r.accel,
          weight: weightIdentity(r),
          cell_id: r.cell_id,
          availability: r.availability,
          ttft_ms_p50: r.measurement.ttft_ms_median ?? null,
          tok_per_s_p50: r.measurement.tokens_per_s_median ?? null,
          peak_rss_bytes: r.measurement.peak_rss_bytes ?? null,
          correctness: (r.correctness && r.correctness.verdict) || null,
          source_run: runId,
          neuron_commit: rs.commit,
          engines: rs.engines,
          notes: (r.notes || []).slice(0, 2).map((n) => String(n).slice(0, 300)),
        };
      }),
      version_stamp: {
        platform: pStamp,
        channel: winner.channel,
        neuron: {
          version: nStamp.version,
          build_fingerprint: nStamp.build_fingerprint,
          profile: nStamp.profile,
          features: nStamp.features,
          commit: nStamp.commit,
          dirty: nStamp.dirty,
        },
        engines: nStamp.engines,
        model: {
          id: family,
          weight: weightIdentity(winner),
        },
        bench: {
          schema: unified.cell_schema_version || (rows[0] && rows[0].schema_version) || null,
          run_id: winnerRun,
          table_run_id: unified.run_id ?? null,
          harness: unified.generator ?? null,
        },
      },
      notes: entryNotes,
    });
  }
  return {
    schema: RECOMMENDATION_SCHEMA,
    generated_at: new Date().toISOString(),
    generator: 'shadow/scripts/gen-neuron-recommendation.mjs',
    source_table: {
      schema: unified.cell_schema_version ?? null,
      path: 'benchmark/suites/neuron-unified-table.json',
      run_id: unified.run_id ?? null,
      generated_at: unified.generated_at ?? null,
    },
    entries,
  };
}

function fmt(v) {
  return typeof v === 'number' ? (Math.round(v * 100) / 100).toString() : '未测到';
}

// ── 渲染（**由数据渲染 ⇒ 不另抄一份数字**） ────────────────

/** 人看的总表。 */
export function renderTable(artifact) {
  const lines = [];
  lines.push('| platform | channel | 模型族 | 推荐引擎 | 加速档 | 量化 | tok/s (p50) | TTFT (ms) | 峰值常驻 (MiB) | 候选数 |');
  lines.push('|---|---|---|---|---|---|---:|---:|---:|---:|');
  for (const e of artifact.entries) {
    const c = e.candidates.find((x) => x.cell_id === e.recommended.evidence_cell) || e.candidates[0];
    lines.push(
      '| ' + [e.platform, e.channel, e.model, e.recommended.backend, e.recommended.accel,
        e.recommended.weight.quantization || '—',
        fmt(c.tok_per_s_p50), fmt(c.ttft_ms_p50),
        c.peak_rss_bytes != null ? (c.peak_rss_bytes / 1048576).toFixed(1) : '未测到',
        e.candidates.length].join(' | ') + ' |'
    );
  }
  return lines.join('\n');
}

/** 逐档的候选对照（人读）。 */
export function renderDetails(artifact) {
  const out = [];
  for (const e of artifact.entries) {
    out.push('');
    out.push('### ' + e.id);
    out.push('');
    out.push('**推荐**：`' + e.recommended.backend + '` ＋ `' + e.recommended.accel + '`（权重件 `' +
      e.recommended.weight.artifact_id + '`，' +
      (e.recommended.weight.quantization || '未标量化') + '，' +
      (e.recommended.weight.dtype || '未标 dtype') + '，' + e.recommended.weight.bytes + ' B）。');
    out.push('');
    out.push('| 引擎 | 加速档 | 可用性 | tok/s (p50) | TTFT (ms) | 峰值常驻 (MiB) | 正确性 | 读数出处 |');
    out.push('|---|---|---|---:|---:|---:|---|---|');
    for (const c of e.candidates) {
      const mark = c.cell_id === e.recommended.evidence_cell ? ' ✅' : '';
      out.push(
        '| `' + c.backend + '`' + mark + ' | `' + c.accel + '` | ' + c.availability + ' | ' +
        fmt(c.tok_per_s_p50) + ' | ' + fmt(c.ttft_ms_p50) + ' | ' +
        (c.peak_rss_bytes != null ? (c.peak_rss_bytes / 1048576).toFixed(1) : '未测到') + ' | ' +
        (c.correctness || '未判定') + ' | ' + (c.source_run || '未标注') + ' |'
      );
    }
    out.push('');
    out.push('- **为什么是它**：' + e.recommended.reason);
    out.push('- **版本戳**：neuron ' + (e.version_stamp.neuron.version || '未取到') +
      (e.version_stamp.neuron.commit ? '（commit `' + e.version_stamp.neuron.commit.slice(0, 12) + '`）' : '') +
      '、平台 ' + (e.version_stamp.platform.os || '?') + '/' + (e.version_stamp.platform.arch || '?') +
      '、bench run `' + (e.version_stamp.bench.run_id || '?') + '`');
    const eng = Object.entries(e.version_stamp.engines || {});
    if (eng.length > 0) {
      out.push('- **引擎版本**：' + eng.map(([k, v]) => k + ' → ' + v).join('；'));
    }
    for (const n of e.notes) out.push('- ' + n);
  }
  return out.join('\n');
}

/** 生成的 markdown 片段（**由数据生成** ⇒ ⇒ 手写文档只作摘要）。 */
export function renderMarkdown(artifact) {
  const lines = [];
  lines.push('<!-- 本文件由 shadow/scripts/gen-neuron-recommendation.mjs **生成** ⇒ ⇒ 数字不许手改 -->');
  lines.push('');
  lines.push('> 产出时间：' + artifact.generated_at + '　来源表：`' + artifact.source_table.path + '`（schema `' +
    (artifact.source_table.schema || '?') + '`，表级 run `' + (artifact.source_table.run_id || '?') + '`）');
  lines.push('');
  lines.push(renderTable(artifact));
  lines.push(renderDetails(artifact));
  lines.push('');
  return lines.join('\n');
}

// ── 自检闸（**不许假绿**） ─────────────────────────────────

/** 这份 artifact 有没有违反口径 ⇒ ⇒ 返回违规清单（空＝通过）。 */
export function selfCheck(artifact) {
  const bad = [];
  if (artifact.schema !== RECOMMENDATION_SCHEMA) {
    bad.push('schema 版本不对：' + artifact.schema);
  }
  for (const e of artifact.entries) {
    const id = e.id;
    if (!e.candidates || e.candidates.length === 0) bad.push(id + '：候选为空');
    const win = e.candidates.find((c) => c.cell_id === e.recommended.evidence_cell);
    if (!win) bad.push(id + '：推荐那一格不在候选表里');
    if (win && typeof win.tok_per_s_p50 !== 'number') bad.push(id + '：推荐那一格没有真读数');
    if (win && ['mismatch', 'fail', 'error'].includes(String(win.correctness))) {
      bad.push(id + '：推荐的那一格没答对（correctness=' + win.correctness + '）');
    }
    for (const c of e.candidates) {
      if (c.availability === 'unavailable' && typeof c.tok_per_s_p50 === 'number') {
        bad.push(id + '：不可用的格却带着速度读数（' + c.cell_id + '）');
      }
    }
    if (!e.version_stamp || !e.version_stamp.platform) bad.push(id + '：缺版本戳');
    if (e.platform !== e.version_stamp.platform.os) bad.push(id + '：平台戳与条目平台对不上');
  }
  return bad;
}

/**
 * **不含版本戳的那一面**（数据面）—— 只留**来自统一表的读数与判定**。
 *
 * ⇒ ⇒ 为什么要有它：**版本戳**（`version_stamp`／`neuron_commit`／`engines`）
 * 依赖 `--neuron`／`--snapshots` 才能当场取到 ⇒ ⇒ 取不到时**逐字比一定不成立**
 * ⇒ ⇒ 但那**不是**「统一表与 artifact 对不上」⇒ ⇒ 两件事必须分开说
 * （**不许假红**：缺输入就说「判不了」，别喊「重新生成」）。
 */
export function dataPlane(entries) {
  return (entries || []).map((e) => ({
    id: e.id,
    platform: e.platform,
    channel: e.channel,
    model: e.model,
    capability: e.capability,
    recommended: {
      backend: e.recommended && e.recommended.backend,
      accel: e.recommended && e.recommended.accel,
      reason: e.recommended && e.recommended.reason,
      evidence_cell: e.recommended && e.recommended.evidence_cell,
      weight: e.recommended && e.recommended.weight,
    },
    candidates: (e.candidates || []).map((c) => ({
      backend: c.backend,
      accel: c.accel,
      weight: c.weight,
      cell_id: c.cell_id,
      availability: c.availability,
      ttft_ms_p50: c.ttft_ms_p50,
      tok_per_s_p50: c.tok_per_s_p50,
      peak_rss_bytes: c.peak_rss_bytes,
      correctness: c.correctness,
      source_run: c.source_run,
    })),
  }));
}

/**
 * **兄弟仓 neuron 在哪** —— 从本仓往上找，找到带 `Cargo.toml` 的那层为止。
 * ⇒ ⇒ 主检出与 `.worktrees/…` 里都能找到 ⇒ ⇒ 不带参数跑也不会「取不到戳」。
 */
export function findSiblingNeuron(repo = REPO) {
  let dir = repo;
  for (let i = 0; i < 5; i++) {
    const cand = resolve(dir, '..', 'neuron');
    if (existsSync(join(cand, 'Cargo.toml'))) return cand;
    dir = resolve(dir, '..');
  }
  return null;
}
function main() {
  const opts = parseArgs(process.argv);
  if (!existsSync(opts.unified)) {
    console.error('判不了（退出码 2）：统一表读不到 —— ' + opts.unified);
    process.exit(2);
  }
  if (!existsSync(opts.runtimeModels)) {
    console.error('判不了（退出码 2）：运行时模型表读不到 —— ' + opts.runtimeModels);
    console.error('   ⇒ ⇒ 量化后缀认不出来 ⇒ ⇒ **模型族会算错** ⇒ ⇒ 不能拿它去比（这**不是**「对不上」）');
    process.exit(2);
  }
  const unified = JSON.parse(readFileSync(opts.unified, 'utf8'));
  const artifact = derive(unified, opts.runtimeModels, {
    neuronRepo: opts.neuron,
    snapshotsDir: opts.snapshots,
  });

  const bad = selfCheck(artifact);
  if (bad.length > 0) {
    console.error('❌ 自检没过（' + bad.length + ' 条）：');
    for (const b of bad) console.error('  · ' + b);
    process.exit(1);
  }

  const text = JSON.stringify(artifact, null, 2) + '\n';
  if (opts.check) {
    if (!existsSync(opts.out)) {
      console.error('❌ 生成物不存在：' + opts.out);
      process.exit(1);
    }
    const stampsComplete = !!(opts.neuron && opts.snapshots);
    const targets = [
      { label: 'shadow 仓内副本', path: opts.out, have: JSON.parse(readFileSync(opts.out, 'utf8')) },
    ];
    const neuronSnap = opts.neuron
      ? join(opts.neuron, 'docs', 'benchmarks', 'data', 'recommendations', 'recommendations.json')
      : null;
    if (neuronSnap && existsSync(neuronSnap) && resolve(neuronSnap) !== resolve(opts.out)) {
      targets.push({
        label: 'neuron 仓快照',
        path: neuronSnap,
        have: JSON.parse(readFileSync(neuronSnap, 'utf8')),
      });
    }
    let red = false;
    let unknown = false;
    for (const t of targets) {
      const fullSame = JSON.stringify(t.have.entries) === JSON.stringify(artifact.entries);
      if (fullSame) {
        console.log('✅ ' + t.label + '：与统一表逐字一致（' + artifact.entries.length + ' 条，自检通过）');
        continue;
      }
      const dataSame =
        JSON.stringify(dataPlane(t.have.entries)) === JSON.stringify(dataPlane(artifact.entries));
      if (!dataSame) {
        red = true;
        console.error('❌ ' + t.label + '：与统一表**数据面**就不同 ⇒ ⇒ 重新生成');
        const ids = new Set();
        for (const e of t.have.entries || []) ids.add(e.id);
        for (const e of artifact.entries || []) ids.add(e.id);
        for (const id of ids) {
          const a = (t.have.entries || []).find((e) => e.id === id);
          const b = (artifact.entries || []).find((e) => e.id === id);
          if (!a) console.error('   · 缺：' + id + '（仓里那份没有）');
          else if (!b) console.error('   · 多：' + id + '（仓里那份多出来）');
          else console.error('   · 不一致：' + id);
        }
        continue;
      }
      // 数据面一致 ⇒ ⇒ 差异只在版本戳那一面
      if (!stampsComplete) {
        unknown = true;
        console.error('⚠️ 判不了（' + t.label + '）：**数据面一致**，但**版本戳那一面**当场取不到');
        console.error('   · 缺 --neuron（' + (opts.neuron ? '有' : '无') + '）／--snapshots（' + (opts.snapshots ? '有' : '无') + '）⇒ ⇒ 逐字比不了');
        console.error('   ⇒ ⇒ 这**不是**「对不上」⇒ ⇒ **不要**按「重新生成」处理（那会把版本戳洗成空）');
        console.error('   · 要完整比：node scripts/gen-neuron-recommendation.mjs --neuron <neuron仓根> --snapshots <neuron仓根>/docs/benchmarks/data --check');
      } else {
        red = true;
        console.error('❌ ' + t.label + '：与统一表对不上（差异只在**版本戳**那一面）⇒ ⇒ 重新生成');
      }
    }
    if (red) process.exit(1);
    if (unknown) process.exit(2);
    console.log('✅ 推荐 artifact 与统一表一致（' + targets.length + ' 个目标全绿，' + artifact.entries.length + ' 条）');
    return;
  }
  if (!opts.allowStampLess && !(opts.neuron && opts.snapshots)) {
    console.error('⚠️ 拒绝写：版本戳当场取不到（缺 --neuron／--snapshots）⇒ ⇒ 写出去的那份 version_stamp 会是空的');
    console.error('   ⇒ ⇒ 那一面就被**洗成空**了 ⇒ ⇒ 不写（要写就显式 --allow-stamp-less）');
    console.error('   · 正确姿势：node scripts/gen-neuron-recommendation.mjs --neuron <neuron仓根> --snapshots <neuron仓根>/docs/benchmarks/data');
    process.exit(2);
  }
  writeFileSync(opts.out, text);
  if (opts.neuronSnapshot) {
    writeFileSync(opts.neuronSnapshot, text);
    console.log('→ neuron 快照：' + opts.neuronSnapshot);
  }
  if (opts.mdOut) {
    writeFileSync(opts.mdOut, renderMarkdown(artifact));
    console.log('→ 生成的 markdown：' + opts.mdOut);
  }
  console.log('→ ' + opts.out + '（' + artifact.entries.length + ' 条推荐）');
  console.log('');
  console.log(renderTable(artifact));
}

// ⚠️ **主入口判定**（Windows 上 `file://` 是三斜杠 ⇒ ⇒ 不能拿字符串拼）
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
