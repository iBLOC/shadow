#!/usr/bin/env node
/**
 * 「引擎自报生效档」—— 就绪口径的**守卫**（2026-12-13）。
 *
 * ## 为什么要有这个闸
 *
 * ⚠️ **独立复跑实测（2026-12-13）**：neuron 的 /health 答 healthy 时
 * **权重还没加载** —— 进程工作集 15 MB、loader 日志 0 行；模型要到
 * **第一条** /v1/embeddings 请求里才装进去（工作集升到 2127 MB）
 * ⇒ ⇒ 「面通」≠「模型可服务」⇒ ⇒ 拿 /health 当就绪判据 ＝
 * **失败长得像成功**。
 *
 * ⇒ ⇒ 「模型已就绪／可以服务」这一格**只**认引擎自报的生效档
 * （/v1/accel/status 的 engine_effective 栏，**按槽**）。
 *
 * ## 这一闸守的是**五件事**
 *
 * 1. **这一格在两端都在位**（client 打对路由 ＋ 探针 ＋ 状态面）；
 * 2. **三态不许塌成两态**（effective／notReported／unknown）；
 * 3. **每个 /health 调用点都带「不是就绪」的口径**，且不许出现
 *    「把 /health 说成就绪」的句子（禁句 ＋ 否定标记）；
 * 4. **生效档不许被当阻塞门**（自报只在运行时才有 ⇒ 等它会自锁）；
 * 5. **按槽**，不是全局就绪闸。
 *
 * ## 口径纪律（为什么写成这样）
 *
 * ⚠️ **「写在注释里的主张」不是尺子** ⇒ ⇒ 「不许把 /health 当就绪」
 * 这句话本身**必须**变成一条**会红**的判据 ⇒ ⇒ 所以这一闸去**读源码**
 * （去注释后的代码 ＋ 注释行），而不是去读文档里的一句承诺。
 *
 * ⚠️ **禁句带否定标记** —— 判据抓的是「把 /health 说成就绪」这件事
 * ⇒ ⇒ 「**不是**就绪」这类**订正句**必须放过 ⇒ ⇒ 判据认否定词。
 *
 * ## 用法
 *
 *   node scripts/check-engine-readiness-tier.mjs
 *   node scripts/check-engine-readiness-tier.mjs --self-test
 *
 * 退出码：0 ＝ 通过；1 ＝ 有阻断问题；2 ＝ 判不了（输入不在位）。
 */

import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync, rmSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const SELF = fileURLToPath(import.meta.url);

function argValue(name) {
  const hit = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : null;
}

const ROOT = argValue('root') ? resolve(argValue('root')) : join(dirname(SELF), '..');

const DOC = 'docs/superpowers/architecture/2026-12-13-engine-readiness-tier.md';
const DESKTOP_CLIENT = 'shadow-desktop/src/lib/encephalonClient.ts';
const MOBILE_CLIENT = 'shadow-mobile/lib/services/encephalon/encephalon_client.dart';
const DESKTOP_PROBE = 'shadow-desktop/src/lib/engineTierProbe.ts';
const MOBILE_PROBE = 'shadow-mobile/lib/services/encephalon/engine_tier_probe.dart';
const DESKTOP_STORE = 'shadow-desktop/src/stores/encephalonStore.ts';
const MOBILE_PROVIDER = 'shadow-mobile/lib/providers/encephalon_provider.dart';
const ENDPOINT_MAP = 'scripts/client-endpoint-map.txt';

/**
 * **每个 /health 调用点**（代码里真的打这条路由的文件）。
 *
 * ⚠️ **这一张表不许过期** —— 表里的文件改了路由（不打 /health 了）
 * ⇒ ⇒ 闸要红 ⇒ ⇒ 因为「不再打 /health」是**产品决定**，不许悄悄发生。
 */
const HEALTH_CALL_SITES = [
  { file: 'shadow-desktop/src/lib/prefrontalClient.ts', what: '桌面端前额叶面的服务可达性' },
  { file: 'shadow-desktop/src/lib/discoveryClient.ts', what: '发现面：某个对端通不通' },
  { file: 'shadow-mobile/integration_test/encephalon_test_endpoint.dart', what: '真机探活（独立端脑 server）' },
];

/**
 * **必须带「不是就绪」口径的文件** —— 调用点 ＋ 那个曾经是调用点、
 * 现在改成探身份面的服务状态块。
 */
const CALIBER_SITES = [
  ...HEALTH_CALL_SITES.map((s) => ({ ...s })),
  { file: 'shadow-mobile/lib/providers/service_provider.dart', what: '移动端服务状态块' },
];

/** **客户端生产树**（用来查「表外还有没有 /health 调用点」）。 */
const SCAN_ROOTS = [
  { dir: 'shadow-desktop/src', exts: ['.ts', '.tsx'], skipDirs: ['__tests__', 'tests'], skipFiles: ['.test.ts', '.test.tsx'] },
  { dir: 'shadow-mobile/lib', exts: ['.dart'], skipDirs: [], skipFiles: [] },
  { dir: 'shadow-mobile/integration_test', exts: ['.dart'], skipDirs: [], skipFiles: [] },
];

/** **可达性词** —— 「面通不通」那一族的说法。 */
const REACH_WORDS = ['可达', '探活', '面通', '通不通', '有人应答'];

/** **就绪类词** —— 「模型已就绪／可以服务」那一族的说法。 */
const READY_WORDS = ['就绪', '可以服务', '模型可用', '权重已加载'];

/** **否定标记** —— 「不是就绪」这类订正句必须放过。 */
const NEGATIONS = ['不是', '≠', '不代表', '不等于', '不算', '别当', '不许', '只许', '而不是', '并非'];

/** **标记词** —— 「这一格说的就是那个面」的指示词。 */
const SOURCE_MARKERS = ['/health', '健康面', '这一发', '面通'];

const line = '='.repeat(72);

let failed = 0;
let checks = 0;
const cannotJudge = [];

function judge(ok, okMsg, badMsg) {
  checks += 1;
  if (ok) {
    console.log('  ✓ ' + okMsg);
  } else {
    console.error('  ✗ ' + badMsg);
    failed += 1;
  }
}

function read(rel) {
  const p = join(ROOT, rel);
  return existsSync(p) ? readFileSync(p, 'utf8') : null;
}

/**
 * **输入不在位 ⇒ 只记「判不了」，不判红。**
 *
 * ⚠️ **为什么**：缺输入 ⇒ ⇒ 这一格**没验成** ⇒ ⇒ 「没验成」与「有问题」
 * 是两格 ⇒ ⇒ 折成一格就是「判不了要自喊」那一族 ⇒ ⇒ 退出码走 2。
 */
function judgeOrCannotJudge(src, rel, okFn, okMsg, badMsg) {
  if (src === null) {
    cannotJudge.push(rel + ' 不在位');
    console.warn('  ! ' + rel + ' 不在位 ⇒ ⇒ 这一格**判不了**（不是「没问题」）。');
    return;
  }
  judge(okFn(src), okMsg, badMsg);
}

/**
 * **去注释**（行注释 ＋ 块注释 ＋ 字符串）⇒ ⇒ 「代码里的行为」判据只看代码。
 *
 * ⚠️ **为什么必须去注释**：这几份文件里到处是「把旧说法抄在注释里」
 * 的说明 ⇒ ⇒ 若判据直接对**原文**找模式 ⇒ ⇒ **自己写的注释会把自己
 * 判红**（尺子咬到自己）⇒ ⇒ 「注释里的主张」交给**注释行**判，
 * 「代码里的行为」交给**去注释后的代码**判 ⇒ ⇒ 两套判据各司其职。
 */
function stripComments(src) {
  const out = [];
  let inBlock = false;
  let inStr = null;
  for (const raw of src.split(/\r?\n/)) {
    let acc = '';
    let i = 0;
    while (i < raw.length) {
      const c = raw[i];
      const n = raw[i + 1];
      if (inBlock) {
        if (c === '*' && n === '/') { inBlock = false; i += 2; acc += '  '; continue; }
        acc += ' ';
        i += 1;
        continue;
      }
      if (inStr) {
        if (c === '\\') { acc += '  '; i += 2; continue; }
        if (c === inStr) { inStr = null; acc += c; i += 1; continue; }
        acc += c;
        i += 1;
        continue;
      }
      if (c === '/' && n === '/') break;
      if (c === '/' && n === '*') { inBlock = true; i += 2; acc += '  '; continue; }
      if (c === '"' || c === "'" || c === String.fromCharCode(96)) { inStr = c; acc += c; i += 1; continue; }
      acc += c;
      i += 1;
    }
    out.push(acc);
  }
  return out;
}

/** **注释行**（含块注释体的行）⇒ ⇒ 「口径」判据读的就是它们。 */
function commentLines(src) {
  const out = [];
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) {
      out.push({ at: i, text: lines[i] });
    }
  }
  return out;
}

function hasAny(text, words) {
  return words.some((w) => text.includes(w));
}

/**
 * **「未加否定标记的就绪禁句」** —— 一行注释里同时出现
 * （就绪类词）＋（标记词），且**没有**否定标记 ⇒ ⇒ 就是「把那个面说成就绪」。
 */
function forbiddenReadinessClaim(commentText) {
  if (!hasAny(commentText, READY_WORDS)) return false;
  if (!hasAny(commentText, SOURCE_MARKERS)) return false;
  return !hasAny(commentText, NEGATIONS);
}

/**
 * **这一格附近有没有可达性口径** —— 提到 /health 的注释行，
 * **同一行或 ±3 行内**有可达性词 ⇒ ⇒ 算「带了口径」。
 */
function hasCaliberNearby(comments, idx) {
  for (let j = Math.max(0, idx - 3); j <= Math.min(comments.length - 1, idx + 3); j++) {
    if (hasAny(comments[j].text, REACH_WORDS)) return true;
  }
  return false;
}

function listFiles(relDir, exts, skipDirs, skipFiles) {
  const base = join(ROOT, relDir);
  if (!existsSync(base)) return null;
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (skipDirs.includes(e)) continue;
        walk(full);
        continue;
      }
      if (!exts.some((x) => e.endsWith(x))) continue;
      if (skipFiles.some((x) => e.endsWith(x))) continue;
      out.push(relative(ROOT, full).replace(/\\/g, '/'));
    }
  };
  walk(base);
  return out;
}

// ── 自检入口（**必须**在判据之前：自检要跑自己的子进程）────────────────────
if (process.argv.includes('--self-test')) {
  selfTest();
}

console.log(line);
console.log('引擎自报生效档 —— 就绪口径校验');
console.log(line);

console.log('▶ A. 「模型已就绪／可以服务」这一格在两端都在位');
console.log('');

const desktopClient = read(DESKTOP_CLIENT);
const mobileClient = read(MOBILE_CLIENT);
const desktopProbe = read(DESKTOP_PROBE);
const mobileProbe = read(MOBILE_PROBE);
const desktopStore = read(DESKTOP_STORE);
const mobileProvider = read(MOBILE_PROVIDER);
const doc = read(DOC);
const endpointMap = read(ENDPOINT_MAP);

judgeOrCannotJudge(desktopClient, DESKTOP_CLIENT,
  (s) => s.includes('/v1/accel/status'),
  '桌面端 client 打的是 /v1/accel/status（引擎自报生效档那一面）',
  '桌面端 client 没打 /v1/accel/status ⇒ ⇒ 「模型已就绪」这一格在桌面端**没有来源**。');
judgeOrCannotJudge(mobileClient, MOBILE_CLIENT,
  (s) => s.includes('/v1/accel/status'),
  '移动端 client 打的是 /v1/accel/status',
  '移动端 client 没打 /v1/accel/status ⇒ ⇒ 「模型已就绪」这一格在移动端**没有来源**。');
judgeOrCannotJudge(desktopProbe, DESKTOP_PROBE,
  (s) => s.includes('probeEngineTier'),
  '桌面端探针在位（有 probeEngineTier）',
  '桌面端探针不在位（或没有 probeEngineTier）⇒ ⇒ 这一格在桌面端接不上。');
judgeOrCannotJudge(mobileProbe, MOBILE_PROBE,
  (s) => s.includes('probeEngineTier'),
  '移动端探针在位（有 probeEngineTier）',
  '移动端探针不在位（或没有 probeEngineTier）⇒ ⇒ 这一格在移动端接不上。');
judgeOrCannotJudge(desktopStore, DESKTOP_STORE,
  (s) => s.includes('engineTier') && s.includes('probeEngineTier('),
  '桌面端状态面带着 engineTier，且 refreshStatus 里真的探了',
  '桌面端 store 没有 engineTier 字段，或 refreshStatus 里没探生效档 ⇒ ⇒ 这一格接不上。');
judgeOrCannotJudge(mobileProvider, MOBILE_PROVIDER,
  (s) => s.includes('engineTier') && s.includes('probeEngineTier('),
  '移动端状态面带着 engineTier，且 refreshStatus 里真的探了',
  '移动端 provider 没有 engineTier 字段，或 refreshStatus 里没探生效档 ⇒ ⇒ 这一格接不上。');

console.log('');
console.log('▶ B. 三态不许塌成两态');
console.log('');
for (const [label, src, rel] of [['桌面端', desktopProbe, DESKTOP_PROBE], ['移动端', mobileProbe, MOBILE_PROBE]]) {
  judgeOrCannotJudge(src, rel,
    (s) => s.includes('effective') && s.includes('notReported') && s.includes('unknown'),
    label + '的三态齐（effective／notReported／unknown）',
    label + '的三态不齐 ⇒ ⇒ 「问不到」与「还没报」被折成一档 ⇒ ⇒ 界面会说错话。');
}

console.log('');
console.log('▶ C. /health 不许被当「就绪／可以服务」判据');
console.log('');
for (const site of HEALTH_CALL_SITES) {
  const src = read(site.file);
  judgeOrCannotJudge(src, site.file,
    (s) => stripComments(s).some((l) => l.includes('/health')),
    site.what + '：' + site.file + ' 仍在打 /health（表不许过期）',
    site.what + '：' + site.file + ' **不再打 /health** ⇒ ⇒ 表过期了（要么改表，要么把它改回来）。');
}

console.log('');
for (const site of CALIBER_SITES) {
  const src = read(site.file);
  if (!src) {
    cannotJudge.push(site.file + ' 不在位');
    console.warn('  ! ' + site.file + ' 不在位 ⇒ ⇒ 这一格**判不了**（不是「没问题」）。');
    continue;
  }
  const comments = commentLines(src);
  const caliber = comments.some((c) => c.text.includes('/health') && hasCaliberNearby(comments, comments.indexOf(c)));
  judge(caliber,
    site.what + '：' + site.file + ' 带「面通不通」的口径',
    site.what + '：' + site.file + ' 提到 /health 却**没有**可达性口径 ⇒ ⇒ 这一格没写明它不是就绪判据。');

  const bad = comments.filter((c) => forbiddenReadinessClaim(c.text));
  judge(bad.length === 0,
    site.what + '：' + site.file + ' 没有「把 /health 说成就绪」的句子',
    site.what + '：' + site.file + ' 第 ' + bad.map((b) => b.at + 1).join('、') + ' 行把那个面说成了就绪判据。');
}

console.log('');
console.log('▶ D. 生效档不许被当阻塞门');
console.log('');
const BLOCKING_SHAPES = [
  { re: /while\s*\([^)]*\bengineTier\b/, what: 'while (... engineTier ...) —— 等它会自锁' },
  { re: /await\s+[^;\n]*\bengineTier\b/, what: 'await ... engineTier —— 把生效档当门' },
];

for (const [label, rel, src] of [['桌面端', DESKTOP_STORE, desktopStore], ['移动端', MOBILE_PROVIDER, mobileProvider]]) {
  if (!src) {
    cannotJudge.push(rel + ' 不在位');
    console.warn('  ! ' + rel + ' 不在位 ⇒ ⇒ 这一格**判不了**（不是「没问题」）。');
    continue;
  }
  const codeLines = stripComments(src);
  const hits = [];
  for (const shape of BLOCKING_SHAPES) {
    if (codeLines.some((l) => shape.re.test(l))) hits.push(shape.what);
  }
  judge(hits.length === 0,
    label + '：生效档不参与任何阻塞式判定（不是门，是读数）',
    label + '：' + hits.join('；') + ' ⇒ ⇒ 引擎自报只在运行时才有 ⇒ ⇒ 等它会**自锁**。');

  const mixes = codeLines.filter((l) => /\bengineTier\b/.test(l) && /(status|就绪|可服务|canServe|isReady|ready)/i.test(l));
  judge(mixes.length === 0,
    label + '：engineTier 不与 status／就绪判定混在一行',
    label + '：engineTier 与就绪判定混在一起（' + mixes.length + ' 行）⇒ ⇒ 这一格又变回门了。');
}

console.log('');
console.log('▶ E. 按槽，不是全局就绪闸');
console.log('');
for (const [label, src, rel] of [['桌面端', desktopProbe, DESKTOP_PROBE], ['移动端', mobileProbe, MOBILE_PROBE]]) {
  judgeOrCannotJudge(src, rel,
    (s) => /\bslot\b/.test(s) && /'llm'/.test(s),
    label + '的探针带槽（默认 llm）',
    label + '的探针没有槽参数（或默认不是 llm）⇒ ⇒ 那一栏是**按槽**的，不许当全局闸。');
}

console.log('');
console.log('▶ F. 端点表登记');
console.log('');
const mapLines = endpointMap === null ? null : endpointMap.split(/\r?\n/).map((l) => l.trim());
judgeOrCannotJudge(mapLines, ENDPOINT_MAP,
  (lines) => lines.some((l) => l.startsWith('shadow-desktop/src/lib/encephalonClient.ts GET /v1/accel/status')),
  '端点表登记了桌面端那条 /v1/accel/status',
  '端点表没有登记桌面端那条 /v1/accel/status ⇒ ⇒ 端点表闸会说「客户端有调用点、表里没登记」。');
judgeOrCannotJudge(mapLines, ENDPOINT_MAP,
  (lines) => lines.some((l) => l.startsWith('shadow-mobile/lib/services/encephalon/encephalon_client.dart GET /v1/accel/status')),
  '端点表登记了移动端那条 /v1/accel/status',
  '端点表没有登记移动端那条 /v1/accel/status ⇒ ⇒ 端点表闸会说「客户端有调用点、表里没登记」。');

console.log('');
console.log('▶ G. 文档口径');
console.log('');
judgeOrCannotJudge(doc, DOC,
  (s) => s.includes('不是就绪'),
  '文档写明「/health 不是就绪闸」',
  '文档没有写明「/health 不是就绪闸」⇒ ⇒ 口径没落到文字上。');
judgeOrCannotJudge(doc, DOC,
  (s) => s.includes('effective') && s.includes('notReported') && s.includes('unknown'),
  '文档写明三态（effective／notReported／unknown）',
  '文档没有写明三态 ⇒ ⇒ 读的人会把「问不到」当成「起不来」。');
judgeOrCannotJudge(doc, DOC,
  (s) => s.includes('按槽'),
  '文档写明那一栏是按槽的',
  '文档没有写明「按槽」⇒ ⇒ 那一栏会被当成全局就绪闸。');
judgeOrCannotJudge(doc, DOC,
  (s) => s.includes('问不到'),
  '文档写明「问不到」（引擎还没合进那个分支时的诚实降级）',
  '文档没有写明「问不到」⇒ ⇒ 那一天客户端会谎报就绪。');

console.log('');
console.log('▶ H. 表外不许还有 /health 调用点（没人看守的）');
console.log('');
const declared = new Set(HEALTH_CALL_SITES.map((s) => s.file));
const undeclared = [];
for (const root of SCAN_ROOTS) {
  const files = listFiles(root.dir, root.exts, root.skipDirs, root.skipFiles);
  if (files === null) {
    cannotJudge.push(root.dir + ' 不在位');
    console.warn('  ! ' + root.dir + ' 不在位 ⇒ ⇒ 这一格**判不了**（不是「没问题」）。');
    continue;
  }
  for (const f of files) {
    const src = read(f);
    if (!src) continue;
    if (stripComments(src).some((l) => l.includes('/health')) && !declared.has(f)) {
      undeclared.push(f);
    }
  }
}
judge(undeclared.length === 0,
  '客户端生产树里没有表外的 /health 调用点',
  '表外还有 ' + undeclared.length + ' 个 /health 调用点没人看守：' + undeclared.join('、') + '。');

// ── 打印与退出 ───────────────────────────────────────────────────────────
console.log('');
console.log(line);
if (failed > 0) {
  console.error(failed + ' / ' + checks + ' 条判据不通过。');
  console.log(line);
  process.exit(1);
}
if (cannotJudge.length > 0) {
  console.warn('判不了：' + cannotJudge.length + ' 项输入不在位 ⇒ ⇒ 这一格**没验成**：');
  for (const c of cannotJudge) console.warn('  · ' + c);
  console.log(line);
  process.exit(2);
}
console.log(checks + ' 条判据，全部通过。');
console.log(line);
process.exit(0);

/**
 * **合成夹具** —— 自检用的最小文件集（**不是**真的产品文件）。
 *
 * ⚠️ **为什么要合成，而不是复制真的文件**：复制真的 ⇒ ⇒ 自检就变成
 * 「真的文件对不对」，而**不是**「这道闸有没有牙」⇒ ⇒ 尺子坏掉时
 * 自检也会跟着坏 ⇒ ⇒ **自己写的尺子自己判红**。
 */
function makeFixture(root) {
  const w = (rel, body) => {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body, 'utf8');
  };

  w(DESKTOP_CLIENT, [
    '// 桌面端 client（合成夹具）',
    'export async function accelStatus() { return this.request(\'/v1/accel/status\'); }',
  ].join('\n'));

  w(MOBILE_CLIENT, [
    '// 移动端 client（合成夹具）',
    'Future<Map<String, dynamic>> accelStatus() => _get(\'/v1/accel/status\');',
  ].join('\n'));

  w(DESKTOP_PROBE, [
    '// 引擎自报生效档（合成夹具）',
    'export type EngineTierState = \'effective\' | \'notReported\' | \'unknown\';',
    'export interface EngineTier { state: EngineTierState; slot: string; }',
    'export const SLOT = \'llm\';',
    'export async function probeEngineTier(f) {',
    '  try { return await f(); } catch (e) { return { state: \'unknown\', slot: \'llm\', reason: String(e) }; }',
    '}',
  ].join('\n'));

  w(MOBILE_PROBE, [
    '// 引擎自报生效档（合成夹具）',
    'enum EngineTierState { effective, notReported, unknown }',
    'class EngineTier {',
    '  final EngineTierState state;',
    '  final String slot;',
    '  const EngineTier.unknown({this.slot = \'llm\'}) : state = EngineTierState.unknown;',
    '}',
    'Future<EngineTier> probeEngineTier(f) async {',
    '  try { return await f(); } catch (e) { return const EngineTier.unknown(); }',
    '}',
  ].join('\n'));

  w(DESKTOP_STORE, [
    '// 桌面端状态面（合成夹具）',
    'export interface EncephalonState {',
    '  status: string;',
    '  engineTier: unknown;',
    '}',
    'export async function refreshStatus() {',
    '  const tier = await probeEngineTier(() => client.accelStatus());',
    '  set({ engineTier: tier });',
    '}',
  ].join('\n'));

  w(MOBILE_PROVIDER, [
    '// 移动端状态面（合成夹具）',
    'class EncephalonState {',
    '  final EngineTier engineTier;',
    '}',
    'Future<void> refreshStatus() async {',
    '  final tier = await probeEngineTier(() => _client.accelStatus());',
    '  state = state.copyWith(engineTier: tier);',
    '}',
  ].join('\n'));

  w('shadow-desktop/src/lib/prefrontalClient.ts', [
    '// **服务可达性**探测（面通不通）—— ⚠️ **不是**「模型已就绪」。',
    '// ⚠️ /health 答 healthy **不代表权重已加载**（2026-12-13 实测）',
    '// ⇒ ⇒ 「面通」≠「模型可服务」⇒ ⇒ 这一发只许说「有人应答」。',
    'export async function healthCheck() { return this.request(\'/health\'); }',
  ].join('\n'));

  w('shadow-desktop/src/lib/discoveryClient.ts', [
    '// 探测某个对端**通不通**（可达性）—— ⚠️ **不是**「模型已就绪」。',
    '// ⚠️ /health 答 healthy **不代表权重已加载** ⇒ ⇒ 「面通」≠「模型可服务」。',
    'export async function testConnection(h, p) { return fetch(\'http://\' + h + \':\' + p + \'/health\'); }',
  ].join('\n'));

  w('shadow-mobile/lib/providers/service_provider.dart', [
    '/// ⚠️ **这一格是「面通不通」（服务可达性）—— 不是「模型已就绪」**',
    '/// · /health 答 healthy **不代表权重已加载** ⇒ ⇒ 「面通」≠「模型可服务」；',
    '/// 以前这一行标的是 /health，而探针打的是 /.well-known/agent.json。',
    'const String probePath = \'/.well-known/agent.json\';',
  ].join('\n'));

  w('shadow-mobile/integration_test/encephalon_test_endpoint.dart', [
    '/// ⚠️ **探活探的是 /health** —— 独立端脑 server 的健康面挂在根。',
    '/// ⚠️ **探两条路由，先 /healthz 再回落 /health**',
    'Future<bool> probe() async { for (final p in [\'/healthz\', \'/health\']) {} return true; }',
  ].join('\n'));

  w(ENDPOINT_MAP, [
    'shadow-desktop/src/lib/encephalonClient.ts GET /v1/accel/status missing none - -',
    'shadow-mobile/lib/services/encephalon/encephalon_client.dart GET /v1/accel/status missing none - -',
  ].join('\n') + '\n');

  w(DOC, [
    '# 引擎自报生效档',
    '',
    '⚠️ **「/health」不是就绪闸** —— 答 healthy 时权重还没加载。',
    '',
    '三态：effective／notReported／unknown（**问不到** ⇒ 不许说「起不来」）。',
    '',
    '⚠️ 那一栏是**按槽**的（默认 llm）⇒ ⇒ 不是全局就绪闸。',
  ].join('\n'));

  return root;
}

/**
 * **自检** —— 用合成夹具证明「这道闸有牙」。
 *
 *   1. 全对 ⇒ 退出码 0；
 *   2. 三态塌成两态 ⇒ 退出码 1；
 *   3. 把 /health 说成就绪 ⇒ 退出码 1；
 *   4. 生效档被当阻塞门 ⇒ 退出码 1；
 *   5. 端点表漏登记 ⇒ 退出码 1；
 *   6. 输入不在位 ⇒ 退出码 2（判不了）。
 */
function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-engine-tier-'));
  const cases = [];
  try {
    cases.push({ name: '全对 ⇒ 退出码 0', root: makeFixture(join(dir, 'ok')), want: 0 });

    const twoState = makeFixture(join(dir, 'two-state'));
    const dp = join(twoState, DESKTOP_PROBE);
    writeFileSync(dp, readFileSync(dp, 'utf8').replace('notReported', 'effective'), 'utf8');
    cases.push({ name: '三态塌成两态 ⇒ 退出码 1', root: twoState, want: 1 });

    const readyClaim = makeFixture(join(dir, 'ready-claim'));
    appendFileSync(join(readyClaim, 'shadow-desktop/src/lib/prefrontalClient.ts'),
      '\n// /health 答 healthy 就说明模型已就绪，可以服务了。\n', 'utf8');
    cases.push({ name: '把 /health 说成就绪 ⇒ 退出码 1', root: readyClaim, want: 1 });

    const blocking = makeFixture(join(dir, 'blocking'));
    appendFileSync(join(blocking, DESKTOP_STORE),
      '\nwhile (!state.engineTier) { await sleep(10); }\n', 'utf8');
    cases.push({ name: '生效档被当阻塞门 ⇒ 退出码 1', root: blocking, want: 1 });

    const noMap = makeFixture(join(dir, 'no-map'));
    writeFileSync(join(noMap, ENDPOINT_MAP), '# 空表\n', 'utf8');
    cases.push({ name: '端点表漏登记 ⇒ 退出码 1', root: noMap, want: 1 });

    cases.push({ name: '输入不在位 ⇒ 退出码 2（判不了）', root: join(dir, 'nope'), want: 2 });

    let broken = 0;
    for (const c of cases) {
      const res = spawnSync(process.execPath, [SELF, '--root=' + c.root], { encoding: 'utf8' });
      const out = (res.stdout || '') + (res.stderr || '');
      const ok = res.status === c.want;
      if (!ok) broken += 1;
      console.log((ok ? '  [PASS] ' : '  [FAIL] ') + c.name + '（拿到 ' + res.status + '）');
      if (!ok) console.log(out.slice(0, 2500));
    }
    if (broken > 0) {
      console.error('❌ 自检失败：' + broken + ' 条');
      process.exit(1);
    }
    console.log('✅ 自检通过（' + cases.length + '/' + cases.length + ' 例）');
    process.exit(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
