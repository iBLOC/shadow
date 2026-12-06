#!/usr/bin/env node
/**
 * **移动端「日志唯一口子」闸** —— 「warning 进了日志面」这个前提**不许被悄悄拆掉**。
 * ============================================================================
 *
 * ## 它守什么
 *
 * ⚠️ **前提是会被绕过的** —— 2026-12-06 实测：移动端 232 个源文件里
 *   有 52 处 `.warning()`、11 处 `.severe()`、27 处 `.info()`、
 *   14 个 `Logger(...)` 实例 ⇒ ⇒ 它们**全部**走 `Logger.root.onRecord`
 *   这**一个口子** ⇒ ⇒ 「warning 进不进日志面」**不是逐点的事，是结构的事**。
 *
 *   但结构会被人改坏：哪天有人为了「只看某一处」而**自建一条 onRecord 监听**，
 *   或者把 `Logger.root.level` 抬到 SEVERE（于是 warning 全被挡在门外），
 *   或者某个失败退回裸 `print(` ⇒ ⇒ **用户又拿不到那个错了** ⇒ ⇒
 *   而这种坏法**编译期看不出来、测试也不会红** ⇒ ⇒ 得有一道闸钉住。
 *
 * ## 三条红线（**判红**）
 *
 *   **N1 · 唯一口子** —— `.onRecord` 只许出现在 `lib/providers/log_provider.dart`
 *     ⇒ ⇒ 谁再开一条旁路，闸当场红。
 *   **N2 · 门槛不许被抬** —— `Logger.root.level` 不许被设置
 *     ⇒ ⇒ 不许把 warning 挡在日志面之外。
 *   **N3 · 裸 print 不许有** —— 失败不许只进控制台
 *     ⇒ ⇒ 例外只有一个：**带 `// ignore: avoid_print` 注解的仪表打印**
 *     （那是 Dart lint 自己的约定 ⇒ ⇒ 「这一句是故意打到 stdout 的」
 *     留在源码里，机器读得出来）。
 *
 * ## 防假绿
 *
 * · 判据自检（**孪生成对**）⇒ ⇒ 证明尺子**有牙**且**不恒红**；
 * · 一个文件都没读到 ⇒ ⇒ 退出码 2（不是 0）。
 *
 * ## 用法
 *
 * ```bash
 * node scripts/check-mobile-logging-choke-point.mjs
 * node scripts/check-mobile-logging-choke-point.mjs --self-test
 * node scripts/check-mobile-logging-choke-point.mjs --json
 * ```
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

// ⚠️ 路径是**相对 shadow-mobile/lib** 的（闸按 lib 扫）
const CHOKE_POINT_FILE = 'providers/log_provider.dart';

/** **去掉注释** —— 注释里提到 onRecord／print 不算旁路（那只是**在说**它）。 */
export function stripComments(content) {
  let s = content.replace(/\/\*[\s\S]*?\*\//g, ' ');
  s = s.replace(/(^|[^:])\/\/.*$/gm, '$1');
  return s;
}

/** 纯函数 —— 扫一份「文件清单」，返回违规清单。 */
export function scanLoggingChokePoint(files) {
  const violations = [];

  for (const file of files) {
    const rawLines = file.content.split(/\r?\n/);
    const code = stripComments(file.content);
    const codeLines = code.split(/\r?\n/);

    // N1 · 唯一口子
    if (file.path !== CHOKE_POINT_FILE) {
      const idx = codeLines.findIndex((l) => /\.onRecord\b/.test(l));
      if (idx >= 0) {
        violations.push({
          id: 'N1',
          path: file.path,
          line: idx + 1,
          text: 'onRecord 只许出现在 ' + CHOKE_POINT_FILE + '（唯一口子）',
        });
      }
    }

    codeLines.forEach((text, i) => {
      // N2 · 门槛不许被抬
      if (/Logger\.root\.level\s*=/.test(text)) {
        violations.push({
          id: 'N2',
          path: file.path,
          line: i + 1,
          text: '不许抬高 Logger.root.level（会把 warning 挡在日志面之外）',
        });
      }

      // N4 · 启动期的失败不许只进控制台
      // ⚠️ **启动那一段（main.dart）面板还没装上** ⇒ ⇒ 只进控制台的失败
      // ⇒ ⇒ 用户永远拿不到 ⇒ ⇒ 那一格必须走 ErrorReporter（它会兜住）。
      if (file.path === 'main.dart' && /debugPrint\s*\(/.test(text) && /(fail|失败)/i.test(text)) {
        violations.push({
          id: 'N4',
          path: file.path,
          line: i + 1,
          text: '启动期的失败要走 ErrorReporter（不进日志面就等于用户拿不到）',
        });
      }

      // N5 · 落盘只许写 **app 私有目录**
      // ⚠️ **日志正文可能含用户内容**（聊天片段／模型名／路径）⇒ ⇒ 写到
      //    公共目录（/sdcard 之类）⇒ ⇒ **别的 App 也能读** ⇒ ⇒ 不许。
      if (/sdcard|externalStorage|getExternalStorageDirectory/i.test(text)) {
        violations.push({
          id: 'N5',
          path: file.path,
          line: i + 1,
          text: '日志落盘只许写 app 私有目录（不许 /sdcard 之类公共目录）',
        });
      }

      // N3 · 裸 print（Dart lint 自己的约定：故意打 stdout 的要写 ignore 注解）
      if (/\bprint\s*\(/.test(text) && !/debugPrint/.test(text)) {
        const around = rawLines.slice(Math.max(0, i - 2), i + 1).join('\n');
        if (!/ignore:\s*avoid_print/.test(around)) {
          violations.push({
            id: 'N3',
            path: file.path,
            line: i + 1,
            text: '失败不许只进控制台（用 ErrorReporter / package:logging；故意打 stdout 要写 ignore: avoid_print）',
          });
        }
      }
    });
  }

  return violations;
}

function walkDart(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkDart(full));
    else if (entry.name.endsWith('.dart')) out.push(full);
  }
  return out;
}

function collect(root) {
  const libDir = path.join(root, 'shadow-mobile', 'lib');
  return walkDart(libDir)
    // ⚠️ **生成面不算** —— l10n 生成文件是机器产物 ⇒ ⇒ 不拿它们判红。
    .filter((full) => !full.split(path.sep).join('/').includes('/generated/'))
    .map((full) => ({
      path: path.relative(libDir, full).split(path.sep).join('/'),
      content: fs.readFileSync(full, 'utf8'),
    }));
}

/** 判据自检 —— 每一例都同时钉「该抓的抓得到」与「不该抓的不抓」。 */
function selfTest() {
  const cases = [];
  const check = (name, fn) => {
    try {
      fn();
      cases.push({ name, ok: true });
    } catch (e) {
      cases.push({ name, ok: false, why: e.message });
    }
  };
  const expect = (cond, why) => {
    if (!cond) throw new Error(why);
  };

  check('N1 · 旁路 onRecord 抓得到', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: 'Logger.root.onRecord.listen((r) {});' },
    ]);
    expect(v.some((x) => x.id === 'N1'), '没抓到旁路');
  });
  check('N1 · 唯一口子本身不红', () => {
    const v = scanLoggingChokePoint([
      { path: CHOKE_POINT_FILE, content: 'Logger.root.onRecord.listen((r) {});' },
    ]);
    expect(v.length === 0, '唯一口子被判红了');
  });
  check('N1 · 注释里提到 onRecord 不红', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: '// 接的是 Logger.root.onRecord 那条线\nint x = 1;' },
    ]);
    expect(v.length === 0, '注释被判红了');
  });
  check('N1 · 名字里带 onRecord 的标识符不红', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: 'final a = l10n.longConversationRecording;' },
    ]);
    expect(v.length === 0, '子串误判了');
  });
  check('N2 · 抬门槛抓得到', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: 'Logger.root.level = Level.SEVERE;' },
    ]);
    expect(v.some((x) => x.id === 'N2'), '没抓到抬门槛');
  });
  check('N2 · 正常订阅不红', () => {
    const v = scanLoggingChokePoint([
      { path: CHOKE_POINT_FILE, content: 'Logger.root.onRecord.listen((r) {});' },
    ]);
    expect(v.length === 0, '正常订阅被判红了');
  });
  check('N3 · 裸 print 抓得到', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: "print('boom');" },
    ]);
    expect(v.some((x) => x.id === 'N3'), '没抓到裸 print');
  });
  check('N3 · debugPrint 不红', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: "debugPrint('boom');" },
    ]);
    expect(v.length === 0, 'debugPrint 被判红了');
  });
  check('N4 · 启动期失败只进控制台抓得到', () => {
    const v = scanLoggingChokePoint([
      { path: 'main.dart', content: "debugPrint('[ShadowApp] init failed: $e');" },
    ]);
    expect(v.some((x) => x.id === 'N4'), '没抓到启动期失败只进控制台');
  });
  check('N4 · 启动期走 ErrorReporter 不红', () => {
    const v = scanLoggingChokePoint([
      { path: 'main.dart', content: "ErrorReporter.report(tag: 'main:x', error: e);" },
    ]);
    expect(v.length === 0, '走了 ErrorReporter 却被判红');
  });
  check('N5 · 写公共目录抓得到', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: "final p = '/sdcard/shadow/log.jsonl';" },
    ]);
    expect(v.some((x) => x.id === 'N5'), '没抓到公共目录');
  });
  check('N5 · app 私有目录不红', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: 'final p = getApplicationDocumentsDirectory();' },
    ]);
    expect(v.length === 0, 'app 私有目录被判红了');
  });
  check('N3 · 带 ignore: avoid_print 的仪表打印不红', () => {
    const v = scanLoggingChokePoint([
      { path: 'lib/foo.dart', content: "// ignore: avoid_print\nprint('读数');" },
    ]);
    expect(v.length === 0, '仪表打印被判红了');
  });

  const bad = cases.filter((c) => !c.ok);
  for (const c of cases) {
    console.log((c.ok ? '✅' : '❌') + ' ' + c.name + (c.ok ? '' : ' ⇒ ⇒ ' + c.why));
  }
  console.log('');
  console.log('自检 ' + (cases.length - bad.length) + '/' + cases.length + ' ⇒ ⇒ ' +
    (bad.length === 0 ? '尺子有牙且不恒红 ✔' : '尺子坏了 ✘'));
  process.exit(bad.length === 0 ? 0 : 1);
}

function parseArgs(argv) {
  const opts = { selfTest: false, json: false, root: REPO_ROOT };
  for (const arg of argv) {
    if (arg === '--self-test') opts.selfTest = true;
    else if (arg === '--json') opts.json = true;
    else if (arg.startsWith('--root=')) opts.root = path.resolve(arg.slice('--root='.length));
    else {
      console.error('未知参数：' + arg);
      process.exit(2);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) selfTest();

  const files = collect(opts.root);
  if (files.length === 0) {
    console.error('❌ 一个 Dart 文件都没读到 ⇒ ⇒ **判不了**（不是绿）');
    process.exit(2);
  }

  const violations = scanLoggingChokePoint(files);

  if (opts.json) {
    console.log(JSON.stringify({ scanned: files.length, violations }, null, 2));
  } else {
    console.log('扫了 ' + files.length + ' 个移动端源文件；唯一口子＝' + CHOKE_POINT_FILE);
    if (violations.length === 0) {
      console.log('✅ 零违规（logging 只有一个口子 ⇒ ⇒ warning 进得去日志面）');
    } else {
      console.log('❌ ' + violations.length + ' 条红：');
      for (const v of violations) {
        console.log('   · ' + v.path + ':' + v.line + ' [' + v.id + '] ' + v.text);
      }
      console.log('');
      console.log('   （⇒ ⇒ 旁路一旦开出来，warning 就又进不了日志面 ⇒ ⇒ 用户又拿不到那个错。）');
    }
  }
  process.exit(violations.length === 0 ? 0 : 1);
}

main();
