import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/openui/openui_surface.dart';

/// **`AgentStatusIndicator` 那一枚的形状** —— 判据认的是**几何**，不认关键词。
///
/// ⚠️ **这一族踩过的坑**：边框半径用了 pill（`radiusPill` = 9999）⇒ ⇒ Flutter
/// ⇒ 把半径钳到短边一半 ⇒ ⇒ **多行**的盒子上边框变成一个大椭圆
/// ⇒ ⇒ 边线**横穿正文**（真机实测：手机上一条 OpenUI 回复整块看着是坏的）。
///
/// ⇒ ⇒ 所以判据是**几何**：
/// · 正文那一行**必须落在圆角矩形的内侧**（圆角往里收多少 ⇒ 要按半径算）；
/// · 正文**不许**横向溢出盒子；
/// · 名字与正文**分两行**（名字是芯片，正文在它下面的一段）。
void main() {
  Widget wrap(Widget child) => MaterialApp(home: Scaffold(body: child));

  /// 一段**长**消息 —— 手机上那句自我介绍就是这个长度 ⇒ ⇒ 会换行 ⇒ ⇒
  /// ⇒ 盒子变高 ⇒ ⇒ pill 半径这一格才会露馅。
  const longMessage =
      '我是一个任务协调者：能调用技能、MCP 工具、任务系统与长期记忆，'
      '替你处理日常那些事。你可以给我起个名字，任何你喜欢的名字都行。';

  const program =
      'root = AgentStatusIndicator("Your AI Shadow", "idle", '
      '"我是一个任务协调者：能调用技能、MCP 工具、任务系统与长期记忆，'
      '替你处理日常那些事。你可以给我起个名字，任何你喜欢的名字都行。")';

  testWidgets('多行正文 ⇒ 边框**不许**横穿正文（边框不许变成大椭圆）', (tester) async {
    await tester.pumpWidget(
      wrap(
        const SizedBox(
          width: 320, // ⚠️ 手机上消息列就这个宽度 ⇒ ⇒ 正文会换行
          child: OpenUiSurfaceBlock(program: program),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final messageText = find.text('- $longMessage');
    expect(messageText, findsOneWidget);

    // ⚠️ **不许有溢出** —— 横向溢出是 Flutter 在 debug 里抛的异常。
    expect(tester.takeException(), isNull);

    // 画边框那个盒子（Container ⇒ 边框画在它身上）。
    final containerFinder =
        find.ancestor(of: messageText, matching: find.byType(Container)).first;
    final container = tester.widget<Container>(containerFinder);
    final decoration = container.decoration as BoxDecoration;
    final box = tester.renderObject<RenderBox>(containerFinder);
    final boxRect = box.localToGlobal(Offset.zero) & box.size;

    // 正文那一块的矩形。
    final textBox = tester.renderObject<RenderBox>(messageText);
    final textRect = textBox.localToGlobal(Offset.zero) & textBox.size;
    expect(boxRect.contains(textRect.topLeft), isTrue,
        reason: '正文不在那个带边框的盒子里 ⇒ ⇒ 取错盒子了');

    // ⚠️ **正文必须落在圆角矩形的内侧** —— 圆角往里收多少要按半径算。
    //    半径被 Flutter 钳到短边一半（pill = 9999 ⇒ 钳成半高）⇒ ⇒
    //    ⇒ 旧画法下正文落在**椭圆之外** ⇒ ⇒ 红。
    final requested =
        decoration.borderRadius?.resolve(TextDirection.ltr).topLeft.x ?? 0;
    final radius = _effectiveRadius(requested, boxRect);
    expect(
      _shapeLeftAt(boxRect, radius, textRect.top),
      lessThanOrEqualTo(textRect.left),
      reason: '正文的上边那一行跑出边框了（边框在这一行往里收）',
    );
    expect(
      _shapeRightAt(boxRect, radius, textRect.top),
      greaterThanOrEqualTo(textRect.right),
      reason: '正文的上边那一行跑出边框了（右边同理）',
    );
    expect(
      _shapeLeftAt(boxRect, radius, textRect.bottom),
      lessThanOrEqualTo(textRect.left),
      reason: '正文的下边那一行跑出边框了',
    );
    expect(
      _shapeRightAt(boxRect, radius, textRect.bottom),
      greaterThanOrEqualTo(textRect.right),
      reason: '正文的下边那一行跑出边框了',
    );
  });

  testWidgets('名字与正文**分两行**（名字是芯片，正文在它下面）', (tester) async {
    await tester.pumpWidget(
      wrap(
        const SizedBox(
          width: 320,
          child: OpenUiSurfaceBlock(program: program),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final name = tester.getTopLeft(find.text('Your AI Shadow'));
    final message = tester.getTopLeft(find.text('- $longMessage'));
    expect(
      name.dy,
      lessThan(message.dy),
      reason: '名字与正文又跑到同一行去了 ⇒ ⇒ 那一格会再次溢出',
    );
  });
}

/// Flutter 把圆角半径按比例缩到装得下 ⇒ ⇒ 判据得按**缩过之后**的半径算。
double _effectiveRadius(double requested, Rect rect) {
  final limit = math.min(rect.height / 2, rect.width / 2);
  return math.min(requested, limit);
}

/// 圆角矩形在高度 `y` 那一行的左边界。
double _shapeLeftAt(Rect rect, double radius, double y) {
  final dy = rect.top + radius - y;
  if (dy <= 0 || dy >= radius) return rect.left;
  final inset = radius - math.sqrt(math.max(0, radius * radius - dy * dy));
  return rect.left + inset;
}

/// 圆角矩形在高度 `y` 那一行的右边界。
double _shapeRightAt(Rect rect, double radius, double y) {
  final dy = rect.top + radius - y;
  if (dy <= 0 || dy >= radius) return rect.right;
  final inset = radius - math.sqrt(math.max(0, radius * radius - dy * dy));
  return rect.right - inset;
}