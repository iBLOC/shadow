/**
 * **海马体那一族**的机器码 —— 客户端这一跳解得出来。
 *
 * ⚠️⚠️ **为什么它和 `telencephalonClient` 那套不是同一个东西**（2026-12-02）：
 *   · **端脑面**（`/api/telencephalon/*`）的失败体是
 *     `{"error":{"code":4040,"message":"…"}}` ⇒ ⇒ **数字码**（端脑自己的码空间）；
 *   · **海马体面**（`/hippocampus/*`）的失败体是
 *     `{"code":"not_found","message":"…"}` ⇒ ⇒ **字符串族码**（海马体自己的）。
 *   ⇒ ⇒ 两个码空间**不许互相冒充** ⇒ ⇒ 两套解析**分开放**，各自说清是哪一面。
 *
 * ⚠️ **码不是文案** —— 文案会改，码是契约 ⇒ ⇒ 调用方**按族分支**。
 */

/**
 * 从海马体的错误体里解出那枚**族码**。
 *
 * ⚠️ **解不出就返回 `undefined`** ⇒ ⇒ **不许编**一枚 ⇒ ⇒
 *    「没有机器码」与「机器码是空串」是**两件事**。
 * ⚠️ **老形状也认**：`{"error":"<纯文本>"}` ⇒ ⇒ 解不出 ⇒ ⇒ `undefined`
 * ⇒ ⇒ 那不是失败，是「这台大脑还没升级」。
 */
export function parseHippocampusErrorCode(body: string): string | undefined {
  if (!body) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const code = (parsed as { code?: unknown }).code;
  if (typeof code !== 'string' || code.length === 0) return undefined;
  return code;
}

/**
 * 界面那一格：**族** ⇒ ⇒ 「没有」「没配」「不成立」「重了」「坏了」不是一件事。
 *
 * ⚠️ 族码表与海马体 core 的 `ErrorCode::as_str()` **逐字一致**（那是一张表，
 *    只此一份）⇒ ⇒ 这里**不抄第二份码表**，只把族**归类**给界面。
 */
import type { FailureKind } from './failureKind';
export type { FailureKind };

/** 族码 ⇒ 界面那一格。解不出／不认识 ⇒ ⇒ `unknown`（「读不到」，不撒谎）。 */
export function hippocampusFailureKind(code?: string | null): FailureKind | null {
  // ⚠️⚠️ **没有码 ⇒ ⇒ 没有族**（守卫**下沉**到这里）——
  // 以前这道守卫在**界面层**（每个面各写一遍）⇒ ⇒ 三份实现 ⇒ ⇒ 漂了没人知道
  // ⇒ ⇒ 规矩：**守卫只有一处** ⇒ ⇒ 就在这里（码 ⇒ 族的那一层）。
  if (!code) return null;
  switch (code) {
    case 'config_error':
      return 'notConfigured';
    case 'not_found':
    case 'blob_not_found':
      return 'notFound';
    case 'invalid_input':
    case 'blob_invalid_config':
      return 'invalidInput';
    case 'already_exists':
      return 'conflict';
    case 'storage_error':
    case 'llm_error':
    case 'embedding_error':
    case 'rerank_error':
    case 'session_error':
    case 'extraction_error':
    case 'parse_error':
    case 'blob_permission_denied':
      return 'serverError';
    default:
      return 'unknown';
  }
}
