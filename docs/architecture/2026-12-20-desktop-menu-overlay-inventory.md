# 桌面端菜单浮层 / 弹出层 / 滚动条 —— 组件库统一盘点（2026-12-20）

> 事项：**shadow 桌面端组件库统一** ｜ 目标：让 **astryx** 成为桌面端默认组件库，
> 把并存的 **Radix／shadcn** 逐个原语盘清，能换的换掉、没有等价物的写清保留理由，
> 统一走设计令牌，保证「阴影统一走 `--shadow-elevation-*`」与「滚动条标准属性 ＋
> WebKit 私有伪元素」那两条已验收的修复不回归。
>
> 本文件是这一刀的**盘点与判定**（文件 ＋ 行号 ＋ 逐件去留理由）；
> 机器判据在 `scripts/check-desktop-menu-library.mjs`（L1–L7）与
> `scripts/check-desktop-overlay-surface.mjs`（R1–R13）。

---

## 0. 结论（先写结论）

1. **菜单面（六个）本来就是组件库底座** —— 下拉／右键／子菜单走 astryx
   （`components/ui/dropdown-menu.tsx:11`、`components/ui/context-menu.tsx:11`），
   下拉选择走 Radix Select（**唯一保留的 Radix 包**，理由见 §7.6），
   原生 `<select>` 由 `components/ui/native-select.tsx` 适配到同一个 Select 原语。
2. **「组件库统一只做了一半」的那一半是弹出层** —— 对话框（`ui/dialog.tsx:2`）与
   确认框（`ui/alert-dialog.tsx:2`）此前坐在 Radix 上；本刀已换到
   **astryx Dialog**（原语自带原生 `<dialog>`、顶层、焦点陷阱、Esc／遮罩策略）。
3. **三处手写浮层已清零** —— `components/MoveSessionDialog.tsx`、
   `components/DelegateToPeerDialog.tsx`、`components/settings/StorageMigrationDialog.tsx`：
   前两者的外壳类名（`.modal-backdrop`／`.modal-container`）**整仓零 CSS 定义**
   （旧版其实是以文档流里的裸 div 渲染），第三者是维护态模态，现全部改走组件库原语。
4. **阴影与滚动条没有第二处实现** —— 投影只由 `--shadow-overlay`（浮层档）画出
   （`styles/menus.css:70`、`index.css:288`），**包裹层不许画影**
   （`index.css:260-261` ＝ `box-shadow: none`）；滚动条规则的**唯一真相源**是
   `styles/scrollbar.css`（`::-webkit-scrollbar` 在 `:33`，标准属性在
   `@supports not selector(::-webkit-scrollbar)` 的 `:62-65`，两套**互斥**）。
5. **残余依赖清单**（改完后的 package.json）见 §8 —— 准许留下的第三方 UI 包
   **只有一条**，其余全清。

---

## 1. 盘点口径

| 项 | 口径 |
| --- | --- |
| 扫描面 | `shadow-desktop/src/**`（ts/tsx ＋ CSS ＋ index.html）＋ `shadow-desktop/package.json` ＋ `design-tokens.json` |
| 不在范围 | 移动端（laya／neuron）、Rust（`src-tauri`）、CI 工作流、文档 |
| 机器判据 | `scripts/check-desktop-menu-library.mjs`（L1–L7）＋ `scripts/check-desktop-overlay-surface.mjs`（R1–R13）＋ `scripts/check-desktop-menu-width.mjs`（W1–W6） |
| 真渲染 | 真浏览器（Playwright Chromium）＋ 替身大脑 ＋ vite dev，跑**产品真实页面**的六个菜单面 |

---

## 2. 菜单面清单（六个面 ＋ 宽度上限）

面宽上限**由侧栏宽度令牌派生**（不是两处数字碰巧相等）：
`design-tokens.json` 的 `layout.sidebarWidth = 260px` ⇒ 生成物
`styles/tokens.css:69-70` 的 `--sidebar-width: 260px` ＋
`--menu-surface-max-width: var(--sidebar-width)` ⇒ ⇒ **改侧栏宽，六个面的上限一起动**。

| # | 菜单面 | 底座（组件库） | 长相（那把尺） | 面宽上限来源 |
| --- | --- | --- | --- | --- |
| 1 | 下拉菜单 | astryx `DropdownMenu`（`ui/dropdown-menu.tsx:11`） | `.menu-surface`（`styles/menus.css:65-73`） | `--menu-surface-max-width` |
| 2 | 右键菜单 | astryx `ContextMenu`（`ui/context-menu.tsx:11`） | 同上（`className` 钩子，`ui/context-menu.tsx:112`） | 同上 |
| 3 | 子菜单 flyout | astryx `DropdownMenuSubMenu`（内部画，无类名钩子） | 结构选择器 `[popover] > [role='menu']`（`styles/menus.css:65`） | 同上 |
| 4 | 下拉选择 | **Radix Select**（`ui/select.tsx:2`，唯一保留的 Radix 包，理由 §7.6） | `.menu-surface` ＋ `[role='listbox']`（`styles/menus.css:125-140`） | 同上 |
| 5 | 原生 `<select>` 迁移面 | 适配层 `ui/native-select.tsx` ⇒ 落到第 4 面 | 同上 | 同上 |
| 6 | 工具提示（tooltip） | **无原语**（全仓约 100 处原生 `title=`）⇒ 见 §7.7 | — | — |

---

## 3. 弹出层（对话框族）清单 —— 本刀换掉底座的那一族

| 文件 ＋ 行号 | 旧底座 | 新底座 | 判定 |
| --- | --- | --- | --- |
| `src/components/ui/dialog.tsx:2` | `@radix-ui/react-dialog` | **astryx `Dialog`**（原生 `<dialog>`） | **能换 → 已换** |
| `src/components/ui/alert-dialog.tsx:2` | `@radix-ui/react-alert-dialog` | **astryx `Dialog` ＋ APG alertdialog 语义**（`role="alertdialog"` 在 `:130`） | **能换 → 已换**（见 §7.5 为什么不用 astryx 自己的 `AlertDialog`） |
| `src/components/ui/modal.tsx` | Radix Dialog（经 `ui/dialog.tsx`） | 随 `ui/dialog.tsx` 一起换 | **能换 → 已换** |
| `src/components/settings/StorageMigrationDialog.tsx:52-53`（旧） | **无底座**（手写 `fixed inset-0` ＋ `role="dialog"`） | astryx Dialog ＋ `purpose="required"` | **能换 → 已换**（Esc／点遮罩都不关＝原语义） |
| `src/components/MoveSessionDialog.tsx:86-90`（旧） | **无底座**（手写 `.modal-backdrop` ＋ `.modal-container`，**整仓零 CSS 定义**） | astryx Dialog | **能换 → 已换**（外壳） |
| `src/components/DelegateToPeerDialog.tsx:132-136`（旧） | **无底座**（同上） | astryx Dialog | **能换 → 已换**（外壳） |
| `src/components/PWAInstallPrompt.tsx:75-76` | **无底座**（角落横幅 ＋ `role="dialog"`） | **保留自制** | 见 §7.4 |
| `src/components/ui/loading.tsx:39` | **无底座**（整页加载幕布） | **保留自制** | 见 §7.4 |
| `src/components/StartupScreen.tsx:116` | **无底座**（启动画面退场层，`pointer-events: none`） | **保留自制** | 见 §7.4 |
| `src/components/pet/PetSurface.tsx:241` | **无底座**（桌宠小窗自己的整页层，另一个原生窗口） | **保留自制** | 见 §7.4 |
| `src/pages/ConversationPage.tsx:2035` | **无底座**（复制结果浮条 toast） | **保留自制** | 与「三协议那一刀」同文件 ⇒ **本刀不越界**（它已在 R13 的浮层档名单里） |

---

## 4. 滚动条写法清单

| 文件 ＋ 行号 | 写法 | 判定 |
| --- | --- | --- |
| `src/styles/scrollbar.css:33-56` | `::-webkit-scrollbar` ＋ `track` ＋ `thumb` ＋ `thumb:hover` ＋ `corner` | **唯一真相源**（Chromium/WebKit 那一支） |
| `src/styles/scrollbar.css:62-65` | `@supports not selector(::-webkit-scrollbar)` 里写标准属性（`scrollbar-width: thin` ＋ `scrollbar-color`） | **同族互斥**（不认私有伪元素的引擎那一支）—— ⚠️ 两套**不能同时**写在元素上，否则 Chromium 整族忽略私有伪元素（2026-12-16 真机实测） |
| `src/styles/tokens.css:60-64`（亮）／`:115-116`（暗） | `--scrollbar-width`／`--scrollbar-radius`／`--scrollbar-track`／`--scrollbar-thumb`／`--scrollbar-thumb-hover` | **取值真身**（明暗两套各有自己的滑块色） |
| `src/styles/menus.css:146`、`:154` | `[role='menu']`／`[role='listbox']` 的 `overflow-y: auto` | **继承**全局那一套 ⇒ 菜单内**不许**自带第二条规则（R12 盯着） |
| `src/App.css:97-102` | **仅注释**（旧规则已删） | 注释里出现字样不算第二处 |

⚠️ 全仓**没有**自写滚动条组件／hook（`scrollbar` 标识符 0 处），
约 35 处 `overflow-y: auto` 容器**没有一处**自带滚动条样式。

---

## 5. 阴影写法清单

| 文件 ＋ 行号 | 写法 | 判定 |
| --- | --- | --- |
| `src/styles/tokens.css:54-59`（亮）／`:111-114`（暗） | `--shadow-elevation-sm/md/lg` ＋ `--shadow-overlay`（＝ elevation-lg ＋ 1px 内描边） | **取值真身**（设计令牌生成物） |
| `src/styles/menus.css:70` | `box-shadow: var(--shadow-overlay) !important` | 菜单面（四个面共用那把尺）的投影 |
| `src/index.css:288` | `box-shadow: var(--shadow-overlay) !important`（`.dialog-surface`，规则起于 `:282`） | **对话框面**的投影（组件库自己画的是 `--shadow-high` ⇒ ⇒ 必须钉到浮层档） |
| `src/index.css:260-261` | `.astryx-popover { box-shadow: none !important; }` | **包裹层不许画第二道影**（这一条就是「双影」的真因） |
| `src/styles/astryxTheme.ts` | `--shadow-low/med/high` ⇒ 别名指向 `--shadow-elevation-*`；`--color-background-surface/popover` ⇒ 指向我们的底色令牌 | astryx 的阴影命名空间**降级为引用**，不是第二套真相源 |
| `src/components/ui/select.tsx:99` | `shadow-overlay`（Tailwind 名 ＝ `var(--shadow-overlay)`） | 与菜单面同一档 |
| `src/components/ui/card.tsx:33-38`、`tabs.tsx:70` | `shadow-sm`／`shadow-lg`／`hover:shadow-md` | **非浮层**（卡片／标签页）⇒ 走 elevation 刻度即可 |

⚠️ 全仓**没有**内联 `style={{ boxShadow }}`、**没有** `drop-shadow`、
**没有**浮层表面写死 rgba（本刀新增的 L4 判据专门盯这一条）。

---

## 6. 组件库使用面（astryx 子路径）

| 子路径 | 使用文件 |
| --- | --- |
| `@astryxdesign/core/DropdownMenu` | `ui/dropdown-menu.tsx:11` |
| `@astryxdesign/core/ContextMenu` | `ui/context-menu.tsx:11` |
| `@astryxdesign/core/Dialog` | `ui/dialog.tsx:2`、`ui/alert-dialog.tsx:2`（**本刀新增**） |
| `@astryxdesign/core/Button` | `ui/button.tsx:4`、`ui/empty-state.tsx:3` |
| `@astryxdesign/core/Card` | `ui/card.tsx:2` |
| `@astryxdesign/core/Badge` | `ui/badge.tsx:3` |
| `@astryxdesign/core/Divider` | `ui/separator.tsx:2` |
| `@astryxdesign/core/EmptyState` | `ui/empty-state.tsx:2` |
| `@astryxdesign/core/ProgressBar` | `ui/progress.tsx:2` |
| `@astryxdesign/core/Spinner` | `ui/loading.tsx:1` |
| `@astryxdesign/core/SideNav` | `components/Layout.tsx:9` |
| `@astryxdesign/core/theme` | `styles/astryxTheme.ts:25`、`components/AstryxThemeProvider.tsx:2` |
| `@astryxdesign/theme-neutral/built` | `styles/astryxTheme.ts:26` |

---

## 7. 逐件判定（能换 / 需自写 wrapper / 保留理由）

### 7.1 下拉菜单 ＋ 右键菜单 ＋ 子菜单 —— **保留组件库底座**（已是 astryx）
- 底座：astryx（2026-07-15 那一刀做成了 Radix 底座，理由是「astryx 的阴影走它自己的
  `--shadow-low/med/high` ⇒ 第二套真相源」⇒ ⇒ **该理由已于 2026-12-16 消掉**
  ⇒ ⇒ 菜单回到 astryx）。
- **为什么仍保 Radix 形状的 API**：仓里两个调用点
  （`pages/ConversationPage.tsx:1545` 的右键菜单、`components/chat/ConversationCreateMenu.tsx:54`
  的新建会话菜单）用的是 Radix 形状 ⇒ ⇒ `ui/menu-adapter.tsx` 把形状**适配**到 astryx
  ⇒ ⇒ **调用点零改动** ⇒ ⇒ 也就不碰「三协议那一刀」正在改的文件。

### 7.2 对话框 —— **换成 astryx Dialog**（本刀）
- 旧底座 `@radix-ui/react-dialog`。
- 新底座 astryx `Dialog`（走**原生 `<dialog>`**：顶层、焦点陷阱、背景 inert、
  Esc／遮罩策略由 `purpose` 档控制：`info`＝Esc＋遮罩都能关、`form`＝只 Esc、
  `required`＝都不许关）。
- ⚠️ **拦路虎（已解决）**：jsdom 台架**没有** `<dialog>` 实现
  （实测 `showModal: undefined`／`show: undefined`）⇒ ⇒ 迁移前先补垫片：
  `shadow-desktop/tests/setup.ts`（属性开合 ＋ `close` 事件；只在**缺方法**时补）。
- ⚠️ **宽度**：组件库按 **width** 排版（默认 400px）⇒ ⇒ 调用点原来的 `max-w-*`
  对它不生效 ⇒ ⇒ `ui/overlay-adapter.tsx` 的 `resolveOverlayWidth()` 把刻度**翻译**过去
  ⇒ ⇒ **调用点零改动**。
- ⚠️ **API 形状不变**：Radix 形状（`Dialog/DialogContent/DialogHeader/DialogTitle/…`）
  由 `ui/overlay-adapter.tsx` 的子元素扫描适配过来（调用点零改动）。

### 7.3 确认框 —— **换成 astryx Dialog ＋ APG alertdialog 语义**（本刀）
- 旧底座 `@radix-ui/react-alert-dialog`。
- ⚠️ **为什么不用 astryx 自己的 `AlertDialog`**：它收的是
  `title: string` ＋ `description: string` ＋ `actionLabel` ＋ `cancelLabel`，
  **没有 children 槽** ⇒ ⇒ 装不下 `components/error/GlobalErrorDialog.tsx:55` 的
  **富正文**（错误消息／堆栈／时间戳／UA）⇒ ⇒ 用它等于把正文删掉。
- ⇒ ⇒ 底座取 astryx `Dialog`（有 children 槽），
  **语义**按 WAI-ARIA APG 的 alertdialog 图案自己接：
  `role="alertdialog"`（`ui/alert-dialog.tsx:130`）＋ `aria-labelledby`／`aria-describedby`
  ＋ 初始焦点落在 **Cancel**（最不危险的那个按钮，APG 的要求，用 `data-autofocus` 标）。

### 7.4 四处保留自制的浮层 —— **保留理由逐条**
| 文件 | 为什么组件库原语装不下 |
| --- | --- |
| `src/components/PWAInstallPrompt.tsx` | **角落横幅 / toast 形态**：不是模态，也没有触发器可锚 ⇒ ⇒ 组件库的对话框原语（模态 ＋ 焦点陷阱）装不下 ⇒ ⇒ 保留自制；表面已归浮层档（`shadow-overlay`） |
| `src/components/ui/loading.tsx` | **整页加载幕布**：组件库的 `Overlay` 是「贴在某个表面上的浮层」，不是整页幕布 ⇒ ⇒ 保留自制（内容是组件库的 `Spinner`） |
| `src/components/StartupScreen.tsx` | **启动画面的退场层**：全程 `pointer-events: none`，页面已经在下面挂好 ⇒ ⇒ 模态的遮罩／Esc／焦点陷阱一样都用不上 ⇒ ⇒ 保留自制 |
| `src/components/pet/PetSurface.tsx` | **桌宠小窗自己的整页层**：另一个原生窗口，不是一个页面里的浮层 ⇒ ⇒ 模态原语在这里没有意义 ⇒ ⇒ 保留自制 |

### 7.5 `MoveSessionDialog` / `DelegateToPeerDialog` —— **外壳已换原语，内层仍是旧债**
- 外壳（遮罩＋容器）已换成 astryx Dialog ⇒ ⇒ 那两个**整仓零 CSS 定义**的类名
  （`.modal-backdrop`／`.modal-container`）不再承担浮层职责。
- ⚠️ 内层那些 `.move-session-*`／`.modal-header`／`.modal-description` 类名
  **仍是零定义的旧债** ⇒ ⇒ 这两个组件**产品零调用**（只有测试引用）
  ⇒ ⇒ 「接上产品并重写长相」或「直接删掉」是**另一刀**的事
  ⇒ ⇒ 本闸只要求它们**仍然零调用**（R4 孤儿浮层）。

### 7.6 下拉选择（Radix Select）—— **保留，理由逐条**（本仓唯一剩下的 Radix 包）
- ⚠️ 旧注释写的是「astryx 0.7.17 没有 Select／Listbox 原语」—— 这句**不准确**
  （astryx 有 `Selector`／`ComplexSelector`／`MultiSelector`／`RadioList`／`CheckboxList`），
  本刀已按实读改写（`ui/select.tsx:9-45`）。
- **为什么不换**（三条实测理由，不是「懒得改」）：
  1. **选项是组件库画的，属性透不过去**：`Selector` 的选项来自 `options: SelectorOption[]`
     这个**数据数组** ⇒ ⇒ 每一枚选项的 DOM 由组件库生成 ⇒ ⇒ **没有**逐项 `data-*` 的透传口
     ⇒ ⇒ `ui/native-select.tsx`（18 处原生 select 的适配层）与 e2e 判据**都靠 `data-value` 读真值**
     ⇒ ⇒ 换过去那条契约当场断。
  2. **API 形状不同**：组件库那份是**数据驱动**（options 数组），本仓是**子元素驱动**
     （`<SelectItem value=…>`）⇒ ⇒ 再叠上原生 select 的语义（optgroup／空串 value／
     disabled／`onChange(e.target.value)`）⇒ ⇒ 适配层复杂度与「组件库统一」的方向相反。
  3. **形状不是「菜单面」**：`Selector` 是**字段型**控件（label／description／status／
     可选搜索行），面板几何与 `styles/menus.css` 那把尺不是同一套 ⇒ ⇒ 换过去
     「四个菜单面共用一把尺」这条**已验收**的契约要重新推导，六个面的真渲染读数也要重取。
- **后续刀的范围**（四件事一起做，缺一件就是半拉子）：① 选项级 `data-value` 的替代抓手；
  ② 9 个 `Select` ＋ 18 个 `NativeSelect` 调用点的形状迁移；③ 四个菜单面那把尺重新推导；
  ④ 六个菜单面的真渲染读数重取。

### 7.7 维护态弹层（存储迁移）—— **组件库在 `required` 档会强制改掉 role ⇒ ⇒ 本仓适配层加一档 `blocking`**
- 事实（**实测**，不是推断）：组件库 `<dialog>` 上那行
  `{...(purpose === 'required' ? {role: 'alertdialog'} : undefined)}`
  **排在 `{...safeProps}` 之后** ⇒ ⇒ **组件库自己写的 role 覆盖调用点给的 role**
  ⇒ ⇒ 维护态弹层若走 `purpose="required"`，它的 role 会被**悄悄**从 `dialog`
  改成 `alertdialog`（实测：DOM 里 `<dialog role="alertdialog">`）。
- 后果（**实测红**，不是理论）：产品既有用例
  `src/components/settings/__tests__/MemoryStorageCard.test.tsx:278`
  与 `:329` 断言 `findByRole('dialog')` ⇒ ⇒ 换底座后这两条当场红
  ⇒ ⇒ 「改产品用例去迁就改造」是**不许**的（那叫失败长得像成功）。
- 处置：**本仓适配层加一档 `blocking`**（`ui/dialog.tsx`）：
  组件库走 `form`（点遮罩不关）＋ **关闭请求一律吞掉**（`if (isBlocking) return;`）
  ＋ role 固定 `dialog` ⇒ ⇒ 净行为与旧版一致（Esc 不关、点遮罩不关、role 不变），
  且**产品用例一个字没改**。
  ⚠️ 为什么 Esc 也关不掉：组件库在 `form` 档的 Esc 是**回调式**的
  （它先 `preventDefault()` 掉原生 `cancel` ⇒ ⇒ 浏览器不能把受控的
  `<dialog>` 悄悄关掉 ⇒ ⇒ 再调 `onOpenChange(false)`）⇒ ⇒ 我们吞掉即可。
- **闸**：L8 族把三件事钉死（维护态弹层走 `blocking`／适配层的映射三件套／
  产品用例仍断言 `role=dialog`）＋ 3 枚变异演练（改回 `required`／
  删掉「吞关闭请求」那行／把产品用例改成 alertdialog ⇒ 三枚都被抓住）。

### 7.8 工具提示（tooltip）—— **无原语，保留原生 `title=`**
- 全仓约 100 处原生 `title=`（含非 tooltip 用法），组件库有 `Tooltip`／`InfoTip`
  ⇒ ⇒ 但换成组件库的 tooltip 是**行为级**改动（焦点／键盘／延迟）⇒ ⇒ **另开一刀**，
  不在「菜单与浮层」这一刀的范围内。本刀只在盘点里**显形**它。

---

## 8. 残余依赖清单（改完后的 `shadow-desktop/package.json`）

| 包 | 状态 | 理由 | 去留 |
| --- | --- | --- | --- |
| `@astryxdesign/core` 0.7.17 | **保留（默认组件库）** | 用户 2026-12-16 定的默认组件库 | 留 |
| `@astryxdesign/theme-neutral` 0.7.17 | **保留** | 主题层（字体栈 ＋ 阴影别名 ＋ 表面底色别名，`src/styles/astryxTheme.ts`） | 留 |
| `@radix-ui/react-dialog` | **本刀删除** | 已换 astryx Dialog（`ui/dialog.tsx:2`） | **清** |
| `@radix-ui/react-alert-dialog` | **本刀删除** | 已换 astryx Dialog ＋ APG 语义（`ui/alert-dialog.tsx:2`） | **清** |
| `@shadcn/react` | **本刀删除** | 问卷已改用组件库原语（见 §7 与台账条目） | **清** |
| `@radix-ui/react-select` | **保留** | §7.6 三条实测理由（选项级 `data-value` 透传不了 ＋ API 形状不同 ＋ 面板几何不是菜单面） | **留（并写进闸的白名单）** |
| `@radix-ui/react-slot` | 早已不在 | 2026-12-16 起由本仓自写的 `ui/slot.tsx` 承担 | — |

⇒ ⇒ 改完后 **Radix 只剩 `@radix-ui/react-select` 一个包**，**shadcn 归零**。
闸的 L2 族把这份清单变成机器判据：白名单外的包 ⇒ 红；白名单里却没装 ⇒ 红（过期条目）。

---

## 9. 真机读数（真浏览器 ＋ 产品真实页面）

见文末「真机读数」一节（由 `node scripts/check-desktop-menu-library.mjs --render`
与 `node scripts/check-desktop-menu-width.mjs` 产出，附截图）。

---

## 10. 防复发闸

| 闸 | 族 | 盯什么 |
| --- | --- | --- |
| `scripts/check-desktop-menu-library.mjs`（**本刀新增**） | L1 底座＝组件库／L2 残留依赖白名单／L3 手写浮层清零／**L4 阴影残留**／L5 滚动条单一真相源／L6 面宽上限由侧栏令牌派生／L7 真渲染／**L8 维护态弹层的角色与可关性契约** | 四个原语的 import 锚点、已迁走包不许回退、依赖白名单双向核对、手写浮层清零、**投影必须来自 `--shadow-overlay` 且包裹层不许画影**、滚动条唯一真相源、宽度上限的派生链、**维护态弹层的 role 契约不许被组件库的 `required` 档悄悄改掉（§7.8）** |
| `scripts/check-desktop-overlay-surface.mjs` | R1–R13 | 阴影令牌化／滚动条双写／浮层走原语／孤儿浮层／单一真相源／菜单底座＝astryx／阴影别名／包裹层只许 none／滚动条两套写法互斥／裸 border／菜单同一把尺／菜单滚动继承全局／浮层表面走浮层档 |
| `scripts/check-desktop-menu-width.mjs` | W1–W6 | 面宽上限由侧栏令牌派生 ＋ **真渲染**逐面量宽度 |


---

## 11. 仍然欠着的（如实记）

- **装机级读数**：本刀的读数是**真浏览器**（Chromium 148 ＋ vite dev ＋ 替身大脑）
  这一档；**WebView2 原生窗口**那一档要在新整包装机后再取一次
  （用 `scripts/check-desktop-pet-window-installed.mjs` 那套「同机背靠背」的做法）。
- **旧包上看到的阴影**：用户看到的那枚阴影来自 **2026-12-19 15:52:52 那个旧包**
  （其基点含宽度上限那一刀，但**不含**阴影残留修复）⇒ ⇒ 那一格要等新整包装机后再复核；
  本刀的判据与读数证明的是**代码面**已经清零。
- **内层旧债**：`MoveSessionDialog`／`DelegateToPeerDialog` 的内层类名仍是零定义
  （产品零调用 ⇒ 另一刀的事，§7.5）。
- **tooltip**：约 100 处原生 `title=` 未换组件库 tooltip（§7.8）。



---

## 12. 合线与推送读数（2026-12-21）

### 12.1 合线形态

| 项 | 值 |
| --- | --- |
| 合线方式 | `--no-ff`（保留刀与分支形状） |
| 最终基点（远端 master） | **`6b46dc7c`** |
| 母提交 | **`9bb851d7`**（父仓台账补节）→ 母父 **`5cbfef3d`**（产品＋闸＋盘点＋截图） |
| **合并提交** | **`b226b23f27c5689ca85e8796fa640e2e3bc3c732`** |
| 冲突 | **2 处**（两本台账）⇒ 按码位**人工拼**，真冲突标记 **0** 处 |
| 台账相对基点 | **+45／−0**（父仓）｜**+32／−0**（桌面端）⇒ **既有条目一条没丢** |
| 作废的前两遍 | `d28a09db`（基点 `16e4db86`）、`9913885d`（基点 `ce6e3011`）—— 远端被别的会话连着推 ⇒ **基点重取是流程的一部分** |

父仓码位降序：U+3D20 → U+3D10（㴐 设备选择）→ **U+3D09（㴉 本刀）** → U+3D08（㴈）；
桌面端：U+3CBF（㲿）→ U+3CB6（㲶）→ **U+3CAC（㲬 本刀）**。
⚠️ 相对本刀分支只差 **3 行** ⇒ 那 3 行是 **master 自己的改号**（旧号 U+3C92（㲒）→ **U+3CA5（㲥）**，提交 `1bda6046`）⇒ 合并面保留 master 的新号，旧号随之退役。

### 12.2 推送与三处 sha 读回

- 推远端走**一次性直连**（`-c http.https://github.com.proxy=`；gitconfig 那条 proxy 原样保留、一个字未改）＋ **带重试**
  （通道时通时断 ⇒ 第 1、2 次 TLS 握手失败、**第 3 次成功** ⇒ ⇒ **先判通道再判内容**）。
- 回执逐字：`6b46dc7c..b226b23f  merge/menu-library-20261221c -> master`（EXIT=0）｜**只推 `refs/heads/master` 一条引用、不 force**。
- **三处 sha 逐字一致**：隔离树 HEAD ＝ `refs/remotes/origin/master` ＝ `git ls-remote origin refs/heads/master` ＝ **`b226b23f27c5689ca85e8796fa640e2e3bc3c732`**。
- **is-ancestor 判定全 0**（对 `refs/remotes/origin/master`）：`b226b23f` ／ `5cbfef3d`（产品）／ `9bb851d7`（台账补节）。
- ⚠️ **主检出的 `refs/heads/master` 刻意未移动**（仍 `d8be115f`）—— 主检出那 5 件在飞改动是别的会话的，一件不许碰。

### 12.3 合线树上的闸与编译读数（全部重取）

| 闸 | 读数 |
| --- | --- |
| 台账圈码 `check-ledger-codepoints.mjs` | **EXIT=0** —— 三面各 **1222** 条，码位两两不同 ＋ 注解与真实码位一致 |
| 台账可读性 `check-ledger-readability.mjs` | **EXIT=0** —— 三面各 **6/6** |
| 台账替换字符 `check-replacement-chars.mjs` | **EXIT=1** ＝ **基线同 3 处**（既存欠债，**零新增红**，不认领也不洗白） |
| 新闸 `check-desktop-menu-library.mjs` | **EXIT=0**（**489** 个源文件）＋ 变异 **12/12** ＋ 自检 **14/14** |
| 既有 `check-desktop-overlay-surface.mjs` | **EXIT=0**（13 族 ＋ **38/38** 变异） |
| 既有 `check-desktop-menu-width.mjs` | **EXIT=0**（6 族 ＋ **16/16** 变异 ＋ 真渲染六面 **176／160／202／260／160／180px**，上限 **260px**） |
| 编译级 `tsc --noEmit` | **EXIT=0**（零错误输出） |
| 单测级 | **11 文件／118 条全过**（浮层／问卷／存储迁移 ＋ master 那把的设备选择三族） |
| 全量 vitest 相对基线 | 本刀失败集 ⊂ 基线失败集 ⇒ ⇒ **零新增红** |

### 12.4 ⚠️ 「什么时候能看到效果」的诚实口径

1. **本刀的读数只到真浏览器这一档**（真 Chromium ＋ vite dev ＋ 替身大脑，跑产品真实页面）
   ⇒ ⇒ **WebView2 原生窗口（装机包）那一档还没取** ⇒ ⇒ 要等新整包装机后按
   「同机背靠背」（旧件红／新件绿）取一次。
2. **用户看到的那枚阴影来自旧包装机件** —— 那台机装的是 2026-12-19 15:52:52 那一版，
   其基点**不含**本刀的阴影收口 ⇒ ⇒ 本刀证明的是**代码面**已清零，
   **不是**「用户机器上已经好了」。
3. **正在编的 Windows 整包基点 `996ddcb6` 不含本刀内容**（它是菜单重设计之前的基点）
   ⇒ ⇒ **菜单的组件库收口与阴影修复要等下一个整包才看得到** ——
   推远端 ≠ 用户机器上立刻见效。
