import 'shadow_catalog.dart';

/// **通知面里的一枚按钮** —— 动作名（客户端按它决定去哪儿）＋ 钮上的字。
class NoticeAction {
  /// **动作名** —— 界面层按它决定去哪儿（不许拿钮上的字当路由）。
  final String name;

  /// **钮上的字** —— 就是它的承诺（点下去要真的到那儿）。
  final String label;

  const NoticeAction({required this.name, required this.label});
}

/// **造一条 A2UI v1.0 的通知面** —— 官方基础目录的 Column / Text / Button。
///
/// ⚠️ **组件实例是「扁平」的**（v1.0）—— 形如 id、component（类型名字符串）
/// 加兄弟属性 ⇒ ⇒ 不是 v0.8 那种嵌套写法。
/// ⚠️ **根组件 id 必须是 root** —— createSurface 隐式造一个 Surface 容器，
/// child 指向 root。
/// ⚠️ **只许用基础目录里的组件** —— 自建目录那两块（TaskCard /
/// AgentStatusIndicator）是给端脑的业务组件用的 ⇒ ⇒ 通知这一格不碰它们。
List<Map<String, Object?>> buildNoticeSurface({
  required String surfaceId,
  required List<String> lines,
  List<NoticeAction> actions = const <NoticeAction>[],
}) {
  final components = <Map<String, Object?>>[];
  final children = <String>[];
  for (int i = 0; i < lines.length; i++) {
    final id = 'line$i';
    components.add(<String, Object?>{
      'id': id,
      'component': 'Text',
      'text': lines[i],
    });
    children.add(id);
  }
  for (int i = 0; i < actions.length; i++) {
    final action = actions[i];
    final labelId = 'action${i}_label';
    final buttonId = 'action$i';
    components.add(<String, Object?>{
      'id': labelId,
      'component': 'Text',
      'text': action.label,
    });
    components.add(<String, Object?>{
      'id': buttonId,
      'component': 'Button',
      'child': labelId,
      // ⚠️ **第一枚是主出口** ⇒ ⇒ 画成 primary（其余是默认样式）。
      'variant': i == 0 ? 'primary' : 'default',
      'action': <String, Object?>{
        'event': <String, Object?>{'name': action.name},
      },
    });
    children.add(buttonId);
  }
  components.insert(0, <String, Object?>{
    'id': 'root',
    'component': 'Column',
    'children': children,
  });
  return <Map<String, Object?>>[
    <String, Object?>{
      'version': '1.0',
      'createSurface': <String, Object?>{
        'surfaceId': surfaceId,
        'catalogId': basicCatalogId,
        'components': components,
      },
    },
  ];
}
