#!/usr/bin/env node
/**
 * 公开读数面自检闸 —— 「公开面上的数与口径不许漂」这件事做成尺子。
 * ============================================================================
 *
 * ## 它守什么
 *
 * 能力 benchmark 的读数面**面向所有人开放**（不需要账号、不需要登录）⇒ ⇒ 那这条面上的
 * 每一格就必须自带三件：① 实测口径 ② 数据来源 ③ 没测到的话写清缺什么。
 * 少任何一件 ⇒ ⇒ 公开面就在替一份没人跑过的数背书 ⇒ ⇒ 这一族判红。
 *
 * ## 八个族
 *
 *   Q1 真源与公开面**读得到**（读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 退出码 2 ≠ 没问题）
 *   Q2 每格读数带**口径**与**数据来源**（agent 七维 ＋ 说话人逐格 ＋ 矩阵逐格）
 *      —— 且**页面上的那一格逐字等于数据面**（页面不许另写一份数）
 *   Q3 **未测到的格子必须写清缺什么**；已测到的格子不许写缺什么
 *   Q4 **两类公开入口都在**（说话人／多说话人评测 ＋ 模型×引擎×平台矩阵）
 *   Q5 **矩阵每行的 platform 行带设备名**，且标明设备身份**从哪来**
 *   Q6 公开页**零依赖 ＋ 匿名可看**（无外部域资源；无「登录后可见」那一族门槛；须有匿名声明）
 *   Q7 **权重分发口径写死在口径文档里**（用户自助下载 ＋ 官方镜像直链 ＋ 不自建后端服务）
 *      —— 且不许出现「我们提供模型下载服务」那一族自建后端表述
 *   Q8 **生成面与源一致**（重新生成 ⇒ 与仓里那两份逐字一致 ⇒ ⇒ 防漂移）
 *
 * ## 用法
 *
 *   node scripts/check-benchmark-public-readings.mjs            # 判
 *   node scripts/check-benchmark-public-readings.mjs --self-test # 判据自检（N/N）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（真源／公开页读不到 ⇒ ⇒ ≠ 没问题）
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildPublicReadings } from './gen-public-readings.mjs';
import { normalizeEol } from './lib/eol.mjs';
// ⚠️ **禁语清单不在这里另写一份** —— 落地页那道措辞闸的清单就是唯一那份
//    ⇒ ⇒ 公开读数页继承同一把尺 ⇒ ⇒ 两页不许各有一套禁语。
import { FORBIDDEN_LITERALS } from './check-landing-claims.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const READINGS = join(REPO, 'benchmark', 'docs', 'agent-capability-readings.json');
const PAGE = join(REPO, 'landing', 'readings.html');
const DATA = join(REPO, 'landing', 'readings-data.json');
const POLICY = join(REPO, 'benchmark', 'docs', 'public-readings-policy.md');

/** 判据族数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 8;

/** 两类公开入口（**必须都在** ⇒ ⇒ 「开放给所有人」这句话要落在两个不同的面上）。 */
export const PUBLIC_ENTRIES = [
  { id: 'speaker-eval', title: '说话人／多说话人评测', anchor: 'speaker-eval' },
  { id: 'model-engine-platform', title: '模型 × 引擎 × 平台矩阵', anchor: 'model-engine-platform' },
];

/** 「要账号才能看」那一族门槛措辞（逐字禁）。 */
export const FORBIDDEN_GATES = [
  '登录后可见',
  '登录后阅读',
  '仅登录',
  '仅限开发者',
  '开发者社区专区',
  '需要账号才能',
  '请先登录',
  '注册后可见',
];

/** 「我们提供模型下载服务」那一族自建后端表述（逐字禁）。 */
export const FORBIDDEN_BACKEND_CLAIMS = [
  '我们提供模型下载服务',
  '自建模型下载服务',
  '自建模型分发服务',
  '由我们托管权重下载',
  '官方模型下载代理',
];

/** 匿名声明（公开页必须**逐字**有这三段 ⇒ ⇒ 门槛写在明处）。 */
export const ANONYMITY_DECLARATIONS = ['不需要 GitHub 账号', '不需要登录', '链接可直接分享'];

/** HTML 实体还原（页面那侧的格可能带 &amp; 之类）。 */
export function decodeEntities(s) {
  return String(s == null ? '' : s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (all, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    const key = body.toLowerCase();
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[key] || all;
  });
}

/** 归一（两边同一把尺）—— 记号不算内容、空白折叠。 */
export function normText(s) {
  return String(s == null ? '' : s)
    .replace(/\r\n/g, '\n')
    .replace(/[*]+/g, '')
    .replace(/[\u0020\u3000]+/g, ' ')
    .trim();
}

/** HTML 一格的文字（去标签 ＋ 还原实体 ＋ 归一）。 */
export function htmlText(s) {
  // ⚠️ 标签**去掉**（不留空格）⇒ ⇒ 真源里的 markdown 粗体（**x**）与页面上的 <strong>x</strong>
  //    归一之后逐字相等 ⇒ ⇒ 否则同一句话会因「空格缝」被判成不符。
  return normText(decodeEntities(String(s == null ? '' : s).replace(/<[^>]*>/g, '')));
}

/** 公开页里的行（data-prow ／ data-mrow 两种标记）。 */
export function pageRows(html) {
  const out = new Map();
  for (const m of String(html || '').matchAll(/<tr[^>]*\bdata-(?:prow|mrow)="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    out.set(m[1], m[2]);
  }
  return out;
}

/** 一行里带 data-prow-* ／ data-mrow-* 标记的格。 */
export function pageCells(rowHtml) {
  const out = new Map();
  for (const m of String(rowHtml || '').matchAll(/<td[^>]*\bdata-(?:prow|mrow)-([a-z-]+)="([^"]+)"[^>]*>([\s\S]*?)<\/td>/g)) {
    out.set(m[1] + ':' + m[2], m[3]);
  }
  return out;
}

/**
 * 判（纯函数 ⇒ ⇒ 自检能喂合成夹具）。
 * @param {{readings:object,data:object,html:string,policy:string}} fx
 */
export function judge(fx) {
  const violations = [];
  const counts = {};
  const data = fx.data || {};
  const html = fx.html || '';
  const policy = fx.policy || '';
  const readings = fx.readings || {};
  const rows = pageRows(html);

  counts['agent-rows'] = (data.agent_capability || []).length;
  counts['speaker-rows'] = ((data.speaker || {}).rows || []).length;
  counts['matrix-rows'] = ((data.matrix || {}).measured_rows || []).length;
  counts['page-rows'] = rows.size;

  // ── Q2 每格带口径 ＋ 数据来源，且页面逐字等于数据面 ──
  const checkRow = (row, prefix, roles) => {
    if (!row || !row.id) return;
    if (!normText(row.caliber || '')) {
      violations.push({ rule: 'Q2', kind: 'caliber-missing', item: row.id, label: row.id });
    }
    const src = prefix === 'prow' ? (row.data_source && row.data_source.label) || row.source : row.source;
    if (!normText(src || '')) {
      violations.push({ rule: 'Q2', kind: 'source-missing', item: row.id, label: row.id });
    }
    const cells = rows.get(row.id);
    if (!cells) {
      violations.push({ rule: 'Q2', kind: 'page-row-missing', item: row.id, label: row.id });
      return;
    }
    const map = pageCells(cells);
    for (const role of roles) {
      const got = map.has(role + ':' + row.id) ? htmlText(map.get(role + ':' + row.id)) : null;
      if (got === null) {
        violations.push({ rule: 'Q2', kind: 'page-cell-missing', item: row.id, label: row.id, field: role });
        continue;
      }
      if (role === 'status') {
        // ⚠️ 状态格是「状态词 ＋ 口径档」两样（页面上的格形如「已测到 · 判据级」）⇒ ⇒ 逐字比会误判
        //    ⇒ ⇒ 这里比两件：状态词在不在、口径档在不在。
        const token = row.status === 'measured' ? '已测到' : '未测到';
        if (!got.includes(token)) {
          violations.push({ rule: 'Q2', kind: 'page-status-mismatch', item: row.id, label: row.id, field: 'status', expected: token, got: got });
        }
        if (!got.includes(normText(row.caliber || ''))) {
          violations.push({ rule: 'Q2', kind: 'page-caliber-mismatch', item: row.id, label: row.id, field: 'caliber', expected: normText(row.caliber || ''), got: got });
        }
        continue;
      }
      const want =
        role === 'values' ? normText(row.values || '')
        : role === 'source' ? normText(src || '')
        : role === 'gap' ? normText(row.gap || '') || '—'
        : normText(row[role] || '');
      if (got !== want) {
        violations.push({ rule: 'Q2', kind: 'page-cell-mismatch', item: row.id, label: row.id, field: role, expected: want, got: got });
      }
    }
  };

  for (const r of data.agent_capability || []) {
    checkRow(r, 'prow', ['values', 'status', 'source', 'gap', 'note']);
  }
  for (const r of (data.speaker || {}).rows || []) {
    checkRow(r, 'prow', ['values', 'status', 'source', 'gap', 'note']);
  }
  for (const r of (data.matrix || {}).measured_rows || []) {
    checkRow(r, 'mrow', ['values', 'status', 'source', 'note']);
  }

  // ── Q3 未测到必须写清缺什么；已测到不许写缺什么 ──
  const gapCheck = (row) => {
    if (!row || !row.id) return;
    const isMissing = row.status === 'not-measured';
    const gap = normText(row.gap || '');
    if (isMissing && !gap) {
      violations.push({ rule: 'Q3', kind: 'gap-missing', item: row.id, label: row.id });
    }
    if (!isMissing && gap && gap !== '—') {
      violations.push({ rule: 'Q3', kind: 'gap-on-measured', item: row.id, label: row.id, got: gap });
    }
  };
  for (const r of data.agent_capability || []) gapCheck(r);
  for (const r of (data.speaker || {}).rows || []) gapCheck(r);
  for (const r of (data.matrix || {}).measured_rows || []) gapCheck(r);

  // ── Q4 两类公开入口都在（真源 ＋ 数据面 ＋ 页面锚点） ──
  const entries = (readings.public && readings.public.entries) || [];
  for (const want of PUBLIC_ENTRIES) {
    const inSource = entries.find((e) => e && e.id === want.id);
    if (!inSource) {
      violations.push({ rule: 'Q4', kind: 'entry-missing-in-source', item: want.id, label: want.id });
    }
    if (!html.includes('id="' + want.anchor + '"')) {
      violations.push({ rule: 'Q4', kind: 'anchor-missing', item: want.id, label: want.id });
    }
    if (!html.includes(want.title)) {
      violations.push({ rule: 'Q4', kind: 'entry-title-missing', item: want.id, label: want.id, expected: want.title });
    }
  }

  // ── Q5 矩阵每行 platform 行带设备名，且标明设备身份从哪来 ──
  for (const r of (data.matrix || {}).measured_rows || []) {
    if (!normText(r.device || '')) {
      violations.push({ rule: 'Q5', kind: 'device-missing', item: r.id, label: r.id });
    }
    if (!normText(r.device_source || '')) {
      violations.push({ rule: 'Q5', kind: 'device-source-missing', item: r.id, label: r.id });
    }
    const cells = rows.get(r.id);
    if (cells) {
      const map = pageCells(cells);
      const platform = map.has('platform:' + r.id) ? htmlText(map.get('platform:' + r.id)) : '';
      if (normText(r.device || '') && !platform.includes(normText(r.device))) {
        violations.push({ rule: 'Q5', kind: 'device-not-on-platform-row', item: r.id, label: r.id, expected: r.device, got: platform });
      }
    }
  }

  // ── Q6 零依赖 ＋ 匿名可看 ──
  for (const m of html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)) {
    const url = m[1];
    if (!/^https:\/\/github\.com\//.test(url)) {
      violations.push({ rule: 'Q6', kind: 'external-resource', item: url, label: url });
    }
  }
  for (const word of FORBIDDEN_GATES) {
    if (html.includes(word)) {
      violations.push({ rule: 'Q6', kind: 'gate-wording', item: word, label: word });
    }
  }
  for (const word of FORBIDDEN_LITERALS) {
    if (html.includes(word)) {
      violations.push({ rule: 'Q6', kind: 'forbidden-literal', item: word, label: word });
    }
  }
  for (const word of ANONYMITY_DECLARATIONS) {
    if (!html.includes(word)) {
      violations.push({ rule: 'Q6', kind: 'anonymity-declaration-missing', item: word, label: word });
    }
  }

  // ── Q7 权重分发口径写死在文档里（且不许出现自建后端表述） ──
  const w = (readings.public && readings.public.weights) || {};
  const must = [w.distribution, w.no_backend_service, 'sha256'].filter(Boolean);
  for (const word of must) {
    if (!policy.includes(word)) {
      violations.push({ rule: 'Q7', kind: 'weights-caliber-missing-in-doc', item: word, label: word });
    }
    if (!html.includes(word)) {
      violations.push({ rule: 'Q7', kind: 'weights-caliber-missing-in-page', item: word, label: word });
    }
  }
  for (const word of FORBIDDEN_BACKEND_CLAIMS) {
    if (policy.includes(word) || html.includes(word)) {
      violations.push({ rule: 'Q7', kind: 'backend-claim', item: word, label: word });
    }
  }
  if (!policy.includes('用户自助下载')) {
    violations.push({ rule: 'Q7', kind: 'weights-caliber-missing-in-doc', item: '用户自助下载', label: '用户自助下载' });
  }
  if (!policy.includes('不自建后端服务')) {
    violations.push({ rule: 'Q7', kind: 'weights-caliber-missing-in-doc', item: '不自建后端服务', label: '不自建后端服务' });
  }

  counts['violations'] = violations.length;
  return { violations, counts };
}

/* ── 自检：正控 ＋ 逐族负控 ─────────────────────────────────────────── */

export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const readings = {
    schema: 'shadow-agent-capability-readings/2',
    public: {
      entries: [
        { id: 'speaker-eval', title: '说话人／多说话人评测', url: 'readings.html#speaker-eval' },
        { id: 'model-engine-platform', title: '模型 × 引擎 × 平台矩阵', url: 'readings.html#model-engine-platform' },
      ],
      weights: {
        distribution: '用户自助下载 ＋ 官方镜像直链',
        no_backend_service: '不自建后端服务',
        verify: 'sha256',
      },
    },
    dimensions: [],
  };

  const data = {
    agent_capability: [
      {
        id: 'alpha',
        name: '甲维度',
        status: 'measured',
        caliber: '判据级',
        values: '4/4 · 100%',
        note: '甲这一格跑通了。',
        gap: '',
        source: '甲产出物',
        data_source: { label: '甲产出物（合成夹具）' },
      },
      {
        id: 'beta',
        name: '乙维度',
        status: 'not-measured',
        caliber: '未测到',
        values: '—',
        note: '乙这一格没跑起来。',
        gap: '缺一份数据集 ⇒ ⇒ 这一格没有读数。',
        source: '乙本机实读',
        data_source: { label: '乙本机实读（合成夹具）' },
      },
    ],
    speaker: {
      rows: [
        {
          id: 'spk-1',
          capability: '说话人（合成夹具）',
          status: 'measured',
          caliber: '组件级',
          values: '余弦 0.917443',
          note: '命中。',
          gap: '',
          source: '甲产出物',
        },
      ],
    },
    matrix: {
      measured_rows: [
        {
          id: 'mx-1',
          platform_label: 'android　SM-F946U／Android 15',
          device: 'SM-F946U／Android 15',
          device_source: 'run.json 的 device 块',
          status: 'measured',
          caliber: '矩阵族',
          status_text: '已测到',
          values: 'TTFT 336 ms · 35.07 tok/s',
          note: '这一格跑通了。',
          gap: '',
          source: 'benchmark/reports-neuron-android/x/cells.jsonl',
        },
      ],
    },
  };

  const html = [
    '<table class="reading-table"><tbody>',
    '<tr data-prow="alpha">',
    '<td data-prow-cap="alpha">甲维度</td>',
    '<td data-prow-status="alpha">已测到 · 判据级</td>',
    '<td data-prow-values="alpha">4/4 · 100%</td>',
    '<td data-prow-note="alpha">甲这一格跑通了。</td>',
    '<td data-prow-source="alpha">甲产出物（合成夹具）</td>',
    '<td data-prow-gap="alpha">—</td>',
    '</tr>',
    '<tr data-prow="beta">',
    '<td data-prow-cap="beta">乙维度</td>',
    '<td data-prow-status="beta">未测到 · 未测到</td>',
    '<td data-prow-values="beta">—</td>',
    '<td data-prow-note="beta">乙这一格没跑起来。</td>',
    '<td data-prow-source="beta">乙本机实读（合成夹具）</td>',
    '<td data-prow-gap="beta">缺一份数据集 ⇒ ⇒ 这一格没有读数。</td>',
    '</tr>',
    '<tr data-prow="spk-1">',
    '<td data-prow-cap="spk-1">说话人（合成夹具）</td>',
    '<td data-prow-status="spk-1">已测到 · 组件级</td>',
    '<td data-prow-values="spk-1">余弦 0.917443</td>',
    '<td data-prow-note="spk-1">命中。</td>',
    '<td data-prow-source="spk-1">甲产出物</td>',
    '<td data-prow-gap="spk-1">—</td>',
    '</tr>',
    '<tr data-mrow="mx-1">',
    '<td data-mrow-platform="mx-1">android　SM-F946U／Android 15</td>',
    '<td data-mrow-model="mx-1">qwen2.5-0.5b · llm</td>',
    '<td data-mrow-backend="mx-1">llamacpp · device=cpu</td>',
    '<td data-mrow-status="mx-1">已测到 · 矩阵族</td>',
    '<td data-mrow-values="mx-1">TTFT 336 ms · 35.07 tok/s</td>',
    '<td data-mrow-note="mx-1">这一格跑通了。</td>',
    '<td data-mrow-source="mx-1">benchmark/reports-neuron-android/x/cells.jsonl</td>',
    '</tr>',
    '</tbody></table>',
    '<section id="speaker-eval"><h2>说话人／多说话人评测</h2></section>',
    '<section id="model-engine-platform"><h2>模型 × 引擎 × 平台矩阵</h2></section>',
    '<p>不需要 GitHub 账号、不需要登录、链接可直接分享。</p>',
    '<p>权重口径：用户自助下载 ＋ 官方镜像直链；不自建后端服务；sha256 校验。</p>',
  ].join('\n');

  const policy = [
    '# 口径（合成夹具）',
    '',
    '权重分发口径：用户自助下载 ＋ 官方镜像直链；不自建后端服务；下载后按 sha256 校验。',
  ].join('\n');

  const fx = { readings, data, html, policy };
  const ok = (o) => judge(Object.assign({}, fx, o || {})).violations.length === 0;
  const reds = (o, rule) =>
    judge(Object.assign({}, fx, o || {})).violations.some((v) => v.rule === rule);

  add('正控：合成夹具三面一致 ⇒ 零违规', () => {
    const v = judge(fx).violations;
    if (v.length) console.error('（正控夹具的违规明细）' + JSON.stringify(v));
    return v.length === 0;
  });
  add('负控 Q2：某格缺口径 ⇒ 判红', () => {
    const d = JSON.parse(JSON.stringify(data));
    d.agent_capability[0].caliber = '';
    return reds({ data: d }, 'Q2');
  });
  add('负控 Q2：某格缺数据来源 ⇒ 判红', () => {
    const d = JSON.parse(JSON.stringify(data));
    d.agent_capability[0].data_source.label = '';
    return reds({ data: d }, 'Q2');
  });
  add('负控 Q2：页面上的读数被改大 ⇒ 判红', () => {
    return reds({ html: html.replace('4/4 · 100%', '4/4 · 200%') }, 'Q2');
  });
  add('负控 Q2：页面少了矩阵那一行 ⇒ 判红', () => {
    return reds({ html: html.replace(/<tr data-mrow="mx-1">[\s\S]*?<\/tr>\n/, '') }, 'Q2');
  });
  add('负控 Q3：未测到那格不写缺什么 ⇒ 判红', () => {
    const d = JSON.parse(JSON.stringify(data));
    d.agent_capability[1].gap = '';
    return reds({ data: d }, 'Q3');
  });
  add('负控 Q3：已测到那格却写缺什么 ⇒ 判红', () => {
    const d = JSON.parse(JSON.stringify(data));
    d.agent_capability[0].gap = '还缺一台机器';
    return reds({ data: d }, 'Q3');
  });
  add('负控 Q4：公开入口少一类 ⇒ 判红', () => {
    const r = JSON.parse(JSON.stringify(readings));
    r.public.entries.pop();
    return reds({ readings: r }, 'Q4');
  });
  add('负控 Q4：页面少一个锚点 ⇒ 判红', () => {
    return reds({ html: html.replace('id="speaker-eval"', 'id="other"') }, 'Q4');
  });
  add('负控 Q5：矩阵行不带设备名 ⇒ 判红', () => {
    const d = JSON.parse(JSON.stringify(data));
    d.matrix.measured_rows[0].device = '';
    return reds({ data: d }, 'Q5');
  });
  add('负控 Q5：设备名不在 platform 行上 ⇒ 判红', () => {
    return reds({ html: html.replace('android　SM-F946U／Android 15', 'android') }, 'Q5');
  });
  add('负控 Q6：出现「登录后可见」⇒ 判红', () => {
    return reds({ html: html + '<p>登录后可见</p>' }, 'Q6');
  });
  add('负控 Q6：匿名声明被删 ⇒ 判红', () => {
    return reds({ html: html.replace('不需要登录', '需要登录') }, 'Q6');
  });
  add('负控 Q6：引了外部域资源 ⇒ 判红', () => {
    return reds({ html: html.replace('<p>不需要', '<script src="https://cdn.example.com/x.js"></script><p>不需要') }, 'Q6');
  });
  add('负控 Q7：口径文档里权重口径被删 ⇒ 判红', () => {
    return reds({ policy: policy.replace('用户自助下载 ＋ 官方镜像直链', '我们提供模型下载服务') }, 'Q7');
  });
  add('负控 Q7：出现自建后端表述 ⇒ 判红', () => {
    return reds({ policy: policy + '\n我们提供模型下载服务。' }, 'Q7');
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

/* ── CLI ────────────────────────────────────────────────────────────── */

function main() {
  const argv = process.argv.slice(2);

  if (argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    console.log('✅ 公开读数面闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  // ⚠️ 判不了 —— 读不到就不是「没问题」
  for (const p of [READINGS, PAGE, DATA, POLICY]) {
    if (!existsSync(p)) {
      console.error('❌ 判不了：读不到 ' + p + ' ⇒ ⇒ 读不到 ≠ 没问题');
      process.exit(2);
    }
  }

  let readings = null;
  let data = null;
  try {
    readings = JSON.parse(readFileSync(READINGS, 'utf8'));
    data = JSON.parse(readFileSync(DATA, 'utf8'));
  } catch (err) {
    console.error('❌ 判不了：真源／数据面解析失败 ⇒ ' + err.message);
    process.exit(2);
  }

  const html = readFileSync(PAGE, 'utf8');
  const policy = readFileSync(POLICY, 'utf8');

  const violations = [];
  const { violations: v1, counts } = judge({ readings, data, html, policy });
  violations.push(...v1);

  // ── Q8 生成面与源一致（重新生成 ⇒ 与仓里那两份逐字一致） ──
  let rebuilt = null;
  try {
    rebuilt = buildPublicReadings();
  } catch (err) {
    console.error('❌ 判不了：重新生成失败 ⇒ ' + (err && err.message));
    process.exit(2);
  }
  const wantData = JSON.stringify(rebuilt.data, null, 2) + '\n';
  if (normalizeEol(html) !== normalizeEol(rebuilt.html)) {
    violations.push({ rule: 'Q8', kind: 'page-drift', item: 'landing/readings.html', label: 'landing/readings.html' });
  }
  if (normalizeEol(readFileSync(DATA, 'utf8')) !== normalizeEol(wantData)) {
    violations.push({ rule: 'Q8', kind: 'data-drift', item: 'landing/readings-data.json', label: 'landing/readings-data.json' });
  }

  if (violations.length) {
    console.error('❌ 公开读数面闸红：' + violations.length + ' 条违规（' + RULE_COUNT + ' 族判据）');
    for (const v of violations) {
      console.error('   · [' + v.rule + '] ' + (v.item || '') + ' ' + (v.kind || '') +
        (v.expected != null ? '（该是「' + v.expected + '」，实际「' + v.got + '」）' : '') +
        (v.field ? '（缺 ' + v.field + '）' : ''));
    }
    process.exit(1);
  }

  console.log(
    '✅ 公开读数面闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 族判据（agent ' + counts['agent-rows'] +
      ' 格 ＋ 说话人 ' + counts['speaker-rows'] + ' 格 ＋ 矩阵 ' + counts['matrix-rows'] +
      ' 格；每格带口径与数据来源；两类公开入口都在；页面与源逐字一致）',
  );
  process.exit(0);
}

const isDirectRun = (() => {
  try {
    return resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectRun) process.exit(main());
