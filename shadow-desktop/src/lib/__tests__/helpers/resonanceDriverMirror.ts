/**
 * 驱动（mirage-core `driver/resonance.rs`）的 **TypeScript 镜像** —— 判据用的那一份。
 *
 * ## 为什么要有这一份
 *
 * ⚠️ **真驱动是 Rust**（`mirage-core` 的 `ResonanceDriver`）⇒ ⇒ 判据要跑「真驱动」
 * 就得 **cargo 编译** ⇒ ⇒ 而本机的编译窗**一次只开一把刀**（这一刀明令零 cargo）
 * ⇒ ⇒ 「本刀能不能给出可核读数」与「能不能编译」**不能同时要**。
 *
 * ⇒ ⇒ 这一份是**逐行对照**着 Rust 源码写的镜像（常量、公式、f32 舍入、
 *    窗口取法、静音门限、增益饱和、口型归一）⇒ ⇒ **判据在 TS 侧立刻能跑**。
 *
 * ## 它凭什么算「镜像」而不是「另写一份」
 *
 * `mirageLipsync.driverParity.test.ts` 里有一条**对源闸**：把
 * `mirage/crates/mirage-core/src/driver/resonance.rs` **逐字读出来**，把里面的
 * `WINDOW`／`SILENCE_RMS`／`LOW`／`MID`／`HIGH`／`CENTROIDS`／`KEEP_SECS`／
 * 增益分母／打分系数**解析出来**，与这一份的常量**逐个比对**。
 * ⇒ ⇒ 镜像与真驱动**漂了就红**。
 *
 * ⚠️ **诚实的边界** —— 这一份证明的是**算法**（真 TTS PCM ⇒ 权重的那套算法），
 * **不是** Rust 二进制（那一格要等编译窗：见 `src-tauri/tests/mirage_lipsync_criterion.rs`）。
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Rust `f32` 的舍入 —— 这一份镜像按 f32 算（Rust 那边也是 f32）。 */
const f = Math.fround;

/** Rust `f32::EPSILON`（2^-23）。 */
export const F32_EPSILON = 1.1920929e-7;

/**
 * 镜像里的常量 —— **每一个都对应 Rust 源码里的一个常量**。
 *
 * ⚠️ **改动这一份之前先改 Rust 那一边**（对源闸会红）。
 */
export const MIRROR_CONSTANTS = {
  /** 分析窗长度（采样点）。16 kHz 下约 64 ms。 */
  WINDOW: 1024,
  /** 低于这个 RMS 就判静音 —— 静音必须闭嘴。 */
  SILENCE_RMS: 0.008,
  /** 保留多少秒的音频（超出就从前面丢）。 */
  KEEP_SECS: 10.0,
  /** 响度闸门的分母（`rms / GAIN_REF`，再 clamp 到 [0,1]）。 */
  GAIN_REF: 0.10,
  /** 软分配的锐度（`exp(-SCORE_SCALE * d2)`）。 */
  SCORE_SCALE: 6.0,
  /** 低频带取点（Hz）。 */
  LOW: [250.0, 330.0, 410.0, 490.0, 570.0],
  /** 中频带取点（Hz）。 */
  MID: [650.0, 800.0, 950.0, 1100.0, 1250.0, 1400.0],
  /** 高频带取点（Hz）。 */
  HIGH: [1700.0, 1900.0, 2150.0, 2400.0, 2650.0],
  /** 每个元音在（低／中／高）三个频带上的典型能量分布。 */
  CENTROIDS: [
    { name: 'aa', c: [0.30, 0.60, 0.10] },
    { name: 'ih', c: [0.35, 0.05, 0.60] },
    { name: 'ee', c: [0.25, 0.05, 0.70] },
    { name: 'ou', c: [0.75, 0.20, 0.05] },
    { name: 'oh', c: [0.60, 0.35, 0.05] },
  ],
} as const;

/** 五个元音（与 `expression.rs` 的 `VOWELS` 同序 —— 求和的顺序要一致）。 */
export const VOWELS = ['aa', 'ih', 'ou', 'ee', 'oh'] as const;

/** 一组口型权重。 */
export interface MouthWeights {
  aa: number;
  ih: number;
  ou: number;
  ee: number;
  oh: number;
}

/** 全零（闭嘴）。 */
export function zeroWeights(): MouthWeights {
  return { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
}

/** 单频点能量（Goertzel）—— 与 Rust 那一个**逐行同形**。 */
function goertzel(x: Float32Array, sr: number, freq: number): number {
  const k = f(freq / sr);
  if (!(k >= 0 && k < 0.5)) {
    return 0;
  }
  const w = f(f(f(2 * Math.PI) * k));
  const coeff = f(2 * f(Math.cos(w)));
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s0 = f(f(x[i] + f(coeff * s1)) - s2);
    s2 = s1;
    s1 = s0;
  }
  return f(Math.max(0, f(f(f(s1 * s1) + f(s2 * s2)) - f(coeff * f(s1 * s2)))));
}

/**
 * 频带能量 → 五元音的**镜像驱动**。
 *
 * ⚠️ **时间基准** —— 与 Rust 那个一模一样：「从第一次 push 起的秒数」。
 */
export class ResonanceMirror {
  private readonly sampleRate: number;
  private readonly capacity: number;
  private samples = new Float32Array(0);
  private baseAbs = 0;
  private endAbs = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate <= 0 ? 16000 : sampleRate;
    this.capacity = Math.floor(this.sampleRate * MIRROR_CONSTANTS.KEEP_SECS);
  }

  /** 追加一段 PCM（单声道 i16）。 */
  pushPcm(pcm: Int16Array): void {
    if (pcm.length === 0) {
      return;
    }
    const added = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) {
      added[i] = f(pcm[i] / 32768);
    }
    const merged = new Float32Array(this.samples.length + added.length);
    merged.set(this.samples, 0);
    merged.set(added, this.samples.length);
    this.samples = merged;
    this.endAbs += pcm.length;
    if (this.samples.length > this.capacity) {
      const drop = this.samples.length - this.capacity;
      this.samples = this.samples.slice(drop);
      this.baseAbs += drop;
    }
  }

  /** 取 `[end_abs - n, end_abs)` 这一段（越界自动收缩）。 */
  private windowAt(endAbs: number): Float32Array {
    const endLocal = Math.min(Math.max(0, endAbs - this.baseAbs), this.samples.length);
    const startLocal = Math.max(0, endLocal - MIRROR_CONSTANTS.WINDOW);
    return this.samples.subarray(startLocal, endLocal);
  }

  /** 取 `audioSecs` 这一刻的权重。 */
  weightsAt(audioSecs: number): MouthWeights {
    if (Number.isNaN(audioSecs) || audioSecs < 0) {
      return zeroWeights();
    }
    const endAbs = Math.floor(audioSecs * this.sampleRate);
    if (endAbs > this.endAbs) {
      return zeroWeights();
    }
    const window = this.windowAt(endAbs);
    if (window.length < MIRROR_CONSTANTS.WINDOW / 4) {
      return zeroWeights();
    }

    let acc = 0;
    for (let i = 0; i < window.length; i++) {
      acc = f(acc + f(window[i] * window[i]));
    }
    const rms = f(Math.sqrt(f(acc / window.length)));
    if (rms < MIRROR_CONSTANTS.SILENCE_RMS) {
      return zeroWeights();
    }

    const band = (freqs: readonly number[]): number => {
      let sum = 0;
      for (const hz of freqs) {
        sum = f(sum + goertzel(window, this.sampleRate, hz));
      }
      return sum;
    };
    const low = band(MIRROR_CONSTANTS.LOW);
    const mid = band(MIRROR_CONSTANTS.MID);
    const high = band(MIRROR_CONSTANTS.HIGH);
    const total = f(f(low + mid) + high);
    if (total <= F32_EPSILON) {
      return zeroWeights();
    }
    const shares = [f(low / total), f(mid / total), f(high / total)];

    const scores: number[] = [];
    let best = 0;
    for (const centroid of MIRROR_CONSTANTS.CENTROIDS) {
      let d2 = 0;
      for (let i = 0; i < 3; i++) {
        const d = f(shares[i] - centroid.c[i]);
        d2 = f(d2 + f(d * d));
      }
      const score = f(Math.exp(f(-MIRROR_CONSTANTS.SCORE_SCALE * d2)));
      scores.push(score);
      best = Math.max(best, score);
    }
    if (best <= F32_EPSILON) {
      return zeroWeights();
    }

    const gain = Math.min(1, Math.max(0, f(rms / MIRROR_CONSTANTS.GAIN_REF)));
    const w = zeroWeights();
    MIRROR_CONSTANTS.CENTROIDS.forEach((centroid, i) => {
      const v = f(f(scores[i] / best) * gain);
      w[centroid.name as keyof MouthWeights] = Math.min(1, Math.max(0, v));
    });
    return normalizeMouth(w);
  }

  /** 丢掉所有已缓冲的音频 —— **缓冲与时间轴一起清**。 */
  reset(): void {
    this.samples = new Float32Array(0);
    this.baseAbs = 0;
    this.endAbs = 0;
  }

  /** 已缓冲的样本数（诊断用）。 */
  get bufferedSamples(): number {
    return this.samples.length;
  }
}

/** 把五个元音归一到「和不超过 1」（**只缩不涨**）。 */
export function normalizeMouth(w: MouthWeights): MouthWeights {
  for (const v of VOWELS) {
    w[v] = Math.min(1, Math.max(0, w[v]));
  }
  let sum = 0;
  for (const v of VOWELS) {
    sum = f(sum + w[v]);
  }
  if (sum > 1) {
    const k = f(1 / sum);
    for (const v of VOWELS) {
      w[v] = f(w[v] * k);
    }
  }
  return w;
}

/** 五个元音之和。 */
export function mouthSum(w: MouthWeights): number {
  let sum = 0;
  for (const v of VOWELS) {
    sum = f(sum + w[v]);
  }
  return sum;
}

/** 权重最大的那个元音（并列时取规范表里靠前的）。 */
export function dominantVowel(w: MouthWeights): string | null {
  let best: string | null = null;
  let bestValue = -1;
  for (const v of VOWELS) {
    if (w[v] > bestValue) {
      bestValue = w[v];
      best = v;
    }
  }
  return best;
}

/** 从 Rust 源码里解析出那几枚常量（**对源闸**用）。 */
export interface RustDriverConstants {
  WINDOW: number;
  SILENCE_RMS: number;
  KEEP_SECS: number;
  GAIN_REF: number;
  SCORE_SCALE: number;
  LOW: number[];
  MID: number[];
  HIGH: number[];
  CENTROIDS: { name: string; c: number[] }[];
}

/**
 * 把 `resonance.rs` 里的常量**解析**出来 —— 解析不出来就返回 `null`
 * （不许猜：猜出来的「对齐」是假读数）。
 */
export function parseRustDriverConstants(src: string): RustDriverConstants | null {
  const one = (re: RegExp): number | null => {
    const m = src.match(re);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) ? n : null;
  };
  const list = (re: RegExp): number[] | null => {
    const m = src.match(re);
    if (!m) return null;
    const out: number[] = [];
    for (const raw of m[1].split(',')) {
      const token = raw.trim();
      if (!token) continue;
      const n = Number(token);
      if (!Number.isFinite(n)) return null;
      out.push(n);
    }
    return out;
  };

  const window = one(/const\s+WINDOW:\s*usize\s*=\s*(\d+)\s*;/);
  const silence = one(/const\s+SILENCE_RMS:\s*f32\s*=\s*([0-9.]+)\s*;/);
  const keep = one(/const\s+KEEP_SECS:\s*f64\s*=\s*([0-9.]+)\s*;/);
  const gainRef = one(/let\s+gain\s*=\s*\(rms\s*\/\s*([0-9.]+)\)\.clamp/);
  // ⚠️ **取绝对值** —— Rust 那边写的是 `(-6.0 * d2).exp()`（负号在公式里）
// ⇒ ⇒ 「打分系数」这一格指的是**锐度的大小**（6.0）⇒ ⇒ 符号归一。
const scoreScaleRaw = one(/\(\s*(-?[0-9.]+)\s*\*\s*d2\s*\)\.exp\(\)/);
const scoreScale = scoreScaleRaw === null ? null : Math.abs(scoreScaleRaw);
  const low = list(/const\s+LOW:\s*\[f32;\s*\d+\]\s*=\s*\[([^\]]+)\]/);
  const mid = list(/const\s+MID:\s*\[f32;\s*\d+\]\s*=\s*\[([^\]]+)\]/);
  const high = list(/const\s+HIGH:\s*\[f32;\s*\d+\]\s*=\s*\[([^\]]+)\]/);

  const centroidBody = src.match(/const\s+CENTROIDS:[^=]*=\s*\[([\s\S]*?)\n\];/);
  const centroids: { name: string; c: number[] }[] = [];
  if (centroidBody) {
    const re = /\(\s*"([a-z]+)"\s*,\s*\[([^\]]+)\]\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(centroidBody[1])) !== null) {
      const c = m[2]
        .split(',')
        .map((t) => Number(t.trim()))
        .filter((n) => Number.isFinite(n));
      if (c.length !== 3) return null;
      centroids.push({ name: m[1], c });
    }
  }

  if (
    window === null ||
    silence === null ||
    keep === null ||
    gainRef === null ||
    scoreScale === null ||
    low === null ||
    mid === null ||
    high === null ||
    centroids.length === 0
  ) {
    return null;
  }
  return {
    WINDOW: window,
    SILENCE_RMS: silence,
    KEEP_SECS: keep,
    GAIN_REF: gainRef,
    SCORE_SCALE: scoreScale,
    LOW: low,
    MID: mid,
    HIGH: high,
    CENTROIDS: centroids,
  };
}

/**
 * 找 mirage 仓里那一份 `resonance.rs` —— 桌面端的 Cargo path 依赖指向它。
 *
 * ⚠️ **找不到就返回 `null`** —— 对源闸那时会**明说「这一格没验」**，
 * 不许拿「镜像自己跟自己比」冒充「与 Rust 源对齐」。
 */
export function findMirageDriverSource(): string | null {
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    const candidates = [
      join(dir, 'mirage', 'crates', 'mirage-core', 'src', 'driver', 'resonance.rs'),
      join(dir, 'crates', 'mirage-core', 'src', 'driver', 'resonance.rs'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }
    const parent = dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}