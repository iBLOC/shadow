import * as React from 'react';

/**
 * 浮层原语的**子元素扫描** —— 把「compound 形状」接到组件库原语上。
 *
 * ## 为什么需要这一层
 *
 * astryx 的 `Dialog` 是「**一个组件包住内容**」的形状：
 *   `<Dialog isOpen onOpenChange>{内容}</Dialog>`
 * 而本仓的调用点沿用的是 **Radix 形状**（shadcn 那套）：
 *   `<Dialog><DialogContent><DialogHeader><DialogTitle/></DialogHeader>…</DialogContent></Dialog>`
 *
 * ⇒ ⇒ 这一层负责把形状对上：**调用点零改动** ⇒ ⇒ 也就**不碰**三协议那一刀
 *   正在改的文件（src/lib/agui、src/lib/openui、src/lib/a2uiProtocol.ts、
 *   src/components/chat/{A2uiSurface,A2uiToolSurface,OpenUiSurface,toolPartTypes}.tsx、
 *   src/pages/ConversationPage.tsx）。
 *
 * ## 为什么是「扫描」而不是 context
 *
 * astryx 的 Dialog 在**它自己的 render 里**把内容当 children 收下 ⇒ ⇒
 * 触发器／标题／正文这些**子元素的 props** 在 Root 渲染时还拿不到（它们是
 * React element 的**描述符**，不是 DOM ⇒ ⇒ 没有时序问题）⇒ ⇒ 扫描是唯一
 * 能同步拿到它们的方式。
 *
 * ⚠️ **这一层是有约束的**：DialogContent 必须是 Root 的**直接子元素**
 * （本仓四个调用点都是）⇒ ⇒ 若哪天有人把它包进别的组件里，扫描会落空
 * ⇒ ⇒ 那种情况下对话框就没有内容 ⇒ ⇒ 静默坏掉 ⇒ ⇒ 判据测试盯着这一点。
 */

/** 在 children 里找出「类型正好是 type」的那个元素（找不到 ⇒ null）。 */
export { findChildByType } from './menu-adapter';

/**
 * **递归**找出后代里「类型正好是 type」的那个元素。
 *
 * ⚠️ 为什么需要递归：标题（DialogTitle）在 `DialogHeader` 里面，
 *   而 `DialogHeader` 在 `DialogContent` 里面 ⇒ ⇒ 只扫一层找不到
 *   ⇒ ⇒ 找不到 ⇒ ⇒ 对话框就没有可访问名（`aria-labelledby` 指空）。
 *
 * ⚠️ 深度上限 8 层 ⇒ ⇒ 防「循环引用」把栈打爆。
 */
export function findDescendantByType(
  children: React.ReactNode,
  type: unknown,
  depth = 0,
): React.ReactElement<any> | null {
  if (depth > 8) return null;
  const arr = React.Children.toArray(children);
  for (const child of arr) {
    if (!React.isValidElement(child)) continue;
    if (child.type === type) return child as React.ReactElement<any>;
    const nested = (child.props as { children?: React.ReactNode } | undefined)?.children;
    if (nested) {
      const hit = findDescendantByType(nested, type, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}
/**
 * Tailwind 的 `max-w-*` 刻度 → 宽度（rem）—— 对齐 Tailwind v4 的 max-width 刻度。
 */
const MAX_W_SCALE: Record<string, string> = {
  xs: '20rem',
  sm: '24rem',
  md: '28rem',
  lg: '32rem',
  xl: '36rem',
  '2xl': '42rem',
  '3xl': '48rem',
  '4xl': '56rem',
  '5xl': '64rem',
  '6xl': '72rem',
  '7xl': '80rem',
};

/**
 * **从调用点的 `max-w-*` 推出组件库的 width**。
 *
 * ⚠️ **为什么需要这一手**（2026-12-20 实测）：组件库的对话框按 **width**
 *   排版（它自己的默认是 400px）⇒ ⇒ 调用点原来写的 `max-w-lg`／
 *   `max-w-2xl`（Radix 那版是「宽度上限」）**对组件库那一族不生效**
 *   ⇒ ⇒ 不推的话，所有对话框一律 400px 宽 ⇒ ⇒ 调用点的尺寸意图全丢。
 *   ⇒ ⇒ 这里把刻度**翻译**过去（不是另写一套数值：刻度表就是 Tailwind
 *   自己的那一套）⇒ ⇒ 调用点**零改动**。
 *
 * ⚠️ 任意值（`max-w-[425px]`／`max-w-[min(480px,92vw)]`）也认。
 */
export function resolveOverlayWidth(className?: string): string | undefined {
  if (!className) return undefined;
  const arbitrary = className.match(/(?:^|\s)(?:[a-z]+:)*max-w-\[([^\]]+)\]/);
  if (arbitrary) {
    const raw = arbitrary[1].replace(/_/g, ' ').trim();
    return `min(${raw}, calc(100vw - 2rem))`;
  }
  const scale = className.match(/(?:^|\s)(?:[a-z]+:)*max-w-([a-z0-9]+)/);
  if (scale && MAX_W_SCALE[scale[1]]) {
    return `min(${MAX_W_SCALE[scale[1]]}, calc(100vw - 2rem))`;
  }
  return undefined;
}
