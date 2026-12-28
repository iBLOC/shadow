/**
 * 桌面端菜单宽度闸 —— 数据／锚点表
 *
 * ⚠️ **这里只放「事实」** —— 判据本体在 lib/desktop-menu-width.mjs。
 *
 * 2026-12-19 · 桌面端菜单浮层宽度上限那一刀
 */

/** 判据族数（自检要印 N/N） */
export const RULE_COUNT = 6;

/* ── 文件锚点（相对仓根）──────────────────────────────────────────────── */

/** 令牌源（唯一真相源） */
export const TOKENS_JSON = 'design-tokens.json';

/** 生成的令牌落地文件 */
export const TOKENS_CSS = 'shadow-desktop/src/styles/tokens.css';

/** 菜单统一语言（表面规则与宽度公式的真身） */
export const MENU_CSS = 'shadow-desktop/src/styles/menus.css';

/** 主导航侧栏（侧栏宽度的基准容器） */
export const LAYOUT_TSX = 'shadow-desktop/src/components/Layout.tsx';

/** 对话页的第二列（与主导航侧栏同宽） */
export const CONVERSATION_PAGE = 'shadow-desktop/src/pages/ConversationPage.tsx';

/** 下拉选择原语（Radix 底座 —— 「面板＝触发器宽」那一族口径住在它附近） */
export const SELECT_TSX = 'shadow-desktop/src/components/ui/select.tsx';

/** 下拉菜单原语（astyx 底座） */
export const DROPDOWN_TSX = 'shadow-desktop/src/components/ui/dropdown-menu.tsx';

/** 右键菜单原语（astyx 底座） */
export const CONTEXT_TSX = 'shadow-desktop/src/components/ui/context-menu.tsx';

/**
 * **已退役的「新建会话菜单」文件** —— 2026-12-28 聊天记录连续形态刀随会话概念
 * 整族退役、把这个文件删掉了 ⇒ ⇒ 口径反过来：**不许再存在**（一回来就判红）。
 */
export const RETIRED_CREATE_MENU_TSX = 'shadow-desktop/src/components/chat/ConversationCreateMenu.tsx';

/** 桌面端源码面（扫「散落的宽度常量」用） */
export const DESKTOP_SRC = 'shadow-desktop/src';

/* ── 令牌名（宽度三条口径）────────────────────────────────────────────── */

/** 侧栏宽度 —— **地基** */
export const SIDEBAR_TOKEN = '--sidebar-width';

/** 浮层宽度上限 —— 由侧栏宽度派生 */
export const MAX_WIDTH_TOKEN = '--menu-surface-max-width';

/** 触发器宽上限 —— 由浮层宽度上限派生（Radix「面板＝触发器宽」越不过它） */
export const TRIGGER_WIDTH_TOKEN = '--menu-surface-trigger-width';

/** 菜单自己想要的宽（面宽地板，不是上限） */
export const PREFERRED_WIDTH_TOKEN = '--menu-surface-preferred-width';

/** 令牌源里的键 —— 侧栏宽度那一段的真身 */
export const SIDEBAR_TOKEN_KEY = 'sidebarWidth';

/** 侧栏容器的类名（必须吃令牌，不许写死数字） */
export const SIDEBAR_WIDTH_CLASS = 'w-[var(--sidebar-width)]';

/** 触发器宽上限在公式里的写法 */
export const TRIGGER_WIDTH_IN_FORMULA =
  'min(var(--radix-select-trigger-width), var(--menu-surface-trigger-width))';

/** 一个「像样的长度」的写法 —— 用来认「写死的数字」 */
export const LITERAL_LENGTH_RE = /^\d+(\.\d+)?(px|rem|em|ch|vh|vw|%)$/;

/** 一个「像样的 Tailwind 宽度任意值」的写法 —— w-[260px] 那一族 */
export const LITERAL_W_ARBITRARY_RE = /\bw-\[(\d+(?:\.\d+)?(?:px|rem|em|ch|vh|vw))\]/g;

/** 一个「像样的 Tailwind 宽度刻度」的写法 —— w-44 那一族 */
export const LITERAL_W_SCALE_RE = /\bw-(\d{1,3})\b/g;
