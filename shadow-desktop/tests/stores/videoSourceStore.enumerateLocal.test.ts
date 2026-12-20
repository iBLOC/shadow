import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ⚠️ **探针的替身** —— 真枚举问 Rust（`enumerate_uvc`，Media Foundation）；
// 推大脑走 encephalonClient（HTTP）—— 它在本测试里只当「推出去就算成功」。
const mockInvoke = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock('../../src/lib/encephalonClient', () => ({
  encephalonClient: {
    putVideoSources: vi.fn().mockResolvedValue({ etag: 'v-1' }),
    listVideoSources: vi.fn().mockResolvedValue({ sources: [], activeId: null, device: null }),
  },
}));

import { useVideoSourceStore } from '../../src/stores/videoSourceStore';

/**
 * 本机设备枚举（2026-12-20 相机刀）—— 「识别不了」要说真话。
 *
 * ⚠️ 这一层钉的是**形状与降级**：真读数在 Rust 那侧（src-tauri/src/camera/
 * 有它自己的单测＋真机探针）⇒ ⇒ 这里钉「前端拿到什么形状就怎么判」：
 * 枚举成功 ⇒ `available` 有真设备；枚举失败 ⇒ `localError` 带**原文**
 * （不许把失败吞成「没有设备」—— 那正是这次评估实锤的病）。
 */
describe('videoSourceStore.enumerateLocal — 本机设备枚举', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    useVideoSourceStore.setState({
      available: new Map(),
      localError: undefined,
      catalog: new Map(),
      activeId: null,
      sync: 'idle',
      syncError: undefined,
    });
  });

  afterEach(() => {
    mockInvoke.mockReset();
  });

  it('枚举成功 ⇒ available 填真设备（camelCase 形状）＋ localError 清空', async () => {
    mockInvoke.mockResolvedValueOnce([
      {
        deviceId: 'uvc_0123456789abcdef',
        label: 'camera (bbdf:0537)',
        kind: 'uvc',
        platformPath: '\\\\?\\usb#vid_bbdf&pid_0537&mi_00#x',
      },
      { deviceId: 'uvc_fedcba9876543210', label: 'ToDesk Camera', kind: 'uvc' },
    ]);

    await useVideoSourceStore.getState().enumerateLocal();

    const st = useVideoSourceStore.getState();
    expect(st.localError).toBeUndefined();
    expect(st.available.size).toBe(2);
    expect(st.available.get('uvc_0123456789abcdef')).toEqual({
      deviceId: 'uvc_0123456789abcdef',
      label: 'camera (bbdf:0537)',
      serial: undefined,
    });
  });

  it('枚举失败（如非 Windows 平台的 CAMERA_UNSUPPORTED_PLATFORM）⇒ localError 带原文＋available 清空', async () => {
    mockInvoke.mockRejectedValueOnce(
      new Error(
        'platform does not support native camera capture yet: native camera backend is implemented for Windows (Media Foundation) only',
      ),
    );

    await useVideoSourceStore.getState().enumerateLocal();

    const st = useVideoSourceStore.getState();
    expect(st.available.size).toBe(0);
    expect(st.localError).toContain('not support native camera capture');
  });

  it('枚举返回空（没插相机）⇒ available 空＋**不是**错误', async () => {
    mockInvoke.mockResolvedValueOnce([]);

    await useVideoSourceStore.getState().enumerateLocal();

    const st = useVideoSourceStore.getState();
    expect(st.available.size).toBe(0);
    expect(st.localError).toBeUndefined();
  });

  it('枚举 ⇒ 点名添加 ⇒ catalog 有这条＋第一台成为 active', async () => {
    mockInvoke.mockResolvedValueOnce([
      { deviceId: 'uvc_aa', label: 'camera (bbdf:0537)', kind: 'uvc' },
    ]);
    await useVideoSourceStore.getState().enumerateLocal();

    await useVideoSourceStore.getState().addFromAvailable('uvc_aa');

    const st = useVideoSourceStore.getState();
    expect(st.catalog.get('uvc_aa')?.label).toBe('camera (bbdf:0537)');
    expect(st.activeId).not.toBeNull();
  });
});
