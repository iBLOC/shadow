import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import * as React from 'react';

/**
 * 2026-12-16：**菜单浮层底座＝astryx** 的判据。
 *
 * ## 为什么分两族
 *
 * · **委托族**：把 astryx 的模块 mock 掉，断言「我们的 wrapper 真的调用了它、
 *   并把参数映射对了」—— 这才是「换没换」这件事本身
 *   （与 `astryxDelegation.test.tsx` 同一手法：astryx 编译成 StyleX 原子类，
 *   DOM 上没有稳定语义类名 ⇒ ⇒ 判类名是脆判据）。
 * · **行为族**：**不 mock**，用**真** astryx 渲染 Radix 形状的组合
 *   ⇒ ⇒ 断言「触发器在、点得开、行点得动」—— 这一族防的是
 *   「委托对了但组合形状接不上」那类缝（适配层的活）。
 */

const astryxDropdown = vi.hoisted(() => ({ calls: [] as any[] }));
const astryxContext = vi.hoisted(() => ({ calls: [] as any[] }));

vi.mock('@astryxdesign/core/DropdownMenu', () => ({
  DropdownMenu: (props: any) => {
    astryxDropdown.calls.push(props);
    return (
      <div data-testid="astryx-dropdown">
        <button type="button" onClick={() => props.onOpenChange?.(true)}>
          trigger
        </button>
        {props.renderTrigger?.({
          'aria-expanded': String(!!props.isMenuOpen),
          'aria-haspopup': 'menu',
          onClick: () => props.onOpenChange?.(true),
        })}
        <div data-testid="astryx-dropdown-rows">{props.children}</div>
      </div>
    );
  },
  DropdownMenuItem: (props: any) => {
    astryxDropdown.calls.push({ kind: 'item', ...props });
    return (
      <div data-testid="astryx-dropdown-item" onClick={props.onClick}>
        {props.label}
      </div>
    );
  },
  DropdownMenuCheckboxItem: (props: any) => {
    astryxDropdown.calls.push({ kind: 'checkbox', ...props });
    return <div data-testid="astryx-dropdown-checkbox">{props.label}</div>;
  },
  DropdownMenuRadioGroup: (props: any) => {
    astryxDropdown.calls.push({ kind: 'radiogroup', ...props });
    return <div data-testid="astryx-dropdown-radiogroup">{props.children}</div>;
  },
  DropdownMenuRadioItem: (props: any) => {
    astryxDropdown.calls.push({ kind: 'radioitem', ...props });
    return <div data-testid="astryx-dropdown-radioitem">{props.label}</div>;
  },
  DropdownMenuGroup: (props: any) => <div data-testid="astryx-dropdown-group">{props.children}</div>,
  DropdownMenuDivider: () => <div data-testid="astryx-dropdown-divider" />,
  DropdownMenuSubMenu: (props: any) => (
    <div data-testid="astryx-dropdown-submenu">
      {props.label}
      {props.children}
    </div>
  ),
}));

vi.mock('@astryxdesign/core/ContextMenu', () => ({
  ContextMenu: (props: any) => {
    astryxContext.calls.push(props);
    return (
      <div data-testid="astryx-context">
        <div data-testid="astryx-context-trigger">{props.children}</div>
        <div data-testid="astryx-context-rows">{props.menuContent}</div>
      </div>
    );
  },
  ContextMenuItem: (props: any) => {
    astryxContext.calls.push({ kind: 'item', ...props });
    return (
      <div data-testid="astryx-context-item" onClick={props.onClick}>
        {props.label}
      </div>
    );
  },
  ContextMenuCheckboxItem: (props: any) => {
    astryxContext.calls.push({ kind: 'checkbox', ...props });
    return <div data-testid="astryx-context-checkbox">{props.label}</div>;
  },
  ContextMenuRadioGroup: (props: any) => {
    astryxContext.calls.push({ kind: 'radiogroup', ...props });
    return <div data-testid="astryx-context-radiogroup">{props.children}</div>;
  },
  ContextMenuRadioItem: (props: any) => {
    astryxContext.calls.push({ kind: 'radioitem', ...props });
    return <div data-testid="astryx-context-radioitem">{props.label}</div>;
  },
  ContextMenuGroup: (props: any) => <div data-testid="astryx-context-group">{props.children}</div>,
  ContextMenuDivider: () => <div data-testid="astryx-context-divider" />,
  ContextMenuSubMenu: (props: any) => (
    <div data-testid="astryx-context-submenu">
      {props.label}
      {props.children}
    </div>
  ),
}));

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '../../src/components/ui/dropdown-menu';
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
} from '../../src/components/ui/context-menu';

beforeEach(() => {
  astryxDropdown.calls = [];
  astryxContext.calls = [];
});

describe('菜单底座＝astryx（2026-12-16）', () => {
  it('DropdownMenu：真的委托给 astryx，且内容层的行进了 astryx 的 children', () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button">打开</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44" align="end">
          <DropdownMenuItem>项</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    expect(screen.getByTestId('astryx-dropdown')).toBeInTheDocument();
    const root = astryxDropdown.calls[0];
    expect(root).toBeTruthy();
    // 内容层的 className 落到 astryx 的浮层表面上（工具类压过 astryx-base）
    expect(String(root.className)).toContain('w-44');
    // Radix 的 align=end ⇒ astryx 的 alignment=end
    expect(root.alignment).toBe('end');
    // 行进了 astryx 的 children（不是我们另起一个 portal）
    expect(screen.getByTestId('astryx-dropdown-item')).toBeInTheDocument();
  });

  it('DropdownMenuTrigger：asChild 时把 astryx 的触发器 props 铺到子元素上', () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" data-testid="our-trigger">打开</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>项</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const trigger = screen.getByTestId('our-trigger');
    expect(trigger).toBeInTheDocument();
    // astryx 的触发器 props（aria-expanded 等）落在**我们那个**按钮上
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('DropdownMenuItem：onSelect 映射到 astryx 的 onClick，行标签是 children', () => {
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button">打开</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onSelect}>项</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    fireEvent.click(screen.getByTestId('astryx-dropdown-item'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('DropdownMenuCheckboxItem：checked/onCheckedChange 映射到 astryx 的 value/onChange', () => {
    const onCheckedChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button">打开</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuCheckboxItem checked={true} onCheckedChange={onCheckedChange}>
            勾
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const row = astryxDropdown.calls.find((c) => c.kind === 'checkbox');
    expect(row?.value).toBe(true);
    row?.onChange?.(false);
    expect(onCheckedChange).toHaveBeenCalledWith(false);
  });

  it('DropdownMenuRadioGroup：value/onValueChange 映射到 astryx 的 value/onChange', () => {
    const onValueChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button">打开</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup value="a" onValueChange={onValueChange}>
            <DropdownMenuRadioItem value="a">甲</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const group = astryxDropdown.calls.find((c) => c.kind === 'radiogroup');
    expect(group?.value).toBe('a');
    group?.onChange?.('b');
    expect(onValueChange).toHaveBeenCalledWith('b');
  });

  it('ContextMenu：真的委托给 astryx（menuContent ＝ 内容层的行，触发区不产生盒子）', () => {
    render(
      <ContextMenu onOpenChange={() => {}}>
        <ContextMenuTrigger asChild>
          <div data-testid="our-trigger">气泡</div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem>项</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>,
    );

    expect(screen.getByTestId('astryx-context')).toBeInTheDocument();
    expect(screen.getByTestId('our-trigger')).toBeInTheDocument();
    expect(screen.getByTestId('astryx-context-item')).toBeInTheDocument();
    const root = astryxContext.calls[0];
    // ⚠️ 壳不产生盒子（display: contents）⇒ ⇒ 触发区仍是消息列里的那个 flex item
    expect(JSON.stringify(root.triggerXstyle)).toContain('contents');
  });

  it('ContextMenuItem：onSelect 映射到 astryx 的 onClick', () => {
    const onSelect = vi.fn();
    render(
      <ContextMenu onOpenChange={() => {}}>
        <ContextMenuTrigger asChild>
          <div>气泡</div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={onSelect}>项</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>,
    );

    fireEvent.click(screen.getByTestId('astryx-context-item'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
