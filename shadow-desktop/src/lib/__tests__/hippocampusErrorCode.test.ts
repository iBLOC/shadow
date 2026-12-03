import { describe, it, expect } from 'vitest';
import {
  parseHippocampusErrorCode,
  hippocampusFailureKind,
} from '../hippocampusErrorCode';

/**
 * **海马体那族机器码** —— 判据。
 *
 * ⚠️ 这一族是**字符串码**（海马体自己的码空间）⇒ ⇒ 与端脑面的**数字码**
 *    是**两套** ⇒ ⇒ 不许互相冒充 ⇒ ⇒ 这里钉的是海马体这一套。
 */

describe('海马体那族机器码：客户端这一跳不许把它压成文案', () => {
  it('海马体面的失败体 ⇒ 族码解得出来（顶层 code）', () => {
    const body = JSON.stringify({ code: 'not_found', message: 'Not found: no such entity' });
    expect(parseHippocampusErrorCode(body)).toBe('not_found');
  });

  it('端脑面的形状解不出 ⇒ **不许冒充成海马体的码**', () => {
    // ⚠️ 端脑面的 code 是**数字**而且嵌在 error 下 ⇒ ⇒ 这一族解不出。
    expect(parseHippocampusErrorCode(JSON.stringify({ error: { code: 4040 } }))).toBeUndefined();
  });

  it('纯文本／非 JSON／空体 ⇒ 解不出 ⇒ **不许编一枚**', () => {
    expect(parseHippocampusErrorCode('boom')).toBeUndefined();
    expect(parseHippocampusErrorCode('')).toBeUndefined();
    expect(parseHippocampusErrorCode(JSON.stringify({ error: 'hippocampus backend not configured' }))).toBeUndefined();
    // ⚠️ 码必须是**非空字符串** ⇒ ⇒ 空串不算码。
    expect(parseHippocampusErrorCode(JSON.stringify({ code: '' }))).toBeUndefined();
  });

  it('族码 ⇒ 界面那一格（「没有」「没配」「不成立」「重了」「坏了」不是一件事）', () => {
    expect(hippocampusFailureKind('config_error')).toBe('notConfigured');
    expect(hippocampusFailureKind('not_found')).toBe('notFound');
    expect(hippocampusFailureKind('blob_not_found')).toBe('notFound');
    expect(hippocampusFailureKind('invalid_input')).toBe('invalidInput');
    expect(hippocampusFailureKind('already_exists')).toBe('conflict');
    expect(hippocampusFailureKind('storage_error')).toBe('serverError');
  });

  it('压根没有码 ⇒ ⇒ 没有族（null）；有码但不认识 ⇒ ⇒ 归到 unknown', () => {
    // ⚠️ **两件事分得开**（2026-12-03 收口）—— 「**压根没有码**」
    //   （undefined／null）⇒ ⇒ 按那道**下沉**的守卫（`if (!code) return null;`）
    //   ⇒ ⇒ **没有族**（null）⇒ ⇒ 「没起」与「没有」分得开；
    //   而「**有码、但这一族不认识**」⇒ ⇒ 归到 `unknown`
    //   ⇒ ⇒ 不许说成某一族。
    expect(hippocampusFailureKind(undefined)).toBeNull();
    expect(hippocampusFailureKind(null)).toBeNull();
    expect(hippocampusFailureKind('brand_new_family_from_the_future')).toBe('unknown');
  });
});
