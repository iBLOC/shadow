import { describe, it, expect } from 'vitest';

import {
  NEURON_FALLBACK_CAPABILITY,
  neuronCategoryById,
  neuronCategoryLabel,
  neuronCategoryOf,
  neuronLocalTypeIds,
  neuronModelTypeById,
  neuronTypeOf,
  neuronUnavailableBadge,
  neuronUnavailableReasonFor,
} from '../neuronModelSurface';
// ⚠️ **面与解析住在 client 那一侧**（施工单 D1／D2）⇒ ⇒ 判据也从那儿取。
import { parseNeuronCategoriesFace } from '../encephalonClient';

/**
 * **类型/分类面**（neuron 的 `GET /v1/models/categories`）—— 夹具照着
 * neuron's 的真形状写（neuron 侧 `src/models/category.rs` 的
 * `categories_surface`）。
 *
 * ⚠️ **那三条「仅云端 API、没有开放权重」的条目在真面上是这么长的**：
 * `engine` ＝ `engine_impl` ＝ `"cloud"`、`capabilities` ＝
 * `["cloud"]`、`type` ＝ **null**（它们**没有**本地类型）⇒ ⇒ 客户端
 * 若再从 `capabilities` 派生档位 ⇒ ⇒ 就会长出一档「Cloud」。
 */
function faceJson(overrides: Record<string, unknown> = {}) {
  return {
    object: 'model_categories',
    contract: 'neuron.models.categories/1',
    types: [
      { id: 'llm', label: 'llm', kind: 'local', local: true, count: 12 },
      { id: 'asr', label: 'asr', kind: 'local', local: true, count: 3 },
      { id: 'ocr', label: 'ocr', kind: 'local', local: true, count: 1 },
    ],
    categories: [
      {
        id: 'local_downloadable',
        label: 'Local (downloadable)',
        kind: 'local',
        local: true,
        count: 12,
      },
      {
        id: 'local_runtime_only',
        label: 'Local (runtime only)',
        kind: 'local',
        local: true,
        count: 1,
      },
      {
        id: 'cloud_only',
        label: 'Cloud API only',
        kind: 'cloud',
        local: false,
        reason: 'Cloud API model only — no open weights',
        count: 3,
      },
    ],
    model_types: {
      'llm/qwen3-0.6b': 'llm',
      'asr/whisper-base': 'asr',
      'ocr/paddle': 'ocr',
    },
    model_categories: {
      'llm/qwen3-0.6b': {
        category: 'local_downloadable',
        type: 'llm',
        state: 'downloadable',
        reason: null,
      },
      'cloud/qwen3.8-max': {
        category: 'cloud_only',
        type: null,
        state: null,
        reason: 'Cloud API model only — no open weights',
      },
    },
    ...overrides,
  };
}

/** **替身翻译** —— 只回键名（测试要认的是「调了哪一格」，不是文案本身）。 */
const t = (key: string) => key;

describe('neuron 类型/分类面（客户端这一层）', () => {
  it('❶ 面解析：类型轴 ＋ 分类轴 ＋ 两张查找表都要在手', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    expect(face).not.toBeNull();
    expect(face?.contract).toBe('neuron.models.categories/1');
    expect(face?.types.map((x) => x.id)).toEqual(['llm', 'asr', 'ocr']);
    expect(face?.categories.map((x) => x.id)).toEqual([
      'local_downloadable',
      'local_runtime_only',
      'cloud_only',
    ]);
    expect(face?.model_types['llm/qwen3-0.6b']).toBe('llm');
    expect(face?.model_categories['cloud/qwen3.8-max']?.category).toBe(
      'cloud_only',
    );
  });

  it('❷ 本地档位＝类型面里 local 的那些，顺序＝neuron 给的顺序', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    expect(neuronLocalTypeIds(face)).toEqual(['llm', 'asr', 'ocr']);
  });

  it('❸ **「Cloud」那一档结构上进不来** —— cloud 那一族没有本地类型', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    // ⚠️ **负控** —— 支持面里那几行的 capabilities 写的是 engine_impl
    //    （`cloud`）⇒ ⇒ 那一族在类型面的 `model_types` 里**没有** ⇒ ⇒
    //    查表查不到 ⇒ ⇒ 空。
    expect(neuronTypeOf(face, 'cloud/qwen3.8-max')).toBe('');
    expect(neuronLocalTypeIds(face)).not.toContain('cloud');
  });

  it('❹ 同族的那一条（engine_impl=mistralrs）也一样进不来', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    expect(neuronTypeOf(face, 'mistralrs/Qwen/Qwen3.8-2.4T-A95B')).toBe('');
  });

  it('❺ **类型只来自 `model_types` 查找表** —— 条目自带的字面一概不算', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    // ⚠️ **面里的 `model_types` 有它 ⇒ 认**。
    expect(neuronTypeOf(face, 'llm/qwen3-0.6b')).toBe('llm');
    // ⚠️ **面里的 `model_types` 没有它 ⇒ 空**（不再按条目字面兜底 ——
    //    施工单 D7：类型**只**来自查找表）。
    expect(neuronTypeOf(face, 'llm/some-unknown')).toBe('');
    expect(neuronTypeOf(face, 'whatever/x')).toBe('');
  });

  it('❻ 云端那一族：分类＝cloud_only ＋ 带 neuron 的原话理由', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    const c = neuronCategoryOf(face, 'cloud/qwen3.8-max');
    expect(c?.category).toBe('cloud_only');
    expect(c?.reason).toContain('no open weights');
    // ⚠️ **理由用原话**，不许客户端自己编一句。
    expect(
      neuronUnavailableReasonFor(
        { id: 'cloud/qwen3.8-max', unsupported_reason: 'x' },
        face,
        t,
      ),
    ).toContain('no open weights');
  });

  it('❼ 不可用那一格的名字＝分类轴给的那一族（客户端不自己编）', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    expect(
      neuronUnavailableBadge(
        { id: 'cloud/qwen3.8-max', supported: false, downloadable: false },
        face,
        t,
      ),
    ).toBe('neuronCategory.cloudOnly');
    // ⚠️ **负控** —— 没有分类面 ⇒ ⇒ 退回旧的那一格（说真话）。
    expect(
      neuronUnavailableBadge(
        { id: 'llm/x', supported: false, downloadable: false },
        null,
        t,
      ),
    ).toBe('neuronCatalog.unsupported');
  });

  it('❽ **读不到面 ⇒ null**（不是空面）—— 「读不到」与「没有类型」是两件事', () => {
    expect(parseNeuronCategoriesFace(null)).toBeNull();
    expect(parseNeuronCategoriesFace({})).toBeNull();
    expect(
      parseNeuronCategoriesFace({ types: [], categories: [] }),
    ).toBeNull();
    // ⚠️ **正控** —— 探针不是恒零的假读数。
    expect(parseNeuronCategoriesFace(faceJson())).not.toBeNull();
  });

  it('❾ 未知分类 ⇒ 原词透出（neuron 将来加一档，客户端不会把它说成「其它」）', () => {
    expect(neuronCategoryLabel('brand_new_family', t)).toBe('brand_new_family');
    expect(neuronCategoryLabel('', t)).toBe('');
  });

  it('❿ 分类轴／类型轴按 id 查 —— `local` 是 true 还是 false 由 neuron 说', () => {
    const face = parseNeuronCategoriesFace(faceJson());
    // ⚠️ **云端那一族 `local === false`** ⇒ ⇒ 客户端据此把它**挡在**本地
    //    模型页的档位之外。
    expect(neuronCategoryById(face, 'cloud_only')?.local).toBe(false);
    expect(neuronCategoryById(face, 'local_downloadable')?.local).toBe(true);
    // ⚠️ **认不出的分类 ⇒ undefined**（不许客户端自己补一族）。
    expect(neuronCategoryById(face, 'brand_new_family')).toBeUndefined();
    expect(neuronModelTypeById(face, 'llm')?.id).toBe('llm');
    expect(neuronModelTypeById(face, 'cloud')).toBeUndefined();
  });

  it('⓫ 读不到类型面 ⇒ 退回**一档**（施工单 D6）—— 且那一档只是退路', () => {
    // ⚠️ **兜底那一档是客户端自己造的** ⇒ ⇒ 它**只**在「读不到」时用，
    //    绝不许拿它去**派生**档位或**过滤**条目。
    expect(NEURON_FALLBACK_CAPABILITY).toBe('llm');
    // ⚠️ **没有面 ⇒ 档位词表是空的**（页面自己决定退到那一档）。
    expect(neuronLocalTypeIds(null)).toEqual([]);
    expect(neuronTypeOf(null, 'llm/qwen3-0.6b')).toBe('');
  });
});
