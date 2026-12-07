import 'dart:convert';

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

/// 「叶区模型槽位」的 widget 判据（代理页）。
///
/// 这一刀把「模型选择」**合并成一页**：叶区段从能力 tab 首卡搬到**代理
/// （叶区）页**，每个叶区**只**显示**它自己需要**的模型槽位。
///
/// ⚠️ 槽位表**由端脑给**（`GET /api/telencephalon/lobes/model-slots`）⇒ ⇒
/// 客户端不自己列举 ⇒ ⇒ 前额叶底下不会再冒出「语音识别 / 语音合成」。
///
/// ⚠️ 端脑**不消费** per-lobe 覆盖的那几档（translation / forecast / vision）
/// ⇒ ⇒ 只给一句状态说明，**绝不给下拉**（给了就是「选了没人用」）。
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
          // start 成功 ⇒ 大脑进入运行态 ⇒ 没有重试退避的 Timer 挂着
          // （挂着的 Timer 会在测试退出时触发 pending-timer 断言）。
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
    // 真 I/O 开库一次（fake-async 区里永远开不完）—— 与其它页测试同款。
    await DatabaseHelper.instance.database;
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  /// 端脑的**分档默认视图** —— 端脑说 asr / tts 两档按引擎 id 解析
  /// ⇒ ⇒ 它们在 `lobe_defaults` 面上有 per-lobe 读者（给下拉）。
  const defaultView = CapabilityDefaultsView(
    capabilities: ['llm', 'asr', 'tts', 'translation', 'forecast', 'vision'],
    engineResolved: ['asr', 'tts'],
    registered: {
      'asr': ['whisper-model'],
      'tts': <String>[],
    },
  );

  _FakeTelencephalonClient? fakeClient;
  _FakeAppSettings? fakeSettings;

  Widget buildScreen({
    Map<String, dynamic>? slots,
    bool failSlotsRead = false,
    List<RegisteredProvider>? providers,
    CapabilityDefaultsView? view,
    /// 本地（neuron 权重）候选 —— 本地也按枚选（2026-12-03）。
    List<BrainModelOption>? localOptions,
    /// 本机已存的**模型路由**（叶区覆盖的来源，开机从这里重放）。
    BrainModelRouting? initialRouting,
  }) {
    mockChannel();
    fakeClient = _FakeTelencephalonClient()
      ..slots = slots ?? defaultSlots()
      ..failSlotsRead = failSlotsRead
      // ⚠️ 注入的本地候选**同时**落到「已注册面」—— 候选面与注册那
      // 一步读的是**同一份面**（否则计划会判「要注册」⇒ 挑一枚已经
      // 在注册表里的反而被拒）。
      ..registeredModels = [
        for (final o in localOptions ?? const <BrainModelOption>[])
          if (o.isLocal)
            NeuronRegisteredModel(
              capability: 'llm',
              modelId: o.model,
              engine: 'candle',
            ),
      ];
    final settings = _FakeAppSettings();
    fakeSettings = settings;
    if (initialRouting != null) {
      settings.values[BrainModelSource.routingSettingKey] =
          initialRouting.encode();
    }
    final capView = view ?? defaultView;
    return ProviderScope(
      overrides: [
        // 大脑目录直读 —— 覆盖注入，不真发 HTTP。
        brainProviderOptionsProvider.overrideWith(
          (ref) => Future.value(
            usableBrainOptions(providers ?? defaultProviders()),
          ),
        ),
        // 本地（neuron 权重）候选 —— 同样覆盖注入（不真发 HTTP ⇒ 不留
        // 挂着的超时计时器）。
        brainLocalChatOptionsProvider.overrideWith(
          (ref) => Future.value(localOptions ?? const <BrainModelOption>[]),
        ),
        // 分档默认（词表 ＋ 哪几档有读者）与候选 —— 同样覆盖注入。
        capabilityDefaultsProvider.overrideWith((ref) => Future.value(capView)),
        capabilityOptionsProvider.overrideWith(
          (ref) => Future.value(
            capabilityOptionsByCapability(
              const {},
              capView.engineResolved,
              capView.registered,
            ),
          ),
        ),
        // 设置仓储换内存版（真库那次读是真实文件 I/O，fake-async 卡死）。
        appSettingsRepositoryProvider.overrideWithValue(fakeSettings!),
        // 端脑 client 换假的 —— 叶区登记表、槽位表与下发都不真发 HTTP。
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

  /// 等到条件成立 —— 叶区列表要经真异步（client → notifier → setState）。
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

  /// 某个叶区**所有**下拉（对话 ＋ 端脑会读的那几档）。
  Finder lobeDropdowns(String lobe) => find.descendant(
        of: agentCard(lobe),
        matching: find.byType(DropdownButton<String>),
      );

  /// 某个叶区那一行的**对话**下拉（槽位表里 `llm` 那一档）。
  Finder chatDropdown(String lobe) => find.descendant(
        of: find.descendant(
          of: agentCard(lobe),
          matching: find.byType(LobeModelOverrideRow),
        ),
        matching: find.byType(DropdownButton<String>),
      );

  /// 打开一个下拉、点其中一项（菜单项在浮层里 ⇒ 取 `.last`）。
  Future<void> pick(
    WidgetTester tester,
    Finder dropdown,
    String item,
  ) async {
    ScaffoldMessenger.of(tester.element(find.byType(Scaffold).first))
        .removeCurrentSnackBar();
    await tester.pumpAndSettle();
    await tester.ensureVisible(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text(item).last);
    await tester.pumpAndSettle();
  }

  /// 最后一次交给大脑的路由负载。
  Map<dynamic, dynamic> lastRoutingPayload() {
    final routingCalls =
        calls.where((c) => c.method == 'setModelRouting').toList();
    expect(routingCalls, isNotEmpty);
    final args = routingCalls.last.arguments as Map;
    return jsonDecode(args['json'] as String) as Map;
  }

  group('代理页 · 叶区模型槽位（逐叶区渲染）', () {
    testWidgets('⚠️ 前额叶只出现**对话**那一行 —— 底下没有语音识别 / 语音合成', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('prefrontal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      // 对话行有（它走路由面 `lobe_models`）。
      expect(
        find.descendant(
          of: agentCard('prefrontal'),
          matching: find.byType(LobeModelOverrideRow),
        ),
        findsOneWidget,
      );
      // ⚠️ **语音两档不在前额叶底下** —— 端脑的槽位表说前额叶只要对话。
      expect(
        find.descendant(
          of: agentCard('prefrontal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: agentCard('prefrontal'),
          matching: find.text(l10n.capAsr),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: agentCard('prefrontal'),
          matching: find.text(l10n.capTts),
        ),
        findsNothing,
      );
    });

    testWidgets('颞叶出现对话 ＋ 语音识别 ＋ 语音合成 ＋ 翻译', (tester) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.byType(LobeModelOverrideRow),
        ),
        findsOneWidget,
      );
      // asr / tts 两档端脑**真的会读** per-lobe 覆盖 ⇒ ⇒ 各给一个下拉。
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNWidgets(2),
      );
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.text(l10n.capAsr),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.text(l10n.capTts),
        ),
        findsOneWidget,
      );
      // 翻译那一档**只给说明**（那一句话里带着翻译这个词）。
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
    });

    testWidgets('⚠️ 翻译那一档**只显示说明、没有下拉**（端脑不消费 per-lobe 覆盖）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      // 说明那句话**逐字**在：翻译没选 ⇒ 暂由对话模型顶上。
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(l10n.capTranslation, l10n.modelClassLlm),
          ),
        ),
        findsOneWidget,
      );
      // ⚠️ **没有下拉** —— 翻译那一行**不是** LobeCapabilityRow。
      expect(
        find.descendant(
          of: agentCard('temporal'),
          matching: find.widgetWithText(LobeCapabilityRow, l10n.capTranslation),
        ),
        findsNothing,
      );
      // 颞叶总共只有三个下拉（对话 ＋ asr ＋ tts）；翻译**不在其中**。
      expect(lobeDropdowns('temporal'), findsNWidgets(3));
      expect(chatDropdown('temporal'), findsOneWidget);
    });

    // ⚠️ **「没装引擎」与「不支持」必须说两句话**（2026-11-21 真机读到）：
    // 海马体那两档（embedding/rerank）端脑**是读的**，只是这台大脑没注册
    // 引擎 ⇒ ⇒ 混成一句「端脑暂不读这一档」＝**说反了**（失败长得像
    // 成功的又一族：界面把「没装引擎」说成「不支持」）。
    testWidgets('⚠️ 有读者但没候选 ⇒ 说「没注册引擎」，不说「端脑不读」', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        buildScreen(
          slots: {
            'lobes': [
              {
                'name': 'hippocampus',
                'description': 'Long-term memory',
                'slots': [
                  {
                    'type': 'embedding',
                    'required': true,
                    'fallback': null,
                    'input': ['text'],
                    'output': ['text'],
                  },
                ],
              },
            ],
          },
          view: const CapabilityDefaultsView(
            capabilities: ['llm', 'embedding'],
            engineResolved: ['asr', 'tts'],
            perLobeCapable: ['embedding', 'rerank'],
            registered: {'asr': ['whisper-model'], 'tts': <String>[]},
          ),
        ),
      );
      await pumpUntil(tester, () => find.text('hippocampus').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      expect(
        find.text(l10n.brainLobeSlotNoEngine(l10n.capEmbedding)),
        findsOneWidget,
      );
      expect(
        find.text(l10n.brainLobeSlotUnconsumed(l10n.capEmbedding)),
        findsNothing,
        reason: 'embedding HAS a per-lobe reader — do not say the brain ignores it',
      );
    });

    testWidgets('⚠️ 枕叶的「纯视觉」那一档说「由视觉模型顶上」（不说对话模型）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('occipital').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      // ⚠️ **顶上者按模型形态翻** ⇒ ⇒ 「视觉：未选（暂由视觉模型顶上）」。
      expect(
        find.descendant(
          of: agentCard('occipital'),
          matching: find.text(
            l10n.brainLobeSlotFallback(l10n.capVision, l10n.modelClassVlm),
          ),
        ),
        findsOneWidget,
      );
      // ⚠️ **绝不说「由对话模型顶上」** —— 那是「llm 顶视觉」＝ 纯文本模型
      // 看不了图（失败长得像成功）。
      expect(
        find.descendant(
          of: agentCard('occipital'),
          matching: find.text(
            l10n.brainLobeSlotFallback(l10n.capVision, l10n.modelClassLlm),
          ),
        ),
        findsNothing,
      );
      // ⚠️ **用户语言不出现缩写** —— 界面上不许出现 "vlm" 这种写法。
      expect(find.textContaining('vlm'), findsNothing);
    });

    testWidgets('⚠️ 顶叶的「时序」那一档同样只给说明、没有下拉', (tester) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('parietal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.text(
            l10n.brainLobeSlotFallback(l10n.capForecast, l10n.modelClassLlm),
          ),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: agentCard('parietal'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
      );
    });

    testWidgets('⚠️ 读不到槽位表 ⇒ 显示端脑的原话，不画成「这个叶区不需要任何模型」', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(failSlotsRead: true));
      await pumpUntil(tester, () => find.text('prefrontal').evaluate().isNotEmpty);

      final l10n = l10nOf(tester);
      // ⚠️ **端脑的原话**（不是「读不到」三个字，是它到底说了什么）。
      expect(find.textContaining('model-slots unreachable'), findsWidgets);
      // ⚠️ **不许**画成「这一叶区不需要任何模型」—— 一行下拉都不给。
      expect(find.byType(LobeModelOverrideRow), findsNothing);
      expect(find.byType(LobeCapabilityRow), findsNothing);
      expect(find.text(l10n.brainLobeSlotMissing('prefrontal')), findsNothing);
    });

    testWidgets('⚠️ 枕叶的对话模型**只列能看图的候选**（那一叶区要处理图片）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('occipital').evaluate().isNotEmpty);

      // 打开枕叶那一个下拉 ⇒ 菜单里只该有**能看图**的那一家。
      await tester.ensureVisible(chatDropdown('occipital'));
      await tester.pumpAndSettle();
      await tester.tap(chatDropdown('occipital'));
      await tester.pumpAndSettle();

      // ⚠️ 模型级候选 ⇒ 显示名带供应商前缀（2026-12-03）。
      expect(find.text('OpenAI Vision · gpt-4o'), findsWidgets);
      expect(
        find.text('DeepSeek · deepseek-chat'),
        findsNothing,
        reason: '纯文本模型当视觉上游必坏 ⇒ 界面不给必然失败的选项',
      );
    });

    testWidgets('⚠️ 叶区覆盖仍走 lobe_models 路由面（判据不许随搬家丢掉）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen(localOptions: const [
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

      // ⚠️ **本地也按枚选**（2026-12-03）—— 这一格不再有笼统的「整个
      // neuron」那一项 ⇒ ⇒ 挑的是**本地那一枚**（裸名）。
      await pick(tester, chatDropdown('temporal'), 'qwen3-0.6b');

      final payload = lastRoutingPayload();
      final lobeModels = payload['lobe_models'] as Map;
      expect(lobeModels.containsKey('temporal'), isTrue);
      expect(
        lobeModels['temporal'],
        'qwen3-0.6b',
        reason: '点名本地那一枚 ⇒ 发那枚的裸名（不是 null）',
      );
      expect(
        lobeModels.containsKey('prefrontal'),
        isFalse,
        reason: '跟随全局的叶区不许被钉死',
      );
    });

    testWidgets('⚠️ 叶区行挑一枚**还没注册**的本地模型 ⇒ 先真注册（否则存得进去、请求必败）',
        (tester) async {
      await tester.pumpWidget(buildScreen(localOptions: const [
        BrainModelOption(
          id: 'local',
          name: 'qwen3-0.6b',
          model: 'qwen3-0.6b',
          baseUrl: '',
          capability: 'llm',
          isLocal: true,
          isRegistered: false, // 盘上有、还没注册
        ),
      ]));
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      // 假 client：已注册面是空的；目录面有这一枚（带引擎名 candle）。
      fakeClient!.registeredModels = const [];
      fakeClient!.catalogEntries = const [
        NeuronCatalogEntry(
          id: 'llm/qwen3-0.6b',
          engine: 'candle',
          available: true,
          engineImpl: 'candle',
          capabilities: ['llm'],
        ),
      ];

      await pick(tester, chatDropdown('temporal'), 'qwen3-0.6b');
      await tester.pumpAndSettle();

      // ⚠️ **先注册**（注册面真的被调了一次）⇒ ⇒ 选中它之后那枚真能用
      // （不注册 ⇒ 存得进去、每轮对话报「没注册」＝失败长得像成功）。
      expect(fakeClient!.registeredModelIds, contains('qwen3-0.6b'));
      final lobeModels = lastRoutingPayload()['lobe_models'] as Map;
      expect(
        lobeModels['temporal'],
        'qwen3-0.6b',
        reason: '点名本地那一枚 ⇒ 下发那一枚的裸名',
      );
    });

    testWidgets('⚠️ 注册不上 ⇒ **不许**把这一叶区存成那枚（失败照实出声、不往下走）',
        (tester) async {
      await tester.pumpWidget(buildScreen(localOptions: const [
        BrainModelOption(
          id: 'local',
          name: 'qwen3-0.6b',
          model: 'qwen3-0.6b',
          baseUrl: '',
          capability: 'llm',
          isLocal: true,
          isRegistered: false,
        ),
      ]));
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      fakeClient!.registeredModels = const [];
      fakeClient!.catalogEntries = const [
        NeuronCatalogEntry(
          id: 'llm/qwen3-0.6b',
          engine: 'candle',
          available: true,
          engineImpl: 'candle',
          capabilities: ['llm'],
        ),
      ];
      fakeClient!.failRegisterModel = true;

      await pick(tester, chatDropdown('temporal'), 'qwen3-0.6b');
      await tester.pumpAndSettle();

      // ⚠️ **注册失败 ⇒ 不许往下走**（不许把一枚点不动的模型存下去）。
      final saved = fakeSettings!.values[BrainModelSource.routingSettingKey];
      expect(saved, isNotNull);
      final routing = BrainModelRouting.decode(saved);
      expect(
        routing.lobeOverrides['temporal'],
        isNull,
        reason: '注册失败 ⇒ 这一叶区不许被存成那一枚（失败长得像成功）',
      );
    });

    testWidgets('⚠️ 旧存值＝笼统的 local 且本地一个候选都没有 ⇒ 那一格**不许**落成「跟随全局默认」',
        (tester) async {
      await tester.pumpWidget(buildScreen(
        initialRouting: const BrainModelRouting(
          lobeOverrides: {'temporal': BrainModelSource.localSource},
        ),
      ));
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      // ⚠️ **本地候选为空**分不清是「真没有本地模型」还是「本地那一面
      // 读失败/超时」⇒ ⇒ 用户显式设的「这一叶区走本地」不许被静默改成
      // 「跟随全局默认」（那可能变成云端）⇒ ⇒ 那一格摆**旧值**（不可选）。
      final menu =
          tester.widget<DropdownButton<String>>(chatDropdown('temporal'));
      expect(
        menu.value,
        BrainModelSource.local,
        reason: '这一叶区走本地（null = 强制本地）⇒ 显示旧值',
      );
      final legacy = (menu.items ?? const [])
          .where((i) => i.value == BrainModelSource.local)
          .toList();
      expect(legacy, hasLength(1));
      expect(
        legacy.first.enabled,
        isFalse,
        reason: '旧值那一项**不可选**（不是又加回去一个桶）',
      );
    });

    testWidgets('⚠️ 分档覆盖仍走 lobe_defaults 面（端脑存了才有人读）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('temporal').evaluate().isNotEmpty);

      // 颞叶的 asr 那一行。
      final row = find.descendant(
        of: agentCard('temporal'),
        matching: find.widgetWithText(LobeCapabilityRow, l10nOf(tester).capAsr),
      );
      final dropdown = find.descendant(
        of: row,
        matching: find.byType(DropdownButton<String>),
      );
      await pick(tester, dropdown, 'whisper-model');

      final pushed = lastCapabilityDefaultsPushed;
      expect(pushed, isNotNull);
      final caps = pushed!['lobe_defaults'] as Map;
      expect(caps['temporal'], {'asr': 'whisper-model'});
      expect(
        caps.containsKey('prefrontal'),
        isFalse,
        reason: '前额叶的槽位表里没有 asr ⇒ 不许给它写一格',
      );
    });

    testWidgets('prompt agent 不给任何槽位行（静默无效的选项不给）', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 3000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildScreen());
      await pumpUntil(tester, () => find.text('writer').evaluate().isNotEmpty);

      expect(
        find.descendant(
          of: agentCard('writer'),
          matching: find.byType(LobeModelOverrideRow),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: agentCard('writer'),
          matching: find.byType(LobeCapabilityRow),
        ),
        findsNothing,
      );
    });
  });
}

// ── 测试替身 ─────────────────────────────────────────────────────────

/// 端脑的**叶区模型槽位表**（逐叶区：哪个叶区要哪几档模型）。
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
              // ⚠️ **顶上者是「视觉模型」不是「对话模型」**（用户原话：llm 不能
              // 兼容成 vlm ⇒ ⇒ 纯文本模型看不了图）⇒ ⇒ 端脑下发 `vlm`。
              'fallback': 'vlm',
              'input': ['image'],
              'output': ['detections'],
            },
          ],
        },
      ],
    };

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

  /// 端脑给的**叶区模型槽位表**。
  Map<String, dynamic> slots = defaultSlots();

  /// 读槽位表失败（大脑没起 / 钥匙不对 / 端脑还没这一条路由）。
  bool failSlotsRead = false;

  /// **已注册**的本地引擎（端脑「已注册」面）—— 本地候选读它。
  List<NeuronRegisteredModel> registeredModels = const [];

  /// **目录面**（neuron /v1/models）—— 盘上但还没注册的那批。
  List<NeuronCatalogEntry> catalogEntries = const [];

  /// 注册调用记录（**哪些 id 被送去注册了**）—— 判据看这个。
  final List<String> registeredModelIds = [];

  /// 注册失败（端脑拒了 / 引擎名不对）—— 用来钉「注册不上就不许存」。
  bool failRegisterModel = false;

  @override
  Future<dynamic> neuronPreviewModelsJson() async => {
        'models': [
          for (final m in registeredModels)
            {
              'capability': m.capability,
              'model_id': m.modelId,
              'engine': m.engine,
            },
        ],
      };

  @override
  Future<dynamic> neuronCatalogJson() async => {
        'data': [
          for (final e in catalogEntries)
            {
              'id': e.id,
              'engine': e.engine,
              'available': e.available,
              'size_bytes': e.sizeBytes,
              'file_count': e.fileCount,
              'capabilities': e.capabilities,
              'input_modalities': e.inputModalities,
              'engine_impl': e.engineImpl,
            },
        ],
      };

  @override
  Future<void> neuronRegisterModel({
    required String capability,
    required String modelId,
    required String engine,
    String? pathOrRepo,
  }) async {
    if (failRegisterModel) {
      throw Exception('Invalid LLM engine');
    }
    registeredModelIds.add(modelId);
  }

  @override
  Future<Map<String, dynamic>> getLobeModelSlots() async {
    if (failSlotsRead) {
      throw Exception('model-slots unreachable');
    }
    return slots;
  }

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

  /// ⚠️ **大脑面基线**（2026-11-20 写链：下发前先读大脑面，读不到**不盲发**）——
  /// 假客户端不接这条 ⇒ ⇒ 真方法打 HTTP（测试环境恒 400）⇒ ⇒ applyLobeCapability
  /// 静默 return false ⇒ ⇒ 「下发」断言永远拿到 null。这条测曾因此红在既有
  /// 红名单里（兄弟 U+381E 挪写侧那一刀漏更本套件）；本刀随 video_gen 一起补上。
  @override
  Future<Map<String, dynamic>> getBrainModelDefaults() async => {
        'defaults': const <String, String>{},
        'lobe_defaults': const <String, Map<String, String>>{},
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

/// 最后一次下发到分档默认面的负载（`_FakeTelencephalonClient` 记录）。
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
