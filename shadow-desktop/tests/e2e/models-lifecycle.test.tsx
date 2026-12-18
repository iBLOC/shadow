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
import { DefaultModelsPage } from '../../src/pages/DefaultModelsPage';

/**
 * **「默认模型」那条流**（2026-12-18 拆三页那一刀）—— 路由 `/models/defaults`。
 *
 * ⚠️ **「每种能力默认用哪个」是行为配置** ⇒ ⇒ 它与「装了什么」（本地模型）
 * 是两件不同的事 ⇒ ⇒ 拆成两页 ⇒ ⇒ 这一族渲染 `DefaultModelsPage`。
 */

/** **替身大脑** —— 脑面那几张表按 URL 分开回。 */
const mockFetch = vi.fn(async (url: string) => {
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
  if (url.includes('/model/defaults')) return json({ defaults: {}, tts_voice: null });
  if (url.includes('/api/encephalon/lobes/model-slots')) return json({ lobes: [] });
  if (url.includes('/api/encephalon/lobes/routing')) {
    return json({ default_model: null, lobe_models: {}, lobe_capability_models: {} });
  }
  if (url.includes('/models/providers')) return json([]);
  if (url.includes('/v1/models')) return json({ data: [] });
  return json({});
});

vi.stubGlobal('fetch', mockFetch);

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('Models Lifecycle E2E（默认模型）', () => {
  const renderWithRouter = () => {
    return render(
      <MemoryRouter initialEntries={['/models/defaults']}>
        <Routes>
          <Route path="/models/defaults" element={<DefaultModelsPage />} />
        </Routes>
      </MemoryRouter>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockClear();
  });

  it('❶ 页头是「默认模型」（新键）', async () => {
    renderWithRouter();

    expect(await screen.findByText('defaultModels.title')).toBeInTheDocument();
    expect(screen.getByText('defaultModels.subtitle')).toBeInTheDocument();
  });

  it('❷ 两张卡都在这一页（能力档默认 ＋ 叶区×档矩阵）', async () => {
    renderWithRouter();

    expect(await screen.findByText('capabilityDefaults.title')).toBeInTheDocument();
    expect(screen.getByText('lobeModelMatrix.title')).toBeInTheDocument();
  });

  it('❸ 两张卡读的是脑面（不是本地模型页那一套面）', async () => {
    renderWithRouter();

    await screen.findByText('defaultModels.title');
    const urls = mockFetch.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/api/encephalon/lobes/capability-catalog'))).toBe(
      true,
    );
    expect(urls.some((u) => u.includes('/model/defaults'))).toBe(true);
  });

  it('❹ 那一页不挂「本地模型」那一页的内容（两页是分开的）', async () => {
    renderWithRouter();

    await screen.findByText('defaultModels.title');
    expect(screen.queryByText('localModels.title')).toBeNull();
  });
});
