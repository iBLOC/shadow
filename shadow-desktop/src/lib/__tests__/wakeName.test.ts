import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WAKE_NAME,
  MAX_WAKE_CANDIDATES,
  MAX_WAKE_NAME_LEN,
  WAKE_PERSIST_KEY,
  buildWakeCandidates,
  matchWakeName,
  normalizeWakeName,
  sanitizeWakeName,
} from '../wakeName';

/**
 * **唤醒名字的口径 —— 前端这一侧**（2026-12-20）。
 *
 * ⚠️ 这一份与原生侧 `src-tauri/src/wake/core.rs` **逐条同源** ⇒ ⇒
 * 「设备页认得的名字」与「唤醒里认得的名字」是同一个
 * ⇒ ⇒ 会议那条线（名字作语义线索）与唤醒这条线（名字作关键词）
 * **共用同一个名字**，不做成两套。
 */
describe('唤醒名字的口径', () => {
  it('归一：去空白、去标点、拉丁字母小写；汉字留下', () => {
    expect(normalizeWakeName('Hey Shadow')).toBe('heyshadow');
    expect(normalizeWakeName('小 夏')).toBe('小夏');
    expect(normalizeWakeName('小夏！')).toBe('小夏');
    expect(normalizeWakeName('  你-好  ')).toBe('你好');
    expect(normalizeWakeName('')).toBe('');
  });

  it('名字留空 ⇒ 落回默认名（不是「空名字」状态）', () => {
    expect(sanitizeWakeName('   ')).toBeNull();
    expect(buildWakeCandidates('   ', [])).toEqual([DEFAULT_WAKE_NAME]);
  });

  it('超长截断到 8 字（与会议接入规格同一条）', () => {
    expect(sanitizeWakeName('一二三四五六七八九十')).toHaveLength(MAX_WAKE_NAME_LEN);
  });

  it('候选词：主名恒第一；别名去重；总数有上限', () => {
    const candidates = buildWakeCandidates('小夏', ['小夏', ' 小夏 ', '影', '小夏同学']);
    expect(candidates[0]).toBe('小夏');
    expect(candidates).toContain('影');
    expect(candidates.filter((c) => c === '小夏')).toHaveLength(1);

    const many = buildWakeCandidates('小夏', [
      '一', '二', '三', '四', '五', '六', '七', '八', '九',
    ]);
    expect(many.length).toBeLessThanOrEqual(MAX_WAKE_CANDIDATES);
  });

  it('命中：包含即命中（带空格标点也算）；未命中：null', () => {
    const candidates = buildWakeCandidates('小夏', ['影']);
    expect(matchWakeName('小夏，今天天气怎么样', candidates)).toBe('小夏');
    expect(matchWakeName('小 夏！', candidates)).toBe('小夏');
    expect(matchWakeName('喂，影在吗', candidates)).toBe('影');
    expect(matchWakeName('今天天气怎么样', candidates)).toBeNull();
  });

  it('持久化键与原生侧逐字相同', () => {
    expect(WAKE_PERSIST_KEY).toBe('shadow.wake.v1');
  });
});
