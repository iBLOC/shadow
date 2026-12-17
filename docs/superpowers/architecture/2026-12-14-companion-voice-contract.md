# 陪伴模式语音链路 —— 两端对照与同一契约（2026-12-14）

> **一句话结论** ⇒ ⇒ 用户问的那句「全双工下用户一说话就会打断 TTS 产出，播放走 webrtc 通道」
> **两端都不是那个样子** ⇒ ⇒ **打断**：两端都有，但触发点是「**麦克风开起来那一刻**」，
> 不是 VAD／端点检测；**TTS 音频**：两端都**只走本地扬声器**，**没有一条 WebRTC 音轨**；
> **AEC/ANS/AGC**：桌面端用浏览器原生（显式开 AEC＋ANS，AGC 未显式设置），
> 移动端**三档在产品路径上全都没生效**（自建 APM 的总闸默认关、平台效果器只读可用性从不建 session），
> 而且**移动端的渲染参考总线里根本没有 TTS 的声音** ⇒ ⇒ 即使把 APM 总闸打开，
> 它也消不掉 agent 自己朗读的回声。
>
> 本刀把这个事实钉成一份**两端同一份**的契约，并修掉查出来的三处真缺陷。

---

## §1 两端对照表（三格）

| 格 | 桌面端（Tauri ＋ React） | 移动端（Flutter ＋ Kotlin） |
|---|---|---|
| **① 打断 barge-in** | **有**。触发＝**按下麦克风钮（开麦那一刻）**，不是 VAD／端点检测。机制＝**epoch 计数**（在途合成一并作废）＋ pending promise 落定。<br>证据：`src/lib/tts.ts:275`（`stop()`）、`:278`（`playbackEpoch++`）、`:407`（播放结局回传）、`:315`（`isBusy()`）；触发点 `src/components/ui/voice-button.tsx:34`、`src/components/chat/LongConversationBar.tsx:201`。<br>**有测**：`src/lib/__tests__/ttsBargeIn.test.ts`（6 例）、`src/components/ui/__tests__/voice-button.test.tsx:103-131`（3 例）。 | **有**（普通语音输入那条路）。触发＝**开麦之前**（`lib/providers/chat_provider.dart:794` 的 `_ttsEngine.stop()`，`:795` 才开麦）。机制＝**`_bargeInEpoch`**（`lib/tts_engine.dart:246`）＋`_interrupted(epoch)`（`:250`）＋具名理由（`:253`）。<br>**有测**：`test/unit/tts_barge_in_test.dart`（9 例）。<br>⚠️ **但陪伴模式那一面没有 barge-in 可用** —— 陪伴回路在交出去之前**先关麦**（`lib/providers/companion_loop_provider.dart:284`），朗读结束才重开（`:302`）⇒ ⇒ 朗读期间麦克风是关的 ⇒ ⇒ 用户开口根本不被采集 ⇒ ⇒ **半双工**。 |
| **② TTS 音频去向** | **只本地播放（扬声器）**。脑腿＝`new Audio(objectURL)`（`src/lib/tts.ts:478`）；兜底腿＝Web Speech（`:505`）。<br>**没有这条路径**：TTS 音频**不进任何 WebRTC 音轨** —— 全仓 `addTrack` **零命中**；`src/lib/webrtcPeer.ts:168` 只 `addTransceiver('audio','sendrecv')` **不挂 track**；且 `WebRtcPeer` 在**生产代码里零消费方**（只有 `webrtcPeer.test.ts`），`src/lib/platform.ts:113-118` 明写「客户端那条 WebRTC 腿**整条拆了**」。 | **只本地播放（扬声器）**。脑腿／外部腿＝原生 `MediaPlayer`（`android/.../tts/TtsManager.kt:235`）；内置腿＝系统 `TextToSpeech`（`:195`）；Dart 侧 `lib/tts_engine.dart:1110` 走原生 `playAudio` 通道。<br>**没有这条路径**：移动端唯一的「WebRTC」是 **APM 算法库**（`android/.../audio/ShadowAec.kt` ＋ `native/aec/shadow_aec.cpp`）—— 那是**音频处理**，不是媒体通道；`lib/services/encephalon/encephalon_client.dart:2344-2352` 明写 WebRTC 信令 URL 方法已删、**零消费方**。 |
| **③ AEC / ANS / AGC** | **浏览器原生**，只在这一档生效。`getUserMedia` 显式开 `echoCancellation: true` ＋ `noiseSuppression: true`（`src/components/ui/voice-button.tsx:40-41`、`src/components/chat/LongConversationBar.tsx:208-209`）；**`autoGainControl` 未显式设置** ⇒ 取浏览器默认（Chrome 桌面默认 true，但**不是本仓钉死的**）。无 APM。 | **三档在产品路径上全都没生效**。<br>❶ **平台 AEC/NS/AGC**：只读 `isAvailable()`（`android/.../pcm/PcmAudioRecorder.kt:74-76`）⇒ ⇒ **从不建 effect session** ⇒ ⇒ **没有生效路径**。<br>❷ **自建 APM（WebRTC AEC3/NS/AGC）**：总闸 `aecEnabled` **默认 false**（`PcmAudioRecorder.kt:94`）；产品路径 `lib/multimodal/audio_input_handler.dart:56` 调 `startRecording()` **不传参** ⇒ ⇒ Dart 侧 `'aec': aec == true` ⇒ **false**（`lib/services/pcm_audio_recorder.dart:74`）⇒ ⇒ `MainActivity.kt:682` `setAecEnabled(false)` ⇒ ⇒ APM **不建**（`PcmAudioRecorder.kt:176`）。三个开关默认全 true（`:178` `ShadowAec.create(..., true, true, true)`）**但那只在 APM 被建起来之后才生效**。<br>❸ **渲染参考断链**：APM 要的远端参考来自 `EchoReference`，而它只由 `PcmTrackPlayer` 喂（`MainActivity.kt:210-222`，且 `PcmTrackPlayer.kt:20` 只吃 **WAV**）⇒ ⇒ **TTS 走 MediaPlayer ⇒ 永不进参考总线** ⇒ ⇒ **即使把总闸打开，agent 自己朗读的回声也消不掉**。<br>⚠️ 只有 debug-only 探针会传 `aec: true`（`lib/services/aec_probe_self_test.dart:59`）。 |

**⇒ ⇒ ⇒ 权威等级** ⇒ ⇒ §1 全部三格＝**主机级实读**（逐行读过源码并给出文件:行号）；
**移动端 Kotlin 那几行（`TtsManager.kt`／`MainActivity.kt`）＝ 代码级**（本刀改过，未上真机，见 §5）。

---

## §2 两端不一致清单（逐条标明「设计如此」还是「缺陷」）

| # | 不一致 | 裁定 | 说明 |
|---|---|---|---|
| ❶ | **「被打断」在桌面端没有名字**：移动端 `TtsSpeakResult.interrupted`（`lib/tts_engine.dart:72`）⇒ 桌面端 `TtsSpeakResult` **没有这一格** ⇒ ⇒ 同一事件两端报告形状不同，桌面界面分不出「用户按我说的做了」与「朗读坏了」。 | **缺陷** | **本刀已修**（§3 F1）。 |
| ❷ | **「播放到一半被掐断」两端报告相反**：桌面 `stop()` 会让 pending 的 `speak()` 落定为 `spoke:false`；移动端 `speak()` **出声即返回**（原生 `playAudio` 立刻回 true）⇒ ⇒ 移动端那一轮报的是 **`spoke:true`**，而且 `interrupted:false` ⇒ ⇒ **「打断生效了」在移动端报不出来**。 | **缺陷** | **本刀已修**（§3 F2：原生在**轮末**才 resolve）。 |
| ❸ | **移动端陪伴模式会掐掉自己刚发出去的那一轮**：陪伴回路「交出去 → 等回复 → 重开麦」这一跳里，重开麦走 `chat.startAudioRecording()` ⇒ ⇒ 里面**先掐朗读** ⇒ ⇒ 而改前那一轮**朗读还没结束**（合成在途）⇒ ⇒ epoch 作废 ⇒ ⇒ **那一轮永远不出声** ⇒ ⇒ 「回复有字没声」。同时麦克风会录进 agent 自己的朗读。 | **缺陷** | **本刀已修**（§3 F3）。 |
| ❹ | **桌面端没有自动朗读**，移动端每轮自动朗读（`lib/providers/chat_provider.dart:1578`）。 | **设计如此（但两格不对称）** | 桌面端只有手动朗读钮（`src/components/chat/MessageSpeakButton.tsx`）。桌面 `ttsService.isEnabled()` 读的 `shadow.tts.enabled` **全仓没有写入方** ⇒ ⇒ 那一格连开关都还没有。**本刀不动**（属产品口径，不是链路缺陷）。 |
| ❺ | **桌面端长对话条要人再按一次才继续**；移动端陪伴模式**麦克风自己又开了**。 | **设计如此** | 桌面 `LongConversationBar` 是「点按说话」那一族（不是陪伴）；移动 `companion_loop_provider.dart` 是真陪伴（多轮自动续听）。 |
| ❻ | **两端同名机制判定条件不同**：`skippedMuted`（桌面）vs `skipped`（移动）、`downgradedReason`（桌面返回值）vs `downgrades` 流（移动）⇒ ⇒ 移动端的降级**有全局横幅**，桌面端只在按钮旁一行小字。 | **设计如此** | 形状不同但语义一致；**本刀只统一「打断」那一格**，不扩写别处。 |
| ❼ | **移动端「等朗读结束」只看「此刻在不在播」**（原生 `isSpeaking`）⇒ ⇒ 漏掉「还在合成」那一段 ⇒ ⇒ 桌面端那格已改成「整轮在途」（`isBusy()`）。 | **缺陷** | **本刀已修**（§3 F3）。 |

---

## §3 本刀落地的契约与改动（两端同一份）

### §3.1 契约（两端逐字对齐）

> **§1 一轮朗读** ＝ 一次 `speak()` 调用。
>
> **§2 结局四格（互斥）**：
> - `spoke` —— **完整播完**；
> - `interrupted` —— **被用户语音输入打断**（**合成在途**与**播放中**两种时机都算）；
> - `skipped` —— **设备静音**主动跳过（一次合成都不发）；
> - 其余＝**失败**（带原因）。
>
> **§3 「这一轮忙」** ＝ 从 `speak()` 被调用起，到这一轮**真正结束**（播完／被打断／失败）止。
> —— 「等朗读结束」必须等**整轮**，只等「此刻在不在播」会漏掉「还在合成」那一段。
>
> **§4 判定点** 只许在两端的 TTS 服务层（桌面 `src/lib/tts.ts`、移动 `lib/tts_engine.dart`）——
> UI 不许自己推断。

### §3.2 改动清单（落隔离工作树，未合 master、未推远端）

**F1 桌面端**（`shadow-desktop/`）
- `src/lib/tts.ts`
  - `TtsSpeakResult` 增 `interrupted: boolean`（`:70`／`:89`）；
  - 新增 `PlaybackOutcome`（`spoke` ＋ `interrupted`）与 `settleCurrentPlayback` 改用它；
  - `stop()` **先了结再停**（顺序不许反 —— `speechSynthesis.cancel()` 会同步派发 `onerror`，
    反了会把「打断」说成「出错」）（`:275`）；
  - `speak()` 拆成外壳（在途计数 ＋ `isBusy()`，`:315`）＋ 本体 `speakRound()`；
  - epoch 对账失配 ⇒ `interrupted: true`；播放中被 `stop()` ⇒ `interrupted: true`。
- `src/components/chat/MessageSpeakButton.tsx`：被打断时显示一行「已打断」（`data-testid="message-speak-interrupted"`）；
  i18n 新键 `conversation.speakInterrupted`（zh-CN ＋ en-US）。
- 测试：`src/lib/__tests__/ttsBargeIn.test.ts` ＋2 例（在途打断 ⇒ `interrupted:true`；`isBusy()` 那一格）、
  `src/components/chat/__tests__/MessageSpeakButton.test.tsx` ＋1 例（界面看得见「已打断」）。

**F2 移动端**（`shadow-mobile/`）
- `lib/tts_engine.dart`
  - `isBusy`（`:266`）＝ **在途轮数 > 0**（覆盖合成 ∪ 播放）；
  - `speak()` 拆成外壳（在途计数）＋ 本体 `_speakRound()`；
  - **每条腿在播放返回之后都再查一次 epoch** ⇒ ⇒ 播放中被掐断 ⇒ 报 `interruptedByUser`（不再报「出声了」）；
  - `_awaitRoundEnd()`（`:1070`）＝ 等原生在**轮末**才 resolve，并带 **60 秒上限**（上限到了按「已出声」处理，
    不许让界面永远停在「正在朗读」）。
- `android/.../tts/TtsManager.kt`
  - 新增 `pendingEnd` ＋ `finishRound(ok)`（`:71`）；`speak(…, onEnd)`（`:195`）与
    `playAudioBytes(…, onEnd)`（`:235`）在**轮末**回调；`stop()`（`:305`）与 `release()`（`:320`）
    会**了结在途那一轮**（⇒ ⇒ Dart 侧不会死等）。
- `android/.../MainActivity.kt`
  - `tts` 通道的 `speak`（`:577`）与 `playAudio`（`:594`）**在轮末才 resolve**。
- `lib/providers/companion_loop_provider.dart`
  - `sendUtterance` **await 那一轮**（`:369`）⇒ ⇒ 等的是「它自己这一轮（含朗读）」，
    不是「发起 + 轮询 isLoading」⇒ ⇒ **开麦不会再掐掉自己刚发出去的那一轮**；
  - `awaitPlayback` 改等 **`isBusy`**（`:339`／`:347`）⇒ ⇒ 漏掉「还在合成」那一段的洞补上。
- 测试：`test/unit/tts_barge_in_test.dart` ＋2 例（播放中被掐断 ⇒ `interrupted:true` 且不进失败流；`isBusy` 那一格）。

---

## §4 若要实现「TTS 走 WebRTC 通道」—— 落点在哪（现状与要做时的落点分开说）

⚠️ **现状**：**两端都没有这条路径**（§1②）。用户说的「播放走 webrtc 通道」是**预期**，不是现状。

若要落地，落点**不是一处**，至少四处：

1. **桌面端出流**：`src/lib/webrtcPeer.ts:168` 那个 `addTransceiver('audio','sendrecv')` **不挂 track**
   ⇒ ⇒ 要把 TTS 音频送出去，得先**把音频变成一条 MediaStream**（`MediaStreamAudioDestinationNode` 或
   `captureStream()`），再 `sender.replaceTrack(track)`；而 `src/lib/tts.ts:478` 现在是
   `new Audio(url)` ⇒ ⇒ **要么改成走 WebAudio 节点，要么保留本地播放并额外复制一路到对端**。
2. **桌面端入流**：`onRemoteTrack`（`webrtcPeer.ts:170`）现在**没有订阅方** ⇒ ⇒ 要接对端的话，得有一处渲染远端音轨的地方。
3. **移动端出流**：`TtsManager.playAudioBytes` 走 `MediaPlayer`（**自己解码** ⇒ ⇒ 拿不到播出去的波形）
   ⇒ ⇒ 要走 WebRTC 媒体通道，得把这条腿换成 `AudioTrack`／`PcmTrackPlayer` 那一族，或用 `MediaCodec` 解一遍；
   并且**必须把同一份 PCM 喂给 `EchoReference`**（否则 AEC 没有远端参考 ⇒ ⇒ 回声消不掉，§1③❸）。
4. **信令面**：两端都要接端脑的 `/api/webrtc/{modality}/sessions/{id}/ws`（桌面 `webrtcPeer.ts` 已有那条地址的拼法；
   移动端 `encephalon_client.dart:2344` 那条**已删**，要接回来）。

⇒ ⇒ ⇒ **纪律**：这一刀**只把现状查清并钉成契约**，**不造这条路径** ——
它是**产品架构那一层**（要动端脑、要定「本地播还是只发对端」），不在「查清链路」这一刀里。

---

## §5 读数与权威等级

| 读数 | 级别 |
|---|---|
| §1 三格的全部文件:行号证据 | **主机级实读**（逐行读过源码） |
| 桌面端 `vitest`：改动后 56/56 通过（tts ＋ ttsBargeIn ＋ MessageSpeakButton ＋ voice-button 四组） | **主机级**（本机跑通） |
| 桌面端 `tsc -b` ⇒ **EXIT=0** | **主机级** |
| 移动端 `flutter test`：TTS 一族 60/60 通过（含新增 2 例） | **主机级**（本机跑通） |
| 移动端 `TtsManager.kt`／`MainActivity.kt` 的改动 | **代码级**（本机**没有** Android SDK／开发者模式 ⇒ ⇒ **未上真机、未编过 Kotlin**） |
| 移动端陪伴回路 provider 接线那一段（`await generateResponse`／`isBusy`） | **代码级**（那一层**没有既有单测缝** —— 真 VAD 要真端脑 ⇒ ⇒ 判据只能钉在**引擎层**（`isBusy`／`interrupted`）与**notifier 层**（既有 `companion_loop_test.dart` 已钉「等朗读结束才开麦」那一格）） |
| 真机级（两台机器真配对／真说话／真听） | **欠**（本刀是契约＋代码，**没有真机读数**） |

---

## §6 仍然欠着的

1. **真机读数**：移动端那一轮「播放中被掐断 ⇒ 报打断」与「陪伴模式那一轮不再自掐」**必须上真机验**
   （本机编不了 Kotlin）。
2. **移动端 AEC 那一格仍是死的**：本刀**没有**改 APM 总闸，也**没有**把 TTS 接进 `EchoReference`
   ⇒ ⇒ 真要做全双工，那两处（总闸 ＋ 渲染参考）**必须一起做**，缺一不可（§1③❷❸）。
3. **桌面端 `autoGainControl` 未显式设置**（取浏览器默认）⇒ ⇒ 若要与移动端「显式三档」对齐，需拍板。
4. **桌面端没有自动朗读**（§2❹）—— 产品口径，未动。
5. **陪伴模式面板（WebRTC 那一族）在桌面端 2026-11-23 已整条拆掉**（`src/lib/platform.ts:113-118`）
   ⇒ ⇒ 「桌面端陪伴模式」今天**只有长对话条**这一面。