import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/app_config_service.dart';
import '../services/telencephalon/telencephalon_client.dart';

/// **用户给影起的名字**（null ＝ 还没起名，界面显示「影」）。
///
/// ## 为什么单独一个 provider
///
/// 那个名字有三个读者，必须**同一份**：
///  - 聊天：系统提示词里告诉模型「你叫 X」（自我介绍、自称都用它）；
///  - 本体图：中心节点不显示设备名/节点 id，显示这个名字（没起名显示「影」）；
///  - 设置页：用户在这里改（也接受模型在聊天里代用户设 —— 同一个写入口）。
///
/// ⚠️ **落盘在 [AppConfigService]**（配置文件），不是内存态 —— 关了 App
/// 名字还在；否则「用户给影起了名」这件事下次启动就丢了。
/// ⚠️ **模型不许自己起名**：只有用户说了名字、或用户在设置页里填了，
/// 才写这一格。默认提示词里写的是「**邀请**用户起名」。
final shadowNameProvider =
    StateNotifierProvider<ShadowNameNotifier, String?>((ref) {
      return ShadowNameNotifier();
    });

class ShadowNameNotifier extends StateNotifier<String?> {
  ShadowNameNotifier() : super(null) {
    _restore();
  }

  final AppConfigService _config = AppConfigService();

  Future<void> _restore() async {
    try {
      await _config.init();
      if (!mounted) return;
      state = _config.shadowName;
    } catch (_) {
      // 读配置失败 ⇒ 就当没起名（不许因此起一个假名字）。
      if (mounted) state = null;
    }
  }

  /// 起名 / 改名。传 null / 空串 = 清掉（回到「影」）。
  Future<void> setName(String? value) async {
    await _config.setShadowName(value);
    state = _config.shadowName;
  }
}

/// 显示名 —— 没起名时用「影」。
///
/// ⚠️ **一处派生**：图、列表、提示词都从这里取，别各自写 `?? '影'`
/// （两处写法漂了就出现「图上是影、提示词里是别的」）。
String shadowDisplayName(String? name) {
  final trimmed = name?.trim();
  return (trimmed == null || trimmed.isEmpty) ? '影' : trimmed;
}

/// 图中心那一行显示什么。
///
/// ⚠️ 中心是「影自己」（`center_source == shadow_self` 或本体自我实体）⇒ ⇒
/// 显示**影的名字**（没起名显示「影」），**不显示节点 id**（那是命名空间，
/// 可能就是设备名 —— 用户不需要在图上看到「MIX4」这种实现细节）。
String graphCenterDisplayName(
  MemoryGraphNode? center, {
  required String? shadowName,
  required bool isSelfSource,
  required String fallback,
}) {
  if (center == null) return fallback;
  final isSelf =
      isSelfSource || center.nodeId.startsWith('ontology:entity:user:');
  if (isSelf) return shadowDisplayName(shadowName);
  return _nodeName(center);
}

/// 节点列表里那一枚显示什么（自我节点同上，其余取 `properties.name`，
/// 没有就取末段）。
String graphNodeDisplayName(
  MemoryGraphNode node, {
  required String? shadowName,
  required bool isSelf,
}) {
  if (isSelf) return shadowDisplayName(shadowName);
  return _nodeName(node);
}

String _nodeName(MemoryGraphNode node) {
  final name = (node.properties['name'] as String?)?.trim();
  return (name == null || name.isEmpty) ? node.shortName : name;
}
