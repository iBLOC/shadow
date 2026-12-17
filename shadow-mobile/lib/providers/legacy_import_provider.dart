import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/legacy_migration/legacy_import_service.dart';

/// **旧包数据迁移那一份服务** —— 设置页「旧包数据迁移」那一段的依赖。
///
/// ## 为什么它住在一个 provider 里（而不是在 widget 里就地 new）
///
/// 这一段在 `initState` 里**真去读盘**（外部目录里那份迁移包 ＋ 私有目录里
/// 那份归档）⇒ ⇒ 读盘走的是**真文件 I/O** ＋ `path_provider` ⇒ ⇒ 在 widget
/// 判据的 fake-async 区里**两者都不落地**（2026-12-17 探针实测：
/// `File.exists()` 与 `getApplicationDocumentsDirectory()` 都**既不返回也不
/// 报错**）⇒ ⇒ 那一格永远停在**加载态** ⇒ ⇒ 加载态是**不定进度条**
/// （永远在动）⇒ ⇒ `pumpAndSettle` **必超时** ⇒ ⇒ **整页**的用例全红
/// （而红的那些用例跟这一格毫无关系 —— 失败长得像别的东西）。
///
/// ⇒ ⇒ 所以这里开一条缝：判据 override 这一个 provider、传一份**当场就答**
/// 的替身 ⇒ ⇒ 加载态立刻收走 ⇒ ⇒ 页面 settle 得下来。
///
/// ⚠️ 与两个兄弟段**同一把尺**：`memory_retention_section` ／
/// `memory_storage_section` 那两段的依赖也是从 provider 取
/// （`encephalonClientProvider`）⇒ ⇒ 三段同一种缝 ⇒ ⇒ 下一个人来接也不会
/// 以为「只有这一段特殊」。
final legacyImportServiceProvider = Provider<LegacyImportService>((ref) {
  return const LegacyImportService();
});