import 'dart:convert';

import '../services/telencephalon/telencephalon_client.dart';

/// 图谱面的**调试 JSON** —— 「复制为 JSON」按钮（记忆中心 · 本体记忆 · 图）
/// 把这一份丢进剪贴板，真机上取证用。
///
/// ⚠️ **原样**：序列化的是界面这一刻**拿到的**图（中心／节点／边／计数），
/// 不加不减不改名 —— 图上看到的就是这份，这份就是图上看到的 ⇒ ⇒
/// 「图很乱」那一类的现场可以原样带走（2026-12-04 用户逐字：
/// 「图增加一个复制为json的按钮方便调试」）。
String buildMemoryGraphDebugJson(MemoryGraphView graph) {
  return const JsonEncoder.withIndent('  ').convert(<String, dynamic>{
    'center_source': graph.centerSource,
    'center': graph.center == null
        ? null
        : <String, dynamic>{
            'node_id': graph.center!.nodeId,
            'labels': graph.center!.labels,
            'properties': graph.center!.properties,
          },
    'nodes': [
      for (final n in graph.nodes)
        <String, dynamic>{
          'node_id': n.nodeId,
          'labels': n.labels,
          'properties': n.properties,
        },
    ],
    'edges': [
      for (final e in graph.edges)
        <String, dynamic>{
          'source_node_id': e.sourceNodeId,
          'target_node_id': e.targetNodeId,
          'relationship': e.relationship,
          'fact': e.fact,
        },
    ],
    'nodes_total': graph.nodesTotal,
    'edges_total': graph.edgesTotal,
  });
}
