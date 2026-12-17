# Shadow 桌面端 —— 菜单设计规格 v1（2026-12-17）

> 用户原话：「**整体重新设计菜单使用组件库组件**」
>
> 这一份是**可执行的规格**：每一条都能在
> `shadow-desktop/src/styles/menus.css` 里找到对应规则，
> 且被 `scripts/check-desktop-overlay-surface.mjs` 的 **R11／R12** 盯着
> （掏空判据 ⇒ 普通跑 EXIT=1）。

---

## 0. 一句话

**桌面端所有菜单面共用一把尺**：底座是组件库原语（astryx 菜单 ＋ Radix Select），
长相由本仓的令牌与一份 CSS 决定，行为（定位／翻转／键盘／焦点／关闭）由组件库负责。

---

## 1. 菜单面清单与「谁画表面」

| # | 菜单面 | 底座 | 表面元素（真渲染实测） | 备注 |
|---|--------|------|------------------------|------|
| ① | 下拉菜单 | astryx `DropdownMenu` | `.astryx-popover`（popover 宿主里那一层） | 组件库原语自带定位／翻转／贴边／键盘 |
| ② | 右键菜单 | astryx `ContextMenu` | popover 宿主的**直接子**（`role=menu` 那个 div） | astryx **内部**画 ⇒ 没有类名钩子 |
| ③ | 子菜单 | astryx `DropdownMenuSubMenu` | 同 ②（flyout 也是一个 `role=menu`） | 同 ② |
| ④ | 下拉选择 | Radix `Select`（保留，理由见 §3） | `role=listbox` 那个 div | 本仓唯一的 Radix 菜单类底座 |
| ⑤ | 原生 `<select>`（18 处） | 浏览器画的那一块 | 浏览器弹层 | **已迁**：走 ④ 的适配层（`NativeSelect`） |

> ⚠️ ②③ 没有类名钩子 ⇒ ⇒ 表面规则用**结构选择器**兜住：
> `[popover] > [role='menu']` ⇒ ⇒ 右键菜单与子菜单**共用同一条表面规则**。

---

## 2. 表面（surface）

| 项 | 值 | 令牌 / 出处 |
|----|----|------------|
| 背景 | `hsl(var(--popover))` | shadcn 语义令牌（明暗两套） |
| 投影 | `var(--shadow-overlay)` | **浮层档** ＝ elevation-lg ＋ 1px 内描边 |
| 边框 | 无独立边框；边缘由浮层档阴影里的 1px **内描边**画出 | `--shadow-overlay-edge` |
| 圆角 | 10px | `--menu-surface-radius` |
| 内边距 | 4px | `--menu-surface-padding` |
| 最小宽度 | 160px | `--menu-surface-min-width` |
| 最大高度 | 320px（超出在面内滚动） | `--menu-surface-max-height` |

**为什么投影是浮层档而不是 astryx 自己的 `--shadow-low`**：
`--shadow-low` 被别名到 `--shadow-elevation-sm`（一档 2px 虚线），
实测 computed ＝ `rgba(0,0,0,0.28) 0 1px 2px 0`
⇒ 暗色下落在 `rgb(10,10,11)` 的页面上 ＝ **单层黑硬边**（肉眼零分层）。
⇒ 四个菜单面一律走 `--shadow-overlay`（elevation-lg ＋ 1px 内描边）。

**为什么底色接 `--popover`**：astryx 的 `--color-background-popover`
在上游是 `light-dark(#ffffff,#1b1b1b)`（暗色 `rgb(27,27,27)`），
与本仓 `--popover`（暗色 `rgb(18,18,20)`）**不是同一个色**
⇒ ⇒ 已在 `src/styles/astryxTheme.ts` 里改写成 `hsl(var(--popover))`。

---

## 3. 行（row）

| 项 | 值 | 令牌 |
|----|----|------|
| 最小行高 | 32px | `--menu-row-min-height` |
| 字号 / 行高 | 14px / 20px | — |
| 纵向内边距 | 6px | `--menu-row-padding-block` |
| 横向内边距 | 10px | `--menu-row-padding-inline` |
| 圆角 | 6px | `--menu-row-radius` |
| 图标位 | 16px 见方，图标与文字间距 8px | `--menu-icon-size` / `--menu-row-gap` |
| 快捷键位 | 12px，`muted-foreground`，右对齐（`margin-left:auto`） | — |

**禁用态**：透明度 0.45 ＋ `cursor:default`（不可点、不进焦点序列）。
**危险项**：只把**文字色**换成 `hsl(var(--destructive))`，
hover／focus 的底色**仍是同一块**（危险项不搞特殊底色，避免「两套语言」）。

**图标位对齐纪律**：一个菜单里要么每行都有图标，要么每行都没有；
混着排会让文字左缘参差。（Radix Select 的勾选位同理 ——
本刀把它从**绝对定位**改成**行内一格**，选中与否文字都从同一处起。）

---

## 4. 分隔线 / 分组标题

| 项 | 值 |
|----|----|
| 分隔线 | 1px `hsl(var(--muted))`，上下各 6px，左右各外扩 4px（顶到表面边缘） |
| 分组标题 | 12px / 600 / `muted-foreground`（astryx **无等价物** ⇒ ⇒ 本仓自绘） |

---

## 5. 交互态

| 态 | 表现 |
|----|------|
| hover | 背景 `hsl(var(--accent))`，文字 `hsl(var(--accent-foreground))` |
| 键盘焦点 | **与 hover 同一块底色**（不许一个走 overlay 令牌、另一个走 accent） |
| active / 按住 | astryx 的 press 反馈保留（它用 `--_menu-row-active-paint`） |
| 禁用 | 透明度 0.45 |

## 6. 键盘与焦点（**组件库负责，本规格不重写**）

- 方向键：↑↓ 在同级移动，→ 在子菜单上打开，← 在子菜单里返回；
- typeahead：按字母跳到下一条匹配项；
- `Esc`：逐层关闭（子菜单 → 父菜单 → 关闭）；
- 焦点归还：关闭后焦点回到触发器；
- `Enter` / `Space`：激活当前行并**关闭菜单一次到位**；
- 打开时焦点进入菜单容器，关闭时**逐层**归还。

⇒ 这些行为由 astryx 的 `useListFocus` 承担（Radix Select 由 Radix 承担）
⇒ ⇒ 本仓**不许**再自己实现一套（那正是「一处一处打补丁」的来源）。

## 7. 滚动

- 菜单内容超过 `--menu-surface-max-height`（320px）时，**在面内滚动**；
- 滚动条**继承全局那一套**（`styles/scrollbar.css`）：
  Chromium/WebKit 走私有伪元素（宽度／圆角／hover），
  Firefox 等不认伪元素的引擎走标准属性（`scrollbar-width` / `scrollbar-color`），
  **两套互斥**（`@supports not selector(::-webkit-scrollbar)` 隔开）
  ⇒ ⇒ **菜单文件里不许再写第二条滚动条规则**（闸 R12 盯着这一格）。

## 8. 打开关闭动画

- astryx 菜单：组件库自带（`layerAnimations`）；
- Radix Select：保留 Tailwind 的 `animate-in / fade / zoom`（与仓里其它浮层同族）。

## 9. 层级与 portal

- 四个菜单面都走**原生 popover 顶层**（astryx 的 Layer／Radix 的 Portal）
  ⇒ ⇒ 不受祖先 `overflow`／`z-index` 裁剪；
- 触发器与浮层的定位、翻转、贴边、视口内收边 ⇒ ⇒ **组件库负责**。

## 10. 暗色主题

- 所有取值都来自令牌（`--popover` / `--accent` / `--muted` / `--destructive` /
  `--shadow-overlay` / `--menu-*`）⇒ ⇒ 明暗两套**自动**成立；
- ⚠️ 菜单的投影在暗色下靠**内描边**画边缘（纯黑阴影落在近黑底上没有分层）
  ⇒ ⇒ 这道内描边是 `--shadow-overlay` 自带的（`--shadow-overlay-edge`）。

## 12. 下拉选择的「值面」—— 值必须**可读**（2026-12-17 补）

原生 `<select>` 被组件库 Select 取代之后，**值从 DOM 里消失了**：
实读 `@radix-ui/react-select@2.4` 的 `dist/index.mjs` ⇒ ⇒ 候选项上只有
`role="option"` / `aria-labelledby` / `data-state` / `data-disabled`
⇒ ⇒ **没有 value**。

⇒ ⇒ 后果：判据里「这一档的候选里**有没有那个模型 id**」「**当前值**是什么」
**在组件库面上无处可读** ⇒ ⇒ 那种断言只能被改写成更弱的文字断言
⇒ ⇒ **失败长得像成功**。

⇒ ⇒ **定死**：组件库的 Select 原语上**必须**挂值 ——

| 位置 | 属性 | 取值口径 |
| --- | --- | --- |
| 触发器 | `data-value` | **当前值** |
| 每一枚候选项 | `data-value` | **它自己的值** |

⚠️ 取值口径一律是**原生口径**（空串就是空串）⇒ ⇒ 不是 Radix 的空串哨兵
⇒ ⇒ 与 `onChange(e.target.value)` 逐字一致。

⇒ ⇒ 于是判据读的是**真值**，界面级判据（Playwright）与单元判据（vitest）
**共用一把尺** ⇒ ⇒ 见 `shadow-desktop/tests/helpers/select.ts`（开／读／选三件事）。

---

## 11. 不许做的事

1. **不许**在别处再写第二条菜单表面规则（真身只有 `styles/menus.css`）；
2. **不许**在菜单文件里写滚动条规则（真身只有 `styles/scrollbar.css`）；
3. **不许**用 `shadow-*` / `bg-*` 之类的前缀给本仓自己的菜单类
   （`cn()` ＝ twMerge ⇒ ⇒ 会被当成 Tailwind 工具类**丢掉** ——
   2026-12-17 实测踩到：`shadow-menu-surface` 被 twMerge 与 `shadow-overlay` 互斥删掉
   ⇒ ⇒ 那一档的内容层一度变成「无底色、圆角 0、内边距 0」）；
4. **不许**自己实现键盘导航／焦点管理（组件库那一套才是真的）；
5. **不许**给浮层内容层带裸 `border` 类（颜色会回退 `currentcolor` ⇒ 暗色下近白描边）；
6. **不许**把判据从「**值**」退化成「**文字**」—— 值走 `data-value`（见 §12）⇒ ⇒
   文字是给人看的标签，会随文案改写而失真；值才是那枚候选的身份。
