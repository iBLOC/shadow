import {
  Slider as AstryxSlider,
  type SliderSingleProps,
} from '@astryxdesign/core/Slider';

/**
 * 滑杆 —— **底座＝astryx**（不手搓、不加依赖）。
 *
 * ⚠️ **只包单-thumb 那一档** —— 设置页要的是「一个值」⇒ ⇒ 区间那一档
 *    不在这里露出（不许两套用法）。
 *
 * ⚠️ **为什么不再往上加类名** —— astryx 的 Slider **不吃 className**
 *    ⇒ ⇒ 加了也不生效（失败长得像成功）⇒ ⇒ 这一层只换底座。
 *
 * ⚠️ **astryx 的 Slider 是受控的** —— `value` ＋ `onChange(value)`
 *    ＋ `onChangeEnd(value)`（拖动中／松手后）。
 */
export function Slider(props: SliderSingleProps) {
  return <AstryxSlider {...props} />;
}
