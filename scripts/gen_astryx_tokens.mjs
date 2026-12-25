#!/usr/bin/env node
/**
 * 跨端 astryx 角色表 → 解析结果（生成器）
 *
 *   node scripts/gen_astryx_tokens.mjs          # 写入
 *   node scripts/gen_astryx_tokens.mjs --check   # 只校验是否同步（漂移 exit 1）
 *
 * 输入：
 *   astryx-tokens.json   —— 冻结的跨端角色表（手写：角色 → 两端槽名 + 取值来源）
 *   design-tokens.json   —— 仓内既有契约：设计数值的唯一真相源
 *
 * 产物：
 *   astryx-slots.resolved.json —— 角色 → 明暗两值的**名义投影** + 基准片布局
 *
 * 为什么要有这一层：两端渲出来的实测值（desktop-resolved.json /
 * mobile-resolved.json）是**运行期**读数，而「该读数应该是什么」必须有一处
 * **生成期**的答案 ⇒ ⇒ 两端实测值与本文件对不上 ⇒ 就是漂移。
 *
 * 生成物是**从属**的：不要手改，要改就改 astryx-tokens.json / design-tokens.json
 * 再重跑本脚本。
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildResolved } from './lib/astryx-tokens.mjs';
import { deriveAccentTones } from './lib/tokens.mjs';
import { normalizeEol } from './lib/eol.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

const roleTable = JSON.parse(readFileSync(join(ROOT, 'astryx-tokens.json'), 'utf8'));
const tokens = JSON.parse(readFileSync(join(ROOT, 'design-tokens.json'), 'utf8'));

let resolved;
try {
  resolved = buildResolved(roleTable, tokens, deriveAccentTones);
} catch (err) {
  console.error('  ✗ ' + err.message);
  process.exit(1);
}

const content = normalizeEol(JSON.stringify(resolved, null, 2) + '\n');
const abs = join(ROOT, 'astryx-slots.resolved.json');
const current = existsSync(abs) ? readFileSync(abs, 'utf8') : null;

if (normalizeEol(current) === content) {
  console.log('  = astryx-slots.resolved.json 已是最新');
  process.exit(0);
}

if (CHECK) {
  console.error('  ✗ astryx-slots.resolved.json 与 astryx-tokens.json / design-tokens.json 不同步');
  console.error('    修复：node scripts/gen_astryx_tokens.mjs');
  process.exit(1);
}

writeFileSync(abs, content, 'utf8');
console.log(
  `  ✓ astryx-slots.resolved.json 已生成（${Object.keys(resolved.roles).length} 角色 / 色卡 ${resolved.sheet.cells.length} 格 / ${content.length} 字节）`,
);
