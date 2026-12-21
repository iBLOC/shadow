import * as React from 'react';
import { Dialog as AstryxDialog } from '@astryxdesign/core/Dialog';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { findChildByType, findDescendantByType, resolveOverlayWidth } from './overlay-adapter';
import { Slot } from './slot';

/* ============================================================
 * 对话框 —— **底座＝astryx Dialog**（2026-12-20 组件库统一那一刀）
 * ============================================================
 *
 * ⚠️ **为什么换**（原底座是 @radix-ui/react-dialog）：
 *   ① **组件库统一**：2026-12-16 用户定「astryx 是桌面端默认组件库」⇒ ⇒
 *      这一层是最后一个还在 Radix 上的**浮层底座**（Radix Select 另有理由，
 *      见 select.tsx）⇒ ⇒ 换掉它 ⇒ ⇒ Radix 只剩一个包。
 *   ② **阴影真相源**：astryx 的 Dialog 自己画 `--shadow-high`
 *      （= 我们 elevation 令牌的别名）⇒ ⇒ 由 index.css 那条
 *      `.astryx-dialog` 规则把它**钉到浮层档**（--shadow-overlay）
 *      ⇒ ⇒ 与菜单面／其它浮层同一档 ⇒ ⇒ 不出现「两套阴影」。
 *   ③ **行为**：原生 `<dialog>` + showModal() ⇒ ⇒ 焦点陷阱／Esc／顶层
 *      （top layer）／背景 inert 由浏览器做 ⇒ ⇒ 我们不用自己维护。
 *
 * ⚠️ **为什么 API 形状不变**：仓里四个调用点
 *   （Modal／ComputerUsePendingModal／PreviewButton／
 *     AgentClarificationDialog／BindModelDialog）用的是 Radix 形状
 *   ⇒ ⇒ 这里把形状**适配**到 astryx ⇒ ⇒ 调用点零改动 ⇒ ⇒
 *   也就不碰三协议那一刀正在改的文件。
 *
 * ⚠️ **未开时不渲染**：Radix 那版关着就不在树上（测试也这么断言）
 *   ⇒ ⇒ 这里同样在 isOpen=false 时返回 null。
 *   ⚠️ 代价：astryx 的退场动画（淡出那几百毫秒）没了 ⇒ ⇒ 换来
 *   「关着就真的不在树上」这一条可断言的事实。
 * ============================================================ */

export interface DialogContextValue {
  /** 标题元素的 id —— 对话框的 `aria-labelledby` 指向它。 */
  titleId: string;
  /** 描述元素的 id —— 对话框的 `aria-describedby` 指向它。 */
  descriptionId: string;
  /** 内容里**确实有**标题／描述 ⇒ 才挂 aria（指空是 bug）。 */
  hasTitle: boolean;
  hasDescription: boolean;
  open: () => void;
  close: () => void;
}

const DialogContext = React.createContext<DialogContextValue | null>(null);

function useDialogContext(component: string): DialogContextValue {
  const ctx = React.useContext(DialogContext);
  if (!ctx) {
    throw new Error(`<${component}> 必须在 <Dialog> 内部使用`);
  }
  return ctx;
}

export interface DialogProps {
  children?: React.ReactNode;
  /** 受控开合（Radix 语义：给了就受控，不给就自己管）。 */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * **用途档**（决定谁能关它）：
   * · `info`（默认）—— Esc 与点遮罩都能关（＝老 Radix Dialog 的行为）；
   * · `form` —— 点遮罩**不**关，Esc 能关；
   * · `required` —— **都不许关**，**但组件库会强制把 role 写成
   *   `alertdialog`**（见下）⇒ ⇒ 别拿它装「普通对话框」；
   * · `blocking` —— **都不许关 ＋ role 仍是 `dialog`**（维护态弹层用）。
   *
   * ⚠️ **为什么多这一档**（2026-12-20 组件库统一那一刀的实测）：
   *   astryx 的 `<dialog>` 上那行
   *   `{...(purpose === 'required' ? {role: 'alertdialog'} : undefined)}`
   *   **排在 `{...safeProps}` 之后** ⇒ ⇒ 组件库自己写的 role **覆盖**
   *   调用点给的 role ⇒ ⇒ 「维护态弹层」若走 `required` 档，
   *   它的 role 会被**悄悄**从 `dialog` 变成 `alertdialog`
   *   ⇒ ⇒ 产品既有契约（`MemoryStorageCard` 那条用例断言
   *   `findByRole('dialog')`）就红了。
   *   ⇒ ⇒ 这一档 = **组件库的 `form` 档 ＋ 关闭请求一律吞掉**
   *   ⇒ ⇒ 净效果：Esc 不关、点遮罩不关、role 仍是 `dialog`。
   */
  purpose?: 'required' | 'form' | 'info' | 'blocking';
  /** 面板宽度（数字＝像素，字符串＝原样）。 */
  width?: number | string;
  className?: string;
  /** 右上角那个关闭按钮（Radix 那版有；确认框那一族走 AlertDialog，没有）。 */
  showClose?: boolean;
  role?: string;
  id?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

export function Dialog({
  children,
  open,
  defaultOpen,
  onOpenChange,
  purpose = 'info',
  width,
  className,
  showClose,
  role,
  ...rest
}: DialogProps) {
  const [innerOpen, setInnerOpen] = React.useState(!!defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? !!open : innerOpen;

  // ⚠️ `blocking` 档 ⇒ 组件库走 `form`（点遮罩不关）＋ 我们吞掉关闭请求
  //   （Esc 在 `form` 档是**回调式**的：组件库先 `preventDefault()` 掉原生
  //   `cancel`（浏览器不能把受控的 `<dialog>` 悄悄关掉）⇒ ⇒ 再调
  //   `onOpenChange(false)`）⇒ ⇒ 我们不往下传 ⇒ ⇒ Esc 无效。
  const isBlocking = purpose === 'blocking';
  const astryxPurpose = isBlocking ? 'form' : purpose;
  // ⚠️ `blocking` 档默认**不画**右上角那个关闭钮（维护态弹层旧版就没有）。
  const showCloseResolved = showClose ?? !isBlocking;

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      // ⚠️ `blocking` 档：**关闭请求一律吞掉**（不可关）。
      if (isBlocking) return;
      if (!isControlled) setInnerOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange, isBlocking],
  );

  // ⚠️ **子元素扫描**：拿到 DialogContent 的 props 与内容（见 overlay-adapter）。
  const contentEl = findChildByType(children, DialogContent);
  const contentProps = (contentEl?.props ?? {}) as unknown as {
    children?: React.ReactNode;
    className?: string;
    width?: number | string;
    id?: string;
    'aria-label'?: string;
    'data-testid'?: string;
  };

  // ⚠️ **标题／描述在内容里**（常常隔着一层 DialogHeader）⇒ ⇒ 递归找。
  const titleEl = findDescendantByType(contentProps.children, DialogTitle);
  const descEl = findDescendantByType(contentProps.children, DialogDescription);

  const titleId = React.useId();
  const descriptionId = React.useId();

  const ctx = React.useMemo<DialogContextValue>(
    () => ({
      titleId,
      descriptionId,
      hasTitle: !!titleEl,
      hasDescription: !!descEl,
      open: () => handleOpenChange(true),
      close: () => handleOpenChange(false),
    }),
    [titleId, descriptionId, titleEl, descEl, handleOpenChange],
  );

  // ⚠️ **关着就不渲染**（Radix 那版也是关着就不在树上）。
  if (!isOpen) return null;

  return (
    <DialogContext.Provider value={ctx}>
      <AstryxDialog
        isOpen={isOpen}
        onOpenChange={handleOpenChange}
        purpose={astryxPurpose}
        /**
         * ⚠️ **宽度**：组件库这一族按 **width** 排版（它自己的默认是 400px）
         *   ⇒ ⇒ 调用点原来那套 `max-w-*`（Radix 那版的「宽度上限」）对它
         *   **不生效** ⇒ ⇒ 这里从调用点的类名**翻译**出宽度
         *   （见 overlay-adapter 的 resolveOverlayWidth）⇒ ⇒ 调用点零改动。
         *   显式 width prop 优先于翻译结果。
         */
        width={
          contentProps.width ??
          width ??
          resolveOverlayWidth(contentProps.className) ??
          'min(32rem, calc(100vw - 2rem))'
        }
        /**
         * ⚠️ **表面类**：`dialog-surface` 是我们自己的表面钩子
         *   （index.css 里把底色／圆角／内边距／投影钉到**我们的令牌**）
         *   ⇒ ⇒ astryx 自己的表面样式（stylex，无层）压不过 ⇒ ⇒
         *   那一层在 index.css 里用 `!important` 钉。
         */
        className={cn('dialog-surface', contentProps.className, className)}
        role={isBlocking ? (role ?? 'dialog') : role}
        aria-labelledby={ctx.hasTitle ? titleId : undefined}
        aria-describedby={ctx.hasDescription ? descriptionId : undefined}
        aria-label={contentProps['aria-label'] ?? rest['aria-label']}
        id={contentProps.id ?? rest.id}
        data-testid={contentProps['data-testid'] ?? rest['data-testid']}
      >
        {contentProps.children}
        {showCloseResolved && (
          <button
            type="button"
            aria-label="Close"
            onClick={ctx.close}
            className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </AstryxDialog>
    </DialogContext.Provider>
  );
}

export interface DialogTriggerProps {
  children?: React.ReactNode;
  asChild?: boolean;
  className?: string;
}

/**
 * 触发器 —— 仓里**没有产品调用点**（只有 barrel 转出）⇒ ⇒ 保留一个
 * 能用的实现（点它就开），不引任何库。
 */
export function DialogTrigger({ children, asChild: _asChild, className }: DialogTriggerProps) {
  const ctx = React.useContext(DialogContext);
  if (!ctx) {
    return (
      <button type="button" className={className}>
        {children}
      </button>
    );
  }
  return (
    <button type="button" className={className} onClick={ctx.open}>
      {children}
    </button>
  );
}

export interface DialogContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  className?: string;
  /** 面板宽度（覆盖 Root 的 width）。 */
  width?: number | string;
}

/**
 * 内容层 —— **由 Root 接管**（props 与 children 交给 astryx 的 Dialog）。
 * ⚠️ 它本身不渲染任何东西（与 dropdown-menu 的 Content 同做法）。
 */
export function DialogContent(_props: DialogContentProps) {
  return null;
}

export interface DialogHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function DialogHeader({ className, ...props }: DialogHeaderProps) {
  return (
    <div
      className={cn('flex flex-col space-y-1.5 text-center sm:text-left', className)}
      {...props}
    />
  );
}

export interface DialogFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export function DialogFooter({ className, ...props }: DialogFooterProps) {
  return (
    <div
      className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)}
      {...props}
    />
  );
}

export interface DialogTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  children?: React.ReactNode;
  /** Radix 形状的 asChild：把 props 铺到唯一子元素上（仓里 TaskDetailDialog 用它带图标）。 */
  asChild?: boolean;
}

/**
 * 标题 —— **带 id**（对话框的 `aria-labelledby` 指向它）。
 * ⚠️ 为什么自己做标题而不直接用 astryx 的 DialogHeader：
 *   astryx 的 DialogHeader 收 `title: string`（纯字符串）⇒ ⇒ 本仓有
 *   「标题里带图标」的用法（AgentClarificationDialog 的 Brain 图标）
 *   ⇒ ⇒ 纯字符串装不下 ⇒ ⇒ 自己画标题，id 由 Root 统一发。
 */
export function DialogTitle({ className, children, asChild, ...props }: DialogTitleProps) {
  const ctx = useDialogContext('DialogTitle');
  const own = {
    id: ctx.titleId,
    className: cn('text-lg font-semibold leading-none tracking-tight', className),
    ...props,
  };
  if (asChild) {
    return <Slot {...own}>{children}</Slot>;
  }
  return <h2 {...own}>{children}</h2>;
}

export interface DialogDescriptionProps extends React.HTMLAttributes<HTMLParagraphElement> {
  children?: React.ReactNode;
  /** Radix 形状的 asChild：把 props 铺到唯一子元素上（仓里 TaskDetailDialog 用它换掉 <p>）。 */
  asChild?: boolean;
}

/** 描述 —— **带 id**（对话框的 `aria-describedby` 指向它）。 */
export function DialogDescription({ className, children, asChild, ...props }: DialogDescriptionProps) {
  const ctx = useDialogContext('DialogDescription');
  const own = {
    id: ctx.descriptionId,
    className: cn('text-sm text-muted-foreground', className),
    ...props,
  };
  if (asChild) {
    return <Slot {...own}>{children}</Slot>;
  }
  return <p {...own}>{children}</p>;
}

/** portal —— astryx 的对话框自己进顶层（top layer）⇒ ⇒ 这一格是**空壳**。 */
export function DialogPortal({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

/**
 * 遮罩 —— 原生 `<dialog>` 的 `::backdrop` 由浏览器画
 * ⇒ ⇒ 这一格是**空壳**（不引任何库）。
 */
export function DialogOverlay(_props: React.HTMLAttributes<HTMLDivElement>) {
  return null;
}

/** 关闭按钮 —— 走 context 的 close（不引任何库）。 */
export function DialogClose({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const ctx = useDialogContext('DialogClose');
  return (
    <button type="button" className={className} onClick={ctx.close} {...props} />
  );
}
