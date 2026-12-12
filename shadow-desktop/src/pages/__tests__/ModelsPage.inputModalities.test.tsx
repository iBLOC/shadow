import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ModelsPage } from '../ModelsPage';

/**
 * ⚠️ **输入模态**（2026-11-24）—— 客户端**真的读** `/v1/models` 那一列。
 *
 * ⚠️ 此前两端类型里**都没有这一列** ⇒ ⇒ 客户端拿到引擎原词（`text_input`）
 * 却按 canonical 词（`text`）判 ⇒ ⇒ 界面这一格**空着** ⇒ ⇒ 这一条钉的是
 * 「服务端给的词 → 界面上那一枚徽章」**整条链**（不是只钉一个组件）。
 *
 * ⚠️ **负控**：引擎没说（空数组）⇒ ⇒ **不画徽章**（不许拿空数组画一个空
 * 徽章 ⇒ ⇒ 那是在骗人）。
 */
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

// ⚠️ **两张邻居卡隔离掉** —— 它们要的是**供应商目录／叶区槽位**那两张面，
// 与本判据（本地模型那一面读模态）无关 ⇒ ⇒ 让它们别在测试里抢取数。
vi.mock('../../components/business/CapabilityDefaultsCard', () => ({
  CapabilityDefaultsCard: () => null,
}));
vi.mock('../../components/business/LobeModelMatrixCard', () => ({
  LobeModelMatrixCard: () => null,
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { invoke } = (await import('@tauri-apps/api/core')) as any;

function model(overrides: Record<string, unknown>) {
  return {
    id: 'llm/qwen3-0.6b',
    object: 'model',
    created: 0,
    owned_by: 'neuron',
    engine: 'llm',
    engine_impl: 'candle',
    capabilities: ['llm'],
    available: true,
    sources: [{ id: 'modelscope', reference: 'Qwen/Qwen3-0.6B' }],
    source: 'modelscope',
    ...overrides,
  };
}

function mockBrain(models: unknown[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/v1/models/pull')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [] }),
      } as unknown as Response;
    }
    if (url.includes('/v1/models')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: models }),
      } as unknown as Response;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({}),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  invoke.mockResolvedValue(null);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  invoke.mockReset();
});

describe('ModelsPage（本地模型那一面读 /v1/models 的输入模态）', () => {
  it('✅ 装好的那条把模态 ＋ 来源亮出来（引擎自报）', async () => {
    const fetchMock = mockBrain([
      model({ input_modalities: ['text', 'image'], input_modalities_source: 'upstream' }),
    ]);
    render(<ModelsPage />);

    const badge = await screen.findByText('text / image');
    expect(badge).toBeInTheDocument();
    expect(badge.closest('[title]')?.getAttribute('title')).toContain('models.inputModalitiesSourceUpstream');
    // ⚠️ 替身承重：真的去要了 `/v1/models` 那一面（不是「装上就算数」）。
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes('/v1/models')),
      ).toBe(true);
  });

  it('✅ 还没下载的那条（可下载列表）也亮出模态', async () => {
    mockBrain([
      model({
        id: 'llm/mage-vl',
        available: false,
        input_modalities: ['image', 'text'],
        input_modalities_source: 'upstream',
      }),
    ]);
    render(<ModelsPage />);

    const badge = await screen.findByText('image / text');
    expect(badge).toBeInTheDocument();
  });

  it('✅ 引擎没说 ⇒ 不画模态徽章（不骗人）', async () => {
    mockBrain([
      model({ id: 'llm/totally-unknown', input_modalities: [], input_modalities_source: null }),
    ]);
    render(<ModelsPage />);

    await waitFor(() =>
      expect(screen.getByText('llm/totally-unknown')).toBeInTheDocument(),
    );
    expect(screen.queryByText('text / image')).toBeNull();
  });

  // ⚠️⚠️ **两条轴，页面这一层也要承重**（2026-12-12 第四刀补的页面级判据）——
  // 组件级判据钉的是「组件拿到两列会画两枚」⇒ ⇒ 但**页面**把两列**传下去**
  // 这一跳此前只有 `tsc` 兜着 ⇒ ⇒ 这一格补成判据 ⇒ ⇒ 「部署真相 text ＋
  // 官方卡四模态」在**页面上**真的画出**两枚**徽章。
  it('✅ 官方卡那一轴与部署真相不同 ⇒ ⇒ 页面画出两枚徽章（第二枚带官方文档出处）', async () => {
    mockBrain([
      model({
        id: 'embedding/embeddinggemma-2',
        engine: 'embedding',
        input_modalities: ['text'],
        input_modalities_source: 'upstream',
        documented_input_modalities: ['text', 'image', 'audio', 'video'],
        documented_input_modalities_doc:
          'https://huggingface.co/google/embeddinggemma-2',
      }),
    ]);
    render(<ModelsPage />);

    const deployment = await screen.findByText('text');
    expect(deployment).toBeInTheDocument();
    const documented = await screen.findByText('text / image / audio / video');
    expect(documented).toBeInTheDocument();
    // ⚠️ **出处要说得出来** ⇒ ⇒ 第二枚徽章的悬停标题里逐字带着官方文档地址。
    expect(documented.closest('[title]')?.getAttribute('title')).toContain(
      'https://huggingface.co/google/embeddinggemma-2',
    );
  });

  it('✅ 官方卡那一轴与部署真相**一样** ⇒ ⇒ 只画一枚（不重复画）', async () => {
    mockBrain([
      model({
        id: 'embedding/all-minilm-l6-v2',
        engine: 'embedding',
        input_modalities: ['text'],
        input_modalities_source: 'upstream',
        documented_input_modalities: ['text'],
        documented_input_modalities_doc: 'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2',
      }),
    ]);
    render(<ModelsPage />);

    await screen.findByText('embedding/all-minilm-l6-v2');
    expect(screen.getAllByText('text')).toHaveLength(1);
  });

  it('✅ 官方文档里没登记 ⇒ ⇒ 不画第二枚（不知道 ≠ 只能吃文本）', async () => {
    mockBrain([
      model({
        id: 'embedding/never-documented',
        engine: 'embedding',
        input_modalities: ['text'],
        input_modalities_source: 'upstream',
        documented_input_modalities: [],
        documented_input_modalities_doc: null,
      }),
    ]);
    render(<ModelsPage />);

    await screen.findByText('embedding/never-documented');
    expect(screen.getAllByText('text')).toHaveLength(1);
  });
});