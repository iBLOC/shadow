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
 * ## 第二档（2026-12-27 加）：**判「包里的注册表在不在」**
 *
 * `--apk <包>` ⇒ ⇒ 判的是**包**，不是源码树里那份文件 ⇒ ⇒ **尺子有牙**。
 *
 * ⚠️ **为什么必须量包**（2026-12-27 MIX 4 真机实读）：出包走 `--no-pub` ⇒ ⇒
 *    `flutter_command.dart:2056` 直接 return ⇒ ⇒ `injectPlugins` 整段不跑 ⇒ ⇒
 *    **注册表从未生成** ⇒ ⇒ **26 个 Android 插件一个都没注册** ⇒ ⇒
 *    `com.github.dart_lang.jni.JniPlugin` 不注册 ⇒ ⇒ JVM 从不 attach ⇒ ⇒
 *    `package:jni` 抛 `NoJvmInstanceError` ⇒ ⇒ 界面底部红字
 *    「没存上: No JNI instance is available」＋ 日志不落盘。
 *
 * ⇒ ⇒ 而 Flutter 注册表里**每个插件一块** try/catch、每块带一句**唯一**文案
 *    `Error registering plugin <插件名>, <类名>` ⇒ ⇒ **那句话在 dex 里的存在**
 *    就是「这个插件被注册了」的物证（注册表类不在 ⇒ 一句都不会有）。
 *
 * ⚠️ **2026-12-18 那份「尺子」量的是 `classes.dex` 字节数** —— 而那个数**随依赖变**
 *    ⇒ ⇒ 缺陷包 classes.dex ＝ 10,726,856 B／27 个 dex（旧口径记的是
 *    5,226,752 B／2,657,304 B）⇒ ⇒ 旧口径既判不了红、也不该继续当尺子用。
 *
 * ## 用法
 *
 *   node scripts/check-android-release-registrant.mjs            # 判（源码树那一档）
 *   node scripts/check-android-release-registrant.mjs --fix      # 摘掉 dev 插件并落盘
 *   node scripts/check-android-release-registrant.mjs --apk <包.apk>            # 判**包**
 *   node scripts/check-android-release-registrant.mjs --apk <包.apk> --expect-from <shadow-mobile 目录>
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
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  devDependencyNames,
  judgeRegistrant,
  registeredPluginNames,
  registrantShapeIssues,
  stripDevPluginRegistrations,
} from './lib/android-release-registrant.mjs';
import { readApkPluginRegistration } from './lib/apk-dex.mjs';
import { resolveAndroidMethodChannelPlugins } from './lib/android-plugin-registrant.mjs';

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
// ── 自检用的最小 ZIP 写入器（全部 store，不压缩；零外部依赖）────────────────
function makeZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 8);
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(f.data.length, 18);
    lfh.writeUInt32LE(f.data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    chunks.push(lfh, nameBuf, f.data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt32LE(f.data.length, 20);
    cen.writeUInt32LE(f.data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + f.data.length;
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cdBuf, eocd]);
}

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

  // ⚠️ **变异 7（2026-12-27）**：「量包」那一档的夹具 ⇒ ⇒ 尺子有牙。
  const dexWithRegistrant = Buffer.from(
    'xxLio/flutter/plugins/GeneratedPluginRegistrant;yy'
    + 'Error registering plugin camera_android_camerax, io.flutter.plugins.camerax.CameraAndroidCameraxPlugin'
    + 'Error registering plugin jni, com.github.dart_lang.jni.JniPlugin'
    + 'zz',
    'latin1',
  );
  const dexWithoutRegistrant = Buffer.from(
    'xxLio/flutter/embedding/android/FlutterActivity;yy'
    + 'Lcom/github/dart_lang/jni/JniPlugin;',
    'latin1',
  );
  const goodApk = readApkPluginRegistration(makeZip([
    { name: 'classes.dex', data: dexWithRegistrant },
  ]));
  check('变异 7（有注册表的包）⇒ 认出注册表', goodApk.registrantPresent === true);
  check('变异 7 ⇒ 读出 2 个已注册插件', goodApk.registered.length === 2);
  check('变异 7 ⇒ 插件名对', goodApk.registered.includes('jni'));
  const badApk = readApkPluginRegistration(makeZip([
    { name: 'classes.dex', data: dexWithoutRegistrant },
  ]));
  check('变异 7（没注册表的包）⇒ 认出没有', badApk.registrantPresent === false);
  check('变异 7 ⇒ 已注册插件 0 个', badApk.registered.length === 0);
  const multiApk = readApkPluginRegistration(makeZip([
    { name: 'classes.dex', data: Buffer.from('noise') },
    { name: 'classes7.dex', data: dexWithRegistrant },
  ]));
  check('变异 7（多 dex 包）⇒ 照样读得到', multiApk.registrantPresent === true && multiApk.registered.length === 2);

  console.log('');
  console.log('自检 ' + pass + '/' + total + (pass === total ? ' ⇒ ⇒ ✅ 全过' : ' ⇒ ⇒ ❌ 有红的'));
  return pass === total ? 0 : 1;
}
if (process.argv.includes('--self-test')) {
  console.log('判据自检 —— 「release 构建别被 dev 插件绊倒」＋「包里的注册表在不在」');
  process.exit(selfTest());
}

// ── 第二档：判**包**（2026-12-27 加）────────────────────────────────────────
const APK = argValue('--apk');
if (APK) {
  const apkPath = isAbsolute(APK) ? APK : resolve(process.cwd(), APK);
  if (!existsSync(apkPath)) {
    console.error('⚠️ 判不了：读不到包 ' + apkPath);
    process.exit(2);
  }
  const apkBuf = readFileSync(apkPath);
  let reading;
  try {
    reading = readApkPluginRegistration(apkBuf);
  } catch (e) {
    console.error('⚠️ 判不了：这个包读不出来（' + e.message + '）');
    process.exit(2);
  }
  console.log('包：' + apkPath);
  console.log('  字节数    ：' + apkBuf.length);
  console.log('  dex 个数  ：' + reading.dexCount);
  console.log('  注册表类  ：' + (reading.registrantPresent ? '✅ 在包里' : '❌ 不在包里'));
  console.log('  注册插件  ：' + reading.registered.length + ' 个');
  if (!reading.registrantPresent) {
    console.error('');
    console.error('  ❌ **包里有插件的类，但没有注册表** ⇒ ⇒ 一个插件都没注册');
    console.error('     ⇒ ⇒ 后果：com.github.dart_lang.jni.JniPlugin 不注册 ⇒ JVM 不 attach');
    console.error('     ⇒ ⇒ ⇒ package:jni 抛 "No JNI instance is available"');
    console.error('     ⇒ ⇒ ⇒ 日志落盘／配置写盘全废（界面底部红字「没存上」）');
    console.error('     ⇒ ⇒ 修法：出包前跑 node scripts/gen-android-plugin-registrant.mjs');
    process.exit(1);
  }
  if (reading.registered.length === 0) {
    console.error('');
    console.error('  ❌ 注册表类在包里，但**一个插件都没注册** ⇒ ⇒ 那一格等于没接');
    process.exit(1);
  }
  const expectFrom = argValue('--expect-from');
  if (expectFrom) {
    const mobileDir = isAbsolute(expectFrom) ? expectFrom : resolve(ROOT, expectFrom);
    const depsPath = join(mobileDir, '.flutter-plugins-dependencies');
    if (!existsSync(depsPath)) {
      console.error('');
      console.error('⚠️ 判不了：读不到 ' + depsPath + ' ⇒ ⇒ 比对那一格没验成');
      process.exit(2);
    }
    const deps = JSON.parse(readFileSync(depsPath, 'utf8'));
    const readPubspec = (name, path) => {
      const abs = isAbsolute(path) ? path : resolve(mobileDir, path);
      const file = join(abs, 'pubspec.yaml');
      return existsSync(file) ? readFileSync(file, 'utf8') : null;
    };
    const mode = argValue('--mode', 'debug');
    const { resolved } = resolveAndroidMethodChannelPlugins(deps, readPubspec, {
      releaseMode: mode === 'release',
    });
    const expected = resolved.map((p) => p.name).sort();
    const got = new Set(reading.registered);
    const missing = expected.filter((n) => !got.has(n));
    console.log('  应注册    ：' + expected.length + ' 个（' + mode + ' 档）');
    if (missing.length) {
      console.error('');
      console.error('  ❌ 这些插件**没被注册**：' + missing.join(', '));
      process.exit(1);
    }
    console.log('  ✅ 逐条对上（' + expected.length + '/' + expected.length + '）');
  }
  console.log('');
  console.log('  ✅ 绿（注册表在包里，' + reading.registered.length + ' 个插件都注册了）');
  process.exit(0);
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


