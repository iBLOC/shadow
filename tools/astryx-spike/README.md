# astryx 尖峰（B0）—— 桌面端重构的第一格

> **目的只有一个**：证明 **astryx 在我们这套工具链上真能构建、真能渲染**。
> 它**不是**桌面端源码的一部分 —— 桌面端真正的接入在 `shadow-desktop/` 里分批做（B1–B5，见
> [`docs/superpowers/architecture/2026-11-26-cross-end-page-map-and-astryx-migration.md`](../../docs/superpowers/architecture/2026-11-26-cross-end-page-map-and-astryx-migration.md)）。

## 它证明了什么（2026-11-26 实测）

| 读数 | 值 |
|---|---|
| 依赖装齐 | `@astryxdesign/core@0.7.17` ＋ `@astryxdesign/theme-neutral@0.7.17` ＋ `@stylexjs/stylex@0.19.2`（41 s） |
| 工具链 | Vite 8.3.8 ＋ React 19.3.1 ＋ **Tailwind 4.3.5**（＝桌面端实况） |
| 构建 | `tsc --noEmit && vite build` ⇒ **EXIT=0**，4126 模块，CSS **347 KB**（gzip 52 KB）／JS **833 KB**（gzip 265 KB），1.5–1.7 s |
| 暗色渲染 | `captures/astryx-spike/b0-dark.png` ⇒ SideNav 四段 ＋ 对话气泡（用户 filled／助手 ghost）＋ 工具调用（running 带转圈）＋ 输入条 |
| 亮色渲染 | `captures/astryx-spike/b0-light.png` ⇒ 同一份代码，`mode="light"` ⇒ **主色从近白变成近黑** |
| **Tailwind v4 桥接** | 卡片上混用的 `p-4 / text-sm / bg-surface / border-border / rounded-md` **全部生效** ⇒ ⇒ 官方 `tailwind-theme.css` 与我们的 Tailwind 4.3.5 **能混用** |

**为什么这一格重要**：桌面端有 **351 处原始色阶 class／119 处硬编码 hex**；如果 astryx 与我们的
Tailwind 不能混用，接入就等于「把 25 个页面重写成两套样式系统」。这一格把它否掉了。

## 三条被这一格坐实的结论

1. **「主色是反色」是库的原生语义**，不是我们要额外实现的规矩 ——
   上游 `--color-accent: light-dark(#1b1b1b, #f1f1f1)` ⇒ ⇒ 暗色下是光、亮色下是影 ⇒ ⇒
   与 `docs/superpowers/architecture/2026-10-29-shadow-visual-language.md` 的硬规则②**天然一致**。
2. **不需要动构建管线** —— 预编译 CSS ＋ `@layer` 顺序（`reset` → `astryx-base` → `astryx-theme`）
   ⇒ ⇒ 官方配方直接可用（Tailwind 4 的 `@layer` 声明也照抄官方）。
3. **中文不用额外处理** —— 上游字体是 Figtree，浏览器回落系统字体栈后中文正常（截图里可读）。

## 怎么复跑

```bash
cd tools/astryx-spike
pnpm install
pnpm build          # EXIT=0 即可
pnpm preview        # http://localhost:4317/
```

无头截图（本机 Edge）：

```bash
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu \
  --no-sandbox --user-data-dir="$(mktemp -d)" --window-size=1440,992 \
  --virtual-time-budget=6000 --screenshot=shot.png http://localhost:4317/
```

## 这一格**没有**证明什么（不许外推）

- ❌ 不许说「桌面端已经用上 astryx」—— 桌面端源码**零改动**，这里只是仓外的尖峰。
- ❌ 不许说「两端已经统一」—— 移动端那一侧**还没验**（社区移植 `astryx_ui` 是 pre-alpha）。
- ⚠️ `ChatToolCalls` 默认只显示**当前在跑**的那条（完成的两条没显示）⇒ ⇒ 桌面端 B4 迁移时
  要核对既有 `ToolCallMessageCard` 的**完成态展示**语义。
- ⚠️ JS 833 KB（gzip 265 KB）对 Tauri 桌面端可接受，但**移动端不可能照搬**（那是 React 产物）。
