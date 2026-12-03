import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/ziti_config_provider.dart';
import 'package:shadow_mobile/screens/discovery_screen.dart';
import 'package:shadow_mobile/services/ziti_config_service.dart';

import 'test_helper.dart';

/// 设备发现页的**门控**契约（2026-12-04 用户裁定）。
///
/// 「只有有了零信任才有设备发现，否则就只有本机」⇒ ⇒ 零信任没开 / 还在读 /
/// 读不到 ⇒ ⇒ 整面不可用：不自动扫、不给「手动添加」、不给刷新按钮，
/// 只把**为什么**说清楚。
///
/// ⚠️ 门控必须在这一面自己判一次（`/discovery` 是可深链的路由）—— 只靠
/// 设置页那一行不画是不够的。
void main() {
  testSetup();

  const mdnsChannel = MethodChannel('com.ibloc.shadow/mdns');

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(mdnsChannel, (call) async {
          // ⚠️ 夹具回**一台设备** —— 空态画的是 Center/Column，不是 ListView
          // ⇒ ⇒ 只断空态文案证明不了「扫到了会画列表」。
          if (call.method == 'discoverMdns') {
            return <dynamic>[
              <dynamic, dynamic>{
                'name': 'Desk',
                'host': '127.0.0.1',
                'port': 60080,
                'txtRecords': <dynamic, dynamic>{'type': 'agent'},
              },
            ];
          }
          return null;
        });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(mdnsChannel, null);
  });

  Future<void> pumpDiscovery(
    WidgetTester tester, {
    Future<ZitiConfig> Function()? ziti,
  }) async {
    await pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          zitiConfigProvider.overrideWith(
            (ref) => ziti != null ? ziti() : Future.value(const ZitiConfig()),
          ),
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
            home: const DiscoveryPage(),
          ),
        ),
      ),
    );
    // 让「帧后自动扫」那一拍落地。
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
  }

  testWidgets('零信任没开 ⇒ ⇒ 门控面：不扫描、不给手动添加', (WidgetTester tester) async {
    await pumpDiscovery(tester);

    final l10n = l10nOf(tester);
    expect(find.text(l10n.discoveryRequiresZiti), findsOneWidget);
    expect(find.text(l10n.discoveryRequiresZitiDesc), findsOneWidget);
    expect(find.text(l10n.discoveryGoToSettings), findsOneWidget);
    // ⚠️ 负控：手动添加与扫描都不在（否则「门控」与「整页照常」长得一样）。
    expect(find.byType(FloatingActionButton), findsNothing);
    expect(find.text(l10n.discoveryNoDevices), findsNothing);
    expect(find.text(l10n.discoveryLastScan('0:00')), findsNothing);
  });

  testWidgets('还在读零信任配置 ⇒ ⇒ 同样不可用（fail-closed）', (
    WidgetTester tester,
  ) async {
    // 一个永不完成的 future ⇒ ⇒ 加载中。
    await pumpDiscovery(tester, ziti: () => Completer<ZitiConfig>().future);

    final l10n = l10nOf(tester);
    expect(find.text(l10n.discoveryRequiresZiti), findsOneWidget);
    expect(find.byType(FloatingActionButton), findsNothing);
  });

  testWidgets('零信任开着 ⇒ ⇒ 正常面：自动扫一次 + 手动添加在', (
    WidgetTester tester,
  ) async {
    await pumpDiscovery(
      tester,
      ziti: () async => const ZitiConfig(mode: ZitiMode.client),
    );

    final l10n = l10nOf(tester);
    expect(find.text(l10n.discoveryRequiresZiti), findsNothing);
    expect(find.byType(FloatingActionButton), findsOneWidget);
    // 自动扫过一次 ⇒ ⇒ 夹具那台设备真的画出来了（不是空态）。
    expect(find.byType(ListView), findsOneWidget);
    expect(find.text('Desk'), findsOneWidget);
  });
}
