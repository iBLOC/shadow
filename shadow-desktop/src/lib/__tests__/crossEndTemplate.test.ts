import { describe, it, expect } from 'vitest';
import { fillCrossEndTemplate } from '../crossEndTemplate';

describe('跨端文案模板 —— 单括号（Flutter ARB 的写法）', () => {
  it('换掉 {count}', () => {
    expect(fillCrossEndTemplate('已选 {count} 条', { count: 3 })).toBe('已选 3 条');
  });

  it('换掉 {error}', () => {
    expect(fillCrossEndTemplate('历史没取到：{error}', { error: 'boom' })).toBe(
      '历史没取到：boom',
    );
  });

  it('同一处出现多次 ⇒ 全换', () => {
    expect(fillCrossEndTemplate('{a}-{a}', { a: 'x' })).toBe('x-x');
  });

  it('模板里没有那个占位符 ⇒ 原样（不许凭空造字）', () => {
    expect(fillCrossEndTemplate('没有占位符', { count: 3 })).toBe('没有占位符');
  });
});
