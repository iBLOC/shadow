import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_THEME, SYSTEM_DARK_QUERY } from '../../stores/themeStore';
import {
  removeSystemTheme,
  stubSystemTheme,
  SYSTEM_DARK_QUERY as STUB_QUERY,
} from '../../../tests/support/system-theme';

/**
 * 明暗档的真相源 —— 三档（浅色 / 深色 / 跟随系统）＋「实际在画的那一档」。
 *
 * ## 「跟随系统」要同时成立的三件事
 *
 * ❶ **默认就是它**（用户口径：除了深浅两档，默认跟系统走）；
 * ❷ **跟到底** —— 系统翻面，界面跟着翻，而用户的**偏好**没变；
 * ❸ **固定档不跟** —— 选了深色，系统翻成浅色也不动（那是用户的明确选择）。
 *
 * ⚠️ 整条明暗链只有 `<html>` 上的 `.dark` 一个开关 ⇒ 每一档都量它。
 */
const isDark = () => document.documentElement.classList.contains('dark');

const persisted = (state: Record<string, unknown>) =>
  localStorage.setItem(
    'theme-storage',
    JSON.stringify({ state, version: 0 }),
  );

describe('themeStore', () => {
  beforeEach(() => {
    vi.resetModules();
    document.documentElement.className = '';
    localStorage.clear();
    // 每条判据自己决定「系统是哪一档」—— 先摘掉上一条留下的替身
    // （没有 matchMedia ⇒ 商店按「问不到 ⇒ 深色」解析 ⇒ 与旧默认同一档）。
    removeSystemTheme();
  });

  /** 装一个系统偏好，再**重新**导入商店（「跟系统」的监听在商店创建时挂上）。 */
  async function bootStore(prefersDark: boolean) {
    const system = stubSystemTheme(prefersDark);
    const { useThemeStore } = await import('../../stores/themeStore');
    return { system, useThemeStore };
  }

  it('默认是**跟随系统**（不是某一档）', async () => {
    const { useThemeStore } = await bootStore(true);
    expect(DEFAULT_THEME).toBe('system');
    // 替身答的那一串得是商店问的那一串 —— 否则下面几格量的是「系统永远浅色」。
    expect(STUB_QUERY).toBe(SYSTEM_DARK_QUERY);
    expect(useThemeStore.getState().theme).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
  });

  it('跟随系统：系统深色 ⇒ 实际画深色', async () => {
    persisted({ theme: 'system' });
    const { useThemeStore } = await bootStore(true);
    expect(useThemeStore.getState().theme).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(isDark()).toBe(true);
  });

  it('跟随系统：系统浅色 ⇒ 实际画浅色', async () => {
    persisted({ theme: 'system' });
    const { useThemeStore } = await bootStore(false);
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it('跟随系统 ⇒ 系统翻面界面跟着翻，而**偏好不变**', async () => {
    persisted({ theme: 'system' });
    const { useThemeStore, system } = await bootStore(false);
    expect(isDark()).toBe(false);

    system.flipTo(true);
    expect(useThemeStore.getState().theme).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(isDark()).toBe(true);

    system.flipTo(false);
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it('固定档不跟系统：选了深色，系统翻成浅色也不动', async () => {
    const { useThemeStore, system } = await bootStore(true);
    useThemeStore.getState().setTheme('dark');

    system.flipTo(false);
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(isDark()).toBe(true);
  });

  it('固定档不跟系统：选了浅色，系统翻成深色也不动', async () => {
    const { useThemeStore, system } = await bootStore(false);
    useThemeStore.getState().setTheme('light');

    system.flipTo(true);
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it('setTheme(system) ⇒ 回到跟随系统（按**当下**的系统解析）', async () => {
    const { useThemeStore } = await bootStore(false);
    useThemeStore.getState().setTheme('dark');
    expect(isDark()).toBe(true);

    useThemeStore.getState().setTheme('system');
    expect(useThemeStore.getState().theme).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it('toggleTheme：跟随系统时按**实际在画**的那一档翻（系统深 ⇒ 翻成浅色）', async () => {
    const { useThemeStore } = await bootStore(true);
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it('toggleTheme：跟随系统时按**实际在画**的那一档翻（系统浅 ⇒ 翻成深色）', async () => {
    const { useThemeStore } = await bootStore(false);
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(isDark()).toBe(true);
  });

  it('resolvedTheme 不落盘 —— 盘上只有用户选的那一档', async () => {
    const { useThemeStore } = await bootStore(true);
    useThemeStore.getState().setTheme('system');

    const stored = JSON.parse(localStorage.getItem('theme-storage') ?? '{}');
    expect(stored.state.theme).toBe('system');
    expect('resolvedTheme' in stored.state).toBe(false);
  });

  it('盘上那份陈旧的 resolvedTheme 不听 —— 水合时按**当下**的系统现算', async () => {
    // 上次退出时系统是深色 ⇒ 存下来的解析结果是 dark；这次系统是浅色。
    persisted({ theme: 'system', resolvedTheme: 'dark' });
    const { useThemeStore } = await bootStore(false);
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it('盘上的坏值 ⇒ 回默认那一档（跟随系统）', async () => {
    persisted({ theme: 'not-a-theme' });
    const { useThemeStore } = await bootStore(true);
    expect(useThemeStore.getState().theme).toBe(DEFAULT_THEME);
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(isDark()).toBe(true);
  });

  it('setTheme updates theme state', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { setTheme } = useThemeStore.getState();

    setTheme('light');
    const { theme } = useThemeStore.getState();
    expect(theme).toBe('light');
  });

  it('setTheme adds dark class to html element', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { setTheme } = useThemeStore.getState();

    setTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('setTheme removes dark class when light', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { setTheme } = useThemeStore.getState();

    setTheme('dark');
    setTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('toggleTheme：默认档（跟随系统；问不到系统 ⇒ 深色）⇒ 翻成浅色', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { toggleTheme } = useThemeStore.getState();

    toggleTheme();
    const { theme } = useThemeStore.getState();
    expect(theme).toBe('light');
  });

  it('toggleTheme switches from light to dark', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { setTheme, toggleTheme } = useThemeStore.getState();

    setTheme('light');
    toggleTheme();
    const { theme } = useThemeStore.getState();
    expect(theme).toBe('dark');
  });

  it('toggleTheme toggles dark class on html element', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { setTheme, toggleTheme } = useThemeStore.getState();

    setTheme('dark');
    toggleTheme();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('persists theme to localStorage', async () => {
    const { useThemeStore } = await import('../../stores/themeStore');
    const { setTheme } = useThemeStore.getState();

    setTheme('light');

    const store = useThemeStore.persist.getOptions();
    expect(store).toBeDefined();
  });

  it('restores theme from localStorage on initialization', async () => {
    localStorage.setItem('theme-storage', JSON.stringify({
      state: { theme: 'light' },
      version: 0,
    }));

    vi.resetModules();
    const { useThemeStore } = await import('../../stores/themeStore');

    const { theme } = useThemeStore.getState();
    expect(theme).toBe('light');
  });
});