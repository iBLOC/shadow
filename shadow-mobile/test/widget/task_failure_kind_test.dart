import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/screens/task_board_screen.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'test_helper.dart';

/// **移动端任务面：失败要按族分因** —— 界面级判据。
///
/// ⚠️ 2026-12-02：任务看板走的是**端脑面**（`/api/telencephalon/tasks`）
///    ⇒ ⇒ 它的失败体是端脑自己的 `{"error":{"code":4040,…}}`
///    ⇒ ⇒ **数字码**（不是海马体面那一族的字符串码）
///    ⇒ ⇒ 但**归到的族是同一族** ⇒ ⇒ 界面文案**只有一套**。
void main() {
  testSetup();

  Widget app(TelencephalonClient client) => MaterialApp(
    builder: astryxRootBuilder,
    localizationsDelegates: const [
      AppLocalizations.delegate,
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
    ],
    supportedLocales: const [Locale('en')],
    locale: const Locale('en'),
    home: const TaskBoardScreen(),
  );

  TelencephalonClient clientReturning(int status, String body) =>
      TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: http_testing.MockClient(
          (request) async => http.Response(body, status),
        ),
      );

  group('移动端任务面：失败按族分因', () {
    testWidgets('有码 ⇒ ⇒ 横幅说那一族的话（数字码 ⇒ 族）', (
      WidgetTester tester,
    ) async {
      final client = clientReturning(
        503,
        jsonEncode({
          'error': {
            'code': 5030,
            'message': 'backend not configured',
          },
        }),
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(client),
            ...getTestOverrides(),
          ],
          child: app(client),
        ),
      );
      await tester.pumpAndSettle();

      // ⚠️ 5030（端脑的「没配」）⇒ ⇒ 族＝notConfigured ⇒ ⇒ 说人话。
      expect(
        find.textContaining('set up for this face'),
        findsOneWidget,
      );
      // ⚠️ **原文仍在**（说真话：原始错误不许被吃掉）。
      expect(find.textContaining('backend not configured'), findsOneWidget);
    });

    testWidgets('换一个码 ⇒ ⇒ 换一句话（不是同一句）', (
      WidgetTester tester,
    ) async {
      final client = clientReturning(
        404,
        jsonEncode({
          'error': {
            'code': 4040,
            'message': 'no such task',
          },
        }),
      );
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(client),
            ...getTestOverrides(),
          ],
          child: app(client),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('nothing here'), findsOneWidget);
      expect(
        find.textContaining('set up for this face'),
        findsNothing,
      );
    });

    testWidgets('没有码 ⇒ ⇒ **不编一族出来**（只显示原文）', (
      WidgetTester tester,
    ) async {
      final client = clientReturning(503, 'plain text failure');
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(client),
            ...getTestOverrides(),
          ],
          child: app(client),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('set up for this face'), findsNothing);
      expect(find.textContaining('nothing here'), findsNothing);
    });
  });
}
