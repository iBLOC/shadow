/**
 * Shadow × astryx —— **主题层**（B1）
 *
 * ## 为什么是「继承 + 覆盖」而不是「用官方主题原样」
 *
 * 仓里有一条既有契约（`docs/superpowers/architecture/2026-10-29-shadow-visual-language.md`）：
 * **设计数值的唯一真相源是仓根 `design-tokens.json`**，两端由它投影。
 * 所以 astryx 只能当「组件词汇表 ＋ token 命名空间」，**不当数值来源**
 * ⇒ ⇒ 这里用 `defineTheme({ extends: neutralTheme, ... })` 把该改的改掉。
 *
 * ## 与上游同构的那一格（不用改）
 *
 * 上游 neutral 主题的 `--color-accent` 是 `light-dark(#1b1b1b, #f1f1f1)`
 * —— **暗色下近白、亮色下近黑** ⇒ ⇒ 与我们的硬规则②「**主色是反色**」
 * 逐字同构 ⇒ ⇒ 这一格**不需要覆盖**（B0 尖峰的暗/亮两张截图已实测坐实）。
 *
 * ## 为什么字体要覆盖
 *
 * 上游用 Figtree（不随包发字体文件）⇒ ⇒ 浏览器回落到系统字体栈。
 * 我们这边是**中文界面为主** ⇒ ⇒ 回退链里必须出现 CJK 字族，
 * 否则中文会落到某个奇怪的默认字体上（字形发虚／标点错位）。
 * `defineTheme` 的 `typography.fallbacks` **只在有 `family` 时才 build**
 * ⇒ ⇒ 所以这里直接覆盖 token（`--font-family-*`）而不是走 `typography`。
 */
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

/**
 * 中文优先的回退链 —— 与移动端 `font_stack.dart` 同一族口径
 * （系统字族优先，不引外部字体文件 ⇒ ⇒ 离线可用）。
 */
const CJK_FALLBACKS = [
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  '"PingFang SC"',
  '"Hiragino Sans GB"',
  '"Microsoft YaHei"',
  '"Noto Sans CJK SC"',
  '"Source Han Sans SC"',
  'Roboto',
  'Helvetica',
  'Arial',
  'sans-serif',
].join(', ');

const MONO_FALLBACKS = [
  'ui-monospace',
  '"SF Mono"',
  'Monaco',
  '"Cascadia Mono"',
  'Consolas',
  '"Liberation Mono"',
  '"Courier New"',
  'monospace',
].join(', ');

/** Shadow 的 astryx 主题 —— 继承 neutral，只覆盖字体栈。 */
export const shadowAstryxTheme = defineTheme({
  name: 'shadow',
  extends: neutralTheme,
  tokens: {
    // ⚠️ 这两个 token 是 astryx 组件真正会读的那两个（B0 尖峰里
    // Card/Button/ChatMessage 全部读 --font-family-body）。
    '--font-family-body': CJK_FALLBACKS,
    '--font-family-heading': CJK_FALLBACKS,
    '--font-family-code': MONO_FALLBACKS,
  },
});

/**
 * 主题对象的**形状自证** —— 给判据用（B1 那一格不碰 DOM 也能断言）。
 *
 * ⚠️ 为什么单独导一个函数而不是让判据直接读 `shadowAstryxTheme`：
 * `defineTheme` 的实现会**按输入重算** token 表（含继承链展开）⇒ ⇒
 * 「继承生效了没有」这件事只有**查展开后的 tokens** 才判得出来
 * （只判 `name === 'shadow'` 会被一个空壳定义骗过）。
 */
export function describeShadowAstryxTheme() {
  const tokens = shadowAstryxTheme.tokens ?? {};
  return {
    name: shadowAstryxTheme.name,
    fontBody: tokens['--font-family-body'] ?? '',
    fontCode: tokens['--font-family-code'] ?? '',
    /** 上游那一格（不覆盖）—— 判据用它钉「反色语义还在」。 */
    accent: tokens['--color-accent'] ?? '',
    /** 继承链展开的证据：上游给的一堆 token 必须还在。 */
    tokenCount: Object.keys(tokens).length,
    hasInheritedBackground: Boolean(tokens['--color-background-body']),
  };
}
