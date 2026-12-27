/**
 * 音频的**纯算术那一层** —— 采样率、降混声、WAV 编码。
 *
 * ## 为什么还留着这一层（2026-12-28 桌面语音输入那一刀之后）
 *
 * ⚠️ 桌面端的录音**早就不在浏览器里了**：2026-12-21 换成原生 WASAPI
 * （`mic_record_start`／`mic_record_stop`）⇒ ⇒ 产出的**已经是**
 * 16 kHz 单声道 16-bit PCM WAV（base64）⇒ ⇒ **语音输入那条路不再需要
 * 「webm ⇒ wav」这一趟**（那一趟描述的是**早已不存在**的世界 ⇒ ⇒
 * 浏览器胶水 `webmToWav16k` 已删）。
 *
 * ⇒ ⇒ 但下面这三个**纯函数**还在用：
 * · `encodeWav16Bit` —— 设置页「测试麦克风」与**嘴形同步**那条路
 *   （`lib/mirageLipsync.ts`）都要 WAV 字节；
 * · `downmixToMono`／`resample` —— 嘴形同步那一路把多声道音频降成
 *   单声道并对齐到目标帧率。
 *
 * ## 16 kHz 是硬要求
 *
 * ⚠️ neuron's SenseVoice 是 16 kHz 导出，whisper 家族内部也会按 16 kHz 走
 * ⇒ ⇒ 送别的采样率过去，要么报错，要么识别质量塌掉。
 *
 * ## 纯函数 ⇒ 不用真机就能钉住
 *
 * `downmixToMono`／`resample`／`encodeWav16Bit` 是**纯函数** ⇒ ⇒ 可以被
 * vitest 直接测 ⇒ ⇒ 「WAV 头写对了没有」「重采样比例对不对」这些都
 * **不用真机就能钉住**。
 */

/** 大脑 ASR 期望的采样率（16 kHz）。 */
export const ASR_SAMPLE_RATE = 16000;

/** 多声道 PCM → 单声道（各声道取平均）。 */
export function downmixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) {
    return new Float32Array(0);
  }
  if (channels.length === 1) {
    return new Float32Array(channels[0]);
  }
  const length = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (const channel of channels) {
      sum += channel[i];
    }
    out[i] = sum / channels.length;
  }
  return out;
}

/**
 * 线性插值重采样。
 *
 * ⚠️ 线性插值不是最优的（理想是带限滤波），但 ASR 前端的特征提取自己会
 * 低通 ⇒ ⇒ 线性插值够用；而它**没有相位依赖**、**长度可预测** ⇒ ⇒ 可测。
 */
export function resample(
  samples: Float32Array,
  fromRate: number,
  toRate: number = ASR_SAMPLE_RATE,
): Float32Array {
  if (fromRate <= 0 || toRate <= 0) {
    throw new Error('sample rates must be positive');
  }
  if (samples.length === 0) {
    return new Float32Array(0);
  }
  if (fromRate === toRate) {
    return new Float32Array(samples);
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const left = Math.floor(pos);
    const right = Math.min(left + 1, samples.length - 1);
    const frac = pos - left;
    out[i] = samples[left] * (1 - frac) + samples[right] * frac;
  }
  return out;
}

/**
 * Float32 PCM ⇒ **16-bit 单声道 RIFF/WAVE** 字节。
 *
 * ⚠️ 头部是 neuron's `decode_wav` 的硬要求：`RIFF....WAVEfmt ` 头 ＋
 * `fmt ` 块（PCM=1／声道=1／采样率／16 bit）＋ `data` 块 ⇒ ⇒ 少一个字节
 * 都不行（`decode_wav` 会直接判「not a valid WAV file」）。
 */
export function encodeWav16Bit(
  samples: Float32Array,
  sampleRate: number = ASR_SAMPLE_RATE,
): Uint8Array {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM 头长度
  view.setUint16(20, 1, true); // 音频格式：PCM
  view.setUint16(22, 1, true); // 声道数：单声道
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true); // byte rate
  view.setUint16(32, bytesPerSample, true); // block align
  view.setUint16(34, 16, true); // 位深
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += bytesPerSample;
  }
  return new Uint8Array(buffer);
}

/** Uint8Array ⇒ base64（浏览器 `btoa`，分块避免 apply 的参数上限）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
