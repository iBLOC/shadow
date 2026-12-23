/// **内置模型清单的运行期状态** —— 「本地模型」页那个「内置」分区。
/// ============================================================================
///
/// ## 它答什么
///
/// 「随包内置的那几件，现在**装没装上**」⇒ ⇒ 真源是**盘上事实**
/// （`filesDir/models/…` 那几个文件在不在）⇒ ⇒ 不看声明、只看盘。
///
/// ## ⚠️ **读不到 ⇒ 空表**（不是「没有内置件」）
///
/// 读不到盘（权限／宿主没答）⇒ ⇒ 那就**不知道装没装**⇒ ⇒ 界面画
/// 「未启用」⇒ ⇒ **不画「没有内置模型」**（那是把「读不到」说成「没有」
/// ⇒ ⇒ 失败长得像成功）。
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/models/builtin_models.dart';

/// **已装上的内置件** —— 落点文件真的在的那些。
///
/// ⚠️ **只含「宿主会拷的那几件」** —— 关键词唤醒那一件宿主**不拷**
/// ⇒ ⇒ 它永远不会出现在这里（它那一格是「随包未启用」）。
final builtinInstalledProvider =
    FutureProvider<List<BuiltinModel>>((ref) async {
  return BuiltinModelInventory.defaultInventory().installedModels();
});
