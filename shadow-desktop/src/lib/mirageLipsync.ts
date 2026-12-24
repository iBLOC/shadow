/**
 * 桌宠口型接线 —— 「TTS 出声 ⇒ 嘴动」的**前端那一半**。
 *
 * ## 这一层做什么
 *
 * ```
 * 大脑 TTS（mp3 blob）──▶ WebAudio 解码 ──▶ 16 kHz 单声道 i16 PCM
 *        │                                          │
 *        │（照旧播给用户听）                        ▼
 *        └──▶ HTMLAudioElement.currentTime ──▶ 每 40 ms 递一块给驱动
 *                                                    （mirage_avatar_push_pcm）
 * ```
 *
 * ## 为什么音频要「跟着播放进度」一段一段递
 *
 * ⚠️ **驱动的时间基准是「从第一次 push 起的秒数」**（mirage-core 的
 * `AvatarDriver` 契约）⇒ ⇒ 一次性把整段塞进去 ⇒ ⇒ 「当前秒数」直接跳到段尾
 * ⇒ ⇒ 每一帧都取**最后那一个音**的权重 ⇒ ⇒ 嘴只会做一个口型、不会动
 * ⇒ ⇒ 所以必须**随着播放进度**一段一段递 ⇒ ⇒ 驱动里「当前秒数」≈ 播放头
 * ⇒ ⇒ 取到的窗口≈用户此刻正在听的那几十毫秒。
 *
 * ## 为什么解码在播放侧做
 *
 * ⚠️ **neuron 不必改** —— 它已经能出裸 PCM（`TtsStreamFormat::Pcm`）；
 * 桌面端这一侧本来就用 WebAudio 播 blob ⇒ ⇒ 顺手解出 PCM 即可
 * （`src/lib/audio.ts` 里已有 `decodeAudioData` 的用法可循）。
 *
 * ⚠️ **重采样由这一层做** —— 驱动契约明写「采样率不是 16k 时由**调用方**
 * 重采样」⇒ ⇒ 这一层不做隐式转换（否则「听起来对、口型飘」很难定位）。
 */

import { downmixToMono, resample } from './audio';

/** 驱动要的采样率（桌面端建 mirage 时给的是 **16 000** —— 两端必须一致）。 */
export const LIPSYNC_SAMPLE_RATE = 16000;

/**
 * 一块 PCM 的时长（毫秒）—— **与判据的取帧步长同频**（40 ms）。
 *
 * ⚠️ **为什么是 40 ms** —— 驱动的分析窗是 **1024 点**（16 kHz 下 64 ms）
 * ⇒ ⇒ 递得比它密 ⇒ 「当前秒数」跟得住；递得比它疏 ⇒ ⇒ 嘴会一顿一顿。
 */
export const LIPSYNC_CHUNK_MS = 40;

/** 一块 PCM 的采样点数（16 kHz × 40 ms ＝ 640）。 */
export const LIPSYNC_CHUNK_SAMPLES = Math.round(
  (LIPSYNC_SAMPLE_RATE * LIPSYNC_CHUNK_MS) / 1000,
);

/**
 * 一次轮询最多递几块。
 *
 * ⚠️ **为什么要有上限** —— 解码比播放慢时（短音频 ＋ 慢机器），播放头可能
 * 已经跑到段尾 ⇒ ⇒ 那一轮剩下的块会**一次性**全递出去 ⇒ ⇒ 嘴把整句话
 * 「唰」地过一遍（看得见的怪相）⇒ ⇒ 这里把速率钉在 4 倍以内。
 */
export const LIPSYNC_MAX_CHUNKS_PER_TICK = 4;

/** Float32 PCM（[-1,1]）⇒ **i16 PCM**（驱动契约要的就是这一种）。 */
export function floatToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    out[i] = Math.round(clamped * 32767);
  }
  return out;
}

/**
 * 多声道 Float32 PCM ⇒ **单声道 i16 PCM**（降到驱动要的采样率）。
 *
 * ⚠️ **纯函数** —— 不碰 WebAudio ⇒ ⇒ 可以被 vitest 直接测
 * ⇒ ⇒ 「重采样比例对不对」「有没有降成单声道」不用真机就能钉住。
 */
export function pcmFromChannels(
  channels: Float32Array[],
  fromRate: number,
  toRate: number = LIPSYNC_SAMPLE_RATE,
): Int16Array {
  const mono = downmixToMono(channels);
  const atTarget = resample(mono, fromRate, toRate);
  return floatToInt16(atTarget);
}

/**
 * 浏览器端：TTS 那段音频（mp3／wav…）⇒ **16 kHz 单声道 i16 PCM**。
 *
 * ⚠️ **缺 WebAudio ⇒ ⇒ 明确报错** —— 不返回一段假 PCM
 * （宁可红不可疑：嘴闭着与「接上了但算错了」必须分得清）。
 */
export async function decodeBlobToLipsyncPcm(blob: Blob): Promise<Int16Array> {
  const AudioContextCtor =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      : undefined;
  if (!AudioContextCtor) {
    throw new Error(
      'WebAudio is not available in this runtime — cannot decode the TTS audio for lipsync',
    );
  }

  const context = new AudioContextCtor();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const channels: Float32Array[] = [];
    for (let i = 0; i < decoded.numberOfChannels; i++) {
      channels.push(decoded.getChannelData(i));
    }
    return pcmFromChannels(channels, decoded.sampleRate);
  } finally {
    await context.close();
  }
}

/**
 * 一轮朗读的**口型轨道** —— 手里拿着那一轮解出来的 PCM 与一个游标。
 *
 * ⚠️ **游标只前进** —— 已经递出去的不再重递 ⇒ ⇒ 驱动那份时间轴与缓冲
 * 一一对应 ⇒ ⇒ 「当前秒数」永远落在**刚递完**的那一块上。
 */
export class LipsyncTrack {
  private readonly pcm: Int16Array;
  private cursor = 0;

  constructor(pcm: Int16Array) {
    this.pcm = pcm;
  }

  /** 这一轮总共多少秒。 */
  get totalSecs(): number {
    return this.pcm.length / LIPSYNC_SAMPLE_RATE;
  }

  /** 已经递出去多少秒（⇒ ⇒ 驱动那边「已缓冲的秒数」就这么多）。 */
  get fedSecs(): number {
    return this.cursor / LIPSYNC_SAMPLE_RATE;
  }

  /**
   * 取「到播放头为止、还没递出去」的那几块。
   *
   * ⚠️ **只递整块** —— 半块递出去会让驱动的时间轴落在块边界之外
   * ⇒ ⇒ 那一帧取到的窗口是**半块前**的 ⇒ ⇒ 口型与声音差半块。
   *
   * @param playheadSec 播放头（秒）—— 播放器自己报的位置。
   */
  take(playheadSec: number): Int16Array[] {
    const target = Math.min(
      this.pcm.length,
      Math.floor(Math.max(0, playheadSec) * LIPSYNC_SAMPLE_RATE),
    );
    const chunks: Int16Array[] = [];
    while (
      this.cursor + LIPSYNC_CHUNK_SAMPLES <= target &&
      chunks.length < LIPSYNC_MAX_CHUNKS_PER_TICK
    ) {
      chunks.push(this.pcm.subarray(this.cursor, this.cursor + LIPSYNC_CHUNK_SAMPLES));
      this.cursor += LIPSYNC_CHUNK_SAMPLES;
    }
    return chunks;
  }
}

/** **播放头** —— 只要「现在播到哪儿」这一格（结构上最小 ⇒ ⇒ 好测）。 */
export interface AudioPlayhead {
  readonly currentTime: number;
}

/**
 * **随播放进度往驱动里喂 PCM** —— 返回「停掉它」的那个函数。
 *
 * ⚠️ **谁来递那一块由调用方定** —— 这一层只管「什么时候递、递哪一块」
 * ⇒ ⇒ 判据可以用假递法测它（不用真 Tauri）⇒ ⇒ 真机上才走真命令。
 */
export function startLipsyncFeeder(
  playhead: AudioPlayhead,
  track: LipsyncTrack,
  push: (chunk: Int16Array) => void,
  pollMs: number = LIPSYNC_CHUNK_MS,
): () => void {
  const timer = window.setInterval(() => {
    for (const chunk of track.take(playhead.currentTime)) {
      push(chunk);
    }
  }, pollMs);
  return () => window.clearInterval(timer);
}