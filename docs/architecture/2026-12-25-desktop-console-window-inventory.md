# 桌面端启动黑窗逐扇归因（2026-12-25）

> **一句话**：桌面端**启动瞬间弹三扇黑窗**，三扇**全是 `nvidia-smi.exe`**
> —— 一个**控制台子系统**程序被裸起 ⇒ ⇒ 每次起它 Windows 就开一扇控制台窗口
> ⇒ ⇒ 本机默认终端是 Windows Terminal ⇒ ⇒ 用户看到的是**一扇 Terminal/命令行窗口**。
> ⇒ ⇒ **根因不在桌面端自己的代码**，而在**桌面端内嵌的那条神经链**（neuron 的设备探测）。

---

## ⓪ 读数口径（证据怎么来的，局限是什么）

| 项 | 读数 |
|---|---|
| 装机位 | `%LOCALAPPDATA%\Shadow Desktop\shadow-desktop.exe` |
| 大小／时间 | **611,245,056 B** ／ 2026-12-25 **08:57:16**（与用户侧事实逐字一致） |
| 版本 | 0.0.1（tauri.conf.json） |
| 安装包 | `C:\ct\desktop\release\bundle\nsis\Shadow Desktop_0.0.1_x64-setup.exe`（749,881,903 B，sha256 42CFCB34…3FF8） |

**抓取手段（只读枚举）**
1. **进程表高频差分** —— `Get-CimInstance Win32_Process` 按 `ParentProcessId` 过滤，每 30–250 ms 一轮，
   新 PID 立即取 `CommandLine` ＋ `ExecutablePath`（⇒ 短命的进程也能抓到命令行）；
2. **窗口枚举** —— `EnumWindows` ＋ `GetClassNameW`（类名 `ConsoleWindowClass`）＋
   `GetWindowThreadProcessId` ＋ `GetWindowTextW`（控制台窗口标题 ＝ 那个 exe 的路径）；
3. **进程树枚举** —— `Win32_Process` 的 `ProcessId`／`ParentProcessId` 逐层展开。

**⚠ 局限（如实记，不当「没问题」）**
- **ETW／Process Monitor 级证据未取到** —— `wpr -start GeneralProfile -filemode` 返回
  **Error code: 0xc5585011**（"Failed to enable the policy to profile system performance"）
  ⇒ ⇒ **本会话未提权** ⇒ ⇒ 那一档拿不到；
- **`Win32_ProcessStartTrace` 事件订阅在本机零事件**（实测 0 行）⇒ ⇒ 改用「进程表高频差分」兜底
  ⇒ ⇒ **短于一个采样间隔（<30 ms）的进程会漏**（本刀抓到的三条 nvidia-smi 全部 ≥ 100 ms，不受影响）；
- **抓的是第二个实例** —— `src-tauri/src/lib.rs:492` 挂了 `tauri_plugin_single_instance`
  ⇒ ⇒ 第二实例起完即退出 ⇒ ⇒ 但它跑的是**同一条启动路径** ⇒ ⇒ 三扇黑窗与首实例同源；
- **运行期用真首实例补测** —— 用户 11:35:31 起的那个实例（PID 15816）实测 **55 秒窗口内子进程只有
  `msedgewebview2.exe`（1 个）** ⇒ ⇒ **运行期零弹窗** ⇒ ⇒ **全部黑窗都发生在启动瞬间**。

---

## ① 逐扇归因表（真机读数）

**基线**：本轮抓取 APP_PID=16636（2026-12-25 11:45:51.393 起），
前一��同样本亦在 11:44:04.734 起过一次，两轮读数逐字一致。

| 扇 | 时刻 | 进程 | 完整命令行 | 可执行文件 | 父进程 | 仓内 file:line | 产品功能 |
|---|---|---|---|---|---|---|---|
| **1** | 11:45:51.709 | `nvidia-smi.exe` | `"nvidia-smi" --query-gpu=index,memory.total --format=csv,noheader,nounits` | `C:\WINDOWS\system32\nvidia-smi.exe` | **16636 ＝ shadow-desktop.exe** | **neuron/src/accel.rs:2090**（`vram_via_nvidia_smi()`） | **显存探测**（显存池账本 ＋「推理档位」卡） |
| **2** | 11:45:52.182 | `nvidia-smi.exe` | `"nvidia-smi" --query-gpu=index --format=csv,noheader` | 同上 | **16636 ＝ shadow-desktop.exe** | **neuron/src/accel.rs:1761**（`nvidia_smi_gpu_count()`） | **机器设备探测**（这台机器有几张 NVIDIA 卡） |
| **3** | 11:45:52.417 | `nvidia-smi.exe` | `"nvidia-smi" --query-gpu=index,compute_cap --format=csv,noheader` | 同上 | **16636 ＝ shadow-desktop.exe** | **neuron/src/accel.rs:2001**（`detect_compute_capability()`） | **算力档探测**（计算能力 major/minor） |

**每扇黑窗的「为什么是一扇窗」**（另一次抓取的实证）：
`11:44:05.472 nvidia-smi(ppid=22828) → 11:44:05.490 conhost.exe(ppid=28096)`
⇒ ⇒ **一个控制台程序 ⇒ 一个 conhost**；本机默认终端是 Windows Terminal ⇒
⇒ 宿主是 `OpenConsole.exe -Embedding` ＋ `WindowsTerminal.exe -Embedding`（11:44:05.492／.495）
⇒ ⇒ **用户看到的是 Terminal/命令行窗口**，不是老式 conhost 黑框。

⚠ **订正（本刀第二遍补上；第一遍说漏了一环）** ——
**那扇「可见」的窗不是 `nvidia-smi`／`conhost` 自己的窗口**：
`OpenConsole.exe`／`WindowsTerminal.exe` 的 **父进程是 `svchost.exe`（pid 1360 ＝ 控制台窗口代理）**
⇒ ⇒ 是**代理**替这条控制台程序去开的窗
⇒ ⇒ **只盯「子进程树」会漏看那一扇窗**（本刀第一遍正是这样漏的：抓到了 conhost，没抓到窗）
⇒ ⇒ **归因指标必须包含「代理拉起了谁」**（口径见 ④-4 探针 A）。

### 调用链（三扇同源）

```
桌面端启动
  └─ src-tauri/src/lib.rs:288        encephalon::Embedded::boot(...)
      └─ encephalon/src/embedded.rs:162 → :193/:196   neuron_embed::start_neuron_router_only_*
          ├─ neuron/src/server/state.rs:412            HostCapabilities::detect_cached()
          └─ neuron/src/config.rs:996                  HostCapabilities::detect_cached()
              └─ neuron/src/accel.rs:353  detect_cached() → :332 HostCapabilities::detect()
                  ├─ :334 detect_vram()                → :2053 → :2090 Command::new("nvidia-smi")   ← 扇 1
                  ├─ :337 detect_machine_device()      → :1720 → :1761 Command::new("nvidia-smi")   ← 扇 2
                  └─ :343 detect_compute_capability()  → :2001 Command::new("nvidia-smi")          ← 扇 3
```

**⇒ ⇒ 三扇是**同一个函数**（`HostCapabilities::detect()`）里的三条探测** ⇒ ⇒ 一处改掉，三扇一起消。

---

## ② 逐扇判定（分档：①原生 API ②跨平台依赖库 ③保留命令 ＋ 无窗口封装）

> 口径（2026-12-25 用户逐字定，替代先前那版）：**①先找成熟跨平台依赖库
> （Rust crate 或 Tauri 生态插件）用它替掉外部命令；②没有合适库时才用系统原生 API；
> ③最后才自己写命令，且必须收口静默/无窗口副作用。**
> **无窗口封装只是第三档的兜底，不是首选处置。**
> 追加口径：**桌面端要兼容 macOS／Linux／Windows** ⇒ ⇒ Windows 专有硬编码不许当唯一出路。

### 扇 1／2／3（nvidia-smi ×3）—— **落在第 ② 档（跨平台依赖库）**

| 候选 | 库 | 许可 | 平台覆盖 | 维护状态 | 为什么选／不选 |
|---|---|---|---|---|---|
| **首选** | **`cudarc`**（candle 家族，neuron 已间接依赖 candle） | MIT OR Apache-2.0 | Windows / Linux（**无 macOS**） | 活跃（candle 维护者本人） | **CUDA *driver* 绑定**（`dynlink` 特征：运行时加载 `nvcuda.dll`，**不需要 CUDA toolkit／nvcc**）⇒ `CudaContext::device_count()`／`total_mem()`／`cuDeviceGetAttribute(CU_DEVICE_ATTRIBUTE_COMPUTE_CAPABILITY_*)` **一次性替掉三条 nvidia-smi** ⇒ **进程内、零子进程、零弹窗**。⚠ neuron 里**已经有这条腿**（`accel.rs:2076 vram_via_cuda_driver`），但它被 `#[cfg(feature = "cuda")]` 门控 ⇒ ⇒ **出厂 CPU 档编不进** ⇒ ⇒ 于是只剩 nvidia-smi 那条腿 ⇒ ⇒ **把这条腿从 feature 门控里放出来**即可。 |
| 备选 | `nvml-wrapper`（NVML 绑定） | MIT OR Apache-2.0 | Windows / Linux（**无 macOS**） | 稳定但发布节奏慢（0.10.x） | 也能替掉三条，但**覆盖面更窄**（无 macOS），且 NVML 在 Windows WDDM 下**逐进程**显存列是 `[N/A]`（逐字：`accel.rs:1739` 的注释）⇒ ⇒ 不如 driver API 口径统一。 |
| 不用第 ① 档（原生 API） | —— | —— | —— | —— | 这一族「原生 API」与「跨平台库」**是同一件事的两种说法**（CUDA driver API 本身就是系统原生 API）⇒ ⇒ 能落到 ② 就不落到 ③。 |
| 不用第 ③ 档（保留命令＋无窗口旗标） | —— | —— | —— | —— | ③是**兜底**；更关键的是 **macOS 那条腿**（`accel.rs:1781`／`:3031` 的 `system_profiler`）在 macOS 上**照样会弹窗** ⇒ ⇒ 只给 Windows 加旗标**解决不了「三平台都不弹」**这件事 ⇒ ⇒ 与「三平台兼容」口径冲突。 |

**⚠ 代价（必须由用户拍板）**：把 `cudarc` 提成 neuron 的直接依赖 ＝ **新增依赖**
⇒ ⇒ 与本刀「不新增依赖」的原始口径冲突 ⇒ ⇒ 属**需要拍板的那一点**。

### 桌端自己那处漏网（`vr_glasses.rs` 的 `taskkill`）—— **落在第 ③ 档（保留命令 ＋ 无窗口封装）**

| 项 | 判定 |
|---|---|
| 是什么 | `taskkill /IM mirage-vr.exe /F`（停 VR sidecar 时按**名字**收同族全部实例） |
| 为什么不能落第 ② 档 | 「**按名字**收同族全部实例」这个语义，在 Windows 要 Toolhelp32、Linux 要 `/proc`、macOS 要 `sysinfo` ⇒ ⇒ **三个平台各写一遍** ⇒ ⇒ 没有一个现成单库覆盖这个语义 ⇒ ⇒ 分叉面远大于收益。 |
| 为什么不能落第 ① 档 | 同上（原生 API 枚举进程名＝同一件事的三个平台三份实现）。 |
| **处置** | **保留命令 ＋ 收口到 `quiet_process::std_command("taskkill")`**（本刀已落）⇒ ⇒ Windows 下**不弹窗**；非 Windows 面上 `quiet_process` 是**零旗标的原样命令** ⇒ ⇒ **不阻塞 Linux／macOS 构建**。 |

---

## ③ 跨仓 spawn 点全清单（**已知缺口**：这些点今天仍是裸起）

| 仓 | file:line | 命令 | 何时 | 会弹窗？ |
|---|---|---|---|---|
| neuron | `src/accel.rs:2090` | `nvidia-smi --query-gpu=index,memory.total` | **启动** | ★**是（扇 1）** |
| neuron | `src/accel.rs:1761` | `nvidia-smi --query-gpu=index` | **启动** | ★**是（扇 2）** |
| neuron | `src/accel.rs:2001` | `nvidia-smi --query-gpu=index,compute_cap` | **启动** | ★**是（扇 3）** |
| neuron | `src/accel.rs:1781`、`:3031` | `system_profiler` | 启动（macOS 腿） | macOS 上会 |
| neuron | `src/accel.rs:3250` | `pnputil` | Windows 设备枚举 | 会 |
| neuron | `src/accel.rs:3367` | `cmd /C ver` | Windows 版本读数 | 会 |
| neuron | `src/accel.rs:3382` | `powershell` | Windows 版本读数 | 会 |
| neuron | `src/imagegen/registry.rs:60`、`src/music/registry.rs:83` | `nvidia-smi --query-gpu=memory.total` | 图像／音乐注册面 | 会 |
| neuron | `src/runtime_artifacts/device.rs:154` | `nvidia-smi --query-gpu=index,memory.total,memory.free` | 运行时工件 | 会 |
| neuron | `src/models/huggingface.rs:300,454` | `hf` CLI | **模型下载** | 会 |
| neuron | `src/models/modelscope.rs:24,315` | `modelscope` CLI | **模型下载** | 会 |
| neuron | `src/runtime_artifacts/archive.rs:328` | `tar` | 解包 | 会 |
| neuron | `src/tts/voxcpm_burn/tokenizer.rs:339` | `python` | TTS 分词 | 会 |
| encephalon | `src/gateway/l2_nvr.rs:177` | `ffmpeg` | NVR | 会 |
| encephalon | `src/visual_task/frame_sources.rs:417,953,969` | `ffmpeg` | 视觉任务 | 会 |
| encephalon | `src/visual_task/frame_sources.rs:1018,1031,1062,1073,1207,1230` | `openssl`／`open(` | 视觉任务 | 会 |
| encephalon | `src/mcp/transport_clients.rs:151` | 任意 MCP 命令 | MCP | 会 |
| encephalon | `src/api/agent_management.rs:533,552` | 任意命令 | 代理管理 | 会 |
| synapse | `src/mcp/stdio_client.rs:40` | 任意 MCP 命令 | MCP | 会 |
| **shadow-desktop** | `src-tauri/src/vr_glasses.rs:115` | `taskkill` | 停 VR | ★**本刀已收口** |
| shadow-desktop | `worktree_manager.rs`／`opencode_manager.rs`／`vr_glasses.rs:82` | `git`／`opencode`／`sh`／`mirage-vr.exe` | 按需 | 早已走 `quiet_process` ✔ |

**⇒ ⇒ 归因结论**：**启动那三扇**＝neuron 的设备探测；**其余的**＝按需功能（模型下载／视觉任务／MCP），
**运行期**才会触发（本轮 55 秒运行期实测零弹窗）。

---

## ④ 这一刀在 shadow 仓落了什���

| 文件 | 改动 | 分档 |
|---|---|---|
| `shadow-desktop/src-tauri/src/vr_glasses.rs` | `taskkill` 改走 `quiet_process::std_command`（第 ③ 档） | ③ |
| `shadow-desktop/src-tauri/src/quiet_process.rs` | ① 口径写进文件头（**这一层是兜底不是首选**＋**三平台兼容**约束）；② ＋**crate 内收口单测** `spawn_audit`／`windows_flag_is_create_no_window`／`quiet_process_is_wired` | —— |
| `scripts/check-desktop-quiet-spawn.mjs`（**新**） | 源码级闸：**11 条判据**（收口／旗标值／两个入口／封装在位／不许靠全路径蒙混／taskkill 必须经封装）＋ **9 条变异探针** | —— |
| `.github/workflows/desktop-quiet-spawn.yml`（**新**） | **独立成文件**接进 CI（共享的 `ci.yml` 零改动 ⇒ ⇒ 零冲突面） | —— |

---

## ④-2 机制级真机读数：CREATE_NO_WINDOW 到底管不管用

**为什么要单独验这一格** —— 归因表里那三扇窗是「**控制台程序被裸起**」
⇒ ⇒ 收口到 `quiet_process` 的前提就是「**CREATE_NO_WINDOW 真的不弹窗**」
⇒ ⇒ 这是一条**不该只靠文档相信**的断言 ⇒ ⇒ 拿真机验。

**探针**（`C:\Projects\iBLOC\.local\logs\popup-knife\quiet_probe.rs`）
—— 一个 **GUI 子系统**（`#![windows_subsystem = "windows"]`）的小程序，
**复现桌面端那个条件**（GUI 父进程 → 控制台子进程），起一个 `cmd.exe /C echo`：
· `plain` 档：`std::process::Command::new("cmd.exe")`（**裸起**）；
· `quiet` 档：同一段代码 ＋ `creation_flags(0x0800_0000)`（**CREATE_NO_WINDOW**）。

**读数**（窗口枚举 6 ms 一轮，扫全部顶层窗口类名 ＋ 可见性 ＋ 标题）：

| 档 | 枚举到的窗口 | 判定 |
|---|---|---|
| `plain` | T+0.697s 出现 `class=Windows Terminal 173f180b40b2c48c` ＋ `class=CASCADIA_HOSTING_WINDOW_CLASS`，title=`Windows Terminal`（pid 19316 ＝ 终端宿主） | **弹了一扇** |
| `quiet` | **零**（窗口总数 325 vs plain 的 332；差出来的 7 条全在 plain 侧） | **一扇也没有** |

⇒ ⇒ **同一个子进程、同一台机器、只差一个旗标 ⇒ ⇒ 一个弹窗、一个不弹**
⇒ ⇒ **CREATE_NO_WINDOW 这一档是有效的** ⇒ ⇒ 本仓那处 `taskkill` 的收口成立。

⚠ **顺带钉住一件事**：这台机器的默认终端是 **Windows Terminal** ⇒ ⇒
控制台宿主是 `OpenConsole.exe -Embedding` ＋ `WindowsTerminal.exe -Embedding`
⇒ ⇒ **用户看到的「命令行黑窗」其实是一扇 Terminal 窗口**
⇒ ⇒ 归因时**只盯 `ConsoleWindowClass` 会漏**（本刀第一遍就漏过一次，
改成扫全部窗口类名才抓到）。
---

## ④-3 桌面端闸族 A/B 读数（零新增核对）

**命令**：`node scripts/<闸>.mjs`（工作树）｜**基线**：master 主检出（同一批闸）

| 闸 | 本刀分支 | master 基线 | 判定 |
|---|---|---|---|
| `check-desktop-quiet-spawn.mjs`（**新**） | **EXIT=0** ｜判据 11/11 ｜自检 9/9 | ——（新闸） | ✔ |
| `check-mirage-desktop.mjs` | EXIT=1 ｜**157 条判据 / 1 条不成立** | EXIT=1 ｜**157 条判据 / 1 条不成立** | **逐字同数 ⇒ 存量红，零新增** |
| `check-desktop-test-assertions.mjs` | EXIT=1 ｜R5 替身空转 ×1（`CapabilityDefaultsCard.test.tsx:478`） | 同一条（仓内台账已登记的存量红） | **存量红，零新增** |
| `check-desktop-camera.mjs` | EXIT=0 | —— | ✔ |
| `check-desktop-pet-window.mjs` / `check-desktop-pet-policy.mjs` | EXIT=0 / EXIT=0 | —— | ✔ |
| `check-desktop-menu-library.mjs` | EXIT=0（变异 12/12） | —— | ✔ |
| `check-desktop-overlay-surface.mjs` | EXIT=0（变异 50/50） | —— | ✔ |
| `check-desktop-acp-dispatch.mjs` | EXIT=0 | —— | ✔ |
| `check-desktop-single-a2ui-carrier.mjs` | EXIT=0 | —— | ✔ |
| `check-desktop-keyword-wake.mjs` | EXIT=0（三态 hit/miss/timeout） | —— | ✔ |
| `check-desktop-mic.mjs` | EXIT=0 | —— | ✔ |
| `check-gate-tally-coverage.mjs` | `desktop-quiet-spawn.yml` ✔ 闸步 1 ｜ 经由通道 1 ｜ 有闸的 job 1 ｜ 有分母 1 | —— | ✔ |
| `check-gate-discipline.mjs` | EXIT=1 ｜共 **68** 条违规 ｜**本刀那道闸不在名单里**（D1–D5 全过：`--self-test` 在／自检绿／印 N/N／已接进 CI／能退 2 判不了） | 另起一遍跑在 master 上做对账（**在飞**） | 本刀**零新增**（那 68 条全是**别的闸**的既有缺口） |
| 新 workflow YAML | `python -c "yaml.safe_load(...)"` ⇒ **YAML_OK**（job 1 个 ／ step 6 步） | —— | ✔ |
---

## ④-4 替代路线机制级真机读数（甲案／乙案各自的机制证据）

**为什么要单独验这一格** —— ②节里那两套处置此前只是**推理**：
「同一条命令加一个旗标到底还弹不弹窗」「命令那一层能不能被库整层替掉」
都还没有**真机读数** ⇒ ⇒ 这一节各拿一个**独立探针**验一遍。
**两个探针都不碰 neuron 任何文件**（只在 `C:\Projects\iBLOC\.local\logs\popup-knife\` 下）。

### 探针 A（甲案）：GUI 父进程 ＋ **桌面端真实那条 nvidia-smi 命令**

`cudarc_probe\src\bin\probe_gui.rs` —— `#![windows_subsystem = "windows"]`（**GUI 子系统**，
复现桌面端那个条件：GUI 父进程 → 控制台子进程），
跑**与桌面端扇 1 逐字同一条**命令：
`"nvidia-smi" --query-gpu=index,memory.total --format=csv,noheader,nounits`。
两档只差一个旗标：`plain` 裸起／`quiet` ＋ `creation_flags(0x0800_0000)`（CREATE_NO_WINDOW）。

**指标口径**：看的是「**控制台窗口代理（svchost，pid 1360）拉起了谁**」 ＋
「有没有**可见**的控制台窗」—— 因为**那扇可见窗不属于 nvidia-smi**（见 ① 节末尾的订正）。

| 档 | 代理拉起的控制台宿主 | 抓到的可见控制台窗 | nvidia-smi 的 stdout |
|---|---|---|---|
| `plain` | **3/3 轮都有**：`OpenConsole.exe -Embedding` ＋ `WindowsTerminal.exe -Embedding`（ppid=1360） | 第 2 轮抓到一扇：`class=CASCADIA_HOSTING_WINDOW_CLASS`／`title=Terminal`／**visible=True** | `"0, 24576"` |
| `quiet` | **0**（3/3 轮一个都没起） | **0** | `"0, 24576"`（**逐字相同**） |

⇒ ⇒ **同一个命令、同一台机器、只差一个旗标 ⇒ ⇒ 一边被代理拉起可见控制台窗、一边连宿主都不起**
⇒ ⇒ **甲案（第 ③ 档：无窗口收口）在机制上成立**。
⚠ **数据面零影响**：两档 stdout 逐字相同 ⇒ ⇒ 收口**不改变任何读数语义**。

### 探针 B（乙案）：cudarc 库路线（**进程内 FFI，零子进程**）

`cudarc_probe\src\main.rs` —— `cudarc 0.19.10`，
`default-features = false` ＋ `features = ["std","driver","dynamic-loading","cuda-13040"]`
（`dynamic-loading` ⇒ 运行时加载 `nvcuda.dll` ⇒ **编译期不需要 CUDA toolkit／nvcc**；
`cuda-13040` 只是 `cudarc` 的 build.rs 强制要求的「版本档」，纯编译期 cfg）。

| 项 | 库路（cudarc） | 命令路（nvidia-smi ＋ 旗标） |
|---|---|---|
| 子进程数 | **0**（child_count=0，grandchild_count=0） | 1（`nvidia-smi.exe`） |
| 设备数 | `device_count = 1` | `index` → `0` |
| 显存 | `total_mem_bytes = 25,769,279,488`（＝24575 MiB 整） | `memory.total` → `24576` |
| 算力档 | `compute_cap = 8.6` | `compute_cap` → `8.6` |

⇒ ⇒ **三个数据点逐个对上**（设备数／算力档**逐字相同**）。
⇒ ⇒ **子进程 0 个** ⇒ ⇒ **结构上不可能弹窗**（没有外部进程 ⇒ 没有控制台 ⇒ 没有宿主窗）。
⚠ **唯一口径差**：显存 **24575 MiB（driver API 真值） vs 24576 MiB（nvidia-smi 取整）**，
差 **0.5 MiB**（25,769,803,776 − 25,769,279,488 = 524,288 B）⇒ ⇒ 是**取整**，不是能力差。
⚠ **平台口径**：`cudarc` **无 macOS 支持** ⇒ ⇒ 乙案**只解 Windows 一侧**；
macOS 那条腿（`accel.rs:1781`／`:3031` 的 `system_profiler`）**乙案管不着**。

---

## ⑤ 仍然欠着的（如实记）

1. **那三扇启动黑窗本身 —— 未消** ⇒ ⇒ 三个 spawn 点在 **neuron** 仓 ⇒ ⇒
   **本仓授权范围是 shadow**（Bunny 2026-12-25 约定：「不动 shadow 以外其他仓」）⇒ ⇒ 未改。
   ⇒ ⇒ **待用户拍板的那一点**：是否授权动 neuron（该仓此刻另有在飞面，索引有 52 条暂存差异）。
   ⇒ ⇒ 备好的两套处置见交付件 `neuron-quiet-spawn-proposal.md`（第 ③ 档免依赖版 ／ 第 ② 档 `cudarc` 版）。
2. **装机级读数未取** ⇒ ⇒ 缺「**用新的 master 尖端重出整包 ＋ 装机**」⇒ ⇒ 这一格只能等出包刀。
3. **Linux／macOS 侧编译判定未取** ⇒ ⇒ 本机只有 Windows ⇒ ⇒ 缺「Linux／macOS 上 `cargo check` 通过」的读数
   （第 ② 档方案里 `cudarc` 在 macOS 上无对应实现 ⇒ ⇒ macOS 那条腿要另配 `system_profiler` 替代或 `sysinfo`）。
4. **台账未落** ⇒ ⇒ 本仓台账的追加要走圈码纪律（`scripts/check-ledger-codepoint-take.mjs`）＋
   主检出的 `AGENTS.md` 此刻**有在飞暂存改动** ⇒ ⇒ 本刀不碰它。
