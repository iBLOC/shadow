import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/widgets/settings/app_info_section.dart';

import 'test_helper.dart';

/// 「应用信息」折叠块（2026-12-21）—— 设置 → 系统与诊断。
///
/// 判据只钉**行为**（承「判据要断言真正发出去的那个东西」）：
/// · 真把宿主桥回包里的四格**画到屏上**（不自造一份数据）；
/// · 桥不在 ⇒ 明说「读不到」—— **不许**拿假值冒充数据；
/// · 在途 ⇒ 既不画值也不画「读不到」。
void main() {
  testSetup();

  Future<void> pumpSection(WidgetTester tester) async {
    await pumpWidgetForTest(
      tester,
      withShadTheme(
        MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('en')],
          locale: const Locale('en'),
          home: Scaffold(
            body: ListView(children: [const AppInfoSection()]),
          ),
        ),
      ),
    );
    await tester.pump();
  }

  /// 给「应用信息」那条通道挂替身（与宿主 `APP_INFO_CHANNEL` 逐字同源）。
  void mockChannel(Future<Object?>? Function(MethodCall) handler) {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('com.ibloc.shadow/app_info'),
          handler,
        );
  }

  // 每条用例后摘掉替身 —— 不许一条用例的回包漏进下一条（夹具互踩那一族）。
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('com.ibloc.shadow/app_info'),
          null,
        );
  });

  testWidgets('桥回包的四格逐格上屏（不自造一份数据）', (tester) async {
    mockChannel((call) async {
      expect(call.method, 'getAppInfo');
      return <Object?, Object?>{
        'version': '0.0.1',
        'versionCode': 1,
        'packageName': 'com.ibloc.shadow',
        'buildTime': '2026-12-21T10:00:00Z',
        'buildCommit': 'e97addab',
        'sdkInt': 34,
        'abi': 'arm64-v8a',
      };
    });
    await pumpSection(tester);
    await tester.pumpAndSettle();

    final l10n = l10nOf(tester);
    expect(find.text(l10n.settingsAppInfoVersion), findsOneWidget);
    expect(find.text('0.0.1'), findsOneWidget);
    expect(find.text(l10n.settingsAppInfoBuildTime), findsOneWidget);
    expect(find.text('2026-12-21T10:00:00Z'), findsOneWidget);
    expect(find.text(l10n.settingsAppInfoCommit), findsOneWidget);
    expect(find.text('e97addab'), findsOneWidget);
    expect(find.text(l10n.settingsAppInfoPlatform), findsOneWidget);
    expect(find.text('Android 34 · arm64-v8a'), findsOneWidget);
    // 「读不到」不许跟真值同屏。
    expect(find.text(l10n.settingsAppInfoUnreadable), findsNothing);
  });

  testWidgets('桥不在 ⇒ 明说「读不到」，不许画假值冒充数据', (tester) async {
    // ⚠️ 替身回 **null** —— 那正是「宿主侧没有这条桥」时引擎的应答形状
    // （null 回包 ⇒ invokeMethod 抛 MissingPluginException ⇒ fetch 返回 null）。
    // ⚠️ 不能**不挂**替身：widget 测试是假时钟，真平台线程不在跑
    // ⇒ 不挂替身的通道**永远不回** ⇒ 那一格停在「在途」，测不到这一态。
    mockChannel((call) => null);
    await pumpSection(tester);
    await tester.pumpAndSettle();

    final l10n = l10nOf(tester);
    expect(find.text(l10n.settingsAppInfoUnreadable), findsOneWidget);
    // 负控：假值与空值都不许出现。
    expect(find.text('0.0.0'), findsNothing);
    expect(find.text('unknown'), findsNothing);
  });

  testWidgets('在途 ⇒ 既不画值也不画「读不到」', (tester) async {
    mockChannel((call) => Completer<Object?>().future);
    await pumpSection(tester);
    await tester.pump();

    final l10n = l10nOf(tester);
    expect(find.text(l10n.settingsAppInfoUnreadable), findsNothing);
    expect(find.text('0.0.1'), findsNothing);
  });
}
