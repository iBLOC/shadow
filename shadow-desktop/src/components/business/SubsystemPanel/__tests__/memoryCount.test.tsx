import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SubsystemPanel } from '../SubsystemPanel';
import { useSubsystemStore } from '../../../../stores/subsystemStore';
import type { HippocampusStats } from '../../../../lib/telencephalonClient';

// ⚠️ stub 还原纪律：不还原会泄漏给同 worker 的后续文件。
afterEach(() => {
  vi.restoreAllMocks();
  useSubsystemStore.setState({ hippocampusStats: null });
});

/** 把统计那一格塞进 store（面板只读它，不发请求）。 */
function setStats(stats: HippocampusStats) {
  useSubsystemStore.setState({ hippocampusStats: stats });
}

describe('SubsystemPanel · 记忆数那一格', () => {
  it('数得准就照数显示（不是恒 0）', () => {
    setStats({ memory_count: 42, graph_node_count: 7, pending_consolidations: 0 });
    render(<SubsystemPanel />);

    // ⚠️ 这一格是该缺陷的靶子：端脑那张预览面曾经用 `limit=0` 计数 ⇒ ⇒
    //    存了记忆也回 0 ⇒ ⇒ 面板忠实地显示 0（「没有记忆」是假的）。
    //    ⇒ ⇒ 断言**只看这一格**：真值在，就说明它没被换成一个 0。
    //    （不许用 `queryByText('0')` 兜：面板上别处本来就有合法的 0。）
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('到顶了就显示 `N+`（宁可说「至少这么多」）', () => {
    setStats({
      memory_count: 10_000,
      memory_count_capped: true,
      graph_node_count: 0,
      pending_consolidations: 0,
    });
    render(<SubsystemPanel />);

    expect(screen.getByText('10000+')).toBeInTheDocument();
  });

  it('旧端脑没这一格（或无数据）⇒ 照常显示数字 / `-`，不崩', () => {
    setStats({ memory_count: 3, graph_node_count: 0, pending_consolidations: 0 });
    const { unmount } = render(<SubsystemPanel />);
    expect(screen.getByText('3')).toBeInTheDocument();
    unmount();

    useSubsystemStore.setState({ hippocampusStats: null });
    render(<SubsystemPanel />);
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);
  });
});
