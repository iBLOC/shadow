import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import '../theme/app_colors.dart';
import 'glass_button.dart';

/// 「空」这一格 —— **底层换成 astryx**（2026-11-27，B3 移动端第一格）。
///
/// ## 为什么是「保 API 的 wrapper」
///
/// 全仓 8+ 处 `EmptyState(...)` 调用，签名是产品 API
/// （`icon: IconData`／`buttonLabel`／`useShadowGlow`）。
/// astryx 的 `AstryxEmptyState` 是 `{ title, description, icon: Widget,
/// actions: List of Widget }` ⇒ ⇒ **保住我们的 API、内部委托给 astryx**
/// ⇒ ⇒ 调用点零改动，而**布局与排版从此由 astryx 决定**
/// （与桌面端 `components/ui/empty-state.tsx` 同一句口径、同一个模式）。
///
/// ## 映射表
///
/// | 我们 | astryx |
/// |---|---|
/// | `title`／`description` | `title`／`description` |
/// | `icon: IconData` | `icon: Widget`（我们的发光圆圈包着 `Icon`） |
/// | `buttonLabel`＋`onButtonPressed` | `actions: [GlassButton(...)]` |
/// | `useShadowGlow` | 留在我们这层 —— 焦散辉光是**我们的**视觉语言，astryx 没有等价物 |
class EmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? description;
  final String? buttonLabel;
  final VoidCallback? onButtonPressed;
  final bool useShadowGlow; // Shadow 品牌发光效果

  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.description,
    this.buttonLabel,
    this.onButtonPressed,
    this.useShadowGlow = true,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textColor = isDark
        ? AppColors.darkTextSecondary
        : AppColors.lightTextSecondary;
    final iconGlowColor = isDark
        ? AppColors.primaryGlow
        : AppColors.lightBorderGlow;

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: AstryxEmptyState(
          title: title,
          description: description,
          maxWidth: double.infinity,
          // ⚠️ 焦散辉光留在我们这一层（视觉语言硬规则④：发光是信号）；
          // astryx 只接管「空态」的排版与布局。
          icon: Container(
            padding: const EdgeInsets.all(24),
            decoration: useShadowGlow
                ? BoxDecoration(
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: iconGlowColor,
                        blurRadius: 30,
                        spreadRadius: 5,
                      ),
                    ],
                  )
                : null,
            child: Icon(
              icon,
              size: 64,
              color: textColor.withValues(alpha: 0.6),
            ),
          ),
          actions: [
            if (buttonLabel != null && onButtonPressed != null)
              GlassButton(
                label: buttonLabel!,
                icon: Icons.add,
                onPressed: onButtonPressed,
              ),
          ],
        ),
      ),
    );
  }
}
