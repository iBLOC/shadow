#!/usr/bin/env node
/**
 * **发布前覆盖闸** —— 「每个功能都有端到端自动化覆盖」这件事**可判定**。
 * ===========================================================================
 *
 * ## 它守什么
 *
 * 用户口径（2026-12-11 逐字）：「我希望 shadow 项目的每一个功能都可以被
 * 端到端的自动化测试覆盖，保证每次版本发布前的功能都是正常的」
 * ⇒ ⇒ 落地口径：**发布前跑一遍就能判定功能是否正常；缺测判红。**
 *
 * 「有测试」≠「覆盖」—— 这是本闸存在的唯一理由：
 *   · 一个功能面零引用 ⇒ 它没有覆盖；
 *   · 一个功能面只测内部（源码文本断言／替身／只断言标题）⇒ 它**有但不对**；
 *   · 一个功能面只被真机手段承重 ⇒ 它是**需真机**，不许混进普通 CI 当绿。
 *   ⇒ ⇒ 四档：**已覆盖／有但不对／空／需真机** ⇒ ⇒ 每档指名道姓到文件。
 *
 * ## 两条红线（**判红**）
 *
 *   **R1 · 缺测判红** —— **普通 CI 档**里「有但不对 ＋ 空」**就是缺口**
 *     ⇒ ⇒ 缺口数**不等于 0** ⇒ ⇒ **判红**（退出码 1）。
 *     ⇒ 这就是用户那句「缺测判红」的落点 ⇒ ⇒ **不许放宽**。
 *
 *   **R2 · 矩阵自己坏了** —— 判据层判出的违规（证据文件不存在／状态拼错／
 *     id 重复／「有但不对」却没写差在哪）⇒ ⇒ **判红**。
 *
 * ## **真机档单列，不许混进普通 CI 当绿**
 *
 * · 普通 CI 档：means 里**不含** device/packaged 的条目。
 * · 真机档：means 里含 device/packaged 的条目 ⇒ ⇒ **单列分母**。
 *   ⇒ ⇒ 真机档**自己也有缺口**（空／有但不对）⇒ ⇒ 同样打印出来
 *   ⇒ ⇒ 但**不并进**普通 CI 的缺口分母（那是两件事）。
 *
 * 本闸判的是「发布前那道闸能不能判」⇒ ⇒ **不判**「功能正不正常」
 * ⇒ ⇒ 那是测试跑出来的读数。本闸只保证：**那道闸有分母、缺口看得见**。
 *
 * ## 用法
 *
 *   node scripts/check-release-coverage.mjs              # 主判定
 *   node scripts/check-release-coverage.mjs --self-test  # 判据自检（证明尺子会红）
 *   node scripts/check-release-coverage.mjs --json       # 机器可读
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（判不了 ≠ 没问题）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  judgeReleaseCoverage,
  isDeviceTier,
} from './lib/release-coverage.mjs';
import {
  judgeDocProjection,
  labelToStatus,
  parseDocTable,
  STATUS_LABELS,
} from './lib/release-coverage-doc.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const MATRIX_PATH = path.join(REPO_ROOT, 'fixtures', 'release', 'coverage-matrix.json');
const DOC_PATH = path.join(
  REPO_ROOT, 'docs', 'superpowers', 'architecture',
  '2026-12-11-release-e2e-coverage-matrix.md',
);

function parseArgs(argv) {
  const opts = { selfTest: false, json: false };
  for (const arg of argv) {
    if (arg === '--self-test') opts.selfTest = true;
    else if (arg === '--json') opts.json = true;
    else {
      console.error('未知参数：' + arg);
      process.exit(2);
    }
  }
  return opts;
}

/**
 * 判据自检 —— **真的会红**。
 *
 * 孪生必须成对（本仓纪律）：只钉「抓得到」⇒ ⇒ 尺子可能因为「什么都抓」
 * 而恒红 ⇒ ⇒ 判据就没有分辨力 ⇒ ⇒ 每条规则都要有「该抓的抓得到」
 * ＋「不该抓的不抓」两枚。
 */
function selfTest() {
  const cases = [];
  const add = (name, run) => cases.push({ name, run });

  const matrixOf = (features) => ({ features });
  const allExist = () => true;
  const noneExist = () => false;

  // ── R1 · 已覆盖必须有证据 ─────────────────────────────────────────
  add('R1：标「已覆盖」却零证据 ⇒ ⇒ 必须抓到', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['unit'], evidence: [] },
    ]), { exists: allExist });
    return r.violations.some((v) => v.rule === 'R1-covered-without-evidence');
  });
  add('R1 孪生：标「已覆盖」且有证据 ⇒ ⇒ 不许抓', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['unit'], evidence: ['a.ts'] },
    ]), { exists: allExist });
    return !r.violations.some((v) => v.rule === 'R1-covered-without-evidence');
  });

  // ── R2 · 证据文件必须在盘上 ───────────────────────────────────────
  add('R2：证据文件不在盘上 ⇒ ⇒ 必须抓到', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['unit'], evidence: ['gone.ts'] },
    ]), { exists: noneExist });
    return r.violations.some((v) => v.rule === 'R2-evidence-missing');
  });
  add('R2 孪生：证据文件在盘上 ⇒ ⇒ 不许抓', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['unit'], evidence: ['there.ts'] },
    ]), { exists: allExist });
    return !r.violations.some((v) => v.rule === 'R2-evidence-missing');
  });

  // ── R3 · 真机档不许混进普通 CI ───────────────────────────────────
  add('R3：标「已覆盖」却只有真机手段承重 ⇒ ⇒ 必须抓到', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['device'], evidence: ['a.ts'] },
    ]), { exists: allExist });
    return r.violations.some((v) => v.rule === 'R3-device-tier-mismatch');
  });
  add('R3 孪生：标「已覆盖」且有非真机手段 ⇒ ⇒ 不许抓', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['unit', 'device'], evidence: ['a.ts'] },
    ]), { exists: allExist });
    return !r.violations.some((v) => v.rule === 'R3-device-tier-mismatch');
  });
  add('R3 孪生：标「需真机」且有 device 手段 ⇒ ⇒ 不许抓', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'device', means: ['device'], evidence: [] },
    ]), { exists: allExist });
    return !r.violations.some((v) => v.rule === 'R3-device-tier-mismatch');
  });

  // ── R4 · 「有但不对」必须说清差在哪 ──────────────────────────────
  add('R4：标「有但不对」却 gap 空 ⇒ ⇒ 必须抓到', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'wrong', means: ['unit'], evidence: ['a.ts'], gap: '' },
    ]), { exists: allExist });
    return r.violations.some((v) => v.rule === 'R4-wrong-without-gap');
  });
  add('R4 孪生：标「有但不对」且 gap 非空 ⇒ ⇒ 不许抓', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'wrong', means: ['unit'], evidence: ['a.ts'], gap: '只测内部' },
    ]), { exists: allExist });
    return !r.violations.some((v) => v.rule === 'R4-wrong-without-gap');
  });
  add('R4 孪生：标「空」却 gap 空 ⇒ ⇒ 必须抓到（缺口不许无名）', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'empty', means: [], evidence: [] },
    ]), { exists: allExist });
    return r.violations.some((v) => v.rule === 'R4-empty-without-gap');
  });

  // ── 形状 · 状态拼错／id 重复 ─────────────────────────────────────
  add('形状：状态不在四档内 ⇒ ⇒ 必须抓到', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'coveredd', means: ['unit'], evidence: ['a.ts'] },
    ]), { exists: allExist });
    return r.violations.some((v) => v.rule === 'R0-shape');
  });
  add('形状：id 重复 ⇒ ⇒ 必须抓到', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'x', status: 'covered', means: ['unit'], evidence: ['a.ts'] },
      { id: 'x', status: 'covered', means: ['unit'], evidence: ['a.ts'] },
    ]), { exists: allExist });
    return r.violations.some((v) => v.message.includes('重复'));
  });

  // ── 分母 · 真机档单列 ───────────────────────────────────────────
  add('分母：真机条目不进普通 CI 那一档 ⇒ ⇒ 必须成立', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'a', status: 'covered', means: ['unit'], evidence: ['a.ts'] },
      { id: 'b', status: 'device', means: ['device'], evidence: [] },
    ]), { exists: allExist });
    return r.ci.total === 1 && r.device.total === 1;
  });
  add('分母：缺口 ＝ 有但不对 ＋ 空（只在普通 CI 档里数）', () => {
    const r = judgeReleaseCoverage(matrixOf([
      { id: 'a', status: 'wrong', means: ['unit'], evidence: [], gap: 'g' },
      { id: 'b', status: 'empty', means: [], evidence: [], gap: 'g' },
      { id: 'c', status: 'device', means: ['device'], evidence: [], gap: 'g' },
    ]), { exists: allExist });
    return r.ci.gaps === 2 && r.device.total === 1;
  });

  // ── R5 · 文档是矩阵的投影（漂移即判红）────────────────────────────
  const docRow = (feature, end, statusLabel, evidence) =>
    '| ' + feature + ' | ' + end + ' | `a.ts` | 单元测试 | ' + statusLabel +
    ' | ' + evidence + ' | — |';
  const docOf = (rows) => [
    '| 功能 | 端 | 实现文件 | 覆盖手段 | 状态 | 证据 | 缺口 |',
    '|---|---|---|---|---|---|---|',
  ].concat(rows).join('\n');
  const matOne = { id: 'x', feature: '甲功能', end: 'desktop', status: 'covered',
    means: ['unit'], evidence: ['a.ts'] };
  add('R5：文档状态与矩阵漂移 ⇒ ⇒ 必须抓到', () => {
    const doc = docOf([docRow('甲功能', 'desktop', '**空**', '`a.ts`')]);
    const r = judgeDocProjection({ features: [matOne] }, doc);
    return r.violations.some((v) => v.rule === 'R5-doc-drift' && /状态漂移/.test(v.message));
  });
  add('R5 孪生：文档与矩阵一致 ⇒ ⇒ 不许抓', () => {
    const doc = docOf([docRow('甲功能', 'desktop', '**已覆盖**', '`a.ts`')]);
    const r = judgeDocProjection({ features: [matOne] }, doc);
    return !r.violations.some((v) => v.rule === 'R5-doc-drift');
  });
  add('R5：矩阵里有、文档总表里没有 ⇒ ⇒ 必须抓到', () => {
    const doc = docOf([]);
    const r = judgeDocProjection({ features: [matOne] }, doc);
    return r.violations.some((v) => v.rule === 'R5-doc-drift' && /文档总表里\*\*没有\*\*/.test(v.message));
  });
  add('R5：文档里的档位名拼错 ⇒ ⇒ 必须抓到（不认识的档位不许放过）', () => {
    const doc = docOf([docRow('甲功能', 'desktop', '**已覆蓋**', '`a.ts`')]);
    const r = judgeDocProjection({ features: [matOne] }, doc);
    return r.violations.some((v) => v.rule === 'R5-doc-drift' && /不在四档内/.test(v.message));
  });
  add('R5：矩阵列了证据、文档没提 ⇒ ⇒ 必须抓到（文档不许弱于真相表）', () => {
    const doc = docOf([docRow('甲功能', 'desktop', '**已覆盖**', '`b.ts`')]);
    const r = judgeDocProjection({ features: [matOne] }, doc);
    return r.violations.some((v) => v.rule === 'R5-doc-drift' && /文档弱于真相表/.test(v.message));
  });
  add('R5 孪生：中文档位映射双向一致', () => {
    return labelToStatus('**已覆盖**') === 'covered' &&
           labelToStatus('**有但不对**') === 'wrong' &&
           labelToStatus('**空**') === 'empty' &&
           labelToStatus('**需真机**') === 'device' &&
           labelToStatus('**已覆蓋**') === null;
  });
  // ── isDeviceTier · 真机档判定只认 device／packaged ──────────────
  add('真机档判定：means 含 device ⇒ ⇒ 是真机档', () => isDeviceTier(['device']) === true);
  add('真机档判定：means 含 packaged ⇒ ⇒ 是真机档', () => isDeviceTier(['packaged']) === true);
  add('真机档判定：means 只有 unit／e2e_ui ⇒ ⇒ 不是真机档',
    () => isDeviceTier(['unit', 'e2e_ui', 'wdio', 'gate']) === false);

  let passed = 0;
  const failures = [];
  for (const c of cases) {
    let ok = false;
    try { ok = c.run() === true; } catch (err) { ok = false; }
    if (ok) passed += 1;
    else failures.push(c.name);
  }
  console.log('判据自检：' + passed + '/' + cases.length + ' 绿');
  if (failures.length > 0) {
    console.error('❌ 自检红（' + failures.length + ' 条）：');
    for (const f of failures) console.error('   · ' + f);
    process.exit(1);
  }
  process.exit(0);
}

const opts = parseArgs(process.argv.slice(2));

if (opts.selfTest) {
  selfTest();
}

// ── 主判定 ──────────────────────────────────────────────────────────
if (!fs.existsSync(MATRIX_PATH)) {
  console.error('❌ 覆盖矩阵文件不在：' + MATRIX_PATH);
  console.error('   ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2（不许假装绿）');
  process.exit(2);
}

let matrix;
try {
  matrix = JSON.parse(fs.readFileSync(MATRIX_PATH, 'utf8'));
} catch (err) {
  console.error('❌ 覆盖矩阵读不出来／JSON 坏了：' + err.message);
  console.error('   ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2（不许假装绿）');
  process.exit(2);
}

const result = judgeReleaseCoverage(matrix);

// ── R5 · 文档是矩阵的投影（漂移即判红）──────────────────────────────
let docViolations = [];
if (!fs.existsSync(DOC_PATH)) {
  console.error('❌ 覆盖矩阵文档不在：' + DOC_PATH);
  console.error('   ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2（不许假装绿）');
  process.exit(2);
}
let docText = '';
try {
  docText = fs.readFileSync(DOC_PATH, 'utf8');
} catch (err) {
  console.error('❌ 覆盖矩阵文档读不出来：' + err.message);
  console.error('   ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2（不许假装绿）');
  process.exit(2);
}
{
  const docJudged = judgeDocProjection(matrix, docText);
  docViolations = docJudged.violations;
  if (docViolations.length > 0) {
    console.error('❌ 覆盖矩阵文档与矩阵漂移（' + docViolations.length + ' 条）：');
    for (const v of docViolations) {
      console.error('   · [' + v.rule + '] ' + v.id + ' ⇒ ⇒ ' + v.message);
    }
    console.error('');
    console.error('⇒ ⇒ **文档不是矩阵的投影 ⇒ ⇒ 真相表漂了 ⇒ ⇒ 判红**');
    process.exit(1);
  }
  console.log('   · 文档投影对账：' + docJudged.checked + ' 格逐条一致（矩阵 ↔ 文档）');
}

// ── R2 · 矩阵自己坏了（判据层违规）⇒ ⇒ 红 ──────────────────────────
if (result.violations.length > 0) {
  console.error('❌ 覆盖矩阵自己坏了（' + result.violations.length + ' 条）：');
  for (const v of result.violations) {
    console.error('   · [' + v.rule + '] ' + v.id + ' ⇒ ⇒ ' + v.message);
  }
  console.error('');
  console.error('⇒ ⇒ **矩阵坏了 ⇒ ⇒ 发布前那道闸的判据不可信 ⇒ ⇒ 判红**');
  process.exit(1);
}

// ── 分母读数（两层，各自带分母）────────────────────────────────────
console.log('⇒ ⇒ 覆盖矩阵：' + matrix.features.length + ' 条功能面');
console.log('   · 普通 CI 档：' + result.ci.total + ' 条 ｜ 已覆盖 ' + result.ci.covered +
            ' ｜ 有但不对 ' + result.ci.wrong + ' ｜ 空 ' + result.ci.empty +
            ' ⇒ ⇒ **缺口 ' + result.ci.gaps + '**');
console.log('   · 真机档（单列，不并进普通 CI）：' + result.device.total + ' 条 ｜ 已覆盖 ' +
            result.device.covered + ' ｜ 有但不对 ' + result.device.wrong +
            ' ｜ 空 ' + result.device.empty);

if (opts.json) {
  console.log(JSON.stringify({
    ok: result.ci.gaps === 0,
    ci: result.ci,
    device: result.device,
    violations: result.violations,
  }, null, 2));
}

// ── R1 · 缺测判红（用户口径）────────────────────────────────────────
if (result.ci.gaps > 0) {
  console.error('');
  console.error('❌ **缺测判红**：普通 CI 档还有 ' + result.ci.gaps + ' 条不是「已覆盖」');
  const gaps = matrix.features.filter(
    (f) => !isDeviceTier(f.means) && f.status !== 'covered',
  );
  for (const g of gaps) {
    console.error('   · [' + g.status + '] ' + g.id + '（' + g.feature + '）');
    if (g.gap) console.error('     缺口：' + g.gap);
  }
  console.error('');
  console.error('⇒ ⇒ 用户口径：「发布前必须能判定功能正常 ⇒ ⇒ **缺测判红**」');
  console.error('   ⇒ ⇒ 真机档单列（' + result.device.total + ' 条）⇒ ⇒ 不并进这一档的分母');
  console.error('   ⇒ ⇒ **判据不许放宽** —— 要么补上覆盖，要么登记成「有但不对／空」并写清差在哪');
  process.exit(1);
}

console.log('⇒ ⇒ ✅ 绿：普通 CI 档 ' + result.ci.total + ' 条全部「已覆盖」（缺口 0）');
console.log('   ⇒ ⇒ 真机档 ' + result.device.total + ' 条单列（那一档**要真机／打包产物**才判得了）');
process.exit(0);
