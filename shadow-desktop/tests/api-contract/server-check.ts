/**
 * Single source of truth for "is the API server reachable?" that the
 * contract and schema suites use. Two policies:
 *
 *   - default: skip the suite with a clear console message when the
 *     encephalon binary is not running on the expected port. This
 *     keeps `pnpm build` green on machines without the server (e.g.
 *     the GitHub Actions web build that just packages the SPA).
 *   - `RUN_API_TESTS=force-fail`: any unreachable condition escalates
 *     to a real test failure. Use this in CI release pipelines and on
 *     `pnpm tauri build` so the packaging step proves the contract is
 *     live.
 */
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import {
  encephalonServerUrlIsExplicit,
  requireStandaloneServerUrl,
} from '../support/encephalon-endpoint';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 地址是不是**显式给**的 —— 没给 ⇒ ⇒ 这一族**不许蒙端口**。
 *
 * ⚠️ **为什么这一族不许回落 60080**（2026-12-14 实测）：这一族是**契约闸**
 * ⇒ ⇒ 它要说「端点漂没漂」⇒ ⇒ 蒙一个口 ⇒ ⇒ 可能打到**别人**的脑面
 * ⇒ ⇒ 而「打到了别人的脑面」与「没打到」**长得一模一样**（都表现为
 * 「没有读数」）⇒ ⇒ ⇒ 「契约一条没测」被伪装成「服务器没开」
 * ⇒ ⇒ ⇒ **失败长得像成功**。
 * ⇒ ⇒ 所以：**没显式给地址 ⇒ ⇒ 判「不可达」并说清原因**（而不是去打 60080）。
 */
export const ADDRESS_EXPLICIT = encephalonServerUrlIsExplicit();

/**
 * 探针要打的地址 —— **必须显式给**（独立端脑 server 形态）。
 *
 * ⚠️ 没给 ⇒ ⇒ 这里**不是一个能打的地址** ⇒ ⇒ 而是一句「这一族没测」的自白
 * ⇒ ⇒ 探针**不会**拿它去发请求（见 `checkServerReachable`）。
 */
export const API_BASE_URL = ADDRESS_EXPLICIT
  ? requireStandaloneServerUrl()
  : '（没给地址 ⇒ 这一族没测 ⇒ 跑 scripts/run-api-contract-live.mjs）';
/**
 * 这台端脑的 admin token —— **只从环境变量来**。
 *
 * ⚠️ 2026-10-31：这里原先是 `?? 'dev-admin-key'` ⇒ 一个**源码里的字面量**
 * ⇒ 它不是秘密（谁都知道）⇒ 而且端脑那边曾经有一条
 * 「`expected == "dev-admin-key"` ⇒ 认任何人」的后门 ⇒ ⇒ 默认安装下这个
 * 契约套件**不带凭据也能过**，测出来的东西等于没测。
 *
 * ⇒ 现在**没有默认值**：没配 `SHADOW_TEST_ADMIN_TOKEN` ⇒ **没有** admin
 * token ⇒ ⇒ admin 类的探测**做不了**（跳过，并说清楚原因 —— 不是「端点
 * 不存在」）。
 */
export const ADMIN_TOKEN = process.env.SHADOW_TEST_ADMIN_TOKEN?.trim() || undefined;

/**
 * 端脑面的**影子锁**（读门钥匙）—— 同样只从环境变量来，没有就没有。
 *
 * ⚠️ **为什么需要它（2026-11-09 真机实测）**：这个套件原先**只递 admin token**
 * ⇒ ⇒ 而端脑的**读门 = 影子锁 ∪ admin token**（门形真源：端脑
 * `src/api/door_policy.txt`；判据实现 `security/api_key.rs::verify_read_credential`）
 * ⇒ ⇒ 在「端脑配了影子锁、admin token 对不上」的形态上 ⇒ ⇒ 读面 **403**
 * ⇒ ⇒ 而 `checkServerReachable` 把 403 判成「不可达」⇒ ⇒ **整份套件被 skip**
 * ⇒ ⇒ ⇒ 「它有 50 个用例」是**假象** ⇒ ⇒ 它**从来没有过真跑读数**。
 *
 * ⚠️ 桌面端**产品代码**里的同一套规则在 `src/lib/readDoorHeaders.ts`
 * ⇒ ⇒ 判据必须与它**对齐**（一条规则、两处实现是债；两处**说法**不同是更大的债）。
 */
export const SHADOW_KEY = process.env.SHADOW_TEST_SHADOW_KEY?.trim() || undefined;

/** 有没有 admin token —— 没有 ⇒ admin 类的探测做不了。 */
export const hasAdminToken = ADMIN_TOKEN !== undefined;

export type Reachability = {
  reachable: boolean;
  status: number | null;
  reason: string | null;
};

const cache = new Map<string, Reachability>();

/** Probe encephalon's `/health` endpoint (3-second timeout) and
 *  cache the result for the lifetime of the worker. */
export async function checkServerReachable(
  baseUrl: string = API_BASE_URL,
): Promise<Reachability> {
  const cached = cache.get(baseUrl);
  if (cached) return cached;

  // ⚠️⚠️ **没显式给地址 ⇒ ⇒ 判「不可达」**（2026-12-14）—— 绝不回落一个
  //   写死的口去打 ⇒ ⇒ 那个口上可能坐着**别人**的脑面 ⇒ ⇒ 「打到了别的脑面」
  //   与「没打到」长得一模一样 ⇒ ⇒ ⇒ 「契约没测」被伪装成「服务器没开」。
  //   ⇒ ⇒ 这里**说真话**：没地址 ⇒ 这一族一条没测。
  if (!ADDRESS_EXPLICIT) {
    const result: Reachability = {
      reachable: false,
      status: null,
      reason:
        'SHADOW_ENCEPHALON_URL 没设 ⇒ ⇒ 这一族不许蒙端口 ⇒ ⇒ 契约**一条没测**' +
        '（跑 shadow-desktop/scripts/run-api-contract-live.mjs 让它自己起一台脑面）',
    };
    cache.set(baseUrl, result);
    return result;
  }

  // ⚠️⚠️ **探针打的是 `/healthz`，不是 `/health`**（2026-11-09 真机实测）：
  //   · `/health` 在**读门之后** ⇒ ⇒ 端脑的门 fail-closed ⇒ ⇒ **403**
  //     ⇒ ⇒ 而 403 **不在**「算可达」的集合里（2xx / 401 / 404）⇒ ⇒ 判成「不可达」
  //     ⇒ ⇒ ⇒ **整份套件被 skip** ⇒ ⇒ 「没有真跑读数」被伪装成「服务器没开」。
  //   · `/healthz` 是**公开健康面**（实测 200）⇒ ⇒ 它回答的是「这台大脑活着吗」
  //     ⇒ ⇒ 这正是可达性探针该问的问题。
  const probe = `${baseUrl.replace(/\/$/, '')}/healthz`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const resp = await fetch(probe, {
      signal: controller.signal,
      // ⚠️ 探针本身也要带读门钥匙 —— 否则门回 403 ⇒ ⇒ 被判成「不可达」
      // ⇒ ⇒ 整份套件 skip ⇒ ⇒ 「没有真跑读数」这件事被伪装成「服务器没开」。
      headers: authHeaders(false),
    });
    const result: Reachability = {
      reachable: resp.ok || resp.status === 401 || resp.status === 404,
      status: resp.status,
      reason: resp.ok ? null : `HTTP ${resp.status}`,
    };
    cache.set(baseUrl, result);
    return result;
  } catch (e) {
    const result: Reachability = {
      reachable: false,
      status: null,
      reason: e instanceof Error ? e.message : String(e),
    };
    cache.set(baseUrl, result);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

/** Should missing encephalon be reported as a hard failure?
 *  Honoured in both `it()` and `describe()` so individual blocks can
 *  opt-in or opt-out independently. */
export const IS_STRICT =
  process.env.RUN_API_TESTS === 'force-fail' ||
  process.env.SHADOW_API_TESTS_STRICT === '1';

/** Resolve `SHADOW_TEST_ADMIN_TOKEN` with a fallback that mirrors the
 *  encephalon dev-mode `dev-admin-key` default. The token source is
 *  recorded alongside failures so an admin-misconfigured environment
 *  doesn't masquerade as a missing endpoint. */
export function authHeaders(needsAdmin: boolean): Record<string, string> {
  // ⚠️⚠️ **读面也要递影子锁**（2026-11-09）—— 门形是「读门 = 影子锁 ∪ admin token」
  // ⇒ ⇒ 只递 admin token ⇒ ⇒ 在「只配了影子锁」的端脑上读面 403 ⇒ ⇒ 整份跳过。
  // ⇒ ⇒ 与产品实现 `src/lib/readDoorHeaders.ts` 同一规则（各有就带、空的绝不带）。
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (SHADOW_KEY) headers['X-Shadow-Key'] = SHADOW_KEY;
  if (ADMIN_TOKEN) headers['X-Admin-Token'] = ADMIN_TOKEN;
  void needsAdmin;
  return headers;
}

/** Log + return a Vitest skip/fail guard. */
export function reportAndGuard(
  reach: Reachability,
  ctx: { describeName: string },
): { mode: 'run' | 'skip' | 'fail' } {
  if (reach.reachable) return { mode: 'run' };
  const summary =
    `encephalon not reachable on ${API_BASE_URL} (${reach.reason ?? 'no status'}); ` +
    `skipping ${ctx.describeName}. ` +
    `⚠️ 跳过**不等于**契约通过（0 条断言跑了）⇒ ⇒ 要真的跑：` +
    `pnpm test:api:live（自己起一台脑面并把地址喂进来）; ` +
    `use RUN_API_TESTS=force-fail to escalate to a hard failure.`;
  if (IS_STRICT) {
    console.error(`\n[api-contract] STRICT mode: ${summary}\n`);
    return { mode: 'fail' };
  }
  console.warn(`\n[api-contract] ${summary}\n`);
  return { mode: 'skip' };
}

/** Path to the frozen endpoints manifest. */
export function endpointsManifest(): string {
  return resolve(__dirname, 'endpoints.json');
}
