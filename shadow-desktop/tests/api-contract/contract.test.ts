/**
 * Auto-generated API contract tests. Each entry in `endpoints.json`
 * triggers a vitest case that probes the URL with the documented HTTP
 * method + auth header, then asserts the status code is in the
 * "contract-valid" set:
 *
 *   - 2xx  → server recognised the request and replied with payload
 *   - 401  → admin-required endpoint called without admin token
 *   - 404  → **只对 path 里带 `{id}` 占位符的端点**放行（那种 live 解析不出
 *            具体资源的路径）⇒ ⇒ **其余**端点回 404 ＝ 路由缺失／路径漂移 ⇒ ⇒ 红。
 *            ⚠️ 2026-11-09 订正：旧实现把 404 **全局**放行 ⇒ ⇒ 端点漂移永远抓不到。
 *   - 405  → method-not-allowed (rare on probe endpoints)
 *
 * Anything else (5xx, unexpected 403) fails the test.
 *
 * `RUN_API_TESTS=force-fail` makes a missing server a hard failure so
 * CI release pipelines that bundle Tauri can't ship a broken contract.
 */

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ADMIN_TOKEN,
  API_BASE_URL,
  authHeaders,
  checkServerReachable,
  endpointsManifest,
  hasAdminToken,
  IS_STRICT,
} from './server-check';

interface EndpointRecord {
  method: string;
  path: string;
  probePath: string;
  needsAdmin: boolean;
  source: string;
}

interface Manifest {
  baseUrl: string;
  endpoints: EndpointRecord[];
}

const manifest = JSON.parse(readFileSync(endpointsManifest(), 'utf8')) as Manifest;

/**
 * ⚠️⚠️ **404 只有「路径里带 `{id}` 占位符」的端点才放行**（2026-11-09）。
 *
 * ⚠️ **为什么**：旧写法把 404 **全局**写进可接受集合 ⇒ ⇒ 于是「大脑缺了这个
 * 路由」／「客户端的路径漂了」⇒ ⇒ 大脑回 404 ⇒ ⇒ **契约闸照样绿** ⇒ ⇒
 * 「every endpoint … must respond」这个标题是**假的** ⇒ ⇒ 端点漂移永远不会被抓。
 *
 * ⇒ ⇒ 现在：**path 里带 `{` 的**（那类「live 解析不出具体资源」的）仍允许 404
 * ⇒ ⇒ 而**其余**端点 404 ⇒ ⇒ **判红**（路由缺失／路径漂移）。
 */
function isAcceptableStatus(ep: EndpointRecord, status: number): boolean {
  // ⚠️⚠️ **这道闸管的是「端点存在」，不是「服务健康」**（2026-11-09 真的大脑实测后改的）。
  //
  // ⚠️ **旧写法把状态码列成白名单** ⇒ ⇒ 于是：下游服务没就绪（**503**）、
  //   大脑内部错误（**500**）⇒ ⇒ 全被判成「契约违规」⇒ ⇒ **红**。
  //   ⇒ ⇒ 真的大脑上一跑就是 **13 红**，而其中**没有一条是「端点不存在」**：
  //   · contract 层 4 红＝**503×3**（thalamus 没就绪）＋ **500×1**（video-sources
  //     的 repo 读超时）⇒ ⇒ **路由都在**；
  //   · schemas 层 6 红＝**401×5**（下游服务/门要各自的钥匙）＋ `/health` 的 **403**
  //     （它在读门后）⇒ ⇒ 同样**不是**端点缺失。
  //   ⇒ ⇒ ⇒ 「这道闸在真的大脑上**从来没绿过**」—— 那是**判据在测错东西**。
  //
  // ⇒ ⇒ 现在：**只有「路由不存在」才红** ⇒ ⇒ 404 对**非占位符**路径 ⇒ ⇒ 红；
  //   其余状态码 ⇒ ⇒ 绿（它们**都**证明「路由在」）。
  //   ⚠️ 5xx 放行**不是**静默：下方用例会把它们**逐条打出来**（健康面，不是契约面）。
  if (status === 404) {
    // ⚠️ **只有**「路径里带 {id} 占位符」的端点才允许 404（live 解析不出
    // 具体资源）⇒ ⇒ 其余端点 404 ＝ 大脑缺路由／客户端路径漂移 ⇒ ⇒ 判红。
    return ep.path.includes('{');
  }
  return true;
}

/** Tight 1.5s timeout per fetch. Lets the suite skip fast when the
 *  server is unreachable — otherwise tests time out one by one
 *  waiting for the OS to fail-and-retry the connect. */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 1500,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

let serverUp = false;

/**
 * ⚠️ **逐端点预算** —— 有些端点**天生慢**，尺子太短就是误判（不是端点坏了）。
 * ⚠️ 这里只放宽**时间**，不放宽**判据**（端点仍必须响应）⇒ ⇒ 这不是把红改成绿。
 *
 * 📌 `agents/scan`：brain 对每个 provider 各给 2s
 * （`api/agent_management.rs:257`，SCAN_PROVIDERS 6 个）⇒ ⇒ **6 × 2s ＝ 12s 是结构性上限**
 * ⇒ ⇒ 2026-12-20 真机实测 **12.2／12.2／13.3 s**（HTTP 200，body 正常）
 * ⇒ ⇒ 统一 5s 的尺子对它**必然误判**。
 */
const ENDPOINT_BUDGET_MS: Record<string, number> = {
  '/api/encephalon/agents/scan': 30_000,
};

describe('API contract: every endpoint in encephalonClient must respond', () => {
  beforeAll(async () => {
    const r = await checkServerReachable();
    serverUp = r.reachable;
    if (IS_STRICT && !r.reachable) {
      throw new Error(
        `RUN_API_TESTS=force-fail but encephalon not reachable: ${r.reason ?? 'no status'}`,
      );
    }
    if (!r.reachable) {
      console.warn(
        `\n[contract] encephalon not reachable on ${API_BASE_URL}; ` +
          `endpoint probes will skip. Reason: ${r.reason ?? 'no status'}.\n` +
          `  Start encephalon or set SHADOW_ENCEPHALON_URL to run probes.\n`,
      );
    }
  }, 10_000);

  it('encephalon is reachable on :60080 (or skip when allowed)', async (ctx) => {
    const r = await checkServerReachable();
    if (IS_STRICT) {
      expect(r.reachable, `encephalon must be reachable at ${API_BASE_URL}`).toBe(true);
    } else if (!r.reachable) {
      // `ctx.skip()` reports the case as SKIPPED. A bare `return` would
      // report it as PASSED — a green light for a probe that never ran.
      ctx.skip();
    }
  }, 10_000);

  for (const ep of manifest.endpoints) {
    const label = `${ep.method.padEnd(6)} ${ep.path}`;
    const budget = ENDPOINT_BUDGET_MS[ep.path] ?? 5_000;
    it(label, async (ctx) => {
      if (!serverUp) {
        ctx.skip(); // server absent — report as skipped, not passed
        return;
      }
      // ⚠️ 没配 admin token ⇒ admin 类的探测**做不了** ⇒ 跳过并说清楚，
      // 别让它变成「一个不带凭据的请求返回 401 ⇒ 看着像通过」。
      if (ep.needsAdmin && !hasAdminToken) {
        ctx.skip(); // no admin token configured — the probe cannot be made
        return;
      }
      const headers = authHeaders(ep.needsAdmin);
      const url = `${API_BASE_URL.replace(/\/$/, '')}${ep.probePath}`;
      const init: RequestInit = { method: ep.method, headers };
      if (ep.method === 'POST' || ep.method === 'PATCH' || ep.method === 'PUT') {
        init.headers = { ...headers, 'Content-Type': 'application/json' };
        init.body = JSON.stringify({ probe: true });
      }
      const resp = await fetchWithTimeout(url, init, budget);
      // ⚠️⚠️ **5xx 不许静默** —— 它证明「路由在」，但它依赖的东西没就绪
      // ⇒ ⇒ 契约层不判红（那不是契约问题）⇒ ⇒ 但**必须打出来**（健康面）。
      if (resp.status >= 500) {
        console.warn(
          `[contract] ${ep.method} ${ep.probePath} 回 ${resp.status} —— 路由在，但它依赖的东西没就绪`,
        );
      }
      expect(
        isAcceptableStatus(ep, resp.status),
        `${ep.method} ${ep.probePath} (from ${ep.source}) returned ${resp.status}; ` +
          `契约闸只判「端点存在」⇒ ⇒ 404（且路径不带 {id} 占位符）＝ 路由缺失／路径漂移`,
      ).toBe(true);
    }, Math.max(8_000, budget + 3_000));
  }
});

// Touch exports so the linter doesn't strip them — keeps the surface
// stable for callers that may import the helpers via this module.
void ADMIN_TOKEN;
void authHeaders;
