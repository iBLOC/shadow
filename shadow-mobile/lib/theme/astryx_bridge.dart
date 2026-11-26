import 'package:astryx_ui/astryx_ui.dart';
// ⚠️ 要 `material.dart` 而不是 `widgets.dart` —— 桥读的是 `Theme.of(context)`
// （明暗的唯一真相源在 Material 的 ThemeData 上）。
import 'package:flutter/material.dart';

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
/// ## 它只做一件事：把明暗接到我们的真相源
///
/// 移动端明暗的唯一真相源是 `Theme.of(context).brightness`（由
/// `lib/providers/theme_provider.dart` 从 `app_config.json` 与系统偏好算出）。
/// astryx 自己有 `AstryxColorMode`（system/light/dark）⇒ ⇒ 桥把两者对齐
/// **一处对齐，两边都变** —— 与桌面端 B1 的 `AstryxThemeProvider` 同一句口径。
///
/// ## 用的是哪个 astryx 主题
///
/// `neutralTheme` —— 上游 8 个预置主题里的中性那一支（「restrained warm
/// grays」）⇒ ⇒ 与 Shadow 视觉语言的第一条硬规则（**基底无彩**）同构。
/// ⚠️ 不覆盖它的 token 值：移动端的数值真相源仍是仓根 `design-tokens.json`
/// （投影到 `lib/theme/app_tokens.g.dart`），astryx 只当**组件词汇表**。
/// 真要把 token 覆盖进去，是后续一步（`AstryxDefineThemeInput(extendsTheme: …)`）。
class ShadowAstryxScope extends StatelessWidget {
  const ShadowAstryxScope({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return AstryxThemeProvider(
      theme: neutralTheme,
      mode: isDark ? AstryxColorMode.dark : AstryxColorMode.light,
      child: child,
    );
  }
}
