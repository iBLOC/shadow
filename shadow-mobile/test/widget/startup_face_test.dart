import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/theme/app_colors.dart';
import 'package:shadow_mobile/theme/app_tokens.g.dart';
import 'package:shadow_mobile/theme/glass_theme.dart';
import 'package:shadow_mobile/theme/theme_appearance.dart';
import 'package:shadow_mobile/widgets/brand/shadow_mark.dart';
import 'package:shadow_mobile/widgets/brain/startup_face.dart';

/// **启动画面的那张脸**（`StartupFace`）—— 与桌面端 `StartupScreen.tsx` 同一张脸。
///
/// 钉六族：
/// ❶ 四张脸各画各的 —— 在干活才动；起不来是**静止**的整圈读状态色；喊停过是静止的中性圈；
/// ❷ 蚀标钉在视口正中偏上 —— 状态区的行数怎么变它都不挪；矮窗不溢出；
/// ❸ 蚀标两笔的**颜色角色**（亮底／暗底换角色；「光」跟用户的主题色走）；
/// ❹ 减少动效 —— 一张都不演，且**不是一张空屏**；
/// ❺ 退场 —— 整层淡出、蚀标那一片放大一点，时长与桌面端同一个数；
/// ❻ **两端同源** —— 几何三条 path 逐字相等、Android 启动底图同位同尺寸同色、时长同一个数。
void main() {
  /// 手机竖屏（360×800 逻辑像素）；横屏 ⇒ 800×360。
  void viewport(WidgetTester tester, {bool landscape = false}) {
    tester.view.physicalSize =
        landscape ? const Size(2400, 1080) : const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
  }

  /// 画一张脸 —— 用**真主题**（GlassTheme）⇒ 判的是真颜色，不是 Material 的兜底。
  Widget faceApp(
    StartupTone tone, {
    required String title,
    String? detail,
    bool detailIsRaw = false,
    String? actionLabel,
    VoidCallback? onAction,
    bool animate = true,
    bool dark = true,
    ThemeAppearance appearance = const ThemeAppearance(),
    Animation<double>? exit,
  }) {
    return MaterialApp(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en'), Locale('zh')],
      locale: const Locale('en'),
      theme: GlassTheme.build(appearance, Brightness.light),
      darkTheme: GlassTheme.build(appearance, Brightness.dark),
      themeMode: dark ? ThemeMode.dark : ThemeMode.light,
      home: Scaffold(
        body: StartupFace(
          tone: tone,
          title: title,
          detail: detail,
          detailIsRaw: detailIsRaw,
          actionLabel: actionLabel,
          onAction: onAction,
          animate: animate,
          exit: exit,
        ),
      ),
    );
  }

  double haloOpacity(WidgetTester tester) => tester
      .widget<FadeTransition>(find.byKey(kStartupHaloOpacityKey))
      .opacity
      .value;
  double haloScale(WidgetTester tester) => tester
      .widget<ScaleTransition>(find.byKey(kStartupHaloScaleKey))
      .scale
      .value;
  double orbitProgress(WidgetTester tester) =>
      tester.widget<StartupOrbit>(find.byType(StartupOrbit)).progress;

  /// 脸里、包着字标的那层淡入 —— 有没有（正控／负控都用它）。
  Finder lockupFadeInsideFace() => find.descendant(
        of: find.byType(StartupFace),
        matching: find.ancestor(
          of: find.byKey(kStartupLockupKey),
          matching: find.byType(FadeTransition),
        ),
      );

  group('❶ 四张脸各画各的', () {
    testWidgets('在干活：彗星在动、光晕在呼吸；状态句与提示在场、不画按钮', (
      tester,
    ) async {
      viewport(tester);
      await tester.pumpWidget(
        faceApp(
          StartupTone.working,
          title: 'Starting the brain...',
          detail: 'hint line',
        ),
      );
      await tester.pump();

      expect(tester.widget<StartupOrbit>(find.byType(StartupOrbit)).stillRing, isNull);
      expect(find.text('Starting the brain...'), findsOneWidget);
      expect(find.text('hint line'), findsOneWidget);
      expect(find.byType(FilledButton), findsNothing);
      expect(find.byType(ShadowMark), findsOneWidget);
      // 正控：入场在演 ⇒ ⇒ 字标**是**被淡入包住的（下一族那条负控「找得到」的那一边）。
      expect(lockupFadeInsideFace(), findsOneWidget);

      final orbitBefore = orbitProgress(tester);
      final scaleBefore = haloScale(tester);
      await tester.pump(const Duration(milliseconds: 650));
      expect(orbitProgress(tester), isNot(orbitBefore));
      expect(haloScale(tester), isNot(scaleBefore));
    });

    testWidgets('起不来：整圈**静止**读状态色（不转圈、不呼吸、光压暗）；原话用等宽字读错误色；「重试」在场', (
      tester,
    ) async {
      viewport(tester);
      await tester.pumpWidget(
        faceApp(
          StartupTone.broken,
          title: "The brain didn't start",
          detail: 'native boot failed: ENOMEM',
          detailIsRaw: true,
          actionLabel: 'Retry',
          onAction: () {},
        ),
      );
      await tester.pump(const Duration(milliseconds: 1200));

      final scheme = Theme.of(tester.element(find.byType(StartupFace))).colorScheme;
      final orbit = tester.widget<StartupOrbit>(find.byType(StartupOrbit));
      expect(orbit.stillRing, AppTokens.statusError.withValues(alpha: 0.6));
      expect(orbitProgress(tester), 0);

      final scaleBefore = haloScale(tester);
      await tester.pump(const Duration(milliseconds: 700));
      expect(orbitProgress(tester), orbit.progress);
      expect(haloScale(tester), scaleBefore);
      expect(haloScale(tester), 1);
      expect(haloOpacity(tester), 0.45);

      // ⚠️ **原话原样** —— 等宽 ＋ 错误色（不是一句自己编的提示语）。
      final detail = tester.widget<Text>(find.text('native boot failed: ENOMEM'));
      expect(detail.style?.fontFamily, 'monospace');
      expect(detail.style?.color, scheme.onErrorContainer);
      expect(find.widgetWithText(FilledButton, 'Retry'), findsOneWidget);
    });

    testWidgets('喊停过：整圈静止、**中性色**（用户自己喊的停，不拿红色吓人）；「启动大脑」在场', (
      tester,
    ) async {
      viewport(tester);
      await tester.pumpWidget(
        faceApp(
          StartupTone.halted,
          title: 'The brain is stopped',
          detail: 'you stopped it',
          actionLabel: 'Start brain',
          onAction: () {},
        ),
      );
      await tester.pump(const Duration(milliseconds: 1200));

      final scheme = Theme.of(tester.element(find.byType(StartupFace))).colorScheme;
      expect(
        tester.widget<StartupOrbit>(find.byType(StartupOrbit)).stillRing,
        scheme.outline,
      );
      expect(find.byIcon(Icons.power_settings_new), findsOneWidget);
      expect(find.byIcon(Icons.error_outline), findsNothing);
      expect(find.widgetWithText(FilledButton, 'Start brain'), findsOneWidget);
    });
  });

  group('❷ 蚀标钉在视口正中偏上', () {
    testWidgets('状态区的行数怎么变，蚀标不挪 —— 360×800 上钉在 (180, 344)、80dp 见方', (
      tester,
    ) async {
      viewport(tester);
      await tester.pumpWidget(faceApp(StartupTone.working, title: 'starting'));
      await tester.pump();
      final before = tester.getRect(find.byType(ShadowMark));

      // 换成「起不来」＋ 一长串原话 ＋ 按钮 ⇒ ⇒ 行数全变。
      await tester.pumpWidget(
        faceApp(
          StartupTone.broken,
          title: 'failed',
          detail: 'native boot failed: ' * 12,
          detailIsRaw: true,
          actionLabel: 'Retry',
        ),
      );
      await tester.pump();
      final after = tester.getRect(find.byType(ShadowMark));

      expect(after, before);
      // 视口正中 (180, 400) 再上提 56。
      expect(before.center, const Offset(180, 344));
      expect(before.size, const Size(kStartupMarkSize, kStartupMarkSize));
    });

    testWidgets('横屏矮窗：整组居中可滚、不溢出（按钮点得到）', (tester) async {
      viewport(tester, landscape: true);
      var tapped = 0;
      await tester.pumpWidget(
        faceApp(
          StartupTone.broken,
          title: 'failed',
          detail: 'native boot failed: ' * 12,
          detailIsRaw: true,
          actionLabel: 'Retry',
          onAction: () => tapped++,
        ),
      );
      await tester.pump(const Duration(milliseconds: 1200));

      expect(tester.takeException(), isNull);
      expect(find.byType(ShadowMark), findsOneWidget);
      expect(find.byType(SingleChildScrollView), findsOneWidget);

      await tester.ensureVisible(find.text('Retry'));
      await tester.tap(find.text('Retry'));
      await tester.pump();
      expect(tapped, 1);
    });
  });

  group('❸ 蚀标两笔的颜色角色', () {
    testWidgets('暗底：月盘吃主题色、月牙退成墨色', (tester) async {
      viewport(tester);
      await tester.pumpWidget(faceApp(StartupTone.working, title: 't', dark: true));
      await tester.pump();

      final mark = tester.widget<ShadowMark>(find.byType(ShadowMark));
      expect(mark.moon, AppColors.primary);
      expect(mark.crescent, AppTokens.textLightSecondary);
    });

    testWidgets('亮底：月盘是墨色、月牙吃主题色', (tester) async {
      viewport(tester);
      await tester.pumpWidget(faceApp(StartupTone.working, title: 't', dark: false));
      await tester.pump();

      final mark = tester.widget<ShadowMark>(find.byType(ShadowMark));
      expect(mark.moon, AppTokens.textLightPrimary);
      expect(mark.crescent, AppColors.primary);
    });

    testWidgets('「光」跟用户的主题色走（靛蓝种子）', (tester) async {
      viewport(tester);
      const indigo = Color(0xFF6366F1);
      await tester.pumpWidget(
        faceApp(
          StartupTone.working,
          title: 't',
          dark: false,
          appearance: const ThemeAppearance(accentSeed: indigo),
        ),
      );
      await tester.pump();

      expect(tester.widget<ShadowMark>(find.byType(ShadowMark)).crescent, indigo);
    });
  });

  group('❹ 减少动效', () {
    testWidgets('一张都不演 —— 但**不是一张空屏**：入场一步到位、彗星不转、光晕不呼吸', (
      tester,
    ) async {
      viewport(tester);
      await tester.pumpWidget(
        faceApp(
          StartupTone.working,
          title: 'starting',
          detail: 'hint',
          animate: false,
        ),
      );
      await tester.pump();

      // ⚠️ **首帧就看得见** —— 三层一起量，缺一层都是「停在不透明的半截」：
      //   ① 脸里每一层淡入都已经到位（轨道、光晕）；
      //   ② 文字那些行**根本没被淡入包住**（减少动效 ⇒ 原样返回）；
      //   ③ 字标本体在树上。
      // ⚠️ 只量「某一层 ＝ 1」不够 —— 路由层自己就有一层恒为 1 的淡入，
      //    `find.ancestor` 会读到它 ⇒ ⇒ 变异「入场停在 0」照样绿（实测）。
      final fades = tester.widgetList<FadeTransition>(
        find.descendant(
          of: find.byType(StartupFace),
          matching: find.byType(FadeTransition),
        ),
      ).toList();
      expect(fades, isNotEmpty);
      for (final fade in fades) {
        expect(fade.opacity.value, 1, reason: '减少动效 ⇒ 没有一层停在半透明');
      }
      expect(
        lockupFadeInsideFace(),
        findsNothing,
        reason: '减少动效 ⇒ 文字那些行不许被淡入包住',
      );
      expect(find.byKey(kStartupLockupKey), findsOneWidget);

      final orbitBefore = orbitProgress(tester);
      final scaleBefore = haloScale(tester);
      await tester.pump(const Duration(milliseconds: 900));
      expect(orbitProgress(tester), orbitBefore);
      expect(haloScale(tester), scaleBefore);
      expect(haloScale(tester), 1);
    });
  });

  group('❺ 退场', () {
    testWidgets('整层淡出、蚀标那一片放大 6% 不挪位 —— 320ms 走完', (tester) async {
      viewport(tester);
      final exit = AnimationController(
        vsync: _Vsync(),
        duration: kStartupExitDuration,
      );
      addTearDown(exit.dispose);
      await tester.pumpWidget(
        faceApp(StartupTone.working, title: 'starting', exit: exit),
      );
      await tester.pump();
      exit.forward();
      await tester.pump();

      final fade = find.byKey(kStartupExitFadeKey);
      expect(tester.widget<FadeTransition>(fade).opacity.value, 1);
      final before = tester.getRect(find.byType(ShadowMark));

      // ⚠️ 要推**过**那 320ms —— 动画在「严格大于时长」的那一拍才停
      // （正好等于的那一拍值已经到位、但钟还在走）。
      await tester.pump(kStartupExitDuration + const Duration(milliseconds: 1));
      await tester.pump();
      expect(tester.widget<FadeTransition>(fade).opacity.value, 0);
      final after = tester.getRect(find.byType(ShadowMark));
      expect(after.width, moreOrLessEquals(before.width * 1.06));
      expect(after.height, moreOrLessEquals(before.height * 1.06));
      expect(after.center, before.center);
    });
  });

  group('❻ 两端同源', () {
    String read(String path) => File(path).readAsStringSync();

    test('SVG 弧线换算与浏览器画的是同一段：月盘是整圆、月牙是**右侧**那一道', () {
      final moon = flutterPathFromSvg(kShadowMarkMoonPath);
      final crescent = flutterPathFromSvg(kShadowMarkCrescentPath);

      final moonBounds = moon.getBounds();
      expect(moonBounds.left, moreOrLessEquals(83));
      expect(moonBounds.top, moreOrLessEquals(106));
      expect(moonBounds.right, moreOrLessEquals(383));
      expect(moonBounds.bottom, moreOrLessEquals(406));

      // 月牙：⚠️ 不能拿 `getBounds()` 当紧界 —— 对超过半圈的弧它给的是
      // **控制点围出来的松界**（实测上沿 84.8，而真实轮廓到 106）⇒ ⇒ 沿轮廓
      // 取样求极值。
      final crescentExtents = contourExtents(crescent);
      final sunCenterX = 256 + math.sqrt(150 * 150 - 148.23 * 148.23);
      expect(crescentExtents.left, moreOrLessEquals(256, epsilon: 0.05));
      expect(crescentExtents.top, moreOrLessEquals(106, epsilon: 0.05));
      expect(crescentExtents.right, moreOrLessEquals(sunCenterX + 150, epsilon: 0.05));
      expect(crescentExtents.bottom, moreOrLessEquals(406, epsilon: 0.05));

      // 周长：月盘是整圆；月牙两段弧加起来**正好也是一圈**（197.6° ＋ 162.4°）。
      final circumference = 2 * math.pi * 150;
      expect(moon.computeMetrics().first.length, closeTo(circumference, 1));
      expect(crescent.computeMetrics().first.length, closeTo(circumference, 1));

      // 落点：月牙里的一点 ／ 月盘的地盘 ／ 顶上那一点超出两个端点连线的部分。
      expect(crescent.contains(const Offset(400, 256)), isTrue);
      expect(crescent.contains(const Offset(300, 256)), isFalse);
      expect(moon.contains(const Offset(300, 256)), isTrue);
      expect(crescent.contains(const Offset(278.97, 107)), isTrue);
      expect(crescent.contains(const Offset(278.97, 105)), isFalse);
      expect(crescent.contains(const Offset(425, 256)), isTrue);
      expect(crescent.contains(const Offset(431, 256)), isFalse);
    });

    test('几何三条 path 逐字同字：移动端常量 ＝ 桌面端 ShadowMark.tsx ＝ Android 启动底图', () {
      final desktop = read('../shadow-desktop/src/components/brand/ShadowMark.tsx');
      final android = read('android/app/src/main/res/drawable/shadow_launch_mark.xml');

      final desktopPaths = RegExp(r'd="([^"]+)"')
          .allMatches(desktop)
          .map((m) => m.group(1))
          .toList();
      final androidPaths = RegExp(r'android:pathData="([^"]+)"')
          .allMatches(android)
          .map((m) => m.group(1))
          .toList();

      expect(desktopPaths, [kShadowMarkMoonPath, kShadowMarkCrescentPath]);
      expect(androidPaths, desktopPaths);
    });

    test('Android 启动底图的蚀标：与 Flutter 那张**同尺寸、同上提量**；两份镜像逐字相等', () {
      final effective = read('android/app/src/main/res/drawable-v21/launch_background.xml');
      final mirror = read('android/app/src/main/res/drawable/launch_background.xml');
      final mark = read('android/app/src/main/res/drawable/shadow_launch_mark.xml');

      // 去注释之后比 —— 两份只许注释不同。
      String body(String xml) => xml.replaceAll(RegExp(r'<!--[\s\S]*?-->'), '').trim();
      expect(body(mirror), body(effective));

      final bottom = double.parse(
        RegExp(r'android:bottom="(\d+)dp"').firstMatch(effective)!.group(1)!,
      );
      expect(bottom, kStartupStageLift * 2);

      expect(RegExp(r'android:width="(\d+)dp"').firstMatch(mark)!.group(1), '${kStartupMarkSize.toInt()}');
      expect(RegExp(r'android:height="(\d+)dp"').firstMatch(mark)!.group(1), '${kStartupMarkSize.toInt()}');
      // 底图引用的必须就是那枚蚀标（不是一张别的位图）。
      expect(effective, contains('@drawable/shadow_launch_mark'));
    });

    test('Android 启动底图的三个色与 Flutter 用的令牌逐字相等（昼／夜各一份）', () {
      final day = read('android/app/src/main/res/values/colors.xml');
      final night = read('android/app/src/main/res/values-night/colors.xml');

      String colorOf(String xml, String name) =>
          RegExp('name="$name">(#[0-9A-F]{6})<').firstMatch(xml)!.group(1)!;
      String hex(Color c) {
        String channel(double v) =>
            (v * 255).round().toRadixString(16).toUpperCase().padLeft(2, '0');
        return '#${channel(c.r)}${channel(c.g)}${channel(c.b)}';
      }

      expect(colorOf(day, 'shadow_launch_background'), hex(AppTokens.surfaceLightBase));
      expect(colorOf(day, 'shadow_launch_moon'), hex(AppTokens.textLightPrimary));
      expect(colorOf(day, 'shadow_launch_crescent'), hex(AppTokens.accentSeed));
      expect(colorOf(night, 'shadow_launch_background'), hex(AppTokens.surfaceDarkBase));
      expect(colorOf(night, 'shadow_launch_moon'), hex(AppTokens.accentSeed));
      expect(colorOf(night, 'shadow_launch_crescent'), hex(AppTokens.textLightSecondary));
    });

    test('时长两端同一个数：退场 320ms、彗星 2.6s 一圈、呼吸 5.2s 一轮', () {
      final tsx = read('../shadow-desktop/src/components/StartupScreen.tsx');
      final css = read('../shadow-desktop/src/styles/startup.css');

      expect(
        RegExp(r'export const STARTUP_EXIT_MS = (\d+);').firstMatch(tsx)!.group(1),
        '${kStartupExitDuration.inMilliseconds}',
      );
      expect(
        RegExp(r'--startup-orbit-period:\s*([\d.]+)s').firstMatch(css)!.group(1),
        '${kStartupOrbitPeriod.inMilliseconds / 1000}',
      );
      expect(
        RegExp(r'--startup-breathe-period:\s*([\d.]+)s').firstMatch(css)!.group(1),
        '${kStartupBreathePeriod.inMilliseconds / 1000}',
      );
    });
  });
}

/// 退场那条动画要一个 vsync —— 判据里给一个最朴素的。
class _Vsync implements TickerProvider {
  @override
  Ticker createTicker(TickerCallback onTick) => Ticker(onTick);
}

/// 沿轮廓取样求极值 —— 紧界要这么量（`getBounds()` 对大弧是松界）。
({double left, double top, double right, double bottom}) contourExtents(
  Path path,
) {
  final metric = path.computeMetrics().first;
  var left = double.infinity;
  var top = double.infinity;
  var right = double.negativeInfinity;
  var bottom = double.negativeInfinity;
  const samples = 2000;
  for (var i = 0; i <= samples; i++) {
    final pos = metric.getTangentForOffset(metric.length * i / samples)?.position;
    if (pos == null) continue;
    left = math.min(left, pos.dx);
    top = math.min(top, pos.dy);
    right = math.max(right, pos.dx);
    bottom = math.max(bottom, pos.dy);
  }
  return (left: left, top: top, right: right, bottom: bottom);
}
