import * as React from "react"
import * as SelectPrimitive from "@radix-ui/react-select"
import { Check, ChevronDown, ChevronUp } from "lucide-react"

import { cn } from "@/lib/utils"

/* ============================================================
 * 下拉选择（Select）—— **Radix 底座（保留）＋ 菜单语言＝styles/menus.css**
 * ============================================================
 *
 * ⚠️ **为什么底座还是 Radix**（2026-12-20 重新实读 @astryxdesign/core
 *   0.7.17 的导出表，**逐条核过**，不是抄旧结论）：
 *
 *   ① astryx 0.7.17 **确实没有** Select／Listbox 这个名字的子路径 ——
 *      但它**有**四个单选/多选相关的原语：`Selector`（单选）、
 *      `ComplexSelector`、`MultiSelector`（多选）、以及 `RadioList`／
 *      `CheckboxList`（成组的单选/复选）⇒ ⇒ 「astryx 没有等价物」这句
 *      **不准确**，不能这么写。
 *
 *   ② 那为什么还是**不换**？—— 三条**实测**理由（不是「懒得改」）：
 *      **❶ 选项是组件库画的，属性透不过去** —— `Selector` 的选项来自
 *         `options: SelectorOption[]` 这个**数据数组** ⇒ ⇒ 每一枚选项
 *         的 DOM 由组件库生成 ⇒ ⇒ **没有**逐项 `data-*` 的透传口 ⇒ ⇒
 *         本仓的 `native-select.tsx`（18 处原生 select 的适配层）与
 *         e2e 判据**都靠 `data-value` 读真值**（见该文件头「为什么值要
 *         挂到 DOM 上」）⇒ ⇒ 换过去 ⇒ ⇒ 那条契约当场断 ⇒ ⇒ 必须连
 *         判据一起重写。
 *      **❷ API 形状不同** —— 组件库那份是**数据驱动**（options 数组），
 *         本仓是**子元素驱动**（`<SelectItem value=…>`）⇒ ⇒ 要做适配层
 *         就得把子元素解析成数组；再叠上**原生 select 的语义**
 *         （optgroup／空串 value／disabled／`onChange(e.target.value)`）
 *         ⇒ ⇒ 那一层适配的复杂度与「组件库统一」的方向相反。
 *      **❸ 形状不是「菜单面」** —— `Selector` 是**字段型**控件
 *         （label／description／status／可选的搜索行），面板几何与
 *         `styles/menus.css` 那把尺（`.menu-surface` ＋ `[role=listbox]`）
 *         不是同一套 ⇒ ⇒ 换过去 ⇒ ⇒ 「四个菜单面共用一把尺」这条已验收
 *         的契约要重新推导（六个菜单面的真渲染读数也要重取）。
 *
 *   ⇒ ⇒ **结论**：底座保留 `@radix-ui/react-select` —— 它是本仓**唯一**
 *      剩下的 Radix 包（dialog／alert-dialog 已在 2026-12-20 换成 astryx）；
 *      而**长相**与其它三个菜单面共用 styles/menus.css 那把尺
 *      （表面／行／分隔线／行高／内边距／滚动）。
 *   ⇒ ⇒ 不引第二套 UI 框架（astryx ＋ Tailwind ＋ 这一处 Radix）。
 *   ⇒ ⇒ **后续刀的范围**（要换的话，四件事一起做，缺一件就是半拉子）：
 *      ① 选项级 `data-value` 的替代抓手；② 9 个 `Select` 调用点 ＋ 18 个
 *      `NativeSelect` 调用点的形状迁移；③ 四个菜单面那把尺的重新推导；
 *      ④ 六个菜单面的真渲染读数重取（宽度／阴影／滚动条）。
 * ============================================================ */

const Select = SelectPrimitive.Root

const SelectGroup = SelectPrimitive.Group

const SelectValue = SelectPrimitive.Value

const SelectTrigger = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={cn(
      "flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background data-[placeholder]:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1",
      className
    )}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="h-4 w-4 opacity-50" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
))
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName

const SelectScrollUpButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton
    ref={ref}
    className={cn(
      "flex cursor-default items-center justify-center py-1",
      className
    )}
    {...props}
  >
    <ChevronUp className="h-4 w-4" />
  </SelectPrimitive.ScrollUpButton>
))
SelectScrollUpButton.displayName = SelectPrimitive.ScrollUpButton.displayName

const SelectScrollDownButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton
    ref={ref}
    className={cn(
      "flex cursor-default items-center justify-center py-1",
      className
    )}
    {...props}
  >
    <ChevronDown className="h-4 w-4" />
  </SelectPrimitive.ScrollDownButton>
))
SelectScrollDownButton.displayName =
  SelectPrimitive.ScrollDownButton.displayName

const SelectContent = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = "popper", ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      /**
       * ⚠️ **表面**：`menu-surface` ＝ 菜单语言里那一个盒子
       *   （底色／圆角／内边距 —— styles/menus.css；**投影** —— styles/overlays.css
       *   ① 那条**全仓唯一**的浮层投影规则）。
       *   ⚠️ **2026-12-24（浮层阴影单一来源那一刀）**：这里**不再**写
       *   `shadow-overlay`（Tailwind 那个工具类会把同一个令牌包成
       *   `--tw-shadow` ＋ 四道透明层 ⇒ ⇒ 同一个令牌两种计算值）
       *   ⇒ ⇒ 浮层投影在全仓只有**一个出处**（闸 R14／R15 盯着这一格）。
       *   ⚠️ **不许带裸 `border` 类**：裸 border 只给宽度不给颜色 ⇒ ⇒ 暗色下
       *   是一道近白描边（闸 R10 盯着这一格）。
       */
      className={cn(
        "menu-surface relative z-50 max-h-[--radix-select-content-available-height] min-w-[var(--menu-surface-min-width)] overflow-y-auto overflow-x-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-select-content-transform-origin]",
        position === "popper" &&
          "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
        className
      )}
      position={position}
      {...props}
    >
      <SelectScrollUpButton />
      {/* ⚠️ 内边距归表面（4px）⇒ ⇒ 这一层不再自带 p-1（否则叠成 8px）。 */}
      <SelectPrimitive.Viewport
        className={cn(
          position === "popper" &&
            "h-[var(--radix-select-trigger-height)] w-full min-w-0"
        )}
      >
        {children}
      </SelectPrimitive.Viewport>
      <SelectScrollDownButton />
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
))
SelectContent.displayName = SelectPrimitive.Content.displayName

const SelectLabel = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Label
    ref={ref}
    className={cn("menu-label", className)}
    {...props}
  />
))
SelectLabel.displayName = SelectPrimitive.Label.displayName

const SelectItem = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      "menu-row relative w-full cursor-default select-none items-center outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className
    )}
    {...props}
  >
    {/* ⚠️ **勾选位是行内的一格**（不是绝对定位）⇒ ⇒ 选中与否文字都从同一处起
        （与 astryx 菜单的图标位同一把尺：16px 槽 ＋ 8px 间距）。 */}
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
      <SelectPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </SelectPrimitive.ItemIndicator>
    </span>

    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
  </SelectPrimitive.Item>
))
SelectItem.displayName = SelectPrimitive.Item.displayName

const SelectSeparator = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Separator
    ref={ref}
    className={cn("menu-separator", className)}
    {...props}
  />
))
SelectSeparator.displayName = SelectPrimitive.Separator.displayName

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
}
