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

  it('❹ 反色语义还在：--color-accent 是 light-dark(深, 浅)', () => {
    const d = describeShadowAstryxTheme();
    expect(d.accent).toContain('light-dark(');
    // 亮色那一端更暗、暗色那一端更亮 —— 逐字钉住上游的取值
    expect(d.accent).toContain('#1b1b1b');
    expect(d.accent).toContain('#f1f1f1');
  });
});
