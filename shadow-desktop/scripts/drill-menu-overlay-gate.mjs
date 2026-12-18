/**
 * 接线证据钻 —— **改坏真仓 ⇒ 看闸是否当场红 ⇒ 立即复原并校验哈希**。
 *
 * ## 它补的是哪一格
 *
 * R11／R12 的**合成夹具**自测只能证明「判据函数自己活着」；
 * ⇒ ⇒ 「**真实仓**被这两族扫过吗」那一格，只有**改坏真仓**能证。
 * ⇒ ⇒ 本刀接线前，闸的自检是绿的、变异用例是 30/30 被抓住的，
 *   但那两条判据**从没有对真仓跑过一次**（runGate 里没有它们）
 *   ⇒ ⇒ 这就是「失败长得像成功」的那一格。
 *
 * ## 纪律
 *
 * ⚠️ 改的是**工作树里的真文件** ⇒ ⇒ 所以每一步都**先存原文、跑完立刻写回**、
 *   再用 sha256 校验复原到位（复原不上 ⇒ 退出码 1 ⇒ ⇒ 不许糊过去）。
 *
 * ## 用法
 *
 *   node scripts/drill-menu-overlay-gate.mjs
 *
 * 退出码：0 ＝ 三段变异**全部**被闸抓住 **且** 文件全部复原；1 ＝ 有段落网。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const MENUS = path.join(REPO, 'shadow-desktop/src/styles/menus.css');
const SUBMENU = path.join(REPO, 'shadow-desktop/src/components/chat/ConversationCreateMenu.tsx');
const GATE = path.join(REPO, 'scripts/check-desktop-overlay-surface.mjs');

const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const MUTATIONS = [
  {
    name: 'R11：菜单面阴影改回 elevation-sm（不是浮层档）',
    file: MENUS,
    apply: (t) => t.replace('box-shadow: var(--shadow-overlay) !important;', 'box-shadow: var(--shadow-elevation-sm) !important;'),
  },
  {
    name: 'R11：把结构选择器那条删掉（右键/子菜单那两面没人兜）',
    file: MENUS,
    apply: (t) => t.replace(/\[popover\] > \[role='menu'\]/g, '[popover] > [role=x-menu]'),
  },
  {
    name: 'R12：菜单文件里塞第二条滚动条规则（第二处真相源）',
    file: MENUS,
    apply: (t) => t + '\n::-webkit-scrollbar { width: 8px; }\n',
  },
  {
    name: 'R11d：产品里的子菜单活体调用点被摘掉',
    file: SUBMENU,
    apply: (t) => t.replace(/DropdownMenuSub/g, 'DropdownMenuSubX'),
  },
];

const results = [];
for (const m of MUTATIONS) {
  const original = fs.readFileSync(m.file, 'utf8');
  const before = sha(m.file);
  const mutated = m.apply(original);
  if (mutated === original) {
    results.push({ name: m.name, status: 'MUTATION-NOOP（没改坏 ⇒ 这一段没有牙）' });
    continue;
  }
  fs.writeFileSync(m.file, mutated);
  let out = '';
  let code = 0;
  try {
    out = execFileSync(process.execPath, [GATE], { cwd: REPO, encoding: 'utf8' });
    code = 0;
  } catch (e) {
    out = String(e.stdout || '') + String(e.stderr || '');
    code = typeof e.status === 'number' ? e.status : 1;
  } finally {
    fs.writeFileSync(m.file, original);
  }
  const after = sha(m.file);
  results.push({
    name: m.name,
    gateExit: code,
    restored: before === after,
    violations: (out.match(/\[(?:menu|astryx|overlay)-[a-z-]+\]/g) || []),
  });
}

console.log(JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.status || r.gateExit !== 1 || !r.restored);
if (bad.length) {
  console.error('✗ 有段落网：' + JSON.stringify(bad, null, 2));
  process.exit(1);
}
console.log('✓ 四段变异全部被闸当场抓住（EXIT=1），且文件全部逐字节复原。');
process.exit(0);
