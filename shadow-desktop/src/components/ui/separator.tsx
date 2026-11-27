import * as React from "react";
import { Divider as AstryxDivider } from "@astryxdesign/core/Divider";
import { cn } from "@/lib/utils";

/**
 * 分隔线 —— **底层换成 astryx `Divider`**（B3 第 2 格，2026-11-27）。
 *
 * ## 映射
 *
 * | 我们（Radix 形状） | astryx |
 * |---|---|
 * | `orientation` | `orientation`（逐字同语义） |
 * | `className` | `className`（`my-6` 这类间距照常生效） |
 * | `decorative` | 接受但**不递** —— astryx `Divider` 是纯表现组件，没有语义角色开关 |
 * | 其余 Radix props | 接受但**不递**（5 个调用点没有一个用到） |
 *
 * 判据见 `tests/components/astryxDelegation.test.tsx`（B3 委托进度表第 2 格）。
 */
const Separator = React.forwardRef<
  HTMLDivElement,
  {
    className?: string;
    orientation?: "horizontal" | "vertical";
    /** ⚠️ 仅为调用点兼容保留 —— astryx `Divider` 恒为表现组件。 */
    decorative?: boolean;
  }
>(({ className, orientation = "horizontal", decorative: _decorative }, ref) => (
  <AstryxDivider
    ref={ref}
    orientation={orientation}
    className={cn(
      "shrink-0",
      orientation === "horizontal" ? "h-[1px] w-full" : "h-full w-[1px]",
      className,
    )}
  />
));
Separator.displayName = "Separator";

export { Separator };
