/**
 * **桌面端语音输入的两条腿与解析序** —— 脑腿优先，本机腿兜底。
 *
 * ## 这一族在钉什么（2026-12-28 桌面语音输入那一刀）
 *
 * ⚠️ **实测过的那一格**：大脑那条解析序的最后一条（按语种挑）**只看注册表、
 * 不扫盘** ⇒ ⇒ 「权重明明在盘上」也回
 * `NoRegisteredModel: register at least one ASR model` ⇒ ⇒ 桌面端语音输入
 * **从来没真正用过**的那一格就在这儿。
 *
 * ⇒ ⇒ 桌面端于是有了第二条腿：**本机腿**（进程内 sherpa-onnx）⇒ ⇒ 这一族
 * 钉的是**解析序**（谁先谁后、什么时候兜底）与**归因**（每一族说哪句话）。
 *
 * ⚠️ **不许拿本机腿盖掉一个真故障** —— 「配错了」「大脑真坏了」这两族
 * 必须照实报 ⇒ ⇒ 兜底只对两族开：大脑**够不着**、大脑**没装引擎**。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTranscribeAudio = vi.hoisted(() => vi.fn());
const mockInvoke = vi.hoisted(() => vi.fn());
const mockNotifyAvatar = vi.hoisted(() => vi.fn(async () => ({ played: false })));
const mockRecordAvatar = vi.hoisted(() => vi.fn());

/** **大脑回的错**的替身（带 status ＋ body —— 归因的证据）。 */
const { MockEncephalonError } = vi.hoisted(() => {
  class MockEncephalonError extends Error {
    status: number;
    body: string;
    constructor(status: number, body: string, message: string) {
      super(message);
      this.name = 'EncephalonError';
      this.status = status;
      this.body = body;
    }
  }
  return { MockEncephalonError };
});

vi.mock('../encephalonClient', () => ({
  EncephalonError: MockEncephalonError,
  encephalonClient: {
    transcribeAudio: (...args: unknown[]) => mockTranscribeAudio(...args),
  },
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock('../mirageAvatar', () => ({
  notifyAvatarUserEvent: (...args: unknown[]) => mockNotifyAvatar(...args),
}));

vi.mock('../avatarAction', () => ({
  recordAvatarAction: (...args: unknown[]) => mockRecordAvatar(...args),
}));

const BODY_NO_ENGINE = JSON.stringify({
  error: {
    code: 5003,
    message:
      'neuron ASR: NoRegisteredModel: register at least one ASR model (none of them can understand Chinese)',
  },
});
const BODY_MODEL_NOT_REGISTERED = JSON.stringify({
  error: { code: 4004, message: 'neuron ASR: ModelNotRegistered: probe-nonexistent' },
});
const BODY_ENGINE_FAILED = JSON.stringify({
  error: { code: 5002, message: 'neuron ASR: whisper decode failed' },
});

/** 本机腿的原生错误体（Tauri 把命令的错误体原样抛过来）。 */
function nativeError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

beforeEach(() => {
  mockTranscribeAudio.mockReset();
  mockInvoke.mockReset();
  mockNotifyAvatar.mockClear();
  mockRecordAvatar.mockClear();
});

describe('桌面端语音输入 —— 两条腿的解析序', () => {
  it('❶ 脑腿成 ⇒ ⇒ 走脑腿（用户配了就用用户的），引擎那栏空串（大脑没回）', async () => {
    mockTranscribeAudio.mockResolvedValueOnce({ text: '你好' });
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).resolves.toEqual({
      text: '你好',
      leg: 'brain',
      engineId: '',
    });
    // ⚠️ **本机腿不许被叫醒**（脑腿成了就不该再碰它）。
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('❷ 大脑说「没装引擎」⇒ ⇒ **落本机腿**（那一族正是实测过的那一格）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503'),
    );
    mockInvoke.mockResolvedValueOnce({
      text: '本机认出来的',
      engine: 'sherpa-sensevoice',
      segments: 1,
    });
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).resolves.toEqual({
      text: '本机认出来的',
      leg: 'local',
      engineId: 'sherpa-sensevoice',
    });
  });

  it('❸ 本机腿收到的是**原样的 WAV base64**（不许前端再编一遍）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503'),
    );
    mockInvoke.mockResolvedValueOnce({ text: 'x', engine: 'sherpa-sensevoice', segments: 1 });
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await transcribeWavToText('UklGRg==');
    expect(mockInvoke).toHaveBeenCalledWith('voice_transcribe_local', {
      wavBase64: 'UklGRg==',
    });
  });

  it('❹ 大脑说「那枚没注册」⇒ ⇒ **不许兜底**（用户配错了 ⇒ ⇒ 照实报）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_MODEL_NOT_REGISTERED, 'encephalon 503'),
    );
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).rejects.toMatchObject({
      name: 'AsrTranscribeError',
      kind: 'modelNotRegistered',
    });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('❺ 大脑真坏了 ⇒ ⇒ **不许兜底**（不许拿本机腿盖掉一个真故障）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_ENGINE_FAILED, 'encephalon 503'),
    );
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).rejects.toMatchObject({
      name: 'AsrTranscribeError',
      kind: 'failed',
    });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('❻ 大脑**够不着**（传输层失败）⇒ ⇒ 落本机腿', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(new Error('network down'));
    mockInvoke.mockResolvedValueOnce({
      text: '本机认出来的',
      engine: 'sherpa-sensevoice',
      segments: 1,
    });
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).resolves.toMatchObject({
      leg: 'local',
      text: '本机认出来的',
    });
  });

  it('❼ 本机腿说「这台机器还没装本地语音模型」⇒ ⇒ **配置缺口那一族**', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503'),
    );
    mockInvoke.mockRejectedValueOnce(
      nativeError('VOICE_MODEL_MISSING', 'local speech model is missing: no ASR weights'),
    );
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).rejects.toMatchObject({
      name: 'LocalAsrError',
      kind: 'localModelMissing',
      code: 'VOICE_MODEL_MISSING',
    });
  });

  it('❽ 本机腿其它失败 ⇒ ⇒ 真失败那一族（不给出口）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503'),
    );
    mockInvoke.mockRejectedValueOnce(
      nativeError('VOICE_WAV_INVALID', 'audio is not a 16 kHz mono 16-bit PCM WAV'),
    );
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).rejects.toMatchObject({
      name: 'LocalAsrError',
      kind: 'failed',
      code: 'VOICE_WAV_INVALID',
    });
  });

  it('❾ 认出字了 ⇒ ⇒ 「说话」事件照报（哪条腿都一样）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503'),
    );
    mockInvoke.mockResolvedValueOnce({
      text: '本机认出来的',
      engine: 'sherpa-sensevoice',
      segments: 1,
    });
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await transcribeWavToText('AAA=');
    expect(mockNotifyAvatar).toHaveBeenCalledWith('speech');
    expect(mockRecordAvatar).toHaveBeenCalled();
  });

  it('❿ 没听到说话（空串）⇒ ⇒ 不许报「说话」事件（空的不算说话）', async () => {
    mockTranscribeAudio.mockResolvedValueOnce({ text: '' });
    const { transcribeWavToText } = await import('../voiceTranscribe');

    await expect(transcribeWavToText('AAA=')).resolves.toMatchObject({ text: '' });
    expect(mockNotifyAvatar).not.toHaveBeenCalled();
  });
});

describe('兜底判据 —— 纯函数（解析序不许藏在别处）', () => {
  it('⓫ 大脑够不着 ⇒ ⇒ 兜底；没装引擎 ⇒ ⇒ 兜底', async () => {
    const { shouldFallBackToLocal } = await import('../voiceTranscribe');
    expect(shouldFallBackToLocal(new Error('network down'))).toBe(true);
    expect(
      shouldFallBackToLocal(
        new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503'),
      ),
    ).toBe(true);
  });

  it('⓬ 配错了 / 真坏了 ⇒ ⇒ **不兜底**（不许盖掉真故障）', async () => {
    const { shouldFallBackToLocal } = await import('../voiceTranscribe');
    expect(
      shouldFallBackToLocal(
        new MockEncephalonError(503, BODY_MODEL_NOT_REGISTERED, 'encephalon 503'),
      ),
    ).toBe(false);
    expect(
      shouldFallBackToLocal(
        new MockEncephalonError(503, BODY_ENGINE_FAILED, 'encephalon 503'),
      ),
    ).toBe(false);
  });
});
