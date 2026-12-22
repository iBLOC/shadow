import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ttsService } from '@/lib/tts';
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
    expect(mockInvoke).toHaveBeenCalledWith('mic_record_start');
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
});
