import type { ReactNode } from 'react';
import { EmptyState as AstryxEmptyState } from '@astryxdesign/core/EmptyState';
import { Button as AstryxButton } from '@astryxdesign/core/Button';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  size?: 'sm' | 'md' | 'lg';
  glass?: boolean;
  className?: string;
}

/**
 * 「空」这一格 —— **底层换成 astryx**（B3，2026-11-27）。
 *
 * ## 为什么是「保 API 的 wrapper」而不是换调用点
 *
 * 全仓 `<EmptyState …>` 有 **6 处**调用，签名已经是我们自己的产品 API
 * （`action: {label,onClick}` / `size: sm|md|lg` / `glass`）。
 * astryx 的 `EmptyState` 是 `{ title, description, icon, actions, isCompact }`
 * ⇒ ⇒ **本可以沿用**，但直接换会让 6 个调用点都要改写法。
 *
 * 这一层的选择：**保留我们的 API、内部委托给 astryx**
 * ⇒ ⇒ 调用点零改动、判据零改动，而**视觉与布局从此由 astryx 决定**
 * （这就是"统一设计语言"在这一格上的落法）。
 *
 * ## 映射表
 *
 * | 我们 | astryx |
 * |---|---|
 * | `title` | `title` |
 * | `description` | `description` |
 * | `icon` | `icon` |
 * | `action: {label,onClick}` | `actions: <Button label={label} onClick={onClick} />` |
 * | `size="sm"` | `isCompact` |
 * | `glass` | 追加玻璃类（半影层是我们的语义，astryx 没有等价物） |
 *
 * ⚠️ **`size="lg"` 没有等价物** —— astryx 只有「紧凑 / 常规」两档。
 * 这里显式接受这个差异（`lg` 走常规档，靠 `className` 放大字号），
 * 而不是假装有第三档。
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  size = 'md',
  glass,
  className,
}: EmptyStateProps) {
  return (
    <AstryxEmptyState
      title={title}
      description={description}
      icon={icon}
      isCompact={size === 'sm'}
      actions={
        action ? (
          <AstryxButton
            label={action.label}
            variant="secondary"
            onClick={action.onClick}
          />
        ) : undefined
      }
      className={cn(
        glass && 'bg-background/50 backdrop-blur-sm rounded-lg',
        size === 'lg' && 'text-lg',
        className,
      )}
    />
  );
}
