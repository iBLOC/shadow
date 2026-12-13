/**
 * engineTierProbe —— 「引擎自报生效档」这一格的判据。
 *
 * ## 为什么要有这个文件
 *
 * ⚠️ `/health` 返回 healthy 时**权重还没加载**（2026-12-13 实测：
 * 工作集 15 MB、loader 日志 0 行；模型要到第一条 `/v1/embeddings` 才装
 * 进去，工作集升到 2127 MB）⇒ ⇒ 「面通」≠「模型可服务」
 * ⇒ ⇒ 拿 `/health` 当就绪判据 ＝ 失败长得像成功。
 *
 * ⇒ ⇒ 「模型已就绪／可以服务」这一格**只**认引擎自报的生效档
 * （`/v1/accel/status` 的 `engine_effective` 栏）。
 *
 * ⚠️ 与移动端 `test/unit/engine_tier_probe_test.dart` **逐字同源**
 * ⇒ ⇒ 两端不许各说各话。
 */
import { describe, it, expect } from 'vitest';

import {
  describeEngineTier,
  engineTierFromAccelStatus,
  probeEngineTier,
  unknownEngineTier,
} from '../engineTierProbe';

/** 一份「引擎自报了 llm 那一槽」的响应（合成夹具，不是真读数）。 */
function accelStatusWith(llmCell?: Record<string, unknown>) {
  return {
    requested: { llm: 'auto' },
    engine_effective: llmCell ? { llm: llmCell } : {},
    probe: { ok: true },
  };
}

describe('engineTierFromAccelStatus —— 三态不许塌成两态', () => {
  it('❶ 面答了且报了那一槽 ⇒ effective（字段逐字读出）', () => {
    const tier = engineTierFromAccelStatus(
      accelStatusWith({
        engine: 'llamacpp',
        provider: 'local',
        device: 'cpu',
        device_class: 'npu',
        note: '回落链',
      }),
    );
    expect(tier.state).toBe('effective');
    expect(tier.slot).toBe('llm');
    expect(tier.engine).toBe('llamacpp');
    expect(tier.provider).toBe('local');
    expect(tier.device).toBe('cpu');
    expect(tier.deviceClass).toBe('npu');
    expect(tier.note).toBe('回落链');
  });

  it('❷ 面答了但**那一槽没报** ⇒ notReported（**不是** unknown）', () => {
    const tier = engineTierFromAccelStatus(accelStatusWith());
    expect(tier.state).toBe('notReported');
    expect(tier.state).not.toBe('unknown');
    expect(tier.engine).toBeUndefined();
  });

  it('❸ `engine_effective` 那一栏**不在** ⇒ notReported（不是 unknown）', () => {
    const tier = engineTierFromAccelStatus({ requested: {}, probe: {} });
    expect(tier.state).toBe('notReported');
    expect(tier.state).not.toBe('unknown');
  });

  it('❹ 形状根本不对（不是对象）⇒ unknown（**判不了**，不许猜）', () => {
    expect(engineTierFromAccelStatus(null).state).toBe('unknown');
    expect(engineTierFromAccelStatus('nope').state).toBe('unknown');
  });

  it('❺ 按槽：问 asr 就读 asr 那一格（**不**读 llm 的）', () => {
    const payload = {
      engine_effective: {
        llm: { engine: 'llamacpp' },
        asr: { engine: 'whisper', provider: 'local' },
      },
    };
    const asr = engineTierFromAccelStatus(payload, { slot: 'asr' });
    expect(asr.state).toBe('effective');
    expect(asr.slot).toBe('asr');
    expect(asr.engine).toBe('whisper');
    // ⚠️ **按槽** ⇒ asr 生效**不代表** llm 生效 ⇒ 两格互不代替。
    const llm = engineTierFromAccelStatus(payload, { slot: 'llm' });
    expect(llm.engine).toBe('llamacpp');
  });
});

describe('probeEngineTier —— 抓不到就「问不到」，不许谎报就绪', () => {
  it('❻ 抓取抛 ⇒ unknown + 记下真因，**且不抛**', async () => {
    const tier = await probeEngineTier(async () => {
      throw new Error('404 Not Found');
    });
    expect(tier.state).toBe('unknown');
    expect(tier.reason).toContain('404');
    // ⚠️ **unknown ≠ 不可用** —— 读数里不许出现「不可用/已就绪/可以服务」。
    const text = describeEngineTier(tier);
    expect(text).toContain('问不到');
    expect(text).not.toContain('不可用');
    expect(text).not.toContain('已就绪');
  });

  it('❼ 面答了 ⇒ effective（这一格才叫「可以服务」）', async () => {
    const tier = await probeEngineTier(async () =>
      accelStatusWith({ engine: 'llamacpp', provider: 'local' }),
    );
    expect(tier.state).toBe('effective');
    expect(describeEngineTier(tier)).toContain('llamacpp');
  });

  it('❽ 三态各自有话说（不许全折成同一句）', () => {
    expect(describeEngineTier(unknownEngineTier('llm', '404'))).toContain('问不到');
    expect(
      describeEngineTier(
        engineTierFromAccelStatus(accelStatusWith()),
      ),
    ).toContain('还没报');
  });
});
