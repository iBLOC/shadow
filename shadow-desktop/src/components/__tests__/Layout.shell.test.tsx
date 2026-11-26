import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

/**
 * B2 判据（2026-11-27）—— **外壳换成 astryx `SideNav` 之后，导航的语义还在不在**。
 *
 * ## 为什么要有这一族
 *
 * 换壳最容易的两种「静默坏掉」：
 * ❶ **链接变成整页刷新** —— astryx 的 `SideNavItem` 默认渲染 `<a href>`；
 *    忘了 `as={Link}` ⇒ ⇒ 每次点侧栏都重新加载整个应用（开发时看不出来，
 *    因为窗口一刷新就又回来了）⇒ ⇒ 这一族钉「是 `<a>` 但走路由」。
 * ❷ **选中态丢了 / 判错** —— astryx 用 `aria-current="page"` 表达选中。
 *    深链别名（`/conversation` → 对话）与子路径（`/models/download` → 模型）
 *    都必须亮 ⇒ ⇒ 否则用户不知道自己站在哪。
 *
 * ## 环境
 *
 * `jsdom` 没有 `matchMedia` ⇒ ⇒ `Layout` 会退化成「宽屏」形态
 * （`useIsNarrow` 里的防御）⇒ ⇒ 这一族量到的是**宽屏侧栏**。
 */

const store = vi.hoisted(() => ({ status: 'running' as const }));
vi.mock('../../stores/telencephalonStore', () => ({
  useTelencephalonStore: (sel: (s: unknown) => unknown) => sel({ status: store.status }),
}));

import { Layout } from '../Layout';

/** 位置探针 —— 量「点击之后 router 走到哪了」。 */
function LocationProbe() {
  const l = useLocation();
  return <span data-testid="loc">{l.pathname}</span>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <Layout />
    </MemoryRouter>,
  );
}

/** 取侧栏里指向某个路由的那一枚链接（`aria-current` 就在它身上）。 */
function navLink(href: string): HTMLElement | null {
  return document.querySelector(`aside a[href="${href}"]`);
}

describe('侧栏外壳（astryx SideNav，B2）', () => {
  beforeEach(() => {
    store.status = 'running';
  });

  it('❶ 结构还在：aside 里渲染出全部导航段标题与规范路径链接', () => {
    renderAt('/chat');
    expect(document.querySelector('aside')).not.toBeNull();
    // 四段标题（t 是键透传 ⇒ 断言键名）
    for (const key of [
      'nav.section.converse',
      'nav.section.work',
      'nav.section.capability',
      'nav.section.more',
    ]) {
      expect(screen.getByText(key)).toBeInTheDocument();
    }
    // 常驻项：规范路径（不是旧别名）
    expect(navLink('/chat')).not.toBeNull();
    expect(navLink('/tasks')).not.toBeNull();
    expect(navLink('/group')).not.toBeNull();
    // 折叠段默认收起 ⇒ 里面的项**不在 DOM**
    expect(navLink('/models')).toBeNull();
  });

  it('❷ 点击走**路由**而不是整页刷新：点完 router 位置真的变（`as={Link}` 生效）', () => {
    renderAt('/chat');
    const a = navLink('/tasks');
    expect(a).not.toBeNull();
    expect(a!.tagName).toBe('A');
    expect(a!.getAttribute('href')).toBe('/tasks');

    // ⚠️ **判据的第一版没牙**：写的是 `expect(() => click()).not.toThrow()`。
    // jsdom 对裸 `<a href>` 的点击**只打一条「Not implemented: navigation」
    // 警告、不抛异常** ⇒ ⇒ 那条断言在「忘了 as={Link}」时**照样绿**
    // ⇒ ⇒ 换成**位置探针**：SPA 跳转会让 useLocation 变；裸 `<a>` 不会。
    expect(screen.getByTestId('loc').textContent).toBe('/chat');
    fireEvent.click(a!);
    expect(screen.getByTestId('loc').textContent).toBe('/tasks');
  });

  it('❸ 选中态：当前页那一项带 aria-current="page"，其余不带', () => {
    renderAt('/tasks');
    expect(navLink('/tasks')!.getAttribute('aria-current')).toBe('page');
    expect(navLink('/chat')!.getAttribute('aria-current')).toBeNull();
  });

  it('❹ 深链别名也亮：/conversation 归「对话」、/voice 也归「对话」', () => {
    const { unmount } = renderAt('/conversation');
    expect(navLink('/chat')!.getAttribute('aria-current')).toBe('page');
    unmount();

    renderAt('/voice');
    expect(navLink('/chat')!.getAttribute('aria-current')).toBe('page');
  });

  it('❺ 子路径也亮：/models/download 仍归「模型」（折叠段要展开才看得到）', () => {
    renderAt('/models/download');
    // 「能力」段默认收起 ⇒ 先展开它
    const toggle = screen
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-expanded') !== null && b.textContent === '');
    expect(toggle).toBeDefined();
    fireEvent.click(toggle!);
    const models = navLink('/models');
    expect(models).not.toBeNull();
    expect(models!.getAttribute('aria-current')).toBe('page');
  });

  it('❻ 折叠段可以展开、再收起（两态都真）', () => {
    renderAt('/chat');
    expect(navLink('/models')).toBeNull();
    const toggle = screen
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-expanded') !== null);
    fireEvent.click(toggle!);
    expect(navLink('/models')).not.toBeNull();
    fireEvent.click(toggle!);
    expect(navLink('/models')).toBeNull();
  });

  it('❼ 状态指示器仍在（承 Layout.indicator 那四格：换壳不许弄丢它）', () => {
    renderAt('/chat');
    expect(document.querySelector('aside .h-2\\.5')).not.toBeNull();
    expect(screen.getByText('common.status.connected')).toBeInTheDocument();
  });
});
