#!/usr/bin/env node
/**
 * 「C:\t 四份草稿」× shadow 全部 ref 的**逐行**落仓比对器
 * ============================================================================
 *
 * ## 它守什么
 *
 * 审计曾把四份草稿拆成 92 条去重候选行，只报「3 行 refsHit=0」⇒ ⇒ 本刀实测
 * 119 条去重候选行、**69** 条逐字未命中 ⇒ ⇒ 审计漏了 66 条，且那 3 行里有 2 行
 * 其实是「已落仓」（同义不同形）⇒ ⇒ **逐字命中 ≠ 同一件事**。
 *
 * ## ⚠️ 两处刻意的设计（都来自踩过的坑）
 *
 * ❶ **每条候选行独立复验** —— 不靠批量归因。
 *    第一版按批（每批 20 条）跑 `git grep`，其中一批以退出码 1（无命中）返回
 *    ⇒ ⇒ 脚本把那一批**整批丢掉** ⇒ ⇒ 报告说某行「未命中」，而单独拿它去 grep
 *    **命中 39 处** ⇒ ⇒ **尺子失明**。⇒ ⇒ 批量只用来加速「找」，**判定**必须逐条。
 *
 * ❷ **「逐字相同」与「同一件事」分开报** —— 前者是机器判的，后者要人判。
 *    ⇒ ⇒ 报出 `UNHIT` **不等于**「未落仓」⇒ ⇒ 语义归属留给台账条目里的判读。
 *
 * ## 用法
 *
 *   node scripts/audit-c-t-drafts-vs-ledger.mjs
 *   node scripts/audit-c-t-drafts-vs-ledger.mjs --refs=HEAD,master
 *
 * ## ⚠️ 范围
 *
 * 只读：它**不写**任何仓内文件，也不碰 `C:\t`（草稿只被读取）。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/** ⚠️ 草稿目录＝**只读**面（本刀不删、不改、不写）。 */
const DRAFTS = [
  'C:/t/arch-9-10.md',
  'C:/t/doc-addendum.md',
  'C:/t/doc-addendum2.md',
  'C:/t/ledger_draft_39FC.md',
];

const git = (args) =>
  execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 512 });

/** ref 列表 —— 默认**全部** ref（审计的原口径）。 */
function refList(argv) {
  const arg = argv.find((a) => a.startsWith('--refs='));
  if (arg) return arg.slice('--refs='.split).join('').split(',').map((s) => s.trim()).filter(Boolean);
  return git(['for-each-ref', '--format=%(refname)']).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** 草稿的**全部非空行**（去重）⇒ ⇒ 每条都带**行号级**出处。 */
function candidates() {
  const map = new Map();
  for (const f of DRAFTS) {
    if (!existsSync(f)) continue;
    const lines = readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((ln, i) => {
      const t = ln.trim();
      if (!t) return;
      if (!map.has(t)) map.set(t, []);
      map.get(t).push({ file: f.split('/').pop(), line: i + 1 });
    });
  }
  return map;
}

/**
 * 单条候选行的命中面 —— **独立复验**（这是 ❶ 的治法）。
 * @returns {{count:number, where:Array<{ref:string,file:string,line:number}>}}
 */
function hitsOf(text, refs) {
  let out = '';
  try {
    out = git(['grep', '-F', '-n', '-e', text, ...refs, '--']);
  } catch (e) {
    // 退出码 1 ＝ **无命中**（不是错误）⇒ ⇒ 记 0 命中。
    out = (e.stdout || '').toString();
  }
  const where = [];
  for (const raw of out.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = raw.match(/^([^:]+):([^:]+):(\d+):([\s\S]*)$/);
    if (!m) continue;
    where.push({ ref: m[1], file: m[2], line: Number(m[3]) });
  }
  return { count: where.length, where };
}

function main() {
  const argv = process.argv.slice(2);
  const refs = refList(argv);
  const cands = candidates();
  const entries = [...cands.entries()];

  const rows = [];
  for (const [text, srcs] of entries) {
    const h = hitsOf(text, refs);
    rows.push({ text, srcs, hits: h.count, where: h.where });
  }

  const hitRows = rows.filter((r) => r.hits > 0);
  const missRows = rows.filter((r) => r.hits === 0);

  const L = [];
  L.push('C:\\t 四份草稿 × shadow 全部 ref —— 逐行落仓比对');
  L.push('refs=' + refs.length + ' ｜ 去重候选行=' + entries.length +
         ' ｜ 逐字命中=' + hitRows.length + ' ｜ 逐字未命中=' + missRows.length);
  L.push('⚠️ 「逐字未命中」**不等于**「未落仓」⇒ ⇒ 同义不同形（时间窗／全角空格／措辞）需人工判读。');
  L.push('');
  L.push('=== 逐字命中 ===');
  for (const r of hitRows) {
    L.push('HIT ' + r.srcs.map((s) => s.file + ':' + s.line).join(',') + '  (' + r.hits + ' 处)');
    for (const w of r.where.slice(0, 3)) L.push('      ' + w.ref + ' | ' + w.file + ':' + w.line);
    if (r.where.length > 3) L.push('      …… 另有 ' + (r.where.length - 3) + ' 处');
  }
  L.push('');
  L.push('=== 逐字未命中（待语义判读）===');
  for (const r of missRows) {
    L.push('UNHIT ' + r.srcs.map((s) => s.file + ':' + s.line).join(',') + ' :: ' + r.text);
  }

  const out = join(REPO, '.scratch', 'c-t-drafts-vs-ledger.txt');
  try { mkdirSync(dirname(out), { recursive: true }); } catch {}
  writeFileSync(out, L.join('\n'), 'utf8');
  console.log(L.slice(0, 3).join('\n'));
  console.log('明细：' + out);
}

main();
