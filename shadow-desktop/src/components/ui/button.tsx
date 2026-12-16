import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { Button as AstryxButton } from "@astryxdesign/core/Button"

import { cn } from "@/lib/utils"
import { Slot } from "./slot"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        success: "bg-green-600 text-white hover:bg-green-700",
        warning: "bg-amber-500 text-white hover:bg-amber-600",
        info: "bg-blue-500 text-white hover:bg-blue-600",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
  icon?: React.ReactNode
  iconPosition?: 'left' | 'right'
  fullWidth?: boolean
}

/**
 * 我们 11 个 variant 到 astryx 四个原生 variant 的映射 ——
 * 只作**语义底座**：视觉由下面的 CVA 类全量覆盖（utilities 层强于
 * astryx-base ⇒ 逐字不变）。astryx 没有的 variant 落到最近邻。
 */
const VARIANT_TO_ASTRYX: Record<string, 'primary' | 'secondary' | 'destructive' | 'ghost'> = {
  default: 'primary',
  primary: 'primary',
  destructive: 'destructive',
  danger: 'destructive',
  secondary: 'secondary',
  ghost: 'ghost',
  outline: 'secondary',
  link: 'ghost',
  success: 'primary',
  warning: 'primary',
  info: 'primary',
}

const SIZE_TO_ASTRYX: Record<string, 'sm' | 'md' | 'lg'> = {
  default: 'md',
  sm: 'sm',
  lg: 'lg',
  icon: 'md',
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading, icon, iconPosition = 'left', fullWidth, children, disabled, ...props }, ref) => {
    /**
     * ⚠️ **2026-11-28：本体换成 astryx `Button`**（用户指令：尽量使用 astryx
     * ＋ 保持原有状态 ＋ 主题正常 ＋ 无样式问题）。三格保证：
     *
     * ① **零视觉变化** —— `className` 全量带上 CVA 类（含调用点的 className）
     *    ⇒ 我们的 utilities 层**强于** astryx-base（层序在 index.css 钉过）
     *    ⇒ padding/height/bg/radius/text 全部由我们的类决定 ⇒ 与从前逐字一致。
     * ② **主题照常** —— `bg-primary` 读我们的 `--primary`（themeStore 随
     *    accentSeed 派生）；astryx 的 `--color-accent` 也已接同一 seed
     *    （见 themeStore.applyAppearance）⇒ 两个体系同一个主题色。
     * ③ **API 不变** —— children/icon/loading/asChild/fullWidth 全部保留；
     *    astryx 渲染 `children ?? label` ⇒ 我们的 children（icon＋文本混合）
     *    原样进按钮，`label` 只作可访问名兜底。
     *
     * asChild 例外：7 个调用点（Link 包装等）—— astryx 的 as 语义与
     *      * 「把 props 铺到子元素上」不同 ⇒ 这 7 处保持原 Slot 路径（仍是 CVA 类）。
     * ⚠️ **2026-12-16**：那个 Slot 从 @radix-ui/react-slot 换成本仓自己的
     * ./slot（语义逐字一致：className 合并、事件先跑子元素、
     * preventDefault 则不跑我们的）⇒ ⇒ 少一个组件库。
     */
    if (asChild) {
      const Comp = Slot
      // ⚠️ `disabled` 已在顶部解构 ⇒ props 里没有它（Slot 也不认它——
      //    Link 场景本来就是 no-op）⇒ 直接展开即可。
      return (
        <Comp
          className={cn(buttonVariants({ variant, size, className }), fullWidth && "w-full", (loading || disabled) && "cursor-not-allowed")}
          ref={ref}
          {...props}
        >
          {children}
        </Comp>
      )
    }

    // 内容组合与从前逐字一致（loading spinner ＋ icon 位置）
    const content = loading ? (
      <>
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {children}
      </>
    ) : icon && iconPosition === 'left' ? (
      <>
        {icon}
        {children}
      </>
    ) : (
      <>
        {children}
        {icon}
      </>
    )

    // ⚠️ **label 解析**（2026-11-28 修）：astryx 在 children≠label 时会用
    //    `aria-label={label}` **覆盖**调用方的 aria-label（spread 在后）
    //    ⇒ label 必须解析对：children 是纯文本用它；否则用**调用方的
    //    aria-label**（X 图标钮那一族靠它）；都没有才落空串。
    const { 'aria-label': callerAriaLabel, ...restProps } = props
    const resolvedLabel =
      typeof children === 'string' ? children : callerAriaLabel ?? ''

    return (
      <AstryxButton
        ref={ref}
        variant={VARIANT_TO_ASTRYX[variant ?? 'default'] ?? 'primary'}
        size={SIZE_TO_ASTRYX[size ?? 'default'] ?? 'md'}
        isDisabled={disabled || loading}
        /** ⚠️ **原生 disabled 也要带上** —— astryx 自己只用 aria-disabled＋
         *    点击拦截；原生属性才是「表单里 Enter 不再提交」的那道闸。
         *    两个都给 ⇒ DOM 语义与从前一致（toBeDisabled 判据也认它）。 */
        disabled={disabled || loading}
        label={resolvedLabel}
        className={cn(buttonVariants({ variant, size }), fullWidth && "w-full", (loading || disabled) && "cursor-not-allowed", className)}
        {...restProps}
      >
        {content}
      </AstryxButton>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
