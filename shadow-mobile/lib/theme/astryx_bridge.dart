import 'package:astryx_ui/astryx_ui.dart';
// ⚠️ 要 `material.dart` 而不是 `widgets.dart` —— 桥读的是 `Theme.of(context)`
// （明暗的唯一真相源在 Material 的 ThemeData 上）。
import 'package:flutter/material.dart';

import 'astryx_scheme.dart';

/// Shadow × astryx —— **移动端桥接层**（2026-11-27）
///
/// ## 为什么是「桥」而不是「换壳」
///
/// 桌面端接的是 Meta 官方的 `@astryxdesign/core`（React）；Flutter 没有官方版
/// ⇒ ⇒ 用社区独立实现 `astryx_ui`（MIT ＋ 完整 Meta NOTICE，
/// vendor 在 `third_party/astryx_ui`，见那份 pubspec 顶上的说明）。
///
/// 上游这份包**明确支持增量接入**（它自己的文档原话：works inside an existing
/// app — incremental adoption inside a `MaterialApp`）⇒ ⇒ 所以我们**不换
/// MaterialApp 的底**，只在需要 astryx 组件的地方包一层这个桥。
///
/// ## 它做两件事：把明暗与主题色接到我们的真相源
///
/// 移动端明暗的唯一真相源是 `Theme.of(context).brightness`（由
/// `lib/providers/theme_provider.dart` 从 `app_config.json` 与系统偏好算出）。
/// astryx 自己有 `AstryxColorMode`（system/light/dark）⇒ ⇒ 桥把两者对齐
/// **一处对齐，两边都变** —— 与桌面端 B1 的 `AstryxThemeProvider` 同一句口径。
///
/// ## 用的是哪个 astryx 主题（2026-11-29 补上那一格）
///
/// `neutralTheme` 是基底（上游 8 个预置主题里的中性那一支，「restrained warm
/// grays」⇒ ⇒ 与硬规则①「基底无彩」同构），但**只递它不够**：同一页面上
/// shad 组件的颜色来自 `ShadScheme.of(brightness, accentSeed)`，而 astryx 组件
/// 若仍用上游的灰 ⇒ ⇒ 用户选的主题色进不了 astryx 组件 —— **两套真相源**，
/// 这正是「样式问题」的真身。
/// ⇒ ⇒ `shadowAstryxTheme(accentSeed)`（astryx_scheme.dart）把 design-tokens.json
/// ＋ seed 投影进 astryx 的语义槽位（`--color-accent`、表面、边框、状态色），
/// 与 `shad_scheme.g.dart` 成对：同一个 seed，两套词汇表，**同一个数值**。
class ShadowAstryxScope extends StatelessWidget {
  const ShadowAstryxScope({
    super.key,
    required this.child,
    // ⚠️ 必填：没有「不带主题色」这一档 —— 不带 seed 的 scope 就是
    // 「astryx 组件渲染上游灰、邻居渲染用户主题色」的分裂态。
    required this.accentSeed,
    // ⚠️ **toast 控制器可以由外面递进来** —— 错误出口那一层要用的
    // 就是**同一个**控制器（否则全站会有两套 toast ⇒ ⇒ 各弹各的）。
    this.toastController,
    // ⚠️ **toast 停在哪儿** —— 不给就按 density 走（触屏＝左下／指针＝右下）。
    this.toastPosition,
  });

  final Widget child;
  final Color accentSeed;

  /// **toast 控制器** —— 不给就由 astryx 自己造一个。
  final AstryxToastController? toastController;

  /// **toast 停位** —— 不给就按 density 走。
  final AstryxToastPosition? toastPosition;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return AstryxThemeProvider(
      theme: shadowAstryxTheme(accentSeed: accentSeed),
      mode: isDark ? AstryxColorMode.dark : AstryxColorMode.light,
      // ⚠️ **同一个控制器** ⇒ ⇒ 全站只有一套 toast。
      toastController: toastController,
      toastPosition: toastPosition,
      child: child,
    );
  }
}
