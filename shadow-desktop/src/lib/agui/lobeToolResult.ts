/**
 * 叶区**自己**跑的工具结果 —— 载荷的**唯一**解释器。
 *
 * ⚠️ **为什么要有这一份**：端脑的 AG-UI 面把「lobe 本地工具的结果」发成
 * `CUSTOM(name=telencephalon_tool_result)`，而它的 `value.result` 是**一串
 * JSON**：
 *   成功 ⇒ `{"ok":true,"output":…}`
 *   失败 ⇒ `{"ok":false,"error":"…"}`
 * ⇒ ⇒ **界面必须认这两个字段**，才画得出对的那张卡（成功＝绿，失败＝红）。
 *
 * ⚠️ **形状不认识 ⇒ 判失败**（不许当成功）：`ok` 字段不在 ⇒ ⇒ 这份结果
 * 我们**读不懂** ⇒ ⇒ 说它成功就是**赌** ⇒ ⇒ 那正是「失败长得像成功」。
 *
 * ⚠️ **这一份是**跨端契约**：端脑 `agent_loop.rs` 产出的形状改了，
 * 这里必须跟着改 ⇒ ⇒ 两端（桌面端／移动端）**逐字**对齐同一份口径。
 */

export interface LobeToolResult {
  /** 工具成功了吗？ */
  ok: boolean;
  /** 成功时的输出（端脑给的那一份，原样，不解释、不改写）。 */
  output?: unknown;
  /** 失败时的原因（**响亮**：不许空着）。 */
  error?: string;
}

/** 认不出形状时用的那一句（**出声**，不静默）。 */
export const UNRECOGNIZED_RESULT_SHAPE = 'unrecognized tool result shape';

/**
 * 把端脑给的那份载荷解析成「成功／失败 ＋ 内容」。
 *
 * ⚠️ 载荷可能是**字符串**（端脑发的是一串 JSON）⇒ ⇒ 也可能已经是对象
 * ⇒ ⇒ 两种都认 ⇒ ⇒ 但**只认一种形状**（带 `ok` 的那个）。
 */
export function parseLobeToolResult(raw: unknown): LobeToolResult {
  const payload = toPayload(raw);
  if (!payload) return { ok: false, error: UNRECOGNIZED_RESULT_SHAPE };
  if (payload.ok === true) return { ok: true, output: payload.output };
  if (payload.ok === false) {
    const err = payload.error;
    return {
      ok: false,
      error:
        typeof err === 'string' && err.trim() ? err : 'the tool reported a failure',
    };
  }
  // ⚠️ `ok` 不在 ⇒ ⇒ 形状不认识 ⇒ ⇒ **不许**当成功。
  return { ok: false, error: UNRECOGNIZED_RESULT_SHAPE };
}

/** 载荷 → 一个对象；认不出来就 `null`（**响亮**，不返回半个对象）。 */
function toPayload(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return isRecord(raw) ? raw : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
