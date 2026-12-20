/**
 * **候选 id 必须同源**（2026-12-20 真机读数驱动）。
 *
 * ⚠️ **这一格钉的是「候选从哪张面取」** —— 真机故障链逐环验证过：
 * 客户端把**目录面** id 原样当模型 id ⇒ 下发 `llm/Qwen/Qwen3-0.6B`
 * ⇒ 大脑转发 ⇒ neuron `server/dispatch.rs:489 resolve_llm_target`
 * → `:473 llm_bare_id`（只剥 `llm/`）得到 `Qwen/Qwen3-0.6B`
 * ⇒ 而注册表里是 `qwen3-0.6b` ⇒ ⇒ miss ⇒ 404。
 * ⇒ ⇒ **剥前缀解决不了**（大小写＋命名空间差异仍在）⇒ ⇒ 候选 id 必须取
 * **注册面**（`GET /api/encephalon/neuron/preview/models`）。
 */
import { describe, expect, it } from 'vitest';

import {
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  neuronRegisteredByCapability,
  unusableCapabilityDefaults,
  type CatalogProviderEntry,
  type EngineResolvedInfo,
} from '../capabilityDefaults';

/** 大脑供应商目录（真机逐字：内置目录那半给**裸 id**，云那半也是裸 id）。 */
const providers: CatalogProviderEntry[] = [
  {
    name: '本地 neuron（内置）',
    provider_type: 'neuron',
    models: [
      { id: 'Qwen/Qwen3-0.6B', capability: 'llm', available: true },
      { id: 'all-minilm-l6-v2', capability: 'embedding', available: true },
    ],
  },
  {
    name: 'Xiaomi MiMo',
    provider_type: 'openai_compatible',
    models: [{ id: 'mimo-v2.6-flash', capability: 'llm' }],
  },
];

/** neuron's 运行期注册表（真机逐字，2026-12-20）。 */
const registeredModels = [
  { capability: 'llm', model_id: 'qwen2.5-0.5b', engine: 'Candle' },
  { capability: 'llm', model_id: 'qwen3-0.6b', engine: 'Candle' },
  { capability: 'tts', model_id: 'voxcpm2', engine: 'Burn' },
];

describe('候选合成 —— **llm 档按注册面收窄**', () => {
  it('llm 档：目录 id 不许出现，注册面 id 与云 id 都在', () => {
    const catalog = capabilityCandidatesByCapability(providers);
    const neuronRegistered = neuronRegisteredByCapability(registeredModels);
    const out = capabilityOptionsByCapability(
      catalog,
      { engineResolved: [], registered: {} },
      { neuronRegistered },
    );
    const ids = out.llm?.map((o) => o.id) ?? [];
    // ⚠️ **目录面 id 不许再出现**（那枚 id 大脑解析不到 ⇒ 404）。
    expect(ids).not.toContain('Qwen/Qwen3-0.6B');
    // ⚠️ **注册面 id 在**（这才是大脑能解析到的那枚）。
    expect(ids).toContain('qwen3-0.6b');
    // ⚠️ **云 id 不许被剥**（剥了就是指向另一枚模型）。
    expect(ids).toContain('mimo-v2.6-flash');
  });

  it('⚠️ 读不到注册面 ⇒ 退化口径（不把下拉清空）', () => {
    const catalog = capabilityCandidatesByCapability(providers);
    const out = capabilityOptionsByCapability(catalog, {
      engineResolved: [],
      registered: {},
    });
    // 读不到 ≠ 没有 ⇒ ⇒ 退化到旧口径（目录 id 仍在）。
    expect(out.llm?.map((o) => o.id) ?? []).toContain('Qwen/Qwen3-0.6B');
  });
});

describe('embedding 档 —— **「盘上有」候选保持不变**（上一刀 bdef280b 的回归钉子）', () => {
  it('盘上那枚照旧进下拉（这一档没有注册面条目 ⇒ 走懒注册那条腿）', () => {
    const catalog = capabilityCandidatesByCapability(providers);
    const out = capabilityOptionsByCapability(
      catalog,
      { engineResolved: [], registered: { embedding: [] } },
      {
        localOnDisk: { embedding: ['all-minilm-l6-v2'] },
        // ⚠️ **注册面里有别的档** ⇒ ⇒ 这一档仍走规则②（懒注册）⇒ ⇒ 不许收窄。
        neuronRegistered: neuronRegisteredByCapability(registeredModels),
      },
    );
    expect(out.embedding?.map((o) => o.id) ?? []).toContain('all-minilm-l6-v2');
  });
});

describe('红条判据 —— **与候选同源**', () => {
  const info: EngineResolvedInfo = {
    engineResolved: ['llm'],
    registered: { llm: [] },
  };
  const catalog = capabilityCandidatesByCapability(providers);

  it('⚠️「盘上有但未注册」的本地 llm ⇒ 不许误报红', () => {
    const flagged = unusableCapabilityDefaults(
      { llm: 'qwen3-0.6b' },
      info,
      catalog,
      {
        localOnDisk: { llm: ['qwen3-0.6b'] },
        neuronRegistered: neuronRegisteredByCapability(registeredModels),
      },
    );
    expect(flagged).toEqual([]);
  });

  it('⚠️ 真的用不了的 ⇒ 照旧要报（放行不是「一律不报」）', () => {
    const flagged = unusableCapabilityDefaults(
      { llm: 'never-registered-model' },
      info,
      catalog,
      {
        localOnDisk: { llm: ['qwen3-0.6b'] },
        neuronRegistered: neuronRegisteredByCapability(registeredModels),
      },
    );
    expect(flagged.map((f) => f.modelId)).toEqual(['never-registered-model']);
  });

  it('⚠️ 对话档：目录 id（在盘上但**不在注册面**）⇒ **报红**（说真话）', () => {
    // ⚠️ 真机逐字：目录面是 `llm/Qwen/Qwen3-0.6B`，注册表里是 `qwen3-0.6b`
    // ⇒ ⇒ 点名前者＝404 `no engine registered for model 'llm/Qwen/Qwen3-0.6B'`
    // ⇒ ⇒ 这一格**不许**拿「盘上有」放行 ⇒ ⇒ 红条必须报它（并给一键修复出口）
    const flagged = unusableCapabilityDefaults(
      { llm: 'Qwen/Qwen3-0.6B' },
      info,
      catalog,
      {
        localOnDisk: { llm: ['Qwen/Qwen3-0.6B', 'qwen3-0.6b'] },
        neuronRegistered: neuronRegisteredByCapability(registeredModels),
      },
    );
    expect(flagged.map((f) => f.modelId)).toEqual(['Qwen/Qwen3-0.6B']);
  });

  it('⚠️ embedding 档：盘上那枚**照旧不报红**（懒注册成立 ⇒ 不许误报）', () => {
    const flagged = unusableCapabilityDefaults(
      { embedding: 'all-minilm-l6-v2' },
      { engineResolved: [], registered: { embedding: [] } },
      catalog,
      {
        localOnDisk: { embedding: ['all-minilm-l6-v2'] },
        neuronRegistered: neuronRegisteredByCapability(registeredModels),
      },
    );
    expect(flagged).toEqual([]);
  });
});
