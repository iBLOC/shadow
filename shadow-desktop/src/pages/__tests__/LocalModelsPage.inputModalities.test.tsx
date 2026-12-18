import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';

import { LocalModelsPage } from '../LocalModelsPage';
import { useModelDownloadStore } from '../../stores/modelDownloadStore';

/**
 * ⚠️ **输入模态 ＋ 来源**（2026-12-18 拆三页那一刀之后改判据）
 * ============================================================================
 *
 * ## 这一族钉的是什么
 *
 * 「这条模型吃什么」那一列 **只有目录面有** —— 可得面／支持面只给模态本身，
 * 不给「谁说的」那一列 ⇒ ⇒ 界面那一格 **必须从目录面
 * （`GET /v1/models`）取**，再按 `id` 与可得面（`GET /v1/models/available`）
 * 那一行对上 ⇒ ⇒ 两张面共用**同一个 id 口径**（`engine/裸名`）。
 *
 * ⚠️ **旧判据钉的是「客户端自己那张表」** —— 那一刀之后客户端 **没有** 静态表
 * 了 ⇒ ⇒ 判据从「客户端抄的那份」换成「neuron 的两面合并」。
 *
 * ## 负控
 *
 * 目录面里模态为空 ⇒ ⇒ **不画徽章**（不许拿空数组画一个空徽章 ⇒ ⇒ 那是在骗人）。
 */

type Json = Record<string, unknown>;

/** **可得面**（`GET /v1/models/available`）的一条。 */
function availableEntry(overrides: Json = {}): Json {
  return {
    id: 'llm/qwen3-0.6b',
    model_id: 'qwen3-0.6b',
    engine: 'llm',
    engine_impl: 'candle',
    capabilities: ['llm'],
    // ⚠️ **state 必填** —— 页面按它分「已下载／未下载」（不给 ⇒ 判成未下载）。
    state: 'downloaded',
    on_disk: true,
    size_bytes: 1024,
    download: {
      reference: 'Qwen/Qwen3-0.6B',
      target_path: '/models/llm/qwen3-0.6b',
    },
    ...overrides,
  };
}

/** **目录面**（`GET /v1/models`）的一条 —— 模态与来源 **只有它有**。 */
function catalogEntry(overrides: Json = {}): Json {
  return {
    id: 'llm/qwen3-0.6b',
    engine: 'llm',
    available: true,
    size_bytes: 1024,
    file_count: 2,
    capabilities: ['llm'],
    input_modalities: ['text', 'image'],
    input_modalities_source: 'upstream',
    ...overrides,
  };
}

/** **支持面**（`GET /v1/models/supported`）的一条。 */
function supportedEntry(overrides: Json = {}): Json {
  return {
    id: 'llm/qwen3-0.6b',
    model_id: 'qwen3-0.6b',
    engine: 'llm',
    capabilities: ['llm'],
    supported: true,
    downloadable: true,
    ...overrides,
  };
}

/**
 * **替身大脑** —— 按 URL 把 neuron's 那几张面分开回。
 *
 * ⚠️ **目录面（`/v1/models`）必须**排在**可得面／支持面／任务表之后** ——
 * 否则 `/v1/models/available` 会被 `/v1/models` 那一条吃掉 ⇒ ⇒ 目录面
 * 永远读到可得面的数据 ⇒ ⇒ 徽章那一格就成了假绿。
 */
function mockBrain(faces: {
  available?: Json[];
  supported?: Json[];
  catalog?: Json[];
  jobs?: Json[];
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (data: unknown) =>
      ({
        ok: true,
        status: 200,
        json: async () => data,
      }) as unknown as Response;
    if (url.includes('/v1/models/available')) return json({ data: faces.available ?? [] });
    if (url.includes('/v1/models/supported')) return json({ data: faces.supported ?? [] });
    if (url.includes('/v1/models/pull')) return json({ data: faces.jobs ?? [] });
    if (url.includes('/v1/models')) return json({ data: faces.catalog ?? [] });
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** 这一遍真打过的那些 URL。 */
function calledUrls(fetchMock: ReturnType<typeof mockBrain>): string[] {
  return fetchMock.mock.calls.map((c) => String(c[0]));
}

describe('LocalModelsPage（输入模态 ＋ 来源来自**目录面**）', () => {
  beforeEach(() => {
    // ⚠️ **store 是模块级单例** ⇒ ⇒ 上一条用例留下的面会漏给这一条
    // ⇒ ⇒ 每条用例前把四面清空、并且把「已初始化」那个闸放回去
    // （不放回去 ⇒ ⇒ 第二条用例的 `init()` 直接返回 ⇒ ⇒ 读到上一条的数据）。
    useModelDownloadStore.setState({
      available: [],
      supported: [],
      catalog: [],
      jobs: {},
      loadError: null,
      isInitialized: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('❶ 目录面给了模态 ⇒ ⇒ 徽章亮出来（字面 ＋ 悬停里说清「谁说的」）', async () => {
    const fetchMock = mockBrain({
      available: [availableEntry()],
      supported: [supportedEntry()],
      // ⚠️ **可得面那一条故意不给 input_modalities** ⇒ ⇒ 徽章只可能
      // 来自**目录面** ⇒ ⇒ 这条断言钉的是「真的读了目录面」。
      catalog: [catalogEntry()],
    });
    render(<LocalModelsPage />);

    const badge = await screen.findByText('text / image');
    expect(badge).toBeInTheDocument();
    expect(badge.closest('[title]')?.getAttribute('title')).toContain(
      'models.inputModalitiesSourceUpstream',
    );

    // ⚠️ **替身承重** —— 目录面真的被读了（`/v1/models` 末尾没有别的段）。
    const urls = calledUrls(fetchMock);
    expect(urls.some((u) => u.endsWith('/v1/models'))).toBe(true);
    expect(urls.some((u) => u.includes('/v1/models/available'))).toBe(true);
  });

  it('❷ 还没下载的那条也亮出模态（两面对齐的是同一个 id）', async () => {
    mockBrain({
      available: [
        availableEntry({
          id: 'llm/mage-vl',
          model_id: 'mage-vl',
          state: 'downloadable',
          on_disk: false,
        }),
      ],
      supported: [
        supportedEntry({ id: 'llm/mage-vl', model_id: 'mage-vl' }),
      ],
      catalog: [
        catalogEntry({
          id: 'llm/mage-vl',
          input_modalities: ['image', 'text'],
        }),
      ],
    });
    render(<LocalModelsPage />);

    const badge = await screen.findByText('image / text');
    expect(badge).toBeInTheDocument();
    // ⚠️ **那一行确实在页面上**（徽章不是飘在虚空里）。
    expect(screen.getByTestId('neuron-available-llm/mage-vl')).toBeInTheDocument();
  });

  it('❸ 负控：目录面里模态为空 ⇒ ⇒ **不画徽章**（不骗人）', async () => {
    mockBrain({
      available: [availableEntry({ id: 'llm/totally-unknown', model_id: 'totally-unknown' })],
      supported: [
        supportedEntry({ id: 'llm/totally-unknown', model_id: 'totally-unknown' }),
      ],
      catalog: [
        catalogEntry({
          id: 'llm/totally-unknown',
          input_modalities: [],
          input_modalities_source: null,
        }),
      ],
    });
    render(<LocalModelsPage />);

    // ⚠️ **那一行在**（数据读到了）⇒ ⇒ 「没画徽章」不是因为「什么都没渲染」。
    expect(
      await screen.findByTestId('neuron-available-llm/totally-unknown'),
    ).toBeInTheDocument();
    expect(screen.queryByText('text / image')).toBeNull();
    expect(screen.queryByText('image / text')).toBeNull();
  });
});
