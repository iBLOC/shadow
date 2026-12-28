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
vi.mock('../../stores/encephalonStore', () => ({
  useEncephalonStore: (sel: (s: unknown) => unknown) => sel({ status: store.status }),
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
    // ⚠️ **平铺**（2026-12-27）⇒ ⇒ 「能力」「更多」两段的条目**直接可见**
    expect(navLink('/models')).not.toBeNull();
    expect(navLink('/encephalon')).not.toBeNull();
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

  it('❺ 「本地模型」那一格：进 /models 亮它，**不亮**「默认模型」那一格', () => {
    renderAt('/models');
    expect(navLink('/models')).not.toBeNull();
    expect(navLink('/models')!.getAttribute('aria-current')).toBe('page');
    // ⚠️ **两格是分开的**（2026-12-18 拆三页）⇒ ⇒ 进「本地模型」不许
    // 顺手把「默认模型」也点亮 ⇒ ⇒ 否则用户不知道站在哪。
    expect(navLink('/models/defaults')!.getAttribute('aria-current')).toBeNull();
  });

  it('❺b **最长匹配优先**：进 /models/defaults 只亮「默认模型」那一格', () => {
    renderAt('/models/defaults');
    expect(navLink('/models/defaults')).not.toBeNull();
    expect(navLink('/models/defaults')!.getAttribute('aria-current')).toBe('page');
    // ⚠️ **前缀规则会让两格都亮** ⇒ ⇒ 侧栏改成「同段里最长匹配的那一格亮」
    // ⇒ ⇒ 「本地模型」那一格必须**不亮**。
    expect(navLink('/models')!.getAttribute('aria-current')).toBeNull();
  });

  it('❺c 旧入口 /models/download 仍归「本地模型」（旧地址现在只是重定向）', () => {
    renderAt('/models/download');
    const models = navLink('/models');
    expect(models).not.toBeNull();
    expect(models!.getAttribute('aria-current')).toBe('page');
    expect(navLink('/models/defaults')!.getAttribute('aria-current')).toBeNull();
  });

  it('❻ **没有第二级**：侧栏里一个展开按钮都没有，能力/更多的条目**直接可见**', () => {
    renderAt('/chat');
    // ❶ **不许有展开按钮**（aria-expanded 那一族）⇒ ⇒ 「点箭头才展开」不许回来
    expect(document.querySelector('aside [aria-expanded]')).toBeNull();
    // ❷ 「能力」「更多」两段的条目**一个不少**、**直接可见**（平铺 ≠ 删项）
    const expected = [
      '/chat',
      '/tasks',
      '/group',
      // 能力（13 项）
      '/providers',
      '/models',
      '/models/defaults',
      '/motion-library',
      '/mcp',
      '/skills',
      '/memory',
      '/resources',
      '/flows',
      '/prompt-settings',
      '/workflow-studio',
      '/ontology',
      '/ontology-browser',
      // 更多（7 项）
      '/computer-use',
      '/jdm-editor',
      '/previews',
      '/trace',
      '/logs',
      '/discovery',
      '/encephalon',
      // footer
      '/settings',
    ];
    for (const href of expected) {
      expect(navLink(href), '缺项：' + href).not.toBeNull();
    }
  });

  it('❼ 侧栏根盒：**自己不重画玻璃面** ＋ **随侧栏宽度**（灰影那一刀）', () => {
    renderAt('/chat');
    const nav = document.querySelector('aside nav[role="navigation"]');
    expect(nav).not.toBeNull();
    const style = (nav as HTMLElement).getAttribute('style') ?? '';
    // ❶ 玻璃面**只许侧栏画一次** ⇒ ⇒ 导航根盒不许再 inherit 一层
    //    （双层半透明面 ＝ 用户看到的那块「灰影面板」）
    expect(style).toContain('background-color: transparent');
    // ❷ astryx 根盒把宽度写死 260px ⇒ ⇒ 必须被钉成「随侧栏走」
    //    （不钉 ⇒ 导航越界 33px ⇒ 选中那一格的圆角块探出侧栏右边线）
    expect(style).toContain('width: 100%');
  });

  it('❼ 状态指示器仍在（承 Layout.indicator 那四格：换壳不许弄丢它）', () => {
    renderAt('/chat');
    expect(document.querySelector('aside .h-2\\.5')).not.toBeNull();
    expect(screen.getByText('common.status.connected')).toBeInTheDocument();
  });
});
