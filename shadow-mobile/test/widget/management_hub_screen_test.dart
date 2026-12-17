import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/navigation/nav.g.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/providers/legacy_import_provider.dart';
import 'package:shadow_mobile/screens/manage/management_hub_screen.dart';
import 'package:shadow_mobile/screens/settings_screen.dart';
import 'package:shadow_mobile/services/database/database_helper.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

import 'test_helper.dart';

/// hub 计数的**零网络**替身 —— 真 HubNotifier 构造器立刻 fire
/// `loadAllCounts()`（真网络），测试的 fake-async 区里挂着不落
/// ⇒ pumpAndSettle 超时 ⇒ 覆写成空（构造器里的那次调用按 Dart 虚分派
/// 落到这里的覆写，不会碰到网络）。
class _NoNetHubNotifier extends HubNotifier {
  // ⚠️ 2026-11-28：HubNotifier 不再持有 PrefrontalClient（「记忆」卡退场
  // ⇒ 数文档那次 searchMemory 摘了）⇒ 构造不再要 client。
  _NoNetHubNotifier() : super();

  @override
  Future<void> loadAllCounts() async {}
}

/// **会数「清当前会话」被叫了几次**的替身 —— 用来钉「危险区那一格带的是
/// **真动作**」（不是一个点了没反应的按钮）。
class _RecordingChatNotifier extends MockChatNotifier {
  int resetCalls = 0;

  @override
  Future<void> reset() async {
    resetCalls += 1;
    await super.reset();
  }
}

void main() {
  testSetup();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

  /// 嵌入式大脑通道的假（镜像 agents_screen_test 的同款）——
  /// DefaultModelCard 里 `ref.read(encephalonMobileProvider.notifier)`
  /// 构造即打通道，不 mock 会 MissingPluginException。
  void mockChannel() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          switch (call.method) {
            case 'getStatus':
              return {
                'running': false,
                'port': 0,
                'agentPort': 0,
                'healthy': false,
              };
            case 'start':
              return {'success': false, 'port': 0};
            case 'stop':
              return true;
            case 'setLlmProvider':
              return true;
            case 'setModelRouting':
              return true;
          }
          return null;
        });
  }

  setUp(mockChannel);

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  setUpAll(() async {
    // 真 I/O 开库一次（fake-async 区里永远开不完）—— 与大脑页测试同款。
    await DatabaseHelper.instance.database;
  });

  // ⚠️ **先声明再引用** —— overrides 那一行要用它（analyzer 会逮到
  // 「referenced before declaration」）。
  final chatRecorder = _RecordingChatNotifier();

  // 离线的假目录：选项固定 ⇒ 首卡高度固定 ⇒ 滚动断言不依赖网络。
  final overrides = <Override>[
    // 2 条文本（capability 'llm'）＋ 1 条视觉（'vision'）—— 对话行的候选。
    brainProviderOptionsProvider.overrideWith(
      (ref) => const [
        BrainModelOption(
          id: 'cloud:deepseek',
          name: 'DeepSeek',
          model: 'deepseek-chat',
          baseUrl: 'https://api.deepseek.com/v1',
          capability: 'llm',
        ),
        BrainModelOption(
          id: 'cloud:minimax',
          name: 'MiniMax',
          model: 'MiniMax-M3',
          baseUrl: 'https://api.minimax.chat/v1',
          capability: 'llm',
        ),
        BrainModelOption(
          id: 'cloud:vlm',
          name: 'MiniMax VL',
          model: 'MiniMax-VL',
          baseUrl: 'https://api.minimax.chat/v1',
          capability: 'vision',
        ),
      ],
    ),
    // 对话档 ＋ 两档引擎档 ⇒ 分档那几行下拉，首卡更高。
    capabilityDefaultsProvider.overrideWith(
      (ref) => const CapabilityDefaultsView(
        capabilities: ['llm', 'asr', 'tts'],
        engineResolved: ['asr', 'tts'],
      ),
    ),
    capabilityOptionsProvider.overrideWith(
      (ref) => {
        'llm': const [
          CapabilityCandidateOption(
            id: 'deepseek-chat',
            label: 'deepseek-chat',
          ),
        ],
      },
    ),
    // 三个原生叶区 ⇒ 叶区段三行（直读大脑的那张清单换成固定值）。
    nativeLobesProvider.overrideWith(
      (ref) => const [
        NativeLobeInfo(name: 'prefrontal', openaiBaseUrl: ''),
        NativeLobeInfo(name: 'temporal', openaiBaseUrl: ''),
        NativeLobeInfo(name: 'parietal', openaiBaseUrl: ''),
      ],
    ),
    hubNotifierProvider.overrideWith((ref) => _NoNetHubNotifier()),
    // ⚠️ **「系统」那一档嵌的是设置页** ⇒ ⇒ 设置页里的记忆段在 initState 里
    // 真去读大脑的配置 ⇒ ⇒ 测试里永不返回 ⇒ ⇒ 停在**加载态**（不定进度条
    // ＝永远在动）⇒ ⇒ `pumpAndSettle` **必超时**。
    // ⇒ ⇒ 给一份**当场就答**的替身（见 test_helper.dart）。
    encephalonClientProvider.overrideWithValue(FakeSettingsClient()),
    // ⚠️ **「系统」那一档嵌的就是设置页** ⇒ ⇒ 旧包迁移那一段真去读盘
    //    ⇒ ⇒ fake-async 区里不落地 ⇒ ⇒ 那一格永远转圈 ⇒ ⇒ 这一档
    //    settle 不下来 ⇒ ⇒ 换成当场就答的替身。
    legacyImportServiceProvider.overrideWithValue(
      FakeLegacyImportService(),
    ),
    // 危险区那一格的**真动作**要能被数到 ⇒ ⇒ 换一支会记账的替身。
    chatProvider.overrideWith((ref) => chatRecorder),
    // ⚠️ **内存那一格是异步读的** —— 加载态是不定进度条（**永远在动**）
    // ⇒ ⇒ pumpAndSettle 会因此超时 ⇒ ⇒ 测试里直接给一个确定值（与设置页
    // 测试同款）⇒ ⇒ 否则「那一档压根建不起来」。
    systemMemoryProvider.overrideWith(
      (ref) async => SystemMemoryInfo(
        totalMb: 4096,
        usedMb: 2048,
        freeMb: 2048,
        usagePercent: 50,
      ),
    ),
  ];

  Future<void> pumpHub(WidgetTester tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: overrides,
        // ⚠️ **要装 shad 主题** —— 「系统」那一档嵌的是**设置页**，而设置页
        // 里全是 shadcn 组件 ⇒ ⇒ 没有 ShadTheme ⇒ ⇒ 它们取不到配色 ⇒ ⇒
        // 直接抛 FlutterError ⇒ ⇒ **那一档压根没建起来**（页面上一个
        // Scrollable 都没有）⇒ ⇒ **失败长得像「那一档是空的」**。
        child: withShadTheme(
          MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const ManagementHubScreen(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('ManagementHubScreen Widget Tests', () {
    testWidgets('头部与底 tab 同名 ——「能力」页不再叫 Manage', (tester) async {
      await pumpHub(tester);

      expect(find.text('Capabilities'), findsOneWidget);
      expect(find.text('Manage'), findsNothing);
    });

    testWidgets('本体／记忆／资料库三卡不在这页（都在底 tab「记忆」那一面）', (tester) async {
      // ⚠️ 2026-11-28 用户逐字：「能力页面不再需要展示本体 记忆 资料库
      // 他们呢现在都在第三个记忆选项卡内」⇒ ⇒ 记忆中心本来就有全部三块
      // （资料库①／本体图谱②／本体记忆③，memory_center_screen_test 钉着）
      // ⇒ ⇒ 能力页再摆一遍＝同一件事两个入口 ⇒ ⇒ 摘卡。
      // ⚠️ 负控要钉**三张卡的名字都不在屏上**，同时**保留的卡仍在**
      // ⇒ ⇒ 只断「摘了的」不断「留的」＝尺子看不见摘多了的情况。
      // ⚠️ 画布加高 —— 代理卡在最后一格（叶区），默认 800×600 视口外
      // Sliver 懒建 ⇒ find.text 会把「在列表里但在视口外」读成「不存在」。
      await tester.binding.setSurfaceSize(const Size(800, 1600));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await pumpHub(tester);

      final l10n = l10nOf(tester);
      // 摘掉的三张。
      expect(find.text(l10n.surfaceOntology), findsNothing);
      expect(find.text(l10n.memory), findsNothing);
      expect(find.text(l10n.libraryTitle), findsNothing);
      // 留下的卡（供应商／本地模型／MCP／技能／流程／代理）。
      // ⚠️ 2026-12-04 用户逐字：「能力模型改为本地模型」⇒ 模型卡改叫
      // 「Local models」（页面与卡同一个名字）⇒ 判据跟着翻。
      expect(find.text(l10n.providers), findsOneWidget);
      expect(find.text(l10n.modelsLocal), findsOneWidget);
      expect(find.text(l10n.mcp), findsOneWidget);
      expect(find.text(l10n.skills), findsOneWidget);
      expect(find.text(navLabel(l10n, 'surface.flows')), findsOneWidget);
      expect(find.text(l10n.agents), findsOneWidget);
      // 分区标题跟着口径走：这一段只剩叶区（Agent）了 ⇒ 不许再叫「叶区与记忆」。
      expect(find.text(l10n.capabilitySectionLobes), findsOneWidget);
      expect(l10n.capabilitySectionLobes, isNot(contains('memory')));
    });

    testWidgets('整页一条滚动物 —— 首卡滚过去之后能看到最后一行格子', (tester) async {
      // ⚠ 2026-11-23：能力页**重设计**后**变矮了**（首卡从那张高高的
      // 「默认模型」大卡换成了两张**入口卡**——它搬进 Agent 页了）
      // ⇒ ⇒ 默认 800×600 下一屏装得下 ⇒ ⇒ 「Flows 在首屏外」**不再成立**
      // ⇒ ⇒ 但这条判据要钉的是**「整页一条滚物体」**（不是两个各自为政的
      // 视口）⇒ ⇒ 把屏幕**调小**（窄屏手机）⇒ ⇒ 页面必然高过一屏
      // ⇒ ⇒ 判据的**本意**被保住，只是挪到一个必然成立的地形上。
      await tester.binding.setSurfaceSize(const Size(360, 480));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await pumpHub(tester);

      // 首卡在初始视口里。
      // ⚠ 2026-11-23：能力页**重设计**了 ⇒ ⇒ 首卡不再是那张「默认模型」大卡
      // （它**搬进**了 Agent 页 ⇒ ⇒ 只剩一份实现）⇒ ⇒ 现在首卡是
      // 「全局默认模型」那张**入口卡**（只做导航，不复制任何模型状态）。
      expect(find.text('Global default models'), findsOneWidget);
      // 最后一行格子（Flows）在首屏外 —— 旧布局里它根本滚不到（固定区
      // 把 grid 压到 0），这条同时钉住「页面总高度 > 一屏」。
      expect(find.text('Flows'), findsNothing);

      await tester.scrollUntilVisible(
        find.text('Flows'),
        300,
        scrollable: find.byType(Scrollable).first,
      );

      expect(find.text('Flows'), findsOneWidget);
      // 滚回来也通 —— 同一条滚动物，不是两个各自为政的视口。
      await tester.drag(find.byType(Scrollable).first, const Offset(0, 2000));
      await tester.pumpAndSettle();
      expect(find.text('Global default models'), findsOneWidget);
    });

    testWidgets('「系统」那一档带**危险区**（清当前会话那一格搬到了这里 ＋ 带真动作）', (
      tester,
    ) async {
      // ⚠️ 2026-11-24 用户逐字：「对话页的齿轮删除吧这里后期可能会加一个
      // 小的虚拟形象」⇒ ⇒ 对话页那枚齿轮被摘掉 ⇒ ⇒ 「清当前会话」那一格
      // 没了对话页的入口 ⇒ ⇒ **搬到这里**（同一份设置实现里的危险区）。
      // ⇒ ⇒ 这一条钉的是「搬走了 ＋ **带真动作**」⇒ ⇒ 不钉它 ⇒ ⇒ 那一格
      // 就静悄悄变成孤儿（点了没反应 ＝ 失败长得像成功）。
      await pumpHub(tester);

      final l10n = l10nOf(tester);
      await tester.tap(find.text(l10n.capabilityTabSystem));
      await tester.pumpAndSettle();

      // 危险区在最底部 ⇒ ⇒ 先滚到可见再断言。
      await tester.scrollUntilVisible(
        find.text(l10n.settingsDangerZone),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text(l10n.settingsDangerZone), findsOneWidget);
      expect(find.text(l10n.resetEngine), findsOneWidget);

      // 真动作：确认之后**真的**清当前会话。
      await tester.tap(find.text(l10n.resetEngine));
      await tester.pumpAndSettle();
      expect(find.text(l10n.resetEngineConfirmDesc), findsOneWidget);
      await tester.tap(find.text(l10n.resetEngineConfirm));
      await tester.pumpAndSettle();
      expect(chatRecorder.resetCalls, 1);
    });
  });
}
