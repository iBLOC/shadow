#!/usr/bin/env node
/**
 * 读数 ⇔ 宣称 对账闸 —— 「读数与宣称不符」这件事做成尺子
 * ============================================================================
 *
 * ## 它守什么
 *
 * 落地页说「8/8 通过」，仓内读数表说「8/8 通过」，真源 JSON 说「8/8 通过」——
 * 三处**必须逐字一致**。这一族一旦漂了，页面就在替一份**没人跑过的数**背书。
 *
 * ⚠️ **病**：产物面（本页、文档、真源）各写各的 ⇒ ⇒ 页面上的数会**悄悄**变成宣称值。
 *   ⇒ ⇒ 治法不是「记得同步」，是**让机器判**：三面逐条对账，任何一面改了数 ⇒ ⇒ 另两面红。
 *
 * ## 十二族
 *
 *   R1  真源可读（读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 退出码 2 ≠ 没问题）
 *   R2  落地页维度行 ⇔ 真源维度，一一对应（不许缺、不许多）
 *   R3  落地页**读数格**逐字等于真源 page_values   ← 这一族就是「读数与宣称不符」本体
 *   R4  落地页**状态标签**对得上（实测＝已测到 ／ 未测到＝未测到）
 *   R5  落地页**口径档**对得上（判据级／组件级／未测到）
 *   R6  **未测到的格子必须写清缺什么**（page_gap 逐字）—— 不许把「没测」写成「分低」
 *   R7  落地页**出处提交号**逐字对得上
 *   R8  落地页**不许出现任何维度的命令串** —— 命令只留仓内（页面上放命令＝放一份会过期的数）
 *   R9  仓内读数表**逐格对账**（状态／口径／读数／这一格现在到哪／缺什么数据）
 *   R10 仓内**逐格明细**对账（命令／输出／完整读数／来源／提交号）＋ **证据文件状态自洽**
 *       （in-tree ⇒ 文件必须在仓里；pending-merge ⇒ 文件必须**还不在**仓里 ＋ 有说明）
 *   R11 **每格的「数据来源」逐字对账** —— 落地页那一格必须逐字等于真源的 data_source.label
 *       ⇒ ⇒ 「这个数从哪来」不许含糊，也不许页面另写一份。
 *   R12 **公开入口逐条在落地页上** —— 真源 public.entries 的每一条（标题 ＋ 链接）都必须在落地页上出现
 *       ⇒ ⇒ 「开放给所有人」这件事不许只写在文档里。
 *
 * ## 单一真源
 *
 * 真源 = `benchmark/docs/agent-capability-readings.json`。
 * 落地页与仓内读数表都**只从它取数** ⇒ ⇒ 页面不许另写一份数。
 *
 * ## 用法
 *
 *   node scripts/check-benchmark-landing-readings.mjs            # 判
 *   node scripts/check-benchmark-landing-readings.mjs --self-test # 判据自检（N/N）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（真源读不到 ⇒ ⇒ ≠ 没问题）
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const READINGS_PATH = join(REPO, 'benchmark', 'docs', 'agent-capability-readings.json');
const LANDING_PATH = join(REPO, 'landing', 'index.html');
const DOC_PATH = join(REPO, 'benchmark', 'docs', 'agent-capability-readings.md');

/** 判据族数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 12;

/** 状态 ⇔ 页面标签（实测＝已测到；未测到＝未测到 —— 刻意用两个不同的词）。 */
export const STATUS_TOKEN = { measured: '已测到', 'not-measured': '未测到' };

/** 读数格的分隔符（页面与文档两处都用它 ⇒ ⇒ 拆开比才逐字）。 */
export const VALUE_SEP = ' · ';

/** 空读数的占位符。 */
export const EMPTY_VALUE = '—';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** HTML 实体还原（页面那侧的读数格可能带 &amp; 之类）。 */
export function decodeEntities(s) {
  return String(s == null ? '' : s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (all, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    const key = body.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : all;
  });
}

/**
 * 归一（两边同一把尺）—— 行内代码记号与粗体记号不算内容、空白折叠。
 * ⚠️ 真源里的 note 用了 markdown 粗体（**已安装的桌面版**），页面里是 <strong> ⇒ ⇒
 *    两边归一后才可比 —— 否则**同一个字**会被判成不符。
 */
export function normText(s) {
  return String(s == null ? '' : s)
    .replace(/\r\n/g, '\n')
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** HTML 一格的文字（去标签 ＋ 还原实体 ＋ 归一）。 */
export function htmlText(s) {
  return normText(decodeEntities(String(s == null ? '' : s).replace(/<[^>]*>/g, ' ')));
}

/** 落地页里带 data-reading 标记的行（id ⇒ 行内 HTML）。 */
export function landingRows(html) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<tr[^>]*\bdata-reading="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    out.set(m[1], m[2]);
  }
  return out;
}

/** 落地页一行里带 data-reading-* 标记的格（key ＝ 角色:维度id ⇒ 格内 HTML）。 */
export function landingCells(rowHtml) {
  const out = new Map();
  for (const m of String(rowHtml || '').matchAll(/<td[^>]*\bdata-reading-([a-z-]+)="([^"]+)"[^>]*>([\s\S]*?)<\/td>/g)) {
    out.set(m[1] + ':' + m[2], m[3]);
  }
  return out;
}

/** 仓内读数表的表行（id ⇒ 单元格数组；1=id 2=状态 3=口径 4=读数 5=这一格现在到哪 6=缺什么数据）。 */
export function docRows(md) {
  const out = new Map();
  for (const line of String(md || '').split(/\r?\n/)) {
    const t = line.trim();
    if (t.charAt(0) !== '|') continue;
    const cells = t.split('|').map((s) => s.trim());
    const id = normText(cells[1] || '');
    if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) continue;
    out.set(id, cells);
  }
  return out;
}

/** 仓内读数表的逐格明细（id ⇒ 那一节的正文）。 */
export function docSections(md) {
  const out = new Map();
  const parts = String(md || '').split(/^###\s+/m);
  for (const part of parts.slice(1)) {
    const m = part.match(/^`([^`]+)`/);
    if (!m) continue;
    out.set(m[1], part);
  }
  return out;
}

/** 这一格在页面上该显示的读数串（空 ⇒ 占位符）。 */
export function expectedValues(d) {
  const vals = Array.isArray(d.page_values) ? d.page_values : [];
  return vals.length ? vals.join(VALUE_SEP) : EMPTY_VALUE;
}

/**
 * 判一组合（纯函数 ⇒ ⇒ 自检能喂合成夹具）。
 * @param {object} readings 真源 JSON
 * @param {string} landingHtml 落地页全文
 * @param {string} mdText 仓内读数表全文
 * @param {Set<string>} existing 仓里**真实存在**的文件（仓相对路径）
 */
export function judge(readings, landingHtml, mdText, existing) {
  const violations = [];
  const counts = {};
  const dims = (readings && readings.dimensions) || [];
  const rows = landingRows(landingHtml);
  const drows = docRows(mdText);
  const dsections = docSections(mdText);

  counts['dimensions'] = dims.length;
  counts['landing-rows'] = rows.size;
  counts['doc-rows'] = drows.size;

  const ids = new Set(dims.map((d) => d.id));

  // ── R2 落地页维度行一一对应 ──
  for (const d of dims) {
    if (!rows.has(d.id)) violations.push({ rule: 'R2', kind: 'landing-row-missing', item: d.id, label: d.name || d.id });
  }
  for (const id of rows.keys()) {
    if (!ids.has(id)) violations.push({ rule: 'R2', kind: 'landing-row-unknown', item: id, label: id });
  }

  for (const d of dims) {
    const id = d.id;
    const token = STATUS_TOKEN[d.status];
    const row = rows.get(id);
    const cells = row ? landingCells(row) : new Map();

    // ── R3 读数格逐字等于真源 ──
    const exp = expectedValues(d);
    const got = cells.has('values:' + id) ? htmlText(cells.get('values:' + id)) : null;
    counts['R3:' + id] = got === null ? 0 : 1;
    if (got === null) violations.push({ rule: 'R3', kind: 'values-cell-missing', item: id, label: id });
    else if (got !== exp) violations.push({ rule: 'R3', kind: 'values-mismatch', item: id, label: id, expected: exp, got: got });

    // ── R4 状态标签 ──
    const statusText = cells.has('status:' + id) ? htmlText(cells.get('status:' + id)) : '';
    if (!statusText.includes(token)) {
      violations.push({ rule: 'R4', kind: 'status-mismatch', item: id, label: id, expected: token, got: statusText });
    }

    // ── R5 口径档 ──
    const caliber = String(d.caliber_level || '');
    if (!caliber) violations.push({ rule: 'R5', kind: 'caliber-missing-in-source', item: id, label: id });
    else if (!statusText.includes(caliber)) {
      violations.push({ rule: 'R5', kind: 'caliber-mismatch', item: id, label: id, expected: caliber, got: statusText });
    }

    // ── R6 未测到必须写清缺什么 ──
    const gapText = cells.has('gap:' + id) ? htmlText(cells.get('gap:' + id)) : '';
    if (d.status === 'not-measured') {
      const gap = String(d.page_gap || '');
      if (!gap) violations.push({ rule: 'R6', kind: 'gap-missing-in-source', item: id, label: id });
      else if (gapText !== gap) violations.push({ rule: 'R6', kind: 'gap-mismatch', item: id, label: id, expected: gap, got: gapText });
    } else if (gapText && gapText !== EMPTY_VALUE) {
      violations.push({ rule: 'R6', kind: 'gap-on-measured', item: id, label: id, got: gapText });
    }

    // ── R7 出处提交号 ──
    const srcText = cells.has('source:' + id) ? htmlText(cells.get('source:' + id)) : '';
    const commit = String(d.source_commit || '');
    if (!commit) violations.push({ rule: 'R7', kind: 'commit-missing-in-source', item: id, label: id });
    else if (!srcText.includes(commit)) {
      violations.push({ rule: 'R7', kind: 'commit-mismatch', item: id, label: id, expected: commit, got: srcText });
    }

    // ── R8 页面不许出现命令串 ──
    const cmd = String(d.command || '');
    if (cmd && String(landingHtml || '').includes(cmd)) {
      violations.push({ rule: 'R8', kind: 'command-on-landing', item: id, label: id });
    }

    // ── R9 仓内读数表逐格对账 ──
    const cellsMd = drows.get(id);
    if (!cellsMd) {
      violations.push({ rule: 'R9', kind: 'doc-row-missing', item: id, label: id });
    } else {
      const mdStatus = normText(cellsMd[2] || '');
      const mdCaliber = normText(cellsMd[3] || '');
      const mdValues = normText(cellsMd[4] || '');
      const mdNote = normText(cellsMd[5] || '');
      const mdGap = normText(cellsMd[6] || '');
      if (mdStatus !== token) violations.push({ rule: 'R9', kind: 'doc-status-mismatch', item: id, label: id, expected: token, got: mdStatus });
      if (mdCaliber !== caliber) violations.push({ rule: 'R9', kind: 'doc-caliber-mismatch', item: id, label: id, expected: caliber, got: mdCaliber });
      if (mdValues !== exp) violations.push({ rule: 'R9', kind: 'doc-values-mismatch', item: id, label: id, expected: exp, got: mdValues });
      if (mdNote !== normText(d.page_note || '')) {
        violations.push({ rule: 'R9', kind: 'doc-note-mismatch', item: id, label: id, expected: normText(d.page_note || ''), got: mdNote });
      }
      const wantGap = d.status === 'not-measured' ? normText(d.missing || '') : EMPTY_VALUE;
      if (mdGap !== wantGap) violations.push({ rule: 'R9', kind: 'doc-gap-mismatch', item: id, label: id, expected: wantGap, got: mdGap });
    }

    // ── R10 逐格明细 ＋ 证据状态自洽 ──
    const sec = dsections.get(id);
    if (!sec) {
      violations.push({ rule: 'R10', kind: 'doc-section-missing', item: id, label: id });
    } else {
      const secNorm = normText(sec);
      for (const [key, label] of [['command', '命令'], ['output_summary', '输出'], ['caliber', '口径'], ['source', '来源'], ['source_commit', '提交号']]) {
        const want = normText(d[key] || '');
        if (want && !secNorm.includes(want)) {
          violations.push({ rule: 'R10', kind: 'doc-detail-missing', item: id, label: id, field: label });
        }
      }
      const lines = sec.split(/\r?\n/).map(normText);
      for (const [key, value] of Object.entries(d.values || {})) {
        const hit = lines.some((ln) => ln.includes(key) && ln.includes(normText(value)));
        if (!hit) violations.push({ rule: 'R10', kind: 'doc-value-missing', item: id, label: id, field: key });
      }
    }
    const state = d.evidence_state;
    const ev = d.evidence == null ? null : String(d.evidence);
    if (state === 'in-tree') {
      if (!ev) violations.push({ rule: 'R10', kind: 'evidence-missing', item: id, label: id });
      else if (!existing.has(ev)) violations.push({ rule: 'R10', kind: 'evidence-not-in-tree', item: id, label: id, expected: ev });
    } else if (state === 'pending-merge') {
      if (!ev) violations.push({ rule: 'R10', kind: 'evidence-missing', item: id, label: id });
      else if (existing.has(ev)) violations.push({ rule: 'R10', kind: 'evidence-state-stale', item: id, label: id, expected: ev });
      if (!String(d.evidence_note || '')) violations.push({ rule: 'R10', kind: 'evidence-note-missing', item: id, label: id });
    } else if (state === 'none') {
      if (ev) violations.push({ rule: 'R10', kind: 'evidence-should-be-null', item: id, label: id, got: ev });
    } else {
      violations.push({ rule: 'R10', kind: 'evidence-state-unknown', item: id, label: id, got: String(state) });
    }
  }

  // ── R11 每格的「数据来源」逐字对账 ──
  for (const d of dims) {
    const id = d.id;
    const row = rows.get(id);
    const cells = row ? landingCells(row) : new Map();
    const ds = d.data_source;
    if (!ds || !String(ds.label || '').trim()) {
      violations.push({ rule: 'R11', kind: 'datasource-missing-in-source', item: id, label: id });
      continue;
    }
    const got = cells.has('datasource:' + id) ? htmlText(cells.get('datasource:' + id)) : null;
    if (got === null) {
      violations.push({ rule: 'R11', kind: 'datasource-cell-missing', item: id, label: id });
    } else if (got !== normText(ds.label)) {
      violations.push({ rule: 'R11', kind: 'datasource-mismatch', item: id, label: id, expected: normText(ds.label), got: got });
    }
  }

  // ── R12 公开入口（两类）逐条在落地页上 ──
  const entries = (readings && readings.public && readings.public.entries) || [];
  if (!entries.length) {
    violations.push({ rule: 'R12', kind: 'public-entries-missing', item: 'public', label: 'public' });
  }
  for (const e of entries) {
    if (!e || !e.url || !e.title) {
      violations.push({ rule: 'R12', kind: 'entry-incomplete', item: (e && e.id) || 'entry', label: (e && e.id) || 'entry' });
      continue;
    }
    if (!String(landingHtml || '').includes('href="' + e.url + '"')) {
      violations.push({ rule: 'R12', kind: 'entry-link-missing', item: e.id, label: e.id, expected: e.url, got: '（落地页上没有这个链接）' });
    }
    if (!String(landingHtml || '').includes(e.title)) {
      violations.push({ rule: 'R12', kind: 'entry-title-missing', item: e.id, label: e.id, expected: e.title, got: '（落地页上没有这个标题）' });
    }
  }
  // ⚠️ **反向也要判** —— 落地页上多出来的公开入口链接（真源里没有的）同样是漂移
  //    ⇒ ⇒ 「页面上的入口集合」必须与「真源里的入口集合」**完全相同**（不是「真源 ⊆ 页面」）。
  const known = new Set(entries.map((e) => (e && e.url) || ''));
  for (const m of String(landingHtml || '').matchAll(/href="(readings\.html#[^"]+)"/g)) {
    if (!known.has(m[1])) {
      violations.push({ rule: 'R12', kind: 'entry-link-orphan', item: m[1], label: m[1], expected: '（真源里登记过的入口）', got: m[1] });
    }
  }

  counts['violations'] = violations.length;
  return { violations, counts };
}

/** SHA256（真文件前后一致的证据）。 */
export function sha256(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/** 真源里的维度 ⇔ 仓里真实存在的文件集合（判「证据在不在仓里」用）。 */
export function existingSet() {
  const out = new Set();
  const walk = (dir, prefix) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === '.git' || e.name === 'node_modules' || e.name === 'target' || e.name === 'dist') continue;
      const abs = join(dir, e.name);
      const rel = prefix ? prefix + '/' + e.name : e.name;
      if (e.isDirectory()) walk(abs, rel);
      else out.add(rel);
    }
  };
  walk(REPO, '');
  return out;
}

/** 自检：正控（干净三面 ⇒ 零违规）＋ 逐族负控（每族一个坏样本 ⇒ 必须被逮住）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const readings = {
    schema: 'shadow-agent-capability-readings/1',
    dimensions: [
      {
        id: 'alpha',
        name: '甲维度（被测对象甲）',
        subject: '甲',
        status: 'measured',
        caliber_level: '判据级',
        caliber: '实测（判据级：合成夹具）',
        runner: '自检夹具',
        command: 'cargo run --bin bench -- run --suite suites/alpha.json',
        output_summary: 'alpha passed 4/4',
        values: { passed: '4/4', median: '0.01 s' },
        page_values: ['4/4', '0.01 s'],
        page_note: '这一格是合成夹具 ⇒ ⇒ 它量的是甲。',
        missing: null,
        page_gap: null,
        source: '合成夹具',
        source_commit: 'abcdef1',
        evidence: 'benchmark/docs/reports/alpha.json',
        evidence_state: 'in-tree',
        evidence_note: null,
        data_source: { kind: 'evidence-file', label: '甲产出物（合成夹具）', ref: 'benchmark/docs/reports/alpha.json', measured_at: '2026-01-01' },
      },
      {
        id: 'beta',
        name: '乙维度（被测对象乙）',
        subject: '乙',
        status: 'not-measured',
        caliber_level: '未测到',
        caliber: '未测到（缺数据）',
        runner: '自检夹具',
        command: 'cargo run --bin bench -- run --suite suites/beta.json',
        output_summary: '（无：没跑起来）',
        values: {},
        page_values: [],
        page_note: '乙这一格没跑起来 ⇒ ⇒ 没有读数。',
        missing: '缺一份数据集 ⇒ ⇒ 这一格没有读数。',
        page_gap: '缺一份数据集 ⇒ ⇒ 这一格没有读数。',
        source: '合成夹具',
        source_commit: 'abcdef2',
        evidence: null,
        evidence_state: 'none',
        evidence_note: null,
        data_source: { kind: 'live-read', label: '乙本机实读（合成夹具）', ref: null, measured_at: '2026-01-01' },
      },
    ],
    public: {
      entries: [
        { id: 'alpha-entry', title: '甲类入口', url: 'readings.html#alpha' },
        { id: 'beta-entry', title: '乙类入口', url: 'readings.html#beta' },
      ],
    },
  };

  const landing = [
    '<table class="reading-table"><tbody>',
    '<tr data-reading="alpha">',
    '<td data-reading-head="alpha">甲维度（被测对象甲）</td>',
    '<td data-reading-status="alpha"><span class="tag ok">已测到</span> · 判据级</td>',
    '<td data-reading-values="alpha">4/4 · 0.01 s</td>',
    '<td data-reading-note="alpha">这一格是合成夹具 ⇒ ⇒ 它量的是甲。</td>',
    '<td data-reading-gap="alpha">—</td>',
    '<td data-reading-source="alpha">shadow · <code>abcdef1</code></td>',
    '<td data-reading-datasource="alpha">甲产出物（合成夹具）</td>',
    '</tr>',
    '<tr data-reading="beta">',
    '<td data-reading-head="beta">乙维度（被测对象乙）</td>',
    '<td data-reading-status="beta"><span class="tag untested">未测到</span> · 未测到</td>',
    '<td data-reading-values="beta">—</td>',
    '<td data-reading-note="beta">乙这一格没跑起来 ⇒ ⇒ 没有读数。</td>',
    '<td data-reading-gap="beta">缺一份数据集 ⇒ ⇒ 这一格没有读数。</td>',
    '<td data-reading-source="beta">shadow · <code>abcdef2</code></td>',
    '<td data-reading-datasource="beta">乙本机实读（合成夹具）</td>',
    '</tr>',
    '</tbody></table>',
    '<p data-public-entries="1">',
    '<a href="readings.html#alpha">甲类入口</a>',
    '<a href="readings.html#beta">乙类入口</a>',
    '</p>',
  ].join('\n');

  const doc = [
    '| 维度 | 状态 | 口径 | 读数 | 这一格现在到哪 | 缺什么数据 |',
    '|---|---|---|---|---|---|',
    '| `alpha` | 已测到 | 判据级 | 4/4 · 0.01 s | 这一格是合成夹具 ⇒ ⇒ 它量的是甲。 | — |',
    '| `beta` | 未测到 | 未测到 | — | 乙这一格没跑起来 ⇒ ⇒ 没有读数。 | 缺一份数据集 ⇒ ⇒ 这一格没有读数。 |',
    '',
    '### `alpha` —— 甲维度（被测对象甲）',
    '',
    '- 口径：实测（判据级：合成夹具）',
    '- 命令：`cargo run --bin bench -- run --suite suites/alpha.json`',
    '- 输出：`alpha passed 4/4`',
    '- 完整读数：`passed` = 4/4 ｜ `median` = 0.01 s',
    '- 来源：合成夹具',
    '- 提交：`abcdef1`',
    '',
    '### `beta` —— 乙维度（被测对象乙）',
    '',
    '- 口径：未测到（缺数据）',
    '- 命令：`cargo run --bin bench -- run --suite suites/beta.json`',
    '- 输出：（无：没跑起来）',
    '- 来源：合成夹具',
    '- 提交：`abcdef2`',
    '',
  ].join('\n');

  const existing = new Set(['benchmark/docs/reports/alpha.json']);
  const ok = (html, md, src) =>
    judge(src || readings, html || landing, md || doc, existing).violations.length === 0;
  const reds = (html, md, src, rule) =>
    judge(src || readings, html || landing, md || doc, existing).violations.some((v) => v.rule === rule);

  add('正控：三面一致 ⇒ 零违规', () => ok(null, null, null));
  add('负控 R2：落地页少一行 ⇒ 判红', () => reds(landing.replace(/<tr data-reading="beta">[\s\S]*?<\/tr>\n/, ''), null, null, 'R2'));
  add('负控 R2：落地页多一行（真源没有）⇒ 判红', () => reds(landing.replace('</tbody>', '<tr data-reading="gamma"><td data-reading-head="gamma">丙</td></tr></tbody>'), null, null, 'R2'));
  add('负控 R3：页面读数被改大 ⇒ 判红', () => reds(landing.replace('4/4 · 0.01 s', '4/4 · 0.02 s'), null, null, 'R3'));
  add('负控 R4：状态标签写成「已具备」⇒ 判红', () => reds(landing.replace('>已测到<', '>已具备<'), null, null, 'R4'));
  add('负控 R5：口径档被改 ⇒ 判红', () => reds(landing.replace('· 判据级', '· 组件级'), null, null, 'R5'));
  add('负控 R6：未测到那格不写缺什么 ⇒ 判红', () => reds(landing.replace('缺一份数据集 ⇒ ⇒ 这一格没有读数。</td>\n<td data-reading-source="beta">', '</td>\n<td data-reading-source="beta">'), null, null, 'R6'));
  add('负控 R6：已测到那格却写「缺什么」⇒ 判红', () => reds(landing.replace('<td data-reading-gap="alpha">—</td>', '<td data-reading-gap="alpha">还缺一台机器</td>'), null, null, 'R6'));
  add('负控 R7：出处提交号被改 ⇒ 判红', () => reds(landing.replace('<code>abcdef1</code>', '<code>abcdef9</code>'), null, null, 'R7'));
  add('负控 R8：命令被搬上页面 ⇒ 判红', () => reds(landing.replace('</tbody>', '<p>cargo run --bin bench -- run --suite suites/alpha.json</p></tbody>'), null, null, 'R8'));
  add('负控 R9：仓内读数表的读数被改 ⇒ 判红', () => reds(null, doc.replace('| 4/4 · 0.01 s |', '| 4/4 · 0.03 s |'), null, 'R9'));
  add('负控 R9：仓内读数表的状态被改 ⇒ 判红', () => reds(null, doc.replace('| `alpha` | 已测到 |', '| `alpha` | 未测到 |'), null, 'R9'));
  add('负控 R10：明细里的命令被删 ⇒ 判红', () => reds(null, doc.replace('- 命令：`cargo run --bin bench -- run --suite suites/alpha.json`\n', ''), null, 'R10'));
  add('负控 R10：明细里的完整读数缺一项 ⇒ 判红', () => reds(null, doc.replace('｜ `median` = 0.01 s', ''), null, 'R10'));
  add('负控 R10：证据标成 in-tree 却在仓里不存在 ⇒ 判红', () => {
    const src = JSON.parse(JSON.stringify(readings));
    src.dimensions[1].evidence = 'benchmark/docs/reports/beta.json';
    src.dimensions[1].evidence_state = 'in-tree';
    src.dimensions[1].evidence_note = null;
    return reds(null, null, src, 'R10');
  });
  add('负控 R10：证据标成 pending-merge 却已经在仓里 ⇒ 判红（状态过期）', () => {
    const src = JSON.parse(JSON.stringify(readings));
    src.dimensions[0].evidence_state = 'pending-merge';
    src.dimensions[0].evidence_note = '在别的刀那一笔里';
    return reds(null, null, src, 'R10');
  });
  add('正控 R10：pending-merge 的证据还不在仓里 ⇒ 不判红', () => {
    const src = JSON.parse(JSON.stringify(readings));
    src.dimensions[0].evidence = 'benchmark/docs/reports/alpha-pending.json';
    src.dimensions[0].evidence_state = 'pending-merge';
    src.dimensions[0].evidence_note = '在别的刀那一笔里';
    return ok(null, null, src);
  });
  add('正控 R3：真源没有读数的那格 ⇒ 页面写占位符 ⇒ 不判红', () => ok(null, null, null));
  add('负控 R11：落地页的「数据来源」被改 ⇒ 判红', () => reds(landing.replace('甲产出物（合成夹具）', '甲产出物（被改过）'), null, null, 'R11'));
  add('负控 R11：落地页少了「数据来源」那一格 ⇒ 判红', () => reds(landing.replace('<td data-reading-datasource="alpha">甲产出物（合成夹具）</td>\n', ''), null, null, 'R11'));
  add('负控 R11：真源里没有数据来源 ⇒ 判红', () => {
    const src = JSON.parse(JSON.stringify(readings));
    delete src.dimensions[0].data_source;
    return reds(null, null, src, 'R11');
  });
  add('负控 R12：落地页少了公开入口的链接 ⇒ 判红', () => reds(landing.replace('<a href="readings.html#beta">乙类入口</a>', ''), null, null, 'R12'));
  add('负控 R12：真源里的公开入口少一条 ⇒ 判红', () => {
    const src = JSON.parse(JSON.stringify(readings));
    src.public.entries.pop();
    return reds(null, null, src, 'R12');
  });

  let passed = 0;
  const failed = [];
  for (const c of cases) {
    let good = false;
    try { good = !!c.run(); } catch (e) { good = false; }
    if (good) passed += 1;
    else failed.push(c.name);
  }
  return { passed, total: cases.length, failed, cases };
}

/**
 * 在**副本**上做「绿 → 红 → 绿」演练，真文件一个字不动。
 *
 * ⚠️ **判绿只由注入腿决定** ⇒ ⇒ 相对断言（副本原样 vs 注入后：必须**多出**那一族违规）
 *    ⇒ ⇒ 不许恒真、不许靠存量凑数。
 * ⚠️ 演练在**临时树**上跑真正的闸（闸从**自己所在位置**推 REPO ⇒ ⇒ 副本树即是它自己的仓）
 *    ⇒ ⇒ 跑的是真 CLI，不是另写一份判读。
 */
function drill() {
  const steps = [];
  const dir = mkdtempSync(join(tmpdir(), 'readings-drill-'));
  const realFiles = [READINGS_PATH, LANDING_PATH, DOC_PATH];
  const before = realFiles.map((f) => sha256(readFileSync(f, 'utf8'))).join('|');
  try {
    const readings = JSON.parse(readFileSync(READINGS_PATH, 'utf8'));
    const rels = [
      'scripts/check-benchmark-landing-readings.mjs',
      'benchmark/docs/agent-capability-readings.json',
      'benchmark/docs/agent-capability-readings.md',
      'landing/index.html',
    ];
    for (const d of readings.dimensions || []) {
      if (d.evidence_state === 'in-tree' && d.evidence) rels.push(d.evidence);
    }
    for (const rel of rels) {
      const src = join(REPO, rel);
      if (!existsSync(src)) {
        console.error('❌ 演练：源文件不在仓里 ⇒ ' + rel + '（判不了 ≠ 没问题）');
        process.exit(2);
      }
      const dst = join(dir, rel);
      mkdirSync(dirname(dst), { recursive: true });
      cpSync(src, dst);
    }
    const gate = join(dir, 'scripts', 'check-benchmark-landing-readings.mjs');
    const landingPath = join(dir, 'landing', 'index.html');
    const docPath = join(dir, 'benchmark', 'docs', 'agent-capability-readings.md');
    const srcPath = join(dir, 'benchmark', 'docs', 'agent-capability-readings.json');
    const landing0 = readFileSync(landingPath, 'utf8');
    const doc0 = readFileSync(docPath, 'utf8');
    const src0 = readFileSync(srcPath, 'utf8');
    const run = () => {
      const res = spawnSync(process.execPath, [gate, '--json'], { encoding: 'utf8', cwd: dir, timeout: 120000 });
      let data = null;
      try { data = JSON.parse(res.stdout || '{}'); } catch { data = null; }
      return { code: res.status, data: data };
    };
    const kinds = (r) =>
      r.data && Array.isArray(r.data.violations) ? r.data.violations.map((v) => v.rule + '/' + v.kind) : [];
    const delta = (r, base, rule) =>
      kinds(r).filter((k) => k.indexOf(rule + '/') === 0).length -
      kinds(base).filter((k) => k.indexOf(rule + '/') === 0).length;

    // ❶ 副本原样 ⇒ 绿
    const base = run();
    steps.push({ name: '副本原样 ⇒ 绿（退出码 0）', ok: base.code === 0, detail: 'exit=' + base.code });

    // ❶b **改前红**：落地页还没有读数那一节（改前状态）⇒ ⇒ 必须红
    const stripped = landing0.replace(/<section[^>]*id="agent-readings"[\s\S]*?<\/section>/, '');
    if (stripped !== landing0) {
      writeFileSync(landingPath, stripped, 'utf8');
      const m = run();
      const d = delta(m, base, 'R2');
      steps.push({ name: '改前状态：落地页没有读数那一节 ⇒ 必须红（R2 增量>0）', ok: m.code === 1 && d > 0, detail: 'exit=' + m.code + ' ｜ R2 增量=' + d });
      writeFileSync(landingPath, landing0, 'utf8');
    } else {
      steps.push({ name: '改前状态：落地页没有读数那一节 ⇒ 必须红（R2 增量>0）', ok: false, detail: '副本里找不到读数那一节' });
    }

    // ❷ 落地页读数格被改大 ⇒ 相对多出 R3
    const first = (readings.dimensions || []).find((d) => d.status === 'measured' && (d.page_values || []).length);
    const valStr = first ? first.page_values.join(VALUE_SEP) : '';
    const badVal = first ? first.page_values.map((v, i) => (i === 0 ? v.replace(/\d+/, (n) => String(Number(n) + 1)) : v)).join(VALUE_SEP) : '';
    if (first && valStr && badVal && badVal !== valStr) {
      writeFileSync(landingPath, landing0.split(valStr).join(badVal), 'utf8');
      const m = run();
      const d = delta(m, base, 'R3');
      steps.push({ name: '注入：落地页读数格被改 ⇒ 相对多出 R3 违规（不许恒真）', ok: m.code === 1 && d > 0, detail: 'exit=' + m.code + ' ｜ R3 增量=' + d });
      writeFileSync(landingPath, landing0, 'utf8');
    } else {
      steps.push({ name: '注入：落地页读数格被改 ⇒ 相对多出 R3 违规（不许恒真）', ok: false, detail: '夹具里没有可改的读数' });
    }

    // ❸ 仓内读数表被改 ⇒ 相对多出 R9
    if (first && valStr && badVal && badVal !== valStr && doc0.includes(valStr)) {
      writeFileSync(docPath, doc0.split(valStr).join(badVal), 'utf8');
      const m = run();
      const d = delta(m, base, 'R9');
      steps.push({ name: '注入：仓内读数表的读数被改 ⇒ 相对多出 R9 违规（不许恒真）', ok: m.code === 1 && d > 0, detail: 'exit=' + m.code + ' ｜ R9 增量=' + d });
      writeFileSync(docPath, doc0, 'utf8');
    } else {
      steps.push({ name: '注入：仓内读数表的读数被改 ⇒ 相对多出 R9 违规（不许恒真）', ok: false, detail: '夹具里没有可改的读数' });
    }

    // ❹ 命令被搬上落地页 ⇒ 相对多出 R8
    const cmd = first ? String(first.command || '') : '';
    if (cmd) {
      writeFileSync(landingPath, landing0.replace('</main>', '<p>' + cmd + '</p></main>'), 'utf8');
      const m = run();
      const d = delta(m, base, 'R8');
      steps.push({ name: '注入：命令被搬上落地页 ⇒ 相对多出 R8 违规（不许恒真）', ok: m.code === 1 && d > 0, detail: 'exit=' + m.code + ' ｜ R8 增量=' + d });
      writeFileSync(landingPath, landing0, 'utf8');
    } else {
      steps.push({ name: '注入：命令被搬上落地页 ⇒ 相对多出 R8 违规（不许恒真）', ok: false, detail: '夹具里没有命令' });
    }

    // ❺ 真源被删 ⇒ 必须判「判不了」（退出码 2），不是绿
    rmSync(srcPath, { force: true });
    const m = run();
    steps.push({ name: '真源被删 ⇒ 必须判「判不了」（退出码 2），不是绿', ok: m.code === 2, detail: 'exit=' + m.code });
    writeFileSync(srcPath, src0, 'utf8');

    // ❻ 还原 ⇒ 副本绿
    const back = run();
    steps.push({ name: '还原 ⇒ 副本绿（退出码 0）', ok: back.code === 0, detail: 'exit=' + back.code });

    // ❼ 真文件 SHA256 前后一致（演练不许碰真文件）
    const after = realFiles.map((f) => sha256(readFileSync(f, 'utf8'))).join('|');
    steps.push({ name: '真文件 SHA256 前后一致（演练不许碰真文件）', ok: before === after, detail: before.slice(0, 16) + ' vs ' + after.slice(0, 16) });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  let bad = 0;
  for (const s of steps) {
    console.log((s.ok ? '  [PASS] ' : '  [FAIL] ') + s.name + '  —— ' + s.detail);
    if (!s.ok) bad += 1;
  }
  console.log('✅ 副本演练：' + (steps.length - bad) + '/' + steps.length + ' 步通过');
  if (bad > 0) {
    console.error('❌ 演练没过 ⇒ 尺子没咬住');
    process.exit(1);
  }
  process.exit(0);
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    console.log('✅ 读数对账闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  if (argv.includes('--drill')) {
    drill();
  }

  // ⚠️ **判不了** —— 真源读不到／解析不了 ⇒ ⇒ 退出码 2（≠ 没问题）
  let readings = null;
  try {
    readings = JSON.parse(readFileSync(READINGS_PATH, 'utf8'));
  } catch (err) {
    console.error('❌ 判不了：读不到真源 ' + READINGS_PATH + ' ⇒ ⇒ 读不到源 ≠ 没问题');
    process.exit(2);
  }
  if (!readings || !Array.isArray(readings.dimensions) || !readings.dimensions.length) {
    console.error('❌ 判不了：真源里没有 dimensions ⇒ ⇒ 读不到源 ≠ 没问题');
    process.exit(2);
  }
  const landingHtml = existsSync(LANDING_PATH) ? readFileSync(LANDING_PATH, 'utf8') : '';
  const mdText = existsSync(DOC_PATH) ? readFileSync(DOC_PATH, 'utf8') : '';
  if (!landingHtml || !mdText) {
    console.error('❌ 判不了：落地页或仓内读数表读不到 ⇒ ⇒ 读不到源 ≠ 没问题');
    process.exit(2);
  }

  const { violations, counts } = judge(readings, landingHtml, mdText, existingSet());
  const byRule = {};
  for (const v of violations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;

  if (argv.includes('--json')) {
    console.log(JSON.stringify({ ok: violations.length === 0, violations: violations, counts: counts }, null, 2));
    process.exit(violations.length ? 1 : 0);
  }

  if (violations.length) {
    console.error('❌ 读数对账闸红：' + violations.length + ' 条违规（' + RULE_COUNT + ' 族判据）');
    for (const v of violations) {
      console.error('   · [' + v.rule + '] ' + (v.item || '') + ' ' + (v.kind || '') +
        (v.expected != null ? '（该是「' + v.expected + '」，实际「' + v.got + '」）' : '') +
        (v.field ? '（缺 ' + v.field + '）' : ''));
    }
    process.exit(1);
  }

  console.log('✅ 读数对账闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 族判据（落地页 ⇔ 仓内读数表 ⇔ 单一真源，三面逐字一致；维度 ' + counts.dimensions + ' 个）');
  process.exit(0);
}

// ⚠️ **不许在导入时跑闸** ⇒ ⇒ main() 只在「被直接执行」时才跑。
const isDirectRun = (() => {
  try {
    return resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectRun) process.exit(main());
