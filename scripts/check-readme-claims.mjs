#!/usr/bin/env node
/**
 * README 措辞闸 —— 「对外首页说的每一句都要能核」做成尺子
 * ============================================================================
 *
 * ## 它守什么
 *
 * README 是**对外**的项目首页 ⇒ ⇒ 它写的每一句都是承诺 ⇒ ⇒ 所以它和落地页
 * 一样需要一把尺子。这道闸守六族：
 *
 *   **R1 禁语与自吹** —— 与落地页同源的两张逐字清单（局域网设备自动查找类
 *     ＋ 绝对化隐私承诺类 ＋ 自吹式宣称）一个字都不许出现（**连否定的引述
 *     也不行**）⇒ ⇒ 否则读者扫一眼会读成反面的意思。
 *   **R2 承诺有出处** —— 可承诺的每一件事，锚点与**证据路径**都必须出现
 *     ⇒ ⇒ 没有出处的能力不许被读成能力。
 *   **R3 规划中必须标** —— 规划中的能力必须出现，且必须挨着「规划中」
 *     ⇒ ⇒ 漏标 ⇒ ⇒ 它们会被读成今天的能力 ⇒ ⇒ **失败长得像成功**。
 *   **R4 三档齐全** —— 「已具备可承诺／规划中／未测到」三档标签都要在。
 *   **R5 出处完整** —— 「已具备能力」那张表的每一行都要有提交号与文件路径
 *     ⇒ ⇒ 一句承诺不许没有出处。
 *   **R6 未测到要有原因** —— 「未测到」那一档不许是空壳 ⇒ ⇒ 至少写清两条
 *     已知未验项（零信任网络没跑过／跨租户回落）。
 *
 * ## 口径同源（改一边就要改另一边）
 *
 * ⚠️ R1／R2／R3 三张表与 `scripts/check-landing-claims.mjs`（落地页措辞闸，
 *   落在分支 feat/landing-page-20261211 的 b8668251）**同源** ⇒ ⇒ 两边不许
 *   各判各的。
 *
 * ## 用法
 *
 *   node scripts/check-readme-claims.mjs            # 判
 *   node scripts/check-readme-claims.mjs --self-test # 判据自检（N/N）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（判据源没读全 ⇒ ≠ 没问题）
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(REPO, 'README.md');
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 6;

/**
 * **R1a 禁语清单** —— 逐字不许出现。
 * ⚠️ 纪律：这些串**只当判据用**，不许抄进 README 正文（连「我们不会……」的
 *    引述也不行）—— 语义是近亲，读者扫一眼会读成反面的意思。
 */
export const FORBIDDEN_LITERALS = [
  // ❶ 局域网设备自动查找类
  '自动发现',
  '自动查找',
  '自动搜索附近',
  '自动连接附近的',
  // ❷ 绝对化隐私承诺类
  '绝不外泄',
  '绝不泄露',
  '绝对安全',
  '绝对隐私',
  '绝对不会外泄',
  '永远不会泄露',
];

/** **R1b 自吹式宣称** —— 与落地页 P6 同族，逐字不许出现。 */
export const INFLATED_CLAIMS = ['行业领先', '最安全', '完全安全', '100% 安全', '永不外泄'];

/**
 * **R2 可承诺的事** —— 每一件都要有代码出处（锚点 ＋ 证据路径）。
 * ⚠️ 与落地页的 COMMITABLE_CLAIMS 同源 ⇒ ⇒ 两边不许各判各的。
 */
export const COMMITABLE_CLAIMS = [
  { id: 'model-mirror', label: '模型从国内镜像下载', anchor: '模型从国内镜像下载', evidence: 'src/models/supported.rs' },
  { id: 'resumable', label: '断点续传', anchor: '断了能续', evidence: 'src/models/resumable.rs' },
  { id: 'sha256', label: '权重 sha256 校验', anchor: 'sha256', evidence: 'scripts/neuron-bundled-models.json' },
  { id: 'brain-address', label: '大脑地址可配可持久化', anchor: '大脑地址', evidence: 'shadow-desktop/src/stores/telencephalonStore.ts' },
  { id: 'tenant-bucket', label: '记忆按身份分桶', anchor: '按身份分桶', evidence: 'hippocampus-storage/src/lance/dataset.rs' },
  { id: 'retention', label: '保留期可配可一键清空', anchor: '保留期', evidence: 'scripts/check-memory-retention.mjs' },
  { id: 'zero-trust', label: '零信任承载级实现', anchor: '零信任', evidence: 'src/ziti.rs' },
];

/**
 * **R3 规划中的三件** —— 用户最想要、但**还没实现** ⇒ ⇒ README 必须标「规划中」。
 * ⚠️ 判据是「这三件**必须**出现，且**必须**挨着「规划中」标签」⇒ ⇒
 *    漏标 ⇒ ⇒ 它们会被读成今天的能力 ⇒ ⇒ **失败长得像成功**。
 */
export const PLANNED_ITEMS = [
  { id: 'lan-model', label: '局域网内取模型文件', anchor: '局域网内' },
  { id: 'shared-infer', label: '全家共用一台机器做推理', anchor: '跨网络推理路由' },
  { id: 'public-private', label: '海马体按人分公私区', anchor: '公共记忆区' },
];

/** **R4 三档标签** —— 「已具备可承诺／规划中／未测到」。 */
export const TIER_LABELS = ['已具备可承诺', '规划中', '未测到'];

/** **R6 未测到档至少要写清的两条已知未验项**（逐字）。 */
export const UNTESTED_MARKS = ['一次都没跑过', '跨租户回落'];

/** **R5** 「已具备能力」那张表所在的小节（标题必须含这三个字）。 */
export const CAPABILITY_SECTION = '已具备能力';

/** 字面计数（不用正则 ⇒ ⇒ 落盘链路吃不掉一级反斜杠）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/** 读 README。读不到 ⇒ ⇒ 判不了。 */
export function readReadme() {
  if (!existsSync(PAGE)) return null;
  return readFileSync(PAGE, 'utf8');
}

/** 表分隔行（|---|---|）。 */
function isSeparatorRow(line) {
  const t = line.trim();
  if (!t.startsWith('|')) return false;
  for (const ch of t) {
    if (ch !== '|' && ch !== '-' && ch !== ' ' && ch !== ':') return false;
  }
  return true;
}

/** 行里有没有一个 8 位小写十六进制提交号。 */
function hasCommitHash(row) {
  for (let i = 0; i + 8 <= row.length; i++) {
    let ok = true;
    for (let j = 0; j < 8; j++) {
      const c = row[i + j];
      if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

/** 行里有没有一个像路径的东西（含 / 且含扩展名）。 */
function hasPath(row) {
  return row.includes('/') && row.includes('.');
}

/**
 * 取「已具备能力」小节里那张表的**数据行**（表头与分隔行不算）。
 * 找不到那个小节 ⇒ ⇒ 返回空数组 ⇒ ⇒ R5 判红（不许悄悄删掉那张表）。
 */
export function capabilityRows(md) {
  const lines = md.split(NL);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('## ') && lines[i].includes(CAPABILITY_SECTION)) { start = i; break; }
  }
  if (start < 0) return [];
  const rows = [];
  let seenHeader = false;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('## ')) break;
    const t = l.trim();
    if (!t.startsWith('|')) { seenHeader = false; continue; }
    if (isSeparatorRow(t)) continue;
    if (!seenHeader) { seenHeader = true; continue; }
    rows.push(t);
  }
  return rows;
}

/**
 * 判一组判据（纯函数 ⇒ ⇒ 自检能喂合成夹具）。
 * @param {string} md
 * @returns {{violations:object[], counts:object}}
 */
export function judge(md) {
  const violations = [];
  const counts = {};

  // R1 禁语与自吹（逐字）
  for (const lit of FORBIDDEN_LITERALS) {
    const n = hits(md, lit);
    counts['r1:' + lit] = n;
    if (n > 0) violations.push({ rule: 'R1', kind: 'forbidden-literal', literal: lit, count: n });
  }
  for (const lit of INFLATED_CLAIMS) {
    const n = hits(md, lit);
    counts['r1:' + lit] = n;
    if (n > 0) violations.push({ rule: 'R1', kind: 'inflated-claim', literal: lit, count: n });
  }

  // R2 承诺有出处
  for (const claim of COMMITABLE_CLAIMS) {
    const n = hits(md, claim.anchor);
    counts['r2:' + claim.id] = n;
    if (n === 0) {
      violations.push({ rule: 'R2', kind: 'claim-missing', item: claim.id, label: claim.label });
      continue;
    }
    if (!md.includes(claim.evidence)) {
      violations.push({ rule: 'R2', kind: 'claim-without-evidence', item: claim.id, label: claim.label, evidence: claim.evidence });
    }
  }

  // R3 规划中必须挨着「规划中」标签
  for (const item of PLANNED_ITEMS) {
    const at = md.indexOf(item.anchor);
    counts['r3:' + item.id] = at >= 0 ? 1 : 0;
    if (at < 0) {
      violations.push({ rule: 'R3', kind: 'planned-missing', item: item.id, label: item.label });
      continue;
    }
    const win = md.slice(Math.max(0, at - 160), at + 160);
    if (!win.includes('规划中')) {
      violations.push({ rule: 'R3', kind: 'planned-unlabelled', item: item.id, label: item.label });
    }
  }

  // R4 三档齐全
  for (const label of TIER_LABELS) {
    const n = hits(md, label);
    counts['r4:' + label] = n;
    if (n === 0) violations.push({ rule: 'R4', kind: 'tier-missing', label: label });
  }

  // R5 承诺行的出处完整（提交号 ＋ 文件路径）
  const rows = capabilityRows(md);
  counts['r5:rows'] = rows.length;
  if (rows.length === 0) {
    violations.push({ rule: 'R5', kind: 'capability-table-missing', section: CAPABILITY_SECTION });
  } else {
    for (const row of rows) {
      if (!hasCommitHash(row)) violations.push({ rule: 'R5', kind: 'row-without-commit', row: row.slice(0, 90) });
      else if (!hasPath(row)) violations.push({ rule: 'R5', kind: 'row-without-path', row: row.slice(0, 90) });
    }
  }

  // R6 未测到档要有原因
  for (const mark of UNTESTED_MARKS) {
    const n = hits(md, mark);
    counts['r6:' + mark] = n;
    if (n === 0) violations.push({ rule: 'R6', kind: 'untested-missing', mark: mark });
  }

  return { violations, counts };
}

/** 去掉某个串的全部出现（负控要用 ⇒ ⇒ 免得只去掉第一处还留着）。 */
function dropAll(src, needle) {
  return src.split(needle).join('');
}

/** 自检：正控（干净 README ⇒ 零违规）＋ 负控（每族各造一个坏样本 ⇒ 必须被抓）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const clean = [
    '# Shadow',
    '',
    '## 3. 已具备能力（已具备可承诺）',
    '',
    '| 能力 | 出处 | 读数 |',
    '|---|---|---|',
    '| 模型从国内镜像下载 · 断了能续 · sha256 | neuron src/models/supported.rs · src/models/resumable.rs · scripts/neuron-bundled-models.json（ccff464c） | 15/15 |',
    '| 大脑地址 | shadow-desktop/src/stores/telencephalonStore.ts（ffd57a21） | 4/4 |',
    '| 记忆按身份分桶 · 保留期 | hippocampus-storage/src/lance/dataset.rs · scripts/check-memory-retention.mjs（2a8e7f00） | 8/8 |',
    '| 零信任 | src/ziti.rs（54aaed48） | 绿 |',
    '',
    '## 6. 已知缺口',
    '',
    '### 规划中',
    '- 局域网内取模型文件 —— 规划中',
    '- 跨网络推理路由 —— 规划中',
    '- 公共记忆区／私人记忆区 —— 规划中',
    '',
    '### 未测到',
    '- 零信任网络一次都没跑过',
    '- 已知跨租户回落残留',
  ].join(NL);

  add('正控：干净 README ⇒ 零违规', () => judge(clean).violations.length === 0);

  add('负控 R1：禁语字面量 ⇒ 判红', () =>
    judge(clean.replace('## 6.', FORBIDDEN_LITERALS[0] + '## 6.')).violations.some((v) => v.rule === 'R1'));
  add('负控 R1：自吹式宣称 ⇒ 判红', () =>
    judge(clean.replace('## 6.', INFLATED_CLAIMS[0] + '## 6.')).violations.some((v) => v.rule === 'R1'));
  add('负控 R2：能力项缺出处 ⇒ 判红', () =>
    judge(clean.replace('scripts/neuron-bundled-models.json', 'x')).violations.some((v) => v.rule === 'R2'));
  add('负控 R2：能力锚点缺失 ⇒ 判红', () =>
    judge(clean.replace('模型从国内镜像下载', '模型')).violations.some((v) => v.rule === 'R2'));
  add('负控 R3：规划中项缺标签 ⇒ 恰红三条', () => {
    const v = judge(dropAll(clean, '规划中')).violations.filter((v) => v.rule === 'R3');
    return v.length === PLANNED_ITEMS.length;
  });
  add('负控 R4：三档缺一 ⇒ 判红', () =>
    judge(dropAll(clean, '未测到')).violations.some((v) => v.rule === 'R4'));
  add('负控 R5：承诺行缺提交号 ⇒ 判红', () =>
    judge(clean.replace('（ccff464c）', '（x）')).violations.some((v) => v.rule === 'R5'));
  add('负控 R6：未测到档缺原因 ⇒ 判红', () =>
    judge(dropAll(clean, '跨租户回落')).violations.some((v) => v.rule === 'R6'));

  let passed = 0;
  const failed = [];
  for (const c of cases) {
    let ok = false;
    try { ok = !!c.run(); } catch (e) { ok = false; }
    if (ok) passed += 1;
    else failed.push(c.name);
  }
  return { passed, total: cases.length, failed, cases };
}

function main() {
  if (process.argv.includes('--self-test')) {
    const res = selfTest();
    for (const c of res.cases) console.log((res.failed.indexOf(c.name) >= 0 ? '❌ ' : '✔ ') + c.name);
    console.log('✅ README 措辞闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  const md = readReadme();
  if (md == null) {
    console.error('❌ 判不了：读不到 ' + PAGE + ' ⇒ ⇒ 判据源没读全 ≠ 没问题');
    process.exit(2);
  }

  const { violations, counts } = judge(md);
  const byRule = {};
  for (const v of violations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;

  if (violations.length) {
    console.error('❌ README 措辞闸红：' + violations.length + ' 条违规（' + RULE_COUNT + ' 族判据）');
    for (const v of violations) {
      console.error('   · [' + v.rule + '] ' + (v.literal ? '「' + v.literal + '」出现 ' + v.count + ' 次'
        : (v.mark ? '未测到档缺「' + v.mark + '」'
        : (v.row ? '承诺行缺出处：' + v.row
        : (v.evidence ? v.label + '（缺 ' + v.evidence + '）' : (v.label || v.kind))))));
    }
    process.exit(1);
  }

  console.log('✅ README 措辞闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 族判据');
  console.log('   · R1 禁语与自吹：0 命中');
  console.log('   · R2 承诺有出处：' + COMMITABLE_CLAIMS.length + '/' + COMMITABLE_CLAIMS.length + ' 条（锚点 ＋ 证据路径）');
  console.log('   · R3 规划中均带标签：' + PLANNED_ITEMS.length + '/' + PLANNED_ITEMS.length + ' 条');
  console.log('   · R4 三档齐全：' + TIER_LABELS.join(' ｜ '));
  console.log('   · R5 承诺行出处完整：' + counts['r5:rows'] + ' 行（每行一个提交号 ＋ 一个文件路径）');
  console.log('   · R6 未测到档有原因：' + UNTESTED_MARKS.join(' ｜ '));
  process.exit(0);
}

process.exit(main());
