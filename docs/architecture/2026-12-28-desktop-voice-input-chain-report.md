# 桌面端语音输入链路 —— 缺件清单与第一刀（2026-12-28）

> 本件答两件事：❶ **桌面端语音输入那条链现在缺哪些组件／配置才跑不起来**
> （逐项有据）＋ ❷ **第一刀做了什么**（已落地的那部分）与它的读数。
>
> ⚠️ **事实前提（用户 2026-12-28 澄清）**：桌面端语音识别**此前从来没真正
> 用过** ⇒ ⇒ **不是「用过之后坏的回归」** ⇒ ⇒ 本件按「这条链**从来没跑
> 通过**」来查 ⇒ ⇒ 结论是**结构性缺口**，不是回归。
>
> ⚠️ **本件的边界**：只答**桌面端聊天语音输入**那条链（录音采集 → VAD/ASR
> → 回填到输入框）。**陪伴模式**（麦常开 ＋ 端点判定 ＋ 全双工）与**唤醒**
> 另有各刀，本件只在与本链**共用**的地方点到为止。
>
> ⚠️ **纪律**：出包工作树建在 `C:\ct\br\shadow\.worktrees\desk-voice-local-asr-20261228`
> （**与既有出包工作树同深度** ⇒ ⇒ 桌面端 5 级上溯的 path 依赖落在
> `C:\ct\br\encephalon`／`C:\ct\br\neuron`，**不是** `C:\Projects\iBLOC\*`）；
> 编译沿用外置 cargo target 目录 `C:\ct\desktop`；基点写**显式 sha**
> `d4106d54`；编译期间**未改** `C:\ct\br\neuron` 的 HEAD 或工作树。

---

## ❶ 一句话结论

**桌面端那条链的采集、枚举、回填三段都在；缺的是「识别」那一段的立足之地**
—— 它把识别**整个外包**给了大脑的 ASR 面，而大脑那条解析序的**最后一条
（按语种挑）只看注册表、不扫盘** ⇒ ⇒ **权重明明在盘上也回
`NoRegisteredModel`** ⇒ ⇒ 加上**桌面端渠道的随包权重里既没有 ASR 也没有
VAD**（移动端至少随包了 VAD）⇒ ⇒ **这条链从来没有跑通过的路径**。

⇒ ⇒ **第一刀**：把**已经在桌面端二进制里**的那份进程内识别能力
（sherpa-onnx：SenseVoice ＋ Silero VAD）从「唤醒那条腿内部」搬到
**crate 根**，接成聊天语音输入的**第二条腿**；两条腿的解析序写成
「**脑腿优先、本机腿兜底**」，并把**哪条腿出的字**显式报出来。

---

## ❷ 缺件清单（逐项：缺什么 / 为什么 / 怎么补）

> 每一项的证据都给到 `文件:行`。**没做的项写明「为什么没做」**（多为
> 「不在这一刀的范围」或「动的是别的仓」）。

### ❶❶ 桌面端聊天语音输入**没有自己的 ASR 腿**（识别整个外挂给大脑）

- **缺什么**：一条**进程内**的识别腿。现状是：`lib/voiceTranscribe.ts`
  → `POST /api/encephalon/voice/transcribe`（脑腿）；原生侧那份 sherpa
  识别器住在 `src-tauri/src/wake/asr.rs`，模块**私有**
  （`src-tauri/src/wake/mod.rs:25` 的 `mod asr;`）⇒ ⇒ 聊天那条腿
  **够不着**它。
- **为什么**：
  - 桌面端**明明已经把这份能力编进二进制**——`sherpa-onnx` 是
    `src-tauri/Cargo.toml` 的**直接依赖**（vendored，`[dependencies]`
    一节 ＋ `[patch.crates-io]` 同源），`sherpa` 还在 **default
    features** 里 ⇒ ⇒ 那道门是**开的**。
  - 而脑腿那条解析序的最后一条（按语种挑）**只看注册表、不扫盘**
    ⇒ ⇒ 权重在盘上也回「没装引擎」。
- **怎么补**：**这一刀已补**（见 ❸）。另有一格**属 neuron 仓、本刀未动**：
  `neuron/src/asr/registry.rs` 的 `select_model_for_language`（:183-215）
  在注册表空时只报 `NoRegisteredModel`；而磁盘自愈
  `first_downloaded_asr_model()`（:144-163）**只**从
  `lazy_default_runtime()`（:392-400）可达 ⇒ ⇒ 那条路**够不着**磁盘自愈
  ⇒ ⇒ 那一格应改成与 embedding／llm 两条腿同形（该文件 :102-107 的注释
  自己写着「ASR 这条腿当时没跟上」）。

### ❶❷ 「盘上有权重 ⇒ 下载完就能用」那一格，桌面端**结构上够不着**

- **缺什么**：客户端不发语种时大脑本该走的那条磁盘自愈路。
- **为什么**（这条是**实测链条**，逐跳可查）：
  1. 客户端**恒发** `language`（`lib/voiceTranscribe.ts` 的
     `transcribeAudio(wavBase64, 'wav', locale, …)`，`locale` 默认
     `'zh'`）⇒ ⇒ 语种恒**不为 Unknown**；
  2. 大脑 `encephalon/src/api/voice.rs` 的 `select_asr`（:915）因此恒走
     「语种明确 ⇒ 按语种挑」那条（:985-1007）⇒ ⇒ 恒**不进**「语种未知 ⇒
     `lazy_default_runtime()`」那条（:1009-1011）；
  3. `runtime_for_language(None, lang)` → `select_model_for_language`
     → **只看 `self.registered`** ⇒ ⇒ 空 ⇒ `NoRegisteredModel: register
     at least one ASR model (none of them can understand Chinese)`。
- **怎么补**：**这一刀在桌面端侧补了**（本机腿直读模型库，绕开注册表）；
  **neuron 侧那一格另立一刀**（属另一个仓，本刀未动）。

### ❶❸ 桌面端渠道的**随包权重**里没有 VAD，也没有 ASR

- **缺什么**：`scripts/neuron-channels.json` 的 `desktop-cpu` 渠道
  `bundled_models` = `face-yunet`／`face-mobilfacenet-onnx`／
  `face-mobilfacenet-data`／`campplus` —— **没有 `vad-silero`**；
  而 `mobile-android` 渠道的 `bundled_models` **有** `vad-silero`。
  ASR 权重（SenseVoice）**两个渠道都没有**。
- ⚠️ **一条容易看错的证据（2026-12-28 实测补）**：既有出包工作树的
  `src-tauri/resources/models/vad/silero-vad/silero_vad.onnx` **是在的**
  ⇒ ⇒ 看着像「桌面端随包了」⇒ ⇒ **不是**：那份是
  `scripts/fetch-bundled-models.mjs` **拉进构建树**的（拉取器读的是整本
  清单，不按渠道筛）⇒ ⇒ 而**进不进安装包**由
  `shadow-desktop/src-tauri/tauri.conf.json` 的 `bundle.resources` 决定
  ⇒ ⇒ 那一栏**没有** `resources/models/vad/...`
  ⇒ ⇒ **权重构建树里有、安装包里没有** ⇒ ⇒ 出厂即缺。
- **为什么**：VAD 那份 1.8 MB 的权重便宜、移动端已随包（移动端
  `lib/services/models/builtin_models.dart` 的 `kBuiltinModels` 里
  `vad/silero-vad` 与 `campplus` 两件标了「宿主拷」，
  `android/.../BuiltinModels.kt` 的 `ASSETS` 也只这两件）⇒ ⇒ 桌面端不
  随包 ⇒ ⇒ 桌面端**连唤醒那条腿的 VAD** 都要靠 `~/.neuron/models` 里有货
  （`wake/asr.rs` 的 `find_vad_model`）⇒ ⇒ 出厂即缺。
  ASR 权重**故意不打包**（SenseVoice 几百 MB）⇒ ⇒ 走模型管理页下载 ⇒ ⇒
  **那一格必须有真出口**（第一刀给的正是那个出口）。
- **怎么补**：把 `vad-silero` 加进 desktop 渠道的 `bundled_models` ＋
  `scripts/neuron-bundled-models.json` 的 channels ＋
  `shadow-desktop/src-tauri/tauri.conf.json` 的 `bundle.resources`
  （走同一个 `scripts/fetch-bundled-models.mjs` 校验，闸 G17）——
  **本刀未做**（动的是发行链，须单独一刀，且要真跑一次拉取校验）。
  ⚠️ **注意分族**：`fetch-bundled-models.mjs` 会把整本清单拉进**构建树**
  ⇒ ⇒ 「构建树里有」**不等于**「安装包里有」⇒ ⇒ 判据要落在
  `tauri.conf.json` 的 `bundle.resources` 那一栏上。

### ❶❹ 麦克风**权限零预检**，原生错误码**塌缩成一枚**

- **缺什么**：权限预检／授权 UI（`navigator.permissions` 零命中）；
  原生侧 `src-tauri/src/mic.rs:143-149` 把 `MicUnavailable`／
  `MicPermissionDenied`／`UnsupportedPlatform` **全映射成
  `MIC_CAPTURE_FAILED`**。
- **为什么**：⇒ ⇒ 「这台机器不支持」「麦被占用」「没权限」三件事在界面上
  **分不开** ⇒ ⇒ 用户只看到一句裸 Rust 串（`components/ui/voice-button.tsx`
  的 `onError?.(message)`）。
- **怎么补**：`mic.rs` 按族给稳定码（`MIC_PERMISSION_DENIED`／
  `MIC_UNAVAILABLE`／`MIC_UNSUPPORTED_PLATFORM`）＋ 界面按码说人话 ——
  **本刀未做**（第二刀；不属「能不能跑起来」那一格）。

### ❶❺ **长对话条不递设备选择**（与语音钮同一把尺、两处不一致）

- **缺什么**：`components/chat/LongConversationBar.tsx` 的
  `invoke('mic_record_start')` **无参** ⇒ ⇒ 设置页选的麦克风在长对话里
  **不生效**。
- **为什么**：`components/ui/voice-button.tsx` 的 `mic_record_start` 递了
  `deviceId`／`platformPath`（读 `shadow.devices.v1` 的「麦克风」那一栏）
  ⇒ ⇒ 同一把尺两处不一致 ⇒ ⇒ 「选了没用」。
- **怎么补**：照 `voice-button.tsx` 那一份实现递进去 —— **本刀未做**
  （第二刀）。

### ❶❻ 「按住说话」那一枚钮**没有端点判定**

- **缺什么**：`voice-button.tsx` 零引用 `VoiceEndpointDetector`／
  `mic://level` ⇒ ⇒ 只有长对话条那一条有「说完自动停」。
- **为什么**：它本来是**按住说话**（点一下开、再点一下停）⇒ ⇒ 这一格
  **是设计**；但两枚入口的语义**不一致**（一枚自动停、一枚手动停）⇒ ⇒
  用户要记两套操作。
- **怎么补**：把它也改成「说完自动停」＝改交互契约（用户拍板），或把两枚
  的差异**写进界面** —— **本刀未做**。

### ❶❼ **转写请求无超时**

- **缺什么**：`lib/encephalonClient.ts` 的 `request()` 里零
  `AbortController`、零超时 ⇒ ⇒ 大脑挂起 ⇒ ⇒ 界面**永久挂住**。
- **怎么补**：请求加 `AbortSignal.timeout(...)` —— **本刀未做**（第二刀）。
  ⚠️ 本机腿不受影响（进程内调用，不走网络）。

### ❶❽ 桌面端**零 AEC／ANS／AGC**

- **缺什么**：`src-tauri/src` 里 `aec|echo|noiseSuppress|agc|autoGainControl`
  **零命中**；原生采集只开了 `AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM |
  AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY`（格式转换 ＋ 重采样，**没有
  DSP**）。
- **为什么**：⇒ ⇒ **全双工（麦常开 ＋ 正在播）做不了** ⇒ ⇒ 两端的「打断」
  今天都是**半双工式**的：用户一开口 ⇒ 先 `ttsService.stop()`
  （`voice-button.tsx`／`LongConversationBar.tsx` 各一处）⇒ ⇒ **再**开麦
  ⇒ ⇒ 靠**顺序**避开回声，不是靠回声消除。
  ⚠️ 移动端有 WebRTC APM（`ShadowAec.kt`／`EchoReference.kt`／
  `PcmTrackPlayer.kt`），但**产品路径上也是关的**（聊天那条走
  `startRecording()` 无参 ⇒ `aec=false`）⇒ ⇒ **两端在这一点上同形**
  （都关着）⇒ ⇒ 这一格**不是跨端不一致**，是**两端共同的下一刀**。
- **怎么补**：桌面端要全双工，得先拿到**逐样本参考**（自己的出声 PCM）
  ⇒ ⇒ 移动端那套 APM 得**另编一份 Windows x64**（现有那件是 arm64
  Android 专用）—— **本刀未做**。

### ❶❾ **非 Windows 平台整条链是死的**

- **缺什么**：采集面只实现了 Windows（`src-tauri/src/wake/capture.rs` 的
  `#[cfg(windows)]` 实现 ＋ `#[cfg(not(windows))]` 的
  `UnsupportedPlatform` 桩；设备枚举同样只有 WASAPI）⇒ ⇒ macOS／Linux
  的桌面端 `mic_record_start` 直接 `MIC_CAPTURE_FAILED`。
- **为什么**：浏览器兜底也被堵死（wry 0.55.1 下 `getUserMedia({audio})`
  恒被拒，`voice-button.tsx` 的注释逐字记着这一条）⇒ ⇒ **那两端没有任何
  可用的语音输入**。
- **怎么补**：采集面按平台各写（CoreAudio／PipeWire）—— **本刀未做**。

### ❶❿ 顺带查清、**不缺**的那几格（免得清单只说缺的）

| 环节 | 现状 | 证据 |
|---|---|---|
| 录音采集 | ✅ 原生 WASAPI，16 kHz／单声道／16-bit PCM（共享模式，引擎自动转格式与重采样） | `src-tauri/src/wake/capture.rs` 的 `WAVEFORMATEX` 与 `client.Initialize` |
| 采集命令面 | ✅ `mic_record_start`／`mic_record_stop`，回 base64 WAV | `src-tauri/src/mic.rs` |
| 设备枚举 | ✅ WASAPI 枚举采集＋渲染，id 形如 `wasapi_in_<fnv1a64>`，与 `shadow.devices.v1` 同一把尺 | `src-tauri/src/devices/{mod,wasapi}.rs` |
| 引擎在不在二进制里 | ✅ `sherpa` 在 default features；`sherpa-onnx` 是直接依赖（vendored，动态 /MD） | `src-tauri/Cargo.toml` |
| 权重在本机 | ✅ `~/.neuron/models/asr/sensevoice-small/`（`model.onnx` ＋ `tokens.txt`）与 `~/.neuron/models/vad/silero-vad/silero_vad.onnx` **都在盘上** | 本机实测 `dir /s` |
| 端点判定 | ⚠️ 客户端能量启发式（`lib/voiceEndpointDetector.ts`）**只在长对话条那一枚**接上 | 见 ❶❻ |
| 回填到输入框 | ✅ `ConversationPage.tsx` 的 `setInput(prev => prev ? prev + ' ' + text : text)` ⇒ **只填不自动发** | `src/pages/ConversationPage.tsx` |

---

## ❸ 第一刀：桌面端语音输入的「本机 ASR 腿」

### ❸❶ 为什么是这一刀（为什么它是「一次能做对」的那部分）

- 它是**唯一**能让这条链**今天就真跑通**、且**不需要动别的仓**的那部分：
  引擎**已在二进制里**、权重**已在本机**、命令面**原生侧现成**。
- 它**不是**「第二份真相」：本机腿与大脑的本地腿**同一份模型库、同一族
  引擎**（SenseVoice）⇒ ⇒ 认出来的字**不会分叉** ⇒ ⇒ 区别只在**认路的
  方式**（大脑要过「注册表 ＋ 分档默认」两道解析）。
- 它**不动**大脑／neuron／发行链 ⇒ ⇒ 不越界、不留过渡层。

### ❸❷ 改了什么（**桌面端 18 个文件 ＋ 报告 1 个 ＋ 两本台账 2 个**，零产品逻辑外溢）

| 文件 | 改动 |
|---|---|
| `src-tauri/src/local_asr.rs` **（新）** | 识别器从 `wake/asr.rs` **搬上来**；加**进程内共享缓存**（`shared_recognizer()`：唤醒那条腿与聊天那条腿**共用一个实例**、失败**不缓存**以便权重后下载再试）；加 **WAV 解码**（16 kHz／单声道／PCM16，**严格**：采样率不对就报错，不硬喂） |
| `src-tauri/src/voice.rs` **（新）** | Tauri 命令 `voice_transcribe_local`（WAV base64 → 文字）＋ 稳定码（`VOICE_MODEL_MISSING`／`VOICE_WAV_INVALID`／`VOICE_ASR_FAILED`）＋ 埋点（出词／段数／耗时） |
| `src-tauri/src/wake/asr.rs` **（删）** | 内容搬进 `local_asr.rs` ⇒ ⇒ **不留两份实现** |
| `src-tauri/src/wake/mod.rs` | 改用 `crate::local_asr::shared_recognizer()`；错误码仍映射回 `WAKE_MODEL_MISSING`（唤醒契约不许换码） |
| `src-tauri/src/lib.rs` | 注册 `local_asr`／`voice` 两个模块 ＋ `voice_transcribe_local` 命令 |
| `src/lib/voiceTranscribe.ts` | **两条腿的解析序**（见下）；入口改成 `transcribeWavToText(wavBase64)`；回执带 `leg` ＋ `engineId` |
| `src/lib/asrFailure.ts` | 加一族 `localModelMissing`（桌面端自己的一族）＋ `LocalAsrError` ＋ `localAsrFailureText` ＋ **出口按族分**（`asrShortcutRoutesFor`） |
| `src/lib/audio.ts` | **删掉 `webmToWav16k`**（它描述的是**早已不存在**的 webm 世界）＋ 头注释改成现状；`downmixToMono`／`resample` **保留**（嘴形同步那一路还在用） |
| `src-tauri/src/mirage_avatar_core.rs` | **修基线既有的 lib test 编译红**（`Avatar` 的测试初始化器补齐 5 个字段）—— **零产品影响**，但不修它**整块 lib test target 编不过** ⇒ ⇒ 本刀的 Rust 判据级读数**取不到**（`cargo check --lib` 不编译测试 cfg ⇒ ⇒ 编译级读数是绿的、这格隐形） |
| `components/ui/voice-button.tsx`、`components/chat/LongConversationBar.tsx`、`components/chat/ConversationErrorBanner.tsx`、`src/i18n/{zh-CN,en-US}.json` | 调用点改递 **base64 WAV**（不再走浏览器 WebAudio 往返）；错误分族按族走；出口按族给 |

### ❸❸ 契约：**两条腿的解析序**（唯一一份实现，判据可确定性驱动）

```
❶ 脑腿优先  ⇒ 用户配了（云 ASR／脑侧那一枚本地模型）就用用户的
   └ 失败时看**两族**：
      · 大脑够不着（传输层失败，不是 HTTP 错误）⇒ ⇒ 落本机腿
      · 大脑回「没装引擎」（NoRegisteredModel）⇒ ⇒ 落本机腿
   └ 其余（配错了 / 大脑真坏了）⇒ ⇒ **照实报，不兜底**
❷ 本机腿     ⇒ 进程内 sherpa-onnx（SenseVoice ＋ Silero VAD）
   └ 权重没装 ⇒ ⇒ VOICE_MODEL_MISSING ⇒ ⇒ 「这台机器还没装本地语音模型」
                  ⇒ ⇒ 出口只给「下载本地模型」那一个（真出口）
```

- ⚠️ **为什么兜底只对那两族开**：兜底是为了让「大脑没引擎／大脑没起来」
  这一格还能走通；拿它去盖「用户配错了」「大脑真坏了」⇒ ⇒ 那是**假成功**。
- ⚠️ **为什么本机腿不抢在脑腿前面**：用户配了云 ASR 却被本地引擎抢跑
  ⇒ ⇒ 「选 A、实际跑 B」⇒ ⇒ 那是最坏的一种。
- ⚠️ **回执带 `leg` ＋ `engineId`** ⇒ ⇒ 「哪条腿出的字」可核对
  ⇒ ⇒ 脑腿那栏**空串**（大脑没回是哪一枚引擎 ⇒ ⇒ **不许编**）。

---

## ❹ 读数（分档，不许用低档冒充高档）

### ❹❶ 判据级（单测）—— ✅ 绿

| 判据 | 结果 |
|---|---|
| 前端单测（5 个文件：`voiceTranscribe`／`asrFailure`／`voice-button`／`longConversationBar`／`audio`） | **52 passed (52)**，EXIT=0 |
| 其中**新增**的腿解析序判据（`src/lib/__tests__/voiceTranscribe.test.ts`） | ❶ 脑腿成 ⇒ 走脑腿、不碰本机腿；❷ 「没装引擎」⇒ 落本机腿；❸ 本机腿收到**原样** WAV base64；❹ 「那枚没注册」⇒ **不兜底**；❺ 大脑真坏 ⇒ **不兜底**；❻ 大脑够不着 ⇒ 落本机腿；❼ 本机腿缺权重 ⇒ 归 `localModelMissing`；❽ 本机腿其它失败 ⇒ 归 `failed`；❾ 出字 ⇒ 报「说话」事件；❿ 空串 ⇒ **不**报「说话」；⓫⓬ 兜底判据（纯函数表） |
| 新增的归因／出口判据 | `localModelMissing` 走词表且**原话不进界面**；**出口按族分**（本机腿缺权重 ⇒ 只给「下载本地模型」） |
| **桌面端全量回归（排除 `.live`）：零回归** | tip（`d4106d54`）8 failed \| 298 passed \| 5 skipped（311 files）、24 failed \| 2496 passed（2546）；baseline（`b7b48230`）20 failed \| 285 passed（310）、57 failed \| 2451 passed（2534）⇒ ⇒ tip 独有的失败**只有** `src/pages/__tests__/DiscoveryPage.gating.test.tsx` ⇒ ⇒ **单独复跑**：tip 树 **1 passed / 3 tests passed，EXIT=0**（35.78s）＋ baseline 树 **1 passed / 3 tests passed，EXIT=0**（10.30s）⇒ ⇒ **并发下的 timing flake，不是回归** ⇒ ⇒ **零回归成立** |

### ❹❷ 编译级（前端）—— ✅ 绿

| 项 | 结果 |
|---|---|
| 前端 `tsc -b` | **EXIT=0**，零输出 |

### ❹❸ Rust 侧读数

| 项 | 结果 |
|---|---|
| `cargo check --lib`（出包工作树 `C:\ct\br\shadow\.worktrees\desk-voice-local-asr-20261228` ＋ 外置 target `C:\ct\desktop`） | **EXIT=0**（15m27s，30 warnings，**零 error**）｜本刀两个新文件**零告警** |
| `cargo test --lib`（同一棵树） | **312 passed / 3 failed**（EXIT=101 是那 3 条红，**不是**编译红） |
| **本刀自己的 10 条单测** | **全绿** —— `local_asr` 8 条：16 kHz 解码／采样率不对拒／立体声与 8-bit 拒／非 WAV 拒／**没有 data 块＝拒**／**空 data 块＝0 样本不报错**（用户刚点就停那一格）／**块长越界＝拒**／错误码稳定；`voice` 2 条：结果形状 camelCase＋带引擎／非 base64 载荷按 WAV 码拒 |
| 那 **3 条红** | **不是本刀的** —— `lan_shared::tests::sharing_is_off_by_default`｜`pet_window::tests::the_main_window_never_hides_the_avatar`｜`pet_window::tests::the_pet_window_never_steals_the_keyboard_focus`；本刀**一个文件都没碰**这三处 |
| **Rust 侧 A/B（零回归）** | 基线（`b7b48230`）**302 passed / 3 failed**；尖端（`24801978`）**312 passed / 3 failed** ⇒ ⇒ 差的正好是本刀的 **10 条**（全绿）⇒ ⇒ **两侧失败名单逐字相同**（上面那 3 条）⇒ ⇒ **Rust 零回归** |

⚠️ **这一格第一遍撞到的两件事（都已修·都已记）**

1. **`cargo test --lib` 整个 lib test target 编不过** ——
   `src/mirage_avatar_core.rs:998` 的 **E0063**（`Avatar` 的测试初始化器缺 5 个字段）
   ⇒ ⇒ **基线既有**（加字段的那笔 `c246e290` 在基点 `b7b48230` 之内，
   `git merge-base --is-ancestor` EXIT=0）⇒ ⇒ **`cargo check --lib` 不编译测试 cfg**
   ⇒ ⇒ 编译级读数是绿的、**判据级读数整块跑不起来** ⇒ ⇒ **这是「编译绿 ≠ 判据能跑」
   那一族** ⇒ ⇒ 修法：照**生产初始化器同款**补齐那 5 格（`FRAME_WIDTH`／
   `FRAME_HEIGHT`／`NATURAL_STEP_MS`／`false`／`false`；**测试专用块，零产品影响**）
   ⇒ ⇒ 提交 `e0b20d24`。
2. **判据自己骗自己** —— 本刀第一版那两条 WAV 判据改的是「**倒数第 4 字节**」
   ⇒ ⇒ 改坏的是**样本**、不是 **`data` 块长** ⇒ ⇒ 测的压根不是它声明的那一格
   ⇒ ⇒ 是失败消息（`must refuse: [0.0]`／`must refuse: [-3.05e-5, -3.05e-5]`）
   才暴露出来 ⇒ ⇒ 修法：按**块头定位**改块长 ＋ 拆成三条
   （**没有 data 块＝拒**／**空 data 块＝0 样本、不报错**／**块长越界＝拒**）
   ⇒ ⇒ 提交 `24801978`。
   ⚠️ 顺带钉住一条真实契约：**空 data 块不是文件损坏** —— 「用户刚点就停」会录到
   0 个样本 ⇒ ⇒ 若把它判成「文件无效」⇒ ⇒ 用户看到的是「语音文件无效」⇒ ⇒ 假错；
   解出 0 个样本 ⇒ ⇒ 上层照实报「没听到声音」。

### ❹❹ 台账读数（这一刀自己也按台账纪律走了一遍）

| 项 | 结果 |
|---|---|
| 官方取号 `scripts/check-ledger-codepoint-take.mjs --next`（HEAD `785a61ec`，2026-12-27T18:05:43Z） | 父仓水位 **U+3E47** ⇒ 候选 8 枚；桌面端水位 **U+3D8E** ⇒ 候选 8 枚；**移动端不动** |
| 跨机占号预检 `scripts/ledger-remote-codepoints.mjs --org-scan`（父仓面） | 家族根 `C:\Projects\iBLOC`，Depth 7 ＝ **242** 本 AGENTS.md ＋ 本仓三面 9 份 ＋ 远端 **26** 仓 ⇒ 读到 **12** ／ **盲区 0** ／ 远端没有账本 **14**；**负控 U+3E47** 字形 **48** ／ 串 **123** ⇒ 扫描器不是恒零 ✔；窗内 **6 枚已被占** ⇒ 余下两枚双零 ⇒ 取窗内最高 |
| 跨机占号预检 `--space=desktop --org-scan`（桌面端面） | **负控 U+3D8E** 字形 **48** ／ 串 **84** ✔；窗内 **1 枚已被占**（另一把在飞的刀）⇒ 其余 7 枚双零 ⇒ 取窗内最高 |
| 落笔 | 父仓占 **U+3E53（㹓）**、桌面端占 **U+3D96（㶖）** ⇒ 两条台账条目已提交（`8a36713b`）｜⚠️ 父仓那一枚**据实改占过一次**：第一遍取的那一枚（`U+3E4B`）落笔之后、远端 master 被另一把刀推进到 `U+3E4C` ⇒ ⇒ 它掉到水位之下（＝回填历史空洞那一族）⇒ ⇒ 合线即红 ⇒ ⇒ 按「后占者改号」的规矩**据实改占**到 `U+3E53`（旧号只以裸号出现、不带字形 ⇒ ⇒ 闸按「退役」放行） |
| 台账四闸（尖端） | `check-ledger-codepoints` **EXIT=0**（1301 条）｜`check-ledger-readability` **EXIT=0**（三面各 6/6）｜`check-gate-tally-coverage` **EXIT=0**｜`check-bookkeeping` **EXIT=0**（18/18） |
| 台账四闸（基线 `b7b48230`） | codepoints **EXIT=0**（1299 条）｜readability **EXIT=0**｜tally **EXIT=0**｜bookkeeping **EXIT=0**（18/18）⇒ ⇒ **A/B 零新增** |



### ❹❹ 真机级 —— ❌ **未测**（如实标注）

- **未测**：真机上按一次语音钮 ⇒ 出字；真机上本机腿跑一段真录音；
  真机上「脑腿失败 ⇒ 自动落本机腿」；真机上权重缺失 ⇒ 界面那句与那个
  出口。
- **原因**：这一刀**未出整包、未装机** ⇒ ⇒ 没有可运行的桌面端 ⇒ ⇒
  **判据级／编译级**读数**不等于**真机可通。
- **可跑的路径**（下一刀）：出 Windows 整包（基点写显式 sha ＋ 先比对主
  检出那份 `libencephalon.so` 与已发布包内那颗的 sha256）⇒ ⇒ 装机 ⇒ ⇒
  按一次语音钮 ⇒ ⇒ 抓 `src-tauri/src/voice.rs` 的 `voice: local
  transcription done` 与 `local_asr: segment transcribed` 两行埋点。
  ⚠️ 本机 `~/.neuron/models/asr/sensevoice-small/` **已有权重** ⇒ ⇒
  出包后**直接就有本机腿可跑**（不需要先下模型）。

---

## ❺ 仍然欠着的（不属于这一刀，但都由这一刀查清并记下）

1. **neuron 侧**：`select_model_for_language` 的磁盘自愈（属 neuron 仓）
2. **发行链**：`vad-silero` 进 desktop 渠道（1.8 MB，移动端已有先例）
3. **原生错误码分族**：`mic.rs` 把权限／平台／占用三族分开
4. **长对话条递设备选择**
5. **转写请求加超时**
6. **「按住说话」那一枚钮的端点判定**（交互契约，用户拍板）
7. **桌面端 AEC**（要全双工 ⇒ 先得有逐样本参考 ⇒ APM 得另编 Windows x64）
8. **非 Windows 平台的采集面**（CoreAudio／PipeWire）
9. **真机级读数**（出整包 ＋ 装机 ＋ 跑一次）

---

## ❻ 怎么验证（分级；每级说清手段与读数）

| 级 | 手段 | 读数 |
|---|---|---|
| **判据级** | `cd shadow-desktop && vitest run src/lib/__tests__/voiceTranscribe.test.ts src/lib/__tests__/asrFailure.test.ts src/components/ui/__tests__/voice-button.test.tsx src/components/chat/__tests__/longConversationBar.test.tsx src/lib/__tests__/audio.test.ts` | 52 passed / EXIT=0 |
| **编译级（前端）** | `cd shadow-desktop && tsc -b` | EXIT=0 |
| **编译级（原生）** | 在 `C:\ct\br\shadow\.worktrees\desk-voice-local-asr-20261228\shadow-desktop\src-tauri` 下 `set "CARGO_TARGET_DIR=C:\ct\desktop"` ＋ `cargo test --lib` | 见 ❹❸ |
| **承载级（真机）** | 出 Windows 整包 ⇒ 装机 ⇒ 按一次语音钮 ⇒ 抓 `voice: local transcription done` 埋点 | **未测**（本刀未出包） |
| **行为级** | 真机上「脑腿失败 ⇒ 自动落本机腿」；「权重缺失 ⇒ 界面那句 ＋ 那个出口」 | **未测** |