import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/soul_screen.dart';
import 'package:shadow_mobile/services/soul_service.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'test_helper.dart';

/// **人格面：读失败不许长得像「没有历史」** —— 界面级判据。
///
/// ⚠️ 2026-12-03：`PrefrontalClient.getSoulHistory` 以前是
///    `catch (e) { return []; }` ⇒ ⇒ **读失败**与「**真的没有历史**」
///    **长得一模一样** ⇒ ⇒ 界面写「暂无历史」⇒ ⇒ **失败长得像成功**。
///    ⇒ ⇒ 现在失败**往上抛** ⇒ ⇒ 界面那一格**说真话**。
class _FailingSoulService extends SoulService {
  // ⚠️ **端脑 client**（2026-12-03 路由归属那一刀）—— 这一族改指端脑了。
  _FailingSoulService() : super(client: TelencephalonClient());

  @override
  Future<List<SoulVersionResponse>> getVersionHistory(String agentId) async {
    // ⚠️ 模拟**真实那一跳**的失败：客户端把异常**原样**抛上来。
    throw TelencephalonException(
      'GET /api/telencephalon/soul/test-agent/history → 404',
      status: 404,
      body: '{"error":{"code":4040,"message":"no soul"}}',
    );
  }

  @override
  Future<String?> getCurrentSoul(String agentId) async => 'You are helpful.';

  @override
  Future<void> updateSoulByUser({
    required String agentId,
    required String newSoul,
    String triggerType = 'user_edit',
  }) async {}
}

MaterialApp _localizedApp(Widget child) {
  return MaterialApp(
    localizationsDelegates: const [
      AppLocalizations.delegate,
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
    ],
    supportedLocales: const [Locale('en')],
    locale: const Locale('en'),
    home: child,
  );
}

/// **人格面这一跳现在有族可归了**（2026-12-03 路由归属那一刀）—— 端脑挂载
/// 这一面以后，失败体是端脑自己的 `{"error":{"code":4040,…}}` ⇒ ⇒ **有数字码**
/// ⇒ ⇒ 「这一格没有」在人格面上**说得出来**（以前这一面**归不了族**）。
class _MissingSoulService extends SoulService {
  _MissingSoulService() : super(client: TelencephalonClient());

  @override
  Future<String?> getCurrentSoul(String agentId) async {
    // ⚠️ 端脑那枚 **4040**（＝「这一格没有」）⇒ ⇒ 界面**按族分因**。
    throw TelencephalonException(
      'GET /api/telencephalon/soul/test-agent → 404',
      status: 404,
      body: '{"error":{"code":4040,"message":"no soul for agent"}}',
    );
  }

  @override
  Future<List<SoulVersionResponse>> getVersionHistory(String agentId) async =>
      const [];

  @override
  Future<void> updateSoulByUser({
    required String agentId,
    required String newSoul,
    String triggerType = 'user_edit',
  }) async {}
}

void main() {
  testSetup();

  testWidgets('人格历史读失败 ⇒ ⇒ 界面说真话（**不许**画成「暂无历史」）', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          soulServiceProvider.overrideWith((ref) => _FailingSoulService()),
        ],
        child: _localizedApp(const SoulScreen(agentId: 'test-agent')),
      ),
    );
    await tester.pump(const Duration(milliseconds: 500));

    // ⚠️ **失败那一格**出现了 ⇒ ⇒ 原因被交出去了（不再是静默空）。
    expect(find.textContaining('Failed to load history'), findsOneWidget);
    // ⚠️ **「暂无历史」不许出现** —— 那正是「失败长得像成功」的那一句。
    expect(find.text(l10nOf(tester).soulNoHistory), findsNothing);
  });

  testWidgets('⚠️ 端脑那枚**数字码** ⇒ ⇒ 人格面**按族分因**（有族可归了）', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          soulServiceProvider.overrideWith((ref) => _MissingSoulService()),
        ],
        child: _localizedApp(const SoulScreen(agentId: 'test-agent')),
      ),
    );
    await tester.pump(const Duration(milliseconds: 500));

    // ⚠️ **族文案在位**（4040 ⇒ ⇒「这一格没有东西」）⇒ ⇒ 这一面**分得开因**了。
    expect(find.text(l10nOf(tester).failureKindNotFound), findsOneWidget);
    // ⚠️ 别的族**不许**串台。
    expect(find.text(l10nOf(tester).failureKindNotConfigured), findsNothing);
  });
}