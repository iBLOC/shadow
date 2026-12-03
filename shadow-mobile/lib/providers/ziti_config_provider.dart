import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/ziti_config_service.dart';

/// **零信任配置**（落盘那一份）—— 设置页那一行、设备发现页与零信任卡**共用**。
///
/// ## 为什么要有这一份
///
/// 用户裁定（2026-12-04）：「只有有了零信任才有设备发现，否则就只有本机」
/// ⇒ ⇒ 设备发现那一格的**可用性**取决于零信任角色 ⇒ ⇒ 读它的三处必须读
/// **同一份**真相 ⇒ ⇒ 各读各的就会在一次保存之后不一致（「设置里刚开、
/// 发现页还是关的」）。
///
/// ## 失败姿态
///
/// 读不到（文件坏了 / 平台通道不通）⇒ ⇒ `load()` 自己回落「不走零信任」
/// ⇒ ⇒ 门控跟着**关**（fail-closed）⇒ ⇒ 不给一个「看起来能用其实没门」的面。
final zitiConfigProvider = FutureProvider<ZitiConfig>((ref) async {
  return ZitiConfigService().load();
});

/// **已导入身份的非秘密摘要**（没导入 ⇒ null）。
///
/// ⚠️ 与 [zitiConfigProvider] **分开**是读的面不同：一个是配置文件，一个是
/// 磁盘上那份身份文件的摘要 ⇒ ⇒ 各自作废；零信任卡在导入／删除身份之后
/// **两格都**作废。
final zitiIdentitySummaryProvider = FutureProvider<ZitiIdentitySummary?>((
  ref,
) async {
  return ZitiConfigService().currentIdentitySummary();
});
