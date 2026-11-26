import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { LongConversationBar } from '../LongConversationBar';
import { AsrTranscribeError } from '@/lib/asrFailure';
import { VoiceEndpointDetector, type AmplitudeMeter } from '@/lib/voiceEndpointDetector';
import { transcribeBlobToText } from '@/lib/voiceTranscribe';

/**
 * **长对话条**的判据 —— 桌面端那一面。
 *
 * ⚠️ 这一族钉的是 2026-11-23 用户逐字：「引入vad不就行了 长对话也应该允许
 * 上传附件或者切换为视频对话但是不需要输入文本了其实就是换一种交互模式
 * 本质上功能都是一样的vad在客户端实现即可 桌面端 esp32同理 大脑作为通用
 * agui服务」。
 *
 * ⇒ ⇒ 钉的是四件事：❶ **客户端 VAD 判「说完」⇒ 自动结束这一段**；
 * ❷ **附件照常**（图片：相册 ＋ 拍照）；❸ **视频对话照常**；
 * ❹ **转写完直接发出去**（长对话里**没有**输入框可填）。
 */

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('@/lib/tts', () => ({
  ttsService: {
    stop: vi.fn(),
    speak: vi.fn(async () => ({ spoke: true, skippedMuted: false })),
    isEnabled: () => true,
    isPlaying: () => false,
  },
}));

vi.mock('@/lib/voiceTranscribe', () => ({
  transcribeBlobToText: vi.fn(async () => '转写出来了'),
}));

/** **假 MediaRecorder**（真浏览器那套在 jsdom 里没有）。 */
class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  ondataavailable: ((e: { data: { size: number } }) => void) | null = null;
  onstop: (() => void) | null = null;
  state = 'inactive';
  started = false;

  constructor(
    readonly stream: unknown,
    readonly options?: { mimeType?: string },
  ) {
    FakeMediaRecorder.instances.push(this);
  }

  start(_timeslice?: number) {
    this.started = true;
    this.state = 'recording';
  }

  stop() {
    this.state = 'inactive';
    this.onstop?.();
  }
}

/** 假麦克风流。 */
const fakeStream = { getTracks: () => [{ stop: vi.fn() }] };

/** 假振幅表 —— 判据那一路靠它喂能量。 */
let meterListener: ((level: number) => void) | null = null;
const fakeMeter: AmplitudeMeter = {
  subscribe(onLevel) {
    meterListener = onLevel;
    return () => {
      meterListener = null;
    };
  },
  stop() {},
};

/** 可控的假时钟（毫秒）。 */
let clockNow = 0;

// ⚠️ 桩必须在**每个用例之前**装上 —— 装在 afterEach 里 ⇒ ⇒ 第一个用例
// 跑的时候 navigator.mediaDevices **还不存在** ⇒ ⇒ 录器根本没建起来
// ⇒ ⇒ 失败长得像「产品坏了」。
beforeEach(() => {
  clockNow = 0;
  meterListener = null;
  FakeMediaRecorder.instances = [];
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: vi.fn(async () => fakeStream),
    },
    configurable: true,
    writable: true,
  });
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderBar(overrides: Partial<React.ComponentProps<typeof LongConversationBar>> = {}) {
  const onTranscribed = vi.fn();
  const onError = vi.fn();
  const onExit = vi.fn();
  const onPickImage = vi.fn();
  const onCapturePhoto = vi.fn();
  const onToggleVideo = vi.fn();

  render(
    <LongConversationBar
      onTranscribed={onTranscribed}
      onError={onError}
      onExit={onExit}
      onPickImage={onPickImage}
      onCapturePhoto={onCapturePhoto}
      onToggleVideo={onToggleVideo}
      createDetector={() => new VoiceEndpointDetector({ now: () => clockNow })}
      createMeter={() => fakeMeter}
      {...overrides}
    />,
  );

  return { onTranscribed, onError, onExit, onPickImage, onCapturePhoto, onToggleVideo };
}

/** 喂一拍能量（假时钟前进 100 ms）。 */
function pushLevel(level: number) {
  act(() => {
    clockNow += 100;
    meterListener?.(level);
  });
}

describe('LongConversationBar —— 长对话条（桌面端）', () => {
  it('❶ 点大钮 ⇒ 开始录；再点 ⇒ 结束这一段 ⇒ 转写完**直接发出去**', async () => {
    const { onTranscribed } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(FakeMediaRecorder.instances).toHaveLength(1);
    });
    expect(FakeMediaRecorder.instances[0].started).toBe(true);

    fireEvent.click(screen.getByLabelText('voice.stopRecording'));
    await waitFor(() => {
      expect(onTranscribed).toHaveBeenCalledWith('转写出来了');
    });
  });

  it('❷ **客户端 VAD 判「说完」⇒ ⇒ 自动结束这一段**（不用手动点停）', async () => {
    const { onTranscribed } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(FakeMediaRecorder.instances).toHaveLength(1);
    });

    // 说话 600 ms ⇒ ⇒ 之后静音 900 ms ⇒ ⇒ 端点到了。
    for (let i = 0; i < 6; i += 1) pushLevel(0.5);
    for (let i = 0; i < 9; i += 1) pushLevel(0);

    await waitFor(() => {
      expect(onTranscribed).toHaveBeenCalledWith('转写出来了');
    });
    // ⚠️ **自动**结束 ⇒ ⇒ 不许需要第二次点击。
    expect(FakeMediaRecorder.instances[0].state).toBe('inactive');
  });

  it('❸ 附件照常：图片（相册）＋ 拍照 ⇒ ⇒ 同一份回调', () => {
    const { onPickImage, onCapturePhoto } = renderBar();

    fireEvent.click(screen.getByLabelText('longConversation.image'));
    expect(onPickImage).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('longConversation.photo'));
    expect(onCapturePhoto).toHaveBeenCalledTimes(1);
  });

  it('❹ 视频对话照常：那一枚钮在 ⇒ ⇒ 点它就切换', () => {
    const { onToggleVideo } = renderBar();

    fireEvent.click(screen.getByLabelText('longConversation.video'));
    expect(onToggleVideo).toHaveBeenCalledTimes(1);
  });

  it('❺ 退出长对话 ⇒ ⇒ 换回打字输入框（对话内容留在原处）', () => {
    const { onExit } = renderBar();

    fireEvent.click(screen.getByLabelText('longConversation.exit'));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('❻ 录到的东西**没有**说话 ⇒ ⇒ 说真话（不许静悄悄）', async () => {
    vi.mocked(transcribeBlobToText).mockResolvedValueOnce('');
    const { onTranscribed, onError } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(FakeMediaRecorder.instances).toHaveLength(1);
    });
    fireEvent.click(screen.getByLabelText('voice.stopRecording'));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith('voice.noSpeechDetected');
    });
    expect(onTranscribed).not.toHaveBeenCalled();
  });

  it('ⓖ ASR 失败 ⇒ ⇒ **归因跟着走**（第二格：横幅据此决定给不给出口）', async () => {
    vi.mocked(transcribeBlobToText).mockRejectedValueOnce(
      new AsrTranscribeError('noEngineRegistered', 503, 'NoRegisteredModel'),
    );
    const { onError } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(FakeMediaRecorder.instances).toHaveLength(1);
    });
    fireEvent.click(screen.getByLabelText('voice.stopRecording'));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        'voice.asr.noEngineRegistered',
        'noEngineRegistered',
      );
    });
  });
});
