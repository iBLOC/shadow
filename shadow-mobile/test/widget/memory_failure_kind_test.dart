import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/memory_screen.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'test_helper.dart';

/// **移动端记忆中心：失败要按族分因** —— 界面级判据。
///
/// ⚠️ 2026-12-02：以前这一面所有失败都是**同一句话**
///    （「这台设备的端脑没有记忆面（海马体未启用），或请求失败」）⇒ ⇒
///    「没配后端」「没有这一条」「请求不成立」「服务坏了」全是同一句。
///
/// ⚠️ 这一条钉的是**界面真的按族说人话**（不是只测解析函数）。
void main() {
  testSetup();

  Widget app(PrefrontalClient client) => MaterialApp(
    builder: astryxRootBuilder,
    localizationsDelegates: const [
      AppLocalizations.delegate,
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
    ],
    supportedLocales: const [Locale('en')],
    locale: const Locale('en'),
    home: const MemoryScreen(),
  );

  PrefrontalClient clientReturning(int status, String body) => PrefrontalClient(
    baseUrl: 'http://127.0.0.1:60080',
    client: http_testing.MockClient(
      (request) async => http.Response(body, status),
    ),
  );

  group('移动端记忆中心：失败按族分因', () {
    testWidgets('有族码 ⇒ ⇒ 界面说那一族的话，且**不再**说「海马体未启用」', (
      WidgetTester tester,
    ) async {
      final client = clientReturning(
        503,
        jsonEncode({'code': 'config_error', 'message': 'no backend'}),
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            prefrontalClientProvider.overrideWithValue(client),
            ...getTestOverrides(),
          ],
          child: app(client),
        ),
      );
      await tester.pumpAndSettle();

      // ⚠️ 族文案出现了（说人话：这一族是「没配好这一面」）。
      expect(
        find.textContaining('set up for this face'),
        findsOneWidget,
      );
      // ⚠️ **老句子不许再出现** —— 它说「海马体未启用」⇒ ⇒ 对这一族是**假话**。
      expect(find.textContaining('hippocampus not enabled'), findsNothing);
      // ⚠️ 原文仍在（说真话：原始错误体不许被吃掉）。
      expect(find.textContaining('Reason:'), findsOneWidget);
      expect(find.textContaining('503'), findsOneWidget);
    });

    testWidgets('没有码 ⇒ ⇒ **老句子一字不改**（零破坏面）', (
      WidgetTester tester,
    ) async {
      final client = clientReturning(503, 'hippocampus backend not configured');
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            prefrontalClientProvider.overrideWithValue(client),
            ...getTestOverrides(),
          ],
          child: app(client),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('hippocampus not enabled'), findsOneWidget);
      // ⚠️ 没有码 ⇒ ⇒ 不许编一族出来。
      expect(find.textContaining('set up for this face'), findsNothing);
    });

    testWidgets('换成别的族 ⇒ ⇒ 界面换一句话（不是同一句）', (
      WidgetTester tester,
    ) async {
      final client = clientReturning(
        404,
        jsonEncode({'code': 'not_found', 'message': 'no such memory'}),
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            prefrontalClientProvider.overrideWithValue(client),
            ...getTestOverrides(),
          ],
          child: app(client),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('nothing here'), findsOneWidget);
      expect(find.textContaining('set up for this face'), findsNothing);
      expect(find.textContaining('hippocampus not enabled'), findsNothing);
    });
  });
}
