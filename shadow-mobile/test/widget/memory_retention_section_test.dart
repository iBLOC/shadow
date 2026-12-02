import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/settings/memory_retention_section.dart';

/// **记忆保留**那一格 —— 「多久自动忘记」。
///
/// ⚠️ 这一格的危险不是「填不进去」，而是**填了不生效**或**读不到却画成
/// 「未启用」**（那两件都是「失败长得像成功」）⇒ ⇒ 判据钉三件事：
///   ① 读回来的值**真的**显示在输入框里；
///   ② 写下去的是**数字**（不是字符串），清空写的是**删除**（不是写 0）；
///   ③ 读不到（503）**不许**画成「未启用」。
void main() {
  late _FakeClient client;

  Widget harness() => ProviderScope(
        overrides: [
          telencephalonClientProvider.overrideWithValue(client),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            // ⚠️ 用**复数形式**的 delegates：`zh` 需要 Cupertino 那一份，
            //   手写三个 delegate（Material/Widgets 两个）会在 zh 下抛
            //   「locale not supported by all delegates」⇒ ⇒ 六条用例全红。
            ...GlobalMaterialLocalizations.delegates,
          ],
          supportedLocales: const [Locale('zh'), Locale('en')],
          locale: const Locale('zh'),
          home: const Scaffold(
            body: SingleChildScrollView(child: MemoryRetentionSection()),
          ),
        ),
      );

  setUp(() {
    client = _FakeClient();
  });

  testWidgets('配过 30 天 ⇒ 输入框里就是 30，并标「已启用」', (tester) async {
    client.entries = [
      {'key': 'retention_days', 'value': 30, 'secret': false},
    ];
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller?.text, '30', reason: '读回来的值必须真的显示出来');
    final l10n = AppLocalizations.of(
      tester.element(find.byType(MemoryRetentionSection)),
    )!;
    expect(find.text(l10n.memoryRetentionEnabled), findsOneWidget);
    expect(client.sectionsRead, contains('memory'));
  });

  testWidgets('没配 ⇒ 空框 ＋ 「未启用」＋ 「留空＝永不自动忘记」', (tester) async {
    client.entries = const [];
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller?.text, '');
    final l10n = AppLocalizations.of(
      tester.element(find.byType(MemoryRetentionSection)),
    )!;
    expect(find.text(l10n.memoryRetentionDisabled), findsOneWidget);
    expect(find.text(l10n.memoryRetentionEmptyMeansNever), findsOneWidget);
  });

  testWidgets('填 30 保存 ⇒ 写下去的是**数字** 30（不是「30」）', (tester) async {
    client.entries = const [];
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), '30');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.writes.length, 1);
    expect(client.writes.single.$1, 'memory');
    expect(client.writes.single.$2, 'retention_days');
    expect(client.writes.single.$3, isA<int>(), reason: '写面必须是数字');
    expect(client.writes.single.$3, 30);
  });

  testWidgets('清空保存 ⇒ **删掉**那一格（不是写 0）', (tester) async {
    client.entries = [
      {'key': 'retention_days', 'value': 30, 'secret': false},
    ];
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), '');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.deletes, contains(('memory', 'retention_days')));
    expect(client.writes, isEmpty, reason: '空 ≠ 写 0（「没配」与「配成 0」不是同一格）');
  });

  testWidgets('填 0 ⇒ 就地拒绝，一次写都不发', (tester) async {
    client.entries = const [];
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), '0');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    final l10n = AppLocalizations.of(
      tester.element(find.byType(MemoryRetentionSection)),
    )!;
    expect(find.text(l10n.memoryRetentionInvalid), findsOneWidget);
    expect(client.writes, isEmpty);
    expect(client.deletes, isEmpty);
  });

  testWidgets('读不到控制面（503）⇒ 说读不到，**不许**画成「未启用」', (tester) async {
    client.readError = StateError('503 config centre unavailable');
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    final l10n = AppLocalizations.of(
      tester.element(find.byType(MemoryRetentionSection)),
    )!;
    expect(find.text(l10n.memoryRetentionUnreadable), findsOneWidget);
    // ⚠️ 这一格是全部意义：503 不许画成「没配过」。
    expect(find.text(l10n.memoryRetentionDisabled), findsNothing);
  });
}

/// 只实现这一格用到的三条（读段／写一条／删一条）—— 其余一律不碰网络。
class _FakeClient extends TelencephalonClient {
  _FakeClient() : super(baseUrl: 'http://127.0.0.1:1');

  List<Map<String, dynamic>> entries = const [];
  Object? readError;
  final List<String> sectionsRead = [];
  final List<(String, String, Object?)> writes = [];
  final List<(String, String)> deletes = [];

  @override
  Future<Map<String, dynamic>> configSection(String section) async {
    sectionsRead.add(section);
    final err = readError;
    if (err != null) throw err;
    return {'section': section, 'entries': entries, 'applies_when': 'now'};
  }

  @override
  Future<Map<String, dynamic>> putConfig(
    String section,
    String key,
    Object? value, {
    bool secret = false,
  }) async {
    writes.add((section, key, value));
    return {'section': section, 'key': key, 'value': value};
  }

  @override
  Future<void> deleteConfig(String section, String key) async {
    deletes.add((section, key));
  }
}
