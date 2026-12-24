import { Switch as AstryxSwitch, type SwitchProps } from '@astryxdesign/core/Switch';

import { cn } from '@/lib/utils';

/**
 * 开关 —— **底座＝astryx**（不手搓、不加依赖）。
 *
 * ⚠️ **为什么要有这一层** —— 设置页的开关不许自己画 ⇒ ⇒ 统一走
 *    `components/ui`（仓内唯一的 UI 入口）⇒ ⇒ 换底座只改这一处。
 *
 * ⚠️ **astryx 的 Switch 是受控的** —— `value` ＋ `onChange(checked, e)`。
 */
export function Switch({ className, ...props }: SwitchProps) {
  return <AstryxSwitch {...props} className={cn(className)} />;
}
