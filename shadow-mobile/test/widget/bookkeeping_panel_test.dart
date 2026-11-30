import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/theme/app_tokens.g.dart';
import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/widgets/brain/bookkeeping_panel.dart';

/// 账目面板 —— 数字全部来自端脑的派生读面（这一面**不自己算**）。
///
/// ⚠️ 三种状态必须分得开：有账目 / 空账目 / 读失败（带原话）。
class _FakeLedgerClient extends TelencephalonClient {
  _FakeLedgerClient({this.ledger, this.error}) : super(baseUrl: 'http://test');

  final Map<String, dynamic>? ledger;
  final Object? error;

  @override
  Future<Map<String, dynamic>> listBookkeepingEntries({
    String? month,
    String? direction,
  }) async {
    final failure = error;
    if (failure != null) throw failure;
    return ledger ?? <String, dynamic>{};
  }
}

void main() {
  Widget build(TelencephalonClient client) => ProviderScope(
    overrides: [telencephalonClientProvider.overrideWithValue(client)],
    child: MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('zh'),
      // ⚠️ 空态委托给 astryx ⇒ ⇒ 树里必须有 AstryxTheme（与 main.dart 的
      // `ShadowAstryxScope` 同一条链；否则空态一渲染就抛「No AstryxTheme」）。
      home: ShadowAstryxScope(
        accentSeed: AppTokens.accentSeed,
        child: const Scaffold(body: BookkeepingPanel()),
      ),
    ),
  );

  final ledger = <String, dynamic>{
    'month': '2026-11',
    'months': ['2026-11', '2026-10'],
    'entries': [
      {
        'id': 'bookkeeping:a',
        'direction': 'expense',
        'amount': 35.5,
        'currency': 'CNY',
        'merchant': '麦当劳',
        'occurredAt': '2026-11-29T12:30',
        'category': 'food',
        'note': '午饭',
      },
      {
        'id': 'bookkeeping:b',
        'direction': 'income',
        'amount': 8000,
        'currency': 'CNY',
        'merchant': '公司',
        'occurredAt': '2026-11-10',
        'category': 'salary',
      },
    ],
    'summary': [
      {'currency': 'CNY', 'expense': 35.5, 'income': 8000, 'count': 2},
    ],
  };

  testWidgets('有账目：汇总按币种、明细逐条', (tester) async {
    await tester.pumpWidget(build(_FakeLedgerClient(ledger: ledger)));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.byKey(const Key('bookkeeping-panel')), findsOneWidget);
    expect(find.text('CNY'), findsWidgets);
    expect(find.text('麦当劳'), findsOneWidget);
    expect(find.text('公司'), findsOneWidget);
    expect(find.textContaining('35.50'), findsWidgets);
    expect(find.textContaining('8000.00'), findsWidgets);
  });

  testWidgets('空账目：空态（不是错误态）', (tester) async {
    await tester.pumpWidget(
      build(
        _FakeLedgerClient(
          ledger: <String, dynamic>{
            'month': '2026-11',
            'months': <String>[],
            'entries': <dynamic>[],
            'summary': <dynamic>[],
          },
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.byKey(const Key('bookkeeping-empty')), findsOneWidget);
    expect(find.byKey(const Key('bookkeeping-error')), findsNothing);
  });

  testWidgets('读失败：错误态带原话（不与空态混淆）', (tester) async {
    await tester.pumpWidget(
      build(
        _FakeLedgerClient(
          error: TelencephalonException('brain unreachable'),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.byKey(const Key('bookkeeping-error')), findsOneWidget);
    expect(find.textContaining('brain unreachable'), findsOneWidget);
    expect(find.byKey(const Key('bookkeeping-empty')), findsNothing);
  });
}
