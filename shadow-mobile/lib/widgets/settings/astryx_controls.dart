// ============================================================
// 设置页控件的 astryx 委托层（2026-11-29 M1）
//
// ## 口径（与桌面端 D1-D3 同一句）
//
// **保 API，换底层** —— 调用点形状逐字不变（value/onChanged/label），
// 底层换成 astryx 组件。颜色不用手写：`ShadowAstryxScope` 已挂在
// `MaterialApp.builder` 根部，astryx 组件读的是投影后的 shadow 主题
// （design-tokens.json ＋ 用户 accentSeed），不是上游的 neutral 灰。
//
// ## 为什么这两族能换，而 Progress 不能
//
// · Switch：astryx `AstryxSwitch` 的 `label` 进 `Semantics(toggled:)`
//   ⇒ 无障碍名不丢；视觉标签仍由设置行自己画（`labelHidden: true`）。
// · Slider：`divisions`（Material 语义，轨道分 N 段）换算成
//   astryx 的 `step`；`length` 用 LayoutBuilder 实测 —— astryx 默认
//   200px，而原来的 ShadSlider 撑满剩余宽度，「保持原有状态」要求
//   宽度逐字对等。
// · Progress：原调用点写死 `minHeight: 8/4` ＋ `borderRadius` ——
//   那是视觉契约，astryx `AstryxProgressBar` 的几何与强制 label
//   对不上（与桌面端 D4 的「能换 ≠ 该换」同一判据）⇒ ⇒ 不换。
//
// ## M1-b 再进五族（Separator / Button / Field / Textarea / IconButton）
//
// · Separator：原调用点全是 `ShadSeparator.horizontal(margin: …)`
//   —— 委托层把 margin 逐字保留（Padding 包 `AstryxDivider`），
//   颜色读投影主题。
// · Button：原调用点一律 `onPressed` ＋ `child: Text(...)` ⇒ ⇒
//   API 收成 `label: String` 是逐字等价，且 astryx 的 label 进
//   无障碍树。variant 的对等映射：实心 `ShadButton()`（shad 的
//   primary＝主题近黑/近白实面）→ astryx 默认 secondary（中性实面，
//   不抢 accent）；`ShadButton.outline` → ghost；`.destructive` 留在
//   原处（见下）。
// · Field / Textarea：controller＋focusNode＋placeholder＋keyboardType
//   逐格透传；multiline 走 `AstryxTextInput.multiline`。
// · IconButton：走 `.custom`（原调用点传的是 `Icon(...)`），
//   **label 必填** —— 原来这些按钮没有无障碍名，委托层补上；
//   variant 逐格透传（outline→secondary、ghost→ghost、实心→primary）。
//
// 仍然不换的（三分类边界，照桌面端 §4.3.1 同一口径记账）：
// `ShadSelect`／`ShadOption`（下拉的装配形状与 astryx selector 一族
// 不同）；`ShadDialog`／`ShadSheet`／`ShadSonner`（弹层与 toast 是
// 一套系统，换底层＝换交互；其 actions 槽里的按钮也留在原处，同一
//  chrome 里混两套按钮词汇会出样式问题）；`ShadButton.link`（astryx
// 按钮族没有 link 变体，它是一行内联文字链接，不是控件）；
// `ShadProgress`（视觉契约如上）；`GlassButton`／`GlassCard`
// （跨端闸的玻璃语义守卫）。
// ============================================================

import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/widgets.dart';

import '../../theme/app_tokens.g.dart';

/// 设置行里的开关 —— 原 `ShadSwitch` 的委托。
class SettingSwitch extends StatelessWidget {
  const SettingSwitch({
    required this.value,
    required this.onChanged,
    required this.label,
    super.key,
  });

  final bool value;
  final ValueChanged<bool> onChanged;

  /// 无障碍名（进 Semantics）——视觉标签仍由设置行自己画。
  final String label;

  @override
  Widget build(BuildContext context) {
    return AstryxSwitch(
      label: label,
      labelHidden: true,
      value: value,
      onChanged: onChanged,
    );
  }
}

/// 设置页里的滑杆 —— 原 `ShadSlider` 的委托。
///
/// API 逐字照原调用点：`value`/`min`/`max`/`divisions`/`onChanged`
/// （`double` 语义不变），另接原 ShadSlider 的 `onChangeEnd`。
class SettingSlider extends StatelessWidget {
  const SettingSlider({
    required this.value,
    required this.onChanged,
    required this.label,
    this.min = 0,
    this.max = 1,
    this.divisions,
    this.onChangeEnd,
    super.key,
  });

  final double value;
  final ValueChanged<double> onChanged;

  /// 无障碍名（进 Semantics）——视觉标签仍由调用点自己画。
  final String label;

  final double min;
  final double max;
  final int? divisions;
  final ValueChanged<double>? onChangeEnd;

  @override
  Widget build(BuildContext context) {
    // divisions → step：轨道分 N 段，每段 = (max-min)/N；
    // 没有 divisions 时按连续滑杆（step 极小）。
    final n = divisions;
    final step = (n == null || n <= 0) ? (max - min) / 1000 : (max - min) / n;
    final end = onChangeEnd;

    return LayoutBuilder(
      builder: (context, constraints) {
        // 原来 ShadSlider 撑满可用宽度；astryx 的轨道长度默认 200
        // ⇒ ⇒ 实测宽度递进去，保持「原有状态」。
        final length = constraints.maxWidth.isFinite
            ? constraints.maxWidth
            : 200.0;
        return AstryxSlider(
          label: label,
          labelHidden: true,
          value: value,
          min: min,
          max: max,
          step: step,
          length: length,
          valueDisplay: AstryxSliderValueDisplay.none,
          onChanged: (v) => onChanged(v.toDouble()),
          onChangeEnd: end == null ? null : (v) => end(v.toDouble()),
        );
      },
    );
  }
}

/// 设置页里的分隔线 —— 原 `ShadSeparator.horizontal` 的委托。
///
/// margin 逐字照原调用点（默认 `spaceLg` 左右），线本身读 astryx
/// 投影主题的 border 色。
class SettingSeparator extends StatelessWidget {
  const SettingSeparator({
    this.margin = const EdgeInsets.symmetric(horizontal: AppTokens.spaceLg),
    super.key,
  });

  final EdgeInsetsGeometry margin;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: margin,
      child: const AstryxDivider(axis: Axis.horizontal),
    );
  }
}

/// 设置页里的按钮 —— 原 `ShadButton(child: Text(...))` 的委托。
///
/// 全部 12 处调用点的形状都是 `onPressed` ＋ `Text(label)` ⇒ ⇒
/// `label: String` 是逐字等价，且进无障碍树；`variant` 透传
/// （默认 secondary 与原 outlined 同为「中性动作」那一格）。
class SettingButton extends StatelessWidget {
  const SettingButton({
    required this.label,
    this.onPressed,
    this.variant,
    super.key,
  });

  final String label;
  final VoidCallback? onPressed;
  final AstryxButtonVariant? variant;

  @override
  Widget build(BuildContext context) {
    return AstryxButton(
      label: label,
      onPressed: onPressed,
      variant: variant,
    );
  }
}

/// 设置页里的文本字段 —— 原 `ShadInput` 的委托。
class SettingField extends StatelessWidget {
  const SettingField({
    this.controller,
    this.focusNode,
    this.placeholder,
    this.keyboardType,
    this.onChanged,
    super.key,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? placeholder;
  final TextInputType? keyboardType;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    return AstryxTextInput(
      controller: controller,
      focusNode: focusNode,
      placeholder: placeholder,
      keyboardType: keyboardType,
      onChanged: onChanged,
    );
  }
}

/// 多行文本字段 —— 原 `ShadTextarea` 的委托。
class SettingTextarea extends StatelessWidget {
  const SettingTextarea({
    this.controller,
    this.focusNode,
    this.placeholder,
    this.onChanged,
    super.key,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? placeholder;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    return AstryxTextInput.multiline(
      controller: controller,
      focusNode: focusNode,
      placeholder: placeholder,
      onChanged: onChanged,
    );
  }
}

/// 图标按钮 —— 原 `ShadIconButton`（含 `.outline`／`.ghost`）的委托。
///
/// astryx 的 `label` 必填（无名的图标按钮对读屏机不可见）——
/// 原来没有的那一格由调用点补上，这是委托层带来的**净增**而非损失。
/// `variant` 逐格透传（outline → 中性实面 secondary，ghost → 透明）。
class SettingIconButton extends StatelessWidget {
  const SettingIconButton({
    required this.icon,
    required this.label,
    this.onPressed,
    this.variant,
    super.key,
  });

  final Widget icon;
  final String label;
  final VoidCallback? onPressed;
  final AstryxButtonVariant? variant;

  @override
  Widget build(BuildContext context) {
    return AstryxIconButton.custom(
      label: label,
      onPressed: onPressed,
      variant: variant,
      child: icon,
    );
  }
}
