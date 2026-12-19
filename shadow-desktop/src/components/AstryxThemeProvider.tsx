import type { ReactNode } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { useThemeStore } from '../stores/themeStore';
import { shadowAstryxTheme } from '../styles/astryxTheme';

/**
 * astryx 主题层（B1，2026-11-27）。
 *
 * ## 它做两件事
 *
 * 1. **把主题 token 挂上去** —— `Theme` 在**根位置**（树里没有父 `Theme`）
 *    会把 `data-astryx-theme` 与 `data-theme` 同步到 `document.documentElement`
 *    ⇒ ⇒ astryx 的 `@scope (... to (...))` 规则才能命中**portal 里的**组件
 *    （对话框、toast 的视口都渲染在 root 之外）。
 * 2. **明暗跟随 Shadow 自己的开关** —— 直接读 `themeStore.resolvedTheme`
 *    （`'light' | 'dark'`，astryx 的 `ThemeMode` 逐字兼容）
 *    ⇒ ⇒ **只有一个明暗真相源**：用户的开关动一次，两套系统一起变。
 *
 * ## 为什么递「解析后」的那一档，而不是把 `'system'` 原样递给 astryx
 *
 * astryx 自己也认 `'system'`，但它的做法是**摘掉** `data-theme`、让根节点
 * 随系统 —— 那是**第二个**「系统 → 明暗」的解析者。本仓整条明暗链只认
 * `<html>` 上的 `.dark`（`themeStore` 一处解析、一处落笔）⇒ ⇒ 这里只递
 * **解析完**的那一档 ⇒ ⇒ 两套系统永远同档，不会各问各的、错开一帧。
 *
 * ## 为什么不放在 `App.tsx` 里
 *
 * `App.tsx` 顶层有 `<BrowserRouter>` 与一堆 effect；主题是**全局壳**，
 * 比路由更外一层。放 `main.tsx` 的根部（`ErrorBoundary` 之内、`App` 之外）
 * ⇒ ⇒ 将来 B2 换外壳、B4 换对话页都**不用再动这一处**。
 */
export function AstryxThemeProvider({ children }: { children: ReactNode }) {
  const mode = useThemeStore((s) => s.resolvedTheme);
  return (
    <Theme theme={shadowAstryxTheme} mode={mode}>
      {children}
    </Theme>
  );
}
