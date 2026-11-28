import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Badge as AstryxBadge } from "@astryxdesign/core/Badge"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        danger: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "text-foreground",
        success: "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/20",
        warning: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/20",
        info: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/20",
        accent: "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/20",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {
  size?: 'sm' | 'md'
  dot?: boolean
  pulse?: boolean
}

/**
 * 我们 9 个 variant 到 astryx 原生 variant 的映射 —— 只作**语义底座**：
 * 视觉由 CVA 类全量覆盖（utilities 层强于 astryx-base ⇒ 逐字不变）。
 * accent 恰好有原生 purple；outline 系落 neutral。
 */
const VARIANT_TO_ASTRYX: Record<
  string,
  'neutral' | 'info' | 'success' | 'warning' | 'error' | 'purple'
> = {
  default: 'neutral',
  secondary: 'neutral',
  destructive: 'error',
  danger: 'error',
  outline: 'neutral',
  success: 'success',
  warning: 'warning',
  info: 'info',
  accent: 'purple',
}

const Badge = React.forwardRef<
  HTMLDivElement,
  BadgeProps
>(({ className, variant, size, dot, pulse, children, ...props }, ref) => {
  /**
   * ⚠️ **2026-11-28：本体换成 astryx `Badge`**（D2，用户指令同 Button）。
   * ① **零视觉变化** —— CVA 类全量带上（utilities 强于 astryx-base）；
   * ② **dot/pulse 原样** —— 我们的圆点 span 进 `label`（ReactNode）里，
   *    astryx 的截断包装不改内容；
   * ③ **标记类 `astryx-badge`** —— 内层 span 与 Button 同族会摞竖
   *    ⇒ index.css 里 `.astryx-badge > span` 压成横排（同 Button 的修法）。
   *
   * ⚠️ astryx 根元素是 **span**（我们从前是 div）—— CVA 全是 inline-flex
   *    ⇒ 布局语义不变；有判据/调用点按 div 查的话由测试结果兜。
   */
  return (
    <AstryxBadge
      ref={ref as React.Ref<HTMLSpanElement>}
      variant={VARIANT_TO_ASTRYX[variant ?? 'default'] ?? 'neutral'}
      label={
        <>
          {dot && (
            <span className={cn('mr-1.5 h-2 w-2 rounded-full bg-current', pulse && 'animate-pulse')} />
          )}
          {children}
        </>
      }
      className={cn('astryx-badge', badgeVariants({ variant }), size === 'sm' && 'text-xs px-2 py-0.5', className)}
      {...props}
    />
  )
})
Badge.displayName = "Badge"

export { Badge, badgeVariants }
