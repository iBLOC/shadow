/**
 * 桌面端浮层与滚动条闸 —— 数据／豁免表
 *
 * ⚠️ **这里只放「事实」与「例外」** —— 判据本体在 lib/desktop-overlay-surface.mjs。
 *
 * 2026-12-15 · 桌面端菜单浮层与滚动条统一那刀
 */

/**
 * 判据族数（自检要印 N/N）。
 *
 * ⚠️ **不许手写一个会漂的数** —— 真源是下面那份 `RULE_FAMILY_IDS` 清单
 *   （R1–R13 旧族 ＋ R14/R15/R16 ＋ R17 ＝ 17 族）
 *   ⇒ ⇒ `lib/desktop-overlay-surface.mjs` 的 runGate 每次跑都跟它**对账**
 *      （族号逐字同序 ＋ 数目相同 ⇒ ⇒ 对不上就抛错 ⇒ ⇒ 退出码 2「判不了」）
 *   ⇒ ⇒ 自检里也有一条「数目一致」的判据
 *   ⇒ ⇒ 改了一族忘了改这个数 ⇒ ⇒ 闸会红，不会「打印着 16 族、实际跑 15 族」。
 */
export const RULE_COUNT = 17;

/**
 * 判据族清单 —— **族数的真源**（数目与顺序都要跟 runGate 里那个 families 数组一致）。
 * ⚠️ 为什么要有它：RULE_COUNT 是「读数」，这张清单是「事实」
 *   ⇒ ⇒ 读数不许自己长出来 ⇒ ⇒ 事实变了读数就得跟着变。
 */
export const RULE_FAMILY_IDS = [
  'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8',
  'R9', 'R10', 'R11', 'R12', 'R13', 'R14', 'R15', 'R16',
  'R17',
];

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
    rel: 'shadow-desktop/src/components/PWAInstallPrompt.tsx',
    why: '是**横幅 / toast** 形态（不是模态、也没有触发器可锚）⇒ ⇒ 不用 Dialog 原语；但定位与阴影已令牌化（fixed ＋ shadow-overlay ⇒ ⇒ 解析到 --shadow-overlay＝浮层档）。⚠️ 2026-12-20：StorageMigrationDialog（原自制维护态弹层）**已换组件库原语**（astryx Dialog ＋ purpose="required"＝Esc 与点遮罩都不关）⇒ ⇒ 从这份名单里划掉。',
  },
  {
    rel: 'shadow-desktop/src/components/StartupScreen.tsx',
    why: '是**启动画面的退场层**（不是模态）⇒ ⇒ 门一开页面已经在下面挂好，它只盖在上面淡出那三百多毫秒就摘 ⇒ ⇒ 全程 `pointer-events: none`、没有焦点可管 ⇒ ⇒ Dialog 原语的遮罩 / Esc / 焦点陷阱一样都用不上；等大脑的那一阵它在流内、不出手（全局错误框照旧盖在它上面）。',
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
    why: '产品零调用（只有 tests/components/MoveSessionDialog.test.tsx 引用）。⚠️ 2026-12-20：它的**外壳**已换组件库对话框原语（astryx Dialog）⇒ ⇒ 但内层那些 .move-session-* / .modal-header 类名**仍是零定义的旧债** ⇒ ⇒ 重写内层长相（或删掉整个组件）是另一刀的事 ⇒ ⇒ 本闸只要求它**仍然零调用**。',
  },
  {
    rel: 'shadow-desktop/src/components/DelegateToPeerDialog.tsx',
    why: '同上（只有 tests/components/DelegateToPeerDialog.test.tsx 与 tests/e2e/discovery-flow.test.tsx 引用）；外壳同样已换组件库对话框原语，内层类名仍是零定义旧债。',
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
 * **不许再出现的浮层底座 import**（全仓 src 面扫）。
 * ⚠️ 菜单那两个包：2026-12-16 起就在 astryx 上（当时的 Radix 理由已被消掉）。
 * ⚠️ dialog / alert-dialog 这两个包：**2026-12-20 已迁到 astryx**
 *   （迁移前的拦路虎是「astryx 的 Dialog 走原生 <dialog>，而本仓 jsdom 台架
 *   没有 <dialog> 实现」⇒ ⇒ 台架垫片已补：shadow-desktop/tests/setup.ts
 *   里的 showModal/close 垫片）⇒ ⇒ 现在**不许**再 import 这两个包。
 * ⚠️ 只剩 `@radix-ui/react-select` 还在 Radix 上（理由见 ui/select.tsx 的文件头：
 *   组件库的单选原语是**数据驱动**的 ⇒ ⇒ 选项级 data-value 透传不了 ⇒ ⇒
 *   native-select 适配层与 e2e 判据读不到真值 ⇒ ⇒ 换它要连判据一起重写）。
 */
export const FORBIDDEN_OVERLAY_IMPORTS = [
  '@radix-ui/react-dropdown-menu',
  '@radix-ui/react-context-menu',
  '@radix-ui/react-dialog',
  '@radix-ui/react-alert-dialog',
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


/**
 * **浮层档阴影令牌**（2026-12-16）—— 菜单/下拉/对话框那一档。
 *
 * ⚠️ **为什么要有第四档**（真机原生窗口实测，2026-12-16）：
 *   astryx 的 Popover 表面读 `var(--shadow-low)`，而 --shadow-low 的别名指向
 *   `--shadow-elevation-sm`（一档 2px 虚线）⇒ ⇒ 真机实测菜单面的 computed
 *   box-shadow = `rgba(0,0,0,0.28) 0px 1px 2px 0px`
 *   ⇒ ⇒ 暗色下落在 rgb(10,10,11) 的页面上 ＝ **肉眼零分层**（菜单像贴纸）。
 *   ⇒ ⇒ 而 astryx 原生那档是**两层**（0 1px 1px ＋ 0 2px 8px）、暗色还带一道
 *   `inset 0 0 0 1px oklch(1 0 0 / 8%)` 内描边 ⇒ ⇒ 别名把这两样都抹掉了。
 * ⇒ ⇒ 所以浮层表面要**显式**走「浮层档」：lg 的投影 ＋ 一道 1px 内描边。
 */
export const OVERLAY_SHADOW_TOKEN = '--shadow-overlay';

/** 浮层档必须**由 elevation 令牌算出来**（不许自己写一套数值） */
export const OVERLAY_SHADOW_COMPOSED_FROM = 'var(--shadow-elevation-lg)';

/** 生成的 token 落地文件 */
export const TOKENS_CSS = 'shadow-desktop/src/styles/tokens.css';

/** 桌面端样式入口（astryx 浮层表面的阴影覆盖写在这里） */
export const INDEX_CSS = 'shadow-desktop/src/index.css';

/** astryx 画出来那层浮层表面的规范类名（astryx 自己文档：Canonical broad target） */
export const ASTRYX_POPOVER_CLASS = 'astryx-popover';

/**
 * **浮层内容层的类名锚点** —— 每一项给一个「能认出内容层那串类名」的标记。
 * ⚠️ 用途：内容层**不许带裸 `border` 类** —— 裸 `border` 只给宽度不给颜色，
 *   颜色回退到 `currentcolor` ⇒ ⇒ 暗色下就是一道近白描边（真机实测
 *   `border: 1px solid rgb(250,250,250)`）⇒ ⇒ 靠本仓 `@layer base` 的
 *   `border-color` 兜底**兜不住**：astryx 的 reset 层排在我们那层**上面**。
 */
export const OVERLAY_CONTENT_ANCHORS = [
  {
    rel: 'shadow-desktop/src/components/ui/select.tsx',
    marker: 'max-h-[--radix-select-content-available-height]',
  },
  {
    rel: 'shadow-desktop/src/components/ui/dialog.tsx',
    marker: 'dialog-surface',
  },
  {
    rel: 'shadow-desktop/src/components/ui/alert-dialog.tsx',
    marker: 'alert-dialog-surface',
  },
  {
    rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx',
    marker: 'menu-surface',
  },
  {
    rel: 'shadow-desktop/src/components/ui/context-menu.tsx',
    marker: 'menu-surface',
  },
];

/**
 * **浮层表面必须走浮层档**（2026-12-20 这一刀新增 · R13）。
 *
 * ⚠️ **为什么是「点名清单」而不是「扫出所有 fixed 就是浮层」** ——
 *   「谁真的是浮层」是需要人判断的（卡片也是 fixed，聊天列也是浮层容器…）
 *   ⇒ ⇒ 自动扫会把一堆不是浮层的东西拖进来 ⇒ ⇒ 判据会失真。
 *   ⇒ ⇒ 这里把**人判断过**的面钉成清单：改档就红；将来新增浮层，
 *      由这一族的新增条目补上（漏了要补条目，不是闸自己会猜）。
 *
 * ⚠️ 每一项给一个「能认出表面那串类名」的标记（与 R10 同一手法）
 *   ⇒ ⇒ 标记认不出 ⇒ 判红（「判不了」不许当干净）。
 */
export const OVERLAY_TIER_ANCHORS = [
  {
    rel: 'shadow-desktop/src/components/PWAInstallPrompt.tsx',
    marker: 'bottom-4 right-4 z-50',
    expect: ['overlay-surface'],
    why: 'PWA 安装横幅 —— 固定定位的浮层面（2026-12-15 那一刀前是文档流里的裸 div，零阴影）。'
      + '⚠️ 2026-12-24：投影走表面类 overlay-surface（**不许**再挂 shadow-overlay 工具类）。',
  },
  {
    rel: 'shadow-desktop/src/components/settings/StorageMigrationDialog.tsx',
    marker: 'max-w-[min(480px,92vw)]',
    expect: [],
    why: '维护态模态 —— Esc／点遮罩都不许关 ⇒ ⇒ 走组件库 Dialog 的 purpose="required"（2026-12-20 换原语）。'
      + '⚠️ 2026-12-24：表面类 dialog-surface 由**原语**加（ui/dialog.tsx）⇒ ⇒ 调用点**零投影类**。',
  },
  {
    rel: 'shadow-desktop/src/pages/ConversationPage.tsx',
    marker: 'fixed bottom-6 left-1/2 z-[60]',
    expect: ['overlay-surface'],
    why: '对话页的复制结果浮条（toast）—— 固定定位的浮层面。'
      + '⚠️ 2026-12-24：投影走表面类 overlay-surface。',
  },
];

/**
 * **标准属性必须被 @supports 隔开**（2026-12-16 真机实测）。
 *
 * ⚠️ Chromium（WebView2 ＝ Chromium 148）的规则：**元素上一旦写了
 *   `scrollbar-width` / `scrollbar-color`，`::-webkit-scrollbar*` 整族被忽略**
 *   （对照实验：只写 `::-webkit-scrollbar{width:20px}` 的元素，实测槽位仍 10px）
 * ⇒ ⇒ 于是宽度/圆角/hover 这三件**只有伪元素做得到**的东西在真正出货的
 *   引擎里全是死代码 ⇒ ⇒ 这就是「滚动条一直没做对」的真因。
 * ⇒ ⇒ 所以标准属性必须写在「不认伪元素的引擎」那一支里。
 */
export const SCROLLBAR_STANDARD_GUARD = '@supports not selector(::-webkit-scrollbar)';

/**
 * **菜单统一语言的文件**（2026-12-17 菜单整体重建那一刀）。
 *
 * ⚠️ 为什么要有这一族：2026-12-17 之前，桌面端的菜单面**散在四个地方**：
 *   下拉面靠 index.css 的 `.astryx-popover` 一条规则，右键菜单与子菜单
 *   走 astryx 自己的 `--shadow-low`（单层黑硬边），下拉选择走 Tailwind 的
 *   `shadow-overlay`，原生 select 走浏览器自己 ⇒ ⇒ 四种长相、四套规则。
 * ⇒ ⇒ 这一族把「四个菜单面共用一把尺」钉成**行为锚点**：
 *   ① 表面必须走**浮层档**（--shadow-overlay）；
 *   ② 三个原语必须各自挂上同一个表面类；
 *   ③ 几何数值必须在令牌里（tokens.css ← design-tokens.json 的 menu 段）。
 */
export const MENU_CSS = 'shadow-desktop/src/styles/menus.css';

/** 表面类（三个原语都挂它）—— 改名会红（那一格就是「同一把尺」的锚点）。 */
export const MENU_SURFACE_CLASS = 'menu-surface';

/** 行类 */
export const MENU_ROW_CLASS = 'menu-row';

/** 三个菜单原语 —— 每一个都必须挂上表面类。 */
export const MENU_SURFACE_ANCHORS = [
  { rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx' },
  { rel: 'shadow-desktop/src/components/ui/context-menu.tsx' },
  { rel: 'shadow-desktop/src/components/ui/select.tsx' },
];

/** 菜单几何令牌 —— 数值必须在令牌里（不许散写在 CSS 里）。 */
export const MENU_GEOMETRY_TOKENS = [
  '--menu-surface-radius',
  '--menu-surface-padding',
  '--menu-surface-min-width',
  '--menu-surface-max-height',
  '--menu-row-radius',
  '--menu-row-min-height',
  '--menu-row-padding-block',
  '--menu-row-padding-inline',
  '--menu-row-gap',
];

/**
 * **产品里不许再有子菜单调用点**（2026-12-28 聊天记录连续形态刀 · **口径反转**）。
 *
 * ⚠️ **这一族原来要求什么**：2026-12-18 那一刀要求「子菜单必须有活体调用点」
 *   ⇒ ⇒ 因为子菜单那一面（flyout）是 astryx **内部**画的（没有类名钩子）
 *   ⇒ ⇒ 它的长相靠结构选择器 `[popover] > [role=menu]` 兜住
 *   ⇒ ⇒ 但结构选择器兜的是「**形状**」，不是「它有没有真的被打开过」
 *   ⇒ ⇒ 若产品零调用点 ⇒ ⇒ 那一面永远是「组件在、无调用点」
 *   ⇒ ⇒ 它的阴影档／圆角／描边**永远量不到**。
 *
 * ⚠️ **为什么必须反转（不许压红、不许删闸）**：2026-12-28「聊天记录连续形态」
 *   那一刀把**会话概念整族退役** —— 新建会话菜单 `ConversationCreateMenu.tsx`
 *   连同它那一级子菜单（会话类型）一起删掉 ⇒ ⇒ **产品里子菜单已经没有主人**
 *   ⇒ ⇒ 剩下的调用点只可能是**退役概念的唯一残留** ⇒ ⇒ 口径要反过来钉：
 *   **产品里不许再有子菜单调用点**（一回来就判红）。
 *
 * ⚠️ **为什么排除 `components/ui/`**：那一层是**原语封装**
 *   （它自己定义 `DropdownMenuSub` 这些符号）⇒ ⇒ 它不算产品调用点
 *   ⇒ ⇒ 原语可以留着；将来别处真要用子菜单时，按「改口径」流程改这一族即可。
 */
/**
 * ⚠️ **为什么列全六个符号名，而不是一个前缀** —— 2026-12-18 的接线证据钻实测：
 *   把产品里的 `DropdownMenuSub` **改名**成 `DropdownMenuSubX`
 *   ⇒ ⇒ 若按前缀 `includes()` 判 ⇒ ⇒ **仍然命中** ⇒ ⇒ 闸放行
 *   ⇒ ⇒ 那把尺子被改个名就失效 ⇒ ⇒ 失败长得像成功。
 *   ⇒ ⇒ 所以这里列**完整符号名**，且匹配时带**词边界**（`\b...\b`）
 *   ⇒ ⇒ 改名 ⇒ ⇒ 立刻判红。
 */
export const MENU_SUBMENU_FORBIDDEN_MARKERS = [
  'DropdownMenuSub',
  'DropdownMenuSubTrigger',
  'DropdownMenuSubContent',
  'ContextMenuSub',
  'ContextMenuSubTrigger',
  'ContextMenuSubContent',
];

/** 原语封装目录前缀 —— 它的定义不算产品调用点。 */
export const MENU_SUBMENU_EXCLUDED_PREFIX = 'shadow-desktop/src/components/ui/';

/**
 * **菜单内不许自带滚动条规则**。
 *
 * ⚠️ 为什么：滚动条的真身是 styles/scrollbar.css（标准属性给不认私有伪元素的
 *   引擎 ＋ 私有伪元素给 Chromium/WebKit，**两套互斥**）⇒ ⇒ 菜单内的滚动
 *   **继承**全局那一套；若菜单文件自己再写一份 ⇒ ⇒ 就成了第二处真相源
 *   ⇒ ⇒ 宽度/圆角/hover 三件在 Chromium 上又会整族失效（2026-12-16 真机实测）。
 */
export const MENU_SCROLLBAR_FORBIDDEN = ['::-webkit-scrollbar', 'scrollbar-width', 'scrollbar-color'];

/**
 * **侧栏那一格**（2026-12-27 侧栏灰影那一刀新增 · R17 的行为锚点）。
 *
 * ⚠️ **为什么是这一格**：astyx 的 `SideNav` **根盒**自带两条样式 ——
 *   ❶ `styles.root.width` 把宽度**写死 260px**
 *   ❷ `styles.root.backgroundColor` 是 **`inherit`**
 * ⇒ ⇒ ❷ 把侧栏那层半透明玻璃**在侧栏自己画过的那层之上再画一遍**
 *      ⇒ ⇒ 多叠一层 alpha ⇒ ⇒ 侧栏那块区域**读起来就是一块更浅的灰面板**
 *      ⇒ ⇒ **它从来不是 box-shadow** ⇒ ⇒ 2026-12-24 那一刀（浮层投影单一出处）
 *          **结构上就治不到它** ⇒ ⇒ 这就是「这个阴影提了很久为什么还是有」的答案。
 * ⇒ ⇒ ❶ 则是另一半：导航根盒 260px 比侧栏内容盒（227px）宽 ⇒ ⇒ 越界。
 */
export const SIDEBAR_LAYOUT = 'shadow-desktop/src/components/Layout.tsx';

/**
 * **浮层投影的单一出处**（2026-12-24 浮层阴影单一来源那一刀）。
 *
 * ⚠️ 为什么要有这一族（这一刀挖到的根）：
 *   浮层投影在 2026-12-24 之前有**三个出处** ——
 *   ❶ styles/menus.css 的表面规则（菜单面）
 *   ❷ index.css 的 .dialog-surface（对话框）
 *   ❸ **Tailwind 的 `shadow-overlay` 工具类**（两个浮条）
 *      ⇒ ⇒ ❸ 会把同一个令牌包成 `--tw-shadow` ＋ 四道透明层
 *      ⇒ ⇒ 实测：同一个令牌，菜单面算出来是 3 段、浮条是 7 段
 *      ⇒ ⇒ 「同一个浮层语言」这件事在仓里有三个拼法。
 *   ⇒ ⇒ 现在只留**一处**声明（styles/overlays.css ① 那条规则）。
 */
export const OVERLAYS_CSS = 'shadow-desktop/src/styles/overlays.css';

/**
 * 浮层表面的三个入口类 —— **必须都落在那一条规则里**。
 * ⚠️ `.menu-surface` ＝ 菜单面（astyx 下拉／右键／子菜单 ＋ Radix 下拉选择）
 * ⚠️ `.dialog-surface` ＝ 对话框／确认框
 * ⚠️ `.overlay-surface` ＝ 自绘浮层（两个浮条）
 */
export const OVERLAY_SURFACE_CLASSES = ['overlay-surface', 'menu-surface', 'dialog-surface'];

/**
 * 结构兜底 —— 组件库**内部**画的那一面（没有类名钩子）。
 * ⚠️ 右键菜单与子菜单面就靠它 ⇒ ⇒ 不许删。
 */
export const OVERLAY_SURFACE_STRUCTURAL = "[popover] > [role='menu']";

/**
 * 组件库的包裹层 —— **不许画表面**（一个浮层只画一个盒子）。
 * ⚠️ 2026-12-24 真渲染实测：它自己画底色 ＋ 圆角 12px，
 *   而画投影的是内层面（圆角 10px）⇒ ⇒ 四角上投影比面板内缩 2px
 *   ⇒ ⇒ 这就是「菜单还有阴影」的观感来源（错位，不是太重）。
 */
export const OVERLAY_WRAPPER_CLASS = 'astryx-popover';

/**
 * **浮层档的旧拼法**（Tailwind 工具类）—— 不许再出现。
 * ⚠️ 它把同一个令牌包成另一套计算值 ⇒ ⇒ 同一个浮层语言两种拼法。
 */
export const FORBIDDEN_OVERLAY_SHADOW_CLASS = 'shadow-overlay';
