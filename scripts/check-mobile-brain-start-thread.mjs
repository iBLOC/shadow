#!/usr/bin/env node
/**
 * **阻塞 JNI 不许跑在 platform 主线程上** —— 判「起大脑那一刀在不在 IO 线程」。
 * ============================================================================
 *
 * ## 它判哪一格
 *
 * 移动端起大脑（`nativeStart`）是**同步** JNI，秒级不回 ⇒ ⇒ 跑在 MethodChannel 的
 * platform 主线程上 ＝ 主线程被占死 ⇒ ⇒ Flutter 一帧都画不出来（2026-12-19
 * 真机冷启动取证：主线程 R 态 **9.0 秒**，`am start -W` ⇒ `TotalTime 9251ms`）
 * ⇒ ⇒ 启动画面那整段时间只有原生底图那张静态的标，启动动画根本没上场。
 *
 * ⚠️ 这一格**没有任何别的测试会红** ⇒ ⇒ 回退是静默的 ⇒ ⇒ 所以要有这一道闸。
 *
 * ⚠️ **判据认的是形状**（剥掉注释之后量花括号祖先链 —— 判据本体在
 * `scripts/lib/mobile-brain-start-thread.mjs`，自检共用同一份）：
 * · K1 `"start"` 分支经 `bootBrainBlocking` 起大脑，且那个调用外面有
 *   `withContext(Dispatchers.IO) { … }`；
 * · K2 那个同步函数里真的是起大脑那三步（装权重／`.start(port`／读回钥匙）；
 * · K3 那个同步函数里**不答复**（`result.*` 属于主线程）；
 * · K4 整份 `MainActivity.kt` 里 `.start(port` 只出现在那个同步函数里；
 * · K5／K6 停大脑、infer 同一条纪律；
 * · K7 Dart 那头 `runApp` 在前、`ensureStarted` 在后（别挡住首屏）。
 *
 * ## 用法
 *
 *   node scripts/check-mobile-brain-start-thread.mjs            # 判
 *   node scripts/check-mobile-brain-start-thread.mjs --self-test # 判据自检（纯函数）
 *   node scripts/check-mobile-brain-start-thread.mjs --kotlin <kt> --dart <dart>
 *                                                                # 演练用：判别的副本
 *
 * 退出码：0 = 通过；1 = 红（有一条不成立）；2 = **判不了**（读不到源文件，或
 * 形状不认识 ⇒ ⇒ 那一格**没验成**，不是「没问题」）。
 *
 * ## 依赖
 *
 *   - **无外部依赖**（判据逻辑在 `scripts/lib/mobile-brain-start-thread.mjs`）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeBrainStartThread } from './lib/mobile-brain-start-thread.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DEFAULT_KOTLIN = join(
  ROOT,
  'shadow-mobile',
  'android',
  'app',
  'src',
  'main',
  'kotlin',
  'com',
  'ibloc',
  'shadow',
  'MainActivity.kt',
);
const DEFAULT_DART = join(ROOT, 'shadow-mobile', 'lib', 'main.dart');

const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
};

// ── 夹具（自检用）──────────────────────────────────────────────────────────
// 形状抄**真文件**（分支头／协程写法／同步函数的 try 表达式体），不是另发明一种。
const branch = (name, body) =>
  [
    '                    "' + name + '" -> {',
    ...body.split('\n').map((l) => (l === '' ? '' : '                        ' + l)),
    '                    }',
  ].join('\n');

const START_ON_IO = [
  'val port = call.argument<Int>("port") ?: 0',
  'val dataDir = call.argument<String>("dataDir")',
  'val appContext = applicationContext',
  'val secretsDir: File? = filesDir',
  'scope.launch {',
  '    val reply = withContext(Dispatchers.IO) {',
  '        bootBrainBlocking(port, dataDir, appContext, secretsDir)',
  '    }',
  '    val values = reply.values',
  '    if (values != null) {',
  '        result.success(values)',
  '    } else {',
  '        result.error(reply.errorCode ?: "START_FAILED", null, null)',
  '    }',
  '}',
].join('\n');

const INFER_ON_IO = [
  'scope.launch {',
  '    val inference = withContext(Dispatchers.IO) {',
  '        EncephalonRuntime.getInstance().infer(path, body)',
  '    }',
  '    result.success(inference)',
  '}',
].join('\n');

const STOP_ON_IO = [
  'scope.launch {',
  '    val stopped = withContext(Dispatchers.IO) {',
  '        EncephalonRuntime.getInstance().stop()',
  '    }',
  '    result.success(stopped)',
  '}',
].join('\n');

const HELPER = [
  '    private class StartReply(',
  '        val values: Map<String, Any?>? = null,',
  '        val errorCode: String? = null,',
  '    )',
  '',
  '    private fun bootBrainBlocking(',
  '        port: Int,',
  '        dataDir: String?,',
  '        appContext: Context,',
  '        secretsDir: File?,',
  '    ): StartReply = try {',
  '        val runtime = EncephalonRuntime.getInstance()',
  '        BuiltinModels.install(appContext)',
  '        val started = runtime.start(port, dataDir)',
  '        val shadowKey = HostSecrets.read(secretsDir, HostSecrets.SHADOW_KEY_FILE)',
  '        StartReply(mapOf("success" to started, "shadowKey" to shadowKey))',
  '    } catch (e: UnsatisfiedLinkError) {',
  '        StartReply(errorCode = "SO_NOT_LOADED")',
  '    } catch (e: Exception) {',
  '        StartReply(errorCode = "START_FAILED")',
  '    }',
  '',
].join('\n');

const kotlinFixture = ({ start = START_ON_IO, infer = INFER_ON_IO, stop = STOP_ON_IO, helper = HELPER } = {}) =>
  [
    'class MainActivity : FlutterActivity() {',
    '    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())',
    '',
    // ⚠️ **别家的 "stop" 分支**（真文件里 TTS／PCM 通道也有 "stop"）——
    //    闸必须锚在**大脑通道**那个 when 上；钉到这一条 ＝ 好夹具也要红。
    '    private fun setupTtsChannel(flutterEngine: FlutterEngine) {',
    '        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, TTS_CHANNEL)',
    '            .setMethodCallHandler { call, result ->',
    '                when (call.method) {',
    '                    "stop" -> {',
    '                        try {',
    '                            result.success(ttsManager?.stop())',
    '                        } catch (e: Exception) {',
    '                            result.success(false)',
    '                        }',
    '                    }',
    '                    else -> result.notImplemented()',
    '                }',
    '            }',
    '    }',
    '',
    '    private fun setupEncephalonRuntimeChannel(flutterEngine: FlutterEngine) {',
    '        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, ENCEPHALON_CHANNEL)',
    '            .setMethodCallHandler { call, result ->',
    '                when (call.method) {',
    branch('start', start),
    '',
    branch('infer', infer),
    '',
    branch('stop', stop),
    '',
    '                    else -> result.notImplemented()',
    '                }',
    '            }',
    '    }',
    '',
    helper,
    '    override fun onDestroy() {',
    '        super.onDestroy()',
    '    }',
    '}',
    '',
  ].join('\n');

const GOOD_DART = [
  'void main() async {',
  '  WidgetsFlutterBinding.ensureInitialized();',
  '  runApp(const ShadowApp());',
  '  // 放在 runApp 之后：别挡住首屏。',
  '  container.read(encephalonMobileProvider.notifier).ensureStarted();',
  '}',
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
  const ids = (verdict) => verdict.checks.filter((c) => !c.ok).map((c) => c.id).join(',');
  const judge = (kotlin, dart = GOOD_DART) => judgeBrainStartThread({ kotlin, dart });

  // ── 好夹具 ⇒ 绿，而且恰好是那 7 条 ─────────────────────────────────────
  const good = judge(kotlinFixture());
  check('好夹具 ⇒ 绿', good.ok === true && good.judgeable === true);
  check('好夹具 ⇒ 判据 7 条', good.checks.length === 7);

  // ── 块头写法变体 ⇒ 照样绿（认形状，不认排版）──────────────────────────
  const spaced = kotlinFixture({
    start: START_ON_IO.replace(
      'val reply = withContext(Dispatchers.IO) {',
      'val reply = withContext(  Dispatchers.IO\n            ) {',
    ),
  });
  check('变体（IO 那一层换行加空白）⇒ 绿', judge(spaced).ok === true);

  // ── 变异 1：IO 那一层换成 runBlocking ⇒ ⇒ 只有 K1 红 ───────────────────
  const noIo = judge(
    kotlinFixture({ start: START_ON_IO.replace('withContext(Dispatchers.IO) {', 'runBlocking {') }),
  );
  check('变异 1（起大脑不在 IO 线程）⇒ 红', noIo.ok === false && ids(noIo) === 'K1');

  // ── 变异 2：start 分支里直接起大脑、不经同步函数 ⇒ ⇒ K1 ＋ K4 红 ────────
  const direct = [
    'val runtime = EncephalonRuntime.getInstance()',
    'val started = runtime.start(port, dataDir)',
    'result.success(mapOf("success" to started))',
  ].join('\n');
  const directV = judge(kotlinFixture({ start: direct }));
  check('变异 2（分支里直接起大脑）⇒ 红', directV.ok === false && ids(directV) === 'K1,K4');

  // ── 变异 3：注释冒充 IO ⇒ ⇒ 照样红（剥注释探针）────────────────────────
  const decoy =
    [
      '// withContext(Dispatchers.IO) {',
      '// scope.launch { val reply = withContext(Dispatchers.IO) {',
    ].join('\n') + '\n' + direct;
  const decoyV = judge(kotlinFixture({ start: decoy }));
  check('变异 3（注释里写 IO）⇒ 照样红', decoyV.ok === false && ids(decoyV) === 'K1,K4');

  // ── 变异 4：同步函数里答复 ⇒ ⇒ 只有 K3 红 ───────────────────────────────
  const replies = judge(
    kotlinFixture({ helper: HELPER.replace('val started = runtime.start(port, dataDir)', 'val started = runtime.start(port, dataDir)\n        result.success(started)') }),
  );
  check('变异 4（IO 线程上答复 Dart）⇒ 红', replies.ok === false && ids(replies) === 'K3');

  // ── 变异 5：同步函数里不装权重 ⇒ ⇒ 只有 K2 红 ───────────────────────────
  const noInstall = judge(kotlinFixture({ helper: HELPER.replace('        BuiltinModels.install(appContext)\n', '') }));
  check('变异 5（同步函数里缺一步）⇒ 红', noInstall.ok === false && ids(noInstall) === 'K2');

  // ── 变异 6：别处再开一条起大脑的路 ⇒ ⇒ 只有 K4 红 ──────────────────────
  const stray = kotlinFixture().replace(
    '    override fun onDestroy() {',
    '    private fun sneak() {\n        val started = EncephalonRuntime.getInstance().start(port, dataDir)\n    }\n\n    override fun onDestroy() {',
  );
  const strayV = judge(stray);
  check('变异 6（同步函数之外起大脑）⇒ 红', strayV.ok === false && ids(strayV) === 'K4');

  // ── 变异 7：停大脑回主线程 ⇒ ⇒ 只有 K5 红 ───────────────────────────────
  const stopMain = judge(
    kotlinFixture({ stop: 'try {\n    result.success(EncephalonRuntime.getInstance().stop())\n} catch (e: Exception) {\n    result.success(false)\n}' }),
  );
  check('变异 7（停大脑回主线程）⇒ 红', stopMain.ok === false && ids(stopMain) === 'K5');

  // ── 变异 8：infer 回主线程 ⇒ ⇒ 只有 K6 红 ───────────────────────────────
  const inferMain = judge(
    kotlinFixture({ infer: 'result.success(EncephalonRuntime.getInstance().infer(path, body))' }),
  );
  check('变异 8（infer 回主线程）⇒ 红', inferMain.ok === false && ids(inferMain) === 'K6');

  // ── 变异 9：Dart 那头把起大脑挪到 runApp 前面 ⇒ ⇒ 只有 K7 红 ────────────
  const early = GOOD_DART.replace(
    '  runApp(const ShadowApp());\n  // 放在 runApp 之后：别挡住首屏。\n  container.read(encephalonMobileProvider.notifier).ensureStarted();',
    '  container.read(encephalonMobileProvider.notifier).ensureStarted();\n  runApp(const ShadowApp());',
  );
  const earlyV = judge(kotlinFixture(), early);
  check('变异 9（ensureStarted 排到 runApp 前）⇒ 红', earlyV.ok === false && ids(earlyV) === 'K7');

  // ── 变异 10：形状不认识 ⇒ ⇒ **判不了**（不许悄悄判绿）────────────────────
  const noBranch = judge(kotlinFixture().replace('"start" -> {', '"boot" -> {'));
  check(
    '变异 10（start 分支没了）⇒ 判不了',
    noBranch.ok === false && noBranch.judgeable === false && noBranch.checks[0].fatal === true,
  );

  console.log('');
  console.log('自检 ' + pass + '/' + total + (pass === total ? ' ⇒ ⇒ ✅ 全过' : ' ⇒ ⇒ ❌ 有红的'));
  return pass === total ? 0 : 1;
}
if (process.argv.includes('--self-test')) {
  console.log('判据自检 —— 「阻塞 JNI 不许跑在 platform 主线程上」');
  process.exit(selfTest());
}

// ── 真判 ───────────────────────────────────────────────────────────────────
const kotlinPath = argValue('--kotlin') || DEFAULT_KOTLIN;
const dartPath = argValue('--dart') || DEFAULT_DART;
for (const [label, p] of [
  ['MainActivity.kt', kotlinPath],
  ['main.dart', dartPath],
]) {
  if (!existsSync(p)) {
    console.error('⚠️ 判不了：读不到 ' + label + '（' + p + '）');
    process.exit(2);
  }
}

const verdict = judgeBrainStartThread({
  kotlin: readFileSync(kotlinPath, 'utf8'),
  dart: readFileSync(dartPath, 'utf8'),
});
console.log('起大脑那一刀：' + kotlinPath);
for (const c of verdict.checks) {
  console.log('  ' + (c.ok ? '✅' : '❌') + ' ' + c.id + ' —— ' + c.detail);
}
if (!verdict.judgeable) {
  console.error('  ⚠️ 形状不认识 ⇒ ⇒ 这一格**没验成**（不是「没问题」）');
  process.exit(2);
}
const passed = verdict.checks.filter((c) => c.ok).length;
console.log('  判据 ' + passed + '/' + verdict.checks.length + (verdict.ok ? ' ⇒ ⇒ ✅ 绿' : ' ⇒ ⇒ ❌ 有红的'));
process.exit(verdict.ok ? 0 : 1);
