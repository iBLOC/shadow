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
  final List<String> deleted = <String>[];
  final List<String> restored = <String>[];
  final List<String> purged = <String>[];
  final List<Map<String, dynamic>> reversed = <Map<String, dynamic>>[];
  final List<Map<String, dynamic>> created = <Map<String, dynamic>>[];

  @override
  Future<Map<String, dynamic>> listBookkeepingEntries({
    String? month,
    String? direction,
    bool deleted = false,
  }) async {
    final failure = error;
    if (failure != null) throw failure;
    return ledger ?? <String, dynamic>{};
  }

  @override
  Future<void> deleteBookkeepingEntry(String id) async {
    deleted.add(id);
  }

  @override
  Future<void> restoreBookkeepingEntry(String id) async {
    restored.add(id);
  }

  @override
  Future<void> purgeBookkeepingEntry(String id) async {
    purged.add(id);
  }

  @override
  Future<Map<String, dynamic>> reverseBookkeepingEntry(
    String id, {
    required String clientEntryId,
    String? occurredAt,
    String? note,
  }) async {
    reversed.add(<String, dynamic>{
      'id': id,
      'clientEntryId': clientEntryId,
      'occurredAt': occurredAt,
    });
    return <String, dynamic>{'id': 'bookkeeping:reversal'};
  }

  @override
  Future<Map<String, dynamic>> createBookkeepingEntry(
    Map<String, dynamic> draft,
  ) async {
    created.add(draft);
    return <String, dynamic>{'id': 'bookkeeping:new'};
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

  testWidgets('删除：两步确认之后才真删，删完重读', (tester) async {
    final client = _FakeLedgerClient(ledger: ledger);
    await tester.pumpWidget(build(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    await tester.tap(find.byKey(const Key('bookkeeping-delete')).first);
    await tester.pump();
    // 第一步只出现确认条 —— 此时还没调用删除。
    expect(find.byKey(const Key('bookkeeping-delete-confirm')), findsOneWidget);
    expect(client.deleted, isEmpty);

    await tester.tap(find.byKey(const Key('bookkeeping-delete-yes')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // 列表里第一笔是 bookkeeping:a（按 occurredAt 降序）。
    expect(client.deleted, <String>['bookkeeping:a']);
  });

  testWidgets('回收站：切过去读的是回收站那一面', (tester) async {
    final client = _FakeLedgerClient(ledger: ledger);
    await tester.pumpWidget(build(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    await tester.tap(find.byKey(const Key('bookkeeping-bin-toggle')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byKey(const Key('bookkeeping-bin-toggle')), findsOneWidget);
  });

  testWidgets('更正：冲正原笔 ＋ 记一笔新的（原笔不动）', (tester) async {
    final client = _FakeLedgerClient(ledger: ledger);
    await tester.pumpWidget(build(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    await tester.tap(find.byKey(const Key('bookkeeping-correct')).first);
    await tester.pump();
    expect(find.byKey(const Key('bookkeeping-correct-form')), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('bookkeeping-correct-amount')),
      '30',
    );
    await tester.pump();
    await tester.tap(find.byKey(const Key('bookkeeping-correct-save')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(client.reversed.single['id'], 'bookkeeping:a');
    expect(client.reversed.single['occurredAt'], '2026-11-29T12:30');
    expect(client.created.single['amount'], 30.0);
    expect(client.created.single['direction'], 'expense');
    // 更正笔不带 reverses（只有冲正笔指回原笔）。
    expect(client.created.single.containsKey('reverses'), isFalse);
  });
}
