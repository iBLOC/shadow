/**
 * **「这台大脑的 asr 档现在指向谁」** —— 判据的形状。
 *
 * ⚠️ **这一族钉的是「出口该指向哪一页」** —— 不是文案好不好看。
 *
 * ## 背景（真机读数，2026-11-25）
 *
 * ⚠️ 端脑的 voice 面**有云腿**（`api/voice.rs` 的
 * `effective_voice_model` ⇒ `provider_for_model` ⇒ 代理云端）⇒ ⇒
 * **云 ASR 是真的**（mock OpenAI 兼容上游实测：转写回
 * `MOCK_CLOUD_ASR_OK`）。
 *
 * ⚠️ 但云腿要**先解析出一个 id**（显式 model → 叶区覆盖 → **全局 asr 档**）
 * ⇒ ⇒ **asr 档没指 ⇒ 云腿根本不会被触发** ⇒ ⇒ 用户加完供应商，**还是**
 * `NoRegisteredModel` ⇒ ⇒ 「加供应商」与「指档」是**两步** ⇒ ⇒ 只给
 * 第一步的出口 ⇒ ⇒ **半出口**（跳过去帮不上忙）。
 *
 * ⚠️ 与移动端 `test/unit/asr_readiness_test.dart` **逐字同源**。
 */
import { describe, expect, it } from 'vitest';

import {
  asrReadiness,
  asrTierStateOf,
} from '../asrReadiness';

describe('asr 档判据 —— 这台大脑的语音识别现在能不能真的转写', () => {
  it('❶ asr 档**没指** ⇒ ⇒ unset（云腿不会被触发）', () => {
    expect(asrTierStateOf('', ['mock-asr-1'])).toBe('unset');
    expect(asrTierStateOf(null, ['mock-asr-1'])).toBe('unset');
    expect(asrTierStateOf('   ', ['mock-asr-1'])).toBe('unset');
  });

  it('❷ asr 档指着一枚**云**模型 ⇒ ⇒ cloud（云腿会命中它）', () => {
    expect(asrTierStateOf('mock-asr-1', ['mock-asr-1', 'mock-llm-1'])).toBe(
      'cloud',
    );
  });

  it('❸ asr 档指着一枚**本地** id ⇒ ⇒ local（内置目录那一套不算云）', () => {
    // ⚠️ `whisper-base` 是内置 neuron 目录的本地 id —— 端脑的
    // `provider_for_model` 只在**云供应商**里找 ⇒ ⇒ 它永远命中不了云腿。
    expect(asrTierStateOf('whisper-base', ['mock-asr-1'])).toBe('local');
    expect(asrTierStateOf('whisper-base', [])).toBe('local');
  });

  it('❹ 判据的输出：cloudExitCompletes **只**在 cloud 那一档为真', () => {
    expect(asrReadiness('mock-asr-1', ['mock-asr-1']).cloudExitCompletes).toBe(
      true,
    );
    expect(asrReadiness('whisper-base', ['mock-asr-1']).cloudExitCompletes).toBe(
      false,
    );
    expect(asrReadiness('', ['mock-asr-1']).cloudExitCompletes).toBe(false);
  });

  it('❺ **云腿已接上（档指到了一枚云模型）⇒ ⇒ `cloudExitCompletes` 为 true**', () => {
    expect(
      asrReadiness('mock-asr-1', ['mock-asr-1']).cloudExitCompletes,
    ).toBe(true);
  });

  it('❻ **云腿没接上 ⇒ ⇒ `cloudExitCompletes` 为 false**（还差「指档」那一格）', () => {
    // ⚠️ 这一条钉的是**「还差哪一格」那一族**：档没指 ⇒ ⇒ 提示句与第三枚
    // 「指档」钮要出现 ⇒ ⇒ 缺哪一格得说清楚。
    //
    // ⚠️ 而「云出口指向哪一页」**不再由判据决定** —— 真机读数（2026-11-25，
    // MIX4，界面级）推翻了那条前提 ⇒ ⇒ 详见 `asrReadiness.ts` 的墓碑。
    expect(asrReadiness('', ['mock-asr-1']).cloudExitCompletes).toBe(false);
    expect(
      asrReadiness('whisper-base', ['mock-asr-1']).cloudExitCompletes,
    ).toBe(false);
  });
  it('❻ **云腿没接上 ⇒ ⇒ `cloudExitCompletes` 为 false**（还差「指档」那一格）', () => {
    // ⚠️ 这一条钉的是**「还差哪一格」那一族**：档没指 ⇒ ⇒ 提示句与第三枚
    // 「指档」钮要出现 ⇒ ⇒ 缺哪一格得说清楚。
    //
    // ⚠️ 而「云出口指向哪一页」**不再由判据决定** —— 真机读数（2026-11-25，
    // MIX4，界面级）推翻了那条前提 ⇒ ⇒ 详见 `asrReadiness.ts` 的墓碑。
    expect(asrReadiness('', ['mock-asr-1']).cloudExitCompletes).toBe(false);
    expect(
      asrReadiness('whisper-base', ['mock-asr-1']).cloudExitCompletes,
    ).toBe(false);
  });

  it('❼ 云候选表**空** ⇒ ⇒ 指着的 id 只能是本地（判不出云就当本地）', () => {
    expect(asrTierStateOf('whatever', [])).toBe('local');
  });

  it('❽ 大小写与空白**不参与**判定（id 两端是逐字的）', () => {
    // ⚠️ 云候选表里 id 逐字匹配 ⇒ ⇒ `' Mock-ASR-1 '` 与 `'mock-asr-1'`
    // **不是**同一枚 ⇒ ⇒ 判成 local ⇒ ⇒ 宁可保守（给能力档页）也不
    // 假装云腿接上了。
    expect(asrTierStateOf('mock-asr-1', [' Mock-ASR-1 '])).toBe('local');
  });
});