import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/theme/app_tokens.g.dart';
import 'package:shadow_mobile/widgets/empty_state.dart';
import 'package:shadow_mobile/widgets/glass_button.dart';

/// B3 移动端第一格判据（2026-11-27）—— EmptyState **真委托**给 astryx。
///
/// 与桌面端 `astryxDelegation.test.tsx` 同一族：判「委托」这一件事本身。
/// Dart 没有 vi.mock ⇒ ⇒ 直接断言**真组件出现在树里**（AstryxEmptyState），
/// 加上文案与动作两格行为。
void main() {
  Future<void> pump(WidgetTester tester, Widget child) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.light(),
        home: ShadowAstryxScope(
          accentSeed: AppTokens.accentSeed,
          child: Scaffold(body: child),
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('真委托：树里出现的是 AstryxEmptyState（不是自己画了一遍）', (tester) async {
    await pump(tester, const EmptyState(icon: Icons.inbox, title: '还没有东西'));
    expect(find.byType(AstryxEmptyState), findsOneWidget);
    expect(find.text('还没有东西'), findsOneWidget);
  });

  testWidgets('文案两格都进 astryx：title ＋ description', (tester) async {
    await pump(
      tester,
      const EmptyState(
        icon: Icons.inbox,
        title: '没有数据',
        description: '先建一个试试',
      ),
    );
    expect(find.text('没有数据'), findsOneWidget);
    expect(find.text('先建一个试试'), findsOneWidget);
  });

  testWidgets('动作格：buttonLabel＋onButtonPressed ⇒ 按钮在场，点了真回调', (tester) async {
    var pressed = false;
    await pump(
      tester,
      EmptyState(
        icon: Icons.inbox,
        title: 'x',
        buttonLabel: '新建',
        onButtonPressed: () => pressed = true,
      ),
    );
    expect(find.text('新建'), findsOneWidget);
    await tester.tap(find.text('新建'));
    expect(pressed, isTrue);
  });

  testWidgets('没给动作 ⇒ 不渲染按钮（不给一个点了没反应的钮）', (tester) async {
    await pump(tester, const EmptyState(icon: Icons.inbox, title: 'x'));
    // ⚠️ 判「按钮那一格没画」就判按钮本身 —— 上一版用 Tooltip 缺席当代理，
    // 那把尺子量的不是它声称量的东西。
    expect(find.byType(GlassButton), findsNothing);
  });
}
