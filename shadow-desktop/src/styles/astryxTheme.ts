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
 * ## ⚠️ 2026-12-25（跨端 astryx 角色表那一刀）：**「主色是反色」搬了家**
 *
 * 上游 neutral 主题的 `--color-accent` 是 `light-dark(#1b1b1b, #f1f1f1)`
 * —— 暗色下近白、亮色下近黑 —— 与我们的硬规则②「**主色是反色**」同构。
 *
 * **但这一格现在不能留上游的**：astyx 主题层会**在自己的 wrapper 上再声明一遍**
 * 这些槽 ⇒ ⇒ 主题层声明的值会**盖住**写在 `<html>` 上的运行时值 ⇒ ⇒ 用户选的
 * 主题色（`themeStore.applyAppearance()` 写的那三槽）**根本进不到 astryx 组件里**
 * （2026-12-25 的基准片实测坐实：桌面端那一格一直是上游中性色 #1b1b1b）。
 *
 * ⇒ ⇒ 修法＝**主题层不自己给值，只指**运行时那一格：
 *   `--color-accent: var(--shadow-accent-tone)`，
 *   运行时（`themeStore.ts`）把 `light-dark(lightTone, darkTone)` 写进
 *   `--shadow-accent-tone` ⇒ ⇒ 「主色是反色」的语义**仍然在**（那对色调就是
 *   `deriveAccentTones` 派生的反色档）⇒ ⇒ 但取值的**唯一出处**换成了运行时。
 *
 * ⚠️ 变量名带 `shadow-` 前缀（不是 `--color-*`）⇒ ⇒ 主题层不会重声明它 ⇒ ⇒
 *   继承链能通到 `<html>` 上的内联值 ⇒ ⇒ 谁声明谁赢都指向同一处。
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

    // ⚠️⚠️ **2026-12-16：阴影别名的落点 —— 把 astryx 的阴影命名空间接成
    //   我们 elevation 令牌的「别名」，而不是第二套真相源。**
    //
    //   **问题**：astryx 的浮层（DropdownMenu / ContextMenu / Dialog / Card…）
    //   走它**自己**的 `--shadow-low / --shadow-med / --shadow-high`
    //   （实读：`@astryxdesign/core/dist/astryx.css` 里
    //   `box-shadow: var(--shadow-med)` 等 8 处；
    //   取值定义在 `@astryxdesign/theme-neutral/dist/theme.css:289-291`）
    //   ⇒ ⇒ 那些值是 neutral 主题**写死的 oklch 阴影** ⇒ ⇒ 与本仓
    //   「阴影一律走 `--shadow-elevation-*`（design-tokens.json 生成）」的
    //   硬规矩**并存两套真相源** ⇒ ⇒ 改了一处另一处不动 ⇒ ⇒ 又是一刀刀补。
    //
    //   **修法**：在这个主题对象里把这三个 token **改写成别名** ⇒ ⇒
    //   astryx 组件的阴影**从此由我们的 elevation 令牌算出来**
    //   ⇒ ⇒ 真相源回到唯一一处（design-tokens.json），
    //   而 astryx 那套命名空间降级为「**引用**」而不是「**来源**」。
    //
    //   **为什么放在这里**：这个主题对象是 astryx token 命名空间的**边界**
    //   （Theme provider 把它的 token 以 `[data-astryx-theme="shadow"]`
    //   注入）⇒ ⇒ 别名落在这一层 ⇒ ⇒ 组件层与 CSS 层都读同一份。
    //
    //   ⚠️ 明暗两套：`--shadow-elevation-*` 在 tokens.css 里是
    //   `:root`（亮）与 `.dark`（暗）两份 ⇒ ⇒ 别名自动跟着明暗走
    //   ⇒ ⇒ 不需要在这里再分两套。
    // ⚠️⚠️ **2026-12-17（菜单整体重建那一刀）：浮层底色接到我们的令牌**
    //   astryx 的菜单面（右键菜单／子菜单）底色读 --color-background-popover
    //   （上游 neutral 把浅色档与深色档**都写死** ⇒ ⇒ 暗色下那一档是
    //   rgb(27,27,27) ⇒ ⇒ 与本仓 --popover（暗色 240 5.6% 7.1% ＝ rgb(18,18,20)）**不是同一个色**
    //   ⇒ ⇒ 同一个界面里两种菜单底色不同 ⇒ ⇒ 菜单看起来像两套东西。
    //   ⇒ ⇒ 这里把它改写成**我们**的 --popover ⇒ ⇒ 底色只有一处真相源。
    //   ⚠️ 不用 light-dark()：我们的明暗两套本来就由 .dark 类上的令牌分着。
    '--color-background-popover': 'hsl(var(--popover))',
    // ⚠️⚠️ **2026-12-20（组件库统一那一刀）**：astryx 的 Dialog（以及其它
    //   「表面」型原语）读的是 `--color-background-surface` ⇒ ⇒ 组件库主题
    //   自己那档是 neutral 主题写死的 oklch ⇒ ⇒ 与本仓 --background 不是同一个
    //   色 ⇒ ⇒ 同一个界面里两种表面底色不同 ⇒ ⇒ 这里把它改写成**我们**的
    //   --background ⇒ ⇒ 底色只有一处真相源（与 --color-background-popover 同法）。
    '--color-background-surface': 'hsl(var(--background))',
    // ⚠️⚠️ **2026-12-25（跨端 astryx 角色表那一刀）：基线角色集在两端都要**
    //   **显式注入**。
    //
    //   上游 neutral 主题给的这些值（body #f1f1f1／card #ffffff／text #000000／
    //   border 8% 黑／success #198100…）**不是本仓的设计数值** ⇒ ⇒ 同一个界面里
    //   astryx 控件与 shad 控件会是两套颜色 ⇒ ⇒ 这里把基线角色集逐槽改写成
    //   design-tokens.json 的投影（tokens.css 的具名槽）⇒ ⇒ 两端取同一值。
    //   ⚠️ 具名槽是**唯一真源的投影**，不是抄值 ⇒ ⇒ 改 design-tokens.json 两端一起动。
    '--color-background-body': 'hsl(var(--background))',
    // ⚠️⚠️ **2026-12-25（跨端 astryx 角色表那一刀）查出来的真 bug**：
    //   astryx 主题层会**在自己的 wrapper 上再声明一遍**这些槽（@scope 规则）
    //   ⇒ ⇒ 它声明的值会**盖住**写在 <html> 上的运行时值（内联样式继承下来的）
    //   ⇒ ⇒ 桌面端 astryx 组件的主题色一直是**上游中性色**（#1b1b1b），
    //      用户选的主题色**根本没进到 astryx 组件里**（2026-11-28 那一刀想接的
    //      就是这件事，被主题层悄悄吃掉了）。
    //   修法：**主题层不自己给值，只指**运行时那一格 ⇒ ⇒ 谁声明谁赢都指向同一处。
    //   ⚠️ 变量名带 shadow- 前缀（不是 --color-*）⇒ ⇒ 主题层不会重声明它 ⇒ ⇒
    //   继承链能通到 <html> 上的内联值。
    '--color-accent': 'var(--shadow-accent-tone)',
    '--color-on-accent': 'var(--shadow-accent-tone-fg)',
    '--color-accent-muted': 'var(--shadow-accent-soft)',
    '--color-background-card': 'hsl(var(--card))',
    '--color-background-muted': 'hsl(var(--muted))',
    '--color-text-primary': 'hsl(var(--foreground))',
    '--color-text-secondary': 'hsl(var(--muted-foreground))',
    '--color-text-disabled': 'hsl(var(--text-disabled))',
    '--color-border': 'hsl(var(--border))',
    '--color-border-emphasized': 'hsl(var(--border-strong))',
    '--color-success': 'hsl(var(--success))',
    '--color-warning': 'hsl(var(--warning))',
    '--color-error': 'hsl(var(--destructive))',
    '--shadow-low': 'var(--shadow-elevation-sm)',
    '--shadow-med': 'var(--shadow-elevation-md)',
    '--shadow-high': 'var(--shadow-elevation-lg)',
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
    /**
     * 主题色那一格 —— ⚠️ 2026-12-25 起**不再**是上游的 `light-dark(#1b1b1b,#f1f1f1)`
     * （那一格会被主题层重新声明 ⇒ ⇒ 盖住运行时的用户主题色）⇒ ⇒ 现在它
     * **指**运行时那一格：`var(--shadow-accent-tone)`。
     * 「主色是反色」的语义搬到了运行时（`deriveAccentTones` 派生的两档）。
     */
    accent: tokens['--color-accent'] ?? '',
    /** 主题层是不是**只指**运行时那一格（不许自己给值 ⇒ 不许盖住用户主题色）。 */
    accentPointsToRuntime: (tokens['--color-accent'] ?? '').includes('--shadow-accent-tone'),
    /** 运行时那一格的变量名（主题层与运行时层必须对得上）。 */
    accentRuntimeVar: '--shadow-accent-tone',
    /** 基线角色集在主题层里的注入格数（跨端角色表那一刀加的）。 */
    injectedRoleCount: [
      '--color-background-body',
      '--color-background-card',
      '--color-background-muted',
      '--color-text-primary',
      '--color-text-secondary',
      '--color-text-disabled',
      '--color-border',
      '--color-border-emphasized',
      '--color-success',
      '--color-warning',
      '--color-error',
    ].filter((name) => Boolean(tokens[name])).length,
    /** 继承链展开的证据：上游给的一堆 token 必须还在。 */
    tokenCount: Object.keys(tokens).length,
    hasInheritedBackground: Boolean(tokens['--color-background-body']),
  };
}
