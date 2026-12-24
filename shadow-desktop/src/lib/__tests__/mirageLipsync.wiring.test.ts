/**
 * 接线本身的判据 —— 「声音怎么变成往驱动里递的 PCM」那一段。
 *
 * ⚠️ **这一格不碰 Tauri** —— 递法用假函数 ⇒ ⇒ 不用起真机就能钉住
 * 「递的顺序／递的块长／播放头停住就不再递」这几件事。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  LIPSYNC_CHUNK_SAMPLES,
  LIPSYNC_MAX_CHUNKS_PER_TICK,
  LIPSYNC_SAMPLE_RATE,
  LipsyncTrack,
  pcmFromChannels,
  startLipsyncFeeder,
} from '../mirageLipsync';

afterEach(() => {
  vi.useRealTimers();
});

describe('口型轨道：随播放进度一段一段递', () => {
  it('只递整块（半块会让驱动的时间轴落在块边界之外）', () => {
    const pcm = new Int16Array(LIPSYNC_CHUNK_SAMPLES * 3).fill(1234);
    const track = new LipsyncTrack(pcm);
    // 播放头停在 0.5 块 ⇒ ⇒ 一块都不该递（半块不递）。
    expect(track.take((LIPSYNC_CHUNK_SAMPLES * 0.5) / LIPSYNC_SAMPLE_RATE)).toHaveLength(0);
    // 播放头过了一整块 ⇒ ⇒ 递一块。
    const chunks = track.take(LIPSYNC_CHUNK_SAMPLES / LIPSYNC_SAMPLE_RATE + 0.001);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(LIPSYNC_CHUNK_SAMPLES);
  });

  it('游标只前进（已经递出去的不重递）', () => {
    const pcm = new Int16Array(LIPSYNC_CHUNK_SAMPLES * 4).fill(7);
    const track = new LipsyncTrack(pcm);
    const first = track.take(LIPSYNC_CHUNK_SAMPLES / LIPSYNC_SAMPLE_RATE + 0.001);
    expect(first).toHaveLength(1);
    expect(track.fedSecs).toBeCloseTo(LIPSYNC_CHUNK_SAMPLES / LIPSYNC_SAMPLE_RATE, 6);
    // 播放头不动 ⇒ ⇒ 不该再递第二遍。
    expect(track.take(LIPSYNC_CHUNK_SAMPLES / LIPSYNC_SAMPLE_RATE + 0.001)).toHaveLength(0);
    // 播放头往前走 ⇒ ⇒ 接着递。
    expect(track.take((LIPSYNC_CHUNK_SAMPLES * 2) / LIPSYNC_SAMPLE_RATE + 0.001)).toHaveLength(1);
  });

  it('一次最多递几块（解码比播放慢时不该「唰」地过一遍）', () => {
    const pcm = new Int16Array(LIPSYNC_CHUNK_SAMPLES * 50).fill(1);
    const track = new LipsyncTrack(pcm);
    const chunks = track.take(pcm.length / LIPSYNC_SAMPLE_RATE);
    expect(chunks.length).toBe(LIPSYNC_MAX_CHUNKS_PER_TICK);
  });

  it('播放头越界（超过整段）时不越递', () => {
    const pcm = new Int16Array(LIPSYNC_CHUNK_SAMPLES * 2).fill(3);
    const track = new LipsyncTrack(pcm);
    expect(track.take(999)).toHaveLength(2);
    expect(track.take(999)).toHaveLength(0);
  });
});

describe('喂料器：跟着播放头走', () => {
  it('播放头推进 ⇒ ⇒ 逐块递；停掉 ⇒ ⇒ 不再递', () => {
    vi.useFakeTimers();
    const pcm = new Int16Array(LIPSYNC_CHUNK_SAMPLES * 10).fill(9);
    const track = new LipsyncTrack(pcm);
    const playhead = { currentTime: 0 };
    const pushed: number[] = [];
    const stop = startLipsyncFeeder(playhead, track, (chunk) => {
      pushed.push(chunk.length);
    });

    vi.advanceTimersByTime(40);
    expect(pushed).toHaveLength(0); // 播放头还没动 ⇒ ⇒ 没有可递的

    playhead.currentTime = LIPSYNC_CHUNK_SAMPLES / LIPSYNC_SAMPLE_RATE + 0.001;
    vi.advanceTimersByTime(40);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toBe(LIPSYNC_CHUNK_SAMPLES);

    stop();
    playhead.currentTime = 1;
    vi.advanceTimersByTime(200);
    expect(pushed).toHaveLength(1); // 停了 ⇒ ⇒ 不再递
  });
});

describe('解码那一段：多声道 → 单声道 16 kHz i16', () => {
  it('双声道降成单声道并重采样到 16 kHz', () => {
    const left = new Float32Array(480);
    const right = new Float32Array(480);
    for (let i = 0; i < 480; i++) {
      left[i] = 0.5;
      right[i] = -0.5;
    }
    const pcm = pcmFromChannels([left, right], 48000);
    // 48 kHz → 16 kHz ⇒ ⇒ 480 点变 160 点。
    expect(pcm).toHaveLength(160);
    // 左右相反 ⇒ ⇒ 降单声道后是 0（不是把某一侧当整段）。
    expect(pcm.every((v) => v === 0)).toBe(true);
  });

  it('i16 的取值范围装得下 [-1,1]', () => {
    const loud = new Float32Array([1, -1, 0, 2, -2]);
    const pcm = pcmFromChannels([loud], 16000);
    expect(pcm[0]).toBe(32767);
    expect(pcm[1]).toBe(-32767);
    expect(pcm[2]).toBe(0);
    // 越界的输入要**夹住**，不许回绕成别的音。
    expect(pcm[3]).toBe(32767);
    expect(pcm[4]).toBe(-32767);
  });
});