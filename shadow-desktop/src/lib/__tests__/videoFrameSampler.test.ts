import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ⚠️ **探针的替身** —— 真采帧问 Rust（`camera_capture`，Media Foundation）。
const mockInvoke = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

import { createVideoFrameSampler } from '../videoFrameSampler';

/**
 * 视频采样器（2026-12-20 相机刀）—— 采帧走 Rust 原生那一格。
 *
 * ⚠️ 钉的是**形状与降级**：真读数在 Rust 那侧。这里钉三件事：
 * ① 走的是 `camera_capture` 命令（不再碰 getUserMedia —— 那一格在
 *    wry 0.55.1 下恒被拒）；② dataUrl 是 `data:image/jpeg;base64,…`
 *    形状（MIME 跟着真编码走）；③ 失败说真话（onError ＋ running 收掉）。
 */
describe('createVideoFrameSampler — Rust 原生采帧', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    mockInvoke.mockReset();
  });

  it('start ⇒ 第一帧立刻回调＋形状是 jpeg dataURL＋命令名是 camera_capture', async () => {
    mockInvoke.mockResolvedValue({
      jpegB64: 'anlhcA==',
      width: 640,
      height: 480,
      label: 'camera (bbdf:0537)',
    });
    const frames: string[] = [];
    const sampler = createVideoFrameSampler({ intervalMs: 2000 });

    await sampler.start((dataUrl) => frames.push(dataUrl));

    expect(mockInvoke).toHaveBeenCalledWith('camera_capture');
    expect(frames).toHaveLength(1);
    expect(frames[0]).toBe('data:image/jpeg;base64,anlhcA==');
    expect(sampler.running).toBe(true);
  });

  it('节拍 ⇒ 每 intervalMs 采一帧；stop ⇒ 收干净（running=false 且不再采）', async () => {
    mockInvoke.mockResolvedValue({ jpegB64: 'x', width: 1, height: 1, label: 'c' });
    const sampler = createVideoFrameSampler({ intervalMs: 2000 });
    const frames: string[] = [];
    await sampler.start((u) => frames.push(u));

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(mockInvoke).toHaveBeenCalledTimes(3); // 首帧 ＋ 两跳

    sampler.stop();
    expect(sampler.running).toBe(false);
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockInvoke).toHaveBeenCalledTimes(3); // stop 之后不许再采
  });

  it('第一帧失败 ⇒ onError 带原文＋start 抛出＋running 收掉（不许假开着）', async () => {
    mockInvoke.mockRejectedValue(new Error('camera capture failed: no device'));
    const errors: string[] = [];
    const sampler = createVideoFrameSampler({ onError: (m) => errors.push(m) });

    await expect(sampler.start(() => {})).rejects.toThrow('no device');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('no device');
    expect(sampler.running).toBe(false);
  });

  it('运行中失败 ⇒ 说真话（onError）＋收掉，但不再向调用方抛（没有人在 await）', async () => {
    mockInvoke.mockResolvedValueOnce({ jpegB64: 'x', width: 1, height: 1, label: 'c' });
    const errors: string[] = [];
    const sampler = createVideoFrameSampler({ intervalMs: 2000, onError: (m) => errors.push(m) });
    await sampler.start(() => {});

    mockInvoke.mockRejectedValueOnce(new Error('device gone'));
    await vi.advanceTimersByTimeAsync(2000);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('device gone');
    expect(sampler.running).toBe(false);
  });
});
