import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/theme/app_tokens.g.dart';
import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/theme/astryx_scheme.dart';

/// 移动端 astryx 接入判据（2026-11-27 ＋ 2026-11-29 投影那一格）
///
/// ## 这一族钉的是什么
///
/// 「装了依赖」与「真能用」是两格 —— 本机 `flutter pub add astryx_ui` 直接挂在
/// pub.dev 的 TLS 上，所以这一批走的是 **vendor + path 依赖**。那种接法最容易
/// 的两种静默坏掉：
/// ❶ 依赖解析过了，但**包的 export 面跟预期不一样**（import 得到类型、
///    却根本不是那个类）⇒ ⇒ 编译期就红，不是判据能管；
/// ❷ 组件**渲染不出来**（缺 localization / 缺 icon registry / 缺 theme scope）
///    ⇒ ⇒ 运行期抛异常；判据不跑一次就永远不知道。
///
/// 所以这一族**真的渲染一个 astryx 组件**，并断言它出现在树里。
///
/// ## 2026-11-29 新增：主题色投影（「两套真相源」的守卫）
///
/// 若 scope 仍递上游 `neutralTheme`，astryx 组件渲染**上游灰**，而同一页面
/// shad 组件渲染**用户选的主题色** ⇒ ⇒ 分裂。判据钉三格：
/// · accent 槽位 = seed 经 `deriveAccentTones` 派生的档位（明暗两向）；
/// · 页面底 = design-tokens.json 的值，**不是**上游的 #111112（负控对比）；
/// · 状态色与 shad 同源（error = statusError）。
void main() {
  // 真 App 默认 seed（AppTokens.accentSeed），判据里换成一枚可辨认的紫
  // ⇒ ⇒ 「上游灰」与「我们的紫」不可能混淆。
  const seed = Color(0xFF6366F1);

  // 用 Builder 读作用域里的真主题 —— 不猜、不重新推导；
  // 读数来自「真正发出去的那份主题」。
  Future<Color> pumpScope(
    WidgetTester tester,
    {
      required Brightness brightness,
      required AstryxColorToken token,
    }
  ) async {
    late Color value;
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(brightness: brightness),
        home: ShadowAstryxScope(
          accentSeed: seed,
          child: Builder(
            builder: (context) {
              value = AstryxTheme.of(context).color(token);
              return const SizedBox();
            },
          ),
        ),
      ),
    );
    await tester.pump();
    return value;
  }

  bool near(Color a, Color b) =>
      (a.r - b.r).abs() < 0.01 &&
      (a.g - b.g).abs() < 0.01 &&
      (a.b - b.b).abs() < 0.01 &&
      (a.a - b.a).abs() < 0.01;

  group('astryx 桥（移动端）', () {
    testWidgets('桥能在 MaterialApp 里装起 astryx 的作用域，且组件真渲染出来', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: Brightness.dark),
          home: const ShadowAstryxScope(
            accentSeed: AppTokens.accentSeed,
            child: Scaffold(body: Center(child: AstryxSpinner())),
          ),
        ),
      );
      await tester.pump();

      // 组件真的在树里（不是「import 成功」就算数）
      expect(find.byType(AstryxSpinner), findsOneWidget);
      // 桥真的装了作用域（否则 astryx 组件在渲染时就会抛）
      expect(find.byType(AstryxThemeProvider), findsOneWidget);
    });

    // ⚠️ 明暗这两格**必须分成两条独立用例** —— 第一版写在同一个
    // testWidgets 里、用两次 `pumpWidget` 换 brightness，结果第二次仍读到
    // 第一次的 `mode`（树替换的更新时序）⇒ ⇒ 红因是**判据自己的写法**，
    // 不是桥坏了。拆开 ⇒ 每次都是全新树 ⇒ 读数是干净的。
    testWidgets('明暗跟随：MaterialApp 暗 ⇒ astryx 暗', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: const ShadowAstryxScope(
            accentSeed: AppTokens.accentSeed,
            child: SizedBox(),
          ),
        ),
      );
      await tester.pump();
      final p = tester.widget<AstryxThemeProvider>(find.byType(AstryxThemeProvider));
      expect(p.mode, AstryxColorMode.dark);
    });

    testWidgets('明暗跟随：MaterialApp 亮 ⇒ astryx 亮（一个真相源）', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light(),
          home: const ShadowAstryxScope(
            accentSeed: AppTokens.accentSeed,
            child: SizedBox(),
          ),
        ),
      );
      await tester.pump();
      final p = tester.widget<AstryxThemeProvider>(find.byType(AstryxThemeProvider));
      expect(p.mode, AstryxColorMode.light);
    });
  });

  group('主题色投影（同一个 seed，两套词汇表，同一个数值）', () {
    testWidgets('暗态：accent 槽位 = seed 派生的暗档，不是上游的灰', (tester) async {
      final accent = await pumpScope(
        tester,
        brightness: Brightness.dark,
        token: AstryxColorToken.accent,
      );
      expect(near(accent, deriveAccentTones(seed).darkTone), true,
          reason: '用户主题色必须进 astryx 的 accent 槽位（上游 neutral 是 #1b1b1b 灰）');
    });

    testWidgets('亮态：accent 槽位 = seed 派生的亮档', (tester) async {
      final accent = await pumpScope(
        tester,
        brightness: Brightness.light,
        token: AstryxColorToken.accent,
      );
      expect(near(accent, deriveAccentTones(seed).lightTone), true);
    });

    testWidgets('负控：投影后的页面底 ≠ 上游 neutral 的 #111112（真被换过）', (tester) async {
      final body = await pumpScope(
        tester,
        brightness: Brightness.dark,
        token: AstryxColorToken.backgroundBody,
      );
      // 上游那一份是 #111112；我们的真相源是 design-tokens.json。
      expect(near(body, AppTokens.surfaceDarkBase), true);
      expect(near(body, const Color(0xFF111112)), false,
          reason: '若仍等于上游灰 ⇒ ⇒ 投影没发生，判据该红');
    });

    testWidgets('状态色与 shad 同源：error = statusError、border = 边框 token', (tester) async {
      final error = await pumpScope(
        tester,
        brightness: Brightness.dark,
        token: AstryxColorToken.error,
      );
      expect(near(error, AppTokens.statusError), true);
      final border = await pumpScope(
        tester,
        brightness: Brightness.dark,
        token: AstryxColorToken.border,
      );
      expect(near(border, AppTokens.borderDarkDefault), true);
    });

    testWidgets('投影函数本身：token 键逐字存在、seed 换则 accent 换（不是写死）', (tester) async {
      final themeA = shadowAstryxTheme(accentSeed: seed);
      final themeB = shadowAstryxTheme(accentSeed: const Color(0xFFFF6900));
      expect(themeA.name, 'shadow');
      // ⚠️ 钉「那一格真被换」：tokens 里必须有 accent 键，且两份的值不同。
      expect(themeA.tokens.containsKey('--color-accent'), true);
      expect(themeA.tokens['--color-accent'] != themeB.tokens['--color-accent'], true,
          reason: 'accent 若写死，换 seed 无效 ⇒ ⇒ 用户改主题色等于没改');
    });

    // 这一格是 2026-11-29 真撞出来的：`rgba(ff, ff, ff, …)` 这样的值**在 map 里**，
    // 但引擎 parse 返回 null ⇒ ⇒ 组件用它时当场 StateError。
    // 「键存在」是形状判据；「引擎真能用」才是语义判据。
    testWidgets('每一个色槽都真能被引擎解析（「在 map 里」不算过）', (tester) async {
      late List<String> unusable;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: Brightness.dark),
          home: ShadowAstryxScope(
            accentSeed: seed,
            child: Builder(
              builder: (context) {
                final theme = AstryxTheme.of(context);
                unusable = <String>[];
                for (final token in AstryxColorToken.values) {
                  try {
                    theme.color(token);
                  } on StateError {
                    unusable.add(token.cssName);
                  }
                }
                return const SizedBox();
              },
            ),
          ),
        ),
      );
      await tester.pump();
      expect(unusable, isEmpty,
          reason: '这些槽位引擎解析不出 ⇒ ⇒ 任何 astryx 组件用到它就抛');
    });
  });
}
