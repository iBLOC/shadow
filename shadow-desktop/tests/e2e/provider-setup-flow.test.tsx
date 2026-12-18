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
import { LegacyProvidersPage } from '../../src/pages/LegacyProvidersPage';

/**
 * **「供应商接入」那条流**（2026-12-18 拆三页那一刀）—— 路由 `/providers`。
 *
 * ⚠️ **旧版这一族渲染的是 `ModelsPage` 的云供应商那一支** —— 那一支已经
 * 归位到 `components/business/LegacyCloudProvidersPanel.tsx` ⇒ ⇒ 挂在
 * `/providers` 这条路由的 **web 那一腿**上（`pages/LegacyProvidersPage.tsx`）
 * ⇒ ⇒ 这一族渲染 **`LegacyProvidersPage`**（分派在 `App.tsx` 的路由层）。
 */

/** **替身大脑** —— 供应商那张表按 URL 分开回。 */
const mockFetch = vi.fn(async (url: string) => {
  const json = (data: unknown) =>
    ({
      ok: true,
      status: 200,
      json: async () => data,
    }) as unknown as Response;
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

describe('Provider Setup Flow E2E（供应商接入）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockClear();
  });

  const renderWithRouter = (component: React.ReactElement) => {
    return render(
      <MemoryRouter initialEntries={['/providers']}>
        <Routes>
          <Route path="/providers" element={component} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('❶ 页头是「供应商接入」那一页', async () => {
    renderWithRouter(<LegacyProvidersPage />);

    expect(await screen.findByText('providers.title')).toBeInTheDocument();
    expect(screen.getByText('providers.subtitle')).toBeInTheDocument();
  });

  it('❷ 云供应商那张表在（零供应商时是空状态，不是空白）', async () => {
    renderWithRouter(<LegacyProvidersPage />);

    expect(await screen.findByText('models.noProviders')).toBeInTheDocument();
    expect(screen.getByText('models.addProvider')).toBeInTheDocument();
  });

  it('❸ 进页即读供应商那张面（清单来自大脑，不是客户端自带）', async () => {
    renderWithRouter(<LegacyProvidersPage />);

    await screen.findByText('providers.title');
    const urls = mockFetch.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/models/providers'))).toBe(true);
  });

  it('❹ 那一页不挂「本地模型」那一页的内容（三页是分开的）', async () => {
    renderWithRouter(<LegacyProvidersPage />);

    await screen.findByText('providers.title');
    expect(screen.queryByText('localModels.title')).toBeNull();
    expect(screen.queryByText('defaultModels.title')).toBeNull();
  });
});
