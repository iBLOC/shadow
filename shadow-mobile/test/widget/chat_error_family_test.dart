import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/widgets/chat/local_chat_view.dart';

/// **聊天横幅那一格** —— 族 ＋ 原文（2026-12-03）。
///
/// ⚠️ **没有码 ⇒ ⇒ 只有原文**（老句子一字不改 ⇒ ⇒ 零破坏面）。
/// ⚠️ **有码 ⇒ ⇒ 族一行 ＋ 原文一行** ⇒ ⇒ 「没配」「没有」「不成立」
///   「重了」「坏了」在这一格**分得开**，而**原文不许被替掉**。
void main() {
  Future<AppLocalizations> l10n() =>
      AppLocalizations.delegate.load(const Locale('zh'));

  Future<void> pump(WidgetTester tester, ChatState state) async {
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(body: ChatErrorText(chatState: state, l10n: await l10n())),
      ),
    );
  }

  testWidgets('⚠️ **有码** ⇒ ⇒ 族一行 ＋ 原文一行', (tester) async {
    final l = await l10n();
    await pump(
      tester,
      const ChatState(errorMessage: 'HTTP 404: Not Found', errorCode: 4040),
    );

    expect(find.text(l.failureKindNotFound), findsOneWidget);
    expect(find.text('HTTP 404: Not Found'), findsOneWidget);
    // ⚠️ 别的族**不许**串台。
    expect(find.text(l.failureKindNotConfigured), findsNothing);
  });

  testWidgets('⚠️ **没有码** ⇒ ⇒ 不许编一族出来（只有原文）', (tester) async {
    final l = await l10n();
    await pump(
      tester,
      const ChatState(errorMessage: 'HTTP 500: Internal Server Error'),
    );

    expect(find.text('HTTP 500: Internal Server Error'), findsOneWidget);
    expect(find.text(l.failureKindUnknown), findsNothing);
    expect(find.text(l.failureKindServerError), findsNothing);
  });
}
