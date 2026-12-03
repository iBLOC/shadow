/**
 * 设置页的**唯一**卡片皮 —— 设置页里的每一张卡都用它。
 *
 * ## 为什么要有这一个
 *
 * ⚠️ 2026-12-04 之前，设置页上**同时**长着三套皮：
 *   ① 页内私有的 `SettingsCard`（有头栏、有 body、`p-5`）；
 *   ② 页内另一处手写的 `rounded-lg border…p-4` ＋ 内联 `h3`（零信任卡／
 *      后台常驻卡／supervisor／agent-search）；
 *   ③ `components/ui` 的 `Card` 族（记忆三卡）。
 *
 * ⇒ ⇒ 用户看到的「卡片样式混乱」不是错觉 —— 三套皮真的同时在屏上。
 * ⇒ ⇒ 现在**只有这一套**：根是设计系统的 `Card`（solid 档 ⇒ 与设置页
 *   原本那张卡的底色一致），头栏／body 的间距也**只有一处**定义。
 *
 * ## 它长什么样（各部分都是**固定的**）
 *
 * · 头栏：图标 ｜ 标题（+徽章）｜ 说明 —— 底边一条分隔线；
 * · body：`p-5`；
 * · footer（可选）：一条压深的条（右下角放计数／刷新那一族）。
 *
 * ⚠️ **不许**在调用处再手写 `rounded-lg border…` —— 那就是「又长一套皮」
 * 回到今天的老毛病。
 *
 * ## 为什么记忆三卡也换过来了
 *
 * 它们原来用的是 `components/ui` 的 `Card` 族（第三套皮），而且标题用的是
 * `CardTitle`（`text-2xl`）—— 与其余设置卡（`text-sm`）差了一个字号档。
 * ⇒ ⇒ 换皮**不动行为**：那三张卡的判据只钉**行为**（打字确认、失败条数、
 * 读不到 ≠ 没配过），没有一条钉皮相。
 */

import type { ReactNode } from 'react';
import { Card } from '../ui';
import { cn } from '../../lib/utils';

export interface SettingsCardProps {
  /** 标题（可空 —— 空 ⇒ 不画头栏）。 */
  title?: ReactNode;
  /** 头栏里标题下面那一句说明。 */
  description?: ReactNode;
  /** 头栏最左边的图标。 */
  icon?: ReactNode;
  /** 标题右边那一枚徽章（状态）。 */
  badge?: ReactNode;
  /** 底部那一条（计数／刷新／次要动作）。 */
  footer?: ReactNode;
  children?: ReactNode;
  /** 根节点的额外类（间距／危险色描边…）。 */
  className?: string;
  /** body 的额外类。 */
  bodyClassName?: string;
  /** 头栏的额外类。 */
  headerClassName?: string;
  /** 根节点的 `data-testid`（保留各卡原有的锚点）。 */
  testId?: string;
}

/**
 * 设置页的卡片 —— **唯一**的那一张皮。
 *
 * ⚠️ `data-settings-card` 是这张皮的**机器可判**锚点（测试钉它：
 * 「这张卡用的是共享皮」必须能判，不能靠看类名）。
 */
export function SettingsCard({
  title,
  description,
  icon,
  badge,
  footer,
  children,
  className,
  bodyClassName,
  headerClassName,
  testId,
}: SettingsCardProps) {
  const hasHeader =
    title !== undefined && title !== null
      ? true
      : icon !== undefined && icon !== null
        ? true
        : badge !== undefined && badge !== null
          ? true
          : description !== undefined && description !== null;

  return (
    <Card
      variant="solid"
      data-settings-card=""
      data-testid={testId}
      className={cn('overflow-hidden border-border', className)}
    >
      {hasHeader && (
        <div
          className={cn(
            'flex items-center gap-3 border-b border-border px-5 py-4',
            headerClassName,
          )}
        >
          {icon !== undefined && icon !== null && (
            <span className="shrink-0 text-muted-foreground">{icon}</span>
          )}
          <div className="min-w-0 flex-1">
            {title !== undefined && title !== null && (
              typeof title === 'string' ? (
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
              ) : (
                <div className="text-sm font-semibold text-foreground">{title}</div>
              )
            )}
            {description !== undefined && description !== null && (
              <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
            )}
          </div>
          {badge !== undefined && badge !== null && (
            <div className="shrink-0">{badge}</div>
          )}
        </div>
      )}
      {/* ⚠️ **没有内容时不画 body** —— 否则一张只有标题的卡会多出一圈空 padding */}
      {children !== undefined && children !== null && (
        <div className={cn('p-5', bodyClassName)}>{children}</div>
      )}
      {footer !== undefined && footer !== null && (
        <div className="border-t border-border bg-muted/30 px-5 py-3">{footer}</div>
      )}
    </Card>
  );
}

export interface SettingRowProps {
  label: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}

/**
 * 卡里的一行 —— 左边是名，右边是控件。
 *
 * ⚠️ 跟 `SettingsCard` 同宗：**只有这一处**定义「一行」长什么样。
 */
export function SettingRow({ label, description, children }: SettingRowProps) {
  return (
    <div className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
      <div>
        <div className="text-sm font-medium text-foreground">{label}</div>
        {description && (
          <div className="mt-0.5 text-xs text-muted-foreground">{description}</div>
        )}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
