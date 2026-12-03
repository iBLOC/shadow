import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/providers_screen.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'test_helper.dart';

/// 「添加云端供应商」按钮的**连点**那一格（2026-12-03）。
///
/// ⚠️ **现象**：那个按钮**既没有防抖、也没有在提交时禁用** ⇒ ⇒ 连点两下 ⇒
/// ⇒ ⇒ **发了两个 POST** ⇒ ⇒ 大脑那边落了两条**同一把钥匙**的供应商 ⇒ ⇒
/// ⇒ 列表里两条一模一样 ⇒ ⇒ 删哪条都像丢了一条。
///
/// ⚠️ **这一格钉的是「大脑只收到一次」** —— 客户端的闩是第一道 ⇒ ⇒ 但
/// ⇒ ⇒ 真正兜底的是**大脑那侧的去重**（端脑 `add_provider`）⇒ ⇒ 两道都要在。
void main() {
  testSetup();

  Widget app(ProvidersNotifier notifier) {
    return ProviderScope(
      overrides: [
        providersNotifierProvider.overrideWith((ref) => notifier),
      ],
      child: MaterialApp(builder: astryxRootBuilder,
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en')],
        locale: const Locale('en'),
        home: const ProvidersScreen(),
      ),
    );
  }

  /// 「自定义」那一档：填名字 ＋ 地址 ＋ key。
  Future<void> fillCustomProvider(WidgetTester tester) async {
    await tester.tap(find.byType(FloatingActionButton));
    await tester.pumpAndSettle();
    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'Mine');
    await tester.enterText(fields.at(1), 'https://api.example.com');
    await tester.enterText(fields.at(2), 'sk-one-key');
    await tester.pumpAndSettle();
  }

  /// 弹窗里那个「添加」按钮（**页面上**也有一个同名的 ⇒ ⇒ 必须按弹窗取）。
  Finder addButtonInSheet() =>
      find.descendant(of: find.byType(BottomSheet), matching: find.byType(FilledButton));

  group('「添加」按钮的连点（2026-12-03）', () {
    testWidgets('⚠️ 连点两下 ⇒ 大脑只收到**一次** POST', (
      WidgetTester tester,
    ) async {
      final posted = <Map<String, dynamic>>[];
      // ⚠️ **把回包卡住** ⇒ ⇒ 那一次请求**一直在飞** ⇒ ⇒ 两次点击落在
      // ⇒ ⇒ **同一个在飞的窗口**里 ⇒ ⇒ 那才是「连点」的真实形状。
      final gate = Completer<void>();
      final client = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          if (req.url.path.endsWith('/presets')) {
            return http.Response(jsonEncode(const []), 200);
          }
          if (req.method == 'POST' && req.url.path == '/models/providers') {
            posted.add(jsonDecode(req.body) as Map<String, dynamic>);
            await gate.future;
            return http.Response(
              jsonEncode({'id': 'prov-new', 'name': 'Mine'}),
              201,
              headers: {'content-type': 'application/json'},
            );
          }
          return http.Response(jsonEncode(const []), 200);
        }),
      );
      await pumpWidgetForTest(tester, app(ProvidersNotifier(client)));
      await tester.pumpAndSettle();
      await fillCustomProvider(tester);

      expect(addButtonInSheet(), findsOneWidget);

      // ⚠️⚠️ **两次点击之间不许 pump** —— pump 会重画界面 ⇒ ⇒ 按钮被禁用 ⇒
      // ⇒ ⇒ 第二次点击就点不动了 ⇒ ⇒ 那测的是「按钮禁用」而不是「闩」。
      // ⇒ ⇒ 连点的真实形状是「**同一帧**里的两次点击」。
      await tester.tap(addButtonInSheet());
      await tester.tap(addButtonInSheet());

      gate.complete();
      await tester.pumpAndSettle();

      expect(
        posted.length,
        1,
        reason: '连点两下 ⇒ 大脑只该收到一次（收到两次 = 落了两条重复的供应商）',
      );
    });

    testWidgets('✅ 提交中 ⇒ 「添加」按钮禁用（点不动）', (
      WidgetTester tester,
    ) async {
      final gate = Completer<void>();
      final client = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          if (req.url.path.endsWith('/presets')) {
            return http.Response(jsonEncode(const []), 200);
          }
          if (req.method == 'POST' && req.url.path == '/models/providers') {
            await gate.future;
            return http.Response(
              jsonEncode({'id': 'prov-new', 'name': 'Mine'}),
              201,
              headers: {'content-type': 'application/json'},
            );
          }
          return http.Response(jsonEncode(const []), 200);
        }),
      );
      await pumpWidgetForTest(tester, app(ProvidersNotifier(client)));
      await tester.pumpAndSettle();
      await fillCustomProvider(tester);

      await tester.tap(addButtonInSheet());
      await tester.pump();

      expect(
        tester.widget<FilledButton>(addButtonInSheet()).onPressed,
        isNull,
        reason: '提交中 ⇒ 按钮必须禁用（否则连点进得来）',
      );
      expect(
        find.byType(CircularProgressIndicator),
        findsWidgets,
        reason: '提交中 ⇒ 按钮要转圈（用户看得见「它在忙」）',
      );

      gate.complete();
      await tester.pumpAndSettle();
    });

    testWidgets('⚠️ 大脑说「已经加过了」(409) ⇒ 界面说清楚 ＋ **不关窗**', (
      WidgetTester tester,
    ) async {
      final client = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          if (req.url.path.endsWith('/presets')) {
            return http.Response(jsonEncode(const []), 200);
          }
          if (req.method == 'POST' && req.url.path == '/models/providers') {
            // ⚠️ 端脑的族映：`already_exists` ⇒ **4090**（端脑 `api/error.rs`）。
            return http.Response(
              jsonEncode({
                'error': {
                  'code': 4090,
                  'message': '这个 API Key 已经添加过了（已有供应商：OpenAI）',
                },
              }),
              409,
              headers: {'content-type': 'application/json; charset=utf-8'},
            );
          }
          return http.Response(jsonEncode(const []), 200);
        }),
      );
      await pumpWidgetForTest(tester, app(ProvidersNotifier(client)));
      await tester.pumpAndSettle();
      await fillCustomProvider(tester);

      await tester.tap(addButtonInSheet());
      await tester.pumpAndSettle();

      expect(
        find.text(
          'This API key has already been added (no need to add the same provider twice).',
        ),
        findsOneWidget,
        reason: '「重了」要说清楚（不许把一段 JSON 糊在脸上）',
      );
      expect(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.text('Add provider'),
        ),
        findsOneWidget,
        reason: '⚠️ 失败 ⇒ **不许关窗** —— 关了用户就以为加上了（失败长得像成功）',
      );
    });
  });
}
