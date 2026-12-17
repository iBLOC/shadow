# Shadow 桌面端 —— 菜单整体重建（2026-12-17）

> ⚠️ **这一份是「菜单整体重建」那一刀的完整交卷记录**（盘点 ＋ 映射 ＋ 读数 ＋ 欠面）。
> 规格本身在 `docs/superpowers/architecture/2026-12-17-shadow-desktop-menu-spec.md`（12 节）；
> 实拍对照的原始图在交卷目录 `C:\Projects\iBLOC\.local\menu-redesign-20261217\`（`before/`／`after/`／`compare.png`）。
>
> **分支** `feat/menu-redesign-20261217` ｜ **提交** `d5e2b925`（前一笔 `0f421cb6`）｜ **基点** `49992bff`
> **工作树** `C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217`

**分支** `feat/menu-redesign-20261217` ｜ **sha** `d5e2b925`（上一笔 `0f421cb6`；基点 `49992bff`＝master 的当时头）
**工作树** `C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217`

---

## ① 菜单面全盘点 ＋ 组件库映射（26 处调用点 / 5 类面）

| # | 菜单面 | 调用点（文件 : 行） | 底座（改前 → 改后） | 表面元素（真渲染实测） | 换 / 保留 ＋ 理由 |
|---|--------|--------------------|--------------------|----------------------|------------------|
| ① | astryx 下拉菜单 | `pages/ConversationPage.tsx:1317`（Trigger 1324 / Content 1333 / Item 1334·1346·1353） | astryx DropdownMenu → **不变** | `.astryx-popover`（popover 宿主里那一层） | **保留 astryx**：它提供定位／翻转／贴边／键盘导航／焦点归还；本仓没有等价物 |
| ② | astryx 右键菜单 | `pages/ConversationPage.tsx:1555`（Trigger 1565 / Content 1759 / Item 1760·1775） | astryx ContextMenu → **不变** | popover 宿主的**直接子**（`role=menu` 那个 div） | **保留 astryx**（同上） |
| ③ | astryx 子菜单 | **产品零调用点**（原语已备好：`ui/dropdown-menu.tsx` 的 `DropdownMenuSub`） | astryx DropdownMenuSubMenu → **不变** | 同 ②（flyout 也是 `role=menu`） | **保留 astryx** |
| ④ | Radix 下拉选择 | `pages/LogsPage.tsx:122`、`pages/MemoryPage.tsx:116`、`pages/MemoryPage.tsx:158`、`pages/SettingsPage.tsx:1696`、`components/settings/LanSharedCard.tsx:734`、`components/settings/LanSharedCard.tsx:798` | Radix Select → **底座保留，长相改走 menus.css** | `role=listbox` 那个 div | **保留 Radix**：astryx 0.7.17 **没有** Select／Listbox 原语（实读 `node_modules/@astryxdesign/core/src`：只有 DropdownMenu／ContextMenu／Popover／Dialog／ComplexSelector／MultiSelector／CheckboxList／DateInput…）⇒ ⇒ 换不了，也不引第二套 UI 框架 |
| ⑤ | 原生 `<select>` | **18 处 / 9 文件**：`pages/ProvidersPage.tsx:1058·1087·1183·1325·1537·1653`、`components/business/LobeModelMatrixCard.tsx:435·509`、`components/task/TaskEditDialog.tsx:178·200`、`components/business/CapabilityDefaultsCard.tsx:374·424`、`components/task/EncephalonTaskSection.tsx:282`、`pages/WorkflowStudioPage.tsx:1040·1110`、`pages/SettingsPage.tsx:1041`、`pages/JdmEditorPage.tsx:512`、`pages/OntologyPage.tsx:736` | **浏览器原生控件 → 组件库 Select（经 `NativeSelect` 适配层）** | 浏览器画的那一块 → 现在是组件库的 `role=listbox` | **换**：原生弹层的阴影／圆角／行高／滚动条**全不受我们控制** ⇒ ⇒ 同一个界面里两套长相；改法＝**适配层**（底下仍是组件库的 Select 原语，不引第二套框架） |

**扫面补充**：全仓 `src/` **零**手写 `role=menu/menuitem/listbox/option`（闸 R3 也在盯）；唯一一处 `onContextMenu` 是 ConversationPage:1567（走 ②）；astryx 的 Popover／HoverCard／CommandPalette／MoreMenu **产品零调用** ⇒ ⇒ 上面 5 类就是桌面端**全部**菜单面。

---

## ② 组件库能力对照（@astryxdesign/core 0.7.17，实读包内 src）

**astryx 真的提供**：`DropdownMenu`（Root ＋ Item／CheckboxItem／RadioGroup／RadioItem／Divider／Group／SubMenu）、`ContextMenu`（同族全部别名）、`Popover`、`Dialog`、`AlertDialog`、`Icon`、`Kbd`、`Item` 等。

**astryx 不提供**：**Select／Listbox**（⇒ ④ 保留 Radix）、**分组标题**（⇒ 本仓自绘 `menu-label`）、**快捷键位**（⇒ 本仓自绘 `menu-shortcut`）、**危险项**（astryx 的 `variant=destructive` 有，本仓 wrapper 也透出了）。

---

## ③ 规格要点（全文见仓内 `docs/superpowers/architecture/2026-12-17-shadow-desktop-menu-spec.md`）

- **表面**：底色 `hsl(var(--popover))`｜投影 `var(--shadow-overlay)`（elevation-lg ＋ 1px 内描边）｜圆角 10px｜内边距 4px｜最小宽 160px｜最大高 320px（面内滚动）
- **行**：最小高 32px｜字号 14/20｜内边距 6px 10px｜圆角 6px｜图标位 16px ＋ 间距 8px｜快捷键位右对齐 12px
- **分隔线**：1px `hsl(var(--muted))`，上下 6px，左右外扩到表面边缘
- **交互态**：hover 与**键盘焦点同一块底色**（`hsl(var(--accent))`）｜禁用 0.45｜危险项只改文字色
- **键盘**：方向键／typeahead／Esc 逐层／焦点归还／Enter 关闭 —— **组件库负责，本仓不重写**
- **滚动**：继承 `styles/scrollbar.css`（伪元素给 Chromium/WebKit ＋ 标准属性给 Firefox，**两套互斥**）⇒ 菜单文件里不许写第二条
- **层级**：四个面都走原生 popover 顶层（组件库 portal）
- **暗色**：全部取值来自令牌 ⇒ 明暗两套自动成立；暗色靠**内描边**画边缘

---

## ④ 实拍对照（Chromium 148 真渲染，同一张台架改前改后）

`compare.png` 是拼版；原始 10 张在 `before/` 与 `after/`（暗/亮 × ①下拉 ②右键 ③子菜单 ④下拉选择 ＋ 静息）。

**改前（master 49992bff）**：右键菜单与子菜单表面 computed ＝ `rgba(0,0,0,0.28) 0 1px 2px 0`（＝ astryx 的 `--shadow-low` ＝ 我们的 elevation-sm）⇒ 暗色下落在 `rgb(10,10,11)` 页面上 ＝ **单层黑硬边**；菜单面**内边距 0px**（astryx 的 spacing 走 stylex 哈希变量，本仓没提供那套 stylex theme ⇒ 声明在解析期被丢弃）⇒ 行贴着圆角边缘；底色还是 astryx 的 `rgb(27,27,27)`（与本仓 `--popover` 不同色）。

**改后（0f421cb6）**：四个面 computed 统一为 `rgba(0,0,0,0.18) 0 2px 6px 0, rgba(0,0,0,0.24) 0 24px 48px -12px, rgba(255,255,255,0.12) 0 0 0 1px inset`（＝ `--shadow-overlay`）、底色 `rgb(17,17,19)`（＝ `hsl(var(--popover))`）、圆角 10px、内边距 4px、最大高 320px、滚动 `overflow-y:auto`。

---

## ⑤ 依赖清单（package.json diff）

| 包 | 动作 | 理由 |
|----|------|------|
| `@astryxdesign/core` 0.7.17 | **保留**（默认组件库） | 菜单类原语的真身（DropdownMenu／ContextMenu／SubMenu）；用户 2026-12-16 定其为默认组件库 |
| `@radix-ui/react-select` | **保留** | astryx 0.7.17 **无 Select／Listbox 等价物**；它是本仓唯一的 Radix 菜单类底座（④） |
| `@radix-ui/react-dialog` / `@radix-ui/react-alert-dialog` | **保留** | astryx 的 Dialog 走原生 `<dialog>`，本仓 jsdom 台架没有 `<dialog>` 实现 ⇒ 迁移前要先补 polyfill（仓内 2026-12-16 既有裁定） |
| `@shadcn/react` 0.3.1 | **保留** | 仍被 `components/ui/questionnaire.tsx` 直接 import（astryx 无 Questionnaire 原语） |
| **`@stylexjs/stylex`** | **移除**（本刀） | **全仓零直接引用**（实读 `shadow-desktop/src`）⇒ ⇒ 它只是 astryx 的传递依赖 ⇒ ⇒ 从直接依赖里划掉（lockfile 只少 3 行；astylex 的 peer 解析仍在） |
| 新增 / 其它 | **无** | 本刀零新增依赖（不引第二套 UI 框架） |

---

## ⑥ 闸读数

| 读数 | 命令 | 结果 |
|------|------|------|
| 桌面端浮层/滚动条闸（普通跑） | `node scripts/check-desktop-overlay-surface.mjs` | **绿**，12 族判据全过，变异用例 28/28 被抓住，**EXIT=0** |
| 同上 · 自检 | `… --self-test` | **绿**，29/29 条，EXIT=0 |
| 同上 · 判读通道 | `node scripts/run-gate-once.mjs --strict scripts/check-desktop-overlay-surface.mjs` | **绿**，EXIT=0 |
| **对抗式变异自测** | `node mutation-test.mjs <仓根>` | **8/8 符合预期**：掏空 R11（3 处）／R12（2 处）／既有 R8（1 处）⇒ ⇒ **普通跑 EXIT=1（kind=rule-disabled）**；未变异 ⇒ EXIT=0；复原 ⇒ EXIT=0 |
| 类型检查 | `tsc -b` | **EXIT=0**（零 error） |
| 桌面端单测（全量） | `vitest run` | **273 文件**：**2193 过 / 17 红 / 36 跳** ｜ 同基点基线（49992bff，单独一棵工作树）：**272 文件**：**2185 过 / 22 红 / 36 跳** ⇒ ⇒ **逐条同源、零新增红**（多出的 1 文件 ＋ 8 条绿 ＝ 本刀新增的抓手判据 3 条 ＋ 基线那一遍 `conversation-lifecycle` 在负载下多红 5 条；⚠️ **该文件单跑：两棵树上都是 18/18 全绿** ⇒ ⇒ 那 5 条是**负载引起的超时**） |
| 台账两闸 | `check-ledger-codepoints.mjs` ／ `check-ledger-readability.mjs` | **三面零违规**（1158 条条目）｜**6/6 × 三面** ⇒ EXIT=0 ｜ 落笔后 `--verify U+3C40 U+3C0E` ⇒ ⇒ **已被本条占用**（落笔前 0／0 ⇒ CLEAN） |
| 构建 | `vite build` | **✓ built in 9.03s，EXIT=0**（⚠️ 自产产物已清掉） |

**既有 10 族（R1–R10）无回归**：本次普通跑 12 族全过 ⇒ ⇒ R1–R10 逐族仍绿；
另：R8 的 `overlay-content-class-unreadable` 一度因「内容层类名锚点随新语言改了」而红 ⇒ ⇒ 已把注册表锚点从旧的 `min-w-[8rem] rounded-md` 改成新的 `menu-surface`（**判据意图不变**：内容层不许带裸 `border` 类）。

---

## ⑦ 仍然欠着的

1. **真机（WebView2 原生窗口）那一格没取** —— 本刀读数是 **Chromium 148 无头真渲染**（Playwright）：组件库／DOM／计算样式都是真的，但**不是**桌面端那个原生窗口 ⇒ ⇒ 真机那一格仍欠（出包那一刀在本机装上后复拍即可）。
2. **原生 select 的 18 处只换了长相，没换 API**（且**值面已补**：触发器与每枚候选带 `data-value`） —— `NativeSelect` 是**适配层**（底下已是组件库的 Select 原语），调用点仍是 `<option>` ＋ `onChange(e)` 的原生形状 ⇒ ⇒ 下一刀可逐个改成 `<Select>` 原生 API（要处理空串 value ⇒ 哨兵、`optgroup`、`disabled` option）。
3. **子菜单在产品里零调用** —— 原语已按新语言备好（`DropdownMenuSub`），但产品还没有用它的界面。
4. **移动端不在这一刀** —— 移动端的菜单面是 Flutter 那一套。
5. **e2e-ui 那条 spec 的改写未实测** —— `tests/e2e-ui/capability-defaults.spec.ts` 的选择器改了（`select` → `[role="combobox"]`／候选改成「先开弹层再读」／当前值改成 `data-value`）⇒ ⇒ 但该 spec 在本机**跑不到断言那一格**（「按能力分档的默认模型」那张卡压根没渲染）⇒ ⇒ **基线同一棵树、同一处、同因失败** ⇒ ⇒ 是**存量环境问题**，不是本刀引入 ⇒ ⇒ **但我改的那一段因此没被真跑过** ⇒ ⇒ 如实记作欠。
6. **真机（WebView2 原生窗口）那一格**同 1（出包那一刀在本机装上后复拍）。
7. **AGENTS.md 台账已写**：父仓 **U+3C40（㱀）** ＋ 桌面端 **U+3C0E（㰎）**（落笔前逐枚双查、落笔后取号闸读数已录）。

---

## ⑧ 与并行那一把的关系

- 开工前查过 `git branch --sort=-committerdate`：并行那把的工作树分支 `feat/auto-20261217-ea7282a9` **在 `49992bff` 上、工作树干净、没有提交** ⇒ ⇒ 没有可合的提交 ⇒ ⇒ 本刀**自己实现**了同一处效果（右键菜单与子菜单表面归位到浮层档），并把它**写进判据**（R11）⇒ ⇒ 两把刀不会在同一处做两遍。
- master 在本刀期间前进了一笔（`5cb38554`，只改 `AGENTS.md` 一行台账）⇒ ⇒ **与本刀零代码冲突**；合并时 rebase 到新 master 即可。
- 与「对话内容三协议渲染」那一把：未碰 `src/lib/agui`、`src/lib/openui`、`src/lib/a2uiProtocol.ts`、`src/components/chat/*`、`src/pages/ConversationPage.tsx`（调用点零改动 ⇒ 只改了 `components/ui/` 下的原语与其调用点）⇒ ⇒ 两刀互不越界。

---

## ⑨ 怎么验证这一刀

```
cd C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217
node scripts/check-desktop-overlay-surface.mjs              # 判据级：12 族全绿
node scripts/check-desktop-overlay-surface.mjs --self-test  # 29/29
node scripts/run-gate-once.mjs --strict scripts/check-desktop-overlay-surface.mjs
node C:\Projects\iBLOC\.local\menu-redesign-20261217\mutation-test.mjs .   # 掏空判据 ⇒ 普通跑 EXIT=1
cd shadow-desktop && npx tsc -b && npx vitest run
```

---

## ⑩ 后半段：38 条新红 —— 这一刀最值钱的一格

### ⑩-1 症状

换成组件库 Select 之后，全量 vitest 立刻红 **38 条**（7 个文件）：
`CapabilityDefaultsCard`(13)／`LobeModelMatrixCard`(16)／`ProvidersPage.modelType`(4)／`WorkflowStudioPage`(2)／`EncephalonTaskSection`(1)／`ProvidersPageBuiltin`(1)／`designTokens`(1)。

### ⑩-2 机理（**红不在产品里，在判据里**）

- **产品行为一个字没变**：同一个 `onChange(e.target.value)`、同一批候选、同一批禁用项、同一份下发。
- 红的成因是**判据量的是 DOM 形状**：`row.querySelector('select')`／`[...sel.options]`／`sel.value`／`userEvent.selectOptions(sel, v)` ——
  换装之后 DOM 里**再没有 `<select>`／`<option>`** ⇒ ⇒ 这些表达式没有目标了。
- 更深一层：**组件库那一面根本不提供那个形状**。实读 `@radix-ui/react-select@2.4` 的 `dist/index.mjs`：
  候选项上只有 `role="option"` / `aria-labelledby` / `data-state` / `data-disabled` ——
  **没有 value** ⇒ ⇒ 「这一档的候选里**有没有那个模型 id**」这句话**无处可读**。

### ⑩-3 治法（**不是把判据改弱**）

| 岔路 | 后果 | 本刀的选择 |
| --- | --- | --- |
| 把 38 条断言改成「文字包含」 | 立刻绿，但把「**模型 id** 这一格」退化成「**标签** 这一格」⇒ ⇒ **失败长得像成功** | ✘ 不走 |
| 回退 18 处换装 | 38 条立刻回基线，但「菜单统一」对那 18 处不成立 ⇒ ⇒ **一处一处打补丁**又回来了 | ✘ 不走 |
| **给控件补一个值面 ＋ 把仪式收成一把尺** | 判据读的是**真值**；38 条**一条没删、断言一条没弱** | ✔ **本刀走的这条** |

落法：

1. **值面**：`NativeSelect` 给**触发器**（`data-value` ＝ 当前值）与**每一枚候选**（`data-value` ＝ 它自己的值）挂 `data-value`，
   一律**原生口径**（空串就是空串，不是 Radix 的空串哨兵）⇒ ⇒ 与 `onChange(e.target.value)` 逐字一致。
2. **判据抓手**：`shadow-desktop/tests/helpers/select.ts` ＝ `triggerOf`／`selectedValue`／`openOptions`／`readOptions`／`selectValue`／`closeOptions`
   ⇒ ⇒ 「开／读／选／关／读当前值」五件事收在一处 ⇒ ⇒ 六处判据不必各写一套仪式 ⇒ ⇒ **也不会各写各的错**。
   ⚠️ **抓手自己也有判据**（`select.test.tsx` 3 条，含一条负控：选不存在的候选必须当场说清）——
   ⇒ ⇒ 尺子坏了 ⇒ ⇒ 用它的判据会**一起绿** ⇒ ⇒ 所以尺子自己先被钉住。

### ⑩-4 顺带撞出来的四条（都在台账里）

- **Radix 只在值真变时才回调**（实读 `use-controllable-state`）⇒ ⇒ 原生 `<select>`「重复选同一项也发 change」的语义**没有对应物**
  ⇒ ⇒ 有一处夹具（大脑回声恒为 `{}`）因此**量不到东西** ⇒ ⇒ 治法＝把夹具改成**照线上回声**（回声＝刚写进去的那张表）——**修夹具**，不是**改断言**。
- **两个弹层可以同时开着**（每个 Select 根各有各的 open 状态 ⇒ 没有跨根互斥）⇒ ⇒ 连着读两个下拉会**串台**
  ⇒ ⇒ 抓手补了「关」（Escape）⇒ ⇒ **负控**：去掉这一步 ⇒ ⇒ 负控那条当场红 ⇒ ⇒ 尺子有牙。
- **`userEvent.click` 在 jsdom 里点不开 Radix 弹层**（user-event 先发 pointerdown ⇒ 把 Radix 的 `pointerTypeRef` 改成 `'mouse'`
  ⇒ ⇒ 改走 pointerdown 开弹层 ⇒ ⇒ 随后 mousedown 把焦点抢回触发器 ⇒ ⇒ 弹层被「焦点跑到外面」关掉）⇒ ⇒ 抓手改用 `fireEvent.click`
  （两个 ref 的**初值都是 `'touch'`** ⇒ ⇒ 单发一个 click 就开）——⚠️ **真浏览器不受影响**（实拍证据：Playwright 真渲染里弹层开着）。
- **`toRadixValue` 返回 `string | undefined`** ⇒ ⇒ 候选项的 value 只收 `string` ⇒ ⇒ TS2322 ⇒ ⇒ 单开一个 `toRadixItemValue`（非空那一档）。

### ⑩-5 结果

**38 条红一条没删、断言一条没弱**地绿回来 ⇒ ⇒ 全量 vitest 与同基点基线**逐条同源、零新增红**。

---

## ⑪ 怎么验证这一刀（补上后半段的命令）

```
cd C:\Projects\iBLOC\shadow\.worktrees\menu-redesign-20261217
node scripts/check-desktop-overlay-surface.mjs              # 判据级：12 族全绿
node scripts/check-desktop-overlay-surface.mjs --self-test  # 29/29
node scripts/run-gate-once.mjs --strict scripts/check-desktop-overlay-surface.mjs
node C:\Projects\iBLOC\.local\menu-redesign-20261217\mutation-test.mjs .   # 掏空判据 ⇒ 普通跑 EXIT=1
node scripts/check-ledger-codepoints.mjs                   # 台账三面零违规
node scripts/check-ledger-codepoint-take.mjs --verify U+3C40 U+3C0E   # 落笔后已被本条占用
cd shadow-desktop && npx tsc -b && npx vitest run
```

判据抓手自己也能单跑：

```
cd shadow-desktop && npx vitest run tests/helpers/select.test.tsx   # 3 条（含负控）
```

实拍复现：`node C:\Projects\iBLOC\.local\menu-redesign-20261217\capture.mjs --phase=after --url=http://localhost:5199/menu-gallery.html`（台架入口 `menu-gallery.html` 已随本目录留档，不入产品树）。