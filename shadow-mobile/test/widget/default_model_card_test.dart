import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/capability_default_section.dart';
import 'package:shadow_mobile/widgets/brain/default_model_card.dart';
import 'package:shadow_mobile/widgets/brain/lobe_capability_row.dart';
import 'package:shadow_mobile/widgets/brain/lobe_model_override_row.dart';

import 'test_helper.dart';

/// 「默认模型」卡的 widget 测试（能力 tab 首卡）。
///
/// 卡片是一张**按类的表**（不是二选一）：对话模型一行、端脑真的会读的
/// 分档各一行、叶区各一行 —— 每一行各选各的。
///
/// 卡片**直读大脑**（供应商目录 / 分档默认 / 原生叶区清单都是 FutureProvider
/// 覆盖注入，不真发 HTTP）；写入走 `applyModelSource` / `applyLobeOverride`
/// 的同一条下发链（MethodChannel mock —— `setModelRouting` 的载荷在这里
/// 逐字断言）。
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

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  /// 端脑 HEAD 的形状：词表里有对话档、三档按引擎 id 解析的、还有端脑
  /// 不读的档（向量）。
  const defaultView = CapabilityDefaultsView(
    capabilities: ['llm', 'asr', 'tts', 'embedding'],
    engineResolved: ['asr', 'tts'],
    registered: {
      'asr': ['whisper-model'],
      'tts': <String>[],
    },
  );

  /// 当前那张卡用的假 client（[buildCard] 里现建，用例改它的「端脑当前值」）。
  _FakeTelencephalonClient? fakeClient;
  _FakeAppSettings? fakeSettings;

  Widget buildCard({
    List<RegisteredProvider>? providers,
    CapabilityDefaultsView view = defaultView,
    /// **大脑面当前**已有哪些格子（别的客户端写的）—— 假 client 用它当
    /// 写路径的合并基线（默认模型的唯一真源＝大脑面那条 `/model/defaults`）。
    Map<String, String> serverDefaults = const {},
    Map<String, Map<String, String>> serverLobeDefaults = const {},
    /// 本机已存的**模型路由**（叶区覆盖的来源，开机从这里重放）。
    BrainModelRouting? initialRouting,
    bool failDefaultsRead = false,
  }) {
    mockChannel();
    fakeClient = _FakeTelencephalonClient()
      ..serverDefaults = serverDefaults
      ..serverLobeDefaults = serverLobeDefaults
      ..failCapabilityDefaultsRead = failDefaultsRead;
    fakeSettings = _FakeAppSettings();
    if (initialRouting != null) {
      fakeSettings!.values[BrainModelSource.routingSettingKey] =
          initialRouting.encode();
    }
    return ProviderScope(
      overrides: [
        // 大脑目录直读 —— 覆盖注入，不真发 HTTP。
        brainProviderOptionsProvider.overrideWith(
          (ref) => Future.value(usableBrainOptions(providers ?? const [])),
        ),
        // 分档默认（词表 ＋ 哪几档有读者）与候选 —— 同样覆盖注入。
        capabilityDefaultsProvider.overrideWith((ref) => Future.value(view)),
        capabilityOptionsProvider.overrideWith(
          (ref) => Future.value(
            capabilityOptionsByCapability(
              const {},
              view.engineResolved,
              view.registered,
            ),
          ),
        ),
        // 设置仓储换内存版（真库那次读是真实文件 I/O，fake-async 卡死）。
        // 存进 [fakeSettings] —— 有用例要核「本地副本到底存了哪一份」。
        appSettingsRepositoryProvider.overrideWithValue(fakeSettings!),
        // 端脑 client 换假的 —— 下发路由与分档默认都不真发 HTTP。
        telencephalonClientProvider.overrideWithValue(fakeClient!),
      ],
      child: const MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: SingleChildScrollView(child: DefaultModelCard()),
        ),
      ),
    );
  }

  /// 大脑目录里的一条供应商（DeepSeek 形状；capability 决定是哪一种）。
  RegisteredProvider brainProvider({
    String id = 'deepseek',
    String name = 'DeepSeek',
    String baseUrl = 'https://api.deepseek.com/v1',
    String model = 'deepseek-chat',
    String? capability = 'llm',
  }) {
    return RegisteredProvider(
      id: id,
      name: name,
      baseUrl: baseUrl,
      apiStandard: 'openai',
      enabled: true,
      selectedModel: model,
      models: [
        RegisteredModel(id: model, name: model, capability: capability),
      ],
    );
  }

  /// 「对话模型」那一行的下拉。
  final chatDropdown = find.byWidgetPredicate((w) {
    final key = w.key;
    return w is DropdownButtonFormField<String> &&
        key is ValueKey<String> &&
        key.value.startsWith('chat-default-');
  });

  /// 打开一个下拉、点其中一项（菜单项在浮层里 ⇒ 取 `.last`）。
  Future<void> pick(WidgetTester tester, Finder dropdown, String item) async {
    // 上一次操作的 SnackBar 还贴在屏幕底部 ⇒ 可能正好盖住要点的那一行
    // ⇒ 点到的是 SnackBar 而不是下拉 ⇒ 先清掉。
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

  group('默认模型卡 · 对话模型这一行', () {
    testWidgets('卡片在；对话行的下拉里本地权重与云端供应商都有', (tester) async {
      await tester.pumpWidget(buildCard(providers: [
        brainProvider(
          id: 'minimax',
          name: 'MiniMax',
          baseUrl: 'https://api.minimax.io/v1',
          model: 'MiniMax-M3',
        ),
      ]));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      expect(find.text(l10n.encephalonModelSourceTitle), findsOneWidget);
      expect(chatDropdown, findsOneWidget);

      await tester.tap(chatDropdown);
      await tester.pumpAndSettle();

      expect(find.text(l10n.encephalonModelLocalNeuron), findsWidgets);
      expect(find.text('MiniMax'), findsWidgets);
    });

    testWidgets('切到本地 neuron 权重 ⇒ 全局默认回落本地，且**不重启**大脑',
        (tester) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();
      final startsBefore = calls.where((c) => c.method == 'start').length;

      final l10n = l10nOf(tester);
      await pick(tester, chatDropdown, l10n.encephalonModelLocalNeuron);

      // 路由是**运行时**的 —— 换来源不用把大脑停掉重来。
      expect(
        calls.where((c) => c.method == 'stop'),
        isEmpty,
        reason: '停大脑会让正在用的会话断掉 —— 路由是运行时的',
      );
      expect(
        calls.where((c) => c.method == 'start').length,
        startsBefore,
      );

      // 交给大脑的那份路由：全局默认 = null（回落本地权重）。
      expect(lastRoutingPayload()['default_model'], isNull);
    });

    testWidgets('⚠️ 每条云端选项带着自己是哪一种（文本 / 视觉）', (tester) async {
      await tester.pumpWidget(buildCard(providers: [
        brainProvider(id: 'deepseek', name: 'DeepSeek'),
        brainProvider(
          id: 'openai-gpt4o',
          name: 'OpenAI',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o',
          capability: 'vision',
        ),
      ]));
      await tester.pumpAndSettle();

      await tester.tap(chatDropdown);
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      // 用户语言，不出现 llm / vlm 这种缩写。
      expect(find.text(l10n.modelCategoryText), findsWidgets);
      expect(find.text(l10n.modelCategoryVision), findsWidgets);
      expect(find.text('DeepSeek'), findsWidgets);
      expect(find.text('OpenAI'), findsWidgets);
    });

    testWidgets('只有视觉模型时不出现「文本模型」字样', (tester) async {
      await tester.pumpWidget(buildCard(providers: [
        brainProvider(
          id: 'openai-gpt4o',
          name: 'OpenAI',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o',
          capability: 'vision',
        ),
      ]));
      await tester.pumpAndSettle();

      await tester.tap(chatDropdown);
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      expect(find.text(l10n.modelCategoryVision), findsWidgets);
      expect(find.text(l10n.modelCategoryText), findsNothing);
    });

    testWidgets('⚠️ asr/tts 不能当对话上游 ⇒ 对话行不给（正控：同卡文本模型在）',
        (tester) async {
      await tester.pumpWidget(buildCard(providers: [
        brainProvider(
          id: 'ds-tts',
          name: 'DeepSeek TTS',
          model: 'tts-1',
          capability: 'tts',
        ),
        brainProvider(id: 'ds-llm', name: 'DeepSeek'),
      ]));
      await tester.pumpAndSettle();

      await tester.tap(chatDropdown);
      await tester.pumpAndSettle();

      // 正控：同一份目录里文本模型在 ⇒ 下拉加载正常。
      expect(find.text('DeepSeek'), findsWidgets);
      expect(
        find.text('DeepSeek TTS'),
        findsNothing,
        reason: '选 tts 当对话上游必坏 ⇒ 界面不给必然失败的选项',
      );
    });

    testWidgets('⚠️ 选大脑目录里的 DeepSeek ⇒ 下发 default_model 与 providers（不带 key），不重启大脑',
        (tester) async {
      await tester.pumpWidget(buildCard(providers: [
        brainProvider(id: 'deepseek', name: 'DeepSeek'),
      ]));
      await tester.pumpAndSettle();

      // 卡片打开时「自动」已落在第一条可用云端上（即 DeepSeek 自己）。
      // 先切到本地权重再切回 DeepSeek —— 造出一次真实的「换模型」动作。
      final l10n = l10nOf(tester);
      await pick(tester, chatDropdown, l10n.encephalonModelLocalNeuron);

      final startsBefore = calls.where((c) => c.method == 'start').length;

      await pick(tester, chatDropdown, 'DeepSeek');

      final payload = lastRoutingPayload();
      // ⚠️ default_model 是**上游模型 id**（neuron 拿它去供应商 API
      // 发请求），不是供应商 id —— 与下发链同一语义。
      expect(
        payload['default_model'],
        'deepseek-chat',
        reason: '能力页添加的模型必须真的能被选为默认模型',
      );
      // ⚠️ providers 条目带 id/base_url/model，**不带 api_key** ——
      // 供应商材料不出大脑，端脑按 id 从自己的商店解析。
      final providers = payload['providers'] as List;
      expect(providers, isNotEmpty);
      final entry = providers.first as Map;
      expect(entry['id'], 'deepseek');
      expect(entry['model'], 'deepseek-chat');
      expect(
        entry.containsKey('api_key'),
        isFalse,
        reason: 'key 不出大脑 —— 请求体与日志里不再出现明文 key',
      );
      expect(
        calls.where((c) => c.method == 'stop'),
        isEmpty,
        reason: '路由是运行时的 ⇒ 换模型不重启大脑',
      );
      expect(
        calls.where((c) => c.method == 'start').length,
        startsBefore,
      );
    });

    testWidgets('这一类此刻落在哪一边说得出来：云端 ⇄ 本地', (tester) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      // 「自动」落在第一条云端上 ⇒ 徽章是云端，并带出端点与模型。
      expect(find.text(l10n.brainModelBadgeCloud), findsOneWidget);
      expect(find.text(l10n.brainModelBadgeLocal), findsNothing);
      expect(
        find.text('https://api.deepseek.com/v1 · deepseek-chat'),
        findsOneWidget,
      );

      await pick(tester, chatDropdown, l10n.encephalonModelLocalNeuron);

      expect(find.text(l10n.brainModelBadgeLocal), findsOneWidget);
      expect(find.text(l10n.brainModelBadgeCloud), findsNothing);
    });
  });

  group('默认模型卡 · 混合态（每一类各选各的）', () {
    testWidgets('对话走云端的同时，语音识别 / 语音合成各有自己的一行',
        (tester) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      expect(find.text(l10n.brainModelBadgeCloud), findsOneWidget);
      // 全局分档那几行（叶区里还会再各出现一次，那里按行数另断言）。
      expect(find.text(l10n.capAsr), findsWidgets);
      expect(find.text(l10n.capTts), findsWidgets);
    });

    testWidgets('⚠️ 对话档不再在分档里多画一行（以前同一页两个文本入口、只有一个生效）',
        (tester) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      // 对话那一行的标签是「对话模型」，不是能力词表里的「文本」。
      expect(find.text(l10n.brainChatModelLabel), findsOneWidget);
      expect(
        find.text(l10n.capLlm),
        findsNothing,
        reason: '分档默认里的 llm 是死槽 ⇒ 不给一个选了没用的下拉',
      );
    });

    testWidgets('⚠️ 端脑不读的档不给下拉，只说一句「暂时没得选」', (tester) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      expect(
        find.text(l10n.brainTiersNotReadNote(l10n.capEmbedding)),
        findsOneWidget,
      );
      // 说明里提到了「向量」，但没有一行以它为标签的下拉。
      expect(find.text(l10n.capEmbedding), findsNothing);
    });

    testWidgets('端脑没说哪几档有读者（老端脑）⇒ 除对话档外原样全给，不编说明',
        (tester) async {
      await tester.pumpWidget(buildCard(
        providers: [brainProvider()],
        view: const CapabilityDefaultsView(
          capabilities: ['llm', 'asr', 'embedding'],
        ),
      ));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      expect(find.text(l10n.capAsr), findsOneWidget);
      expect(find.text(l10n.capEmbedding), findsOneWidget);
      expect(find.text(l10n.capLlm), findsNothing);
    });
  });

  group('默认模型卡 · 当前值读大脑面那份（2026-11-20 迁移）', () {
    testWidgets('⚠️ 大脑面配的当前模型 id 要看得见（能力目录面那份**不带**默认值）',
        (tester) async {
      // ⚠️ 这一条钉的是「**当前值的真源**」—— 默认模型那份**迁到大脑面**
      // （`GET /model/defaults`）⇒ ⇒ 端脑那条能力目录**不再带默认值**
      // ⇒ ⇒ 界面必须从大脑面那份读当前值 ⇒ ⇒ 读不到就画成「没配过」
      // （失败长得像成功：别处配过、这儿看着像没配）。
      await tester.pumpWidget(buildCard(
        providers: [brainProvider()],
        serverDefaults: const {'asr': 'whisper-model'},
      ));
      await tester.pumpAndSettle();

      // 假 client 给的大脑面那份：asr 这一档现在落在 whisper-model。
      final asrDropdown = find.byWidgetPredicate((w) =>
          w is DropdownButtonFormField<String> &&
          w.key is ValueKey<String> &&
          (w.key as ValueKey<String>).value.startsWith('cap-default-asr-'));
      expect(asrDropdown, findsOneWidget);
      expect(
        tester.widget<DropdownButtonFormField<String>>(asrDropdown).initialValue,
        'whisper-model',
        reason: '当前值读大脑面那份 ⇒ 假 client 给了就该显示出来',
      );
      expect(find.text('whisper-model'), findsOneWidget);
    });
  });

  group('默认模型卡 · 叶区段搬走了（模型选择合并成一页）', () {
    testWidgets('⚠️ 首卡**不再**有叶区段 —— 叶区用哪个模型在「代理」页设', (
      tester,
    ) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();

      // ⚠️ 首卡只留**全局**两段（对话模型下拉 ＋ 全局分档默认）⇒ ⇒
      // 「每个叶区用哪个模型」这件事**只有一处**能改（两处各算各的 ⇒ ⇒
      // 用户在这一页改了、那边显示的却是另一份）。
      expect(find.byType(LobeModelOverrideRow), findsNothing);
      expect(find.byType(LobeCapabilityRow), findsNothing);
    });

    testWidgets('底部那行说明在，**不再有「去代理页」按钮**（卡片已在代理页）', (
      tester,
    ) async {
      await tester.pumpWidget(buildCard(providers: [brainProvider()]));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      expect(find.text(l10n.brainModelCardLobeHint), findsOneWidget);
      // ⚠️ **不再给跳页按钮**（2026-11-23）—— 这张卡**搬进**了代理页
      // ⇒ ⇒ 那个按钮会从代理页跳回代理页 ⇒ ⇒ **点了没反应**
      // ⇒ ⇒ 不给一个必然无效的入口（那正是「失败长得像成功」）。
      expect(find.byType(TextButton), findsNothing);
    });
  });

  group('默认模型卡 · 长候选不许撑爆行（黄黑条纹回归钉）', () {
    // 真机 2026-11-15 能力页两处黄黑条纹（图片生成 1.8px、叶区图片行
    // 8px）。机制（SDK dropdown.dart）：下拉按钮的显示区是**全体候选的
    // IndexedStack** ⇒ 宽度＝最长那条，与当前显示值无关 —— 「不指定」
    // 也照样被长引擎 id 撑爆；不展开时候选＋箭头超出行宽 ⇒ RenderFlex
    // 右溢出（箭头被推到 flex 之外，条纹贴在它左边）。
    const longEngineId =
        'MiniMax/very-long-registered-engine-identifier-overflow-regression';

    testWidgets('⚠️ 手机宽度下分档行与叶区行都不许 RenderFlex 溢出', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(360, 780));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildCard(
        providers: [brainProvider()],
        view: const CapabilityDefaultsView(
          capabilities: ['llm', 'asr', 'tts', 'image_gen'],
          engineResolved: ['asr', 'tts', 'image_gen'],
          registered: {
            'asr': [longEngineId],
            'tts': [longEngineId],
            'image_gen': [longEngineId],
          },
        ),
      ));
      await tester.pumpAndSettle();

      // 溢出会以 FlutterError 现形 ⇒ takeException 必须是 null。
      expect(tester.takeException(), isNull);
    });

    testWidgets('⚠️ 展开后长候选单行截断显示，不折行撑高按钮', (tester) async {
      await tester.binding.setSurfaceSize(const Size(360, 780));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(buildCard(
        providers: [brainProvider()],
        view: const CapabilityDefaultsView(
          capabilities: ['llm', 'asr', 'image_gen'],
          engineResolved: ['image_gen'],
          registered: {
            'image_gen': [longEngineId],
          },
        ),
        serverDefaults: const {'image_gen': longEngineId},
      ));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      // 当前值＝那条长 id ⇒ 收起态必须看得见它（被截断，不是消失）。
      final dropdown = find.descendant(
        of: find.byType(CapabilityDefaultSection),
        matching: find.byWidgetPredicate(
          (w) =>
              w is DropdownButtonFormField<String> &&
              w.key is ValueKey<String> &&
              (w.key as ValueKey<String>).value.startsWith('cap-default-'),
        ),
      );
      expect(dropdown, findsOneWidget);
      final button = find.descendant(
        of: dropdown,
        matching: find.byType(DropdownButton<String>),
      );
      // isExpanded 真挂上了（回归钉：摘掉 ⇒ 上一条溢出红、这一条形状红）。
      expect(tester.widget<DropdownButton<String>>(button).isExpanded, isTrue);
    });
  });
}

/// 假的端脑 client —— 下发路由与分档默认都是纯本地的，
/// 不该在 widget 测试里真发 HTTP。
class _FakeTelencephalonClient extends TelencephalonClient {
  _FakeTelencephalonClient() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<RegisteredProvider>> listProviders() async => const [];

  /// **大脑面当前**的分档默认（写路径要先读它当**合并基线**）。
  ///
  /// 用例用它摆出「别的客户端（桌面矩阵卡）已经写了哪些格子」⇒ ⇒
  /// 才能钉住「本机一次写不许把对方抹掉」。
  ///
  /// ⚠️ 默认模型的**唯一真源是大脑面**（2026-11-20 用户裁决）⇒ ⇒ 这两张表
  /// 走 `GET /model/defaults` ⇒ ⇒ 端脑那条能力目录**不再带默认值**。
  Map<String, String> serverDefaults = const {};
  Map<String, Map<String, String>> serverLobeDefaults = const {};

  /// **写路径基线读**（`getBrainModelDefaults`）读了几次 —— 钉「**不许盲
  /// 发**」：写之前必须有一次 GET（大脑面那份）。
  int capabilityDefaultsReads = 0;

  /// 置 true ⇒ 读取失败（大脑没起 / 钥匙不对）—— 用来钉「读不到基线 ⇒
  /// **不发**」这一格。
  ///
  /// ⚠️ 真件里这两面读不通是**同一个原因**（大脑没起 / 钥匙不对）⇒ ⇒
  /// 一个开关一起管。
  bool failCapabilityDefaultsRead = false;

  @override
  Future<Map<String, dynamic>> getCapabilityDefaults() async {
    // ⚠️ **能力目录面**（端脑）—— 只有词表 / engine_resolved / registered
    // ⇒ ⇒ **不带默认值**（2026-11-20 默认模型迁大脑面）⇒ ⇒ 拿它当当前值
    // = 读到空表（失败长得像成功：界面看着「没配过」）。
    if (failCapabilityDefaultsRead) {
      throw Exception('capability-catalog unreachable');
    }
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
    if (failCapabilityDefaultsRead) {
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
