import * as React from 'react';
import {
  DropdownMenu as AstryxDropdownMenu,
  DropdownMenuCheckboxItem as AstryxDropdownMenuCheckboxItem,
  DropdownMenuDivider as AstryxDropdownMenuDivider,
  DropdownMenuGroup as AstryxDropdownMenuGroup,
  DropdownMenuItem as AstryxDropdownMenuItem,
  DropdownMenuRadioGroup as AstryxDropdownMenuRadioGroup,
  DropdownMenuRadioItem as AstryxDropdownMenuRadioItem,
  DropdownMenuSubMenu as AstryxDropdownMenuSubMenu,
} from '@astryxdesign/core/DropdownMenu';

import { cn } from '@/lib/utils';
import {
  ALIGN_TO_ALIGNMENT,
  MENU_SHORTCUT_CLASS,
  MENU_SHORTCUT_MARK,
  SIDE_TO_PLACEMENT,
  findChildByType,
  menuRowLabel,
  renderTriggerControl,
} from './menu-adapter';

/* ============================================================
 * 菜单浮层 —— **底座＝astryx ＋ 视觉语言＝styles/menus.css**
 * ============================================================
 *
 * ⚠️ **为什么换**：2026-12-15 那一刀把这两个菜单做成 **Radix 底座**，
 *   当时的理由是「astryx 的阴影走它自己的 --shadow-low/med/high ⇒ ⇒ 第二套
 *   真相源」。**2026-12-16 这个理由已被消掉**：
 *   astryx 的那三个阴影 token 现在是**我们 elevation 令牌的别名**
 *   （`src/styles/astryxTheme.ts` ⇒ `--shadow-low: var(--shadow-elevation-sm)`
 *   等三条）⇒ ⇒ astryx 浮层的阴影**由我们的令牌算出来** ⇒ ⇒ 真相源回到唯一一处
 *   ⇒ ⇒ astryx 的菜单原语（定位／翻转／贴边／键盘导航／焦点归还／关闭一次到位）
 *   可以直接用上。
 *
 * ⚠️ **2026-12-17（菜单整体重建那一刀）**：底座不变，**视觉语言重做** ——
 *   四个菜单面（下拉／右键／子菜单／下拉选择）现在共用
 *   `src/styles/menus.css` 那**一把尺**（表面／行／分隔线／标题／快捷键位）。
 *   ⇒ ⇒ 这一份文件只负责「**形状**」（Radix 形状 → astryx 原语的适配），
 *      「**长相**」全在 menus.css ⇒ ⇒ 两处职责分开，改样式不必碰组件。
 *
 * ⚠️ **为什么仍然保 Radix 形状的 API**：仓里两个调用点
 *   （`src/pages/ConversationPage.tsx` 的新建会话菜单 ＋ 调试 JSON 右键菜单）
 *   用的是 Radix 形状 ⇒ ⇒ 本文件把形状**适配**到 astryx ⇒ ⇒ 调用点零改动
 *   ⇒ ⇒ 也就**不碰**三协议那一刀正在改的文件。
 *
 * ⚠️ **形状适配怎么做的**：见 `./menu-adapter.tsx`（子元素扫描 ＋
 *   `renderTrigger` 承接）。
 * ============================================================ */

export interface DropdownMenuProps {
  children?: React.ReactNode;
  /** 受控开合（Radix 语义：给了就受控，不给就自己管）。 */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Radix 的 `modal`：astryx 的菜单本来就是「点外关闭」的模态层 ⇒ 接受但不递。 */
  modal?: boolean;
  dir?: 'ltr' | 'rtl';
}

export function DropdownMenu({
  children,
  open,
  defaultOpen,
  onOpenChange,
  modal: _modal,
  dir: _dir,
}: DropdownMenuProps) {
  const [innerOpen, setInnerOpen] = React.useState(!!defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? !!open : innerOpen;

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setInnerOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  // ⚠️ **子元素扫描**：拿到 Trigger 与 Content 两个元素的 props（见 menu-adapter 的说明）。
  const triggerEl = findChildByType(children, DropdownMenuTrigger);
  const contentEl = findChildByType(children, DropdownMenuContent);

  const triggerProps = (triggerEl?.props ?? {}) as unknown as Record<string, unknown> & {
    children?: React.ReactNode;
    asChild?: boolean;
    className?: string;
  };
  const contentProps = (contentEl?.props ?? {}) as unknown as Record<string, unknown> & {
    children?: React.ReactNode;
    className?: string;
    align?: string;
    side?: string;
  };

  const alignment = ALIGN_TO_ALIGNMENT[contentProps.align ?? 'start'] ?? 'start';
  const placement = SIDE_TO_PLACEMENT[contentProps.side ?? 'bottom'] ?? 'below';

  return (
    <AstryxDropdownMenu
      isMenuOpen={isOpen}
      onOpenChange={handleOpenChange}
      placement={placement}
      alignment={alignment}
      /**
       * ⚠️ **面宽来自令牌**（2026-12-19 菜单宽度那一刀）—— 菜单自己想要的宽
       *   （176px）写在 design-tokens.json 的 menu.surfacePreferredWidth 里
       *   ⇒ ⇒ 生成物是 `--menu-surface-preferred-width`
       *   ⇒ ⇒ 这里**不写数字** ⇒ ⇒ 四个菜单面共用一把尺。
       *   ⚠️ astryx 把它落成 **min-width**（只是地板，不是上限）
       *   ⇒ ⇒ 真正压住上限的是 styles/menus.css 那条
       *   `max-width: var(--menu-surface-max-width)`
       *   ⇒ ⇒ 而那一档由**侧栏宽度令牌**派生。
       */
      menuWidth="var(--menu-surface-preferred-width)"
      /**
       * ⚠️ **表面类**：astryx 的下拉面是 popover 宿主里那一层（`.astryx-popover`）
       *   ⇒ ⇒ 我们的 `menu-surface` 挂上去 ⇒ ⇒ 底色／圆角／投影／内边距
       *   全部由 styles/menus.css 接管（菜单语言只有一份）。
       */
      className={cn('menu-surface', contentProps.className)}
      renderTrigger={(astryxTriggerProps) =>
        renderTriggerControl(astryxTriggerProps as unknown as Record<string, unknown>, triggerProps)
      }
    >
      {contentProps.children}
    </AstryxDropdownMenu>
  );
}

export interface DropdownMenuTriggerProps {
  children?: React.ReactNode;
  asChild?: boolean;
  className?: string;
}

/**
 * 触发器 —— **由 Root 接管**（Root 从 children 里把它捞出来，交给 astryx 的
 * `renderTrigger`）⇒ ⇒ 这个组件的本体只在「脱离 Root 单独用」时才会渲染。
 */
export function DropdownMenuTrigger({ children, asChild: _asChild, className }: DropdownMenuTriggerProps) {
  return (
    <button type="button" className={className}>
      {children}
    </button>
  );
}

export interface DropdownMenuContentProps {
  children?: React.ReactNode;
  className?: string;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  sideOffset?: number;
}

/** 内容层 —— **由 Root 接管**（props 里的 align/side/className 交给 astryx）。 */
export function DropdownMenuContent(_props: DropdownMenuContentProps) {
  return null;
}

export interface DropdownMenuItemProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick'> {
  children?: React.ReactNode;
  /** Radix 的选中回调（astryx 那边叫 onClick）。 */
  onSelect?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  inset?: boolean;
  className?: string;
  /**
   * 图标位（2026-12-17 新增）—— 放在文字左边，16px 见方。
   * ⚠️ 与 Radix 形状的兼容：children 里自己写的图标**照旧**（不重复渲染），
   *   这里只是给「children 只有文字」的行补一个图标位。
   */
  icon?: React.ReactNode;
  /** 尾部内容（快捷键位一类）—— 走 astryx 的 endContent 槽。 */
  endContent?: React.ReactNode;
  /** 危险项（删除一类）—— 文字走 destructive 色，hover 底色不变。 */
  variant?: 'default' | 'destructive';
}

export const DropdownMenuItem = React.forwardRef<HTMLElement, DropdownMenuItemProps>(
  ({ className, children, onSelect, disabled, inset, icon, endContent, variant = 'default', ...props }, ref) => (
    <AstryxDropdownMenuItem
      ref={ref as React.Ref<HTMLElement>}
      label={menuRowLabel(icon ? <><span className="shrink-0">{icon}</span>{children}</> : children)}
      isDisabled={disabled}
      onClick={(event) => {
        onSelect?.(event);
      }}
      endContent={endContent}
      className={cn(
        'menu-row',
        variant === 'destructive' && 'menu-danger',
        inset && 'pl-8',
        className,
      )}
      {...props}
    />
  ),
);
DropdownMenuItem.displayName = 'DropdownMenuItem';

export interface DropdownMenuCheckboxItemProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick' | 'onChange'> {
  children?: React.ReactNode;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  onSelect?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  className?: string;
}

export const DropdownMenuCheckboxItem = React.forwardRef<HTMLElement, DropdownMenuCheckboxItemProps>(
  ({ className, children, checked, onCheckedChange, onSelect, disabled, ...props }, ref) => (
    <AstryxDropdownMenuCheckboxItem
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
      className={cn('menu-row', className)}
      {...props}
    />
  ),
);
DropdownMenuCheckboxItem.displayName = 'DropdownMenuCheckboxItem';

export interface DropdownMenuRadioGroupProps {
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

export const DropdownMenuRadioGroup = React.forwardRef<HTMLDivElement, DropdownMenuRadioGroupProps>(
  ({ className, children, value, onValueChange, label, ...props }, ref) => (
    <AstryxDropdownMenuRadioGroup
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
    </AstryxDropdownMenuRadioGroup>
  ),
);
DropdownMenuRadioGroup.displayName = 'DropdownMenuRadioGroup';

export interface DropdownMenuRadioItemProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick'> {
  children?: React.ReactNode;
  value: string;
  onSelect?: (event: React.MouseEvent) => void;
  disabled?: boolean;
  className?: string;
}

export const DropdownMenuRadioItem = React.forwardRef<HTMLElement, DropdownMenuRadioItemProps>(
  ({ className, children, value, onSelect, disabled, ...props }, ref) => (
    <AstryxDropdownMenuRadioItem
      ref={ref as React.Ref<HTMLElement>}
      value={value}
      label={menuRowLabel(children)}
      isDisabled={disabled}
      onClick={(event) => {
        onSelect?.(event);
      }}
      className={cn('menu-row', className)}
      {...props}
    />
  ),
);
DropdownMenuRadioItem.displayName = 'DropdownMenuRadioItem';

export interface DropdownMenuLabelProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  inset?: boolean;
  className?: string;
}

/**
 * 分组标题 —— **astryx 没有等价物**（它的 `DropdownMenuGroup` 用 `title`
 * 当可访问名，不是这一格）⇒ ⇒ 这一格是**纯展示** ⇒ ⇒ 直接用 div（不引任何库）。
 */
export const DropdownMenuLabel = React.forwardRef<HTMLDivElement, DropdownMenuLabelProps>(
  ({ className, children, inset, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('menu-label', inset && 'pl-8', className)}
      {...props}
    >
      {children}
    </div>
  ),
);
DropdownMenuLabel.displayName = 'DropdownMenuLabel';

export const DropdownMenuSeparator = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { className?: string }
>(({ className, ...props }, ref) => (
  <AstryxDropdownMenuDivider
    ref={ref as React.Ref<HTMLDivElement>}
    className={cn('menu-separator', className)}
    {...props}
  />
));
DropdownMenuSeparator.displayName = 'DropdownMenuSeparator';

export const DropdownMenuShortcut = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement> & { className?: string }
>(({ className, ...props }, ref) => (
  <span
    ref={ref}
    {...{ [MENU_SHORTCUT_MARK]: '' }}
    className={cn(MENU_SHORTCUT_CLASS, className)}
    {...props}
  />
));
DropdownMenuShortcut.displayName = 'DropdownMenuShortcut';

export const DropdownMenuGroup = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode; className?: string }
>(({ className, children, ...props }, ref) => (
  <AstryxDropdownMenuGroup ref={ref as React.Ref<HTMLDivElement>} className={className} {...props}>
    {children}
  </AstryxDropdownMenuGroup>
));
DropdownMenuGroup.displayName = 'DropdownMenuGroup';

/** portal —— astryx 的菜单本来就 portal 到浮层层 ⇒ ⇒ 这一格是**空壳**（不引任何库）。 */
export function DropdownMenuPortal({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

export interface DropdownMenuSubProps {
  children?: React.ReactNode;
}

/**
 * 子菜单 —— Radix 拆成 Sub / SubTrigger / SubContent 三件，
 * astryx 是**一个组件**（行 ＋ 它的子行）⇒ ⇒ 这里把三件收拢：
 * SubTrigger 的 children 当标签，SubContent 的 children 当子菜单的行。
 *
 * ⚠️ **子菜单那一层的表面**：astryx 的 flyout 是它内部画的 ⇒ ⇒ 没有类名钩子
 *   ⇒ ⇒ menus.css 用结构选择器 `[popover] > [role='menu']` 兜住
 *   ⇒ ⇒ 右键菜单与子菜单**共用同一条表面规则**（同一把尺）。
 */
export function DropdownMenuSub({ children }: DropdownMenuSubProps) {
  const triggerEl = findChildByType(children, DropdownMenuSubTrigger);
  const contentEl = findChildByType(children, DropdownMenuSubContent);
  const triggerProps = (triggerEl?.props ?? {}) as { children?: React.ReactNode; className?: string };
  const contentProps = (contentEl?.props ?? {}) as { children?: React.ReactNode };

  return (
    <AstryxDropdownMenuSubMenu
      label={menuRowLabel(triggerProps.children)}
      className={cn('menu-row', triggerProps.className)}
    >
      {contentProps.children}
    </AstryxDropdownMenuSubMenu>
  );
}

export const DropdownMenuSubTrigger = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode; inset?: boolean; className?: string }
>(({ className, children, inset: _inset, ...props }, ref) => (
  <div ref={ref} className={cn('menu-row', className)} {...props}>
    {children}
  </div>
));
DropdownMenuSubTrigger.displayName = 'DropdownMenuSubTrigger';

export const DropdownMenuSubContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode; className?: string }
>(({ className, children, ...props }, ref) => (
  <div ref={ref} className={cn('menu-row', className)} {...props}>
    {children}
  </div>
));
DropdownMenuSubContent.displayName = 'DropdownMenuSubContent';
