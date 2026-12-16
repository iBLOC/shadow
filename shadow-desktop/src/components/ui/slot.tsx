import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * **最小 Slot** —— 「把一份 props 铺到唯一子元素上」的本地实现。
 *
 * ## 为什么自己写而不是留 `@radix-ui/react-slot`
 *
 * 2026-12-16 用户裁定：**astryx 是桌面端默认组件库，其他组件库要及时清掉**。
 * `@radix-ui/react-slot` 只提供一件事（把 props 铺到子元素上）⇒ ⇒ 它是
 * 「为了一个 30 行能力而多留一个组件库」⇒ ⇒ 这一格自己写。
 *
 * ## 语义（与 Radix Slot 一致，避免调用点行为漂移）
 *
 * · `className`：子元素的在前 ours 的在后（`cn(child, ours)`）；
 * · `style`：对象浅合并（子的在前 ours 的在后）；
 * · 事件处理器：**先跑子元素的**，若事件被 `preventDefault()` 则**不跑我们的**
 *   （这就是 Radix Slot 的语义：调用方可以用 preventDefault 取消库的默认行为）；
 * · 其余 props：ours 覆盖子的。
 */
export function mergeSlotProps<T extends Record<string, any>>(
  childProps: T,
  slotProps: Record<string, any>,
): T {
  const merged: Record<string, any> = { ...childProps, ...slotProps };
  for (const key of Object.keys(childProps)) {
    const childValue = childProps[key];
    const slotValue = slotProps[key];
    if (typeof childValue === 'function' && typeof slotValue === 'function') {
      merged[key] = (...args: unknown[]) => {
        (childValue as (...a: unknown[]) => unknown)(...args);
        const event = args[0] as { defaultPrevented?: boolean } | undefined;
        if (!event || !event.defaultPrevented) {
          (slotValue as (...a: unknown[]) => unknown)(...args);
        }
      };
    } else if (key === 'className' && typeof childValue === 'string' && typeof slotValue === 'string') {
      merged[key] = cn(childValue, slotValue);
    } else if (
      key === 'style' &&
      childValue &&
      slotValue &&
      typeof childValue === 'object' &&
      typeof slotValue === 'object'
    ) {
      merged[key] = { ...(childValue as object), ...(slotValue as object) };
    }
  }
  return merged as T;
}

/**
 * 把 props 铺到**唯一**子元素上（Radix Slot 的语义）。
 * 子元素不是恰好一个 ⇒ 抛错（与 Radix Slot 一致：早失败好过静默错位）。
 */
export const Slot = React.forwardRef<
  HTMLElement,
  { children?: React.ReactNode } & Record<string, any>
>(({ children, ...slotProps }, ref) => {
  const child = React.Children.only(children) as React.ReactElement<Record<string, unknown>>;
  return React.cloneElement(child, {
    ...mergeSlotProps(child.props ?? {}, slotProps),
    ref,
  } as never);
});
Slot.displayName = 'Slot';
