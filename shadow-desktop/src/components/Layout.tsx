import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  SideNav,
  SideNavItem,
  SideNavSection,
} from '@astryxdesign/core/SideNav';
import { ShadowMark } from './brand/ShadowMark';
import { useEncephalonStore } from '../stores/encephalonStore';
import { desktopNav, type NavItem, type NavSection } from '../navigation/nav.g';
import { cn } from '../lib/utils';

/**
 * 侧栏 —— 导航结构来自 agent-surface.json（由 scripts/gen_nav.mjs 生成），
 * **列表本体交给 astryx 的 `SideNav`**（B2，2026-11-27）。
 *
 * ## 这一批换的是什么、没换什么
 *
 * 换：`<nav>` 里那套手写的 `NavEntry` / 段头 / 选中态 → astryx 的
 * `SideNav` + `SideNavSection` + `SideNavItem`
 * （`as={Link}` 让它用 react-router 的 Link ⇒ **不整页刷新**）。
 *
 * 没换（**故意的**）：
 * · `<aside>` 外壳、`glass` 半影层、260px 宽、logo 块 —— 视觉语言的一部分；
 * · **状态指示器**（`.h-2.5` 那个点）—— 它有判据钉着
 *   （`Layout.indicator.test.tsx` 四格：绿/灰/红/黄脉冲）⇒ ⇒ 换掉等于
 *   把「大脑在不在」这条真话的载体换掉 ⇒ ⇒ B2 不碰它。
 * · `<main>` 与页面内容 —— 那是 B3/B4 的事。
 *
 * ## 窄屏（`minWidth` 是 800 ⇒ 一定会触发）
 *
 * 用 astryx 自己的折叠机制（`collapsible` + `isCollapsed` 受控），
 * 由 `matchMedia('(max-width: 1023px)')` 驱动 ⇒ ⇒ 收成图标栏，
 * 而不是我们手写 `max-lg:justify-center` 去猜它的内部结构。
 */

/** 与 Tailwind `lg` 断点一致（1024px）—— 窄于它就收成图标栏。 */
const NARROW_QUERY = '(max-width: 1023px)';

/**
 * ⚠️ **`matchMedia` 在 jsdom 里不存在**（`Layout.indicator.test.tsx` 就跑在
 * jsdom 上）⇒ ⇒ 直接调会**在渲染期抛错**，四格全红，而红因跟被测行为无关
 * ⇒ ⇒ 所以这里先判「环境有没有这个 API」：没有就当**宽屏**（测试环境的
 * 默认形态）。真浏览器（WebView2 / Edge）一定有。
 */
function useIsNarrow(): boolean {
  const supported =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const [narrow, setNarrow] = useState(() =>
    supported ? window.matchMedia(NARROW_QUERY).matches : false,
  );
  useEffect(() => {
    if (!supported) return;
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = (e: MediaQueryListEvent) => setNarrow(e.matches);
    mq.addEventListener('change', onChange);
    setNarrow(mq.matches);
    return () => mq.removeEventListener('change', onChange);
  }, [supported]);
  return narrow;
}

/**
 * 「这一项是不是当前所在的页」—— **三格**都要判：
 * ① 精确命中；② 深链别名（`alsoRoutes`，如 `/voice` 归「对话」）；
 * ③ 子路径前缀（`/models/download` 归「模型」）。
 *
 * ⚠️ 与 react-router 的 `NavLink` 默认语义对齐（`end=false`）——
 * 少判第 ③ 格 ⇒ ⇒ 进 `/models/download` 时侧栏**一格都不亮**。
 */
function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (pathname === item.route) return true;
  if (item.alsoRoutes.includes(pathname)) return true;
  return item.route !== '/' && pathname.startsWith(`${item.route}/`);
}

/**
 * **这一段里，当前所在的格是哪一格** —— **最长匹配优先**。
 *
 * ⚠️ **为什么不能只按前缀判**（2026-12-18 拆三页那一刀）——
 * 「本地模型」（`/models`）与「默认模型」（`/models/defaults`）是**两格**
 * ⇒ ⇒ 进 `/models/defaults` 时，前缀规则让**两格都亮** ⇒ ⇒ 用户不知道
 * 站在哪 ⇒ ⇒ 同一段里**最具体的那一格**（路由最长）亮，其余不亮。
 *
 * ⚠️ **别名与前缀同权** —— 深链别名（`alsoRoutes`）也算命中，但长度按
 * 它自己的路由算（不是别名长度）⇒ ⇒ 「对话」那一格（`/chat` ＋ 别名
 * `/voice`）不会被更长的前缀吃掉。
 */
function activeNavItemId(items: NavItem[], pathname: string): string | null {
  let bestId: string | null = null;
  let bestLen = -1;
  for (const item of items) {
    if (!isNavItemActive(item, pathname)) continue;
    if (item.route.length > bestLen) {
      bestId = item.id;
      bestLen = item.route.length;
    }
  }
  return bestId;
}

export function Layout() {
  const { t } = useTranslation();
  const pathname = useLocation().pathname;
  const encephalonStatus = useEncephalonStore((s) => s.status);
  const narrow = useIsNarrow();

  const getEncephalonIndicator = () => {
    // ⚠️ 指示器只回答一个问题：「大脑在不在」。以前 running ＋ resonance
    // 未连会落到灰「未连接」—— 大脑明明在跑也说没连（与 health() 的探活
    // 注释「要反映大脑链」自相矛盾）；resonance 的连接态有自己的页（共鸣）。
    if (encephalonStatus === 'running') {
      return { dot: 'bg-green-500', label: t('common.status.connected') };
    }
    if (encephalonStatus === 'starting') {
      return { dot: 'bg-yellow-500 animate-pulse', label: t('common.status.connecting') };
    }
    if (encephalonStatus === 'unreachable') {
      return { dot: 'bg-red-500', label: t('common.status.disconnected') };
    }
    return { dot: 'bg-muted-foreground', label: t('common.status.disconnected') };
  };
  const indicator = getEncephalonIndicator();

  return (
    <div className="flex h-screen bg-background text-foreground shadow-ambient">
      {/* ⚠️ **宽度必须显式给** —— B2 第一版只写了
          `flex-shrink-0`，想着「让 astryx `SideNav` 自己决定宽度」
          ⇒ ⇒ 真渲染量出来是 **293px**（上游默认宽度 + 我们的 p-4）
          ⇒ ⇒ 侧栏比设计值宽 33px ⇒ ⇒ 主区被挤窄
          ⇒ ⇒ 而 **jsdom 判据看不见这件事**（它没有布局）
          ⇒ ⇒ 这一格只有真浏览器量得到。
          ⚠️⚠️ **2026-12-19 菜单宽度那一刀**：这个宽度**不再是写死的数字**
          ⇒ ⇒ 它是 `var(--sidebar-width)`（design-tokens.json 的
          layout.sidebarWidth ⇒ 生成物 --sidebar-width）
          ⇒ ⇒ 因为**菜单浮层的宽度上限由同一个令牌派生**
          ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」才是构造性成立的规则。 */}
      <aside className="flex w-[var(--sidebar-width)] flex-shrink-0 flex-col border-r border-border glass p-4">
        {/* Logo / Header —— 原样保留（品牌几何在 brand/geom.mjs） */}
        <div className={cn('mb-6 p-3', narrow && 'px-1')}>
          <div className={cn('flex items-center gap-3', narrow && 'justify-center')}>
            <div className={cn('flex h-11 w-11 items-center justify-center', narrow && 'mx-auto')}>
              <ShadowMark size={28} />
            </div>
            {!narrow && (
              <div className="flex flex-col leading-tight">
                <span className="text-lg font-bold tracking-wide">{t('layout.brandName')}</span>
                <span className="text-xs text-muted-foreground tracking-widest uppercase">
                  {t('layout.brandSubtitle')}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 导航列表 —— astryx SideNav（列表语义、选中态、图标都由它管）
            *
            * ⚠️⚠️ **两处几何修正**（2026-12-27 侧栏灰影那一刀）
            * --------------------------------------------------
            * astryx 的 `SideNav` **根盒**带两条自带样式：
            *   ❶ `styles.root.width` 把宽度**写死 260px**
            *   ❷ `styles.root.backgroundColor` 是 **`inherit`**
            * ⇒ ⇒ 而我们的 `<aside>` 是 `w-[var(--sidebar-width)]`（260px）
            *      ＋ `p-4`（32px）＋ 1px 边框 ⇒ ⇒ 它的**内容盒只有 227px**
            * ⇒ ⇒ 两件事同时发生：
            *
            *   **❶ 越界** —— 导航根盒 260px 比内容盒宽 33px
            *     ⇒ ⇒ 探出侧栏右边线 17px；选中那一格的圆角块探出 9px
            *     （用户截图实测：面板 x=17..276；选中格 x=25..268）
            *
            *   **❷ 双层玻璃** —— `background-color: inherit` 把
            *     `--glass-surface`（暗色 `rgb(255 255 255 / 0.078)`）
            *     在**侧栏已经画过的那一层之上再画一遍**
            *     ⇒ ⇒ 侧栏里那块区域多叠一层 alpha ⇒ ⇒ 读起来就是一块
            *         **更浅的灰面板**（实测：区内 (47,47,47) vs 区外 (29,29,30)
            *         ⇒ 1-(1-0.078)² = 0.152 ≈ 两倍单层）
            *     ⇒ ⇒ **用户连提三次的「阴影／灰影」——它从来不是 box-shadow，
            *         是双层半透明面** ⇒ ⇒ 2026-12-24 那一刀（浮层投影单一出处）
            *         治的是浮层投影 ⇒ ⇒ **结构上就治不到它** ⇒ ⇒ 这是「为什么还是有」的答案。
            *
            * ⇒ ⇒ 所以这里把根盒钉成：**随侧栏走（width:100%）＋ 自己不画面
            *      （backgroundColor: transparent）** ⇒ ⇒ 玻璃面只由 `<aside>` 画一次。
            *
            * ⚠️ **窄屏（折叠成图标栏）时宽度归组件库**（48px）⇒ ⇒ 只在宽屏给 width。
            * ⚠️ **不许在这里写 box-shadow** —— 投影的唯一出处仍是
            *      `styles/overlays.css`（闸 R14/R15/R16 盯着）。
            */}
        <SideNav
          className="min-h-0 flex-1"
          collapsible={{ isCollapsed: narrow, hasButton: false }}
          style={{
            backgroundColor: 'transparent',
            ...(narrow ? {} : { width: '100%' }),
          }}
        >
          {desktopNav.sections.map((section) => (
            <NavSectionView
              key={section.id}
              section={section}
              pathname={pathname}
            />
          ))}
        </SideNav>

        {/* Footer —— 状态指示器与设置入口原样保留（判据钉着那枚点） */}
        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
          <div
            className={cn(
              'flex items-center gap-3 rounded-md border border-border bg-muted/50 px-4 py-3',
              narrow && 'justify-center px-0',
            )}
          >
            <div className={cn('h-2.5 w-2.5 flex-shrink-0 rounded-full', indicator.dot)} />
            {!narrow && (
              <span className="text-xs text-muted-foreground font-medium">
                {indicator.label}
              </span>
            )}
          </div>

          {desktopNav.footer.map((item) => (
            <NavEntry
              key={item.id}
              item={item}
              selected={isNavItemActive(item, pathname)}
            />
          ))}
        </div>
      </aside>

      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>

      {/* ⚠️ **应用里没有形象**（2026-12-20 那一刀）—— 形象**只有一份**，
          恒在**桌面最上层**那只透明小窗里（见 `PetSurface`）
          ⇒ ⇒ 这里**不许**再挂一份 ⇒ ⇒ 否则又是两只形象。 */}
    </div>
  );
}

/**
 * 侧栏的一段 —— **一律平铺**。
 *
 * ⚠️ **为什么没有第二级**（2026-12-27 用户逐字）：
 *   「这个桌面端菜单不要做成两级 那个必须要点展开按钮才能展开用户体验很差」
 *   ⇒ ⇒ 「能力」「更多」两段的子项**直接可见**，不需要点任何展开按钮。
 *   ⇒ ⇒ 分组本身只作**不可点击的分区标题**（astyx 的 `SideNavSection`
 *      的头就是 `cursor: default` ＋ `user-select: none` 的静态标题）。
 *   ⇒ ⇒ **两级菜单在数据层与组件层都构造性不可能回来**
 *      （nav.g.ts 里已没有 `collapsible` 这个字段）。
 * ⚠️ **一条都不能少** —— 平铺不等于删项：段落里的 `items` 原样全渲染。
 */
function NavSectionView({
  section,
  pathname,
  badgeFor,
}: {
  section: NavSection;
  pathname: string;
  /** 可选 —— 共鸣任务徽章摘除后目前没有产生徽章的来源（⧼2026-11-20⧽） */
  badgeFor?: (item: NavItem) => number | undefined;
}) {
  const { t } = useTranslation();
  // ⚠️ **最长匹配优先**（见 `activeNavItemId`）—— 同段里只亮最具体的那一格。
  const activeId = activeNavItemId(section.items, pathname);

  return (
    <SideNavSection title={t(section.labelKey)}>
      {section.items.map((item) => (
        <NavEntry
          key={item.id}
          item={item}
          selected={item.id === activeId}
          badge={badgeFor?.(item)}
        />
      ))}
    </SideNavSection>
  );
}

function NavEntry({
  item,
  selected,
  badge,
}: {
  item: NavItem;
  /** 这一格是不是当前所在的格 —— 由**调用方**按「最长匹配优先」算好。 */
  selected: boolean;
  badge?: number;
}) {
  const { t } = useTranslation();
  const Icon = item.icon;

  return (
    <SideNavItem
      label={t(item.labelKey)}
      icon={<Icon size={20} />}
      href={item.route}
      // ⚠️ **必须有这一行** —— astryx 的 `SideNavItem` 默认渲染裸 `<a href>`
      // ⇒ ⇒ 点侧栏会**整页刷新**（在 Tauri 里等于重载整个前端）。
      // 反向验证过：删掉它 ⇒ ⇒ `Layout.shell.test.tsx` ❷ 立刻红
      // （`expected '/chat' to be '/tasks'`）。
      as={Link}
      isSelected={selected}
      endContent={
        badge !== undefined && badge > 0 ? (
          <span className="rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-destructive-foreground min-w-[20px] text-center">
            {badge}
          </span>
        ) : undefined
      }
    />
  );
}
