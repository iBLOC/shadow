import { describe, it, expect } from 'vitest';

import {
  DEFAULT_RENDER_TIER,
  HISTORY_RENDER_TIER,
  RENDER_TIERS,
  allowsProgramSurface,
  effectiveRenderTier,
  injectsOpenUiInstruction,
  isRenderTier,
  normalizeRenderTier,
} from '../renderTier';

/**
 * 「默认渲染档」的**枚举面** —— 判据钉的是：
 *
 * · 枚举**只有三格**（A2UI 不进这个枚举）；
 * · 默认值**收在单一常量**里（翻它只改一处）；
 * · 临时覆盖**优先于**默认档；
 * · 注入与渲染**按档位**分岔（text 是旁路）。
 */
describe('默认渲染档 —— 枚举面', () => {
  it('枚举只有 auto｜openui｜text 三格（A2UI 不在里面）', () => {
    expect([...RENDER_TIERS]).toEqual(['auto', 'openui', 'text']);
    // ⚠ A2UI 是**脑经 AG-UI activity 主动画的**（占气泡下那一条）
    // ⇒ ⇒ 它不是正文的呈现方式 ⇒ ⇒ 「默认」对它无语义 ⇒ ⇒ 不许进枚举。
    expect(isRenderTier('a2ui')).toBe(false);
  });

  it('默认值收在**单一常量**里（翻它只改一处）', () => {
    // ⚠ 2026-12-24 19:3x 用户逐字「可以默认openui」⇒ ⇒ 默认值＝openui。
    expect(DEFAULT_RENDER_TIER).toBe('openui');
    // ⚠ **历史消息那一格独立于默认值** ⇒ ⇒ 默认值**已经**翻成 openui 之后
    // ⇒ ⇒ 盘上的老消息**仍然**按今天的行为画（不许观感突变）。
    expect(HISTORY_RENDER_TIER).toBe('auto');
  });

  it('不认识的值一律回落默认值（老数据缺字段 ⇒ 不许读到 undefined）', () => {
    expect(normalizeRenderTier(undefined)).toBe(DEFAULT_RENDER_TIER);
    expect(normalizeRenderTier(null)).toBe(DEFAULT_RENDER_TIER);
    expect(normalizeRenderTier('nope')).toBe(DEFAULT_RENDER_TIER);
    expect(normalizeRenderTier(42)).toBe(DEFAULT_RENDER_TIER);
    expect(normalizeRenderTier('openui')).toBe('openui');
    expect(normalizeRenderTier('text')).toBe('text');
  });

  it('临时覆盖**优先于**默认档（没有覆盖才跟默认档走）', () => {
    expect(effectiveRenderTier('auto', null)).toBe('auto');
    expect(effectiveRenderTier('auto', undefined)).toBe('auto');
    expect(effectiveRenderTier('auto', 'text')).toBe('text');
    expect(effectiveRenderTier('openui', 'text')).toBe('text');
    expect(effectiveRenderTier('openui', 'auto')).toBe('auto');
  });

  it('注入：**只有** openui 档注入官方规则（auto 与 text 都不注入）', () => {
    expect(injectsOpenUiInstruction('openui')).toBe(true);
    expect(injectsOpenUiInstruction('auto')).toBe(false);
    expect(injectsOpenUiInstruction('text')).toBe(false);
  });

  it('渲染：**text 档是旁路**（程序不画成面）；其余两档照画', () => {
    expect(allowsProgramSurface('text')).toBe(false);
    expect(allowsProgramSurface('auto')).toBe(true);
    expect(allowsProgramSurface('openui')).toBe(true);
  });
});
