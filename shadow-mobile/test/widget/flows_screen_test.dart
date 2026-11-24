import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/flow_provider.dart';
import 'package:shadow_mobile/screens/flows_screen.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

import 'test_helper.dart';

/// Stub notifier — keeps the screen stable so we can assert on layout/copy.
class _StubFlowsNotifier extends FlowsNotifier {
  _StubFlowsNotifier(Ref ref) : super(ref);

  @override
  Future<void> refresh() async {
    // no-op: keep the empty idle state for visual assertions
  }

  @override
  Future<FlowRunResult> runFlow(
    String flowIdOrName,
    Map<String, dynamic> inputs,
  ) async =>
      // ⚠️ **2026-11-19 P3**：回包是**结构化 outcome**（以前是裸 outputs）。
      FlowRunResult(status: 'completed', outputs: const {'ok': true});

  @override
  Future<void> promoteDraft(String draftId) async {}
  @override
  Future<void> rejectDraft(String draftId) async {}
}

void main() {
  testSetup();

  Future<void> pumpFlowsScreen(WidgetTester tester) async {
    await pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          ...getTestOverrides(),
          flowsProvider.overrideWith(_StubFlowsNotifier.new),
        ],
        child: const MaterialApp(
          localizationsDelegates: [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: [Locale('en')],
          locale: Locale('en'),
          home: FlowsScreen(),
        ),
      ),
    );
  }

  testWidgets('renders the flows title (i18n updated)', (tester) async {
    await pumpFlowsScreen(tester);
    // ⚠️ **这里逐字钉英文值**（不是 `currentL10n()`）⇒ ⇒ 因为这个测试把
    // widget 的 locale 强制成 `en`，而 `currentL10n()` 取的是**系统语言**
    // ⇒ ⇒ 两者可能不一致 ⇒ ⇒ 用它断言会**时红时绿**。
    //
    // ⇒ ⇒ 代价是：l10n 的**英文值**一改，这条判据就要跟着改 ⇒ ⇒ 而这正是
    // 它的本意（这条判据本来就叫「i18n updated」⇒ ⇒ 它就是**跟着文案走**
    // 的那一条）。
    //
    // ⚠️ 文案为什么从「Telencephalon Flows」变成「Brain Flows」⇒ ⇒ 用户
    // 看到的界面不该出现内部架构名「端脑」⇒ ⇒ 产品名是「大脑」（见台账
    // U+354E 条那一族）。
    await tester.pumpAndSettle();
    expect(find.text('Brain Flows'), findsOneWidget);
  });

  testWidgets('renders Active / Drafts tabs', (tester) async {
    await pumpFlowsScreen(tester);
    expect(find.text('Active'), findsOneWidget);
    expect(find.text('Drafts'), findsOneWidget);
  });

  testWidgets('empty state copy says "registered in telencephalon"', (tester) async {
    await pumpFlowsScreen(tester);
    // Flows are empty in stub; the empty state copy must use the new wording.
    expect(
      find.textContaining('No flows registered in telencephalon'),
      findsOneWidget,
    );
  });

  testWidgets('telencephalonFlows i18n key resolves to new telencephalon value (zh)',
      (tester) async {
    await pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          ...getTestOverrides(),
          flowsProvider.overrideWith(_StubFlowsNotifier.new),
        ],
        child: const MaterialApp(
          localizationsDelegates: [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: [Locale('en'), Locale('zh')],
          locale: Locale('zh'),
          home: FlowsScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text(l10nOf(tester).telencephalonFlows), findsOneWidget);
  });
}