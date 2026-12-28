#!/usr/bin/env node
/**
 * 闸：**位置能力（粗粒度）那一族不许漂** —— 权限面 / 线协议 / 取整口径 /
 * 能力授权 / 跨端分叉登记 / 隐私口径文档，六处**必须同时**在位。
 * ============================================================================
 *
 * ## 它守的是什么
 *
 *   ⚠️ 2026-12-28 用户拍板：**位置权限从「取 Wi-Fi 名字的附产物」升为正式能力**
 *   ⇒ ⇒ 位置这一档**只申请粗定位**（城市级／粗粒度，不做精确轨迹）
 *   ⇒ ⇒ 这条口径**要落在机器可判的地方**，不然它只是一句承诺。
 *
 *   这一族最容易出的事故有五个：
 *   ❶ **精确定位混进来** —— 某天有人为了「更准」把 FINE 加进这一档
 *      ⇒ ⇒ 用户在系统弹窗里点一次「精确位置」，隐私口径当场作废。
 *   ❷ **坐标原样出去** —— 取整那一格被摘掉 ⇒ ⇒ 精确坐标流进模型上下文与
 *      第三方（天气源）⇒ ⇒ 「最小化采集」只剩下一句口号。
 *   ❸ **线协议漂了** —— Kotlin 回包少一个键 / Dart 多认一个键
 *      ⇒ ⇒ 真机那一跳炸掉，而**编译级读数抓不到它**（形状问题编译是绿的）。
 *   ❹ **绕过能力授权** —— 位置工具不挂能力档 ⇒ ⇒ 模型能直接读位置。
 *   ❺ **悄悄分叉** —— 位置工具只在一端注册，跨端对齐闸不知情。
 *
 * ## 它怎么判（十二条）
 *
 *   L1  Manifest 必须声明**粗定位**（无版本上限）—— 位置是正式能力。
 *   L2  Manifest 里**精确定位**那条仍限在 ≤12（SSID 用途）—— 这一档不碰它。
 *   L3  Kotlin 的能力枚举必须有 LOCATION("location")（wire 与 Dart 逐字一致）。
 *   L4  Kotlin 的 requiredPermissions(LOCATION) **只**含粗定位（不许含 FINE）。
 *   L5  Kotlin 的回包形状必须是那**六个键**（与 Dart 的解析逐字对齐）。
 *   L6  Dart 的能力枚举必须有 location('location', …)（与 Kotlin 逐字一致）。
 *   L7  位置服务那一层**不许**出现任何落盘 API（最小化采集：位置从不落盘）。
 *   L8  取整那一条必须在（对外坐标是粗的）。
 *   L9  位置工具必须挂在 Capability.location 那一档（不许绕过能力授权）。
 *   L10 跨端对齐闸里必须有位置工具的**显式分叉登记**（不许悄悄分叉）。
 *   L11 隐私口径文档必须写全四条 ＋ 与国别离线判定的分工。
 *   L12 天气那一跳（get_weather）两端都必须接受经纬度 —— 链的第二跳要在。
 *
 * ## 覆盖面（写清楚，免得后来人以为它管了全仓）
 *
 *   · 只管**位置这一档**（不碰日历 / 联系人 / 短信 / 相册那一族）。
 *   · 只看**源码与文档的形状**，不跑真机 ⇒ ⇒ 真机那一格另有读数。
 *
 * ## 退出码
 *
 *   0 绿 / 1 红 / **2 判不了**（源读不到 ⇒ ⇒ ≠ 没问题）。
 *
 * 用法：
 *   node scripts/check-location-privacy.mjs
 *   node scripts/check-location-privacy.mjs --self-test
 *   node scripts/check-location-privacy.mjs --json
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

export const FILES = {
  manifest: 'shadow-mobile/android/app/src/main/AndroidManifest.xml',
  kotlin: 'shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/device/DeviceDataBridge.kt',
  dartCapability: 'shadow-mobile/lib/services/capabilities/capability.dart',
  dartLocation: 'shadow-mobile/lib/services/location/device_location_service.dart',
  dartRegistry: 'shadow-mobile/lib/services/client_tools/client_tool_registry.dart',
  desktopRegistry: 'shadow-desktop/src/lib/clientTools.ts',
  crossClientGate: 'scripts/check-client-tools.mjs',
  designDoc: 'docs/superpowers/architecture/2026-12-28-location-capability-and-weather.md',
};

export const RULE_COUNT = 12;

/** 取**第一行**含某个词的行（闸读的是「第一行出现那条权限名的行」）。 */
export function lineWith(text, needle) {
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.includes(needle)) return line;
  }
  return null;
}

/** 取某一段（从 from 到 to）—— 判「那一格里写了什么」用。 */
export function sliceBetween(text, from, to) {
  const s = String(text || '');
  const a = s.indexOf(from);
  if (a < 0) return '';
  const b = to ? s.indexOf(to, a + from.length) : -1;
  return b < 0 ? s.slice(a) : s.slice(a, b);
}

/**
 * **判读那一半（纯函数）** —— 不碰磁盘 ⇒ ⇒ 自检可以在**内存里**注入缺陷。
 */
export function evaluate(world) {
  const violations = [];
  let checks = 0;
  const fail = (kind, text) => violations.push({ kind, text });

  // ❶ Manifest：粗定位必须声明，且**没有**版本上限。
  checks++;
  {
    const line = lineWith(world.manifest, 'android.permission.ACCESS_COARSE_LOCATION');
    if (!line) {
      fail('no-coarse-permission', '❌ [L1] Manifest 里没有 ACCESS_COARSE_LOCATION ⇒ ⇒ 位置这一档没有系统权限可申请 ⇒ ⇒ 位置能力是空的');
    } else if (line.includes('maxSdkVersion')) {
      fail('coarse-capped', '❌ [L1] 粗定位那条被限了版本上限 ⇒ ⇒ Android 13+ 的设备拿不到它 ⇒ ⇒ 位置能力在现代系统上等于没有');
    }
  }

  // ❷ Manifest：精确定位那条仍限在 ≤12（SSID 用途）—— 这一档不碰它。
  checks++;
  {
    const line = lineWith(world.manifest, 'android.permission.ACCESS_FINE_LOCATION');
    if (!line) {
      fail('no-fine-line', '❌ [L2] Manifest 里没有 ACCESS_FINE_LOCATION 那一条 ⇒ ⇒ ≤12 的 Wi-Fi 名字降级路径写不进去');
    } else if (!/maxSdkVersion\s*=\s*"?32"?/.test(line)) {
      fail('fine-uncapped', '❌ [L2] ACCESS_FINE_LOCATION 没有 maxSdkVersion=32 ⇒ ⇒ Android 13+ 也会拿到精确定位权限（超出「≤12 上 SSID 用途」的范围）');
    }
  }

  // ❸ Kotlin：能力枚举里有 location。
  checks++;
  if (!/LOCATION\(\s*"location"\s*\)/.test(world.kotlin)) {
    fail('no-kotlin-capability', '❌ [L3] Kotlin 的能力枚举里没有 LOCATION("location") ⇒ ⇒ Dart 侧认的能力名在原生这一侧不存在 ⇒ ⇒ 那一跳必然失败');
  }

  // ❹ Kotlin：这一档只申请粗定位。
  checks++;
  {
    const branch = sliceBetween(world.kotlin, 'Capability.LOCATION ->', '\n    }');
    if (!branch) {
      fail('no-location-branch', '❌ [L4] Kotlin 的 requiredPermissions 里没有 LOCATION 那一格 ⇒ ⇒ 这一档要什么权限没人说得清');
    } else if (branch.includes('ACCESS_FINE_LOCATION')) {
      fail('location-asks-fine', '❌ [L4] 位置这一档申请了**精确定位** ⇒ ⇒ 「城市级／粗粒度、不做精确轨迹」当场作废 ⇒ ⇒ 精确定位权限在这一档永远不申请');
    } else if (!branch.includes('ACCESS_COARSE_LOCATION')) {
      fail('location-asks-nothing', '❌ [L4] 位置这一档要的不是粗定位 ⇒ ⇒ 要么什么都没申请，要么申请了别的 ⇒ ⇒ 口径对不上');
    }
  }

  // ❺ Kotlin：回包形状是那六个键。
  checks++;
  {
    const body = sliceBetween(world.kotlin, 'private fun getCurrentLocation', 'private fun awaitSingleFix');
    const keys = ['latitude', 'longitude', 'accuracyMeters', 'timestampMs', 'provider', 'stale'];
    const missing = keys.filter((k) => !body.includes('"' + k + '"'));
    if (missing.length > 0) {
      fail('wire-shape', '❌ [L5] getCurrentLocation 的回包少了 ' + missing.join(' / ') + ' ⇒ ⇒ 与 Dart 侧 DeviceFix.fromNative 对不上 ⇒ ⇒ 真机那一跳会炸（编译级读数抓不到形状问题）');
    }
  }

  // ❻ Dart：能力枚举里有 location（wire 逐字一致）。
  checks++;
  if (!/location\(\s*'location'\s*,/.test(world.dartCapability)) {
    fail('no-dart-capability', '❌ [L6] Dart 的能力枚举里没有 location 那一档 ⇒ ⇒ 能力档位那一层看不见位置');
  }

  // ❼ 位置服务那一层不许落盘。
  checks++;
  {
    const banned = ['SharedPreferences', 'getSharedPreferences', 'dart:io', 'path_provider', 'File(', 'writeAsString'];
    const hit = banned.filter((b) => world.dartLocation.includes(b));
    if (hit.length > 0) {
      fail('location-persisted', '❌ [L7] 位置服务那一层出现了落盘 API（' + hit.join(' / ') + '）⇒ ⇒ 「最小化采集：位置从不落盘」当场作废 ⇒ ⇒ 「清除已采集的数据」也就成了空话');
    }
  }

  // ❽ 取整那一条必须在。
  checks++;
  if (!world.dartLocation.includes('kLocationRoundingDecimals') || !world.dartLocation.includes('roundToDouble')) {
    fail('no-rounding', '❌ [L8] 位置服务里没有取整那一条 ⇒ ⇒ 对外坐标是原值 ⇒ ⇒ 精确坐标会流进模型上下文与第三方');
  }

  // ❾ 位置工具必须挂在能力档上。
  checks++;
  {
    const toolAt = world.dartRegistry.indexOf("name: 'get_current_location'");
    if (toolAt < 0) {
      fail('no-location-tool', '❌ [L9] 注册表里没有 get_current_location ⇒ ⇒ 模型没有「我在哪」这个能力');
    } else {
      const tail = world.dartRegistry.slice(toolAt, toolAt + 1200);
      if (!tail.includes('capability: Capability.location')) {
        fail('tool-bypasses-capability', '❌ [L9] get_current_location 没有挂在 Capability.location 那一档 ⇒ ⇒ 它绕开了能力授权（每次询问 / 完全访问 / 彻底关闭）⇒ ⇒ 模型能直接读位置');
      }
    }
  }

  // ❿ 跨端对齐闸里必须有显式分叉登记。
  checks++;
  {
    if (!world.crossClientGate.includes("tool: 'get_current_location'")) {
      fail('no-divergence-record', '❌ [L10] 跨端对齐闸里没有 get_current_location 的分叉登记 ⇒ ⇒ 两端悄悄分叉 ⇒ ⇒ 没人知道');
    } else if (!/get_current_location[\s\S]{0,1200}status:\s*'known-gap'/.test(world.crossClientGate)) {
      fail('divergence-not-known-gap', '❌ [L10] get_current_location 的分叉登记不是 known-gap ⇒ ⇒ 桌面端那一格还没接（第二刀）却写成「产品决定的差异」⇒ ⇒ 缺口被豁免动作抹掉了');
    }
  }

  // ⓫ 隐私口径文档：四条 ＋ 与国别离线判定的分工。
  checks++;
  {
    const doc = world.designDoc;
    const need = ['最小化采集', '用途可见', '随时可关', '可清除', '国别', '离线'];
    const missing = need.filter((k) => !doc.includes(k));
    if (missing.length > 0) {
      fail('doc-incomplete', '❌ [L11] 定案文档里缺 ' + missing.join(' / ') + ' ⇒ ⇒ 隐私口径四条没写全，或与国别离线判定的分工没写清');
    }
  }

  // ⓬ 天气那一跳：两端都必须接受经纬度（链的第二跳）。
  checks++;
  {
    const mobile = world.dartRegistry;
    const desktop = world.desktopRegistry;
    const mobileOk = /'get_weather'/.test(mobile) && /'latitude'/.test(mobile) && /'longitude'/.test(mobile);
    const desktopOk = /get_weather/.test(desktop) && /latitude/.test(desktop) && /longitude/.test(desktop);
    if (!mobileOk) {
      fail('weather-no-coords-mobile', '❌ [L12] 移动端的 get_weather 不收经纬度 ⇒ ⇒ 「取位置 → 取天气」那条链的第二跳断了');
    }
    if (!desktopOk) {
      fail('weather-no-coords-desktop', '❌ [L12] 桌面端的 get_weather 不收经纬度 ⇒ ⇒ 两端那一条链对不上（第二刀要补的就是这一格）');
    }
  }

  return { violations, checks };
}

/** 一份**处处合规**的夹具 ⇒ ⇒ 自检的基线必须是绿的。 */
export function fixture() {
  return {
    manifest:
      '<manifest>\n' +
      '  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>\n' +
      '  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="32"/>\n' +
      '</manifest>\n',
    kotlin:
      'private enum class Capability(val wire: String) {\n' +
      '    LOCATION("location");\n' +
      '}\n' +
      'private fun requiredPermissions(capability: Capability): List<String> = when (capability) {\n' +
      '        Capability.LOCATION -> listOf(Manifest.permission.ACCESS_COARSE_LOCATION)\n' +
      '    }\n' +
      'private fun getCurrentLocation(args: Map<*, *>?): Outcome {\n' +
      '        return Outcome.Ok(mapOf("latitude" to 1.0, "longitude" to 2.0, "accuracyMeters" to 3.0, "timestampMs" to 4L, "provider" to "network", "stale" to false))\n' +
      '    }\n' +
      'private fun awaitSingleFix(lm: LocationManager, timeoutMs: Long): Location? { }\n',
    dartCapability: "  location('location', '位置'),\n",
    dartLocation:
      'const int kLocationRindingDecimals = 2;\n'.replace('Rinding', 'Rounding') +
      'double _roundCoarse(double value) {\n' +
      '  return (value * factor).roundToDouble() / factor;\n' +
      '}\n',
    dartRegistry:
      "    ClientTool(\n      name: 'get_current_location',\n      capability: Capability.location,\n" +
      "      parameters: <String, dynamic>{'latitude': 1, 'longitude': 1},\n" +
      "      name: 'get_weather',\n",
    desktopRegistry: "name: 'get_weather',\nparameters: { latitude: {}, longitude: {} },\n",
    crossClientGate:
      "  {\n    tool: 'get_current_location',\n    end: 'desktop',\n    status: 'known-gap',\n    reason: '桌面端还没接',\n  },\n",
    designDoc:
      '# 位置能力与天气\n最小化采集 · 用途可见 · 随时可关 · 可清除\n' +
      '与国别离线判定的分工：边界表在大脑侧，离线判国家。\n',
  };
}

function loadWorld() {
  const world = {};
  for (const [k, rel] of Object.entries(FILES)) {
    const p = join(REPO_ROOT, rel);
    if (!existsSync(p)) return { error: '源读不到：' + rel };
    let text = null;
    try {
      text = readFileSync(p, 'utf8');
    } catch {
      return { error: '源读不到：' + rel };
    }
    world[k] = text;
  }
  return { world };
}

// ---------------------------------------------------------------------------
// 真判
// ---------------------------------------------------------------------------
function runReal(json) {
  const loaded = loadWorld();
  if (loaded.error) {
    console.error('✖ 判不了：' + loaded.error);
    process.exit(2);
  }
  const { violations, checks } = evaluate(loaded.world);
  if (json) {
    console.log(JSON.stringify({ gate: 'location-privacy', checks, violations }, null, 2));
  } else if (violations.length === 0) {
    console.log('✔ 位置能力面：' + RULE_COUNT + ' 条判据全在位（' + checks + ' 格），权限面 / 线协议 / 取整口径 / 能力授权 / 分叉登记 / 隐私口径 逐条对齐');
  } else {
    console.error('✖ 位置能力面：' + violations.length + ' 条红（' + checks + ' 格）');
    for (const v of violations) console.error('   ' + v.text);
  }
  process.exit(violations.length === 0 ? 0 : 1);
}

// ---------------------------------------------------------------------------
// 自检 —— 证明这道闸**真的会红**
// ---------------------------------------------------------------------------
function runSelfTest() {
  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? ' —— ' + detail : ''));
  };

  const base = evaluate(fixture());
  check('夹具基线全绿', base.violations.length === 0, JSON.stringify(base.violations.map((v) => v.kind)));

  const kindsOf = (w) => evaluate(w).violations.map((v) => v.kind);

  // ❶ 精确定位混进这一档 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.kotlin = w.kotlin.replace(
      'Capability.LOCATION -> listOf(Manifest.permission.ACCESS_COARSE_LOCATION)',
      'Capability.LOCATION -> listOf(Manifest.permission.ACCESS_FINE_LOCATION)',
    );
    const kinds = kindsOf(w);
    check(
      '注入「位置这一档申请精确定位」⇒ ⇒ 恰好红 L4',
      kinds.length === 1 && kinds[0] === 'location-asks-fine',
      kinds.join(','),
    );
  }

  // ❷ 粗定位被限了版本上限 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.manifest = w.manifest.replace(
      '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>',
      '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" android:maxSdkVersion="30"/>',
    );
    const kinds = kindsOf(w);
    check(
      '注入「粗定位被限版本上限」⇒ ⇒ 恰好红 L1',
      kinds.length === 1 && kinds[0] === 'coarse-capped',
      kinds.join(','),
    );
  }

  // ❸ 取整被摘掉 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.dartLocation = 'const int kLocationRoundingDecimals = 2;\n';
    const kinds = kindsOf(w);
    check(
      '注入「取整那一格被摘掉」⇒ ⇒ 恰好红 L8',
      kinds.length === 1 && kinds[0] === 'no-rounding',
      kinds.join(','),
    );
  }

  // ❹ 位置开始落盘 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.dartLocation = w.dartLocation + '\nfinal prefs = SharedPreferences;\n';
    const kinds = kindsOf(w);
    check(
      '注入「位置开始落盘」⇒ ⇒ 恰好红 L7',
      kinds.length === 1 && kinds[0] === 'location-persisted',
      kinds.join(','),
    );
  }

  // ❺ 工具绕过能力授权 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.dartRegistry = w.dartRegistry.replace('capability: Capability.location,', '');
    const kinds = kindsOf(w);
    check(
      '注入「位置工具不挂能力档」⇒ ⇒ 恰好红 L9',
      kinds.length === 1 && kinds[0] === 'tool-bypasses-capability',
      kinds.join(','),
    );
  }

  // ❻ 回包少一个键 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.kotlin = w.kotlin.replace('"stale" to false', '"stale2" to false');
    const kinds = kindsOf(w);
    check(
      '注入「回包少一个键」⇒ ⇒ 恰好红 L5',
      kinds.length === 1 && kinds[0] === 'wire-shape',
      kinds.join(','),
    );
  }

  // ❼ 悄悄分叉（跨端闸里没登记）⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.crossClientGate = 'const ALLOWED_DIVERGENCES = [];\n';
    const kinds = kindsOf(w);
    check(
      '注入「位置工具没登记分叉」⇒ ⇒ 恰好红 L10',
      kinds.length === 1 && kinds[0] === 'no-divergence-record',
      kinds.join(','),
    );
  }

  // ❽ 隐私口径文档缺一条 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.designDoc = '# 位置能力与天气\n最小化采集 · 用途可见\n国别 离线\n';
    const kinds = kindsOf(w);
    check(
      '注入「隐私口径写漏一条」⇒ ⇒ 恰好红 L11',
      kinds.length === 1 && kinds[0] === 'doc-incomplete',
      kinds.join(','),
    );
  }

  // ❾ 桌面端天气那一跳缺经纬度 ⇒ ⇒ 恰好红一条。
  {
    const w = fixture();
    w.desktopRegistry = "name: 'get_weather',\nparameters: { location: {} },\n";
    const kinds = kindsOf(w);
    check(
      '注入「桌面端天气那一跳缺经纬度」⇒ ⇒ 恰好红 L12',
      kinds.length === 1 && kinds[0] === 'weather-no-coords-desktop',
      kinds.join(','),
    );
  }

  // ❿ 两处同时坏 ⇒ ⇒ 两条（证明不是「只查第一处坏的地方」）。
  {
    const w = fixture();
    w.dartLocation = 'const int kLocationRoundingDecimals = 2;\n';
    w.manifest = w.manifest.replace(
      '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>',
      '',
    );
    const kinds = kindsOf(w);
    check(
      '注入两处坏 ⇒ ⇒ 恰好两条（不是只报一条）',
      kinds.length === 2 && kinds.includes('no-rounding') && kinds.includes('no-coarse-permission'),
      kinds.join(','),
    );
  }

  const passed = results.filter((r) => r.ok).length;
  console.log('\nself-test: ' + passed + '/' + results.length + ' PASS');
  process.exit(passed === results.length ? 0 : 1);
}

const argv = process.argv.slice(2);
if (argv.includes('--self-test')) {
  runSelfTest();
}
runReal(argv.includes('--json'));
