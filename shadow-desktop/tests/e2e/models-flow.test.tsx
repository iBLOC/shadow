import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ⚠️⚠️ **全局替换的还原**（2026-11-09 真机实测加的）
//   vitest 默认 unstubGlobals: false ⇒ ⇒ **本文件 stub 出去的东西不会自动还原**
//   ⇒ ⇒ 在**单 worker**下它会**泄漏给同一 worker 的后续文件**（探针实测 leaked=true）
//   ⇒ ⇒ 后面那个文件可能拿到**上一个文件的 mock** ⇒ ⇒ 失败长得像成功。
//   ⇒ ⇒ 装在 beforeEach（每个测试都有一份新的）＋ 还原在 afterEach（不外泄）。
beforeEach(() => {
  // 每个测试前重装（afterEach 清过 ⇒ ⇒ 这里补回来）
  vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => {
  // 还原 ⇒ ⇒ 不泄漏给同 worker 的后续文件
  vi.unstubAllGlobals();
});

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LocalModelsPage } from '../../src/pages/LocalModelsPage';
import { useModelDownloadStore } from '../../src/stores/modelDownloadStore';

/**
 * **「本地模型」那条流**（2026-12-18 拆三页那一刀）—— 路由 `/models`。
 *
 * ⚠️ **旧版这一族渲染的是 `ModelsPage`** —— 那张页已经拆成三页
 * ⇒ ⇒ 「本地模型」＝ `LocalModelsPage`（资产管理），「默认模型」＝
 * `DefaultModelsPage`（行为配置），「供应商」＝ `ProvidersPage`。
 */

/** **替身大脑** —— 按 URL 把 neuron's 那几张面分开回。 */
const mockFetch = vi.fn(async (url: string) => {
  const json = (data: unknown) =>
    ({
      ok: true,
      status: 200,
      json: async () => data,
    }) as unknown as Response;
  if (url.includes('/v1/models/available')) {
    return json({
      data: [
        {
          id: 'llm/qwen3-0.6b',
          model_id: 'qwen3-0.6b',
          engine: 'llm',
          capabilities: ['llm'],
          state: 'downloaded',
          on_disk: true,
        },
      ],
    });
  }
  if (url.includes('/v1/models/supported')) {
    return json({
      data: [
        {
          id: 'llm/qwen3-0.6b',
          model_id: 'qwen3-0.6b',
          engine: 'llm',
          capabilities: ['llm'],
          supported: true,
          downloadable: true,
        },
      ],
    });
  }
  if (url.includes('/v1/models/pull')) return json({ data: [] });
  if (url.includes('/v1/models')) return json({ data: [] });
  if (url.includes('/models/providers')) return json([]);
  return json({});
});

vi.stubGlobal('fetch', mockFetch);

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('Models Flow E2E（本地模型）', () => {
  const renderWithRouter = (component: React.ReactElement) => {
    return render(
      <MemoryRouter initialEntries={['/models']}>
        <Routes>
          <Route path="/models" element={component} />
        </Routes>
      </MemoryRouter>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockClear();
    // ⚠️ **store 是模块级单例** ⇒ ⇒ 每条用例前把四面清空、并把
    // 「已初始化」那个闸放回去（不放回去 ⇒ ⇒ 后一条用例读到前一条的数据）。
    useModelDownloadStore.setState({
      available: [],
      supported: [],
      catalog: [],
      jobs: {},
      loadError: null,
      isInitialized: false,
    });
  });

  it('❶ 页头是「本地模型」（新键）', async () => {
    renderWithRouter(<LocalModelsPage />);

    expect(await screen.findByText('localModels.title')).toBeInTheDocument();
    expect(screen.getByText('localModels.subtitle')).toBeInTheDocument();
  });

  it('❷ 可得面里那一条真的画出来了（清单来自 neuron 的面）', async () => {
    renderWithRouter(<LocalModelsPage />);

    expect(
      await screen.findByTestId('neuron-available-llm/qwen3-0.6b'),
    ).toBeInTheDocument();
  });

  it('❸ 进页即读 neuron 的可得面（客户端没有第二份清单）', async () => {
    renderWithRouter(<LocalModelsPage />);

    await screen.findByText('localModels.title');
    const urls = mockFetch.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/v1/models/available'))).toBe(true);
  });

  it('❹ 那一页不挂「默认模型」那一页的内容（两页是分开的）', async () => {
    renderWithRouter(<LocalModelsPage />);

    await screen.findByText('localModels.title');
    expect(screen.queryByText('defaultModels.title')).toBeNull();
    expect(screen.queryByText('providers.title')).toBeNull();
  });
});
