import { buildAguiUserContent } from './client';
import type { AguiInlineFile } from './client';
import type { AguiContentPart } from './types';

/**
 * 这个会话里**前面几轮**带过的图 ⇒ ⇒ 这一轮要再带一次的那些字节。
 *
 * ⚠️ **为什么有这一格**（2026-12-17 这一刀 · 桌面端那一半）：
 * 大脑那边的**对话史只有文字**（`HistoryTurn{role,text}`）⇒ ⇒ 用户上一轮发的那张
 * 图**不在下一轮的上下文里** ⇒ ⇒ 模型看不见它 ⇒ ⇒ 「图发出去了、对话里却没有」
 * ⇒ ⇒ **失败长得像成功**。
 *
 * ⚠️ **谁带**（这一条要说清）：**字节在资料库**（客户端归档时写的）⇒ ⇒ 大脑的会话
 * 记录**只记引用、不记字节** ⇒ ⇒ 下一轮要图 ⇒ ⇒ **得由客户端再带一次** ⇒ ⇒ 这一格
 * 就是那个「再带一次」。
 *
 * ⚠️ **桌面端这一格与移动端逐字同尺**（`lib/services/conversation_media.dart`）：
 * 只带图 ／ 排除本轮已经带过的那几张 ／ 份数与字节各一个预算 ／ 从近往远取。
 * ⇒ ⇒ 两端同一把尺 ⇒ ⇒ 不会出现「这一端放行、那一端截断」。
 */

/** 从资料库取回的一份字节（**注入** ⇒ ⇒ 判据不用真服务器）。 */
export interface CarriedImageBytes {
  bytes: Uint8Array;
  mime: string;
}

/** 按资料库引用取回字节（取不回来 ⇒ ⇒ 返回 null ⇒ ⇒ 跳过那一张）。 */
export type CarriedMediaFetcher = (artifactId: string) => Promise<CarriedImageBytes | null>;

/** 最多带几张图（**最近的**先留）。 */
export const DEFAULT_MAX_CARRIED_COUNT = 3;

/** 最多带多少**字节**（解码后；与大脑那一档、与移动端同一口径）。 */
export const DEFAULT_MAX_CARRIED_BYTES = 8 * 1024 * 1024;

export interface CarriedMediaOptions {
  /** 前面几轮带过的图（**按近→远**排 —— 调用方给顺序）。 */
  artifactIds: readonly string[];
  /** 这一轮已经带过的（不许再带一遍）。 */
  excludeArtifactIds?: readonly string[];
  /** 按引用取回字节。 */
  fetchBytes: CarriedMediaFetcher;
  /** 份数预算（默认 3）。 */
  maxCount?: number;
  /** 字节预算（默认 8MB）。 */
  maxBytes?: number;
}

/**
 * 前面几轮那几张图 ⇒ ⇒ 这一轮要一起带上的 AG-UI part。
 *
 * ⚠️ **只带图**：文本类附件是**内联进 prompt**的 ⇒ ⇒ 每一轮都带一遍 ⇒ ⇒ 上下文
 * 直接顶爆 ⇒ ⇒ 别的档不带走。
 *
 * ⚠️ **取不回来就跳过那一张**（不许因此把这一轮打死）⇒ ⇒ 但也不许静默当成功：
 * 调用方自己记一笔日志。
 *
 * ⚠️ **字节预算超了就停**（与移动端同一把尺：不是「只跳这一张、后面继续」）
 * ⇒ ⇒ 两端同一口径 ⇒ ⇒ 真机读数不会两端口径不一。
 */
export async function collectCarriedMedia(
  opts: CarriedMediaOptions,
): Promise<AguiContentPart[]> {
  const maxCount = opts.maxCount ?? DEFAULT_MAX_CARRIED_COUNT;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_CARRIED_BYTES;
  const exclude = new Set(opts.excludeArtifactIds ?? []);
  const files: AguiInlineFile[] = [];
  let bytes = 0;
  // ⚠️ **从近往远**（新的先留）—— 移动端那一档是 `_payloads.reversed`。
  for (const artifactId of opts.artifactIds) {
    if (files.length >= maxCount) break;
    if (!artifactId || exclude.has(artifactId)) continue;
    let fetched: CarriedImageBytes | null = null;
    try {
      fetched = await opts.fetchBytes(artifactId);
    } catch {
      fetched = null;
    }
    if (!fetched || !fetched.bytes || fetched.bytes.length === 0) continue;
    const mime = (fetched.mime || '').toLowerCase();
    if (!mime.startsWith('image/')) continue;
    const base64 = toBase64(fetched.bytes);
    const size = approxBytes(base64);
    if (bytes + size > maxBytes) break;
    bytes += size;
    // ⚠️ `unshift` ⇒ ⇒ 结果是**时间序**（老的在前）—— 与移动端 `out.insert(0, …)` 逐字同口径。
    files.unshift({ mediaType: mime, base64, artifactId });
  }
  return files.length > 0 ? buildAguiUserContent('', files) : [];
}

/**
 * 这个会话里**前面几轮**的图引用（**近→远**）。
 *
 * ⚠️ **只取 user 那一面**（助手的回合没有附件）⇒ ⇒ 也不取这一轮自己的那条
 * （那一轮的内容已经在请求里了）。
 */
export function priorImageArtifactIds(
  messages: readonly {
    id: string;
    role: string;
    attachments?: readonly { id: string; type?: string }[];
  }[],
  excludeMessageId?: string,
): string[] {
  const ids: string[] = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m || m.id === excludeMessageId) continue;
    if (m.role !== 'user') continue;
    for (const a of m.attachments ?? []) {
      if (!a || !a.id) continue;
      if (a.type && a.type !== 'image') continue;
      if (ids.includes(a.id)) continue;
      ids.push(a.id);
    }
  }
  return ids;
}

/** base64 长度 ⇒ ⇒ 约略的**解码后**字节数（与大脑那一档、移动端同一口径）。 */
export function approxBytes(base64: string): number {
  return Math.floor((base64.length / 4) * 3);
}

/** 字节 ⇒ ⇒ base64（**分块** ⇒ ⇒ 大图不许一把 `fromCharCode(...)` 撑爆调用栈）。 */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
