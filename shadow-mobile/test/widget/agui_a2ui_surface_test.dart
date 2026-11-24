import 'dart:convert';
import 'dart:io';

import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/agui/a2ui_activity.dart';
import 'package:shadow_mobile/agui/agui_events.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/a2ui_provider.dart';
import 'package:shadow_mobile/services/a2ui/a2ui_agent_service.dart';
import 'package:shadow_mobile/widgets/chat/a2ui_inline_block.dart';

import 'test_helper.dart';

/// **AG-UI 承载的那块面 ⇒ 用户真的看见它**（移动端那一格）。
///
/// ## 这一格为什么之前没人钉
///
/// ⚠️ 端脑那侧钉死了「真 HTTP ＋ 真 SSE ⇒ 流里真有一条 activity」
/// ⇒ ⇒ 但那格量的是「**端脑真的吐了面**」
/// ⇒ ⇒ **不是**「客户端画出来了」
/// ⇒ ⇒ 移动端这一向一直只验到「ops 非空」与「surface id 在名单里」
/// ⇒ ⇒ **用户看得见的那张卡**没人验过。
/// ⇒ ⇒ 而用户的裁决是「**agui 主要是对用户**」。
///
/// ## 这一格钉的三件事
///
/// ❶ **逐字契约** ⇒ 官方 SDK 真的建出面（不是空壳）；
/// ❷ **widget 树** ⇒ 用户看见的是那张**任务卡**（`写周报`），不是空白；
/// ❸ **零翻译** ⇒ 契约里的 `content` 逐字就是喂进官方 SDK 的那批消息。
///
/// ## ⚠️ 为什么「widget 树」这一格不是多余的
///
/// 官方 SDK 会把**不认识**的组件降级 ⇒ ⇒ 「面出来了、卡片是空的」
/// ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 所以必须断言**卡片真的画出来了**。
///
/// ## ⚠️ 为什么必须用**同一个 service 实例**
///
/// 消息喂进的是**那个** processor ⇒ ⇒ 换一个 service ⇒ 换了一个空
/// processor ⇒ ⇒ 画出来是空白 ⇒ ⇒ 「面静默消失」的经典形态。
final Map<String, dynamic> _contract = jsonDecode(
  File('test/support/fixtures/agui_activity_v1.json').readAsStringSync(),
) as Map<String, dynamic>;

void main() {
  testSetup();

  testWidgets('❶ 逐字契约 ⇒ 官方 SDK 建出面（不是空壳）', (
    WidgetTester tester,
  ) async {
    final A2uiAgentService service = A2uiAgentService(
      serverUrl: 'http://127.0.0.1:60080/a2a',
      shadowKeyProvider: () => null,
    );
    addTearDown(service.dispose);

    final AguiEvent event = AguiEvent.parse(jsonEncode(_contract));
    final List<Map<String, Object?>> ops = a2uiOpsFromEvent(event)!;
    // ⚠️ **零翻译** ⇒ 喂进官方 SDK 的就是契约里那一条，一个字没改。
    expect(ops.length, 1);
    expect(jsonEncode(ops.first), jsonEncode(_contract['content'][0]));

    service.ingestA2uiOps(ops);
    expect(service.surfaceIds, contains('shadow.tasks'));
    expect(service.surfaceById('shadow.tasks'), isNotNull);
  });

  testWidgets('❷ **widget 树**：用户看见的是那张任务卡（不是一块空白）', (
    WidgetTester tester,
  ) async {
    final A2uiAgentService service = A2uiAgentService(
      serverUrl: 'http://127.0.0.1:60080/a2a',
      shadowKeyProvider: () => null,
    );
    addTearDown(service.dispose);

    final AguiEvent event = AguiEvent.parse(jsonEncode(_contract));
    service.ingestA2uiOps(a2uiOpsFromEvent(event)!);

    await tester.pumpWidget(
      ProviderScope(
        overrides: <Override>[
          ...getTestOverrides(),
          a2uiAgentServiceProvider.overrideWithValue(service),
        ],
        child: const MaterialApp(
          localizationsDelegates: <LocalizationsDelegate<Object>>[
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: <Locale>[Locale('en')],
          locale: Locale('en'),
          home: Scaffold(
            body: A2uiSurfacesBlock(surfaceIds: <String>['shadow.tasks']),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // ⚠️ **官方渲染器真的在**（不是自己画的壳）。
    expect(find.byType(A2uiSurface), findsOneWidget);
    // ⚠️ **卡片真的画出来了** ⇒ 这一格才是「用户看得见」的重量所在。
    expect(find.text('写周报'), findsOneWidget);
    expect(find.text('本周进展汇总'), findsOneWidget);
    // ⚠️ **看板标题也在**（标准目录的 Text）。
    expect(find.text('Tasks (1)'), findsOneWidget);
  });

  testWidgets('❸ 面没喂进 processor ⇒ **不画半成品**（空白不是成功）', (
    WidgetTester tester,
  ) async {
    final A2uiAgentService service = A2uiAgentService(
      serverUrl: 'http://127.0.0.1:60080/a2a',
      shadowKeyProvider: () => null,
    );
    addTearDown(service.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: <Override>[
          ...getTestOverrides(),
          a2uiAgentServiceProvider.overrideWithValue(service),
        ],
        child: const MaterialApp(
          localizationsDelegates: <LocalizationsDelegate<Object>>[
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: <Locale>[Locale('en')],
          locale: Locale('en'),
          home: Scaffold(
            body: A2uiSurfacesBlock(surfaceIds: <String>['shadow.tasks']),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // ⚠️ **找不到 surface ⇒ 画空白，而不是崩** ⇒ ⇒ 用户看到的是空白
    //    （不是一张「看起来正常」的空面板）。
    expect(find.byType(A2uiSurface), findsNothing);
    expect(find.text('写周报'), findsNothing);
  });
}
