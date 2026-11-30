import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:graphview/GraphView.dart';

import '../../services/telencephalon/telencephalon_client.dart';
import '../../providers/shadow_name_provider.dart';

/// 「本体记忆」的图 —— 力导向布局（2026-11-23 落地，2026-11-26 重写渲染层）。
///
/// ## 为什么换掉手写的那张放射图
///
/// ⚠️ 旧的那张 `_GraphCanvas` 只有「中心 ＋ 一圈邻域」⇒ ⇒ 本体里的东西
/// 分散在很多节点上 ⇒ ⇒ 用户只看见中心那一圈 ⇒ ⇒ **"看不到"被读成
/// "没有"** ⇒ ⇒ 换成真正的力导向图 ⇒ ⇒ **整张图一次画出来**。
///
/// ## 为什么只用包的**算法**、渲染层自己写（2026-11-26 真机走查）
///
/// ⚠️ 包自带的 `GraphViewCustomPainter` 有三处与这一格对不上：
///  - 它按 **MediaQuery 的整屏尺寸**给节点定摆位范围 ⇒ ⇒ 而这里的窗口只有
///    320dp 高 ⇒ ⇒ 节点撒进整屏那么大 ⇒ ⇒ **落到下半截的被裁掉**
///    ⇒ ⇒ 卡片底部写着「图上 2 个节点」、画布上一个没有；
///  - 它的 State **不随图数据更新** ⇒ ⇒ 刷新之后画的还是旧图；
///  - 它的定时器**每 25ms 重绘一次、永不停** ⇒ ⇒ 挂在这一格上一直耗电。
///
/// ⇒ ⇒ 这里：节点只落在**可视窗口**里、换图即重建、**收敛即停表**。
///
/// ## 三类节点（**颜色即语义**）
///
/// ❶ **本体模型**（`ontology:entity:*` / `ontology:value:*`）—— 内置的与
/// 用户新增的**都在这里**。
/// ❷ **记忆派生**（节点属性里有 `source_memory_uri`）—— 还没进本体面。
/// ❸ 其余（工具建的节点等）⇒ ⇒ 灰色。
class OntologyGraphView extends StatefulWidget {
  final MemoryGraphView graph;
  final void Function(MemoryGraphNode node)? onNodeTap;

  /// **用户给影起的名字**（null ＝ 没起名）。
  ///
  /// ⚠️ **中心节点不显示节点 id / 设备名**（2026-11-30 用户逐字：「中心节点
  /// 应该是自己用一个图标代替」「你用 MIX4 不需要标识当然是哪个设备」）——
  /// 中心那个点就是**影自己**：一个图标 ＋ 名字（没起名就显示「影」）。
  final String? shadowName;

  const OntologyGraphView({
    super.key,
    required this.graph,
    this.onNodeTap,
    this.shadowName,
  });

  /// 画布的高 —— 节点只落在这一块里。
  static const double height = 320;

  @override
  State<OntologyGraphView> createState() => _OntologyGraphViewState();
}

class _OntologyGraphViewState extends State<OntologyGraphView> {
  Graph _graph = Graph();
  FruchtermanReingoldAlgorithm _algorithm = _newAlgorithm();
  final Map<String, MemoryGraphNode> _byId = <String, MemoryGraphNode>{};

  /// 初始摆位还没做过（图换了就要重做）。
  bool _seeded = false;
  Timer? _ticker;
  int _ticks = 0;
  int _stillChecks = 0;
  List<Offset> _checkpoint = const <Offset>[];

  static FruchtermanReingoldAlgorithm _newAlgorithm() =>
      FruchtermanReingoldAlgorithm(
        // 不让它随机撒 —— 初始位置由这里的 `_seed` 确定性地给。
        FruchtermanReingoldConfiguration()..shuffleNodes = false,
      );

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

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  void _rebuild() {
    _ticker?.cancel();
    _graph = Graph();
    _algorithm = _newAlgorithm();
    _byId.clear();
    _seeded = false;
    _ticks = 0;
    _stillChecks = 0;
    _checkpoint = const <Offset>[];
    for (final node in widget.graph.nodes) {
      _byId[node.nodeId] = node;
      _graph.addNode(Node.Id(node.nodeId));
    }
    for (final edge in widget.graph.edges) {
      // ⚠️ 边引用的节点若不在这一批里 ⇒ ⇒ 跳过（否则图会渲染出孤零零的
      // 端点 ⇒ ⇒ 界面比盘上多东西）。
      if (!_byId.containsKey(edge.sourceNodeId)) continue;
      if (!_byId.containsKey(edge.targetNodeId)) continue;
      _graph.addEdge(
        Node.Id(edge.sourceNodeId),
        Node.Id(edge.targetNodeId),
      );
    }
    _algorithm.init(_graph);
    _startTicker();
  }

  /// 初始摆位 —— **确定性**：沿窗口内的一圈椭圆均匀铺开。
  ///
  /// ⚠️ 必须落在可视窗口里：算法之后只会在 `setDimensions` 给的范围里挪。
  void _seed(Size viewport) {
    final nodes = _graph.nodes;
    final center = Offset(viewport.width / 2, viewport.height / 2);
    final rx = math.max(0.0, viewport.width / 2 - 56);
    final ry = math.max(0.0, viewport.height / 2 - 40);
    for (var i = 0; i < nodes.length; i++) {
      final theta = -math.pi / 2 + 2 * math.pi * i / nodes.length;
      nodes[i].position = Offset(
        center.dx + rx * math.cos(theta),
        center.dy + ry * math.sin(theta),
      );
    }
    // 算法缓存着「上一拍的节点矩形」—— 位置换了要让它重读一遍
    // （`shuffleNodes` 已关，这里只会刷新缓存，不会重新撒点）。
    _algorithm.init(_graph);
    _seeded = true;
  }

  /// 布局动画 —— **收敛即停**。
  ///
  /// 每 10 拍对一次位置：连续两次几乎没动 ⇒ ⇒ 停表、改画静止图；
  /// 120 拍（3 秒）是硬上限 —— 不许有任何定时器在这一格上永驻。
  void _startTicker() {
    _ticker = Timer.periodic(const Duration(milliseconds: 25), (_) {
      _algorithm.step(_graph);
      _ticks++;
      if (_ticks % 10 != 0) return;
      final now = _positions();
      final moved = _maxDisplacement(_checkpoint, now);
      _checkpoint = now;
      _stillChecks = moved < 0.25 ? _stillChecks + 1 : 0;
      if (_stillChecks >= 2 || _ticks >= 120) {
        _ticker?.cancel();
        _ticker = null;
      }
      if (mounted) setState(() {});
    });
  }

  List<Offset> _positions() =>
      [for (final node in _graph.nodes) node.position];

  static double _maxDisplacement(List<Offset> a, List<Offset> b) {
    if (a.isEmpty || a.length != b.length) return double.infinity;
    var max = 0.0;
    for (var i = 0; i < a.length; i++) {
      final d = (a[i] - b[i]).distance;
      if (d > max) max = d;
    }
    return max;
  }

  /// 这个节点是哪一类（**颜色即语义**）。
  _NodeKind _kindOf(MemoryGraphNode node) {
    if (node.nodeId.startsWith('ontology:')) return _NodeKind.ontologyModel;
    final props = node.properties;
    if (props.containsKey('source_memory_uri')) return _NodeKind.memoryDerived;
    return _NodeKind.other;
  }

  /// 这个节点是**影自己**吗？
  ///
  /// 两种形状都算（读者只关心一件事：**别把设备名/节点 id 当成名字显示**）：
  ///  - 图中心（`resolve_center` 选的「影自己」那一枚）；
  ///  - 本体里的自我实体（`ontology:entity:user:*`）。
  bool _isSelf(MemoryGraphNode node) {
    final centerId = widget.graph.center?.nodeId;
    if (centerId != null && node.nodeId == centerId) return true;
    return node.nodeId.startsWith('ontology:entity:user:');
  }

  Widget _nodeWidget(Node node) {
    final id = node.key?.value as String?;
    final data = id == null ? null : _byId[id];
    if (data == null) return const SizedBox.shrink();
    if (_isSelf(data)) return _selfWidget();
    final kind = _kindOf(data);
    final theme = Theme.of(context);
    final label = (data.properties['name'] as String?) ?? data.shortName;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: theme.cardTheme.color ?? theme.colorScheme.surface,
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
    );
  }

  /// **影自己**那个节点 —— 一个图标 ＋ 名字（没起名显示「影」）。
  ///
  /// ⚠️ 不显示节点 id、不显示设备名：那是**实现细节**（用户不需要知道
  /// 「这台设备叫 MIX4」），而「影是谁」是用户起的名字。
  Widget _selfWidget() {
    final theme = Theme.of(context);
    final name = shadowDisplayName(widget.shadowName);
    final color = theme.colorScheme.primary;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: color.withValues(alpha: 0.16),
            border: Border.all(color: color, width: 1.5),
          ),
          child: Icon(Icons.person, size: 26, color: color),
        ),
        const SizedBox(height: 4),
        Text(
          name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.bodySmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.graph.nodes.isEmpty) {
      return const SizedBox.shrink();
    }
    final stroke = Paint()
      ..color = Theme.of(context).colorScheme.outline
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    return SizedBox(
      height: OntologyGraphView.height,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final viewport = Size(constraints.maxWidth, constraints.maxHeight);
          return InteractiveViewer(
            constrained: false,
            boundaryMargin: const EdgeInsets.all(24),
            minScale: 0.2,
            maxScale: 4,
            child: SizedBox(
              width: viewport.width,
              height: viewport.height,
              child: CustomPaint(
                painter: _EdgePainter(graph: _graph, stroke: stroke),
                child: CustomMultiChildLayout(
                  delegate: _GraphLayout(
                    graph: _graph,
                    algorithm: _algorithm,
                    seed: _seeded ? null : () => _seed(viewport),
                  ),
                  children: <Widget>[
                    for (final node in _graph.nodes)
                      LayoutId(
                        id: node,
                        child: GestureDetector(
                          onTap: widget.onNodeTap == null
                              ? null
                              : () {
                                  final id = node.key?.value as String?;
                                  final data = id == null ? null : _byId[id];
                                  if (data != null) widget.onNodeTap!(data);
                                },
                          onPanUpdate: (details) =>
                              setState(() => node.position += details.delta),
                          child: _nodeWidget(node),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// 边 —— 画在节点**中心**之间（算法给的 `position` 就是中心）。
class _EdgePainter extends CustomPainter {
  _EdgePainter({required this.graph, required this.stroke});

  final Graph graph;
  final Paint stroke;

  @override
  void paint(Canvas canvas, Size size) {
    for (final edge in graph.edges) {
      canvas.drawLine(
        edge.source.position,
        edge.destination.position,
        stroke,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _EdgePainter oldDelegate) => true;
}

/// 把每个节点摆在 `position`（中心）上，并把节点的**真实尺寸**回填给算法。
///
/// ⚠️ 回填尺寸是必须的：算法按节点矩形的间距算斥力、按尺寸裁边界。
/// 第一遍量到尺寸之后补跑一拍 —— 不然第一帧按「零尺寸」裁出来的位置
/// 会让节点探出窗口半个体位。
class _GraphLayout extends MultiChildLayoutDelegate {
  _GraphLayout({
    required this.graph,
    required this.algorithm,
    required this.seed,
  });

  final Graph graph;
  final FruchtermanReingoldAlgorithm algorithm;
  final void Function()? seed;

  @override
  void performLayout(Size size) {
    seed?.call();
    algorithm.setDimensions(size.width, size.height);
    final wasUnsized = graph.nodes.any((n) => n.size == Size.zero);
    for (final node in graph.nodes) {
      final nodeSize = layoutChild(node, BoxConstraints.loose(size));
      node.size = nodeSize;
    }
    if (wasUnsized) algorithm.step(graph);
    for (final node in graph.nodes) {
      final center = node.position;
      positionChild(
        node,
        Offset(
          center.dx - node.size.width / 2,
          center.dy - node.size.height / 2,
        ),
      );
    }
  }

  @override
  bool shouldRelayout(covariant MultiChildLayoutDelegate oldDelegate) =>
      true;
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
