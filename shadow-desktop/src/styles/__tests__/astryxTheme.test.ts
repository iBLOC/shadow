import { describe, it, expect } from 'vitest';
import { describeShadowAstryxTheme, shadowAstryxTheme } from '../astryxTheme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

/**
 * B1 判据（2026-11-27）—— **主题层真接通了没有**。
 *
 * 这一族不碰 DOM：`defineTheme` 是纯函数，展开后的 token 表就是它的产出。
 *
 * ## 四格各钉一件事
 *
 * ❶ **名字** —— 我们真的定义了**自己的**主题（不是在用上游那个对象）。
 * ❷ **继承链展开** —— `extends: neutralTheme` 生效了（上游给的 token 还在）。
 *    只判 `name` 会被一个空壳定义骗过 ⇒ ⇒ **必须查展开后的 token 表**。
 * ❸ **CJK 回退链** —— 中文界面不能落到没有 CJK 字族的栈上。
 * ❹ **反色语义还在** —— `--color-accent` 沿上游的 `light-dark(深, 浅)`；
 *    这是我们「主色是反色」硬规则的库层依据，**不许被我们的覆盖弄丢**。
 */
describe('astryx 主题层（B1）', () => {
  it('❶ 定义的是我们自己的主题（name = shadow），不是直接拿上游那个对象', () => {
    const d = describeShadowAstryxTheme();
    expect(d.name).toBe('shadow');
    expect(shadowAstryxTheme).not.toBe(neutralTheme);
  });

  it('❷ 继承链真展开了：上游的 token 还在（不是空壳定义）', () => {
    const d = describeShadowAstryxTheme();
    expect(d.hasInheritedBackground).toBe(true);
    // 上游 neutral 展开后有一百多个 token ⇒ ⇒ 设一个保守下限：
    // 「至少 50 个」挡住「只挂了我覆盖那 3 个」这种空壳。
    expect(d.tokenCount).toBeGreaterThan(50);
  });

  it('❸ 字体栈带 CJK 回退（中文界面不会落到没有中文字族的栈上）', () => {
    const d = describeShadowAstryxTheme();
    expect(d.fontBody).toContain('PingFang SC');
    expect(d.fontBody).toContain('Microsoft YaHei');
    // 等宽那一格**不该**塞中文字族（代码块里中文按系统回退即可）
    expect(d.fontCode).toContain('monospace');
  });

  it('❹ 主题色那一格**只指**运行时，不自己给值（2026-12-25 跨端角色表改判）', () => {
    const d = describeShadowAstryxTheme();
    // ⚠️ 这一条**改判过**：原来钉的是「--color-accent 逐字等于上游的
    //   light-dark(#1b1b1b, #f1f1f1)」⇒ ⇒ 但 2026-12-25 的基准片实测坐实：
    //   astryx 主题层会**在自己的 wrapper 上再声明一遍**这些槽 ⇒ ⇒ 它声明的
    //   上游中性色会**盖住**写在 <html> 上的运行时值 ⇒ ⇒ 用户选的主题色
    //   **根本没进到 astryx 组件里**（那一格一直显示 #1b1b1b）。
    //   ⇒ ⇒ 现在主题层只**指**运行时那一格；「主色是反色」的语义搬到了
    //   运行时（themeStore 的 deriveAccentTones 两档）。
    expect(d.accentPointsToRuntime).toBe(true);
    expect(d.accent).toContain(d.accentRuntimeVar);
    // 主题层**不许**再自己声明这一格的值 ⇒ ⇒ 断言它不是上游那串字面量。
    expect(d.accent).not.toContain('#1b1b1b');
    expect(d.accent).not.toContain('#f1f1f1');
  });

  it('❺ 基线角色集在主题层里逐槽显式注入（跨端角色表的「注入集合 ⊇ 基线角色集」）', () => {
    const d = describeShadowAstryxTheme();
    // 11 格：表面 3 ＋ 文本 3 ＋ 边框 2 ＋ 状态 3（accent 三槽走运行时，另算）
    expect(d.injectedRoleCount).toBe(11);
  });
});
