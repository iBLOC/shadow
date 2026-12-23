import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/error_exit.dart';
import 'package:shadow_mobile/services/error_reporter.dart';
import 'package:shadow_mobile/widgets/error_toast_host.dart';

/// **一棵没有 Scaffold、没有 Navigator、没有 Overlay 的树** ——
/// ⇒ ⇒ 这一格专门证明「错误出口不依赖页面上下文」
/// ⇒ ⇒ （Material `SnackBar` 在这种树上根本弹不出来）。
Widget _bareTree() {
  return const Directionality(
    textDirection: TextDirection.ltr,
    child: MediaQuery(
      data: MediaQueryData(),
      child: ErrorToastHost(
        accentSeed: Color(0xFF2563EB),
        child: SizedBox.shrink(),
      ),
    ),
  );
}

void main() {
  setUp(ErrorExit.reset);
  tearDown(() {
    ErrorExit.reset();
    ErrorReporter.legacySnackBarMode = false;
  });

  testWidgets('❶ 失败走错误出口 —— 没有 Scaffold 也能弹，且不是 SnackBar', (
    tester,
  ) async {
    await tester.pumpWidget(_bareTree());
    await tester.pumpAndSettle();

    expect(find.byType(SnackBar), findsNothing);

    ErrorExit.show('出错了');
    await tester.pumpAndSettle();

    expect(find.text('出错了'), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);
  });

  testWidgets('❷ ErrorReporter.notify ⇒ ⇒ 弹的是错误出口，不是 SnackBar', (
    tester,
  ) async {
    late BuildContext pageContext;
    await tester.pumpWidget(
      MaterialApp(
        home: ErrorToastHost(
          accentSeed: const Color(0xFF2563EB),
          child: Builder(
            builder: (context) {
              pageContext = context;
              return const Scaffold(body: SizedBox.shrink());
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    ErrorReporter.notify(
      pageContext,
      tag: 'test',
      message: '供应商连不上',
    );
    await tester.pumpAndSettle();

    expect(find.text('供应商连不上'), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);
  });

  testWidgets('❸ 失败驻留 —— 过了 10 秒也不许自己走', (tester) async {
    await tester.pumpWidget(_bareTree());
    await tester.pumpAndSettle();

    ErrorExit.show('一直在这儿');
    await tester.pumpAndSettle();
    expect(find.text('一直在这儿'), findsOneWidget);

    await tester.pump(const Duration(seconds: 10));

    expect(find.text('一直在这儿'), findsOneWidget);
  });

  testWidgets('❹ 连点 ⇒ ⇒ 排队：可见 5 条，关掉一条下一条顶上', (
    tester,
  ) async {
    await tester.pumpWidget(_bareTree());
    await tester.pumpAndSettle();

    for (var i = 1; i <= 8; i++) {
      ErrorExit.show('E$i');
    }
    await tester.pumpAndSettle();

    for (var i = 1; i <= 5; i++) {
      expect(find.text('E$i'), findsOneWidget);
    }
    for (var i = 6; i <= 8; i++) {
      expect(find.text('E$i'), findsNothing);
    }

    // 关掉第一条 ⇒ ⇒ 第六条顶上（**排队**，不是覆盖）。
    await tester.tap(find.byType(AstryxIconButton).first);
    await tester.pumpAndSettle();

    expect(find.text('E1'), findsNothing);
    expect(find.text('E6'), findsOneWidget);
  });

  testWidgets('❺ 可关 ⇒ ⇒ 关闭按钮就在那张卡上', (tester) async {
    await tester.pumpWidget(_bareTree());
    await tester.pumpAndSettle();

    ErrorExit.show('关掉我');
    await tester.pumpAndSettle();

    expect(find.byType(AstryxIconButton), findsOneWidget);

    await tester.tap(find.byType(AstryxIconButton).first);
    await tester.pumpAndSettle();

    expect(find.text('关掉我'), findsNothing);
  });
}
