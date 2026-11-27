import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * B3 判据（2026-11-27）—— **哪些原语真的把底层换成了 astryx**。
 *
 * ## 为什么用「委托探针」而不是判类名
 *
 * astryx 的组件用 StyleX 编成**原子类**（hash 名），DOM 上没有稳定的语义类名
 * （`astryx.css` 里搜不到 `.astryx-empty-state`）⇒ ⇒ 用类名判「是不是 astryx」
 * 会写成一条**脆判据**（上游一改编译产物就红，而红因跟「委托没委托」无关）。
 *
 * 所以这一族 mock 掉 astryx 的模块，断言**我们的 wrapper 真的调用了它、
 * 并把参数映射对了** —— 这才是「换没换」这件事本身。
 *
 * ## 这是一个**进度表**
 *
 * 每把一个原语换成 astryx，就在这里加一格。现在只有 `EmptyState` 一格
 * —— **不许把它说成「25 个都换完了」**。
 */

const astryxEmpty = vi.hoisted(() => ({ calls: [] as any[] }));
const astryxButton = vi.hoisted(() => ({ calls: [] as any[] }));

vi.mock('@astryxdesign/core/EmptyState', () => ({
  EmptyState: (props: any) => {
    astryxEmpty.calls.push(props);
    return (
      <div
        data-testid="astryx-empty-state"
        data-compact={String(props.isCompact)}
        data-title={props.title}
      >
        {props.actions}
      </div>
    );
  },
}));

vi.mock('@astryxdesign/core/Button', () => ({
  Button: (props: any) => {
    astryxButton.calls.push(props);
    return (
      <button type="button" data-testid="astryx-button" onClick={props.onClick}>
        {props.label}
      </button>
    );
  },
}));

const astryxDivider = vi.hoisted(() => ({ calls: [] as any[] }));
vi.mock('@astryxdesign/core/Divider', () => ({
  Divider: (props: any) => {
    astryxDivider.calls.push(props);
    return <div data-testid="astryx-divider" data-orientation={props.orientation} />;
  },
}));

import { EmptyState, Separator } from '../../src/components/ui';

describe('B3 委托进度：原语 → astryx', () => {
  it('EmptyState：真的委托给 astryx（不是自己画了一遍）', () => {
    astryxEmpty.calls = [];
    astryxButton.calls = [];
    render(<EmptyState title="没有数据" description="先建一个" />);

    expect(screen.getByTestId('astryx-empty-state')).toBeInTheDocument();
    expect(astryxEmpty.calls).toHaveLength(1);
    expect(astryxEmpty.calls[0].title).toBe('没有数据');
    expect(astryxEmpty.calls[0].description).toBe('先建一个');
  });

  it('EmptyState：size="sm" → isCompact（两档映射，含 lg 没有第三档这个事实）', () => {
    astryxEmpty.calls = [];
    const { unmount } = render(<EmptyState title="x" size="sm" />);
    expect(astryxEmpty.calls[0].isCompact).toBe(true);
    unmount();

    astryxEmpty.calls = [];
    render(<EmptyState title="x" size="lg" />);
    // ⚠️ astryx 只有「紧凑/常规」两档 ⇒ ⇒ lg 走常规档（**不假装有第三档**）
    expect(astryxEmpty.calls[0].isCompact).toBe(false);
  });

  it('EmptyState：action 走 astryx Button（label 映射），点击真的回调', () => {
    astryxEmpty.calls = [];
    astryxButton.calls = [];
    const onClick = vi.fn();
    render(<EmptyState title="x" action={{ label: '新建', onClick }} />);

    expect(astryxButton.calls).toHaveLength(1);
    expect(astryxButton.calls[0].label).toBe('新建');
    screen.getByTestId('astryx-button').click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('EmptyState：glass 语义留在我们这一层（astryx 没有等价物）', () => {
    astryxEmpty.calls = [];
    render(<EmptyState title="x" glass />);
    // className 是**透传给 astryx** 的那一格 ⇒ ⇒ 半影层由我们补
    expect(String(astryxEmpty.calls[0].className)).toContain('backdrop-blur-sm');
  });

  it('Separator：真的委托给 astryx Divider，orientation 逐字透传（B3 第 2 格）', () => {
    astryxDivider.calls = [];
    render(<Separator className="my-6" />);
    expect(screen.getByTestId('astryx-divider')).toBeInTheDocument();
    expect(astryxDivider.calls).toHaveLength(1);
    expect(astryxDivider.calls[0].orientation).toBe('horizontal');
    // 间距 class 照常透传（调用点 `my-6` 不许失效）
    expect(String(astryxDivider.calls[0].className)).toContain('my-6');
  });
});
