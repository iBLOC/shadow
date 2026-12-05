import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { MemoryPage } from '../../src/pages/MemoryPage';
import { useMemoryStore } from '../../src/stores/memoryStore';
import type { Memory } from '../../src/types';

vi.mock('../../src/stores/memoryStore', () => ({
  useMemoryStore: vi.fn(() => ({
    memories: [],
    searchResults: [],
    hasSearched: false,
    isLoading: false,
    error: null,
    searchMemories: vi.fn(),
    fetchMemories: vi.fn(),
    addMemory: vi.fn(),
    removeMemory: vi.fn(),
  })),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('MemoryPage', () => {
  const renderWithRouter = (component: React.ReactElement) => {
    return render(
      <MemoryRouter initialEntries={['/memory']}>
        <Routes>
          <Route path="/memory" element={component} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('renders page header', async () => {
    renderWithRouter(<MemoryPage />);
    
    await waitFor(() => {
      expect(screen.getByText('memory.title')).toBeInTheDocument();
    });
  });

  it('renders add memory button', async () => {
    renderWithRouter(<MemoryPage />);
    
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /memory.addMemory/i })).toBeInTheDocument();
    });
  });

  it('renders search bar', async () => {
    renderWithRouter(<MemoryPage />);
    
    await waitFor(() => {
      expect(screen.getByPlaceholderText('memory.searchPlaceholder')).toBeInTheDocument();
    });
  });

  it('renders dimension filter', async () => {
    renderWithRouter(<MemoryPage />);
    
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });
  });

  it('shows empty state when no memories', async () => {
    renderWithRouter(<MemoryPage />);
    
    await waitFor(() => {
      expect(screen.getByText('memory.noMemories')).toBeInTheDocument();
    });
  });

  it('renders page without crashing', async () => {
    const { container } = renderWithRouter(<MemoryPage />);
    await waitFor(() => {
      expect(container.querySelector('.page')).toBeInTheDocument();
    });
  });

  // **资源行不是记忆**（2026-12-05）—— 端脑自己的书签（MCP／技能／wasm
  // 元数据）也住在海马体里（dimension=Resources）⇒ 读面不筛 ⇒「完全重置」
  // 后列表里还有 ⇒ 用户看着「记忆没清空」（重置刻意不删 resources ——
  // 删了＝大脑装不起来）。读面与重置口径对齐：页面能显示的，重置都清得掉。
  it('资源行（Resources）不显示成记忆，用户记忆照常显示', async () => {
    const rows: Memory[] = [
      {
        id: 'm1',
        uri: 'user://note',
        content: '一条用户记忆',
        dimension: 'User',
        layer: 'L1',
        createdAt: new Date('2026-12-05T00:00:00Z'),
        updatedAt: new Date('2026-12-05T00:00:00Z'),
      },
      {
        id: 'r1',
        uri: 'telencephalon:mcp:weather',
        content: 'weather MCP 书签行',
        dimension: 'Resources',
        layer: 'L1',
        createdAt: new Date('2026-12-05T00:00:00Z'),
        updatedAt: new Date('2026-12-05T00:00:00Z'),
      },
    ];
    vi.mocked(useMemoryStore).mockReturnValue({
      memories: rows,
      searchResults: [],
      hasSearched: false,
      isLoading: false,
      error: null,
      searchMemories: vi.fn(),
      fetchMemories: vi.fn(),
      addMemory: vi.fn(),
      removeMemory: vi.fn(),
    } as ReturnType<typeof useMemoryStore>);

    renderWithRouter(<MemoryPage />);

    await waitFor(() => {
      expect(screen.getByText('一条用户记忆')).toBeInTheDocument();
    });
    expect(screen.queryByText('weather MCP 书签行')).not.toBeInTheDocument();
  });
});