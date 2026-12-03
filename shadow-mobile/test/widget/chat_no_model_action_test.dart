import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/widgets/chat/local_chat_view.dart';

/// ⚠️⚠️ **「没有模型可跑」那一格要指路**（2026-12-03 用户逐字：
/// 「没有模型时不是跳转模型设置页面」）——
///
/// neuron 的 404 `no_engine_for_model` 此前只有一句原话 ⇒ 用户不知道
/// 「去哪儿把模型弄来」⇒ **失败长得像死胡同**。现在原文下面多一行
/// 「去下载模型」⇒ 真跳 `AppRoutes.models`（与 A2UI 那一格的
/// `openModelSettings` 同一条路）。
///
/// ⚠️ **负控承重**：普通失败（4040 族／500 族）**不许**多出这一行
/// ⇒ 引导是「没有模型」那一族专属的，不是什么失败都挂。
void main() {
  Future<AppLocalizations> l10n() =>
      AppLocalizations.delegate.load(const Locale('zh'));

  /// ⚠️ **真路由**（go_router）—— 按钮按下走的是 `context.push`，
  /// 夹具里放一个真的 `/models` 路由，用「页面真的换过去了」当判据，
  /// 不用回调打点（那证明不了路由通了）。
  Future<GoRouter> router(WidgetTester tester) async {
    final r = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => const Scaffold(body: Text('BANNER_PAGE')),
        ),
        GoRoute(
          path: '/models',
          builder: (_, _) => const Scaffold(body: Text('MODELS_PAGE')),
        ),
      ],
    );
    return r;
  }

  Future<void> pumpWithRouter(
    WidgetTester tester,
    ChatState state,
    GoRouter r,
  ) async {
    await tester.pumpWidget(
      MaterialApp.router(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: r,
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> pumpBannerOnCurrentPage(
    WidgetTester tester,
    ChatState state,
    AppLocalizations l,
  ) async {
    // 把横幅塞进当前路由页 —— 用 Overlay 最省事且不换路由。
    final overlay = tester.state<OverlayState>(find.byType(Overlay).first);
    overlay.insert(
      OverlayEntry(
        builder: (_) => Material(
          child: ChatErrorText(chatState: state, l10n: l),
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('⚠️ RUN_ERROR 形状 ⇒ 横幅有「去下载模型」，按下真到 /models',
      (tester) async {
    final l = await l10n();
    final r = await router(tester);
    await pumpWithRouter(tester, const ChatState(), r);
    await pumpBannerOnCurrentPage(
      tester,
      const ChatState(
        errorMessage: 'Error: AguiProtocolException: neuron returned 404 Not '
            'Found: {"error":{"type":"no_engine_for_model","message":"no '
            "engine registered for model 'llm/Qwen'\"}}",
      ),
      l,
    );

    expect(find.text(l.chatNoModelGoDownload), findsOneWidget);
    // 原文照在（排查靠它）。
    expect(find.textContaining('no engine registered for model'),
        findsOneWidget);

    await tester.tap(find.text(l.chatNoModelGoDownload));
    await tester.pumpAndSettle();
    expect(find.text('MODELS_PAGE'), findsOneWidget);
  });

  testWidgets('⚠️ ag-ui 非 2xx 形状（原始 JSON 体）⇒ 同样有那一行',
      (tester) async {
    final l = await l10n();
    final r = await router(tester);
    await pumpWithRouter(tester, const ChatState(), r);
    await pumpBannerOnCurrentPage(
      tester,
      const ChatState(
        errorMessage: 'ag-ui 404: {"error":{"type":"no_engine_for_model"}}',
      ),
      l,
    );

    expect(find.text(l.chatNoModelGoDownload), findsOneWidget);
  });

  testWidgets('⚠️ 普通失败（500 族）⇒ 不许多出引导行', (tester) async {
    final l = await l10n();
    final r = await router(tester);
    await pumpWithRouter(tester, const ChatState(), r);
    await pumpBannerOnCurrentPage(
      tester,
      const ChatState(errorMessage: 'HTTP 500: Internal Server Error'),
      l,
    );

    expect(find.text(l.chatNoModelGoDownload), findsNothing);
    expect(find.text('HTTP 500: Internal Server Error'), findsOneWidget);
  });

  testWidgets('⚠️ 有码族（4040 ⇒ 没有那一格）⇒ 族行照旧、引导行不许串台',
      (tester) async {
    final l = await l10n();
    final r = await router(tester);
    await pumpWithRouter(tester, const ChatState(), r);
    await pumpBannerOnCurrentPage(
      tester,
      const ChatState(errorMessage: 'HTTP 404: Not Found', errorCode: 4040),
      l,
    );

    expect(find.text(l.failureKindNotFound), findsOneWidget);
    expect(find.text(l.chatNoModelGoDownload), findsNothing);
  });
}
