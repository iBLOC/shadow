import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Loading } from '../../src/components/ui';

describe('Loading', () => {
  it('renders loading spinner', () => {
    const { container } = render(<Loading />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveClass('animate-spin');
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

