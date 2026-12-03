import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/settings/memory_reset_section.dart';

/// **完全重置所有记忆**那一格 —— 那个「核按钮」。
///
/// ⚠️ 这一格的危险是**误触就全清空** ⇒ ⇒ 判据钉三件事：
///   ① 没打口令 ⇒ ⇒ 按钮不许亮、端脑一次都没被叫；
///   ② 打对了 ⇒ ⇒ 端脑收到**逐字**那一句（客户端不许自己改写）；
///   ③ 有没删掉的 ⇒ ⇒ 必须**照实说**（不许显示成「已清空」）。
void main() {
  late _FakeClient client;

  Widget harness() => ProviderScope(
        overrides: [
          telencephalonClientProvider.overrideWithValue(client),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            ...GlobalMaterialLocalizations.delegates,
          ],
          supportedLocales: const [Locale('zh'), Locale('en')],
          locale: const Locale('zh'),
          home: const Scaffold(
            body: SingleChildScrollView(child: MemoryResetSection()),
          ),
        ),
      );

  setUp(() {
    client = _FakeClient();
  });

  AppLocalizations l10nOf(WidgetTester tester) => AppLocalizations.of(
        tester.element(find.byType(MemoryResetSection)),
      )!;

  testWidgets('没打口令 ⇒ 按钮不许亮，端脑一次都没被叫', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
      reason: '没打对口令 ⇒ ⇒ 按钮不许亮',
    );

    // ⚠️ 「差不多」的口令也不算（少一个字）。
    await tester.enterText(find.byType(TextField), '重置');
    await tester.pumpAndSettle();
    expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
    expect(client.resets, isEmpty);
  });

  testWidgets('打了「完全重置」⇒ 端脑收到**逐字**那一句', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNotNull,
    );

    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.resets.length, 1);
    expect(client.resets.single, resetConfirmPhraseZh);
  });

  testWidgets('英文那句（RESET ALL）也能触发 ⇒ 英文界面下不用打中文', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseEn);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.resets.single, resetConfirmPhraseEn);
  });

  testWidgets('有没删掉的 ⇒ 必须说「还有没删掉」，不许说成已清空', (tester) async {
    client.outcome = {
      'tenant': 'persona-x',
      'deleted_memories': 12,
      'failed_memories': 3,
      'deleted_triples': 0,
      'failed_triples': 0,
      'deleted_graph_nodes': 0,
      'failed_graph_nodes': 0,
      'capped': false,
    };
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    final l10n = l10nOf(tester);
    expect(find.text(l10n.memoryResetPartial(12, 0, 0, 3)), findsOneWidget);
    expect(find.text(l10n.memoryResetResult(12, 0, 0)), findsNothing);
  });

  testWidgets('端脑报错 ⇒ 如实说清不掉', (tester) async {
    client.error = StateError('401 missing or invalid admin token');
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    final l10n = l10nOf(tester);
    expect(
      find.textContaining(l10n.memoryResetFailed('')),
      findsOneWidget,
    );
    expect(find.text(l10n.memoryResetEmpty), findsNothing);
  });
}

/// 只实现这一格用到的那一条 —— 其余一律不碰网络。
class _FakeClient extends TelencephalonClient {
  _FakeClient() : super(baseUrl: 'http://127.0.0.1:1');

  final List<String> resets = [];
  Object? error;
  Map<String, dynamic> outcome = const {
    'tenant': 'persona-x',
    'deleted_memories': 7,
    'failed_memories': 0,
    'deleted_triples': 0,
    'failed_triples': 0,
    'deleted_graph_nodes': 0,
    'failed_graph_nodes': 0,
    'capped': false,
  };

  @override
  Future<Map<String, dynamic>> resetAllMemories(String confirm) async {
    final err = error;
    if (err != null) throw err;
    resets.add(confirm);
    return outcome;
  }
}
