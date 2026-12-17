import * as React from 'react';
import {
  ContextMenu as AstryxContextMenu,
  ContextMenuCheckboxItem as AstryxContextMenuCheckboxItem,
  ContextMenuDivider as AstryxContextMenuDivider,
  ContextMenuGroup as AstryxContextMenuGroup,
  ContextMenuItem as AstryxContextMenuItem,
  ContextMenuRadioGroup as AstryxContextMenuRadioGroup,
  ContextMenuRadioItem as AstryxContextMenuRadioItem,
  ContextMenuSubMenu as AstryxContextMenuSubMenu,
} from '@astryxdesign/core/ContextMenu';

import { cn } from '@/lib/utils';
import { findChildByType, menuRowLabel } from './menu-adapter';

/* ============================================================
 * 右键菜单 —— **底座换成 astryx**（2026-12-16 用户裁定）
 *
 * ⚠️ **为什么换**：与 dropdown-menu.tsx 同因 —— astryx 的阴影命名空间现在
 *   是我们 elevation 令牌的**别名**（`src/styles/astryxTheme.ts`）
 *   ⇒ ⇒ 「astryx 自带第二套阴影真相源」这个理由**已消**
 *   ⇒ ⇒ astryx 的右键菜单（指针处开、贴边翻转、键盘导航、焦点归还、
 *   Esc / 点外关闭）可以直接用上。
 *
 * ⚠️ **为什么仍然保 Radix 形状的 API**：仓里唯一的调用点
 *   （`src/pages/ConversationPage.tsx` 的调试 JSON 右键菜单）用 Radix 形状
 *   ⇒ ⇒ 本文件把形状**适配**到 astryx ⇒ ⇒ 调用点零改动
 *   ⇒ ⇒ 也就**不碰**三协议那一刀正在改的文件。
 *
 * ⚠️ **两处语义差异（如实写清，不假装没有）**：
 *
 *   ❶ **受控开合**：astryx 的 `ContextMenu` 公开 API 里**没有** `isOpen`
 *      ⇒ ⇒ 它是**非受控**的（内部状态 ＋ `onOpenChange` 通知）
 *      ⇒ ⇒ 本仓唯一调用点那句 `open={debugMenu?.index === messageIndex}`
 *      **不再驱动开合**，只当只读镜像；开合由 astryx 内部管。
 *      ⇒ ⇒ 行为不变的理由：**那个值恰好由同一个右键事件推导**
 *      （右键 ⇒ astryx 开菜单 ＋ 我们的处理器记下是哪一条）
 *      ⇒ ⇒ 两者**同源**，不会分叉。
 *
 *   ❷ **触发器多了一层壳**：astryx 的 ContextMenu 会给触发区套一层
 *      `div`（可换 span）⇒ ⇒ 而我们的调用点里那层壳是**消息气泡**
 *      （在 `flex flex-col` 的消息列里，`self-end` 决定用户消息靠右）
 *      ⇒ ⇒ 多一层壳会**改变布局**（`self-end` 落到壳上，气泡不再靠右）
 *      ⇒ ⇒ 这里用 `display: contents` 让那层壳**不产生盒子**
 *      （它的子元素直接参与父级布局 ⇒ 气泡**仍是**那个 flex item）
 *      ⇒ ⇒ 布局逐字不变。
 *      ⚠️ 而 astryx 的锚点计算读的是**锚点的 offsetParent**
 *      （`getAnchorBaseRect()`）⇒ ⇒ `display: contents` 让壳不定位
 *      ⇒ ⇒ 锚点的 offsetParent 落到**最近的有定位祖先**（消息列容器）
 *      ⇒ ⇒ 偏移量与基矩形**同一个盒子** ⇒ ⇒ 菜单位置仍然落在指针处。
 * ============================================================ */

export interface ContextMenuProps {
  children?: React.ReactNode;
  /**
   * 受控开合 —— ⚠️ astryx 的 ContextMenu **没有** `isOpen`
   * ⇒ ⇒ 这一格**只当只读镜像**（见文件头 ❶）。
   */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  modal?: boolean;
  dir?: 'ltr' | 'rtl';
}

export function ContextMenu({
  children,
  open: _open,
  defaultOpen: _defaultOpen,
  onOpenChange,
  modal: _modal,
  dir: _dir,
}: ContextMenuProps) {
  const triggerEl = findChildByType(children, ContextMenuTrigger);
  const contentEl = findChildByType(children, ContextMenuContent);

  const triggerProps = (triggerEl?.props ?? {}) as unknown as Record<string, unknown> & {
    children?: React.ReactNode;
    className?: string;
  };
  const contentProps = (contentEl?.props ?? {}) as unknown as Record<string, unknown> & {
    children?: React.ReactNode;
    className?: string;
  };

  return (
    <AstryxContextMenu
      menuContent={contentProps.children}
      onOpenChange={onOpenChange}
      /**
       * ⚠️ **壳不产生盒子**：见文件头 ❷ —— 触发区（消息气泡）必须**仍是**
       * 消息列里的那个 flex item，否则用户消息的 `self-end` 会落空。
       */
      triggerXstyle={{ display: 'contents' }}
      /**
       * ⚠️ **右键菜单表面自己画阴影**（astryx 的 ContextMenu 不走 Popover
       *   ⇒ ⇒ 它**不吃** index.css 里 `.astryx-popover` 那条浮层档规则）
       *   ⇒ ⇒ 这里把本仓自己的表面类交给它
       *   ⇒ ⇒ 规则在 `src/styles/menu-surface.css`（无层 ＋ !important）。
       */
      className={cn('shadow-menu-surface', contentProps.className)}
      menuWidth="10rem"
    >
      {triggerProps.children}
    </AstryxContextMenu>
  );
}

export interface ContextMenuTriggerProps {
  children?: React.ReactNode;
  asChild?: boolean;
  className?: string;
}

/** 触发区 —— **由 Root 接管**（Root 把它交给 astryx 的触发区）。 */
export function ContextMenuTrigger({ children, asChild: _asChild, className }: ContextMenuTriggerProps) {
  return (
    <div className={className}>{children}</div>
  );
}

export interface ContextMenuContentProps {
  children?: React.ReactNode;
  className?: string;
}

/** 内容层 —— **由 Root 接管**（内容交给 astryx 的 `menuContent`）。 */
export function ContextMenuContent(_props: ContextMenuContentProps) {
  return null;
}

export interface ContextMenuItemProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick'> {
  children?: React.ReactNode;
  onSelect?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  inset?: boolean;
  className?: string;
}

export const ContextMenuItem = React.forwardRef<HTMLElement, ContextMenuItemProps>(
  ({ className, children, onSelect, disabled, inset, ...props }, ref) => (
    <AstryxContextMenuItem
      ref={ref as React.Ref<HTMLElement>}
      label={menuRowLabel(children)}
      isDisabled={disabled}
      onClick={(event) => {
        onSelect?.(event);
      }}
      className={cn(
        'relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors',
        inset && 'pl-8',
        className,
      )}
      {...props}
    />
  ),
);
ContextMenuItem.displayName = 'ContextMenuItem';

export interface ContextMenuCheckboxItemProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick' | 'onChange'> {
  children?: React.ReactNode;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  onSelect?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  className?: string;
}

export const ContextMenuCheckboxItem = React.forwardRef<HTMLElement, ContextMenuCheckboxItemProps>(
  ({ className, children, checked, onCheckedChange, onSelect, disabled, ...props }, ref) => (
    <AstryxContextMenuCheckboxItem
      ref={ref as React.Ref<HTMLElement>}
      label={menuRowLabel(children)}
      value={!!checked}
      onChange={(next) => {
        onCheckedChange?.(next);
      }}
      onClick={(event) => {
        onSelect?.(event);
      }}
      isDisabled={disabled}
      className={cn(
        'relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors',
        className,
      )}
      {...props}
    />
  ),
);
ContextMenuCheckboxItem.displayName = 'ContextMenuCheckboxItem';

export interface ContextMenuRadioGroupProps {
  children?: React.ReactNode;
  value?: string;
  onValueChange?: (value: string) => void;
  /**
   * 单选组的名字（读屏用）—— ⚠️ astryx 的 RadioGroup 把 label 列为必填
   * ⇒ ⇒ 这里给一个可选入口；不给 ⇒ 空串（与改前「没有名字」同）。
   */
  label?: string;
  className?: string;
}

export const ContextMenuRadioGroup = React.forwardRef<HTMLDivElement, ContextMenuRadioGroupProps>(
  ({ className, children, value, onValueChange, label, ...props }, ref) => (
    <AstryxContextMenuRadioGroup
      ref={ref as React.Ref<HTMLDivElement>}
      value={value}
      label={label ?? ''}
      onChange={(next) => {
        onValueChange?.(next);
      }}
      className={className}
      {...props}
    >
      {children}
    </AstryxContextMenuRadioGroup>
  ),
);
ContextMenuRadioGroup.displayName = 'ContextMenuRadioGroup';

export interface ContextMenuRadioItemProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick'> {
  children?: React.ReactNode;
  value: string;
  onSelect?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  className?: string;
}

export const ContextMenuRadioItem = React.forwardRef<HTMLElement, ContextMenuRadioItemProps>(
  ({ className, children, value, onSelect, disabled, ...props }, ref) => (
    <AstryxContextMenuRadioItem
      ref={ref as React.Ref<HTMLElement>}
      value={value}
      label={menuRowLabel(children)}
      isDisabled={disabled}
      onClick={(event) => {
        onSelect?.(event);
      }}
      className={cn(
        'relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors',
        className,
      )}
      {...props}
    />
  ),
);
ContextMenuRadioItem.displayName = 'ContextMenuRadioItem';

export interface ContextMenuLabelProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  inset?: boolean;
  className?: string;
}

/** 分组标题 —— astryx 无等价物 ⇒ ⇒ 纯展示 ⇒ ⇒ div（不引任何库）。 */
export const ContextMenuLabel = React.forwardRef<HTMLDivElement, ContextMenuLabelProps>(
  ({ className, children, inset, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('px-2 py-1.5 text-sm font-semibold', inset && 'pl-8', className)}
      {...props}
    >
      {children}
    </div>
  ),
);
ContextMenuLabel.displayName = 'ContextMenuLabel';

export const ContextMenuSeparator = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { className?: string }
>(({ className, ...props }, ref) => (
  <AstryxContextMenuDivider
    ref={ref as React.Ref<HTMLDivElement>}
    className={cn('-mx-1 my-1 h-px bg-muted', className)}
    {...props}
  />
));
ContextMenuSeparator.displayName = 'ContextMenuSeparator';

export const ContextMenuShortcut = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement> & { className?: string }
>(({ className, ...props }, ref) => (
  <span ref={ref} className={cn('ml-auto text-xs tracking-widest opacity-60', className)} {...props} />
));
ContextMenuShortcut.displayName = 'ContextMenuShortcut';

export const ContextMenuGroup = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode; className?: string }
>(({ className, children, ...props }, ref) => (
  <AstryxContextMenuGroup ref={ref as React.Ref<HTMLDivElement>} className={className} {...props}>
    {children}
  </AstryxContextMenuGroup>
));
ContextMenuGroup.displayName = 'ContextMenuGroup';

export function ContextMenuPortal({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

export function ContextMenuSub({ children }: { children?: React.ReactNode }) {
  const triggerEl = findChildByType(children, ContextMenuSubTrigger);
  const contentEl = findChildByType(children, ContextMenuSubContent);
  const triggerProps = (triggerEl?.props ?? {}) as { children?: React.ReactNode; className?: string };
  const contentProps = (contentEl?.props ?? {}) as { children?: React.ReactNode };

  return (
    <AstryxContextMenuSubMenu
      label={menuRowLabel(triggerProps.children)}
      className={triggerProps.className}
      /**
       * ⚠️ **子菜单浮出层的表面锚点** —— astryx 不给这层任何 caller 可传的类名
       *   ⇒ ⇒ 这里用 astryx 唯一的调用方可控锚点（`menuDataTestId`，
       *   它落在子菜单那个 `role="menu"` ＝ 画表面那一层上）
       *   ⇒ ⇒ 规则在 `src/styles/menu-surface.css`（与下拉菜单同一个值）。
       */
      menuDataTestId="shadow-menu-submenu"
    >
      {contentProps.children}
    </AstryxContextMenuSubMenu>
  );
}

export const ContextMenuSubTrigger = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode; inset?: boolean; className?: string }
>(({ className, children, inset: _inset, ...props }, ref) => (
  <div ref={ref} className={cn('flex cursor-default select-none items-center gap-2', className)} {...props}>
    {children}
  </div>
));
ContextMenuSubTrigger.displayName = 'ContextMenuSubTrigger';

export const ContextMenuSubContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode; className?: string }
>(({ className, children, ...props }, ref) => (
  <div ref={ref} className={cn('z-50 min-w-[8rem] rounded-md bg-popover p-1', className)} {...props}>
    {children}
  </div>
));
ContextMenuSubContent.displayName = 'ContextMenuSubContent';
