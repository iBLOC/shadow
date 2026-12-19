import { vi } from 'vitest';

/**
 * 「问系统」的那一串 —— 与 `src/stores/themeStore.ts` 的 `SYSTEM_DARK_QUERY`
 * 逐字相同。这里**不** import 商店（为了拿一个常量把商店建出来不值当）
 * ⇒ 判据里另有一格钉着两处逐字相等。
 */
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

type Listener = (event: { matches: boolean }) => void;

export interface SystemThemeStub {
  /** 系统翻面 —— 真浏览器会给**所有**监听者推一条 `change`。 */
  flipTo(prefersDark: boolean): void;
}

/**
 * 给 jsdom 装一个**可翻面**的系统明暗偏好。
 *
 * jsdom 里没有 `matchMedia` ⇒ 「跟随系统」这条链在判据里要么得有假系统，
 * 要么只能落到「问不到 ⇒ 按深色」那一档 —— 后者量不出「系统浅色时界面
 * 跟着变浅」。所以这里给一个能翻面的。
 *
 * ⚠️ 只有问到 [SYSTEM_DARK_QUERY] 那一串才回答偏好 —— 别的查询一律 `false`
 * ⇒ 商店/引导脚本要是把那一串抄错了，量到的就是「系统永远浅色」而不是恒真。
 */
export function stubSystemTheme(prefersDark: boolean): SystemThemeStub {
  const listeners = new Set<Listener>();
  const mql = {
    matches: prefersDark,
    media: SYSTEM_DARK_QUERY,
    onchange: null,
    addEventListener: (_type: string, listener: Listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: Listener) => {
      listeners.delete(listener);
    },
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) =>
      query === SYSTEM_DARK_QUERY
        ? mql
        : { ...mql, matches: false, media: query },
    ),
  });
  return {
    flipTo(dark: boolean) {
      mql.matches = dark;
      for (const listener of [...listeners]) listener({ matches: dark });
    },
  };
}

/** 环境里**没有** `matchMedia`（jsdom 的常态）—— 上一条判据装的替身要摘掉。 */
export function removeSystemTheme(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: undefined,
  });
}
