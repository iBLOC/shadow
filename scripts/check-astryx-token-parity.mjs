#!/usr/bin/env node
/**
 * 跨端 astryx 令牌 —— **防漂移闸**
 *
 *   node scripts/check-astryx-token-parity.mjs            # 跑全部判据
 *   node scripts/check-astryx-token-parity.mjs --self-test # 变异自检（每条判据都要能红）
 *
 * ## 它判什么
 *
 * 「两端渲染出来的一致」这件事，从「组件来源」换成了「**两端实测值一致**」——
 * 本闸就是那把尺。判据逐条编号、**逐条给退出码**：
 *
 *   R1 角色表结构完整            → 11
 *   R2 真源同步（生成物新鲜度）  → 12
 *   R3 注入集合完备              → 13
 *   R4 基线钉子（两端底座版本）  → 14
 *   R5 两端名义值彼此等值        → 15
 *   R6 两端渲染像素等值（ΔRGB）  → 16
 *   R7 no-equivalent 显式且完备  → 17
 *   R8 两端实测 == 角色表解析值  → 18
 *
 * ## 退出码口径
 *
 *   0   全绿
 *   1x  第 n 条判据不成立（= 该判据自己的退出码，取**第一条**失败的）
 *   2   **判不了**（缺输入／读不到读数）—— 不判红，但也不算绿
 *
 * ## 为什么 R6 是「像素」而不是「取值」
 *
 * 取值闸全绿 ≠ 渲染出来一样（alpha 合成、抗锯齿、字重回退、组件私有槽…）⇒ ⇒
 * 必须有一道**读像素**的闸。口径见 scripts/lib/astryx-parity-sheet.mjs。
 */

import {
  readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  buildResolved, compareVersions, parseCssColor, deltaRgb, shadowsEqual,
} from './lib/astryx-tokens.mjs';
import { deriveAccentTones } from './lib/tokens.mjs';
import { decodePng } from './lib/png.mjs';
import { regionMean, regionPixelDelta } from './lib/astryx-parity-sheet.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const RULES = [
  { id: 'R1', code: 11, name: '角色表结构完整' },
  { id: 'R2', code: 12, name: '真源同步（生成物新鲜度）' },
  { id: 'R3', code: 13, name: '注入集合完备（两端都显式注入基线角色）' },
  { id: 'R4', code: 14, name: '基线钉子（两端底座版本）' },
  { id: 'R5', code: 15, name: '两端名义值彼此等值' },
  { id: 'R6', code: 16, name: '两端渲染像素等值（ΔRGB）' },
  { id: 'R7', code: 17, name: 'no-equivalent 显式且覆盖两端独占槽' },
  { id: 'R8', code: 18, name: '两端实测值 == 角色表解析值' },
];

function readJson(root, rel) {
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function readText(root, rel) {
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  return readFileSync(p, 'utf8');
}

/** 读齐本闸要用的全部输入；缺哪一样、缺在哪，都要说得出 */
function loadInputs(root) {
  return {
    roleTable: readJson(root, 'astryx-tokens.json'),
    designTokens: readJson(root, 'design-tokens.json'),
    resolved: readJson(root, 'astryx-slots.resolved.json'),
    desktopResolved: readJson(root, 'astryx-parity/desktop-resolved.json'),
    mobileResolved: readJson(root, 'astryx-parity/mobile-resolved.json'),
    inventory: readJson(root, 'astryx-parity/token-inventory.json'),
    desktopPkg: readJson(root, 'shadow-desktop/package.json'),
    portPubspec: readText(root, 'shadow-mobile/third_party/astryx_ui/pubspec.yaml'),
    portNotice: readText(root, 'shadow-mobile/third_party/astryx_ui/NOTICE'),
    png: {
      desktopLight: join(root, 'astryx-parity/desktop-light.png'),
      desktopDark: join(root, 'astryx-parity/desktop-dark.png'),
      mobileLight: join(root, 'astryx-parity/mobile-light.png'),
      mobileDark: join(root, 'astryx-parity/mobile-dark.png'),
    },
  };
}

/** 逐条判据 —— 每条返回 { id, ok, detail, failures[] } */
export function runChecks(inp) {
  const out = {};
  const fail = (id, failures, detail) => {
    out[id] = { ok: false, failures, detail };
  };
  const pass = (id, detail) => {
    out[id] = { ok: true, failures: [], detail };
  };

  const table = inp.roleTable;
  const resolved = inp.resolved;

  // ── R1 角色表结构完整 ──
  {
    const failures = [];
    if (!table || !table.roles || !Array.isArray(table.roles)) {
      failures.push('astryx-tokens.json 缺 roles');
    } else {
      for (const role of table.roles) {
        const at = '角色 ' + (role.id ?? '(无 id)');
        if (!role.id) failures.push(at + '：缺 id');
        if (!role.family) failures.push(at + '：缺 family');
        if (!role.measure) failures.push(at + '：缺 measure');
        if (!role.source || !role.source.kind) failures.push(at + '：缺 source.kind');
        if (!role.desktop || !role.desktop.slot) failures.push(at + '：缺 desktop.slot');
        if (!role.mobile || !role.mobile.slot) failures.push(at + '：缺 mobile.slot');
        const derived = role.source && role.source.derived;
        if (
          role.measure === 'pixel' &&
          !derived &&
          (!role.source.light || !role.source.dark)
        ) {
          failures.push(at + '：像素角色必须同时给 light/dark 取值来源（或 derived 两档）');
        }
        if (derived && (!derived.light || !derived.dark)) {
          failures.push(at + '：derived 来源必须同时给 light/dark 两档');
        }
      }
      const sheetRoles = table.roles.filter((r) => r.sheet);
      const expected =
        table._meta.sheet.columns * table._meta.sheet.rows;
      if (sheetRoles.length !== expected) {
        failures.push(
          '色卡格数与角色数对不上：' + expected + ' 格 vs ' + sheetRoles.length + ' 个角色',
        );
      }
      const noEq = table.noEquivalent || [];
      for (const entry of noEq) {
        const at = 'no-equivalent ' + (entry.id ?? '(无 id)');
        if (!entry.reason) failures.push(at + '：缺 reason（不许静默降级）');
        if (!entry.retention) failures.push(at + '：缺 retention（不许凭闸绿宣布一致）');
        if (!entry.covers || entry.covers.length === 0) failures.push(at + '：缺 covers');
      }
      if (!noEq.some((e) => e.id === 'status.info')) {
        failures.push('no-equivalent 里缺 status.info（移植侧无此槽，必须显式登记）');
      }
    }
    if (failures.length) fail('R1', failures, '角色表结构有缺项');
    else pass('R1', table.roles.length + ' 个角色 / ' + (table.noEquivalent || []).length + ' 条 no-equivalent');
  }

  // ── R2 真源同步（生成物新鲜度）──
  {
    const failures = [];
    if (!inp.roleTable || !inp.designTokens) {
      failures.push('缺 astryx-tokens.json 或 design-tokens.json');
    } else {
      let rebuilt = null;
      try {
        rebuilt = buildResolved(inp.roleTable, inp.designTokens, deriveAccentTones);
      } catch (err) {
        failures.push('重新解析失败：' + err.message);
      }
      if (rebuilt) {
        const a = JSON.stringify(rebuilt);
        const b = JSON.stringify(resolved);
        if (a !== b) {
          failures.push(
            'astryx-slots.resolved.json 与真源不同步（改完 design-tokens.json / astryx-tokens.json 要重跑 node scripts/gen_astryx_tokens.mjs）',
          );
        }
      }
    }
    if (failures.length) fail('R2', failures, '生成物与真源不同步');
    else pass('R2', '解析结果与真源逐字一致');
  }

  // ── R3 注入集合完备 ──
  {
    const failures = [];
    const roles = (resolved && resolved.roles) || {};
    for (const [id, meta] of Object.entries(roles)) {
      if (!meta.desktopProjection || String(meta.desktopProjection).startsWith('upstream:')) {
        failures.push(id + '：桌面端没有显式注入（还吃上游默认）');
      }
      if (!meta.mobileProjection || String(meta.mobileProjection).startsWith('upstream:')) {
        failures.push(id + '：移动端没有显式注入（还吃 0.3.0 基线默认）');
      }
    }
    if (failures.length) fail('R3', failures, '基线角色集没有被两端完整注入');
    else pass('R3', Object.keys(roles).length + ' 个角色两端都显式注入');
  }

  // ── R4 基线钉子 ──
  {
    const failures = [];
    const meta = inp.roleTable && inp.roleTable._meta;
    if (!meta) {
      failures.push('角色表缺 _meta');
    } else {
      const pubVersion = (inp.portPubspec || '').match(/^version:\s*(.+)$/m);
      const noticeLineage = (inp.portNotice || '').match(/Version tracked:\s*([0-9.]+)/);
      if (!pubVersion) failures.push('读不到移植端 pubspec.yaml 的 version');
      else if (pubVersion[1].trim() !== meta.mobile.version) {
        failures.push(
          '移动端移植版本漂了：钉的是 ' + meta.mobile.version + '，盘上是 ' + pubVersion[1].trim(),
        );
      }
      if (!noticeLineage) failures.push('读不到移植端 NOTICE 的 Version tracked');
      else if (noticeLineage[1] !== meta.mobile.lineage) {
        failures.push(
          '移动端移植血统漂了：钉的是 ' + meta.mobile.lineage + '，盘上是 ' + noticeLineage[1],
        );
      }
      if (meta.mobile.lineage !== meta.baseline.lineage) {
        failures.push(
          '角色表自相矛盾：mobile.lineage(' + meta.mobile.lineage + ') ≠ baseline.lineage(' + meta.baseline.lineage + ')',
        );
      }
      const deps = (inp.desktopPkg && inp.desktopPkg.dependencies) || {};
      for (const [pkg, pinned] of Object.entries(meta.desktop.packages)) {
        const actual = deps[pkg];
        if (!actual) failures.push('桌面端 package.json 里没有 ' + pkg);
        else if (actual !== pinned) {
          failures.push('桌面包 ' + pkg + ' 漂了：钉的是 ' + pinned + '，盘上是 ' + actual);
        }
      }
      const coreVersion = deps['@astryxdesign/core'];
      if (coreVersion && compareVersions(coreVersion, meta.baseline.lineage) < 0) {
        failures.push(
          '桌面端底座版本低于跨端语义基线：' + coreVersion + ' < ' + meta.baseline.lineage,
        );
      }
    }
    if (failures.length) fail('R4', failures, '两端底座版本与基线钉子不一致');
    else pass('R4', '基线 ' + (inp.roleTable?._meta?.baseline?.lineage ?? '?') + '，两端版本对得上');
  }

  // ── R5 两端名义值彼此等值 ──
  {
    const failures = [];
    const tolerance = resolved?.sheet?.tolerance ?? 2;
    const roles = resolved?.roles || {};
    const desk = inp.desktopResolved?.values || {};
    const mob = inp.mobileResolved?.values || {};
    for (const [id, meta] of Object.entries(roles)) {
      for (const mode of ['light', 'dark']) {
        const a = desk[mode]?.[id];
        const b = mob[mode]?.[id];
        if (!a || !b) {
          failures.push(id + '（' + mode + '）：缺实测值（桌面端=' + (a ?? '缺') + '，移动端=' + (b ?? '缺') + '）');
          continue;
        }
        if (meta.measure === 'value') {
          if (!shadowsEqual(a, b, mode)) {
            failures.push(
              id + '（' + mode + '）：阴影不同 —— 桌面端「' + a + '」／移动端「' + b + '」',
            );
          }
          continue;
        }
        const ca = parseCssColor(a);
        const cb = parseCssColor(b);
        if (!ca || !cb) {
          failures.push(id + '（' + mode + '）：实测值解析不出颜色（桌面端=' + a + '，移动端=' + b + '）');
          continue;
        }
        const d = deltaRgb(ca, cb);
        const alphaDelta = Math.abs(Math.round((ca.a - cb.a) * 255));
        if (d.max > tolerance || alphaDelta > tolerance) {
          failures.push(
            id + '（' + mode + '）：ΔRGB=' + d.max + '（容差 ' + tolerance + '）—— 桌面端 ' + a + ' ／ 移动端 ' + b,
          );
        }
      }
    }
    if (failures.length) fail('R5', failures, '两端名义值有 ' + failures.length + ' 处对不上');
    else pass('R5', Object.keys(roles).length + ' 个角色 × 明暗两档，两端逐格等值');
  }

  // ── R6 两端渲染像素等值（ΔRGB）──
  {
    const failures = [];
    const sheet = resolved?.sheet;
    const tolerance = sheet?.tolerance ?? 2;
    if (!sheet) {
      failures.push('缺基准片布局');
    } else {
      const need = Object.entries(inp.png).filter(([, p]) => !existsSync(p));
      if (need.length) {
        failures.push('缺基准片：' + need.map(([, p]) => p).join('、'));
      } else {
        try {
          const desk = decodePng(readFileSync(inp.png.desktopLight));
          const mob = decodePng(readFileSync(inp.png.mobileLight));
          const inset = sheet.sampleInset;
          const size = sheet.cell - inset * 2;
          for (const mode of ['light', 'dark']) {
            const imgA =
              mode === 'light'
                ? desk
                : decodePng(readFileSync(inp.png.desktopDark));
            const imgB =
              mode === 'light'
                ? mob
                : decodePng(readFileSync(inp.png.mobileDark));
            for (const cell of sheet.cells) {
              const x = cell.x + inset;
              const y = cell.y + inset;
              const a = regionMean(imgA, x, y, size, size);
              const b = regionMean(imgB, x, y, size, size);
              const d = deltaRgb(a, b);
              if (d.max > tolerance) {
                failures.push(
                  cell.role + '（' + mode + '）：像素 ΔRGB=' + d.max + '（容差 ' + tolerance + '）',
                );
              }
            }
          }
        } catch (err) {
          failures.push('基准片读不出来：' + err.message);
        }
      }
    }
    if (failures.length) fail('R6', failures, '渲染像素有 ' + failures.length + ' 格超容差');
    else pass('R6', sheet ? sheet.cells.length * 2 + ' 格（明暗各 ' + sheet.cells.length + '）都在容差内' : '');
  }

  // ── R7 no-equivalent 显式且覆盖两端独占槽 ──
  {
    const failures = [];
    const entries = (inp.roleTable && inp.roleTable.noEquivalent) || [];
    const covers = new Set();
    for (const entry of entries) {
      for (const c of entry.covers || []) {
        covers.add(c.startsWith('^') ? c : c);
      }
    }
    const inventory = inp.inventory;
    if (!inventory) {
      failures.push('缺 astryx-parity/token-inventory.json（跑 node scripts/astryx-parity/inventory.mjs）');
    } else {
      const exclusive = [
        ...inventory.onlyDesktop,
        ...inventory.onlyMobile,
      ].filter((n) => n.startsWith('--color-'));
      for (const token of exclusive) {
        const hit = [...covers].some((c) =>
          c.startsWith('^') ? new RegExp(c).test(token) : c === token,
        );
        if (!hit) {
          failures.push(
            '两端独占的颜色槽「' + token + '」没有在 no-equivalent 里登记（不许静默缺失）',
          );
        }
      }
    }
    if (failures.length) fail('R7', failures, 'no-equivalent 覆盖有 ' + failures.length + ' 处缺');
    else pass('R7', entries.length + ' 条 no-equivalent，覆盖两端独占颜色槽');
  }

  // ── R8 两端实测值 == 角色表解析值 ──
  {
    const failures = [];
    const tolerance = resolved?.sheet?.tolerance ?? 2;
    const roles = resolved?.roles || {};
    const desk = inp.desktopResolved?.values || {};
    const mob = inp.mobileResolved?.values || {};
    for (const [id, meta] of Object.entries(roles)) {
      for (const mode of ['light', 'dark']) {
        const expectedRaw = mode === 'dark' ? meta.dark : meta.light;
        if (meta.measure === 'value') {
          for (const [end, values] of [['桌面端', desk], ['移动端', mob]]) {
            const got = values[mode]?.[id];
            if (!got) {
              failures.push(id + '（' + mode + '）：' + end + '缺实测值');
              continue;
            }
            if (!shadowsEqual(got, expectedRaw, mode)) {
              failures.push(
                id + '（' + mode + '）：' + end + ' 实测「' + got + '」≠ 角色表解析值「' + expectedRaw + '」',
              );
            }
          }
          continue;
        }
        const expected = parseCssColor(expectedRaw);
        for (const [end, values] of [['桌面端', desk], ['移动端', mob]]) {
          const got = values[mode]?.[id];
          if (!got) {
            failures.push(id + '（' + mode + '）：' + end + '缺实测值');
            continue;
          }
          const c = parseCssColor(got);
          if (!expected || !c) {
            failures.push(id + '（' + mode + '）：' + end + ' 实测值解析不出颜色：' + got);
            continue;
          }
          const d = deltaRgb(expected, c);
          const alphaDelta = Math.abs(Math.round((expected.a - c.a) * 255));
          if (d.max > tolerance || alphaDelta > tolerance) {
            failures.push(
              id + '（' + mode + '）：' + end + ' 实测 ' + got + ' ≠ 角色表解析值 ' + expectedRaw +
                '（Δ=' + d.max + '）',
            );
          }
        }
      }
    }
    if (failures.length) fail('R8', failures, '两端实测与角色表解析值有 ' + failures.length + ' 处对不上');
    else pass('R8', '两端实测值逐格等于角色表解析值');
  }

  return out;
}

/** 判据跑完 ⇒ 逐条打印 + 退出码 */
export function report(checks) {
  // 0 = 全绿；1x = 第一条失败的判据自己的退出码；2 = 判不了（缺输入）。
  let firstFail = 0;
  for (const rule of RULES) {
    const r = checks[rule.id];
    if (!r) {
      console.log('  ' + rule.id + ' ' + rule.name + ' → 未执行（缺输入）');
      if (firstFail === 0) firstFail = 2;
      continue;
    }
    if (r.ok) {
      console.log('  ' + rule.id + ' ✔ ' + rule.name + ' —— ' + (r.detail || '') + '（exit 0）');
    } else {
      console.log('  ' + rule.id + ' ✘ ' + rule.name + ' —— ' + (r.detail || '') + '（exit ' + rule.code + '）');
      for (const f of r.failures.slice(0, 12)) console.log('      · ' + f);
      if (r.failures.length > 12) {
        console.log('      · …… 还有 ' + (r.failures.length - 12) + ' 条');
      }
      if (firstFail === 0) firstFail = rule.code;
    }
  }
  return firstFail;
}

const SELF_TEST = process.argv.includes('--self-test');

/** 把要用的文件复制成一份临时树（自检要在副本上做变异） */
function stageTree(root) {
  const tmp = join(tmpdir(), 'astryx-parity-selftest-' + process.pid + '-' + Date.now());
  mkdirSync(tmp, { recursive: true });
  const files = [
    'astryx-tokens.json',
    'design-tokens.json',
    'astryx-slots.resolved.json',
    'astryx-parity/desktop-resolved.json',
    'astryx-parity/mobile-resolved.json',
    'astryx-parity/token-inventory.json',
    'astryx-parity/desktop-light.png',
    'astryx-parity/desktop-dark.png',
    'astryx-parity/mobile-light.png',
    'astryx-parity/mobile-dark.png',
    'shadow-desktop/package.json',
    'shadow-mobile/third_party/astryx_ui/pubspec.yaml',
    'shadow-mobile/third_party/astryx_ui/NOTICE',
  ];
  for (const rel of files) {
    const src = join(root, rel);
    if (!existsSync(src)) continue;
    const dst = join(tmp, rel);
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(src, dst);
  }
  return tmp;
}

function selfTest(root) {
  const tmp = stageTree(root);
  let failed = 0;
  const probes = [
    {
      id: 'R1',
      name: '角色表少一端的槽名',
      apply: (dir) => {
        const t = JSON.parse(readFileSync(join(dir, 'astryx-tokens.json'), 'utf8'));
        delete t.roles[0].mobile.slot;
        writeFileSync(join(dir, 'astryx-tokens.json'), JSON.stringify(t, null, 2));
      },
    },
    {
      id: 'R2',
      name: '改了真源但没重跑生成器',
      apply: (dir) => {
        const d = JSON.parse(readFileSync(join(dir, 'design-tokens.json'), 'utf8'));
        d.color.surface.light.base = '#FEFEFE';
        writeFileSync(join(dir, 'design-tokens.json'), JSON.stringify(d, null, 2));
      },
    },
    {
      id: 'R3',
      name: '有一个角色退回吃上游默认',
      apply: (dir) => {
        const r = JSON.parse(readFileSync(join(dir, 'astryx-slots.resolved.json'), 'utf8'));
        r.roles['surface.base'].mobileProjection = 'upstream:0.3.0 默认';
        writeFileSync(join(dir, 'astryx-slots.resolved.json'), JSON.stringify(r, null, 2));
      },
    },
    {
      id: 'R4',
      name: '移动端移植版本漂了',
      apply: (dir) => {
        const p = join(dir, 'shadow-mobile/third_party/astryx_ui/pubspec.yaml');
        writeFileSync(p, readFileSync(p, 'utf8').replace(/^version:\s*.+$/m, 'version: 0.0.9-dev'));
      },
    },
    {
      id: 'R5',
      name: '移动端一个角色的实测值被改了',
      apply: (dir) => {
        const p = join(dir, 'astryx-parity/mobile-resolved.json');
        const j = JSON.parse(readFileSync(p, 'utf8'));
        j.values.light['surface.base'] = 'rgb(1, 2, 3)';
        writeFileSync(p, JSON.stringify(j, null, 2));
      },
    },
    {
      id: 'R6',
      name: '移动端基准片换成了暗档那张',
      apply: (dir) => {
        cpSync(join(dir, 'astryx-parity/desktop-dark.png'), join(dir, 'astryx-parity/mobile-light.png'));
      },
    },
    {
      id: 'R7',
      name: 'no-equivalent 少登记一条',
      apply: (dir) => {
        const p = join(dir, 'astryx-tokens.json');
        const t = JSON.parse(readFileSync(p, 'utf8'));
        t.noEquivalent = t.noEquivalent.filter((e) => e.id !== 'status.info');
        writeFileSync(p, JSON.stringify(t, null, 2));
      },
    },
    {
      id: 'R8',
      name: '两端实测值与角色表解析值对不上',
      apply: (dir) => {
        const p = join(dir, 'astryx-parity/desktop-resolved.json');
        const j = JSON.parse(readFileSync(p, 'utf8'));
        j.values.dark['text.primary'] = 'rgb(7, 7, 7)';
        writeFileSync(p, JSON.stringify(j, null, 2));
      },
    },
  ];

  // 基线：先证明**没变异**时是全绿的（否则自检 meaningless）。
  const base = runChecks(loadInputs(tmp));
  const baseFail = report(base);
  if (baseFail !== 0) {
    console.error('  ✘ 自检基线不绿（exit ' + baseFail + '）⇒ ⇒ 变异探针无意义，先修基线');
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
  }
  console.log('');
  console.log('  自检：每条判据都要能被变异打红');
  for (const probe of probes) {
    const dir = join(tmp, 'probe-' + probe.id);
    mkdirSync(dir, { recursive: true });
    for (const rel of [
      'astryx-tokens.json',
      'design-tokens.json',
      'astryx-slots.resolved.json',
      'astryx-parity',
      'shadow-desktop',
      'shadow-mobile',
    ]) {
      const src = join(tmp, rel);
      if (!existsSync(src)) continue;
      const dst = join(dir, rel);
      mkdirSync(dirname(dst), { recursive: true });
      cpSync(src, dst, { recursive: true });
    }
    probe.apply(dir);
    const checks = runChecks(loadInputs(dir));
    const rule = RULES.find((x) => x.id === probe.id);
    const red = checks[probe.id] && !checks[probe.id].ok;
    if (red) {
      console.log('    ✔ ' + probe.id + ' 变异探针有效：' + probe.name);
    } else {
      failed += 1;
      console.log('    ✘ ' + probe.id + ' 变异探针**无效**：' + probe.name + '（这一条还是绿的 ⇒ ⇒ 它判不到）');
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log('');
  console.log(failed === 0 ? '  自检通过：8/8 条判据都能被打红' : '  自检失败：' + failed + ' 条判据打不红');
  process.exit(failed === 0 ? 0 : 1);
}

if (SELF_TEST) {
  selfTest(ROOT);
} else {
  const inp = loadInputs(ROOT);
  const missing = [];
  if (!inp.roleTable) missing.push('astryx-tokens.json');
  if (!inp.designTokens) missing.push('design-tokens.json');
  if (!inp.resolved) missing.push('astryx-slots.resolved.json');
  if (!inp.desktopResolved) missing.push('astryx-parity/desktop-resolved.json');
  if (!inp.mobileResolved) missing.push('astryx-parity/mobile-resolved.json');
  if (missing.length) {
    console.error('  ✗ 判不了（缺输入）：' + missing.join('、'));
    console.error('    先跑：node scripts/gen_astryx_tokens.mjs ＋ 两端的渲染器');
    process.exit(2);
  }
  const checks = runChecks(inp);
  const code = report(checks);
  console.log('');
  console.log(code === 0 ? '  ✔ 全绿（exit 0）' : '  ✘ 有判据不成立（exit ' + code + '）');
  process.exit(code);
}
