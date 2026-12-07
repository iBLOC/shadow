import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/screens/agents_screen.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/services/database/database_helper.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/default_model_card.dart';
import 'package:shadow_mobile/widgets/brain/lobe_model_override_row.dart';
import 'package:shadow_mobile/widgets/glass_card.dart';
import 'test_helper.dart';

void main() {
  testSetup();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

  late List<MethodCall> calls;

  /// 嵌入式大脑通道的假（镜像 encephalon_mobile_page_test 的同款）——
  /// 模型覆盖下发走 `setModelRouting`，这里把它记下来供断言。
  void mockChannel() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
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

  setUp(() {
    calls = <MethodCall>[];
  });

  setUpAll(() async {
    // 真 I/O 开库一次（fake-async 区里永远开不完）—— 与大脑页测试同款。
    await DatabaseHelper.instance.database;
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  group('AgentsScreen Widget Tests', () {
    testWidgets('renders agents screen with app bar', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const AgentsScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(Scaffold), findsOneWidget);
    });

    testWidgets('shows the agents title', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const AgentsScreen(),
          ),
        ),
      );

      expect(find.text('Agents'), findsOneWidget);
    });

    testWidgets('has refresh button', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const AgentsScreen(),
          ),
        ),
      );

      expect(find.byIcon(Icons.refresh), findsOneWidget);
    });

    testWidgets('shows empty state when no agents', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const AgentsScreen(),
          ),
        ),
      );

      expect(find.byIcon(Icons.psychology_outlined), findsOneWidget);
    });
  });

  group('AgentsScreen model override (native lobe only)', () {
    // 叶区登记表：一个原生叶区（temporal）＋一个 prompt agent（writer）。
    // 供应商目录：一条 DeepSeek（capability=llm ⇒ 能当对话上游）。
    Widget buildScreen({List<BrainModelOption>? localOptions}) {
      mockChannel();
      return ProviderScope(
        overrides: [
          // 大脑目录直读 —— FutureProvider 覆盖注入，不真发 HTTP。
          brainProviderOptionsProvider.overrideWith(
            (ref) => Future.value(usableBrainOptions(_brainProviders())),
          ),
          // 本地（neuron 权重）候选 —— 同样覆盖注入（不真发 HTTP ⇒ 不留
          // 挂着的超时计时器）。
          brainLocalChatOptionsProvider.overrideWith(
            (ref) => Future.value(localOptions ?? const <BrainModelOption>[]),
          ),
          // 分档默认（哪几档按引擎 id 解析 ⇒ ⇒ 它们有 per-lobe 读者）
          // 与候选 —— 同样覆盖注入，不真发 HTTP。
          capabilityDefaultsProvider.overrideWith(
            (ref) => Future.value(
              const CapabilityDefaultsView(
                capabilities: ['llm', 'asr', 'tts', 'embedding', 'rerank'],
                engineResolved: ['asr', 'tts'],
                // ⚠️ 2026-11-21：海马体两档在 `per_lobe_capable` 里（端脑
                // 说了算）；候选取 registered 的键（注册面合成器认它）。
                perLobeCapable: [
                  'asr',
                  'tts',
                  'embedding',
                  'rerank',
                ],
                registered: {
                  'asr': ['whisper-model'],
                  'tts': <String>[],
                  'embedding': ['bge-m3'],
                  'rerank': <String>[],
                },
              ),
            ),
          ),
          capabilityOptionsProvider.overrideWith(
            (ref) => Future.value(
              capabilityOptionsByCapability(
                const {},
                const ['asr', 'tts'],
                const {
                  'asr': ['whisper-model'],
                  'tts': <String>[],
                  'embedding': ['bge-m3'],
                  'rerank': <String>[],
                },
              ),
            ),
          ),
          // 设置仓储换内存版（真库那次读是真实文件 I/O，fake-async 卡死）。
          appSettingsRepositoryProvider.overrideWithValue(_FakeAppSettings()),
          // 端脑 client 换假的 —— 叶区登记表与下发路由不真发 HTTP。
          telencephalonClientProvider.overrideWithValue(_FakeAgentClient()),
        ],
        child: MaterialApp(builder: astryxRootBuilder,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('en'),
          home: const AgentsScreen(),
        ),
      );
    }

    /// 等到条件成立 —— 叶区列表要经真异步（client → notifier → setState），
    /// pumpAndSettle 会在异步完成前提前返回（与大脑页测试同款）。
    Future<void> pumpUntil(
      WidgetTester tester,
      bool Function() condition,
    ) async {
      final deadline = DateTime.now().add(const Duration(seconds: 20));
      while (!condition()) {
        if (DateTime.now().isAfter(deadline)) {
          fail('条件在 20s 内没成立');
        }
        await tester.pump(const Duration(milliseconds: 50));
      }
      await tester.pumpAndSettle();
    }

    /// 某个叶区那张卡（按卡里的叶区名定位）。
    Finder agentCard(String lobe) => find.ancestor(
          of: find.text(lobe),
          matching: find.byType(GlassCard),
        );

    /// 某个叶区那一行的**对话**下拉（槽位表里 `llm` 那一档）。
    Finder chatDropdown(String lobe) => find.descendant(
          of: find.descendant(
            of: agentCard(lobe),
            matching: find.byType(LobeModelOverrideRow),
          ),
          matching: find.byType(DropdownButton<String>),
        );

    testWidgets('native lobe gets the override dropdown, prompt agent does not', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(tester, buildScreen());
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      expect(find.text('temporal'), findsOneWidget);
      expect(find.text('writer'), findsOneWidget);
      // 只有原生叶区有下拉 —— prompt agent 不给一个静默无效的选项。
      expect(chatDropdown('temporal'), findsOneWidget);
      expect(
        find.descendant(
          of: agentCard('writer'),
          matching: find.byType(DropdownButton<String>),
        ),
        findsNothing,
      );
    });

    // ⚠️ **海马体卡在场**（2026-11-21 这一刀）—— 它不是注册叶区、不在
    // agent 清单里，全靠端脑槽位表被看见；只按 agent 遍历 ⇒ 那张卡
    // 根本不渲染 ⇒ 用户原话「rerank embedding 模型等等都无法被选择」。
    // ⚠️ **全局默认模型是收起的可展开区**（2026-11-23）—— 那张卡很高
    // ⇒ ⇒ 常驻展开会把下面的 agent 列表顶出懒加载视口 ⇒ ⇒ 前几个 agent
    // 变成「看不见」（**失败长得像成功**：列表看着像空的）⇒ ⇒ 收着。
    testWidgets('全局默认模型在，但**默认收着**（展开才建那张卡）', (
      tester,
    ) async {
      await pumpWidgetForTest(tester, buildScreen());
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      // 入口在（标题行）—— 用户一眼能找到「全局默认模型」在哪儿。
      expect(find.text('Global default models'), findsOneWidget);
      // 卡片**不在**首屏树里 —— 收着（不占 agent 列表的视口）。
      expect(find.byType(DefaultModelCard), findsNothing);
      // 展开后才建那张卡（同一份实现，不是另一张）。
      await tester.tap(find.text('Global default models'));
      await tester.pumpAndSettle();
      expect(find.byType(DefaultModelCard), findsOneWidget);

      // 展开那张卡会去起大脑（起不来 ⇒ 2s/4s 重试）⇒ ⇒ 不冲的话测试退出
      // 时挂着 Timer，触发 pending-timer 断言（与同组其它用例同款处理）。
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
    });

    testWidgets('hippocampus card comes from the slot table, not the agent list', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(tester, buildScreen());
      await pumpUntil(
        tester,
        () => find.text('hippocampus').evaluate().isNotEmpty,
      );

      expect(find.text('hippocampus'), findsOneWidget);
      // 两档行都在（向量 ＋ 重排）——候选有没有由端脑 registered 说了算：
      // embedding 有注册候选 ⇒ 独立 label ＋ 下拉；rerank 此刻空 ⇒ 状态句
      // （档名嵌在整句里 ⇒ textContaining）。这一格钉的是**行在场**
      // （不渲染＝选不上的真身）。
      expect(find.text('Embedding'), findsWidgets);
      expect(find.textContaining('Rerank'), findsWidgets);
    });

    testWidgets('dropdown offers follow-global, a local model, and cloud options', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(tester, buildScreen(localOptions: const [
        BrainModelOption(
          id: 'local',
          name: 'qwen3-0.6b',
          model: 'qwen3-0.6b',
          baseUrl: '',
          capability: 'llm',
          isLocal: true,
          isRegistered: true,
        ),
      ]));
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      await tester.tap(chatDropdown('temporal'));
      await tester.pumpAndSettle();

      expect(find.text('Follow global').last, findsOneWidget);
      // ⚠️ **本地也按枚选**（2026-12-03）—— 本地是**那一枚枚**，不是
      // 笼统的「整个 neuron」那一项。
      expect(find.text('qwen3-0.6b').last, findsOneWidget);
      final menu =
          tester.widget<DropdownButton<String>>(chatDropdown('temporal'));
      final values = [
        for (final item in menu.items ?? const []) item?.value,
      ];
      expect(
        values,
        isNot(contains('local')),
        reason: '笼统的「整个 neuron」那一格不许再摆着',
      );
      // ⚠️ 模型级候选 ⇒ 显示名带供应商前缀（2026-12-03）。
      expect(find.text('DeepSeek · deepseek-chat').last, findsOneWidget);
    });

    testWidgets('changing override routes through applyLobeOverride', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(tester, buildScreen());
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      await tester.tap(chatDropdown('temporal'));
      await tester.pumpAndSettle();
      // ⚠️ 模型级候选 ⇒ 按显示名挑（供应商 · 模型）。
      await tester.tap(find.text('DeepSeek · deepseek-chat').last);
      await tester.pumpAndSettle();

      // 下发链真的走了一遍（大脑下次启动读的路由槽位被写入）。
      expect(
        calls.any((c) => c.method == 'setModelRouting'),
        isTrue,
        reason: '模型覆盖必须经 setModelRouting 落到 Rust 侧槽位',
      );
      // 结果要说出来（成功或失败都有反馈，不静默）。
      expect(find.byType(SnackBar), findsOneWidget);

      // 把启动重试的退避定时器冲干净（start 假失败 ⇒ 2s/4s 重试 ⇒ 3 次
      // 后放弃）—— 不冲的话测试退出时挂着 Timer，触发 pending-timer 断言
      // （与大脑页测试 startFails 分支同款处理）。
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
    });
  });
}

// ── 测试替身 ─────────────────────────────────────────────────────────

/// 大脑供应商目录里的一条（DeepSeek 形状，capability=llm ⇒ 可当对话上游）。
List<RegisteredProvider> _brainProviders() => [
      RegisteredProvider(
        id: 'deepseek',
        name: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiStandard: 'openai',
        enabled: true,
        selectedModel: 'deepseek-chat',
        models: [
          RegisteredModel(
            id: 'deepseek-chat',
            name: 'deepseek-chat',
            capability: 'llm',
          ),
        ],
      ),
    ];

/// 端脑 client 的假：叶区登记表给一个原生叶区＋一个 prompt agent。
class _FakeAgentClient extends TelencephalonClient {
  _FakeAgentClient() : super(baseUrl: 'http://127.0.0.1:1');

  LobeInfo _lobe(String name, String kind) => LobeInfo(
        name: name,
        kind: kind,
        url: '',
        enabled: true,
        skills: const [],
        agentCard: AgentCard(
          name: name,
          description: '',
          version: '0',
          url: '',
          inputModalities: const ['text'],
          outputModalities: const ['text'],
          capabilities: const [],
        ),
        healthStatus: 'healthy',
      );

  @override
  Future<AgentsResponse> listAgents() async => AgentsResponse(
        telencephalonId: 'e2e',
        instanceName: 'test',
        defaultAgent: 'temporal',
        agents: [
          _lobe('temporal', 'native'),
          _lobe('writer', 'prompt'),
        ],
      );

  @override
  Future<List<RegisteredProvider>> listProviders() async => _brainProviders();

  /// 端脑的**叶区模型槽位表**（逐叶区：哪个叶区要哪几档模型）。
  ///
  /// ⚠️ 颞叶要对话 ＋ 语音识别 ＋ 语音合成 ⇒ ⇒ 那张卡上**三行**（三个
  /// 下拉）；翻译那一档端脑**不消费** per-lobe 覆盖 ⇒ ⇒ 只给一句说明，
  /// **没有下拉**。
  @override
  Future<Map<String, dynamic>> getLobeModelSlots() async => {
        'lobes': [
          {
            'name': 'temporal',
            'description': 'Conversation / chat',
            'slots': [
              {
                'type': 'llm',
                'required': true,
                'fallback': null,
                'input': ['text'],
                'output': ['text'],
              },
              {
                'type': 'asr',
                'required': true,
                'fallback': null,
                'input': ['audio'],
                'output': ['text'],
              },
              {
                'type': 'tts',
                'required': true,
                'fallback': null,
                'input': ['text'],
                'output': ['audio'],
              },
              {
                'type': 'translation',
                'required': false,
                'fallback': 'llm',
                'input': ['text'],
                'output': ['text'],
              },
            ],
          },
          // ⚠️ **海马体只在槽位表里**（它不是注册叶区、不在 agent 清单）——
          // 2026-11-21 这一刀起，界面要照槽位表给它一张卡（用户原话
          // 「rerank embedding 模型等等都无法被选择」；夹具键叫 `type`＝线上形状）。
          {
            'name': 'hippocampus',
            'description': 'Long-term memory: vector retrieval + rerank',
            'slots': [
              {
                'type': 'embedding',
                'required': true,
                'fallback': null,
                'input': ['text'],
                'output': ['text'],
              },
              {
                'type': 'rerank',
                'required': true,
                'fallback': null,
                'input': ['text'],
                'output': ['text'],
              },
            ],
          },
        ],
      };

  @override
  Future<Map<String, dynamic>> applyLobeModels({
    required String? defaultModel,
    required Map<String, String?> lobeModels,
    List<Map<String, String>> providers = const [],
  }) async {
    return {'default_model': defaultModel, 'applied': lobeModels};
  }
}

/// 内存版的 App 设置仓储（大脑模型来源落盘）。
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
