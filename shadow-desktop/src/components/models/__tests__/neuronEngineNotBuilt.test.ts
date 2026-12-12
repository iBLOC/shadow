/**
 * 「目录面说这一族引擎没编」⇒ ⇒ 自动注册**先拒绝、说原因**（桌面端那一半）。
 *
 * ⚠️ 真机读数（Fold 5，2026-12-08）：注册面对**没编进来的那一族引擎**
 * **必定 500**（「Invalid ASR engine: unknown AsrImpl: sherpa」）⇒ ⇒ 去撞它
 * 就是**故意制造一个注定失败的请求** ⇒ ⇒ 不许撞 ⇒ ⇒ 先看目录面。
 *
 * ⚠️ **判不了（supported 缺席）⇒ ⇒ 照旧去注册**（「不判」≠「判成不行」）。
 *
 * ⚠️ 与移动端 `ensureLocalModelRegistered`（先拒绝、说原因）**同一条纪律**。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { registerAsrEngineIfNeeded } from '../NeuronCatalogCard';
import type { NeuronCatalogEntry } from '../../../lib/telencephalonClient';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** 目录面说「这一族引擎没编进这一版产物」的那一条（形状照真机回包）。 */
const notBuilt: NeuronCatalogEntry = {
  id: 'asr/whisper-base',
  engine: 'asr',
  engine_impl: 'sherpa',
  available: true,
  size_bytes: 1234,
  file_count: 4,
  supported: false,
  unsupported_reason:
    "This build does not include the 'sherpa' engine for the asr tier (engines built into this build: candle).",
  capabilities: ['asr'],
};

describe('自动注册 —— 目录面说「不能服务」⇒ ⇒ 先拒绝，不去撞注定 500 的注册', () => {
  it('❶ 不发注册请求，且把大脑的原话带出去', async () => {
    const { telencephalonClient } = await import('../../../lib/telencephalonClient');
    const spy = vi
      .spyOn(telencephalonClient.neuron, 'registerModel')
      .mockImplementation(async () => undefined);

    const r = await registerAsrEngineIfNeeded(notBuilt);

    expect(spy).not.toHaveBeenCalled();
    expect(r.registered).toBe(false);
    // ⚠️ **端脑的原话要带出去**（不许换成客户端自己编的一句）。
    expect(r.error ?? '').toContain('sherpa');
  });

  it('❷ 负控：supported 缺席（老大脑没这一列）⇒ ⇒ 照旧去注册', async () => {
    const { telencephalonClient } = await import('../../../lib/telencephalonClient');
    const spy = vi
      .spyOn(telencephalonClient.neuron, 'registerModel')
      .mockImplementation(async () => undefined);

    const legacy: NeuronCatalogEntry = {
      id: 'asr/whisper-base',
      engine: 'asr',
      engine_impl: 'candle',
      available: true,
      size_bytes: 1234,
      file_count: 4,
      capabilities: ['asr'],
    };

    const r = await registerAsrEngineIfNeeded(legacy);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(r.registered).toBe(true);
  });
});
