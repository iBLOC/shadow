import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/screens/agents_screen.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/services/database/database_helper.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/lobe_capability_row.dart';
import 'package:shadow_mobile/widgets/brain/lobe_model_override_row.dart';
import 'package:shadow_mobile/widgets/glass_card.dart';

import 'test_helper.dart';

/// 「逐叶区可选模型」这一刀的判据（代理页 · 叶区槽位）。
///
/// 这一刀把**三档非必选能力**（时序 / 纯视觉 / 翻译）从「只给状态说明」
/// 变成**能选** —— 但「能选」这件事有**两个前提**，缺一都不许给下拉：
/// ❶ 端脑说这一档**支持逐叶区覆盖**（`per_lobe_capable`）；
/// ❷ 这一档**有候选**（下拉里至少有一个可选 id）。
///
/// ⚠️ **判据只认代码** —— 注释里写着「端脑说有读者」不算数。
/// ⚠️ **一条判据一条用例** —— 真变异要能「恰好一条红」（别的判据不许跟着红）。
void main() {
  testSetup();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

  late List<MethodCall> calls;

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
          return {'success': true, 'port': 41234, 'agentPort': 41235};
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
    lastCapabilityDefaultsPushed = null;
  });

  setUpAll(() async {
    await DatabaseHelper.instance.database;
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  /// **目录面**（能下载的权重清单 / 供应商目录）——
  /// ⚠️ 这里故意放几枚**端脑解析不到**的 id（目录面那套命名空间）。
  final catalog = <String, List<CapabilityModelCandidate>>{
    'llm': const [
      CapabilityModelCandidate(id: 'chat-a', label: 'DeepSeek · chat-a'),
      CapabilityModelCandidate(id: 'chat-b', label: 'OpenAI · chat-b'),
    ],
    'vision': const [
      CapabilityModelCandidate(
        id: 'catalog-vision',
        label: '目录 · catalog-vision',
      ),
    ],
    'forecast': const [
      CapabilityModelCandidate(
        id: 'catalog-forecast',
        label: '目录 · catalog-forecast',
      ),
    ],
    'asr': const [
      CapabilityModelCandidate(id: 'whisper-base', label: '目录 · whisper-base'),
    ],
  };

  /// **已注册面**（端脑按 id 真解析得到的那批）——
  /// ⚠️ vision / forecast 各有**另一枚** ⇒ ⇒ 夹具自带「目录面有、已注册面
  /// 另有」的形状 ⇒ ⇒ 下拉里出现哪一枚，就是判据。
  const registered = <String, List<String>>{
    'asr': ['whisper-model'],
    'tts': <String>[],
    'vision': ['registered-vision'],
    'forecast': ['registered-forecast'],
  };

  /// 端脑说「哪几档支持逐叶区覆盖」。
  const perLobeCapable = <String>[
    'asr',
    'tts',
    'image_gen',
    'forecast',
    'vision',
    'translation',
  ];

  /// 端脑说「哪几档的默认模型是按引擎 id 到注册表解析」（**另一件事**）。
  const engineResolved = <String>['asr', 'tts'];

  _FakeTelencephalonClient? fakeClient;
  _FakeAppSettings? fakeSettings;

  /// 装一个代理页（叶区槽位那一段）。
  ///
  /// [withPerLobeCapable] ＝ null ⇒ ⇒ **老端脑**（没这个字段）。
  Widget buildScreen({
    List<String>? withPerLobeCapable,
    Map<String, List<CapabilityModelCandidate>>? withCatalog,
    Map<String, List<String>>? withRegistered,
  }) {
    mockChannel();
    fakeClient = _FakeTelencephalonClient();
    fakeSettings = _FakeAppSettings();
    final view = CapabilityDefaultsView(
      capabilities: const [
        'llm',
        'asr',
        'tts',
        'translation',
        'forecast',
        'vision',
      ],
      engineResolved: engineResolved,
      registered: withRegistered ?? registered,
      perLobeCapable: withPerLobeCapable,
    );
    return ProviderScope(
      overrides: [
        brainProviderOptionsProvider.overrideWith(
          (ref) => Future.value(
            usableBrainOptions(defaultProviders()),
          ),
        ),
        // 本地（neuron 权重）候选 —— 同样覆盖注入（不真发 HTTP ⇒ 不留
        // 挂着的超时计时器）。
        brainLocalChatOptionsProvider.overrideWith(
          (ref) => Future.value(const <BrainModelOption>[]),
        ),
        capabilityDefaultsProvider.overrideWith((ref) => Future.value(view)),
        // ⚠️ **候选走真的那个函数**（`capabilityOptionsByCapability`）——
        // ⇒ ⇒ 判据量的是**代码形状**，不是夹具摆出来的结果。
        capabilityOptionsProvider.overrideWith(
          (ref) => Future.value(
            capabilityOptionsByCapability(
              withCatalog ?? catalog,
              engineResolved,
              withRegistered ?? registered,
            ),
          ),
        ),
        appSettingsRepositoryProvider.overrideWithValue(fakeSettings!),
        telencephalonClientProvider.overrideWithValue(fakeClient!),
      ],
      child: const MaterialApp(builder: astryxRootBuilder,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: Locale('en'),
        home: Scaffold(body: AgentsScreen()),
      ),
    );
  }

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

  /// 某个叶区那张卡。
  Finder agentCard(String lobe) => find.ancestor(
        of: find.text(lobe),
        matching: find.byType(GlassCard),
      );

  /// 某个叶区**某一档**那一行（分档默认面那一行）。
  Finder capRow(String lobe, String label) => find.descendant(
        of: agentCard(lobe),
        matching: find.widgetWithText(LobeCapabilityRow, label),
      );

  /// 某个叶区那一档的下拉。
  Finder capDropdown(String lobe, String label) => find.descendant(
        of: capRow(lobe, label),
        matching: find.byType(DropdownButton<String>),
      );

  /// 某个叶区**所有**下拉。
  Finder lobeDropdowns(String lobe) => find.descendant(
        of: agentCard(lobe),
        matching: find.byType(DropdownButton<String>),
      );

  /// 打开一个下拉 ⇒ 菜单项都在浮层里。
  Future<void> open(WidgetTester tester, Finder dropdown) async {
    ScaffoldMessenger.of(tester.element(find.byType(Scaffold).first))
        .removeCurrentSnackBar();
    await tester.pumpAndSettle();
    await tester.ensureVisible(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
  }

  group('端脑说 per_lobe_capable ⇒ 那几档能选', () {
    testWidgets('❶ 顶叶时序 / 枕叶纯视觉 / 颞叶翻译**都出现下拉**', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(withPerLobeCapable: perLobeCapable));
      await pumpUntil(tester, () => find.text('parietal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      // 顶叶的「时序」—— 下拉出现（不再是只给说明）。
      expect(capRow('parietal', l10n.capForecast), findsOneWidget);
      expect(capDropdown('parietal', l10n.capForecast), findsOneWidget);
      // 枕叶的「纯视觉」。
      expect(capRow('occipital', l10n.capVision), findsOneWidget);
      expect(capDropdown('occipital', l10n.capVision), findsOneWidget);
      // 颞叶的「翻译」。
      expect(capRow('temporal', l10n.capTranslation), findsOneWidget);
      expect(capDropdown('temporal', l10n.capTranslation), findsOneWidget);
      // ⚠️ 旧口径下那几句「未选（暂由对话模型顶上）」**不许**再出现。
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(
              l10n.capForecast,
              l10n.modelClassLlm,
            ),
          ),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(
              l10n.capTranslation,
              l10n.modelClassLlm,
            ),
          ),
        ),
        findsNothing,
      );
    });
  });

  group('候选的 id 命名空间（承重）', () {
    testWidgets('❷ 时序的候选**只取已注册面**（目录面那枚不许出现）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(withPerLobeCapable: perLobeCapable));
      await pumpUntil(tester, () => find.text('parietal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      await open(tester, capDropdown('parietal', l10n.capForecast));

      // 已注册面那枚**在**。
      expect(find.text('registered-forecast'), findsOneWidget);
      // ⚠️ **目录面那枚不在** —— 它端脑解析不到 ⇒ ⇒ 选它 ＝「存得进去、用不了」。
      expect(
        find.text('catalog-forecast'),
        findsNothing,
        reason: '目录面（能下载的权重清单）那套 id 不是这一档的命名空间',
      );
      expect(find.text('目录 · catalog-forecast'), findsNothing);
    });

    testWidgets('❷ 纯视觉的候选**只取已注册面**', (tester) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(withPerLobeCapable: perLobeCapable));
      await pumpUntil(tester, () => find.text('occipital').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      await open(tester, capDropdown('occipital', l10n.capVision));

      expect(find.text('registered-vision'), findsOneWidget);
      expect(
        find.text('catalog-vision'),
        findsNothing,
        reason: '目录面那套 id 端脑解析不到',
      );
      expect(find.text('目录 · catalog-vision'), findsNothing);
    });

    testWidgets('❸ 翻译的候选取**对话模型那批**', (tester) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(withPerLobeCapable: perLobeCapable));
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      await open(tester, capDropdown('temporal', l10n.capTranslation));

      // 翻译模型**就是一枚对话模型** ⇒ ⇒ 候选是 llm 那一档那批。
      expect(find.text('DeepSeek · chat-a'), findsOneWidget);
      expect(find.text('OpenAI · chat-b'), findsOneWidget);
      // ⚠️ 别的档的模型**不许**混进来（分档要真分对）。
      expect(find.text('whisper-base'), findsNothing);
      expect(find.text('whisper-model'), findsNothing);
      expect(find.text('registered-forecast'), findsNothing);
      expect(find.text('registered-vision'), findsNothing);
    });
  });

  group('端脑没说 per_lobe_capable（老端脑）⇒ 退回旧口径', () {
    testWidgets('❹ 时序 / 纯视觉 / 翻译**只给说明**；asr / tts 照旧给下拉', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('parietal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      // ⚠️ **老端脑下逐叶区一格都不给**（与上一刀逐字一致）。
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: agentCard('occipital'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.widgetWithText(LobeCapabilityRow, l10n.capTranslation),
        ),
        findsNothing,
      );
      // 说明那几句话**逐字**在。
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(
              l10n.capForecast,
              l10n.modelClassLlm,
            ),
          ),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(
              l10n.capTranslation,
              l10n.modelClassLlm,
            ),
          ),
        ),
        findsOneWidget,
      );
      // asr / tts 是旧口径下就有读者的那两档 ⇒ ⇒ 照旧各给一个下拉。
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNWidgets(2),
      );
      // ⚠️ **tts 这台大脑一个引擎都没注册**（候选为空）⇒ ⇒ 旧口径下
      // **仍然给下拉**（与上一刀逐字一致）—— 「有候选」这一条只约束
      // 端脑**新加**的那几档。
      expect(capRow('temporal', l10n.capTts), findsOneWidget);
      expect(capDropdown('temporal', l10n.capTts), findsOneWidget);
      // 颞叶总共三个下拉（对话 ＋ asr ＋ tts）。
      expect(lobeDropdowns('temporal'), findsNWidgets(3));
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.byType(LobeModelOverrideRow),
        ),
        findsOneWidget,
      );
    });

    testWidgets('❺ 端脑说了但**那一档没候选** ⇒ 也不给下拉', (tester) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      // 端脑说有读者，但 registered 里**没有** forecast / vision、目录面
      // 也没有 ⇒ ⇒ 候选为空 ⇒ ⇒ 空下拉（只能选「跟随全局」）＝「选了没人
      // 用」⇒ ⇒ 只给状态说明。
      await tester.pumpWidget(
        buildScreen(
          withPerLobeCapable: perLobeCapable,
          withCatalog: const {
            'llm': [
              CapabilityModelCandidate(id: 'chat-a', label: 'DeepSeek · chat-a'),
            ],
          },
          withRegistered: const {
            'asr': ['whisper-model'],
          },
        ),
      );
      await pumpUntil(tester, () => find.text('parietal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
        reason: '没有候选 ⇒ 不给只能选「跟随全局」的空下拉',
      );
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(
              l10n.capForecast,
              l10n.modelClassLlm,
            ),
          ),
        ),
        findsOneWidget,
      );
    });

    testWidgets('❻ 端脑说了**空列表** ⇒ 那是「说了」（不是「没说」）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(withPerLobeCapable: const []));
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      // ⚠️ 端脑说「一档都不支持逐叶区覆盖」⇒ ⇒ asr / tts 那一档**没有**
      // 下拉（与老端脑那一条**不一样** —— 老端脑是「没说」⇒ 退回旧口径）。
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
      );
      // 对话那一行走路由面 ⇒ ⇒ 不受这一格影响。
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.byType(LobeModelOverrideRow),
        ),
        findsOneWidget,
      );
    });
  });

  group('纯逻辑（判据只认代码）', () {
    test('❼ CapabilityDefaultsView：per_lobe_capable 解析 ＋ 老端脑是 null', () {
      final said = CapabilityDefaultsView.fromJson({
        'capabilities': ['llm', 'forecast'],
        'per_lobe_capable': ['asr', 'forecast', ' '],
      });
      expect(said.perLobeCapable, ['asr', 'forecast']);

      // ⚠️ **老端脑没这个字段 ⇒ null**（≠ 空列表）—— null ＝「端脑没说」。
      final old = CapabilityDefaultsView.fromJson({
        'capabilities': ['llm', 'forecast'],
      });
      expect(old.perLobeCapable, isNull);

      // 形状不对 ⇒ 当作「没说」（null），不许编出名单。
      final broken = CapabilityDefaultsView.fromJson({
        'per_lobe_capable': 'not-a-list',
      });
      expect(broken.perLobeCapable, isNull);
    });
  });
}

// ── 测试替身 ─────────────────────────────────────────────────────────

/// 大脑供应商目录（一条纯文本 ＋ 一条能看图）。
List<RegisteredProvider> defaultProviders() => [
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
      RegisteredProvider(
        id: 'openai',
        name: 'OpenAI Vision',
        baseUrl: 'https://api.openai.com/v1',
        apiStandard: 'openai',
        enabled: true,
        selectedModel: 'gpt-4o',
        models: [
          RegisteredModel(id: 'gpt-4o', name: 'gpt-4o', capability: 'vision'),
        ],
      ),
    ];

/// 端脑 client 的假：叶区登记表 ＋ 槽位表 ＋ 分档默认都是纯本地的。
class _FakeTelencephalonClient extends TelencephalonClient {
  _FakeTelencephalonClient() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<Map<String, dynamic>> getLobeModelSlots() async => defaultSlots();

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
          _lobe('prefrontal', 'native'),
          _lobe('temporal', 'native'),
          _lobe('parietal', 'native'),
          _lobe('occipital', 'native'),
          _lobe('writer', 'prompt'),
        ],
      );

  @override
  Future<List<RegisteredProvider>> listProviders() async => defaultProviders();

  @override
  Future<Map<String, dynamic>> getCapabilityDefaults() async => {
        'capabilities': const ['llm', 'asr', 'tts'],
        'engine_resolved': const ['asr', 'tts'],
        'defaults': const <String, String>{},
        'lobe_defaults': const <String, Map<String, String>>{},
        'registered': const <String, List<String>>{},
      };

  @override
  Future<Map<String, dynamic>> applyLobeModels({
    required String? defaultModel,
    required Map<String, String?> lobeModels,
    List<Map<String, String>> providers = const [],
  }) async {
    return {
      'default_model': defaultModel,
      'applied': lobeModels,
    };
  }

  @override
  Future<Map<String, dynamic>> setCapabilityDefaults(
    Map<String, String> defaults, {
    Map<String, Map<String, String>>? lobeDefaults,
  }) async {
    final payload = <String, dynamic>{
      'defaults': Map<String, String>.from(defaults),
      if (lobeDefaults != null)
        'lobe_defaults': {
          for (final e in lobeDefaults.entries)
            e.key: Map<String, String>.from(e.value),
        },
    };
    lastCapabilityDefaultsPushed = payload;
    return payload;
  }
}

/// 端脑给的**叶区模型槽位表**（逐叶区：哪个叶区要哪几档模型）。
Map<String, dynamic> defaultSlots() => {
      'lobes': [
        {
          'name': 'prefrontal',
          'description': 'Task scheduling',
          'slots': [
            {
              'type': 'llm',
              'required': true,
              'fallback': null,
              'input': ['text'],
              'output': ['text'],
            },
          ],
        },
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
        {
          'name': 'parietal',
          'description': 'Forecast',
          'slots': [
            {
              'type': 'llm',
              'required': true,
              'fallback': null,
              'input': ['text'],
              'output': ['text'],
            },
            {
              'type': 'forecast',
              'required': false,
              'fallback': 'llm',
              'input': ['text'],
              'output': ['text'],
            },
          ],
        },
        {
          'name': 'occipital',
          'description': 'Vision',
          'slots': [
            {
              'type': 'llm',
              'required': true,
              'fallback': null,
              'input': ['text', 'image'],
              'output': ['text'],
            },
            {
              'type': 'vision',
              'required': false,
              // ⚠️ **顶上者是「视觉模型」**（llm 不能兼容成 vlm）⇒ ⇒ 端脑下发 `vlm`。
              'fallback': 'vlm',
              'input': ['image'],
              'output': ['detections'],
            },
          ],
        },
      ],
    };

/// 最后一次下发到分档默认面的负载（_FakeTelencephalonClient 记录）。
Map<String, dynamic>? lastCapabilityDefaultsPushed;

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
