import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { LongConversationBar } from '../LongConversationBar';
import { AsrTranscribeError } from '@/lib/asrFailure';
import { VoiceEndpointDetector } from '@/lib/voiceEndpointDetector';
import { transcribeWavToText } from '@/lib/voiceTranscribe';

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
 *
 * ⚠️ **2026-12-21 麦克风刀**：录音与电平**换原生面**（`mic_record_start`/
 * `mic_record_stop` ＋ `mic://level` 事件）——webview 的 getUserMedia 在
 * wry 0.55.1 下恒被拒 ⇒ ⇒ 判据的替身从「假 MediaRecorder／假流」换成
 * 「假 invoke／假事件」，**语义不变**（VAD 自动停／转写直发／说真话）。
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
  transcribeWavToText: vi.fn(async () => ({ text: '转写出来了', leg: 'brain', engineId: '' })),
}));

const mockInvoke = vi.hoisted(() => vi.fn());
const mockListen = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: (...args: unknown[]) => mockListen(...args),
}));

/** 假电平订阅 —— 判据那一路靠它喂 RMS（`mic://level` 的替身）。 */
let levelListener: ((level: number) => void) | null = null;

/** 可控的假时钟（毫秒）。 */
let clockNow = 0;

beforeEach(() => {
  clockNow = 0;
  levelListener = null;
  mockInvoke.mockReset();
  mockListen.mockReset();
  // ⚠️ 默认两条命令都成功；stop 回一份形状对的 WAV（内容不进断言——
  //    转写那一步是 mock 的）。
  mockInvoke.mockImplementation((cmd: string) => {
    if (cmd === 'mic_record_start') return Promise.resolve(undefined);
    if (cmd === 'mic_record_stop')
      return Promise.resolve({ wavB64: 'c2hhZG93', sampleRate: 16000, seconds: 1.2 });
    return Promise.resolve(undefined);
  });
  mockListen.mockImplementation(
    (_event: string, handler: (event: { payload: number }) => void) =>
      Promise.resolve(() => {
        levelListener = null;
      }).then((unlisten) => {
        // ⚠️ 真事件的回调收 **event 对象**（.payload）⇒ 替身也要包一层，
        //    不然 pushLevel 递的裸数会被组件读成 undefined。
        levelListener = (level: number) => handler({ payload: level });
        return unlisten;
      }),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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
      {...overrides}
    />,
  );

  return { onTranscribed, onError, onExit, onPickImage, onCapturePhoto, onToggleVideo };
}

/** 喂一拍能量（假时钟前进 100 ms）。 */
function pushLevel(level: number) {
  act(() => {
    clockNow += 100;
    levelListener?.(level);
  });
}

describe('LongConversationBar —— 长对话条（桌面端）', () => {
  it('❶ 点大钮 ⇒ 开始录（原生 mic_record_start）；再点 ⇒ 停录（mic_record_stop）⇒ 转写完**直接发出去**', async () => {
    const { onTranscribed } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('mic_record_start');
    });

    fireEvent.click(screen.getByLabelText('voice.stopRecording'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('mic_record_stop');
      expect(onTranscribed).toHaveBeenCalledWith('转写出来了');
    });
  });

  it('❷ **客户端 VAD 判「说完」⇒ ⇒ 自动结束这一段**（不用手动点停）', async () => {
    const { onTranscribed } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(levelListener).not.toBeNull();
    });

    // 说话 600 ms ⇒ ⇒ 之后静音 900 ms ⇒ ⇒ 端点到了。
    for (let i = 0; i < 6; i += 1) pushLevel(0.5);
    for (let i = 0; i < 9; i += 1) pushLevel(0);

    await waitFor(() => {
      expect(onTranscribed).toHaveBeenCalledWith('转写出来了');
    });
    // ⚠️ **自动**结束 ⇒ ⇒ 不许需要第二次点击。
    expect(mockInvoke).toHaveBeenCalledWith('mic_record_stop');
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
    vi.mocked(transcribeWavToText).mockResolvedValueOnce({ text: '', leg: 'brain', engineId: '' });
    const { onTranscribed, onError } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(levelListener).not.toBeNull();
    });
    fireEvent.click(screen.getByLabelText('voice.stopRecording'));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith('voice.noSpeechDetected');
    });
    expect(onTranscribed).not.toHaveBeenCalled();
  });

  it('ⓖ ASR 失败 ⇒ ⇒ **归因跟着走**（第二格：横幅据此决定给不给出口）', async () => {
    vi.mocked(transcribeWavToText).mockRejectedValueOnce(
      new AsrTranscribeError('noEngineRegistered', 503, 'NoRegisteredModel'),
    );
    const { onError } = renderBar();

    fireEvent.click(screen.getByLabelText('voice.startRecording'));
    await waitFor(() => {
      expect(levelListener).not.toBeNull();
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
