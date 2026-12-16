<!-- markdownlint-disable MD041 -->
# 桌面端组件库统一到 astryx —— 逐原语处置 ＋ 依赖清理 ＋ 闸

> 2026-12-16 ｜ 工作树 `.worktrees/feat-auto-20261216-97eb63fd` ｜ 分支 `feat/auto-20261216-97eb63fd`
> 基线＝master＝**d2304014**（2026-12-15 那一刀已合入 master ＋ 随 Windows 包装机）
> 未合 master、未推远端（合线由 Bunny 核对通过后执行）
> 用户原话：「astryx组件库应该作为桌面端默认的组件库及时清理其他组件库 对话内容支持 openui等三种」
> （三协议那一半**不在本刀**——它只动 `src/lib/agui`／`src/lib/openui`／`src/lib/a2uiProtocol.ts`／
> `src/components/chat/{A2uiSurface,A2uiToolSurface,OpenUiSurface,toolPartTypes}.tsx`／`src/pages/ConversationPage.tsx`；
> 本刀**一个字节都没碰**那九个文件）

## ① 结论（一句话）

**2026-12-15 那一刀把两个菜单做成 Radix 底座，理由是「astryx 的阴影走它自己的
`--shadow-low/med/high` ⇒ 第二套真相源」——这个理由在今天已经不成立**：
把 astryx 那三个 token **改写成我们 elevation 令牌的别名**之后，
astryx 浮层的阴影**由我们的令牌算出来** ⇒ ⇒ 真相源回到唯一一处
⇒ ⇒ 菜单底座得以回到 astryx ⇒ ⇒ 而 `@radix-ui/react-{dropdown-menu,context-menu,label,separator,slot}`
与 `@shadcn/helpers` 这**六个包**随之清掉（活引用检索读数 0）。

三句话版本：

1. **阴影**：astryx 的 `--shadow-low/med/high` 现在是 `var(--shadow-elevation-sm/md/lg)` 的**别名**
   （`src/styles/astryxTheme.ts`）⇒ ⇒ astryx 浮层的阴影**不再**是第二套真相源。
2. **浮层**：新建会话菜单与调试 JSON 右键菜单的底座从 Radix 换成 **astryx**
   （`DropdownMenu`／`ContextMenu`），**调用点零改动**（Radix 形状由适配层接住）。
3. **依赖**：radix 八个包里**清掉五个**，shadcn 两个包里**清掉一个**；
   **留下的三个**（dialog／alert-dialog／select）＋ **@shadcn/react** ＋ **@stylexjs/stylex**
   各自写明保留理由（见 §④）。

## ② 为什么「astryx 是默认组件库」这件事以前做不到

2026-12-15 的实读结论（`docs/superpowers/architecture/2026-12-15-desktop-overlay-shadow-scrollbar.md` §②）：
astryx 的浮层阴影落在**它自己的命名空间**里。实读依据：

| 事实 | 实读位置 |
|---|---|
| astryx 组件消费 `var(--shadow-low/med/high)` | `@astryxdesign/core/dist/astryx.css`（8 处 `box-shadow: var(--shadow-*)`） |
| 那三个 token 的**值**是 neutral 主题写死的 oklch 阴影 | `@astryxdesign/theme-neutral/dist/theme.css:289-291` |
| 我们的 elevation 令牌（design-tokens.json 生成）是**另一套** | `shadow-desktop/src/styles/tokens.css:54-56`（亮）／`:93-95`（暗） |

⇒ ⇒ 两个命名空间 ⇒ ⇒ **两套真相源** ⇒ ⇒ 当时那条「不采用 astryx」的判定是**对的**。

**今天的关键改动只有一处**（`src/styles/astryxTheme.ts`）：

```ts
tokens: {
  '--shadow-low': 'var(--shadow-elevation-sm)',
  '--shadow-med': 'var(--shadow-elevation-md)',
  '--shadow-high': 'var(--shadow-elevation-lg)',
}
```

⇒ ⇒ astryx 那三个 token 从「**来源**」降级为「**引用**」
⇒ ⇒ 浮层阴影由 design-tokens.json 算出来（明暗两套自动跟随，因为
`--shadow-elevation-*` 在 tokens.css 里是 `:root` 与 `.dark` 两份）
⇒ ⇒ **单一真相源**恢复 ⇒ ⇒ astryx 的菜单原语可以用了。

## ③ 逐原语处置表

「astryx 有没有等价物」一栏的依据＝**实读 `@astryxdesign/core@0.7.17` 的 exports**
（`package.json` 的 `exports` 表 ＋ 各组件的 `dist/*.d.ts`），**不是印象**。

| 原语 | 原来用哪个库 | 现在用哪个库 | astryx 有没有等价物（实测依据） | 处置 |
|---|---|---|---|---|
| `Button` | **astryx** ＋ `@radix-ui/react-slot`（asChild 那 7 处） | astryx ＋ **本仓 `ui/slot.tsx`** | 有：`@astryxdesign/core/Button`（`variant`/`size`/`label`/`isDisabled`） | 底座不变；**Slot 换成本仓实现** ⇒ ⇒ 删掉 `@radix-ui/react-slot` |
| `Badge` | **astryx** | astryx | 有：`@astryxdesign/core/Badge`（neutral/info/success/warning/error/purple） | 不变 |
| `Card` | **astryx** | astryx | 有：`@astryxdesign/core/Card` | 不变 |
| `Separator` | **astryx Divider** | astryx | 有：`@astryxdesign/core/Divider` | 不变 |
| `EmptyState` | **astryx** | astryx | 有：`@astryxdesign/core/EmptyState` | 不变 |
| `StatusBadge`／`PriorityBadge` | 骑在 astryx `Badge` 上 | astryx | 有（同 Badge） | 不变 |
| `DropdownMenu` | `@radix-ui/react-dropdown-menu` | **astryx `DropdownMenu`** | 有：`@astryxdesign/core/DropdownMenu`（Item／CheckboxItem／RadioGroup／RadioItem／Group／Divider／SubMenu ＋ `renderTrigger`） | **换底座**（Radix 形状由适配层接住，调用点零改动） |
| `ContextMenu` | `@radix-ui/react-context-menu` | **astryx `ContextMenu`** | 有：`@astryxdesign/core/ContextMenu`（`menuContent` ＋ 指针处开 ＋ 贴边翻转 ＋ 键盘导航） | **换底座** |
| `Label` | `@radix-ui/react-label` | **原生 `<label>`** | **没有**独立 Label 原语（astryx 把标签做进 `Field`／`TextInput`） | **删包**：原生 label 就是正解；astryx 的 `Field` 那套会改 DOM 结构 |
| `Progress` | 纯 HTML ＋ Tailwind（无库） | **astryx `ProgressBar`** | 有：`@astryxdesign/core/ProgressBar` | **换底座**（⚠️ role=progressbar 从根 div 移到内层轨道） |
| `Loading` | 纯 HTML ＋ lucide `Loader2` | **astryx `Spinner`** ＋ 本仓排版 | 有：`@astryxdesign/core/Spinner` | **换转圈那一枚**（文字仍横排 ⇒ astryx 的 label 是「转圈下面」那一版） |
| `Dialog` | `@radix-ui/react-dialog` | **不变** | 有：`@astryxdesign/core/Dialog` | **保留 Radix**（理由见 §④） |
| `AlertDialog` | `@radix-ui/react-alert-dialog` | **不变** | 有：`@astryxdesign/core/AlertDialog` | **保留 Radix**（同 §④） |
| `Select` | `@radix-ui/react-select` | **不变** | 有：`@astryxdesign/core/Selector` | **保留 Radix**（同 §④） |
| `Input`／`Textarea` | 纯 HTML（无库） | 不变 | 有（`TextInput`／`TextArea`），但那是**带必填 label 的 field 型**原语 | 不变（无库 ⇒ 不属「清理其他组件库」；迁移要改 40+ 调用点的 DOM 与 a11y 语义） |
| `Alert` | 纯 HTML ＋ Tailwind（无库） | 不变 | 有近似物（`Banner`），但形态不同（横幅 ＋ 折叠区） | 不变（调用点 2 处，见 `CapabilityDefaultsCard`／`LobeModelMatrixCard`） |
| `Tabs` | 本仓自写（无库） | 不变 | 有：`@astryxdesign/core/TabList` ＋ `Tab` | 不变（本仓自写的 Tabs 把「面板可见性」与选中值耦合；astryx 的 TabList 用 `panelId` ＋ 外置面板） |
| `Modal` | 自写 ＋ `ui/dialog` | 不变 | （随 Dialog） | 不变 |
| `Questionnaire` | `@shadcn/react/questionnaire` | **不变** | **没有**（astryx 导出表里无问卷） | **保留 @shadcn/react**（§④） |
| `IconPlaceholder` | 本仓自写（无库） | 不变 | 有：`@astryxdesign/core/Icon` | 不变（它是 shadcn registry 的占位件，只被问卷用） |

## ④ 依赖逐包结论（package.json）

### ❶ 已删（附活引用检索读数）

活引用检索＝`grep -rn '@radix-ui/\|@shadcn/' shadow-desktop/src`（**注释不算引用**）。

| 包 | 删除前活引用 | 删除后活引用 | 结论 |
|---|---|---|---|
| `@radix-ui/react-dropdown-menu@2.2.4` | `ui/dropdown-menu.tsx:2`（1 处） | **0** | 底座换 astryx ⇒ ⇒ 删 |
| `@radix-ui/react-context-menu@2.4.4` | `ui/context-menu.tsx:2`（1 处） | **0** | 底座换 astryx ⇒ ⇒ 删 |
| `@radix-ui/react-label@2.1.17` | `ui/label.tsx:4`（1 处） | **0** | 换原生 label ⇒ ⇒ 删 |
| `@radix-ui/react-separator@1.2.0` | **0**（早就是死件：`ui/separator.tsx` 早已改用 astryx Divider） | **0** | 删（零引用） |
| `@radix-ui/react-slot@1.5.0` | `ui/button.tsx:2`（1 处） | **0** | 换本仓 `ui/slot.tsx` ⇒ ⇒ 删 |
| `@shadcn/helpers@0.2.0` | **0**（只剩两处**注释**提到它：`AgentClarificationDialog.tsx:28`／`ClientToolForm.tsx:61`） | **0** | 删（零引用） |

锁文件同步：`shadow-desktop/pnpm-lock.yaml` 随 `pnpm install` 重解，
`pnpm install` 的输出逐条列出这六个包的移除。

### ❷ 保留（附具体理由）

| 包 | 保留理由（逐条） |
|---|---|
| `@radix-ui/react-dialog@1.1.17` | astryx 的等价物 `@astryxdesign/core/Dialog` **走原生 `<dialog>` 元素**：实读 `dist/Dialog/Dialog.js:526` 是 `dialog.showModal()` ⇒ ⇒ 而本仓测试台架 **jsdom 31 的 `HTMLDialogElementImpl` 是空实现**（`jsdom/lib/jsdom/living/nodes/HTMLDialogElement-impl.js` 里 `class HTMLDialogElementImpl extends HTMLElementImpl {}` ⇒ **无** `showModal/show/close`）⇒ ⇒ 迁过去＝这一族对话框在本仓**测不到** ⇒ ⇒ **前置条件**：先给 vitest 装 `<dialog>` polyfill（另一刀）⇒ ⇒ 迁完还能顺手**删掉**闸里 `StorageMigrationDialog` 那条「Radix Dialog 会强制关」的例外（astryx Dialog 的 `purpose` prop 能表达「不许关」） |
| `@radix-ui/react-alert-dialog@1.1.17` | 同上（astryx `AlertDialog` 内部也走 `Dialog` ⇒ ⇒ 也依赖原生 `<dialog>`） |
| `@radix-ui/react-select@2.3.1` | astryx 的等价物 `Selector` 是**带必填 label 的 field 型**原语（`label: string` 必填、`options` 数据驱动、选项文案只吃 `string`）⇒ ⇒ 与本仓「**无标签**下拉 ＋ compound 子元素 ＋ 选项文案是任意 ReactNode」不是同一个契约（调用点 4 个文件：`MemoryPage`／`LogsPage`／`SettingsPage`／`LanSharedCard`）⇒ ⇒ 迁移要改 DOM 与 a11y 语义 ⇒ ⇒ **前置条件**：先把调用点改成数据驱动 ＋ 补 label 语义 |
| `@shadcn/react@0.3.1` | astryx **没有问卷原语**（exports 表里只有 111 个组件目录，**无** Questionnaire）⇒ ⇒ 而 `@shadcn/react/questionnaire` 是 **20,869 B** 的真实实现（root/item/choices/choice/input/error/progress/actions/previous/skip/next/submit 十六件套 ＋ 选择语义）⇒ ⇒ 它服务的正是 **A2UI 的 `askQuestions` 面**（`ui/questionnaire.tsx` → `AgentClarificationDialog`／`BindModelDialog`）⇒ ⇒ 重写＝**重造一个 a11y 关键组件且无收益** ⇒ ⇒ 保留（**唯一**的「另一个组件库」） |
| `@stylexjs/stylex@0.19.2` | **它不是竞品库，是 astryx 的 peer 依赖**：`@astryxdesign/core@0.7.17` 的 `peerDependencies` 写着 `@stylexjs/stylex: ^0.19.0` ⇒ ⇒ astryx 的编译产物运行时 import 它（`dist/TextInput/TextInput.js` 等）⇒ ⇒ 删了 astryx 直接跑不起来 ⇒ ⇒ **必须留** |

## ⑤ 菜单浮层：Radix 形状怎么接到 astryx 上

astryx 的菜单**不是** Radix 那种「Root/Trigger/Content/Item 各拆一件」的形状：

- astryx：`<DropdownMenu button={…}｜renderTrigger={…}>{若干行}</DropdownMenu>` —— 触发器是**参数**，行是**子元素**；
- Radix：`<DropdownMenu><DropdownMenuTrigger/><DropdownMenuContent>…</DropdownMenuContent></DropdownMenu>` —— 触发器与内容都是**子元素**。

仓里两个调用点（`src/pages/ConversationPage.tsx`）用的是 **Radix 形状**
⇒ ⇒ 适配层（`src/components/ui/menu-adapter.tsx`）用**子元素扫描**接住：
Root 从自己的 children 里找出「类型正好是 Trigger／Content」的那两个元素
⇒ ⇒ 取出 props ⇒ ⇒ 内容交给 astryx 的 children、触发器交给 astryx 的 `renderTrigger`。

⚠️ **为什么不用 context 登记触发器**：astryx 在**它自己的 render 里**调用 `renderTrigger(props)`
⇒ ⇒ 那时触发器子组件**还没渲染过** ⇒ ⇒ context 登记在首帧拿不到触发器
⇒ ⇒ 子元素扫描是唯一能**同步**拿到触发器的办法（拿到的是 React **元素描述符**，不是 DOM ⇒ ⇒ 没有时序问题）。

⚠️ **这一层有约束**：Trigger 与 Content 必须是 Root 的**直接子元素**（本仓两个调用点都是）
⇒ ⇒ 哪天有人把它们包进别的组件里 ⇒ ⇒ 扫描落空 ⇒ ⇒ 菜单没有触发器 ⇒ ⇒ 静默坏掉
⇒ ⇒ 由 `tests/components/astryxMenuDelegation.test.tsx` 盯着。

### ❸ 两处**如实记**的语义差异

1. **受控开合**：astryx 的 `ContextMenu` 公开 API 里**没有** `isOpen` ⇒ ⇒ 它是**非受控**的
   ⇒ ⇒ 本仓唯一调用点那句 `open={debugMenu?.index === messageIndex}` **不再驱动开合**，只当只读镜像
   ⇒ ⇒ 行为不变的理由：那个值**恰好由同一个右键事件推导**（右键 ⇒ astryx 开菜单 ＋ 我们的处理器记下是哪一条）⇒ ⇒ 两者同源，不会分叉。
2. **触发器多一层壳**：astryx 的 `ContextMenu` 给触发区套一层 `div`
   ⇒ ⇒ 而那层壳是**消息气泡**（在 `flex flex-col` 的消息列里，`self-end` 决定用户消息靠右）
   ⇒ ⇒ 多一层壳会**改变布局** ⇒ ⇒ 这里用 `display: contents` 让壳**不产生盒子**
   ⇒ ⇒ 气泡**仍是**那个 flex item ⇒ ⇒ 布局逐字不变
   ⇒ ⇒ 而 astryx 的锚点计算读的是**锚点的 offsetParent**（`getAnchorBaseRect()`）
   ⇒ ⇒ `display: contents` 让壳不定位 ⇒ ⇒ 锚点的 offsetParent 落到**最近的有定位祖先**（消息列容器）
   ⇒ ⇒ 偏移量与基矩形**同一个盒子** ⇒ ⇒ 菜单位置仍然落在指针处。

## ⑥ 防复发闸：从 5 族到 7 族

`scripts/check-desktop-overlay-surface.mjs` 新增两族（**都带变异用例并入普通跑**）：

- **R6 菜单底座＝astryx** —— 行为锚点＝**import 那几行**（不是类名、不是 DOM 形状）：
  `ui/dropdown-menu.tsx` 必须 import `@astryxdesign/core/DropdownMenu`、
  `ui/context-menu.tsx` 必须 import `@astryxdesign/core/ContextMenu`；
  且全仓 src 面**不许**再出现 `@radix-ui/react-dropdown-menu`／`@radix-ui/react-context-menu`。
  ⚠️ 判类名是**脆判据**（astryx 编译成 StyleX 原子类，上游改编译产物就红，而红因跟「底座换了没」无关）⇒ ⇒ 钉 import。
- **R7 astryx 阴影别名** —— `src/styles/astryxTheme.ts` 里那三个 token 必须指向我们的 elevation 令牌
  ⇒ ⇒ 菜单迁到 astryx 之后，浮层的阴影**仍然**由我们的令牌算出来 ⇒ ⇒ 真相源没有因为换库而劈成两半。

⚠️ **掏空判据 ⇒ 普通跑 EXIT=1**：两族的负控都并入普通跑
⇒ ⇒ 判据被掏空（语法合法、恒真）⇒ ⇒ 那条变异样本不会被判红
⇒ ⇒ 闸报 `kind=rule-disabled` ⇒ ⇒ **EXIT=1** ⇒ ⇒ **失败不再长得像成功**。

## ⑦ 读数（主机级；未合 master、未推远端）

- 闸普通跑：**EXIT=0**（7 族全过、扫描面 435 个文件、变异用例 **15/15** 被抓住）；
  `--self-test`：**EXIT=0（16/16）**。
- 对抗式复现（掏空 R6 ⇒ 普通跑 **EXIT=1**、`rule-disabled` 2 条；掏空 R7 ⇒ **EXIT=1**、`rule-disabled` 1 条；
  两次都**逐字节还原**（sha256 相同）⇒ ⇒ 还原后普通跑 **EXIT=0**）。
- `tsc -b`：**EXIT=0**。
- vitest：见交付报告（基线 3 文件 16 红；本刀改后**同一批**，零新增红）。
- ⚠️ **未跑**：整包桌面安装包（磁盘紧张，本刀明确不做）⇒ ⇒ 无安装包产物留在仓里。

## ⑧ 仍然欠着的

- **P1** `<dialog>` polyfill（vitest 台架）⇒ ⇒ 之后才能把 `Dialog`／`AlertDialog` 迁到 astryx ⇒ ⇒ 并删掉闸里 `StorageMigrationDialog` 的例外。
- **P1** `Select` → astryx `Selector`：先把 4 个调用点改成数据驱动 ＋ 补 label 语义。
- **P2** `Input`／`Textarea` → astryx `TextInput`／`TextArea`：40+ 调用点的 DOM 与 a11y 语义改造。
- **P2** 原生 `<select>` 的弹出层（18 处 / 9 个文件）仍是系统绘制。
- **P3** 真机级：这一刀**没有**真机读数（未装包、未启 vite dev server）⇒ ⇒ 「菜单在真机上落在指针处、滚动条仍是令牌色」这一格**未证**。
