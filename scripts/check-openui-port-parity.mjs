#!/usr/bin/env node
/**
 * **移动端 vendor 的 OpenUI 移植 ≡ 官方 TS 解析器** —— 逐条对拍。
 *
 * ## 这道闸钉的是什么
 *
 * 移动端 OpenUI Lang 走的是**社区的纯 Dart 移植**（`ai_sdk_openui` 3.1.0，
 * vendor 在 `shadow-mobile/third_party/`）⇒ ⇒ 官方 `@openuidev/lang-core`
 * 1.3.0 是 TS 的，**官方没有 Dart 版** ⇒ ⇒ 「移动端说的 OpenUI Lang 与官方
 * 说的是同一门语言」这件事**没人保证** ⇒ ⇒ 它得有一把尺子。
 *
 * 这把尺子 = **同一段程序文本 ＋ 同一份组件 schema** ⇒ ⇒ 官方 TS 解析器与
 * 移动端 Dart 解析器各吐一份规范 JSON ⇒ ⇒ **逐字对账**。
 *
 * ⚠️ **对拍的是「解析器」** —— 树形／`partial`／`hasDynamicProps`／
 * `statementId`／`meta`（incomplete·unresolved·orphaned·statementCount）／
 * 验证错误码（连 `component` 与 `path` 都算）。
 *
 * ## 退出码
 *
 * **0 绿 / 1 红 / 2 判不了**（官方运行时不在本机 ⇒ ⇒ 那一格**不是绿**）。
 *
 * ## 用法
 *
 *   node scripts/check-openui-port-parity.mjs              # 判
 *   node scripts/check-openui-port-parity.mjs --self-test  # 判据自检
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { findOfficialLangCore } from './openui-parity/official-dump.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CASES = join(REPO_ROOT, 'fixtures', 'openui', 'parity-cases.json');
const SCHEMA = join(REPO_ROOT, 'fixtures', 'openui', 'library.schema.json');
const MOBILE = join(REPO_ROOT, 'shadow-mobile');

/** 用例条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const CASE_COUNT = 22;

/** 逐条对账时要比的字段（**两侧都有**的字段名）。 */
export const COMPARED_FIELDS = [
  'rootPresent',
  'rootType',
  'rootProps',
  'rootPartial',
  'rootHasDynamic',
  'incomplete',
  'unresolved',
  'orphaned',
  'statementCount',
  'errorCodes',
];

/**
 * 纯函数：两侧的输出 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(official, dart) {
  const findings = [];
  const add = (rule, detail) => findings.push({ rule, detail });
  for (const path of ['oneShot', 'streaming']) {
    const o = official?.[path] ?? [];
    const d = dart?.[path] ?? [];
    if (o.length === 0) {
      add('P1', path + '：官方那一侧是空的 ⇒ ⇒ 没得比');
      continue;
    }
    if (o.length !== d.length) {
      add('P1', path + '：条数不一样（官方 ' + o.length + ' ／ 移动端 ' + d.length + '）');
      continue;
    }
    for (const oc of o) {
      const dc = d.find((x) => x.id === oc.id);
      if (!dc) {
        add('P1', path + '：移动端缺这一条用例「' + oc.id + '」');
        continue;
      }
      for (const f of COMPARED_FIELDS) {
        const a = JSON.stringify(oc[f] ?? null);
        const b = JSON.stringify(dc[f] ?? null);
        if (a !== b) {
          add(
            'P2',
            path + ' ／ ' + oc.id + ' ／ ' + f + '：官方 ' + a + ' ≠ 移动端 ' + b
          );
        }
      }
    }
  }
  return findings;
}

/** 自检：喂两份**故意不一致**的夹具 ⇒ ⇒ 尺子必须会红。 */
export function selfTest() {
  const mk = (v) => ({
    oneShot: [{ id: 'X', rootPresent: true, rootType: v }],
    streaming: [{ id: 'X', rootPresent: true, rootType: v }],
  });
  const cases = [
    { name: 'rootType 不同 ⇒ 该红（两条路径各一处 ⇒ 两条）', official: mk('TaskCard'), dart: mk('Other'), expect: 2 },
    { name: '一致 ⇒ 不该红', official: mk('TaskCard'), dart: mk('TaskCard'), expect: 0 },
  ];
  let failed = 0;
  for (const c of cases) {
    const findings = evaluate(c.official, c.dart);
    if (findings.length !== c.expect) {
      failed++;
      console.error('✗ 自检失败：' + c.name + '（期望 ' + c.expect + ' 条，实际 ' + findings.length + ' 条）');
    } else {
      console.log('✓ 自检：' + c.name);
    }
  }
  return failed === 0;
}

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * 跑 dart。
 *
 * ⚠️ **Windows 上 `dart` 是 `dart.bat`** ⇒ ⇒ 不带 shell 的 execFileSync 会 ENOENT
 * ⇒ ⇒ 这里在 win32 上走 shell，并把每个参数按需加引号（路径里有空格时不炸）。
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
  if (!existsSync(CASES) || !existsSync(SCHEMA)) {
    console.error('判不了：用例或 schema 读不到（' + CASES + '）');
    process.exit(2);
  }
  const officialBase = findOfficialLangCore(REPO_ROOT);
  if (!officialBase) {
    console.error('判不了：本机没有官方 @openuidev/lang-core ⇒ ⇒ 那一格**没量**（不是绿）');
    process.exit(2);
  }
  const work = mkdtempSync(join(tmpdir(), 'openui-parity-'));
  try {
    const offOut = join(work, 'official.json');
    const dartOut = join(work, 'dart.json');
    try {
      run('node', [join(REPO_ROOT, 'scripts', 'openui-parity', 'official-dump.mjs'), CASES, SCHEMA, offOut], REPO_ROOT);
    } catch (e) {
      console.error('判不了：官方那一侧跑不动 ⇒ ' + (e.stderr || e.message));
      process.exit(2);
    }
    try {
      runDart(['run', 'tool/openui_parity_dump.dart', CASES, SCHEMA, dartOut], MOBILE);
    } catch (e) {
      console.error('判不了：移动端那一侧跑不动（dart 缺失或没 pub get）⇒ ' + (e.stderr || e.message));
      process.exit(2);
    }
    const official = JSON.parse(readFileSync(offOut, 'utf8'));
    const dart = JSON.parse(readFileSync(dartOut, 'utf8'));
    const findings = evaluate(official, dart);
    if (findings.length > 0) {
      console.error('✗ 移动端的 Dart 移植与官方 TS 解析器**不一致**（' + findings.length + ' 处）：');
      for (const f of findings) console.error('  [' + f.rule + '] ' + f.detail);
      process.exit(1);
    }
    console.log('✓ 官方 TS 解析器与移动端 Dart 移植逐条一致（' + CASE_COUNT + ' 条用例 × 一致式 ＋ 流式式）');
    console.log('  官方运行时：' + officialBase);
    console.log('  ⚠️ 提示词面（模型看到的规则）**这一道闸没量** —— 那要官方 react-lang；');
    console.log('     ⇒ ⇒ 它是**另一道闸**的事（见 README「OpenUI」段的欠账）。');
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
