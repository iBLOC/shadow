# 桌面端集成出包 —— 刀A（astryx 组件库统一）＋ 刀B（对话内容三协议）

> 交付任务：给本机装上**同时含两刀**的最新 Windows 桌面端安装包，并交出可核的产物与安装读数。
> 报告落点：`C:\Projects\iBLOC\shadow\.scratch\build-desktop-astryx-20261216.md`（不推远端、不合 master）
> 口径声明：本报告全部读数为**主机级**；只有标注「**实机级**」的段落才是真实运行 / 真实交互读数。
> ⚠️ 未推远端、未合 master ⇒ ⇒ **不许说「CI 上它绿」**（CI 侧未实跑）。

---

## ① 结论（先看这段）

- **产物已出、已装、已跑**：
  - 安装包：`C:\Projects\iBLOC\.local\build-desktop-astryx-20261216\Shadow Desktop_0.0.1_x64-setup.exe`
    **141,057,149 B**｜SHA-256 `4E6853A08C718A2EA407FCCD44693EB2767A1844146101FA0E50D0F0C919AA35`｜mtime **2026-12-16 02:28:55**
  - 已装到本机：`C:\Users\87462\AppData\Local\Shadow Desktop\shadow-desktop.exe`
    **513,326,080 B**（旧件为 513,227,264 B）｜mtime 2026-12-16 02:25:06｜版本 0.0.1
  - **实机级**：装好的应用已启动、已进主界面、已开菜单、已切明暗两套主题逐像素量过浮层阴影与滚动条。
- **闸/编译/测试**：桌面浮层闸 **EXIT=0**（7 族、436 文件、变异 15/15、自检 16/16）｜`npx tsc -b` **EXIT=0**｜`pnpm tauri build` **EXIT=0**｜vitest **EXIT=1，3 文件 16 红**，与基线**逐条同名**。
- **用户数据未动**：`%APPDATA%\shadow` 2025 件、`~/.shadow` 2 件，identity / secrets / history / providers 全在（卸载与两次安装全程未删改）。
- **本轮新发现两个真问题**（见 ⑦）：NSIS 钩子的宏写法缺陷（用户数据「删」的那条路实际从不触发）；首轮覆盖安装没换掉主 exe 的真实机制（已定位、可复现）。

---

## ② 这一刀的来源与工作树

| 项 | 值 |
|---|---|
| 隔离工作树 | `C:\Projects\iBLOC\shadow\.worktrees\build-desktop-astryx-20261216` |
| 分支 | `build/desktop-astryx-20261216` |
| 基线 | master `72060993`（**未改 master、未推远端**） |
| 主检出 | `C:\Projects\iBLOC\shadow` **零改动**（其 153 个在飞脏文件全程未碰，事后复核仍是 153） |
| junction | `.worktrees\encephalon` / `.worktrees\synapse` **未动**（只被 path 依赖读取） |

**合入方式**（集成构建，不是合 master）：

| 来源 | 提交 | 落到本分支 |
|---|---|---|
| 刀A（astryx 统一） | `93d9efdd` | `0ca6d2a9` |
| 刀B（三协议）修复 | `155d9245` | `d3f6ee7b` |
| 刀B（三协议）台账 | `6a9a7a29` | `43ef7015` |

**AGENTS.md 冲突**：两刀都往台账顶条追加 ⇒ ⇒ 在这一个文件上冲突（预期内）。
**手工解法**：台账是**码位降序**排列（实读本仓 767 条：`U+3BE8 → 3BE7 → 3BE0 → …`）⇒ ⇒ 刀A（U+3BF0）必须排在刀B（U+3BEA）之前 ⇒ ⇒ **HEAD 侧在前的顺序恰好就是正确顺序** ⇒ ⇒ 只移除三个冲突标记、两条条目全留。
**解完复核**：`node scripts/check-ledger-codepoints.mjs` **EXIT=0** —— 三个面（工作树／索引／提交树）**各 1132 条条目零违规**（码位两两不同 ＋ 注解与真实码位一致）；基线集里 48 条既存撞号由基线豁免挡着（**不是本轮引入**）。
条目数复核：master 767 条 ⇒ ⇒ 本分支 **769 条** ＝ 767 ＋ 刀A ＋ 刀B，**一条没丢**。

---

## ③ 闸与编译读数（主机级，全部实跑）

| 闸 | 命令 | 退出码 | 读数 |
|---|---|---|---|
| 桌面浮层/滚动条闸（普通跑） | `node scripts/check-desktop-overlay-surface.mjs` | **0** | 7 族判据全过｜扫描面 **436 个文件**（432 ts/tsx ＋ CSS）｜**变异用例 15/15 被抓住**｜内建阴影刻度来源＝**实装的** `node_modules/tailwindcss/theme.css` |
| 同上（自检） | `… --self-test` | **0** | **16/16** 条判据（含 R6 菜单底座＝astryx、R7 astryx 阴影别名两条新族） |
| 台账撞号闸 | `node scripts/check-ledger-codepoints.mjs` | **0** | 三面各 1132 条零违规 |
| TypeScript | `npx tsc -b`（shadow-desktop） | **0** | 无输出 |
| 前端产物 | `pnpm exec vite build` | **0** | built in 6.23s｜27 个 js／15,573,740 B |
| 出包前的契约（＝`beforeBuildCommand`） | `pnpm test:api:live` | **0** | **70 通过 / 1 跳过 / 0 失败**（合计 71）｜自起独立端脑 server 于系统分配的空闲回环口 55285 |
| 安装包 | `pnpm tauri build --bundles nsis` | **0** | 整段 **45m18s**；cargo `Finished release profile [optimized] in 40m 41s`；makensis ⇒ 1 bundle |

**闸的覆盖面**：刀A 把防复发闸从 5 族扩到 7 族（R6 菜单底座必须是 astryx；R7 astryx 的 `--shadow-low/med/high` 必须指向我们的 `--shadow-elevation-sm/md/lg`）⇒ ⇒ **本包里的浮层阴影只有 design-tokens 一处真相源**。

---

## ④ 测试读数（vitest）

**空闲机器上的正式读数**（关掉应用后单独跑，避免负载干扰）：

- `npx vitest run` ⇒ **EXIT=1**
- **Test Files 3 failed | 257 passed | 8 skipped（268）**
- **Tests 16 failed | 2167 passed | 31 skipped（2214）**
- 红的 3 个文件与条数：

| 文件 | 红数 |
|---|---|
| `tests/generatedEol.test.ts` | 1 |
| `src/__tests__/lanDiscoveryRemoved.test.ts` | 1 |
| `tests/e2e/settings-persistence.test.tsx` | 14 |

⇒ ⇒ **16 红，且与基线逐条同名**（任务书预期的那三条存量债，一红不多、一红不少）。

**⚠️ 一个必须记的方法论坑**：第一次跑 vitest 时**与 cargo 构建并行**，读数是 **4 文件 18 红** —— 多出来的 2 条在 `tests/e2e/conversation-lifecycle.test.tsx`，各耗时 **10.0s／10.1s**（＝默认 10s 超时，不是断言不符）⇒ ⇒ 单跑该文件 **18/18 全绿**（Duration 4.66s）⇒ ⇒ **那 2 条是负载导致的超时，不是回归**。
⇒ ⇒ **纪律**：断言「某条红是回归」之前，先在**安静机器上**重跑那条文件；否则会把「取证方法的问题」当成「产品缺陷」。

---

## ⑤ 出包与安装读数

### ⑤.1 产物

| 项 | 值 |
|---|---|
| 安装包 | `C:\Projects\iBLOC\.local\build-desktop-astryx-20261216\Shadow Desktop_0.0.1_x64-setup.exe` |
| 字节数 | **141,057,149 B** |
| SHA-256 | `4E6853A08C718A2EA407FCCD44693EB2767A1844146101FA0E50D0F0C919AA35` |
| mtime | 2026-12-16 02:28:55 |
| 同一文件的另一副本 | `C:\b\nsis\release\bundle\nsis\Shadow Desktop_0.0.1_x64-setup.exe`（**SHA-256 逐字相同**） |
| 口径对照（上一刀 2026-12-15） | 140,918,214 B（本次大 138,935 B） |
| 构建源 exe | `C:\b\nsis\release\shadow-desktop.exe`，513,326,080 B，ProductName=Shadow Desktop，ProductVersion/FileVersion=**0.0.1** |
| 签名 | **未签名**（开发包 ⇒ Windows 会弹「未知发布者」） |

**构建口径**（沿用仓里既有方式）：
- `CARGO_TARGET_DIR=C:\b\nsis`（**仓外短路径** —— 本仓已知坑：长路径下 llama-cpp-sys 的 CMake→MSBuild 会 MSB1009）
- `LIBCLANG_PATH=<NDK 30.0.14904198 的 llvm prebuilt bin>`（本机无独立 LLVM 安装，NDK 自带 clang 21 的 libclang.dll 可供 bindgen 用）
- `CMAKE_GENERATOR=Ninja`、`CMAKE_BUILD_PARALLEL_LEVEL=12`
- MSVC 环境由 `vcvars64.bat` 注入（VS 18 Enterprise）
- crates 走本机默认的**国内镜像** `rsproxy.cn`（实测 HTTP 200）
- 打包资源：人脸/声纹权重 4 件由 `scripts/fetch-bundled-models.mjs --check` **sha256 4/4 通过**；`resources/bin` 的四枚 DLL ＋ 导入库（.lib/.def/.exp）取自上一刀工作树 `.worktrees/build-installers-20261215`（因 2026-12-16 那轮清理删掉了仓外的 `resources/bin` 与 `target/*/deps`、`.fingerprint`，Rust 栈本次是**全量冷编译**）

### ⑤.2 安装（**实机级**）

| 步 | 事实 |
|---|---|
| 装前 | 旧件 `shadow-desktop.exe` **513,227,264 B** @2026-12-15 17:12:30，SHA-256 `2E02B709…BF296` |
| 装前关旧实例 | 旧实例 PID 49540 在跑（安装目录里）⇒ 优雅关闭未退 ⇒ 强杀 ⇒ 确认 APP CLOSED |
| **第 1 轮** `setup.exe /S` | 安装器 **EXIT=0**、耗时 14.7s；但**主 exe 没被替换**（仍是 513,227,264 B @12-15 17:12:30，SHA 未变）⇒ ⇒ 只有 `uninstall.exe` 与 `$SHADOW_DATA_NOTICE` 被刷新 |
| 机制定位 | 实读生成的 `C:\b\nsis\release\nsis\x64\installer.nsi` ＋ `utils.nsh`：Tauri 的 NSIS 有「同版本重装」页（`compare_version` ⇒ `SemverCompare` ⇒ 同版本 ⇒ `$(alreadyInstalledLong)`），静默模式下走不到人工选择分支；且 `!insertmacro CheckIfAppIsRunning` 就在主 exe 拷贝那一行**之前**，旧进程刚被强杀时目标文件仍可能被占用 |
| **第 2 轮**（同一包，带 0.5s 高频轮询） | 轮询抓到实况：**t0 exe=0 B**（安装器先删后写）→ **t10 exe=216,072,192 B**（半写）→ **t10.5 exe=513,326,080 B**（＝新构建尺寸）⇒ ⇒ **主 exe 已换成新件**；安装器 EXIT=0 |
| 装后回读 | 安装路径 `C:\Users\87462\AppData\Local\Shadow Desktop`｜`shadow-desktop.exe` **513,326,080 B**｜mtime 2026-12-16 02:25:06｜SHA-256 `1475C2CA6A812DF8BD6396891E78A51B4221C3E43608FD95D38D499353467C19`｜ProductName=Shadow Desktop｜ProductVersion/FileVersion=0.0.1 |
| 注册表 | `HKCU\…\Uninstall\Shadow Desktop`：DisplayName=Shadow Desktop、DisplayVersion=**0.0.1**、InstallLocation=`C:\Users\87462\AppData\Local\Shadow Desktop`、UninstallString=`…\uninstall.exe` |
| **为什么装上的 exe 与 target 里的 sha 不同** | Tauri 在打包后还会对 exe 打「bundle type information」补丁（构建日志：`Info Patching …shadow-desktop.exe with bundle type information: nsis`）⇒ ⇒ 尺寸相同（513,326,080 B）、字节不同 ⇒ ⇒ **不是换错件**；且嵌入包里的前端资源是**压缩**的，明文搜 `astryx` 之类恒为 0 命中（已在装好的 exe 与 target 里的 exe 上各验一遍，两边都 0）⇒ ⇒ 判据改用**链条取证**：同一台机器上 cargo 编出的 exe → 同一个 makensis 产出的 setup.exe（sha 逐字相同）→ 同一个 setup.exe 装出的 exe（尺寸逐字相同）＋ 被打进包的 dist 内确有 `astryx`（13 个 asset 文件）、`--shadow-low`（2 个）、`--shadow-elevation-sm`（1 个） |
| 用户数据（装后复核） | `%APPDATA%\shadow` **2025 件**（identity/device.id 在、secrets.db 12,288 B、conversation-history.json 223 B、lance 全套在）｜`~/.shadow` **2 件**（providers.json 2,506 B、providers.imported）｜**全程零删改**（静默卸载器按钩子逻辑不设删除旗标 ⇒ 不删用户数据） |

---

## ⑥ 实机级观察：菜单浮层的阴影与滚动条（**在装好的这个应用里看到的**）

### ⑥.0 怎么进到界面的（这一格如实记）

应用启动后停在启动门：「**正在启动大脑…**／已等待 39 秒／上一次探活：**probe timed out after 3000ms**」，并给出「**不等了，进入**」按钮。
实测：应用内嵌脑面**已经起来了**（进程在 `127.0.0.1:58492` 与 `127.0.0.1:4445` 监听；日志里 lance 在持续读写 `%APPDATA%\shadow\lance\*`；左下角随后显示「**已连接**」）⇒ ⇒ 启动门打空是**前端探活打到了旧地址**（脑面端口随机化之后 `connection.baseUrl` 仍是旧值/空值，与台账里记的 TDZ 那一格同源）⇒ ⇒ **不是应用没起来**。
本刀为了看浮层，点了「不等了，进入」进主界面（不改任何配置）。

### ⑥.1 菜单能正常弹出（**实机级**）

点「对话」页左上角的 **＋** ⇒ 弹出**新建会话菜单**：**文本对话（默认）／语音对话／视频对话** ⇒ ⇒ 刀A 把底座换成 astryx 之后，菜单**位置、层级、项都正常**（astryx 的 `DropdownMenu` 底座在本仓能开）。
证据图：`captures/menu-open.png`（暗色）、`captures/light-menu.png`（浅色）。

### ⑥.2 浮层阴影：**不再是黑重阴影**（逐像素读数）

令牌口径（`shadow-desktop/src/styles/tokens.css`）：暗色 elevation-lg = `0 2px 6px 0 rgba(0,0,0,0.18), 0 24px 48px -12px rgba(0,0,0,0.24)`；亮色 elevation-lg = `0 2px 6px 0 rgba(0,0,0,0.05), 0 24px 48px -12px rgba(0,0,0,0.10)`。

| 主题 | 页面底色 | 菜单面板底色 | 边缘读数 |
|---|---|---|---|
| 暗色 | rgb(17,17,19) | rgb(27,27,27) | 面板上缘 1px 到位（17→27），**没有一圈更暗的黑晕** |
| 亮色 | rgb(250,250,250) | rgb(255,255,255) | 面板上方第 1 像素 rgb(249,249,249)（仅比页面暗 1/250）｜左缘 x=379 rgb(240,240,241)、x=378 rgb(243,243,244) ⇒ **1–2px 的极淡软投影** |

7× 最近邻放大（`captures/zoom-light-menu.png`）看到的正是：**白色圆角面板 + 一层很薄的灰度渐变，没有硬黑边、没有「黑重」光晕**。
⇒ ⇒ 结论：**浮层阴影已由 `--shadow-elevation-*` 一处真相源驱动**（刀A 把 astryx 的 `--shadow-low/med/high` 改写成我们的 elevation 别名），浅底上不再是 astryx neutral 那套写死的黑重阴影。

### ⑥.3 滚动条：**就是令牌色**（逐像素读数）

| 主题 | 滑块像素（实测） | 令牌 | 轨道 |
|---|---|---|---|
| 暗色 | **rgb(63,63,70)** × 6px（x=1216..1221） | `--scrollbar-thumb: #3F3F46` ✅ **逐字相同** | 透明（读到页面底 rgb(19,19,19)） |
| 亮色 | **rgb(212,212,216)** × 6px（x=1216..1221） | `--scrollbar-thumb: #D4D4D8` ✅ **逐字相同** | 透明（读到页面底 rgb(247,247,247)） |

6×／8× 放大（`captures/zoom-scrollbar.png`、`zoom-scrollbar2.png`）看到：**圆头细条**（radius 5px）＋ 透明轨道 ⇒ 与 `shadow-desktop/src/styles/scrollbar.css` 里「标准属性 ＋ WebKit 私有伪元素双写、取值全来自令牌」的口径一致。
读数取自**装好的应用里的设置页滚动容器**（该页内容长、可滚）。
⚠️ **新建会话菜单本身只有 3 项 ⇒ ⇒ 菜单内没有可滚动内容 ⇒ ⇒ 菜单内看不到滚动条**（不是没生效，是没有可滚的东西）；滚动条口径的实测面落在**同一条唯一真相源**（`scrollbar.css` 是全局的，浮层内滚动容器与页面滚动条同源）。

### ⑥.4 **未测到**（如实标注，不伪造）

- **消息气泡的右键菜单（astryx ContextMenu 那一族）未看到** —— 原因：验收会话里 **0 条消息**，而发出一条消息需要活体大脑 ＋ 模型引擎这条链跑通（本刀没有让模型产出一条消息）。
- **菜单内滚动条** —— 原因如上：菜单无可滚内容。
- **对话框 / Select / 问卷三族** —— 未测（刀A 明确没动它们，理由见刀A 台账 ④❶/❷/❻）。

---

## ⑦ 本轮新发现的两个真问题（**未修，只如实登记**）

### ❶ NSIS 钩子的宏写法错了 ⇒ 「卸载时删用户数据」那条路**从不触发**（**存量缺陷，非本两刀引入**）

`shadow-desktop/src-tauri/installer-hooks.nsh` 里把 **NSIS 宏（`!define`）当运行时变量（`$`）用**：

| 行 | 现写法 | 应该是 |
|---|---|---|
| 28 | `FileOpen $0 "$SHADOW_DATA_NOTICE" w` | `"${SHADOW_DATA_NOTICE}"` |
| 50 / 55 / 60 / 68 / 70 | `"$SHADOW_DELETE_FLAG"` | `"${SHADOW_DELETE_FLAG}"` |

实读后果（装完即可验）：
- 数据提示文件**没有**落到 `%APPDATA%\shadow\DATA-NOTICE.txt`（**该文件不存在**）⇒ ⇒ 而是在**安装目录里生成了一个名字就叫 `$SHADOW_DATA_NOTICE` 的垃圾文件**（692 B，2026-12-16 02:37:04）。
- 卸载时的「一并删除用户数据」旗标同样落在**字面名**上（不是 `$TEMP\shadow-desktop-delete-userdata.flag`）⇒ ⇒ `IfFileExists` 判不到 ⇒ ⇒ **用户即使在卸载时回答「是」，用户数据也不会被删**。

⇒ ⇒ 净效果：**用户数据永远不会被删**（方向上安全，但与「用户明确说要删就删」的产品承诺相反）⇒ ⇒ **建议下一刀把 `$` 改成 `${` 并补一条闸**（钉「提示文件必须落在 `%APPDATA%\shadow` 下、且安装目录里不得出现以 `$` 开头的文件」）。

### ❷ 同版本覆盖安装会**静默不换主 exe**（已定位机制、已复现、已绕过）

见 ⑤.2：同版本 NSIS 包覆盖安装时，安装器退出码 0、`uninstall.exe` 等被刷新，但**主 exe 保持旧版** ⇒ ⇒ 「跑完安装器、看见退出码 0、就以为装上了」是**假的**。
本刀的判据：**以「装好的 exe 的字节数 ＋ mtime ＋ SHA-256」为准**，不是以安装器退出码为准。

---

## ⑧ 收尾状态

| 项 | 状态 |
|---|---|
| master | **未合、未推**（`72060993` 原样） |
| 主检出 `C:\Projects\iBLOC\shadow` | **零改动**（153 个在飞脏文件全程未碰） |
| 隔离工作树 `git status --short` | **干净**（构建副产物已清：cargo 改写的 `Cargo.toml`、tauri-build 重生成的两个权限文件、契约抓取写的 `endpoints.json` —— 其中只有 `scrapedAt` 时间戳是真改动，其余三个是行尾级） |
| 工作树缓存 | `dist`（16.7 MB）与 `src-tauri/resources`（54.9 MB）**已清**；**`node_modules`（855 MB）仍在** —— 可恢复删除通道（mavis-trash）过不了 pnpm 的 junction 布局，两次尝试均失败 ⇒ ⇒ 需要回收磁盘的话请在你自己终端里 `rmdir /s /q` 该目录（它被 gitignore，`pnpm install` 41s 可重建） |
| Cargo target | `C:\b\nsis`（**仓外**）21.0 GB → **26.1 GB**（本次冷编译 +4.2 GB）⇒ ⇒ 留在仓外做可复用缓存，**未删除**（删了会连带毁掉上一刀的 12-14 产物；C 盘现余 194 GB） |
| 产物落点 | 安装包在 `.local` 下，**仓内零产物** |
| 台账 | 本分支已带刀A（U+3BF0）＋ 刀B（U+3BEA）两条；**本轮集成构建未另取号**（它不是一刀新的产品改动） |
| 应用 | 已装；本轮验证结束时**已关闭**（可直接从开始菜单／安装目录启动） |

---

## ⑨ 怎么验证（分级读数口径）

| 级 | 怎么验 | 期望读数 |
|---|---|---|
| 产物级 | 对 `.local` 下那个 setup.exe 算 SHA-256 | `4E6853A08C718A2EA407FCCD44693EB2767A1844146101FA0E50D0F0C919AA35` |
| 安装级 | 看安装目录里 `shadow-desktop.exe` 的大小/mtime | **513,326,080 B** / 2026-12-16 02:25:06（**不是** 513,227,264 B） |
| 闸级（主机级） | `node scripts/check-desktop-overlay-surface.mjs` | EXIT=0，7 族、436 文件、变异 15/15 |
| 编译级（主机级） | `npx tsc -b`（shadow-desktop） | EXIT=0 |
| 测试级（主机级） | 空闲机器上 `npx vitest run` | EXIT=1，**3 文件 16 红**（generatedEol 1 ＋ lanDiscoveryRemoved 1 ＋ settings-persistence 14） |
| **实机级** | 启动应用 → 对话页 ＋ → 看菜单边缘 | 面板 rgb(255,255,255)（亮）／rgb(27,27,27)（暗），边缘 1–2px 极淡软投影，**无黑晕** |
| **实机级** | 设置页（可滚）→ 看右缘滚动条 | 滑块 **rgb(63,63,70)**（暗）／**rgb(212,212,216)**（亮），圆头、轨道透明 |
| **实机级（未测到）** | 右键消息气泡菜单 | **未测到 ＋ 原因**：会话 0 条消息，发消息需要活体大脑 ＋ 模型引擎 |

---

## ⑩ 仍然欠着的

- **❶ P1 右键消息菜单（astryx ContextMenu）真机未测** ⇒ 出包后应当补：发一条消息 → 右键 → 看浮层落点/阴影/滚动条。
- **❷ P1 启动门仍打空**（脑面端口随机化之后前端探活打的是旧地址；本刀靠「不等了，进入」绕过）⇒ ⇒ 装好的应用**冷启动时用户会先看到 39+ 秒的「正在启动大脑…」** ⇒ ⇒ 这一格要单独一刀（与台账里记的 `src/stores/encephalonStore.ts` 的 TDZ 缺陷同源）。
- **❸ P2 NSIS 钩子的 `$`→`${` 修正 ＋ 对应闸**（见 ⑦❶）—— 本刀只登记，未改产品代码。
- **❹ P2 覆盖安装的「静默不换主 exe」需要产品侧口径**（同版本是否应强制换装；或给出装后自检）。
- **❺ P2 对话框 / Select / 问卷三族**在 jsdom 台架上测不到（jsdom 31 的 `<dialog>` 是空实现）⇒ ⇒ 刀A 把它们留在原处是**有理由的**，迁移的前置条件见刀A 台账 ④❶/❷。
- **❻ P3 工作树 `node_modules` 855 MB 仍在**（见 ⑧）—— 工具的可恢复删除通道过不了 pnpm junction 布局。

---

## ⑪ 时序补记（**本报告写完后才发现的一格**：master 在本刀期间被别的会话推进）

收尾复核时实测到：主检出的 master 已从本刀开工时的 `72060993` **前进到 `faa04f9d`**。

| 项 | 读数 |
|---|---|
| 新提交 | `faa04f9d`「docs(wording): 端脑并入大脑仓的口径统一」｜**2026-12-16 01:46:45 +0800**｜149 files changed, 1499 insertions(+), 1499 deletions(-) |
| 是谁动的 | **不是本刀**：本刀对主检出只做过只读命令（`git status --short` / `git rev-parse`）；提交时间落在本刀 cargo 冷编译窗口（01:43→02:28）内 ⇒ ⇒ 别的会话把当时那 153 个在飞文件提交了 |
| 影响面 | 该提交是**文案改名批次**（149 个文件：`.github/**`、`scripts/**` 一类）⇒ ⇒ 但**含 1 个桌面端 Rust 文件** `shadow-desktop/src-tauri/src/provider_manager.rs` ⇒ ⇒ 实读该 diff：**改的是 `//!` 文档注释**（端脑 → 大脑／脑面 的措辞），提交说明自称「只改文案与注释、逐字替换、**无行为变更**」⇒ ⇒ **行为面无差异** ⇒ ⇒ **本刀出的包与它无功能关系** |
| 分支关系 | `72060993` 是 `faa04f9d` 的祖先 ⇒ ⇒ 本分支相对新 master **落后 1 个提交、领先 3 个提交**（本分支独有 3 笔集成提交） |
| 本刀处置 | **未 rebase、未合、未推**（保持「产物 ＝ 报告 ＝ 分支」三者同源）；rebase 与合线留给用户拍板 |
| 与本刀产物的关系 | 已装好的 exe ＝ **`72060993` 那一版**编译出来的二进制 ⇒ ⇒ 相对 master 当前源码**落后一笔文档注释改动**（无行为差异）⇒ ⇒ 若要把 master 合进来并重出包，那一版 exe 的 SHA 会变 ⇒ ⇒ **本报告给的 SHA 只对 `72060993` 这一版成立** |
| rebase 风险 | 实读 `git show --name-only faa04f9d`：**未动 `AGENTS.md`** ⇒ ⇒ rebase 预计**不会**在台账上再冲突；本分支唯一与它重叠的可能是 `scripts/**` 文案（闸脚本本身未改逻辑）⇒ ⇒ 仍按「两条台账条目都要保留、按码位降序排」的同一把尺子兜底 |

另：报告落点 `C:\Projects\iBLOC\shadow\.scratch\` 是**未跟踪目录**（主检出 `git status` 会显示一行 `?? .scratch/`）⇒ ⇒ 它不影响任何跟踪文件的干净度。