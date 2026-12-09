import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { desktopNav } from '@/navigation/nav.g';
import { ConversationModeSwitcher } from '../ConversationModeSwitcher';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
  }),
}));

/**
 * 形态栏（对话页头部那一条）的判据。
 *
 * ⚠️ 2026-12-09：2026-11-24 摘掉齿轮后**留下的那一格**现在**不再空着**
 * ⇒ ⇒ 桌面端这一格是它的对应物 ⇒ ⇒ 脸**真的画在那一条栏上**。
 *
 * ⚠️ 形态清单此刻**只剩一格**（语音那一格早被摘掉）⇒ ⇒ 切换条此前整条不画
 * ⇒ ⇒ 现在这一条栏是**为脸回来的** ⇒ ⇒ tablist 有没有，随清单走。
 */
describe('形态栏 —— 那一格现在住着「影」的那张脸', () => {
  it('脸在形态栏里（不是空着的那一格）', () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ConversationModeSwitcher />
      </MemoryRouter>,
    );
    const img = screen.getByTestId('avatar-face') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/shadow-avatar.png');
  });

  it('形态切换器有没有，随清单走（清单只剩一格 ⇒ 此刻零个 tab）', () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ConversationModeSwitcher />
      </MemoryRouter>,
    );
    if (desktopNav.conversationModes.length > 1) {
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(screen.getAllByRole('tab').length).toBeGreaterThan(0);
    } else {
      expect(screen.queryByRole('tablist')).toBeNull();
    }
  });
});
