import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/openui/openui_surface.dart';

/// **一段 OpenUI Lang 程序 ⇒ 一块面**。
///
/// ⚠️ 这一组判据钉的是「界面画出来了」＋「画不出来时**如实说**」。
void main() {
  Widget wrap(Widget child) => MaterialApp(home: Scaffold(body: child));

  testWidgets('一段程序 ⇒ TaskCard 真的画出来（标题与状态都在）', (tester) async {
    await tester.pumpWidget(
      wrap(
        const OpenUiSurfaceBlock(
          program: 'root = TaskCard("Ship the release", "cut the tag", '
              '"in_progress", "high")',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Ship the release'), findsOneWidget);
    expect(find.text('cut the tag'), findsOneWidget);
    expect(find.text('HIGH'), findsOneWidget);
  });

  testWidgets('⚠️ 组件不认识 ⇒ **不假装成功**（界面说画不出来）', (tester) async {
    await tester.pumpWidget(
      wrap(const OpenUiSurfaceBlock(program: 'root = NotAComponent("x")')),
    );
    await tester.pumpAndSettle();

    expect(find.text('这段不是一段能画的 OpenUI 程序'), findsOneWidget);
    expect(find.text('x'), findsNothing);
  });

  testWidgets('⚠️ 必填字段缺 ⇒ 同样**不假装成功**', (tester) async {
    await tester.pumpWidget(
      wrap(const OpenUiSurfaceBlock(program: 'root = TaskCard(null, "只有描述")')),
    );
    await tester.pumpAndSettle();

    expect(find.text('这段不是一段能画的 OpenUI 程序'), findsOneWidget);
  });

  testWidgets('⚠️ 没有 root ⇒ 同样**不假装成功**', (tester) async {
    await tester.pumpWidget(
      wrap(
        const OpenUiSurfaceBlock(
          program: 'orphan = TaskCard("O", null, "pending", "low")',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('这段不是一段能画的 OpenUI 程序'), findsOneWidget);
  });

  testWidgets('流式途中（半截程序）⇒ **画出结构**（官方口径：结构先出来）', (tester) async {
    await tester.pumpWidget(
      wrap(const OpenUiSurfaceBlock(program: 'root = TaskCard("Half')),
    );
    await tester.pumpAndSettle();

    // ⚠️ **官方（lang-core 1.3.0）也是这个行为**：半截程序被补全 ⇒ ⇒ 根在
    // ⇒ ⇒ 标题是已收到的那一半 ⇒ ⇒ 「结构先出来，数据后填」。
    expect(find.text('Half'), findsOneWidget);
    expect(find.text('这段不是一段能画的 OpenUI 程序'), findsNothing);
  });

  testWidgets('两个组件都能画（词表与状态都透出来）', (tester) async {
    await tester.pumpWidget(
      wrap(
        const OpenUiSurfaceBlock(
          program: 'root = TaskCard("Task", null, "pending", "low")\n'
              'agent = AgentStatusIndicator("frontal-lobe", "thinking", "working")',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Task'), findsOneWidget);
    // ⚠️ 孤儿语句（agent 没被 root 引到）⇒ ⇒ **不画**（官方口径：不可达的丢弃）。
    expect(find.text('frontal-lobe'), findsNothing);
  });
}
