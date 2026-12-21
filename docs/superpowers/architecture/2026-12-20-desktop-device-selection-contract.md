# 桌面端设备选择 —— 设备契约（摄像头／麦克风／扬声器）

> **日期**：2026-12-20　｜　**分支**：`feat/device-selection-20261220`　｜
> **工作树**：`C:\Projects\iBLOC\shadow\.worktrees\feat-device-selection-20261220`
> **状态**：🔵 契约已定死并落进代码（枚举 ＋ 选择 ＋ 持久化 ＋ 设置页）；
 **采集与播放的实现本身**（陪伴模式视觉链、语音链）**不在这一刀**。
> **未合 master、未推远端**（合线另行授权）。

---

## §0 结论（先说结果）

1. **桌面端今天三类设备**都没有**可选中的设备**：摄像头在相机刀落地前
   连枚举都是空的；麦克风与扬声器走浏览器层，而**打包桌面端的
   `getUserMedia` 恒被拒**（wry 0.55.1 的权限闸只放行剪贴板）⇒ ⇒ 那一侧
   连设备名都拿不到。
2. **真相源＝系统枚举（Rust 原生）**：相机走 Media Foundation，音频走
   WASAPI（`IMMDeviceEnumerator`）⇒ ⇒ 真名 ＋ 稳定 id ＋ 真实状态。
3. **两套枚举的 id 不可互推**（Chromium 的 `deviceId` 是按源加盐的哈希）
   ⇒ ⇒ **以系统 id 为准并落盘**；浏览器 id **永不落盘**；需要时走
   **名字映射**，匹配不到就**回落默认并说真话**。
4. **「系统默认」是一个哨兵值**（`'default'`），不是某台设备的 id ⇒ ⇒
   默认行为与今天**逐字相同**。
5. **零新增依赖**：WASAPI 枚举用的是**既有直接依赖** `windows` 0.61 的
   **三个特性** ⇒ ⇒ 许可面零变化（MIT OR Apache-2.0）。

---

## §1 现状取证（三条链路，逐条读代码）

### §1.1 摄像头 —— **Rust 原生（相机刀，在飞）**

| 环节 | 位置 | 现状 |
|---|---|---|
| 枚举 | `src-tauri/src/camera/msmf.rs`（**未合线的在飞面**） | Media Foundation `MFEnumDeviceSources` ⇒ 真名 ＋ symbolic link |
| 枚举的命令面 | `src-tauri/src/video_source.rs:138-159`（在飞） | `enumerate_uvc` → `camera::backend().enumerate()` |
| **master 上的 `enumerate_uvc`** | `src-tauri/src/video_source.rs:135-140` | **恒返 `Ok(vec![])`**（webview 时代的桩） |
| 采帧 | `src-tauri/src/video_source.rs:167-176`（在飞） | `camera_capture(device_id)` —— **`device_id` 为空＝系统枚举序第一台** |
| 前端采样 | `src/lib/videoFrameSampler.ts:79` | `invoke('camera_capture')` —— **不传 deviceId** ⇒ 采的是「系统自挑的那台」 |
| 设备目录（前端） | `src/stores/videoSourceStore.ts:119-139` | `enumerateLocal()` → `invoke('enumerate_uvc')` ⇒ 填 `available` |
| 点名的能力 | `src-tauri/src/camera/mod.rs:98-102`（在飞） | `CameraBackend::capture(device_id)` —— **已经支持按 id 点名** |

⇒ ⇒ **摄像头这一格已经能点名了**（相机刀的 `camera_capture` 接受 `deviceId`），
缺的只是「设置页把选择存下来」与「采样那一行把选择传下去」。

### §1.2 麦克风 —— **浏览器层（`getUserMedia`）**

| 环节 | 位置 | 现状 |
|---|---|---|
| 采集（语音按钮） | `src/components/ui/voice-button.tsx:36-43` | `getUserMedia({audio:{sampleRate:16000,channelCount:1,echoCancellation,noiseSuppression}})` —— **没有 `deviceId`** ⇒ ⇒ 系统自挑 |
| 采集（长对话条） | `src/components/chat/LongConversationBar.tsx:204-211` | 同上，**没有 `deviceId`** |
| 电平表 | `src/lib/voiceEndpointDetector.ts:197-211` | `createWebAudioMeter(stream)` → `createMediaStreamSource` → AnalyserNode RMS |
| 录制与转写 | `src/lib/audio.ts:140-167`（webm→wav16k）＋ `src/lib/voiceTranscribe.ts` | `MediaRecorder`（webm/opus）→ 16 kHz 单声道 WAV → 大脑 ASR |

⇒ ⇒ **麦克风这一格今天没有任何设备枚举，也没有指定能力**；
而且**在打包桌面端里 `getUserMedia` 恒被拒** ⇒ ⇒ 这一格是「语音链那把刀」
的范围（与相机刀同形：整段搬到 Rust 原生）。

### §1.3 扬声器 —— **浏览器层（`HTMLAudioElement` ／ Web Speech）**

| 环节 | 位置 | 现状 |
|---|---|---|
| 合成 | `src/lib/tts.ts:391-398` | 大脑 `synthesizeSpeech`（颞叶）→ blob URL |
| 播放（主腿） | `src/lib/tts.ts:474-503` | `new Audio(url)` ＋ `audio.play()` —— **没有 `setSinkId`** ⇒ ⇒ 走系统默认输出 |
| 播放（兜底腿） | `src/lib/tts.ts:505-550` | `window.speechSynthesis.speak()` —— **Web Speech 根本不接受设备 id** |
| 静音探针（Rust） | `src-tauri/src/device_audio.rs:97-100`（探针 `:147`） | 只读**默认**输出端点（`GetDefaultAudioEndpoint(eRender, eConsole)`）的静音与音量 |
| 打断 | `src/lib/tts.ts:346-377`（`probeDeviceAudio`） | 静音 ⇒ 一次合成都不发 |

⇒ ⇒ **扬声器这一格今天既没有枚举，也没有指定能力**；
且**兜底腿（Web Speech）在原理上就不可能被指定输出设备**（这一条要写进
契约，别让人以为「选了就一定走那台」）。

### §1.4 现有枚举与指定能力一览

| 设备 | 枚举 | 能指定某台吗 | 枚举在哪一侧 |
|---|---|---|---|
| 摄像头 | ✅（相机刀，MF） | ✅（`camera_capture(device_id)`） | Rust 原生 |
| 麦克风 | ❌ | ❌ | （只有浏览器层，且打包端恒被拒） |
| 扬声器 | ❌ | ❌ | （只有浏览器层；Rust 侧只探默认端的静音） |

---

## §2 设备契约（**定死**）

### §2.1 统一描述（`src/lib/devices.ts` 的 `DeviceDescriptor`）

| 字段 | 含义 | 口径 |
|---|---|---|
| `deviceId` | **稳定 id** | 类型前缀 ＋ 平台路径的 FNV-1a64（16 位十六进制） |
| `label` | 友好名 | 系统的真名；**读不到就退回 id**（不编假名） |
| `kind` | 类别 | `camera` ／ `microphone` ／ `speaker` |
| `source` | 枚举来源 | `system`（真相源）／ `browser`（web 形态兜底） |
| `isDefault` | 是否这一类别的系统默认设备 | 相机＝**枚举序第一台**（与 `camera_capture` 的语义一致）；音频＝WASAPI 的默认端点 |
| `state` | 设备状态 | `active`／`disabled`／`unplugged`／`notpresent`／`unknown` |
| `platformPath` | 平台原生路径 | WASAPI 的 endpoint id ／ 摄像头的 symbolic link —— **点名用**，界面不显示 |

**id 命名空间**（三类互不撞号）：

- 摄像头：`uvc_<16hex>`（相机刀既有口径，本刀**沿用**，不另造）
- 麦克风：`wasapi_in_<16hex>`
- 扬声器：`wasapi_out_<16hex>`

### §2.2 「系统默认」怎么表示

**哨兵值 `'default'`**（`DEFAULT_DEVICE_ID`）—— 它**不是**任何一台设备的 id。
⇒ 「不点名，让系统挑」在契约里是**一个值**；
前端（`src/lib/devices.ts`）与 Rust（`src-tauri/src/devices/mod.rs`）
**各写一份常量，但值必须逐字相同**（本刀已对齐，前端有判据钉住）。

### §2.3 不可用设备怎么表示（**两件事，不许混**）

| 情形 | 表示 | 界面该说什么 |
|---|---|---|
| 枚举到了，但状态不对（拔了／被禁用／不在位） | 留在列表里，`state` 如实写 | 「你选的那台现在不在」 |
| 点名的那台**这次没枚举到** | `resolveSelection()` → `unavailable` | 同上 ＋ 给「回落到系统默认」的出口 |
| **枚举到了但现在不能用**（拔了／被禁用／不在位） | 同样 `unavailable`（`state` 另说） | 同上 —— 不许让下拉悄悄退回「系统默认」（那会让用户以为「它还在，只是没选中」） |
| **枚举还没跑完** | `enumeratedAt` 未落 | 「枚举中…」—— **不许先说「你选的那台不在」**（那是还没查就说没了） |
| **一台都没枚举到** | `errors[kind]` 里有错误码 | 「枚举失败：<码>」——**不是**「这台机器没有设备」 |

### §2.4 **两套枚举的 id：取舍与映射**

**事实**：Chromium 暴露给 JS 的 `deviceId` 是**按源加盐的哈希**
⇒ ⇒ **与系统 id 之间不存在可推导的映射**。

**取舍**：

- **以系统 id 为准**（落盘的是它）—— 它稳定：重启不变、驱动更新不变、
  可跨版本对照。
- **浏览器 id 永不落盘** —— 它每会话变（加盐）⇒ ⇒ 落盘它就是「下次指向
  一台不知名的设备」。
- **需要浏览器那一侧时，走名字映射**：`matchBrowserDevice()` 在**同一次
  枚举快照**内按友好名匹配（大小写与空白归一，**不跨类别**）。
  ⇒ ⇒ **匹配不到就是匹配不到** ⇒ ⇒ 调用方**回落默认并说真话**，
  **不许**按「第几个」猜。

**各消费方怎么用**（下一把刀照这张表接）：

| 消费方 | 需要哪套 id | 怎么点 |
|---|---|---|
| 摄像头采样（Rust） | **系统 id** | `camera_capture(deviceId)` 直接可用 |
| 麦克风采集（浏览器） | **浏览器 id** | 先用系统设备名 → 名字映射 → `getUserMedia({audio:{deviceId:{exact}}})`；映射不到 ⇒ 回落默认 |
| 扬声器播放（浏览器） | **浏览器 id** | `HTMLMediaElement.setSinkId()`（Chromium 有）＋ 名字映射；**Web Speech 无此能力** ⇒ ⇒ 兜底腿只能说「走默认」 |
| 会议录系统声音（Rust） | **系统 id** | WASAPI loopback（`eRender` 端点 ＋ `STREAMFLAGS_LOOPBACK`）—— 直接用 `platformPath` |

### §2.5 持久化口径

- **存储面**：桌面端**既有**的本地设置存储（zustand persist → localStorage），
  键名 **`shadow.devices.v1`**（与 `shadow.videoSources.v1` 等同族）。
- **落盘什么**：**只有选择**（三类各一个 id）⇒ ⇒ 落的是**系统 id**。
- **不落盘什么**：**枚举结果**（「此刻插着哪几台」是现场 ⇒ ⇒ 落盘就是
  一句谎：拔了还写着在）＋ 错误。
- **默认行为不变**：初始选择恒为 `'default'` ⇒ ⇒ 今天的行为逐字相同。

---

## §3 依赖清单与许可结论（**新增依赖＝零**）

| 项 | 结论 |
|---|---|
| **WASAPI 枚举** | 用**既有直接依赖** `windows` 0.61（`Cargo.toml` 已列）⇒ ⇒ **只加三个特性**：`Win32_Devices_FunctionDiscovery`（`PKEY_Device_FriendlyName`）、`Win32_UI_Shell_PropertiesSystem`（`IPropertyStore`）、`Win32_System_Com_StructuredStorage`（`PROPVARIANT`）＋ `Win32_System_Variant`（`IPropertyStore::GetValue` 的 cfg 要求它齐） |
| **新增 crate** | **零** |
| **许可面** | **零变化** —— `windows` 本来就在图里（MIT OR Apache-2.0） |
| **编译面** | 只多这四个特性的代码量；**不改** `windows` 版本（0.61 保持，与 gpu-allocator 那条补丁的约束一致） |
| **考虑过但没用：`cpal` 0.17.3** | 它**已在依赖图里**（经 `rodio`）⇒ ⇒ 提成直接依赖也是零新增编译量；**但它在 Windows 上不暴露稳定设备 id**（只有显示名）⇒ ⇒ **不能当真相源**（落盘没有身份）⇒ ⇒ 只在将来做 macOS／Linux 那一支时作为候选 |
| **macOS／Linux** | 诚实报 `DEVICES_UNSUPPORTED_PLATFORM`（**不是**空列表 —— 空列表与「真的没有设备」长得一样） |

---

## §4 第一刀落了什么

### §4.1 文件清单

| 文件 | 作用 |
|---|---|
| `shadow-desktop/src-tauri/src/devices/mod.rs` | 设备类型 ＋ 命令 ＋ 平台无关纯逻辑 ＋ 单测 |
| `shadow-desktop/src-tauri/src/devices/wasapi.rs` | Windows WASAPI 枚举（麦克风 ＋ 扬声器） |
| `shadow-desktop/src-tauri/src/devices/unsupported.rs` | 其它平台：诚实报不支持 |
| `shadow-desktop/src-tauri/src/lib.rs` | 注册 `devices::enumerate_audio_devices` |
| `shadow-desktop/src-tauri/Cargo.toml` | `windows` 加四个特性（**不加 crate**） |
| `shadow-desktop/src/lib/devices.ts` | **前端契约层**（描述／映射／解析／浏览器兜底） |
| `shadow-desktop/src/stores/deviceStore.ts` | **持久化面**（`shadow.devices.v1`，只落选择） |
| `shadow-desktop/src/components/settings/DevicesCard.tsx` | **设置页「设备」卡**（三行 ＋ 三个测试按钮） |
| `shadow-desktop/src/pages/SettingsPage.tsx` | 新增「设备」那一节（侧栏 ＋ 正文） |
| `shadow-desktop/src/i18n/{zh-CN,en-US}.json` | 新增 `settings.devices.*` 词条 |
| 三个测试文件 | 契约 ＋ 持久化 ＋ 卡片（**19 条全过**） |

### §4.2 真机读数（本机枚举，2026-12-20）

用同一份 Rust 源码编的独立探针跑出来的（不是模拟）：

```
ENUMERATE_OK count=52          （22 个麦克风端点 ＋ 30 个扬声器端点）
麦克风 active：
  麦克风 (camera)                     isDefault=true   ← 系统默认麦克风
  麦克风 (ToDesk Virtual Audio)
  麦克风阵列 (UU远程虚拟音频设备)
扬声器 active：
  扬声器 (UU远程虚拟音频设备)          isDefault=true   ← 系统默认扬声器
  扬声器 (ToDesk Virtual Audio)
  Realtek Digital Output (Realtek(R) Audio)
  扬声器 (Steam Streaming Speakers)
其余 41 个端点状态是 notpresent／unplugged／disabled（Windows 留下的幽灵记录）
```

⇒ ⇒ **这条读数同时验证了三件事**：① WASAPI 枚举真能跑（COM 初始化 ＋
属性存储读真名都成立）；② **状态位是真的**（幽灵设备被如实标成
`notpresent`，没被藏掉）；③ **默认设备识别成立**（`isDefault` 与系统
一致）。

⚠️ **幽灵记录这一格是实测才发现的** —— 枚举掩码用「全部状态」⇒ ⇒ 一台
机器上会看到几十个早就不在的设备 ⇒ ⇒ **下拉只放 `active` 的**
（`activeDevices()`），但完整列表仍然留着（界面要能说「你选的那台不在」）。

### §4.3 这一刀**没**落什么（留给各自那把刀）

- **采集与播放的实现本身**（约束明写）：
  · 摄像头：`videoFrameSampler.ts:79` 仍**不传** `deviceId` ⇒ ⇒
    「选了哪台摄像头」还没有真正生效（相机刀／视觉链那把接）。
  · 麦克风：`voice-button.tsx:36`／`LongConversationBar.tsx:204` 仍**不传**
    `deviceId` ⇒ ⇒（语音链那把接）。
  · 扬声器：`tts.ts:478` 的 `new Audio(url)` 仍**不设** `sinkId` ⇒ ⇒
    （语音链那把接）。
- **打包桌面端整体编译**（`cargo check` 整仓）—— 本机资源被别的构建占着
  ⇒ ⇒ 本刀只对**新增的那三个 Rust 文件**做了隔离编译与单测（见 §6）。
- **相机刀的那部分**（`src-tauri/src/camera/`）在主检出的**未跟踪在飞面**上
  ⇒ ⇒ 本刀**没碰**它 ⇒ ⇒ master 上 `enumerate_uvc` 仍是空桩 ⇒ ⇒
  「摄像头」那一行在合线前会显示「一个设备都没枚举到」（**说真话**）。

---

## §5 与「桌面端会议接入与纪要」的共用部分

### §5.1 那件事今天在哪

- 落地页有一节「会议接入与纪要」，**整节标「规划中」**
  （`landing/index.html:544-547`，路线图那条 `:665`）⇒ ⇒ **桌面端零实现**。
- 它要两件事：**录系统声音** ＋ **用 TTS 作答**。

### §5.2 可直接复用的（本刀落的这些）

| 会议要什么 | 复用本刀的哪一格 | 说明 |
|---|---|---|
| 「录哪一路系统声音」 | **扬声器那一行的选择 ＋ `platformPath`** | 录系统声音＝WASAPI 的 **eRender 端点 ＋ loopback** ⇒ ⇒ 「输出设备」与「录哪一路」是**同一个端点** ⇒ ⇒ 契约天然对齐 |
| 「用哪台设备出声」 | **扬声器那一行的选择**（同一个 store 键） | 会议里的 TTS 作答走的是同一条朗读链 ⇒ ⇒ **同一个选择**，不需要第二份 |
| 「录麦克风」 | **麦克风那一行的选择** | 同理 |
| 设备身份与持久化 | `DeviceDescriptor` ＋ `shadow.devices.v1` | 会议那条线**不另立一套**设备身份 ⇒ ⇒ 两个功能共享同一份落盘 |
| 「没有设备／设备不在」怎么表示 | §2.3 那张表 | 会议那条线的 UI 直接用同一套措辞 |

### §5.3 **不能**直接复用的（会议那把刀自己解决）

- **loopback 采集本身**（`AUDCLNT_STREAMFLAGS_LOOPBACK` ＋ `IAudioClient`
  环形缓冲）—— 本刀**只枚举**输出端点，**不采集**。
- **会议音频的分段与转写**（那是会议那条线的范围）。
- ⚠️ **一个已知错位**：会议要录的是**系统播放的那一路**，而本契约的
  「扬声器」选择默认是 `'default'`（系统默认输出）⇒ ⇒ 会议那条线若要
  「录用户选的那台以外的声音」，得用**枚举序之外的**那一层选择 ⇒ ⇒
  **这一格留给会议那把刀定**（本刀不替它决定）。

---

## §6 读数与验证（**分级别，标明是哪一级**）

| 级别 | 手段 | 读数 |
|---|---|---|
| **编译级（前端）** | `tsc -b`（工作树面） | **EXIT=0** |
| **编译级（前端）** | `eslint`（本刀 7 个文件） | **EXIT=0** |
| **判据级（前端）** | `vitest run`（三个新文件） | **19/19 全过**（3 文件） |
| **全量级（前端）** | `vitest run`（全仓 295 文件） | **2350 过 / 21 红** —— 那 21 条**全部是 master 上就有的**（见下方对照）⇒ ⇒ **本刀零新增红** |
| **闸级** | `scripts/check-i18n-key-completeness.mjs` | **EXIT=0**（被引用键 1436/1436，问题 0 条） |
| **编译级（Rust，本刀新增模块）** | 隔离 crate ＋ `cargo test`（真 `windows` 0.61.3 ＋ 那四个特性） | **编译通过 ＋ 4 条单测全过** |
| **真机级（枚举）** | 同上那个探针**真跑**在本机 | **ENUMERATE_OK count=52**（读数见 §4.2） |
| ⚠️ **未取到** | 整仓 `cargo check`（桌面端全量） | **没跑** —— 本机内存被别的会话的构建占着（机器级资源耗尽，**不是代码红**） |
| ⚠️ **未取到** | 真机级（装机后点那张卡） | **没跑** —— 本刀**不出包、不装机** |
| ⚠️ **未取到** | 摄像头那一行（枚举 ＋ 取帧） | **没跑** —— 相机刀在**未合线的在飞面**上 ⇒ ⇒ master 的 `enumerate_uvc` 是空桩 |


**全量面对照（本刀零新增红的证据）** —— 在**另一个干净工作树**
（`.worktrees/baseline-devices-20261220`，`git worktree add --detach master`，
**master 一字未改**）上跑同一批文件：

| 文件 | master 基线（干净工作树） | 本刀工作树 | 判定 |
|---|---|---|---|
| `tests/e2e/settings-persistence.test.tsx` | **14 红**（`LanSharedCard` 抛 `TypeError: Cannot read properties of undefined (reading 'length')` ⇒ ⇒ 整张设置页没渲染出来） | **14 红**（同一处、同一错） | **存量**（本刀没碰 `LanSharedCard`） |
| `tests/pages/ConversationPageAgui.test.tsx` | **3 红** | 3 红 | **存量** |
| `tests/pages/ConversationPageTokenStats.test.tsx` | **1 红** | 1 红 | **存量** |
| `src/__tests__/lanDiscoveryRemoved.test.ts` | **1 红** | 1 红 | **存量** |
| `src/lib/__tests__/clientTools.videoGen.test.ts` | 单独跑**绿**（全量跑时 10 s 超时 ⇒ ⇒ 负载型抖动） | 全量跑时 1 红 | **负载型抖动**（本机被别的会话占着） |
| `tests/e2e/conversation-lifecycle.test.tsx` | 单独跑**绿**（同上） | 全量跑时 1 红 | **负载型抖动** |
| **合计** | 21 红（19 存量 ＋ 2 抖动） | **21 红（同一批）** | ⇒ ⇒ **本刀零新增红** |

⚠️ **`settings-persistence` 那一族尤其要说清**：它红在「找不到
`settings.section.ui` 按钮」上 ⇒ ⇒ 看着像「本刀给设置页加了一节 ⇒ ⇒
页面结构变了 ⇒ ⇒ 断言失配」—— 但**基线工作树（master 一字未改）红在**
**同一个断言**上 ⇒ ⇒ **不是本刀带红的**；真正的病因是 `LanSharedCard`
抛异常把整张设置页打没渲染了（**存量债**）。

---

## §7 下一把刀怎么接（**逐条点名**）

1. **视觉链（摄像头）**：`src/lib/videoFrameSampler.ts:79` ⇒ ⇒ 把
   `deviceStore` 里 `selection.camera` 传给 `invoke('camera_capture',
   { deviceId })`；`'default'` ⇒ ⇒ 不传参数（保持「系统枚举序第一台」的
   既有语义）。
2. **语音链（麦克风）**：`voice-button.tsx:36` 与
   `LongConversationBar.tsx:204` ⇒ ⇒ 先用 `matchBrowserDevice()` 把系统
   选择映射成浏览器 id ⇒ ⇒ 映射不到就**不传** `deviceId`（回落默认）
   并在界面上说清。⚠️ 打包桌面端 `getUserMedia` 恒被拒 ⇒ ⇒ 这一格
   大概率要**整段搬到 Rust**（与相机刀同形）。
3. **语音链（扬声器）**：`src/lib/tts.ts:478` ⇒ ⇒ `new Audio(url)` 之后
   `setSinkId(浏览器 id)`；⚠️ **Web Speech 兜底腿做不到** ⇒ ⇒ 那条腿
   只能说「走系统默认」（契约里已写死）。
4. **会议那条线**：§5.2 的复用表 ＋ §5.3 的错位那一格。
