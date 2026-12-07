#!/usr/bin/env node
/**
 * 结构化数据校验闸 —— **薄包装**（判据在 Rust 侧）。
 *
 * ## 它钉的是什么
 *
 * 落盘的结构化数据（`run.json` ＋ `cells.jsonl`）必须**逐条按 schema 校验**，
 * 而且：manifest 与 cells 一致、无重复 cell id、必填口径不许空值/估算值、
 * 可用/不可用与读数的对应关系正确。
 *
 * ## 为什么是薄包装
 *
 * 判据与**生产端共用同一份 Rust 类型定义**（`benchmark/src/neuron_android_data.rs`
 * ＋ `…_data_validate.rs`）⇒ ⇒ 两边不可能漂 ⇒ ⇒ 闸自己不再是「另一份实现」。
 *
 * ## 用法
 *
 *   node scripts/check-neuron-android-data.mjs --run <run.json> [--cells <cells.jsonl>] [--schema <schema.json>]
 *
 * ## 退出码（与仓内其它闸同款）
 *
 * · 0 = 通过；
 * · 1 = 判红（有违反口径的条目）；
 * · 2 = 判不了（文件不在 / 读不了 / Rust 侧跑不起来）—— **判不了不是绿**。
 */

import { execFileSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

function parseArgs(argv) {
  const out = { run: null, cells: null, schema: null };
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
    if (a === '--run') out.run = next();
    else if (a === '--cells') out.cells = next();
    else if (a === '--schema') out.schema = next();
    else {
      console.error('unknown arg: ' + a);
      process.exit(2);
    }
  }
  if (!out.run) {
    console.error('用法：node scripts/check-neuron-android-data.mjs --run <run.json> [--cells <cells.jsonl>] [--schema <schema.json>]');
    process.exit(2);
  }
  if (!out.cells) {
    out.cells = resolve(out.run).replace(/run\.json$/, 'cells.jsonl');
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  const manifest = join(REPO, 'benchmark', 'Cargo.toml');
  const argv = [
    'run', '--offline', '--quiet', '--manifest-path', manifest, '--bin', 'bench', '--',
    'neuron-android-data-check',
    '--run', resolve(args.run),
    '--cells', resolve(args.cells),
  ];
  if (args.schema) argv.push('--schema', resolve(args.schema));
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
    console.error('[check-neuron-android-data] Rust 侧跑不起来 ⇒ 判不了（退出码 2）：' + err);
    process.exit(2);
  }
}

main();
