"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const labelVariants = cva(
  "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
)

/**
 * 表单标签 —— **2026-12-16：底座从 Radix 换成原生 label 元素**。
 *
 * ## 为什么
 *
 * 用户裁定：**astryx 是桌面端默认组件库，其他组件库要及时清掉**。
 * `@radix-ui/react-label` 只提供一件事：渲染一个 label 元素（外加一个
 * 「点标签时不选中文字」的小处理）⇒ ⇒ 为了这一件事留一整个组件库不划算
 * ⇒ ⇒ 原生 label 就是这件事的正解（htmlFor 关联是 HTML 规范本身）。
 *
 * ⚠️ **astryx 没有独立的 Label 原语** —— 它把标签做成了 Field / TextInput
 * 的一部分（FieldLabel），即「标签必须与输入框同生共死」
 * ⇒ ⇒ 而我们的 Label 是**独立使用**的（PreviewsPage / WorkflowStudioPage /
 * ClientToolForm / PreviewPane / ModelSetupDialog 等处与输入框分开用）
 * ⇒ ⇒ 用 Field 那套会把 DOM 结构一起改掉 ⇒ ⇒ 原生 label 是最小且正确的落法。
 */
const Label = React.forwardRef<
  HTMLLabelElement,
  React.ComponentPropsWithoutRef<"label"> &
    VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(labelVariants(), className)}
    {...props}
  />
))
Label.displayName = "Label"

export { Label }
