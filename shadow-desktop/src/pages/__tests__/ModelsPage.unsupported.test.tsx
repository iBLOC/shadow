import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ModelsPage } from '../ModelsPage';

/**
 * **「本机跑不动」那一格在模型页上也要说出来** —— 2026-12-08「WeVisOne 注册失败」
 * 那一刀的桌面端第三张脸。
 *
 * ⚠️ **这一张卡与「模型下载页」那张目录卡是同一枚模型的两个入口** ⇒ ⇒ 两边
 * 必须说同一句 ⇒ ⇒ 不许一个说「本机不支持」、另一个装作没事（那是「两个入口
 * 各读各的」那一族缺陷 ⇒ ⇒ 两边说法会不一样 ⇒ ⇒ 用户以为桌面上没这问题）。
 *
 * ⚠️ **理由必须是**大脑的原话**（不许客户端自己编一句）** —— 编的那句会把
 * 「没编进来」说成「内存不够」⇒ ⇒ 把一个事实说成另一个事实。
 *
 * ⚠️ **负控**：`supported` 缺席（老端脑没这一列）⇒ ⇒ **不许**画那个徽章
 * （判不了 ≠ 判成不行）。
 */

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

// ⚠️ **两张邻居卡隔离掉** —— 与本判据无关 ⇒ ⇒ 别让它们在测试里抢取数。
vi.mock('../../components/business/CapabilityDefaultsCard', () => ({
  CapabilityDefaultsCard: () => null,
}));
vi.mock('../../components/business/LobeModelMatrixCard', () => ({
  LobeModelMatrixCard: () => null,
}));

/**
 * ⚠️ **用**真词表**做插值**（不是自己编一句）—— 这样判据才钉得住「端脑的原话
 * 真的上屏」这一格。
 */
vi.mock('react-i18next', async () => {
  const zh = (await import('../../i18n/zh-CN.json')).default as unknown as Record<string, unknown>;
  const lookup = (key: string): string => {
    let cur: unknown = zh;
    for (const part of key.split('.')) {
      if (!cur || typeof cur !== 'object') return key;
      cur = (cur as Record<string, unknown>)[part];
    }
    return typeof cur === 'string' ? cur : key;
  };
  return {
    useTranslation: () => ({
      t: (key: string, opts?: Record<string, unknown>) => {
        let s = lookup(key);
        if (opts) {
          for (const [k, v] of Object.entries(opts)) {
            s = s.replace('{{' + k + '}}', String(v));
          }
        }
        return s;
      },
    }),
  };
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { invoke } = (await import('@tauri-apps/api/core')) as any;

function model(overrides: Record<string, unknown>) {
  return {
    id: 'llm/tencent/WeVisOne-VL-2B',
    object: 'model',
    created: 0,
    owned_by: 'neuron',
    engine: 'llm',
    engine_impl: 'mistralrs',
    capabilities: ['llm'],
    available: false,
    sources: [{ id: 'modelscope', reference: 'tencent/WeVisOne-VL-2B' }],
    source: 'modelscope',
    default_repo: 'modelscope:tencent/WeVisOne-VL-2B',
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

describe('ModelsPage（本地模型那一面据实说「本机跑不动」）', () => {
  it('❶ 那一族引擎没编进这一版产物 ⇒ ⇒ 卡片上明写「本机不支持」＋ 大脑的原话', async () => {
    mockBrain([
      model({
        supported: false,
        unsupported_reason:
          "This build does not include the 'mistralrs' engine for the llm tier (engines built into this build: candle).",
      }),
    ]);
    render(<ModelsPage />);

    const badge = await screen.findByText('本机不支持');
    expect(badge).toBeInTheDocument();
    // ⚠️ **端脑的原话要上屏**（不许换成客户端自己编的一句）。
    const line = await screen.findByText(/这一族引擎没编进当前版本的产品/);
    expect(line.textContent).toContain('mistralrs');
  });

  it('❷ 负控：`supported` 缺席（老端脑没这一列）⇒ ⇒ 不画那个徽章', async () => {
    mockBrain([model({ supported: undefined, unsupported_reason: undefined })]);
    render(<ModelsPage />);

    await screen.findByText('llm/tencent/WeVisOne-VL-2B');
    expect(screen.queryByText('本机不支持')).toBeNull();
  });

  it('❹ **「已安装」那张卡也要说** —— 权重在盘上、引擎没编 ⇒ ⇒ 两件事同时为真 ⇒ ⇒ 只说「已安装」＝失败长得像成功', async () => {
    mockBrain([
      model({
        available: true,
        size_bytes: 9337 * 1024 * 1024,
        file_count: 4,
        supported: false,
        unsupported_reason:
          "This build does not include the 'mistralrs' engine for the llm tier (engines built into this build: candle).",
      }),
    ]);
    render(<ModelsPage />);

    // ⚠️ **两件都要在**（不许用一件顶掉另一件）。
    await screen.findByText('已安装');
    const badge = await screen.findByText('本机不支持');
    expect(badge).toBeInTheDocument();
    const line = await screen.findByText(/这一族引擎没编进当前版本的产品/);
    expect(line.textContent).toContain('mistralrs');
  });

  it('❸ 负控：`supported: true` ⇒ ⇒ 照旧（不许把这一格变成「一律标不行」）', async () => {
    mockBrain([model({ supported: true })]);
    render(<ModelsPage />);

    await screen.findByText('llm/tencent/WeVisOne-VL-2B');
    expect(screen.queryByText('本机不支持')).toBeNull();
  });
});
