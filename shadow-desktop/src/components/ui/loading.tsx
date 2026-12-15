import { Spinner as AstryxSpinner } from '@astryxdesign/core/Spinner';
import { cn } from '@/lib/utils';

interface LoadingProps {
  size?: 'sm' | 'md' | 'lg';
  text?: string;
  fullScreen?: boolean;
  className?: string;
}

/**
 * 加载指示 —— **转圈那枚换成 astryx 的 Spinner**（2026-12-16）。
 *
 * ## 为什么不是「整块换成 astryx」
 *
 * astryx 的 Spinner 把 label 渲染成**转圈下面**的一行文字
 * ⇒ ⇒ 而我们的 text 是**转圈旁边**（横排）⇒ ⇒ 整块换过去会改布局
 * ⇒ ⇒ 于是：**转圈本体**交给 astryx（它才是「组件」那一层），
 * **文字那一格**留给我们自己（纯排版，不引任何库）。
 *
 * ## 映射
 *
 * | 我们 | astryx |
 * |---|---|
 * | size: sm｜md｜lg | size: sm｜md｜lg（逐字同义；astryx 另有一档 xl） |
 * | 转圈（lucide Loader2） | astryx Spinner |
 * | text（横排） | 仍是横排（我们这一层排）＋ aria-label 给转圈命名 |
 */
export function Loading({ size = 'md', text, fullScreen, className }: LoadingProps) {
  const content = (
    <>
      <AstryxSpinner size={size} aria-label={text} />
      {text && <span className="text-sm text-muted-foreground">{text}</span>}
    </>
  );

  if (fullScreen) {
    return (
      <div className={cn('fixed inset-0 flex items-center justify-center bg-background/80 z-50', className)}>
        {content}
      </div>
    );
  }

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {content}
    </div>
  );
}
