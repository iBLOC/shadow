import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/widgets/chat/tool_call_card.dart';

import 'test_helper.dart';

/// 叶区本地工具那张卡的**真 DOM**判据。
///
/// ⚠️ 钉的是「卡片上**说真话**」——不是「有一张卡」那种弱断言。
void main() {
  testSetup();

  Future<void> pumpCard(WidgetTester tester, ToolCallModel call) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh'), Locale('en')],
          locale: const Locale('zh'),
          home: Scaffold(body: ToolCallCard(call: call)),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('叶区本地工具那张卡：footer 说真话 ＋ 结果原文在卡上', (
    WidgetTester tester,
  ) async {
    await pumpCard(
      tester,
      ToolCallModel(
        id: 'lobe-web_fetch-1',
        name: 'web_fetch',
        status: ToolCallStatus.succeeded,
        result: <String, dynamic>{
          'content': <dynamic>[
            <String, dynamic>{
              'type': 'text',
              'text': 'Navigated to https://example.test/uuid',
            },
          ],
          'isError': false,
        },
        delivery: ToolCallDelivery.local,
      ),
    );

    // ⚠️ **不许**说「还没回传端脑」—— 结果**这一轮**已经被模型用掉了。
    expect(find.textContaining('NOT reported to telencephalon'), findsNothing);
    expect(find.textContaining('result used in this turn'), findsOneWidget);
    // 结果原文要看得见（否则只剩一个「成功了」的空壳）。
    expect(find.textContaining('example.test'), findsOneWidget);
    // 工具名也在。
    expect(find.textContaining('web_fetch'), findsOneWidget);
  });

  testWidgets('失败那张卡：说「这一轮失败了」 ＋ 原因在卡上', (
    WidgetTester tester,
  ) async {
    await pumpCard(
      tester,
      ToolCallModel(
        id: 'lobe-web_fetch-2',
        name: 'web_fetch',
        status: ToolCallStatus.failed,
        errorText: 'engine refused',
        delivery: ToolCallDelivery.local,
      ),
    );

    expect(find.textContaining('the tool failed in this turn'), findsOneWidget);
    expect(find.textContaining('NOT reported to telencephalon'), findsNothing);
    // 失败原因必须在卡上（**不许**长成成功）。
    expect(find.textContaining('engine refused'), findsOneWidget);
  });

  testWidgets('**不回归**：客户端自己跑的工具照旧说「已回传端脑」', (
    WidgetTester tester,
  ) async {
    await pumpCard(
      tester,
      ToolCallModel(
        id: 'client-1',
        name: 'set_theme',
        status: ToolCallStatus.succeeded,
        reported: true,
      ),
    );

    expect(find.textContaining('reported to telencephalon'), findsOneWidget);
    expect(find.textContaining('result used in this turn'), findsNothing);
  });
}
