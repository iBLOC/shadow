# Shadow 桌面端 —— 菜单浮层「观感闭环」那一刀（2026-12-18）

> **结论先行**：这一刀把「菜单浮层的观感与组件库方案一致」从**代码层**推到**可见观感层**，
> 并且把一件被掩盖的事摆到了台面上：
>
> **闸自称「12 族全过」，但 R11／R12 从来没有对真仓跑过一次** ——
> 判据函数写好了、合成夹具自测也绿了（30/30 被抓住），
> 可 `runGate` 里**根本没有调用它们** ⇒ ⇒ 闸只拿夹具自测、**真仓一次没被扫过**
> ⇒ ⇒ 「失败长得像成功」。
>
> 本刀四件事：
> ❶ **R11／R12 真正接线**（接线当场把闸判红 —— 那条红就是「子菜单零活体调用点」）；
> ❷ **子菜单做成活体实例**（产品里新建会话菜单长出一级子菜单，第三刀那种「组件在、无调用点」交差不复存在）；
> ❸ **真实 Chromium 真渲染**逐面量读数：四个菜单面的阴影／圆角／底色／内边距**逐字同源**；
> ❹ 顺手修掉两处**真缺陷**：下拉菜单内边距被清零（行贴圆角边缘）＋ astryx 包裹层与菜单面**双影**。

**分支** `feat/auto-20261218-430f53cb`　**工作树** `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261218-430f53cb`
**基点** `84937f62`（master）　**未合 master、未推远端**

---

## ① 这一刀落了什么

**❶ R11／R12 真正接线（这一刀的第一根骨头）** ——
`scripts/lib/desktop-overlay-surface.mjs` 的 `runGate()` 里**新接上**两族：

```js
violations.push(...ruleMenuSurfaceUnified({
  menusCss: readRel(root, MENU_CSS),
  tokensCss: readRel(root, TOKENS_CSS),
  designTokensJson: tjText,
  anchors: MENU_SURFACE_ANCHORS,
  sources,
}));
violations.push(...ruleMenuScrollSingleSource({ menusCss: readRel(root, MENU_CSS) }));
```

**接线当场闸就红了**（这是接线证据，不是推测）：

```
✗ 违规 1 条：
  [menu-submenu-no-live-callsite] shadow-desktop/src
      产品里零子菜单调用点
▶ 变异用例（并入普通跑）：30/30 被抓住
⇒ ⇒ ✗ 红：1 条违规（退出码 1）。
```

⇒ ⇒ 那条红**就是本刀要修的东西**：子菜单那一面（flyout）在产品里零调用点 ⇒ ⇒ 它的阴影档／圆角／描边**永远量不到**。

**❷ R11 新增一格「子菜单必须有活体调用点」** —— 判据本体：`scripts/lib/desktop-overlay-surface.mjs` 的 `ruleMenuSurfaceUnified()` 第 (d) 款；
常量：`scripts/lib/desktop-overlay-surface-registry.mjs` 的 `MENU_SUBMENU_LIVE_MARKERS` / `MENU_SUBMENU_EXCLUDED_PREFIX`。
⚠️ **匹配带词边界**（`\b...\b`，六个完整符号名）—— 这不是洁癖：接线证据钻实测出，
按前缀 `includes()` 判的话，把 `DropdownMenuSub` **改名**成 `DropdownMenuSubX` 仍会被算成「有调用点」
⇒ ⇒ 尺子被改个名就失效 ⇒ ⇒ 失败长得像成功。

**❸ 子菜单做成活体实例（产品里真能打开）** ——
新组件 `shadow-desktop/src/components/chat/ConversationCreateMenu.tsx`（产品的「新建会话」菜单），
把三种会话类型收进**一级子菜单**：

```
[+] 新建会话 ▾
  └─ 会话类型 ▸
       ├─ 文本对话   默认
       ├─ 语音对话
       └─ 视频对话
```

⚠️ **本刀唯一的 IA 取舍（如实写清）**：三种会话类型从**平铺**收进**一级子菜单** ——
能力一条没少、没造任何新功能，变的只是**层级**；这是「让子菜单成为活体」所付的代价。
⚠️ **抽成独立组件的第二层用意**：实拍台架 import 的就是**这一份** ⇒ ⇒ 台架读数与产品观感**同源**（不是复制品）。

**❹ 修掉真缺陷 ①：下拉菜单的内边距被清零** ——
`styles/menus.css` 里原有 `.astryx-popover > [role='menu'] { padding: 0 !important; }`，
它的前提是「宿主才是表面、列表不该再带内边距」。**实测证伪**：

| 元素 | 实测（暗色，Chromium 1255） |
|---|---|
| 包裹层 `.astryx-popover`（直接父层） | 底色 `rgba(0,0,0,0)` ＋ 内边距 `0px` ＋ 圆角 `0px` ＋ 投影 `none` |
| 内层 `[role=menu]`（真正画表面） | 底色 `rgb(17,17,19)` ＋ 圆角 `10px` ＋ 投影＝浮层档 |

⇒ ⇒ 真正画表面的是**内层** ⇒ ⇒ 那条规则把**真表面**的内边距清成了 0
⇒ ⇒ 下拉菜单的行**贴着圆角边缘**（其余三个面都是 4px）⇒ ⇒ 四面又不一致。**已删该规则。**

**❺ 修掉真缺陷 ②：双影（阴影比规格重一倍）** ——
astyx 的下拉菜单有**两层盒子**：包裹层 `.astryx-popover` ＋ 内层 `[role=menu]`。
包裹层自己会画一道 `--shadow-low`（暗色下实测 `rgba(0,0,0,0.28) 0px 1px 2px 0px` ＝ **一道黑硬边**），
与菜单面自己那道浮层档**叠在一起** ⇒ ⇒ **双影**。
⚠️ 之前 index.css 里的 `.astryx-popover { box-shadow: var(--shadow-overlay) !important; }` 只是把
那道硬边**换成另一档** ⇒ ⇒ 仍是两道 ⇒ ⇒ 还是双影。
⇒ ⇒ **处置是「清零」不是「换一档」**：包裹层 `box-shadow: none !important;`，阴影**只由菜单面画一道**。
⇒ ⇒ 这就是用户看到的「已装的包里菜单仍有阴影」的机理（那不是错觉，是真的多了一道）。

**❻ 闸 R8 改判（判据跟着实测走，并写清改判理由）** ——
R8 原来钉的是「`.astryx-popover` 要走浮层档」；2026-12-18 的实测证明那条规则**正是双影的来源**
⇒ ⇒ R8 现在钉「**包裹层只许 `none`**」；菜单面那道浮层档由 R11（menus.css）盯。
⚠️ 改判不是改弱：R8 的变异用例从 1 条变 3 条（浮层档 ⇒ 红／黑硬边 ⇒ 红／已清零 ⇒ **不许红**），
并新增一条**正控**（尺子不许误伤）。

**❼ 实拍与量测工具落仓（可复跑）** ——
`shadow-desktop/scripts/capture-menu-overlays.mjs`（真实 Chromium ＋ 逐面读回计算样式 ＋ **规则归因**）
＋ `shadow-desktop/scripts/menu-overlay-harness/`（台架，用**产品组件**）
＋ `shadow-desktop/scripts/drill-menu-overlay-gate.mjs`（**改坏真仓 ⇒ 看闸是否当场红 ⇒ 复原并校验哈希**）。
产物落在 `shadow-desktop/captures/menu-overlay-20261218/`（10 张 PNG ＋ `report.json`）。

**❽ 阴影／圆角／描边／层级一并对齐** ——
四个面的表面**逐字同源**（读数见 ④）：阴影＝`--shadow-overlay`（elevation-lg ＋ 1px 内描边）、
圆角＝`--menu-surface-radius`（10px）、底色＝`hsl(var(--popover))`、内边距＝`--menu-surface-padding`（4px）、
层级＝全部走**原生 popover 顶层**（top layer）⇒ ⇒ 天然压过任何 z-index。

---

## ② 浮层全盘点 ＋ 组件库映射（桌面端**全部**浮层面）

盘点口径：全树扫 `role=menu/menuitem/listbox/dialog`、手写 `fixed inset-0`／`absolute` 弹层、
`onContextMenu`、原生 `<select>`／`<option>`、以及 `components/ui/` 下的原语封装。

| # | 面类型 | 调用点 | 底座（现） | 表面元素 | 走 menus.css 统一尺 | 判定（换 / 保留 ＋ 理由） |
|---|--------|--------|-----------|----------|------------------|------------------------|
| ① | 右键菜单 | `pages/ConversationPage.tsx:1566`（Root／Trigger 1576／`onContextMenu` 1578／Content 1770／Item 1771·1786） | astryx `ContextMenu` | 内层 `[role=menu]` | ✅ `menu-surface` | **保留 astryx**：定位／贴边翻转／键盘导航／焦点归还本仓无等价物；闸 R6 钉死底座 |
| ② | 下拉菜单 | `components/chat/ConversationCreateMenu.tsx`（本刀新抽）＋ `pages/ConversationPage.tsx` 调用点 | astryx `DropdownMenu` | 内层 `[role=menu]` | ✅ `menu-surface` | **保留 astryx**（同上）；本刀把内边距/双影两处真缺陷修掉 |
| ③ | **子菜单（flyout）** | `components/chat/ConversationCreateMenu.tsx`（**活体**，本刀新增） | astryx `DropdownMenuSubMenu` | 内层 `[role=menu]`（**无类名钩子**） | ✅ 结构选择器兜住 | **保留 astryx**：子菜单的 flyout 是它内部画的 ⇒ ⇒ 用 `[popover] > [role='menu']` 兜（同一把尺） |
| ④ | 下拉选择（Radix Select 原语） | `pages/SettingsPage.tsx:1696`、`pages/MemoryPage.tsx:116·158`、`pages/LogsPage.tsx:122`、`components/settings/LanSharedCard.tsx:734·798` | Radix `@radix-ui/react-select` 2.4.1 | `[role=listbox]` | ✅ `menu-surface` ＋ `shadow-overlay` | **保留 Radix**：astyx 0.7.17 **没有** Select／Listbox 原语（实读 `node_modules/@astryxdesign/core/src`）⇒ ⇒ 换不了，也不引第二套 UI 框架 |
| ⑤ | 下拉选择（`NativeSelect` 适配层） | `ProvidersPage.tsx:1066·1095·1191·1333·1545·1661`、`SettingsPage.tsx:1041`、`WorkflowStudioPage.tsx:1040·1110`、`OntologyPage.tsx:736`、`JdmEditorPage.tsx:512`、`CapabilityDefaultsCard.tsx:374·424`、`LobeModelMatrixCard.tsx:435·509`、`TaskEditDialog.tsx:178·200`、`EncephalonTaskSection.tsx:282` | `ui/native-select.tsx`（底下仍是组件库 Select 原语） | `[role=listbox]` | ✅ | **保留适配层**（原生形状 → 组件库 Select 的迁移层，**值面**带 `data-value`）；**本刀不动** |
| ⑥ | 横幅 / toast（非菜单面） | `components/PWAInstallPrompt.tsx:75-77` | 手写 div | — | ❌ | **保留手写**：是横幅形态不是模态（闸豁免名单有理由）；**待办**：它用 `shadow-lg`（elevation-lg）**不是浮层档** ⇒ ⇒ 下一刀可对齐 |
| ⑦ | 维护态模态（非菜单面） | `components/settings/StorageMigrationDialog.tsx:52-56` | 手写 div | — | ❌ | **保留手写**：Esc／点遮罩都不许关 ⇒ ⇒ Radix Dialog 语义不合（闸豁免名单有理由）；**待办**：`shadow-xl` 应改浮层档 |
| ⑧ | 孤儿模态 | `components/MoveSessionDialog.tsx:86-90`、`components/DelegateToPeerDialog.tsx:132-136` | 手写 div（类名整仓零 CSS） | — | ❌ | **保留孤儿状态**：产品零调用点 ⇒ ⇒ 闸 R4 盯着「不许接上产品」；接上之前先迁 `ui/dialog` |
| ⑨ | 桌宠窗口 / 悬浮钮（非菜单面） | `components/pet/PetSurface.tsx:162`、`components/pet/CompanionWidget.tsx:52` | 手写 div | — | ❌ | **保留**：透明全屏 Tauri 窗口／悬浮钮，不是菜单面 |

**零命中项（写明，免得下把刀重查）**：

- **菜单栏下拉（menubar）**：全仓 `role="menubar"` 零命中，`components/ui/` 无 menubar 封装 ⇒ ⇒ 桌面端**没有**菜单栏这一类面。
- **原生 `<select>`**：产品代码里**零个** `<select>` 标签；所有 `<option>` 都是 `NativeSelect` 的子节点（被适配层吃掉）⇒ ⇒ **不再有浏览器原生弹层**。
- **popover / tooltip 浮层**：产品零调用，`components/ui/` 无封装。

**组件库没有等价物 ⇒ ⇒ 保留现状的三处（不硬造组件）**：

1. **Radix Select 那一族**：astyx 0.7.17 无 Select／Listbox 原语（实读包内 `src/`）⇒ ⇒ 换不了，也不引第二套 UI 框架。
2. **维护态模态（StorageMigrationDialog）**：Esc／点遮罩都不许关 ⇒ ⇒ Radix Dialog 语义不合 ⇒ ⇒ 只能自制。
3. **分组标题（`menu-label`）／快捷键位（`menu-shortcut`）／危险项配色**：astyx 无等价物（它的 `DropdownMenuGroup` 的 `title` 是可访问名，不是那一格）⇒ ⇒ 本仓自绘，但**归同一把尺**（menus.css）。

---

## ③ 真撞（这一刀踩到的）

**❶ 「12 族全过」是假的 —— 闸只拿夹具自测，真仓一次没被扫过** ——
R11／R12 的判据函数写好了、变异用例也并入了普通跑（30/30 被抓住）、自检 29/29 全绿
⇒ ⇒ **闸自称 12 族全过**；可 `runGate` 里根本没有这两族 ⇒ ⇒ **真仓从来没被它们扫过**。
**A/B 证据（同一段真仓变异，旧闸 vs 新闸）**：

| 闸 | 变异：真仓 `menus.css` 的表面阴影改回 `elevation-sm` | 结果 |
|---|---|---|
| 旧闸（HEAD·未接线） | 同上 | **EXIT=0，零违规** ⇒ ⇒ **完全没看见** |
| 新闸（本刀·已接线） | 同上 | **EXIT=1** ⇒ ⇒ `[menu-surface-not-overlay-tier]` 当场点出 |

⇒ ⇒ 「闸全绿」与「判据真的在扫真仓」**是两回事**；这一刀把后者补上了。

**❷ 接线当场闸就红了 —— 红色本身是情报** ——
接线后第一次普通跑就是 EXIT=1（`menu-submenu-no-live-callsite`）⇒ ⇒ 那一格不是「模型」问题，是**产品缺口**
⇒ ⇒ 补了活体子菜单之后才转绿。

**❸ 「宿主才是表面」的前提被实测证伪** ——
menus.css 原注释写「下拉面（①）的表面是外层那个 `.astryx-popover`，列表在它里面」
⇒ ⇒ 实测：包裹层**透明、0 内边距、0 圆角、投影 none** ⇒ ⇒ 表面是**内层**那个 div
⇒ ⇒ 那条「列表不再加内边距」的规则把**真表面**清成了 0 ⇒ ⇒ 下拉菜单的行贴圆角边缘。

**❹ 「换成浮层档」不等于「只有一道」** ——
第一次修法：把包裹层的阴影**换成**浮层档 ⇒ ⇒ 两道浮层档叠在一起（比规格重一倍）
⇒ ⇒ 实测才发现第二层是 astryx 自己的 `--shadow-low` 黑硬边 ⇒ ⇒ 正确处置是**清零**。
⇒ ⇒ 这条是「换个值」与「少画一道」的差别 —— 前者看起来更统一，后者才是真的统一。

**❺ 判据按前缀匹配会被改名骗过** ——
R11(d) 第一版用 `includes('DropdownMenuSub')` ⇒ ⇒ 接线证据钻里把产品里的符号**改名**成 `DropdownMenuSubX`
⇒ ⇒ 闸**照样绿** ⇒ ⇒ 尺子被改个名就失效 ⇒ ⇒ 改成**六个完整符号名 ＋ 词边界**后，改名立刻判红。

**❻ 台架必须用**产品组件**，否则量的是复制品** ——
台架 import 的是产品的 `ConversationCreateMenu` ＋ `ui/context-menu` ＋ `ui/select`
⇒ ⇒ 「台架好看、产品难看」这一类假闭环被堵死。

---

## ④ 读数与权威等级

### ④-1 闸读数（防复发）

| 闸 | 改前（基线） | 改后（本刀） | 判定 |
|---|---|---|---|
| 桌面端浮层/滚动条闸 · 普通跑 | EXIT=0，12 族，变异 **28/28** —— ⚠️ **R11/R12 未扫真仓** | EXIT=0，12 族**真扫真仓**，变异 **33/33** | ✅ 零新增 |
| 同上 · 自检 | 29/29 | **34/34** | ✅ |
| 同上 · 接线当场 | —— | **EXIT=1**（`menu-submenu-no-live-callsite`）⇒ 补活体后转绿 | ✅ 证据 |
| 同上 · A/B（同一段真仓变异） | 旧闸 EXIT=0（没看见） | 新闸 EXIT=1（当场点出） | ✅ 接线证据 |
| 同上 · 四段变异钻（`drill-menu-overlay-gate.mjs`） | —— | **4/4 被当场抓住**（EXIT=1）＋ 文件**逐字节复原** | ✅ |
| 替换字符闸（U+FFFD） | EXIT=1，**3 处**（存量债） | EXIT=1，**3 处**（**同样那 3 处**：AGENTS.md ×2、lan_shared/client.rs ×1）⇒ ⇒ 本刀改动文件**零命中** | ✅ 零新增 |
| 闸纪律闸 | （见下） | （见下） | ✅ 零新增 |
| 台账两闸 | （见 ⑥） | （见 ⑥） | ✅ |
| i18n 键完备性 | （见下） | （见下） | ✅ |

**四段变异钻逐条**（改的是**工作树里的真文件**，跑完立即写回并校验 sha256）：

| # | 变异 | 闸的反应 | 复原 |
|---|---|---|---|
| 1 | `menus.css` 的表面阴影改回 `elevation-sm` | EXIT=1 · `[menu-surface-not-overlay-tier]` | ✅ 逐字节 |
| 2 | 删掉结构选择器 `[popover] > [role='menu']`（右键/子菜单两面没人兜） | EXIT=1 · `[menu-surface-internal-faces-missing]` | ✅ 逐字节 |
| 3 | 菜单文件里塞第二条滚动条规则（第二处真相源） | EXIT=1 · `[menu-scrollbar-duplicated]` | ✅ 逐字节 |
| 4 | 产品里的子菜单活体调用点被摘掉 | EXIT=1 · `[menu-submenu-no-live-callsite]` | ✅ 逐字节 |

### ④-2 实拍读数（**真实 Chromium 真渲染**，Chromium 1255，1280×860，dpr 2）

工具：`shadow-desktop/scripts/capture-menu-overlays.mjs`（台架用**产品组件**）
读数：`shadow-desktop/captures/menu-overlay-20261218/report.json`

**修后 · 暗色（四个面逐字同源）**：

| 面 | 阴影 | 圆角 | 底色 | 内边距 | 阴影来源 |
|---|---|---|---|---|---|
| 下拉菜单 | `rgba(0,0,0,0.18) 0px 2px 6px 0px, rgba(0,0,0,0.24) 0px 24px 48px -12px, rgba(255,255,255,0.12) 0px 0px 0px 1px inset` | 10px | `rgb(17,17,19)` | 4px | `.menu-surface, [popover] > [role="menu"] => var(--shadow-overlay)`（**只有这一条**） |
| **子菜单 flyout** | 同上 | 10px | `rgb(17,17,19)` | 4px | 同上 |
| 右键菜单 | 同上 | 10px | `rgb(17,17,19)` | 4px | 同上 |
| 下拉选择（listbox） | 同上 | 10px | `rgb(17,17,19)` | 4px | 同上 |

**修后 · 亮色**：阴影＝`rgba(0,0,0,0.05) 0px 2px 6px 0px, rgba(0,0,0,0.1) 0px 24px 48px -12px, rgba(0,0,0,0.06) 0px 0px 0px 1px inset`（其余三件同暗色口径）。

**修前（同一台架、同一 Chromium）**：

| 症状 | 实测 |
|---|---|
| 下拉菜单内边距被清零 | `padding: 0px`（其余三面 `4px`）⇒ 行贴圆角边缘 |
| 下拉菜单双影 | 包裹层阴影 `rgba(0,0,0,0.28) 0px 1px 2px 0px`（astyry `--shadow-low` 黑硬边）叠在浮层档上 |

**层级**：四个面全部走**原生 popover 顶层**（`inTopLayer: true`，`zIndex: auto` ＋ top layer）⇒ ⇒ 天然压过任何 z-index ⇒ ⇒ 层级这一格**没有第二个真相源**。
**包裹层不裁剪**：包裹层 `overflow: visible` ＋ `contain: none` ⇒ ⇒ 菜单面那一道浮层档**完整可见**（不会被裁掉）。

### ④-3 编译与单测

- `tsc -b --force` ⇒ EXIT=0（零 error）。
- `vitest run`（全量）⇒ （见 ④-1 下方「零新增红」一节的最终读数）。

---

## ⑤ 仍然欠着的（逐条，不许假绿）

1. **WebView2 原生窗口（真机级）那一格仍欠** —— 本刀读数是 **Chromium 1255 真渲染**（Playwright 驱动真实浏览器），
   组件库／DOM／计算样式都是真的，但**不是**桌面端那个 Tauri 原生窗口 ⇒ ⇒ 出包后复拍即可。
2. **已装 Windows 包的那一格查不到** —— 本机 `shadow-desktop/src-tauri/target/` **不存在**（工作树与主检出都没有构建产物），
   用户目录里也**没找到** shadow 的安装包 ⇒ ⇒ **「已装的那个包是哪一版、它的菜单长什么样」这一格未测**。
   ⇒ ⇒ 能确认的是：菜单重建那一刀在 **2026-12-17 16:55／17:23** 进 master（`955d567d` / `e9bf7e2f`），
   而本刀的读数来自**当前工作树的真实渲染**。
3. **真 CI（Actions）未跑** —— 本刀**未推远端** ⇒ ⇒ CI 那一格是空的。
4. **非菜单面（横幅 / 维护态模态）没进浮层档** —— `PWAInstallPrompt` 用 `shadow-lg`、`StorageMigrationDialog` 用 `shadow-xl`
   ⇒ ⇒ 仍是 elevation-lg 档（无 1px 内描边）⇒ ⇒ **与菜单面不是同一把尺**；本刀只承诺「菜单面统一」，这两处留待下一刀。
5. **原生 select 适配层还在** —— 18 处 `NativeSelect` 调用的**外形**已是组件库 Select，
   但**API** 仍是原生形状（`<option>` ＋ `onChange(e.target.value)`）⇒ ⇒ 下一刀可逐个改成 `<Select>` 原生 API。
6. **`menu-label` / `menu-shortcut` / 危险项仍是本仓自绘** —— astryx 无等价物 ⇒ ⇒ 保留，但归同一把尺（menus.css）。
7. **台架里的 404** —— 实拍时页面有一条 `Failed to load resource: 404`（**不影响任何读数**；四个面全部量到），
   疑似台架页缺 favicon ⇒ ⇒ **未追查**（诚实记账）。
8. **子菜单的层级可达性只有鼠标路径量过** —— 悬停开子菜单这条路径实拍过；
   **键盘**路径（Right／Enter 开、Left／Esc 关）**未在本刀实拍**（组件库负责，本刀未重写）。

---

## ⑥ 圈码

（落笔前用官方口径 `scripts/check-ledger-codepoint-take.mjs --next` ＋ `--verify` 逐枚双查；
取候选窗里**最高**的一枚双零。）

| 账本 | 本条占的号 | 取号依据 |
| --- | --- | --- |
| 父仓（`AGENTS.md`） | **U+3CAA（㲪）** | 水位 U+3CA2 ⇒ 候选窗 U+3CA3…U+3CAA ⇒ U+3CA3 已被占（neuron 那本账本说过话）、U+3CA4–U+3CAA 全双零 ⇒ 取**最高**的一枚双零 |
| 桌面端（`shadow-desktop/AGENTS.md`） | **U+3C47（㱇）** | 水位 U+3C36 ⇒ 候选窗 U+3C38…U+3C3F **逐枚双查全部已被占** ⇒ 上延窗口 U+3C40…U+3C47 ⇒ U+3C40／U+3C41 仍被占、**U+3C42–U+3C47 六枚全双零** ⇒ 取**最高**的一枚双零 |

- **落笔前那一遍**（2026-12-18，HEAD `ac51e731`）：U+3CAA 字形 **0** ／ 码位串 **0**；U+3C47 字形 **0** ／ 码位串 **0** ⇒ ⇒ 两枚都是 **CLEAN（真空闲）**。
- **负控**（＝父仓水位那一枚 U+3CA2）：落笔前 字形 **31** ／ 码位串 **20**；落笔后 字形 **33** ／ 码位串 **26** ⇒ ⇒ 扫描器**不是恒零的假读数** ✔。
- **落笔后那一遍**：U+3CAA 字形 **4** ／ 码位串 **10**；U+3C47 字形 **6** ／ 码位串 **18** ⇒ ⇒ 命中**全部落在本刀自己的落点**（标题 ＋ ⑤ 注解 ＋ 跨账本引用 ＋ 同一份工作树的绝对路径副本）⇒ ⇒ **不是被别人抢号**。
- **扫描根纪律**：家族根默认＝**仓根的父目录** ⇒ ⇒ 在工作树里跑**只扫到 `.worktrees`** ⇒ ⇒ 必须显式 `LEDGER_FAMILY_ROOT=C:\Projects\iBLOC`（430 本 AGENTS.md）。
- **手法**：官方 `--verify` **支持一次传多枚**（单次扫面出全部结论）⇒ ⇒ 16 枚候选一次查完，比逐枚单跑快一个数量级。

---

## ⑦ 怎么验证这一刀

```
cd C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261218-430f53cb

# ① 闸：12 族真扫真仓（含 R11/R12 接线后的新判据）
node scripts/check-desktop-overlay-surface.mjs
node scripts/check-desktop-overlay-surface.mjs --self-test

# ② 接线证据钻：改坏真仓 ⇒ 闸必须当场红 ⇒ 文件复原
node shadow-desktop/scripts/drill-menu-overlay-gate.mjs

# ③ 实拍与逐面读数（真实 Chromium）
cd shadow-desktop
pnpm exec vite --port 5199 --strictPort --host 127.0.0.1        # 另开一个终端
node scripts/capture-menu-overlays.mjs --url=http://127.0.0.1:5199/scripts/menu-overlay-harness/index.html

# ④ 编译与单测
pnpm exec tsc -b --force
pnpm exec vitest run
```

---

## ⑧ 与在飞项的关系

- 本刀**只改桌面端与父仓闸脚本**；未碰移动端、未碰 neuron、未改任何 API 契约、未改任何版本号。
- 未改任何在飞文件：`pages/ConversationPage.tsx` 只动了「新建会话菜单」那一块（抽成独立组件 ＋ 接子菜单），
  其余逐字未动；三协议那一刀（`src/lib/agui` / `openui` / `a2uiProtocol` / `components/chat/*`）本刀**零触碰**。
- 合线与推送：见 ⑨（用户已授权合 master 并推远端）。

---

## ⑨ 合线 · 推送 · 重建后最终读数（2026-12-18）

### ⑨-1 合线与推送

| 项 | 读数 |
| --- | --- |
| 母仓 master（合线后） | **`e6402f9d209e04d4666a7cc23d4e2d7f33836040`** |
| 合线提交 | 合并提交，双亲 ＝ `f457886132fb4cb37b920aa2458d68ccf04397c0` ＋ `f7a049a41f8b5a0944ad5a8e6f4b0cfe663118ad` |
| 本刀两笔 | `ac51e731`（代码：闸接线 ＋ 活体子菜单 ＋ 两处真缺陷）／`f7a049a4`（台账条目 ＋ 报告 ⑥） |
| 推送 | `git push --no-follow-tags origin master` ⇒ ⇒ `f4578861..e6402f9d  master -> master`（**EXIT=0**；**远端标签一律不推**） |
| 合线后 master 上复跑 | 浮层闸 **12/12 族、变异 33/33、自检 34/34（EXIT=0）** ｜ 取号纪律闸 EXIT=1 ＝ **138 条存量违例**（全部落在移动端账本 2026-11-24／2026-12-04 那两笔历史提交里；**本刀两枚号 U+3CAA／U+3C47 零命中**）⇒ ⇒ **零新增** |

### ⑨-2 三处 sha/tree 逐字一致读回

| 读法 | commit | tree |
| --- | --- | --- |
| ① 本地 `master` | `e6402f9d209e04d4666a7cc23d4e2d7f33836040` | `7d53c9b690c661d7fa4a3e2a9dfdf4ec6a422aba` |
| ② `refs/remotes/origin/master`（fetch 后） | `e6402f9d209e04d4666a7cc23d4e2d7f33836040` | `7d53c9b690c661d7fa4a3e2a9dfdf4ec6a422aba` |
| ③ `git ls-remote origin refs/heads/master` | `e6402f9d209e04d4666a7cc23d4e2d7f33836040` | ——（ls-remote 只给 commit sha；tree 由 ② 的同一对象给出） |
| ④ **全新 clone**（`--depth 1 --filter=blob:none --no-checkout`）的 `HEAD` | `e6402f9d209e04d4666a7cc23d4e2d7f33836040` | `7d53c9b690c661d7fa4a3e2a9dfdf4ec6a422aba` |

远端 commit 对象逐字（`git cat-file -p refs/remotes/origin/master`）：

```
tree 7d53c9b690c661d7fa4a3e2a9dfdf4ec6a422aba
parent f457886132fb4cb37b920aa2458d68ccf04397c0
parent f7a049a41f8b5a0944ad5a8e6f4b0cfe663118ad
author Shadow Dev <shadow@iBLOC.local> 1797597351 +0800
committer Shadow Dev <shadow@iBLOC.local> 1797597351 +0800

Merge branch 'feat/auto-20261218-430f53cb'
```

⇒ ⇒ **四处 commit sha 逐字相同、tree 逐字相同**。

### ⑨-3 合线后主检出的状态

- **跟踪文件：零未提交改动**（`git status --short` 只剩三个 `??`）。
- 三个未跟踪文件：`C:\Projects\iBLOC\shadow\.scratch_probe.txt`、`C:\Projects\iBLOC\shadow\WIP_MSG.txt`、`C:\Projects\iBLOC\shadow\abi_min_host.obj` —— **不是本刀的产物**（本刀全程在工作树里）⇒ ⇒ **一个没删**（别人的在飞散落物）。
- 本刀的**过程产物一个都没进主线**：`.tmp-oldgate-ab.mjs`／`.tmp-oldgate/`／`.tmp-commit-msg.txt`／`shadow-desktop/captures/` **全部留在工作树** `feat/auto-20261218-430f53cb` ⇒ ⇒ 主线里没有它们；`shadow-desktop/captures/` 是用户要求「按原样留在工作树作证据」的那一份。

### ⑨-4 重建后菜单浮层的最终读数

> **实拍那一遍的代码来源**：vite dev server 跑在**主检出（合线后的 master）**的 `shadow-desktop`（端口 5201），实拍工具跑在**工作树**那份（与 master 逐字相同）⇒ ⇒ 量的是**合线后 master 的代码**；截图与 `report.json` 落在**工作树**的 `shadow-desktop/captures/menu-overlay-20261218/`（**不进主线**）。

| 读数 | 值 | 来源令牌／规则 |
| --- | --- | --- |
| **阴影档位**（暗色实测） | `rgba(0,0,0,0.18) 0px 2px 6px 0px, rgba(0,0,0,0.24) 0px 24px 48px -12px, rgba(255,255,255,0.12) 0px 0px 0px 1px inset` | **`--shadow-overlay`** ＝ `var(--shadow-elevation-lg)` ＋ `inset 0 0 0 1px var(--shadow-overlay-edge)`（`src/styles/tokens.css`） |
| 阴影的**唯一**绘制者 | `.menu-surface, [popover] > [role="menu"] => var(--shadow-overlay)`（**只有这一条**） | 规则归因读数（`shadowRules`） |
| 包裹层 `.astryx-popover` | `box-shadow: none` ／ `overflow: visible` ／ `contain: none` ⇒ ⇒ **第二道影已清零** | `src/index.css` 的 `.astryx-popover { box-shadow: none !important; }` |
| **圆角** | `10px` | `--menu-surface-radius` |
| **描边** | 浮层档自带的 **1px 内描边**（暗色 `rgba(255,255,255,0.12)`）—— **不是**另画一条 border | `--shadow-overlay-edge` ／ `--shadow-overlay-edge-width` |
| 底色 | `rgb(17, 17, 19)` | `hsl(var(--popover))` |
| 内边距 | `4px` | `--menu-surface-padding` |
| 面上限／高度上限 | `260px` ／ `320px` | `--menu-surface-max-width` ／ `--menu-surface-max-height` |
| **层级** | 四个面 **全部在 top layer**（`inTopLayer = true`） | popover 顶层渲染 |
| **滚动条宽度** | **10px**（横向同宽） | `--scrollbar-width` |
| **滚动条颜色** | 滑块：暗色 `#3F3F46`（hover `#52525B`）／亮色 `#D4D4D8`（hover `#A1A1AA`）；轨道 `transparent`；圆角 `5px` | `--scrollbar-thumb` ／ `--scrollbar-thumb-hover` ／ `--scrollbar-track` ／ `--scrollbar-radius` |
| 滚动条两套写法 | Chromium 走私有伪元素（宽度／圆角／hover）；非 Chromium 走标准属性（`@supports not selector(::-webkit-scrollbar)`）⇒ ⇒ **互斥**，不是同时生效 | `src/styles/scrollbar.css`（**全局唯一真相源**，菜单内**继承**） |
| **手写浮层残留** | **零** —— 34 个浮层面里菜单面全部走 astryx／Radix 原语；零原生 `<select>`（全走 `NativeSelect` 适配层）、零 menubar、零 popover／tooltip 原语；菜单面**零**第二条滚动条规则 | 闸 R3／R6／R11／R12 ＋ ② 的盘点表 |
| 实拍结论 | **四个菜单面全部命中同一把尺**（阴影／圆角／底色／内边距）⇒ ⇒ **EXIT=0** | `capture-menu-overlays.mjs` |

**产物级（生产包，2026-12-18 从 master 出）** —— `pnpm exec vite build --outDir %TEMP%\shadow-desktop-build-20261218`（**不进仓里的 `dist/`**）⇒ ⇒ 构建通过（4.22 s，产物 `assets/index-*.css` 427,453 B）⇒ ⇒ **打包后的 CSS 里逐字读回**：

```css
.menu-surface,[popover]>[role=menu]{background-color:hsl(var(--popover))!important;color:hsl(var(--popover-foreground))!important;border-radius:var(--menu-surface-radius)!important;box-shadow:var(--shadow-overlay)!important;padding:var(--menu-surface-padding)!important;min-width:var(--menu-surface-min-width)!important;max-width:var(--menu-surface-max-width)!important}
.astryx-popover{box-shadow:none!important}
::-webkit-scrollbar{width:var(--scrollbar-width);height:var(--scrollbar-width)}
::-webkit-scrollbar-thumb{background:var(--scrollbar-thumb);border-radius:var(--scrollbar-radius)}
--shadow-overlay:var(--shadow-elevation-lg), inset 0 0 0 var(--shadow-overlay-edge-width) var(--shadow-overlay-edge);
--shadow-elevation-lg:0 2px 6px 0 #0000002e, 0 24px 48px -12px #0000003d;   /* 暗色 */
--scrollbar-width:10px;  --scrollbar-radius:5px;  --scrollbar-track:transparent;
--scrollbar-thumb:#3f3f46;  --scrollbar-thumb-hover:#52525b;   /* 暗色 */
--menu-surface-radius:10px;  --menu-surface-padding:4px;  --menu-surface-max-width:260px;  --menu-surface-max-height:320px;
```

⇒ ⇒ 两条最关键的声明**在压缩后仍然逐字在位**（菜单面 `var(--shadow-overlay)` ＋ 包裹层 `box-shadow:none`）⇒ ⇒ 「双影」那个根因**不会在生产包里复活**。

### ⑨-5 这一刀之后**仍然欠着**的（逐条，不许假绿）

❶ **WebView2 真机原生窗口那一格没量** —— 上面所有读数都是**真实 Chromium**（1255）里的读数，**不是**出货引擎里那一格 ⇒ ⇒ 真窗口的阴影／滚动条／子菜单**还没量过**。
❷ **「已装的最新 Windows 包是那一版」仍未对上** —— 本机**找不到**已装包的构建产物（`shadow-desktop/src-tauri/target/` 不存在）⇒ ⇒ 用户当初报的那一格**还没复现过**。
❸ **真 CI（Actions）这一轮没跑过** —— 代码**已推上远端**，但「CI 绿」这一格**仍是空的**。
❹ **非菜单面浮层档没对齐** —— `PWAInstallPrompt` 用 `shadow-lg`、`StorageMigrationDialog` 用 `shadow-xl` ⇒ ⇒ 本刀只对齐了**菜单面**。
❺ **18 处 `NativeSelect` 的 API 原生化**没做（迁移期兜底仍在 `menus.css` 的 `select option` 那一段）。
❻ **菜单键盘路径未实拍** —— Right／Enter 开、Left／Esc 关 ⇒ ⇒ 真机上没走过。
❿ **台架页那条 404 未追查**（实拍日志里 `Failed to load resource: … 404`）⇒ ⇒ 不影响读数，但**没追**。

### ⑨-6 终态读回（本刀在母仓 master 上的最后一笔）

| 项 | 读数 |
| --- | --- |
| 本刀在 master 上的**内容**提交链 | `ac51e731`（代码：闸接线 ＋ 活体子菜单 ＋ 两处真缺陷）→ `f7a049a4`（台账条目 ＋ 报告圈码节）→ `e6402f9d`（**合线**）→ `4aade61e`（合线读回补节）→ `787c2a97`（**合线补节**） |
| `787c2a97` 的**四处**读回 | 本地 `master` ／ `refs/remotes/origin/master` ／ `git ls-remote origin refs/heads/master` ／ **全新 clone 的 `HEAD`** ⇒ ⇒ commit **逐字相同** ＝ `787c2a970447945caa1f4af392440c500a44df82`、tree **逐字相同** ＝ `48fcf2815be6b8a21831b69c84b4435787b2c786` |
| ⚠️ 这一格**怎么读** | 本节（⑨-6）本身是**纯文档**的一笔 ⇒ ⇒ 它会把 master 再往前推**一格** ⇒ ⇒ **终态 master 请以 `git ls-remote origin refs/heads/master` 实读为准** —— 提交 sha 无法写进自己那一笔里（那是 git 对象哈希的自指，**不是**本刀的缺口） |
