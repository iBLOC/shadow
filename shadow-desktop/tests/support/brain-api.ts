/**
 * wdio / tauri-e2e 两族共用的「端脑读面」探针。
 *
 * ## 为什么不再用「浏览器抓 body 文本」
 *
 * ⚠️ 原来的写法是 `browser.url(端脑路径)` ＋ `body.getText()` ＋ `expect(text).toBeTruthy()`
 *   ⇒ ⇒ 那条断言在**任何**渲染出来的页面上都成立 —— 包括 404 页、401 页
 *   ⇒ ⇒ **端脑整个坏了它照样绿**。
 *   ⇒ ⇒ 而且 2026-11-09 真机实测发现：桌面端自己的 60080 口上，这些路径全部 **401**
 *   ⇒ ⇒ 「抓文本」量到的是**错误页**，不是端脑的读面。
 *
 * ⇒ ⇒ 现在直接打**端脑**并断言**状态码** ＋ 回包里的**具体字段**。
 *
 * ## 凭据：读门 ＝ 影子锁 ∪ admin token（各有就带，空的绝不带）
 *
 * 门形真源＝端脑 `src/api/door_policy.txt`；产品实现＝桌面端
 * `src/lib/readDoorHeaders.ts` ⇒ ⇒ 这一族与它们**同一套规则**。
 */

import {
  BRAIN_LIVENESS_PATHS,
  isDoorClosed,
  isLivenessOk,
  type LivenessAttempt,
  type LivenessResult,
} from './brain-liveness';

/** 端脑的根地址 —— 可用 `SHADOW_TELENCEPHALON_URL` 覆盖。 */
export const BRAIN_URL = (
  process.env.SHADOW_TELENCEPHALON_URL ?? 'http://localhost:60080'
).replace(/\/$/, '');

/**
 * 读门的**全部**钥匙（影子锁 ∪ admin token）—— **各一把，有就带**。
 *
 * ⚠️ **拿不到就不带那个头** —— 空串会被门当成一把钥匙（`ct_eq` 相等）。
 */
export function doorHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const shadow = process.env.SHADOW_TEST_SHADOW_KEY?.trim();
  const admin = process.env.SHADOW_TEST_ADMIN_TOKEN?.trim();
  if (shadow) headers['X-Shadow-Key'] = shadow;
  if (admin) headers['X-Admin-Token'] = admin;
  return headers;
}

export type BrainResponse = { status: number; body: string };

/** 打端脑一个 GET，拿到**状态码**与**回包文本**。 */
export async function brainGet(
  path: string,
  base: string = BRAIN_URL,
): Promise<BrainResponse> {
  const res = await fetch(`${base}${path}`, { headers: doorHeaders() });
  return { status: res.status, body: await res.text() };
}

/**
 * 依次探**候选路径**，返回**第一个 2xx** 的那一发。
 *
 * ⚠️ **为什么需要它（2026-12-09 真机取证）** —— 「这台大脑活着吗」那一面
 * **有两形**（路径不同：独立大脑 server 有 `/healthz`、端脑本体没有）
 * ⇒ ⇒ 候选清单与判据见 `brain-liveness.ts` ⇒ ⇒ **钉死一个路径 ⇒ ⇒ 换一族就红**。
 *
 * ⚠️ **返回形状要说清**（失败要出声，不能装成成功）：
 *   · 命中 2xx ⇒ ⇒ `hit` ＝ 那条路径 ＋ 那个回包；
 *   · 全都 **404** ⇒ ⇒ `hit` ＝ `null` ⇒ ⇒ **「这个口上根本没有公开健康面」**
 *     ⇒ ⇒ 那多半是**这个口上跑的不是端脑**（台账里记过这一族：「端口占用会把
 *     「测不了」变成「测错了」」）；
 *   · 撞门（401/403）⇒ ⇒ **停止再探**（换路径也一样）⇒ ⇒ `hit` ＝ `null`，
 *     `tried` 里最后那条的状态码就是那个门码 ⇒ ⇒ 调用方据此**诚实跳过**。
 */
export async function brainGetFirst(
  paths: readonly string[] = BRAIN_LIVENESS_PATHS,
  base: string = BRAIN_URL,
): Promise<LivenessResult> {
  const tried: LivenessAttempt[] = [];
  for (const p of paths) {
    const res = await brainGet(p, base);
    const attempt: LivenessAttempt = { path: p, status: res.status, body: res.body };
    tried.push(attempt);
    if (isLivenessOk(res.status)) return { hit: attempt, tried };
    if (isDoorClosed(res.status)) break;
  }
  return { hit: null, tried };
}