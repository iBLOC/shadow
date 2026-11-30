import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/widgets/chat/bookkeeping_summary.dart';

/// 「待入账」的结构化摘要 —— 用户点允许之前要看清这一笔。
void main() {
  Widget build(ToolCallModel call) => MaterialApp(
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    locale: const Locale('zh'),
    home: Scaffold(
      body: Builder(
        builder: (context) => BookkeepingSummary(
          call: call,
          l10n: AppLocalizations.of(context)!,
        ),
      ),
    ),
  );

  ToolCallModel call({
    Map<String, dynamic>? args,
    ToolCallStatus status = ToolCallStatus.awaitingApproval,
    Object? result,
  }) {
    return ToolCallModel(
      id: 'c1',
      name: 'bookkeeping_record',
      args:
          args ??
          <String, dynamic>{
            'direction': 'expense',
            'amount': 35.5,
            'currency': 'CNY',
            'merchant': '麦当劳',
            'occurred_at': '2026-11-29T12:30',
            'category': 'food',
            'note': '午饭',
          },
      status: status,
      result: result,
    );
  }

  testWidgets('展示金额/方向/商家/时间/分类/备注', (tester) async {
    await tester.pumpWidget(build(call()));
    await tester.pump();

    expect(find.text('35.50 CNY'), findsOneWidget);
    expect(find.text('支出'), findsOneWidget);
    expect(find.text('麦当劳'), findsOneWidget);
    expect(find.text('2026-11-29T12:30'), findsOneWidget);
    expect(find.text('餐饮'), findsOneWidget);
    expect(find.text('午饭'), findsOneWidget);
  });

  testWidgets('缺必填 ⇒ 点名缺哪格', (tester) async {
    await tester.pumpWidget(
      build(
        call(
          args: <String, dynamic>{
            'direction': 'expense',
            'occurred_at': '2026-11-29',
          },
        ),
      ),
    );
    await tester.pump();

    expect(find.textContaining('amount'), findsOneWidget);
  });

  testWidgets('已入账 ⇒ 显示账目 id', (tester) async {
    await tester.pumpWidget(
      build(
        call(
          status: ToolCallStatus.succeeded,
          result: <String, dynamic>{
            'entry': <String, dynamic>{'id': 'bookkeeping:abc'},
          },
        ),
      ),
    );
    await tester.pump();

    expect(find.text('bookkeeping:abc'), findsOneWidget);
  });
}
