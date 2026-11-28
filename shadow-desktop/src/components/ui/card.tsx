import * as React from "react"
import { Card as AstryxCard } from "@astryxdesign/core/Card"

import { cn } from "@/lib/utils"

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated' | 'outlined' | 'interactive' | 'solid'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  hover?: boolean
}

/**
 * ⚠️ **2026-11-28：Card 根换成 astryx `Card`（D3，同 Button/Badge 的「保 API 委托」）。**
 *
 * ① **选 `transparent` ＋ `padding={0}`** —— astryx 的 default 档自己画背景与边框
 *    （且「边框宽度从 padding 里扣」的几何），而我们的背景语义是 `glass`／`bg-card`
 *    ⇒ 选透明壳让背景完全由我们的类决定，零双重描边。
 * ② **几何逐字钉回** —— astryx 容器规则是 ID 级 specificity（`:not(#\#)` 族），
 *    工具类压不过 ⇒ index.css 里 `.astryx-card` 无层 + `!important` 钉 padding/overflow
 *    （同 Button 的内层 span 修法）。
 * ③ **padding prop 照旧接受** —— 原实现里它根本没应用（padding 住在
 *    Header/Content/Footer 那一格），委托后行为逐字一致。
 */
const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant = 'default', padding = 'md', hover, ...props }, ref) => (
    <AstryxCard
      ref={ref as React.Ref<HTMLDivElement>}
      variant="transparent"
      padding={0}
      className={cn(
        // `glass` = 半影层：模糊 + 半透明白。与移动端 GlassCard 同一套语义。
        // `solid` 保留原来的实心卡（bg-card），供需要高对比承托的区域使用。
        "astryx-card rounded-lg border text-card-foreground shadow-sm",
        variant === 'solid' ? 'bg-card' : 'glass',
        variant === 'elevated' && 'shadow-lg',
        variant === 'outlined' && 'border-2',
        variant === 'interactive' && 'cursor-pointer hover:shadow-md transition-shadow',
        hover && 'hover:shadow-md',
        className
      )}
      {...props}
    />
  )
)
Card.displayName = "Card"

interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

const CardHeader = React.forwardRef<HTMLDivElement, CardHeaderProps>(
  ({ className, padding = 'md', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-col space-y-1.5 p-6",
        padding === 'none' && 'p-0',
        padding === 'sm' && 'p-3',
        padding === 'lg' && 'p-8',
        className
      )}
      {...props}
    />
  )
)
CardHeader.displayName = "CardHeader"

const CardTitle = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "text-2xl font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
))
CardTitle.displayName = "CardTitle"

const CardDescription = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
CardDescription.displayName = "CardDescription"

interface CardContentProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

const CardContent = React.forwardRef<HTMLDivElement, CardContentProps>
  (({ className, padding = 'md', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "p-6 pt-0",
        padding === 'none' && 'p-0',
        className
      )}
      {...props}
    />
  ))
CardContent.displayName = "CardContent"

interface CardFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

const CardFooter = React.forwardRef<HTMLDivElement, CardFooterProps>(
  ({ className, padding = 'md', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex items-center p-6 pt-0",
        padding === 'none' && 'p-0',
        className
      )}
      {...props}
    />
  )
)
CardFooter.displayName = "CardFooter"

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }
