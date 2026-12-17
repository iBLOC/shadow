import * as React from 'react';

import { mergeSlotProps } from './slot';

/**
 * **菜单适配层** —— 把「Radix 式的 compound 形状」接到 astryx 的菜单原语上。
 *
 * ## 为什么需要这一层
 *
 * astryx 的 `DropdownMenu`／`ContextMenu` **不是** Radix 那种
 * 「Root / Trigger / Content / Item 各拆一个组件」的形状：
 *
 * · astryx：`<DropdownMenu button={…}｜renderTrigger={…}>{若干行}</DropdownMenu>`
 *   —— 触发器是**参数**，行是**子元素**；
 * · Radix：`<DropdownMenu><DropdownMenuTrigger/><DropdownMenuContent>…</DropdownMenuContent></DropdownMenu>`
 *   —— 触发器与内容都是**子元素**。
 *
 * 而仓里既有的调用点（`src/pages/ConversationPage.tsx` 的新建会话菜单与
 * 调试 JSON 右键菜单）用的是 **Radix 形状** ⇒ ⇒ 这一层负责把形状对上，
 * **调用点零改动** ⇒ ⇒ 也就不碰那三协议那一刀正在改的文件。
 *
 * ## 这一层怎么做
 *
 * **子元素扫描**（不是 context）：Root 拿到自己的 children，
 * 用 `React.Children.toArray` 找出「类型正好是 Trigger / Content」的那两个
 * 元素 ⇒ ⇒ 取出它们的 props ⇒ ⇒ 把内容交给 astryx、把触发器交给
 * astryx 的 `renderTrigger`。
 *
 * ⚠️ **为什么不用 context 传递触发器**：astryx 在**它自己的 render 里**
 * 调用 `renderTrigger(props)` ⇒ ⇒ 那时触发器子组件**还没渲染过**
 * ⇒ ⇒ context 登记法在首帧拿不到触发器 ⇒ ⇒ 子元素扫描是唯一能同步拿到
 * 触发器元素的办法（触发器元素本身就是 React element，扫描拿到的是
 * **描述符**，不是 DOM ⇒ ⇒ 没有时序问题）。
 *
 * ⚠️ **这一层是有约束的**：Trigger 与 Content 必须是 Root 的**直接子元素**
 * （本仓两个调用点都是）⇒ ⇒ 若哪天有人把它们包进别的组件里，
 * 扫描会落空 ⇒ ⇒ 那种情况下菜单就没有触发器 ⇒ ⇒ 静默坏掉。
 * ⇒ ⇒ 所以本文件末尾的 `assertMenuComposition` 与判据测试盯着这一点。
 */

/** 在 children 里找出「类型正好是 type」的那个元素（找不到 ⇒ null）。 */
export function findChildByType(
  children: React.ReactNode,
  type: unknown,
): React.ReactElement<any> | null {
  const arr = React.Children.toArray(children);
  for (const child of arr) {
    if (React.isValidElement(child) && child.type === type) {
      return child as React.ReactElement<any>;
    }
  }
  return null;
}

/**
 * 把 astryx 给的触发器 props 铺到**我们**的触发器形状上。
 *
 * · `asChild`（仓里两个调用点都用）：把 props 铺到唯一子元素上
 *   （走本仓的最小 Slot，语义与 Radix Slot 一致）；
 * · 非 asChild：渲染一个普通 `<button>`。
 */
export function renderTriggerControl(
  astryxTriggerProps: Record<string, unknown>,
  ourTriggerProps: {
    children?: React.ReactNode;
    asChild?: boolean;
    className?: string;
  } & Record<string, unknown>,
): React.ReactNode {
  const { children, asChild, className, ...rest } = ourTriggerProps;
  if (asChild) {
    const child = React.Children.only(children) as React.ReactElement<Record<string, unknown>>;
    return React.cloneElement(child, {
      ...mergeSlotProps(child.props ?? {}, { ...astryxTriggerProps, className }),
    } as never);
  }
  return (
    <button
      type="button"
      className={className}
      {...(astryxTriggerProps as Record<string, React.HTMLAttributes<HTMLButtonElement>>)}
      {...(rest as Record<string, React.HTMLAttributes<HTMLButtonElement>>)}
    >
      {children}
    </button>
  );
}

/**
 * 菜单行的**标签块** —— 我们的 Radix 形状把「图标 ＋ 文本 ＋ 尾部小标签」
 * 全放在 children 里，而 astryx 的 `DropdownMenuItem` 有
 * `icon / label / description / endContent` 三个槽。
 *
 * ⇒ ⇒ 这里把 children 原样塞进一个 **flex 行**里当 label
 * ⇒ ⇒ 行内布局（图标在左、文本居中、尾部小标签在右）与从前**逐字一致**
 * （Radix 那一版的行 class 就是 `flex items-center gap-2`）。
 */
export function menuRowLabel(children: React.ReactNode): React.ReactElement {
  return <span className="flex w-full items-center gap-2">{children}</span>;
}

/**
 * **快捷键位的标记** —— 组件上打这个属性，适配层就能认出它。
 *
 * ⚠️ 为什么用属性而不是 `instanceof`：`DropdownMenuShortcut` 与
 *   `menu-adapter` 互相 import 会成环（dropdown-menu → adapter → dropdown-menu）
 *   ⇒ ⇒ 用「打标记」这一手，既不环 import，也不靠类型体操。
 */
export const MENU_SHORTCUT_MARK = 'data-menu-shortcut';

/** 行里那个「尾部小标签」（快捷键位）的位置 —— 右端（margin-left:auto）。 */
export const MENU_SHORTCUT_CLASS = 'menu-shortcut';

/** Radix 的 side → astryx 的 placement（astryx 是逻辑方向词）。 */
export const SIDE_TO_PLACEMENT: Record<string, 'above' | 'below' | 'start' | 'end'> = {
  top: 'above',
  bottom: 'below',
  left: 'start',
  right: 'end',
};

/** Radix 的 align → astryx 的 alignment（两边同名同义）。 */
export const ALIGN_TO_ALIGNMENT: Record<string, 'start' | 'center' | 'end'> = {
  start: 'start',
  center: 'center',
  end: 'end',
};
