// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import { OpenUiSurface } from '../OpenUiSurface';

/**
 * OpenUI Lang 面（桌面端）—— 判据钉的是**官方渲染器真的画出来了**。
 *
 * ⚠️ **失败不许长得像成功**：程序解析不出来时官方把错误交给 `onError`
 * ⇒ ⇒ 这一层必须**把它显示出来** ⇒ ⇒ 「模型产出了一段坏程序」不会长得像
 * 「什么都没发生」。
 */

describe('OpenUiSurface', () => {
  it('TaskCard 程序 ⇒ ⇒ 画出那张卡（标题、状态、优先级）', () => {
    render(
      <OpenUiSurface
        response={'root = TaskCard("Ship the release", null, "in_progress", "high")'}
      />,
    );
    const card = screen.getByTestId('openui-task-card');
    expect(card).toBeTruthy();
    expect(card.getAttribute('data-status')).toBe('in_progress');
    expect(card.getAttribute('data-priority')).toBe('high');
    expect(screen.getByText('Ship the release')).toBeTruthy();
  });

  it('AgentStatusIndicator 程序 ⇒ ⇒ 画出那一枚（缺 status ⇒ unknown）', () => {
    render(<OpenUiSurface response={'root = AgentStatusIndicator("prefrontal")'} />);
    const chip = screen.getByTestId('openui-agent-status');
    expect(chip.getAttribute('data-status')).toBe('unknown');
    expect(screen.getByText('prefrontal')).toBeTruthy();
  });

  it('坏程序 ⇒ ⇒ **说出错**（不装作什么都没有）', async () => {
    render(
      <OpenUiSurface response={'root = Nope("x")'} />,
    );
    // ⚠️ 官方运行时在 **commit**（渲染之后）才报 ⇒ ⇒ 得等一拍。
    await waitFor(() => {
      expect(screen.getByTestId('openui-surface-errors')).toBeTruthy();
    });
  });

  it('流式期间（isStreaming）⇒ ⇒ 不弹错（半截程序本来就有错）', () => {
    render(
      <OpenUiSurface response={'root = Nope("x")'} isStreaming={true} />,
    );
    expect(screen.queryByTestId('openui-surface-errors')).toBeNull();
  });
});
