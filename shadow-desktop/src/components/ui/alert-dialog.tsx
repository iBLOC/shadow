import * as React from 'react';
import { Dialog as AstryxDialog } from '@astryxdesign/core/Dialog';

import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';
import { findChildByType, findDescendantByType, resolveOverlayWidth } from './overlay-adapter';

/* ============================================================
 * 确认框（alertdialog）—— **底座＝astryx Dialog**（2026-12-20 组件库统一那一刀）
 * ============================================================
 *
 * ⚠️ **为什么底座是 astryx 的 Dialog，而不是 astryx 的 AlertDialog**：
 *   astryx 0.7.17 的 `AlertDialog` 收的是 **`title: string` ＋
 *   `description: string` ＋ `actionLabel` ＋ `cancelLabel`**，
 *   **没有 children 槽** ⇒ ⇒ 它装不下本仓确认框的**正文**
 *   （GlobalErrorDialog 要显示错误消息／堆栈／时间戳／UA）
 *   ⇒ ⇒ 用它就等于**把正文删掉**。
 *   ⇒ ⇒ 所以底座取 astryx 的 `Dialog`（有 children 槽），
 *      **语义**按 WAI-ARIA APG 的 alertdialog 图案自己接：
 *        · `role="alertdialog"`（astryx 的 Dialog 在 `purpose="required"`
 *          时会自动加这个 role，但我们**要 Esc 能取消** ⇒ ⇒ 走
 *          `purpose="form"`（点遮罩不关、Esc 能关）＋ 自己把 role 设上）；
 *        · `aria-labelledby` 指向标题、`aria-describedby` 指向描述；
 *        · 初始焦点落在 **Cancel**（最不危险的那个按钮，APG 的要求）
 *          ⇒ ⇒ 用 `data-autofocus` 标它（astryx 认这个标记）。
 *
 * ⚠️ **为什么原来是 Radix**：2026-07-15 那一刀把菜单／浮层做成 Radix 底座，
 *   当时的理由是「astryx 的阴影走它自己的 --shadow-low/med/high ⇒ 第二套
 *   真相源」⇒ ⇒ **2026-12-16 这个理由已被消掉**（astryx 那三个 token 现在
 *   是我们 elevation 令牌的**别名**，见 src/styles/astryxTheme.ts）
 *   ⇒ ⇒ 这一族也就可以回到组件库。
 *
 * ⚠️ **API 形状不变**：两个调用点（GlobalErrorDialog／MotionLibraryPage）
 *   用的是 Radix 形状 ⇒ ⇒ 这里把形状适配到 astryx ⇒ ⇒ 调用点零改动。
 * ============================================================ */

interface AlertContextValue {
  titleId: string;
  descriptionId: string;
  hasTitle: boolean;
  hasDescription: boolean;
  close: () => void;
}

const AlertContext = React.createContext<AlertContextValue | null>(null);

function useAlertContext(component: string): AlertContextValue {
  const ctx = React.useContext(AlertContext);
  if (!ctx) {
    throw new Error(`<${component}> 必须在 <AlertDialog> 内部使用`);
  }
  return ctx;
}

export interface AlertDialogProps {
  children?: React.ReactNode;
  /** 受控开合（Radix 语义：给了就受控，不给就自己管）。 */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 面板宽度（数字＝像素，字符串＝原样）。 */
  width?: number | string;
  className?: string;
  id?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

export function AlertDialog({
  children,
  open,
  defaultOpen,
  onOpenChange,
  width,
  className,
  ...rest
}: AlertDialogProps) {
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

  const contentEl = findChildByType(children, AlertDialogContent);
  const contentProps = (contentEl?.props ?? {}) as unknown as {
    children?: React.ReactNode;
    className?: string;
    width?: number | string;
    id?: string;
    'aria-label'?: string;
    'data-testid'?: string;
  };

  const titleEl = findDescendantByType(contentProps.children, AlertDialogTitle);
  const descEl = findDescendantByType(contentProps.children, AlertDialogDescription);

  const titleId = React.useId();
  const descriptionId = React.useId();

  const ctx = React.useMemo<AlertContextValue>(
    () => ({
      titleId,
      descriptionId,
      hasTitle: !!titleEl,
      hasDescription: !!descEl,
      close: () => handleOpenChange(false),
    }),
    [titleId, descriptionId, titleEl, descEl, handleOpenChange],
  );

  // ⚠️ **关着就不渲染**（与 Radix 那版同口径）。
  if (!isOpen) return null;

  return (
    <AlertContext.Provider value={ctx}>
      <AstryxDialog
        isOpen={isOpen}
        onOpenChange={handleOpenChange}
        /**
         * ⚠️ `purpose="form"` —— **点遮罩不许关、Esc 能关**
         *   （APG alertdialog：Esc 取消；Radix AlertDialog 同样不许点遮罩关）。
         */
        purpose="form"
        role="alertdialog"
        width={
          contentProps.width ??
          width ??
          resolveOverlayWidth(contentProps.className) ??
          'min(32rem, calc(100vw - 2rem))'
        }
        className={cn('dialog-surface alert-dialog-surface', contentProps.className, className)}
        aria-labelledby={ctx.hasTitle ? titleId : undefined}
        aria-describedby={ctx.hasDescription ? descriptionId : undefined}
        aria-label={contentProps['aria-label'] ?? rest['aria-label']}
        id={contentProps.id ?? rest.id}
        data-testid={contentProps['data-testid'] ?? rest['data-testid']}
      >
        {contentProps.children}
      </AstryxDialog>
    </AlertContext.Provider>
  );
}

export interface AlertDialogTriggerProps {
  children?: React.ReactNode;
  asChild?: boolean;
  className?: string;
}

/** 触发器 —— 仓里**没有产品调用点**（只有 barrel 转出）⇒ ⇒ 保留能用的实现。 */
export function AlertDialogTrigger({ children, asChild: _asChild, className }: AlertDialogTriggerProps) {
  return (
    <button type="button" className={className}>
      {children}
    </button>
  );
}

export interface AlertDialogContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  className?: string;
  /** 面板宽度（覆盖 Root 的 width）。 */
  width?: number | string;
}

/** 内容层 —— **由 Root 接管**（props 与 children 交给 astryx 的 Dialog）。 */
export function AlertDialogContent(_props: AlertDialogContentProps) {
  return null;
}

export interface AlertDialogHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function AlertDialogHeader({ className, ...props }: AlertDialogHeaderProps) {
  return (
    <div
      className={cn('flex flex-col space-y-2 text-center sm:text-left', className)}
      {...props}
    />
  );
}

export interface AlertDialogFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function AlertDialogFooter({ className, ...props }: AlertDialogFooterProps) {
  return (
    <div
      className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)}
      {...props}
    />
  );
}

export interface AlertDialogTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  children?: React.ReactNode;
}

/** 标题 —— **带 id**（确认框的 `aria-labelledby` 指向它）。 */
export function AlertDialogTitle({ className, ...props }: AlertDialogTitleProps) {
  const ctx = useAlertContext('AlertDialogTitle');
  return (
    <h2
      id={ctx.titleId}
      className={cn('text-lg font-semibold', className)}
      {...props}
    />
  );
}

export interface AlertDialogDescriptionProps extends React.HTMLAttributes<HTMLParagraphElement> {
  children?: React.ReactNode;
}

/** 描述 —— **带 id**（确认框的 `aria-describedby` 指向它）。 */
export function AlertDialogDescription({ className, ...props }: AlertDialogDescriptionProps) {
  const ctx = useAlertContext('AlertDialogDescription');
  return (
    <p
      id={ctx.descriptionId}
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export interface AlertDialogActionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
}

/**
 * 确认按钮 —— **点完就关**（Radix 的 AlertDialogAction 也是这样：
 * 触发用户的 onClick 之后自动关闭）。
 */
export function AlertDialogAction({ className, children, onClick, ...props }: AlertDialogActionProps) {
  const ctx = useAlertContext('AlertDialogAction');
  return (
    <button
      type="button"
      className={cn(buttonVariants(), className)}
      onClick={(event) => {
        onClick?.(event);
        ctx.close();
      }}
      {...props}
    >
      {children}
    </button>
  );
}

export interface AlertDialogCancelProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
}

/**
 * 取消按钮 —— 点了就关，不触发任何用户回调（Radix 同口径）。
 * ⚠️ **`data-autofocus`**：APG 要求初始焦点落在**最不危险**的那个按钮上
 *   ⇒ ⇒ 标它 ⇒ astryx 会把初始焦点放过来。
 */
export function AlertDialogCancel({ className, children, ...props }: AlertDialogCancelProps) {
  const ctx = useAlertContext('AlertDialogCancel');
  return (
    <button
      type="button"
      data-autofocus
      className={cn(buttonVariants({ variant: 'outline' }), 'mt-2 sm:mt-0', className)}
      onClick={ctx.close}
      {...props}
    >
      {children}
    </button>
  );
}

/** portal —— astryx 的对话框自己进顶层（top layer）⇒ ⇒ 这一格是**空壳**。 */
export function AlertDialogPortal({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

/** 遮罩 —— 原生 `<dialog>` 的 `::backdrop` 由浏览器画 ⇒ ⇒ **空壳**。 */
export function AlertDialogOverlay(_props: React.HTMLAttributes<HTMLDivElement>) {
  return null;
}
