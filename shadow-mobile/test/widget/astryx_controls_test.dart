import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import 'package:shadow_mobile/theme/app_tokens.g.dart';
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

  group('SettingSeparator → AstryxDivider（委托）', () {
    testWidgets('树里真是 AstryxDivider，margin 逐字递进去', (tester) async {
      await pumpControl(
        tester,
        const SizedBox(
          width: 400,
          child: SettingSeparator(
            margin: EdgeInsets.symmetric(vertical: AppTokens.spaceMd),
          ),
        ),
      );
      expect(find.byType(AstryxDivider), findsOneWidget);
      expect(find.byType(ShadSeparator), findsNothing);
      // margin 若不逐字保留，分隔线与上下行的间距就变了
      // （「保持原有状态」这一格）。
      final pad = tester.widget<Padding>(
        find.descendant(
          of: find.byType(SettingSeparator),
          matching: find.byType(Padding),
        ),
      );
      expect(pad.padding, const EdgeInsets.symmetric(vertical: AppTokens.spaceMd));
    });

    testWidgets('默认 margin 与原调用点一致（左右 spaceLg）', (tester) async {
      await pumpControl(tester, const SettingSeparator());
      final pad = tester.widget<Padding>(
        find.descendant(
          of: find.byType(SettingSeparator),
          matching: find.byType(Padding),
        ),
      );
      expect(pad.padding, const EdgeInsets.symmetric(horizontal: AppTokens.spaceLg));
    });
  });

  group('SettingButton → AstryxButton（委托）', () {
    testWidgets('树里真是 AstryxButton，label 进无障碍，tap 真触发 onPressed', (tester) async {
      bool fired = false;
      await pumpControl(
        tester,
        SettingButton(label: 'Connect', onPressed: () => fired = true),
      );
      expect(find.byType(AstryxButton), findsOneWidget);
      expect(find.byType(ShadButton), findsNothing);

      await tester.tap(find.byType(AstryxButton));
      await tester.pump();
      expect(fired, true, reason: 'onPressed 断了 ⇒ 按钮点不动');

      expect(
        tester.getSemantics(find.byType(AstryxButton)),
        matchesSemantics(
          label: 'Connect',
          hasTapAction: true,
          isButton: true,
          hasEnabledState: true,
          isEnabled: true,
          isFocusable: true,
        ),
        reason: 'label 是按钮的无障碍名 —— 委托层丢了读屏就只听到「按钮」',
      );
    });

    testWidgets('variant 逐格透传（ghost 映射不丢）', (tester) async {
      await pumpControl(
        tester,
        const SettingButton(
          label: 'Clear',
          variant: AstryxButtonVariant.ghost,
        ),
      );
      final w = tester.widget<AstryxButton>(find.byType(AstryxButton));
      expect(w.variant, AstryxButtonVariant.ghost,
          reason: '原「outline = 无实面」的对等映射靠 variant —— 丢了它样式就变了');
    });

    testWidgets('无 onPressed ⇒ 委托层原样递 null（禁用形状不变）', (tester) async {
      await pumpControl(tester, const SettingButton(label: 'Test'));
      expect(tester.widget<AstryxButton>(find.byType(AstryxButton)).onPressed, null);
    });
  });

  group('SettingField / SettingTextarea → AstryxTextInput（委托）', () {
    testWidgets('单行：controller/focusNode/placeholder/keyboardType 逐格透传，打字真进 controller', (tester) async {
      final controller = TextEditingController();
      final focus = FocusNode();
      String? got;
      await pumpControl(
        tester,
        SizedBox(
          width: 300,
          child: SettingField(
            controller: controller,
            focusNode: focus,
            placeholder: 'http://…',
            keyboardType: TextInputType.url,
            onChanged: (v) => got = v,
          ),
        ),
      );
      final w = tester.widget<AstryxTextInput>(find.byType(AstryxTextInput));
      expect(w.controller, controller);
      expect(w.focusNode, focus);
      expect(w.placeholder, 'http://…');
      expect(w.keyboardType, TextInputType.url);
      expect(w.maxLines, 1, reason: '单行字段变成多行 ⇒ 行高与布局都变了');

      await tester.enterText(
        find.descendant(
          of: find.byType(AstryxTextInput),
          matching: find.byType(EditableText),
        ),
        '127.0.0.1:8080',
      );
      await tester.pump();
      expect(controller.text, '127.0.0.1:8080');
      expect(got, '127.0.0.1:8080', reason: 'onChanged 断了 ⇒ 调用点的实时校验失效');
      controller.dispose();
      focus.dispose();
    });

    testWidgets('多行：走 .multiline —— 内部 EditableText 真不压成单行，换行进 controller', (tester) async {
      final controller = TextEditingController();
      await pumpControl(
        tester,
        SizedBox(
          width: 300,
          child: SettingTextarea(
            controller: controller,
            placeholder: 'Paste identity',
          ),
        ),
      );
      final w = tester.widget<AstryxTextInput>(find.byType(AstryxTextInput));
      expect(w.keyboardType, TextInputType.multiline,
          reason: '粘贴整段身份文本靠 multiline keyboardType');
      // astryx 内部不是 TextField，而是裸 EditableText ——
      // 「无行上限」这一格钉的是它（multiline ⇒ maxLines null）。
      final inner = tester.widget<EditableText>(
        find.descendant(
          of: find.byType(AstryxTextInput),
          matching: find.byType(EditableText),
        ),
      );
      // astryx multiline 内部默认 6 行、溢出自己滚动（text_input.dart:323
      // 「The control scrolls its own overflow」）—— 关键不是「无限行」
      // 而是「不许变成单行」：身份文本粘贴进来被压成一行就是样式问题。
      expect(inner.maxLines, greaterThan(1),
          reason: 'multiline 委托退化成单行 ⇒ 粘贴的整段身份文本被压扁');
      await tester.enterText(find.byType(EditableText), 'line one\nline two');
      await tester.pump();
      expect(controller.text, 'line one\nline two',
          reason: '换行必须真进 controller —— ziti 身份靠它逐字落盘');
      controller.dispose();
    });
  });

  group('SettingIconButton → AstryxIconButton（委托）', () {
    testWidgets('树里真是 AstryxIconButton，图标真画出来，tap 真触发，label 进无障碍', (tester) async {
      bool fired = false;
      await pumpControl(
        tester,
        SettingIconButton(
          icon: const Icon(Icons.check, size: 18),
          label: 'Save',
          variant: AstryxButtonVariant.primary,
          onPressed: () => fired = true,
        ),
      );
      expect(find.byType(AstryxIconButton), findsOneWidget);
      expect(find.byType(ShadIconButton), findsNothing);
      expect(find.byType(Icon), findsOneWidget,
          reason: '.custom 的 child 就是原调用点传的 Icon —— 换底层不许丢图标');

      await tester.tap(find.byType(AstryxIconButton));
      await tester.pump();
      expect(fired, true);

      expect(
        tester.getSemantics(find.byType(AstryxIconButton)),
        matchesSemantics(
          label: 'Save',
          hasTapAction: true,
          isButton: true,
          hasEnabledState: true,
          isEnabled: true,
          isFocusable: true,
        ),
        reason: '原来这些图标按钮没有无障碍名 —— 委托层补上这一格是净增',
      );
    });
  });
}
