# 桌面端组件库统一到 astryx —— 最终交付报告

> 2026-12-16 ｜ 工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-97eb63fd` ｜ 分支 `feat/auto-20261216-97eb63fd`
> 基线＝master＝**d2304014**（2026-12-15 那一刀已合入 master ＋ 随 Windows 包装机）｜master 此后前进一笔 `72060993`，但与 `d2304014` **内容逐字相同**（空 diff）⇒ ⇒ 合线零冲突的前提未变
> **未合 master、未推远端**（合线由 Bunny 核对通过后执行）｜ 未改任何版本号、未改 API 契约
> 用户原话：「astryx组件库应该作为桌面端默认的组件库及时清理其他组件库 对话内容支持 openui等三种」
> （**三协议那一半不在本刀**：它只动 `src/lib/agui`／`src/lib/openui`／`src/lib/a2uiProtocol.ts`／
> `src/components/chat/{A2uiSurface,A2uiToolSurface,OpenUiSurface,toolPartTypes}.tsx`／`src/pages/ConversationPage.tsx`，
> 本刀**一个字节都没碰**那九个文件 ⇒ ⇒ 两个菜单的调用点**一行未改**）

## 结论（先写结论）

**桌面端已收敛到「astryx 是默认组件库」这一条口径上**：两个菜单浮层的底座从 Radix 换成 astryx，
另外三个原语（Label／Progress／Loading）也落到 astryx 或原生，
**radix 八个包里删掉五个、shadcn 两个包里删掉一个**；
astryx 那套「第二套阴影真相源」在**一行代码**（把三个阴影 token 写成我们 elevation 令牌的别名）里消掉，
所以浮层阴影**仍然只有一套真相源**；防复发闸从 5 族扩到 **7 族**（新增 R6 菜单底座＝astryx、R7 astryx 阴影别名），
**普通跑 EXIT=0**，**掏空任一新判据 ⇒ 普通跑 EXIT=1**（两次对抗式复现均实测，且逐字节还原）。

---

## ① 逐原语处置表

「astryx 有没有等价物」一栏的依据＝**实读 `@astryxdesign/core@0.7.17` 的 exports 表 ＋ 各组件的 `dist/*.d.ts`／`dist/*.js`**，
**不是印象**；实读位置逐条写在依据里。

| # | 原语 | 原来用哪个库 | 现在用哪个库 | astryx 有没有等价物（实测依据） | 处置 |
|---|---|---|---|---|---|
| 1 | `Button` | **astryx** ＋ `@radix-ui/react-slot`（asChild 那 7 处） | astryx ＋ **本仓 `ui/slot.tsx`** | **有**：`@astryxdesign/core/Button`（`variant`/`size`/`label`/`isDisabled`） | 底座不变；**Slot 换成本仓实现**（语义逐字一致）⇒ ⇒ 删 `@radix-ui/react-slot` |
| 2 | `Badge` | astryx | astryx | **有**：`@astryxdesign/core/Badge`（neutral／info／success／warning／error／purple） | 不变 |
| 3 | `Card` | astryx | astryx | **有**：`@astryxdesign/core/Card` | 不变 |
| 4 | `Separator` | astryx `Divider` | astryx | **有**：`@astryxdesign/core/Divider` | 不变 |
| 5 | `EmptyState` | astryx | astryx | **有**：`@astryxdesign/core/EmptyState` | 不变 |
| 6 | `StatusBadge`／`PriorityBadge` | 骑在 astryx `Badge` 上 | astryx | **有**（同 Badge） | 不变 |
| 7 | `DropdownMenu` | `@radix-ui/react-dropdown-menu@2.2.4` | **astryx `@astryxdesign/core/DropdownMenu`** | **有**：Item／CheckboxItem／RadioGroup／RadioItem／Group／Divider／SubMenu ＋ `renderTrigger`（实读 `dist/DropdownMenu/index.d.ts`） | **换底座**；Radix 形状由适配层接住 ⇒ **调用点零改动** |
| 8 | `ContextMenu` | `@radix-ui/react-context-menu@2.4.4` | **astryx `@astryxdesign/core/ContextMenu`** | **有**：`menuContent` ＋ 指针处开 ＋ 贴边翻转 ＋ 键盘导航（实读 `dist/ContextMenu/ContextMenu.d.ts`） | **换底座**；同上 |
| 9 | `Label` | `@radix-ui/react-label@2.1.17` | **原生 `<label>`** | **没有**独立 Label 原语（astryx 把标签做进 `Field`／`TextInput`；实读 `dist/Field/index.d.ts` 只有 `FieldLabel`） | **删包**：原生 label 就是正解；用 `Field` 那套会把 DOM 结构一起改掉 |
| 10 | `Progress` | 纯 HTML ＋ Tailwind（**无库**） | **astryx `ProgressBar`** | **有**：`dist/ProgressBar/index.d.ts`（value／max／label／variant） | **换底座**（⚠️ `role=progressbar` 从根 div 移到**内层轨道**） |
| 11 | `Loading` | 纯 HTML ＋ lucide `Loader2`（**无库**） | **astryx `Spinner`** ＋ 本仓排版 | **有**：`dist/Spinner/Spinner.d.ts`（size sm/md/lg/xl ＋ label） | **换转圈那一枚**（文字仍横排 ⇒ astryx 的 label 是「转圈下面」那一版） |
| 12 | `Dialog` | `@radix-ui/react-dialog@1.1.17` | **不变** | **有**：`dist/Dialog/index.d.ts` | **保留 Radix**（理由见 §③❷） |
| 13 | `AlertDialog` | `@radix-ui/react-alert-dialog@1.1.17` | **不变** | **有**：`dist/AlertDialog/index.d.ts` | **保留 Radix**（同上） |
| 14 | `Select` | `@radix-ui/react-select@2.3.1` | **不变** | **有**：`dist/Selector/index.d.ts`（但它是**带必填 label 的 field 型**） | **保留 Radix**（理由见 §③❷） |
| 15 | `Input`／`Textarea` | 纯 HTML（**无库**） | 不变 | **有**（`TextInput`／`TextArea`），但是 field 型 | 不变（**无库 ⇒ 不属「清理其他组件库」**；迁移要改 40+ 调用点的 DOM 与 a11y 语义） |
| 16 | `Alert` | 纯 HTML ＋ Tailwind（**无库**） | 不变 | 近似物 `Banner`（形态不同：横幅 ＋ 折叠区） | 不变（调用点 2 处） |
| 17 | `Tabs` | 本仓自写（**无库**） | 不变 | **有**：`dist/TabList/index.d.ts` | 不变（本仓 Tabs 把「面板可见性」与选中值耦合；astryx 用 `panelId` ＋ 外置面板） |
| 18 | `Modal` | 自写 ＋ `ui/dialog` | 不变 | （随 Dialog） | 不变 |
| 19 | `Questionnaire` | `@shadcn/react@0.3.1` | **不变** | **没有**（astryx exports 表里无 Questionnaire） | **保留 @shadcn/react**（理由见 §③❸） |
| 20 | `IconPlaceholder` | 本仓自写（**无库**） | 不变 | **有**：`dist/Icon/index.d.ts` | 不变（shadcn registry 的占位件，只被问卷用） |

---

## ② 依赖层：逐包结论（package.json）

活引用检索命令（**注释不算引用**）：
```
grep -rn "@radix-ui/\|@shadcn/" shadow-desktop/src
```

### ❶ 已删（附活引用检索读数）

| 包 | 删除前活引用（文件:行） | 删除后活引用 | 安装输出读数（**直接依赖条目**已删；**传递依赖**残留见下表） |
|---|---|---|---|
| `@radix-ui/react-dropdown-menu@2.2.4` | `ui/dropdown-menu.tsx:2`（1 处） | **0** | pnpm install 输出：`- @radix-ui/react-dropdown-menu 2.2.4` |
| `@radix-ui/react-context-menu@2.4.4` | `ui/context-menu.tsx:2`（1 处） | **0** | `- @radix-ui/react-context-menu 2.4.4` |
| `@radix-ui/react-label@2.1.17` | `ui/label.tsx:4`（1 处） | **0** | `- @radix-ui/react-label 2.1.17` |
| `@radix-ui/react-separator@1.2.0` | **0**（早就是死件：`ui/separator.tsx` 早已改用 astryx Divider） | **0** | `- @radix-ui/react-separator 1.2.0` |
| `@radix-ui/react-slot@1.5.0` | `ui/button.tsx:2`（1 处） | **0** | `- @radix-ui/react-slot 1.5.0` |
| `@shadcn/helpers@0.2.0` | **0**（只剩两处**注释**提到它：`components/chat/AgentClarificationDialog.tsx:28`、`components/chat/ClientToolForm.tsx:61`） | **0** | `- @shadcn/helpers 0.2.0` |

**读数补一句（ripgrep 实测，2026-12-16 最终态）**：删除后在 `shadow-desktop/src` 里搜 `@radix-ui/react-{dropdown-menu,context-menu,label,separator,slot}` 与 `@shadcn/helpers`
⇒ ⇒ **活引用（import）命中 0**；只剩 **6 处注释提及**（逐条列出：`ui/button.tsx:97`、`ui/slot.tsx:8`、`ui/slot.tsx:11` 提 `@radix-ui/react-slot`；`ui/label.tsx:18` 提 `@radix-ui/react-label`；`components/chat/ClientToolForm.tsx:61`、`components/chat/AgentClarificationDialog.tsx:28` 提 `@shadcn/helpers`）
⇒ ⇒ **保留那三个包的活引用仍在**（各 1 处）：`components/ui/dialog.tsx:2`、`components/ui/alert-dialog.tsx:4`、`components/ui/select.tsx:2`；`@shadcn/react` 活引用 1 处：`components/ui/questionnaire.tsx:4`（`@shadcn/react/questionnaire`）
⇒ ⇒ 整面 ripgrep 总命中 **10**＝**活引用 4 ＋ 注释提及 6**（无第三类）

**锁文件读数（把「直接依赖」与「传递依赖」分开，这是本表最容易被读错的一格）**：

| 检索项 | 仓锁 `pnpm-lock.yaml` 命中 | 性质 |
|---|---|---|
| `@radix-ui/react-context-menu` | **0** | 直接依赖已删干净 |
| `@radix-ui/react-label` | **0** | 直接依赖已删干净 |
| `@shadcn/helpers` | **0** | 直接依赖已删干净 |
| `@radix-ui/react-dropdown-menu` | 3（`:1308` `:7649` `:8973`） | **全是传递依赖**：依赖方是第三方 `@univerjs/design`（`:8973` 就在它的 dependencies 块里） |
| `@radix-ui/react-separator` | 3（`:1539` `:7899` `:8975`） | **全是传递依赖**：`@univerjs/design` → `@radix-ui/react-popover` → 它 |
| `@radix-ui/react-slot` | 14 | **全是传递依赖**：radix 自身内部（`react-primitive`／`react-roving-focus`／`react-separator` 都依赖它）＋ `@univerjs/design` |

⚠️ **一条必须说清的**：`node_modules/@radix-ui/` **顶层实体现在只剩三个**（`react-alert-dialog`／`react-dialog`／`react-select`）＝ 我们的直接依赖；
而 `node_modules/.pnpm/@radix-ui+react-label@2.1.1_…` **那个目录还在** ⇒ ⇒ 它是**删除前那次安装留在虚拟 store 的残件**（当前锁里 `react-label` 命中 **0** 次 ⇒ ⇒ 早已不在依赖图里）⇒ ⇒ 重装一次即清；`node_modules` 不入 git ⇒ ⇒ **不影响交付面**。

### ❷ 保留（附具体理由，逐条）

| 包 | 保留理由 |
|---|---|
| `@radix-ui/react-dialog`（声明 `^1.1.17`｜实装 **1.3.1**） | astryx 的等价物 `@astryxdesign/core/Dialog` **走原生 `<dialog>`**：实读 `dist/Dialog/Dialog.js:526`＝`dialog.showModal()` ⇒ ⇒ 而本仓测试台架 **jsdom 31 的 `HTMLDialogElementImpl` 是空实现**（`jsdom/lib/jsdom/living/nodes/HTMLDialogElement-impl.js`：`class HTMLDialogElementImpl extends HTMLElementImpl {}` ⇒ **无** `showModal/show/close`）⇒ ⇒ 迁过去＝**这一族对话框在本仓测不到** ⇒ ⇒ **前置条件**：先给 vitest 装 `<dialog>` polyfill（另一刀）⇒ ⇒ 迁完还能顺手删掉闸里 `StorageMigrationDialog` 那条「Radix Dialog 会强制关」的例外（astryx Dialog 的 `purpose` prop 能表达「不许关」） |
| `@radix-ui/react-alert-dialog`（声明 `^1.1.17`｜实装 **1.2.1**） | 同上（astryx `AlertDialog` 内部也走 `Dialog` ⇒ ⇒ 同样依赖原生 `<dialog>`） |
| `@radix-ui/react-select`（声明 `^2.3.1`｜实装 **2.4.1**） | astryx 的等价物 `Selector` 是**带必填 label 的 field 型**原语（实读 `dist/Selector/Selector.d.ts`：`label: string` 必填、`options` 数据驱动、`SelectorOptionData.label` 只吃 `string`）⇒ ⇒ 与本仓「**无标签**下拉 ＋ compound 子元素 ＋ 选项文案是任意 ReactNode」**不是同一个契约**（调用点 4 个文件：`MemoryPage`／`LogsPage`／`SettingsPage`／`LanSharedCard`）⇒ ⇒ **前置条件**：先把调用点改成数据驱动 ＋ 补 label 语义 |
| `@shadcn/react`（声明 `^0.3.0`｜实装 **0.3.1**） | astryx **没有问卷原语**（exports 表逐条读过）⇒ ⇒ 而 `@shadcn/react/questionnaire` 是 **20,869 B** 的真实实现（root／item／title／description／choices／choice／choiceInput／choiceLabel／choiceShortcut／input／error／progress／actions／previous／skip／next／submit 十六件套 ＋ 选择语义）⇒ ⇒ 它服务的正是 **A2UI 的 `askQuestions` 面**（`ui/questionnaire.tsx` → `AgentClarificationDialog`／`BindModelDialog`）⇒ ⇒ 要清掉它就得**重造一个 a11y 关键组件且无收益** ⇒ ⇒ **保留**（这是唯一留下的「另一个组件库」） |
| `@stylexjs/stylex`（声明 `^0.19.2`｜实装 **0.19.2**） | **它不是竞品库，是 astryx 的 peer 依赖**：`@astryxdesign/core@0.7.17` 的 `peerDependencies` 写着 `@stylexjs/stylex: ^0.19.0` ⇒ ⇒ astryx 的编译产物运行时 import 它 —— **实测 `node_modules/@astryxdesign/core/dist/**\/*.js` 里 277 个文件命中 `import * as stylex from '@stylexjs/stylex'`**（例：`AlertDialog.js:24`／`AppShell.js:24`／`TextInput`／`Item`）⇒ ⇒ 删了 astryx 直接跑不起来 ⇒ ⇒ **必须留**（且本仓 `src` 里对它**零直接 import**，它纯靠 peer 关系生效 ⇒ ⇒ 留它不构成「引入第二套 UI 框架」） |

---

## ③ 这一刀真正的收获（为什么当年做不到）

**2026-12-15 那一刀「不采用 astryx 作浮层主力」的理由只有一条**：
astryx 的浮层阴影走**它自己的** `--shadow-low/med/high` ⇒ ⇒ 第二套真相源。
实读依据：`@astryxdesign/core/dist/astryx.css`（8 处 `box-shadow: var(--shadow-*)`）
＋ `@astryxdesign/theme-neutral/dist/theme.css:289-291`（那三个 token 的值＝neutral 主题写死的 oklch 阴影）。

**今天把这一条消掉的改动只有一处**（`shadow-desktop/src/styles/astryxTheme.ts`）：

```ts
'--shadow-low':  'var(--shadow-elevation-sm)',
'--shadow-med':  'var(--shadow-elevation-md)',
'--shadow-high': 'var(--shadow-elevation-lg)',
```

⇒ ⇒ astryx 那套命名空间从「**来源**」降级为「**引用**」
⇒ ⇒ 浮层阴影**由 design-tokens.json 算出来**（明暗自动跟随：elevation 在 `tokens.css` 里是 `:root` 与 `.dark` 两份）
⇒ ⇒ **单一真相源恢复** ⇒ ⇒ astryx 的菜单原语可以用上了。

**教训**：否决一个方案时，要分清那条理由是**结构性的**还是**可改的**——
可改的理由当场就该改掉，而不是留下一个「当时是对的」结论。

### ❶ 适配层：Radix 形状怎么接到 astryx 上

astryx 的菜单**不是** Radix 那种「Root／Trigger／Content／Item 各拆一件」：
astryx 是 `<DropdownMenu renderTrigger={…}>{若干行}</DropdownMenu>`（触发器是**参数**、行是**子元素**），
Radix 是 `<DropdownMenu><DropdownMenuTrigger/><DropdownMenuContent>…</DropdownMenuContent></DropdownMenu>`（触发器与内容都是**子元素**）。

⇒ `shadow-desktop/src/components/ui/menu-adapter.tsx` 用**子元素扫描**接住：
Root 从自己的 children 里找出「类型正好是 Trigger／Content」的那两个元素 ⇒ 取 props
⇒ 内容交给 astryx 的 children、触发器交给 astryx 的 `renderTrigger`。

- **为什么不能用 context 登记触发器**：astryx 在**它自己的 render 里**调 `renderTrigger(props)`
  ⇒ ⇒ 那时触发器子组件**还没渲染过** ⇒ ⇒ context 登记在首帧拿不到触发器
  ⇒ ⇒ 扫描拿到的是 React **元素描述符**（不是 DOM）⇒ ⇒ 没有时序问题。
- **这一层有约束**：Trigger 与 Content 必须是 Root 的**直接子元素**（本仓两个调用点都是）
  ⇒ ⇒ 哪天被包进别的组件里 ⇒ ⇒ 扫描落空 ⇒ ⇒ 菜单没有触发器 ⇒ ⇒ 静默坏掉
  ⇒ ⇒ 由 `tests/components/astryxMenuDelegation.test.tsx` 盯着。

### ❷ 两处**如实记**的语义差异

1. **受控开合**：astryx 的 `ContextMenu` 公开 API 里**没有** `isOpen` ⇒ ⇒ 它是**非受控**的
   ⇒ ⇒ 仓里那句 `open={debugMenu?.index === messageIndex}` **不再驱动开合**，只当只读镜像
   ⇒ ⇒ 行为不变的**唯一**理由：那个值**恰好由同一个右键事件推导**（右键 ⇒ astryx 开菜单 ＋ 我们的处理器记下是哪一条）⇒ ⇒ 两者同源、不会分叉。
2. **触发器多一层壳**：astryx 的 `ContextMenu` 给触发区套一层 `div`
   ⇒ ⇒ 而那层壳是**消息气泡**（在 `flex flex-col` 的消息列里，`self-end` 决定用户消息靠右）
   ⇒ ⇒ 多一层壳**会改布局** ⇒ ⇒ 用 `display: contents` 让壳**不产生盒子**（气泡仍是那个 flex item）
   ⇒ ⇒ 而 astryx 的锚点计算读的是**锚点的 offsetParent**（实读 `dist/ContextMenu/ContextMenu.js` 的 `getAnchorBaseRect()`）
   ⇒ ⇒ 壳不定位 ⇒ ⇒ 锚点落到**最近的有定位祖先**（消息列容器）⇒ ⇒ 偏移量与基矩形**同一个盒子** ⇒ ⇒ 菜单位置仍落在指针处。

### ❸ 对抗式复现的**第一次**没还原成功（如实记）

用 PowerShell 的 `ReadAllText`／`WriteAllText` 做「备份→换装→逐字节还原」时，**还原那一步没生效**
（第一次跑完，文件仍是掏空态、闸持续红 ⇒ ⇒ **差点把「红」当成「复现成功」**）
⇒ ⇒ 改成 **Copy-Item 字节备份 ＋ 字节回拷 ＋ sha256 比对**才稳
⇒ ⇒ 纪律：**还原必须用「字节复制」并比对哈希**，别用「读文本→写文本」（编码／换行的往返不可信）。

---

## ④ 测试与闸读数

### ❶ 闸（`scripts/check-desktop-overlay-surface.mjs`）

> 下面三行读数在**最终提交态**（HEAD `93d9efdd`）**重跑过一次**，与改动后第一次跑的读数**逐字相同**。

| 项 | 读数 |
|---|---|
| 普通跑 | **EXIT=0** ｜ 7 族判据全过 ｜ 扫描面 **435 个文件**（431 ts/tsx ＋ CSS）｜ 变异用例 **15/15** 被抓住 |
| 内建阴影刻度 | DEFAULT／2xl／2xs／lg／md／sm／xl／xs（来源＝**实装的** `shadow-desktop/node_modules/tailwindcss/theme.css`） |
| `--self-test` | **EXIT=0（16/16）** |
| **对抗式复现 R6** | 掏空 `ruleASTRYXOverlayBase`（函数体第一行换成恒真的 `return [];`）⇒ ⇒ **普通跑 EXIT=1** ＋ `rule-disabled` **2 条**（变异用例降到 13/15） |
| **对抗式复现 R7** | 掏空 `ruleASTRYXShadowAlias`（同法）⇒ ⇒ **普通跑 EXIT=1** ＋ `rule-disabled` **1 条**（12/15） |
| 还原 | 两次都**逐字节还原**（Copy-Item ＋ sha256 **相同**）⇒ ⇒ 还原后普通跑 **EXIT=0** |

**复现命令**（在仓根）：

```powershell
# 1) 备份（字节级）＋ 掏空 R6
Copy-Item scripts/lib/desktop-overlay-surface.mjs $env:TEMP\gate.bak -Force
#   把 ruleASTRYXOverlayBase 的函数体第一行换成：  return [];
# 2) 普通跑 ⇒ 期望 EXIT=1（kind=rule-disabled）
node scripts/check-desktop-overlay-surface.mjs ; echo $LASTEXITCODE
# 3) 逐字节还原 ＋ 比对 ＋ 再跑 ⇒ 期望 EXIT=0
Copy-Item $env:TEMP\gate.bak scripts/lib/desktop-overlay-surface.mjs -Force
(Get-FileHash scripts/lib/desktop-overlay-surface.mjs -Algorithm SHA256).Hash
node scripts/check-desktop-overlay-surface.mjs ; echo $LASTEXITCODE
```

### ❷ 编译级

`npx tsc -b`（在 `shadow-desktop/`）⇒ ⇒ **EXIT=0**（**最终提交态 `93d9efdd` 上复跑过一次，仍是 EXIT=0**；跑完生成的 `tsconfig.tsbuildinfo` ＋ `node_modules/.cache/` 已再次清掉）。

### ❸ 测试级（vitest）

| 项 | 读数 |
|---|---|
| 基线（同一台机器、同一台架，本刀改动前） | **3 文件 16 红**：`tests/generatedEol.test.ts` 1 ＋ `src/__tests__/lanDiscoveryRemoved.test.ts` 1 ＋ `tests/e2e/settings-persistence.test.tsx` 14 |
| 本刀改后 | **3 文件 16 红** ⇒ **同一批**（`generatedEol` 1 ＋ `lanDiscoveryRemoved` 1 ＋ `settings-persistence` 14）⇒ ⇒ **零新增红** |
| 文件／用例总数 | 267 文件（基线 265 ＋ 本刀新增 2）｜ 2212 用例（基线 2202 ＋ 10）｜ 2165 通过 |
| 本刀新增判据测试 | `tests/components/astryxMenuDelegation.test.tsx` **7/7**（委托 ＋ 参数映射）＋ `tests/components/astryxMenuBehavior.test.tsx` **3/3**（**真 astryx**：触发器在、点得开、行点得动、受控 open 也开、右键开菜单） |
| 改过的既有判据 | `tests/components/Loading.test.tsx`：断言从「转圈有 `animate-spin` 类」改成「**转圈那枚**在」（`role=progressbar`）——转圈换成 astryx Spinner 后动画由 astryx 自己的 keyframes 驱动 ⇒ ⇒ 6/6 绿 |
| **最终提交态复跑**（HEAD `93d9efdd`，2026-12-16 00:54） | `Test Files 3 failed \| 256 passed \| 8 skipped (267)`｜`Tests 16 failed \| 2165 passed \| 31 skipped (2212)`｜`Errors 19 errors`｜Duration **123.22s** ⇒ ⇒ 与上表**同数**（3 文件 16 红／267 文件／2212 用例／2165 通过）⇒ ⇒ 仍是**基线那一批**，零新增红 |
| **最终态的失败文件逐条点名**（复跑抓到的 `FAIL` 行） | ① `tests/generatedEol.test.ts` 1 条（`node scripts/gen_nav.mjs --check` 退出非 0 ⇒ ⇒ **导航生成物过期**）｜② `src/__tests__/lanDiscoveryRemoved.test.ts` 1 条（**局域网发现负向锚点**）｜③ `tests/e2e/settings-persistence.test.tsx` **14 条**（`SettingsPage` 渲染崩 ⇒ ⇒ `LanSharedCard.tsx:497` 读 `entries.length` 时 `entries` 是 `undefined` ⇒ ⇒ 组件崩在**设置页 stub** 上）｜⇒ ⇒ **这三条与基线逐条同名**，本刀**没有**新增任何一条失败 |

### ❹ 产物与清理

- **未整包 build 桌面安装包**（磁盘紧张，本刀明确不做）⇒ ⇒ **仓里没有整包安装包产物**。
- 本刀产生的构建产物已清：`shadow-desktop/tsconfig.tsbuildinfo`（14,584 B）＋ `shadow-desktop/node_modules/.cache/tsbuild-node/`（均由本刀的 `tsc -b` 生成，已删）｜复测后再次探测：`tsconfig.tsbuildinfo` / `dist` / `build` / `src-tauri/target` **全部不存在** ⇒ ⇒ 仓里**没有**整包安装包产物，也没有本刀留下的编译缓存。
- **工作树只含本刀预期的改动**（`git status --short`：**空**；本刀改动已全部落在提交 `93d9efdd` 里：**16 个改 ＋ 5 个新 ＝ 21 个文件**，与 `git diff --name-only master 93d9efdd` 的计数 **21** 逐个吻合）。

### ❺ 权威边界

本条**未合 master、未推远端** ⇒ ⇒ 全部读数是**主机级** ⇒ ⇒ **不许说「CI 上它绿」**（CI 侧未实跑）。
⚠️ **补一条合线口径**：master 在本刀期间前进了一笔（`72060993`＝并入移动端正式签名那一刀）⇒ ⇒ 但 `git diff --stat d2304014 master` 是**空 diff**（内容逐字相同）⇒ ⇒ 「基线＝master＝`d2304014`」这句在**内容口径**上仍然成立 ⇒ ⇒ 合线零冲突的前提未变。

### ❻ 台账级（码位那两把尺子）

| 闸 | 读数（最终态复跑，2026-12-16） |
|---|---|
| `scripts/check-ledger-codepoints.mjs`（撞号闸） | **EXIT=0** —— 工作树面／索引面／提交树面各「**零违规（1131 条条目**：码位两两不同 ＋ 注解与真实码位一致）」｜既存债（基线集撞号 48 条 ＋ ambiguous-reference 234 处）**由基线豁免挡着**，非本刀引入 |
| `scripts/check-ledger-codepoint-take.mjs`（取号判定闸） | **EXIT=1（阻断 133 条新增取号违例）** ⇒ ⇒ **不是本刀引入**：**主检出（master、无本刀任何改动）跑同一闸也是 133 条**（同数同性质 ⇒ 存量债，落在移动端台账的历史提交 `a2e6d8a6`／`c46aa569` 等）｜**本条（`U+3BF0`／`86bb92e7`／`2026-12-16`）在整份违例输出里命中 0 次**（三个 pattern 各 0） |

⚠️ **判据口径**：这两道闸的红**不是本刀的**，是**别的决定**（移动端历史条目的取号债）⇒ ⇒ 本刀**不销账**，只保证「**本刀没有把它变成新红**」。
⚠️ **顺带记一笔教训**：本刀第一次用 PowerShell 的 `Select-String -Path 'src\**\*.ts'` 做活引用检索，**返回了「命中 0」—— 连「保留那三个包」都搜不到** ⇒ ⇒ 那是**通配符没匹配到文件**的**假零**（尺子自己会漏）⇒ ⇒ 改用 **ripgrep（`tools.grep`）** 重跑才拿到真读数（活引用 4 处 ＋ 注释提及 5 处）⇒ ⇒ **纪律：判「零命中」之前，先证明尺子能命中（拿一条已知存在的做正控）**。

---

## ⑤ 受影响的三协议面的接口影响清单

那一刀（并行任务）负责九个文件：`src/lib/agui`／`src/lib/openui`／`src/lib/a2uiProtocol.ts`／
`src/components/chat/{A2uiSurface,A2uiToolSurface,OpenUiSurface,toolPartTypes}.tsx`／`src/pages/ConversationPage.tsx`。
**本刀一个字节都没碰它们。** 逐个查过它们对本刀动过的原语的依赖，结果如下：

| 文件 | 用到的本刀相关原语 | 接口影响 | 建议 |
|---|---|---|---|
| `src/pages/ConversationPage.tsx` | `DropdownMenu`／`DropdownMenuTrigger`／`DropdownMenuContent`／`DropdownMenuItem`／`ContextMenu`／`ContextMenuTrigger`／`ContextMenuContent`／`ContextMenuItem` | **源码接口零影响**（公开 API 与调用点**一行未改**）；**行为面两处**：① `ContextMenu` 的 `open` 现在是**只读镜像**（astryx 非受控）——本仓那个值与右键事件同源 ⇒ ⇒ 行为不变；② 菜单浮层的**阴影观感会变**（astryx 原值＝neutral 的 oklch 阴影；现在＝我们的 `--shadow-elevation-md/lg`）⇒ ⇒ 更轻更柔 | 若他们有像素级期望，注意第二点；**不需要改代码** |
| `src/components/chat/ClientToolForm.tsx` | `Label`（＋ Button／Card／Input／Textarea） | **公开 API 零影响**（`htmlFor`／`className`／children 都一样）；唯一差异：`Label` 的 ref 元素类型从 `HTMLElement` **收窄**为 `HTMLLabelElement`（该文件未传 ref ⇒ ⇒ 实际影响为零） | **不需要改代码** |
| `src/components/chat/AgentClarificationDialog.tsx`／`BindModelDialog.tsx` | `ui/dialog` ＋ `ui/questionnaire` | **零影响**（本刀**未动**这两个文件：`Dialog` 保留 Radix，`Questionnaire` 保留 `@shadcn/react`） | **不需要改代码** |
| `src/components/chat/{A2uiSurface,A2uiToolSurface,OpenUiSurface,toolPartTypes}.tsx` | **无**（grep `components/ui` 零命中） | **零影响** | 无 |
| `src/lib/agui/**`／`src/lib/openui/**`／`src/lib/a2uiProtocol.ts` | **无**（协议层，零 ui import） | **零影响** | 无 |

⚠️ 一条**需要他们知道**的口径变化（不是代码影响）：**astryx 浮层的阴影今后由 `--shadow-elevation-*` 经别名算出来**
⇒ ⇒ 任何依赖 astryx 组件默认阴影观感的地方（对话卡片、toast、浮层）**观感会变**（更轻更柔）——
这是本刀的**有意**效果（单一真相源），但值得他们知道。

---

## ⑥ 仍然欠着的（交接给下一刀）

| 级别 | 欠账 | 前置条件 |
|---|---|---|
| P1 | `Dialog`／`AlertDialog` → astryx | 给 vitest 台架装 **`<dialog>` polyfill**（jsdom 31 的 `HTMLDialogElementImpl` 是空实现）⇒ ⇒ 之后还能删掉闸里 `StorageMigrationDialog` 的例外 |
| P1 | `Select` → astryx `Selector` | 4 个调用点改数据驱动 ＋ 补 label 语义 |
| P2 | `Input`／`Textarea` → astryx `TextInput`／`TextArea` | 40+ 调用点的 DOM 与 a11y 语义改造 |
| P2 | 原生 `<select>` 的弹出层（18 处 / 9 个文件）仍是系统绘制 | 先换掉原生选择器（产品决策） |
| P2 | 真机级**全欠** | 本刀未装包、未起 vite dev server ⇒ ⇒ 「菜单在真机上落在指针处、浮层滚动条仍是令牌色」**未证** |
| P3 | 问卷那一族留在 `@shadcn/react` | astryx 无等价物 ⇒ ⇒ 要清掉得重造一个 a11y 关键组件 |

---

## ⑦ 交付物清单（改动文件）

**改（16）**
`shadow-desktop/src/styles/astryxTheme.ts`（三条阴影别名）｜
`shadow-desktop/src/components/ui/{dropdown-menu,context-menu,label,button,progress,loading}.tsx`｜
`shadow-desktop/package.json` ＋ `shadow-desktop/pnpm-lock.yaml`｜
`scripts/check-desktop-overlay-surface.mjs` ＋ `scripts/lib/desktop-overlay-surface.mjs` ＋ `scripts/lib/desktop-overlay-surface-registry.mjs`｜
`shadow-desktop/tests/components/Loading.test.tsx`｜
`docs/superpowers/architecture/2026-12-15-desktop-overlay-shadow-scrollbar.md`（口径同步）＋ `docs/superpowers/architecture/INDEX.md`｜
`AGENTS.md`（台账条目 U+3BF0）

**新（5）**
`shadow-desktop/src/components/ui/menu-adapter.tsx`｜`shadow-desktop/src/components/ui/slot.tsx`｜
`shadow-desktop/tests/components/astryxMenuDelegation.test.tsx`｜`shadow-desktop/tests/components/astryxMenuBehavior.test.tsx`｜
`docs/superpowers/architecture/2026-12-16-astryx-component-unification.md`
