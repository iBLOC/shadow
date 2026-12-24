import { encephalonClient } from './encephalonClient';
import { probeDeviceAudio } from './deviceAudio';
import { pushAvatarPcm, resetAvatarLipsync } from './mirageAvatar';
import { LipsyncTrack, decodeBlobToLipsyncPcm, startLipsyncFeeder } from './mirageLipsync';

/**
 * TTS (Text-to-Speech) service for desktop.
 *
 * 架构 (synapse-first + multi-engine fallback):
 *
 * 1. **主路径** — OpenAI 兼容 `/v1/audio/speech` (大脑 → neuron TTS 模型)
 * 2. **Fallback 路径 (兜底)** — W3C Web Speech API (`window.speechSynthesis`)
 *    仅当 temporal lobe (Agent) 未配置 TTS 模型时启用:
 *    - 大脑 返回 `STRUCT_ERROR|5030|...` (LLM_NOT_REGISTERED)
 *    - 大脑 返回 404 (TTS capability not registered)
 *    - 检测到 STRUCT_ERROR 字符串
 *    其他错误 (网络失败、超时、401/500) 不降级，保留上层错误处理逻辑。
 *
 * 3. **静默失败** — 所有路径都不可用时，记录 console 但不阻塞调用者。
 *
 * **使用范围限制**: 本服务仅用于对话界面 (`ConversationPage`) 朗读 Agent
 * 返回内容。
 *
 * ⚠️ 2026-11-23：**陪伴模式 (WebRTC / Companion Mode) 那一块整个拆了**
 * ⇒ ⇒ 那一页挂的是大脑**没有**的 `/api/sessions/{id}/ws` ⇒ ⇒ 死的 ⇒ ⇒
 * ⇒ ⇒ 桌面端的语音现在是 **HTTP 闭环**（客户端录一段 → voice/transcribe →
 * ⇒ ⇒ AG-UI 送出去）⇒ ⇒ ⇒ **朗读这一套服务现在覆盖全部语音面**。
 *
 * 自动播放策略：受用户偏好控制（localStorage `shadow.tts.enabled`）
 */

export interface TtsOptions {
  /**
   * Voice id —— **不给就不递**（2026-11-21 音色刀）：大脑 voice 面按
   * 「显式 → 大脑面继承的 tts_voice → 族默认」解析 ⇒ ⇒ 写死 'alloy'
   * 会把用户在能力页选的音色整个吞掉。
   */
  voice?: string;
  /**
   * TTS model —— **不给就不递**：大脑按 tts 档的分档默认（→ 叶区覆盖）
   * 解析。旧版写死 'tts-1' ⇒ 本地注册表永远没有它 ⇒ 每次都降级
   * Web Speech（「tts-1 默认误伤」那一族）。
   */
  model?: string;
  /** Speed 0.25 - 4.0（⚠️ voice 门面的请求形状没有这一格 ⇒ 主路径不生效，
   *  仅 Web Speech 降级路径用得上——不许假装递了）。 */
  speed?: number;
  /** BCP-47 language tag (用于 Web Speech fallback, 例如 'zh-CN' / 'en-US') */
  lang?: string;
  /**
   * 启用 Web Speech API fallback (默认 true)。仅当 temporal lobe agent
   * 没有配置 TTS 模型时 (大脑返回 5030/404) 自动降级。
   * 设为 false 可以强制只在主路径播放。
   */
  allowFallback?: boolean;
  /**
   * **用户执意要听**（点了「仍要朗读」）⇒ ⇒ 绕过设备静音判定。
   *
   * ⚠️ 默认 false ⇒ ⇒ 静音时仍然跳过（省 TTS 算力）⇒ ⇒ 只有用户点了那
   * 个开关才走这条路 ⇒ ⇒ 他既然要听，就别替他省这一次。
   */
  force?: boolean;
}

/**
 * **出声结果** —— 「真的出声了吗」与「因为静音被跳过」要**分开**。
 *
 * ⚠️ 为什么分开：静音跳过**不是失败**（是省算力的主动选择）⇒ ⇒ 但也
 * **不许静默**（用户点了朗读却什么都没发生 ⇒ ⇒ 界面得说清「设备静音，
 * 已跳过」）⇒ ⇒ 所以它既不是 `spoke`，也不是「失败」。
 */
export interface TtsSpeakResult {
  /** 真的出声了吗（音频播完了吗）。 */
  spoke: boolean;
  /** 因为**设备静音**而跳过 —— **一次合成请求都没发**（省 TTS 算力）。 */
  skippedMuted: boolean;
  /**
   * **被打断**（用户开始语音输入 ⇒ ⇒ 主动掐掉的那一记朗读）。
   *
   * ⚠️ **既不是失败，也不是静音跳过** —— 用户**自己**要说话 ⇒ ⇒ 那一刀
   * 是**他要的** ⇒ ⇒ 不许当成故障（弹红条＝把「按我说的做」说成「出错了」）
   * ⇒ ⇒ 但它**必须有自己的名字**（不许与「静音跳过」混成一件事 —— 那是
   * 两种不同的原因，混了界面就会说错理由）。
   *
   * ⚠️ **两种时机都算打断**：① **合成在途**（还没出声就被掐 ⇒ 那一轮
   * 永远不会响）② **播放中**（播到一半被掐 ⇒ 声音断在半句）。
   *
   * ⚠️ **与移动端同形** —— 移动端 `TtsSpeakResult.interrupted`
   * （`shadow-mobile/lib/tts_engine.dart`）⇒ ⇒ 两端同一契约。
   */
  interrupted: boolean;
  /**
   * ⚠️⚠️ **降级出声的原话**（2026-12-05「选了 A、跑了 B」那一刀）——
   * 配置的语音模型本机跑不动（`model_too_large`／`InsufficientResources`
   * 两族）⇒ 回退 Web Speech **出声了** ⇒ 必须把真因带出去（界面据此
   * 挂「已改用系统语音」那一行）。**没配模型**那一族的降级**不带**这一格
   * （系统语音本来就是合法默认，不算「跑了别的」）。
   */
  downgradedReason?: string;
}

const DEFAULT_OPTIONS: Required<TtsOptions> = {
  // ⚠️ **空 = 不递**（2026-11-21）—— 模型与音色都让大脑按配置解析
  // （分档默认 → 继承的 tts_voice → 族默认）。写死任何一枚都是替用户
  // 做主（旧版 'tts-1'/'alloy' 两枚默认各自误伤过一族）。
  voice: '',
  model: '',
  speed: 1.0,
  lang: 'zh-CN',
  allowFallback: true,
  force: false,
};

const audioCache = new Map<string, string>();
let currentAudio: HTMLAudioElement | null = null;
let currentUtterance: SpeechSynthesisUtterance | null = null;

/**
 * **正在等的那一次播放** —— 打断时**必须把它了结掉**。
 *
 * ⚠️ **为什么**：「用户开始语音输入 ⇒ ⇒ 掐掉朗读」这一刀 ⇒ ⇒ 被掐掉的
 * 是**别人正在等的那次 `speak()`** ⇒ ⇒ 那个 promise 永远不落定 ⇒ ⇒
 * 调用方（朗读按钮）会永远停在「正在朗读」⇒ ⇒ 而声音早就没了
 * ⇒ ⇒ **界面在骗人**（「失败长得像成功」那一族）。
 */
let settleCurrentPlayback: ((outcome: PlaybackOutcome) => void) | null = null;

/**
 * **一轮播放的结局** —— 播完／被打断／出错。
 *
 * ⚠️ **为什么要有这一格** —— 打断**不是**「没出声」（那是故障的读法）⇒ ⇒
 * 它**必须**与「播完」分开 ⇒ ⇒ 否则界面分不出「用户按我说的做了」与
 * 「朗读坏了」⇒ ⇒ 那是「失败长得像成功」那一族。
 */
export interface PlaybackOutcome {
  /** 真的播完了吗。 */
  spoke: boolean;
  /** 是被用户语音输入掐断的吗。 */
  interrupted: boolean;
}

/**
 * **在途的朗读轮数** —— 「这一轮还没结束」的那几轮。
 *
 * ⚠️ **与移动端同形** —— 移动端 `TtsEngine.isBusy`
 * （`shadow-mobile/lib/tts_engine.dart`）⇒ ⇒ 两端同一契约。
 */
let activeRounds = 0;

/**
 * **打断计数（epoch）** —— 「用户开始语音输入 ⇒ ⇒ 掐掉朗读」这一刀。
 *
 * ⚠️ **为什么不止「停掉正在播的」**：朗读是**先合成再播** ⇒ ⇒ 合成是
 * **一次网络往返** ⇒ ⇒ 用户在那一段里开口 ⇒ ⇒ 那一刻**还没播** ⇒ ⇒
 * 只停「正在播的」等于没停 ⇒ ⇒ 合成回来以后照样会播 ⇒ ⇒ 「打断」看起来
 * 没生效（失败长得像成功）。
 *
 * ⚠️ **单调递增**（不是布尔标志）⇒ ⇒ 连续两次打断不会互相抵消。
 */
let playbackEpoch = 0;

/**
 * **口型那一半的接线** —— 进程里**只有一份**（一次只朗读一轮）。
 *
 * ⚠️ **为什么要有这一格** —— 「TTS 出声 ⇒ 桌宠嘴动」这条线的前端那一半：
 * 解码出 PCM ⇒ ⇒ 随播放进度一段一段递给数字人驱动 ⇒ ⇒ 驱动那份时间轴
 * 跟着音频走 ⇒ ⇒ 嘴型与声音同一拍。
 */
let lipsyncStopFeed: (() => void) | null = null;

/**
 * **把这一轮的口型收掉** —— 停喂 ＋ 清驱动里那一份音频。
 *
 * ⚠️ **为什么必须清** —— 一轮放完（或被掐断）之后，驱动里还留着那一轮最后
 * 几十毫秒 ⇒ ⇒ 「当前秒数」停在最后一个音上 ⇒ ⇒ 权重非零
 * ⇒ ⇒ 嘴**卡在**那个口型上不动 ⇒ ⇒ 必须显式清。
 *
 * ⚠️ **清缓冲必须同时清时间轴** —— 那一格在驱动侧成对做
 * （只清一半 ⇒ ⇒ 窗口落空 ⇒ ⇒ 口型静默不动，而错误码全是 0）。
 */
function closeLipsync(): void {
  if (lipsyncStopFeed) {
    lipsyncStopFeed();
    lipsyncStopFeed = null;
  }
  void resetAvatarLipsync();
}

/**
 * **把这一轮的声音接上嘴** —— 解码 ＋ 随播放进度往驱动里喂。
 *
 * ⚠️ **失败不许影响朗读** —— 解不出来（编解码器不认识／WebAudio 不在）
 * ⇒ ⇒ 嘴闭着，但**声音照旧** ⇒ ⇒ 只留一行日志（不许红条：用户要的是声音）。
 *
 * ⚠️ **为什么解码要并行做** —— 解码要几十毫秒 ⇒ ⇒ 串在播放前面会推迟出声
 * ⇒ ⇒ 这里让解码与播放**同时**跑 ⇒ ⇒ 嘴在开头慢半拍（可接受），
 * 而不是让声音晚半拍（不可接受）。
 */
async function attachLipsync(audio: HTMLAudioElement, url: string): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const pcm = await decodeBlobToLipsyncPcm(await response.blob());
    if (pcm.length === 0) {
      return;
    }
    const track = new LipsyncTrack(pcm);
    lipsyncStopFeed = startLipsyncFeeder(audio, track, (chunk) => {
      void pushAvatarPcm(chunk);
    });
  } catch (e) {
    console.warn('[tts] 口型没接上（嘴会闭着，朗读照常）:', e);
  }
}

function cacheKey(text: string, opts: Required<TtsOptions>): string {
  return `${opts.model}|${opts.voice}|${opts.speed}|${text}`;
}

function isWebSpeechAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

function pickWebSpeechVoice(lang: string): SpeechSynthesisVoice | null {
  if (!isWebSpeechAvailable()) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === lang) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase().split('-')[0])) ??
    voices[0] ??
    null
  );
}

/**
 * 是否因为 "temporal lobe 没配置 TTS 模型" 而失败 — 这种情况下应降级到
 * Web Speech API。判定规则:
 * - HTTP 404: TTS 能力未注册
 * - HTTP 503: 服务不可用 (大脑 LLM 未配置也走 503)
 * - 错误消息包含 STRUCT_ERROR|5030| 或 NoRegisteredModel
 */
function isModelNotRegisteredError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message;
  // STRUCT_ERROR 字符串前缀 — 大脑的统一错误格式
  if (msg.includes('STRUCT_ERROR|5030|')) return true;
  if (msg.includes('STRUCT_ERROR|5020|')) return true;
  if (msg.includes('STRUCT_ERROR|5031|')) return true;
  if (msg.includes('NoRegisteredModel')) return true;
  if (msg.includes('NoRegisteredTts')) return true;
  if (msg.includes('LLM_NOT_REGISTERED')) return true;
  // HTTP 404: TTS capability not registered
  if (/\bHTTP\s+404\b/.test(msg)) return true;
  // HTTP 503 / 502 with "TTS" or "not configured"
  if (/\bHTTP\s+50[23]\b/.test(msg) && /not\s*configur/i.test(msg)) return true;
  return false;
}

/**
 * ⚠️⚠️ **配置了模型、但这条模型本机跑不动**（2026-12-05「选得进 ≠ 跑得
 * 动」刀）—— neuron 的内存账本真拒的两族：
 * - llm 调度器排队拒：`model_too_large`（`needs ~13.1 GB … exceeds the
 *   scheduler memory budget …`）；
 * - TTS/ASR 注册/加载拒：`InsufficientResources`（大脑已人话化成
 *   「本机内存装不下这个模型…」）。
 *
 * ⚠️ **这一族与「没配模型」不同**（降级的**名字**也不同）：没配 ⇒ 系统
 * 语音就是合法的默认（老裁定）；配了但装不下 ⇒ **选了 A 跑了 B**，
 * 必须说清（`downgradedReason`）—— 不许静默冒充配置生效。
 */
function isModelTooLargeError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message;
  if (msg.includes('model_too_large')) return true;
  if (msg.includes('InsufficientResources')) return true;
  if (msg.includes('本机内存装不下')) return true;
  if (msg.includes('exceeds the device memory budget')) return true;
  return false;
}

/**
 * **大脑回包里的「人话」错误消息**（`{"error":{"message":…}}`）—— 解不开
 * ⇒ null（调用方回落原样摘录）。大脑那一面把 neuron 的
 * `InsufficientResources` 已人话化 ⇒ 通知要的是那一句，不是整坨 JSON。
 */
function humanizedErrorMessage(err: unknown): string | null {
  if (!(err instanceof Error)) return null;
  const raw = err.message;
  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { message?: unknown };
      };
      const message = parsed?.error?.message;
      if (typeof message === 'string' && message.trim()) return message.trim();
    } catch {
      // 不是 JSON 形状 ⇒ 落到原话摘录。
    }
  }
  const trimmed = raw.trim();
  return trimmed.length > 160 ? `${trimmed.slice(0, 160)}…` : trimmed || null;
}

export const ttsService = {
  isEnabled(): boolean {
    try {
      return localStorage.getItem('shadow.tts.enabled') !== 'false';
    } catch {
      return true;
    }
  },

  isAvailable(): boolean {
    if (isWebSpeechAvailable()) {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) return true;
    }
    return true;
  },

  refreshWebSpeechVoices(): SpeechSynthesisVoice[] {
    if (!isWebSpeechAvailable()) return [];
    return window.speechSynthesis.getVoices();
  },

  stop(): void {
    // ⚠️ **epoch 加一** ⇒ ⇒ **在途的合成**回来以后不许播 ⇒ ⇒ 否则这一刀
    // 只在「恰好已经在播」的时候才生效 ⇒ ⇒ 看起来时灵时不灵。
    playbackEpoch++;
    // ⚠️ **先把正在等的那一次了结掉（标成「被打断」）** —— 顺序**不许反**：
    // `speechSynthesis.cancel()` 会**同步**派发 `onerror` ⇒ ⇒ 那一次就会先
    // 落定成「没出声（像故障）」⇒ ⇒ 打断就被说成了出错（「失败长得像成功」）。
    //
    // ⚠️ **把正在等的那一次播放了结掉** —— 不许让调用方永远挂在那个
    // promise 上（按钮会停在「正在朗读」⇒ ⇒ 而声音早就没了）。
    if (settleCurrentPlayback) {
      settleCurrentPlayback({ spoke: false, interrupted: true });
    }
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.src = '';
      currentAudio = null;
    }
    if (isWebSpeechAvailable() && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      currentUtterance = null;
    }
    // ⚠️ **嘴也得闭嘴** —— 打断时那一轮的口型音频还留在驱动里
    // ⇒ ⇒ 「当前秒数」停在最后一个音上 ⇒ ⇒ 嘴会**卡在**那个口型上不动。
    if (lipsyncStopFeed) {
      closeLipsync();
    }
  },

  isPlaying(): boolean {
    if (currentAudio !== null && !currentAudio.paused) return true;
    if (isWebSpeechAvailable() && window.speechSynthesis.speaking) return true;
    return false;
  },

  /**
   * **这一轮朗读还占着吗**（在途合成 ∪ 在途播放）。
   *
   * ⚠️ **与移动端同形** —— 移动端 `TtsEngine.isBusy`
   * （`shadow-mobile/lib/tts_engine.dart`）⇒ ⇒ 两端同一契约。
   *
   * ⚠️ **为什么要有这一格** —— 「等朗读结束」必须等**整轮**（含在途合成）
   * ⇒ ⇒ 只看「此刻在不在播」会漏掉「还在合成」那一段 ⇒ ⇒ 开麦提前 ⇒ ⇒
   * 录进 agent 自己的朗读 ⇒ ⇒ 用户的话被吞掉。
   */
  isBusy(): boolean {
    return activeRounds > 0;
  },

  /**
   * Synthesize and play text.
   *
   * 主路径调用 OpenAI 兼容 `/v1/audio/speech`。失败时:
   * - 如果是 "temporal lobe 没配置 TTS 模型" 错误 AND 允许 fallback
     → 自动降级到 W3C Web Speech API (浏览器/OS 原生)
   * - 其他错误 → 抛出，保留上层错误对话框
   *
   * 仅用于对话界面朗读。
   */
  async speak(text: string, options: TtsOptions = {}): Promise<TtsSpeakResult> {
    // ⚠️ **在途计数** —— 这一轮从现在起「占着」（合成 ∪ 播放）⇒ ⇒
    // `isBusy()` 那一格才判得出「这一轮**真的**结束了没有」⇒ ⇒ 否则
    // 「还在合成」那一段会被漏掉 ⇒ ⇒ 开麦提前 ⇒ ⇒ 录进 agent 自己的
    // 朗读 ⇒ ⇒ 用户的话被吞掉。
    activeRounds++;
    try {
      return await this.speakRound(text, options);
    } finally {
      activeRounds--;
    }
  },

  /**
   * **一轮朗读的本体** —— 外层 [speak] 负责在途计数 ⇒ ⇒ 这里是纯粹的
   * 「合成 → 播放 → 报结局」。
   */
  async speakRound(text: string, options: TtsOptions = {}): Promise<TtsSpeakResult> {
    if (!this.isEnabled() || !text.trim()) {
      return { spoke: false, skippedMuted: false, interrupted: false };
    }

    // ⚠️ **本轮的身份** —— 「这一轮朗读」与「用户开始说话」用**同一枚
    // 计数**对账 ⇒ ⇒ 用户在合成途中开口 ⇒ ⇒ 这一轮**不许再出声**。
    const epoch = playbackEpoch;

    // ⚠️ **降级原话**（2026-12-05）—— 配了但装不下那一族才带（见
    // `TtsSpeakResult.downgradedReason`）；没配模型那一族不带。
    let downgradedReason: string | undefined;

    const opts: Required<TtsOptions> = { ...DEFAULT_OPTIONS, ...options };

    // ⚠️ **设备静音 ⇒ 一次合成都不发**（省 TTS 算力）——
    // 静音时合成出来的音频**没人听得见** ⇒ ⇒ 那一发纯属浪费。
    //
    // ⚠️ **「查不到」不跳**（probeDeviceAudio 的 known = false）⇒ ⇒ 宁可
    // 多合成一次，也绝不静默吞掉声音（那是「失败长得像成功」）。
    //
    // ⚠️ **force**（用户点「仍要朗读」）⇒ ⇒ **绕过这一整个判定** ⇒ ⇒
    // 用户执意要听 ⇒ ⇒ 替他省算力就是替他做主。
    if (!opts.force) {
      const deviceAudio = await probeDeviceAudio();
      if (deviceAudio.known && deviceAudio.muted) {
        console.warn(
          '[tts] device output is muted — read-aloud skipped (no synthesis request sent).',
        );
        return { spoke: false, skippedMuted: true, interrupted: false };
      }
    }

    try {
      const key = cacheKey(text, opts);
      let url = audioCache.get(key);
      if (!url) {
        // ⚠️ **走大脑 voice 门面**（2026-11-21 订正）—— 旧版打的是
        // neuron 的 `/v1/audio/speech`（**本地引擎-only**）⇒ ⇒ 配置的
        // tts 默认模型、云腿、音色继承**整条被绕过**（失败长得像成功：
        // 界面配了云 TTS，出声却永远走 Web Speech 降级）。
        // 门面与移动端 tts_engine 同一条：显式 → 叶区覆盖 → 分档默认；
        // 音色：显式 → 大脑面继承 → 族默认。
        // ⚠️ lobe='temporal' —— 朗读是颞叶的 conversation 技能，带上它
        // 叶区级 tts 覆盖才生效（大脑没有「会话→叶区」映射，不递就丢）。
        const blob = await encephalonClient.synthesizeSpeech(
          text,
          opts.voice || undefined,
          opts.model || undefined,
          'temporal',
        );
        url = URL.createObjectURL(blob);
        audioCache.set(key, url);
      }
      // ⚠️ **合成这一段路上用户开口了** ⇒ ⇒ 这一轮**不许再出声** ——
      // 只停「正在播的」不够（那一刻压根还没播）⇒ ⇒ 与移动端同一策略。
      if (epoch !== playbackEpoch) {
        // ⚠️ **被打断**（不是「没出声」）—— 用户开始语音输入 ⇒ ⇒ 那一刀
        // 是他要的 ⇒ ⇒ 不许报成故障。
        return { spoke: false, skippedMuted: false, interrupted: true };
      }
      const outcome = await this.playOpenAiAudio(url);
      return {
        spoke: outcome.spoke,
        skippedMuted: false,
        interrupted: outcome.interrupted,
      };
    } catch (openaiErr) {
      // 降级两族（2026-12-05 收口）：❶ 没配模型（老族——系统语音本来就是
      // 合法默认）；❷ **配了但本机跑不动**（`model_too_large`／
      // `InsufficientResources`——账本真拒；这一族降级必须**带名字**，
      // 不许静默冒充配置生效）。其他错误 (网络、401/500) 不应静默吞掉，
      // 让上层错误对话框处理。
      const isModelMissing = isModelNotRegisteredError(openaiErr);
      const isTooLarge = isModelTooLargeError(openaiErr);
      if (!opts.allowFallback || (!isModelMissing && !isTooLarge)) {
        console.warn(
          '[tts] OpenAI-compatible TTS failed (no fallback):',
          openaiErr instanceof Error ? openaiErr.message : openaiErr,
        );
        throw openaiErr;
      }
      if (isTooLarge) {
        // ⚠️ **降级要有名字** —— 原话（大脑已人话化）带出去，界面挂
        // 「已改用系统语音」那一行；console 留真因（取证）。
        downgradedReason =
          humanizedErrorMessage(openaiErr) ??
          (openaiErr instanceof Error ? openaiErr.message : String(openaiErr));
        console.warn(
          '[tts] configured TTS model cannot run on this device; falling back to Web Speech API:',
          downgradedReason,
        );
      } else {
        console.warn(
          '[tts] TTS model not registered on encephalon; falling back to Web Speech API.',
        );
      }
    }

    // ⚠️ **已经被打断的那一轮 ⇒ 连兜底腿都不许出声**（用户正在说话 ⇒ ⇒
    // 这时候出声就是回声 ⇒ ⇒ 用户的话被吞掉）。
    if (epoch !== playbackEpoch) {
      // ⚠️ **已经被打断的那一轮 ⇒ 连兜底腿都不许出声**（用户正在说话 ⇒ ⇒
      // 这时候出声就是回声 ⇒ ⇒ 用户的话被吞掉）⇒ ⇒ 而且这一格是**被打断**
      // （不是「没出声」）⇒ ⇒ 界面不许把它说成故障。
      return { spoke: false, skippedMuted: false, interrupted: true };
    }

    if (!isWebSpeechAvailable()) {
      console.warn(
        '[tts] Web Speech API not available; TTS playback skipped (text:',
        text.slice(0, 32),
        '...)',
      );
      return { spoke: false, skippedMuted: false, interrupted: false };
    }

    // ⚠️ **说真话**：兜底腿**没播完**（被掐掉／出错了）⇒ ⇒ 不许回
    // 「spoke: true」—— 那一说会让界面以为声音已经放完了。
    const outcome = await this.playWebSpeech(text, opts.lang);
    return {
      spoke: outcome.spoke,
      skippedMuted: false,
      interrupted: outcome.interrupted,
      ...(downgradedReason ? { downgradedReason } : {}),
    };
  },

  playOpenAiAudio(url: string): Promise<PlaybackOutcome> {
    this.stop();

    return new Promise<PlaybackOutcome>((resolve) => {
      const audio = new Audio(url);
      // ⚠️ **一次播放只落定一次** ⇒ ⇒ 打断（stop）与自然播完抢同一个
      // promise 时，先到的那个说了算，后到的那个不许再改口。
      //
      // ⚠️ **打断那一记落定成「被打断」**（不是「没出声」）⇒ ⇒ 界面
      // 分得出「用户按我说的做了」与「朗读坏了」。
      const settle = (outcome: PlaybackOutcome) => {
        if (settleCurrentPlayback === settle) settleCurrentPlayback = null;
        resolve(outcome);
      };
      settleCurrentPlayback = settle;
      audio.onended = () => {
        if (currentAudio === audio) currentAudio = null;
        // ⚠️ **这一轮说完了 ⇒ ⇒ 嘴得闭上**（驱动里还留着最后那几十毫秒）。
        closeLipsync();
        settle({ spoke: true, interrupted: false });
      };
      audio.onerror = () => {
        if (currentAudio === audio) currentAudio = null;
        closeLipsync();
        settle({ spoke: false, interrupted: false });
      };
      currentAudio = audio;
      // ⚠️ **口型接线** —— 与播放**并行**开始（解码几十毫秒，串行会推迟出声）。
      void attachLipsync(audio, url);
      audio.play().catch(() => {
        if (currentAudio === audio) currentAudio = null;
        settle({ spoke: false, interrupted: false });
      });
    });
  },

  playWebSpeech(text: string, lang: string): Promise<PlaybackOutcome> {
    if (!isWebSpeechAvailable()) {
      return Promise.resolve({ spoke: false, interrupted: false });
    }

    window.speechSynthesis.cancel();

    return new Promise<PlaybackOutcome>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      const voice = pickWebSpeechVoice(lang);
      if (voice) utterance.voice = voice;

      let resolved = false;
      let safetyTimeout: number | undefined;
      // ⚠️ **播完了（onend）与出错了（onerror）不是一回事** ⇒ ⇒ 结果要分开
      // 报出去（否则「没播出来」会被当成「播了」⇒ ⇒ 失败长得像成功）。
      const finalize = (outcome: PlaybackOutcome) => {
        if (resolved) return;
        resolved = true;
        if (safetyTimeout !== undefined) window.clearTimeout(safetyTimeout);
        if (currentUtterance === utterance) currentUtterance = null;
        if (settleCurrentPlayback === finalize) settleCurrentPlayback = null;
        resolve(outcome);
      };
      // ⚠️ **登记成「正在等的那一次播放」** ⇒ ⇒ 打断（stop）能把它了结
      // （否则调用方永远等在这儿 ⇒ ⇒ 界面永远停在「正在朗读」）。
      settleCurrentPlayback = finalize;

      utterance.onend = () => finalize({ spoke: true, interrupted: false });
      utterance.onerror = () => finalize({ spoke: false, interrupted: false });
      // Some browsers (Chrome) stop firing events after ~15s; guard with a timeout.
      safetyTimeout = window.setTimeout(
        () => finalize({ spoke: false, interrupted: false }),
        Math.max(text.length * 80, 30_000),
      );

      currentUtterance = utterance;
      try {
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        console.warn('[tts] speechSynthesis.speak threw:', e);
        finalize({ spoke: false, interrupted: false });
      }
    });
  },

  clearCache(): void {
    for (const url of audioCache.values()) {
      URL.revokeObjectURL(url);
    }
    audioCache.clear();
  },
};

export const __test_internals = {
  isWebSpeechAvailable,
  pickWebSpeechVoice,
  cacheKey,
  isModelNotRegisteredError,
  isModelTooLargeError,
  humanizedErrorMessage,
};
