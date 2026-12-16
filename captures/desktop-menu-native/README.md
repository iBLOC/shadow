# 桌面端菜单浮层／滚动条 —— 真机原生窗口取证现场

本目录是 2026-12-16 那把刀（分支 `feat-desktop-menu-native-20261216`）的取证现场：探针脚本、原生窗口实拍、以及**三条取证路径**的记录（含两条死路，免得下一个人再踩一遍）。

## 三条路径（哪条能用、哪条是死路）

**① 已装包的旧构建（改前基线）** —— 直接用已装包（`%LOCALAPPDATA%\Shadow Desktop`）的运行时，通过内置 wdio 插件通道读/写**活体** WebView。
- `run-eval.mjs` —— 把一个探针脚本送进**运行中**的原生窗口（POST `http://127.0.0.1:4445/wdio/eval`，`window_label: 'main'`）。
- ⚠️ **这个通道不吃顶层 `await`** ⇒ 每个探针必须包在 async IIFE 里（`ev-*.js`／`probe-*.js` 都是这个形态）⇒ 否则 `done()` 永远不被调用 ⇒ 通道只能等到超时。

**② CDP 拦截装新产物（改后读数）** —— `restart-app-cdp.ps1` 用 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 重启已装包；`cdp-serve-new-build.mjs` 用 CDP `Fetch` 把 `http://tauri.localhost/*` 的资源换成**工作树的生产构建产物**（`shadow-desktop/dist/`）⇒ ⇒ **origin 不变** ⇒ ⇒ Tauri 的 ACL 按 origin 判 ⇒ ⇒ IPC 通 ⇒ ⇒ 界面「已连接」、大脑可用。
- ⚠️ 这一条改的是**资源**不是 origin ⇒ ⇒ 它证明的是「**新前端产物**在真机原生窗口里的形态」；**exe 仍不是本工作树编的**（本机共享盘放不下整包 release 编译）⇒ ⇒ 不许说「新二进制已验」。

**③ 换源（`http://127.0.0.1:5178`）—— 已被 ACL 堵死** —— `serve-dist.mjs` ＋ `load-built-in-native.mjs` 是这条路 ⇒ ⇒ 实测 `__TAURI_INTERNALS__.invoke` 一律 `Command get_brain_face_status not allowed by ACL` ⇒ ⇒ 启动门永不开 ⇒ ⇒ **界面全空** ⇒ ⇒ 留档但**别再走**。

## 脚本

| 文件 | 干什么 |
|---|---|
| `run-eval.mjs` | 把探针送进运行中的原生窗口（wdio 通道） |
| `probe-01..08*.js` | 改前基线的探针（根变量／DOM／滚动条取舍对照实验／astryx 菜单／三页 Radix 下拉／border 规则／层序／产物 CSS 文本） |
| `ev-*.js` | 改后（＋过程中）的探针 |
| `after-state2.mjs` | 改后读数汇总 ⇒ `after-report.json` |
| `capture-window.ps1` | Win32 `PrintWindow` 抓**原生窗口**（1216×839） |
| `crop-zoom.ps1` | 裁剪＋最近邻放大（纯 PowerShell；C# `Add-Type` 在 pwsh 7 上会报 CS0012） |
| `scan-thumb.ps1` | 像素级扫滑块色/包围盒（⚠️ 循环变量不许叫 `$x`／`$y` —— PowerShell 变量名**大小写不敏感** ⇒ 会把边界改到越界） |
| `restart-app-cdp.ps1` | 带 CDP 调试口重启已装包 |
| `cdp-serve-new-build.mjs` | CDP 拦截：把原生源的资源换成工作树产物 |
| `hollow-out-repro.ps1` | **掏空判据 ⇒ 普通跑 EXIT=1**（跑完自动还原；脚本退出码＝闸退出码） |

## 实拍（原生窗口 PrintWindow，1216×839）

| 文件 | 是什么 |
|---|---|
| `native-01-chat-menu-dark.png` | 改前：astryx 菜单展开（只有一档 2px 虚线阴影） |
| `native-02-settings-select-dark.png` | 改前：三页 Radix 下拉展开（**近白 1px 描边**） |
| `native-03-chat-menu-after.png` | 改后：astryx 菜单展开（三层投影＋1px 内描边） |
| `native-04-scrollbar-after.png` | 改后：/models 滚动态（右侧 10px 滑块） |
| `native-05-scrollbar-before.png` | 同页旧构建（滑块只有 6px） |
| `native-06-select-after.png` | 改后：Radix 下拉展开（零边框＋浮层档阴影） |
| `zoom-01`…`zoom-06` | 上面对应的放大对照（最近邻） |

## 复现

```powershell
node scripts/check-desktop-overlay-surface.mjs             # 10 族全过 EXIT 0
node scripts/check-desktop-overlay-surface.mjs --self-test # 23/23 EXIT 0
pwsh -NoProfile -File captures/desktop-menu-native/hollow-out-repro.ps1 # 掏空 R8 ⇒ EXIT 1（自动还原）
```
