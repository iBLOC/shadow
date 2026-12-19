import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInThisContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_THEME, SYSTEM_DARK_QUERY, THEME_STORAGE_KEY } from '../../stores/themeStore';
import {
  removeSystemTheme,
  stubSystemTheme,
  SYSTEM_DARK_QUERY as STUB_QUERY,
} from '../../../tests/support/system-theme';

/**
 * **首帧主题引导**（`index.html` 里的内联脚本）—— 用户每次启动先看到的那一帧
 * 不许是错的档：深色用户不许先闪一帧亮色，跟随系统的用户不许先闪一帧
 * 「不是系统那一档」。
 *
 * ## 为什么要有它
 *
 * `.dark` 原来只由 `themeStore` 在水合时打到 `<html>` 上 ⇒ 而商店是 JS
 * ⇒ 第一次绘制早于它 ⇒ 暗色用户先看到约 300ms 的亮色页（白闪）。
 * ⇒ 在 `<head>` 最前面放一段**同步的经典脚本**，React 起来之前先把类打上。
 *
 * ## 钉七格
 *
 * ❶ 没存过 ⇒ 默认**跟随系统**（系统深色就打 `.dark`、系统浅色就不打）；
 * 　存了固定档 ⇒ 照着打，而且**系统翻面也不动**；
 * ❷ 存了 `system` ⇒ 跟着系统走（引导脚本自己会问系统）；
 * ❸ 坏 JSON / 读不到 ⇒ **不炸**、回默认那条路；问不到系统 ⇒ 按深色；
 * ❹ **与商店同源** —— 键、默认值、「问系统」的那一串逐字相等，而且商店
 *    那边**用的就是**这三个常量（导出了却没接上 ＝ 灯没接线）；
 * ❺ 引导之后商店再水合，类**不翻面** —— 两处若有分歧，用户看到的是
 *    「先按引导画、再按商店翻」。三档 ＋ 坏值 × 系统两态，逐格对。
 * ❻ 它必须是**同步的经典脚本**、在 `<head>` 里、排在样式与模块脚本之前。
 * ❼ 替身不是摆设 —— 问错那一串就答「系统浅色」。
 */
const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

const html = read('../../../index.html');
const storeSource = read('../../stores/themeStore.ts');

/** 两个标记之间的那一段 —— 就是浏览器会跑的原文。 */
function bootScript(): string {
  const start = html.indexOf('/* THEME-BOOT-START');
  const end = html.indexOf('/* THEME-BOOT-END');
  if (start < 0 || end < 0 || end < start) {
    throw new Error('index.html 里找不到首帧主题引导的标记对');
  }
  return html.slice(start, end);
}

function runBoot(): void {
  runInThisContext(bootScript());
}

const isDark = () => document.documentElement.classList.contains('dark');

const savedTheme = (theme: unknown) =>
  JSON.stringify({ state: { theme }, version: 0 });

/**
 * 两处共用的那一条规矩：**只有 `light` / `dark` 是固定档，其余一律问系统**
 * （商店的 `resolveTheme` 与引导脚本各写了一遍 ⇒ ❺ 钉着它们给同一个答案）。
 */
const expectPaintedDark = (theme: unknown, systemDark: boolean) =>
  theme === 'dark' || (theme !== 'light' && systemDark);

describe('首帧主题引导（index.html 内联脚本）', () => {
  beforeEach(() => {
    document.documentElement.className = '';
    localStorage.clear();
    vi.restoreAllMocks();
    // 每条判据自己决定「系统是哪一档」—— 先把上一条留下的替身摘掉。
    removeSystemTheme();
  });

  it('❶ 什么都没存 ⇒ 默认**跟随系统**：系统深色就打 .dark、系统浅色就不打', () => {
    stubSystemTheme(true);
    runBoot();
    expect(isDark()).toBe(true);

    document.documentElement.className = '';
    stubSystemTheme(false);
    runBoot();
    expect(isDark()).toBe(false);
  });

  it('存了固定档 ⇒ 照着打，而且**系统翻面也不动**（亮色不打、暗色打）', () => {
    for (const systemDark of [true, false]) {
      stubSystemTheme(systemDark);

      localStorage.setItem('theme-storage', savedTheme('light'));
      document.documentElement.className = '';
      runBoot();
      expect(isDark()).toBe(false);

      localStorage.setItem('theme-storage', savedTheme('dark'));
      document.documentElement.className = '';
      runBoot();
      expect(isDark()).toBe(true);
    }
  });

  it('❷ 存了 system ⇒ 跟着系统走（引导脚本自己会问系统）', () => {
    for (const systemDark of [true, false]) {
      stubSystemTheme(systemDark);
      localStorage.setItem('theme-storage', savedTheme('system'));
      document.documentElement.className = '';
      runBoot();
      expect(isDark()).toBe(systemDark);
    }
  });

  it('❸ 存的是坏 JSON / localStorage 读不到 ⇒ 不炸、回默认那条路（跟随系统）', () => {
    // ⚠️ 系统给**浅色** —— 这样「回默认（跟随系统）」与「问不到 ⇒ 深色」才分得开。
    stubSystemTheme(false);
    localStorage.setItem('theme-storage', '{not json');
    expect(() => runBoot()).not.toThrow();
    expect(isDark()).toBe(false);

    document.documentElement.className = '';
    const getItem = vi
      .spyOn(window.localStorage, 'getItem')
      .mockImplementation(() => {
        throw new Error('SecurityError: The operation is insecure.');
      });
    expect(() => runBoot()).not.toThrow();
    expect(isDark()).toBe(false);
    // ⚠️ 替身必须**真的被走到** —— 否则「读不到也不炸」这句话根本没被考到
    // （顺手钉住：引导脚本读的就是那一个键）。
    expect(getItem).toHaveBeenCalledWith(THEME_STORAGE_KEY);
  });

  it('❸ 问不到系统（没有 matchMedia / 它抛错）⇒ 不炸、按深色算（与商店同一口径）', () => {
    localStorage.setItem('theme-storage', savedTheme('system'));

    removeSystemTheme();
    expect(() => runBoot()).not.toThrow();
    expect(isDark()).toBe(true);

    document.documentElement.className = '';
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('not allowed');
      },
    });
    expect(() => runBoot()).not.toThrow();
    expect(isDark()).toBe(true);
  });

  it('❹ 与商店同源：键、默认值、「问系统」的那一串逐字相等，而且商店**用的就是**这三个常量', () => {
    const script = bootScript();
    expect(script.match(/getItem\('([^']+)'\)/)?.[1]).toBe(THEME_STORAGE_KEY);
    expect(script.match(/var theme = '([^']+)'/)?.[1]).toBe(DEFAULT_THEME);
    expect(script.match(/matchMedia\('([^']+)'\)/)?.[1]).toBe(SYSTEM_DARK_QUERY);
    // 默认值本身 ＝ 跟随系统（用户口径：除了深浅两档，默认跟系统走）。
    expect(DEFAULT_THEME).toBe('system');
    // 替身答的那一串也得是同一串 —— 否则下面几格量的是「系统永远浅色」。
    expect(STUB_QUERY).toBe(SYSTEM_DARK_QUERY);

    // ⚠️ 认接线，不认词元 —— 常量导出了却没人用 ＝ 灯没接线。
    expect(storeSource).toMatch(/name:\s*THEME_STORAGE_KEY,/);
    expect(storeSource).toMatch(/theme:\s*DEFAULT_THEME,/);
    expect(storeSource).toMatch(/matchMedia\(SYSTEM_DARK_QUERY\)/);
  });

  it('❼ 替身不是摆设：问错那一串就答「系统浅色」', () => {
    const system = stubSystemTheme(true);
    expect(window.matchMedia(SYSTEM_DARK_QUERY).matches).toBe(true);
    expect(window.matchMedia('(prefers-color-scheme: Dark)').matches).toBe(false);
    system.flipTo(false);
    expect(window.matchMedia(SYSTEM_DARK_QUERY).matches).toBe(false);
  });

  it('❺ 引导之后商店再水合，类**不翻面**（三档 ＋ 坏值 × 系统两态，逐格对）', async () => {
    for (const theme of ['light', 'dark', 'system', 'not-a-theme'] as const) {
      for (const systemDark of [true, false]) {
        stubSystemTheme(systemDark);
        document.documentElement.className = '';
        localStorage.setItem('theme-storage', savedTheme(theme));
        runBoot();
        const afterBoot = isDark();
        expect(afterBoot).toBe(expectPaintedDark(theme, systemDark));

        vi.resetModules();
        const { useThemeStore } = await import('../../stores/themeStore');
        await useThemeStore.persist.rehydrate();

        const state = useThemeStore.getState();
        // 坏值 ⇒ 商店回默认那一档（界面上亮起的也就是「跟随系统」）。
        expect(state.theme).toBe(theme === 'not-a-theme' ? DEFAULT_THEME : theme);
        expect(state.resolvedTheme === 'dark').toBe(afterBoot);
        expect(isDark()).toBe(afterBoot);
      }
    }
  });

  it('❻ 它必须是**同步的经典脚本**、在 <head> 里、排在样式与模块脚本之前', () => {
    const start = html.indexOf('/* THEME-BOOT-START');
    expect(start).toBeGreaterThan(-1);
    expect(start).toBeLessThan(html.indexOf('</head>'));

    // 它前面最近的那个开标签就是它自己的 <script>。
    const openTag = html.slice(0, start).lastIndexOf('<script');
    const tag = html.slice(openTag, start);
    // 模块脚本 / async / defer 都可能晚于第一次绘制。
    expect(tag).not.toMatch(/type=/);
    expect(tag).not.toMatch(/async/);
    expect(tag).not.toMatch(/defer/);
    expect(openTag).toBeLessThan(html.indexOf('<style>'));
    expect(openTag).toBeLessThan(html.indexOf('type="module"'));
  });
});
