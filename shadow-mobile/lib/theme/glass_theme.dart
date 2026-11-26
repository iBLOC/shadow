import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_colors.dart';
import 'app_tokens.g.dart';
import 'theme_appearance.dart';

/// 主题构建 —— **数值**来自 token，**用户偏好**来自 [ThemeAppearance]。
///
/// 与桌面端 `src/styles/tokens.css` 是同一套数值（都出自仓根
/// `design-tokens.json`），语义也一一对应：
///
/// | 语义     | 桌面端                    | 移动端                    |
/// |----------|---------------------------|---------------------------|
/// | 半影层   | `.glass`                  | `GlassCard`               |
/// | 玻璃底色 | `--glass-surface`         | `surfaceDark/LightGlass`  |
/// | 玻璃边框 | `--glass-border`          | `borderDark/LightDefault` |
/// | 主题色   | `--shadow-accent`         | `accentSeed`              |
/// | 反色主色 | `--primary`               | `ColorScheme.primary`     |
class GlassTheme {
  const GlassTheme._();

  /// 按当前外观偏好构建指定亮度的 [ThemeData]。
  static ThemeData build(
    ThemeAppearance appearance,
    Brightness brightness,
  ) {
    final isDark = brightness == Brightness.dark;

    // 让全局状态跟着当前外观走（AppColors 的主题色、GlassCard 的玻璃强度）。
    ThemeAppearance.current = appearance;

    // 主题色的两端色调由同一套算法派生（与桌面端 accent.g.ts 一致）。
    final tones = deriveAccentTones(appearance.accentSeed);

    // 让全局色板跟着用户的主题色走 —— AppColors.primary 等 63 处引用的
    // 来源。放在这里而不是各个 setter 里，保证「看到的颜色」永远等于
    // 「当前主题色」。
    AppColors.applyAccent(appearance.accentSeed);

    final seed = appearance.accentSeed;
    final primary = isDark ? tones.darkTone : tones.lightTone;
    final onPrimary = isDark ? tones.darkToneFg : tones.lightToneFg;

    // ⚠️ `surface` 是**页面底**（不是卡片）：暗色用最深的那个基色、
    // 亮色用近白 ⇒ ⇒ 卡片与容器才有「往上浮」的余地。以前暗色取的是
    // `raised` ⇒ ⇒ 与 `surfaceContainer` 撞成同一个值 ⇒ ⇒ 卡片与页面
    // 一样黑、只剩一圈描边（判据逮到的那一条）。
    final surface = appearance.surfaceOverride ??
        (isDark ? AppTokens.surfaceDarkBase : AppTokens.surfaceLightRaised);
    final glassSurface = _scaleAlpha(
      isDark ? AppTokens.surfaceDarkGlass : AppTokens.surfaceLightGlass,
      appearance.glassIntensity,
    );
    final border =
        isDark ? AppTokens.borderDarkDefault : AppTokens.borderLightDefault;
    final textPrimary =
        isDark ? AppTokens.textDarkPrimary : AppTokens.textLightPrimary;
    final textSecondary =
        isDark ? AppTokens.textDarkSecondary : AppTokens.textLightSecondary;
    final textMuted =
        isDark ? AppTokens.textDarkMuted : AppTokens.textLightMuted;
    final radiusLg = AppTokens.radiusLg;
    final radiusSm = AppTokens.radiusSm;

    // 表面的「台阶」与描边 —— 全部落在**已有的令牌**上（zinc 那一栏），
    // 不另造色值。暗色从沉到浮、亮色从白到灰白，各五档。
    final containerLowest = isDark
        ? AppTokens.surfaceDarkSunken
        : AppTokens.surfaceLightBase;
    final containerLow = isDark
        ? AppTokens.surfaceDarkBase
        : AppTokens.surfaceLightRaised;
    final container = isDark
        ? AppTokens.surfaceDarkRaised
        : AppTokens.surfaceLightOverlay;
    final containerHigh = isDark
        ? AppTokens.surfaceDarkOverlay
        : Color.lerp(AppTokens.surfaceLightOverlay, border, 0.5)!;
    // 最高的那档台阶：亮色落在 zinc-200（描边默认色那一档），暗色是浮层
    // 再抬一档白（暗色模式没有「比浮层更浅」的令牌）。
    final containerHighest = isDark
        ? Color.lerp(AppTokens.surfaceDarkOverlay, Colors.white, 0.06)!
        : border;
    final outline =
        isDark ? AppTokens.textDarkMuted : AppTokens.textLightMuted;
    // 错误色当**字**用时压进墨色 —— 状态红是给深底看的，浅底上要能读。
    final errorInk = isDark
        ? AppTokens.statusErrorLight
        : Color.lerp(AppTokens.statusError, textPrimary, 0.6)!;
    // ⚠️ 错误容器**必须是不透明的**：`statusErrorSoft` 是 12% 的淡红 ⇒ ⇒
    // 直接当底色用时，它压在什么上就是什么（深色页面上算出来的对比度
    // 只有 1.4，判据当场红）。⇒ ⇒ 先把它**压到页面底色上**再当底色。
    final errorContainer = Color.alphaBlend(AppTokens.statusErrorSoft, surface);
    // 「卡片」—— 比**页面底色**亮/浮一档的那一层（与桌面端 `--card` 同义：
    // 桌面端是 98% 白 / 7% 灰；移动端的页面是渐变底 ⇒ ⇒ 亮色取纯白、
    // 暗色取浮层，卡片才浮得出来）。
    final cardSurface = appearance.surfaceOverride ??
        (isDark ? AppTokens.surfaceDarkOverlay : AppTokens.surfaceLightBase);

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: ColorScheme(
        brightness: brightness,
        primary: primary,
        onPrimary: onPrimary,
        primaryContainer: primary.withValues(alpha: 0.12),
        onPrimaryContainer: primary,
        secondary: seed,
        onSecondary: tones.fg,
        secondaryContainer: seed.withValues(alpha: 0.12),
        onSecondaryContainer: textPrimary,
        // ⚠️ **没填的角色不是「保持默认」，是塌成主色**（2026-11-26 真机走查）：
        // 本机 SDK 的兜底是 `outlineVariant ?? onSurface`、
        // `onSurfaceVariant ?? onSurface`、`surfaceContainerHighest ?? surface`
        // ⇒ ⇒ 全 App 的描边是近黑、所有「次要文字」是主文字色、卡片与页面
        // 没有区分 ⇒ ⇒ 观感上「线条又黑又硬」的根在这里，不在哪一页。
        surface: surface,
        onSurface: textPrimary,
        onSurfaceVariant: textSecondary,
        surfaceContainerLowest: containerLowest,
        surfaceContainerLow: containerLow,
        surfaceContainer: container,
        surfaceContainerHigh: containerHigh,
        surfaceContainerHighest: containerHighest,
        outline: outline,
        outlineVariant: border,
        inverseSurface: textPrimary,
        onInverseSurface: isDark
            ? AppTokens.textDarkInverse
            : AppTokens.textLightInverse,
        error: AppTokens.statusError,
        onError: bestForeground(AppTokens.statusError),
        errorContainer: errorContainer,
        onErrorContainer: errorInk,
        // 抬升不再往表面里掺主题色 —— 影子的层与层靠**明度**分，不靠染色。
        surfaceTint: Colors.transparent,
      ),
      scaffoldBackgroundColor: Colors.transparent,
      dividerColor: border,
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        centerTitle: true,
        // ⚠️ 状态栏图标的黑白**按主题亮度明说**，不交给 AppBar 去估 ——
        // 背景是透明色，而「估亮度」把透明算成深色 ⇒ ⇒ 亮色页面上是白图标
        // ⇒ ⇒ 时间／电量整条看不见（2026-11-26 真机走查：四格底栏全中）。
        systemOverlayStyle: statusBarStyleFor(brightness),
        titleTextStyle: TextStyle(
          color: textPrimary,
          fontSize: AppTokens.fontSizeLg,
          fontWeight: FontWeight.w500,
        ),
        iconTheme: IconThemeData(color: textPrimary),
      ),
      cardTheme: CardThemeData(
        color: cardSurface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(radiusLg),
          side: BorderSide(color: border),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(radiusLg),
          side: BorderSide(color: border),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(
            top: Radius.circular(AppTokens.radiusXl),
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: glassSurface,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusSm),
          borderSide: BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusSm),
          borderSide: BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusSm),
          borderSide: BorderSide(color: primary, width: 2),
        ),
        hintStyle: TextStyle(color: textSecondary),
        labelStyle: TextStyle(color: textMuted),
      ),
      textTheme: TextTheme(
        displayLarge: TextStyle(
          color: textPrimary,
          fontSize: AppTokens.fontSizeX2xl,
          fontWeight: FontWeight.bold,
        ),
        headlineMedium: TextStyle(
          color: textPrimary,
          fontSize: AppTokens.fontSizeXl,
          fontWeight: FontWeight.w600,
        ),
        titleLarge: TextStyle(
          color: textPrimary,
          fontSize: AppTokens.fontSizeLg,
          fontWeight: FontWeight.w500,
        ),
        bodyLarge: TextStyle(color: textPrimary, fontSize: AppTokens.fontSizeBase),
        bodyMedium: TextStyle(color: textPrimary, fontSize: AppTokens.fontSizeSm),
        bodySmall: TextStyle(color: textSecondary, fontSize: AppTokens.fontSizeXs),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: glassSurface,
        indicatorColor: seed.withValues(alpha: 0.16),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return TextStyle(
              color: primary,
              fontSize: AppTokens.fontSizeXs,
              fontWeight: FontWeight.w600,
            );
          }
          return TextStyle(
            color: textSecondary,
            fontSize: AppTokens.fontSizeXs,
          );
        }),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: primary,
        foregroundColor: onPrimary,
      ),
    );
  }

  /// 状态栏图标的黑白 —— **只看主题亮度**。
  ///
  /// 给两处用：`appBarTheme.systemOverlayStyle`（有 AppBar 的页面）与
  /// App 根部的 `AnnotatedRegion`（**没有 AppBar 的页面** —— 对话页、记忆
  /// 中心、能力页都是自绘的标题行，没有 AppBar 替它们说这句话）。
  static SystemUiOverlayStyle statusBarStyleFor(Brightness brightness) {
    final darkIcons = brightness == Brightness.light;
    return SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      // Android 认 `statusBarIconBrightness`（**图标**的明暗）；iOS 认
      // `statusBarBrightness`（**背景**的明暗）⇒ 两个都要给，而且相反。
      statusBarIconBrightness: darkIcons ? Brightness.dark : Brightness.light,
      statusBarBrightness: darkIcons ? Brightness.light : Brightness.dark,
    );
  }

  /// 按玻璃强度缩放一个带 alpha 的颜色的 alpha 通道。
  ///
  /// 强度 0 → 完全不透明实心（等于关掉玻璃）；1 → token 原值。
  static Color _scaleAlpha(Color color, double intensity) {
    final k = intensity.clamp(0.0, 1.0);
    if (k >= 1.0) return color;
    // 玻璃底色本身是半透明白；关掉玻璃时应该落回实心表面色而不是全透明。
    if (color.a < 1.0) {
      return Color.from(
        alpha: color.a * k + (1 - k),
        red: color.r,
        green: color.g,
        blue: color.b,
      );
    }
    return color;
  }
}
