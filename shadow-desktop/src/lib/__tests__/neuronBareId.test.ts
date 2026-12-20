/**
 * **neuron 的 id 归一 —— 只有一份实现**（2026-12-20 真机读数驱动）。
 *
 * ⚠️ **这一格钉的是「规则」，不是某一次实现** —— 客户端原本有**三份**「剥
 * 引擎前缀」的实现（`pullIdFor` / `encephalonClient.neuronModelId` /
 * `neuronAsrRegister` 里手写的那份）⇒ ⇒ 判据各不相同 ⇒ ⇒ 一处修了一处忘
 * ⇒ ⇒ 下发链的 id 形状会漂。
 *
 * ⚠️ **真机逐字（2026-12-20）**：
 * · neuron's **目录面** id 形如 `llm/Qwen/Qwen3-0.6B`（引擎段 ＋ 命名空间）；
 * · neuron's **运行期注册表**里是 `qwen3-0.6b`（**全小写、无命名空间**）；
 * ⇒ ⇒ **剥前缀解决不了这一枚** ⇒ ⇒ 候选 id 必须取**注册面**。
 */
import { describe, expect, it } from 'vitest';

import {
  NEURON_ENGINE_SEGMENTS,
  neuronBareId,
  pullIdFor,
} from '../neuronModelId';
import { neuronModelId } from '../encephalonClient';

describe('neuronBareId —— **只有第一段是引擎段才剥**', () => {
  it('引擎段词表就是那 9 个（真机逐字：目录面 id 的第一段）', () => {
    expect([...NEURON_ENGINE_SEGMENTS].sort()).toEqual([
      'asr',
      'embedding',
      'imagegen',
      'llm',
      'ocr',
      'rerank',
      'tts',
      'vad',
      'vision',
    ]);
  });

  it('九个引擎段各剥一段', () => {
    for (const seg of NEURON_ENGINE_SEGMENTS) {
      expect(neuronBareId(`${seg}/some-model`)).toBe('some-model');
    }
  });

  it('三段式：剥引擎段、**留命名空间**', () => {
    expect(neuronBareId('llm/Qwen/Qwen3-0.6B')).toBe('Qwen/Qwen3-0.6B');
    expect(neuronBareId('embedding/all-minilm-l6-v2')).toBe('all-minilm-l6-v2');
  });

  it('⚠️ 命名空间那一段**不许剥**（组织前缀 id 原样）', () => {
    expect(neuronBareId('Qwen/Qwen3-0.6B')).toBe('Qwen/Qwen3-0.6B');
    expect(neuronBareId('microsoft/Mage-VL')).toBe('microsoft/Mage-VL');
  });

  it('⚠️ 云 id 原样（无斜杠 ⇒ 不许猜）', () => {
    expect(neuronBareId('mimo-v2.6-flash')).toBe('mimo-v2.6-flash');
  });

  it('空串 / 纯空白 ⇒ 原样（空 id 不许变成别的形状）', () => {
    expect(neuronBareId('')).toBe('');
    expect(neuronBareId('   ')).toBe('');
  });
});

describe('三份实现收口成**一份**', () => {
  it('pullIdFor 与 neuronBareId 逐字同源', () => {
    const ids = [
      'llm/Qwen/Qwen3-0.6B',
      'asr/whisper-base',
      'vision/detr-resnet50',
      'Qwen/Qwen3-0.6B',
      'microsoft/Mage-VL',
      'mimo-v2.6-flash',
      'qwen3-0.6b',
      '',
    ];
    for (const id of ids) {
      expect(pullIdFor({ id, engine: 'llm' })).toBe(neuronBareId(id));
    }
  });

  it('⚠️ 客户端那一份（neuronModelId）也委托同一份（原来是无条件剥第一段）', () => {
    expect(neuronModelId('Qwen/Qwen3-0.6B')).toBe('Qwen/Qwen3-0.6B');
    expect(neuronModelId('asr/whisper-base')).toBe('whisper-base');
    expect(neuronModelId('embedding/wemm-embedding-2b')).toBe(
      'wemm-embedding-2b',
    );
    expect(neuronModelId('mimo-v2.6-flash')).toBe('mimo-v2.6-flash');
  });
});
