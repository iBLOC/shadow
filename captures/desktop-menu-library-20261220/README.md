# 桌面端菜单面 —— 组件库统一那一刀的**真渲染**取证（2026-12-20）

> 事项：**shadow 桌面端组件库统一**（弹出面全部换成 astryx 原语 ＋ 阴影／滚动条收口）
> ｜机器判据：`scripts/check-desktop-menu-library.mjs`（L1–L8）＋ `scripts/check-desktop-menu-width.mjs`（W1–W6）
> ｜盘点与逐件判定：`docs/architecture/2026-12-20-desktop-menu-overlay-inventory.md`

## ⚠️ 这一档是什么档（不许冒充高档）

- **真浏览器档**：**Chromium（真浏览器）＋ vite dev ＋ 替身大脑**，跑**产品真实页面**
  （对话页／记忆页／日志页／设置页）⇒ ⇒ 这是**代码面**的真实渲染读数。
- **不是**「WebView2 原生窗口（装机包）」那一档 ⇒ ⇒ 那一档要等**新整包装机**后
  按「同机背靠背」（旧件红／新件绿）取 ⇒ ⇒ 本目录**不冒充**那一格。

## 六个菜单面逐面读数（上限令牌 260px ＝ 侧栏令牌 `--sidebar-width`）

| 文件 | 菜单面 | 底座 | 面宽 | 上限 | 投影＝浮层档？ | 包裹层无影？ | 滚动条槽位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `01-chat-create-menu.png` | 对话页 ⊕ 新建会话菜单（下拉） | astryx DropdownMenu | **176px** | 260px | 是 | 是 | 0px（不溢出） |
| `01-chat-create-submenu.png` | 同上 → 一级子菜单（flyout） | astryx DropdownMenuSubMenu | **160px** | 260px | 是 | 是 | 0px |
| `01-chat-context-menu.png` | 对话页 消息气泡右键菜单 | astryx ContextMenu | **202px** | 260px | 是 | 是 | 0px |
| `01-memory-select.png` | 记忆页 维度筛选下拉选择 | **Radix Select**（本仓唯一保留的 Radix 包，理由见盘点 §7.6） | **260px** | 260px | 是 | 是 | 0px |
| `01-logs-select.png` | 日志页 来源筛选下拉选择 | 同上 | **160px** | 260px | 是 | 是 | 0px |
| `01-settings-select.png` | 设置页 语言下拉选择 | 同上 | **180px** | 260px | 是 | 是 | 0px |

- **面宽上限不是两处数字碰巧相等**：上限由 **侧栏宽度令牌**派生
  （`design-tokens.json` 的 `layout.sidebarWidth = 260px` ⇒ `--sidebar-width: 260px`
  ⇒ `--menu-surface-max-width: var(--sidebar-width)`）⇒ ⇒ 改侧栏宽，六个面的上限一起动。
- **投影＝浮层档**：每面的 computed `box-shadow` 与 `--shadow-overlay` 的解析值**逐字相等**
  ⇒ ⇒ 没有第二套阴影真相源。
- **包裹层无影**：每面的包裹层 computed `box-shadow` ＝ `none`
  ⇒ ⇒ 没有「包裹层一道 ＋ 面板一道」的双影（这正是「菜单怎么还是有阴影」的机理）。
- **滚动条槽位 0px**：六个面的内容**都不溢出** ⇒ ⇒ **菜单面上量不到**滚动条
  （≠ 没问题）⇒ ⇒ 那一格由**静态闸**盯着（唯一真相源 `styles/scrollbar.css`
  ＋ `@supports` 两套写法互斥）。

## 怎么复现

```
node scripts/check-desktop-menu-library.mjs --render   # 六面读数（含面宽／投影／包裹层／槽位）
node scripts/check-desktop-menu-width.mjs               # W1–W6 ＋ 同一套真渲染量测
```
