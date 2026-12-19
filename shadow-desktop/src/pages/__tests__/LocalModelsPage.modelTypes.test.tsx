import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';

import { LocalModelsPage } from '../LocalModelsPage';
import { useModelDownloadStore } from '../../stores/modelDownloadStore';

/**
 * **本地模型页的档位＝neuron 的类型面**（2026-12-19「两端模型页改走
 * neuron 类型面」那一刀 ＋ 按施工单 D6–D9 对齐）。
 * ============================================================================
 *
 * ## 这一族钉的是什么
 *
 * ❶ **档位只从类型面来** —— 客户端**不许**再从 `capabilities`／`engine`
 *    两个字面自己派生 ⇒ ⇒ 支持面里 `engine_impl="cloud"` 的那几行
 *    （「仅云端 API、没有开放权重」）**不许**长成一档「Cloud」。
 * ❷ **云端那一族不进本地档** —— 但**要露出来、带 neuron's 的原话理由**
 *    （用户有权知道「为什么这一族在这儿」）⇒ ⇒ 分类轴上 `local === false`
 *    的族**各自一节**（施工单 D8）。
 * ❸ **读不到类型面 ⇒ 退回一档 + 一句提示**（施工单 D6）—— 条目照常列
 *    出来 ⇒ ⇒ 不许把整页画成「没有模型」。
 */

type Json = Record<string, unknown>;

/** **可得面**的一条。 */
function availableEntry(overrides: Json = {}): Json {
  return {
    id: 'llm/qwen3-0.6b',
    model_id: 'qwen3-0.6b',
    engine: 'llm',
    engine_impl: 'candle',
    capabilities: ['llm'],
    state: 'downloaded',
    on_disk: true,
    size_bytes: 1024,
    download: { reference: 'Qwen/Qwen3-0.6B' },
    ...overrides,
  };
}

/** **支持面**的一条（那三行「明确不支持」的形状）。 */
function cloudSupportedEntry(overrides: Json = {}): Json {
  return {
    id: 'cloud/qwen3.8-max',
    model_id: 'qwen3.8-max',
    engine: 'cloud',
    engine_impl: 'cloud',
    capabilities: ['cloud'],
    supported: false,
    downloadable: false,
    unsupported_reason:
      'Cloud API model only — no open weights, and neuron ships no Qwen Cloud adapter.',
    ...overrides,
  };
}

/**
 * **类型/分类面**（neuron 的 `GET /v1/models/categories`）—— 形状照着
 * neuron 侧 `src/models/category.rs` 写。
 */
function categoriesFace(): Json {
  return {
    object: 'model_categories',
    contract: 'neuron.models.categories/1',
    types: [
      { id: 'llm', label: 'llm', kind: 'local', local: true, count: 1 },
      { id: 'asr', label: 'asr', kind: 'local', local: true, count: 1 },
    ],
    categories: [
      {
        id: 'local_downloadable',
        label: 'Local (downloadable)',
        kind: 'local',
        local: true,
      },
      {
        id: 'cloud_only',
        label: 'Cloud API only',
        kind: 'cloud',
        local: false,
        reason:
          'Cloud API model only — no open weights, and neuron ships no Qwen Cloud adapter.',
      },
    ],
    model_types: { 'llm/qwen3-0.6b': 'llm' },
    model_categories: {
      'llm/qwen3-0.6b': {
        category: 'local_downloadable',
        type: 'llm',
        state: 'downloaded',
        reason: null,
      },
      'cloud/qwen3.8-max': {
        category: 'cloud_only',
        type: null,
        state: null,
        reason:
          'Cloud API model only — no open weights, and neuron ships no Qwen Cloud adapter.',
      },
    },
  };
}

/**
 * **替身大脑** —— 按 URL 把 neuron's 那几张面分开回。
 *
 * ⚠️ **类型面必须排在兜底那条之前** —— 否则 `/v1/models/categories` 会被
 * `/v1/models` 那一条吃掉 ⇒ ⇒ 目录面永远读到类型面的数据。
 */
function mockBrain(faces: {
  available?: Json[];
  supported?: Json[];
  catalog?: Json[];
  categories?: Json | null;
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (data: unknown) =>
      ({
        ok: true,
        status: 200,
        json: async () => data,
      }) as unknown as Response;
    if (url.includes('/v1/models/categories')) {
      if (faces.categories === null) throw new Error('404 Not Found');
      return json(faces.categories ?? categoriesFace());
    }
    if (url.includes('/v1/models/available')) return json({ data: faces.available ?? [] });
    if (url.includes('/v1/models/supported')) return json({ data: faces.supported ?? [] });
    if (url.includes('/v1/models/pull')) return json({ data: [] });
    if (url.includes('/v1/models')) return json({ data: faces.catalog ?? [] });
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('LocalModelsPage（档位来自 neuron 的类型面）', () => {
  beforeEach(() => {
    // ⚠️ **store 是模块级单例** ⇒ ⇒ 每条用例前把面清空、并且把
    //    「已初始化」那个闸放回去。
    useModelDownloadStore.setState({
      available: [],
      supported: [],
      catalog: [],
      categories: null,
      categoriesError: null,
      jobs: {},
      loadError: null,
      isInitialized: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('❶ 档位＝类型面里的那些（本地类型）—— **没有「Cloud」那一档**', async () => {
    mockBrain({
      available: [availableEntry()],
      supported: [cloudSupportedEntry()],
      catalog: [],
    });
    render(<LocalModelsPage />);

    // ⚠️ **类型面真的被读了**（这一条钉的是「读面」而不是「写死一档」）。
    await screen.findByTestId('neuron-available-llm/qwen3-0.6b');
    expect(screen.getByRole('button', { name: 'llm' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'asr' })).toBeInTheDocument();
    // ⚠️ **负控** —— 「Cloud」不是模型类型 ⇒ ⇒ 不许有那一档。
    expect(screen.queryByRole('button', { name: 'cloud' })).toBeNull();
  });

  it('❷ 云端那一族：**不进本地档**，但**要露出来 ＋ 带 neuron 的原话理由**', async () => {
    mockBrain({
      available: [availableEntry()],
      supported: [cloudSupportedEntry()],
      catalog: [],
    });
    render(<LocalModelsPage />);

    // ⚠️ **露出来**（用户看得见「这一族在这儿」）。
    await screen.findByText('qwen3.8-max');
    // ⚠️ **理由用原话**（不许客户端自己编一句）。
    expect(
      screen.getByText(/no open weights, and neuron ships no Qwen Cloud adapter/),
    ).toBeInTheDocument();
    // ⚠️ **分类轴给的那一族的名字**（客户端不自己编）—— 族标题 ＋ 徽章
    //    **各一处** ⇒ ⇒ 两处。
    expect(screen.getAllByText('neuronCategory.cloudOnly').length).toBe(2);
  });

  it('❸ 分类轴上 `local === false` 的族**各自一节**（施工单 D8）', async () => {
    mockBrain({
      available: [availableEntry()],
      supported: [cloudSupportedEntry()],
      catalog: [],
    });
    render(<LocalModelsPage />);

    // ⚠️ **那一族有自己的标题**（＝ 分类轴给的那一族）⇒ ⇒ 不是平铺在
    //    「此刻下不了 / 用不了的模型」那一节里。
    await screen.findByText('qwen3.8-max');
    expect(screen.getAllByText('neuronCategory.cloudOnly').length).toBe(2);
    // ⚠️ **那一族不进本地档位**（tab 里只有类型轴的那些）。
    expect(screen.queryByRole('button', { name: 'cloud' })).toBeNull();
    expect(screen.getByRole('button', { name: 'llm' })).toBeInTheDocument();
  });

  it('❹ 分类面**没给分类**的那一条 ⇒ 留在旧的那一节（不许静悄悄消失）', async () => {
    mockBrain({
      available: [availableEntry()],
      supported: [
        cloudSupportedEntry({
          id: 'mystery/one',
          model_id: 'mystery-one',
          engine: 'mystery',
        }),
      ],
      catalog: [],
    });
    render(<LocalModelsPage />);

    await screen.findByText('mystery-one');
    // ⚠️ **没有分类 ⇒ 退回旧的那一格**（说真话，不装模作样）。
    expect(screen.getByText('neuronCatalog.unsupported')).toBeInTheDocument();
  });

  it('❺ 负控：类型面读不到 ⇒ ⇒ **退回一档 llm** ＋ 条目照常 ＋ 一句提示', async () => {
    mockBrain({
      available: [availableEntry()],
      supported: [],
      catalog: [],
      categories: null,
    });
    render(<LocalModelsPage />);

    // ⚠️ **条目照样列出来**（读不到类型面不许把下载面也拖垮）。
    await screen.findByTestId('neuron-available-llm/qwen3-0.6b');
    // ⚠️ **退回一档**（施工单 D6）—— 旧大脑上档位栏整个空着 ⇒ ⇒ 用户
    //    会以为「这台大脑一个模型都没有」⇒ ⇒ 失败长得像「什么都没有」。
    expect(screen.getByRole('button', { name: 'llm' })).toBeInTheDocument();
    // ⚠️ **说真话** —— 有一句提示告诉用户「类型面读不到」。
    expect(
      screen.getByText('neuronCatalog.typeFaceUnavailable'),
    ).toBeInTheDocument();
  });
});
