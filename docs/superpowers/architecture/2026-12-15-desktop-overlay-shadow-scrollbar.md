# 桌面端菜单浮层的阴影与滚动条 —— 一次做对的结构性改动

> 2026-12-15 ｜ 工作树 .worktrees/feat-desktop-menu-overlay-20261215 ｜ 分支 feat/desktop-menu-overlay-20261215
> 基线＝master＝**1e1439c7**（已 rebase，零冲突）｜ 未合 master、未推远端
> ⚠️ 2026-12-15 独立复核后的补正（闸的 2xl 失守 ＋ 两张废图）见 **⑩** 与 **§⑦.4**。
> 用户原话：「桌面端这个菜单的阴影和滚动条问题一直没解决 已经换成最新的组件库方案了吗」
>
> ⚠️⚠️ **2026-12-16 更正（本刀之后，**本文件的「现状」段已过期**）** ——
> **两个菜单的底座已从 Radix 换成 astryx**（用户裁定：astryx 是桌面端默认组件库，
> 其他组件库要及时清理）。**换得动的根因**：astryx 的 `--shadow-low/med/high`
> 现在是**我们 elevation 令牌的别名**（`src/styles/astryxTheme.ts`）
> ⇒ ⇒ 「astryx 自带第二套阴影真相源」这个**否决理由已消**
> ⇒ ⇒ 本文件 §② 里「astryx 不作为浮层主力」那一格**已作废**。
> 详见 `2026-12-16-astryx-component-unification.md`。
> ⚠️ **§⑦ 的真机读数仍是那一刀（Radix 底座）的读数** —— 描述的是当时的构建，不是今天的。

## ① 结论（一句话）

**阴影与滚动条之所以「一直没解决」，是因为之前的做法都在逐处打补丁**（改一个 shadow-xl、加一条 ::-webkit-scrollbar），
而这两件事真正的形状是**两个全局真相源** ＋ **一层组件库原语**：阴影要靠 Tailwind **覆盖表**把「内建刻度」整档接管，
滚动条要靠**独立于 --border 的明暗两套令牌** ＋ **标准属性与私有伪元素双写**，浮层要靠**组件库原语**接管定位/关闭/焦点。
这一刀把这三件事各自落到唯一的那一处 ⇒ ⇒ 后面再有人写 shadow-xl 或改滚动条颜色，**闸会当场红**。

三句话版本：

1. **阴影**：Tailwind boxShadow 覆盖表补全 v4 内建刻度**全部档**（DEFAULT/2xs/xs/sm/md/lg/xl/2xl）⇒ 全部指向 var(--shadow-elevation-*)。
2. **滚动条**：design-tokens.json 新增 scrollbar 段（明暗两套 thumb）⇒ 生成 --scrollbar-* ⇒ styles/scrollbar.css
   **标准属性（scrollbar-width / scrollbar-color）＋ WebKit 私有伪元素双写**，取值全部来自令牌。
3. **浮层**：新建会话菜单与调试右键菜单改用**组件库原语**（⚠️ **2026-12-16 起是 astryx 的 DropdownMenu / ContextMenu**；本刀当时是 Radix），
   两个在用自制 modal 改走本仓 ui/dialog 原语 ⇒ 定位/翻转/贴边/关闭/焦点一次到位。

## ② 组件库选型：三个候选的**实读**对照

「已经换成最新的组件库方案了吗」这一问，答案不是「换成某个库」，而是**先实读每个库到底提供什么**。
本仓 node_modules 里躺着三套候选，逐个读源码后的结论：

| 候选 | 实读结果 | 判定 |
|---|---|---|
| **@shadcn/react@0.3.1** | package.json 的 exports **只有** ./message-scroller 与 ./questionnaire ⇒ **不提供任何菜单/浮层/滚动原语** | **出局**（它不是浮层方案） |
| **@astryxdesign/core@0.7.17** | 有 DropdownMenu/ContextMenu/Popover/ScrollableArea，但：① 阴影走**它自己的** --shadow-low/med/high 命名空间（shadowVars）⇒ **第二套真相源**；② ScrollableArea.tsx:53-54 只写 scrollbar-color: var(--color-neutral) transparent ⇒ **无** scrollbar-width、**无** WebKit 私有伪元素；③ 菜单走原生 popover="auto" ＋ CSS anchor positioning（anchor-size()）＋ StyleX 原子类 | **不作为浮层主力**（浮层从未用过 astryx，仓内惯例是 components/ui/ 手写封装） |
| **Radix（@radix-ui/react-*）** | 本仓已在用 react-alert-dialog / react-dialog / react-label / react-select / react-separator / react-slot ⇒ **同一族、同一心智**；浮层只需要补 react-dropdown-menu@2.2.4 ＋ react-context-menu@2.4.4 | **采用**（补齐已有组合缺的原语，**不构成换库**）· ⚠️ **2026-12-16 起作废**：菜单底座已回 astryx，react-dropdown-menu／react-context-menu／react-label／react-separator／react-slot **五个包已删**（见 `2026-12-16-astryx-component-unification.md`） |

### ②.1 为什么不用 @radix-ui/react-scroll-area（装了、读了源码、**卸载了**）

Radix ScrollArea 看起来正是「浮层内滚动容器」的正解，但**实读 dist**（@radix-ui/react-scroll-area@1.4.3 的 dist/index.mjs:187）：
viewport 会**强制注入** data-radix-scroll-area-viewport 上的 scrollbar-width:none 与 ::-webkit-scrollbar{display:none}
⇒ ⇒ 它**把原生滚动条藏掉、自画 thumb** ⇒ ⇒ 与本次要求（「浮层内滚动条走令牌、同一套规则」）**直接相悖**。
⇒ 结论：**不采用**；浮层内滚动一律用原生滚动（overflow-y-auto）⇒ 全局滚动条规则照常生效。该包已卸载，不留死依赖。

### ②.2 为什么不用 @radix-ui/react-popover

实读后**本仓没有真实使用点**（没有 popover 型浮层）⇒ ⇒ 不装死依赖。**装过、读过、卸掉**。

### ②.3 「不许为换库而换库」的守法

本仓浮层的既有惯例是 components/ui/ 下 **Radix ＋ CVA ＋ cn ＋ Tailwind 类** 的手写封装（⚠️ 2026-12-16 起：菜单那一族是 **astryx ＋ 适配层**，其余仍是 Radix）
（dialog.tsx / alert-dialog.tsx / select.tsx / modal.tsx）⇒ ⇒ 本次新增的 dropdown-menu.tsx / context-menu.tsx
与它们**同构**（同一个 cn、同一套 Tailwind 原子类、同一套令牌）⇒ ⇒ **没有引入第二套 UI 框架**，
astryx 仍然只在叶子组件（Button/Badge/Card/Divider/SideNav）上用。

## ③ 浮层全量清单（427 个 ts/tsx 逐个扫出来的，行号为最终产物实读）

### A 组｜组件库自带（本仓 components/ui/ 封装）

| 浮层 | 位置 | 阴影来源 | 滚动条来源 | 手写/组件库 | 本次处置 |
|---|---|---|---|---|---|
| Select 内容层 | components/ui/select.tsx:76 | shadow-md ⇒ **令牌**（覆盖表） | overflow-y-auto ⇒ 原生滚动 ⇒ 全局规则 | 组件库（Radix）自带 | 不改代码；覆盖表把 shadow-md 收进令牌 |
| Dialog | components/ui/dialog.tsx:39 | shadow-lg ⇒ 令牌 | 同上 | 组件库（Radix）自带 | 同上 |
| AlertDialog | components/ui/alert-dialog.tsx:39 | shadow-lg ⇒ 令牌 | 同上 | 组件库（Radix）自带 | 同上 |
| Modal | components/ui/modal.tsx | 薄壳包 Dialog | — | 组件库自带 | 不改 |
| Loading 遮罩 | components/ui/loading.tsx:27 | 无阴影（fixed inset-0 z-50） | — | 手写全屏遮罩 | **不改**（不是菜单类浮层） |

### B 组｜手写浮层（**本次迁移的主体**）

| 浮层 | 位置 | 改前阴影/滚动条 | 本次处置 |
|---|---|---|---|
| 新建会话菜单 | pages/ConversationPage.tsx:1291-1335（改后） | 手写 role="menu" ＋ absolute ＋ z-20 ＋ shadow-lg ＋ 自己监听 document mousedown/Esc | **改用 Radix DropdownMenu**（portal/碰撞检测/键盘导航/焦点归还/关闭全交给组件库） |
| 调试 JSON 右键菜单 | pages/ConversationPage.tsx:1529-1761（改后） | 手写 fixed z-50 ＋ 手算坐标 Math.min(x, innerWidth-248) ＋ 手搓背板 | **改用 Radix ContextMenu**（每条消息一个 trigger；只保留「是哪一条消息」这一格状态） |
| 复制结果 toast | pages/ConversationPage.tsx:2017 | shadow-lg ⇒ 令牌 | 不改（阴影已令牌化） |
| ModelsPage 自制 modal | pages/ModelsPage.tsx:1199（改后） | **裸 fixed inset-0 z-50 ＋ 无阴影** | **改走本仓 ui/dialog 原语**（shadow-lg ⇒ 令牌） |
| LocalEnginePanel 自制 modal | components/business/LocalEnginePanel/LocalEnginePanel.tsx:744（改后） | **裸 fixed inset-0 z-50 ＋ 无阴影** | **改走本仓 ui/dialog 原语** |
| StorageMigrationDialog | components/settings/StorageMigrationDialog.tsx:52,60 | 自制 shadow-xl（**维护态**：不许 Esc/点外关闭） | **保留自制**（形态是产品决定），但 shadow-xl 被覆盖表自动收进令牌 |

### C 组｜**类名整仓零 CSS 定义**（真正的「幽灵浮层」）

| 文件 | 位置 | 实情 | 本次处置 |
|---|---|---|---|
| components/PWAInstallPrompt.tsx:75 | .pwa-install-prompt 等类名 | **整仓零 CSS 定义** ⇒ 实际以文档流裸 div 渲染（无定位/无阴影）⇒ 由 App.tsx:5,136 引用（web 形态） | **改用 Tailwind 工具类**：fixed bottom-4 right-4 z-50 w-[min(420px,92vw)] rounded-lg border border-border bg-card p-4 shadow-lg |
| components/MoveSessionDialog.tsx:86,88 | .modal-backdrop / .modal-container | 零 CSS 定义 ＋ **产品零调用**（只有测试引用） | **不改**（改它＝给没人用的组件做活）⇒ **登记进闸的「已知缺口名单」**，由 R4 盯着「一旦被接到产品上就红」 |
| components/DelegateToPeerDialog.tsx:132,134 | 同上 | 同上 | 同上 |

### D 组｜原生 select（**系统绘制，CSS 不可控**）

**18 处 / 9 个文件**：components/business/CapabilityDefaultsCard.tsx:373,423、
components/business/LobeModelMatrixCard.tsx:434,508、components/task/EncephalonTaskSection.tsx:281、
components/task/TaskEditDialog.tsx:177,199、pages/JdmEditorPage.tsx:511、pages/OntologyPage.tsx:735、
pages/ProvidersPage.tsx:1057,1086,1182,1324,1536,1652、pages/SettingsPage.tsx:1040、
pages/WorkflowStudioPage.tsx:1039,1109。
⇒ 弹出层由 WebView2/Chromium **原生绘制** ⇒ 阴影与滚动条**不在本仓 CSS 的射程内**（src/index.css:68 已有说明）⇒ ⇒ **本刀不碰**。

### E 组｜in-flow 折叠面板（**不是浮层**）

pages/SettingsPage.tsx 与 components/Layout.tsx 里的折叠区（内容在文档流里，不是覆盖层）⇒ ⇒ 不在本次射程。

### F 组｜确认不存在

popover、自制 tooltip、overflow/⋯ 菜单、Radix context-menu / scroll-area（改造前）、framer-motion —— **全仓零命中**。

## ④ 滚动条与令牌（唯一真相源在哪）

```
design-tokens.json:160   "scrollbar" 段（width / radius / track / light.thumb / light.thumbHover / dark.thumb / dark.thumbHover）
   └─ scripts/lib/tokens.mjs:250-254（亮色块） ＋ :288-289（暗色块）⇒ 生成 5 个 --scrollbar-* 变量
        └─ shadow-desktop/src/styles/tokens.css:57（生成物，勿手改）
             └─ shadow-desktop/src/index.css:36   @import './styles/scrollbar.css';
                  └─ shadow-desktop/src/styles/scrollbar.css（**唯一真相源**）
                       · 标准属性：:27 scrollbar-width: thin ＋ :28 scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track)
                       · 私有伪元素：:32 ::-webkit-scrollbar ／ :37 -track ／ :41 -thumb ／ :46 -thumb:hover ／ :53 -corner
             shadow-desktop/src/App.css:97-102 ← 旧的 4 条写死 hsl(var(--border)) 已删，只留一行注释指回唯一真相源
```

令牌取值（实测）：`--scrollbar-width 10px`｜`--scrollbar-radius 5px`｜`--scrollbar-track transparent`｜
暗 `--scrollbar-thumb #3F3F46` / `--scrollbar-thumb-hover #52525B`｜亮 `#D4D4D8` / `#A1A1AA`。

⚠️ **旧写法为什么看不见**：`--border` 在暗色下是 `0 0% 100% / 0.122`（12% 白）、在亮色下是 `240 5.9% 90%`（90% 亮度）
⇒ ⇒ **两套主题里滑块都几乎不可见** ⇒ ⇒ 「滚动条一直没做对」的直接原因，也是为什么**不能复用 --border**。

## ⑤ 之前几次为什么没做对，这次靠什么**结构性**改动才一次做对

| 之前的做法 | 为什么必然复发 | 这次的结构性改动 |
|---|---|---|
| 逐处把 shadow-lg 改成 shadow-md、把 shadow-xl 改成 shadow-lg | Tailwind v4 **内建刻度还有 7 档**（DEFAULT/2xs/xs/sm/md/lg/xl/2xl）⇒ ⇒ 漏掉哪一档，哪一档就**落回内建 rgba**（实测产物 CSS：.shadow-xl{--tw-shadow:0 20px 25px -5px #0000001a, 0 8px 10px -6px #0000001a}） | **覆盖表**（tailwind.config.ts:84-92）把**全部档**接管 ⇒ ⇒ 新写任何一档都自动令牌化 ⇒ ⇒ 闸 R1 盯着「覆盖表必须盖住 v4 内建刻度全档」 |
| 在全局 CSS 里加一条 ::-webkit-scrollbar | **私有伪元素只对 WebKit 生效** ⇒ ⇒ Firefox/标准引擎上**根本没有滑块**（改前实测 scrollbarWidth:"auto"、scrollbarColor:"auto" ⇒ **连标准属性都没写**）；且滑块色借用 --border ⇒ 两套主题都看不见 | **标准属性 ＋ 私有伪元素双写**，取值全部来自**独立于 --border** 的明暗两套令牌 ⇒ ⇒ 闸 R2 盯着「五个变量缺一即红 ＋ 明暗两套 thumb 必须不同」 |
| 手搓菜单（role="menu" ＋ absolute ＋ z-20 ＋ 自己监听 document mousedown/Esc） | 定位/翻转/贴边/关闭/焦点**每一格都要自己写**，漏一格就出缝；且样式必然走散（手搓的会漏掉令牌） | **组件库原语**接管行为（本刀当时是 Radix；**2026-12-16 起是 astryx**），本仓只负责**样式归令牌** ⇒ ⇒ 闸 R3 盯着「src 内不许再出现手写 role=menu / 裸 fixed inset-0 模态」 |
| 「改完了就完了」，没有尺子 | 没人记得 ⇒ ⇒ 下次照旧 | **防复发闸**（五族判据 ＋ **10 条变异用例并入普通跑**）⇒ ⇒ 掏空任一判据 ⇒ **普通跑 EXIT=1** |

## ⑥ 防复发闸

**入口** `scripts/check-desktop-overlay-surface.mjs`｜**引擎** `scripts/lib/desktop-overlay-surface.mjs`｜
**数据/豁免表** `scripts/lib/desktop-overlay-surface-registry.mjs`｜**CI 接线**：`.github/workflows/ci.yml` 的
`desktop-build` job（`run-gate-once.mjs --strict` ＋ `--self-test` 两条，走判读通道 ⇒ 那盏灯有分母）。

| 族 | 判据（行为锚定，不是查字面量存在性） |
|---|---|
| **R1 阴影令牌化** | 覆盖表必须盖住 Tailwind v4 内建刻度**全档**（DEFAULT/2xs/xs/sm/md/lg/xl/**2xl**）＋ 每档指向 --shadow-elevation-* ＋ 源码里不许 shadow-[…]／内联裸 boxShadow。⚠️ **刻度权威来源＝实装的包**（`shadow-desktop/node_modules/tailwindcss/theme.css` 的 `--shadow-<档>`）⇒ 注册表那份手抄表只当**镜像** ⇒ 两者对不上即红（`shadow-scale-registry-stale`）⇒ ⇒ **手抄漏一档不再跟着闸一起漏**（见 ⑩） |
| **R2 滚动条双写** | 标准属性 ＋ 私有伪元素齐全 ＋ 取值全来自令牌 ＋ **明暗两套 thumb 必须不同** |
| **R3 浮层走原语** | src/ 内不许 role="menu|menuitem|listbox|dialog" 或裸 fixed inset-0 ＋ z-50（components/ui/ 与登记名单除外） |
| **R4 孤儿浮层** | 名单里那两个「类名整仓零 CSS 定义 ＋ 产品零调用」的组件必须**仍零产品调用点** ⇒ 一接上产品就红 ⇒ 逼着先迁到原语 |
| **R5 单一真相源** | ::-webkit-scrollbar **只许**出现在 styles/scrollbar.css |

**复现命令与读数（两条，都是普通跑，不是只靠 --self-test）**：

```powershell
# —— 复现 A：删掉覆盖表的 2xl 档 ⇒ 必须判红（这一条曾是真失守，见 ⑩）——
# 手法＝备份字节 → 换装 → 跑闸 → 逐字节还原（**不用** git restore / git checkout-index）
node "<TMP>/drop2xl.cjs" "<WT>/shadow-desktop/tailwind.config.ts" "<TMP>/cfg-backup.ts" backup    # ⇒ BACKUP_OK bytes=4719
node "<TMP>/drop2xl.cjs" "<WT>/shadow-desktop/tailwind.config.ts" "<TMP>/cfg-backup.ts" drop2xl   # ⇒ 只在 boxShadow 块内删 2xl 那一行（bytes 4719→4673）
cd "<WT>"; node scripts/check-desktop-overlay-surface.mjs
#   ⇒ EXIT=1：✗ 违规 1 条： [shadow-scale-uncovered] shadow-desktop/tailwind.config.ts
#              boxShadow 覆盖表缺 2xl 档
node "<TMP>/drop2xl.cjs" "<WT>/shadow-desktop/tailwind.config.ts" "<TMP>/cfg-backup.ts" restore  # ⇒ RESTORED identical=true bytes=4719
cd "<WT>"; node scripts/check-desktop-overlay-surface.mjs   # ⇒ EXIT=0（还原后复绿）
# ⚠️ 坑：`tailwind.config.ts` 里**另有一个同名 "2xl": "1400px"**（另一个刻度块）⇒ 用行级正则删会误删那一行
#    ⇒ 脚本必须限定在 `boxShadow: { … }` 块内删。

# —— 复现 B：掏空 R1（语法合法、恒真）⇒ 普通跑必须 EXIT=1 ——
# 把闸副本拷到临时目录（不删仓内任何东西）
Copy-Item "<WT>/scripts/check-desktop-overlay-surface.mjs" "<TMP>/"
Copy-Item "<WT>/scripts/lib/desktop-overlay-surface.mjs" "<TMP>/lib/"
Copy-Item "<WT>/scripts/lib/desktop-overlay-surface-registry.mjs" "<TMP>/lib/"
Copy-Item "<WT>/scripts/lib/strip-comments.mjs" "<TMP>/lib/"
# 掏空 R1（插在**函数体第一行**，不是参数解构里 ⇒ 否则是语法错误，不算「掏空判据」）
node "<TMP>/hollow-r1.cjs" "<TMP>/lib/desktop-overlay-surface.mjs"   # ⇒ R1_HOLLOWED
node "<TMP>/check-desktop-overlay-surface.mjs" --root="<WT>"
#   ⇒ EXIT=1：5 条 [rule-disabled]（R1 的 5 条负控都没被咬住）＋ 变异用例 7/12 被抓住
```

⚠️ **判据被掏空后不许装成「干净」**：变异用例是**并入普通跑**的（不是只在 --self-test 里跑）⇒ ⇒
掏空任一族 ⇒ 普通跑就报 `rule-disabled` ⇒ ⇒ EXIT=1 ⇒ ⇒ 「失败长得像成功」这条路在闸这一层就被堵住。

## ⑦ 验证读数（分级：编译级 / 承载级 / 真机级）

### ⑦.1 编译级 ✔

| 项 | 命令 | 读数 |
|---|---|---|
| 类型检查 | `cd shadow-desktop && npx tsc --noEmit` | **EXIT=0** |
| 令牌生成物同步 | `node scripts/gen_tokens.mjs --check` | 四个目标**全是最新** |
| 产物 CSS（**证据级**） | `npx vite build --config vite.config.web.ts --mode web` | `.shadow-lg{--tw-shadow:var(--shadow-elevation-lg)}`、`.shadow-xl{--tw-shadow:var(--shadow-elevation-lg)}`、`.shadow{--tw-shadow:var(--shadow-elevation-sm)}`、`scrollbar-width:thin;scrollbar-color:var(--scrollbar-thumb) var(--scrollbar-track)`、`::-webkit-scrollbar-thumb{background:var(--scrollbar-thumb);border-radius:var(--scrollbar-radius)}` |

### ⑦.2 承载级（闸） ✔

| 闸 | 读数 |
|---|---|
| **check-desktop-overlay-surface（新闸）普通跑** | **EXIT=0**｜5 族判据全过｜扫描面 433 个文件（429 ts/tsx ＋ CSS）｜**变异用例 12/12 被抓住**｜刻度读数：DEFAULT／2xl／2xs／lg／md／sm／xl／xs（**来源＝实装的 tailwindcss/theme.css**） |
| **新闸 --self-test** | **EXIT=0｜13/13** |
| **删覆盖表的 2xl 档 ⇒ 普通跑** | **EXIT=1**（`shadow-scale-uncovered`：boxShadow 覆盖表缺 2xl 档）⇒ ⇒ 还原（`identical=true`）⇒ ⇒ **EXIT=0** 复绿（见 ⑥ 的复现 A） |
| **掏空 R1 ⇒ 普通跑** | **EXIT=1**（**5 条 rule-disabled** ＋ 变异用例降到 7/12） |
| check-endbrain-residue | EXIT=0｜判据 **6/6**｜扫 1812 个文件（rebase 到 44917cac 之后） |
| check-landing-claims --self-test | **21/21** |
| check-yaml-valid | 51 个 YAML 零违规 |
| check-gate-tally-coverage | 49 workflow｜闸步 137｜经由通道 134｜**零违规**（存量债 2 条已登记） |
| check-gate-discipline --scope=wired | 62 条违规**全是别的闸的既存债**（本闸零命中） |
| check-i18n-key-completeness | 被引用键 1357／词表键 zh 1915 · en 1915／**问题 0 条** |
| 桌面端 vitest | **与基线 175068d0 逐条同源**：基线 3 文件 16 红，本刀改后仍 3 文件 16 红、**同一批**（generatedEol 1 ＋ lanDiscoveryRemoved 1 ＋ settings-persistence 14）⇒ ⇒ **零新增红** |

⚠️ **基线读数怎么量的**：不是靠推理，是**另开一棵基线工作树**
（`git worktree add --detach <TMP>/shadow-baseline-175068d0 175068d0` ＋ junction node_modules）跑同样 4 个测试文件
⇒ ⇒ 基线 `conversation-flow.test.tsx` **是绿的** ⇒ ⇒ 我这一刀一度把它弄红了 2 条（触发器与空态 CTA 同名 ⇒ getByRole 「找到多个」）
⇒ ⇒ 已修（触发器改用独立可访问名 `conversation.createMenu`）⇒ ⇒ **修完与基线逐条同源**。

### ⑦.3 真机级 ✔（真实运行，**不是**单元测试）

⚠️ **口径说明（如实）**：本会话的内置 Browser 面板**三次都附加不上**（`BROWSER_WEBVIEW_UNAVAILABLE: guest attach timeout`）
⇒ ⇒ 改用**仓内已有的 @playwright/test@1.65.1 ＋ 本机 Google Chrome（channel:'chrome'）驱动同一个 vite dev server** 出真机截图
⇒ ⇒ **等效真实运行，但不是内置 Browser 面板**。截图与读数落在 `captures/desktop-overlay/`（明暗各一套 改前/改后 ＋ `*-report.json`）。

| 读数 | 改前（175068d0 基线） | 改后 |
|---|---|---|
| 页面滚动容器 `main.flex-1.overflow-y-auto` 的 scrollbar-width | **"auto"**（＝没写标准属性） | **"thin"** |
| 同一容器的 scrollbar-color | **"auto"** | 暗 **rgb(63, 63, 70) rgba(0,0,0,0)**／亮 **rgb(212, 212, 216) …**（＝令牌） |
| 浮层内滚动容器（Radix Select 的 role=listbox） | scrollbarWidth:"auto"、scrollbarColor:"auto" | "thin" ＋ 令牌色；boxShadow＝**elevation-md**（rgba(0,0,0,0.22) 0 1px 3px / rgba(0,0,0,0.2) 0 8px 20px -6px） |
| 新建会话菜单的**定位** | position:absolute、z-index:20、父容器 relative（**页内 div**） | 挂在 body 下的 **fixed** 包装层（Radix portal）、z-index:50 |
| 新建会话菜单的**阴影** | elevation-lg（同改后） | elevation-lg（rgba(0,0,0,0.18) 0 2px 6px / rgba(0,0,0,0.24) 0 24px 48px -12px） |
| shadow-xl（StorageMigrationDialog） | **落回内建 rgba**（0 20px 25px -5px #0000001a, 0 8px 10px -6px #0000001a） | **elevation-lg**（令牌） |
| 裸 shadow（ProvidersPage 的 tab） | **落回内建 rgba**（0 1px 3px 0 #0000001a, 0 1px 2px -1px #0000001a） | **elevation-sm**（令牌） |

⚠️ **一句必须说清的话**：`shadow-lg` 这一档**改前改后数值相同**（它本来就令牌化）⇒ ⇒ 真正的结构差异是 **portal/定位/关闭/焦点**；
真正**数值变了**的是 `shadow-xl` 与**裸 `shadow`** 那两档（它们以前落回内建 rgba）。

#### ⑦.4 截图证据的**两处更正**（第一刀那批图有两张是废图，已重抓）

⚠️ **更正一：edge 图的 clip 传了 `undefined`** —— 第一刀的 `shot.cjs` 里 edge 截图用的 `box` 对象只有
`{right, top, height, win}`，**没有 x/y/width/height** ⇒ ⇒ `page.screenshot({clip})` 拿到的是 undefined
⇒ ⇒ 落盘的是 `after-light-4-scrollbar-edge.png`（247 字节、唯一色=1、纯白）与 `after-dark-4-scrollbar-edge.png`
（26×520、令牌色计数 0）⇒ ⇒ **两张都是废图**。

⚠️ **更正二：整页被「组件崩溃」toast 的 Radix 遮罩压暗** —— 桌面端 web 形态靠路由拦截兜住大脑请求
（本机 60080 没跑）⇒ 设置页会叠一个「组件崩溃」框（ServiceAndAgentsSection 读 stub 的 undefined.length）
⇒ ⇒ 它的遮罩是 `body > div.fixed.inset-0.z-50.bg-black/80`，**opacity 实测 0.361239** ⇒ ⇒ 整页被乘
**0.711**（1 − 0.8×0.361）⇒ ⇒ 第一刀的整屏图里那条**已经画出来的**令牌色拇指（x=1384-1389、6px 宽）
被压成 `44,44,49`（＝ 63,63,70 × 0.711，**逐通道吻合**）；亮色侧同理 `109,109,111`（＝ 212,212,216 × 0.514，
opacity 0.607）⇒ ⇒ **令牌色一直是对的，只是被遮罩吃掉了精确值**。

⚠️ **更正三：这个遮罩还拦截了全部命中测试** —— Radix 打开时把 `body` 的 `pointer-events` 设成 `none`
⇒ ⇒ `document.elementFromPoint()` 在右缘 0–40px **全部**返回那个遮罩 ⇒ ⇒ 鼠标永远悬停不到滚动条槽
⇒ ⇒ Win11 Fluent 滚动条只以低不透明度淡入 ⇒ ⇒ 抓不到 100% 不透明度的真色。
⇒ ⇒ **摘除办法**：截图前由 MutationObserver 持续删掉 `[role="alertdialog"]` ＋ `body > div.fixed.inset-0`
并复位 `body.pointer-events`（**harness 假象，不是产品缺陷**；改前改后同样出现）。

⚠️ **更正四：edge 图不能靠 `clip` 截图拿** —— Chromium 合成器画的滚动条层**在 clip 截图里会丢**
（实测 clip 出来的是整片纯背景）⇒ ⇒ 改成**从整屏截图里做像素级裁剪**（不重新渲染）⇒ ⇒
edge 图与整屏图**逐像素同源**。

#### ⑦.5 重抓后的真实像素读数（每张图都自带像素自证，写进 `*-report.json`）

| 组 | edge 图（26×420，从整屏图裁出） | 令牌色像素命中 | 拇指主色 | 槽宽 |
|---|---|---|---|---|
| **after-dark** | `after-dark-4-scrollbar-edge.png` | **1426**（bbox x=16-21、y=4-249） | `63,63,70` ＝ 令牌 | 10px（`scrollbar-width: thin`） |
| **after-light** | `after-light-4-scrollbar-edge.png` | **1434**（bbox x=16-21、y=4-250） | `212,212,216` ＝ 令牌 | 10px |
| **before-dark** | `before-dark-4-scrollbar-edge.png` | **0** | `89,89,95`（改前 Chromium 默认拇指） | 8px（`auto`） |
| **before-light** | `before-light-4-scrollbar-edge.png` | **0** | `168,168,172`／`167,167,171`（改前默认） | 8px（`auto`） |

⇒ ⇒ **改前那一列滑块既不是令牌色、也几乎不可见**（12% 白／90% 亮度）；改后是**精确的令牌色**。

⚠️ **放大图的口径**：`*-5-scrollbar-edge-zoom.png` 是同一张 edge 图的 **6× nearest-neighbor 放大**
（每个源像素变纯色块、无插值）⇒ ⇒ 令牌色像素数＝原图 × 36（1426×36=**51336**、1434×36=**51624**，逐字吻合）。

⚠️ **`*-report.json` 的 `steps` 现在与盘上文件**严格一一对应**（每组 5 张 PNG）：
`stepsMatchFiles: true`（第一刀那两份 report 的 `steps` 重复列了 page-scroll、且漏列 edge 图 —— 已修）。

⚠️ **still one 假象（非产品缺陷）**：headless Chrome 的滚动条是 overlay 式（静止不画）⇒ ⇒ 滑块那一轮用
**有头 Chrome ＋ 悬停/滚动后**截图；且 Chromium 的 Fluent 滚动条只有**滚动/悬停的那几帧**才以全不透明度出现
⇒ ⇒ 脚本连拍 8 帧并取「槽位里令牌色命中最多」的那一帧（实测命中分布：1426／0／0／12／0／1426／0／1426）。

## ⑧ 影响面（哪些既有面会跟着变）

- **Tailwind boxShadow 全档覆盖** ⇒ 影响**全应用每一个 shadow-* 类**：卡片（components/ui/card.tsx:33,35,37,38）、
  Tab（components/ui/tabs.tsx:70）、ModelsPage 的三处内联卡（:223,233,733）、WorkflowStudio 的节点框（:973）、
  ProvidersPage 的两个 tab（:1370,1382）、LocalEnginePanel（:293）、toast（ConversationPage.tsx:2017）、
  新增的 Dropdown/ContextMenu、Dialog/AlertDialog/Select ⇒ ⇒ **凡是用阴影的地方，阴影值都换成令牌值**
  （elevation-sm/md/lg 三档，明暗各一套）⇒ ⇒ 视觉上「更深一点、更柔和一点」，**不是**结构性变化。
- **全局滚动条规则** ⇒ 影响**全应用每个可滚动元素**（20 处 overflow-y-auto ＋ 页面级滚动容器）⇒ ⇒ 滑块从「几乎看不见」变成
  暗 #3F3F46／亮 #D4D4D8，**宽度 10px**（改前是浏览器默认，Windows Chromium 通常 17px）。
- **astryx 组件里自带 scrollbar-color 的那部分仍归 astryx**（ScrollableArea 之类）⇒ ⇒ **两套并存**，本次不强行接管
  （接管要改第三方包 ⇒ ⇒ 那是另一件事）。
- **原生 select 的弹出层** ⇒ 系统绘制 ⇒ ⇒ **不在本仓 CSS 射程内**。
- **菜单触发器的可访问名** ⇒ 新增 i18n 键 `conversation.createMenu`（zh「新建对话菜单」／en「New chat menu」）
  ⇒ ⇒ 界面可见文案**只多这一处**，其余用户可见文案**一字未动**。

## ⑨ 仍然欠着的

1. **P1 内置 Browser 面板没截到图** —— BROWSER_WEBVIEW_UNAVAILABLE（三次）⇒ ⇒ 本次真机读数来自 Playwright ＋ 本机 Chrome
   ⇒ ⇒ 若要「面板内截图」这一格，需在 Browser 可用的会话里补。
2. **P1 CI 侧未实跑** —— 本刀**未合 master、未推远端** ⇒ ⇒ 全部读数是**主机级** ⇒ ⇒ **不许说「CI 上它绿」**。
3. **P2 三个幽灵浮层只处理了 PWAInstallPrompt** —— MoveSessionDialog / DelegateToPeerDialog 仍是「类名零 CSS ＋ 产品零调用」
   ⇒ ⇒ 本刀**只登记进闸的缺口名单**（R4）⇒ ⇒ **不擅自给没人用的组件做活**；等产品真要用它们时，闸会先红。
4. **P2 astryx 自带的滚动条规则没接管**（见 ⑧）。
5. **P2 原生 select 的弹出层样式不可控**（系统绘制）—— 要改就得先换掉那 18 处原生选择器（**产品决策，不在本刀射程**）。

## ⑩ 独立复核（2026-12-15）之后补的三处

复核意见三条，逐条落地：

| 复核意见 | 处置 | 证据 |
|---|---|---|
| **① 闸真失守**：注册表刻度表只有 7 档（漏 `2xl`）⇒ ⇒ 删掉覆盖表的 `2xl` 档，闸普通跑**判绿** | **已补**：刻度权威来源改为**实装的包**（`tailwindcss/theme.css`），注册表那份降级为**镜像**；两者对不上即红（`shadow-scale-registry-stale`）⇒ ⇒ 手抄漏一档不再跟着闸一起漏 | 对抗式复现：删 `2xl` 档 ⇒ **EXIT=1**（`shadow-scale-uncovered`）⇒ 还原（`identical=true`）⇒ **EXIT=0** 复绿；`--self-test` 13/13；变异 12/12 |
| **② 两张截图证据无效**（`after-light-4-scrollbar-edge` 纯白、`after-dark-4-scrollbar-edge` 无令牌色）＋ report 的 `steps` 与文件对不上 | **已重抓**：四组（before/after × 明/暗）全部重出，每组 5 张 PNG；edge 图改为**从整屏图像素级裁剪**；`steps` 与盘上文件**严格一一对应**（`stepsMatchFiles: true`） | 像素自证：after-dark 令牌色命中 **1426**、after-light **1434**；before 两侧 **0**；放大图 51336／51624 ＝ 原图 ×36 |
| **③ 必须 rebase 到 master `1e1439c7`** | **已 rebase，零冲突**（master 那笔只改 `shadow-desktop/src-tauri/Cargo.toml`，与本刀零重叠） | HEAD：`7823a88e`（文档）→ `8a591edd`（闸补正）｜基点 `1e1439c7` |

⚠️ **这一轮真正学到的一件事**：**「截图里没有目标颜色」有两种完全不同的成因，而它们指向相反的结论** ——
要么「颜色没生效」（要改代码），要么「颜色生效了但被别的东西盖住/压暗了」（要改取证方法）。
第一刀把这两种混为一谈 ⇒ ⇒ 判成了「颜色没生效」⇒ ⇒ 差点去改一个没坏的 CSS。
真正把它分开的是**对照实验**：在**同一个应用页面**里注入探针（纯色块 ＋ 红/绿 scrollbar-color 的滚动器）
⇒ ⇒ 探针能画出**精确真色**（红拇指 196 像素、绿轨道 2156 像素）⇒ ⇒ **应用的颜色管线没问题**
⇒ ⇒ 问题只能在「应用那条滚动条被什么压暗/挡住」⇒ ⇒ 再去量那层遮罩的 opacity ⇒ ⇒ 0.361 × 0.8 ＝ 0.289
⇒ ⇒ 乘 0.711 ⇒ ⇒ 与实测的 `44,44,49` 逐通道吻合 ⇒ ⇒ **结案**。
⇒ ⇒ **纪律**：断言「某颜色没出现」之前，先在**同一页面**里证明「这条管线能出这个颜色」；
否则就会把**取证方法的问题**当成**产品缺陷**去修。
