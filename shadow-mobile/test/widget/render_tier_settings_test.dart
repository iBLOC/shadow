import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadcn_ui/shadcn_ui.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/providers/legacy_import_provider.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/providers/render_tier.dart';
import 'package:shadow_mobile/providers/ziti_config_provider.dart';
import 'package:shadow_mobile/screens/settings_screen.dart';
import 'package:shadow_mobile/services/log_service.dart';
import 'package:shadow_mobile/services/ziti_config_service.dart';
import 'package:shadow_mobile/widgets/chat/local_chat_view.dart';

import '../unit/agui_fakes.dart';
import '../unit/fake_app_settings.dart';
import 'test_helper.dart';

/// 日志服务替身 —— 真身会去连 MNN / Prefrontal 的流，测试里没这个通道。
class _MockLogService extends LogService {
  @override
  void connectMnn() {}
}

/// 一个**能塞初始消息**的 notifier（判据专用）。
class _SeedableChatNotifier extends ChatNotifier {
  _SeedableChatNotifier(FakeAppSettings repo)
    : super(MockTts(), ToolMockClient(), settings: repo);

  /// ⚠️ **用 copyWith** ⇒ ⇒ 那一档（默认档／临时覆盖）**不被抹掉**。
  void seedMessages(List<ChatMessageModel> messages) {
    state = state.copyWith(messages: messages, sessionId: 'conv-1');
  }
}

/// 「默认渲染档」—— 设置页那一行 ＋ `text` 档的旁路。
///
/// ⚠️ **主界面上那枚芯片撤了**（2026-12-27 用户逐字）⇒ ⇒ 渲染档**只在设置页**
/// 里设 ⇒ ⇒ 这一族现在钉的是「**主界面上没有它**」＋「**机制仍在**」。
///
/// ⚠️ 这一组钉的是**接线**（真的落盘、真的按档走、真的不改历史观感）；
/// 「枚举／默认值／透出」那一族在 `test/unit/render_tier_test.dart`。
void main() {
  testSetup();

  late FakeAppSettings repo;

  setUp(() {
    repo = FakeAppSettings();
  });

  const delegates = <LocalizationsDelegate<dynamic>>[
    AppLocalizations.delegate,
    GlobalMaterialLocalizations.delegate,
    GlobalWidgetsLocalizations.delegate,
  ];

  Future<void> pumpSettings(WidgetTester tester) async {
    await pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          ...getTestOverrides(),
          chatProvider.overrideWith((ref) => _SeedableChatNotifier(repo)),
          logServiceProvider.overrideWith((ref) => _MockLogService()),
          // ⚠️ **记忆段在 initState 里真去读大脑的配置** ⇒ ⇒ 测试里给一份
          // **当场就答**的替身（否则那一格永远转圈 ⇒ 整页用例全红）。
          encephalonClientProvider.overrideWithValue(FakeSettingsClient()),
          legacyImportServiceProvider.overrideWithValue(
            FakeLegacyImportService(),
          ),
          systemMemoryProvider.overrideWith(
            (ref) async => SystemMemoryInfo(
              totalMb: 4096,
              usedMb: 2048,
              freeMb: 2048,
              usagePercent: 50,
            ),
          ),
          zitiConfigProvider.overrideWith(
            (ref) async => ZitiConfig(mode: ZitiMode.off),
          ),
          zitiIdentitySummaryProvider.overrideWith((ref) async => null),
        ],
        child: withShadTheme(
          MaterialApp(
            localizationsDelegates: delegates,
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const SettingsScreen(onReset: null),
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
  }

  /// 对话页那一棵树（芯片 ＋ 消息流）。
  Widget chatWrap(ChatState state, ChatNotifier notifier) {
    return ProviderScope(
      overrides: [
        ...getTestOverrides(),
        chatProvider.overrideWith((ref) => notifier),
      ],
      // ⚠️ **要装 shadcn 主题** —— 那枚芯片点开的是 shad 的底单
      // （生产根部就挂着这一层 ⇒ ⇒ 真机上开得了）。
      child: withShadTheme(
        MaterialApp(
          localizationsDelegates: delegates,
          supportedLocales: const [Locale('en')],
          locale: const Locale('en'),
          home: Scaffold(
            body: LocalChatView(
              chatState: state,
              l10n: AppLocalizationsEn(),
              isDark: false,
              scrollController: ScrollController(),
              promptController: TextEditingController(),
              onSendMessage: () {},
              onSpeak: () {},
              onPickImage: () {},
              onCaptureImage: () {},
              onPickFile: () {},
              onStartAudioRecording: () {},
              onFinishRecording: (cancel) async {},
              onCaptureVideo: () {},
            ),
          ),
        ),
      ),
    );
  }

  /// 一段**真的像 OpenUI 程序**的助手消息。
  const String program = 'root = TaskCard("Ship it", null, "pending", "low")';

  group('设置页「外观」组：默认渲染档', () {
    testWidgets('那一行在（而且是三选一）', (tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsRenderTier), findsOneWidget);
      expect(find.byType(ShadSelect<RenderTier>), findsOneWidget);
    });

    testWidgets('改那一行 ⇒ ⇒ 落盘到既有那张表', (tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      final Finder select = find.byType(ShadSelect<RenderTier>);
      await tester.ensureVisible(select);
      await tester.pumpAndSettle();
      await tester.tap(select);
      await tester.pumpAndSettle();
      await tester.tap(find.text(l10n.renderTierText).last);
      await tester.pumpAndSettle();

      // ⚠️ **落盘的是既有那张表的那一个键** ⇒ ⇒ 不是内存、不是新表。
      expect(repo.values[renderTierSettingKey], 'text');
    });

    testWidgets('改了以后行上显示的就是新那一档', (tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      // ⚠ 2026-12-24 19:3x 起默认档＝openui ⇒ ⇒ 行上显示的是「完整 OpenUI」。
      expect(find.text(l10n.renderTierOpenUi), findsOneWidget);

      final Finder select = find.byType(ShadSelect<RenderTier>);
      await tester.ensureVisible(select);
      await tester.pumpAndSettle();
      await tester.tap(select);
      await tester.pumpAndSettle();
      await tester.tap(find.text(l10n.renderTierText).last);
      await tester.pumpAndSettle();

      expect(find.text(l10n.renderTierText), findsOneWidget);
      expect(find.text(l10n.renderTierOpenUi), findsNothing);
    });
  });

  group('对话内**不再有**那枚芯片（渲染档只在设置页里设）', () {
    testWidgets('主界面上**没有**那枚芯片（默认档＝openui 也不出现）', (tester) async {
      // ⚠️ **先落盘再造 notifier** —— 读盘发生在构造那一刻 ⇒ ⇒ 晚一步就
      // 读不到（那不是实现的错，是夹具的顺序错）。
      repo.values[renderTierSettingKey] = 'openui';
      final notifier = _SeedableChatNotifier(repo);

      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pump(const Duration(milliseconds: 50));
      // 读盘落地后重画（生产里父组件拿 provider 的状态重建）。
      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();

      // ⚠️ 2026-12-27 用户逐字：「删掉主界面上的『完整 OpenUI』渲染档芯片／
      // 按钮」⇒ ⇒ 主界面上**一个字都不许有**（不许换成别的小控件继续留着）。
      expect(find.text('Full OpenUI'), findsNothing);
      expect(find.text('Plain text'), findsNothing);
    });

    testWidgets('临时覆盖机制**仍在**（只是主界面那一枚撤了）', (tester) async {
      // ⚠️ **先落盘再造 notifier**（同上）。
      repo.values[renderTierSettingKey] = 'openui';
      final notifier = _SeedableChatNotifier(repo);

      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();

      // ⚠️ 入口撤了，**机制不许跟着没** ⇒ ⇒ 覆盖仍赢过设置里的默认档。
      notifier.setRenderTierOverride(RenderTier.text);
      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();

      expect(notifier.state.renderTierOverride, RenderTier.text);
      expect(notifier.state.renderTier, RenderTier.text);

      // 主界面上**依然**没有那枚芯片（撤的是入口，不是换个地方又长出来）。
      expect(find.text('Plain text'), findsNothing);
      expect(find.text('Full OpenUI'), findsNothing);
    });
  });

  group('`text` 档的旁路 ＋ 切档只影响后续消息', () {
    testWidgets('auto 档 ⇒ ⇒ 同一段程序画成面', (tester) async {
      final notifier = _SeedableChatNotifier(repo);
      // ⚠ 2026-12-24 起**默认档是 openui** ⇒ ⇒ 这一条要量的是「auto 那一档
      // 本身」⇒ ⇒ 显式把它钉住（否则量的是默认档，不是 auto）。
      notifier.setRenderTierOverride(RenderTier.auto);
      notifier.seedMessages(<ChatMessageModel>[
        ChatMessageModel(program, ChatRole.assistant),
      ]);

      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();

      expect(find.text('Ship it'), findsOneWidget);
      expect(find.textContaining('root = TaskCard'), findsNothing);
    });

    testWidgets('text 档 ⇒ ⇒ 程序显示源码原文，不画成面', (tester) async {
      final notifier = _SeedableChatNotifier(repo);
      notifier.seedMessages(<ChatMessageModel>[
        ChatMessageModel(program, ChatRole.assistant),
      ]);
      notifier.setRenderTierOverride(RenderTier.text);

      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();

      expect(find.textContaining('root = TaskCard'), findsOneWidget);
      expect(find.text('Ship it'), findsNothing);
    });

    testWidgets('**切档只影响后续消息** ⇒ ⇒ 已经画出来的那条不改观感', (tester) async {
      final notifier = _SeedableChatNotifier(repo);
      notifier.seedMessages(<ChatMessageModel>[
        ChatMessageModel(program, ChatRole.assistant),
      ]);

      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();
      expect(find.text('Ship it'), findsOneWidget);

      // 现在切到 text 档 ⇒ ⇒ **历史那条不改观感**（不变成源码）。
      notifier.setRenderTierOverride(RenderTier.text);
      await tester.pumpWidget(chatWrap(notifier.state, notifier));
      await tester.pumpAndSettle();

      expect(find.text('Ship it'), findsOneWidget);
      expect(find.textContaining('root = TaskCard'), findsNothing);
    });
  });
}
