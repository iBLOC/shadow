import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { removeSystemTheme, stubSystemTheme } from '../../../tests/support/system-theme';

/** astryx 的 `Theme` 每次被递进来的 `mode` —— 判据量的是**接线**，不是 astryx 内部。 */
const { receivedModes } = vi.hoisted(() => ({
  receivedModes: [] as Array<string | undefined>,
}));

vi.mock('@astryxdesign/core/theme', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@astryxdesign/core/theme')>();
  return {
    ...actual,
    Theme: ({ mode, children }: { mode?: string; children: React.ReactNode }) => {
      receivedModes.push(mode);
      return <>{children}</>;
    },
  };
});

/**
 * astryx 主题层的**明暗接线** —— 它拿到的必须是**解析完**的那一档。
 *
 * ## 为什么单独钉
 *
 * 明暗档有了「跟随系统」之后，商店里有两个值：`theme`（用户选的，可能是
 * `'system'`）与 `resolvedTheme`（实际在画的那一档）。本仓整条明暗链只认
 * `<html>` 上的 `.dark`，由商店**一处**解析、一处落笔 ⇒ astryx 那一层只能
 * 递**解析完**的档。递 `'system'` 原样过去也「能用」（astryx 自己会解析）
 * —— 但那是**第二个解析者** ⇒ 两套系统各问各的 ⇒ 错开一帧。
 *
 * ⚠️ 这一格没有 DOM 症状可量（两套最后落到同一档）⇒ 只能钉「递了什么」。
 */
describe('AstryxThemeProvider 的明暗接线', () => {
  beforeEach(() => {
    receivedModes.length = 0;
    localStorage.clear();
    document.documentElement.className = '';
    removeSystemTheme();
    vi.resetModules();
  });

  /** 装一个系统偏好 ⇒ 重新导入（监听在商店创建时挂上）⇒ 挂上主题层。 */
  async function mount(prefersDark: boolean) {
    const system = stubSystemTheme(prefersDark);
    const [{ AstryxThemeProvider }, themeStore] = await Promise.all([
      import('../AstryxThemeProvider'),
      import('../../stores/themeStore'),
    ]);
    await act(async () => {
      render(
        <AstryxThemeProvider>
          <div>child</div>
        </AstryxThemeProvider>,
      );
    });
    return { system, useThemeStore: themeStore.useThemeStore };
  }

  const lastMode = () => receivedModes.at(-1);

  it('跟随系统 ⇒ 递给 astryx 的是**解析完**的那一档（系统浅 ⇒ light）', async () => {
    const { useThemeStore } = await mount(false);
    expect(useThemeStore.getState().theme).toBe('system');
    expect(lastMode()).toBe('light');
  });

  it('跟随系统 ⇒ 系统翻面，递给 astryx 的那一档跟着翻', async () => {
    const { system, useThemeStore } = await mount(false);
    expect(lastMode()).toBe('light');

    await act(async () => {
      system.flipTo(true);
    });
    // 偏好没变，递过去的档变了。
    expect(useThemeStore.getState().theme).toBe('system');
    expect(lastMode()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('固定档 ⇒ 递的就是那一档，与系统无关', async () => {
    const { system, useThemeStore } = await mount(true);
    await act(async () => {
      useThemeStore.getState().setTheme('light');
    });
    expect(lastMode()).toBe('light');

    await act(async () => {
      system.flipTo(false);
    });
    expect(lastMode()).toBe('light');
  });

  it('任何一次渲染都**不**把 `system` 原样递给 astryx（只许一个解析者）', async () => {
    const { system, useThemeStore } = await mount(true);
    for (const theme of ['light', 'dark', 'system'] as const) {
      await act(async () => {
        useThemeStore.getState().setTheme(theme);
      });
    }
    await act(async () => {
      system.flipTo(false);
    });

    expect(receivedModes.length).toBeGreaterThan(3);
    expect(receivedModes).not.toContain('system');
    expect(receivedModes.every((mode) => mode === 'light' || mode === 'dark')).toBe(true);
  });
});
