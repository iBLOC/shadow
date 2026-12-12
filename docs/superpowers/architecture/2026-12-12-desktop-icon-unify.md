# 桌面端 Windows 图标面统一（托盘 / 窗口 / 任务栏 / exe / 安装包）

> 2026-12-12 ｜ 工作树 `.worktrees/feat-desktop-icon-unify-20261212` ｜ 分支 `feat/desktop-icon-unify-20261212`
> 基线＝master＝5192d7b9（本地 master，未推远端、未合 master）

## ① 结论

Windows 上有四处图标面。**三处（窗口/任务栏、exe 资源、安装包）读的是编译期／打包期那份「蚀」新图标；
只有托盘那一处读的是「运行期按进程当前工作目录找文件」** ⇒ ⇒ 装机后那个文件根本不在包里 ⇒ ⇒ 代码掉进
自己写的纯色兜底 `#6366F1` ⇒ ⇒ 用户在系统托盘看到的就是「一团紫色」。

新图标不是「新造的一套」——就是 `61cf330d feat(brand): 全新 logo「蚀」定稿 —— 两端图标与应用内标记全量换装`
已经换过的那套 `shadow-desktop/src-tauri/icons/*`；**托盘那处从来就没读它们**。

## ② 四处图标面各自读哪个文件

| 图标面 | 读的是哪个文件 | 何时取到 | 本次之前的状态 |
|---|---|---|---|
| **系统托盘** | 代码里写死的相对路径 `icons/32x32.png` → 退 `icons/icon.png` → 再退到硬编码 32×32 纯色 `#6366F1` | **运行期**，相对**进程当前工作目录** | ❌ 装机后必然读不到 ⇒ 纯紫方块 |
| **窗口 / 任务栏** | `icons/icon.ico` 的**第 0 帧**（32×32），tauri-codegen 在**编译期**嵌进二进制（`default_window_icon`） | 编译期 | ✅ 已是新 logo |
| **exe 资源图标**（资源管理器 / 快捷方式 / 任务栏 exe 图标） | `icons/icon.ico`（6 帧：16/24/32/48/64/256），tauri-build 以资源 ID 32512 写进 PE | 打包期 | ✅ 已是新 logo |
| **安装包图标**（NSIS / WiX） | `tauri.conf.json` → `bundle.icon` 列表里的 `.ico`（`icons/icon.ico`） | 打包期 | ✅ 已是新 logo |

`bundle.icon` 列表**不用改**（它指的就是那套新图标）：`icons/32x32.png`、`icons/128x128.png`、
`icons/128x128@2x.png`、`icons/icon.icns`、`icons/icon.ico`。

## ③ 为什么原先取到旧紫色（代码级）

- tauri 的 `Image::from_path` 就是 `std::fs::read`（tauri 2.11.2 `src/image/mod.rs:96`）⇒ ⇒ **相对进程当前目录**解析，**不查资源目录**。
- 装机后 `%LOCALAPPDATA%\Shadow Desktop\` 里**只有** `shadow-desktop.exe`／`uninstall.exe`／`logs`／`models`
  —— **没有 `icons/`**（`tauri.conf.json` 的 `bundle.resources` 里没有它）⇒ ⇒ 两个相对路径都读不到
  ⇒ ⇒ `unwrap_or_else` 落到 `[0x63, 0x66, 0xf1]` 的纯色 ⇒ 那正是「一团紫色」。
- dev 态之所以看着正常：`pnpm tauri dev` 把进程 cwd 设成 `src-tauri`（应用自己的启动日志里写着
  `当前工作目录 cwd=…\src-tauri`）⇒ ⇒ 恰好能读到 `icons/32x32.png`。**所以这个缺陷只在装机态暴露。**

## ④ 这一刀改了什么

只改一处文件：**`shadow-desktop/src-tauri/src/lib.rs`** 的 `setup_tray()`

1. 托盘图标改为取**编译期内嵌**的 `app.default_window_icon()`（Windows 上＝`icons/icon.ico` 第 0 帧，32×32）
   ⇒ ⇒ 与窗口 / 任务栏 / exe **同一份字节**，不再有第二套来源；
2. **删掉纯色兜底**：拿不到就 `tracing::error!` 说真话，**不再拿纯色方块冒名顶替**；
3. 顺带删掉因此不再使用的 `use tauri::image::Image`。

⇒ ⇒ 托盘从此**不再依赖 cwd，也不再依赖 `icons/` 是否随包分发**。

## ⑤ 证据（真跑，读数与截图）

| # | 场景 | 托盘读数 | 窗口 / 任务栏读数 |
|---|---|---|---|
| ① | **修复前**：装机版（基线 master 5192d7b9 已出的包，已装到本机） | **纯靛蓝方块**（截图 `trayicon-installed-before.png`，40×40 均色 R=54 G=55 B=77） | 新 logo（`taskbar-installed-before.png`、`window-installed-before.png`） |
| ② | **修复后**：`pnpm tauri dev`（cwd＝`…\src-tauri`） | **新 logo**（`tray-after-dev.png`，均色 R=67 G=67 B=67） | 任务栏按钮＝新 logo（`taskbar-after-dev.png`） |
| ③ | **修复后**：**同一份修好的二进制**从**没有 `icons/` 的目录**启动（cwd＝`…\shadow-desktop`，应用日志实读） | **仍是新 logo**（`tray-after-nocwd.png`，均色 R=67 G=67 B=67） | — |

③ 是决定性的一格：**没有那个目录、没有那个文件，托盘照样是「蚀」** ⇒ ⇒ cwd 无关性成立。
① 证明「一团紫色」就是代码里那个 `#6366F1` 兜底。

补充读数：应用自己的启动日志（同一次运行的两条）——
`当前工作目录 cwd=…\shadow-desktop\src-tauri`（dev 态）与 `当前工作目录 cwd=…\shadow-desktop`（无 `icons/` 那次）。

exe 资源图标：装机版 exe 与本次构建的 debug exe，提取出来的资源图标**都是新 logo**
（`exe-icon-installed.png` / `exe-icon-worktree.png`）。

（截图与日志都在本工作树的 `.icon-probe/` 下，未入库，随交回件给。）

## ⑥ 边界与欠账（明说，不留空）

- **exe 资源图标与安装包图标不需要改代码** —— 它们本来就从 `bundle.icon` 的 `.ico` 取；已出的那个包里的
  exe 资源图标**实测已经是新 logo**（上面那条读取）。**要拿到的是「带新托盘」的包** ⇒ ⇒ 必须**重出一次包**。
- 本工作树为了让 Windows 能链接通过，沿用出包工作树 `.worktrees/build-desktop-pkg-20261212` 的
  **`sherpa` 裁剪**（`Cargo.toml` 的 `default` 去掉 `sherpa`，原因是 `sherpa-onnx-sys 1.13.8` 在 Windows x64
  只有 /MT 预编译库 ⇒ 与桌面端 /MD 撞 LNK2005）——**该改动留在本工作树未提交**，不随本提交合入。
- 本工作树另有一份**未跟踪**的 `shadow-desktop/src-tauri/.cargo/config.toml`：`paths` override 把
  `../../../encephalon`／`../../../synapse` 指回 `C:/Projects/iBLOC/…`，**只为隔离工作树能解析 path 依赖**，未提交。
- 本次没有重跑 `pnpm tauri build`（release 全量构建与另一个出包工作树并行会互相拖垮这台机）；
  **安装包图标这一面本次未实测**，验证方式＝重出包后从 `.exe` 提取资源图标、与 `icons/icon.ico` 第 0 帧逐字比。
- **顺手查到的另一条既有缺陷（不在本刀范围，未代修）**：`pnpm-lock.yaml` 把 `@tauri-apps/api` 钉在 `2.12.5`、
  `@tauri-apps/plugin-opener` 钉在 `2.7.3`，而 Rust 侧是 `tauri 2.11.2` / `tauri-plugin-opener 2.5.4`
  ⇒ ⇒ **干净环境**里 `pnpm install --frozen-lockfile` 之后每次 `pnpm tauri dev` 都会打印
  `Error Found version mismatched Tauri packages`（本机主检出的 `node_modules` 是旧的 api `2.11.0`，所以那边看不到这行）
  ⇒ ⇒ 出包那条线在干净环境复现时要留意这一行。
- 构建脚本（tauri-build）把 `src-tauri/vendor/tauri-plugin-wdio-webdriver/permissions/` 下两个文件按 CRLF 重写了
  ⇒ ⇒ 工作树里显示为 modified，**未提交**（内容 diff 为空，只有行尾差异）。
