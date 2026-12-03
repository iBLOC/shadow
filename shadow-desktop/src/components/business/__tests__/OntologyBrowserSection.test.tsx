import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * 本体浏览器（桌面端）—— 结构／数据／SQL 三面的判据。
 *
 * ⚠️ 钉四件事：
 * ① 结构面：schema 三族各成一组（出处徽章跟着来）；
 * ② 数据面：三元组成行，点行开实体剖面，关系**能往下钻**；
 * ③ 分页：回来超过一页 ⇒ 有「加载更多」；
 * ④ 三态：**读不到 ≠ 没有**（失败态与空态分开）。
 */

vi.mock('../../../stores/identityStore', () => ({
  useIdentityStore: (
    selector: (s: { resolved: boolean; tenantId: string }) => unknown,
  ) => selector({ resolved: true, tenantId: 'tenant-one' }),
}));

vi.mock('../../../lib/ontologyClient', () => ({
  ontologyClient: {
    getSchema: vi.fn(),
    listTriples: vi.fn(),
    getEntity: vi.fn(),
    queryOntology: vi.fn(),
    currentTenant: () => 'tenant-one',
  },
}));

import { OntologyBrowserSection } from '../OntologyBrowserSection';
import { ontologyClient } from '../../../lib/ontologyClient';

const client = ontologyClient as unknown as {
  getSchema: ReturnType<typeof vi.fn>;
  listTriples: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
  queryOntology: ReturnType<typeof vi.fn>;
};

const SCHEMA = {
  tenant_id: 'tenant-one',
  classes: {
    Person: {
      id: 'Person',
      label: '人',
      description: '',
      parent: '',
      source: { kind: 'builtin' },
    },
  },
  relations: {},
  attributes: {
    hobby: {
      id: 'hobby',
      label: '爱好',
      description: '',
      parent: '',
      source: { kind: 'taught' },
    },
  },
};

const TRIPLE = {
  id: 't-1',
  tenant_id: 'tenant-one',
  subject: 'bookkeeping:abc',
  predicate: 'bookkeeping_amount',
  object: { kind: 'literal' as const, value: '1299', datatype: 'number' },
  source: { kind: 'taught' as const, taught_by: 'user' },
  confidence: 1,
  created_at: '2026-12-03T00:00:00Z',
};

function pageOf(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    ...TRIPLE,
    id: `t-${i}`,
  }));
}

beforeEach(() => {
  client.getSchema.mockResolvedValue(SCHEMA);
  client.listTriples.mockResolvedValue([TRIPLE]);
  client.getEntity.mockResolvedValue({
    entity: 'bookkeeping:abc',
    classes: [],
    attributes: [TRIPLE],
    relations: [],
  });
  client.queryOntology.mockResolvedValue({
    columns: ['subject', 'predicate'],
    rows: [['bookkeeping:abc', 'bookkeeping_amount']],
    rowCount: 1,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('OntologyBrowserSection 结构面', () => {
  it('schema 三族各成一组（出处跟着来）', async () => {
    render(<OntologyBrowserSection />);
    await waitFor(() => {
      expect(screen.getByText('ontology.factsKindClass')).toBeInTheDocument();
    });
    expect(screen.getByText('ontology.factsKindAttribute')).toBeInTheDocument();
    expect(screen.getByText('hobby · ontology.factsSourceTaught')).toBeInTheDocument();
    // 没有的那一族不占位（relations 为空 ⇒ 组标题不出现）。
    expect(screen.queryByText('ontology.factsKindRelation')).not.toBeInTheDocument();
  });

  it('读不到就说读不到（不许画成「还没有」）', async () => {
    client.getSchema.mockRejectedValue(new Error('boom'));
    render(<OntologyBrowserSection />);
    await waitFor(() => {
      expect(screen.getByText(/boom/)).toBeInTheDocument();
    });
    expect(screen.getByText('ontology.factsUnreadable')).toBeInTheDocument();
    expect(screen.queryByText('ontology.factsEmpty')).not.toBeInTheDocument();
  });
});

describe('OntologyBrowserSection 数据面', () => {
  it('三元组成行；点行开实体剖面', async () => {
    render(<OntologyBrowserSection />);
    await userEvent.click(screen.getByTestId('ontology-browser-tab-data'));
    await waitFor(() => {
      expect(screen.getByTestId('ontology-browser-row')).toBeInTheDocument();
    });
    expect(client.listTriples).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 51, offset: 0 }),
    );
    await userEvent.click(screen.getByTestId('ontology-browser-row'));
    await waitFor(() => {
      expect(screen.getByTestId('ontology-browser-entity')).toBeInTheDocument();
    });
    expect(client.getEntity).toHaveBeenCalledWith('bookkeeping:abc');
  });

  it('回来超过一页 ⇒ 有「加载更多」', async () => {
    client.listTriples.mockResolvedValue(pageOf(51));
    render(<OntologyBrowserSection />);
    await userEvent.click(screen.getByTestId('ontology-browser-tab-data'));
    await waitFor(() => {
      expect(screen.getByTestId('ontology-browser-more')).toBeInTheDocument();
    });
  });

  it('空结果与失败分开说', async () => {
    client.listTriples.mockResolvedValue([]);
    render(<OntologyBrowserSection />);
    await userEvent.click(screen.getByTestId('ontology-browser-tab-data'));
    await waitFor(() => {
      expect(screen.getByText('ontology.browser.empty')).toBeInTheDocument();
    });
    expect(screen.queryByText('ontology.factsUnreadable')).not.toBeInTheDocument();
  });
});

describe('OntologyBrowserSection 查询面', () => {
  it('SQL 发给查询面，回包成表', async () => {
    render(<OntologyBrowserSection />);
    await userEvent.click(screen.getByTestId('ontology-browser-tab-query'));
    await userEvent.type(
      screen.getByTestId('ontology-browser-sql'),
      'SELECT subject FROM triples',
    );
    await userEvent.click(screen.getByTestId('ontology-browser-run'));
    await waitFor(() => {
      expect(client.queryOntology).toHaveBeenCalledWith(
        'SELECT subject FROM triples',
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId('ontology-browser-table')).toBeInTheDocument();
    });
    expect(screen.getByText('bookkeeping:abc')).toBeInTheDocument();
  });
});
