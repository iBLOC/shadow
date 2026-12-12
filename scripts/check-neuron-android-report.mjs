#!/usr/bin/env node
/**
 * 报告闸：检查 neuron 后端矩阵报告**不许留空**。
 *
 * ## 它钉的是什么
 *
 * 「留空」是这一族报告最容易出的事故：某一格没跑成 ⇒ 表格里那一格是空的 ⇒
 * 看报告的人会以为「这格不重要」或「这格是 0」⇒ ⇒ **不许**。
 *
 * ⇒ ⇒ 每一格必须二选一：① 有读数；② 明确的**不可用/未测到 ＋ 原因**。
 *
 * ## 退出码
 *
 * · 0 = 通过；1 = 判红（有空栏/口径不一致）；2 = 判不了（文件不在/读不了）。
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

function parseArgs(argv) {
  const out = { matrix: join(REPO, 'benchmark', 'suites', 'neuron-android-matrix.json'), report: null, platform: null, allowSubset: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--matrix') out.matrix = resolve(argv[++i]);
    else if (a === '--report') out.report = resolve(argv[++i]);
    else if (a === '--platform') out.platform = argv[++i];
    else if (a === '--allow-subset') out.allowSubset = true;
    else { console.error('unknown arg: ' + a); process.exit(2); }
  }
  return out;
}

const args = parseArgs(process.argv);
if (!args.report) {
  console.error('用法：node scripts/check-neuron-android-report.mjs --report <报告 json> [--platform android]');
  process.exit(2);
}
if (!existsSync(args.report)) {
  console.error('[check-neuron-android-report] 报告文件不存在 ⇒ 判不了（退出码 2）：' + args.report);
  process.exit(2);
}
if (!existsSync(args.matrix)) {
  console.error('[check-neuron-android-report] 矩阵文件不存在 ⇒ 判不了（退出码 2）：' + args.matrix);
  process.exit(2);
}

const matrix = JSON.parse(readFileSync(args.matrix, 'utf8'));
const report = JSON.parse(readFileSync(args.report, 'utf8'));
const problems = [];

const platform = args.platform || (report.rows[0] && report.rows[0].platform) || 'android';
const matrixCells = matrix.cells.filter((c) => c.platform === platform);
const rows = report.rows.filter((r) => r.platform === platform);

// ⚠️ **默认严格**：报告必须覆盖该平台的**全部**组合（不可用的组合也占一行）⇒ ⇒
// 「总表缺行」＝ 交付缺一块 ⇒ 判红。
// `--allow-subset` 只给「按后端/模型过滤跑的单子」用（例如只跑 candle×qwen2.5-0.5b 的那一轮）。
if (!args.allowSubset && rows.length !== matrixCells.length) {
  problems.push('行数对不上：矩阵 ' + platform + ' 有 ' + matrixCells.length + ' 格，报告只有 ' + rows.length + ' 行（总表缺行 ⇒ 不许；确实是过滤跑的请加 --allow-subset）');
}

const byId = new Map(matrixCells.map((c) => [c.id, c]));
for (const r of rows) {
  const cell = byId.get(r.id);
  if (!cell) { problems.push('报告里有矩阵没有的组合：' + r.id); continue; }
  if (cell.model !== r.model || cell.backend !== r.backend || cell.accel !== r.accel) {
    problems.push('组合字段对不上：' + r.id);
  }

  const st = r.availability && r.availability.status;
  if (!['available', 'partial', 'unavailable'].includes(st)) {
    problems.push(r.id + '：可用性状态不合法（' + st + '）');
    continue;
  }
  if (st !== 'available' && !(r.availability.reason || '').trim()) {
    problems.push(r.id + '：不是「可用」却没有写原因（不许留空）');
  }

  if (st === 'unavailable') {
    if (r.speed !== null) problems.push(r.id + '：记「不可用」却带着速度读数（口径不一致）');
    continue;
  }

  // ⚠️⚠️ **读数面按能力分派**（2026-12-09 向量化那一族落地）——
  // LLM 那一族的读数面是 TTFT / tok-s；**向量化那一族没有那两格**（它不生成）
  // ⇒ ⇒ 它的读数面是「**加载 / 维度 / 相似度**」⇒ ⇒ 闸按 capability 分派要求
  // ⇒ ⇒ **不许把 LLM 那套硬套上去**（那会让这一族永远判红 ⇒ ⇒ 等于把这一族
  //   从报告里赶出去）⇒ ⇒ 也**不许因此放松** ⇒ ⇒ 它自己的那几格（加载耗时、
  //   稳态耗时、维度、相似度、重复次数）一样**不许留空**。
  const cap = r.capability || (cell && cell.capability) || '';
  const isEmbedding = cap === 'embedding';
  if (isEmbedding) {
    const em = r.embedding;
    if (!em) { problems.push(r.id + '：可用但没有向量化读数（缺 embedding 块）'); }
    else {
      if (typeof em.load_ms !== 'number') problems.push(r.id + '：向量化没有加载耗时读数（不许留空）');
      if (typeof em.steady_ms_median !== 'number') problems.push(r.id + '：向量化没有稳态耗时读数（不许留空）');
      if (typeof em.dims !== 'number') problems.push(r.id + '：向量化没有维度读数（不许留空）');
      if (!em.cosines || typeof em.cosines !== 'object' || !Object.keys(em.cosines).length) {
        problems.push(r.id + '：向量化没有相似度读数（不许留空）');
      }
      if (!Array.isArray(em.reps) || !em.reps.length) problems.push(r.id + '：没有重复次数读数');
    }
  } else {
    // 跑出来了 ⇒ 四类指标都得有读数或明确的「未测到 ＋ 原因」。
    const sp = r.speed;
    if (!sp) { problems.push(r.id + '：可用但没有速度读数'); }
    else {
      if (typeof sp.ttft_ms_median !== 'number') problems.push(r.id + '：TTFT 不是数字（不许留空）');
      if (typeof sp.tokens_per_s_median !== 'number') problems.push(r.id + '：tok/s 不是数字（不许留空）');
      if (!Array.isArray(sp.reps) || !sp.reps.length) problems.push(r.id + '：没有重复次数读数');
    }
  }
  const mem = r.memory;
  if (!mem) { problems.push(r.id + '：可用但没有内存读数'); }
  else {
    if (typeof mem.load_rss_bytes !== 'number') problems.push(r.id + '：常驻内存不是数字（不许留空）');
    if (typeof mem.peak_rss_bytes !== 'number') problems.push(r.id + '：峰值内存不是数字（不许留空）');
  }
  const vram = r.vram;
  if (!vram) { problems.push(r.id + '：可用但没有显存栏（必须写「未测到 ＋ 原因」或实测值）'); }
  else if (!vram.measured && !(vram.reason || '').trim()) {
    problems.push(r.id + '：显存既没实测也没写原因（不许留空）');
  }
  const cor = r.correctness;
  if (!cor) { problems.push(r.id + '：可用但没有正确性判定'); }
  else if (!['pass', 'mismatch', 'fail', 'error'].includes(cor.verdict)) {
    problems.push(r.id + '：正确性判定词表不合法（' + cor.verdict + '）');
  }
  if (r.accel_effective === false && !(r.accel_fallback_reason || '').trim()) {
    problems.push(r.id + '：标了「加速档不生效」却没写回落原因');
  }
}

if (problems.length) {
  console.error('[check-neuron-android-report] 判红（退出码 1）：');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}

const usable = rows.filter((r) => r.availability.status !== 'unavailable');
console.log('[check-neuron-android-report] 通过 ✔ · ' + platform + ' 共 ' + rows.length + ' 行（跑出 ' + usable.length + ' 行，其余都有明确原因）');
