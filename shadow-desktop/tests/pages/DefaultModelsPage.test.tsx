import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { DefaultModelsPage } from '../../src/pages/DefaultModelsPage';

/**
 * **「默认模型」页**（2026-12-18 拆三页那一刀）—— 路由 `/models/defaults`。
 *
 * ⚠️ **这一页是「行为配置」** —— 「每种能力默认用哪个、绑给哪个叶区」
 * ⇒ ⇒ 与「本地模型」那一页读**不是同一张面**（这一页读脑面）。
 *
 * ⚠️ **两张卡都会打脑面** ⇒ ⇒ 这里必须替掉 fetch ⇒ ⇒ 否则用例会挂在
 * 真网络请求上（那不是「测页面」，是「测网络」）。
 */

/** **替身大脑** —— 脑面那几张表按 URL 分开回。 */
function mockBrain() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (data: unknown) =>
      ({
        ok: true,
        status: 200,
        json: async () => data,
      }) as unknown as Response;
    if (url.includes('/api/encephalon/lobes/capability-catalog')) {
      return json({
        capabilities: [],
        voices: {},
        engine_resolved: [],
        registered: {},
        served: [],
      });
    }
    if (url.includes('/model/defaults')) {
      return json({ defaults: {}, tts_voice: null });
    }
    if (url.includes('/api/encephalon/lobes/model-slots')) {
      return json({ lobes: [] });
    }
    if (url.includes('/api/encephalon/lobes/routing')) {
      return json({ default_model: null, lobe_models: {}, lobe_capability_models: {} });
    }
    if (url.includes('/models/providers')) return json([]);
    if (url.includes('/v1/models')) return json({ data: [] });
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('DefaultModelsPage（/models/defaults）', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockBrain());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('❶ 页头是「默认模型」（新键，不是旧的那个 models.title）', async () => {
    render(
      <MemoryRouter initialEntries={['/models/defaults']}>
        <Routes>
          <Route path="/models/defaults" element={<DefaultModelsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const heading = await screen.findByText('defaultModels.title');
    expect(heading).toBeInTheDocument();
    expect(heading.tagName).toBe('H1');
    expect(screen.getByText('defaultModels.subtitle')).toBeInTheDocument();
  });

  it('❷ 两张卡都在这一页（能力档默认 ＋ 叶区×档矩阵）', async () => {
    render(
      <MemoryRouter initialEntries={['/models/defaults']}>
        <Routes>
          <Route path="/models/defaults" element={<DefaultModelsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('capabilityDefaults.title')).toBeInTheDocument();
    expect(screen.getByText('lobeModelMatrix.title')).toBeInTheDocument();
  });

  it('❸ 两张卡读的是**脑面**（不是本地模型页那一套面）', async () => {
    const fetchMock = mockBrain();
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/models/defaults']}>
        <Routes>
          <Route path="/models/defaults" element={<DefaultModelsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('defaultModels.title');
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/api/encephalon/lobes/capability-catalog'))).toBe(
      true,
    );
    expect(urls.some((u) => u.includes('/model/defaults'))).toBe(true);
  });
});
