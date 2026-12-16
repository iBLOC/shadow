import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Loading } from '../../src/components/ui';

describe('Loading', () => {
  it('renders loading spinner', () => {
    const { container } = render(<Loading />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    /**
     * ⚠️ **2026-12-16：转圈那枚的底座从 lucide 的 Loader2 换成 astryx 的 Spinner**
     * ⇒ ⇒ 动画不再由 Tailwind 的 `animate-spin` 类驱动（astryx 用自己的 keyframes）
     * ⇒ ⇒ 判据从「**某个类名**在」改成「**转圈那枚**在」
     * （astryx 的 Spinner 渲染 `role="progressbar"` 的 span ＋ 一枚 aria-hidden 的 svg）。
     */
    expect(container.querySelector('[role="progressbar"]')).toBeInTheDocument();
  });

  it('renders with text when provided', () => {
    render(<Loading text="Loading..." />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders small size', () => {
    const { container } = render(<Loading size="sm" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('renders medium size by default', () => {
    const { container } = render(<Loading />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('renders large size', () => {
    const { container } = render(<Loading size="lg" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('renders fullscreen when fullScreen prop is true', () => {
    const { container } = render(<Loading fullScreen />);
    expect(container.firstChild).toHaveClass('fixed');
  });
});

// ⚠️ 2026-11-28：`Skeleton` 原语已删（产品零调用 ⇒ 清理 shadcn 死件）——
// 将来要骨架屏时用 astryx 的 `Skeleton`（B3 三分类表）。

