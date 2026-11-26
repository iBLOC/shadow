/**
 * 「新建本体」那一屏的**租户那一格**（桌面端 · 2026-11-24）。
 *
 * ⚠️ **真浏览器级那一刀当场看见的洞**：租户是**异步**到的（身份解析完才知道
 * 落在哪个桶）⇒ ⇒ 那一格原来 `useState('')` ⇒ ⇒ **第一屏**就去要模板 ⇒ ⇒
 * 要不到 ⇒ ⇒ 屏上摆一条「本体面要一个租户」的**红错** ⇒ ⇒ 那不是用户的错。
 *
 * ⇒ 这一组钉两件事：
 *
 * ❶ 身份没到 ⇒ ⇒ **不发请求**，也**不摆**那条红错（等身份到了自己会重取）。
 * ❷ 身份到了 ⇒ ⇒ **用身份那个租户**去要模板（不是 `default` 兜底桶）。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import { OntologyPage } from '../OntologyPage';
import { useIdentityStore } from '../../stores/identityStore';

const { client } = vi.hoisted(() => ({
  client: {
    listTemplates: vi.fn(),
    getSchema: vi.fn(),
    listTriples: vi.fn(),
    currentTenant: vi.fn(),
  },
}));

vi.mock('../../lib/ontologyClient', () => ({
  ontologyClient: client,
}));

// ⚠️ 身份 store 用**真的 zustand** ⇒ ⇒ `setState` 真的触发订阅 ⇒ ⇒ 组件
//   真的重渲染 ⇒ ⇒ 测的是真行为。
vi.mock('../../stores/identityStore', async () => {
  const { create } = await import('zustand');
  return {
    useIdentityStore: create<{ resolved: boolean; tenantId: string }>(() => ({
      resolved: false,
      tenantId: '',
    })),
  };
});

describe('新建本体那一屏的租户那一格', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.listTemplates.mockResolvedValue([]);
    client.getSchema.mockResolvedValue({
      tenant_id: '',
      classes: {},
      relations: {},
      attributes: {},
    });
    client.listTriples.mockResolvedValue([]);
    client.currentTenant.mockReturnValue('');
  });

  it('身份还没解析完 ⇒ 不发请求，也不摆「要一个租户」那条红错', async () => {
    useIdentityStore.setState({ resolved: false, tenantId: '' });
    render(<OntologyPage />);
    await waitFor(() => expect(screen.getAllByText('ontology.tenant').length).toBeGreaterThan(0));
    expect(client.listTemplates).not.toHaveBeenCalled();
    expect(screen.queryByText(/ontology.needTenant/)).toBeNull();
  });

  it('身份到了 ⇒ 用身份那个租户去要模板，且不摆红错', async () => {
    useIdentityStore.setState({ resolved: true, tenantId: 'persona-ada' });
    render(<OntologyPage />);
    await waitFor(() => expect(client.listTemplates).toHaveBeenCalled());
    expect(client.listTemplates.mock.calls[0][0]).toBe('persona-ada');
    expect(screen.queryByText(/ontology.needTenant/)).toBeNull();
  });
});