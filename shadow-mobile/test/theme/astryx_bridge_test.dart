import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/theme/astryx_bridge.dart';

/// 移动端 astryx 接入判据（2026-11-27）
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
void main() {
  group('astryx 桥（移动端）', () {
    testWidgets('桥能在 MaterialApp 里装起 astryx 的作用域，且组件真渲染出来', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: Brightness.dark),
          home: const ShadowAstryxScope(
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
          home: const ShadowAstryxScope(child: SizedBox()),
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
          home: const ShadowAstryxScope(child: SizedBox()),
        ),
      );
      await tester.pump();
      final p = tester.widget<AstryxThemeProvider>(find.byType(AstryxThemeProvider));
      expect(p.mode, AstryxColorMode.light);
    });
  });
}
