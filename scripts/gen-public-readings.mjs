#!/usr/bin/env node
/**
 * 公开读数面生成器 —— 把仓内真源变成「任何人都能匿名打开」的公开页。
 * ============================================================================
 *
 * ## 它落什么
 *
 *   ❶ landing/readings.html      —— 公开读数页（零依赖静态页 ⇒ ⇒ 匿名可开、可分享链接）。
 *   ❷ landing/readings-data.json —— 同一份数据的机器可读面（每格带口径 ＋ 来源 ⇒ ⇒ 可下载、可对账）。
 *
 * ## 为什么是「生成」而不是「手写」
 *
 * ⚠️ 页面不许另写一份数 —— 手写的公开表迟早与真源漂 ⇒ ⇒ 页面上的数会悄悄变成宣称值。
 * ⇒ ⇒ 本页逐字由脚本从真源生成 ⇒ ⇒ 漂移在生成这一步就不可能发生
 * ⇒ ⇒ scripts/check-benchmark-public-readings.mjs（Q8 族）再把「仓里那一份 ＝ 重新生成那一份」钉住。
 *
 * ## 真源（各管一域，一份数据只从一个地方来）
 *
 *   · benchmark/docs/agent-capability-readings.json —— agent 能力七维读数（单一真源）
 *   · benchmark/suites/speaker-dimension.json ＋ benchmark/fixtures/speaker/* —— 说话人／多说话人维度
 *     ⚠️ 判定与加载复用 bench 那一份（benchmark/tools/speaker-dimension-cells.mjs 的导出函数）
 *     ⇒ ⇒ 公开面算出来的数与 bench 面算出来的数同源 ⇒ ⇒ 不许各写一份加载。
 *   · benchmark/suites/neuron-android-matrix.json ＋ benchmark/reports-neuron-android/* —— 模型×引擎×平台矩阵
 *
 * ## 设备维度（为什么标在 platform 行）
 *
 * ⚠️ 设备身份过去只在 run.json 里、不在每格数据里 ⇒ ⇒ 读数页那一行看不出是哪台机器跑的。
 * ⇒ ⇒ 按协调侧判断：不另造设备筛选列（筛选列会把「读数」与「筛选条件」混成一件事）
 * ⇒ ⇒ 而是在 platform 行如实标设备名 ⇒ ⇒ 每一行自带「哪台设备」的出处。
 *
 * ## 用法
 *
 *   node scripts/gen-public-readings.mjs            # 写盘（两份产物）
 *   node scripts/gen-public-readings.mjs --check    # 只校验：与仓里那两份逐字一致（不一致 ⇒ 退出 1）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（产物与源不一致／写盘失败）｜ 2 判不了（真源读不到 ⇒ ⇒ ≠ 没问题）
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadContext,
  runCase,
  runAttributionCase,
  runGap,
  IDENTIFY_THRESHOLD,
  CANDIDATE_THRESHOLD,
} from '../benchmark/tools/speaker-dimension-cells.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const READINGS = join(REPO, 'benchmark', 'docs', 'agent-capability-readings.json');
const SPEAKER_SUITE = join(REPO, 'benchmark', 'suites', 'speaker-dimension.json');
const MATRIX_SUITE = join(REPO, 'benchmark', 'suites', 'neuron-android-matrix.json');
const MATRIX_REPORTS = join(REPO, 'benchmark', 'reports-neuron-android');
const OUT_HTML = join(REPO, 'landing', 'readings.html');
const OUT_DATA = join(REPO, 'landing', 'readings-data.json');

/**
 * 真机实测那两轮（各自最新的一轮）—— 公开面登的就是这两份原件。
 * ⚠️ 为什么不登全部：每一轮都是同一台设备上的重复跑测 ⇒ ⇒ 读数相同的那几轮只留最新的
 * ⇒ ⇒ 全量原件仍在仓里（公开可读）⇒ ⇒ 公开面给「当前那一版」。
 */
export const MATRIX_RUNS = ['20261207-rust-rerun-v6', '20261208-mnn-rerun-v12'];

const NL = String.fromCharCode(10);

/** 读 JSON（读不到 ⇒ ⇒ 判不了：抛出带 code=2 的错）。 */
export function readJson(path, what) {
  if (!existsSync(path)) {
    const err = new Error('读不到 ' + what + '：' + path + ' ⇒ ⇒ 判不了（退出码 2）');
    err.code = 2;
    throw err;
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    const err = new Error(what + ' 解析失败：' + path + ' ⇒ ' + e.message + ' ⇒ ⇒ 判不了（退出码 2）');
    err.code = 2;
    throw err;
  }
}

export function readText(path, what) {
  if (!existsSync(path)) {
    const err = new Error('读不到 ' + what + '：' + path + ' ⇒ ⇒ 判不了（退出码 2）');
    err.code = 2;
    throw err;
  }
  return readFileSync(path, 'utf8');
}

/** HTML 转义。 */
export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 行内 markdown → HTML —— 真源里的读数文案带 **粗体** 记号
 * ⇒ ⇒ 页面上要还原成 <strong> ⇒ ⇒ 否则读者看到的是两个星号。
 */
export function mdInline(s) {
  return esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/** 余弦（与 bench 同一份口径：六位小数）。 */
export function fmtSim(v) {
  return typeof v === 'number' ? v.toFixed(6) : '—';
}

/** 设备身份 —— 一行字，含机型／SoC／系统／ABI。 */
export function deviceLabel(dev) {
  if (!dev) return '未标注设备';
  const bits = [];
  if (dev.model) bits.push(dev.model);
  if (dev.codename) bits.push(dev.codename);
  if (dev.soc) bits.push(dev.soc);
  if (dev.android) bits.push('Android ' + dev.android);
  if (dev.abi) bits.push(dev.abi);
  return bits.join('／');
}

/** 字节数 ⇒ 可读体积。 */
export function fmtBytes(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  if (n >= 1024 * 1024 * 1024) return (n / 1024 / 1024 / 1024).toFixed(2) + ' GiB';
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MiB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KiB';
  return n + ' B';
}

/* ── agent 能力七维（单一真源 ⇒ 逐字搬，不另算） ───────────────── */

export function agentRows(readings) {
  return (readings.dimensions || []).map((d) => ({
    id: d.id,
    name: d.name,
    subject: d.subject,
    status: d.status,
    status_text: d.status === 'measured' ? '已测到' : '未测到',
    caliber: d.caliber_level,
    caliber_detail: d.caliber,
    values: Array.isArray(d.page_values) && d.page_values.length ? d.page_values.join(' · ') : '—',
    note: d.page_note || '',
    gap: d.status === 'not-measured' ? d.page_gap || '' : '',
    source: d.source || '',
    commit: d.source_commit || '',
    data_source: d.data_source || null,
    evidence: d.evidence || null,
    evidence_state: d.evidence_state || 'none',
  }));
}

/* ── 说话人／多说话人维度（复用 bench 那一份判定 ⇒ ⇒ 同源） ─────── */

const BAND_TEXT = { person: '命中档（确认）', candidate: '灰区候选', 'no-match': '拒识' };

export function speakerRows(suite, ctx) {
  const rows = [];
  const emb = ctx.embRaw;
  const modelSha = (emb.model && emb.model.sha256) || '';
  const modelShort = modelSha ? modelSha.slice(0, 8) + '…' : '—';
  const srcCase =
    'benchmark/suites/speaker-dimension.json（配方）＋ benchmark/fixtures/speaker/embeddings-20261221.json' +
    '（真 CAM++ 嵌入，权重 sha256 ' + modelShort + '，录音 sha256 见 clips-manifest-20261221.json）';
  const srcAttr =
    'benchmark/fixtures/speaker/attribution-cases-20261221.json（配方）＋ attribution-embeddings-20261221.json（每片窗真嵌入）';

  for (const c of suite.cases || []) {
    const cell = runCase(c, ctx.embeddings, { policy: ctx.policy });
    const m = cell.measurement || {};
    const vals = [];
    vals.push('余弦 ' + fmtSim(m.similarity) + '（' + (BAND_TEXT[m.band] || m.band || '—') + '）');
    if (m.runner_up && typeof m.runner_up.similarity === 'number') {
      vals.push('次优 ' + fmtSim(m.runner_up.similarity));
    }
    rows.push({
      id: cell.cell_id,
      capability: cell.capability,
      axis: cell.axis,
      status: 'measured',
      status_text: '已测到',
      caliber: '组件级',
      caliber_detail:
        '实测（组件级：真 CAM++ 权重 ＋ 真录音，执行器 onnxruntime；产品腿 Rust/tract 本轮未跑）',
      values: vals.join(' · '),
      note: cell.correctness.detail,
      gap: '',
      source: srcCase,
      device: ctx.device,
      threshold: '命中 ≥ ' + ctx.policy.identify + ' ／ 候选 ≥ ' + ctx.policy.candidate,
    });
  }

  for (const a of suite.attribution_cases || []) {
    const cell = runAttributionCase(a, ctx.attributionCtx, { policy: ctx.policy });
    const m = cell.measurement || {};
    const turns = Array.isArray(m.turns) ? m.turns : [];
    const vals = [];
    if (turns.length) vals.push('turn 数 ' + turns.length);
    const changed = turns.findIndex((t) => t.speaker_changed);
    if (changed >= 0) vals.push('换人点 ' + changed);
    if (turns.length) vals.push('归属序列 ' + turns.map((t) => t.label).join(' → '));
    if (turns.length) vals.push('全部归属可信 ' + turns.every((t) => t.trusted));
    if (m.min_at_register_3000 !== undefined) {
      vals.push('登记 3000 ms 最低余弦 ' + fmtSim(m.min_at_register_3000));
      vals.push('登记 2000 ms 最差余弦 ' + fmtSim(m.worst_at_register_2000));
    }
    if (Array.isArray(m.selected_target)) {
      vals.push('送进 ASR 的片段 ' + m.selected_target.length + ' 段（' + m.selected_target.join('、') + '）');
    }
    if (turns.length && turns.every((t) => t.person_id === null)) {
      vals.push('稳定标签 ' + turns.map((t) => t.label).join('、'));
    }
    rows.push({
      id: cell.cell_id,
      capability: cell.capability,
      axis: cell.axis,
      status: 'measured',
      status_text: '已测到',
      caliber: '组件级',
      caliber_detail:
        '实测（组件级：真 CAM++ 权重 ＋ 真录音；每片分析窗一次嵌入 ＋ 一次判定，产品腿 Rust/tract 本轮未跑）',
      values: vals.length ? vals.join(' · ') : '—',
      note: cell.correctness.detail,
      gap: '',
      source: srcAttr,
      device: ctx.device,
      threshold: '换人阈值 ' + ctx.policy.change_sim + ' ／ 可信余量 ' + ctx.policy.trust_margin,
    });
  }

  for (const g of suite.gaps || []) {
    const cell = runGap(g);
    rows.push({
      id: cell.cell_id,
      capability: cell.capability,
      axis: cell.axis,
      status: 'not-measured',
      status_text: '未测到',
      caliber: '未测到',
      caliber_detail: '未测到（' + (cell.reason_kind || 'capability-absent') + '）',
      values: '—',
      note: cell.reason || '',
      gap: cell.correctness.detail || cell.reason || '',
      source: 'benchmark/suites/speaker-dimension.json §gaps',
      device: ctx.device,
      threshold: '',
    });
  }
  return rows;
}

/* ── 模型 × 引擎 × 平台矩阵（golden 总览 ＋ 真机实测格） ───────── */

export function matrixOverview(matrix) {
  const byKey = new Map();
  for (const c of matrix.cells || []) {
    const key = [c.platform, c.channel, c.status].join('｜');
    if (!byKey.has(key)) {
      byKey.set(key, {
        platform: c.platform,
        channel: c.channel,
        status: c.status,
        caliber: '编译期推导级（清单推导 ⇒ 那一格还没有实测读数）',
        cells: 0,
        reason: c.status_reason || '',
      });
    }
    byKey.get(key).cells += 1;
  }
  const rows = [...byKey.values()].sort(
    (a, b) =>
      a.platform.localeCompare(b.platform) ||
      a.channel.localeCompare(b.channel) ||
      a.status.localeCompare(b.status),
  );
  const platforms = (matrix.platforms || []).map((p) => ({
    id: p.id,
    label: p.label,
    channels: p.channels || [],
    host_kind: p.host_kind || '',
  }));
  return { rows, platforms, total: (matrix.cells || []).length, device: matrix.device || null };
}

export function matrixMeasuredRows(runId, run, cells) {
  const dev = run.device || {};
  const label = deviceLabel(dev);
  const rows = [];
  for (const c of cells) {
    const m = c.measurement || {};
    const vals = [];
    if (typeof m.ttft_ms_median === 'number') vals.push('TTFT ' + m.ttft_ms_median + ' ms');
    if (typeof m.tokens_per_s_median === 'number') vals.push(m.tokens_per_s_median.toFixed(2) + ' tok/s');
    if (typeof m.peak_rss_bytes === 'number') vals.push('峰值 RSS ' + fmtBytes(m.peak_rss_bytes));
    const fellBack = c.accel_effective === false || c.backend_effective === false;
    rows.push({
      id: c.cell_id,
      platform: c.platform,
      platform_label: c.platform + '　' + label,
      device: label,
      device_source: 'run.json 的 device 块（真机 ' + (dev.model || '未标注') + '）',
      channel: c.channel,
      model: c.model,
      capability: c.capability,
      backend: c.backend,
      accel: c.accel,
      availability: c.availability,
      status: c.availability === 'unavailable' ? 'not-measured' : 'measured',
      status_text: fellBack ? '已测到（回落）' : c.availability === 'available' ? '已测到' : '未测到',
      caliber: fellBack ? '真机实测级（这一档回落 ⇒ 下面的数不是这一档的）' : '真机实测级',
      values: vals.length ? vals.join(' · ') : '—',
      note:
        (fellBack ? '这一档回落（不是这一档的读数）：' : '') +
        (c.reason || m.vram_reason || '') +
        (c.correctness && c.correctness.verdict ? '　判定 ' + c.correctness.verdict : ''),
      gap: c.availability === 'unavailable' ? c.reason || '未测到（该格在本次真机跑测里没有产出读数）' : '',
      source:
        'benchmark/reports-neuron-android/' +
        runId +
        '/cells.jsonl（run ' +
        runId +
        '，' +
        (run.generated_at || '') +
        '）',
    });
  }
  return rows;
}

/* ── 页面渲染 ─────────────────────────────────────────────────── */

function pageHtml(data) {
  const L = [];
  L.push('<!DOCTYPE html>');
  L.push('<html lang="zh-CN">');
  L.push('<head>');
  L.push('<meta charset="utf-8">');
  L.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  L.push('<title>Shadow 能力读数 —— 公开可读 / Public capability readings</title>');
  L.push('<meta name="description" content="Shadow 的能力读数公开面：每格都带实测口径与数据来源；未测到的格子写清缺什么。">');
  L.push('<link rel="icon" href="assets/shadow-avatar-square.png" type="image/png">');
  L.push('<link rel="stylesheet" href="styles.css">');
  L.push('</head>');
  L.push('<body>');
  L.push('');
  L.push('<!-- 本页是生成的 —— 别手改：改真源（benchmark/docs/agent-capability-readings.json');
  L.push('     ＋ benchmark/suites/*）后跑 node scripts/gen-public-readings.mjs。');
  L.push('     逐字由脚本生成 ⇒ ⇒ 页面上的数不会与真源漂。 -->');
  L.push('');
  L.push('<header class="site-head">');
  L.push('  <div class="wrap head-row">');
  L.push('    <a class="brand" href="index.html">');
  L.push('      <img src="assets/shadow-avatar-square.png" width="40" height="40" alt="Shadow 的虚拟形象：银发紫瞳，光只占一条边">');
  L.push('      <span class="brand-name">Shadow<span class="brand-sub">影</span></span>');
  L.push('    </a>');
  L.push('    <nav class="nav" aria-label="读数导航 / Readings">');
  L.push('      <a href="index.html">落地页 / Home</a>');
  L.push('      <a href="#agent-capability">Agent 能力</a>');
  L.push('      <a href="#speaker-eval">说话人评测</a>');
  L.push('      <a href="#model-engine-platform">模型×引擎×平台</a>');
  L.push('      <a href="#weights-distribution">权重分发</a>');
  L.push('      <a href="#caliber">口径与边界</a>');
  L.push('    </nav>');
  L.push('  </div>');
  L.push('</header>');
  L.push('');
  L.push('<main id="main">');
  L.push('');
  L.push('<section class="hero" id="top">');
  L.push('  <div class="wrap hero-grid">');
  L.push('    <div class="hero-copy">');
  L.push('      <p class="eyebrow">Public · Anonymous · Verifiable</p>');
  L.push('      <h1>能力读数：公开可读，<strong>每一格都带出处</strong></h1>');
  L.push('      <p class="lede">');
  L.push('        这一页给<strong>任何终端用户</strong>看 —— 不需要 GitHub 账号，不需要登录，链接可直接分享。');
  L.push('        每一格都写着<strong>实测口径</strong>与<strong>数据来源</strong>；');
  L.push('        没测到的那几格<strong>显式写清缺什么</strong>，不拿文档里的宣称值当读数。');
  L.push('      </p>');
  L.push('      <p class="lede-en">');
  L.push('        Capability readings anyone can open — no account, no sign-in. Every cell states its measurement caliber and its data source; cells we could not measure say what is missing.');
  L.push('      </p>');
  L.push('      <ul class="theme-pills">');
  L.push('        <li><a href="#agent-capability"><strong>Agent 能力</strong><span>' + data.agent_capability.length + ' 个维度</span></a></li>');
  L.push('        <li><a href="#speaker-eval"><strong>说话人评测</strong><span>' + data.speaker.rows.length + ' 格</span></a></li>');
  L.push('        <li><a href="#model-engine-platform"><strong>模型×引擎×平台</strong><span>' + data.matrix.measured_rows.length + ' 格实测</span></a></li>');
  L.push('      </ul>');
  L.push('    </div>');
  L.push('  </div>');
  L.push('</section>');
  L.push('');
  L.push('<!-- agent 能力七维 -->');
  L.push('<section class="section" id="agent-capability">');
  L.push('  <div class="wrap">');
  L.push('    <h2>Agent 能力读数 <span class="h2-en">Agent capability readings</span></h2>');
  L.push('    <p class="section-intro">');
  L.push('      七个维度。每一行的<strong>读数</strong>是跑出来的，<strong>口径</strong>说明这一数是怎么来的，');
  L.push('      <strong>数据来源</strong>指向产生它的那份产物；未测到的行写清<strong>缺什么数据</strong>。');
  L.push('    </p>');
  L.push('    <div class="table-scroll">');
  L.push('    <table class="reading-table">');
  L.push('      <caption class="sr-only">Agent 能力各维度的实测读数、口径、数据来源与未测到项缺什么</caption>');
  L.push('      <thead><tr>');
  L.push('        <th scope="col">维度</th><th scope="col">状态 · 口径</th><th scope="col">读数</th>');
  L.push('        <th scope="col">这一格现在到哪</th><th scope="col">数据来源</th><th scope="col">缺什么数据</th>');
  L.push('      </tr></thead>');
  L.push('      <tbody>');
  for (const r of data.agent_capability) {
    L.push('        <tr data-prow="' + esc(r.id) + '">');
    L.push('          <td data-prow-cap="' + esc(r.id) + '">' + esc(r.name) + '</td>');
    L.push('          <td data-prow-status="' + esc(r.id) + '">' + (r.status === 'measured' ? '<span class="tag ok">已测到</span>' : '<span class="tag untested">未测到</span>') + ' · ' + esc(r.caliber) + '</td>');
    L.push('          <td data-prow-values="' + esc(r.id) + '">' + esc(r.values) + '</td>');
    L.push('          <td data-prow-note="' + esc(r.id) + '">' + mdInline(r.note) + '</td>');
    L.push('          <td data-prow-source="' + esc(r.id) + '">' + mdInline(r.data_source ? r.data_source.label : r.source) + '</td>');
    L.push('          <td data-prow-gap="' + esc(r.id) + '">' + mdInline(r.gap || '—') + '</td>');
    L.push('        </tr>');
  }
  L.push('      </tbody>');
  L.push('    </table>');
  L.push('    </div>');
  L.push('    <p class="section-note">');
  L.push('      完整命令与逐格明细在仓内读数表（benchmark/docs/agent-capability-readings.md）；');
  L.push('      本页的数<strong>逐字由脚本从单一真源生成</strong> ⇒ ⇒ 页面与真源不会各说各话。');
  L.push('    </p>');
  L.push('  </div>');
  L.push('</section>');
  L.push('');
  L.push('<!-- 说话人／多说话人评测 -->');
  L.push('<section class="section section-alt" id="speaker-eval">');
  L.push('  <div class="wrap">');
  L.push('    <h2>说话人／多说话人评测 <span class="h2-en">Speaker &amp; multi-speaker evaluation</span></h2>');
  L.push('    <p class="section-intro">');
  L.push('      这是 agent 能力 benchmark 底下的<strong>一个能力维度</strong>（agent 要在多人会议／嘈杂环境里判断「谁在说话、该不该回应」），');
  L.push('      不是另一套评测。判定口径只有一份（海马体 identify_in：top-1 余弦 ＋ ' + IDENTIFY_THRESHOLD + '／' + CANDIDATE_THRESHOLD + ' 两档阈值）。');
  L.push('    </p>');
  L.push('    <p class="section-intro"><strong>跑测设备：</strong>' + esc(data.speaker.device) + '</p>');
  L.push('    <div class="table-scroll">');
  L.push('    <table class="reading-table">');
  L.push('      <caption class="sr-only">说话人／多说话人评测逐格读数、口径、数据来源与未测到项缺什么</caption>');
  L.push('      <thead><tr>');
  L.push('        <th scope="col">格</th><th scope="col">状态 · 口径</th><th scope="col">读数</th>');
  L.push('        <th scope="col">这一格现在到哪</th><th scope="col">数据来源</th><th scope="col">缺什么数据</th>');
  L.push('      </tr></thead>');
  L.push('      <tbody>');
  for (const r of data.speaker.rows) {
    L.push('        <tr data-prow="' + esc(r.id) + '">');
    L.push('          <td data-prow-cap="' + esc(r.id) + '">' + esc(r.capability) + '</td>');
    L.push('          <td data-prow-status="' + esc(r.id) + '">' + (r.status === 'measured' ? '<span class="tag ok">已测到</span>' : '<span class="tag untested">未测到</span>') + ' · ' + esc(r.caliber) + '</td>');
    L.push('          <td data-prow-values="' + esc(r.id) + '">' + esc(r.values) + '</td>');
    L.push('          <td data-prow-note="' + esc(r.id) + '">' + mdInline(r.note) + '</td>');
    L.push('          <td data-prow-source="' + esc(r.id) + '">' + mdInline(r.source) + '</td>');
  L.push('          <td data-prow-gap="' + esc(r.id) + '">' + mdInline(r.gap || '—') + '</td>');
  L.push('        </tr>');
  }
  L.push('      </tbody>');
  L.push('    </table>');
  L.push('    </div>');
  L.push('    <p class="section-note">');
  L.push('      样本量极小（3 个说话人、每人一段录音）⇒ ⇒ 这些数是<strong>存在性读数</strong>（这条链在这些样本上成立／不成立），');
  L.push('      <strong>不是</strong>统计意义上的准确率，也<strong>不可与公开榜单直接比</strong>（会议多轨数据集未入库 ⇒ 见那一行）。');
  L.push('    </p>');
  L.push('  </div>');
  L.push('</section>');
  L.push('');
  L.push('<!-- 模型 × 引擎 × 平台矩阵 -->');
  L.push('<section class="section" id="model-engine-platform">');
  L.push('  <div class="wrap">');
  L.push('    <h2>模型 × 引擎 × 平台矩阵 <span class="h2-en">Model × engine × platform</span></h2>');
  L.push('    <p class="section-intro">');
  L.push('      这一族与上面的说话人维度<strong>性质不同</strong>（它是「同一模型换引擎／换平台会怎样」，不是 agent 能力维度），');
  L.push('      两边的口径<strong>不许互相引用</strong>。矩阵的<strong>全量格</strong>是编译期推导的清单，');
  L.push('      <strong>实测格</strong>是真机跑出来的 —— 两张表都带着<strong>设备名</strong>。');
  L.push('    </p>');
  L.push('    <h3>矩阵总览（编译期推导 · 全量 ' + data.matrix.overview.total + ' 格）</h3>');
  L.push('    <div class="table-scroll">');
  L.push('    <table class="reading-table">');
  L.push('      <caption class="sr-only">模型×引擎×平台矩阵按平台、渠道与状态的总览</caption>');
  L.push('      <thead><tr>');
  L.push('        <th scope="col">平台（含设备）</th><th scope="col">渠道</th><th scope="col">状态</th><th scope="col">格数</th><th scope="col">为什么是这一状态</th>');
  L.push('      </tr></thead>');
  L.push('      <tbody>');
  for (const r of data.matrix.overview.rows) {
    const plat = data.matrix.overview.platforms.find((p) => p.id === r.platform);
    const key = r.platform + '｜' + r.channel + '｜' + r.status;
    L.push('        <tr data-mrow="' + esc(key) + '">');
    L.push('          <td data-mrow-platform="' + esc(key) + '">' + esc(r.platform) + '　' + esc(plat ? plat.label : '') + '</td>');
    L.push('          <td data-mrow-channel="' + esc(key) + '">' + esc(r.channel) + '</td>');
    L.push('          <td data-mrow-status="' + esc(key) + '">' + esc(r.status) + ' · ' + esc(r.caliber) + '</td>');
    L.push('          <td data-mrow-values="' + esc(key) + '">' + r.cells + '</td>');
    L.push('          <td data-mrow-note="' + esc(key) + '">' + mdInline(r.reason) + '</td>');
    L.push('        </tr>');
  }
  L.push('      </tbody>');
  L.push('    </table>');
  L.push('    </div>');
  L.push('    <h3>真机实测格（' + data.matrix.measured_rows.length + ' 格 · 平台行标设备名）</h3>');
  L.push('    <div class="table-scroll">');
  L.push('    <table class="reading-table">');
  L.push('      <caption class="sr-only">真机实测格：平台（含设备名）、模型、后端、加速档、读数与数据来源</caption>');
  L.push('      <thead><tr>');
  L.push('        <th scope="col">平台（含设备）</th><th scope="col">模型 · 能力</th><th scope="col">后端 · 加速</th>');
  L.push('        <th scope="col">状态</th><th scope="col">读数</th><th scope="col">这一格现在到哪</th><th scope="col">数据来源</th>');
  L.push('      </tr></thead>');
  L.push('      <tbody>');
  for (const r of data.matrix.measured_rows) {
    L.push('        <tr data-mrow="' + esc(r.id) + '">');
    L.push('          <td data-mrow-platform="' + esc(r.id) + '">' + esc(r.platform_label) + '</td>');
    L.push('          <td data-mrow-model="' + esc(r.id) + '">' + esc(r.model) + ' · ' + esc(r.capability) + '</td>');
    L.push('          <td data-mrow-backend="' + esc(r.id) + '">' + esc(r.backend) + ' · ' + esc(r.accel) + '</td>');
    L.push('          <td data-mrow-status="' + esc(r.id) + '">' + esc(r.status_text) + ' · ' + esc(r.caliber) + '</td>');
    L.push('          <td data-mrow-values="' + esc(r.id) + '">' + esc(r.values) + '</td>');
    L.push('          <td data-mrow-note="' + esc(r.id) + '">' + mdInline(r.note) + '</td>');
    L.push('          <td data-mrow-source="' + esc(r.id) + '">' + mdInline(r.source) + '</td>');
    L.push('        </tr>');
  }
  L.push('      </tbody>');
  L.push('    </table>');
  L.push('    </div>');
  L.push('    <p class="section-note">');
  L.push('      设备维度：<strong>platform 行自带设备名</strong>（不另造设备筛选列 —— 筛选列会把「读数」与「筛选条件」混成一件事）；');
  L.push('      实测格的设备身份来自那一轮 run.json 的 device 块，矩阵总览的设备身份来自矩阵清单的 device 块。');
  L.push('    </p>');
  L.push('  </div>');
  L.push('</section>');
  L.push('');
  L.push('<!-- 权重分发口径 -->');
  L.push('<section class="section section-alt" id="weights-distribution">');
  L.push('  <div class="wrap">');
  L.push('    <h2>权重怎么分发 <span class="h2-en">How weights are distributed</span></h2>');
  L.push('    <p class="section-intro">');
  L.push('      口径写死在这一页与仓内口径文档里：<strong>' + esc(data.weights.distribution) + '</strong>，');
  L.push('      <strong>' + esc(data.weights.no_backend_service) + '</strong>。');
  L.push('    </p>');
  L.push('    <ul class="plain-list">');
  L.push('      <li><strong>分发口径</strong> —— ' + esc(data.weights.distribution) + '；镜像优先序：' + esc((data.weights.mirror_priority || []).join(' → ')) + '；下载完成后按 ' + esc(data.weights.verify) + ' 校验，对不上就删掉并失败。</li>');
  L.push('      <li><strong>不自建后端</strong> —— ' + esc(data.weights.no_backend_service) + '：下载不经过我们的服务器。</li>');
  L.push('      <li><strong>为什么</strong> —— ' + esc(data.weights.rationale) + '</li>');
  L.push('      <li><strong>代价（如实记）</strong> —— ' + esc(data.weights.costs) + '</li>');
  L.push('    </ul>');
  L.push('    <p class="section-note">完整口径见仓内 benchmark/docs/public-readings-policy.md。</p>');
  L.push('  </div>');
  L.push('</section>');
  L.push('');
  L.push('<!-- 口径与边界 -->');
  L.push('<section class="section" id="caliber">');
  L.push('  <div class="wrap">');
  L.push('    <h2>口径与边界 <span class="h2-en">Caliber &amp; limits</span></h2>');
  L.push('    <ul class="plain-list">');
  for (const line of data.caliber_lines) {
    L.push('      <li>' + line + '</li>');
  }
  L.push('    </ul>');
  L.push('    <p class="section-note">');
  L.push('      本页数据文件：<a href="readings-data.json">readings-data.json</a>（同一份数据的机器可读面）；');
  L.push('      生成脚本：scripts/gen-public-readings.mjs；数据自检：scripts/check-benchmark-public-readings.mjs。');
  L.push('    </p>');
  L.push('  </div>');
  L.push('</section>');
  L.push('');
  L.push('</main>');
  L.push('');
  L.push('<footer class="site-foot">');
  L.push('  <div class="wrap foot-grid">');
  L.push('    <div>');
  L.push('      <h2 class="foot-title">Shadow（影）</h2>');
  L.push('      <p class="foot-line">每个人的影子 / A personal agent for everyone</p>');
  L.push('    </div>');
  L.push('    <div>');
  L.push('      <h3 class="foot-h">落地页 / Home</h3>');
  L.push('      <p class="foot-line"><a href="index.html">ibloc.github.io/shadow/</a></p>');
  L.push('    </div>');
  L.push('    <div>');
  L.push('      <h3 class="foot-h">源码 / Source</h3>');
  L.push('      <p class="foot-line"><a href="https://github.com/iBLOC/shadow">github.com/iBLOC/shadow</a></p>');
  L.push('    </div>');
  L.push('    <div>');
  L.push('      <h3 class="foot-h">口径文档 / Docs</h3>');
  L.push('      <p class="foot-line"><a href="https://github.com/iBLOC/shadow/blob/master/benchmark/docs/public-readings-policy.md">public-readings-policy.md</a></p>');
  L.push('    </div>');
  L.push('  </div>');
  L.push('  <div class="wrap">');
  L.push('    <p class="foot-note">');
  L.push('      本页只放跑出来的数与没跑出来那几格缺什么；标着「未测到」的部分不是读数。');
  L.push('      本页零外部脚本、零外部字体、无埋点、无登录。');
  L.push('    </p>');
  L.push('  </div>');
  L.push('</footer>');
  L.push('</body>');
  L.push('</html>');
  return L.join(NL) + NL;
}

/* ── 组装（纯函数 ⇒ ⇒ 自检脚本能拿它当夹具） ───────────────────── */

export function buildPublicReadings() {
  const readings = readJson(READINGS, 'agent 能力读数真源');
  const suite = readJson(SPEAKER_SUITE, '说话人维度套件');
  const matrix = readJson(MATRIX_SUITE, '模型×引擎×平台矩阵');
  const ctx = loadContext(suite);
  ctx.device =
    '本机（' + ((readings.machine && readings.machine.host) || '未标注') + '）· 执行器 onnxruntime（CPU）· 无真机';

  const overview = matrixOverview(matrix);
  const measured_rows = [];
  for (const runId of MATRIX_RUNS) {
    const runPath = join(MATRIX_REPORTS, runId, 'run.json');
    const cellsPath = join(MATRIX_REPORTS, runId, 'cells.jsonl');
    const run = readJson(runPath, '真机跑测清单 ' + runId);
    const cells = readText(cellsPath, '真机逐格记录 ' + runId)
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    measured_rows.push(...matrixMeasuredRows(runId, run, cells));
  }

  const data = {
    schema: 'shadow-public-readings/1',
    generated_by: 'scripts/gen-public-readings.mjs',
    audience: '任何终端用户可匿名打开（不需要账号、不需要登录）',
    policy_doc: 'benchmark/docs/public-readings-policy.md',
    sources: {
      agent_capability: 'benchmark/docs/agent-capability-readings.json（单一真源）',
      speaker:
        'benchmark/suites/speaker-dimension.json ＋ benchmark/fixtures/speaker/*（判定复用 bench 侧同一份实现）',
      matrix: 'benchmark/suites/neuron-android-matrix.json ＋ benchmark/reports-neuron-android/*（真机原件）',
    },
    agent_capability: agentRows(readings),
    speaker: {
      counts: { total: 0, measured: 0, not_measured: 0 },
      device: ctx.device,
      rows: speakerRows(suite, ctx),
    },
    matrix: {
      device: overview.device ? deviceLabel(overview.device) : '未标注设备',
      overview: overview,
      measured_rows: measured_rows,
    },
    weights: (readings.public && readings.public.weights) || {},
    caliber_lines: [
      '<strong>判据级</strong> —— 源码级机器判出来的（最强的一档）。',
      '<strong>组件级</strong> —— 组件跑通了、真权重真录音，但<strong>产品腿没跑</strong>。',
      '<strong>存在性读数</strong> —— 「这条链在这些样本上成立／不成立」，<strong>不是</strong>统计意义上的准确率。',
      '<strong>未测到</strong> —— <strong>不是读数</strong>，是「这一格还欠着」的显式登记（旁边写清缺什么）。',
      '<strong>两类不许互相引用</strong> —— 说话人／多说话人是 agent 能力底下的一个维度；模型×引擎×平台矩阵是另一类东西。',
      '<strong>页面上的数都是生成出来的</strong> —— 由 scripts/gen-public-readings.mjs 从仓内真源逐字生成 ⇒ ⇒ 不会漂。',
    ],
  };

  data.speaker.counts.total = data.speaker.rows.length;
  data.speaker.counts.measured = data.speaker.rows.filter((r) => r.status === 'measured').length;
  data.speaker.counts.not_measured = data.speaker.rows.filter((r) => r.status === 'not-measured').length;

  return { data, html: pageHtml(data) };
}

/* ── CLI ───────────────────────────────────────────────────────── */

function main() {
  const check = process.argv.includes('--check');
  let built;
  try {
    built = buildPublicReadings();
  } catch (e) {
    if (e && e.code === 2) {
      console.error('❌ 判不了：' + e.message);
      return 2;
    }
    console.error('❌ 生成失败：' + (e && e.stack ? e.stack : e));
    return 1;
  }
  const dataText = JSON.stringify(built.data, null, 2) + NL;

  if (check) {
    const problems = [];
    for (const pair of [
      [OUT_HTML, built.html],
      [OUT_DATA, dataText],
    ]) {
      const path = pair[0];
      const want = pair[1];
      if (!existsSync(path)) {
        problems.push('产物不在：' + path + ' ⇒ ⇒ 跑一次 node scripts/gen-public-readings.mjs');
        continue;
      }
      const got = readFileSync(path, 'utf8');
      if (got !== want) {
        problems.push(
          path + ' 与重新生成的那一份不一致 ⇒ ⇒ 产物过期（跑一次 node scripts/gen-public-readings.mjs）',
        );
      }
    }
    if (problems.length) {
      for (const p of problems) console.error('❌ ' + p);
      return 1;
    }
    console.log('✅ 公开读数面绿：landing/readings.html ＋ landing/readings-data.json 与真源逐字一致');
    return 0;
  }

  writeFileSync(OUT_HTML, built.html, 'utf8');
  writeFileSync(OUT_DATA, dataText, 'utf8');
  console.log(
    '✅ 生成完成：landing/readings.html（' +
      Buffer.byteLength(built.html, 'utf8') +
      ' B）＋ landing/readings-data.json（' +
      Buffer.byteLength(dataText, 'utf8') +
      ' B）',
  );
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main());
}
