import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { changeLanguage: vi.fn() },
  }),
}));

const { encephalonState } = vi.hoisted(() => {
  return {
    encephalonState: {
      status: 'stopped' as 'stopped' | 'starting' | 'running' | 'unreachable' | 'error',
    },
  };
});


vi.mock('../../src/stores/encephalonStore', () => ({
  useEncephalonStore: (selector?: (s: typeof encephalonState) => unknown) =>
    selector ? selector(encephalonState) : encephalonState,
}));

import { Layout } from '../../src/components/Layout';

function renderLayout(initialRoute: string = '/conversation') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/conversation" element={<div>Conversation</div>} />
          <Route path="/tasks" element={<div>Tasks</div>} />
          <Route path="/discovery" element={<div>Discovery</div>} />
          <Route path="/agents" element={<div>Agents</div>} />
          <Route path="/models" element={<div>Models</div>} />
          <Route path="/mcp" element={<div>Mcp</div>} />
          <Route path="/skills" element={<div>Skills</div>} />
          <Route path="/memory" element={<div>Memory</div>} />
          <Route path="/settings" element={<div>Settings</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('Layout', () => {
  beforeEach(() => {
    encephalonState.status = 'stopped';
  });

  describe('brand header', () => {
    it('renders brand name from i18n key', () => {
      renderLayout();
      expect(screen.getByText(/layout\.brandName/i)).toBeInTheDocument();
    });

    it('renders brand subtitle from i18n key', () => {
      renderLayout();
      expect(screen.getByText(/layout\.brandSubtitle/i)).toBeInTheDocument();
    });
  });

  describe('navigation items', () => {
    it('renders the trunk items (对话 / 任务 / 群组)', () => {
      // 导航结构来自 agent-surface.json（scripts/gen_nav.mjs 生成）。
      // 对话为主：主干与工作产物常驻；「能力」「更多」**平铺**（2026-12-27）
      // ⇒ ⇒ 它们的子项也**直接可见**，不需要点任何展开按钮。
      renderLayout();
      expect(screen.getByText('surface.chat')).toBeInTheDocument();
      expect(screen.getByText('surface.tasks')).toBeInTheDocument();
      expect(screen.getByText('surface.group')).toBeInTheDocument();
    });

    it('renders section headers 能力 / 更多（分区标题，不可点击）', () => {
      renderLayout();
      expect(screen.getByText('nav.section.capability')).toBeInTheDocument();
      expect(screen.getByText('nav.section.more')).toBeInTheDocument();
      // ⚠️ 2026-12-27：分组只作**静态标题** ⇒ ⇒ **不许再有展开按钮**
      //    （用户逐字：「这个桌面端菜单不要做成两级 那个必须要点展开按钮才能展开用户体验很差」）
      expect(screen.queryByRole('button', { name: 'nav.section.capability' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'nav.section.more' })).toBeNull();
    });

    it('keeps capability items **always visible**（平铺 · 2026-12-27）', () => {
      renderLayout();
      // 平铺 ≠ 删项：「能力」那一段的条目**直接可见**，一个都不少。
      expect(screen.getByText('surface.mcp')).toBeInTheDocument();
      expect(screen.getByText('surface.skills')).toBeInTheDocument();
      expect(screen.getByText('surface.memory')).toBeInTheDocument();
    });

    it('keeps 「更多」那一段的条目**直接可见**（平铺 · 2026-12-27）', () => {
      renderLayout();
      expect(screen.getByText('surface.computerUse')).toBeInTheDocument();
      expect(screen.getByText('surface.encephalon')).toBeInTheDocument();
      expect(screen.getByText('surface.logs')).toBeInTheDocument();
    });

    it('renders settings nav link in sidebar footer', () => {
      renderLayout();
      expect(screen.getByText('surface.settings')).toBeInTheDocument();
    });

    // ⚠️ **共鸣只有网页版 ⇒ App 端的共鸣推送任务那一格已摘**（⧼2026-11-20⧽）。
    // 以前这里有两个用例：一个钉「空时无徽章」、一个钉「有待办时显示 2」。
    // 后者钉的是**已摘掉的形状**——徽章的数据源（resonanceStore）已经不在了，
    // 所以那条断言现在钉的是「不再渲染任务徽章」这一条。
    it('不再渲染任务徽章（共鸣推送任务那一格已摘）', () => {
      const { container } = renderLayout();
      const badges = container.querySelectorAll('[class*="rounded-full"]');
      const navBadges = Array.from(badges).filter(el => el.textContent && /^\d+$/.test(el.textContent.trim()));
      expect(navBadges.length).toBe(0);
    });

    it('共鸣那一格摘掉后，导航里不再有任何数字徽章', () => {
      const { container } = renderLayout();
      const badges = Array.from(container.querySelectorAll('[class*="rounded-full"]')).filter(
        el => el.textContent && /^\d+$/.test(el.textContent.trim()),
      );
      expect(badges.length).toBe(0);
    });
  });

  describe('active nav highlighting', () => {
    // ⚠️ 2026-11-27（B2）：选中态**换了载体** —— 以前是 NavLink 给的
    // `bg-primary/10` class，现在是 astryx `SideNavItem` 的
    // **`aria-current="page"`**。后者更好（读屏软件认它，样式怎么画都行）。
    // ⇒ ⇒ 判据要钉**现在的行为**（第九刀那条纪律：口径变更先审判据）。
    it('marks the active nav item with aria-current="page"', () => {
      const { container } = renderLayout('/mcp');
      // /mcp 在「能力」段里 —— ⚠️ 2026-12-27：段已**平铺** ⇒ ⇒ 不用先展开
      const activeLinks = Array.from(container.querySelectorAll('a')).filter(
        (el) => el.getAttribute('aria-current') === 'page'
      );
      expect(activeLinks.length).toBe(1);
      expect(activeLinks[0]).toHaveTextContent('surface.mcp');
    });

    it('highlights settings link when on /settings', () => {
      const { container } = renderLayout('/settings');
      const settingsLink = Array.from(container.querySelectorAll('a')).find(
        (el) => el.textContent === 'surface.settings',
      );
      expect(settingsLink).toBeDefined();
      expect(settingsLink!.getAttribute('aria-current')).toBe('page');
    });
  });

  describe('connection indicator', () => {
    it('shows disconnected label when encephalon is stopped', () => {
      encephalonState.status = 'stopped';
      renderLayout();
      expect(screen.getByText(/common\.status\.disconnected/i)).toBeInTheDocument();
    });

    it('shows disconnected label when encephalon is unreachable', () => {
      encephalonState.status = 'unreachable';
      renderLayout();
      expect(screen.getByText(/common\.status\.disconnected/i)).toBeInTheDocument();
    });

    it('shows connecting label when encephalon is starting', () => {
      encephalonState.status = 'starting';
      renderLayout();
      expect(screen.getByText(/common\.status\.connecting/i)).toBeInTheDocument();
    });

    it('shows connected label when encephalon running（指示器只回答「大脑在不在」）', () => {
      // ⚠️ 旧语义：running ＋ resonance connecting ⇒ 黄「connecting」、
      // running ＋ resonance disconnected ⇒ 灰「未连接」⇒ 大脑明明在跑
      // 也说没连。新语义（U+352E 刀）：running ⇒ 绿「已连接」。
      // ⚠️ 2026-11-20：共鸣那一格已摘（共鸣只有网页版）⇒ 指示器不再有第二个数据源。
      encephalonState.status = 'running';
      renderLayout();
      expect(screen.getByText(/common\.status\.connected/i)).toBeInTheDocument();
    });

    it('applies green-500 to connection dot when fully connected', () => {
      encephalonState.status = 'running';
      const { container } = renderLayout();
      const dot = container.querySelector('[class*="bg-green-500"]');
      expect(dot).toBeDefined();
    });

    it('applies yellow-500 animate-pulse when connecting', () => {
      encephalonState.status = 'starting';
      const { container } = renderLayout();
      const dot = container.querySelector('[class*="bg-yellow-500"]');
      expect(dot).toBeDefined();
    });

    it('applies muted-foreground to connection dot when encephalon stopped', () => {
      encephalonState.status = 'stopped';
      const { container } = renderLayout();
      const dot = container.querySelector('[class*="bg-muted-foreground"]');
      expect(dot).toBeDefined();
    });
  });

  describe('outlet content', () => {
    it('renders child route content via Outlet', () => {
      renderLayout('/conversation');
      expect(screen.getByText(/conversation/i)).toBeInTheDocument();
    });

    it('renders correct child for /tasks route', () => {
      renderLayout('/tasks');
      expect(screen.getByText(/^tasks$/i)).toBeInTheDocument();
    });

    it('renders correct child for /memory route', () => {
      renderLayout('/memory');
      expect(screen.getByText(/^memory$/i)).toBeInTheDocument();
    });
  });
});