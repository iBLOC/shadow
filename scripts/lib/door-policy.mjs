/**
 * ⚠️⚠️ **门型的「JS 镜像」—— 权威在端脑的 `src/api/door.rs`**
 *
 * 这个文件是 Rust 那份实现的**逐条镜像**（解析 / 路径匹配 / 谁更具体 / 怎么派生）：
 * `src/api/door.rs` 的 `PolicyEntry::parse` / `matches_path` /
 * `more_specific` / `resolve`。
 *
 * ⚠️ **为什么要有一份镜像**：闸要能在**不编 Rust** 的前提下回答
 * 「这条路由归哪扇门」⇒ ⇒ 但镜像**迟早会漂** ⇒ ⇒
 * `scripts/check-door-policy-parity.mjs` 拿**Rust 自己的用例表**
 * （`door.rs` 里 `door_of(path, method) == Door::X` 那些断言）
 * **逐条**对这份镜像 ⇒ ⇒ 漂了就红。
 *
 * ⇒ ⇒ **两边各写一份是刻意的**（一份运行、份判）⇒ ⇒ 但**一致性必须机器判**。
 *
 * ⚠️ **改这份镜像之前先想清楚**：改坏了 ⇒ ⇒ 端脑的闸（check-door-policy.mjs）
 * 与跨语言一致性闸**一起红** ⇒ ⇒ 那正是它们该做的。
 */

import { readFileSync } from 'node:fs';

export const METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS', '*']);
export const DOORS = new Set(['open', 'read', 'admin', 'owner', 'auto']);

/** 解析门型表的**文本** —— 真实表与自检夹具共用这一条路（同一形状）。 */
export function parsePolicyText(raw) {
  const entries = [];
  const errors = [];
  raw.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const parts = t.split(/\s+/);
    if (parts.length !== 3) {
      errors.push('line ' + (i + 1) + ': expected 3 fields, got ' + parts.length + ' :: ' + t);
      return;
    }
    const pattern = parts[0];
    const method = parts[1];
    const door = parts[2];
    if (!METHODS.has(method)) {
      errors.push('line ' + (i + 1) + ': unknown method ' + method);
      return;
    }
    if (!DOORS.has(door)) {
      errors.push('line ' + (i + 1) + ': unknown door ' + door);
      return;
    }
    const segments = pattern.split('/').filter(Boolean);
    if (segments.length === 0) {
      errors.push('line ' + (i + 1) + ': empty path pattern');
      return;
    }
    entries.push({
      pattern,
      segments,
      tailWildcard: segments[segments.length - 1] === '*',
      method: method === '*' ? null : method,
      door,
      line: i + 1,
    });
  });
  return { entries, errors };
}

export function parsePolicy(policyPath) {
  return parsePolicyText(readFileSync(policyPath, 'utf8'));
}

export function matchesPath(e, segs) {
  if (e.tailWildcard) {
    const prefix = e.segments.slice(0, -1);
    if (segs.length < prefix.length) return false;
    return prefix.every((p, i) => p === '*' || p === segs[i]);
  }
  if (segs.length !== e.segments.length) return false;
  return e.segments.every((p, i) => p === '*' || p === segs[i]);
}

/** 与端脑 src/api/door.rs 的 more_specific **逐条对齐**。 */
export function moreSpecific(c, cur) {
  const cl = c.segments.filter((s) => s !== '*').length;
  const rl = cur.segments.filter((s) => s !== '*').length;
  if (cl !== rl) return cl > rl;
  const cw = c.segments.length - cl;
  const rw = cur.segments.length - rl;
  if (cw !== rw) return cw < rw;
  const cm = c.method !== null;
  const rm = cur.method !== null;
  if (cm !== rm) return cm;
  if (c.segments.length !== cur.segments.length) return c.segments.length > cur.segments.length;
  return c.line < cur.line;
}

/**
 * 门 → **这道门认哪几把钥匙**。
 *
 * ⚠️ 这张表住在**镜像**里，不在闸里 —— 因为「哪扇门认哪几把钥匙」是
 * **服务端事实**（`auth_middleware.rs` 的 `credential_matches_door`），
 * 闸抄一份 ⇒ 漂一次 ⇒ 假红（明明递了钥匙却报「必 401」）。
 *
 * - `null` —— **认不出**（判不了，不猜）；
 * - `[]` —— `open`：这道门**不收钥匙** ⇒ 谁都能进 ⇒ 这一发不受门管；
 * - `closed` —— **没进门型表** ⇒ 服务端默认关（fail-closed）⇒ 这一发
 *   「未进门型表」照实报告，不装绿也不判红。
 */
export const ACCEPTS_BY_DOOR = {
  open: [],
  read: ['shadow', 'admin'],
  admin: ['admin'],
  owner: ['internal', 'admin'],
  shadow: ['shadow'],
  closed: null,
};

/** 这道门认哪几把钥匙？认不出 ⇒ `null`。 */
export function acceptsFor(door) {
  return Object.prototype.hasOwnProperty.call(ACCEPTS_BY_DOOR, door) ? ACCEPTS_BY_DOOR[door] : null;
}

/**
 * 把**客户端形状的路径**还原成**门表形状的路径**：
 * `{id}`／`${providerId}`／`{...}` ⇒ `*`（通配段）。
 *
 * ⚠️ 门表里的路径**没有** `{…}` 段（只有 `*` 尾巴），所以客户端那一侧的
 * 插值段必须先换成 `*` 才能喂进 `resolveDoor` —— **不写第二把尺子**。
 */
export function concreteize(pattern) {
  return pattern
    .split('/')
    .filter(Boolean)
    .flatMap((s) => {
      if (s.startsWith('{') || s.startsWith('$')) return ['*'];
      // ⚠️ 真现场最常见的是**插值粘在字面段尾巴**：
      //   `${this.getBaseUrl()}/hippocampus${endpoint}` ⇒ 切段后是 `hippocampus{}`
      //   ⇒ 旧版逐字比对 `hippocampus{}` ≠ `hippocampus` ⇒ 门表里有 `/hippocampus/*`
      //   ⇒ 尺子却说「未进门型表」⇒ ⇒ 「服务端有门、尺子看不见」的另一半。
      const glued = /^([^{}$]+)\{\}$/.exec(s);
      if (glued) return [glued[1], '*'];
      return [s];
    })
    .join('/');
}

/**
 * 「客户端这一发打的是哪扇门」 —— **唯一**的路由→门推导。
 *
 * `resolveDoor` 的返回里没有「认哪几把钥匙」⇒ 这一层补上；
 * 没匹配到任何行 ⇒ `door: 'closed'`（服务端 fail-closed 的另一半）。
 */
export function doorOfCall(pattern, method, entries) {
  const p = concreteize(pattern);
  const r = resolveDoor(p, method, entries);
  return { ...r, pattern: p, accepts: acceptsFor(r.door) };
}

export function resolveDoor(path, method, entries) {
  const segs = path.split('/').filter(Boolean);
  let best = null;
  for (const e of entries) {
    if (e.method !== null && e.method !== method) continue;
    if (!matchesPath(e, segs)) continue;
    if (!best || moreSpecific(e, best)) best = e;
  }
  if (!best) return { door: 'closed', line: null };
  let door = best.door;
  if (door === 'auto') {
    door = method === 'GET' || method === 'HEAD' ? 'read' : 'admin';
  }
  return { door, line: best.line };
}
