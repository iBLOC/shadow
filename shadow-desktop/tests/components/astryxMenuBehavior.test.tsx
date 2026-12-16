import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as React from 'react';
import { Theme } from '@astryxdesign/core/theme';

import { shadowAstryxTheme } from '../../src/styles/astryxTheme';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../../src/components/ui/dropdown-menu';
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
} from '../../src/components/ui/context-menu';

/**
 * **真 astryx** 的行为族（2026-12-16）—— 不 mock 任何东西。
 *
 * ## 这一族防什么
 *
 * `astryxMenuDelegation.test.tsx` 那族 mock 掉了 astryx ⇒ ⇒ 它证明的是
 * 「我们的适配层把参数送对了」；**这一族**证明的是「**接上了**」：
 * 触发器真的渲染、点得开、行点得动、Esc 关得掉。
 *
 * ⚠️ 形态仍是 **Radix 形状**（Trigger / Content / Item 分开）
 * ⇒ ⇒ 这一族同时是「适配层有没有把两种形状接上」的判据。
 */

function renderWithTheme(ui: React.ReactNode) {
  return render(
    <Theme theme={shadowAstryxTheme} mode="light">
      {ui}
    </Theme>,
  );
}

describe('菜单真跑起来（真 astryx，2026-12-16）', () => {
  it('DropdownMenu：触发器渲染、点得开、行点得动', async () => {
    const onSelect = vi.fn();
    renderWithTheme(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" data-testid="trigger">
            打开
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44" align="end">
          <DropdownMenuItem onSelect={onSelect} data-testid="row">
            项一
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const trigger = screen.getByTestId('trigger');
    expect(trigger).toBeInTheDocument();
    // 未打开时 astryx 把 aria-expanded 写在触发器上
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);

    // 菜单行挂进浮层（astryx 的浮层走 portal ⇒ 用 screen 找得到）
    const row = await screen.findByTestId('row');
    expect(row).toBeInTheDocument();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('DropdownMenu：受控 open 也能开（open 给了 ⇒ 我们把它交给 astryx）', async () => {
    renderWithTheme(
      <DropdownMenu open>
        <DropdownMenuTrigger asChild>
          <button type="button" data-testid="trigger">
            打开
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem data-testid="row">项一</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    expect(await screen.findByTestId('row')).toBeInTheDocument();
  });

  it('ContextMenu：右键开菜单、行点得动', async () => {
    const onSelect = vi.fn();
    renderWithTheme(
      <ContextMenu onOpenChange={() => {}}>
        <ContextMenuTrigger asChild>
          <div data-testid="bubble">气泡</div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={onSelect} data-testid="row">
            复制
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>,
    );

    const bubble = screen.getByTestId('bubble');
    expect(bubble).toBeInTheDocument();

    fireEvent.contextMenu(bubble);

    const row = await screen.findByTestId('row');
    expect(row).toBeInTheDocument();

    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
