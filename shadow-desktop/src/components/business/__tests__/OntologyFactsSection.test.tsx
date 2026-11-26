/**
 * 「我的本体」那一段（桌面端 · 2026-11-24）。
 *
 * ⚠️ 这一格是「用户的模型变成内置本体模型」的**看得见**那一半：服务端那一
 * 半（事实落成三元组 ＋ 属性不存在就新增）已经落地 ⇒ ⇒ 但**本体那张脸
 * 此前只有编辑器** ⇒ ⇒ 事实落了**没人看见**。
 *
 * ⇒ ⇒ 这一组钉三件事：
 *
 * ❶ **我的模型**（用户实体身上的属性）与**本体模型**（schema 的三类 ＋ 出处）
 *    **都在场** ⇒ ⇒ 「内置」与「用户新增」在界面上**分得开**。
 *
 * ❷ **读不到 ⇒ 说「读不到」**，**不许**说成「还没有」⇒ ⇒（那一族最会骗人
 *    的形状）。
 *
 * ❸ **真的没有 ⇒ 才说「还没有」**。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';

import { OntologyFactsSection } from '../OntologyFactsSection';
import { useIdentityStore } from '../../../stores/identityStore';

const { client } = vi.hoisted(() => ({
  client: {
    getSchema: vi.fn(),
    listTriples: vi.fn(),
    currentTenant: vi.fn(),
  },
}));

vi.mock('../../../lib/ontologyClient', () => ({
  ontologyClient: client,
}));

// ⚠️ **身份 store 也要替身**（本体面等它才知道租户）—— 但用**真的 zustand**
// ⇒ ⇒ `setState` 会真的触发订阅 ⇒ ⇒ 组件会真的重渲染 ⇒ ⇒ 测的是真行为，
// 不是「我手动重渲染一次」。
vi.mock('../../../stores/identityStore', async () => {
  const { create } = await import('zustand');
  return {
    useIdentityStore: create<{ resolved: boolean; tenantId: string }>(() => ({
      resolved: false,
      tenantId: '',
    })),
  };
});

// ⚠️ **全局把 react-i18next mock 成键透传**（本仓的既有规矩）⇒ ⇒ 断言按
// **键名**写 ⇒ ⇒ 不另起一个 i18n 实例（那会把键透传绕过去 ⇒ ⇒ 测的不是
// 界面真正显示的那一串）。
function renderSection() {
  return render(<OntologyFactsSection />);
}

describe('我的本体那一段', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.currentTenant.mockReturnValue('persona-test');
    // ⚠️ 默认「身份已经解析完」⇒ ⇒ 面板才会发请求（租户是**异步**到的）。
    useIdentityStore.setState({ resolved: true, tenantId: 'persona-test' });
    // ⚠️ **出厂那一层是通用骨架**（类＋关系类型），**不含任何具体属性**
    // ⇒ ⇒ 用户教的那一格（name）才是「用户新增」。
    client.getSchema.mockResolvedValue({
      tenant_id: 'persona-test',
      classes: {
        person: { id: 'person', label: '人', source: { kind: 'builtin' } },
      },
      relations: {
        located_in: { id: 'located_in', label: '位于', source: { kind: 'builtin' } },
      },
      attributes: {
        name: { id: 'name', label: '姓名', datatype: 'string', source: { kind: 'taught' } },
      },
    });
    client.listTriples.mockResolvedValue([
      {
        id: 't1',
        tenant_id: 'persona-test',
        subject: 'user:persona-test',
        predicate: 'name',
        object: { kind: 'literal', value: 'Test Zero', datatype: 'string' },
        source: { kind: 'taught', taught_by: 'user' },
        confidence: 1,
        created_at: '2026-11-24T00:00:00Z',
      },
    ]);
  });

  it('我的模型 ＋ 本体模型都在场，且出处分得开', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByText('ontology.factsMine')).toBeTruthy());
    expect(screen.getByText('name')).toBeTruthy();
    expect(screen.getByText('Test Zero')).toBeTruthy();
    expect(screen.getByText('ontology.factsSchema')).toBeTruthy();
    expect(screen.getByText(/ontology.factsSourceTaught/)).toBeTruthy();
    // ⚠️ **出厂骨架那两格**（类＋关系类型）都标「内置」⇒ ⇒ 两条。
    expect(screen.getAllByText(/ontology.factsSourceBuiltin/)).toHaveLength(2);
  });

  it('本体模型那一栏分三类：类／关系类型／属性类型', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByText('ontology.factsSchema')).toBeTruthy());
    expect(screen.getByText('ontology.factsKindClass')).toBeTruthy();
    expect(screen.getByText('ontology.factsKindRelation')).toBeTruthy();
    expect(screen.getByText('ontology.factsKindAttribute')).toBeTruthy();
    // 出厂骨架那两格（人／位于）真的在场。
    expect(screen.getByText('人')).toBeTruthy();
    expect(screen.getByText('位于')).toBeTruthy();
    expect(
      screen.getByText('person · ontology.factsSourceBuiltin'),
    ).toBeTruthy();
    expect(
      screen.getByText('located_in · ontology.factsSourceBuiltin'),
    ).toBeTruthy();
  });

  it('读不到 ⇒ 说「读不到」，不许说成「还没有」', async () => {
    client.getSchema.mockRejectedValue(new Error('GET /api/ontology/x/schema → 404'));
    renderSection();
    await waitFor(() => expect(screen.getByText(/ontology.factsUnreadable/)).toBeTruthy());
    expect(screen.queryByText('ontology.factsEmpty')).toBeNull();
  });

  it('真的没有 ⇒ 才说「还没有」', async () => {
    client.getSchema.mockResolvedValue({
      tenant_id: 'persona-test',
      classes: {},
      relations: {},
      attributes: {},
    });
    client.listTriples.mockResolvedValue([]);
    renderSection();
    await waitFor(() => expect(screen.getByText('ontology.factsEmpty')).toBeTruthy());
    expect(screen.queryByText(/ontology.factsUnreadable/)).toBeNull();
  });

  it('身份没到 ⇒ 不发请求；身份到了 ⇒ 会重取（**真因那一格**）', async () => {
    // ⚠️ **真因**：租户是**异步**到的 ⇒ ⇒ 面板在租户没到时就发请求 ⇒ ⇒ 一次
    // 假失败（「本体面要一个租户」）⇒ ⇒ 永久停在「读不到」⇒ ⇒ 桌面端的
    // 「内置」那一栏**从来没有成立过**（判据级全绿，是因为把 `currentTenant`
    // 与客户端都 mock 了）。
    useIdentityStore.setState({ resolved: false, tenantId: '' });
    renderSection();
    await waitFor(() => expect(screen.getByText('ontology.factsTitle')).toBeTruthy());
    // 租户还没到 ⇒ ⇒ **一发都不发**（发了也是那种假失败）。
    expect(client.getSchema).not.toHaveBeenCalled();
    expect(client.listTriples).not.toHaveBeenCalled();

    // 身份到了 ⇒ ⇒ **重取** ⇒ ⇒ 这一栏自己活过来（而不是永远停在错误态）。
    await act(async () => {
      useIdentityStore.setState({ resolved: true, tenantId: 'persona-test' });
    });
    await waitFor(() => expect(client.getSchema).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('ontology.factsSchema')).toBeTruthy());
    expect(screen.getAllByText(/ontology.factsSourceBuiltin/)).toHaveLength(2);
    expect(screen.queryByText(/ontology.factsUnreadable/)).toBeNull();
  });
});
