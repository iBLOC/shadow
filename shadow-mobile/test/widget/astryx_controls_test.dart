import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/widgets/settings/astryx_controls.dart';

/// M1 委托层的判据（2026-11-29）——与桌面端 D1-D3 同一句口径：
/// **保 API，换底层**。判据钉四格：
/// ❶ 树里真的是 astryx 组件（不是 import 成功就算数）；
/// ❷ API 形状逐字（onChanged 收到翻转值 / double 值）；
/// ❶' 无障碍名进 Semantics（`labelHidden` 不等于把名字丢掉）；
/// ❸ 视觉状态逐字对等：divisions 真变成 step、宽度真撑满
///   （astryx 默认轨道只有 200px —— 不钉这一格，「保持原有状态」
///   就是一句空话）。
void main() {
  const seed = Color(0xFF6366F1);

  Future<void> pumpControl(WidgetTester tester, Widget control) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(brightness: Brightness.dark),
        home: ShadowAstryxScope(
          accentSeed: seed,
          child: Scaffold(body: control),
        ),
      ),
    );
    await tester.pump();
  }

  group('SettingSwitch → AstryxSwitch（委托）', () {
    testWidgets('树里真是 AstryxSwitch，且 API 形状逐字不变', (tester) async {
      bool? got;
      await pumpControl(
        tester,
        SettingSwitch(
          value: false,
          label: 'Keep alive',
          onChanged: (value) => got = value,
        ),
      );

      expect(find.byType(AstryxSwitch), findsOneWidget);
      expect(find.byType(ShadSwitch), findsNothing);

      final w = tester.widget<AstryxSwitch>(find.byType(AstryxSwitch));
      expect(w.value, false);
      expect(w.label, 'Keep alive');
      expect(w.labelHidden, true,
          reason: '视觉标签仍由设置行自己画，不能让 astryx 再画一份');

      await tester.tap(find.byType(AstryxSwitch));
      await tester.pump();
      expect(got, true, reason: 'onChanged 必须收到翻转后的值（调用点不改）');
    });

    testWidgets('无障碍名进 Semantics（labelHidden ≠ 名字丢掉）', (tester) async {
      await pumpControl(
        tester,
        SettingSwitch(value: true, label: 'Accessibility', onChanged: (_) {}),
      );
      // 用真语义匹配器（判行为，不判字段名）：名字 + 开/关态都在节点上。
      expect(
        tester.getSemantics(find.byType(AstryxSwitch)),
        allOf(
          matchesSemantics(
            label: 'Accessibility',
            hasToggledState: true,
            isToggled: true,
            hasEnabledState: true,
            isEnabled: true,
            hasTapAction: true,
          ),
        ),
        reason: 'label 进 Semantics、toggled 来自 value —— 委托丢了读屏就分不清开/关',
      );
    });
  });

  group('SettingSlider → AstryxSlider（委托）', () {
    testWidgets('divisions 真变成 step（Material 的「分 N 段」口径）', (tester) async {
      await pumpControl(
        tester,
        SizedBox(
          width: 300,
          child: SettingSlider(
            value: 0.5,
            min: 0,
            max: 1,
            divisions: 4,
            label: 'Glass intensity',
            onChanged: (_) {},
          ),
        ),
      );
      final w = tester.widget<AstryxSlider>(find.byType(AstryxSlider));
      expect(w.step, closeTo(0.25, 1e-9),
          reason: 'divisions 不换算 ⇒ 滑杆悄悄变成连续的，吸附行为变了');
      expect(w.value, 0.5);
      expect(w.min, 0.0);
      expect(w.max, 1.0);
    });

    testWidgets('轨道长度实测递进去 —— 不是 astryx 默认的 200', (tester) async {
      await pumpControl(
        tester,
        SizedBox(
          width: 300,
          child: SettingSlider(value: 0.2, label: 'hue', onChanged: (_) {}),
        ),
      );
      final w = tester.widget<AstryxSlider>(find.byType(AstryxSlider));
      expect(w.length, 300.0,
          reason: '原来 ShadSlider 撑满可用宽度；「保持原有状态」要求逐字对等');
    });

    testWidgets('onChanged 仍收到 double，且点击轨道真触发（onChangeEnd 不被吞）', (tester) async {
      double? got;
      double? gotEnd;
      await pumpControl(
        tester,
        SizedBox(
          width: 300,
          child: SettingSlider(
            value: 0.5,
            label: 'hue',
            onChangeEnd: (v) => gotEnd = v,
            onChanged: (v) => got = v,
          ),
        ),
      );
      // astryx 的 tap 即「拖动结束」（end: true）——两格都必须真触发，
      // 玻璃滑杆的 persist 全靠 onChangeEnd。
      await tester.tap(find.byType(AstryxSlider));
      await tester.pump();
      expect(got != null, true, reason: '委托层把 num 转成 double —— 断了就没人触发');
      expect(got! >= 0 && got! <= 1, true);
      expect(gotEnd == got, true, reason: 'onChangeEnd 必须同样收到值（persist 那一格）');
    });
  });
}
