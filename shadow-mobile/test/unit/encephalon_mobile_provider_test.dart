import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_service.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// Encephalon（大脑）嵌入式运行时的 **notifier** 单测。
///
/// 验的是「默认启动」这条产品约定：
/// - App 一起来，**没在跑** ⇒ notifier 自己把它拉起来（用户不需要去
///   设置页点「启动大脑」）；
/// - **已经在跑**（App 被系统重建后进程还在）⇒ 接管现成的，绝不重复 boot；
/// - 启动失败 ⇒ 自动重试，而不是让用户手动再点一次。
///
/// 走 MethodChannel mock —— 不需要真机，也不需要 libencephalon.so。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

  late List<MethodCall> calls;

  /// native `start` 那一次调用的时刻（2026-12-05 启动 30 秒空白那一刀
  /// 要用它钉「启动前不许读目录」的**次序**）。
  DateTime? startCallAt;

  /// 装一个假的 MethodChannel。
  ///
  /// [running] = native 那边「已经在跑」；[startOk] = start 的返回；
  /// [failFirstStarts] = 前 N 次 start 失败（用来验重试）。
  void mockChannel({
    bool running = false,
    bool startOk = true,
    int failFirstStarts = 0,
    Completer<void>? startGate,
    // 调试口「真的在监听的端口」—— null = 这个包没有调试口入口（未知方法回 null）。
    int? debugLanPort,
  }) {
    var starts = 0;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'getStatus':
          return {
            'running': running,
            'port': running ? 41234 : 0,
            'agentPort': running ? 41235 : 0,
            'healthy': running,
          };
        case 'start':
          starts += 1;
          startCallAt = DateTime.now();
          // ⚠️ startGate 用来模拟「native boot 要十几秒」⇒ ⇒ 这段时间里
          //    用户完全可以喊停 ⇒ ⇒ 那时「停」必须赢（见下面的用例）。
          if (startGate != null) await startGate.future;
          if (starts <= failFirstStarts) {
            return {'success': false, 'port': 0};
          }
          return {'success': startOk, 'port': 41234, 'agentPort': 41235};
        case 'stop':
          return true;
        case 'setLlmProvider':
          return true;
        case 'setModelRouting':
          return true;
        case 'setDebugLan':
          return true;
        case 'getDebugLanPort':
          return debugLanPort;
      }
      return null;
    });
  }

  /// 整个文件的**配置落盘目标** —— 单测里没有 `path_provider` 的平台实现
  /// ⇒ 真去调会抛 MissingPluginException ⇒ ⇒ 落盘静默失败。
  late Directory globalCfgDir;
  late File globalCfgFile;

  setUpAll(() async {
    // ⚠️ sqflite FFI —— 启动链不再读本地模型表（v2.10 之后大脑是唯一
    // 数据源），但任何残余的库读（迁移路径等）也得有个能用的实现，
    // 不能 MissingPluginException。开着无害，防的是那种漂移。
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;

    globalCfgDir = await Directory.systemTemp.createTemp('shadow-cfg-all');
    globalCfgFile = File('${globalCfgDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => globalCfgFile;
  });

  setUp(() async {
    calls = <MethodCall>[];
    startCallAt = null;

    // ⚠️⚠️ **「用户喊停」住在 AppConfigService 这个**单例**上** ⇒ `stop()`
    //    会把它置上 ⇒ ⇒ **不复位就会污染后面的用例**：它们默认期望「没喊停过」
    //    ⇒ 大脑永远起不来 ⇒ ⇒ 用例在「条件在 10s 内没成立」上红
    //    ⇒ ⇒ **失败长得像「实现坏了」**（其实是上一条用例的残留）。
    //    ⇒ 每个用例开始前都抹回 false。
    AppConfigService.configFileOverride = () async => globalCfgFile;
    await AppConfigService().setBrainStoppedByUser(false);
    // ⚠️ 调试口同理 —— 它是「把大脑敞给局域网」的开关 ⇒ 每个用例开始前抹回关。
    await AppConfigService().setDebugLan(enabled: false);
    // ⚠️ **复位必须真的生效**：落盘失败 ⇒ ⇒ `_saveConfig` 的 catch 会把内存**回滚**
    //   成上一次确认落盘的快照（那里面有「用户喊停过」）⇒ ⇒ 大脑永远起不来
    //   ⇒ ⇒ 症状长成「条件在 10s 内没成立」⇒ ⇒ **长得像实现坏了**。
    //   ⇒ ⇒ 这里直接断言它 ⇒ ⇒ 失败时把**真因**带出来（lastSaveError）。
    expect(AppConfigService().brainStoppedByUser, isFalse,
        reason: '复位没生效（落盘失败 ⇒ ⇒ 内存被回滚成上一份快照）'
            ' ⇒ ⇒ 真因：${AppConfigService().lastSaveError}');
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  tearDownAll(() async {
    AppConfigService.configFileOverride = null;
    if (globalCfgDir.existsSync()) {
      globalCfgDir.deleteSync(recursive: true);
    }
  });

  /// 造一个 notifier + 它的容器。返回容器，方便读状态与销毁。
  ProviderContainer makeContainer({
    // 大脑供应商目录（2026-11-06「大脑是唯一数据源」刀）：路由用的目录
    // **直读大脑**，不再来自本地镜像表 ⇒ 测试从这里注入。
    // ⚠️ v2.10：`modelRepositoryProvider`（本地镜像表的注入点）已随
    // 「模型管理页直读大脑目录」整刀删除 —— 那个 override 不复存在。
    List<BrainModelOption> catalog = const [],
    AppSettingsRepository? settings,
    TelencephalonClient? telencephalonClient,
    /// ⚠️ **目录读挂住**（2026-12-05 真机 30 秒空白那一刀的复现开关）——
    /// true ⇒ 这一读**永不完成** ⇒ ⇒ 复现「大脑没起来 ⇒ 目录读不通」
    /// 的形状（真机上那次是连接被拒 ⇒ 抛错；这里用挂住放大后果）。
    bool hangingCatalog = false,
    /// 目录被读的那一刻 —— 带上**那一刻 client 指向哪儿**（形状判据：
    /// 目录读必须发生在端脑面起来、client 被指过去之后）。
    void Function(String baseUrl)? onCatalogRead,
    /// 目录读**延迟**这么久才回来（复现「目录那一面慢但不是死」）。
    Duration? catalogDelay,
    /// ⚠️ **过了就绪门之后还挂着**（2026-12-05 判据 ❷ 的分辨力所在）——
    /// 这一段形状 = 「端脑面已经可应答，但启动流程还没跑完」（路由下发
    /// 那一发还没结束）⇒ ⇒ 门若等「流程跑完」就卡在这里 ⇒ ⇒ 门若等
    /// 「面可应答」就立刻放行。
    bool hangAfterGate = false,
  }) {
    // 目录被读了几次（只把**第一次**透给 [onCatalogRead]）。
    var catalogReadCount = 0;
    final container = ProviderContainer(
      overrides: [
        // 大脑供应商目录注入固定值 —— 不发 HTTP、时序确定。
        brainProviderOptionsProvider.overrideWith(
          (ref) {
            // ⚠️⚠️ **只记第一次**（2026-12-05）—— 目录可能被读两次
            //    （启动前那次 / 起完后那次）⇒ ⇒ 记最后一次会把「启动前那次」
            //    盖掉 ⇒ ⇒ 判据变成恒绿 ⇒ ⇒ 变异 2 就抓不到（真踩到过）。
            catalogReadCount += 1;
            final client = ref.read(telencephalonClientProvider);
            if (catalogReadCount == 1) onCatalogRead?.call(client.baseUrl);
            if (hangingCatalog) {
              // ⚠️ **永不完成** —— 这就是真机上「大脑没起来 ⇒ 目录读不通」
              // 的形状（挂住比抛错更狠：它会一路挂到超时）。
              return Completer<List<BrainModelOption>>().future;
            }
            final values = List<BrainModelOption>.of(catalog);
            final delay = catalogDelay;
            if (delay != null) {
              return Future<List<BrainModelOption>>.delayed(
                delay,
                () => values,
              );
            }
            // ⚠️⚠️ **这一读要过端脑 client 的就绪门**（2026-12-05）——
            //    真机上供应商目录是**经 client** 读的（`listProviders()` ⇒
            //    `_u()` ⇒ `_awaitReady()` ⇒ 就绪门）⇒ ⇒ **启动前**那次读
            //    就是在门里等自己 ⇒ ⇒ 那就是 30 秒空白那一刀的**形状**。
            //    ⇒ 这里照抄那一步（不走真网络，只等门）—— 不照抄的话，
            //    死锁在测试里根本不会发生 ⇒ ⇒ 判据会变成假绿。
            final gate = client.readinessGate;
            if (gate != null) {
              return gate().then((_) {
                if (hangAfterGate) {
                  // ⚠️ **面已经可应答了，流程却还没跑完** —— 就绪门若等的是
                  //    「流程跑完」，请求就会卡在这一段（真机 30.02 秒那一段）。
                  return Completer<List<BrainModelOption>>().future;
                }
                return values;
              });
            }
            return Future.value(values);
          },
        ),
        // 设置仓储一律换成内存版。
        //
        // ⚠️ **不能碰真库**：`flutter test` 会**并行**跑多个测试文件，而
        // 它们共用同一个 `shadow.db` 文件 ⇒ 真库的读会被别的文件的写
        // 锁住、永远不返回 ⇒ 大脑的自动启动卡在「启动中」，整个文件
        // 跟着挂掉。
        appSettingsRepositoryProvider
            .overrideWithValue(settings ?? _FakeAppSettings()),
        // 端脑 client 换成假的 —— 「叶区列表」和「下发路由」两条是
        // 纯本地的，测试里不该真发 HTTP。
        if (telencephalonClient != null)
          telencephalonClientProvider.overrideWithValue(telencephalonClient),
      ],
    );
    addTearDown(container.dispose);
    return container;
  }

  group('EncephalonMobileNotifier 默认启动', () {
    test('没在跑时会自己把大脑拉起来', () async {
      mockChannel(running: false);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      // 等自动启动跑完（getStatus → start）。
      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      expect(
        calls.any((c) => c.method == 'start'),
        isTrue,
        reason: '大脑默认启动 —— 用户不该需要去设置页点按钮',
      );
      final state = container.read(encephalonMobileProvider);
      expect(state.status, EncephalonMobileStatus.running);
      expect(state.port, 41234);
      expect(state.agentPort, 41235);
    });

    test('已经在跑时接管现成的，不重复 boot', () async {
      mockChannel(running: true);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      expect(
        calls.any((c) => c.method == 'start'),
        isFalse,
        reason: '进程里已经在跑了 —— 重复 boot 只会白占一份内存',
      );
      expect(container.read(encephalonMobileProvider).port, 41234);
    });

    test('启动失败会自动重试，重试成功就 running', () async {
      mockChannel(running: false, failFirstStarts: 1);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
        timeout: const Duration(seconds: 20),
      );

      final starts = calls.where((c) => c.method == 'start').length;
      expect(starts, 2, reason: '第一次失败后应当自动重试一次');
      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.running);
    });

    test('反复调用 ensureStarted 不会并发 boot 两次', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await Future.wait([
        notifier.ensureStarted(),
        notifier.ensureStarted(),
        notifier.ensureStarted(),
      ]);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final starts = calls.where((c) => c.method == 'start').length;
      expect(starts, 1, reason: '并发调用只该 boot 一次');
    });

    test('stop 之后可以再拉起来', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      await notifier.stop();
      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.stopped);

      // ⚠️ 这里**必须走 start()**（= 用户点「启动大脑」），不能走 ensureStarted()
      //    —— 「用户喊停」之后，自动启动入口不许违背用户的意愿
      //    （这条规则现在只有一处实现，见 ensureStarted 里的守卫）。
      await notifier.start();
      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.running);
    });
  });

  /// 「等大脑就绪」的就绪门。
  ///
  /// 嵌入式大脑启动要几秒，这期间端脑 client 还指着没人监听的默认端口
  /// ⇒ 启动期间发出的第一条消息会 connection refused。门让请求**等大脑
  /// 就绪**再发出去。
  group('EncephalonMobileNotifier 就绪门', () {
    test('门被挂到端脑 client 上了', () async {
      mockChannel(running: false);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      expect(
        container.read(telencephalonClientProvider).readinessGate,
        isNotNull,
        reason: '端脑 client 必须有就绪门 —— 否则启动期间的消息会打到一个没人监听的端口上',
      );
    });

    test('大脑没在跑时，门会把它拉起来并等它就绪', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await notifier.waitUntilReady();

      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.running);
      expect(
        calls.any((c) => c.method == 'start'),
        isTrue,
        reason: '门就该把大脑拉起来 —— 这正是「默认启动，不需要开关」',
      );
    });

    test('用户主动停掉之后，门不会偷偷把它拉回来', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      await notifier.stop();

      final startsBefore = calls.where((c) => c.method == 'start').length;

      await notifier.waitUntilReady();

      expect(
        calls.where((c) => c.method == 'start').length,
        startsBefore,
        reason: '用户刚停掉的大脑不该被门偷偷拉回来 —— 要恢复得他自己点「启动大脑」',
      );
      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.stopped);
    });

    test('点「启动大脑」之后，门又能正常等它就绪', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      await notifier.stop();
      await notifier.start();

      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.running);

      // 门这时不该再动它 —— 已经在跑了。
      final startsAfter = calls.where((c) => c.method == 'start').length;
      await notifier.waitUntilReady();
      expect(calls.where((c) => c.method == 'start').length, startsAfter);
    });
  });

  /// **「用户喊停」必须赢** —— 用户点了「停止大脑」，大脑就不该再起来。
  ///
  /// 以前这条规则**只有一半**：就绪门（waitUntilReady）守着「用户停过」，
  /// 而 ensureStarted 自己不守 ⇒ ⇒ 两个入口、两套语义 ⇒ ⇒ 迟早有一个入口
  /// 把用户刚停掉的大脑偷偷拉回来 ⇒ ⇒ 而且没人会发现（界面只写「已停止」）。
  ///
  /// ⚠️ 另外一条同族的：**启动途中**用户喊停 —— native 那次 boot 可能已经
  /// 在跑了（冷启动要十几秒）⇒ ⇒ 这时「停」必须赢 ⇒ ⇒ 否则界面说「已停止」
  /// 而大脑其实在跑 ⇒ ⇒ 「失败长得像成功」。
  group('「用户喊停」必须赢', () {
    test('用户停过之后，自动启动入口不再拉起它', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      await notifier.stop();

      final startsBefore = calls.where((c) => c.method == 'start').length;

      await notifier.ensureStarted();

      expect(
        calls.where((c) => c.method == 'start').length,
        startsBefore,
        reason: '「用户喊停」必须赢 —— 自动入口不许把它偷偷拉回来',
      );
      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.stopped);
    });

    test('但用户自己点「启动大脑」仍然能拉起来', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      await notifier.stop();
      await notifier.start();

      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.running);
      expect(
        calls.where((c) => c.method == 'start').length,
        greaterThanOrEqualTo(2),
        reason: '用户点「启动大脑」⇒ 真的要再启动一次',
      );
    });

    test('启动途中用户喊停 ⇒ 刚起来的脑必须被关掉', () async {
      final gate = Completer<void>();
      mockChannel(running: false, startGate: gate);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      // 等启动流程真的进了 native start（卡在那道门后面）。
      await _waitUntil(() => calls.any((c) => c.method == 'start'));

      // 用户在启动途中喊停（native 那次 boot 要十几秒，这段时间完全现实）。
      await notifier.stop();
      final stopsAfterUserStop =
          calls.where((c) => c.method == 'stop').length;

      // native boot 终于完成 ⇒ 大脑其实已经起来了。
      gate.complete();
      await Future<void>.delayed(const Duration(milliseconds: 200));

      expect(
        calls.where((c) => c.method == 'stop').length,
        greaterThan(stopsAfterUserStop),
        reason: '用户在启动途中喊停 ⇒ 刚起来的大脑必须被关掉 —— 否则界面说「已停止」而大脑在跑',
      );
      expect(container.read(encephalonMobileProvider).status,
          EncephalonMobileStatus.stopped);
    });

    test('用户喊停后，重试链不再继续启动', () async {
      mockChannel(running: false, failFirstStarts: 1);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      // 第一次 start 失败 ⇒ 进入 2 秒退避。
      await _waitUntil(() => calls.any((c) => c.method == 'start'));
      await notifier.stop();

      final startsAtStop = calls.where((c) => c.method == 'start').length;

      // 等过退避窗口（2s）⇒ 旧实现会在这时再试一次。
      await Future<void>.delayed(const Duration(seconds: 3));

      expect(
        calls.where((c) => c.method == 'start').length,
        startsAtStop,
        reason: '用户喊停后不该还在重试启动 —— 否则「停」只是把大脑推迟了几秒',
      );
    });
  });
  /// 「用户喊停」必须**跨 isolate** 也要赢。
  ///
  /// 真机实测（2026-11-01 17:18）：从「嵌入式大脑」页连按两次 BACK ⇒
  /// **Activity 被弹掉**（logcat: Activity onDestroy ⇒ onDetachedFromEngine）
  /// ⇒ ⇒ **新 Dart isolate** ⇒ ⇒ main() 重跑 ⇒ ⇒ main.dart:57
  /// ensureStarted() ⇒ ⇒ **15.4 秒后大脑自己回来了** ⇒ ⇒ 而「用户喊过停」
  /// 那个标记原先只是**内存里的实例字段** ⇒ ⇒ 新 isolate ⇒ **归零**。
  ///
  /// ⇒ 所以「用户喊停」必须**落盘** ⇒ ⇒ 跨 isolate 也要赢。
  group('「用户喊停」跨 isolate 也要赢', () {
    late Directory tmpDir;
    late File cfgFile;

    setUp(() async {
      tmpDir = await Directory.systemTemp.createTemp('shadow-cfg');
      cfgFile = File('${tmpDir.path}/app_config.json');
      AppConfigService.configFileOverride = () async => cfgFile;
    });

    tearDown(() async {
      // ⚠️ **必须把标记抹回去** —— AppConfigService 是**单例** ⇒
      //    标记留着会污染后面的用例（它们默认期望「没喊停过」）。
      await AppConfigService().setBrainStoppedByUser(false);
      AppConfigService.configFileOverride = null;
      if (tmpDir.existsSync()) tmpDir.deleteSync(recursive: true);
    });

    test('配置里记着「用户喊停过」⇒ 新的 isolate 不自动拉起大脑', () async {
      mockChannel(running: false);
      await cfgFile.writeAsString(jsonEncode({'brainStoppedByUser': true}));
      await AppConfigService().init();

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      // 给自动启动留出机会（它本来会立刻 getStatus → start）。
      await Future<void>.delayed(const Duration(milliseconds: 300));

      expect(
        calls.any((c) => c.method == 'start'),
        isFalse,
        reason: '用户喊过停 ⇒ 新的 isolate 也不该自己把大脑拉回来',
      );

      // 连显式的自动入口也不行 —— 只有用户点「启动大脑」才能恢复。
      await notifier.ensureStarted();
      expect(
        calls.any((c) => c.method == 'start'),
        isFalse,
        reason: '「用户喊停」必须赢 —— 自动入口不许违背用户的意愿',
      );
    });

    test('stop() 会把「用户喊停」落盘', () async {
      mockChannel(running: false);
      await AppConfigService().init();

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);
      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      await notifier.stop();

      // ⚠️ **落盘是不阻塞的**（不许挡住用户那一下 ⇒ 见 _persistBrainStoppedByUser）
      //    ⇒ ⇒ 这里要**等它落**，不能假设它已经写完了。
      await _waitUntil(() => _stopFlagPresent(cfgFile, present: true));

      final saved = jsonDecode(await cfgFile.readAsString()) as Map;
      expect(
        saved['brainStoppedByUser'],
        isTrue,
        reason: '「用户喊停」是持久偏好 —— 跨 isolate 也要赢',
      );
    });

    test('start()（用户点「启动大脑」）会抹掉「用户喊停」', () async {
      mockChannel(running: false);
      await AppConfigService().init();

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);
      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      await notifier.stop();
      await notifier.start();

      // ⚠️ 落盘是**排队**的 ⇒ ⇒ 「停 ⇒ 启」两次写入有先后 ⇒ ⇒ 等第二次落完。
      await _waitUntil(() => _stopFlagPresent(cfgFile, present: false));

      final saved = jsonDecode(await cfgFile.readAsString()) as Map;
      expect(
        saved['brainStoppedByUser'],
        isNull,
        reason: '用户明确要大脑跑起来 ⇒ 标记要抹掉 ⇒ 下次启动 App 照旧默认拉起',
      );
    });
  });

  /// 「大脑模型路由」—— **全局默认**（本地 / 云端）+ **每个叶区单独覆盖**。
  ///
  /// 关键约束：**远端引擎可以在运行时注册**（neuron 的派发表可以后加
  /// 引擎）、叶区的 `default_model` 也能随时改 ⇒ **换来源不用重启大脑**。
  group('大脑模型路由', () {
    /// 拿最后一次 `setModelRouting` 的负载（Rust 槽位）。
    Map? lastRoutingPayload() {
      final routingCalls =
          calls.where((c) => c.method == 'setModelRouting').toList();
      if (routingCalls.isEmpty) return null;
      final args = routingCalls.last.arguments as Map;
      return jsonDecode(args['json'] as String) as Map;
    }

    test('没选过时：自动用第一个可用的云端供应商', () async {
      mockChannel(running: false);

      final container = makeContainer(catalog: [_miniMax]);
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final payload = lastRoutingPayload();
      expect(payload, isNotNull, reason: '模型路由要交给大脑');
      expect(payload!['default_model'], 'MiniMax-M3');
      final providers = payload['providers'] as List;
      expect(providers.length, 1);
      final entry = providers.first as Map;
      expect(entry['base_url'], 'https://api.minimax.io/v1');
      // ⚠️ 目录是读视图 —— payload 条目**不带 api_key**（端脑按 id 解析）。
      expect(entry['id'], 'cloud_minimax');
      expect(entry.containsKey('api_key'), isFalse);
    });

    test('显式选本地 neuron ⇒ 全局默认回落本地', () async {
      mockChannel(running: false);
      final settings = _FakeAppSettings();

      final container = makeContainer(
        catalog: [_miniMax],
        settings: settings,
      );
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      await notifier.applyModelSource(BrainModelSource.localSource);

      final payload = lastRoutingPayload();
      expect(payload, isNotNull);
      expect(
        payload!['default_model'],
        isNull,
        reason: 'null = 回落本地 neuron 权重',
      );
      // 选过之后要**留下来**（下次 App 起来还是本地权重）。
      expect(settings.values[BrainModelSource.settingKey], BrainModelSource.local);
    });

    test('显式选某个云端供应商 ⇒ 用那一条', () async {
      mockChannel(running: false);
      final settings = _FakeAppSettings();

      final container = makeContainer(
        catalog: [
          _miniMax,
          const BrainModelOption(
            id: 'cloud_other',
            name: 'Other',
            model: 'other-model',
            baseUrl: 'https://example.invalid/v1',
            capability: 'llm',
          ),
        ],
        settings: settings,
      );
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      await notifier.applyModelSource(
        BrainModelSource.cloud('cloud_other'),
      );

      final payload = lastRoutingPayload();
      expect(payload!['default_model'], 'other-model');
    });

    test('per-lobe 覆盖：**只下发覆盖集合**，没点名的叶区跟随全局', () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient();

      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
      );
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      await notifier.applyLobeOverride(
        'prefrontal',
        BrainModelSource.localSource,
      );

      // 端脑面收到的是「全局默认 + 覆盖集合」：
      // prefrontal = 强制本地（null），**其它叶区根本不在这张表里** ——
      // 塞进去就把「跟随全局」钉死了，改全局默认时它们不会跟着变。
      final sent = client.applied.last;
      expect(sent['default_model'], 'MiniMax-M3');
      final lobeModels = sent['lobe_models'] as Map<String, String?>;
      expect(lobeModels, {'prefrontal': null});
      expect(
        lobeModels.containsKey('temporal'),
        isFalse,
        reason: '没被覆盖的叶区不能被钉死 —— 它要能跟着全局默认变',
      );
      expect(lobeModels.containsKey('parietal'), isFalse);
    });

    test('换路由**不重启**大脑（远端引擎可以运行时注册）', () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient();

      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
      );
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      final startsBefore = calls.where((c) => c.method == 'start').length;

      await notifier.applyModelSource(BrainModelSource.localSource);

      expect(
        calls.where((c) => c.method == 'stop'),
        isEmpty,
        reason: '路由是运行时的 —— 停大脑会让正在用的会话断掉',
      );
      expect(
        calls.where((c) => c.method == 'start').length,
        startsBefore,
        reason: '换路由不需要重启大脑',
      );
    });

    // ── 逐叶区分档覆盖（`lobe_defaults` 那张面）───────────────────────
    //
    // ⚠️ 端脑那张表是**内存态**（随 App 起停）＋**整份替换**语义 ⇒ ⇒
    // 这一组钉的是四件事：重启不丢、不抹对方、不盲发、清空真清。

    /// 预置一份已落盘的路由（模拟「用户上次在手机上配过」）。
    _FakeAppSettings settingsWith({
      Map<String, Map<String, String>> lobeCaps = const {},
      Map<String, String> caps = const {},
    }) {
      final s = _FakeAppSettings();
      s.values[BrainModelSource.routingSettingKey] = BrainModelRouting(
        lobeCapabilityOverrides: lobeCaps,
        capabilityDefaults: caps,
      ).encode();
      return s;
    }

    test('⚠️ 冷启动重放必须把 lobe_defaults 带上（否则 App 一重启，配过的叶区语音全丢）',
        () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient();
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
        settings: settingsWith(lobeCaps: const {
          'temporal': {'asr': 'whisper-model'},
        }),
      );
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      expect(
        client.appliedCapabilityDefaults,
        isNotEmpty,
        reason: '启动链要往分档默认面重放一次',
      );
      final last = client.appliedCapabilityDefaults.last;
      expect(
        (last['lobe_defaults'] as Map)['temporal'],
        {'asr': 'whisper-model'},
      );
    });

    test('⚠️ 重放是「本地 ∪ 端脑」—— 桌面矩阵卡设的格子不许被本机一次重放抹掉',
        () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient()
        ..serverLobeDefaults = const {
          // 别的客户端（桌面矩阵卡）写的，本机这份里没有。
          'prefrontal': {'tts': 'voxcpm2'},
        };
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
        settings: settingsWith(lobeCaps: const {
          'temporal': {'asr': 'whisper-model'},
        }),
      );
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final caps =
          client.appliedCapabilityDefaults.last['lobe_defaults'] as Map;
      expect(caps['temporal'], {'asr': 'whisper-model'});
      expect(
        caps['prefrontal'],
        {'tts': 'voxcpm2'},
        reason: 'PUT 是整份替换 ⇒ 发之前不把对方的格子并进来就是删别人配置',
      );
    });

    test('⚠️ 基线读不到 ⇒ 那一面本次不发（三态服务端下，盲发＝可能整张清空）',
        () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient()
        ..failCapabilityDefaults = true;
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
        settings: settingsWith(lobeCaps: const {
          'temporal': {'asr': 'whisper-model'},
        }),
      );
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      expect(
        client.appliedCapabilityDefaults,
        isEmpty,
        reason: '没有可信基线就发全量 ＋ 「出现且空表＝清空」⇒ 会删掉对方写的格子',
      );
    });

    test('⚠️ 删掉某叶区最后一格 ⇒ 发出去的是「空表」，不是省略这个字段', () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient();
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
        settings: settingsWith(lobeCaps: const {
          'temporal': {'asr': 'whisper-model'},
        }),
      );
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final ok = await notifier.applyLobeCapability('temporal', 'asr', null);
      expect(ok, isTrue);

      final last = client.appliedCapabilityDefaults.last;
      // ⚠️ 三态：**省略＝不动**、**空表＝清空**。想清空就必须把字段带出去。
      expect(
        last.containsKey('lobe_defaults'),
        isTrue,
        reason: '省略这个字段＝告诉端脑「别动那张表」⇒ 用户的删除被静默吞掉',
      );
      expect(
        last['lobe_defaults'],
        isEmpty,
        reason: '删掉最后一格 ⇒ 整个叶区退出表 ⇒ 这份就是空表',
      );
    });

    // ── 三态语义（大脑面那条 PUT 的线形）───────────────────────────────
    //
    // ⚠️ 「不动」与「清空」在载荷上必须**长得不一样** ⇒ ⇒ 键缺席 ≠ 空表。

    test('⚠️ 三态：`lobeDefaults` 缺席（null）⇒ 载荷里**不带** `lobe_defaults` 键', () async {
      // ⚠️ 这一条钉的是**三态**（大脑面那条 PUT 的语义）：
      //   · 键**缺席** ⇒ 大脑面那一格**不动**（保留原值）；
      //   · 键**出现且为空表** ⇒ **清空**那一格。
      // ⇒ ⇒ 「不动」与「清空」必须长得不一样 ⇒ ⇒ 缺席时**不许**偷偷塞一个
      // 空表（那会把对方写的格子整张清掉 ⇒ 失败长得像成功）。
      final client = _FakeTelencephalonClient();

      await client.setCapabilityDefaults(const {'asr': 'whisper-1'});

      final absent = client.appliedCapabilityDefaults.last;
      expect(
        absent.containsKey('lobe_defaults'),
        isFalse,
        reason: '缺席＝不动；塞一个空表＝清空 ⇒ 会把对方写的格子删掉',
      );
      expect(absent['defaults'], {'asr': 'whisper-1'});

      // 正控：**空表**（显式）必须**出现** ⇒ ⇒ 与「缺席」长得不一样。
      await client.setCapabilityDefaults(const {}, lobeDefaults: const {});
      final cleared = client.appliedCapabilityDefaults.last;
      expect(
        cleared.containsKey('lobe_defaults'),
        isTrue,
        reason: '空表＝清空 ⇒ 必须把这个键发出去',
      );
      expect(cleared['lobe_defaults'], isEmpty);
    });

    test('⚠️ 写之前必须先读一次大脑面基线（不盲发）', () async {
      mockChannel(running: false);
      final client = _FakeTelencephalonClient();
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: client,
        settings: settingsWith(lobeCaps: const {
          'temporal': {'asr': 'whisper-model'},
        }),
      );
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      expect(
        client.capabilityDefaultsReads,
        greaterThanOrEqualTo(1),
        reason: '写之前必须先读一次大脑面那份（/model/defaults）当合并基线',
      );
      expect(
        client.appliedCapabilityDefaults,
        isNotEmpty,
        reason: '读到基线才发 ⇒ 这一格读到了 ⇒ 就要发出去',
      );
    });
  });

  // ── 调试口（局域网 ＋ 免鉴权）───────────────────────────────────────
  //
  // ⚠️ 这一格是「把整张大脑面敞给局域网」⇒ 判据钉三件事：
  // ❶ 启动**之前**必须下发（大脑只在 start 时读它）；
  // ❷ 默认关 —— 没配过就下发「不要」；
  // ❸ 界面拿到的是**大脑读回的真值**，不是配置里的开关。
  group('调试口（局域网 ＋ 免鉴权）', () {
    test('⚠️ 默认关：启动前下发「不要」；读回「判不了」不许变成「没开」',
        () async {
      mockChannel(running: false);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final setCalls = calls.where((c) => c.method == 'setDebugLan').toList();
      expect(setCalls, isNotEmpty, reason: '调试口必须在 start 之前下发');
      expect(setCalls.first.arguments, {'enabled': false, 'port': 0});

      // ⚠️ 下发必须发生在 start **之前** —— 晚于 start 就白发了。
      final firstStart = calls.indexWhere((c) => c.method == 'start');
      final firstSet = calls.indexWhere((c) => c.method == 'setDebugLan');
      expect(
        firstSet,
        lessThan(firstStart),
        reason: '大脑只在启动时读它 ⇒ 晚于 start 的下发等于没发',
      );

      // mock 对未知方法回 null ⇒ 读回 debugLanUnsupported（「判不了」），
      // 不许是 0（「没开」）—— 两者不许同形。
      expect(
        container.read(encephalonMobileProvider).debugLanPort,
        debugLanUnsupported,
      );
    });

    test('配了开 ⇒ 下发 enabled=true + 端口；state 里是**大脑读回**的端口',
        () async {
      await AppConfigService().setDebugLan(enabled: true, port: 39999);
      mockChannel(running: false, debugLanPort: 39999);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final setCall = calls.firstWhere((c) => c.method == 'setDebugLan');
      expect(setCall.arguments, {'enabled': true, 'port': 39999});
      expect(container.read(encephalonMobileProvider).debugLanPort, 39999);

      await AppConfigService().setDebugLan(enabled: false);
    });

    test('⚠️ 改开关真的落盘；大脑在跑时不许假装已生效（要重启）', () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      final pushesBefore =
          calls.where((c) => c.method == 'setDebugLan').length;

      await notifier.setDebugLanEnabled(true, port: 39999);

      // ⚠️ 断言到**文件里**，不是只断言内存 —— 「写不进 ≠ 写进了」。
      expect(AppConfigService().debugLanEnabled, isTrue);
      expect(AppConfigService().debugLanPort, 39999);
      final raw =
          jsonDecode(globalCfgFile.readAsStringSync()) as Map<String, dynamic>;
      expect(raw['debugLanEnabled'], isTrue);
      expect(raw['debugLanPort'], 39999);

      // ⚠️ 大脑在跑 ⇒ **不许**再下发（它只在 start 时读）—— 否则界面会骗人。
      expect(
        calls.where((c) => c.method == 'setDebugLan').length,
        pushesBefore,
        reason: '在跑的时候下发等于骗人 —— 大脑不会读它，得重启',
      );

      await AppConfigService().setDebugLan(enabled: false);
    });

    test('大脑没在跑时改开关 ⇒ 顺手把槽位递下去（下次 start 就按新的来）',
        () async {
      mockChannel(running: false);

      final container = makeContainer();
      final notifier = container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );
      await notifier.stop();

      final pushesBefore =
          calls.where((c) => c.method == 'setDebugLan').length;

      await notifier.setDebugLanEnabled(true, port: 39999);

      final pushes = calls.where((c) => c.method == 'setDebugLan').toList();
      expect(pushes.length, pushesBefore + 1);
      expect(pushes.last.arguments, {'enabled': true, 'port': 39999});

      await AppConfigService().setDebugLan(enabled: false);
    });

    test('⚠️ 起失败（负数）不许被当成「没开」', () async {
      mockChannel(running: false, debugLanPort: -1);

      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).status ==
            EncephalonMobileStatus.running,
      );

      expect(container.read(encephalonMobileProvider).debugLanPort, -1);
    });
  });

  /// **启动 30 秒空白**（2026-12-05 真机取证那一刀）。
  ///
  /// 病根（真机双次冷启逐字对上）：就绪门等的是「启动流程跑完」，而启动
  /// 流程里有**一次要过就绪门的读**（大脑的供应商目录）⇒ ⇒ 那次读等**自己**
  /// ⇒ ⇒ 死锁 ⇒ ⇒ 进程起到路由下发整整 **30.02 秒**的空白（真启动只要
  /// 0.25 秒）⇒ ⇒ 死等 30 秒后那次读才超时失败 ⇒ ⇒ 目录读回来是空的 ⇒ ⇒
  /// 首帧那份路由载荷只有 **54 字节**（＝空候选逐字对上）⇒ ⇒ 注册了个寂寞。
  ///
  /// ⇒ 这一组钉三件事：
  /// ❶ **启动前不许读目录**（次序：那次读必须发生在 native start 之后）；
  /// ❷ **就绪门等的是「端脑面可应答」**，不是「启动流程跑完」（时序）；
  /// ❸ **目录读挂住不许把启动链永久拖死**（兜底超时）。
  group('启动 30 秒空白（就绪门自等待死锁）', () {
    test('❶ 启动**前**不许读供应商目录（大脑没起来之前读它必然读不通）',
        () async {
      mockChannel(running: false);
      String? catalogReadBaseUrl;
      final container = makeContainer(
        onCatalogRead: (url) => catalogReadBaseUrl = url,
        hangAfterGate: true,
      );
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(() => catalogReadBaseUrl != null);

      // ⚠️ **判据用「读的那一刻 client 指向哪儿」，不用毫秒时间戳** ——
      //    时间戳版是**微秒级竞态**（目录读与 native start 的回执可能落在
      //    同一个微秒里 ⇒ ⇒ 时而绿时而红 ⇒ ⇒ 假红；真踩到过）。
      //    ⇒ ⇒ 形状判据：端脑面起来 ⇒ client 被指过去 ⇒ **那时**的读
      //    才读得到真候选。
      expect(
        catalogReadBaseUrl,
        'http://127.0.0.1:41235',
        reason: '目录读必须发生在**端脑面起来之后**（那时 client 已经指过去）'
            ' ⇒ ⇒ 读到的才是真候选；启动**前**那次读时 client 还指着没人监听'
            ' 的默认端口 ⇒ ⇒ 必然读不通（真机 30.02 秒空白那一刀）'
            ' ⇒ ⇒ 路由必须**起完再下发**',
      );
    });

    test('❷ 就绪门等的是「端脑面可应答」，不是「启动流程跑完」', () async {
      final gate = Completer<void>();
      mockChannel(running: false, startGate: gate);
      // ⚠️ 目录这一读**要过就绪门**（真机形状：`listProviders()` ⇒
      // `_awaitReady()`）⇒ ⇒ 启动前那次读就是「在门里等自己」。
      //    ⇒ 并且**过了门还挂着** ⇒ ⇒ 造出「面已可应答、流程还没跑完」
      //    那一段 ⇒ ⇒ 门等「面」⇒ 立刻放行；门等「流程」⇒ 卡死在那一段。
      final container = makeContainer(hangAfterGate: true);
      final notifier = container.read(encephalonMobileProvider.notifier);

      // 等启动流程真的进了 native start（卡在那道门后面）。
      await _waitUntil(() => startCallAt != null);

      // 启动途中发一条请求 ⇒ 它要过就绪门。
      final ready = notifier.waitUntilReady();

      // native boot 完成 ⇒ 端脑面可应答 ⇒ 门必须**立刻**放行。
      final sw = Stopwatch()..start();
      gate.complete();
      await ready.timeout(const Duration(seconds: 10));
      sw.stop();

      expect(
        sw.elapsedMilliseconds,
        lessThan(2000),
        reason: '门等的是「面可应答」⇒ ⇒ 面一起来就该放行；'
            '若等的是「启动流程跑完」⇒ ⇒ 这里会等上那一整段挂住的目录读'
            '（真机就是这一格白等 30 秒）',
      );
    });

    test('❸ 目录读挂住不许把启动链永久拖死（兜底超时）', () async {
      mockChannel(running: false);
      final container = makeContainer(hangingCatalog: true);
      final notifier = container.read(encephalonMobileProvider.notifier);

      final started = DateTime.now();
      final ok = await notifier
          .ensureStarted()
          .timeout(const Duration(seconds: 20));

      expect(ok, isTrue,
          reason: '目录读挂住只该丢远端模型 ⇒ 不该挡住开机（本地那条路照常可用）');
      expect(
        DateTime.now().difference(started).inSeconds,
        lessThan(15),
        reason: '目录读必须带短超时 ⇒ ⇒ 挂住时启动链自己收尾，不许永久挂着',
      );
    });
  });

  /// **「大脑就绪」分级**（2026-12-06）—— 前端要看得见三层事实：
  /// ❶ 进程起来了（native boot 返回）；❷ 端脑面可应答（client 指过去了）；
  /// ❸ 远端引擎注册上了（第一条消息才打得出去）。
  ///
  /// ⇒ ⇒ 以前这三件挤在一格里（「大脑就绪」）⇒ ⇒ 界面说就绪时其实
  /// 引擎还没注册 ⇒ ⇒ 用户撞一次「no engine registered for model 'xxx'」
  /// 才知道 ⇒ ⇒ 失败长得像成功。
  group('「大脑就绪」分级（进程起来／面可应答／引擎已注册）', () {
    test('❶ 「端脑面可应答」那一格如实进 state（接管前 false ⇒ 接管后 true）',
        () async {
      final gate = Completer<void>();
      mockChannel(running: false, startGate: gate);
      final container = makeContainer();
      container.read(encephalonMobileProvider.notifier);

      // 等启动流程真的进了 native start（卡在那道门后面 ⇒ 还没接管）。
      await _waitUntil(() => calls.any((c) => c.method == 'start'));

      expect(
        container.read(encephalonMobileProvider).agentSurfaceReady,
        isFalse,
        reason: 'native boot 还没回来 ⇒ ⇒ 端脑面还接不上 ⇒ ⇒ 那一格不许先说 true'
            '（那就是「乐观的谎」）',
      );

      gate.complete();
      await _waitUntil(
        () => container.read(encephalonMobileProvider).agentSurfaceReady,
        timeout: const Duration(seconds: 20),
      );
      expect(container.read(encephalonMobileProvider).agentSurfaceReady, isTrue,
          reason: '接管完 ⇒ ⇒ 端脑面确实可应答了 ⇒ ⇒ 那一格必须如实变 true');
    });

    test('❷ 目录读得到 ⇒ 引擎注册上了（applied），且没有失败原因', () async {
      mockChannel(running: false);
      // ⚠️ **端脑面要注入假的** —— 真 client 会把下发真的发到
      // `127.0.0.1:60080`（没人监听 ⇒ connection refused ⇒ 下发失败）
      // ⇒ ⇒ 那样测的就不是「注册成功」而是「下发失败」。
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: _FakeTelencephalonClient(),
      );
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).routing.phase ==
            BrainRoutingPhase.applied,
        timeout: const Duration(seconds: 20),
      );
      expect(container.read(encephalonMobileProvider).routing.error, isNull,
          reason: '注册上了 ⇒ ⇒ 不许留一条失败原因在状态里');
    });

    test('❷-b 目录读不通 ⇒ failed ＋ 原话（不许说成 applied）', () async {
      mockChannel(running: false);
      final container = makeContainer(hangingCatalog: true);
      container.read(encephalonMobileProvider.notifier);

      await _waitUntil(
        () => container.read(encephalonMobileProvider).routing.phase ==
            BrainRoutingPhase.failed,
        timeout: const Duration(seconds: 20),
      );
      final routing = container.read(encephalonMobileProvider).routing;
      expect(routing.error, isNotNull,
          reason: '失败要说真话 —— 原因不许在服务层就被吃掉');
      expect(routing.error, contains('目录'),
          reason: '原因要带得住：得让人看得出是「供应商目录读不通」');
    });

    test('❸ 失败才出声（failed ⇒ 说；unknown／applied ⇒ 不说）', () async {
      expect(
        shouldReportRoutingFailure(const EncephalonMobileState()),
        isFalse,
        reason: '还没发过 ⇒ ⇒ 预期内 ⇒ ⇒ 不许出声（交互别加多余提示）',
      );
      expect(
        shouldReportRoutingFailure(const EncephalonMobileState(
          routing: BrainRoutingStatus(phase: BrainRoutingPhase.applied),
        )),
        isFalse,
        reason: '注册上了 ⇒ ⇒ 没话说',
      );
      expect(
        shouldReportRoutingFailure(const EncephalonMobileState(
          routing: BrainRoutingStatus(
            phase: BrainRoutingPhase.failed,
            error: '模型路由下发失败: boom',
          ),
        )),
        isTrue,
        reason: '没注册上 ⇒ ⇒ 必须说真话（用户第一条消息会失败）',
      );
    });

    /// ❹ **大脑没了 ⇒ 那两格必须跟着归零**（2026-12-06 补）。
    ///
    /// 病根：就绪信号与引擎注册结果是**跟大脑绑着的**事实 —— 大脑一没，
    /// 它们就不再成立。只复位其中一格（或两格都不复位）的后果是：
    /// · 门看到「已就绪」⇒ ⇒ 立刻放行到**死端口**（请求 connection refused）；
    /// · 界面看到「已注册」⇒ ⇒ 继续说「云端模型好着呢」⇒ ⇒ **失败长得像成功**。
    ///
    /// ⚠️ 归零要归到 `unknown`（预期内），**不是** `failed`（那是另一件事：
    /// 注册失败）⇒ ⇒ 否则用户一停大脑，对话页就冒一条红条责备他。
    test('❹ 大脑没了（非用户喊停）⇒ 那两格归零、端口清空', () async {
      mockChannel(running: true);
      final container = makeContainer(
        catalog: [_miniMax],
        telencephalonClient: _FakeTelencephalonClient(),
      );
      final notifier = container.read(encephalonMobileProvider.notifier);

      // 前置：先让大脑真的就绪且注册上（否则这条判据什么都没测到）。
      await _waitUntil(
        () =>
            container.read(encephalonMobileProvider).agentSurfaceReady &&
            container.read(encephalonMobileProvider).routing.phase ==
                BrainRoutingPhase.applied,
        timeout: const Duration(seconds: 20),
      );

      // 大脑被系统杀掉（不是用户喊停）—— 下一次刷新读到「没在跑」。
      mockChannel(running: false);
      await notifier.refreshStatus();

      final s = container.read(encephalonMobileProvider);
      expect(s.status, EncephalonMobileStatus.stopped);
      expect(s.agentSurfaceReady, isFalse,
          reason: '面没了 ⇒ ⇒ 这一格不许停在 true（门会放行到死端口）');
      expect(s.routing.phase, BrainRoutingPhase.unknown,
          reason: '脑都没了 ⇒ ⇒ 「引擎已注册」就是假话；'
              '且要归到 unknown（预期内）⇒ ⇒ 不许变成 failed 去责备用户');
      expect(s.port, isNull,
          reason: 'copyWith 对 port 走 ?? this.x ⇒ ⇒ 传 null 清不掉 ⇒ ⇒ 必须整份重建');
      expect(s.agentPort, isNull, reason: '同理——端脑面端口也不许留着旧值');
    });
  });
}

/// 配置里「用户喊停」标记在不在 —— **半截写入也不炸**。
///
/// 落盘是**不阻塞**的 ⇒ ⇒ 读的时候可能正赶上**写了一半** ⇒ ⇒ jsonDecode
/// 会抛 FormatException ⇒ ⇒ 「等条件成立」自己就红了 ⇒ ⇒ **解析失败当作
/// 「还没落好」**（继续等）。
bool _stopFlagPresent(File f, {required bool present}) {
  if (!f.existsSync()) return false;
  String text;
  try {
    text = f.readAsStringSync();
  } catch (_) {
    return false;
  }
  Map<String, dynamic> map;
  try {
    map = jsonDecode(text) as Map<String, dynamic>;
  } catch (_) {
    return false; // 半截写入 ⇒ 还没落好
  }
  return map.containsKey('brainStoppedByUser') == present;
}

/// 轮询等条件成立（最多 [timeout]）。
Future<void> _waitUntil(
  bool Function() condition, {
  Duration timeout = const Duration(seconds: 10),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (!condition()) {
    if (DateTime.now().isAfter(deadline)) {
      fail('条件在 ${timeout.inSeconds}s 内没成立');
    }
    await Future<void>.delayed(const Duration(milliseconds: 20));
  }
  // 让微任务队列排空，状态赋值真正落地。
  await Future<void>.delayed(Duration.zero);
}

/// 假的端脑 client —— 只实现「叶区列表」「下发路由」「下发分档默认」三条。
///
/// 这几条在测试里不该走真网络（纯本地状态）。
class _FakeTelencephalonClient extends TelencephalonClient {
  /// 端脑面返回的原生叶区清单。
  final List<String> lobes = const ['temporal', 'prefrontal', 'parietal'];

  /// 每次 `applyLobeModels` 收到的**整份**路由
  /// （`default_model` + `lobe_models` 覆盖集合）。
  final List<Map<String, dynamic>> applied = [];

  /// 每次 `setCapabilityDefaults` 收到的（全局默认 ＋ 逐叶区表）。
  final List<Map<String, dynamic>> appliedCapabilityDefaults = [];

  /// **大脑面当前**的两张表 —— 写路径要先读它当合并基线。
  ///
  /// ⚠️ 默认模型的**唯一真源是大脑面**（2026-11-20 用户裁决：「所有的默认
  /// 模型都在大脑配置所有的种类」）⇒ ⇒ 写路径的基线读的是
  /// [getBrainModelDefaults]（`GET /model/defaults`）⇒ ⇒ **不是**端脑那条
  /// 能力目录（那条路由已下线 ⇒ ⇒ 目录面不带默认值 ⇒ ⇒ 拿它当基线 = 读到
  /// 空表 ⇒ 失败长得像成功）。
  Map<String, String> serverDefaults = const {};
  Map<String, Map<String, String>> serverLobeDefaults = const {};

  /// true ⇒ **大脑面那份**读不通（大脑挂了 / 钥匙不对）⇒ ⇒ 写路径没有可信
  /// 基线 ⇒ ⇒ 那一面本次不发。
  ///
  /// ⚠️ 这个开关作用在 [getBrainModelDefaults] 上（它才是写路径的基线读）；
  /// 能力目录面（[getCapabilityDefaults]）与写路径基线无关 ⇒ ⇒ 不受它影响。
  bool failCapabilityDefaults = false;

  /// **写路径基线读**（`getBrainModelDefaults`）读了几次 —— 钉「不盲发」：
  /// 发之前必须读一次大脑面那份。
  int capabilityDefaultsReads = 0;

  _FakeTelencephalonClient() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<NativeLobeInfo>> listNativeLobes() async => [
        for (final name in lobes)
          NativeLobeInfo(name: name, openaiBaseUrl: 'http://127.0.0.1:1'),
      ];

  @override
  Future<Map<String, dynamic>> applyLobeModels({
    required String? defaultModel,
    required Map<String, String?> lobeModels,
    List<Map<String, String>> providers = const [],
  }) async {
    applied.add({
      'default_model': defaultModel,
      'lobe_models': Map<String, String?>.from(lobeModels),
      // ⚠️ 这一面**没有**逐叶区分档字段（多塞会被 serde 丢掉）⇒ ⇒ 记录
      // 实际发出去的东西，测试据此钉「它不在这份负载里」。
      'providers': providers,
    });
    return {'applied': lobeModels};
  }

  @override
  Future<Map<String, dynamic>> getCapabilityDefaults() async {
    // ⚠️ **能力目录面**（端脑）—— 只有词表 / engine_resolved / registered
    // ⇒ ⇒ **不带默认值**（2026-11-20 默认模型迁大脑面）⇒ ⇒ 拿它当写路径的
    // 基线 = 读到空表（失败长得像成功）。
    return {
      'capabilities': const ['llm', 'asr', 'tts', 'image_gen'],
      'engine_resolved': const ['asr', 'tts', 'image_gen'],
      'registered': const <String, List<String>>{},
    };
  }

  /// **大脑面那份**（`GET /model/defaults`）—— 默认模型的唯一真源。
  ///
  /// ⚠️ **线形＝平铺两格**：`{defaults: {…}, lobe_defaults: {…}}` ⇒ ⇒ 不是
  /// `{defaults:{defaults:{…}}, lobe_models:{lobe_models:{…}}}` 那种套两层。
  @override
  Future<Map<String, dynamic>> getBrainModelDefaults() async {
    capabilityDefaultsReads++;
    if (failCapabilityDefaults) {
      throw Exception('brain model defaults unreachable');
    }
    return {
      'defaults': Map<String, String>.from(serverDefaults),
      'lobe_defaults': {
        for (final e in serverLobeDefaults.entries)
          e.key: Map<String, String>.from(e.value),
      },
    };
  }

  @override
  Future<Map<String, dynamic>> setCapabilityDefaults(
    Map<String, String> defaults, {
    Map<String, Map<String, String>>? lobeDefaults,
  }) async {
    appliedCapabilityDefaults.add({
      'defaults': Map<String, String>.from(defaults),
      if (lobeDefaults != null)
        'lobe_defaults': {
          for (final e in lobeDefaults.entries)
            e.key: Map<String, String>.from(e.value),
        },
    });
    return {'defaults': defaults};
  }
}

/// 内存版的 App 设置仓储 —— 真库（SQLite）会跨用例串状态。
class _FakeAppSettings implements AppSettingsRepository {
  final Map<String, String> values = {};

  @override
  Future<String?> get(String key) async => values[key];

  @override
  Future<void> set(String key, String value) async {
    values[key] = value;
  }

  @override
  Future<void> remove(String key) async {
    values.remove(key);
  }
}

/// 大脑目录里的一条云端供应商（像「MiniMax token plan」那种）——
/// **读视图形状**：没有 key 字段，key 住在大脑的商店里。
const BrainModelOption _miniMax = BrainModelOption(
  id: 'cloud_minimax',
  name: 'MiniMax',
  model: 'MiniMax-M3',
  baseUrl: 'https://api.minimax.io/v1',
  capability: 'llm',
);
