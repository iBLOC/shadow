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

/// **自我节点显示什么名字** —— 图中心那个人形是 `user:{租户}`＝**用户**
/// 实体 ⇒ ⇒ 该显示**用户教过的姓名**（端脑把它注入了节点的
/// `properties.name`，见端脑 `self_display_name`）；还没教过姓名 ⇒ ⇒
/// 显示「我」。
///
/// ⚠️ **不再贴「影」**（2026-12-04）：影是**助手**的名字——把助手名字
/// 贴在用户实体上就是真机图谱混乱的另一半；那一格走本函数。
/// ⚠️ 旧端脑没注入教名时 `properties.name` 是机器口径那串（`user:{租户}`，
/// 带「:」）⇒ ⇒ **带冒号的一律不当人名**（如实显示「我」，不显示 id 串）。
String selfNodeDisplayName(MemoryGraphNode node) {
  final taught = (node.properties['name'] as String?)?.trim();
  if (taught != null && taught.isNotEmpty && !taught.contains(':')) {
    return taught;
  }
  return '我';
}

/// 图中心那一行显示什么。
///
/// ⚠️ 中心是**自己**（缺省解析：`shadow_self`／`user_entity`，非 requested）
/// ⇒ ⇒ 显示自我节点那一套（教名，没教显示「我」），**不显示节点 id**
/// （那是命名空间，可能就是设备名 —— 用户不需要在图上看到「MIX4」这种
/// 实现细节）。用户点开别的节点看邻域（`requested`）⇒ ⇒ 显示那一枚
/// **给人看的名字**。
String graphCenterDisplayName(
  MemoryGraphNode? center, {
  required bool isSelfSource,
  required String fallback,
}) {
  if (center == null) return fallback;
  if (isSelfSource) return selfNodeDisplayName(center);
  return _nodeName(center);
}

/// 节点列表里那一枚显示什么（自我节点同上；其余取 `properties.name`，
/// **值节点取 `properties.value`**，没有再取末段）。
String graphNodeDisplayName(
  MemoryGraphNode node, {
  required bool isSelf,
}) {
  if (isSelf) return selfNodeDisplayName(node);
  return _nodeName(node);
}

String _nodeName(MemoryGraphNode node) {
  final name = (node.properties['name'] as String?)?.trim();
  if (name != null && name.isNotEmpty) return name;
  // ⚠️ **值节点读 `value`**（2026-12-04）：值节点的 id 是小写归一过的，
  // `properties.value` 才是原始大小写 ⇒ ⇒ 退化用 id 段会把
  // 「鲁JD05863」显示成「鲁jd05863」。
  final value = (node.properties['value'] as String?)?.trim();
  if (value != null && value.isNotEmpty) return value;
  return node.shortName;
}
