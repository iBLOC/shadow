/**
 * 判据：**真 TTS PCM ⇒ 逐帧口型权重**（「TTS 出声 ⇒ 桌宠嘴动」那一刀的尺子）。
 *
 * ## 夹具是什么
 *
 * ⚠️ **真 TTS 采样，不是合成音** —— `fixtures/voxcpm-rust-0.5b-device.wav`
 * 是**我们自己那套 Rust VoxCPM 0.5B** 在设备档跑出来的**真实语音输出**
 * （原始出处：`C:\Users\87462\Desktop\voxcpm_对照\我们Rust_0.5B_设备.wav`；
 * 16 kHz／单声道／16 bit，1.44 s）⇒ ⇒ 它是**真引擎**产的 PCM，
 * 不是正弦音、也不是拼出来的假语音。
 *
 * ⚠️ **为什么判据用「驱动镜像」而不是真 Rust 驱动** —— 真驱动要 cargo 编译，
 * 而这一刀**明令零 cargo**（编译窗一次只开一把刀）⇒ ⇒ 镜像逐行照着
 * `mirage-core/src/driver/resonance.rs` 写，并由 `mirageLipsync.driverParity.test.ts`
 * **逐字比对那份 Rust 源码的常量** ⇒ ⇒ 漂了就红。
 * 真驱动的同一份判据在 `src-tauri/tests/mirage_lipsync_criterion.rs`（等编译窗）。
 *
 * ## 判据（照抄取证报告的判据 A／C ＋ 反例）
 *
 * ❶ **静音段权重 ＝ 0**（驱动把帧判成静音 ⇒ ⇒ 权重必须**恰为 0**）
 * ❷ **有声段峰值 > 0.2**
 * ❸ **dominant 元音 ≥ 3 种**（不能只会一种嘴型）
 * ❹ **同一段音频两次跑逐位一致**
 * ❺ **时间对齐 ≤ 1 个窗口**
 * ❻ **反例：掐断音频喂入 ⇒ 必须恰红**
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LIPSYNC_SAMPLE_RATE, pcmFromChannels } from '../mirageLipsync';
import {
  MIRROR_CONSTANTS,
  MouthWeights,
  ResonanceMirror,
  dominantVowel,
  mouthSum,
} from './helpers/resonanceDriverMirror';

/** 夹具（真 TTS 输出）。 */
const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'voxcpm-rust-0.5b-device.wav',
);

/** 取帧步长（40 ms）—— 与判据报告里那一格同频。 */
const STEP_SECS = 0.04;

/** 一个窗口（毫秒）—— 对齐判据允许的偏差。 */
const WINDOW_SECS = STEP_SECS;

/** 夹具前后各补多少毫秒**数字静音**（让「静音段」成为可断言的一格）。 */
const PAD_MS = 200;

/**
 * 「两条包络最重合」的相关系数下限。
 *
 * ⚠️ **为什么不是 0.99** —— 本驱动的响度增益是 `clamp(rms / 0.10, 0, 1)`
 * ⇒ ⇒ 响段上权重**整流成平台** ⇒ ⇒ 权重包络与 RMS 包络**本来就不可能**完全线性相关
 * ⇒ ⇒ 这一格钉的是「**强相关**」（实测 0.89），不是「完全一致」。
 */
const MIN_CORRELATION = 0.85;

/** WAV 读出来的东西。 */
interface WavData {
  sampleRate: number;
  channels: number;
  samples: Float32Array;
}

/** 读 WAV（16 bit PCM —— 夹具就是这一种；别的格式**明确报错**，不猜）。 */
function readWav(bytes: Uint8Array): WavData {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number): string =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
    throw new Error('这不是 WAV 文件');
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let dataOffset = 0;
  let dataLength = 0;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ') {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataLength = Math.min(size, bytes.length - dataOffset);
    }
    offset += 8 + size + (size % 2);
  }
  if (bits !== 16) {
    throw new Error(`夹具不是 16 bit（是 ${bits} bit）—— 这一份判据只认 16 bit`);
  }
  const frames = Math.floor(dataLength / (2 * channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      sum += view.getInt16(dataOffset + (i * channels + c) * 2, true) / 32768;
    }
    samples[i] = sum / channels;
  }
  return { sampleRate, channels, samples };
}

/** 前后补数字静音。 */
function padSilence(pcm: Int16Array, padMs: number): Int16Array {
  const pad = Math.round((padMs / 1000) * LIPSYNC_SAMPLE_RATE);
  const out = new Int16Array(pcm.length + pad * 2);
  out.set(pcm, pad);
  return out;
}

/** 一帧的读数。 */
interface Frame {
  t: number;
  sum: number;
  weights: MouthWeights;
  rms: number;
  silent: boolean;
}

/** 判据的读数。 */
interface CriterionReport {
  frames: Frame[];
  peakMouthSum: number;
  peakFrameIndex: number;
  rmsPeakFrameIndex: number;
  /** argmax 之差（**只作读数** —— 饱和会把它带偏，见下面那格注释）。 */
  peakFrameDelta: number;
  /** **最佳对齐位移**（帧）—— 让两条包络最重合的那个位移。 */
  bestLagFrames: number;
  /** 位移 ＝ 0 时的相关系数。 */
  lagZeroCorrelation: number;
  centroidDeltaSecs: number;
  /** 活动帧的重合率（嘴在动的帧 ∩ 出声的帧）／（并集）。 */
  supportOverlap: number;
  firstActiveDelta: number;
  lastActiveDelta: number;
  dominantVowels: string[];
  silentFrames: number;
  activeFrames: number;
  failures: string[];
  passed: boolean;
}

/** 某一帧那个窗口的 RMS（**与驱动同一个算法、同一个窗口**）。 */
function frameRms(pcm: Int16Array, endAbs: number): number {
  const start = Math.max(0, endAbs - MIRROR_CONSTANTS.WINDOW);
  const length = Math.max(0, endAbs - start);
  if (length === 0) {
    return 0;
  }
  let acc = 0;
  for (let i = start; i < endAbs; i++) {
    const v = Math.fround(pcm[i] / 32768);
    acc = Math.fround(acc + Math.fround(v * v));
  }
  return Math.fround(Math.sqrt(Math.fround(acc / length)));
}

/** 加权重心（帧号）。 */
function centroid(values: number[]): number {
  let num = 0;
  let den = 0;
  values.forEach((v, i) => {
    num += i * v;
    den += v;
  });
  return den > 0 ? num / den : 0;
}

/** 皮尔逊相关系数。 */
function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) {
    return 0;
  }
  const ma = a.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const mb = b.slice(0, n).reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  const den = Math.sqrt(da * db);
  return den > 0 ? num / den : 0;
}

/** 第一处达到最大值的下标（并列时取靠前的 —— 与驱动那一族口径一致）。 */
function firstArgMax(values: number[]): number {
  let best = -Infinity;
  let index = 0;
  values.forEach((v, i) => {
    if (v > best) {
      best = v;
      index = i;
    }
  });
  return index;
}

/**
 * **跑一遍判据** —— 把一段 PCM 喂进驱动，每 40 ms 取一帧权重，
 * 再把五条判据与反例一起算出来。
 *
 * ⚠️ **`timeShiftSecs` 是变异探针的旋钮** —— 它把取权重的时刻**挪开**
 * ⇒ ⇒ 用来模拟「时间基准与驱动打架」（宿主自己维护时间轴那一族的错）
 * ⇒ ⇒ 正常读数必须是 **0**。
 */
function evaluate(pcm: Int16Array, options: { timeShiftSecs?: number } = {}): CriterionReport {
  const timeShiftSecs = options.timeShiftSecs ?? 0;
  const driver = new ResonanceMirror(LIPSYNC_SAMPLE_RATE);
  driver.pushPcm(pcm);

  const totalSecs = pcm.length / LIPSYNC_SAMPLE_RATE;
  const frameCount = Math.floor(totalSecs / STEP_SECS);
  const frames: Frame[] = [];
  for (let i = 1; i <= frameCount; i++) {
    const t = i * STEP_SECS;
    const weights = driver.weightsAt(t + timeShiftSecs);
    const endAbs = Math.floor(t * LIPSYNC_SAMPLE_RATE);
    const rms = frameRms(pcm, endAbs);
    frames.push({
      t,
      sum: mouthSum(weights),
      weights,
      rms,
      silent: rms < MIRROR_CONSTANTS.SILENCE_RMS,
    });
  }

  const sums = frames.map((f) => f.sum);
  const envs = frames.map((f) => f.rms);
  const peakMouthSum = sums.length > 0 ? Math.max(...sums) : 0;
  const peakFrameIndex = firstArgMax(sums);
  const rmsPeakFrameIndex = firstArgMax(envs);
  const peakFrameDelta = peakFrameIndex - rmsPeakFrameIndex;
  const centroidDeltaSecs = Math.abs(centroid(sums) - centroid(envs)) * STEP_SECS;

  // ⚠️ **「最佳对齐位移」** —— 把 RMS 包络整体挪 k 帧，看哪一挪最贴合权重包络。
  // ⇒ ⇒ 这一格是**无歧义**的「对没对齐」：错位一帧 ⇒ ⇒ 相关会掉下来。
  let bestLagFrames = 0;
  let lagZeroCorrelation = 0;
  for (let lag = -10; lag <= 10; lag++) {
    const shifted = envs.map((_, i) => envs[i - lag] ?? 0);
    const c = pearson(sums, shifted);
    if (lag === 0) {
      lagZeroCorrelation = c;
    }
    if (c > pearsonAt(sums, envs, bestLagFrames)) {
      bestLagFrames = lag;
    }
  }

  // 活动区间：「嘴在动」的帧 vs「出声」的帧。
  const activeWeights = sums.map((s) => s > 0);
  const activeEnv = envs.map((e) => e >= MIRROR_CONSTANTS.SILENCE_RMS);
  let overlap = 0;
  let union = 0;
  activeWeights.forEach((w, i) => {
    if (w || activeEnv[i]) {
      union++;
    }
    if (w && activeEnv[i]) {
      overlap++;
    }
  });
  const supportOverlap = union > 0 ? overlap / union : 0;
  const firstActiveW = activeWeights.indexOf(true);
  const firstActiveE = activeEnv.indexOf(true);
  const lastActiveW = activeWeights.lastIndexOf(true);
  const lastActiveE = activeEnv.lastIndexOf(true);

  const dominant = new Set<string>();
  for (const frame of frames) {
    if (frame.sum <= 0) {
      continue;
    }
    const v = dominantVowel(frame.weights);
    if (v) {
      dominant.add(v);
    }
  }
  const dominantVowels = [...dominant].sort();

  // ❶ 静音段：帧被驱动判成静音 ⇒ ⇒ 权重必须**恰为 0**。
  const silentFrames = frames.filter((f) => f.silent);
  const silentOk = silentFrames.every((f) => f.sum === 0);

  const failures: string[] = [];
  if (!silentOk) {
    failures.push('静音段的权重不为 0');
  }
  if (!(peakMouthSum > 0.2)) {
    failures.push(`峰值 ${peakMouthSum.toFixed(4)} 不大于 0.2`);
  }
  if (dominantVowels.length < 3) {
    failures.push(`dominant 元音只有 ${dominantVowels.length} 种（要 ≥ 3 种）`);
  }
  if (activeWeights.every((w) => !w)) {
    failures.push('没有活动帧（嘴一次都没动过）');
  }
  if (Math.abs(bestLagFrames) > 1) {
    failures.push(`两条包络的最佳对齐位移 ${bestLagFrames} 帧（> 1 窗口）`);
  }
  if (!(centroidDeltaSecs <= WINDOW_SECS)) {
    failures.push(`两条包络的重心差 ${centroidDeltaSecs.toFixed(4)}s（> 1 窗口）`);
  }
  if (!(supportOverlap >= 0.9)) {
    failures.push(`嘴在动的帧与出声的帧重合率 ${supportOverlap.toFixed(4)}（< 0.9）`);
  }
  if (firstActiveW >= 0 && firstActiveE >= 0 && Math.abs(firstActiveW - firstActiveE) > 1) {
    failures.push(`嘴动起来的时刻与出声的时刻差 ${firstActiveW - firstActiveE} 帧（> 1 窗口）`);
  }
  if (lastActiveW >= 0 && lastActiveE >= 0 && Math.abs(lastActiveW - lastActiveE) > 1) {
    failures.push(`嘴停下来的时刻与声音停下来的时刻差 ${lastActiveW - lastActiveE} 帧（> 1 窗口）`);
  }
  if (!(lagZeroCorrelation >= MIN_CORRELATION)) {
    failures.push(`权重包络与 RMS 包络的相关系数 ${lagZeroCorrelation.toFixed(4)}（< ${MIN_CORRELATION}）`);
  }

  return {
    frames,
    peakMouthSum,
    peakFrameIndex,
    rmsPeakFrameIndex,
    peakFrameDelta,
    bestLagFrames,
    lagZeroCorrelation,
    centroidDeltaSecs,
    supportOverlap,
    firstActiveDelta: firstActiveW - firstActiveE,
    lastActiveDelta: lastActiveW - lastActiveE,
    dominantVowels,
    silentFrames: silentFrames.length,
    activeFrames: activeWeights.filter(Boolean).length,
    failures,
    passed: failures.length === 0,
  };
}

/** 给定位移下的相关系数（位移扫描用）。 */
function pearsonAt(a: number[], b: number[], lag: number): number {
  const shifted = b.map((_, i) => b[i - lag] ?? 0);
  return pearson(a, shifted);
}

/** 逐位比较两串 f32（**逐位**，不是「差得小」）。 */
function bitwiseEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const fa = new Float32Array(a);
  const fb = new Float32Array(b);
  const ia = new Uint32Array(fa.buffer);
  const ib = new Uint32Array(fb.buffer);
  for (let i = 0; i < ia.length; i++) {
    if (ia[i] !== ib[i]) {
      return false;
    }
  }
  return true;
}

/** 夹具 PCM（走**生产那条重采样路径**：`pcmFromChannels`）。 */
function fixturePcm(): Int16Array {
  const wav = readWav(readFileSync(FIXTURE_PATH));
  expect(wav.sampleRate).toBe(LIPSYNC_SAMPLE_RATE);
  expect(wav.channels).toBe(1);
  return pcmFromChannels([wav.samples], wav.sampleRate);
}

describe('真 TTS PCM ⇒ 逐帧口型权重（判据 A／C）', () => {
  it('夹具是真的语音输出（不是正弦音、不是空文件）', () => {
    const pcm = fixturePcm();
    expect(pcm.length).toBeGreaterThan(LIPSYNC_SAMPLE_RATE); // 至少 1 秒
    // ⚠️ **能量分布不像正弦音** —— 真语音有静音段、有起伏。
    let peak = 0;
    let silentRun = 0;
    let longestSilent = 0;
    for (let i = 0; i < pcm.length; i++) {
      peak = Math.max(peak, Math.abs(pcm[i]) / 32768);
      if (Math.abs(pcm[i]) / 32768 < MIRROR_CONSTANTS.SILENCE_RMS) {
        silentRun++;
        longestSilent = Math.max(longestSilent, silentRun);
      } else {
        silentRun = 0;
      }
    }
    expect(peak).toBeGreaterThan(0.1);
    expect(longestSilent).toBeGreaterThan(LIPSYNC_SAMPLE_RATE * 0.05);
  });

  it('静音段的权重恰为 0（静音必须闭嘴）', () => {
    const pcm = padSilence(fixturePcm(), PAD_MS);
    const report = evaluate(pcm);
    expect(report.silentFrames).toBeGreaterThan(0);
    for (const frame of report.frames) {
      if (frame.silent) {
        expect(frame.sum).toBe(0);
      }
    }
  });

  it('有声段峰值 > 0.2（嘴真的要张开）', () => {
    const report = evaluate(padSilence(fixturePcm(), PAD_MS));
    expect(report.peakMouthSum).toBeGreaterThan(0.2);
  });

  it('dominant 元音至少 3 种（不能只会一种嘴型）', () => {
    const report = evaluate(padSilence(fixturePcm(), PAD_MS));
    expect(report.dominantVowels.length).toBeGreaterThanOrEqual(3);
  });

  it('同一段音频两次跑逐位一致（可复现）', () => {
    const pcm = padSilence(fixturePcm(), PAD_MS);
    const first = evaluate(pcm);
    const second = evaluate(pcm);
    expect(
      bitwiseEqual(
        first.frames.map((f) => f.sum),
        second.frames.map((f) => f.sum),
      ),
    ).toBe(true);
    expect(
      bitwiseEqual(
        first.frames.flatMap((f) => [
          f.weights.aa,
          f.weights.ih,
          f.weights.ou,
          f.weights.ee,
          f.weights.oh,
        ]),
        second.frames.flatMap((f) => [
          f.weights.aa,
          f.weights.ih,
          f.weights.ou,
          f.weights.ee,
          f.weights.oh,
        ]),
      ),
    ).toBe(true);
  });

  it('时间对齐：两条包络的最佳对齐位移 ≤ 1 个窗口', () => {
    const report = evaluate(padSilence(fixturePcm(), PAD_MS));
    // ⚠️ **为什么用「最佳对齐位移」而不是「argmax 之差」** ——
    // 本驱动的响度增益是 `clamp(rms / 0.10, 0, 1)` ⇒ ⇒ 响段上权重**饱和成平台**
    // ⇒ ⇒ 权重包络的 argmax 落在**平台首帧** ⇒ ⇒ 单比 argmax 会把「饱和」
    // 误报成「错位」（本夹具实测差 6 帧）⇒ ⇒ 改用**无歧义**的那一格：
    // **让两条包络最重合的那个位移** ⇒ ⇒ 它才是「到底对没对齐」。
    expect(Math.abs(report.bestLagFrames)).toBeLessThanOrEqual(1);
    // ⚠️ **重心差** —— 能量分布的时间中心也要对齐（实测 6.5 ms ≪ 40 ms）。
    expect(report.centroidDeltaSecs).toBeLessThanOrEqual(WINDOW_SECS);
    // ⚠️ **活动区间逐帧重合** —— 「嘴在动的每一帧都有声音，有声音的每一帧嘴都在动」。
    expect(report.supportOverlap).toBeGreaterThanOrEqual(0.9);
    expect(Math.abs(report.firstActiveDelta)).toBeLessThanOrEqual(1);
    expect(Math.abs(report.lastActiveDelta)).toBeLessThanOrEqual(1);
    expect(report.lagZeroCorrelation).toBeGreaterThanOrEqual(MIN_CORRELATION);
  });

  it('全部判据一起过（这一句是本刀的尺子本身）', () => {
    const report = evaluate(padSilence(fixturePcm(), PAD_MS));
    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
  });
});

describe('反例：掐断音频喂入 ⇒ 必须恰红', () => {
  it('喂静音（把 push_pcm 掐断）⇒ 峰值与元音种类都塌 ⇒ 判据恰红', () => {
    const real = padSilence(fixturePcm(), PAD_MS);
    const muted = new Int16Array(real.length); // 全部数字静音
    const report = evaluate(muted);
    expect(report.passed).toBe(false);
    expect(report.peakMouthSum).toBe(0);
    expect(report.dominantVowels).toEqual([]);
    expect(report.activeFrames).toBe(0);
    expect(report.failures.length).toBeGreaterThan(0);
  });

  it('时间基准挪 2 个窗口（模拟「宿主自己维护时间轴」那一族的错）⇒ 对齐判据恰红', () => {
    const real = padSilence(fixturePcm(), PAD_MS);
    const report = evaluate(real, { timeShiftSecs: 2 * STEP_SECS });
    // ⚠️ **这一格是「尺子有牙」的证据** —— 权重取的是**错开两格**的时间片
    // ⇒ ⇒ 两条包络必然错位 ⇒ ⇒ 「最佳对齐位移」落在 ±2 ⇒ ⇒ 判据必红
    // ⇒ ⇒ 证明「时间对齐 ≤ 1 窗口」不是恒绿的那一格
    // （这一族的错正是本刀要根治的那个：时间基准打架 ⇒ ⇒ 嘴动但对不上）。
    expect(report.passed).toBe(false);
    expect(Math.abs(report.bestLagFrames)).toBeGreaterThan(1);
    expect(report.failures.join('；')).toContain('对齐');
  });
});