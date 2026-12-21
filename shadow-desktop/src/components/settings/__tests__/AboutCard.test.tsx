import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const mockInvoke = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('../../../lib/platform', () => ({
  isTauri: () => true,
}));

vi.mock('../../../lib/tauriSafe', () => ({
  safeInvoke: (...args: unknown[]) => mockInvoke(...(args as [])),
}));

import { AboutCard } from '../AboutCard';

/**
 * **「应用信息」那一格**（2026-12-21）—— 设置 → 系统。
 *
 * 判据只钉**行为**（承「判据要断言真正发出去的那个东西」）：
 * · 真把命令回包里的四个值**画到屏上**（不是自己编一份）；
 * · 命令失败 ⇒ 明说「读不到」—— **不许**拿空／假值冒充数据；
 * · 还没取到（在途）⇒ 既不画值也不画「读不到」。
 */
const buildInfo = {
  version: '0.0.1',
  buildTime: '2026-12-21T08:30:00Z',
  buildCommit: 'e97addab',
  platform: 'windows x86_64',
};

describe('应用信息那一格', () => {
  afterEach(() => {
    cleanup();
    mockInvoke.mockReset();
    mockInvoke.mockImplementation(async () => null);
  });

  it('把命令回包的四个值逐格画出来（不自造一份数据）', async () => {
    mockInvoke.mockImplementation(async () => buildInfo);
    render(<AboutCard />);
    await waitFor(() => {
      expect(screen.getByTestId('settings-about-version').textContent).toBe('0.0.1');
    });
    expect(screen.getByTestId('settings-about-build-time').textContent).toBe(
      buildInfo.buildTime,
    );
    expect(screen.getByTestId('settings-about-commit').textContent).toBe(
      buildInfo.buildCommit,
    );
    expect(screen.getByTestId('settings-about-platform').textContent).toBe(
      buildInfo.platform,
    );
    // 「读不到」不许跟真值同屏。
    expect(screen.queryByTestId('settings-about-unreadable')).toBeNull();
    // 命令名逐字 —— 卡只认这一条面。
    expect(mockInvoke).toHaveBeenCalledWith('app_build_info');
  });

  it('命令失败 ⇒ 明说「读不到」，不许画假值冒充数据', async () => {
    mockInvoke.mockImplementation(async () => null);
    render(<AboutCard />);
    await waitFor(() => {
      expect(screen.getByTestId('settings-about-unreadable')).toBeTruthy();
    });
    expect(screen.queryByTestId('settings-about-version')).toBeNull();
  });

  it('在途（还没回包）⇒ 既不画值也不画「读不到」', () => {
    mockInvoke.mockImplementation(
      () => new Promise(() => undefined), // 永不 resolve = 在途
    );
    render(<AboutCard />);
    expect(screen.queryByTestId('settings-about-version')).toBeNull();
    expect(screen.queryByTestId('settings-about-unreadable')).toBeNull();
  });
});
