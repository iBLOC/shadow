import { afterEach, describe, expect, it, vi } from 'vitest';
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
 */

// ⚠️ **顺序要看得见** —— 「打断在开麦之前」是承重那一格。
const events = vi.hoisted(() => [] as string[]);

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

vi.mock('@/lib/telencephalonClient', () => ({
  telencephalonClient: {
    transcribeAudio: vi.fn(async () => ({ text: '' })),
  },
}));

vi.mock('@/lib/audio', () => ({
  bytesToBase64: vi.fn(() => ''),
  webmToWav16k: vi.fn(async () => new Uint8Array()),
}));

/** **假 MediaRecorder**（真浏览器那套在 jsdom 里没有）。 */
class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  ondataavailable: ((e: { data: { size: number } }) => void) | null = null;
  onstop: (() => void) | null = null;
  started = false;

  constructor(
    readonly stream: unknown,
    readonly options?: { mimeType?: string },
  ) {
    FakeMediaRecorder.instances.push(this);
  }

  start(_timeslice?: number) {
    this.started = true;
  }

  stop() {
    this.onstop?.();
  }
}

const originalMediaDevices = (navigator as any).mediaDevices;

/** 装一套「麦克风真的能开」的假件。 */
function installMic() {
  const stream = { getTracks: () => [{ stop: vi.fn() }] };
  const getUserMedia = vi.fn(async () => {
    events.push('mic');
    return stream;
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
    writable: true,
  });
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  return getUserMedia;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  events.length = 0;
  FakeMediaRecorder.instances = [];
  if (originalMediaDevices === undefined) {
    delete (navigator as any).mediaDevices;
  } else {
    (navigator as any).mediaDevices = originalMediaDevices;
  }
});

describe('VoiceButton — 语音输入打断朗读', () => {
  it('❶ 点麦克风 ⇒ 打断朗读（恰好一次）', async () => {
    installMic();
    render(<VoiceButton onTranscription={() => {}} />);

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(ttsService.stop).toHaveBeenCalledTimes(1);
    });
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    expect(FakeMediaRecorder.instances[0].started).toBe(true);
  });

  it('❷ 打断必须在**开麦之前**（麦克风一开就在收声音 ⇒ 晚一步就录进去了）', async () => {
    installMic();
    render(<VoiceButton onTranscription={() => {}} />);

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(events).toContain('mic');
    });
    expect(events[0]).toBe('stop');
    expect(events.indexOf('stop')).toBeLessThan(events.indexOf('mic'));
  });

  it('❸ 负控：不碰麦克风 ⇒ 不打断（只有语音输入才打断）', () => {
    installMic();
    render(<VoiceButton onTranscription={() => {}} />);

    expect(ttsService.stop).not.toHaveBeenCalled();
  });
});
