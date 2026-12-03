#!/usr/bin/env node
/**
 * **跨端族表一致性**闸 —— 「同一张表两份实现」不许漂。
 * ============================================================================
 *
 * ## 守什么
 *
 * 现在有**两张**「码 ⇒ 族」的映射表，两张都是**跨语言各写一份**：
 *
 *   ❶ **海马体面**（**字符串族码**）
 *      · 桌面端：`shadow-desktop/src/lib/hippocampusErrorCode.ts`
 *        （`hippocampusFailureKind`）
 *      · 移动端：`shadow-mobile/lib/services/hippocampus/hippocampus_error_code.dart`
 *        （`hippocampusFailureKind`）
 *   ❷ **端脑面**（**数字码**）
 *      · 桌面端：`shadow-desktop/src/lib/telencephalonClient.ts`
 *        （`telencephalonFailureKind`）
 *      · 移动端：`shadow-mobile/lib/services/telencephalon/telencephalon_client.dart`
 *        （`telencephalonFailureKind`）
 *
 * ⚠️ **为什么它们必须各有两份**：跨语言（TypeScript ／ Dart）⇒ ⇒ 没法共享
 *    一份源码 ⇒ ⇒ 两端各写一份是**没办法**的事。
 * ⇒ ⇒ 但「没办法」**不是**「不用管」⇒ ⇒ 这一族最贵的坑就是
 *    **同一张表两份实现**：改一边、另一边还在 ⇒ ⇒
 *    变异打掉其中一份**测不出来** ⇒ ⇒ **尺子钝了没人知道**。
 * ⇒ ⇒ 所以要有**一道尺子盯着两份一起**。
 *
 * ⚠️ **两张表归到的族是同一族** ⇒ ⇒ 界面文案**只有一套**
 *    （桌面端 `FailureKind` ／ 移动端 `FailureKind`）
 *    ⇒ ⇒ 通形:**码空间可以多，族不该多**。
 *
 * ## 判据（六条）
 *
 *   R1 桌面端**海马体**那张表读得出来、且**非空**。
 *   R2 移动端**海马体**那张表读得出来、且**非空**。
 *   R3 两张**海马体**表**逐字一致**。
 *   R4 桌面端**端脑数字码**那张表读得出来、且**非空**。
 *   R5 移动端**端脑数字码**那张表读得出来、且**非空**。
 *   R6 两张**端脑数字码**表**逐字一致**。
 *
 * ⚠️ **只比映射，不比文案** —— 文案是**界面**的事（两端本来就不一样：
 *    桌面端 `memory.failure.*` ／ 移动端 `failureKind*`）⇒ ⇒
 *    比文案会恒红 ⇒ ⇒ 尺子就废了。
 * ⚠️ **抽取只认映射函数那一段** —— 文件里别的 `switch`（业务分支）
 *    不该被抽进来 ⇒ ⇒ 锚在函数名上。
 *
 * ## ⚠️ **为什么不放在 `check-speaker-facts.mjs` 里**
 *
 * 那道闸的纪律是「**每个文件只有一个主人**」⇒ ⇒ 同一道闸里若再有一条规则
 * 依赖**两端**的文件 ⇒ ⇒ 自检的「**恰好红 1 条**」就废了
 * （改坏桌面端那张表 ⇒ ⇒ S17 红 ＋ 本条也红 ⇒ ⇒ **两条**）⇒ ⇒
 * ⇒ ⇒ 独立成闸 ⇒ ⇒ 各管各的 ⇒ ⇒ 每条变异**恰好**红 1 条。
 *
 * ## 退出码
 *
 * · 0 —— 全绿；· 1 —— 有红；· 2 —— 判不了（文件读不到／表读不出）。
 *
 * ## 用法
 *
 *   node scripts/check-error-code-parity.mjs            # 判定
 *   node scripts/check-error-code-parity.mjs --self-test # 自检
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const TABLES = [
  {
    key: 'hippo',
    title: '海马体族码（字符串）',
    fn: 'hippocampusFailureKind',
    desk: join(REPO, 'shadow-desktop', 'src', 'lib', 'hippocampusErrorCode.ts'),
    mob: join(REPO, 'shadow-mobile', 'lib', 'services', 'hippocampus', 'hippocampus_error_code.dart'),
  },
  {
    key: 'teli',
    title: '端脑数字码（数字）',
    fn: 'telencephalonFailureKind',
    desk: join(REPO, 'shadow-desktop', 'src', 'lib', 'telencephalonClient.ts'),
    mob: join(REPO, 'shadow-mobile', 'lib', 'services', 'telencephalon', 'telencephalon_client.dart'),
  },
];

const readText = (p) => {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

/**
 * 从一份源里抽出「码 ⇒ 族」的映射对。
 *
 * ⚠️ **只抽映射函数那一段** —— 锚在 `fnName` 上（文件里别的 `switch`
 *    是业务分支，不该被抽进来）⇒ ⇒ 抽错 ⇒ ⇒ 表会漂 ⇒ ⇒ 尺子失灵。
 *
 * ⚠️ 形状要**同时**认 TypeScript（`return 'notFound';`）与
 *    Dart（`return FailureKind.notFound;`）⇒ ⇒ 两端才能用
 *    **同一个抽取器**比。
 *
 * ⚠️ `default:` **不算**一条映射（它是兜底，不是族码）⇒ ⇒ 跳过。
 */
export function extractKindMap(text, fnName) {
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((l) => l.includes(fnName + '('));
  if (start < 0) return [];
  const pairs = [];
  let pending = [];
  // ⚠️⚠️ **只抽函数体**（括号计数）—— 文件里函数**之后**还有别的业务
  //    `switch`（比如按 HTTP 方法分支）⇒ ⇒ 一路扫到文件末尾 ⇒ ⇒
  //    那些 `return '…';` 会被当族抽进来 ⇒ ⇒ 表会漂 ⇒ ⇒ 尺子失灵。
  let depth = 0;
  let started = false;
  for (const line of lines.slice(start)) {
    // ⚠️ **两种 case 都认**：字符串族码（'not_found'）与数字码（4040）
    //    ⇒ ⇒ 两张表能用**同一个抽取器**比。
    const c = line.match(/^\s*case\s+(?:'([^']+)'|(\d+))\s*:/);
    if (c) {
      pending.push(c[1] !== undefined ? c[1] : c[2]);
      continue;
    }
    const ts = line.match(/^\s*return\s+'([^']+)';/);
    const dart = line.match(/^\s*return\s+(?:\w+\.)?FailureKind\.(\w+);/);
    const kind = ts ? ts[1] : dart ? dart[1] : null;
    if (kind) {
      for (const code of pending) pairs.push(code + '=>' + kind);
      pending = [];
    }
    for (const ch of line) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth <= 0) break;
  }
  return pairs.sort();
}

/** 判据库：纯函数（⇒ ⇒ 自检能喂假数据）。 */
export function evaluate(s) {
  const findings = [];
  const fail = (rule, file, detail) => findings.push({ rule, file, detail });

  for (const t of TABLES) {
    const rules = t.key === 'hippo'
      ? { deskEmpty: 'R1', mobEmpty: 'R2', same: 'R3' }
      : { deskEmpty: 'R4', mobEmpty: 'R5', same: 'R6' };
    const desk = s[t.key + 'Desk'];
    const mob = s[t.key + 'Mob'];
    if (!desk.read) {
      fail(rules.deskEmpty, t.desk, '桌面端那张' + t.title + '表读不出来 ⇒ ⇒ 这一格**判不了**');
    } else if (desk.map.length === 0) {
      fail(rules.deskEmpty, t.desk, '桌面端那张' + t.title + '表**抽不出任何映射** ⇒ ⇒ 空表恒绿（尺子失灵）');
    }
    if (!mob.read) {
      fail(rules.mobEmpty, t.mob, '移动端那张' + t.title + '表读不出来 ⇒ ⇒ 这一格**判不了**');
    } else if (mob.map.length === 0) {
      fail(rules.mobEmpty, t.mob, '移动端那张' + t.title + '表**抽不出任何映射** ⇒ ⇒ 空表恒绿（尺子失灵）');
    }
    if (desk.read && mob.read && desk.map.length > 0 && mob.map.length > 0) {
      if (desk.map.length !== mob.map.length) {
        fail(rules.same, '桌面端 ⇄ 移动端（' + t.title + '）',
          '两张表的映射条数不同（桌面端 ' + desk.map.length + ' ／ 移动端 ' + mob.map.length +
          '）⇒ ⇒ 两份实现漂了');
      } else {
        for (let i = 0; i < desk.map.length; i++) {
          if (desk.map[i] !== mob.map[i]) {
            fail(rules.same, '桌面端 ⇄ 移动端（' + t.title + '）',
              '两张表对不上：桌面端「' + desk.map[i] + '」／移动端「' + mob.map[i] +
              '」⇒ ⇒ 两份实现漂了 ⇒ ⇒ 两端界面会对同一族说不同的话');
            break;
          }
        }
      }
    }
  }
  return findings;
}

export function selfTest() {
  const hippoDesk = [
    'export function hippocampusFailureKind(code?: string | null): FailureKind {',
    "  switch (code) {",
    "    case 'config_error':",
    "      return 'notConfigured';",
    "    case 'not_found':",
    "    case 'blob_not_found':",
    "      return 'notFound';",
    "    case 'invalid_input':",
    "      return 'invalidInput';",
    "    case 'already_exists':",
    "      return 'conflict';",
    "    case 'storage_error':",
    "      return 'serverError';",
    '    default:',
    "      return 'unknown';",
    '  }',
  ].join('\n');
  const hippoMob = [
    'FailureKind hippocampusFailureKind(String? code) {',
    '  switch (code) {',
    "    case 'config_error':",
    '      return FailureKind.notConfigured;',
    "    case 'not_found':",
    "    case 'blob_not_found':",
    '      return FailureKind.notFound;',
    "    case 'invalid_input':",
    '      return FailureKind.invalidInput;',
    "    case 'already_exists':",
    '      return FailureKind.conflict;',
    "    case 'storage_error':",
    '      return FailureKind.serverError;',
    '    default:',
    '      return FailureKind.unknown;',
    '  }',
  ].join('\n');
  const teliDesk = [
    'export function telencephalonFailureKind(code?: number | null): FailureKind {',
    '  switch (code) {',
    '    case 4040:',
    "      return 'notFound';",
    '    case 4000:',
    "      return 'invalidInput';",
    '    case 4090:',
    "      return 'conflict';",
    '    case 5030:',
    "      return 'notConfigured';",
    '    case 5000:',
    "      return 'serverError';",
    '    default:',
    "      return 'unknown';",
    '  }',
  ].join('\n');
  const teliMob = [
    'FailureKind telencephalonFailureKind(int? code) {',
    '  switch (code) {',
    '    case 4040:',
    '      return FailureKind.notFound;',
    '    case 4000:',
    '      return FailureKind.invalidInput;',
    '    case 4090:',
    '      return FailureKind.conflict;',
    '    case 5030:',
    '      return FailureKind.notConfigured;',
    '    case 5000:',
    '      return FailureKind.serverError;',
    '    default:',
    '      return FailureKind.unknown;',
    '  }',
  ].join('\n');

  const mk = (desk, mob) => {
    const s = {};
    for (const t of TABLES) {
      const d = t.key === 'hippo' ? desk.hippo : desk.teli;
      const m = t.key === 'hippo' ? mob.hippo : mob.teli;
      s[t.key + 'Desk'] = { read: d !== null, map: d === null ? [] : extractKindMap(d, t.fn) };
      s[t.key + 'Mob'] = { read: m !== null, map: m === null ? [] : extractKindMap(m, t.fn) };
    }
    return s;
  };

  const cases = [];
  const run = (label, desk, mob, expectRule, expectCount) => {
    const findings = evaluate(mk(desk, mob));
    const ok = findings.length === expectCount && findings.every((f) => f.rule === expectRule);
    cases.push({ label, ok, findings });
  };

  const good = {
    hippo: { desk: hippoDesk, mob: hippoMob },
    teli: { desk: teliDesk, mob: teliMob },
  };

  run('干净夹具 ⇒ 两张表都一致 ⇒ 零违规',
    { hippo: hippoDesk, teli: teliDesk }, { hippo: hippoMob, teli: teliMob }, null, 0);
  run('海马体表：移动端少一族 ⇒ 恰好红 1 条（R3）',
    { hippo: hippoDesk, teli: teliDesk },
    { hippo: hippoMob.replace("    case 'already_exists':\n      return FailureKind.conflict;\n", ''), teli: teliMob },
    'R3', 1);
  run('海马体表：两端把一族归错 ⇒ 恰好红 1 条（R3）',
    { hippo: hippoDesk.replace("return 'conflict'", "return 'unknown'"), teli: teliDesk },
    { hippo: hippoMob, teli: teliMob }, 'R3', 1);
  run('海马体表：桌面端读不出来 ⇒ 判不了（R1）⇒ 退出码 2',
    { hippo: null, teli: teliDesk }, { hippo: hippoMob, teli: teliMob }, 'R1', 1);
  run('海马体表：移动端读不出来 ⇒ 判不了（R2）⇒ 退出码 2',
    { hippo: hippoDesk, teli: teliDesk }, { hippo: null, teli: teliMob }, 'R2', 1);
  run('海马体表：桌面端空表 ⇒ 红（R1）⇒ 不许空表恒绿',
    { hippo: '', teli: teliDesk }, { hippo: hippoMob, teli: teliMob }, 'R1', 1);
  run('海马体表：移动端空表 ⇒ 红（R2）⇒ 不许空表恒绿',
    { hippo: hippoDesk, teli: teliDesk }, { hippo: '', teli: teliMob }, 'R2', 1);
  run('数字码表：移动端少一族 ⇒ 恰好红 1 条（R6）',
    { hippo: hippoDesk, teli: teliDesk },
    { hippo: hippoMob, teli: teliMob.replace('    case 4090:\n      return FailureKind.conflict;\n', '') },
    'R6', 1);
  run('数字码表：两端把一族归错 ⇒ 恰好红 1 条（R6）',
    { hippo: hippoDesk, teli: teliDesk.replace("return 'notFound'", "return 'unknown'") },
    { hippo: hippoMob, teli: teliMob }, 'R6', 1);
  run('数字码表：桌面端读不出来 ⇒ 判不了（R4）⇒ 退出码 2',
    { hippo: hippoDesk, teli: null }, { hippo: hippoMob, teli: teliMob }, 'R4', 1);
  run('数字码表：移动端读不出来 ⇒ 判不了（R5）⇒ 退出码 2',
    { hippo: hippoDesk, teli: teliDesk }, { hippo: hippoMob, teli: null }, 'R5', 1);
  run('数字码表：桌面端空表 ⇒ 红（R4）⇒ 不许空表恒绿',
    { hippo: hippoDesk, teli: '' }, { hippo: hippoMob, teli: teliMob }, 'R4', 1);
  run('数字码表：移动端空表 ⇒ 红（R5）⇒ 不许空表恒绿',
    { hippo: hippoDesk, teli: teliDesk }, { hippo: hippoMob, teli: '' }, 'R5', 1);

  return cases;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    const cases = selfTest();
    let bad = 0;
    for (const c of cases) {
      const detail = c.findings.map((f) => f.rule + '：' + f.detail).join(' ｜ ');
      console.log((c.ok ? '  [PASS] ' : '  [FAIL] ') + c.label + (detail ? ' ⇒ ' + detail : ''));
      if (!c.ok) bad++;
    }
    if (cases.length === 0) {
      console.error('❌ 自检是空的 ⇒ ⇒ 恒绿的自检');
      process.exit(2);
    }
    console.log((bad === 0 ? '✅' : '❌') + ' 跨端族表一致性闸自检：' +
      (cases.length - bad) + '/' + cases.length + ' 条');
    process.exit(bad === 0 ? 0 : 1);
  }

  const s = {};
  for (const t of TABLES) {
    const deskText = existsSync(t.desk) ? readText(t.desk) : null;
    const mobText = existsSync(t.mob) ? readText(t.mob) : null;
    s[t.key + 'Desk'] = {
      read: deskText !== null,
      map: deskText === null ? [] : extractKindMap(deskText, t.fn),
    };
    s[t.key + 'Mob'] = {
      read: mobText !== null,
      map: mobText === null ? [] : extractKindMap(mobText, t.fn),
    };
  }
  const findings = evaluate(s);
  const cannotJudge = findings.some((f) => /判不了/.test(f.detail));
  if (findings.length === 0) {
    const parts = TABLES.map((t) =>
      t.title + ' ' + s[t.key + 'Desk'].map.length + ' 条（桌面端）＝ ' +
      s[t.key + 'Mob'].map.length + ' 条（移动端）');
    console.log('✅ 跨端族表一致：' + parts.join(' ｜ ') + ' ⇒ ⇒ 逐字相同（6/6 条判据）');
    process.exit(0);
  }
  for (const f of findings) console.log('❌ [' + f.rule + '] ' + f.file + '：' + f.detail);
  console.log('❌ 共 ' + findings.length + ' 条违规');
  if (cannotJudge) {
    console.error('⚠️ 判不了（读不出源／读不出表）⇒ ⇒ 退出码 2');
    process.exit(2);
  }
  process.exit(1);
}

// ⚠️⚠️ **不许用「入口判断」来触发 main**（2026-12-02 当场撞到）——
//
// 第一版写的是 `import.meta.url === 'file://' + process.argv[1].replace(/\\/g, '/')`
// ⇒ ⇒ Windows 上 `import.meta.url` 是 **`file:///C:/…`**（**三个**斜杠）
// ⇒ ⇒ 而拼出来的是 `file://C:/…`（**两个**）⇒ ⇒ **不相等** ⇒ ⇒
// `main()` **压根没被调用** ⇒ ⇒ 脚本正常结束 ⇒ ⇒ **退出码 0**
// ⇒ ⇒ 闸**没跑**却**报绿** ⇒ ⇒ **恒绿的闸** ⇒ ⇒ 「失败长得像成功」。
// ⇒ ⇒ 规矩：**直接调 main()** ⇒ ⇒ 「闸没跑」这件事**物理上不可能**。
main();
