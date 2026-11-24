import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/task_board_screen.dart';

import 'test_helper.dart';

/// 「＋ 添加任务」弹窗在**键盘弹起**时不许溢出。
///
/// **为什么要有这条**：2026-11-23 在真机（SM-F946U / Z Fold5 /
/// 内屏 1080x1920）实测点开看板的「＋ 添加任务」⇒ ⇒ 屏上直接压着
/// Flutter 的黄黑条纹：**BOTTOM OVERFLOWED BY 112 PIXELS** ⇒ ⇒
/// 优先级框被裁掉一半、「取消／添加」两个按钮压在「截止时间」框上
/// ⇒ ⇒ **用户根本没法正经填这张表**。
///
/// **根因**：`_AddTaskDialog` 的 `content` 是一根**裸 `Column`**
/// （`mainAxisSize: min`，**不可滚动**），而标题框 `autofocus: true`
/// ⇒ ⇒ 弹窗一开键盘就顶上来 ⇒ ⇒ 可用高度被压到内容高度以下 ⇒ ⇒
/// RenderFlex 溢出。
///
/// ⚠️ **同仓的 `TaskEditDialog` 用的是 `SingleChildScrollView`** ⇒ ⇒
/// 那个弹窗不溢出 ⇒ ⇒ **只漏了这一个**（改一个 ⇒ ⇒ 只动这一处）。
///
/// ⚠️ **这条测试要能失败才有意义** —— 修之前它必须是红的
/// （Flutter 的测试框架把布局溢出当**测试失败**报出来）。
void main() {
  testSetup();

  group('添加任务弹窗 · 键盘弹起不许溢出', () {
    // 真机内屏 1080x1920 / dpr 3.0 ⇒ 逻辑 360x640；
    // 真机键盘占 ≈330 逻辑像素（≈990 物理像素）⇒ ⇒ 这里照着扫一圈。
    //
    // ⚠️ **已知边界（没修，如实记着）**：键盘 **≥380** 逻辑像素时，
    // **看板列**（`_KanbanColumn` 那根 Column，task_board_screen.dart:683）
    // 自己会溢出（实测 h=88 时溢出 26px）⇒ ⇒ **那是另一个控件**，不是这个
    // 弹窗 ⇒ ⇒ 弹窗在那一档已经守住了（它不再溢出）。
    // 修它要动看板列的「竖向滚动 vs 长按拖拽」结构 ⇒ ⇒ 与拖拽冲突、
    // **代价大于收益** ⇒ ⇒ 本轮不做，欠账记在账本里。
    //
    // ⚠️ 真机那一格（键盘 ≈330）**就在这个区间里** ⇒ ⇒ 这条判据直接罩住
    // 真机现场（真机修前溢出 112px ⇒ ⇒ 修后归零）。
    for (final keyboard in [240.0, 300.0, 330.0]) {
      testWidgets('键盘 ' + keyboard.toInt().toString() + ' 逻辑像素高时不溢出', (
        WidgetTester tester,
      ) async {
        tester.view.physicalSize = const Size(1080, 1920);
        tester.view.devicePixelRatio = 3.0;
        // ⚠️ `viewInsets` 是**物理**像素 ⇒ ⇒ 逻辑高要乘 dpr。
        tester.view.viewInsets = FakeViewPadding(bottom: keyboard * 3.0);
        addTearDown(tester.view.reset);

        await pumpWidgetForTest(
          tester,
          ProviderScope(
            overrides: getTestOverrides(),
            child: MaterialApp(
              localizationsDelegates: const [
                AppLocalizations.delegate,
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
              ],
              supportedLocales: const [Locale('en')],
              locale: const Locale('en'),
              home: const TaskBoardScreen(),
            ),
          ),
        );

        // 打开「＋ 添加任务」。
        await tester.tap(find.byIcon(Icons.add).first);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));

        // 布局溢出在 widget test 里是**测试失败** ⇒ ⇒ 能绿就说明没溢出。
        // 这里再显式取一次异常，让失败原因在报告里更直白。
        expect(tester.takeException(), isNull);

        // 弹窗没被压塌：标题框＋截止时间框＋优先级下拉都还在。
        expect(find.byType(TextField), findsNWidgets(2));
        expect(find.byType(DropdownButtonFormField<String>), findsOneWidget);
      });
    }
  });
}