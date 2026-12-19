#!/usr/bin/env node
/**
 * **最优引擎推荐 artifact** 生成器 —— 从**统一表**（546 格那套）派生。
 *
 * ## 它是什么
 *
 * 「这一格跑多快」是**观测**（统一表的行）⇒ ⇒ 「这一格该被选」是**结论**
 * ⇒ ⇒ 结论的对象不是格子，而是「平台 × 渠道 × **模型族**」⇒ ⇒ 它是**独立
 * artifact**（schema `neuron.engine-recommendation/1`），**不塞进既有 cell 维度**
 * （塞进去就要自造一个 cell 维度 ⇒ ⇒ 违反「文档页筛选维度只许用 schema 的扁平
 * 可枚举字段」那条纪律）。
 *
 * ## 口径（三条）
 *
 * 1. **只从有真读数的候选里选** ⇒ ⇒ 一个候选都没有 ⇒ ⇒ **没有推荐**（不假绿）。
 * 2. **不跨量化档说「引擎 A 比引擎 B 快」** ⇒ ⇒ 候选之间量化档不同 ⇒ ⇒ 结论
 *    只能读成「这两套端到端方案里哪套快」⇒ ⇒ `reason` 里**必须**写明这一句。
 * 3. **平台结论分列** ⇒ ⇒ 键里带 `platform` ＋ `channel` ⇒ ⇒ Windows 的
 *    CUDA 与 Android 的 QNN 不合并。
 *
 * ## 模型族怎么认（**不许凭空猜**）
 *
 * 统一表的 `model` 是「登记面的 id」或「实测权重件的 id」（后者带量化后缀，
 * 例如 `qwen2.5-0.5b-q4_k_m`）⇒ ⇒ 族＝**把末尾的量化后缀剥掉** ⇒ ⇒ 那个
 * 后缀集合来自**实测权重件登记面**
 * （`benchmark/suites/neuron-android-runtime-models.json` 的 `quantization`
 * 取值）⇒ ⇒ **不是手挑的一串字符串**。
 *
 * ## 用法
 *
 *   node scripts/gen-neuron-recommendation.mjs [--unified <json>] [--out <json>]
 *                                              [--neuron-snapshot <json>] [--check]
 *
 * 退出码：0 = 生成/校验通过；1 = 生成出来的那份不合口径（当场判红）；
 * 2 = 判不了（统一表读不到）。
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

export const RECOMMENDATION_SCHEMA = 'neuron.engine-recommendation/1';

function parseArgs(argv) {
  const out = {
    unified: join(REPO, 'benchmark', 'suites', 'neuron-unified-table.json'),
    runtimeModels: join(REPO, 'benchmark', 'suites', 'neuron-android-runtime-models.json'),
    out: join(REPO, 'benchmark', 'suites', 'neuron-engine-recommendation.json'),
    neuronSnapshot: resolve(REPO, '..', 'neuron', 'docs', 'benchmarks', 'data', 'recommendations', 'recommendations.json'),
    check: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--unified') out.unified = resolve(argv[++i]);
    else if (a === '--runtime-models') out.runtimeModels = resolve(argv[++i]);
    else if (a === '--out') out.out = resolve(argv[++i]);
    else if (a === '--neuron-snapshot') out.neuronSnapshot = resolve(argv[++i]);
    else if (a === '--check') out.check = true;
    else { console.error('unknown arg: ' + a); process.exit(2); }
  }
  return out;
}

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

/** 这一行算不算「有真读数且可用」。 */
export function isSelectable(row) {
  if (row.availability !== 'available' && row.availability !== 'partial') return false;
  if (!row.measurement) return false;
  const verdict = row.correctness && row.correctness.verdict;
  if (verdict === 'fail' || verdict === 'error') return false;
  if (typeof row.measurement.tokens_per_s_median !== 'number') return false;
  return true;
}

/** 从统一表派生推荐 artifact。 */
export function derive(unified, runtimeModelsPath, opts = {}) {
  const quants = quantizationSuffixes(runtimeModelsPath);
  const groups = new Map();
  for (const row of unified.rows || []) {
    const family = familyOf(row.model, quants);
    const key = [row.platform, row.channel, family].join(':');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const entries = [];
  for (const [key, rows] of [...groups.entries()].sort()) {
    const selectable = rows.filter(isSelectable);
    if (selectable.length === 0) continue; // ⇒ ⇒ **没有读数 ⇒ 没有推荐**（不假绿）
    // 排序口径：tok/s 中位数高者赢 ⇒ ⇒ 同分比 TTFT 低者 ⇒ ⇒ 再同比内存小者。
    const ranked = [...selectable].sort((a, b) => {
      const at = a.measurement.tokens_per_s_median ?? -1;
      const bt = b.measurement.tokens_per_s_median ?? -1;
      if (bt !== at) return bt - at;
      const att = a.measurement.ttft_ms_median ?? Infinity;
      const btt = b.measurement.ttft_ms_median ?? Infinity;
      if (att !== btt) return att - btt;
      return (a.measurement.peak_rss_bytes ?? Infinity) - (b.measurement.peak_rss_bytes ?? Infinity);
    });
    const winner = ranked[0];
    const others = ranked.slice(1);

    const quantsDiffer = new Set(
      ranked.map((r) => String(r.quantization ?? 'unknown').toLowerCase())
    ).size > 1;

    const reasonBits = [
      '**实测**中位数：tok/s ' + fmt(winner.measurement.tokens_per_s_median) +
      '、TTFT ' + fmt(winner.measurement.ttft_ms_median) + ' ms' +
      (winner.measurement.peak_rss_bytes != null
        ? '、峰值常驻 ' + (winner.measurement.peak_rss_bytes / 1048576).toFixed(1) + ' MiB'
        : '、峰值常驻未测到'),
      '候选数 ' + ranked.length + '（按 tok/s 中位数排序）',
    ];
    if (quantsDiffer) {
      reasonBits.push(
        '⚠️ **候选之间的量化档不同** ⇒ ⇒ 这是「端到端方案」的对比，**不是**纯引擎对比 ⇒ ⇒ 结论只能读成「这两套方案里哪套快」'
      );
    }
    if (winner.availability === 'partial') {
      reasonBits.push(
        '⚠️ 这一格是 **partial**（加速档回落：' +
        (winner.accel_fallback_reason || '未给出原因') + '）'
      );
    }
    if (winner.accel_effective === false) {
      reasonBits.push('⚠️ 钉的加速档**没生效**（accel_effective=false）');
    }

    const platform = winner.platform;
    const channel = winner.channel;
    const first = rows[0];

    entries.push({
      id: key,
      platform,
      channel,
      model: family,
      capability: winner.capability,
      recommended: {
        backend: winner.backend,
        accel: winner.accel,
        weight: {
          artifact_id: winner.weight_id || winner.model,
          sha256_prefix: winner.weight ? winner.weight.sha256_prefix ?? null : null,
          bytes: winner.weight ? winner.weight.bytes ?? null : null,
          quantization: winner.quantization ?? null,
          dtype: winner.dtype ?? null,
          lookup: { slot: slotOf(winner), model_id: winner.model },
        },
        reason: reasonBits.join('；'),
        evidence_cell: winner.cell_id,
      },
      candidates: ranked.map((r) => ({
        backend: r.backend,
        accel: r.accel,
        weight: {
          artifact_id: r.weight_id || r.model,
          sha256_prefix: r.weight ? r.weight.sha256_prefix ?? null : null,
          bytes: r.weight ? r.weight.bytes ?? null : null,
          quantization: r.quantization ?? null,
          dtype: r.dtype ?? null,
        },
        cell_id: r.cell_id,
        availability: r.availability,
        ttft_ms_p50: r.measurement.ttft_ms_median ?? null,
        tok_per_s_p50: r.measurement.tokens_per_s_median ?? null,
        peak_rss_bytes: r.measurement.peak_rss_bytes ?? null,
        notes: (r.notes || []).slice(0, 2),
      })),
      version_stamp: {
        platform: {
          os: opts.platformOs ?? null,
          arch: opts.platformArch ?? null,
          logical_cpus: opts.logicalCpus ?? null,
          cpu_model: opts.cpuModel ?? null,
          accelerator: opts.accelerator ?? null,
        },
        channel,
        neuron: {
          version: opts.neuronVersion ?? null,
          build_fingerprint: opts.buildFingerprint ?? null,
          profile: opts.profile ?? null,
          features: opts.features ?? [],
        },
        engines: opts.engines ?? {},
        model: {
          id: family,
          weight: {
            artifact_id: winner.weight_id || winner.model,
            sha256_prefix: winner.weight ? winner.weight.sha256_prefix ?? null : null,
            bytes: winner.weight ? winner.weight.bytes ?? null : null,
            quantization: winner.quantization ?? null,
            dtype: winner.dtype ?? null,
          },
        },
        bench: {
          schema: first.schema_version,
          run_id: unified.run_id ?? null,
          harness: unified.generator ?? null,
        },
      },
      notes: [
        '这一档的结论只覆盖 **' + platform + ' / ' + channel + '** ⇒ ⇒ 别的平台不共用这一条',
        '落选的候选也带读数 ⇒ ⇒ 客户端能自己复核为什么是它赢',
      ],
    });
  }
  return {
    schema: RECOMMENDATION_SCHEMA,
    generated_at: new Date().toISOString(),
    generator: 'shadow/scripts/gen-neuron-recommendation.mjs',
    source_table: {
      schema: unified.schema,
      path: 'benchmark/suites/neuron-unified-table.json',
      run_id: unified.run_id ?? null,
      generated_at: unified.generated_at ?? null,
    },
    entries,
  };
}

function slotOf(row) {
  // 权重件落在哪个能力槽下（llm / llamacpp / …）⇒ ⇒ neuron 自己能复核它。
  const b = String(row.backend || '').toLowerCase();
  if (b === 'llamacpp') return 'llamacpp';
  return row.capability || 'llm';
}

function fmt(v) {
  return typeof v === 'number' ? (Math.round(v * 100) / 100).toString() : '未测到';
}

/** 人看的表（由**数据**渲染 ⇒ ⇒ 不另抄一份数字）。 */
export function renderTable(artifact) {
  const lines = [];
  lines.push('| platform | channel | 模型族 | 推荐引擎 | 加速档 | tok/s (p50) | TTFT (ms) | 候选数 |');
  lines.push('|---|---|---|---|---|---:|---:|---:|');
  for (const e of artifact.entries) {
    const c = e.candidates.find((x) => x.cell_id === e.recommended.evidence_cell) || e.candidates[0];
    lines.push(
      '| ' + [e.platform, e.channel, e.model, e.recommended.backend, e.recommended.accel,
        fmt(c.tok_per_s_p50), fmt(c.ttft_ms_p50), e.candidates.length].join(' | ') + ' |'
    );
  }
  return lines.join('\n');
}

function main() {
  const opts = parseArgs(process.argv);
  if (!existsSync(opts.unified)) {
    console.error('判不了（退出码 2）：统一表读不到 —— ' + opts.unified);
    process.exit(2);
  }
  const unified = JSON.parse(readFileSync(opts.unified, 'utf8'));
  const artifact = derive(unified, opts.runtimeModels, opts.stamp || {});

  const text = JSON.stringify(artifact, null, 2) + '\n';
  if (opts.check) {
    if (!existsSync(opts.out)) {
      console.error('❌ 生成物不存在：' + opts.out);
      process.exit(1);
    }
    const have = JSON.parse(readFileSync(opts.out, 'utf8'));
    if (JSON.stringify(have.entries) !== JSON.stringify(artifact.entries)) {
      console.error('❌ 推荐 artifact 与统一表对不上 ⇒ ⇒ 重新生成');
      process.exit(1);
    }
    console.log('✅ 推荐 artifact 与统一表一致（' + artifact.entries.length + ' 条）');
    return;
  }
  writeFileSync(opts.out, text);
  if (opts.neuronSnapshot) {
    writeFileSync(opts.neuronSnapshot, text);
    console.log('→ neuron 快照：' + opts.neuronSnapshot);
  }
  console.log('→ ' + opts.out + '（' + artifact.entries.length + ' 条推荐）');
  console.log('');
  console.log(renderTable(artifact));
}

if (import.meta.url === 'file://' + process.argv[1].replace(/\\/g, '/')) {
  main();
}
