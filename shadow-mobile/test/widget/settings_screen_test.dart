import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadcn_ui/shadcn_ui.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/providers/legacy_import_provider.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/providers/ziti_config_provider.dart';
import 'package:shadow_mobile/screens/settings_screen.dart';
import 'package:shadow_mobile/services/log_service.dart';
import 'package:shadow_mobile/services/ziti_config_service.dart';
import 'package:shadow_mobile/widgets/log_panel_section.dart';
import 'package:shadow_mobile/widgets/settings/astryx_controls.dart';
import 'package:shadow_mobile/widgets/settings/app_info_section.dart';
import 'package:shadow_mobile/widgets/settings/memory_reset_section.dart';
import 'package:shadow_mobile/widgets/settings/memory_retention_section.dart';
import 'package:shadow_mobile/widgets/settings/memory_storage_section.dart';
import 'package:shadow_mobile/widgets/settings/settings_row.dart';

import 'test_helper.dart';

/// 设置页 —— 重构后的契约。
///
/// 2026-10-29 之前这里是 18 个平铺 `ListTile`（审计 F6）；2026-12-04 之前是
/// 12 组平铺（用户逐字：「设置页面种类繁多」）。现在是
/// **5 组常驻 ＋ 折叠的「系统与诊断」＋ 危险操作隔离**。
///
/// 这些测试锁的是**结构契约**，不是像素：
///  - 五个常驻组在，且旧的三个组标题与「局域网大脑」**不在**
///  - 折叠区**折叠时不构建**子树（不是「不显示」）
///  - 零信任卡用**行语言**（下拉在行尾、导入面板默认收起）
///  - 设备发现**只在零信任开启时**出现（用户裁定）
///  - 破坏性操作单独隔离，且**必须二次确认**
/// 日志服务替身 —— 真身会去连 MNN / Prefrontal 的流，测试里没这个通道。
class _MockLogService extends LogService {
  @override
  void connectMnn() {}
}

void main() {
  testSetup();

  Future<void> pumpSettings(
    WidgetTester tester, {
    VoidCallback? onReset,
    ZitiMode zitiMode = ZitiMode.off,
  }) async {
    await pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          ...getTestOverrides(),
          logServiceProvider.overrideWith((ref) => _MockLogService()),
          // ⚠️ **记忆段在 initState 里真去读大脑的配置** ⇒ ⇒ 测试里那个调用
          // **永不返回** ⇒ ⇒ 那一格停在**加载态**（不定进度条＝永远在动）
          // ⇒ ⇒ `pumpAndSettle` **必超时** ⇒ ⇒ 整页的用例全红。
          // ⇒ ⇒ 给一份**当场就答**的替身（见 test_helper.dart）。
          encephalonClientProvider.overrideWithValue(FakeSettingsClient()),
          // ⚠️ **旧包迁移那一段真去读盘** ⇒ ⇒ fake-async 区里不落地 ⇒ ⇒
          //    那一格永远转圈 ⇒ ⇒ 整页用例全红 ⇒ ⇒ 换成当场就答的替身。
          legacyImportServiceProvider.overrideWithValue(
            FakeLegacyImportService(),
          ),
          // 内存是异步读的；加载态用的是不定进度条（永远在动），
          // `pumpAndSettle` 会因此超时。测试里直接给一个确定值。
          systemMemoryProvider.overrideWith(
            (ref) async => SystemMemoryInfo(
              totalMb: 4096,
              usedMb: 2048,
              freeMb: 2048,
              usagePercent: 50,
            ),
          ),
          // ⚠️ **门控与零信任卡读的是同一格**（卡片不自己读盘）⇒ ⇒
          // 设备发现那一行的可见性与卡片的四行都由它决定。
          zitiConfigProvider.overrideWith(
            (ref) async => ZitiConfig(mode: zitiMode),
          ),
          zitiIdentitySummaryProvider.overrideWith((ref) async => null),
        ],
        child: withShadTheme(
          MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: SettingsScreen(
              // ⚠️ **原样传**（不再兜一个空动作）—— 兜空动作会让危险区变成
              // 「点了没反应的按钮」⇒ ⇒ 没有真动作 ⇒ ⇒ 那一格整块不画。
              onReset: onReset,
            ),
          ),
        ),
      ),
    );
    // 零信任卡从 provider 播种本地状态要一拍（await + setState）。
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
  }

  /// 设置页很长，危险操作区在 800×600 测试窗之外 —— 先滚到可见再点。
  Future<void> tapVisible(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }




  group('设置页分组结构', () {
    testWidgets('渲染设置页并有返回入口', (WidgetTester tester) async {
      await pumpSettings(tester);

      expect(find.byType(Scaffold), findsOneWidget);
      expect(find.text('Settings'), findsOneWidget);
    });

    testWidgets('五个常驻组都在（12 组并成 5 组）', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsGroupAppearance), findsOneWidget);
      expect(find.text(l10n.settingsGroupVoice), findsOneWidget);
      expect(find.text(l10n.settingsGroupRemote), findsOneWidget);
      expect(find.text(l10n.settingsGroupMemory), findsOneWidget);
      expect(find.text(l10n.settingsGroupCapabilities), findsOneWidget);
      // 折叠的那一组也在（只是内容不构建）。
      expect(find.text(l10n.settingsGroupDiagnostics), findsOneWidget);
    });

    testWidgets('旧的「运行时」「连接」「高级」三组与局域网大脑都不在', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      // ⚠️ 用**字面量** —— 那几个键随组一起删了（留着就是死键）。
      // 新组名里含同样的词（"Connections & remote brain"）⇒ ⇒ find.text
      // 比的是**整串**，不会被子串误伤。
      expect(find.text('Runtime'), findsNothing);
      expect(find.text('Connections'), findsNothing);
      expect(find.text('Advanced'), findsNothing);
      // 局域网大脑整条删除（用户逐字：「局域网发现是十分不安全的删除这个功能」）。
      expect(find.text('LAN brain'), findsNothing);
      expect(find.text('局域网大脑'), findsNothing);
    });

    testWidgets('系统与诊断默认折叠 —— 内容根本不构建', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      // 两个折叠标题在。
      expect(find.text(l10n.settingsAdvancedRuntime), findsOneWidget);
      expect(find.text(l10n.settingsAdvancedLogs), findsOneWidget);
      // 但折叠区里的内容不在（日志面板 / 内存那一格只有展开后才渲染）。
      expect(find.byType(LogPanelSection), findsNothing);
      expect(find.byType(MemoryUsageBlock), findsNothing);
      // 旧入口整条删除 ⇒ 那两个标题不该再出现。
      expect(find.text('遗留运行时'), findsNothing);
      expect(find.text('嵌入式 Prefrontal'), findsNothing);
    });

    testWidgets('折叠时日志面板不会被构建（不会偷偷连日志流）', (WidgetTester tester) async {
      await pumpSettings(tester);

      expect(find.byType(LogPanelSection), findsNothing);
    });

    testWidgets('「应用信息」折叠块默认收着（2026-12-21）—— 展开后那一格才建', (WidgetTester tester) async {
      // ⚠️ 替身回 null ＝「宿主没有这条桥」的应答形状（widget 测试是假时钟
      // ⇒ 不挂替身的通道永远不回 ⇒ 那一格停在「在途」测不到）。
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(
        const MethodChannel('com.ibloc.shadow/app_info'),
        (call) async => null,
      );
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(
          const MethodChannel('com.ibloc.shadow/app_info'),
          null,
        );
      });

      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      // 折叠标题在，但内容不构建（折叠时不 fetch ⇒ 不会连到宿主桥）。
      expect(find.text(l10n.settingsAppInfo), findsOneWidget);
      expect(find.byType(AppInfoSection), findsNothing);
      expect(find.text(l10n.settingsAppInfoUnreadable), findsNothing);

      await tapVisible(tester, find.text(l10n.settingsAppInfo));

      // 桥不在（替身回 null）⇒ 展开后走「读不到」态（诚实，不画假值）。
      expect(find.byType(AppInfoSection), findsOneWidget);
      expect(find.text(l10n.settingsAppInfoUnreadable), findsOneWidget);
      expect(find.text('0.0.0'), findsNothing);
    });

    testWidgets('展开「日志」后能看到日志面板', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      await tapVisible(tester, find.text(l10n.settingsAdvancedLogs));

      expect(find.byType(LogPanelSection), findsOneWidget);
      expect(find.text(l10n.logsEmpty), findsOneWidget);
    });

    testWidgets('展开「运行时状态」后内存那一格才建起来', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      await tapVisible(tester, find.text(l10n.settingsAdvancedRuntime));

      expect(find.byType(MemoryUsageBlock), findsOneWidget);
      expect(find.text(l10n.settingsMemoryUsage), findsOneWidget);
    });

    testWidgets('手工「大脑后端地址」表单整条不在（只许选，不许填）', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      // 地址输入框的占位符不该出现在树上 —— 配置字段仍在（AppConfigService
      // 内部槽位，读面不动），但**界面入口已收口**。
      //
      // ⚠️ 这里**不能**再断「Save 不在」—— 零信任卡现在有一行保存（行语言
      // 的第四格），Save 这个词在页面上是合法存在的。
      expect(find.text('http://127.0.0.1:60080'), findsNothing);
    });

    testWidgets('弹层里没有 Material 祖先也不崩（ShadSheet 不提供 Material）', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      await tapVisible(tester, find.text(l10n.settingsBackground));

      // 合并弹层：对话框底色的色块行（SettingsRow，不依赖 Material）与
      // 聊天背景图的操作行同层可见。
      expect(find.text(l10n.settingsSurfaceInk), findsOneWidget);
      expect(find.text(l10n.settingsChatBackgroundPick), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('零信任卡用行语言（2026-12-04 换皮）', () {
    testWidgets('四格都是行；角色是行尾下拉；导入面板默认收起', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      // 行标题在（不再是裸 Text + Wrap 按钮）。
      expect(find.text(l10n.zitiMode), findsOneWidget);
      expect(find.text(l10n.zitiService), findsOneWidget);
      // ⚠️ 英文里 `zitiIdentity` 与身份导航行的 `identityTitle` **同词**
      // ⇒ ⇒ 标题钉 findsWidgets，卡片那一行**唯一**的副标题钉 1。
      expect(find.text(l10n.zitiIdentity), findsWidgets);
      expect(find.text(l10n.zitiIdentityNone), findsOneWidget);
      // 角色用下拉（与 TTS 引擎、能力授权同一套装配形状）。
      expect(find.byType(ShadSelect<ZitiMode>), findsOneWidget);
      // ⚠️ **导入面板默认收起** —— 原来那张卡常驻一个 120px 的 textarea。
      expect(find.byType(SettingTextarea), findsNothing);
    });

    testWidgets('点「导入身份」才把粘贴面板展开', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      await tapVisible(tester, find.text(l10n.zitiImport));

      expect(find.byType(SettingTextarea), findsOneWidget);
      expect(find.text(l10n.zitiIdentityImportTitle), findsOneWidget);
    });
  });

  group('设备发现只在零信任开启时可用（用户裁定）', () {
    testWidgets('零信任没开 ⇒ ⇒ 那一行不画', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsDeviceDiscovery), findsNothing);
      // 负控：同一组的其它行照常在（否则「门控」与「整组坏了」长得一样）。
      expect(find.text(l10n.encephalonFlows), findsOneWidget);
    });

    testWidgets('零信任开着 ⇒ ⇒ 那一行在', (WidgetTester tester) async {
      await pumpSettings(tester, zitiMode: ZitiMode.client);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsDeviceDiscovery), findsOneWidget);
      expect(find.text(l10n.settingsDeviceDiscoveryDesc), findsOneWidget);
    });
  });

  group('记忆三节并成一组', () {
    testWidgets('三节都在「记忆」这一组里', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsGroupMemory), findsOneWidget);
      expect(find.byType(MemoryStorageSection), findsOneWidget);
      expect(find.byType(MemoryRetentionSection), findsOneWidget);
      expect(find.byType(MemoryResetSection), findsOneWidget);
    });
  });

  group('TTS 合并为 1 组 2 项', () {
    testWidgets('TTS 不再是 4 个平铺 tile，而是 2 行', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      // 引擎选择 + 试听 —— 两行
      expect(find.text(l10n.ttsEngine), findsOneWidget);
      expect(find.text(l10n.ttsTest), findsOneWidget);
      // 原来的「引擎状态」标题行不再单独成行
      expect(find.text(l10n.ttsStatus), findsNothing);
    });
  });

  group('破坏性操作隔离', () {
    testWidgets('重置引擎在独立的危险操作组里', (WidgetTester tester) async {
      await pumpSettings(tester, onReset: () {});

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsDangerZone), findsOneWidget);
      expect(find.text(l10n.resetEngine), findsOneWidget);
    });

    testWidgets('**没有真动作** ⇒ ⇒ 危险区整块不画（不给点了没反应的按钮）', (
      WidgetTester tester,
    ) async {
      // ⚠️ 2026-11-24：对话页那枚齿轮被摘掉（用户逐字）⇒ ⇒ 设置内容留在
      // 「能力」→「系统」那一档 ⇒ ⇒ 那一档**带真动作** ⇒ ⇒ 危险区跟着
      // **动作**走，不跟着「嵌入」走。
      // ⇒ ⇒ 这一条钉的是反面：**没有动作就不许有按钮**（失败长得像成功）。
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsDangerZone), findsNothing);
      expect(find.text(l10n.resetEngine), findsNothing);
    });

    testWidgets('点重置引擎不会直接执行 —— 先弹确认框', (WidgetTester tester) async {
      var resetCalled = false;
      await pumpSettings(tester, onReset: () => resetCalled = true);

      final l10n = l10nOf(tester);
      await tapVisible(tester, find.text(l10n.resetEngine));

      // 确认框出现，且此时还没执行
      expect(find.text(l10n.resetEngineConfirmDesc), findsOneWidget);
      expect(resetCalled, isFalse);

      // 取消 → 仍然不执行
      await tester.tap(find.text(l10n.cancel));
      await tester.pumpAndSettle();
      expect(resetCalled, isFalse);
    });

    testWidgets('确认后才执行重置', (WidgetTester tester) async {
      var resetCalled = false;
      await pumpSettings(tester, onReset: () => resetCalled = true);

      final l10n = l10nOf(tester);
      await tapVisible(tester, find.text(l10n.resetEngine));

      await tester.tap(find.text(l10n.resetEngineConfirm));
      await tester.pumpAndSettle();

      expect(resetCalled, isTrue);
    });
  });

  group('能力入口可达', () {
    testWidgets('大脑运行时入口在「连接与远端大脑」组里', (WidgetTester tester) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsEncephalonEmbedded), findsOneWidget);
      expect(find.text(l10n.settingsEncephalonEmbeddedDesc), findsOneWidget);
    });

    testWidgets('旧的嵌入式 Prefrontal 入口已经彻底删除', (WidgetTester tester) async {
      await pumpSettings(tester);

      // 「遗留运行时」折叠区整体没了 ⇒ 「嵌入式 Prefrontal」那行再也点不到。
      expect(find.text('遗留运行时'), findsNothing);
      expect(find.text('嵌入式 Prefrontal'), findsNothing);
    });

    testWidgets('大脑流程与身份入口都在；共鸣入口已摘（共鸣只有网页版）', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.encephalonFlows), findsOneWidget);
      // ⚠️ 英文里 `identityTitle`（身份导航行）与 `zitiIdentity`（零信任卡的
      // 身份行）**同词** ⇒ ⇒ 标题钉 findsWidgets，**唯一**的那句副标题钉 1。
      expect(find.text(l10n.identityTitle), findsWidgets);
      expect(find.text(l10n.identityTitleDesc), findsOneWidget);
      // ⚠️ **2026-11-20 裁定：共鸣只有网页版** ⇒ 设置页不再有共鸣入口。
      expect(find.text('Resonance管理'), findsNothing);
    });
  });

  group('已去 Material', () {
    testWidgets('不再使用 Material 的 ListTile', (WidgetTester tester) async {
      await pumpSettings(tester);

      expect(find.byType(ListTile), findsNothing);
    });

    testWidgets('不再使用 Material 的 SegmentedButton / Switch', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      expect(find.byType(SegmentedButton<ThemeMode>), findsNothing);
      expect(find.byType(Switch), findsNothing);
    });

    testWidgets('行用自建的 SettingsRow（不依赖 Material 祖先）', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      expect(find.byType(SettingsRow), findsWidgets);
      expect(find.byType(SettingsGroup), findsWidgets);
    });
  });

  group('明暗档（「主题」那一行）', () {
    testWidgets('默认是**跟随系统** —— 行上显示的就是那一档自己的名字', (
      WidgetTester tester,
    ) async {
      await pumpSettings(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.theme), findsOneWidget);
      // ⚠️ 是「跟随系统」**自己的**键 —— 不是借对话框底色那一档的「跟随主题」
      //    （以前这一行显示的是后者 ⇒ 明暗档与底色两个概念共用一句文案）。
      expect(find.text(l10n.settingsThemeModeSystem), findsOneWidget);
      expect(find.text(l10n.settingsFollowTheme), findsNothing);
      expect(find.text(l10n.settingsThemeModeLight), findsNothing);
      expect(find.text(l10n.settingsThemeModeDark), findsNothing);
    });

    testWidgets('选了深色 ⇒ 行上变成「深色」', (WidgetTester tester) async {
      await pumpSettings(tester);

      final container = ProviderScope.containerOf(
        tester.element(find.byType(SettingsScreen)),
      );
      container.read(themeModeProvider.notifier).setThemeMode(ThemeMode.dark);
      await tester.pump();

      final l10n = l10nOf(tester);
      expect(find.text(l10n.settingsThemeModeDark), findsOneWidget);
      expect(find.text(l10n.settingsThemeModeSystem), findsNothing);
    });
  });
}
