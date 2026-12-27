#!/usr/bin/env node
/**
 * **生成 Android 插件注册表**（`GeneratedPluginRegistrant.java`）—— 出包前必跑。
 * ============================================================================
 *
 * ## 为什么需要它
 *
 * Flutter 工具**只在本机走不通的那条路上**生成注册表：
 * `flutter build --no-pub` ⇒ `flutter_command.dart:2056` 直接 return ⇒
 * `injectPlugins` 不跑 ⇒ 注册表不存在 ⇒ **26 个插件一个都没注册** ⇒
 * ⇒ `com.github.dart_lang.jni.JniPlugin` 不注册 ⇒ JVM 不 attach ⇒
 * ⇒ `package:jni` 抛 `No JNI instance is available` ⇒
 * ⇒ 「没存上: No JNI instance is available」（2026-12-27 MIX 4 真机实读）。
 *
 * 去掉 `--no-pub` 也不通（`refreshPluginsList` → `createPluginSymlinks` 在
 * Windows 上撞 symlink 权限 ⇒ 死在 `injectPlugins` 之前）。
 *
 * ⇒ ⇒ 所以这里**按 Flutter 工具自己的模板与解析规则**把那份文件生成出来。
 *
 * ## 用法
 *
 *   node scripts/gen-android-plugin-registrant.mjs                     # debug 档，写盘
 *   node scripts/gen-android-plugin-registrant.mjs --mode release      # release 档（摘 dev 插件）
 *   node scripts/gen-android-plugin-registrant.mjs --check             # 只判不写（不一致 ⇒ EXIT=1）
 *   node scripts/gen-android-plugin-registrant.mjs --mobile-dir <dir>  # 换一份移动端源码树
 *   node scripts/gen-android-plugin-registrant.mjs --self-test         # 判据自检
 *
 * 退出码：0 = 通过；1 = 红；2 = 判不了（读不到依赖文件／插件 pubspec）。
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readAndroidPluginConfig,
  renderRegistrant,
  resolveAndroidMethodChannelPlugins,
} from './lib/android-plugin-registrant.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

const argOf = (flag, fallback = null) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
};

const MOBILE_DIR = resolve(argOf('--mobile-dir', join(ROOT, 'shadow-mobile')));
const MODE = (argOf('--mode', 'debug') === 'release') ? 'release' : 'debug';
const CHECK_ONLY = process.argv.includes('--check');
const OUT = argOf('--out', join(MOBILE_DIR, 'android', 'app', 'src', 'main', 'java', 'io', 'flutter', 'plugins', 'GeneratedPluginRegistrant.java'));
const DEPS = join(MOBILE_DIR, '.flutter-plugins-dependencies');

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex').toUpperCase();

// ── 自检 ───────────────────────────────────────────────────────────────────
function selfTest() {
  let pass = 0; let total = 0;
  const check = (name, cond) => {
    total += 1;
    if (cond) { pass += 1; console.log('  ✅ ' + name); }
    else { console.log('  ❌ ' + name); }
  };

  const pubspec = [
    'name: demo',
    'flutter:',
    '  plugin:',
    '    platforms:',
    '      android:',
    '        package: com.example.demo',
    '        pluginClass: DemoPlugin',
    '',
  ].join('\n');
  const cfg = readAndroidPluginConfig(pubspec);
  check('读出 package', cfg.package === 'com.example.demo');
  check('读出 pluginClass', cfg.pluginClass === 'DemoPlugin');

  const dartOnly = readAndroidPluginConfig([
    'flutter:',
    '  plugin:',
    '    platforms:',
    '      android:',
    '        dartPluginClass: PathProviderAndroid',
    '',
  ].join('\n'));
  check('纯 Dart 插件没有 pluginClass', dartOnly.pluginClass === null);
  check('纯 Dart 插件认出 dartPluginClass', dartOnly.dartPluginClass === 'PathProviderAndroid');

  const ffi = readAndroidPluginConfig([
    'flutter:',
    '  plugin:',
    '    platforms:',
    '      android:',
    '        ffiPlugin: true',
    '',
  ].join('\n'));
  check('ffi 插件没有 pluginClass', ffi.pluginClass === null);
  check('ffi 插件认出 ffiPlugin', ffi.ffiPlugin === true);

  const deps = {
    plugins: {
      android: [
        { name: 'a_plugin', path: '/x/a', dev_dependency: false },
        { name: 'b_dev', path: '/x/b', dev_dependency: true },
      ],
    },
  };
  const readPubspec = (name) => (name === 'a_plugin'
    ? pubspec
    : 'flutter:\n  plugin:\n    platforms:\n      android:\n        package: com.example.b\n        pluginClass: BPlugin\n');
  const debugRun = resolveAndroidMethodChannelPlugins(deps, readPubspec, { releaseMode: false });
  check('debug 档收 2 个', debugRun.resolved.length === 2);
  const releaseRun = resolveAndroidMethodChannelPlugins(deps, readPubspec, { releaseMode: true });
  check('release 档摘掉 dev 插件', releaseRun.resolved.length === 1);
  check('release 档剩下的是 a_plugin', releaseRun.resolved[0]?.name === 'a_plugin');

  const rendered = renderRegistrant([{ name: 'a_plugin', package: 'com.example.demo', class: 'DemoPlugin' }]);
  check('渲染出来有注册行', rendered.includes('new com.example.demo.DemoPlugin());'));
  check('渲染出来有错误文案', rendered.includes('Error registering plugin a_plugin, com.example.demo.DemoPlugin'));
  check('渲染出来行尾是 LF', rendered.includes('\n') && !rendered.includes('\r'));

  console.log('');
  console.log('自检 ' + pass + '/' + total + (pass === total ? ' ⇒ ⇒ ✅ 全过' : ' ⇒ ⇒ ❌ 有红的'));
  return pass === total ? 0 : 1;
}
if (process.argv.includes('--self-test')) {
  console.log('判据自检 —— 「生成 Android 插件注册表」');
  process.exit(selfTest());
}

// ── 真跑 ───────────────────────────────────────────────────────────────────
if (!existsSync(DEPS)) {
  console.error('⚠️ 判不了：读不到 ' + DEPS);
  console.error('   ⇒ ⇒ 那是 Flutter 工具写的插件依赖清单 ⇒ ⇒ 没有它就没有插件清单可读');
  console.error('   ⇒ ⇒ 修法：先让 `flutter pub get` 跑出它（或从一份可信的源码树复制）');
  process.exit(2);
}

const depsText = readFileSync(DEPS, 'utf8');
let deps;
try {
  deps = JSON.parse(depsText);
} catch (e) {
  console.error('⚠️ 判不了：' + DEPS + ' 不是合法 JSON（' + e.message + '）');
  process.exit(2);
}

const readPubspec = (name, path) => {
  const abs = isAbsolute(path) ? path : resolve(MOBILE_DIR, path);
  const file = join(abs, 'pubspec.yaml');
  if (!existsSync(file)) return null;
  return readFileSync(file, 'utf8');
};

const { resolved, skipped } = resolveAndroidMethodChannelPlugins(deps, readPubspec, {
  releaseMode: MODE === 'release',
});

if (skipped.some((s) => s.reason === 'read-pubspec-failed')) {
  const missing = skipped.filter((s) => s.reason === 'read-pubspec-failed').map((s) => s.name);
  console.error('⚠️ 判不了：这些插件的 pubspec.yaml 读不到 ⇒ ⇒ 那一格没验成：');
  for (const n of missing) console.error('   · ' + n);
  console.error('   ⇒ ⇒ **不写半吊子文件**（缺一个插件就等于少注册一个）');
  process.exit(2);
}

const text = renderRegistrant(resolved);
const digest = sha256(text);

console.log('插件注册表：' + OUT);
console.log('  档位      ：' + MODE + (MODE === 'release' ? '（摘掉 dev 插件）' : '（保留 dev 插件）'));
console.log('  注册插件  ：' + resolved.length + ' 个');
console.log('  sha256    ：' + digest);
if (skipped.length) {
  console.log('  不进注册表：' + skipped.length + ' 个');
  for (const s of skipped) console.log('    · ' + s.name + '  （' + s.reason + '）');
}

if (CHECK_ONLY) {
  if (!existsSync(OUT)) {
    console.error('  ❌ 注册表不在（' + OUT + '）');
    process.exit(1);
  }
  const current = readFileSync(OUT, 'utf8');
  if (current === text) {
    console.log('  ✅ 与盘上那份逐字节相同');
    process.exit(0);
  }
  console.error('  ❌ 与盘上那份**不一致**（盘上 sha256 ' + sha256(current) + '）');
  console.error('     ⇒ ⇒ 修法：node scripts/gen-android-plugin-registrant.mjs');
  process.exit(1);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, text, 'utf8');
console.log('  ✅ 已落盘（' + resolved.length + ' 个插件）');
