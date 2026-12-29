# 桌面端浮层阴影 —— 单一来源那一刀（2026-12-24）

> 事项：**shadow 桌面端菜单与滚动条**
> 用户原话：「这个菜单还有阴影这个bug修复好久了到现在都没有完全修复」
> 工作树：`C:\Projects\iBLOC\shadow\.worktrees\feat-menu-shadow-single-source-20261224`
> 分支：`feat/menu-shadow-single-source-20261224` ｜ 基点：master `8f9ab280`
> 机器判据：`scripts/check-desktop-overlay-surface.mjs`（R1–R16）
> 真渲染取证工具：`shadow-desktop/scripts/capture-overlay-shadow-matrix.mjs`
> 上一刀的穷举盘点：`docs/architecture/2026-12-20-desktop-menu-overlay-inventory.md`
> （本文件**引用**它，不重复抄它那份清单）

---

## 0. 结论（先写结论）

1. **根因不是「某一处写错」** —— 是三件事**同时**成立：
   ❶ 投影有**三个出处**（`styles/menus.css` ／ `index.css` ／ Tailwind 的 `shadow-overlay` 工具类）；
   ❷ 同一个令牌有**两种拼法**（直引用 ＝ 3 段；Tailwind 包装成 `--tw-shadow` ＋ 四道透明层 ＝ **7 段**）；
   ❸ 一个浮层有**两个盒子**（astyx 的包裹层 `.astryx-popover` 自画底色 ＋ **12px 圆角**，
   而画投影的是内层 `[role=menu]` ＝ **10px 圆角**）。
2. **观感来源是「错位」，不是「太重」** —— 真渲染量到：四角上投影比面板边**内缩 2px**
   ⇒ ⇒ 看着像「面板外面还套了一圈多余的影」⇒ ⇒ 这就是「菜单还有阴影」。
3. **修法**（三个动作，各自有闸钉着）：
   · 投影**全仓只剩一条声明**（新文件 `shadow-desktop/src/styles/overlays.css` ①），取值只有 `--shadow-overlay`；
   · Tailwind 的 `shadow-overlay` 工具类**整族撤掉**（刻度里删 `overlay` 档 ＋ 三个调用点改挂表面类）；
   · 包裹层**不许画表面**（连底色／圆角／内边距一起归零）⇒ ⇒ **一个浮层只画一个盒子**。
4. **闸**：既有 `check-desktop-overlay-surface.mjs` 从 13 族扩到 **16 族**
   （新 **R14** 投影只有一个出处 ／ **R15** 浮层档只有一个拼法 ／ **R16** 一个浮层只画一个盒子），
   变异用例 **50/50 被抓住**；真树三段探针「打坏 ⇒ EXIT=1 ／还原 ⇒ EXIT=0」两段日志齐全。
5. **真渲染取证**（同一台仪器）：before **36 条违规** ⇒ after **0 条**。
6. **不越界的部分**：令牌规格（浮层档轻重）**一个字没改** —— 那是 `design-tokens.json` ＋ 规格书 ＋ 闸 R11
   三方钉死的事，改它要三处一起动，不归这一刀。

---

## 1. 浮层清单（穷举 · 逐处 file:line）

口径：`shadow-desktop/src/**` 全量扫描 ＋ 真渲染逐面读 computed `box-shadow` / 圆角 / 底色 / z-index。

| # | 浮层面 | 原语（组件库） | 表面类 | 表面类挂载处 | **改前**阴影来源 | **改后** | 圆角 | 层叠 z-index | 改前实测 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 下拉菜单 | astryx `DropdownMenu`（`ui/dropdown-menu.tsx:11`） | `.menu-surface` | `ui/dropdown-menu.tsx:124` | `styles/menus.css:70` 的一条 `var(--shadow-overlay)` **＋ 包裹层自画底色/12px 圆角** | `styles/overlays.css:47-51`（唯一声明） | 10px（`--menu-surface-radius`） | 顶层 popover（auto） | 3 段 ＋ 包裹层双盒 |
| 2 | 右键菜单 | astryx `ContextMenu`（`ui/context-menu.tsx:11`） | `.menu-surface` | `ui/context-menu.tsx:112` | 同上（这一面**没有**包裹层画表面） | `styles/overlays.css:48` | 10px | auto | 3 段，一致 |
| 3 | 子菜单 flyout | astryx `DropdownMenuSubMenu`（内部画，**无类名钩子**） | 结构兜底 `[popover] > [role='menu']` | —（无钩子可挂） | `styles/menus.css:70` | `styles/overlays.css:49` | 10px | auto | 3 段，一致 |
| 4 | 下拉选择 | Radix `Select`（`ui/select.tsx:2`，**唯一保留的 Radix 包**） | `.menu-surface` | `ui/select.tsx:130` | `styles/menus.css:70` **＋ 调用点自挂 Tailwind `shadow-overlay`**（两种拼法叠在一起） | `styles/overlays.css:48` | 10px | z-50 | 3 段（工具类被同一把尺盖住） |
| 5 | 对话框 | astryx `Dialog`（`ui/dialog.tsx:2`） | `.dialog-surface` | `ui/dialog.tsx:188` | `index.css:288` 单独一条声明 | `styles/overlays.css:50` | 16px | 顶层 `<dialog>` | 3 段，一致 |
| 6 | 确认框 | astryx `AlertDialog`（`ui/alert-dialog.tsx:2`） | `.dialog-surface` | `ui/alert-dialog.tsx:137` | 同上 | `styles/overlays.css:50` | 16px | 顶层 | 3 段，一致 |
| 7 | PWA 安装横幅 | 自绘（豁免名单 `ALLOWED_CUSTOM_OVERLAYS`） | `.overlay-surface` | `components/PWAInstallPrompt.tsx:79` | **Tailwind `shadow-overlay` 工具类** ⇒ 7 段 | `styles/overlays.css:47` | 16px | z-50 | **7 段** |
| 8 | 对话页复制结果浮条 | 自绘 toast | `.overlay-surface` | `pages/ConversationPage.tsx:2132` | **Tailwind `shadow-overlay` 工具类** ⇒ 7 段 | `styles/overlays.css:47` | 14px | z-[60] | **7 段** |
| 9 | 存储迁移维护态模态 | astryx `Dialog`（`purpose="required"`） | `.dialog-surface`（原语加） | `components/settings/StorageMigrationDialog.tsx:77` | **调用点自挂 Tailwind `shadow-overlay`** ⇒ 7 段 | 同上（调用点**零**投影类） | 16px | 顶层 | **7 段** |
| 10 | 启动画面退场层 | 自绘（`pointer-events:none`） | 无（不进浮层档） | `components/StartupScreen.tsx` | 零投影 | 零投影 | — | — | 0 |

**令牌真身**：`shadow-desktop/src/styles/tokens.css:54-59`（亮）与 `:111-114`（暗）
⇒ `--shadow-overlay: var(--shadow-elevation-lg), inset 0 0 0 var(--shadow-overlay-edge-width) var(--shadow-overlay-edge)`。
**astyx 的第二套阴影名**：`shadow-desktop/src/styles/astryxTheme.ts:107-109`（`--shadow-low/med/high` 别名接到 elevation 档）。

**不在本刀范围（如实登记）**：

| 面 | 归属 | 依据 |
|---|---|---|
| OpenUI Devtools 调试面板（`<aside role=dialog>`，z=2147483647，内联写死 `rgba(0,0,0,0.16) 0px 10px 36px 0px, rgba(0,0,0,0.06) 0px 0px 0px 1px`） | **dev-only，不在产品面** | 真渲染读到 `font-family: "OpenUI Devtools Inter"` ＋ 内联样式；来源包 `@openuidev/devtools@0.3.2`（`react-lang` 的传递依赖）README 逐字写「renders nothing in production builds (`NODE_ENV === "production"`)」 |
| 侧栏／设置页侧栏（`Layout.tsx:145`、`SettingsPage.tsx:196`） | 不是浮层 | 是布局容器（`glass` 半影），不是覆盖在内容上的浮层面 |

---

## 2. 真机取证矩阵（真实浏览器渲染，不是只读代码）

台架：`shadow-desktop/scripts/menu-overlay-harness/harness.tsx`（A 组，产品原语＋产品类名逐字）
＋ 真实应用页面（B 组，vite dev ＋ 替身大脑 ＋ 真实路由）。
工具：`shadow-desktop/scripts/capture-overlay-shadow-matrix.mjs`（Playwright Chromium 1255 真渲染）。

### 2.1 A 组：台架 9 类面 × 明暗（11 步 × 2 ＝ 22 步）

| 步 | 面 | 截图（`captures/menu-shadow-20261224/{before,after}/`） |
|---|---|---|
| ① | 下拉菜单（astyx） | `harness-{dark,light}-01-dropdown.png` |
| ② | 子菜单 flyout | `harness-{dark,light}-02-submenu.png` |
| ③ | 右键菜单 | `harness-{dark,light}-03-contextmenu.png` |
| ④ | 下拉选择（Radix Select） | `harness-{dark,light}-04-select.png` |
| ⑤ | 对话框 | `harness-{dark,light}-05-dialog.png` |
| ⑥ | 确认框 | `harness-{dark,light}-06-alertdialog.png` |
| ⑦⑧ | 两个 toast（产品类名逐字） | `harness-{dark,light}-07-toasts.png` |
| ⑨ | 同一枚下拉菜单 × 四种页面上下文 | `harness-{dark,light}-08-context-{1,2,3,4}.png` |

### 2.2 B 组：真实应用页面（明暗各 5 步 ＝ 10 步）

| 步 | 页面/面 | 截图 |
|---|---|---|
| ① | `/chat` 新建会话菜单（astyx 下拉） | `app-{dark,light}-01-chat-dropdown.png`（＋ `-crop.png` 裁切） |
| ①b | `/chat` 渲染档下拉（第二处 astryx 菜单） | `app-{dark,light}-01b-chat-render-tier.png` |
| ② | `/memory` 维度筛选（Radix Select） | `app-{dark,light}-02-memory-select.png`（＋ `-crop.png`） |
| ③ | `/logs` 来源筛选（Radix Select） | `app-{dark,light}-03-logs-select.png`（＋ `-crop.png`） |
| ④ | `/settings` 全局错误对话框（组件库对话框族） | `app-{dark,light}-04-settings-dialog.png`（＋ `-crop.png`） |

> ⚠️ **2026-12-27：①b 这一面撤了** —— 主界面那枚「完整 OpenUI」渲染档芯片／按钮
> 删掉（用户逐字）⇒ ⇒ ①b **不再存在** ⇒ ⇒ 工具里那一段也一并撤了 ⇒ ⇒ B 组现在
> 每主题 **4 步**（明暗各 4 ＝ 8 步）。**上面那张表是 2026-12-24 那天的记录，不改写。**

### 2.3 逐张标注：改前 vs 改后（同一台仪器）

| 量到的读数 | before（master `8f9ab280`） | after（本刀） |
|---|---|---|
| 台架 11 步 × 明暗 ＝ 22 步 ＋ 真页面 10 步 ＝ **32 步** | **36 条违规** | **0 条违规**（EXIT=0） |
| ❶ 包裹层仍画底色 | **14 条**（暗色 `rgb(17,17,19)` ／ 亮色 `rgb(255,255,255)`） | 0（`rgba(0,0,0,0)`） |
| ❷ 包裹层仍画 12px 圆角 | **14 条** | 0（`0px`） |
| ❸ 表面投影不是浮层档（7 段 Tailwind 拼法） | **8 条**（两个 toast × 4 步 × 明暗） | 0（3 段，与菜单面逐字同源） |
| 菜单面实测投影（暗） | `rgba(0,0,0,0.18) 0px 2px 6px 0px, rgba(0,0,0,0.24) 0px 24px 48px -12px, rgba(255,255,255,0.12) 0px 0px 0px 1px inset`（3 段） | 同上（3 段，一字未变） |
| 菜单面实测投影（亮） | `rgba(0,0,0,0.05) 0px 2px 6px 0px, rgba(0,0,0,0.1) 0px 24px 48px -12px, rgba(0,0,0,0.06) 0px 0px 0px 1px inset`（3 段） | 同上（3 段，一字未变） |
| toast 实测投影 | 4 道透明层 ＋ 上面那 3 段（**7 段**） | 3 段（与菜单面**逐字同源**） |
| 命中规则（归因） | 菜单面 → `.menu-surface, [popover] > [role="menu"]`；对话框 → `.dialog-surface`；toast → **无 CSS 规则命中**（Tailwind 产物） | 全部 → `.overlay-surface, .menu-surface, [popover] > [role="menu"], .dialog-surface`（**同一条**） |

### 2.4 角部裁切（四倍放大，肉眼可判）

`captures/menu-shadow-20261224/corners/corner-{dark,light}-{BEFORE,AFTER}.png`
⇒ BEFORE 的四角能看见**多余的一圈弧线**（包裹层那 12px 圆角的边）；
⇒ AFTER 只剩**一道轮廓**（面板边与投影边同一个盒子）。

---

## 3. 根因（三层）

### ❶ 三个出处 ⇒ 每迁一次组件库就掉一处

| 出处 | 文件:行 | 覆盖的面 |
|---|---|---|
| A | `shadow-desktop/src/styles/menus.css:70` | 菜单族（下拉／右键／子菜单／下拉选择） |
| B | `shadow-desktop/src/index.css:288` | 对话框族 |
| C | Tailwind 刻度 `shadow-desktop/tailwind.config.ts` 的 `overlay: "var(--shadow-overlay)"` | 两个自绘浮条 ＋ 维护态模态的调用点 |

⇒ ⇒ 前两把刀各自补了一处（`2ae675dd` 收三处旁支浮层、`635437de` 阴影归位），
⇒ ⇒ 每一次组件库迁移（`e9bf7e2f`）都把某个出处重新露出来 ⇒ ⇒ **永远修不完**。

### ❷ 两种拼法 ⇒ 同一个令牌算出两个值

Tailwind 的 `shadow-overlay` 会把同一个令牌包成 `--tw-shadow` ＋ 四道透明层
（inset／ring／ring-offset）⇒ ⇒ 实测**同一个令牌**：菜单面 **3 段**、浮条 **7 段**。
值一样、拼法不同 ⇒ ⇒ 审一遍代码看不出差别，**只有真渲染才量得到**。

### ❸ 两个盒子 ⇒ 投影与面板边对不齐（**观感的真正来源**）

astyx 的下拉菜单是**两层盒子**：

· 包裹层 `.astryx-popover`：底色 `hsl(--popover)` ＋ **圆角 12px**（组件库自己的表面样式）
· 内层 `[role=menu]`：底色 ＋ **圆角 10px** ＋ 投影

⇒ ⇒ 看得见的**面板边**是 12px 那一层，画**投影**的是 10px 那一层
⇒ ⇒ 四个角上**投影比面板内缩 2px**
⇒ ⇒ 看着像「面板外面还套了一圈多余的影」⇒ ⇒ **这不是投影太重，是错位**。

⇒ ⇒ 上一刀（2026-12-18）只把包裹层的**阴影**清零（`box-shadow: none`），
⇒ ⇒ **底色与圆角留着** ⇒ ⇒ 错位一直在 ⇒ ⇒ 用户看到的一直是「还有阴影」。

---

## 4. 统一修法（逐文件）

### 4.1 新增：`shadow-desktop/src/styles/overlays.css`（**全仓唯一的投影出处**）

```css
/* ① 投影 —— 全仓唯一的声明出处 */
.overlay-surface,
.menu-surface,
[popover] > [role='menu'],
.dialog-surface {
  box-shadow: var(--shadow-overlay) !important;
}

/* ② 包裹层 —— 不许画表面（一个浮层只画一个盒子） */
.astryx-popover {
  background: transparent !important;
  border-radius: 0 !important;
  padding: 0 !important;
  box-shadow: none !important;
}
```

⚠️ 必须**无层 ＋ `!important`**：astyx 的原子类（StyleX）是**运行时注入**的无层样式
⇒ ⇒ 有层规则压不过它 ⇒ ⇒ 同为无层时按源码顺序，而运行时注入的 `<style>` 在我们这份之后 ⇒ ⇒ 只能靠 `!important`。

### 4.2 逐文件改动（12 个已跟踪文件 ＋ 2 个新文件）

| 文件 | 改了什么 |
|---|---|
| `shadow-desktop/src/styles/overlays.css`（新） | ① 唯一投影声明 ＋ ② 包裹层不许画表面 |
| `shadow-desktop/src/index.css` | 加 `@import './styles/overlays.css';`（**在 astryx 三份 CSS 之后**）｜删掉旧的 `.astryx-popover { box-shadow: none !important; }`｜`.dialog-surface` 去掉 `box-shadow` 行（留注释指向新出处） |
| `shadow-desktop/src/styles/menus.css` | `.menu-surface` 去掉 `box-shadow` 行（几何仍归这里） |
| `shadow-desktop/src/components/ui/select.tsx` | 类串去掉 `shadow-overlay`（保留 `menu-surface`） |
| `shadow-desktop/src/components/settings/StorageMigrationDialog.tsx` | 去掉调用点自挂的 `shadow-overlay`（表面类由原语加） |
| `shadow-desktop/src/components/PWAInstallPrompt.tsx` | `shadow-overlay` → `overlay-surface` |
| `shadow-desktop/src/pages/ConversationPage.tsx` | `shadow-overlay` → `overlay-surface`（复制结果浮条） |
| `shadow-desktop/tailwind.config.ts` | 从 boxShadow 刻度里**删掉 `overlay` 档**（附注释：想要浮层档就挂表面类） |
| `scripts/lib/desktop-overlay-surface-registry.mjs` | 族数 13→**16** ＋ 新增 `RULE_FAMILY_IDS`（族数的**真源**）＋ 新增 `OVERLAYS_CSS`／`OVERLAY_SURFACE_CLASSES`／`OVERLAY_SURFACE_STRUCTURAL`／`OVERLAY_WRAPPER_CLASS`／`FORBIDDEN_OVERLAY_SHADOW_CLASS` |
| `scripts/lib/desktop-overlay-surface.mjs` | 新增 **R14**（投影只有一个出处）／**R15**（浮层档只有一个拼法）／**R16**（一个浮层只画一个盒子）｜R8(a) 改读 `overlays.css`（读不到＝判不了，不许当干净）｜R8(c) 改为「必须 `menu-surface` ＋ 禁 `shadow-*` 工具类」｜R11(a) 改为「菜单文件里不得再声明投影」｜`parseBoxShadowTable` 改为**先剥注释**（注释里的 `overlay: "var(--shadow-overlay)"` 曾被当成真档位 ⇒ ⇒ 闸误报）｜13 条新变异/正控并入普通跑｜判据族收集改成**清单驱动**（族数不许漂） |
| `scripts/check-desktop-overlay-surface.mjs` | 判据族文案补到 R16 ＋ 自检加一条「族数与 RULE_COUNT 一致」 |
| `scripts/lib/desktop-menu-library.mjs` | L4 锚点搬到 `overlays.css` ＋ 负控同步改 |
| `shadow-desktop/scripts/menu-overlay-harness/harness.tsx` | 加 ④⑤ 对话框/确认框、⑥⑦ 两个 toast（**产品类名逐字**）、⑧ 同一枚下拉菜单 × 四种页面上下文 |
| `shadow-desktop/scripts/capture-overlay-shadow-matrix.mjs`（新） | 真渲染取证工具：A 组台架 9 类面 × 明暗 ＋ B 组真实页面；逐面读 computed box-shadow ＋ 规则归因 ＋ 截图；EXIT 0/1 |

---

## 5. 防复发闸

### 5.1 读数（本机，工作树内）

| 闸 | 读数 |
|---|---|
| `node scripts/check-desktop-overlay-surface.mjs` | **EXIT=0** ｜ 扫描 509 个文件（502 ts/tsx ＋ CSS）｜ **16 族判据全过** ｜ **变异用例 50/50 被抓住** ｜ 内建阴影刻度来源＝实装的 `tailwindcss/theme.css`（8 档全对） |
| `node scripts/check-desktop-overlay-surface.mjs --self-test` | **EXIT=0** ｜ **52/52** 条（50 条变异/正控 ＋ 1 条「全部变异都被抓住」＋ 1 条「族数与 RULE_COUNT 一致（16/16）」） |
| `node scripts/check-desktop-menu-library.mjs` | **EXIT=0** ｜ 8 族（判据族文案 L1–L8）｜ 变异 12/12 被抓住 |
| `node scripts/check-desktop-menu-width.mjs` | **EXIT=0** ｜ 6 族 ｜ 真渲染量到 6 个菜单面（面宽 176／160／202／260／160／213px，全部 ≤ 侧栏 260px） |
| `node node_modules/typescript/bin/tsc --noEmit`（shadow-desktop） | **EXIT=0**（零错误输出）｜ 日志 `logs/menu-shadow-20261224/tsc-noemit.log` |
| 真渲染矩阵（`capture-overlay-shadow-matrix.mjs`） | before **36 条违规** ／ after **0 条**，EXIT=0 |

### 5.2 三族新判据盯的是**形状**，不是**点名**

| 族 | 名 | 判什么 | 变异用例（打坏 ⇒ 必须判红） |
|---|---|---|---|
| **R14** | 投影全仓只有一个出处 | `styles/overlays.css` ① 那条规则必须在；别处不许再出现 `box-shadow: var(--shadow-overlay)`；三个表面类 ＋ 结构兜底都必须落在那一条里 | 取值写死／整条没了／别的 CSS 再声明一次／源码行内 `boxShadow`／对话框那族没落进去／结构兜底没了 |
| **R15** | 浮层档只有一个拼法 | Tailwind 刻度里不许再有 `overlay` 档；产品源码里不许再出现 `shadow-overlay` 工具类 | 刻度里留着 overlay 档／源码里又用了工具类 |
| **R16** | 一个浮层只画一个盒子 | `.astryx-popover` 那条规则必须在，且**不许**画底色／圆角／投影／内边距 | 整条没了／还画底色／还画投影 |

⚠️ 前面的 R8／R11／R13 都是**点名**判据（盯某几处）—— 组件库一迁，名字就变了；
⇒ ⇒ **R14／R15／R16 盯的是「形状」** ⇒ ⇒ 不许再有第二个出处／第二种拼法／第二个盒子。

### 5.3 真树变异探针（两段日志齐全）

脚本：`C:\Projects\iBLOC\.local\logs\menu-shadow-20261224\mutation-probe-tree.mjs`
（在**真树**上改坏 ⇒ 跑闸 ⇒ 还原 ⇒ 再跑闸；每一段都落盘）。

| 探针 | 改坏什么 | 打坏 | 还原 | 日志 |
|---|---|---|---|---|
| ① | `overlays.css` 的投影取值写死（不再是令牌） | **EXIT=1** ｜ kind `overlay-shadow-not-token` | **EXIT=0** | `gate-probe-1-broken.log` ／ `gate-probe-1-restored.log` |
| ② | `PWAInstallPrompt` 挂回 `shadow-overlay` 工具类 | **EXIT=1** ｜ kind `overlay-surface-not-overlay-tier` ＋ `overlay-shadow-utility-duplicated` ＋ `overlay-shadow-forbidden-class` | **EXIT=0** | `gate-probe-2-broken.log` ／ `gate-probe-2-restored.log` |
| ③ | `menus.css` 里另写一份投影（第二处出处） | **EXIT=1** ｜ kind `menu-surface-shadow-duplicated` ＋ `overlay-shadow-second-source` | **EXIT=0** | `gate-probe-3-broken.log` ／ `gate-probe-3-restored.log` |

### 5.4 ⚠️ 这一刀顺手修掉的一处**读数漂移**

闸的 `RULE_COUNT` 我一度写成 **17**，而判据族实际是 **16** 个（13 ＋ 新增 3）
⇒ ⇒ 闸会打印「17 族判据全过」而实际只跑 16 族 ⇒ ⇒ **失败长得像成功**那一族。
⇒ ⇒ 修法不是把数字改对，而是**让数字不许漂**：
· 注册表新增 `RULE_FAMILY_IDS`（族清单 ＝ 族数的**真源**）；
· `runGate` 把判据族收成**清单驱动**（`families` 数组）⇒ ⇒ 每次跑都跟清单**对账**
　（族号逐字同序同数 ⇒ 对不上就抛错 ⇒ ⇒ **退出码 2「判不了」**）；
· 自检加一条「族数与 RULE_COUNT 一致（16/16）」。

---

## 6. 与「shadow 桌面端组件库统一」事项的分工边界

那一件事的目标是「让 astryx 成为桌面端默认组件库，并存的 Radix／shadcn 逐个原语盘清」。
本刀的目标是「让**所有浮层的投影**只有一个出处、只有一种拼法、只有一个盒子」。
⇒ ⇒ **两件事在同一个文件上会碰（`styles/menus.css`／`index.css`／`ui/*.tsx`），但目标不同。**

| 位置 | 归哪边 | 理由 |
|---|---|---|
| Radix `Select` → astryx 选单原语 | **组件库统一那边** | 那是「换底座」，本刀只管换完之后投影还走不走同一把尺 |
| `@radix-ui/react-scroll-area` 是否再引入 | **组件库统一那边** | 2026-12-15 已实读否决（强制 `scrollbar-width:none`） |
| 对话框／确认框的**底座** | **组件库统一那边**（已在 2026-12-20 迁到 astryx Dialog） | 本刀只在它们的表面类上加投影约束 |
| `ui/dropdown-menu.tsx`／`ui/context-menu.tsx`／`ui/select.tsx` 的**表面类挂载** | **本刀**（已落地 ＋ R11／R14 钉着） | 「同一把尺」是投影的形状问题，不是底座问题 |
| `styles/overlays.css`（新建）与三条新判据 | **本刀**（已落地） | 投影唯一出处是投影族自己的事 |
| Tailwind 刻度里 `overlay` 档的**去留** | **本刀**（已删） | 留着它就永远有第二种拼法 |
| 令牌规格（浮层档轻重） | **两边都不在这一刀** | 要 `design-tokens.json` ＋ 规格书 ＋ 闸 R11 三处一起动 |
| 其它组件（卡片／侧栏／玻璃层）的投影 | **组件库统一那边** | 不是浮层面 |

⇒ ⇒ **交接口径**：那边迁组件库时，**只要新原语仍然挂 `.menu-surface`／`.dialog-surface`／`.overlay-surface`**
⇒ ⇒ 或落在 `[popover] > [role='menu']` 这个结构兜底里 ⇒ ⇒ 投影就自动在唯一出处上；
⇒ ⇒ **不许新写 `box-shadow`、不许新挂 `shadow-overlay`** ⇒ ⇒ R14／R15 立刻会红。

---

## 7. 未测项（如实列出）

| 项 | 状态 | 原因 |
|---|---|---|
| **真 Tauri 窗口**（装机后那一格） | **未测到** | 这一刀**没有出包**（编译窗被桌面端出包链占着）⇒ ⇒ 装机观感那一格要随下一个 Windows 整包补 |
| **真机级**（装机后设置页那枚渲染档下拉、对话页复制浮条） | **未测到** | 同上；浏览器真渲染已覆盖同一批 DOM 与同一套 CSS |
| **CI（远端 Actions）** | **未测到** | 本刀**未推远端** ⇒ ⇒ 远端读数等它跑 |
| `/settings` 页面的组件本体 | **部分未测** | 无后端时该页组件崩溃 ⇒ ⇒ 只截到全局错误对话框那一族；**不设**成缺陷，属环境 |
| `/chat` 无会话时的输入区 | **部分未测** | 无会话时输入区不渲染 ⇒ ⇒ 先建了一个**本地**会话才取到渲染档下拉 |
| 键盘聚焦态的焦点轮廓那一道边 | **未测（本刀不管）** | astryx 自带 `--focus-outline-*`，本仓 `src/` 零引用、无闸覆盖；只在键盘聚焦时出现，非鼠标用户所见 |
| 移动端 | **不在范围** | 事项是桌面端菜单与滚动条 |

---

## 8. 复跑命令

```powershell
# 判据（工作树根）
Set-Location 'C:\Projects\iBLOC\shadow\.worktrees\feat-menu-shadow-single-source-20261224'
node scripts/check-desktop-overlay-surface.mjs
node scripts/check-desktop-overlay-surface.mjs --self-test
node scripts/check-desktop-menu-library.mjs
node scripts/check-desktop-menu-width.mjs

# 类型面
Set-Location '.\shadow-desktop'
node node_modules/typescript/bin/tsc --noEmit

# 真渲染取证（要先起 dev server；React 必须 dedupe，否则 Invalid hook call）
node node_modules/vite/bin/vite.js --config vite.config.evidence.local.ts   # → http://127.0.0.1:5201
node scripts/capture-overlay-shadow-matrix.mjs --url=http://127.0.0.1:5201 --out='C:\Projects\iBLOC\.local\captures\menu-shadow-20261224\after'
```

---

## 9. 证据产物路径

| 产物 | 路径 |
|---|---|
| 真渲染 before（32 张截图 ＋ `report.json`） | `C:\Projects\iBLOC\.local\captures\menu-shadow-20261224\before\` |
| 真渲染 after（32 张截图 ＋ `report.json`） | `C:\Projects\iBLOC\.local\captures\menu-shadow-20261224\after\` |
| 角部四倍裁切（BEFORE／AFTER × 明／暗） | `C:\Projects\iBLOC\.local\captures\menu-shadow-20261224\corners\` |
| 闸与变异探针日志 | `C:\Projects\iBLOC\.local\logs\menu-shadow-20261224\` |


---

## 10. 合线与收尾（落笔后补）

| 项 | 值 |
|---|---|
| 产品提交（变基到最新 master 后） | **`3a827c66`**（`fix(desktop): 浮层投影归到唯一出处…`）｜ 15 文件 ／ ＋1664 ／ −122 |
| 合线提交 | **`8abf18d2`**（`merge: 并入 feat/menu-shadow-single-source-20261224…`）｜ 策略 `ort` ｜ **零冲突** |
| master 尖端 | **`8abf18d2`** |
| 远端 | **未推**（`origin/master...master` ＝ ahead **38** ／ behind **0**）｜ 零 push、零 force |
| master 面复验 | `check-desktop-overlay-surface.mjs` **EXIT=0**（16 族 ／ 扫描 510 文件 ／ 变异 50/50）｜ `--self-test` **EXIT=0**（52/52）｜ `check-desktop-menu-library.mjs` **EXIT=0**（12/12 变异） |
| 变基 | master 在本刀期间推进了 8 笔（`8f9ab280` → `474b0ca7`）⇒ ⇒ 本刀分支**先变基再合线** ⇒ ⇒ 与那 8 笔**零冲突**（它们没碰本刀的任何一个文件） |
| 收尾 | 对照工作树 `feat-menu-shadow-before-baseline-20261224`（before 取证的同仪器基线）与其分支**已退**（`git worktree remove` ＋ `git branch -d`，**非强制**）；本刀工作树与分支在补完这一节后同样按非强制流程退掉 |

⚠️ **主检出的在飞面一件未碰** —— `C:\Projects\iBLOC\shadow` 里那 9 项未跟踪文件
（`.scratch_probe.txt` ／ `ART_G` ／ `Cargo.toml` ／ `RESUME.md` ／ `WIP_MSG.txt` ／ `abi_min_host.obj` ＋ 三份 `docs/**`）
是别刀在飞面 ⇒ ⇒ 本刀只读披露，**零 stash、零 reset、零 rebase**（变基只发生在本刀自己的分支上）。
