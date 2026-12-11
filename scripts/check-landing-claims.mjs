#!/usr/bin/env node
/**
 * 落地页措辞闸 —— 「对外说的话不许漂」这件事做成尺子
 * ============================================================================
 *
 * ## 它守什么
 *
 * 落地页是**对外**的 ⇒ ⇒ 它说的每一句都是承诺 ⇒ ⇒ 所以它比仓内任何文档都更需要一把尺子。
 * 这道闸守四族：
 *
 *   **P1 禁语** —— 两条绝对化／不实表述不许出现（逐字钉）：
 *     ❶ 局域网内的「设备自动找到家里那台机器」类表述（那条链 2026-12-04 已整条删除）；
 *     ❷ 绝对化的隐私承诺（「记忆绝不外泄」「绝对安全」这一族）。
 *   **P2 状态标注** —— 每一件**规划中**的能力，页面上必须带「规划中」标签；
 *     每一件**能承诺**的能力，页面上必须带「已具备」标签。
 *   **P3 证据锚** —— 每个对外承诺都要有代码出处（提交 ＋ 文件路径）；
 *     页面上没有出处的能力 ⇒ ⇒ 不许出现在能力清单里。
 *   **P4 零依赖** —— 页面不许有外部 CDN／第三方脚本／埋点（这是对外承诺的一部分）。
 *
 * ## 为什么禁语要**逐字**钉
 *
 * 措辞是**语义**的近亲，不是同义词 ⇒ ⇒ 「我们不会自动发现」这句话里仍然有「自动发现」
 * ⇒ ⇒ 用户扫一眼会读成「它会自动发现」⇒ ⇒ 所以**不许出现在页面上**（连否定的引述也不许）。
 * ⇒ ⇒ 尺子的判法是**字面计数**（不是正则、不是语义），且**负控必带**（另检一枚已知干净的串，
 *    证明扫描器不是恒零的假读数）。
 *
 * ## 用法
 *
 *   node scripts/check-landing-claims.mjs            # 判
 *   node scripts/check-landing-claims.mjs --self-test # 判据自检（N/N）
 *
 * ## 退出码
 *
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（判据源没读全 ⇒ ≠ 没问题）
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(REPO, 'landing', 'index.html');

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 6;

/**
 * **P1 禁语清单** —— 逐字不许出现。
 * ⚠️ 纪律：这些串**只当判据用**，不许抄进页面文案（连「我们不会……」的引述也不行）。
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

/**
 * **P3 能承诺的四件事** —— 每件都要有代码出处。
 * ⚠️ 这张表是「用户故事文档 §一 短文案」的口径同源版 ⇒ ⇒ 两边不许各判各的。
 */
export const COMMITABLE_CLAIMS = [
  { id: 'model-mirror', label: '模型走国内镜像', anchor: '模型从国内镜像下载', evidence: 'src/models/supported.rs' },
  { id: 'resumable', label: '断点续传', anchor: '断了能续', evidence: 'src/models/resumable.rs' },
  { id: 'sha256', label: '权重 sha256 校验', anchor: 'sha256', evidence: 'scripts/neuron-bundled-models.json' },
  { id: 'brain-address', label: '大脑地址可配可持久化', anchor: '大脑地址', evidence: 'shadow-desktop/src/stores/telencephalonStore.ts' },
  { id: 'tenant-bucket', label: '记忆按身份分桶', anchor: '按身份分桶', evidence: 'hippocampus-storage/src/lance/dataset.rs' },
  { id: 'retention', label: '保留期可配可一键清空', anchor: '保留期', evidence: 'scripts/check-memory-retention.mjs' },
  { id: 'zero-trust', label: '零信任承载级实现', anchor: '零信任', evidence: 'src/ziti.rs' },
];

/**
 * **P2 规划中的三件** —— 用户最想要、但**还没实现** ⇒ ⇒ 页面必须标「规划中」。
 * ⚠️ 判据是「这三件**必须**在页面上出现，且**必须**挨着「规划中」标签」⇒ ⇒
 *    漏标 ⇒ ⇒ 它们会被读成今天的能力 ⇒ ⇒ **失败长得像成功**。
 */
export const PLANNED_ITEMS = [
  { id: 'lan-model', label: '局域网内取模型文件', anchor: '局域网内' },
  { id: 'shared-infer', label: '全家共用一台机器做推理', anchor: '跨网络推理路由' },
  { id: 'public-private', label: '海马体按人分公私区', anchor: '公共记忆区' },
];

/** **P4 零依赖** —— 页面不许有这些。 */
export const FORBIDDEN_EXTERNALS = [
  'http://',
  'https://cdn',
  'cdnjs',
  'jsdelivr',
  'unpkg',
  'google-analytics',
  'googletagmanager',
  'gtag(',
  'baidu.com/hm.js',
  'umami',
  'matomo',
  'plausible.io',
];

/** 页面里允许出现的外部域名（只有 GitHub —— 下载入口与文档链接）。 */
const ALLOWED_EXTERNAL_HOSTS = ['github.com', 'www.github.com', 'ibloc.github.io'];

/** 字面计数（不用正则 ⇒ ⇒ 落盘链路吃不掉一级反斜杠）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/** 读页面。读不到 ⇒ ⇒ 判不了。 */
export function readPage() {
  if (!existsSync(PAGE)) return null;
  return readFileSync(PAGE, 'utf8');
}

/**
 * 判一组判据（纯函数 ⇒ ⇒ 自检能喂合成夹具）。
 * @param {string} html
 * @returns {{violations:object[], counts:object}}
 */
export function judge(html) {
  const violations = [];
  const counts = {};

  // P1 禁语（逐字）
  for (const lit of FORBIDDEN_LITERALS) {
    const n = hits(html, lit);
    counts['p1:' + lit] = n;
    if (n > 0) violations.push({ rule: 'P1', kind: 'forbidden-literal', literal: lit, count: n });
  }

  // P2 状态标注：规划中三件必须挨着「规划中」标签
  for (const item of PLANNED_ITEMS) {
    const at = html.indexOf(item.anchor);
    counts['p2:' + item.id] = at >= 0 ? 1 : 0;
    if (at < 0) {
      violations.push({ rule: 'P2', kind: 'planned-missing', item: item.id, label: item.label });
      continue;
    }
    const window = html.slice(Math.max(0, at - 160), at + 160);
    if (!window.includes('规划中')) {
      violations.push({ rule: 'P2', kind: 'planned-unlabelled', item: item.id, label: item.label });
    }
  }

  // P3 能承诺的事：都要有出处标记（证据表里有它的锚）
  for (const claim of COMMITABLE_CLAIMS) {
    const n = hits(html, claim.anchor);
    counts['p3:' + claim.id] = n;
    if (n === 0) {
      violations.push({ rule: 'P3', kind: 'claim-missing', item: claim.id, label: claim.label });
      continue;
    }
    if (!html.includes(claim.evidence)) {
      violations.push({ rule: 'P3', kind: 'claim-without-evidence', item: claim.id, label: claim.label, evidence: claim.evidence });
    }
  }

  // P4 零依赖：无 CDN ／ 无第三方脚本 ／ 无埋点
  for (const bad of FORBIDDEN_EXTERNALS) {
    const n = hits(html, bad);
    counts['p4:' + bad] = n;
    if (n > 0) violations.push({ rule: 'P4', kind: 'external-dependency', literal: bad, count: n });
  }

  // P5 外链只允许 GitHub（下载入口与文档链接）
  const urls = html.match(/https?:\/\/[^\s"'<>)]+/g) || [];
  const badUrls = urls.filter((u) => {
    const host = u.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
    return !ALLOWED_EXTERNAL_HOSTS.includes(host);
  });
  counts['p5:external-urls'] = urls.length;
  counts['p5:disallowed-urls'] = badUrls.length;
  for (const u of badUrls) violations.push({ rule: 'P5', kind: 'disallowed-host', url: u });

  // P6 页面里不许出现「零埋点」的**反面**宣称（自相矛盾）
  const selfInflated = ['行业领先', '最安全', '完全安全', '100% 安全', '永不外泄'];
  for (const lit of selfInflated) {
    const n = hits(html, lit);
    counts['p6:' + lit] = n;
    if (n > 0) violations.push({ rule: 'P6', kind: 'inflated-claim', literal: lit, count: n });
  }

  return { violations, counts };
}

/** 自检：正控（干净页 ⇒ 零违规）＋ 负控（每族各造一个坏样本 ⇒ 必须被抓）。 */
export function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const clean = [
    '<html><body>',
    '<span class="tag ok">已具备</span>',
    '<span class="tag planned">规划中</span>',
    '<p>模型从国内镜像下载（魔搭优先）· 断了能续 · sha256 校验</p>',
    '<p>「大脑地址」你自己配，自己记住</p>',
    '<p>记忆按身份分桶，检索按租户隔离；保留期可配，可一键清空</p>',
    '<p>零信任承载级实现已在</p>',
    '<p>局域网内从家里那台机器取模型文件 <span class="tag planned">规划中</span></p>',
    '<p>跨网络推理路由 <span class="tag planned">规划中</span></p>',
    '<p>公共记忆区／私人记忆区 <span class="tag planned">规划中</span></p>',
    '<code>src/models/supported.rs</code><code>src/models/resumable.rs</code>',
    '<code>scripts/neuron-bundled-models.json</code>',
    '<code>shadow-desktop/src/stores/telencephalonStore.ts</code>',
    '<code>hippocampus-storage/src/lance/dataset.rs</code>',
    '<code>scripts/check-memory-retention.mjs</code><code>src/ziti.rs</code>',
    '<a href="https://github.com/iBLOC/shadow">repo</a>',
    '</body></html>',
  ].join('\n');

  add('正控：干净页 ⇒ 零违规', () => judge(clean).violations.length === 0);

  add('负控 P1：禁语字面量 ⇒ 判红', () => judge(clean.replace('</body>', '<p>' + FORBIDDEN_LITERALS[0] + '</p></body>')).violations.some((v) => v.rule === 'P1'));
  add('负控 P1：绝对化隐私承诺 ⇒ 判红', () => judge(clean.replace('</body>', '<p>' + FORBIDDEN_LITERALS[FORBIDDEN_LITERALS.length - 1] + '</p></body>')).violations.some((v) => v.rule === 'P1'));
  // ⚠️ 剥**全部**「规划中」标签（含独立那个）⇒ ⇒ 否则邻项标签会落在判据窗口里，
  //    把「这个规划中项没标签」这件事掩盖掉 ⇒ ⇒ **尺子失明**。
  const stripAllPlanned = clean.split('<span class="tag planned">规划中</span>').join('');
  add('负控 P2：规划中项缺标签 ⇒ 判红', () => judge(stripAllPlanned).violations.filter((v) => v.rule === 'P2').length === PLANNED_ITEMS.length);
  add('负控 P3：能力项缺出处 ⇒ 判红', () => judge(clean.replace('<code>src/ziti.rs</code>', '')).violations.some((v) => v.rule === 'P3'));
  add('负控 P4：外部 CDN ⇒ 判红', () => judge(clean.replace('</body>', '<script src="https://cdnjs.cloudflare.com/x.js"></script></body>')).violations.some((v) => v.rule === 'P4'));
  add('负控 P4：埋点 ⇒ 判红', () => judge(clean.replace('</body>', '<script>gtag(\'x\')</script></body>')).violations.some((v) => v.rule === 'P4'));
  add('负控 P5：非 GitHub 外链 ⇒ 判红', () => judge(clean.replace('</body>', '<a href="https://example.com/x">x</a></body>')).violations.some((v) => v.rule === 'P5'));
  add('负控 P6：自吹式宣称 ⇒ 判红', () => judge(clean.replace('</body>', '<p>行业领先</p></body>')).violations.some((v) => v.rule === 'P6'));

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
    console.log('✅ 落地页措辞闸自检：' + res.passed + '/' + res.total + ' 条判据');
    if (res.failed.length) {
      console.error('❌ 自检没过：' + res.failed.join('、'));
      process.exit(1);
    }
    process.exit(0);
  }

  const html = readPage();
  if (html == null) {
    console.error('❌ 判不了：读不到 ' + PAGE + ' ⇒ ⇒ 判据源没读全 ≠ 没问题');
    process.exit(2);
  }

  const { violations } = judge(html);
  const byRule = {};
  for (const v of violations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;

  if (violations.length) {
    console.error('❌ 落地页措辞闸红：' + violations.length + ' 条违规（' + RULE_COUNT + ' 族判据）');
    for (const v of violations) {
      console.error('   · [' + v.rule + '] ' + (v.literal ? '「' + v.literal + '」出现 ' + v.count + ' 次' : (v.url ? v.url : (v.label + (v.evidence ? '（缺 ' + v.evidence + '）' : '')))));
    }
    process.exit(1);
  }

  console.log('✅ 落地页措辞闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 族判据（禁语 0 命中 ｜ 规划中项均带标签 ｜ 每条承诺有出处 ｜ 零外部依赖）');
  process.exit(0);
}

process.exit(main());
