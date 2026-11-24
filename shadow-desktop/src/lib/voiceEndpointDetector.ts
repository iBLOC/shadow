/**
 * **端点判定**（客户端 VAD）—— 判「这一段话说完了没」。
 *
 * ## 为什么在**客户端**
 *
 * ⚠️ **大脑是通用 AG-UI 服务** ⇒ ⇒ 它不认识「麦克风」⇒ ⇒ 音频流、端点判定
 * **都在客户端** ⇒ ⇒ 端脑**零改动**（这一族不做任何服务端 VAD）。
 *
 * ⚠️ 移动端那份是 Dart（lib/services/voice_endpoint_detector.dart）⇒ ⇒
 * 两端的**参数与语义逐条对齐**（同样的默认值，同样的裁决顺序）⇒ ⇒ 一边
 * 调过阈值，另一边不用重调。
 *
 * ## 它判的是什么
 *
 * - **开口** ⇒ ⇒ 连续几拍能量高于阈值 ⇒ ⇒ 进入「正在说话」。
 * - **说完** ⇒ ⇒ 说话之后连续静音够久（hangover）⇒ ⇒ **端点** ⇒ ⇒ 该把
 *   这一段交出去转写了。
 *
 * ## 噪声底怎么估（这一格最容易做错）
 *
 * ⚠️ **不能用「只在没人说话时更新」那种做法** —— 那是个**死循环**：环境噪声
 * 一上来（车里）⇒ ⇒ 每一拍都「像在说话」⇒ ⇒ 噪声底**永远学不到**⇒ ⇒
 * 阈值永远停在绝对下限 ⇒ ⇒ 噪声被当成人声。
 *
 * ⇒ ⇒ 改成**滚动窗口的低分位**：最近 N 拍里第 20 百分位 ≈ 噪声底 ⇒ ⇒
 * ⇒ ⇒ 就算这 N 拍里大半是人声，**安静的那些**仍把分位拉回真实噪声。
 *
 * ## 三条不许
 *
 * ❶ **不许拿伪造的振幅判** —— 判据的输入必须是**真**能量（WebAudio RMS）。
 * ❷ **不许在安静期触发端点** —— 一进长对话就是安静 ⇒ ⇒ 那会把「还没说话」
 *   当成「说完了」⇒ ⇒ 发一段空音频出去。
 * ❸ **不许把「太短」当一句话** —— 咳嗽／碰麦 ⇒ ⇒ 那不是一段话。
 *
 * ## 时钟可注入
 *
 * ⇒ ⇒ 单测能**喂一串振幅**把整条状态机走完（不用真麦克风、不用真等时间）。
 */

export interface VoiceEndpointDetectorOptions {
  /** **绝对能量下限**（归一化 0..1）—— 再安静也不低于它。 */
  absoluteFloor?: number;
  /** **相对噪声底的几倍** —— 阈值跟着环境走（嘈杂的车里要更狠）。 */
  noiseFactor?: number;
  /** 连续几拍高于阈值才算「开口」。 */
  speechOnFrames?: number;
  /** 连续静音多久算「说完」（毫秒）。 */
  silenceHangoverMs?: number;
  /** 一段话至少要说这么久（毫秒）—— 太短不算一段。 */
  minSpeechMs?: number;
  /** 噪声底的滚动窗口长度（拍）。 */
  windowSize?: number;
  /** 取窗口里的第几个百分位当噪声底。 */
  noisePercentile?: number;
  /**
   * **阈值的上限** —— 噪声底估过头时，阈值**不许**跟着涨到「人声都认不出」。
   *
   * ⚠️ **为什么必须有这一条**：如果窗口里**全是**人声 ⇒ ⇒ 低分位也是那个值
   * ⇒ ⇒ 阈值＝低分位×3 ⇒ ⇒ **人声自己都高不过阈值** ⇒ ⇒ 永远不判「在说话」
   * ⇒ ⇒ 端点永不触发。
   */
  maxThreshold?: number;
  /** 可注入的时钟（毫秒）—— 判据要能**确定性地**驱动它。 */
  now?: () => number;
}

export class VoiceEndpointDetector {
  private readonly absoluteFloor: number;
  private readonly noiseFactor: number;
  private readonly speechOnFrames: number;
  private readonly silenceHangoverMs: number;
  private readonly minSpeechMs: number;
  private readonly windowSize: number;
  private readonly noisePercentile: number;
  private readonly maxThreshold: number;
  private readonly clock: () => number;

  /** 最近若干拍的振幅（滚动窗口）。 */
  private window: number[] = [];
  /** 连续「高于阈值」的拍数。 */
  private hotFrames = 0;
  /** **这一段说了多久**（毫秒）—— 只累计「高于阈值」的那部分。 */
  private hotMs = 0;
  /** 连续「低于阈值」的毫秒数。 */
  private silenceMs = 0;
  /** 这一段开口的时刻。 */
  private speechStartMs: number | null = null;
  /** 上一拍的时刻（算间隔用）。 */
  private lastMs: number | null = null;

  constructor(options: VoiceEndpointDetectorOptions = {}) {
    this.absoluteFloor = options.absoluteFloor ?? 0.02;
    this.noiseFactor = options.noiseFactor ?? 3.0;
    this.speechOnFrames = options.speechOnFrames ?? 3;
    this.silenceHangoverMs = options.silenceHangoverMs ?? 800;
    this.minSpeechMs = options.minSpeechMs ?? 400;
    this.windowSize = options.windowSize ?? 50;
    this.noisePercentile = options.noisePercentile ?? 0.2;
    this.maxThreshold = options.maxThreshold ?? 0.35;
    this.clock = options.now ?? (() => Date.now());
  }

  /** **当前是不是在说话**（VAD 的判据，不是「麦克风开没开」）。 */
  get isSpeaking(): boolean {
    return this.speechStartMs !== null;
  }

  /** **当前噪声底**（归一化 0..1）—— 滚动窗口的**低分位**。 */
  get noiseFloor(): number {
    if (this.window.length === 0) return 0;
    const sorted = [...this.window].sort((a, b) => a - b);
    const idx = Math.round((sorted.length - 1) * this.noisePercentile);
    return sorted[idx];
  }

  /** **当前阈值**（归一化 0..1）—— 绝对下限 ＋ 相对噪声底 ＋ **上限封顶**。 */
  get threshold(): number {
    return Math.min(
      Math.max(this.absoluteFloor, this.noiseFloor * this.noiseFactor),
      this.maxThreshold,
    );
  }

  /** **重新开始听**（每次开录都调）。 */
  reset(): void {
    this.window = [];
    this.hotFrames = 0;
    this.hotMs = 0;
    this.silenceMs = 0;
    this.speechStartMs = null;
    this.lastMs = null;
  }

  /**
   * **喂一拍振幅** ⇒ ⇒ 返回「这一拍是不是**端点**（该结束这一段了）」。
   *
   * ⚠️ 端点**只在「说过话」之后**才可能触发 ⇒ ⇒ 安静期永远返回 false。
   */
  onAmplitude(amplitude: number): boolean {
    const now = this.clock();
    const dt = this.lastMs === null ? 0 : Math.min(1000, Math.max(0, now - this.lastMs));
    this.lastMs = now;

    const amp = Math.min(1, Math.max(0, amplitude));
    this.window.push(amp);
    if (this.window.length > this.windowSize) this.window.shift();

    const threshold = this.threshold;

    if (amp > threshold) {
      this.hotFrames += 1;
      // ⚠️ 只累计「高于阈值」的那部分 ⇒ ⇒ 尾部静音**不算**说话时长。
      this.hotMs += dt;
      this.silenceMs = 0;
      if (this.speechStartMs === null && this.hotFrames >= this.speechOnFrames) {
        this.speechStartMs = now;
      }
      return false;
    }

    this.hotFrames = 0;
    if (this.speechStartMs !== null) {
      this.silenceMs += dt;
      if (this.silenceMs >= this.silenceHangoverMs) {
        const saidMs = this.hotMs;
        this.speechStartMs = null;
        this.silenceMs = 0;
        this.hotMs = 0;
        // ⚠️ **说得不够久不算一段**（咳嗽／碰麦）⇒ ⇒ 不触发端点。
        return saidMs >= this.minSpeechMs;
      }
      return false;
    }

    return false;
  }
}

/**
 * **振幅表** —— 把一条麦克风流变成 0..1 的能量序列。
 *
 * ⚠️ 这一层是**缝**：判据只吃能量，不碰浏览器 ⇒ ⇒ 判据可以在 jsdom 里被
 * 确定性地驱动（注入一个假表）⇒ ⇒ 而真机上的真表走 WebAudio 的 RMS。
 */
export interface AmplitudeMeter {
  /** 订阅能量（0..1）。返回**取消订阅**函数。 */
  subscribe(onLevel: (level: number) => void): () => void;
  /** 停掉（断开音频图、关掉 AudioContext）。 */
  stop(): void;
}

/**
 * **真表** —— WebAudio 的 AnalyserNode 取 RMS。
 *
 * ⚠️ 缺能力时**明确报错**，不返回一段假读数（宁可红不可疑）。
 */
export function createWebAudioMeter(stream: MediaStream): AmplitudeMeter {
  const Ctor =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      : undefined;
  if (!Ctor) {
    throw new Error(
      'WebAudio is not available in this runtime — cannot measure amplitude',
    );
  }

  const ctx = new Ctor();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);

  const buffer = new Float32Array(analyser.fftSize);
  const listeners = new Set<(level: number) => void>();
  let stopped = false;
  let timer: number | null = null;

  const pump = () => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      sum += buffer[i] * buffer[i];
    }
    const rms = Math.sqrt(sum / buffer.length);
    const level = Math.min(1, Math.max(0, rms));
    listeners.forEach((listener) => listener(level));
    timer = window.setTimeout(pump, 50);
  };
  pump();

  return {
    subscribe(onLevel) {
      listeners.add(onLevel);
      return () => {
        listeners.delete(onLevel);
      };
    },
    stop() {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
      listeners.clear();
      try {
        source.disconnect();
      } catch {
        // ⚠️ 断开失败**不许**把整条链炸掉（那会让「停麦」变成「界面卡住」）。
      }
      void ctx.close();
    },
  };
}
