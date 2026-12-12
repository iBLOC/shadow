import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * **端脑任务那块面板** —— 失败**按族分因**（2026-12-03）。
 *
 * ⚠️ 这一面走的是**端脑方言**（`/api/encephalon/tasks`）⇒ ⇒ 它的失败体
 *   是端脑自己的 `{"error":{"code":4040,…}}` ⇒ ⇒ **数字码** ⇒ ⇒ 与海马体面
 *   那枚**字符串**族码是**两个码空间** ⇒ ⇒ 但**归到的族是同一族**
 *   ⇒ ⇒ 界面文案**只有一套**。
 *
 * ⚠️ **没有码 ⇒ ⇒ 不许编一族**（只显示原文 ⇒ ⇒ 老句子一字不改）。
 */

const state = {
  encephalonTasks: [] as unknown[],
  isLoadingEncephalon: false,
  encephalonError: null as string | null,
  encephalonErrorCode: null as number | null,
  encephalonSkipped: 0,
  fetchEncephalonTasks: vi.fn(),
  confirmEncephalonTask: vi.fn(),
  updateEncephalonTask: vi.fn(),
  deleteEncephalonTask: vi.fn(),
};

vi.mock('../../../stores/taskBoardDataStore', () => ({
  useTaskBoardDataStore: (selector: (s: typeof state) => unknown) =>
    selector(state),
}));

import { EncephalonTaskSection } from '../EncephalonTaskSection';

beforeEach(() => {
  vi.clearAllMocks();
  state.encephalonTasks = [];
  state.isLoadingEncephalon = false;
  state.encephalonError = null;
  state.encephalonErrorCode = null;
  state.encephalonSkipped = 0;
});

describe('EncephalonTaskSection —— 失败按族分因', () => {
  it('⚠️ **按码分因**：码不同 ⇒ 界面说的话不同（不读文案）', () => {
    state.encephalonError = 'HTTP 404: Not Found';
    state.encephalonErrorCode = 4040;

    render(<EncephalonTaskSection />);

    expect(screen.getByText('failure.kind.notFound')).toBeInTheDocument();
    // ⚠️ 别的族**不许**串台。
    expect(screen.queryByText('failure.kind.notConfigured')).toBeNull();
    // ⚠️ 原文**留着**（族是加上去的，不是替掉原文）。
    expect(screen.getByRole('alert').textContent).toContain('HTTP 404');
  });

  it('⚠️ **正控**：换一个码 ⇒ 换成另一句（证明上一条不是把文案写死了）', () => {
    state.encephalonError = 'HTTP 503: Service Unavailable';
    state.encephalonErrorCode = 5030;

    render(<EncephalonTaskSection />);

    expect(screen.getByText('failure.kind.notConfigured')).toBeInTheDocument();
    expect(screen.queryByText('failure.kind.notFound')).toBeNull();
  });

  it('⚠️ **没有码** ⇒ 不许编一族出来（老句子一字不改）', () => {
    state.encephalonError = 'HTTP 500: Internal Server Error';
    state.encephalonErrorCode = null;

    render(<EncephalonTaskSection />);

    expect(screen.getByRole('alert').textContent).toContain(
      'HTTP 500: Internal Server Error',
    );
    expect(screen.queryByText('failure.kind.unknown')).toBeNull();
    expect(screen.queryByText('failure.kind.serverError')).toBeNull();
  });
});
