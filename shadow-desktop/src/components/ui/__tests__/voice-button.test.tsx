import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ttsService } from '@/lib/tts';
import { useDeviceStore } from '@/stores/deviceStore';
import { VoiceButton } from '../voice-button';

/**
 * **「语音输入打断朗读」那一族 —— 接缝层**（2026-11-23 这一刀）。
 *
 * ⚠️ **用户逐字**：「仅当用户**语音输入**时才打断 TTS 播放」⇒ ⇒ 这一格
 * 钉的是**接缝**：点麦克风 ⇒ ⇒ 打断朗读；**且**打断必须**在开麦之前**
 * （麦克风一开就在收声音 ⇒ ⇒ 晚一步 ⇒ ⇒ 朗读被录进去 ⇒ ⇒ 用户的话被
 * 吞掉 ⇒ ⇒ 失败长得像成功）。
 *
 * ⚠️ **2026-12-21 麦克风刀**：录音**换原生面**（`mic_record_start`/
 * `mic_record_stop`，Rust WASAPI）——webview 的 getUserMedia 在 wry 0.55.1
 * 下恒被拒 ⇒ ⇒ 替身从「假 MediaRecorder／假流」换成「假 invoke」，
 * **接缝语义不变**（打断仍在开麦之前、恰好一次、负控不碰不打断）。
 */

// ⚠️ **顺序要看得见** —— 「打断在开麦之前」是承重那一格。
const events = vi.hoisted(() => [] as string[]);

const mockInvoke = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('@/lib/tts', () => ({
  ttsService: {
    stop: vi.fn(() => {
      events.push('stop');
    }),
    speak: vi.fn(async () => ({ spoke: true, skippedMuted: false })),
    isEnabled: () => true,
    isPlaying: () => false,
  },
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock('@/lib/encephalonClient', () => ({
  // ⚠️ **本机腿的解析序要认得这一族**（`error instanceof EncephalonError`）
  // ⇒ ⇒ 替身也得把它导出来（否则 `instanceof` 右侧不可调用 ⇒ ⇒ 判据自己炸）。
  EncephalonError: class MockEncephalonError extends Error {
    status: number;
    body: string;
    constructor(status: number, body: string, message: string) {
      super(message);
      this.name = 'EncephalonError';
      this.status = status;
      this.body = body;
    }
  },
  encephalonClient: {
    transcribeAudio: vi.fn(async () => ({ text: '' })),
  },
}));

beforeEach(() => {
  events.length = 0;
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((cmd: string) => {
    if (cmd === 'mic_record_start') {
      events.push('mic');
      return Promise.resolve(undefined);
    }
    if (cmd === 'mic_record_stop') {
      return Promise.resolve({ wavB64: 'c2hhZG93', sampleRate: 16000, seconds: 1.0 });
    }
    return Promise.resolve(undefined);
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('VoiceButton — 语音输入打断朗读', () => {
  it('❶ 点麦克风 ⇒ 打断朗读（恰好一次）＋ 走原生开录', async () => {
    render(<VoiceButton onTranscription={() => {}} />);

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(ttsService.stop).toHaveBeenCalledTimes(1);
    });
    // ⚠️ **开录要带上「采哪一台」**（2026-12-25 语音链诊断那一刀）：
    // 原生侧按 `device_id` 走 ⇒ ⇒ 不递 ⇒ ⇒ 设置页选的麦克风对语音钮
    // **不生效**（「选了没用」）⇒ ⇒ 这一格钉住「**递了**」。
    expect(mockInvoke).toHaveBeenCalledWith(
      'mic_record_start',
      expect.objectContaining({ deviceId: expect.any(String) }),
    );
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('❷ 打断必须在**开麦之前**（麦克风一开就在收声音 ⇒ 晚一步就录进去了）', async () => {
    render(<VoiceButton onTranscription={() => {}} />);

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(events).toContain('mic');
    });
    expect(events[0]).toBe('stop');
    expect(events.indexOf('stop')).toBeLessThan(events.indexOf('mic'));
  });

  it('❸ 负控：不碰麦克风 ⇒ 不打断（只有语音输入才打断）', () => {
    render(<VoiceButton onTranscription={() => {}} />);

    expect(ttsService.stop).not.toHaveBeenCalled();
  });

  it('❹ 设备选择必须递下去（设置页选的麦克风对语音钮「不生效」那一格）', async () => {
    // ⚠️ **摆成一台具名设备** —— 走设备契约那一把尺（`shadow.devices.v1` 的
    // 「麦克风」那一栏）⇒ ⇒ 原生侧按 `device_id` 点名那一台。
    const before = useDeviceStore.getState().selection;
    useDeviceStore.setState({
      selection: { ...before, microphone: 'wasapi_in_test_device' },
    });
    try {
      render(<VoiceButton onTranscription={() => {}} />);

      fireEvent.click(screen.getByRole('button'));

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith(
          'mic_record_start',
          expect.objectContaining({ deviceId: 'wasapi_in_test_device' }),
        );
      });
      // ⚠️ **没枚举到那一台 ⇒ ⇒ 没有平台路径**（那是「现场」，持久化里没有它）
      // ⇒ ⇒ 原生侧退回「按设备 id 点名」。
      expect(mockInvoke).toHaveBeenCalledWith(
        'mic_record_start',
        expect.objectContaining({ platformPath: null }),
      );
    } finally {
      useDeviceStore.setState({ selection: before });
    }
  });
});
