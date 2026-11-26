import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/theme/glass_theme.dart';
import 'package:shadow_mobile/theme/theme_appearance.dart';

/// 主题里那套 **ColorScheme 角色**（2026-11-26）。
///
/// ⚠️ 这一组钉的不是「颜色好看」—— 是**「没填的角色不许兑成主色」**。
/// 本机 SDK 的兜底是 `outlineVariant ?? onSurface`、
/// `onSurfaceVariant ?? onSurface`、`surfaceContainerHighest ?? surface`：
/// 少填了就变成「全 App 描边近黑、次要文字与主文字同色、卡片与页面同色」
/// ⇒ ⇒ 观感是「线条又黑又硬」，而且**每一页都中**（真机走查逮到）。
void main() {
  const appearance = ThemeAppearance();

  for (final brightness in Brightness.values) {
    group('${brightness.name} 档', () {
      final theme = GlassTheme.build(appearance, brightness);
      final scheme = theme.colorScheme;

      test('描边不是主文字色（描边是一道线，不是字）', () {
        expect(scheme.outline, isNot(scheme.onSurface));
        expect(scheme.outlineVariant, isNot(scheme.onSurface));
        // 亮色底上描边要比正文**浅**（更亮）—— 否则一道线和一行字一样重。
        // ⚠️ 暗色底反过来（描边比正文亮才看得见），所以按亮度分支断言，
        // 不用 `skip:`（那会把整条用例标成跳过 ⇒ ⇒ 后面的断言不再跑）。
        if (brightness == Brightness.light) {
          expect(
            scheme.outlineVariant.computeLuminance(),
            greaterThan(scheme.onSurface.computeLuminance()),
            reason: '亮色底上描边应比正文更浅',
          );
        } else {
          expect(
            scheme.outlineVariant.computeLuminance(),
            greaterThan(0.0),
            reason: '暗色底上描边也得看得见（不能是纯黑）',
          );
        }
      });

      test('次要文字与主文字分开（层级不许塌）', () {
        expect(scheme.onSurfaceVariant, isNot(scheme.onSurface));
      });

      test('表面有台阶（卡片 ≠ 页面底色）', () {
        // ⚠️ 断言的是**抬起来的那两档**：`surfaceContainer` 等于页面底色
        // 本身是允许的（它就是「页面那一层」），但卡片与浮层不许。
        expect(scheme.surfaceContainerHighest, isNot(scheme.surface));
        expect(scheme.surfaceContainerHigh, isNot(scheme.surface));
        // 卡片主题色也必须与页面底色分开。
        expect(theme.cardTheme.color, isNot(scheme.surface));
      });

      test('错误容器是不透明的（半透明底色会跟着背后的东西走）', () {
        expect(scheme.errorContainer.a, 1.0);
      });

      test('错误色当字用时能读（不是浅红字写在白底上）', () {
        final container = scheme.errorContainer;
        final ink = scheme.onErrorContainer;
        final ratio = _contrast(ink, container);
        expect(
          ratio,
          greaterThanOrEqualTo(4.5),
          reason: '错误容器里的字要过 WCAG AA（当前 $ratio）',
        );
      });
    });
  }

  group('状态栏图标', () {
    test('亮色主题 ⇒ 深色图标（否则白图标画在白页面上，看不见）', () {
      final style = GlassTheme.statusBarStyleFor(Brightness.light);
      expect(style.statusBarIconBrightness, Brightness.dark);
      // iOS 认的是**背景**的亮度，与图标相反。
      expect(style.statusBarBrightness, Brightness.light);
    });

    test('暗色主题 ⇒ 浅色图标', () {
      final style = GlassTheme.statusBarStyleFor(Brightness.dark);
      expect(style.statusBarIconBrightness, Brightness.light);
      expect(style.statusBarBrightness, Brightness.dark);
      expect(style.statusBarColor, Colors.transparent);
    });

    test('AppBar 主题里也钉了同一句（有 AppBar 的页面同样受益）', () {
      final light = GlassTheme.build(appearance, Brightness.light);
      final style = light.appBarTheme.systemOverlayStyle;
      expect(style, isNotNull);
      expect(style!.statusBarIconBrightness, Brightness.dark);
    });
  });
}

/// 两色的对比度（WCAG 2.1 口径）。
double _contrast(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  final hi = la > lb ? la : lb;
  final lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}
