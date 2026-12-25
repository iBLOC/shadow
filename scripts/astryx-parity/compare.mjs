#!/usr/bin/env node
/**
 * astryx 跨端基准片 —— **ΔRGB 比对器**
 *
 *   node scripts/astryx-parity/compare.mjs
 *
 * 读两端各渲的一张 PNG（同图、同尺寸、同底色）⇒ ⇒ 按基准片布局逐格取色
 * ⇒ ⇒ 逐格输出 ΔRGB ⇒ ⇒ 报告（JSON + Markdown）。
 *
 * 退出码：
 *   0 全部在容差内
 *   1 有格子超容差（逐格点名）
 *   2 判不了（缺图／尺寸对不上／读不到基准片）—— **不判红**，但也不算绿
 *
 * 采样口径见 scripts/lib/astryx-parity-sheet.mjs 的文件头（唯一一套口径）。
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decodePng, pixelAt } from '../lib/png.mjs';
import { regionMean, regionPixelDelta } from '../lib/astryx-parity-sheet.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'astryx-parity');

function fail(message, code) {
  console.error('  ✗ ' + message);
  process.exit(code);
}

const resolvedPath = join(ROOT, 'astryx-slots.resolved.json');
if (!existsSync(resolvedPath)) fail('缺 astryx-slots.resolved.json（先跑 gen_astryx_tokens.mjs）', 2);
const resolved = JSON.parse(readFileSync(resolvedPath, 'utf8'));
const sheet = resolved.sheet;
const tolerance = sheet.tolerance ?? 2;

const modes = ['light', 'dark'];
const report = {
  _note:
    'astryx 跨端基准片 ΔRGB 实测 —— 由 scripts/astryx-parity/compare.mjs 产出。' +
    '采样口径＝每格中心 50x50（内缩 25px）取均值；容差 ' + tolerance + '/255。',
  generatedBy: 'scripts/astryx-parity/compare.mjs',
  tolerance,
  sheet: { width: sheet.width, height: sheet.height, cell: sheet.cell, backdrop: sheet.backdrop },
  modes: {},
};

let worst = 0;
let failing = 0;

for (const mode of modes) {
  const deskPath = join(DIR, 'desktop-' + mode + '.png');
  const mobPath = join(DIR, 'mobile-' + mode + '.png');
  if (!existsSync(deskPath) || !existsSync(mobPath)) {
    fail('缺基准片：' + (existsSync(deskPath) ? '' : deskPath + ' ') + (existsSync(mobPath) ? '' : mobPath), 2);
  }
  const desk = decodePng(readFileSync(deskPath));
  const mob = decodePng(readFileSync(mobPath));
  if (desk.width !== sheet.width || desk.height !== sheet.height) {
    fail('桌面端基准片尺寸对不上：' + desk.width + 'x' + desk.height, 2);
  }
  if (mob.width !== sheet.width || mob.height !== sheet.height) {
    fail('移动端基准片尺寸对不上：' + mob.width + 'x' + mob.height, 2);
  }

  const inset = sheet.sampleInset;
  const size = sheet.cell - inset * 2;
  const cells = [];
  for (const cell of sheet.cells) {
    const x = cell.x + inset;
    const y = cell.y + inset;
    const a = regionMean(desk, x, y, size, size);
    const b = regionMean(mob, x, y, size, size);
    const dr = Math.abs(a.r - b.r);
    const dg = Math.abs(a.g - b.g);
    const db = Math.abs(a.b - b.b);
    const max = Math.max(dr, dg, db);
    const px = regionPixelDelta(desk, mob, x, y, size, size, tolerance);
    if (max > worst) worst = max;
    if (max > tolerance) failing += 1;
    cells.push({
      role: cell.role,
      desktop: { r: a.r, g: a.g, b: a.b, a: a.a },
      mobile: { r: b.r, g: b.g, b: b.b, a: b.a },
      delta: { dr, dg, db, max },
      maxPixelDelta: px.maxDelta,
      overCount: px.overCount,
      pixels: px.pixels,
      withinTolerance: max <= tolerance,
    });
  }
  report.modes[mode] = { cells };
}

// ── Markdown 报告 ──
const md = [];
md.push('# astryx 跨端基准片 ΔRGB 实测');
md.push('');
md.push('- 生成物：`astryx-parity/delta-rgb.json`（本文件的数据源）');
md.push('- 比对器：`scripts/astryx-parity/compare.mjs`');
md.push('- 基准片：' + sheet.width + 'x' + sheet.height + '，每格 ' + sheet.cell + 'px，底色 ' + sheet.backdrop);
md.push('- 采样口径：每格中心 ' + (sheet.cell - sheet.sampleInset * 2) + 'x' + (sheet.cell - sheet.sampleInset * 2) + '（内缩 ' + sheet.sampleInset + 'px）取均值');
md.push('- 容差：' + tolerance + '/255（ΔRGB = 逐通道差的最大值）');
md.push('- 最大 ΔRGB：**' + worst + '/255**；超容差格数：**' + failing + '**');
md.push('');
md.push('| 角色 | 桌面端 | 移动端 | ΔR | ΔG | ΔB | ΔRGB | 区域内最大像素差 | 超容差像素 | 判定 |');
md.push('|---|---|---|---|---|---|---|---|---|---|');
for (const mode of modes) {
  md.push('');
  md.push('**' + mode + '**');
  md.push('');
  for (const cell of report.modes[mode].cells) {
    md.push(
      '| ' + cell.role +
      ' | rgb(' + cell.desktop.r + ',' + cell.desktop.g + ',' + cell.desktop.b + ')' +
      ' | rgb(' + cell.mobile.r + ',' + cell.mobile.g + ',' + cell.mobile.b + ')' +
      ' | ' + cell.delta.dr + ' | ' + cell.delta.dg + ' | ' + cell.delta.db +
      ' | **' + cell.delta.max + '** | ' + cell.maxPixelDelta +
      ' | ' + cell.overCount + '/' + cell.pixels +
      ' | ' + (cell.withinTolerance ? '✔' : '✘') + ' |',
    );
  }
}
md.push('');
writeFileSync(join(DIR, 'delta-rgb.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
writeFileSync(join(DIR, 'delta-rgb.md'), md.join('\n') + '\n', 'utf8');

console.log('  ✓ astryx-parity/delta-rgb.json');
console.log('  ✓ astryx-parity/delta-rgb.md');
console.log('  最大 ΔRGB = ' + worst + '/255；超容差格数 = ' + failing + '（容差 ' + tolerance + '）');
process.exit(failing > 0 ? 1 : 0);
