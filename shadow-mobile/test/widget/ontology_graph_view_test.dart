import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/ontology_graph_view.dart';

/// 「本体记忆 → 图」这一格（2026-11-26 重写渲染层之后的判据）。
///
/// ⚠️ 这一组钉的是**真机走查逮到的那三副面孔**：
///
/// ❶ **节点必须落在可视窗口里** —— 以前渲染层按 `MediaQuery` 的**整屏**
///    尺寸给节点定摆位范围，而这一格只有 320dp 高 ⇒ ⇒ 落到下半截的节点
///    被裁掉 ⇒ ⇒ 卡片底下写着「图上 2 个节点」、画布上一个没有。
///
/// ❷ **布局要收敛、定时器要停** —— 以前那个定时器每 25ms 重绘一次、
///    永不停止（挂在这一格上一直耗电），而且 `pumpAndSettle` **永远等不到
///    静止**（判据根本写不下去）。
///
/// ❸ **图数据换了要重画** —— 以前那个渲染组件的 State 不随图更新
///    ⇒ ⇒ 刷新之后画的还是旧图。
MemoryGraphView _graph(List<(String, String)> facts) {
  final nodes = <MemoryGraphNode>[];
  final edges = <MemoryGraphEdge>[];
  final seen = <String>{};
  for (final (subject, value) in facts) {
    for (final id in ['ontology:entity:$subject', 'ontology:value:$value']) {
      if (seen.add(id)) {
        nodes.add(
          MemoryGraphNode(
            nodeId: id,
            labels: const <String>['OntologyNode'],
            properties: <String, dynamic>{
              'name': id.split(':').last,
            },
          ),
        );
      }
    }
    edges.add(
      MemoryGraphEdge(
        sourceNodeId: 'ontology:entity:$subject',
        targetNodeId: 'ontology:value:$value',
        relationship: '姓名',
        fact: '$subject 姓名 $value',
      ),
    );
  }
  return MemoryGraphView(
    center: nodes.isEmpty ? null : nodes.first,
    centerSource: 'shadow_self',
    nodes: nodes,
    edges: edges,
    nodesTotal: nodes.length,
    edgesTotal: edges.length,
  );
}

Widget _host(MemoryGraphView graph) => MaterialApp(
  home: Scaffold(
    body: Center(
      child: SizedBox(width: 380, child: OntologyGraphView(graph: graph)),
    ),
  ),
);

void main() {
  testWidgets('每个节点都画在可视窗口里（不许落到下游被裁掉）', (tester) async {
    await tester.pumpWidget(_host(_graph([('user:persona', 'Test Zero')])));
    // 布局动画会跑几拍；收敛之后定时器自己停 ⇒ ⇒ 这里能等到静止。
    await tester.pumpAndSettle();

    final canvas = tester.getRect(find.byType(OntologyGraphView));
    final nodes = find.descendant(
      of: find.byType(OntologyGraphView),
      matching: find.byType(GestureDetector),
    );
    expect(nodes, findsWidgets, reason: '节点得真的被画出来');

    for (var i = 0; i < nodes.evaluate().length; i++) {
      final rect = tester.getRect(nodes.at(i));
      expect(
        rect.left,
        greaterThanOrEqualTo(canvas.left - 1),
        reason: '第 $i 个节点跑到画布左边外面了',
      );
      expect(
        rect.right,
        lessThanOrEqualTo(canvas.right + 1),
        reason: '第 $i 个节点跑到画布右边外面了',
      );
      expect(
        rect.top,
        greaterThanOrEqualTo(canvas.top - 1),
        reason: '第 $i 个节点跑到画布上边外面了',
      );
      expect(
        rect.bottom,
        lessThanOrEqualTo(canvas.bottom + 1),
        reason: '第 $i 个节点跑到画布下边外面了（真机走查逮到的正是这一条）',
      );
    }
  });

  testWidgets('布局收敛之后定时器停掉（pumpAndSettle 不再超时）', (tester) async {
    await tester.pumpWidget(_host(_graph([('user:persona', 'Test Zero')])));
    // ⚠️ 这一句本身就是判据：旧实现每 25ms 重绘一次、永不停
    // ⇒ ⇒ pumpAndSettle 会一直等下去（最后超时失败）。
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    // 再推 5 秒假时间 —— 没有新帧被排 ⇒ ⇒ 表真的停了。
    await tester.pump(const Duration(seconds: 5));
    expect(tester.binding.hasScheduledFrame, isFalse);
  });

  testWidgets('图数据换了 ⇒ 画的是新图（不是旧图）', (tester) async {
    await tester.pumpWidget(_host(_graph([('user:a', 'AAA')])));
    await tester.pumpAndSettle();
    expect(find.text('AAA'), findsOneWidget);

    await tester.pumpWidget(_host(_graph([('user:b', 'BBB')])));
    await tester.pumpAndSettle();
    expect(find.text('BBB'), findsOneWidget);
    expect(
      find.text('AAA'),
      findsNothing,
      reason: '旧图的节点还在 ⇒ ⇒ 刷新画的是旧图（旧渲染组件正是这样）',
    );
  });

  testWidgets('空图不画任何东西（不占 320dp 空白）', (tester) async {
    await tester.pumpWidget(_host(_graph(const [])));
    await tester.pumpAndSettle();
    final size = tester.getSize(find.byType(OntologyGraphView));
    expect(size.height, 0);
  });
}
