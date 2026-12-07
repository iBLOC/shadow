import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/widgets/notice_dock.dart';

/// **停泊区的占位格**（2026-12-05 MIX4 真机「拉起键盘输入是有个大黑边」）。
///
/// 钉三件事：
/// ❶ **空停泊区 ＋ 键盘开着 ⇒ 页面仍是全屏** —— 根部不许再为键盘让位
///    （页面里的 Scaffold 已经让了同一格 ⇒ 再让一次＝「输入条与导航条
///    之间一块谁也不画的黑洞」＝真机那一格）。
/// ❷ 空停泊区 ＋ 键盘开着 ⇒ **键盘那一带不挡点击**（浮层命中盒＝卡片
///    自己的盒子；空卡片＝零高度）。
/// ❸ 键盘没开 ＋ 空停泊区 ⇒ 那一格导航条内缩照旧（2026-12-04 口径不动）。
///
/// ⚠️ **变异要对准病根形状**：把 build 的键盘分支改回「Column ＋
/// Padding(bottom: viewInsets)」的旧形状 ⇒ ⇒ ❶❷ 恰好红（❸不红——它钉
/// 的是没开的态）⇒ 复原全绿（2026-12-05 实测）。
void main() {
  /// 与 main.dart 同拓扑的探针台（builder → MediaQuery → NoticeDock），
  /// child 是一个把自身高度记进 [heights]、把点按记进 [taps] 的探针。
  Widget probeApp({
    required EdgeInsets viewInsets,
    required List<double> heights,
    required List<String> taps,
  }) {
    return ProviderScope(
      child: MaterialApp(
        localizationsDelegates: [
          AppLocalizations.delegate,
          ...GlobalMaterialLocalizations.delegates,
          GlobalWidgetsLocalizations.delegate,
        ],
        supportedLocales: const [Locale('zh')],
        locale: const Locale('zh'),
        builder: (context, navigator) => MediaQuery(
          data: MediaQuery.of(context).copyWith(viewInsets: viewInsets),
          child: NoticeDock(
            child: LayoutBuilder(
              builder: (context, constraints) {
                heights.add(constraints.maxHeight);
                return GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => taps.add('probe'),
                  child: const SizedBox.expand(),
                );
              },
            ),
          ),
        ),
        home: const SizedBox.shrink(),
      ),
    );
  }

  double screenLogicalHeight(WidgetTester tester) =>
      tester.view.physicalSize.height / tester.view.devicePixelRatio;

  testWidgets('❶ 空停泊区＋键盘开着 ⇒ 页面仍是全屏（根部不许再让一次位＝真机黑洞）',
      (tester) async {
    final heights = <double>[];
    final taps = <String>[];
    await tester.pumpWidget(probeApp(
      viewInsets: const EdgeInsets.only(bottom: 60),
      heights: heights,
      taps: taps,
    ));
    await tester.pump();

    final screenH = screenLogicalHeight(tester);
    // 旧实现（Column ＋ Padding(bottom: 键盘高)）⇒ 探针拿到 screenH−60
    // ⇒ 恰好红；新实现（浮层）⇒ 分毫不让 ⇒ 全屏。
    expect(heights.last, screenH);
  });

  testWidgets('❷ 空停泊区＋键盘开着 ⇒ 键盘那一带不挡点击（点按要落到页面探针上）',
      (tester) async {
    final heights = <double>[];
    final taps = <String>[];
    await tester.pumpWidget(probeApp(
      viewInsets: const EdgeInsets.only(bottom: 60),
      heights: heights,
      taps: taps,
    ));
    await tester.pump();

    final screenH = screenLogicalHeight(tester);
    final screenW =
        tester.view.physicalSize.width / tester.view.devicePixelRatio;
    // 点在键盘避让区（底部 60 那一带）的正中 —— 旧实现那里是根部 Padding
    // 的空格（没人接）⇒ 恰好红；新实现空卡片零高度 ⇒ 透到页面探针。
    await tester.tapAt(Offset(screenW / 2, screenH - 30));
    await tester.pump();

    expect(taps, contains('probe'));
  });

  testWidgets('❸ 负控：键盘没开＋空停泊区 ⇒ 导航条那一格照旧（不许被顺手改掉）',
      (tester) async {
    final heights = <double>[];
    final taps = <String>[];
    // 测试视图里 padding/viewPadding.bottom ＝ 0 ⇒ 探针拿到的就是全屏
    // （这一条钉的是「没开的态没被浮层那刀顺手改掉」）。
    await tester.pumpWidget(probeApp(
      viewInsets: EdgeInsets.zero,
      heights: heights,
      taps: taps,
    ));
    await tester.pump();

    expect(heights.last, screenLogicalHeight(tester));
    expect(
      NoticeDock.bottomInset(
        tester.element(find.byType(NoticeDock)),
      ),
      0,
    );
  });
}
