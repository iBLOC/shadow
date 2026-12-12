// ============================================================
// Shadow OpenUI Lang 组件目录 —— 由 scripts/gen-openui-catalog.mjs 生成
// 请勿手改。改 fixtures/openui/catalog.json 后重新运行：
//     node scripts/gen-openui-catalog.mjs
// 另见：scripts/check-openui-catalog.mjs（漂移闸）
// ============================================================

import 'package:ai_sdk_openui/ai_sdk_openui.dart';

/// 一个组件的规格 —— 协议层形状（ComponentSpec）。
class OpenUiComponentSpec implements ComponentSpec {
  const OpenUiComponentSpec({
    required this.typeName,
    required this.description,
    required this.props,
  });
  @override
  final String typeName;
  @override
  final String description;
  @override
  final Map<String, Schema> props;
}

/// 目录 —— 根组件 + 组件表。
class OpenUiCatalog {
  const OpenUiCatalog({required this.root, required this.components});
  final String root;
  final List<OpenUiComponentSpec> components;
  /// 根组件 —— 官方语法规则第 2 条钉着：入口语句必须写它。
  OpenUiComponentSpec get rootComponent =>
      components.firstWhere((c) => c.typeName == root);
}

/// 词表 —— 跨端一份真相（与 A2UI 那份同值，由 check-openui-catalog.mjs 钉着）。
const List<String> openUiTaskStatusValues = <String>[
  'pending',
  'in_progress',
  'completed',
  'cancelled',
  'overdue',
];
const List<String> openUiTaskPriorityValues = <String>[
  'low',
  'medium',
  'high',
];
const List<String> openUiAgentStatusValues = <String>[
  'idle',
  'thinking',
  'executing',
  'error',
  'unknown',
];

/// 本仓的 OpenUI 组件目录（两个业务组件，与 A2UI 那份同形）。
/// ⚠️ **不是 const** —— `S.oneOf(...)` 是方法调用 ⇒ ⇒ 进不了 const 表达式。
final OpenUiCatalog openUiCatalog = OpenUiCatalog(
  root: 'TaskCard',
  components: <OpenUiComponentSpec>[
    OpenUiComponentSpec(
      typeName: 'TaskCard',
      description: 'One concrete task on the task board. Use it for a task, a to-do item or work item — with its title, an optional description, its lifecycle status (pending, in_progress, completed, cancelled, overdue) and its priority (low, medium, high).',
      props: <String, Schema>{
        'title': S.string(),
        'description': S.string().optional(),
        'status': S.oneOf(openUiTaskStatusValues).optional(),
        'priority': S.oneOf(openUiTaskPriorityValues).optional(),
      },
    ),
    OpenUiComponentSpec(
      typeName: 'AgentStatusIndicator',
      description: 'The live status of one agent or brain lobe. Use it to report which agent is working, its status (idle, thinking, executing, error, unknown) and an optional one-line message.',
      props: <String, Schema>{
        'agentName': S.string(),
        'status': S.oneOf(openUiAgentStatusValues).optional(),
        'message': S.string().optional(),
      },
    ),
  ],
);

