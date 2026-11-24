import { describe, it, expect } from 'vitest';
import {
  parseLobeToolResult,
  UNRECOGNIZED_RESULT_SHAPE,
} from '../lobeToolResult';

/**
 * 叶区本地工具结果的**载荷解释器**。
 *
 * ⚠️ 这一份是**跨端契约**：端脑 `agent_loop.rs` 产出的形状
 * （成功 `{"ok":true,"output":…}`／失败 `{"ok":false,"error":"…"}`）
 * ⇒ ⇒ 界面必须逐字认它 ⇒ ⇒ 改了端脑那一侧，这里必须跟着改。
 */
describe('parseLobeToolResult —— 叶区本地工具结果的载荷', () => {
  it('成功：ok=true ⇒ ⇒ 输出原样带出来', () => {
    const payload = { ok: true, output: { content: [{ type: 'text', text: 'page body' }] } };
    const parsed = parseLobeToolResult(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    expect(parsed.output).toEqual(payload.output);
    expect(parsed.error).toBeUndefined();
  });

  it('失败：ok=false ⇒ ⇒ 原因**带出来**（不许空着）', () => {
    const parsed = parseLobeToolResult(JSON.stringify({ ok: false, error: 'the engine refused' }));
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe('the engine refused');
  });

  it('失败：ok=false 但没有原因 ⇒ ⇒ 给一句默认（**响亮**，不静默）', () => {
    const parsed = parseLobeToolResult(JSON.stringify({ ok: false }));
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBeTruthy();
    expect(parsed.error).not.toBe('');
  });

  it('形状不认识（没有 ok）⇒ ⇒ **判失败**（不许当成功）', () => {
    const parsed = parseLobeToolResult(JSON.stringify({ output: 'something' }));
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe(UNRECOGNIZED_RESULT_SHAPE);
  });

  it('坏 JSON／空串 ⇒ ⇒ 判失败（**响亮**）', () => {
    expect(parseLobeToolResult('not json at all').ok).toBe(false);
    expect(parseLobeToolResult('').ok).toBe(false);
    expect(parseLobeToolResult(undefined).ok).toBe(false);
    expect(parseLobeToolResult(undefined).error).toBe(UNRECOGNIZED_RESULT_SHAPE);
  });

  it('已经是对象（不是字符串）⇒ ⇒ 也认同一份形状', () => {
    const parsed = parseLobeToolResult({ ok: true, output: 42 });
    expect(parsed.ok).toBe(true);
    expect(parsed.output).toBe(42);
  });
});
