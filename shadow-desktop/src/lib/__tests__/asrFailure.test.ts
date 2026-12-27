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
  LocalAsrError,
  asrFailureText,
  asrShortcutRoutesFor,
  classifyAsrFailure,
  isAsrConfigGap,
  localAsrFailureText,
} from '../asrFailure';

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

describe('本机腿那一族（桌面端自己的一族）', () => {
  it('❼ 原生侧的稳定码 ⇒ ⇒ 归「这台机器还没装本地语音模型」', () => {
    const err = new LocalAsrError(
      'localModelMissing',
      'VOICE_MODEL_MISSING',
      'local speech model is missing: no ASR weights',
    );
    expect(err.kind).toBe('localModelMissing');
    expect(err.code).toBe('VOICE_MODEL_MISSING');
  });

  it('❽ 那一族走**词表**（界面那句要统一），且**原话不进界面**', () => {
    const err = new LocalAsrError(
      'localModelMissing',
      'VOICE_MODEL_MISSING',
      'local speech model is missing: no ASR weights under .../asr',
    );
    const t = (key: string) => `${key}`;
    const text = localAsrFailureText(err, t);
    expect(text).toBe('voice.asr.localModelMissing');
    expect(text).not.toContain('no ASR weights');
  });

  it('❾ 其余原生侧失败 ⇒ ⇒ 原话就是人话（照实透出）', () => {
    const err = new LocalAsrError(
      'failed',
      'VOICE_WAV_INVALID',
      'audio is not a 16 kHz mono 16-bit PCM WAV',
    );
    const t = (key: string) => `${key}`;
    expect(localAsrFailureText(err, t)).toContain('16 kHz');
  });

  it('❿ 出口按族分：本机腿缺权重 ⇒ ⇒ **只给「下载本地模型」**', () => {
    // ⚠️ 「添加云供应商」帮不上忙（那是**脑腿**的事）⇒ ⇒ 给了就是假出口。
    expect(asrShortcutRoutesFor('localModelMissing')).toEqual({
      cloudProvider: false,
      localModel: true,
      tierPick: false,
    });
    // ⚠️ 脑腿那两族：两个出口都真 ⇒ ⇒ 行为逐字不变。
    expect(asrShortcutRoutesFor('noEngineRegistered')).toEqual({
      cloudProvider: true,
      localModel: true,
      tierPick: true,
    });
    expect(asrShortcutRoutesFor('modelNotRegistered')).toEqual({
      cloudProvider: true,
      localModel: true,
      tierPick: true,
    });
    // ⚠️ 真失败 ⇒ ⇒ 一个出口都不给。
    expect(asrShortcutRoutesFor('failed')).toEqual({
      cloudProvider: false,
      localModel: false,
      tierPick: false,
    });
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
    // ⚠️ **本机腿缺权重也是配置缺口** —— 到本地模型页下载一枚**就通**
    // ⇒ ⇒ 那是**真出口**。
    expect(isAsrConfigGap('localModelMissing')).toBe(true);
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
