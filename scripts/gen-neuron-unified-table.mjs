#!/usr/bin/env node
/**
 * 统一表生成 —— **薄包装**（生产在 Rust 侧）。
 *
 * ## 它做什么
 *
 * 把**矩阵**（Android ＋ Windows 的全量计划）与**真机实测快照**合成**一张表**：
 *
 * · 一个矩阵格子 ⇒ 一行；
 * · 有真读数的行 ⇒ 照抄实测记录（速度、正确性、权重件身份都在）；
 * · 没有真读数的行 ⇒ 「**未测到 ＋ 原因**」（不估算、不留空）；
 * · 矩阵**结构性判死**的那几格（`not-in-channel` / `not-wired` /
 *   `not-in-neuron` / `not-on-android`）⇒ ⇒ **不可用 ＋ 带原因**，
 *   **即使旧 run 里有一行读数也不进表**（那正是「失败长得像成功」）。
 *
 * ## 用法
 *
 *   node scripts/gen-neuron-unified-table.mjs [--neuron <dir>] [--runs <dir>]... [--out <json>]
 *
 * 默认 `--runs` ＝ 兄弟仓 neuron 已提交的快照目录
 * （`<neuron>/docs/benchmarks/data/android`），默认 `--out` ＝
 * `benchmark/suites/neuron-unified-table.json`。
 *
 * ## ⚠️ 重生成仓里那一份时，`--runs` 要带全
 *
 * 仓里那份统一表**同时含 Windows 的真机读数**（Mage-VL 的 windows:desktop-gpu 一格）
 * ⇒ ⇒ 那份读数在 shadow 仓里是 **benchmark/reports- 那些目录（被 .gitignore 忽略）**
 * ⇒ ⇒ 它只存在于**跑测那台机器的本地工作树** ⇒ ⇒ 重生成时必须**显式**把那两个目录带上：
 *
 *   node scripts/gen-neuron-unified-table.mjs \\
 *     --runs <neuron>/docs/benchmarks/data/android \\
 *     --runs <shadow-worktree>/benchmark/reports-neuron-windows \\
 *     --runs <shadow-worktree>/benchmark/reports-neuron-android
 *
 * 只带默认那一个（只有 android 快照）⇒ ⇒ 重生成出来的那份**会丢掉 Windows 的真读数**
 * ⇒ ⇒ 而「丢了」与「没跑过」在表里长得**一样** ⇒ ⇒ 不许那样干。
 *
 * ## 退出码
 *
 * · 0 = 生成成功；
 * · 1 = 生成出来的那份不合口径（当场判红）；
 * · 2 = 判不了（矩阵读不到 / 快照读不到 / Rust 侧跑不起来）。
 */

import { execFileSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

function parseArgs(argv) {
  const out = { neuron: null, runs: [], out: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      i += 1;
      const v = argv[i];
      if (v === undefined) {
        console.error('缺值：' + a);
        process.exit(2);
      }
      return v;
    };
    if (a === '--neuron') out.neuron = next();
    else if (a === '--runs') out.runs.push(next());
    else if (a === '--out') out.out = next();
    else {
      console.error('unknown arg: ' + a);
      process.exit(2);
    }
  }
  return out;
}

function locateNeuron(explicit) {
  const candidates = [
    explicit,
    process.env.NEURON_DIR,
    resolve(REPO, '..', 'neuron'),
    'C:\\Projects\\iBLOC\\neuron',
  ].filter(Boolean);
  for (const c of candidates) {
    const dir = resolve(c);
    if (existsSync(join(dir, 'src', 'models', 'supported.rs'))) return dir;
  }
  return null;
}

function main() {
  const args = parseArgs(process.argv);
  const neuronDir = locateNeuron(args.neuron);
  if (!neuronDir) {
    console.error(
      '[neuron-unified-table] 找不到 neuron 源码目录 ⇒ 判不了（退出码 2）。\n' +
        '  试法：--neuron <dir> 或环境变量 NEURON_DIR，或把 neuron 放在仓库同级目录。'
    );
    process.exit(2);
  }
  const runs = args.runs.length
    ? args.runs
    : [join(neuronDir, 'docs', 'benchmarks', 'data', 'android')];
  const out = args.out
    ? resolve(args.out)
    : join(REPO, 'benchmark', 'suites', 'neuron-unified-table.json');
  const manifest = join(REPO, 'benchmark', 'Cargo.toml');
  const argv = [
    'run', '--offline', '--quiet', '--manifest-path', manifest, '--bin', 'bench', '--',
    'neuron-unified-table',
    '--shadow', REPO,
    '--out', out,
  ];
  for (const dir of runs) argv.push('--runs', resolve(dir));
  try {
    execFileSync('cargo', argv, { cwd: REPO, stdio: 'inherit' });
    process.exit(0);
  } catch (e) {
    const status = typeof e.status === 'number' ? e.status : null;
    if (status === 1 || status === 2) process.exit(status);
    const err = String((e.stderr || '') + (e.message || ''))
      .split('\n')
      .filter((l) => l.trim())
      .slice(0, 3)
      .join(' | ');
    console.error('[neuron-unified-table] Rust 侧跑不起来 ⇒ 判不了（退出码 2）：' + err);
    process.exit(2);
  }
}

main();
