/**
 * **唤醒名字的口径** —— 前端这一侧的那把尺。
 *
 * ## 为什么单独一个模块（而不是各写各的）
 *
 * ⚠️ 这一份与原生侧 `src-tauri/src/wake/core.rs` 的 `normalize_name` /
 * `WakeConfig` **逐条同源** ⇒ ⇒ 「设备页认得的名字」与「唤醒里认得的
 * 名字」是同一个 ⇒ ⇒ 会议那条线（名字只作语义线索）与唤醒这条线
 * （名字作关键词）**共用同一个名字**，不做成两套。
 *
 * ⚠️ **规则只有这一份** —— 归一（去空白／去标点／小写）在这里；
 * 原生侧有一份逐字同源的实现（Rust 那份是**判定**真正跑的地方，
 * 这一份是**前端展示与预检**用的）。
 *
 * ## 名字长什么样
 *
 * · **主名** —— 用户给的那个（默认「小夏」），≤ 8 字（与会议接入规格同一条）；
 * · **别名** —— 额外的候选词（用户可加）；
 * · **候选词** —— 主名 ＋ 别名（归一后去重）。
 */

/** **默认唤醒名** —— 与会议接入规格里的默认称呼**同一个字**。 */
export const DEFAULT_WAKE_NAME = '小夏';

/** **持久化键** —— 与原生侧 `core::PERSIST_KEY` 逐字相同。 */
export const WAKE_PERSIST_KEY = 'shadow.wake.v1';

/** **名字长度上限** —— 与会议接入规格同一条（≤ 8 字）。 */
export const MAX_WAKE_NAME_LEN = 8;

/** **候选词上限**。 */
export const MAX_WAKE_CANDIDATES = 8;

/**
 * **归一** —— 去空白、去标点、拉丁字母转小写；中日韩字保留。
 *
 * ⚠️ 与原生侧 `core::normalize_name` 逐条同源 ⇒ ⇒ 两边判得一样。
 */
export function normalizeWakeName(raw: string): string {
  let out = '';
  for (const ch of raw) {
    if (/\s/.test(ch)) continue;
    if (/[\p{L}\p{N}]/u.test(ch)) {
      out += ch.toLowerCase();
      continue;
    }
    // 其余（标点／符号）丢掉。
  }
  return out;
}

/**
 * **清洗一个词** —— 空 ⇒ `null`；超长 ⇒ 截断。
 */
export function sanitizeWakeName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return Array.from(trimmed).slice(0, MAX_WAKE_NAME_LEN).join('');
}

/**
 * **候选词** —— 主名 ＋ 别名（去重、截断、归一后仍然不同才算数）。
 *
 * ⚠️ **主名恒第一** ⇒ ⇒ 命中时回报的一定是用户写的那个主名（当它被叫到时）。
 */
export function buildWakeCandidates(name: string, aliases: string[]): string[] {
  const main = sanitizeWakeName(name) ?? DEFAULT_WAKE_NAME;
  const out: string[] = [main];
  for (const alias of aliases) {
    const clean = sanitizeWakeName(alias);
    if (!clean) continue;
    if (clean === main) continue;
    if (out.includes(clean)) continue;
    out.push(clean);
    if (out.length >= MAX_WAKE_CANDIDATES) break;
  }
  return out;
}

/**
 * **这句话里有没有唤醒名** —— 命中就返回**那个候选词**（原始写法）。
 *
 * ⚠️ 与原生侧 `core::match_transcript` 同规则：归一后**包含**即命中
 * ⇒ ⇒ 「小夏同学在吗」也算叫到它。
 */
export function matchWakeName(
  transcript: string,
  candidates: string[],
): string | null {
  const haystack = normalizeWakeName(transcript);
  if (!haystack) return null;
  for (const candidate of candidates) {
    const norm = normalizeWakeName(candidate);
    if (!norm) continue;
    if (haystack.includes(norm)) return candidate;
  }
  return null;
}
