import 'dart:io';

import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shadcn_ui/shadcn_ui.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/providers/service_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/services/legacy_migration/legacy_import_service.dart';
import 'package:shadow_mobile/services/legacy_migration/legacy_models.dart';
import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/theme/astryx_scheme.dart';
import 'package:shadow_mobile/theme/app_tokens.g.dart';
import 'package:shadow_mobile/theme/shad_scheme.g.dart';
import 'package:shadow_mobile/tts_engine.dart';

void testSetup() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  // ⚠️⚠️ **「用户喊停」住在 AppConfigService 这个**单例**上** ⇒ 一条用例调了
  //    `stop()` ⇒ ⇒ 它就把标记置上了 ⇒ ⇒ **后面的用例全被污染**（它们默认
  //    期望「没喊停过」⇒ 大脑起不来 ⇒ ⇒ 在「条件在 Ns 内没成立」上红 ⇒ ⇒
  //    **失败长得像实现坏了**）⇒ ⇒ 每个用例前都抹回 false。
  //
  //    ⚠️ 落盘目标也指向**临时文件** —— 单测里没有 `path_provider` 的平台实现
  //    ⇒ 真去调会抛 MissingPluginException ⇒ ⇒ 落盘**静默失败**（那正好是
  //    「配了不生效」那一族的病）。
  late Directory cfgDir;
  late File cfgFile;

  setUpAll(() async {
    cfgDir = await Directory.systemTemp.createTemp('shadow-cfg-widget');
    cfgFile = File('${cfgDir.path}/app_config.json');
  });

  setUp(() async {
    AppConfigService.configFileOverride = () async => cfgFile;
    await AppConfigService().setBrainStoppedByUser(false);
  });

  tearDownAll(() async {
    AppConfigService.configFileOverride = null;
    // ⚠️ **删不掉就算了** —— 落盘是**不阻塞**的 ⇒ ⇒ 可能还有一次写入正在飞
    //    ⇒ ⇒ Windows 上那个文件正被占着 ⇒ ⇒ deleteSync 抛
    //    PathAccessException ⇒ ⇒ 那样「清理」就变成了「测试失败」
    //    ⇒ ⇒ systemTemp 里留一个几十字节的目录，不值得让测试红。
    try {
      if (cfgDir.existsSync()) {
        cfgDir.deleteSync(recursive: true);
      }
    } catch (_) {
      // 留着吧。
    }
  });
}

/// **设置页那几段的替身 client** —— 「读得到，但读回来是空的」。
///
/// ⚠️ **为什么必须有它**（2026-12-17 实测）：设置页里的记忆段（保留／存储）
/// 在 `initState` 里**真去读大脑的配置**（`client.configSection`／
/// `client.storageDefaults`）⇒ ⇒ 测试里那个调用**永不返回** ⇒ ⇒ 那一格
/// 停在**加载态** ⇒ ⇒ 加载态是**不定进度条**（**永远在动**）⇒ ⇒
/// `pumpAndSettle` **必超时** ⇒ ⇒ ⇒ 整页的用例全红（而红的那些用例跟
/// 「记忆」毫无关系 —— 失败长得像别的东西）。
///
/// ⇒ ⇒ 所以这里给一份**当场就答**的替身 ⇒ ⇒ 加载态那一格立刻收走
/// ⇒ ⇒ 页面才 settle 得下来。
class FakeSettingsClient extends EncephalonClient {
  FakeSettingsClient() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<Map<String, dynamic>> configSection(String section) async =>
      {'section': section, 'entries': const <Map<String, dynamic>>[], 'applies_when': 'now'};

  @override
  Future<Map<String, dynamic>> storageDefaults() async =>
      {'defaults': const <String, dynamic>{}};
}


/// **旧包迁移那一段的替身** —— 「当场就答，一个字节都不读盘」。
///
/// ⚠️ **为什么必须有它**（2026-12-17 探针实测）：真身在 `initState` 里
/// **真去读盘**（外部目录里那份迁移包 ＋ 私有目录里那份归档）⇒ ⇒ 读盘
/// 走的是**真文件 I/O**（`File.exists()`）**和** `path_provider` ⇒ ⇒ 在
/// widget 判据的 fake-async 区里**两者都不落地**（既不返回、也不报错）
/// ⇒ ⇒ 那一格永远停在**加载态** ⇒ ⇒ 加载态是**不定进度条**（永远在动）
/// ⇒ ⇒ `pumpAndSettle` **必超时** ⇒ ⇒ ⇒ **整页**的用例全红（而红的那些
/// 用例跟这一格毫无关系 —— 失败长得像别的东西）。
///
/// ⇒ ⇒ 这里给一份**当场就答**的替身 ⇒ ⇒ 加载态那一格立刻收走 ⇒ ⇒ 页面
/// 才 settle 得下来。
///
/// ⚠️ **不许只覆写一个方法** —— 那一段一次读**三样**（迁移包／归档／
/// 完整性）⇒ ⇒ 漏一个 ⇒ ⇒ 那一个就永远不落地 ⇒ ⇒ 那一格照样转圈。
class FakeLegacyImportService extends LegacyImportService {
  FakeLegacyImportService() : super();

  @override
  Future<LegacyBundleManifest?> detectBundle() async => null;

  @override
  Future<LegacyArchive?> readArchive() async => null;

  @override
  Future<LegacyArchiveIntegrity?> checkIntegrity() async => null;
}


final mockServiceInfos = [
  // ⚠️ **只有一行** —— 手机上真正在跑的只有**内嵌大脑**。
  // 以前这里摆的是桌面拓扑三件套（Resonance:8080 / Prefrontal:8082 /
  // Hippocampus:8081）—— 那三个在手机上**一个都不存在**（真服务的 provider
  // 早就改成只探内嵌大脑了，见 service_provider_test.dart 那条回归）。
  // 夹具摆着一套**假拓扑**，页面就会渲染出根本不存在的服务行 ⇒ ⇒
  // 「界面上有服务，机器上没有」—— 失败长得像成功。
  ServiceInfo(
    name: 'encephalon',
    displayName: 'Encephalon',
    host: '127.0.0.1',
    port: 40771,
    path: '/.well-known/agent.json',
    status: ServiceStatus.healthy,
  ),
];

List<Override> getTestOverrides() {
  return [
    serviceProvider.overrideWith((ref) => MockServiceNotifier()),
    themeModeProvider.overrideWith((ref) => MockThemeNotifier()),
    chatProvider.overrideWith((ref) => MockChatNotifier()),
    conversationModeProvider.overrideWith(
      (ref) => MockConversationModeNotifier(),
    ),
  ];
}

class MockServiceNotifier extends ServiceNotifier {
  MockServiceNotifier() : super() {
    state = mockServiceInfos;
  }

  @override
  Future<void> checkAll() async {
    // Do nothing - synchronous mock
  }
}

class MockThemeNotifier extends ThemeModeNotifier {
  MockThemeNotifier() : super();

  /// 只改内存、**不落盘** —— 判据里的替身不许真去碰配置文件。
  @override
  Future<void> setThemeMode(ThemeMode mode) async {
    state = mode;
  }

  @override
  void toggleTheme() {
    state = state == ThemeMode.light ? ThemeMode.dark : ThemeMode.light;
  }
}

class MockChatNotifier extends ChatNotifier {
  // 移动端本地 LiteRT 已下线 ⇒ notifier 只剩两个依赖（TTS + 大脑 client）。
  // 以前是 `(LitertEngine, TtsEngine, EncephalonClient, skipInit: true)`。
  MockChatNotifier() : super(TtsEngine(), EncephalonClient());
}

class MockConversationModeNotifier extends ConversationModeNotifier {
  MockConversationModeNotifier() : super(videoCollector: null);
}

Future<void> pumpWidgetForTest(WidgetTester tester, Widget child) async {
  await tester.pumpWidget(child);
  await tester.pump(const Duration(milliseconds: 100));
}

Future<void> completePendingMicrotasks(WidgetTester tester) async {
  await tester.pump(const Duration(milliseconds: 100));
}

/// 装配 shadcn 主题。
///
/// 生产环境 `main.dart` 用 `MaterialApp.router` 的 `builder:` 挂 `ShadTheme`，
/// 页面里所有 shadcn 组件都靠它取配色。测试里也要装一份 —— 否则
/// `ShadTheme.of(context)` 直接抛 FlutterError（静默用默认色更糟）。
///
/// 用的是生产同一套 `ShadScheme.of(...)` 投影 —— 测试与真机看到的是
/// 同一份色板。
///
/// ⚠️ 2026-11-29 M1：根部**同时**挂 astryx 主题（与产品根部的
/// `ShadowAstryxScope` 同一句口径：同一个 seed、两套词汇表）。
/// 不挂 ⇒ ⇒ 任何嵌了 astryx 组件（如日志面板的 `SettingSwitch`）的
/// 测试树报「No AstryxTheme found in the widget tree」——
/// 测试环境必须镜像产品根部，否则「测到了」与「产品里能跑」两格。
Widget withShadTheme(Widget child, {Brightness brightness = Brightness.light}) {
  return ShadTheme(
    data: ShadThemeData(
      colorScheme: ShadScheme.of(
        brightness: brightness,
        accentSeed: AppTokens.accentSeed,
      ),
      brightness: brightness,
    ),
    // mode 用本函数的 brightness —— 它已经喂给 ShadThemeData，
    // 两套词汇表取同一个值，不许「shad 渲染暗、astryx 渲染亮」。
    child: AstryxThemeProvider(
      theme: shadowAstryxTheme(accentSeed: AppTokens.accentSeed),
      mode: brightness == Brightness.dark
          ? AstryxColorMode.dark
          : AstryxColorMode.light,
      child: child,
    ),
  );
}

/// `MaterialApp` 的 `builder:` —— **镜像产品根部**（main.dart 把
/// `ShadowAstryxScope` 挂在 App 根，页面级挂忘一处就是「那一页没有主题」）。
///
/// 任何测试树嵌了委托到 astryx 的组件（`EmptyState` → `AstryxEmptyState`、
/// 设置页的 `SettingSwitch`…）都要走这一句 ⇒ ⇒ 否则组件抛
/// 「No AstryxTheme found in the widget tree」。
/// 挂在 `builder:` 而不是某个页面里：与产品同一格，新增页面天生在作用域里。
Widget astryxRootBuilder(BuildContext context, Widget? child) {
  return ShadowAstryxScope(
    accentSeed: AppTokens.accentSeed,
    child: child ?? const SizedBox.shrink(),
  );
}

/// 取当前 widget 树里的本地化实例。
///
/// 断言文案时用它，而不是把中英文写死 —— 翻译一改，测试不该跟着改。
/// 用 Scaffold 的 element：它在 MaterialApp 之下，能看到 Localizations 作用域。
AppLocalizations l10nOf(WidgetTester tester) {
  final ctx = tester.element(find.byType(Scaffold).first);
  return AppLocalizations.of(ctx)!;
}
