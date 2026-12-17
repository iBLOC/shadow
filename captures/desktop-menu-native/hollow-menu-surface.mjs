// 变异自测：把「菜单表面走浮层档」那一族判据改坏 ⇒ ⇒ **普通跑**必须 EXIT=1。
// ⚠️ **不许只靠 --self-test 才红** —— ��一条负控挂掉 ⇒ ⇒ 普通跑也会红（kind=rule-disabled）。
//
// 用法：node hollow-menu-surface.mjs product | criterion
//   product   —— 改**产品**（CSS 回到 --shadow-low）⇒ ⇒ 判据该判红
//   criterion —— 掏空**判据**（引擎里那一条检查恒不成立）⇒ ⇒ 负控该挂 ⇒ ⇒ 普通跑也红
//
// 每次跑完**逐字节还原**（sha256 前后对照）。
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const mode = process.argv[2] || 'product';
const CSS = 'shadow-desktop/src/styles/menu-surface.css';
const ENG = 'scripts/lib/desktop-overlay-surface.mjs';
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').toUpperCase();

const targets = mode === 'criterion'
  ? [[ENG, (s) => s.replace(
      "} else if (!overlayDecl.test(surfaceRule[0])) {",
      "} else if (false) {")]]
  : [[CSS, (s) => s.replace(
      '.shadow-menu-surface {\n  box-shadow: var(--shadow-overlay) !important;\n}',
      '.shadow-menu-surface {\n  box-shadow: var(--shadow-low) !important;\n}')]];

const backups = targets.map(([rel]) => [rel, readFileSync(rel)]);
const before = backups.map(([rel]) => [rel, sha(rel)]);
for (const [rel, fn] of targets) writeFileSync(rel, fn(readFileSync(rel, 'utf8')), 'utf8');

let code = 0, out = '';
try {
  out = execFileSync(process.execPath, ['scripts/check-desktop-overlay-surface.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) {
  code = e.status; out = (e.stdout || '') + (e.stderr || '');
}
for (const [rel, bytes] of backups) writeFileSync(rel, bytes);
const after = backups.map(([rel]) => [rel, sha(rel)]);

const same = before.every(([rel, h], i) => after[i][1] === h);
console.log('MODE=' + mode + ' GATE_EXIT=' + code + ' RESTORED_BYTE_EXACT=' + same);
for (const [rel, h] of before) console.log('  SHA256 ' + rel + ' = ' + h);
console.log('--- gate output ---');
console.log(out.split('\n').filter(l => /❌|✗|违规|rule-disabled|⇒ ⇒|EXIT|绿：|kind/.test(l)).join('\n'));
