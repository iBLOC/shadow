import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { LocalModelsPage } from '../../src/pages/LocalModelsPage';
import { useModelDownloadStore } from '../../src/stores/modelDownloadStore';

/**
 * **「本地模型」页**（2026-12-18 拆三页那一刀）—— 路由 `/models`。
 *
 * ⚠️ **这一页是「资产管理」** —— 「装了什么、能下什么、占多少盘」⇒ ⇒ 读的是
 * neuron's 的**可得面**（`GET /v1/models/available`）＋**支持面**
 * （`GET /v1/models/supported`）＋**目录面**（`GET /v1/models`）。
 *
 * ⚠️ **旧版那一页（`ModelsPage`）已经拆掉** —— 「本地模型」与「默认模型」
 * 是两件不同的事 ⇒ ⇒ 本文件只钉**本地模型**那一页；「默认模型」那一页在
 * `DefaultModelsPage.test.tsx`。
 */

/** **替身大脑** —— 按 URL 把 neuron's 那几张面分开回。 */
function mockBrain(faces: { available?: unknown[]; supported?: unknown[]; catalog?: unknown[] }) {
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
    if (url.includes('/v1/models/pull')) return json({ data: [] });
    if (url.includes('/v1/models')) return json({ data: faces.catalog ?? [] });
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAtModels(): void {
  render(
    <MemoryRouter initialEntries={['/models']}>
      <Routes>
        <Route path="/models" element={<LocalModelsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LocalModelsPage（/models）', () => {
  beforeEach(() => {
    // ⚠️ **store 是模块级单例** ⇒ ⇒ 每条用例前把四面清空、并把
    // 「已初始化」那个闸放回去（不放回去 ⇒ ⇒ 后一条用例的 `init()`
    // 直接返回 ⇒ ⇒ 读到前一条的数据）。
    useModelDownloadStore.setState({
      available: [],
      supported: [],
      catalog: [],
      jobs: {},
      loadError: null,
      isInitialized: false,
    });
    vi.stubGlobal('fetch', mockBrain({}));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('❶ 页头是「本地模型」（新键，不是旧的那个 models.title）', async () => {
    renderAtModels();

    const heading = await screen.findByText('localModels.title');
    expect(heading).toBeInTheDocument();
    expect(heading.tagName).toBe('H1');
    expect(screen.getByText('localModels.subtitle')).toBeInTheDocument();
  });

  it('❷ 可得面里那一条真的画出来了（清单来源＝neuron 的面）', async () => {
    vi.stubGlobal(
      'fetch',
      mockBrain({
        available: [
          {
            id: 'llm/qwen3-0.6b',
            model_id: 'qwen3-0.6b',
            engine: 'llm',
            capabilities: ['llm'],
            state: 'downloaded',
            on_disk: true,
          },
        ],
        supported: [
          {
            id: 'llm/qwen3-0.6b',
            model_id: 'qwen3-0.6b',
            engine: 'llm',
            capabilities: ['llm'],
            supported: true,
            downloadable: true,
          },
        ],
      }),
    );
    renderAtModels();

    expect(
      await screen.findByTestId('neuron-available-llm/qwen3-0.6b'),
    ).toBeInTheDocument();
  });

  it('❸ 进页即读 neuron 的那几张面（不是客户端自带的那张表）', async () => {
    const fetchMock = mockBrain({});
    vi.stubGlobal('fetch', fetchMock);
    renderAtModels();

    await screen.findByText('localModels.title');
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/v1/models/available'))).toBe(true);
    expect(urls.some((u) => u.includes('/v1/models/supported'))).toBe(true);
  });
});
