/**
 * 持久化里的 Map/Set 往返 —— 这一族判据的源码侧工具。
 * ============================================================================
 *
 * ## 它补的是哪一格（真机读数 2026-12-20）
 *
 * ⚠️ zustand 的 `persist` 走 JSON ⇒ ⇒ `JSON.stringify(new Map())` ＝ **`{}`**
 * ⇒ ⇒ 重启后再读回来，那个字段是个**普通对象**（不是 Map）
 * ⇒ ⇒ `state.available.values()` 抛
 * `TypeError: t.available.values is not a function`
 * ⇒ ⇒ 真机现场：已装包（2026-12-19 15:52 那一版）崩在**设置页 → 视频**分区，
 *    WebView2 的 localStorage 里那份载荷逐字是
 *    `{"catalog":[],"activeId":null,"available":{},…}` ⇒ ⇒ **`available` 已经是 `{}`**。
 *
 * ## 三条纪律
 *   ① **存**的时候按 entries 存（Map ⇒ `[[k,v],…]`），**读**的时候按 entries 还原；
 *   ② **读**必须容忍**旧载荷**（已经被 JSON 化成 `{}` 的）⇒ ⇒ 读侧不许抛；
 *   ③ **界面不许裸调 `.values()`** ⇒ ⇒ 走 `readMap()`（形状不对就说真话，不静默当空）。
 */

/** 读出来是什么形状 —— 用于「说真话」：形状不对要说出来，不许静默当成「没有设备」。 */
export type MapShape =
  /** 内存里的真 Map（预期形状）。 */
  | 'map'
  /** entries 数组（`[[k,v],…]`）—— 落盘后的合法形状。 */
  | 'entries'
  /** 普通对象 —— 旧载荷的形状（Map 被 JSON 化成 `{}`）。 */
  | 'object'
  /** 没有这一段（字段不存在）。 */
  | 'missing'
  /** 说不清是什么。 */
  | 'other';

export interface MapRead<T> {
  /** 读出来的值（永远是一个数组 ⇒ ⇒ 调用点不会因为形状不对而炸）。 */
  values: T[];
  /** 形状是什么。 */
  shape: MapShape;
  /** 形状是不是预期的那个（`map`）—— 不是 ⇒ ⇒ 界面要说真话。 */
  ok: boolean;
}

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

/**
 * 容错读 —— **永不抛**。
 *
 * ⚠️ 为什么不能直接 `raw.values()`：形状不对（旧载荷的 `{}`）⇒ ⇒
 * `TypeError: … .values is not a function` ⇒ ⇒ React 渲染期抛 ⇒ ⇒
 * 整个界面被错误覆盖（真机 2026-12-20 的那份崩溃）。
 */
export function readMap<T>(raw: unknown): MapRead<T> {
  if (raw instanceof Map) {
    return { values: Array.from(raw.values()) as T[], shape: 'map', ok: true };
  }
  if (Array.isArray(raw)) {
    const values: T[] = [];
    for (const item of raw) {
      if (Array.isArray(item) && item.length >= 2) values.push(item[1] as T);
    }
    return { values, shape: 'entries', ok: false };
  }
  if (isPlainObject(raw)) {
    // ⚠️ 旧载荷：Map 被 JSON 化成 `{}` ⇒ ⇒ 这里读出来是空表（不猜、不编设备）。
    return { values: Object.values(raw) as T[], shape: 'object', ok: false };
  }
  if (raw === undefined || raw === null) {
    return { values: [], shape: 'missing', ok: false };
  }
  return { values: [], shape: 'other', ok: false };
}

/**
 * 归一成 Map —— **永不抛**。
 *
 * · 已经是 Map ⇒ ⇒ 原样返回；
 * · entries 数组 ⇒ ⇒ 按 entries 建表；
 * · 普通对象（旧载荷）⇒ ⇒ 按键值建表（`{}` ⇒ ⇒ 空表）；
 * · 其它 ⇒ ⇒ 空表。
 */
export function toMap<T>(raw: unknown): Map<string, T> {
  if (raw instanceof Map) return raw as Map<string, T>;
  const out = new Map<string, T>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (Array.isArray(item) && item.length >= 2) out.set(String(item[0]), item[1] as T);
    }
    return out;
  }
  if (isPlainObject(raw)) {
    for (const [k, v] of Object.entries(raw)) out.set(String(k), v as T);
  }
  return out;
}

/**
 * 落盘形状 —— **永远是 entries 数组**（不是 `{}`）。
 *
 * ⚠️ 这一条就是「`JSON.stringify(Map)` ＝ `{}`」那个坑的正解：
 * 落盘前先把 Map 摊成 `[[k,v],…]` ⇒ ⇒ 读回来能还原。
 */
export function mapToEntries<T>(raw: unknown): [string, T][] {
  if (raw instanceof Map) return Array.from(raw.entries()) as [string, T][];
  const out = toMap<T>(raw);
  return Array.from(out.entries());
}
