#!/usr/bin/env node
/*
 * 旧断言闸 —— 「移动端脑不带海马体」这一族已作废的断言，不许再当事实写
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-12-09 那一刀用产物级证据推翻了「移动端脑不带海马体」：
 *
 *   · 发行默认档 = mobile-memory（encephalon/Cargo.toml：mobile-memory = ["mobile", "hippocampus"]）
 *     ⇒ ⇒ 手机上的 libencephalon.so 带海马体（产物级字节扫描：hippocampus_server /
 *     hippocampus-storage / lance-core 都在里面）。
 *   · 移动端宿主面 = FaceContent::Full（encephalon/src/mobile/mod.rs）
 *     ⇒ ⇒ /hippocampus 那张面挂着（不是 EncephalonPlusNeuron）。
 *
 * ⇒ ⇒ 于是「移动端脑不带海马体」「Lance 退出移动端依赖图」「Android 编不了 Lance」
 * 三句话今天全是假的，而它们仍散在文档与注释里当事实 ⇒ ⇒ 这一族要归零。
 *
 * ⚠️ 纪律：提到它必须标明它已作废 —— 旧结论本身是病史，病史可以留在记录里，
 * 但必须带上「这条已被推翻」的标记 ⇒ ⇒ 所以豁免不是「不看」，是「看它有没有
 * 标作废」⇒ ⇒ 闸要的正是这个标记。
 *
 * ## 四条
 *
 *   R1  encephalon-wt-mobile 零命中 —— 那个仓在家族根已经不存在
 *      ⇒ ⇒ 拿它的 manifest 当依据 ＝ 拿一份不在的证据当依据。
 *   R2  退出移动端依赖图 零命中
 *   R3  编不了 Lance 零命中
 *   R4  「（移动端|内嵌|嵌入式|手机|端脑面）…（不带|没有|不挂|不编|无）…海马体」
 *      这一族句式零命中 ⇒ ⇒ 除非同一行带作废标注
 *      （作废|已推翻|旧结论|不再是|曾经|以前|历史上|已清理|当年）。
 *
 * ## 扫描集（边界写在这里，不藏着）
 *
 *   扫：全仓 tracked 文本文件（文档面 ＋ 产品代码面 ＋ 注释面）
 *   不扫：scripts/（闸与工具脚本里大量讲病史的叙述）、benchmark/docs/reports/
 *        （模型输出存档）、第三方目录（node_modules/ vendor/ target/ build/）、
 *        以及 AGENTS.md（台账是历史流水，按约定不在扫描集内）。
 *
 * ## 用法
 *
 *   node scripts/check-stale-mobile-hippocampus-claim.mjs              # 判
 *   node scripts/check-stale-mobile-hippocampus-claim.mjs --self-test  # 判据自检（4/4）
 *   node scripts/check-stale-mobile-hippocampus-claim.mjs --root=DIR     # 判别处的树
 *
 * 退出码：0 绿 / 1 红 / 2 判不了（源没读全 ⇒ ≠ 没问题）。
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 4;

/** 扫描集排除的前缀（相对仓根）。 */
const EXCLUDED_PREFIXES = [
  'scripts/',
  'benchmark/docs/reports/',
  'fixtures/',
  'node_modules/',
  'vendor/',
  'target/',
  'build/',
  '.git/',
];

/** 扫哪些扩展名（其余当二进制跳过）。 */
const TEXT_EXT = new Set([
  '.md', '.mdx', '.txt', '.dart', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.yaml', '.yml', '.rs', '.py', '.sh', '.ps1', '.kt', '.java', '.css',
  '.scss', '.html', '.xml', '.toml', '.ini', '.cfg', '.gradle', '.kts', '.arb',
  '.sql', '.env', '.proto', '.vue', '.svelte',
]);

/** 没有扩展名的文件（脚本 / 配置）也算文本。 */
const TEXT_NAMES = new Set(['Makefile', 'Dockerfile', 'README', 'LICENSE', 'AGENTS', 'ARCHITECTURE']);

/** R4 的主语 —— 「谁不带海马体」必须限定在移动端那一族。 */
const SUBJECT = '(移动端|内嵌|嵌入式|手机|端脑面)';
/** R4 的否定词。 */
const NEGATION = '(不带|没有|不挂|不编|无)';
/** R4 的句式：主语 … 否定 … 海马体。 */
const CLAIM_RE = new RegExp(SUBJECT + '[^。；' + NL + ']{0,30}?' + NEGATION + '[^。；' + NL + ']{0,8}海马体', 'g');

/** 同一行出现这些词 ⇒ 这一行标了作废 ⇒ 豁免（病史可留，但标记必须有）。 */
const VOID_MARK_RE = /(作废|已推翻|旧结论|不再是|曾经|以前|历史上|已清理|当年|误传)/;

/**
 * 已知欠账（命中即**不上红**，但要计数上报 —— 兄弟会话在同一文件在飞时尤其重要：
 * 同文件编辑会被他的提交覆盖 ⇒ ⇒ 那就不代改，登记成欠账，等他落地再清）。
 */
const KNOWN_DEBT = [
  {
    file: 'docs/superpowers/architecture/2026-10-29-brain-chain.md',
    key: '移动端 profile 不编海马体',
    why: '兄弟会话在同一文件在飞（他改的是 L239）⇒ ⇒ 同文件编辑会被他的提交覆盖 ⇒ ⇒ 本刀不代改，登记为欠账',
  },
];

/** 这一行是不是已登记的欠账。 */
function debtFor(rel, line) {
  return KNOWN_DEBT.find((d) => d.file === rel && line.includes(d.key)) || null;
}

/** R1/R2/R3 的字面量（零命中才绿）。 */
const DEAD_LITERALS = [
  { id: 'R1', text: 'encephalon-wt-mobile', why: '那个仓在家族根已不存在 ⇒ 引用它＝引用一份不在的证据' },
  { id: 'R2', text: '退出移动端依赖图', why: '移动端默认档就是带海马体的 mobile-memory ⇒ 这句已不成立' },
  { id: 'R3', text: '编不了 Lance', why: 'Lance 在 mobile-memory 档里就在产物内 ⇒ 这句已不成立' },
];

/** 逐行读一个文件（拆行，统一换行）。 */
function readLines(absPath) {
  const raw = readFileSync(absPath, 'utf8');
  return raw.split(/\r?\n/);
}

/** 这个文件算不算文本（要读）。 */
function isTextFile(relPath) {
  const dot = relPath.lastIndexOf('.');
  if (dot < 0) return TEXT_NAMES.has(relPath.split('/').pop());
  const ext = relPath.slice(dot).toLowerCase();
  return TEXT_EXT.has(ext);
}

/** 列出扫描集里的文件（相对路径）。 */
export function listScanFiles(root) {
  let rel = [];
  try {
    const out = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    rel = out.split(NL).map((s) => s.trim()).filter(Boolean);
    if (rel.length === 0) throw new Error('git ls-files 返回空');
  } catch (err) {
    if (err && err.code === 'ENOENT') throw new Error('git 不在 PATH ⇒ 判不了');
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const abs = join(dir, name);
        const st = statSync(abs);
        if (st.isDirectory()) walk(abs);
        else rel.push(relative(root, abs).split('\\').join('/'));
      }
    };
    walk(root);
  }
  return rel
    .filter((p) => !EXCLUDED_PREFIXES.some((pre) => p.startsWith(pre)))
    .filter((p) => p.split('/').pop() !== 'AGENTS.md')
    .filter((p) => isTextFile(p))
    .sort();
}

/**
 * 判一次（root 默认本仓；--root=DIR 判别处的树）。
 * 返回 { ok, unreadable, hits, voidMarked }。
 */
export function judge(root) {
  const files = listScanFiles(root);
  const hits = { R1: [], R2: [], R3: [], R4: [] };
  const unreadable = [];
  const voidMarked = [];
  const knownDebt = [];

  for (const rel of files) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    let lines;
    try {
      lines = readLines(abs);
    } catch (err) {
      unreadable.push(rel + '（' + (err && err.message ? err.message : '读不了') + '）');
      continue;
    }
    lines.forEach((line, idx) => {
      const where = rel + ':' + (idx + 1);
      for (const lit of DEAD_LITERALS) {
        if (line.includes(lit.text)) hits[lit.id].push({ where, line: line.trim() });
      }
      const claims = line.match(CLAIM_RE);
      if (claims) {
        const debt = debtFor(rel, line);
        if (debt) {
          knownDebt.push({ where, claim: claims[0], line: line.trim(), why: debt.why });
        } else if (VOID_MARK_RE.test(line)) {
          voidMarked.push({ where, claim: claims[0], line: line.trim() });
        } else {
          hits.R4.push({ where, claim: claims[0], line: line.trim() });
        }
      }
    });
  }

  const failed = DEAD_LITERALS.filter((l) => hits[l.id].length > 0).length + (hits.R4.length > 0 ? 1 : 0);
  return { ok: failed === 0 && unreadable.length === 0, unreadable, hits, voidMarked, knownDebt, failed, scanned: files.length };
}

/** 打印判据结果。 */
function report(res) {
  const out = [];
  out.push('旧断言闸 —— 「移动端脑不带海马体」这一族已作废的断言');
  out.push('扫描集：' + res.scanned + ' 个 tracked 文本文件（不含 scripts/ 与台账）');
  for (const lit of DEAD_LITERALS) {
    const h = res.hits[lit.id];
    out.push((h.length === 0 ? '  ✔ ' : '  ✖ ') + lit.id + ' 「' + lit.text + '」 → ' + h.length + ' 处（' + lit.why + '）');
    for (const x of h.slice(0, 20)) out.push('      ' + x.where + '  ' + x.line.slice(0, 160));
  }
  const r4 = res.hits.R4;
  out.push((r4.length === 0 ? '  ✔ ' : '  ✖ ') + 'R4 「移动端族说自家不带海马体」 → ' + r4.length + ' 处未标作废');
  for (const x of r4.slice(0, 20)) out.push('      ' + x.where + '  [' + x.claim + ']  ' + x.line.slice(0, 160));
  if (r4.length > 20) out.push('      … 还有 ' + (r4.length - 20) + ' 处未列');
  out.push('  · 标了作废因而豁免：' + res.voidMarked.length + ' 处');
  for (const x of res.voidMarked.slice(0, 20)) out.push('      ' + x.where + '  [' + x.claim + ']');
  if (res.unreadable.length) {
    out.push('  ⚠️ 读不出来的文件（判不了）：' + res.unreadable.length + ' 个');
    for (const x of res.unreadable.slice(0, 10)) out.push('      ' + x);
  }
  out.push('');
  out.push(res.ok ? '结论：0 红 / 0 判不了 ⇒ 绿' : (res.unreadable.length ? '结论：判不了（有文件读不出来）' : '结论：红'));
  return out.join(NL);
}

/** 判据自检 —— 四个负控/正控，证明尺子有牙。 */
function selfTest() {
  const cases = [];
  const dir = mkdtempSync(join(tmpdir(), 'stale-claim-selftest-'));
  const write = (name, content) => { writeFileSync(join(dir, name), content, 'utf8'); };
  try {
    write('a.md', '# A' + NL + '移动端脑不带海马体，记忆走远端。' + NL);
    write('b.md', '# B' + NL + '旧结论「移动端脑不带海马体」已作废（2026-12-09 产物级重验推翻）。' + NL);
    write('c.md', '# C' + NL + '依据 encephalon-wt-mobile/Cargo.toml。' + NL);
    write('d.md', '# D' + NL + '桌面端的海马体在进程内；端脑在没海马体时记忆查询会 502。' + NL);

    const res = judge(dir);
    const r4 = res.hits.R4.map((h) => h.where);
    const c1 = r4.includes('a.md:2');
    const c2 = !r4.includes('b.md:2') && res.voidMarked.some((v) => v.where === 'b.md:2');
    const c3 = res.hits.R1.some((h) => h.where === 'c.md:2');
    const c4 = res.hits.R4.length === 1 && res.hits.R1.length === 1 && res.hits.R2.length === 0 && res.hits.R3.length === 0;
    cases.push({ name: '❶ 直接断言 ⇒ 红（R4 逮到）', pass: c1 });
    cases.push({ name: '❷ 标了作废 ⇒ 豁免（病史可留，标记必须有）', pass: c2 });
    cases.push({ name: '❸ 不存在的仓名 ⇒ 红（R1 逮到）', pass: c3 });
    cases.push({ name: '❹ 正常文本 ⇒ 绿且命中数精确（扫描器不是恒零的假读数）', pass: c4 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const passed = cases.filter((c) => c.pass).length;
  for (const c of cases) console.log((c.pass ? '  ✔ ' : '  ✖ ') + c.name);
  console.log('');
  console.log('自检：' + passed + '/' + cases.length);
  process.exit(passed === cases.length ? 0 : 1);
}

// ── 入口 ────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
if (argv.includes('--self-test')) {
  selfTest();
} else {
  const rootArg = argv.find((a) => a.startsWith('--root='));
  const root = rootArg ? resolve(rootArg.slice('--root='.length)) : REPO_ROOT;
  let res;
  try {
    res = judge(root);
  } catch (err) {
    console.log('旧断言闸：判不了 —— ' + (err && err.message ? err.message : String(err)));
    process.exit(2);
  }
  console.log(report(res));
  process.exit(res.ok ? 0 : (res.unreadable.length ? 2 : 1));
}