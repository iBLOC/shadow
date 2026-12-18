/**
 * **语音输入失败的归因** —— 「没配」与「坏了」不许混成一句。
 *
 * ## 这一族在钉什么
 *
 * ⚠️ 大脑对「这台大脑一个 ASR 引擎都没注册」回的是 **503** ＋
 * `NoRegisteredModel: register at least one ASR model`
 * ⇒ ⇒ 旧版桌面端把**原始 JSON 整段**甩给用户
 * ⇒ ⇒ 一个**配置缺口**长成了**服务故障**
 * ⇒ ⇒ 用户会去查网络／端口／钥匙 ⇒ ⇒ 真因在「这台大脑还没装语音识别引擎」。
 *
 * ⚠️ **判据靠字形，不靠状态码** —— 大脑对「没装引擎」回 503、
 * 对「配了但那枚还没注册」也回 503、对「显式 id 不认识」回 400
 * ⇒ ⇒ 状态码**分不开**这三族 ⇒ ⇒ 必须按体里的形状判。
 *
 * ⚠️ 与移动端 `lib/asr_engine.dart` 的 `classifyAsrFailure`
 * **逐字同源**（同一套字形、同一套三类）⇒ ⇒ 两端不许各说各话。
 */
import { describe, expect, it, vi } from 'vitest';

import zhCN from '../../i18n/zh-CN.json';
import enUS from '../../i18n/en-US.json';
import {
  ASR_CAPABILITY_TIER_ROUTE,
  ASR_FAILURE_I18N_KEY,
  ASR_SHORTCUT_ROUTE,
  AsrTranscribeError,
  asrFailureText,
  classifyAsrFailure,
  isAsrConfigGap,
} from '../asrFailure';

const mockTranscribeAudio = vi.hoisted(() => vi.fn());

/** **大脑回的错**的替身（带 status ＋ body —— 判因的证据）。 */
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

// ⚠️ 音频转换那一段（webm → wav16k）**与归因无关** ⇒ ⇒ 这里替掉，
// 免得判据去考 WAV 头。
vi.mock('../audio', () => ({
  webmToWav16k: async () => new Uint8Array([1, 2, 3]),
  bytesToBase64: () => 'AQID',
}));

/** 大脑的三种真实回包（照抄大脑 src/api/voice.rs）。 */
const BODY_NO_ENGINE = JSON.stringify({
  error: {
    code: 5002,
    message: 'neuron ASR: NoRegisteredModel: register at least one ASR model',
  },
});
const BODY_LOBE_OVERRIDE_UNKNOWN = JSON.stringify({
  error: {
    code: 5003,
    message:
      "neuron ASR (lobe 'temporal' override -> probe-asr-candle): " +
      'ModelNotRegistered: probe-asr-candle',
  },
});
const BODY_EXPLICIT_UNKNOWN = JSON.stringify({
  error: {
    code: 4004,
    message: 'neuron ASR: ModelNotRegistered: probe-nonexistent-xyz',
  },
});
const BODY_ENGINE_FAILED = JSON.stringify({
  error: { code: 5002, message: 'neuron ASR: whisper decode failed' },
});

describe('语音输入失败的归因', () => {
  it('❶ 503 + NoRegisteredModel ⇒ 归「这台大脑没装引擎」那一族', () => {
    const f = classifyAsrFailure(503, BODY_NO_ENGINE);
    expect(f.kind).toBe('noEngineRegistered');
    expect(f.detail).toContain('NoRegisteredModel');
  });

  it('❷ 503 + ModelNotRegistered（颞叶那一格指向一枚没注册的）⇒ 归「那枚还没注册」', () => {
    const f = classifyAsrFailure(503, BODY_LOBE_OVERRIDE_UNKNOWN);
    expect(f.kind).toBe('modelNotRegistered');
    // ⚠️ **原话不许被重包掉**（哪一枚、哪一档 ⇒ ⇒ 是证据）。
    expect(f.detail).toContain('probe-asr-candle');
    expect(f.detail).toContain("lobe 'temporal' override");
  });

  it('❸ 400 + ModelNotRegistered ⇒ **同一族**（状态码分不开 ⇒ ⇒ 靠字形）', () => {
    expect(classifyAsrFailure(400, BODY_EXPLICIT_UNKNOWN).kind).toBe(
      'modelNotRegistered',
    );
  });

  it('❹ 503 + 引擎自己的话 ⇒ 归「真失败」那一族（不许被说成没配）', () => {
    const f = classifyAsrFailure(503, BODY_ENGINE_FAILED);
    expect(f.kind).toBe('failed');
    expect(f.detail).toContain('whisper decode failed');
  });

  it('❺ 负控：空体 ⇒ 真失败那一族（不许凭空造一个原因）', () => {
    expect(classifyAsrFailure(503, '').kind).toBe('failed');
  });

  it('❻ 原话压成一行 ＋ 超长截断', () => {
    const f = classifyAsrFailure(503, 'a\nb\n' + 'x'.repeat(400));
    expect(f.detail).not.toContain('\n');
    expect(f.detail.length).toBeLessThanOrEqual(161);
  });
});

describe('转写那条腿（lib/voiceTranscribe.ts）', () => {
  it('❼ 大脑回「没装引擎」⇒ 抛的是**归因过的错**（不是原始 JSON）', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(503, BODY_NO_ENGINE, 'encephalon 503: ...'),
    );
    const { transcribeBlobToText } = await import('../voiceTranscribe');

    await expect(
      transcribeBlobToText(new Blob(['x'])),
    ).rejects.toMatchObject({
      name: 'AsrTranscribeError',
      kind: 'noEngineRegistered',
      status: 503,
    });
  });

  it('❽ 大脑回「那枚没注册」⇒ 归因**逐字对上**', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(
      new MockEncephalonError(
        503,
        BODY_LOBE_OVERRIDE_UNKNOWN,
        'encephalon 503: ...',
      ),
    );
    const { transcribeBlobToText } = await import('../voiceTranscribe');

    await expect(
      transcribeBlobToText(new Blob(['x'])),
    ).rejects.toMatchObject({ kind: 'modelNotRegistered' });
  });

  it('❾ 成功那条路 ⇒ 原样返回文本（不许被归因层改写）', async () => {
    mockTranscribeAudio.mockResolvedValueOnce({ text: '你好' });
    const { transcribeBlobToText } = await import('../voiceTranscribe');

    await expect(transcribeBlobToText(new Blob(['x']))).resolves.toBe('你好');
  });

  it('❿ 非大脑的错（原样冒出去）⇒ 不许被套上归因', async () => {
    mockTranscribeAudio.mockRejectedValueOnce(new Error('network down'));
    const { transcribeBlobToText } = await import('../voiceTranscribe');

    await expect(transcribeBlobToText(new Blob(['x']))).rejects.toThrow(
      'network down',
    );
  });
});

describe('归因 ⇒ 界面那句话', () => {
  it('⓫ asrFailureText 用词表键 ＋ 状态码拼出那一句（**原话不进界面**）', () => {
    const err = new AsrTranscribeError('noEngineRegistered', 503, 'BODY');
    const t = (key: string, opts?: Record<string, unknown>) =>
      `${key}|${opts?.status}`;

    const text = asrFailureText(err, t);
    expect(text).toBe('voice.asr.noEngineRegistered|503');
    // ⚠️ **大脑原话不许进界面**（用户逐字：「这个提示太丑了」）⇒ ⇒
    // ⇒ 证据只进控制台。
    expect(text).not.toContain('BODY');
  });

  it('⓬ 三把键的**词表值**不许带 {{detail}}（界面不许糊 JSON）', () => {
    const zh = zhCN.voice as unknown as Record<string, Record<string, string>>;
    const en = enUS.voice as unknown as Record<string, Record<string, string>>;
    for (const key of Object.values(ASR_FAILURE_I18N_KEY)) {
      const parts = key.split('.');
      const leaf = parts[parts.length - 1];
      const group = parts[parts.length - 2];
      expect(zh[group][leaf]).not.toContain('{{detail}}');
      expect(en[group][leaf]).not.toContain('{{detail}}');
      expect(zh[group][leaf].length).toBeGreaterThan(0);
    }
  });

  it('⓬ 三把键**两份词表都得有**（动态键 ⇒ ⇒ i18n 闸认不到 ⇒ ⇒ 这里钉）', () => {
    const zh = zhCN.voice as unknown as Record<string, unknown>;
    const en = enUS.voice as unknown as Record<string, unknown>;
    for (const key of Object.values(ASR_FAILURE_I18N_KEY)) {
      // ⚠️ 键是**三段**（voice.asr.xxx）⇒ ⇒ 末段是叶子、倒数第二段是组。
      const parts = key.split('.');
      const leaf = parts[parts.length - 1];
      const group = parts[parts.length - 2];
      expect((zh[group] as Record<string, unknown>)[leaf]).toBeTruthy();
      expect((en[group] as Record<string, unknown>)[leaf]).toBeTruthy();
    }
  });
});

describe('出口契约 —— 只有「配置缺口」族才有出口', () => {
  it('⓭ 两族配置缺口给出口；真失败族**不给**（不许假出口）', () => {
    expect(isAsrConfigGap('noEngineRegistered')).toBe(true);
    expect(isAsrConfigGap('modelNotRegistered')).toBe(true);
    // ⚠️ **真失败** ⇒ ⇒ 跳过去也帮不上忙 ⇒ ⇒ 给了就是骗用户。
    expect(isAsrConfigGap('failed')).toBe(false);
    expect(isAsrConfigGap(null)).toBe(false);
    expect(isAsrConfigGap(undefined)).toBe(false);
  });

  it('⓮ 两个出口落在**桌面端自己**的路由上（不是照抄移动端）', () => {
    expect(ASR_SHORTCUT_ROUTE.cloudProvider).toBe('/providers');
    // ⚠️ **2026-12-18 拆三页** —— 「本地模型」那一页的路由从
    // `/models/download` 归位到 `/models`（旧入口 `/models/download` 现在
    // 只是重定向）⇒ ⇒ 出口不许再指向那个旧地址（跳过去只会被重定向绕一圈）。
    expect(ASR_SHORTCUT_ROUTE.localModel).toBe('/models');
  });

  it('⓮b 「指档」那一枚钮落在**默认模型**页（拆三页后不是本地模型页）', () => {
    // ⚠️ 「每种能力默认用哪个」是**行为配置** ⇒ ⇒ 住在 `/models/defaults`
    // ⇒ ⇒ 不许再指向 `/models`（那是「装了什么」那一页）。
    expect(ASR_CAPABILITY_TIER_ROUTE).toBe('/models/defaults');
  });

  it('⓯ 两个出口的标签**两份词表都得有**（动态键 ⇒ ⇒ i18n 闸认不到）', () => {
    const zh = zhCN.voice as unknown as Record<string, Record<string, string>>;
    const en = enUS.voice as unknown as Record<string, Record<string, string>>;
    for (const leaf of ['addCloudProvider', 'downloadLocalModel']) {
      expect(zh.asr[leaf]).toBeTruthy();
      expect(en.asr[leaf]).toBeTruthy();
    }
  });
});
