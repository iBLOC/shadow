#!/usr/bin/env node
/**
 * 统一表闸 —— **薄包装**（判据在 Rust 侧）。
 *
 * ## 它钉的是什么
 *
 * 统一表（`benchmark/suites/neuron-unified-table.json`）＝ Android 与 Windows 的
 * benchmark **合成一张表**，`platform` 是**表内一列** ⇒ ⇒ 这一道闸钉住六件事：
 *
 * 1. **两个平台都在表里** ⇒ ⇒ platform 不是分表、不是分页。
 * 2. **每个矩阵格子都有对应行** ⇒ ⇒ 表与矩阵对得上账。
 * 3. **没有真读数的行**（两个平台一视同仁）⇒ ⇒ 不许带速度读数、
 *    不许带正确性 pass／mismatch／fail（那三个都意味着「跑出了结果」）、
 *    也不许标成「可用」⇒ ⇒ 失败长得像成功这条路被堵死。
 *    ⇒ ⇒ 而 **`verdict=error`（真跑过、真的失败）是允许的** —— 那是实测到的诚实失败。
 * 4. **有真读数的行** ⇒ ⇒ 必须标 available／partial（不许把读数藏在「不可用」里）
 *    ⇒ ⇒ 且必须**写得出出处**（读数是从哪个 run 来的）。
 * 5. **Android 上「这一档在本平台不成立」的后端 ⇒ ⇒ 不可用 ＋ 带原因**，
 *    不许带读数（那正是拿 CPU 的数字冒充 GPU 档）。
 * 6. **回落 ⇒ ⇒ 单独一档（partial）**，不许记成「真生效」。
 * 7. **GPU 不是跨平台的一个档** ⇒ ⇒ `device=cuda` 只许出现在 Windows 行，
 *    `device=vulkan`／`mnn-device=*` 只许出现在 Android 行。
 *
 * ## 为什么是薄包装
 *
 * 判据与**生产端共用同一份 Rust 代码**（`benchmark/src/neuron_unified_table.rs`）
 * ⇒ ⇒ 两边不可能漂 ⇒ ⇒ 闸自己不再是「另一份实现」。
 *
 * ## 用法
 *
 *   node scripts/check-neuron-unified-table.mjs            # 判仓里那一份
 *   node scripts/check-neuron-unified-table.mjs --self-test # 自检（尺子不是恒零的假读数）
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
  const out = { selfTest: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') out.selfTest = true;
    else {
      console.error('unknown arg: ' + a);
      process.exit(2);
    }
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  const manifest = join(REPO, 'benchmark', 'Cargo.toml');
  const argv = [
    'run', '--offline', '--quiet', '--manifest-path', manifest, '--bin', 'bench', '--',
    'neuron-unified-table',
  ];
  argv.push(args.selfTest ? '--self-test' : '--check');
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
    console.error('[check-neuron-unified-table] Rust 侧跑不起来 ⇒ 判不了（退出码 2）：' + err);
    process.exit(2);
  }
}

main();
