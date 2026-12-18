import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInThisContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_THEME, THEME_STORAGE_KEY } from '../../stores/themeStore';

/**
 * **首帧主题引导**（`index.html` 里的内联脚本）—— 暗色用户每次启动先看到的
 * 那一帧不许是亮色页。
 *
 * ## 为什么要有它
 *
 * `.dark` 原来只由 `themeStore` 在水合时打到 `<html>` 上 ⇒ 而商店是 JS
 * ⇒ 第一次绘制早于它 ⇒ 暗色用户先看到约 300ms 的亮色页（白闪）。
 * ⇒ 在 `<head>` 最前面放一段**同步的经典脚本**，React 起来之前先把类打上。
 *
 * ## 钉五格
 *
 * ❶ 没存过 ⇒ 默认暗色；
 * ❷ 存了什么 ⇒ 照什么打（亮色不打、暗色打）；
 * ❸ 坏 JSON / 读不到 ⇒ **不炸**、保持默认；
 * ❹ **与商店同源** —— 键与默认值逐字相等，而且商店那边**用的就是**这两个常量
 *    （导出了却没接上 ＝ 灯没接线）；
 * ❺ 引导之后商店再水合，类**不翻面**（亮／暗各一遍）—— 两处若有分歧，
 *    用户看到的是「先按引导画、再按商店翻」。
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

describe('首帧主题引导（index.html 内联脚本）', () => {
  beforeEach(() => {
    document.documentElement.className = '';
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('❶ 什么都没存 ⇒ 默认暗色（类已在 <html> 上）', () => {
    runBoot();
    expect(isDark()).toBe(true);
  });

  it('❷ 存了什么 ⇒ 照什么打：亮色不打、暗色打', () => {
    localStorage.setItem('theme-storage', savedTheme('light'));
    runBoot();
    expect(isDark()).toBe(false);

    localStorage.setItem('theme-storage', savedTheme('dark'));
    runBoot();
    expect(isDark()).toBe(true);
  });

  it('❸ 存的是坏 JSON / localStorage 读不到 ⇒ 不炸、保持默认暗色', () => {
    localStorage.setItem('theme-storage', '{not json');
    expect(() => runBoot()).not.toThrow();
    expect(isDark()).toBe(true);

    document.documentElement.className = '';
    const getItem = vi
      .spyOn(window.localStorage, 'getItem')
      .mockImplementation(() => {
        throw new Error('SecurityError: The operation is insecure.');
      });
    expect(() => runBoot()).not.toThrow();
    expect(isDark()).toBe(true);
    // ⚠️ 替身必须**真的被走到** —— 否则「读不到也不炸」这句话根本没被考到
    // （顺手钉住：引导脚本读的就是那一个键）。
    expect(getItem).toHaveBeenCalledWith(THEME_STORAGE_KEY);
  });

  it('❹ 与商店同源：键与默认值逐字相等，而且商店**用的就是**这两个常量', () => {
    const script = bootScript();
    expect(script.match(/getItem\('([^']+)'\)/)?.[1]).toBe(THEME_STORAGE_KEY);
    expect(script.match(/var theme = '([^']+)'/)?.[1]).toBe(DEFAULT_THEME);

    // ⚠️ 认接线，不认词元 —— 常量导出了却没人用 ＝ 灯没接线。
    expect(storeSource).toMatch(/name:\s*THEME_STORAGE_KEY,/);
    expect(storeSource).toMatch(/theme:\s*DEFAULT_THEME,/);
  });

  it('❺ 引导之后商店再水合，类**不翻面**（亮／暗各一遍）', async () => {
    for (const theme of ['light', 'dark'] as const) {
      document.documentElement.className = '';
      localStorage.setItem('theme-storage', savedTheme(theme));
      runBoot();
      const afterBoot = isDark();
      expect(afterBoot).toBe(theme === 'dark');

      vi.resetModules();
      const { useThemeStore } = await import('../../stores/themeStore');
      await useThemeStore.persist.rehydrate();

      expect(useThemeStore.getState().theme).toBe(theme);
      expect(isDark()).toBe(afterBoot);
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
