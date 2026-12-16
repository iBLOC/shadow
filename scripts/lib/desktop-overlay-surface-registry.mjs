/**
 * 桌面端浮层与滚动条闸 —— 数据／豁免表
 *
 * ⚠️ **这里只放「事实」与「例外」** —— 判据本体在 lib/desktop-overlay-surface.mjs。
 *
 * 2026-12-15 · 桌面端菜单浮层与滚动条统一那刀
 */

/** 判据族数（自检要印 N/N） */
export const RULE_COUNT = 7;

/**
 * Tailwind v4 **内建**的阴影刻度 —— 覆盖表必须把它**整个**盖住。
 *
 * ⚠️ 为什么是「整个」：以前本仓只覆盖 sm / md / lg ⇒ ⇒ `shadow-xl` 与
 *   **裸** `shadow` 会落回 v4 内建的硬编码 rgba
 *   （`0 20px 25px -5px var(--tw-shadow-color,#0000001a), …`）
 * ⇒ ⇒ 「浮层阴影走令牌」这件事**只对一半类名成立**
 * ⇒ ⇒ 而且产物 CSS 静态看是绿的（类在、声明在）⇒ ⇒ 只有读产物才逮得到。
 *   盖住整个刻度 ⇒ ⇒ **任何** shadow-* 类都解析到令牌 ⇒ ⇒ 不再有「某一档偷偷漏回内建」。
 *
 * ⚠️ **刻度是八档**（DEFAULT ＋ 2xs／xs／sm／md／lg／xl／**2xl**）—— 少一档就等于
 *   那一档悄悄漏回内建 rgba；⚠️ 而**这份表是手抄的** ⇒ ⇒ 手抄漏一档 ⇒ ⇒ 闸也跟着漏
 *   （2026-12-15 独立复核实测：注册表少 `2xl` ⇒ ⇒ 删掉覆盖表的 `2xl` 档，闸普通跑**判绿**
 *   ⇒ ⇒ 那正是本刀要杜绝的情形）⇒ ⇒ 所以引擎要**从实装的包里读**刻度，再与这份**交叉核对**。
 */
export const TAILWIND_BUILTIN_SHADOW_SCALE = ['DEFAULT', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl'];

/**
 * 实装的 Tailwind v4 主题 —— **内建刻度的权威来源**。
 *
 * ⚠️ 为什么要有这个路径：上面那份刻度表是**手抄的** ⇒ ⇒ 抄漏一档 ⇒ ⇒ 闸也跟着漏
 *   （2026-12-15 独立复核实测：注册表少 `2xl` ⇒ ⇒ 删掉覆盖表的 `2xl` 档，闸普通跑判绿）
 *   ⇒ ⇒ 权威来源必须是**实装的包**（`theme.css` 里那几行 `--shadow-<档>`）⇒ ⇒ 手抄的那份只当**镜像**。
 * ⚠️ 读不到时（没装依赖）⇒ ⇒ 闸按注册表判，并在读数里**说清没做交叉核对**。
 */
export const TAILWIND_THEME_CSS = 'shadow-desktop/node_modules/tailwindcss/theme.css';

/**
 * 允许保留**自制**浮层的文件（连同理由 ⇒ 理由不许是「懒得改」）。
 *
 * 判据只钉「不许手写浮层」这一条 ⇒ ⇒ 例外必须逐条可辩。
 */
export const ALLOWED_CUSTOM_OVERLAYS = [
  {
    rel: 'shadow-desktop/src/components/settings/StorageMigrationDialog.tsx',
    why: '维护态弹层：Esc / 点遮罩都**不许**关（见文件头「维护状态不是故障」）⇒ ⇒ Radix Dialog 会强制关 ⇒ ⇒ 只能自制；但它的 `shadow-xl` 已被 R1 的全档覆盖解析到 --shadow-elevation-lg。',
  },
  {
    rel: 'shadow-desktop/src/components/PWAInstallPrompt.tsx',
    why: '是**横幅 / toast** 形态（不是模态）⇒ ⇒ 不用 Dialog 原语；但定位与阴影已令牌化（fixed ＋ shadow-lg ⇒ ⇒ 解析到 --shadow-elevation-lg）。',
  },
];

/**
 * 孤儿浮层 —— **已知缺口**，显形而不是隐形。
 *
 * ⚠️ 这两个组件的类名（.modal-backdrop / .modal-container / .move-session-*）
 *   在本仓**整仓零 CSS 定义** ⇒ ⇒ 一旦接上产品就会以文档流里的裸 div 渲染
 *   （无定位、无阴影）；而且它们**产品零调用**（只有测试引用）
 *   ⇒ ⇒ 本刀不给死代码重写样式（那是另一刀的事）
 *   ⇒ ⇒ 但闸要求：它们**必须仍然零调用**
 *   ⇒ ⇒ 谁把它们接到产品上，闸立刻红 ⇒ ⇒ 「先迁到原语，再从名单里划掉」。
 */
export const ORPHAN_OVERLAYS = [
  {
    rel: 'shadow-desktop/src/components/MoveSessionDialog.tsx',
    why: '类名整仓零 CSS 定义 ＋ 产品零调用（只有 tests/components/MoveSessionDialog.test.tsx 引用）。',
  },
  {
    rel: 'shadow-desktop/src/components/DelegateToPeerDialog.tsx',
    why: '同上（只有 tests/components/DelegateToPeerDialog.test.tsx 与 tests/e2e/discovery-flow.test.tsx 引用）。',
  },
];

/**
 * **菜单浮层的底座＝astryx**（2026-12-16 用户裁定）。
 *
 * ⚠️ 为什么要有这一族：2026-12-15 那一刀把两个菜单做成 **Radix 底座**，
 *   当时的理由是「astryx 的阴影走它自己的 --shadow-low/med/high ⇒ 第二套真相源」。
 *   **2026-12-16 这个理由已被消掉**（见 ASTRYX_SHADOW_ALIASES）⇒ ⇒ 菜单回到 astryx。
 *   ⇒ ⇒ 这一族把「底座」钉死：**改了就得改判据**，不许悄悄回退。
 *
 * 行为锚点＝**import 那几行**（不是类名、不是 DOM 形状）⇒ ⇒
 * 上游改编译产物不会让这一族红，红只因「底座真的换了」。
 */
export const ASTRYX_MENU_BASE = [
  {
    rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx',
    import: '@astryxdesign/core/DropdownMenu',
  },
  {
    rel: 'shadow-desktop/src/components/ui/context-menu.tsx',
    import: '@astryxdesign/core/ContextMenu',
  },
];

/**
 * **不许再出现的菜单底座 import**（全仓 src 面扫）。
 * ⚠️ 只钉**菜单**这两个包 —— dialog / alert-dialog / select 还在 Radix 上
 *   （理由见 2026-12-16 的方案文档：astryx 的 Dialog 走原生 <dialog>，
 *   本仓 jsdom 台架没有 <dialog> 实现 ⇒ 迁移前要先补 polyfill）。
 */
export const FORBIDDEN_OVERLAY_IMPORTS = [
  '@radix-ui/react-dropdown-menu',
  '@radix-ui/react-context-menu',
];

/**
 * **astryx 的阴影命名空间必须是我们 elevation 令牌的别名**。
 *
 * ⚠️ 这一族守的是「**单一真相源**」在 astryx 那一侧的落点：
 *   astryx 的浮层读 --shadow-low/med/high（定义在 theme-neutral 的主题里）
 *   ⇒ ⇒ 若这里不钉成别名，astryx 浮层的阴影就是**第二套真相源**
 *   ⇒ ⇒ 菜单迁到 astryx 之后又会把阴影真相源劈成两半。
 */
export const ASTRYX_THEME_FILE = 'shadow-desktop/src/styles/astryxTheme.ts';

/** [astryx 的 token 名, 必须指向的我们的令牌] */
export const ASTRYX_SHADOW_ALIASES = [
  ['--shadow-low', 'var(--shadow-elevation-sm)'],
  ['--shadow-med', 'var(--shadow-elevation-md)'],
  ['--shadow-high', 'var(--shadow-elevation-lg)'],
];

/** 桌面端源码面（相对仓根） */
export const DESKTOP_SRC = 'shadow-desktop/src';

/**
 * 滚动条规则里**必须**用到的令牌变量 —— 缺一个 ⇒ ⇒ 那一项就写死在 CSS 里了。
 * ⚠️ 这张表是 R2 的行为锚点：判据看的不是「文件里有没有滚动条字样」，
 *   而是「滑块/轨道/宽度/圆角/hover 的取值**是不是全部来自令牌**」。
 */
export const REQUIRED_SCROLLBAR_VARS = [
  'var(--scrollbar-width)',
  'var(--scrollbar-radius)',
  'var(--scrollbar-track)',
  'var(--scrollbar-thumb)',
  'var(--scrollbar-thumb-hover)',
];

/** 滚动条规则的唯一真相源 */
export const SCROLLBAR_CSS = 'shadow-desktop/src/styles/scrollbar.css';

/** Tailwind 主题配置（阴影覆盖表在这里） */
export const TAILWIND_CONFIG = 'shadow-desktop/tailwind.config.ts';

