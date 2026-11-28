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
// ============================================================

import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/widgets.dart';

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
