#!/usr/bin/env node
/**
 * 端脑残留闸 —— **按 ref 干净导出跑法**（2026-12-22）
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ **2026-12-21 23:0x 实测（主对话）**：`node scripts/check-endbrain-residue.mjs`
 *   在**本仓工作树**里直跑 ⇒ ⇒ **EXIT=1 ／ 判据 6/7 ／ 违规 8634 条** ⇒ ⇒
 *   129 个违规文件里 **0 个是 master 跟踪文件** ⇒ ⇒ 全在
 *   `.scratch/`、`.zcode/`、`artifacts/`（**未跟踪且被 gitignore**）⇒ ⇒
 *   ⇒ ⇒ 那次红**不是产品残留**，是**工作树里的未跟踪目录污染**。
 *   ⇒ ⇒ 工作树直跑的红 ⇒ ⇒ **先按「既存欠账」判，不许当产品残留**。
 *
 * ## 为什么不能靠「工作树直跑」判 master 内容面
 *   ① 工作树里有**别的会话的在飞面**（未提交）⇒ ⇒ 结论会随在飞面变；
 *   ② 工作树里有**未跟踪的 gitignore 目录**（本机实测 2026-12-22：
 *      `.scratch` 202 文件、`.zcode` 21 文件、`artifacts` 1171 文件，**全是 ignored**）
 *      ⇒ ⇒ 它们不在任何 ref 里 ⇒ ⇒ 却会被 walkFiles 扫到 ⇒ ⇒ **假红**；
 *   ③ 「master 内容面」这件事**只有一个可靠来源**：某个 ref 的**内容**。
 *
 * ## 这一刀（2026-12-22）定的口径
 *   **判 master 内容面 ⇒ ⇒ 必须 `git archive <ref>` 干净导出到临时目录 ⇒ ⇒
 *   在导出树内跑闸。**（2026-12-22 实测：在导出树内跑 ⇒ ⇒ EXIT=0 ／ 判据 7/7 ／
 *   扫 2835 个文件；四仓＝shadow／encephalon／synapse／neuron。）
 *
 * ## 为什么要「四仓一起导」
 *   端脑闸的 CODE_FACES 跨四个仓（`shadow` ＋ `encephalon` ＋ `synapse` ＋ `neuron`）
 *   ⇒ ⇒ **兄弟仓没检出 ⇒ ⇒ 闸判「判不了」（退出码 2）** ⇒ ⇒ 不是绿，是**没验成**。
 *   ⇒ ⇒ 四个仓必须一起导出、一起指过去。
 *
 * ## ⚠️ 三处踩过的坑（都写在下面那三段里，别重试）
 *   ① `--repo-roots=<JSON>` **经 PowerShell 会被吞掉引号** ⇒ ⇒ JSON 变形 ⇒ ⇒
 *      闸直接抛「仓根覆盖不是合法 JSON」⇒ ⇒ 退出码 2 ⇒ ⇒ **误读成「判不了／有红」**。
 *      ⇒ ⇒ **改用环境变量 `ENDBRAIN_REPO_ROOTS`**（同一个入口，不经 shell 解析）。
 *   ② 导出树要**埋深**（本脚本默认 `<tmp>/ib-clean-export/a/b/<仓名>`）⇒ ⇒
 *      闸的祖先扫描（`resolve(root,'..')` / `'..','..'` / `'..','..','..'`）
 *      不会把 **Temp 下的自测残留目录**（commit-revert-selftest-* 等，
 *      它们**有 .git 目录** ⇒ ⇒ 会被当成「兄弟仓」）认进来。
 *   ③ 导出树**没有 .git** ⇒ ⇒ 闸的「兄弟仓自动发现」（要求 `.git` 是**目录**）
 *      认不出它们 ⇒ ⇒ **必须显式 `ENDBRAIN_REPO_ROOTS`**。
 *
 * ## 用法
 *   node scripts/check-endbrain-residue-at-ref.mjs                   ⇒ ⇒ 默认四仓 × 各自 origin 默认分支
 *   node scripts/check-endbrain-residue-at-ref.mjs --self-test        ⇒ ⇒ 跑自检（不需要导出）
 *   node scripts/check-endbrain-residue-at-ref.mjs --ref=<sha>        ⇒ ⇒ 指定 ref（四仓同一 ref 各自解释）
 *   node scripts/check-endbrain-residue-at-ref.mjs --repo=shadow=<sha> ⇒ ⇒ 单仓指定 ref
 *   node scripts/check-endbrain-residue-at-ref.mjs --keep             ⇒ ⇒ 保留导出树（默认跑完删）
 *   node scripts/check-endbrain-residue-at-ref.mjs --probe=<相对路径>=<内容>
 *                                                                        ⇒ ⇒ **在导出树内**注入一个探针文件（变异演练用）
 *   node scripts/check-endbrain-residue-at-ref.mjs --probe=<相对路径>=<内容> --expect-red
 *                                                                        ⇒ ⇒ 注入探针后**期望判红** ⇒ ⇒ 不红 ⇒ ⇒ 退出码 3
 *   node scripts/check-endbrain-residue-at-ref.mjs --family-root=<路径> ⇒ ⇒ 指定家族根（默认 `C:/Projects/iBLOC`）
 *
 * ## 退出码（沿用端脑闸本体的语义，不自创一套）
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（受管仓没检出 ⇒ ≠ 没问题）
 *   ⇒ ⇒ **本脚本把「导出失败／仓不在」也算 2**（判不了 ≠ 没问题）⇒ ⇒ 不静默绿。
 *
 * ## ⚠️ 它**不改**判据本体
 *   本脚本只做「**选内容 + 摆位置 + 跑**」⇒ ⇒ 判据族、规则 id、允许清单、
 *   负控夹具**一个字不动** ⇒ ⇒ 它是**跑法**的固化，不是新判据。
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/**
 * 本仓根 ＝ 本脚本所在仓（工具住在 `<仓根>/scripts/`，仓根 ＝ `resolve(HERE,'..')`）。
 * ⚠️ **2026-12-22 合线后实测与修：原写法 `resolve(HERE,'..','..')` ⇒ ⇒ 主检出里指到 **家族根**（`C:/Projects/iBLOC`，
 *   那儿没有 `scripts/`）⇒ ⇒ 工作树里指到 **`<shadow>/.worktrees`**（也没有 `scripts/`）
 *   ⇒ ⇒ `--self-test` 档两处都崩（MODULE_NOT_FOUND）⇒ ⇒ 现按脚本自身位置反推仓根。
 */
const REPO_ROOT = resolve(HERE, '..');

/** 家族根（兄弟仓在 `<家族根>/<仓名>`）。 */
const FAMILY_ROOT = process.env.LEDGER_FAMILY_ROOT || 'C:/Projects/iBLOC';

/**
 * 四仓与各自默认分支。
 * ⚠️ **neuron 的默认分支是 `main`**（不是 master）⇒ ⇒ 这里写死各仓自己的默认分支。
 */
const REPO_SPECS = [
  { name: 'shadow', dir: 'shadow', fallback: 'refs/remotes/origin/master' },
  { name: 'encephalon', dir: 'encephalon', fallback: 'refs/remotes/origin/master' },
  { name: 'synapse', dir: 'synapse', fallback: 'refs/remotes/origin/master' },
  { name: 'neuron', dir: 'neuron', fallback: 'refs/remotes/origin/main' },
];

function parseArgs(argv) {
  const opts = { selfTest: false, keep: false, ref: '', repoRefs: {}, familyRoot: FAMILY_ROOT, probes: [], expectRed: false };
  for (const a of argv) {
    if (a.startsWith('--ref=')) opts.ref = a.slice('--ref='.length);
    else if (a.startsWith('--repo=')) {
      const kv = a.slice('--repo='.length);
      const i = kv.indexOf('=');
      if (i > 0) opts.repoRefs[kv.slice(0, i)] = kv.slice(i + 1);
    } else if (a.startsWith('--family-root=')) opts.familyRoot = a.slice('--family-root='.length);
    else if (a === '--self-test') opts.selfTest = true;
    else if (a === '--keep') opts.keep = true;
    else if (a.startsWith('--probe=')) {
      const kv = a.slice('--probe='.length);
      const i = kv.indexOf('=');
      if (i > 0) opts.probes.push({ rel: kv.slice(0, i), content: kv.slice(i + 1) });
    } else if (a === '--expect-red') opts.expectRed = true;
  }
  return opts;
}

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: false });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function defaultRef(repoDir, fallback) {
  const sym = run('git', ['-C', repoDir, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], undefined);
  if (sym.status === 0 && sym.stdout.trim()) return sym.stdout.trim();
  const direct = run('git', ['-C', repoDir, 'rev-parse', '--verify', '--quiet', fallback], undefined);
  if (direct.status === 0) return fallback;
  return null;
}

function exportRepo(repoDir, ref, dest) {
  mkdirSync(dest, { recursive: true });
  const tar = join(dest, '__export.tar');
  const a = run('git', ['-C', repoDir, 'archive', '--format=tar', '-o', tar, ref], undefined);
  if (a.status !== 0) return { ok: false, why: 'git archive 失败（' + (a.stderr || a.stdout).trim() + '）' };
  const t = run('tar', ['-xf', tar, '-C', dest], undefined);
  try { rmSync(tar, { force: true }); } catch { /* 临时件 */ }
  if (t.status !== 0) return { ok: false, why: 'tar 解包失败（' + (t.stderr || t.stdout).trim() + '）' };
  return { ok: true };
}

function countFiles(dir) {
  let n = 0;
  const walk = (d) => {
    let ents;
    try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name === '.git' || e.name === 'node_modules' || e.name === 'target') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) n += 1;
    }
  };
  walk(dir);
  return n;
}

const opts = parseArgs(process.argv.slice(2));

/* ── 自检档：不需要导出（自检是纯函数级） ─────────────────────────── */
if (opts.selfTest) {
  const gate = join(REPO_ROOT, 'scripts', 'check-endbrain-residue.mjs');
  if (!existsSync(gate)) {
    console.error('⚠️ 自检档：闸脚本不在位 ⇒ ⇒ ' + gate + ' ⇒ ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  const r = spawnSync(process.execPath, [gate, '--self-test'], {
    cwd: REPO_ROOT, stdio: 'inherit',
  });
  process.exit(r.status === null ? 2 : r.status);
}

/* ── 正常档：干净导出 → 在导出树内跑闸 ─────────────────────────────── */
const line = '='.repeat(72);
console.log(line);
console.log('端脑残留闸 —— 按 ref 干净导出跑法');
console.log(line);
console.log('▶ 家族根：' + opts.familyRoot);

/**
 * ⚠️ **导出根埋深三层**：闸的祖先扫描会看 `resolve(root,'..')`、`'..','..'`、`'..','..','..'`
 *   ⇒ ⇒ Temp 下那些**有 .git 目录**的自测残留目录（commit-revert-selftest-* 等）
 *   ⇒ ⇒ 会被当成「兄弟仓」认进来 ⇒ ⇒ 必须埋深避开。
 */
const EXPORT_BASE = join(tmpdir(), 'ib-clean-export', 'a', 'b');
try { rmSync(join(tmpdir(), 'ib-clean-export'), { recursive: true, force: true }); } catch { /* 临时件 */ }
mkdirSync(EXPORT_BASE, { recursive: true });

const repoRoots = {};
const exported = [];
let failed = null;

for (const spec of REPO_SPECS) {
  const repoDir = join(opts.familyRoot, spec.dir);
  if (!existsSync(repoDir)) {
    failed = '仓不在家族根下：' + repoDir;
    console.error('❌ ' + failed);
    break;
  }
  const ref = opts.repoRefs[spec.name] || opts.ref || defaultRef(repoDir, spec.fallback);
  if (!ref) {
    failed = '拿不到 ' + spec.name + ' 的默认分支 ref（refs/remotes/origin/HEAD 读不到，' + spec.fallback + ' 也没有）';
    console.error('❌ ' + failed);
    break;
  }
  const dest = join(EXPORT_BASE, spec.name);
  const ex = exportRepo(repoDir, ref, dest);
  if (!ex.ok) {
    failed = spec.name + ' 导出失败：' + ex.why;
    console.error('❌ ' + failed);
    break;
  }
  const n = countFiles(dest);
  exported.push({ name: spec.name, ref, dest, files: n });
  console.log('  · ' + spec.name + ' @ ' + ref + ' ⇒ 导出 ' + n + ' 个文件');
}

if (failed) {
  console.log('');
  console.log('⇒ ⇒ ⚠️ 判不了：退出码 2（导出没成 ⇒ 这一格**没验成**，≠ 没问题）');
  if (!opts.keep) { try { rmSync(join(tmpdir(), 'ib-clean-export'), { recursive: true, force: true }); } catch { /* 临时件 */ } }
  process.exit(2);
}

/**
 * ⚠️ **变异演练的探针必须落在「导出树」里** —— 闸读的是**导出树**（某个 ref 的内容）
 *   ⇒ ⇒ 探针写在**工作树**里 ⇒ ⇒ 不在 ref 里 ⇒ ⇒ **闸看不见 ⇒ ⇒ 演练会假绿**。
 *   ⇒ ⇒ 本段把探针**注入导出树**（默认落在 shadow 仓的 `scripts/` 面 ⇒ ⇒ R2/R7 判它）。
 */
if (opts.probes.length) {
  for (const pr of opts.probes) {
    const target = join(EXPORT_BASE, 'shadow', pr.rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, pr.content, 'utf8');
    console.log('  · 探针注入（导出树内）：' + pr.rel);
  }
}

/**
 * ⚠️ **必须用环境变量传 repo-roots**（不是 `--repo-roots=`）：
 *   JSON 经 PowerShell 会被吞掉双引号 ⇒ ⇒ 变形 ⇒ ⇒ 闸抛「仓根覆盖不是合法 JSON」。
 *   ⇒ ⇒ 环境变量不经 shell 的引号解析 ⇒ ⇒ 同一入口、同一语义、零变形。
 */
const env = { ...process.env };
env.ENDBRAIN_REPO_ROOTS = JSON.stringify(
  Object.fromEntries(exported.filter((e) => e.name !== 'shadow').map((e) => [e.name, e.dest])),
);
env.ENDBRAIN_FAMILY_ROOT = EXPORT_BASE;

/** 在**导出树**内跑闸 ⇒ ⇒ 仓根由脚本自身位置反推 ⇒ ⇒ 天然指向导出树（不是工作树）。 */
const gate = spawnSync(process.execPath, [join(EXPORT_BASE, 'shadow', 'scripts', 'check-endbrain-residue.mjs')], {
  cwd: join(EXPORT_BASE, 'shadow'),
  env,
  stdio: 'inherit',
});

const status = gate.status === null ? 2 : gate.status;

/**
 * ⚠️ **`--expect-red`**：变异演练的**期望值**——注入了坏样本 ⇒ ⇒ 闸**必须**判红。
 *   ⇒ ⇒ 不红 ⇒ ⇒ 那是「判据被掏空／恒真」⇒ ⇒ 退出码 **3**（演练失败 ⇒ ≠ 闸红）。
 */
let finalStatus = status;
if (opts.expectRed) {
  if (status !== 1) {
    console.log('');
    console.log('⇒ ⇒ ❌ 演练失败：注入了坏样本，闸**没有**判红（EXIT=' + status + '）⇒ ⇒ 判据可能被掏空／恒真');
    finalStatus = 3;
  } else {
    console.log('');
    console.log('⇒ ⇒ ✅ 演练成功：注入了坏样本，闸**当场判红**（EXIT=1）⇒ ⇒ 判据咬得住');
  }
}

console.log('');
console.log('▶ 跑法留痕（可复现）');
console.log('  · 导出树：' + EXPORT_BASE);
for (const e of exported) console.log('  · ' + e.name + ' @ ' + e.ref);
console.log('  · 闸：node scripts/check-endbrain-residue.mjs（cwd ＝ 导出树内 shadow）');
console.log('  · ENDBRAIN_REPO_ROOTS＝' + env.ENDBRAIN_REPO_ROOTS);

if (!opts.keep) {
  try { rmSync(join(tmpdir(), 'ib-clean-export'), { recursive: true, force: true }); } catch { /* 临时件 */ }
} else {
  console.log('  · --keep ⇒ 导出树保留在 ' + EXPORT_BASE);
}

process.exit(finalStatus);
