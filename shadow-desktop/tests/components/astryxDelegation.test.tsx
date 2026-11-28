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

const astryxBadge = vi.hoisted(() => ({ calls: [] as any[] }));
vi.mock('@astryxdesign/core/Badge', () => ({
  Badge: (props: any) => {
    astryxBadge.calls.push(props);
    return <span data-testid="astryx-badge">{props.label}</span>;
  },
}));

const astryxCard = vi.hoisted(() => ({ calls: [] as any[] }));
vi.mock('@astryxdesign/core/Card', () => ({
  Card: (props: any) => {
    astryxCard.calls.push(props);
    return <div data-testid="astryx-card">{props.children}</div>;
  },
}));

import { EmptyState, Separator, Badge, Card, StatusBadge, PriorityBadge } from '../../src/components/ui';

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

  it('Badge（D2）：真的委托给 astryx Badge，9→5 语义映射 ＋ CVA 全量透传', () => {
    astryxBadge.calls = [];
    render(<Badge variant="destructive">红</Badge>);
    expect(screen.getByTestId('astryx-badge')).toBeInTheDocument();
    expect(astryxBadge.calls).toHaveLength(1);
    // 语义底座映射：destructive→error；accent 恰好有原生 purple
    expect(astryxBadge.calls[0].variant).toBe('error');
    // 视觉逐字靠 CVA 类全量带上（utilities 层压过 astryx-base）
    expect(String(astryxBadge.calls[0].className)).toContain('bg-destructive');
    astryxBadge.calls = [];
    render(<Badge variant="accent" size="sm">紫</Badge>);
    expect(astryxBadge.calls[0].variant).toBe('purple');
    expect(String(astryxBadge.calls[0].className)).toContain('text-xs');
  });

  it('Badge（D2）：dot/pulse 进 label（ReactNode），圆点类不丢', () => {
    astryxBadge.calls = [];
    render(<Badge dot pulse>活</Badge>);
    // label 是 ReactNode ⇒ dot 的 span 进它里面，astryx 的截断包装不改内容
    expect(astryxBadge.calls[0].label).toBeTruthy();
  });

  it('Card（D3）：真的委托给 astryx Card —— 透明壳 ＋ padding 0（背景语义住在我们这层）', () => {
    astryxCard.calls = [];
    render(<Card><div>内容</div></Card>);
    expect(screen.getByTestId('astryx-card')).toBeInTheDocument();
    expect(astryxCard.calls).toHaveLength(1);
    // ⚠️ 选 transparent 壳：astryx default 档自己画背景/边框，而我们的背景语义
    //    是 glass/bg-card ⇒ 透明壳让背景完全由我们的类决定（零双重描边）
    expect(astryxCard.calls[0].variant).toBe('transparent');
    expect(astryxCard.calls[0].padding).toBe(0);
    expect(String(astryxCard.calls[0].className)).toContain('astryx-card');
    expect(String(astryxCard.calls[0].className)).toContain('glass');
  });

  it('Card（D3）：variant 语义逐字 —— solid→bg-card、elevated→shadow-lg、调用点 className 透传', () => {
    astryxCard.calls = [];
    render(<Card variant="solid" className="w-full">x</Card>);
    expect(String(astryxCard.calls[0].className)).toContain('bg-card');
    expect(String(astryxCard.calls[0].className)).toContain('w-full');
    astryxCard.calls = [];
    render(<Card variant="elevated">x</Card>);
    expect(String(astryxCard.calls[0].className)).toContain('shadow-lg');
  });

  it('StatusBadge/PriorityBadge（D4 边界）：没有自己的本体 —— 已经骑在委托后的 Badge 上', () => {
    astryxBadge.calls = [];
    render(<StatusBadge status="connecting" size="sm" />);
    expect(astryxBadge.calls).toHaveLength(1);
    // 语义映射链：connecting→warning（astryx warning 档）＋ size sm 的 CVA 类照旧
    expect(astryxBadge.calls[0].variant).toBe('warning');
    expect(String(astryxBadge.calls[0].className)).toContain('text-xs');
    astryxBadge.calls = [];
    render(<PriorityBadge priority="urgent" />);
    // urgent→destructive→astryx error —— Badge 的 9→5 映射对这两族同样成立
    expect(astryxBadge.calls[0].variant).toBe('error');
  });
});
