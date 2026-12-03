# 跨端功能对应表 ＋ 页面与路由设计 ＋ 桌面端 astryx 接入方案

> **日期**：2026-11-26
> **缘起**：用户逐字 —— 「shadow移动端和客户端的页面结构混乱 样式混乱 没有形成统一的设计语言；桌面端开始使用Meta开源的astryx组件库进行重构尝试；优先梳理移动端和桌面端的功能一一对应设计页面和路由」
> **范围**：只管**信息架构（页面与路由）与视觉语言落点**。不改端脑／海马体／neuron 的运行时契约。
> **配套契约**：`agent-surface.json`（能力 → 两端入口的唯一映射表）＋ `scripts/check-agent-surface.mjs`（跨端一致性闸）。
> **状态**：设计稿已出，落地分批推进中（见 §6）。

---

## 0. 这份文档的证据口径

本表的每一条都来自当天的机器读数，不是印象：

| 读数 | 来源 | 值 |
|---|---|---|
| 桌面端路由数 | `scripts/check-agent-surface.mjs`（抽 `shadow-desktop/src/App.tsx`） | **27** |
| 移动端路由数 | 同上（抽 `shadow-mobile/lib/router/app_router.dart`） | **28** |
| 契约能力条数 | `agent-surface.json` → `capabilities[]` | **36** |
| 闸当前读数 | `node scripts/check-agent-surface.mjs` | **0 阻断 / 2 提示 / EXIT=0** |
| 桌面端页面文件 | `shadow-desktop/src/pages/*.tsx`（非测试） | 25 |
| 移动端页面文件 | `shadow-mobile/lib/screens/**/*.dart` | 24（+ `lib/services/encephalon/encephalon_mobile_page.dart`、`lib/widgets/library/report_viewer_screen.dart` 两个页面级 widget） |
| 桌面端 UI 原语 | `shadow-desktop/src/components/ui/*.tsx` | 25（shadcn/Radix/CVA） |
| 移动端共享 widget | `shadow-mobile/lib/widgets/**` | 54 个文件 |
| astryx 官方版 | npm | `@astryxdesign/core@0.7.17`（2026-11-22 发布，MIT，**0.x beta**） |
| 桌面端 Tailwind | `shadow-desktop/package.json` | **4.3.5**（⚠️ 仓根 AGENTS.md 写「3.4」——已过期，见 §4.1） |
| 桌面端 WebView2 | 本机注册表 | **147.0.3912.86**（Chromium 系 ⇒ `@scope`／`light-dark()`／CSS 变量 全支持） |
| astryx 社区 Flutter 移植 | GitHub 检索 | **3 个**，1 个有分量（§5.1） |

---

## 1. 功能一一对应表（36 能力）

**读法**：`形态` = 这个能力在那一端**长什么样**（① 独立页 ② 容器内的一格/一个 tab ③ 独立页里的一个分区 ④ 内嵌在主界面里没有独立入口）。
**「对齐」列** = 两端形态是否同构。

| # | 能力 id | 规范名 | 桌面端 | 移动端 | 形态（桌/移） | 对齐 |
|---|---|---|---|---|---|---|
| 1 | `chat` | 对话 | `/conversation`（内嵌 280px 会话历史侧栏） | `/`（历史是独立页 `/conversations`） | ①① | ⚠️ 历史形态不同 |
| 2 | `conversations` | 会话历史 | 无独立路由（内嵌在对话页） | `/conversations` | ③① | ⚠️ |
| 3 | `voice` | 语音形态 | `/voice`（＝对话页长对话态） | `/voice`（同） | ③③ | ✅ |
| 4 | `livestream` | 直播 | 无 | `/livestream`（入口已隐藏） | —② | 移动专属·下线 |
| 5 | `customer-service` | 客服 | 无 | `/customer-service`（入口已隐藏） | —② | 移动专属·下线 |
| 6 | `a2ui` | 生成式界面 | 对话页内「生成式界面」按钮 → 面板 | AG-UI `ACTIVITY_SNAPSHOT` 内联在消息下 | ④④ | ✅（承载不同，已裁定） |
| 7 | `tasks` | 任务 | `/tasks` | `/tasks` | ①① | ✅ |
| 8 | `ontology` | 本体 | `/ontology` | `/ontology` | ①① | ✅ |
| 9 | `group` | 群组 | `/group`（纯本地，不打服务端） | 已下线（端脑无此概念） | ①— | 桌面专属 |
| 10 | `document` | 文档 | `/document/:taskId` | 无 | ①— | 桌面专属 |
| 11 | `previews` | 预览 | `/previews` | 无 | ①— | 桌面专属 |
| 12 | `agents` | 智能体 | **无独立路由**（`AgentCard` + `AgentCapabilityPicker` 埋在 `SettingsPage`） | `/manage/agents`（独立页） | ③① | ❌ **最大缺口** |
| 13 | `models` | 模型 | `/models` | `/manage/models` | ①① | ⚠️ 路径不同 |
| 14 | `model-download` | 模型下载 | `/models/download` | 无 | ①— | 桌面专属 |
| 15 | `model-onboarding` | 模型引导 | `/onboarding` | 无 | ①— | 桌面专属 |
| 16 | `model-settings` | 模型设置 | 无 | 无 | — | 两端皆空（可删） |
| 17 | `providers` | 供应商 | `/providers` | `/manage/providers` | ①① | ⚠️ 路径不同 |
| 18 | `mcp` | MCP | `/mcp` | `/manage/mcp` | ①① | ⚠️ 路径不同 |
| 19 | `skills` | 技能 | `/skills` | `/manage/skills` | ①① | ⚠️ 路径不同 |
| 20 | `memory` | 记忆 | `/memory` | `/memory`（`/manage/memory` 已重定向） | ①① | ✅ |
| 21 | `resources` | 资料库 | `/resources` | `/library` | ①① | ⚠️ 路径不同 |
| 22 | `memory-graph` | 本体图谱 | 无 | 「记忆」tab 第二格 | —② | 移动专属 |
| 23 | `workflow-experience` | 任务经验 | 无 | 「记忆」tab 第三格 | —② | 移动专属 |
| 24 | `prompt-settings` | 提示词 | `/prompt-settings` | `/settings/prompt` | ①① | ⚠️ 路径不同 |
| 25 | `flows` | 流程 | `/flows` | `/flows` | ①① | ✅ |
| 26 | `workflow-studio` | 工作流编排 | `/workflow-studio` | 无 | ①— | 桌面专属 |
| 27 | `computer-use` | 电脑操作 | `/computer-use` | 无 | ①— | 桌面专属 |
| 28 | `jdm-editor` | 规则编辑器 | `/jdm-editor` | 无 | ①— | 桌面专属 |
| 29 | `provisioning` | 配网 | 无 | 无（只有 `services/ble_provisioning_service.dart`，无界面） | — | 已搁置（契约里写「页面存在」是**假话**） |
| 30 | `discovery` | 设备发现 | `/discovery` | `/discovery` | ①① | ✅（契约标移动专属但两端都有）｜⚠️ **2026-12-04 起受零信任门控**：零信任客户端模式没开 / 还在读 / 读不到 ⇒ 两端都不可用（不扫、不给手动添加，只说清为什么）；「局域网大脑发现」整条已删（用户裁定） |
| 31 | `logs` | 日志 | `/logs` | `/logs` | ①① | ✅ |
| 32 | `trace` | 追踪 | `/trace` | 无 | ①— | 桌面专属 |
| 33 | `telencephalon` | 端脑状态 | `/cortex-status` | `/settings/encephalon` | ①① | ⚠️ 路径不同 ＋ 名字陈旧（cortex 已改名 telencephalon） |
| 34 | `settings` | 设置 | `/settings`（9+ 区，2300 行） | `/settings`（并进「能力」tab 第二格） | ①② | ⚠️ 形态不同 |
| 35 | `identity` | 身份 | 设置页里的一块（`IdentityPanel`） | `/settings/identity`（独立页） | ③① | ⚠️ 形态不同 |
| 36 | `setup` | 首次引导 | `/setup` | **无此页面**（契约写「setup_wizard_screen.dart 存在但没路由」——**那个文件不存在**） | ①— | 桌面专属 |

### 1.1 端侧专属（已裁定，2026-10-29 用户拍板）

「承认端侧专属，只保证同名同语义」——**不强行把两端能力补齐**，但同一个能力在两端必须是同一个 id、同一个 `labelKey`、同一套语义。

桌面专属：电脑操作 / 工作流编排 / 规则编辑器 / 追踪 / 文档 / 预览 / 模型下载 / 模型引导 / 首次引导 / 群组
移动专属：直播 / 客服 / 本体图谱 / 任务经验 / 配网

### 1.2 缺口的诚实结论

- **桌面端「智能体」是残缺的形态**：它有全部零件（`AgentCard`、`AgentCapabilityPicker`），但没有自己的页——被塞在 `SettingsPage` 里 ⇒ 用户要管智能体得先知道去设置里找。
- **同一份「叶区默认模型」在两端住在不同地方**：桌面在 `/models`（`CapabilityDefaultsCard` + `LobeModelMatrixCard`），移动在 `/manage/agents` ⇒ 同一个设置、两处入口。
- **会话历史两端形态不同**：桌面内嵌在对话页左侧，移动是独立路由。
- **两端都有死代码**：桌面 `LocalEnginePanel`（795 行）与 `HfTokenSettings`（206 行）**未被任何页面挂载**；移动 `soul_screen.dart` **零引用**。

---

## 2. 诊断：六个**机械**根因（不是审美问题）

> 通形：**「混乱」几乎总能落到一条可判定的规则缺口上。** 找不到那条规则，先补规则，别先调样式。

### 根因 ① 闸只判「路由存在」，从不判「同一能力 = 同一路径」

`check-agent-surface.mjs` 现在的四条路由相关规则是：
1. 契约声明的桌面端路由在 `App.tsx` 里**不存在** ⇒ 阻断；
2. 契约声明的别名不存在 ⇒ 阻断；
3. 契约声明的移动端路由在 `app_router.dart` 里不存在 ⇒ 阻断；
4. **代码里有、契约里没登记**的路由 ⇒ **仅提示**。

**没有一条**判「同一个能力在两端是不是同一个路径」。⇒ `/models` 与 `/manage/models`、`/cortex-status` 与 `/settings/encephalon`、`/resources` 与 `/library` **天生长出来，而且永远不会变红**。

### 根因 ② 契约管不了「同一能力两端长什么样」

`agent-surface.json` 只记 route，不记形态（独立页？容器里的一格？内嵌？）。⇒ 桌面端把「智能体」塞进设置、移动端给它独立页，契约**看不见这件事**，于是它就一直这样。

### 根因 ③ 清单与现实双向漂移，且**清单会说假话**

- 契约写移动端 `setup_wizard_screen.dart` 存在但没路由 ⇒ **该文件根本不存在**（`lib/` 下无任何 setup 页面，只有 `services/ble_provisioning_service.dart`）；
- 契约写 `provisioning`「页面存在但没有路由」⇒ 同样无界面；
- 桌面端两处大块死代码（`LocalEnginePanel` / `HfTokenSettings`）不在契约里，也没人知道。

### 根因 ④ 桌面端路由抽取是**扁平正则**，嵌套路由会让闸误抽

```js
// scripts/check-agent-surface.mjs:304
const re = /<Route\s+path="([^"]+)"/g;   // 扁平取字符串，不做父子拼接
```

⇒ **硬约束：桌面端路由必须保持「布局路由下的扁平全路径」**（`<Route path="models/download" …/>`）。改成 `<Route path="models"><Route path="download">` ⇒ 闸会抽到 `/download` ⇒ 立刻误判漂移。

### 根因 ⑤ 视觉语言有契约，但没有**落点**

仓里已有 `design-tokens.json`（唯一真相源）＋ `scripts/gen_tokens.mjs`（投影两端）。但桌面端 **351 处原始色阶 class / 119 处硬编码 hex**、移动端 **212 处 `EdgeInsets` / 117 处硬编码 `fontSize`** 尚未 token 化 ⇒ 契约在，落地没跟上 ⇒ 「样式混乱」的机械来源。

### 根因 ⑥ 两端视觉语言的**载体不等价**

桌面端是 Chromium WebView（`.glass` 用 CSS 模糊），移动端是 Android 原生 Flutter（`GlassCard` 用 `BackdropFilter`）⇒ **同一个「半影层」语义，两套完全不同的实现** ⇒ 闸只能查「两端都有没有」，查不了「看起来是不是一样」。

---

## 3. 统一信息架构：canonical route

### 3.1 命名规范

1. **一个能力一个规范路径**（`canonical`），**两端逐字相同**；端侧专属的能力该端为空。
2. 路径用**能力的名词**，不用历史名：`cortex-status` → `telencephalon`。
3. 层级**扁平**：能力页都是顶层 `/x`，不塞进 `/manage/*`（`/manage` 只作为**容器 tab 的落点**，不是能力的家）。
4. 路径**不带参数**（`/document/:taskId` 例外，因为文档页天然按任务寻址）。

### 3.2 路由表（canonical ＋ 两端现状 ＋ 迁移动作）

| canonical | 桌面端现状 | 移动端现状 | 迁移动作 |
|---|---|---|---|
| `/chat` | `/conversation` | `/`（home） | 桌面加 `/chat`；`/conversation` 保留为**永久别名**；移动 `/` 保留为 home，`/chat` 作为规范路径 |
| `/conversations` | 无独立路由 | `/conversations` | 桌面新增（从对话页侧栏提出来，或明确裁定「桌面端内嵌形态」） |
| `/voice` | `/voice` | `/voice` | 无 |
| `/livestream` | — | `/livestream`（隐藏） | 无（入口已隐藏） |
| `/customer-service` | — | `/customer-service`（隐藏） | 无 |
| `/tasks` | `/tasks` | `/tasks` | 无 |
| `/ontology` | `/ontology` | `/ontology` | 无 |
| `/group` | `/group` | — | 无 |
| `/document/:taskId` | `/document/:taskId` | — | 无 |
| `/previews` | `/previews` | — | 无 |
| `/agents` | **新建**（从 `SettingsPage` 抽出） | `/manage/agents` | 桌面新增 `/agents`；移动 `/manage/agents` → 重定向 `/agents` |
| `/models` | `/models` | `/manage/models` | 移动重定向 |
| `/models/download` | `/models/download` | — | 无 |
| `/onboarding` | `/onboarding` | — | 无 |
| `/providers` | `/providers` | `/manage/providers` | 移动重定向 |
| `/mcp` | `/mcp` | `/manage/mcp` | 移动重定向 |
| `/skills` | `/skills` | `/manage/skills` | 移动重定向 |
| `/memory` | `/memory` | `/memory` | 无 |
| `/resources` | `/resources` | `/library` | 移动重定向 `/library` → `/resources`（老 deep link 保命） |
| `/prompt-settings` | `/prompt-settings` | `/settings/prompt` | 移动重定向 |
| `/flows` | `/flows` | `/flows` | 无 |
| `/workflow-studio` | `/workflow-studio` | — | 无 |
| `/computer-use` | `/computer-use` | — | 无 |
| `/jdm-editor` | `/jdm-editor` | — | 无 |
| `/discovery` | `/discovery` | `/discovery` | 无 |
| `/logs` | `/logs` | `/logs` | 无 |
| `/trace` | `/trace` | — | 无 |
| `/telencephalon` | `/cortex-status` | `/settings/encephalon` | 桌面 `/cortex-status` → 重定向；移动 `/settings/encephalon` → 重定向 |
| `/settings` | `/settings` | `/settings` | 无（形态差异另议，见 §3.3） |
| `/identity` | **新建**（从 `SettingsPage` 抽出） | `/settings/identity` | 桌面新增；移动重定向 |
| `/setup` | `/setup` | — | 无 |

**成本核算**：桌面端 **+2 个新页**（`/agents`、`/identity`）／**1 个重定向**（`/cortex-status`）／**1 个别名**（`/conversation`）；移动端 **8 条重定向**（GoRouter 的 `redirect:` 一行一条，移动端已有先例：`/manage/memory → /memory?tab=ontology`）。

### 3.3 形态规范（同一能力两端该怎么摆）

给契约加一个 `form` 字段，取值 `page | tab | section | embedded`：

| 能力 | 裁定形态 | 说明 |
|---|---|---|
| 智能体 | 两端都 `page` | 桌面从设置里抽出来；它有独立零件，埋在设置里是历史遗留 |
| 身份 | 两端都 `page` | 桌面从设置里抽出来（导出/导入是账号级动作，不该埋在设置堆里） |
| 会话历史 | 两端都 `page`（桌面可选） | 桌面现在是对话页内嵌侧栏 ⇒ 要么提出来成页，要么明确写成 `section` 并记进契约 |
| 设置 | 桌面 `page`／移动 `tab`（并进「能力」） | 移动端已按用户裁定合并，不再动 |
| 叶区默认模型 | 两端都挂在**智能体页** | 现在桌面在模型页 ⇒ 统一到智能体页，模型页只管「模型本身」 |
| 资料库 / 本体图谱 / 任务经验 | 移动端在「记忆」tab 的三格 | 已裁定，不动 |

### 3.4 导航形态

- **桌面端**：侧栏保持「对话 / 任务与产出 / 能力 / 更多」四段（`SideNav` 的 `SideNavSection` + `collapsible` 正好对上）。但把「更多」里的**低频运维项**（追踪、日志）与**能力项**分开——追踪/日志是运维面，不是能力。
- **移动端**：底 tab 保持「对话 / 任务 / 记忆 / 能力」四格（用户 2026-11-22 逐字裁定，不动）。「能力」tab 内的卡片格按 §3.3 的裁定重排。

---

## 4. 桌面端接 astryx

### 4.1 事实核实（当天实测，非文档转述）

| 事实 | 值 | 对我们的含义 |
|---|---|---|
| npm 最新版 | `@astryxdesign/core@0.7.17`（2026-11-22） | **仍是 0.x beta** ⇒ 锁版本，不追 latest |
| 许可 | MIT | 可用 |
| peer deps | `react ≥19`、`react-dom ≥19`、`@stylexjs/stylex ^0.19` | 我们 React 19.1 ✅ |
| 交付方式 | **预编译 CSS**（`astryx.css` 314 KB ＋ `reset.css` ＋ `theme.css`） | **不需要构建插件** ⇒ 不动 Vite/PostCSS 管线 |
| Tailwind 桥接 | `@astryxdesign/core/tailwind-theme.css`（**Tailwind v4 语法**：`@theme reference inline`） | 我们实为 **Tailwind 4.3.5** ⇒ 直接可用（⚠️ 仓根 AGENTS.md 写「3.4」已过期） |
| 主题挂载 | `<html data-astryx-theme="neutral">` ＋ `data-theme="light|dark"` | 我们的 `themeStore` 已经在写 `<html>` 内联 CSS 变量 ⇒ **落点吻合**，只需多写两个属性 |
| CSS 能力 | `@scope` / `light-dark()` / `@layer` | WebView2 147 ⇒ 全支持 |
| 组件覆盖 | 179 个导出子路径（150+ 组件） | 含 **Chat 族**（`ChatLayout`/`ChatComposer`/`ChatComposerInput`/`ChatMessage`/`ChatMessageBubble`/`ChatToolCalls`/`ChatSystemMessage`/`ChatMessageList`）—— 对话是我们的主干 |
| 导航组件 | `SideNav`（`SideNavSection`/`SideNavItem`/`SideNavHeading`/`collapsible`/`resizable`） | 与我们的「四段 + 折叠 + 窄屏收成 rail」几乎逐项对上 |
| 主题模型 | `--color-accent: light-dark(#1b1b1b, #f1f1f1)` | **与我们的硬规则②「主色是反色」同构** ⇒ 天然不冲突 |
| 主题可覆盖 | `defineTheme()`：token 覆盖 ＋ 组件级覆盖 ＋ 自定义 variant | 我们的「主题色是用户可覆盖的槽位」可以用它原生实现，不必再自己造 |

### 4.2 对齐点与冲突点

**对齐**（我们的视觉语言能落进去）：
- 基底无彩 ⇒ astryx neutral 主题本身是「restrained warm grays」；
- 主色是反色 ⇒ `--color-accent` 已经是这个语义；
- 三层语言（Umbra/Penumbra/Caustic）⇒ astryx 有 `--color-background-surface/body/card`（Umbra）、`--color-overlay`（Penumbra）、`--color-info/success/warning/error`（Caustic 状态色）。

**冲突**（要我们自己裁）：
- **玻璃（Penumbra 的模糊层）astryx 没有等价物** ⇒ 我们的 `.glass` / `GlassCard` 保留，但改写成只引用 astryx token ⇒ 两端玻璃仍是各自实现（根因 ⑥ 不会因为换库而消失）。
- astryx 用 **Figtree** 字体 ⇒ 中文界面要落到系统字体栈（我们的 `--font-family-body` 得带中文回退）。
- astryx 的 `radius-chat: 28px` 与我们的气泡圆角要对齐。

### 4.3 分批计划

| 批 | 内容 | 验证方式 | 风险 |
|---|---|---|---|
| **B0 尖峰** | **✅ 已做**（2026-11-26）：仓外隔离工程装 astryx ＋ 渲染一个「Shadow 外壳」原型 ⇒ 工程已入仓 `tools/astryx-spike/`（可复跑），截图 `captures/astryx-spike/b0-{dark,light}.png` | **已取**：构建 **EXIT=0**（4126 模块／CSS 347 KB／JS 833 KB gzip 265 KB）＋ **暗色渲染✔** ＋ **亮色渲染✔** ＋ **Tailwind v4 桥接✔**（混用的 `p-4 / bg-surface / border-border` 全部生效） | 零（仓外，桌面端源码零改动） |
| **B1 主题层** | 引入三个 CSS ＋ `Theme` provider ＋ `data-astryx-theme`/`data-theme`；用 `defineTheme()` 把 Shadow 的 accent（反色）与 token 值覆盖进去；**`design-tokens.json` 改为由 astryx 主题反向投影** | 主题层单测 ＋ 亮/暗两态截图对撞 | 低 |
| **B2 外壳** | 侧栏换成 `SideNav`（四段 ＋ 折叠 ＋ 窄屏 rail ＋ `resizable`）；`Layout` → `AppShell` | 侧栏高亮判据 ＋ 窄屏（`max-lg`）判据 | 中（高亮/折叠状态要重写） |
| **B3 UI 原语** | 见下方 §4.3.1 的**三分类表**（「25 个逐个换」不能照字面做） | 每换一格跑既有 vitest ＋ 委托探针 | 中 |
| **B4 对话页** | `ConversationPage` 用 `ChatLayout`/`ChatComposer`/`ChatMessage`/`ChatMessageBubble`/`ChatToolCalls` 重写外壳（**内部逻辑不动**） | 既有对话判据 ＋ 真机截图 | 中高（对话是主干，回归面最大） |
| **B5 清债** | 中性色阶归零（**已做**）＋ hex **按文件登记棘轮**（已做）＋ 死代码（`LocalEnginePanel`/`HfTokenSettings` 零挂载、移动端 `status_indicator`/`loading_shimmer` 零调用） | 新闸 `tests/styles/designTokens.test.ts`（5 格） | 低（但工作量大） |

### 4.3.1 B3 的三分类（2026-11-27 实测；**2026-11-29 订正：三格已被「保 API 委托」破掉**）

**先把「25 个原语」按真实调用量与可替换性分开** —— 不分就一定会写出「换了 3 个却说换完了」或者「为了换完而破坏语义」两种假话。

⚠️ **第一版判据的错误**：它把「换」理解为**直接替换**（调用点改写成 astryx 的 API）。
D1–D3 证明还有第二种路径：**保 API 委托** —— wrapper 收下我们原有的 props，
本体换 astryx，视觉逐字钉回（astryx 的 StyleX 原子类是无层 ID 级 specificity，
工具类压不过 ⇒ 无层＋`!important` 几何钉 —— 同「规则在 ≠ 规则生效」那一族）。
于是 `Button`/`Badge`/`Card` 不是「不能换」，是「**不能照字面换，可以委托换**」。

#### ✅ 能换（保 API 委托，调用点零改动）——**已做 5 格**

| 原语 | 调用点 | 已做 ＋ 真渲染读数 |
|---|---|---|
| `EmptyState`（桌面） | 6 | ✓ 委托 astryx `EmptyState`＋`Button` |
| `EmptyState`（移动） | 8 | ✓ 委托 `AstryxEmptyState`（真机 MIX4 两向明暗验过） |
| `Separator`（桌面） | 5 | ✓ 委托 astryx `Divider` |
| `Button`（桌面，**D1**） | **129+** | ✓ CVA 全量透传 ＋ 内层 span 压平（`.astryx-button` 无层钉）；真渲染 98×40 逐字 |
| `Badge`（桌面，**D2**） | **82** | ✓ 9→5 语义映射（destructive→error、accent→purple…）＋ CVA 全量覆盖；真渲染明暗两向几何逐字；**StatusBadge／PriorityBadge 骑在它上**（委托判据已钉） |
| `Card`（桌面，**D3**） | 45 | ✓ 根换 astryx `Card`（**transparent 壳**＋padding 0：背景语义完全住在我们这层）＋ 无层钉 padding/overflow；组合族（Header/Title/…）照旧；真渲染 light＋dark 逐字段＝baseline（radius 16／border 1px／glass bg／backdrop blur(20px) saturate(1.4)／overflow visible／padding 0） |

#### ⛔ **不能换**（不是难，是换了会丢语义／让闸红）

| 原语 | 调用点 | 为什么不能换 |
|---|---|---|
| `Loading`（桌面） | 5 | 判据钉着 `svg` ＋ `animate-spin`；astryx `Spinner` 渲染 `span` ⇒ ⇒ **这是正当的视觉契约，不是过期断言** |
| **`GlassCard`（移动）** | **21** | 它是**半影层（玻璃）的唯一载体**（模糊＋玻璃强度可调＋辉光信号）；astryx `Card` 是**实心卡**、没有模糊 ⇒ ⇒ 换掉会**直接让跨端闸红**（`check-agent-surface.mjs` 有一条「移动端 GlassCard 缺少 `BackdropFilter`（半影层）」）⇒ ⇒ 这条闸本身就是「玻璃语义必须两端对等」的守卫 |
| `GlassAppBar`／`GlassButton`（移动） | 5／4 | 同属玻璃家族，同上 |
| `Select`／`Dialog`／`AlertDialog`／`Tabs`（桌面） | 3／8／1／2 | 本体是 **Radix**（portal／焦点管理／键盘语义）；astryx 的 `Selector`/`Dialog` 是另一套 DOM＋行为契约，我们的判据钉着 Radix 的 DOM 形状 ⇒ 换 =  redesign，不是委托 |
| `Input`／`Textarea`（桌面） | 22／4 | astryx 的 Field 家族（`TextInput`/`TextArea`）**label 是 always-rendered 的语义位**，而我们的 `Input` 是自定义复合体（optional label＋icon 定位＋error＋hint）⇒ 委托会引入 wrapper DOM ⇒ 布局回归面 22 个文件 ⇒ **要换需专门一刀**（先定 label 语义映射），不是顺手委托 |
| `Progress`（桌面） | 3 | astryx `ProgressBar` **强制 `label: string`**（a11y 契约），我们没有 label 概念 ⇒ 硬塞 label ＝ 假语义 |
| `Label`／`Modal`／`Alert`（桌面） | 11／5／2 | astryx 没有对应原语（无 standalone `Label`；`Modal` 语义住在 Dialog/BottomSheet/Drawer，与我们的自有 overlay 不同族；无 `Alert`）⇒ **没有可委托的本体** |

#### 🗑️ 零调用（是 **B5 的死代码债**，不该在 B3 里花时间）

桌面：`AlertDialog`、`IconPlaceholder`、`Questionnaire`、`Skeleton`、`Textarea`
移动：`status_indicator.dart`（`StatusIndicator` 零调用 —— 测试里提到的
`AgentStatusIndicator` 是 **A2UI 目录的组件名**，不是这个类）、`loading_shimmer.dart`（近零，只有自己的 `ShimmerList` 在用）

⇒ ⇒ **给零调用的组件换底层 = 0 产品收益**；它们的正确处置是「删还是留」（**产品决定，不许猜**），不是 B3。

**结论**：B3 的**可换上限很小**（桌面 2 格 ＋ 移动 1 格）。这不是偷懒，是三个硬事实叠出来的：
① astryx 的 API 形状与我们的调用点不同（`label` vs children、单卡 vs 卡族、5 variant vs 9 variant）；
② 有两条**既有判据**在保护我们自己的视觉语义（`svg`＋`animate-spin`、`BackdropFilter`）；
③ 25 个里 7 个零调用。

**B0 的三条结论（别外推）**：
1. **「主色是反色」是 astryx 的原生语义** —— 上游 `--color-accent: light-dark(#1b1b1b,#f1f1f1)` ⇒ ⇒ 暗色下是光、亮色下是影 ⇒ ⇒ 与我们的硬规则②**天然一致**，不需要额外实现；
2. **不需要动构建管线** —— 预编译 CSS ＋ `@layer` 顺序（`reset` → `astryx-base` → `astryx-theme`），Tailwind 4 的 `@layer` 声明照抄官方配方；
3. **中文不用额外处理** —— 上游字体是 Figtree，浏览器回落系统字体栈后中文正常。

**B0 没有证明的**（不许外推）：❌ 桌面端源码零改动 ⇒ ⇒ 不许说「桌面端已经用上 astryx」；❌ 移动端那一侧还没验；⚠️ `ChatToolCalls` 默认只显示**当前在跑**的那条 ⇒ ⇒ B4 要核对既有 `ToolCallMessageCard` 的完成态语义；⚠️ JS 833 KB（gzip 265 KB）桌面端可接受，但**移动端不可能照搬**（那是 React 产物）。

**不做**：不引入 `@astryxdesign/build`（StyleX 源码构建路径）⇒ 保持预编译 CSS 路线，构建管线零改动。

### 4.4 token 投影方案（关键决策点）

现在的真相源是 `design-tokens.json`；接了 astryx 之后有两个候选：

- **甲：astryx 主题当真相源** ⇒ `design-tokens.json` 反向生成；两端吃 astryx 默认值。代价：**丢掉我们自己的 Umbra/Penumbra/Caustic 语义**，且「主题色是用户可覆盖的槽位」要靠 `defineTheme` 重做。
- **乙（推荐）：`design-tokens.json` 仍是真相源** ⇒ 桌面端用 `defineTheme()` 把我们的值覆盖进 astryx 主题；移动端同样覆盖进 Flutter 侧。**astryx 只当「组件词汇表 ＋ token 命名空间」**，不当数值来源。

乙的理由：① 符合仓里已有的「`design-tokens.json` 是设计数值的唯一真相源」契约；② 符合仓里已有的裁定「统一 ≠ 两端长得一样，统一的是语言（色彩语义／节奏／命名／能力语义），不是像素」；③ 两端本来就各有实现（CSS 变量 vs Flutter `ThemeExtension`），共用一份数值最省事。

---

## 5. 移动端 Flutter 侧

### 5.1 社区调研结论（GitHub 全量检索，2026-11-26）

| 仓库 | 星 | 许可 | 规模 | 活跃度 | 判决 |
|---|---|---|---|---|---|
| **JayashBhandary/astryx_ui** | 10 | MIT ＋ 完整 Meta NOTICE（逐项列出派生自上游的材料） | **136 组件 / 79 测试 / 11 个 chat 组件 / 零 Material 依赖 / 8 主题 / 依赖仅 4 个** | 2026-08-09 建，**2026-11-21 仍在更新**，pub.dev `0.0.8-dev`（自认 pre-alpha） | **唯一可用** |
| Stanley-blik/astryx_flutter | 1 | MIT | melos 骨架，**21 个 dart 文件** | 2026-07-19 停更，未上 pub.dev | 空壳 |
| kimsemi-home/astryx_flutter | 0 | MIT | 337 KB | 2026-07-15 同日创建 | 实为另一产品（带 REST/GraphQL/SSE 传输层） |

另有非 React 端口：**astryx-svelte**（两个）、**astryx-vue**、**astryx-swift** ⇒ **「把 astryx 移植到别的栈」是被社区验证过的常规动作**。

**`astryx_ui` 真伪核验**（已克隆验）：
- **token 逐值对上上游**：`--color-background-body: light-dark(#f1f1f1,#1b1b1b)`、`--color-accent` 的 `#1b1b1b/#f1f1f1` 全对；
- **但它跟随上游 0.3.0**（NOTICE 明写 `Version tracked: 0.3.0`）⇒ `--color-accent-muted` 还是 `#f1f1f1/#262626`，上游 0.7.17 已改成 `#d4d4d4/#474747` ⇒ **落后 5 个月**（npm 上 0.3.0 仍在，可钉）；
- **零 Material**：所有组件只用 `flutter/widgets` ⇒ 视觉与现在的 Material 应用**不是同一套底**（这是特性也是成本）；
- 兼容我们的移动端：Dart `>=3.9.0 <4.0.0` vs 我们 `^3.13.0` ✅；Flutter `>=3.35` vs 我们 3.47.8 ✅。

### 5.2 三条路线

| 路线 | 做法 | 成本 | 风险 |
|---|---|---|---|
| **甲：两端钉上游 0.3.0** | 桌面端也用 `@astryxdesign/core@0.3.0` | 最低（token 按构造一致） | 放弃 0.4~0.7 的新组件（含 Chat 族的成熟度） |
| **乙（推荐）：两端 token 由 `design-tokens.json` 驱动** | 桌面 0.7.17 ＋ 移动 `astryx_ui`，**两端数值都从我们自己的 token 文件覆盖** | 中（多一层投影） | 要维护投影；两端上游版本不同 ⇒ **默认主题值不可信，必须逐值覆盖** |
| **丙：自己写 Flutter 组件层** | 只共享 token 与交互规范 | 最高 | 社区那份可作对照实现，重复造轮子 |

### 5.3 `astryx_ui` 的风险清单（采用前必须验）

1. **pre-alpha API 会变** ⇒ 锁版本 + 记上游来源；不要直接 `pub add` 不锁。
2. **零 Material** ⇒ 现有移动端是 Material 底 ⇒ 混用要验 `ThemeData`／`MediaQuery`／`Localizations` 的边界（尤其 `AppLocalizations` 与 astryx 自己的 i18n 层）。
3. **上游版本落后 5 个月** ⇒ 组件 API 与桌面端不同源 ⇒ **两端同名组件的 prop 可能不对齐**。
4. **许可干净**（MIT ＋ NOTICE 完整）⇒ 法律上无障碍，但**NOTICE 要随分发带**。

---

## 6. 闸的改动清单（本设计要落地成机器可判的东西）

| 规则 | 判什么 | 严重级 |
|---|---|---|
| **C1 canonical 一致** | 同一能力的两端路径必须等于 `canonical`（端侧专属除外） | 阻断 |
| **C2 形态一致** | 同一能力的 `form` 两端必须相同（`page`/`tab`/`section`/`embedded`） | 阻断 |
| **C3 别名必须真在** | 声明了 `aliases` 就必须在代码里存在 | 阻断 |
| **C4 死页面** | 页面文件存在但无路由 ＋ 无入口 ⇒ 提示（点名文件） | 提示 |
| **C5 零原始色阶** | 两端源码里 `bg-gray-*`/`text-slate-*` 等原始色阶 class 计数为 0 | 提示→阻断 |
| **C6 玻璃对等** | 已有：桌面 `.glass` 存在 ＋ 移动 `BackdropFilter` 存在 | 已有（阻断） |

**C1/C2 是这套设计的牙齿**：没有它们，`/models` 与 `/manage/models` 会重新长出来。

---

## 7. 未决与不许说的话

### 未决（需要拍板）
1. **移动端 Flutter 路线**：甲 / 乙 / 丙（§5.2）。
2. **桌面端 astryx 深度**：B1~B5 全做，还是先做 B1+B2。
3. **路由是否统一命名**（§3.2 的重定向批次）：动深链，需要确认。
4. **桌面端会话历史**：提成独立页，还是明确裁定为「内嵌形态」并写进契约。

### 不许说的话
- ❌ 不许说「两端统一了」—— 统一的是**语言**（token 命名、能力 id、路由规范），不是像素（玻璃层两端仍是 CSS 模糊 vs `BackdropFilter`）。
- ❌ 不许说「astryx 让界面更好看了」—— 它给的是**组件词汇表**，好不好看要靠 B3/B4 的真实渲染对撞。
- ❌ 不许把 `astryx_ui` 说成「官方 Flutter 版」—— 它是**社区独立实现**，跟随上游 0.3.0，pre-alpha。
- ❌ 不许说「闸绿了所以路由没问题」—— 现在的闸**根本没判** canonical 一致性。

### 仍然欠着的（承前）
- 独立颞叶没有 SSE 路由 ⇒ 流式腿不逐字流式。
- 移动端真机 UI 验收仍欠。
- 两端页面的**视觉对撞**（真渲染截图差分）工具链仍欠 ⇒ §4 的每一批都需要它，本设计不假装已经有了。
