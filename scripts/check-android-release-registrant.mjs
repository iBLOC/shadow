#!/usr/bin/env node
/**
 * **release 构建别被 dev 插件绊倒** —— 判「源码树里那份插件注册表」干不干净。
 * ============================================================================
 *
 * ## 它判哪一格
 *
 * `shadow-mobile/android/app/src/main/java/io/flutter/plugins/GeneratedPluginRegistrant.java`
 * （**生成物**，被 `shadow-mobile/android/.gitignore` 挡着 ⇒ ⇒ 不进仓）是
 * Flutter 工具写的**插件注册表** ⇒ ⇒ 而 release 构建会**编它** ⇒ ⇒
 * 里面若有一个 **dev 依赖**的插件（`integration_test` 就是）⇒ ⇒
 * `compileReleaseJavaWithJavac` 报「找不到符号」⇒ ⇒ **release 包出不来**
 * （2026-12-18 真撞：跑完 `flutter test` 紧接着出 release 包 ⇒ ⇒ 十分钟后红）。
 *
 * ⚠️ **判据认的是形状**：
 * · 「这个块在注册哪个插件」⇒ ⇒ 从注册表**自己那行** `Error registering plugin <名字>` 读；
 * · 「这个插件是不是 dev 依赖」⇒ ⇒ 从 `pubspec.yaml` 的 `dev_dependencies:` 块读。
 * ⇒ ⇒ **不靠人维护名单** ⇒ ⇒ 以后再加 dev 插件，这一格自动跟上。
 *
 * ## 用法
 *
 *   node scripts/check-android-release-registrant.mjs            # 判
 *   node scripts/check-android-release-registrant.mjs --fix      # 摘掉 dev 插件并落盘
 *   node scripts/check-android-release-registrant.mjs --self-test # 判据自检（纯函数）
 *
 * 退出码：0 = 通过；1 = 红（注册表里**有** dev 插件）；2 = **判不了**
 * （读不到注册表 —— 那说明还没生成过 ⇒ ⇒ 那一格**没验成**，不是「没问题」）。
 *
 * ## 依赖
 *
 *   - **无外部依赖**（判据逻辑在 `scripts/lib/android-release-registrant.mjs`）。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  devDependencyNames,
  judgeRegistrant,
  registeredPluginNames,
  registrantShapeIssues,
  stripDevPluginRegistrations,
} from './lib/android-release-registrant.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const REGISTRANT = join(
  ROOT,
  'shadow-mobile',
  'android',
  'app',
  'src',
  'main',
  'java',
  'io',
  'flutter',
  'plugins',
  'GeneratedPluginRegistrant.java',
);
const PUBSPEC = join(ROOT, 'shadow-mobile', 'pubspec.yaml');

const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
};
// ── 夹具（自检用）──────────────────────────────────────────────────────────
const GOOD_PUBSPEC = [
  'name: shadow_mobile',
  'dependencies:',
  '  flutter:',
  '    sdk: flutter',
  'dev_dependencies:',
  '  flutter_test:',
    '    sdk: flutter',
  '  integration_test:',
    '    sdk: flutter',
  '',
].join('\n');

const blockOf = (name, cls) =>
  [
    '    try {',
    '      flutterEngine.getPlugins().add(new ' + cls + '());',
    '    } catch (Exception e) {',
    '      Log.e(TAG, "Error registering plugin ' + name + ', ' + cls + '", e);',
    '    }',
  ].join('\n');

const GOOD_REGISTRANT = [
  'package io.flutter.plugins;',
  '',
  'public final class GeneratedPluginRegistrant {',
  '  public static void registerWith(FlutterEngine flutterEngine) {',
  blockOf('camera_android_camerax', 'io.flutter.plugins.camerax.CameraAndroidCameraxPlugin'),
  blockOf('image_picker_android', 'io.flutter.plugins.imagepicker.ImagePickerPlugin'),
  '  }',
  '}',
  '',
].join('\n');

const DIRTY_REGISTRANT = [
  'package io.flutter.plugins;',
  '',
  'public final class GeneratedPluginRegistrant {',
  '  public static void registerWith(FlutterEngine flutterEngine) {',
  blockOf('camera_android_camerax', 'io.flutter.plugins.camerax.CameraAndroidCameraxPlugin'),
  blockOf('integration_test', 'dev.flutter.plugins.integration_test.IntegrationTestPlugin'),
  '  }',
  '}',
  '',
].join('\n');
// ── 自检 ───────────────────────────────────────────────────────────────────
function selfTest() {
  let pass = 0;
  let total = 0;
  const check = (name, cond) => {
    total++;
    if (cond) {
      pass++;
      console.log('  ✅ ' + name);
    } else {
      console.log('  ❌ ' + name);
    }
  };

  const good = judgeRegistrant({ registrantText: GOOD_REGISTRANT, pubspecText: GOOD_PUBSPEC });
  check('好夹具 ⇒ 绿', good.ok === true);
  check('好夹具 ⇒ 注册表读出 2 个插件', registeredPluginNames(GOOD_REGISTRANT).length === 2);
  check('好夹具 ⇒ dev 依赖读出 2 个', devDependencyNames(GOOD_PUBSPEC).length === 2);

  // ⚠️ **变异 1**：把 dev 插件塞进去 ⇒ ⇒ 必须红 ⇒ ⇒ 这一格有牙。
  const dirty = judgeRegistrant({ registrantText: DIRTY_REGISTRANT, pubspecText: GOOD_PUBSPEC });
  check('变异 1（塞进 dev 插件）⇒ 红', dirty.ok === false);
  check('变异 1 ⇒ 点名 integration_test', dirty.devRegistered.join(',') === 'integration_test');

  // ⚠️ **变异 2**：把那个插件从 dev 依赖挪到普通依赖 ⇒ ⇒ 必须绿
  //    ⇒ ⇒ 证明判据认的是「**是不是 dev 依赖**」，不是一份硬名单。
  const movedPubspec = GOOD_PUBSPEC.replace('dev_dependencies:', 'dependencies:');
  const moved = judgeRegistrant({ registrantText: DIRTY_REGISTRANT, pubspecText: movedPubspec });
  check('变异 2（它不再是 dev 依赖）⇒ 绿', moved.ok === true);

  // ⚠️ **变异 3**：摘掉那一块 ⇒ ⇒ 必须干净 ＋ 只摘该摘的。
  const stripped = stripDevPluginRegistrations(DIRTY_REGISTRANT, ['integration_test']);
  check('变异 3（摘掉）⇒ 不再有那个块', stripped.text.includes('integration_test') === false);
  check('变异 3 ⇒ 别的插件还在', stripped.text.includes('camera_android_camerax') === true);
  check('变异 3 ⇒ removed 点名它', stripped.removed.join(',') === 'integration_test');
  const afterStrip = judgeRegistrant({ registrantText: stripped.text, pubspecText: GOOD_PUBSPEC });
  check('变异 3 ⇒ 摘完判绿', afterStrip.ok === true);

  // ⚠️ **变异 4**：形状不认识 ⇒ ⇒ **如实说**（不许悄悄写坏文件）。
  // ⚠️ 形状坏了：**认得出**是哪个插件（那行标记在）⇒ ⇒ 但**认不出**它的块
  //    （前面没有 `try {`）⇒ ⇒ 摘不掉 ⇒ ⇒ 必须**如实说**，不许悄悄写坏文件。
  const broken =
    'public final class X {\n' +
    '  void f() {\n' +
    '      Log.e(TAG, "Error registering plugin integration_test, ' +
    '          dev.flutter.plugins.integration_test.IntegrationTestPlugin", e);\n' +
    '  }\n' +
    '}\n';
  const brokenStrip = stripDevPluginRegistrations(broken, ['integration_test']);
  check('变异 4（形状不认识）⇒ unresolved 非空', brokenStrip.unresolved.length === 1);
  check('变异 4 ⇒ 不许改坏原文', brokenStrip.text === broken);

  // ⚠ **变异 5**（2026-12-19 真撞）：摘块必须**连 `try {` 一起摘掉**
  //    ⇒ ⇒ 不许留下一个**孤儿 `try {`**（那份文件 Java 编不过 ⇒ ⇒ 包出不来）。
  const strippedTries = stripped.text.split(/\r?\n/).filter((l) => l.trim() === 'try {').length;
  const strippedCatches = stripped.text.split(/\r?\n/).filter((l) => l.trim().startsWith('} catch (')).length;
  check('变异 5（摘完不留孤儿 try）⇒ try 与 catch 配平', strippedTries === strippedCatches);
  check('变异 5 ⇒ 形状判定无问题', registrantShapeIssues(stripped.text).length === 0);

  // ⚠ **变异 6**：一份**带孤儿 `try {`** 的文件 ⇒ ⇒ 判定必须红（不许放绿）。
  const orphanRegistrant = [
    'public final class GeneratedPluginRegistrant {',
    '  public static void registerWith(FlutterEngine flutterEngine) {',
    '    try {',
    '    try {',
    '      flutterEngine.getPlugins().add(new io.flutter.plugins.camerax.CameraAndroidCameraxPlugin());',
    '    } catch (Exception e) {',
    '      Log.e(TAG, "Error registering plugin camera_android_camerax, io.flutter.plugins.camerax.CameraAndroidCameraxPlugin", e);',
    '    }',
    '  }',
    '}',
    '',
  ].join('\n');
  const orphanVerdict = judgeRegistrant({ registrantText: orphanRegistrant, pubspecText: GOOD_PUBSPEC });
  check('变异 6（孤儿 try ⇒ dev 插件 0 个）', orphanVerdict.devRegistered.length === 0);
  check('变异 6 ⇒ 判定红', orphanVerdict.ok === false);
  check('变异 6 ⇒ 点名形状不配平', orphanVerdict.shapeIssues.length > 0);

  console.log('');
  console.log('自检 ' + pass + '/' + total + (pass === total ? ' ⇒ ⇒ ✅ 全过' : ' ⇒ ⇒ ❌ 有红的'));
  return pass === total ? 0 : 1;
}
if (process.argv.includes('--self-test')) {
  console.log('判据自检 —— 「release 构建别被 dev 插件绊倒」');
  process.exit(selfTest());
}

// ── 真判 ───────────────────────────────────────────────────────────────────
if (!existsSync(PUBSPEC)) {
  console.error('⚠️ 判不了：读不到 ' + PUBSPEC);
  process.exit(2);
}
if (!existsSync(REGISTRANT)) {
  console.error('⚠️ 判不了：插件注册表不在（' + REGISTRANT + '）');
  console.error('   ⇒ ⇒ 它是**生成物** ⇒ ⇒ 还没生成过 ⇒ ⇒ 那一格**没验成**（不是「没问题」）。');
  process.exit(2);
}

const pubspecText = readFileSync(PUBSPEC, 'utf8');
const registrantText = readFileSync(REGISTRANT, 'utf8');

if (process.argv.includes('--fix')) {
  const devNames = devDependencyNames(pubspecText);
  const result = stripDevPluginRegistrations(registrantText, devNames);
  if (result.unresolved.length > 0) {
    console.error('❌ 摘不掉这些 dev 插件的注册块（形状不认识）：' + result.unresolved.join(', '));
    console.error('   ⇒ ⇒ **不写盘**（不许悄悄写出一份半吊子文件）⇒ ⇒ 请手改 ' + REGISTRANT);
    process.exit(1);
  }
  if (result.removed.length === 0) {
    console.log('✅ 注册表里没有 dev 插件 ⇒ ⇒ 不用改（摘了 0 块）');
    process.exit(0);
  }
  // ⚠ **摘完的形状必须配平** —— 不然就写出一份**Java 编不过**的文件（2026-12-19 真撞）。
  const shapeIssues = registrantShapeIssues(result.text);
  if (shapeIssues.length > 0) {
    console.error('❌ 摘完之后注册块**形状不配平**：' + shapeIssues.join('；'));
    console.error('   ⇒ ⇒ **不写盘**（不许写出一份编不过的文件）⇒ ⇒ 请手改 ' + REGISTRANT);
    process.exit(1);
  }
  writeFileSync(REGISTRANT, result.text, 'utf8');
  console.log('✅ 摘掉了 ' + result.removed.length + ' 个 dev 插件的注册块：' + result.removed.join(', '));
  console.log('   ⇒ ⇒ 落盘：' + REGISTRANT);
  process.exit(0);
}

const verdict = judgeRegistrant({ registrantText, pubspecText });
console.log('插件注册表：' + REGISTRANT);
console.log('  注册插件 ' + verdict.registered.length + ' 个 ／ dev 依赖 ' + verdict.devNames.length + ' 个');
if (verdict.shapeIssues.length > 0) {
  console.error('  ❌ 注册块**形状不配平**：' + verdict.shapeIssues.join('；'));
  console.error('     ⇒ ⇒ Java 编不过（`compileReleaseJavaWithJavac` 报「缺少右花括号」）⇒ ⇒ **包出不来**');
  console.error('     ⇒ ⇒ 修法：node scripts/check-android-release-registrant.mjs --fix');
  process.exit(1);
}
if (verdict.ok) {
  console.log('  dev 插件 0 个 ⇒ ⇒ ✅ 绿（release 构建踩不到这一格）');
  process.exit(0);
}
console.error('  ❌ 注册表里有 **dev 插件**：' + verdict.devRegistered.join(', '));
console.error('     ⇒ ⇒ release 构建会在 compileReleaseJavaWithJavac 报「找不到符号」⇒ ⇒ **包出不来**');
console.error('     ⇒ ⇒ 修法：node scripts/check-android-release-registrant.mjs --fix');
process.exit(1);


