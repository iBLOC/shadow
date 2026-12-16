import * as React from 'react';
import { ProgressBar as AstryxProgressBar } from '@astryxdesign/core/ProgressBar';

import { cn } from '@/lib/utils';

interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: number;
  max?: number;
  /**
   * 进度条的**可访问名**（读屏念的那句）。
   * ⚠️ astryx 的 ProgressBar 把 label 列为**必填**（a11y 契约）
   * ⇒ ⇒ 这里给一个可选入口；不给时传空串 ⇒ ⇒ 与改前一致（改前也没有可访问名）。
   */
  label?: string;
}

/**
 * 进度条 —— **底层换成 astryx 的 ProgressBar**（2026-12-16）。
 *
 * ## 映射
 *
 * | 我们 | astryx |
 * |---|---|
 * | value / max | value / max（逐字同义） |
 * | className | className（落在**外层容器**；轨道是内层） |
 * | role=progressbar ＋ aria-valuenow/min/max | astryx 自带（**落在内层轨道**上） |
 * | 无可访问名 | label（可选；不给 ⇒ 空串 ⇒ 与改前同） |
 *
 * ⚠️ **DOM 的一处差异（如实记）**：改前 role=progressbar 在**根 div** 上，
 *   改后 astryx 把它放在**内层轨道**上 ⇒ ⇒ 可访问语义等价（读屏读到的是同一个
 *   进度条），但**按根节点查 role 的判据会变** ⇒ ⇒ 由判据测试盯着。
 */
export function Progress({ value = 0, max = 100, className, label, ...props }: ProgressProps) {
  return (
    <AstryxProgressBar
      value={value}
      max={max}
      label={label ?? ''}
      isLabelHidden
      variant="accent"
      className={cn(className)}
      {...props}
    />
  );
}
