import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  TelencephalonClient,
  TelencephalonError,
  parseTelencephalonErrorCode,
} from '../telencephalonClient';

/**
 * **端脑那枚机器码活到客户端** —— 判据。
 *
 * ⚠️ 2026-12-02：端脑的错误体统一成自己的规范形状
 *    （`{"error":{code,message,details,hint}}`）⇒ ⇒ 客户端**按码分支**，
 *    不读文案 ⇒ ⇒ 这一条钉的是「码真的到了调用方手里」。
 *
 * ⚠️ **码不许被编出来** ⇒ ⇒ 解不出就是解不出（`undefined`）⇒ ⇒
 *    「没有机器码」与「机器码是 0」是**两件事**。
 */

/** 端脑的规范错误体（**真形状**，不是编的）。 */
const NEW_SHAPE = JSON.stringify({
  error: {
    code: 4040,
    message: 'Not found: no such entity',
    details: { upstream_code: 'not_found' },
  },
});

/** 老端脑的纯文本错误体 ⇒ ⇒ **解不出码**。 */
const OLD_SHAPE = JSON.stringify({ error: 'hippocampus backend not configured' });

describe('端脑的机器码：客户端这一跳不许把它压成文案', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('新形状 ⇒ 码解得出来（4040 ＝ 端脑的「没有」）', () => {
    expect(parseTelencephalonErrorCode(NEW_SHAPE)).toBe(4040);
  });

  it('老形状（纯文本错误体）⇒ 解不出 ⇒ **不许编一枚**', () => {
    const code = parseTelencephalonErrorCode(OLD_SHAPE);
    expect(code).toBeUndefined();
    expect(code).not.toBe(0);
  });

  it('非 JSON 的错误体 ⇒ 也不许编', () => {
    expect(parseTelencephalonErrorCode('boom')).toBeUndefined();
    expect(parseTelencephalonErrorCode('')).toBeUndefined();
    // ⚠️ 码必须是**数字** ⇒ ⇒ 字符串的码不算（那是老协议的形状）。
    expect(parseTelencephalonErrorCode(JSON.stringify({ error: { code: '4040' } }))).toBeUndefined();
  });

  it('异常对象上带着那枚码，而 body／message 逐字不变', () => {
    const message = `telencephalon 404: ${NEW_SHAPE}`;
    const err = new TelencephalonError(404, NEW_SHAPE, message);
    expect(err.code).toBe(4040);
    expect(err.status).toBe(404);
    expect(err.body).toBe(NEW_SHAPE);
    expect(err.message).toBe(message);
  });

  it('老端脑的回错 ⇒ 异常对象上的码是**空的**（不是 0）', () => {
    const err = new TelencephalonError(503, OLD_SHAPE, `telencephalon 503: ${OLD_SHAPE}`);
    expect(err.code).toBeUndefined();
    expect(err.code).not.toBe(0);
    expect(err.status).toBe(503);
  });

  it('**端到端**：记忆中心读面失败 ⇒ 调用方拿到端脑那枚码', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(NEW_SHAPE, { status: 404 })),
    );
    const c = new TelencephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    const err = await c.hippocampus.stats().catch((e) => e as TelencephalonError);
    expect(err).toBeInstanceOf(TelencephalonError);
    expect(err.code).toBe(4040);
    expect(err.status).toBe(404);
  });
});
