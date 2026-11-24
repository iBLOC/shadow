import 'package:flutter/material.dart';
import 'package:graphview/GraphView.dart';

import '../../services/telencephalon/telencephalon_client.dart';

/// 「本体记忆」的图 —— **graphview** 力导向渲染（2026-11-23）。
///
/// ## 为什么换掉手写的那张放射图
///
/// ⚠️ 旧的那张 `_GraphCanvas` 只有「中心 ＋ 一圈邻域」⇒ ⇒ 本体里的东西
/// 分散在很多节点上 ⇒ ⇒ 用户只看见中心那一圈 ⇒ ⇒ **"看不到"被读成
/// "没有"** ⇒ ⇒ 换成真正的力导向图 ⇒ ⇒ **整张图一次画出来**。
///
/// ## 三类节点（**颜色即语义**）
///
/// ❶ **本体模型**（`ontology:entity:*` / `ontology:value:*`）—— 内置的与
/// 用户新增的**都在这里**（用户新增的模型一旦落进本体面，也会长成
/// `ontology:` 命名空间的节点 ⇒ ⇒ 两者是同一类）。
/// ❷ **记忆派生**（节点属性里有 `source_memory_uri`）—— 还没进本体面 ⇒ ⇒
/// 颜色与本体模型**不同** ⇒ ⇒ 界面因此能说出"这些是记忆，还不是本体模型"。
/// ❸ 其余（工具建的节点等）⇒ ⇒ 灰色。
class OntologyGraphView extends StatefulWidget {
  final MemoryGraphView graph;
  final void Function(MemoryGraphNode node)? onNodeTap;

  const OntologyGraphView({super.key, required this.graph, this.onNodeTap});

  @override
  State<OntologyGraphView> createState() => _OntologyGraphViewState();
}

class _OntologyGraphViewState extends State<OntologyGraphView> {
  late Graph _graph;
  late FruchtermanReingoldAlgorithm _algorithm;
  final Map<String, MemoryGraphNode> _byId = <String, MemoryGraphNode>{};

  @override
  void initState() {
    super.initState();
    _rebuild();
  }

  @override
  void didUpdateWidget(covariant OntologyGraphView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.graph, widget.graph)) _rebuild();
  }

  void _rebuild() {
    _graph = Graph();
    _byId.clear();
    for (final node in widget.graph.nodes) {
      _byId[node.nodeId] = node;
      _graph.addNode(Node.Id(node.nodeId));
    }
    final edgePaint = Paint()
      ..color = Colors.grey.withValues(alpha: 0.45)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    for (final edge in widget.graph.edges) {
      // ⚠️ 边引用的节点若不在这一批里 ⇒ ⇒ 跳过（否则图会渲染出孤零零的
      // 端点 ⇒ ⇒ 界面比盘上多东西）。
      if (!_byId.containsKey(edge.sourceNodeId)) continue;
      if (!_byId.containsKey(edge.targetNodeId)) continue;
      _graph.addEdge(
        Node.Id(edge.sourceNodeId),
        Node.Id(edge.targetNodeId),
        paint: edgePaint,
      );
    }
    _algorithm = FruchtermanReingoldAlgorithm(
      FruchtermanReingoldConfiguration()..iterations = 200,
    );
  }

  /// 这个节点是哪一类（**颜色即语义**）。
  _NodeKind _kindOf(MemoryGraphNode node) {
    if (node.nodeId.startsWith('ontology:')) return _NodeKind.ontologyModel;
    final props = node.properties;
    if (props.containsKey('source_memory_uri')) return _NodeKind.memoryDerived;
    return _NodeKind.other;
  }

  Widget _nodeWidget(Node node) {
    final id = node.key?.value as String?;
    final data = id == null ? null : _byId[id];
    if (data == null) return const SizedBox.shrink();
    final kind = _kindOf(data);
    final theme = Theme.of(context);
    final label = (data.properties['name'] as String?) ?? data.shortName;
    return GestureDetector(
      onTap: widget.onNodeTap == null ? null : () => widget.onNodeTap!(data),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: kind.color.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: kind.color),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              kind.label,
              style: TextStyle(
                fontSize: 9,
                color: kind.color,
                fontWeight: FontWeight.w600,
              ),
            ),
            Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.graph.nodes.isEmpty) {
      return const SizedBox.shrink();
    }
    return SizedBox(
      height: 320,
      child: InteractiveViewer(
        constrained: false,
        boundaryMargin: const EdgeInsets.all(24),
        minScale: 0.2,
        maxScale: 4,
        child: GraphViewCustomPainter(
          graph: _graph,
          algorithm: _algorithm,
          paint: Paint()
            ..color = Colors.grey.withValues(alpha: 0.45)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.5,
          builder: _nodeWidget,
        ),
      ),
    );
  }
}

/// 节点的三类（**颜色即语义**）。
enum _NodeKind {
  /// 本体模型（内置 ＋ 用户新增都在这里）。
  ontologyModel('本体模型', Color(0xff7c4dff)),
  /// 由记忆派生（还没进本体面）。
  memoryDerived('记忆派生', Color(0xff00897b)),
  /// 其余。
  other('其他', Color(0xff9e9e9e));

  const _NodeKind(this.label, this.color);

  final String label;
  final Color color;
}
