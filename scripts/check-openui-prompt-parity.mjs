#!/usr/bin/env node
/**
 * **移动端 vendor 的 OpenUI 移植 ≡ 官方 TS 提示词生成器** —— 逐行对拍。
 *
 * ## 这道闸钉的是什么
 *
 * 第一道闸（`check-openui-port-parity.mjs`）量的是**解析器** ⇒ ⇒
 * 「模型看到的那段规则」**没人保证** ⇒ ⇒ 官方改了提示词生成器，移动端
 * 那一侧**不会跟着改** ⇒ ⇒ 模型读到的语法规则与官方不一样 ⇒ ⇒
 * 程序写不出来 ⇒ ⇒ 产线率归零 ⇒ ⇒ **看不出来**（因为闸只量解析器）。
 *
 * ⇒ ⇒ 这一道闸量**提示词面**：同一份组件目录（`fixtures/openui/catalog.json`）
 * ＋ 同一份追加规则 ⇒ ⇒ 官方 TS 生成器与移动端 Dart 生成器各吐一段提示词
 * ⇒ ⇒ **逐行**对账。
 *
 * ## 已登记的已知漂移
 *
 * ⚠️ **不追求「零差异」** —— 官方与社区移植**确实**有一处结构性差异
 * （见 `KNOWN_DRIFTS`）⇒ ⇒ 它**逐条登记**（官方那半句 ＋ 移动端那半句 ＋
 * 真因 ＋ 出处）⇒ ⇒ 登记之外**任何**差异 ⇒ ⇒ **红**。
 * ⚠️ **登记是**双向**的** —— 官方那半句必须**恰好出现一次**、移动端那半句
 * 也必须**恰好出现一次**、且两者**在同一行** ⇒ ⇒ 任何一边变了 ⇒ ⇒
 * 登记立刻**作废**（闸会红，提醒人去更新登记）⇒ ⇒ ⇒ 登记不会变成
 * 「过期的豁免」。
 *
 * ## 这一道闸量的是什么（与**不**量什么）
 *
 * ⚠️ **量的是「生成器」** —— 同一份目录 ＋ 同一份追加规则 ⇒ ⇒ 官方 TS
 *   生成器与移动端 Dart 生成器吐出的**同一段提示词**是否逐行相同。
 * ⚠️ **不量「规则文本本身跨端是否一致」** —— 那两条追加规则是**本仓自己**
 *   加的（官方包里没有对应物）⇒ ⇒ 官方那一侧是**拿同样的规则**去生成的
 *   ⇒ ⇒ 规则改了，两侧**一起**变 ⇒ ⇒ 这一道闸**不会**红 ⇒ ⇒ 跨端规则
 *   的一致性由**各自那条线**的判据负责（桌面端那条分支与本仓同源改）。
 *
 * ## 退出码
 *
 * **0 绿 / 1 红 / 2 判不了**（官方运行时不在本机 ⇒ ⇒ 那一格**不是绿**）。
 *
 * ## 用法
 *
 *   node scripts/check-openui-prompt-parity.mjs              # 判
 *   node scripts/check-openui-prompt-parity.mjs --self-test  # 判据自检
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { findOfficialLangCore } from './openui-parity/official-dump.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CATALOG = join(REPO_ROOT, 'fixtures', 'openui', 'catalog.json');
const MOBILE = join(REPO_ROOT, 'shadow-mobile');

/** 要比的两种提示词（**无 preamble** ／ **带 preamble**）。 */
export const VARIANTS = ['systemPrompt', 'systemPromptWithPreamble'];

/**
 * **已登记的已知漂移** —— 逐条写清：官方那半句 ＋ 移动端那半句 ＋ 真因 ＋ 出处。
 *
 * ⚠️ **登记不是「豁免」** —— 它是「**这一处差异我知道为什么**」⇒ ⇒
 * 登记之外**任何**差异仍然**红** ⇒ ⇒ 而且登记一旦**对不上**（官方或
 * 移动端那边变了）⇒ ⇒ **登记自己作废** ⇒ ⇒ 闸会红。
 */
export const KNOWN_DRIFTS = [
  {
    id: 'K1-important-rules-component-hint',
    official:
      '- Choose components that best represent the content (tables for ' +
      'comparisons, charts for trends, forms for input, etc.)',
    dart: '- Choose components that best represent the content',
    why:
      '官方 lang-core 1.3.0 的 `importantRules` **恒定**印整个括号提示' +
      '（`dist/index.cjs:686`）⇒ ⇒ 社区移植（vendor ' +
      '`third_party/ai_sdk_openui/lib/src/spec/prompt.dart:641`）**只在库里真有 ' +
      'Chart/Table/Form 时**才印那半句（`uses.isEmpty ? \'\' : ...`）⇒ ⇒ ' +
      '本仓目录只有 TaskCard／AgentStatusIndicator ⇒ ⇒ 那半句被省掉。',
  },
];

/**
 * 纯函数：两侧的提示词 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(official, dart) {
  const findings = [];
  const add = (rule, detail) => findings.push({ rule, detail });
  for (const variant of VARIANTS) {
    const oText = official?.[variant];
    const dText = dart?.[variant];
    if (typeof oText !== 'string' || typeof dText !== 'string') {
      add('Q1', variant + '：那一侧没有这段提示词 ⇒ ⇒ 没得比');
      continue;
    }
    const o = oText.split('\n');
    const d = dText.split('\n');
    if (o.length === 0 || d.length === 0) {
      add('Q1', variant + '：那一侧是空的 ⇒ ⇒ 没得比');
      continue;
    }
    if (o.length !== d.length) {
      add('Q3', variant + '：行数不一样（官方 ' + o.length + ' ／ 移动端 ' + d.length + '）');
    }
    const n = Math.max(o.length, d.length);
    for (let i = 0; i < n; i++) {
      const a = o[i];
      const b = d[i];
      if (a === b) continue;
      const k = KNOWN_DRIFTS.find((x) => x.official === a && x.dart === b);
      if (k) {
        // ⚠️ **这一处差异是登记过的** ⇒ ⇒ 不红（登记之外仍然红）。
        continue;
      }
      add(
        'Q4',
        variant +
          ' ／ 第 ' +
          (i + 1) +
          ' 行：官方「' +
          String(a) +
          '」 ≠ 移动端「' +
          String(b) +
          '」'
      );
    }
    for (const k of KNOWN_DRIFTS) {
      const oHits = o.filter((l) => l === k.official).length;
      const dHits = d.filter((l) => l === k.dart).length;
      if (oHits !== 1) {
        add(
          'Q2',
          variant +
            ' ／ ' +
            k.id +
            '：官方那一侧那半句出现 ' +
            oHits +
            ' 次（期望 1 次）⇒ ⇒ 官方那边变了 ⇒ ⇒ 这条登记要更新'
        );
      }
      if (dHits !== 1) {
        add(
          'Q2',
          variant +
            ' ／ ' +
            k.id +
            '：移动端那一侧那半句出现 ' +
            dHits +
            ' 次（期望 1 次）⇒ ⇒ 移动端那边变了 ⇒ ⇒ 这条登记要更新'
        );
      }
    }
  }
  return findings;
}

/** 自检：喂两份**故意不一致**的夹具 ⇒ ⇒ 尺子必须会红。 */
export function selfTest() {
  const k = KNOWN_DRIFTS[0];
  const lines = (n, driftLine) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push('line ' + (i + 1));
    out[3] = driftLine;
    return out.join('\n');
  };
  // ⚠️ **两种提示词各判一遍** ⇒ ⇒ 一处差异 ⇒ ⇒ **两条**读数（两段各一处）。
  const both = (s) => ({ systemPrompt: s, systemPromptWithPreamble: s });
  const cases = [
    {
      name: '登记的那条漂移按登记的样子出现 ⇒ 不该红',
      official: both(lines(10, k.official)),
      dart: both(lines(10, k.dart)),
      expect: 0,
    },
    {
      name: '⚠️ 别的行不同 ⇒ 该红（两段各一处 ⇒ 共两处）',
      official: both(lines(10, k.official)),
      dart: both(lines(10, k.dart).replace('line 7', 'line seven')),
      expect: 2,
    },
    {
      name: '⚠️ 官方那边改了那条登记 ⇒ 该红（登记作废 ＋ 那行也不同）',
      official: both(lines(10, '官方改了')),
      dart: both(lines(10, k.dart)),
      expect: 4,
    },
    {
      name: '⚠️ 移动端那边跟上了 ⇒ 该红（登记该删了）',
      official: both(lines(10, k.official)),
      dart: both(lines(10, k.official)),
      expect: 2,
    },
    {
      name: '⚠️ 多了一行 ⇒ 该红（行数不一样 ＋ 多出来那一行也不同）',
      official: both(lines(10, k.official)),
      dart: both(lines(11, k.dart)),
      expect: 4,
    },
  ];
  let failed = 0;
  let passed = 0;
  for (const c of cases) {
    const findings = evaluate(c.official, c.dart);
    if (findings.length !== c.expect) {
      failed++;
      console.error(
        '✗ 自检失败：' +
          c.name +
          '（期望 ' +
          c.expect +
          ' 条，实际 ' +
          findings.length +
          ' 条：' +
          JSON.stringify(findings) +
          '）'
      );
    } else {
      passed++;
      console.log('✓ 自检：' + c.name);
    }
  }
  // ⚠️ **末尾印可数读数（N/N）** —— 纪律 D3：接进 CI 的闸，它的自检必须
  // 印出「跑了多少条、过了多少条」⇒ ⇒ 否则「读数不可比」⇒ ⇒ 那条判据
  // 是红的（实测：闸的治理闸会报「自检没印可数读数（N/N）」）。
  console.log('自检：' + passed + '/' + cases.length + ' 条全绿');
  return failed === 0;
}

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * 跑 dart。
 *
 * ⚠️ **Windows 上 `dart` 是 `dart.bat`** ⇒ ⇒ 不带 shell 的 execFileSync 会 ENOENT
 * ⇒ ⇒ 这里在 win32 上走 shell，并把每个参数按需加引号。
 */
function runDart(args, cwd) {
  if (process.platform !== 'win32') {
    return run('dart', args, cwd);
  }
  const quoted = args
    .map((a) => (/[\s"]/u.test(a) ? '"' + a.replace(/"/gu, '\\"') + '"' : a))
    .join(' ');
  return execFileSync('dart ' + quoted, {
    cwd,
    encoding: 'utf8',
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest() ? 0 : 1);
  }
  if (!existsSync(CATALOG)) {
    console.error('判不了：组件目录真相读不到（' + CATALOG + '）');
    process.exit(2);
  }
  const officialBase = findOfficialLangCore(REPO_ROOT);
  if (!officialBase) {
    console.error('判不了：本机没有官方 @openuidev/lang-core ⇒ ⇒ 那一格**没量**（不是绿）');
    process.exit(2);
  }
  const work = mkdtempSync(join(tmpdir(), 'openui-prompt-parity-'));
  try {
    const dartOut = join(work, 'dart.json');
    try {
      runDart(['run', 'tool/openui_prompt_dump.dart', dartOut], MOBILE);
    } catch (e) {
      console.error('判不了：移动端那一侧跑不动（dart 缺失或没 pub get）⇒ ' + (e.stderr || e.message));
      process.exit(2);
    }
    const offOut = join(work, 'official.json');
    try {
      run(
        'node',
        [
          join(REPO_ROOT, 'scripts', 'openui-parity', 'official-prompt-dump.mjs'),
          CATALOG,
          dartOut,
          offOut,
        ],
        REPO_ROOT
      );
    } catch (e) {
      console.error('判不了：官方那一侧跑不动 ⇒ ' + (e.stderr || e.message));
      process.exit(2);
    }
    const official = JSON.parse(readFileSync(offOut, 'utf8'));
    const dart = JSON.parse(readFileSync(dartOut, 'utf8'));
    const findings = evaluate(official, dart);
    if (findings.length > 0) {
      console.error('✗ 官方 TS 提示词与移动端 Dart 移植**不一致**（' + findings.length + ' 处）：');
      for (const f of findings) console.error('  [' + f.rule + '] ' + f.detail);
      process.exit(1);
    }
    console.log(
      '✓ 官方 TS 提示词生成器与移动端 Dart 移植逐行一致（' +
        VARIANTS.length +
        ' 段提示词 × ' +
        '每段逐行）'
    );
    console.log('  官方运行时：' + officialBase);
    console.log(
      '  已登记的已知漂移：' +
        KNOWN_DRIFTS.length +
        ' 条（登记在闸里 ⇒ ⇒ 登记之外任何差异仍然判红）'
    );
    for (const k of KNOWN_DRIFTS) console.log('    · ' + k.id + '：' + k.why);
    process.exit(0);
  } finally {
    try {
      rmSync(work, { recursive: true, force: true });
    } catch (_) {
      /* 临时目录清不掉不算失败 */
    }
  }
}

main();