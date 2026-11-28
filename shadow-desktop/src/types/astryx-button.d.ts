/**
 * astryx Button 的原生 `disabled` 扩展（2026-11-28）。
 *
 * ⚠️ **为什么要这一格** —— astryx 自己的 disabled 语义是
 * `isDisabled` ⇒ `aria-disabled` ＋ 点击拦截；**原生 `disabled` 属性**
 * （表单里 Enter 不再提交、CSS `:disabled` 生效、`toBeDisabled` 判据认它）
 * 它不声明。我们的 Button wrapper 两个都递（运行时已验证透传到元素）⇒
 * DOM 语义与迁移前一致。这一格就是把那格透传写进类型。
 */
import '@astryxdesign/core/Button';

declare module '@astryxdesign/core/Button' {
  // eslint-disable-next-line @typescript-eslint/no-empty-interface
  interface ButtonProps {
    disabled?: boolean;
  }
}
