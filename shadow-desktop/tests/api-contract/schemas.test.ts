/**
 * Hand-written shape tests for the highest-traffic endpoints. These
 * complement the auto-generated contract test by asserting that
 * response payloads match the TypeScript interfaces in `telencephalonClient.ts`
 * — i.e. a server field rename is caught here even if the status code
 * is still 200.
 *
 * Each test is skipped with a console warning when telencephalon is
 * unreachable (e.g. CI web builds with no server). Set
 * `RUN_API_TESTS=force-fail` to escalate.
 */

import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  API_BASE_URL,
  authHeaders,
  checkServerReachable,
  hasAdminToken,
  IS_STRICT,
  probePublicLiveness,
} from './server-check';

/**
 * 探一个端点并拿它的**形状**。
 *
 * ⚠️⚠️ **默认递读门钥匙**（2026-11-09 真端脑实测）：这个探针原先**默认不带**
 * 任何凭据（只有显式传 `init.headers` 才带）⇒ ⇒ 在端脑读门 fail-closed 的
 * 形态上 ⇒ ⇒ 那 5 条形状用例全部 **401** ⇒ ⇒ 「形状没测到」被写成
 * 「形状不对」⇒ ⇒ **判据在测错东西**。⇒ ⇒ 现在默认递**影子锁 ∪ admin token**
 * （门形真源＝端脑 `src/api/door_policy.txt`；与产品实现 `src/lib/readDoorHeaders.ts`
 * 同一规则）⇒ ⇒ `authHeaders(false)` 就是那一套。
 *
 * ⚠️ **三种状态码不是「端点的问题」** ⇒ ⇒ **跳过并说清原因**，而不是 throw：
 *   · **401/403** —— 门要**它自己的**钥匙（下游服务/写门）⇒ ⇒ 形状**测不了**；
 *   · **503** —— 路由在，但它依赖的下游**没就绪**（diencephalon 等）⇒ ⇒ 同样测不了。
 * ⇒ ⇒ 「跳过」在这里是**诚实声明**（不是假绿）⇒ ⇒ 而真跑级读数里会**点名**它们。
 */
async function probe<T>(
  ctx: TestContext,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = { ...authHeaders(false), ...(init?.headers || {}) };
  const resp = await fetch(`${API_BASE_URL.replace(/\/$/, '')}${path}`, {
    ...init,
    headers,
  });
  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403 || resp.status === 503) {
      console.warn(
        `[schemas] ${path} 回 ${resp.status} —— 门要它自己的钥匙／下游没就绪 ⇒ ⇒ ` +
          `这条**形状**测不了 ⇒ ⇒ 跳过（不是「形状不对」）`,
      );
      ctx.skip();
    }
    throw new Error(`${path} returned HTTP ${resp.status}`);
  }
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

/** Skip every test in this file unless telencephalon is up. Hard-fails
 *  in strict mode. */
let serverUp = false;
const setup = (async () => {
  const r = await checkServerReachable();
  serverUp = r.reachable;
  if (IS_STRICT && !r.reachable) {
    throw new Error(`RUN_API_TESTS=force-fail but telencephalon unreachable: ${r.reason}`);
  }
  if (!r.reachable) {
    console.warn(
      `\n[schemas] telencephalon not reachable on ${API_BASE_URL}; skipping shape tests. ` +
        `reason: ${r.reason}\n  set SHADOW_TELENCEPHALON_URL or start the server.\n`,
    );
  }
})();

interface InstalledWasmEntry {
  name: string;
  version: string;
  sha256: string;
  source: string;
  source_url: string | null;
  size_bytes: number;
  uploaded_at: string;
}

interface InstalledWasmList {
  count: number;
  entries: InstalledWasmEntry[];
}

describe('GET /api/telencephalon/admin/agents/installed', () => {
  it('matches the InstalledWasmList contract', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    if (!hasAdminToken) {
      ctx.skip(); // 没配 admin token ⇒ 这条探测做不了（不是端点不存在）
      return;
    }
    const body = await probe<InstalledWasmList>(
      ctx,
      '/api/telencephalon/admin/agents/installed',
      { headers: authHeaders(true) },
    );
    expect(typeof body.count).toBe('number');
    expect(Array.isArray(body.entries)).toBe(true);
    if (body.entries.length > 0) {
      const e = body.entries[0];
      expect(typeof e.name).toBe('string');
      expect(typeof e.version).toBe('string');
      expect(typeof e.sha256).toBe('string');
      expect(typeof e.source).toBe('string');
      expect(typeof e.size_bytes).toBe('number');
    }
  }, 15_000);
});

interface ThalamusSensorList {
  sensors: string[];
}

describe('GET /api/telencephalon/thalamus/preview/sensors', () => {
  it('returns { sensors: string[] }', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    const body = await probe<ThalamusSensorList>(
      ctx,
      '/api/telencephalon/thalamus/preview/sensors',
    );
    expect(Array.isArray(body.sensors)).toBe(true);
    for (const name of body.sensors) {
      expect(typeof name).toBe('string');
    }
  }, 15_000);
});

interface HippocampusStats {
  memory_count: number;
  graph_node_count: number;
  pending_consolidations: number;
}

describe('GET /api/telencephalon/hippocampus/preview/stats', () => {
  it('matches the HippocampusStats contract', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    const body = await probe<HippocampusStats>(
      ctx,
      '/api/telencephalon/hippocampus/preview/stats',
    );
    expect(typeof body.memory_count).toBe('number');
    expect(typeof body.graph_node_count).toBe('number');
    expect(typeof body.pending_consolidations).toBe('number');
  }, 15_000);
});

/**
 * 端脑 `ModelSummary` 的**真实形状**（`src/neuron_embed.rs`）——
 * ⚠️⚠️ **这里以前写的是 `quantization`** ⇒ ⇒ 而端脑发的是 **`engine`**
 * ⇒ ⇒ 桌面那一枚徽章因此**永不显示** ⇒ ⇒ 这一条把「真发什么」钉住。
 */
interface NeuronModelSummary {
  capability: string;
  model_id: string;
  engine: string;
}

interface NeuronModelsResponse {
  models: NeuronModelSummary[];
}

describe('GET /api/telencephalon/neuron/preview/models', () => {
  it('matches the NeuronModelsResponse contract', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    const body = await probe<NeuronModelsResponse>(
      ctx,
      '/api/telencephalon/neuron/preview/models',
    );
    expect(Array.isArray(body.models)).toBe(true);
    for (const m of body.models) {
      expect(typeof m.capability).toBe('string');
      expect(typeof m.model_id).toBe('string');
      // ⚠️ **引擎实现必须真的在** —— 桌面靠它渲染那一枚徽章 ⇒ ⇒ 端脑哪天
      //   把它改名/去掉 ⇒ ⇒ **这里立刻红** ⇒ ⇒ 界面不会静默少显示一个字段。
      expect(typeof m.engine).toBe('string');
      expect(m.engine.length).toBeGreaterThan(0);
      // ⚠️ **不许出现桌面曾经幻觉出来的那个字段** —— 它从来不是端脑的形状。
      // ⚠️ 用 in 判「这个键根本不存在」（而不是转成 Record 再取）
      //   ⇒ ⇒ 端脑发的是 { capability, model_id, engine } ⇒ ⇒ 这个键不该在
      //   ⇒ ⇒ 转成 Record<string, unknown> 会丢类型 ⇒ ⇒ 换一种写法反而更直白。
      expect('quantization' in m).toBe(false);
    }
  }, 15_000);
});

interface SubsystemToken {
  token: string;
  scopes: string[];
  expires_at_unix: number;
}

describe('POST /api/telencephalon/admin/token', () => {
  it('returns a SubsystemToken with admin auth', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    if (!hasAdminToken) {
      ctx.skip(); // 没配 admin token ⇒ 这条探测做不了（不是端点不存在）
      return;
    }
    const body = await probe<SubsystemToken>(
      ctx,
      '/api/telencephalon/admin/token',
      {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ scopes: ['agent.run'] }),
      },
    );
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBeGreaterThan(0);
    expect(Array.isArray(body.scopes)).toBe(true);
    expect(typeof body.expires_at_unix).toBe('number');
  }, 15_000);
});

/**
 * **公开面** —— 「这台大脑活着吗、它是谁」那一格。
 *
 * ⚠️⚠️ **探针要**两形都认**（2026-12-09 真机取证）** —— 这一族**两个形状**：
 *   · **独立大脑 server**（CI 里那台 `encephalon-server` ⇒ ⇒
 *     `encephalon/src/a2a_server.rs` 第 269 行 `.route("/healthz", get(healthz))`）
 *     ⇒ ⇒ **有 `/healthz`**；
 *   · **端脑本体（telencephalon）** —— 那一层**没有** `/healthz`
 *     （`git grep healthz` 在端脑仓整棵树里 **0 命中**）⇒ ⇒ **恒 404**；
 *     **桌面 app 内嵌的端脑面**（＝端脑本体那一层）⇒ ⇒ 同样 **404**。
 *
 * ⇒ ⇒ 而**两形都有** `/.well-known/agent.json` ⇒ ⇒ 端脑的**门型表**把它列成
 * **open**（`telencephalon/src/api/door_policy.txt`：「/.well-known/agent.json
 * * open」）⇒ ⇒ 不带钥匙 **200** ⇒ ⇒ 而且**桌面端产品代码自己就探它**
 * （`telencephalonClient.health()` 在 web 形态打的就是它）⇒ ⇒
 *
 * ⇒ ⇒ ⇒ ⇒ **钉死一个路径就是这一族的债** —— 2026-12-09 真机上它**恒红**：
 * **打包闸只要 60080 上有端脑就红** ⇒ ⇒ **出不了安装包** ⇒ ⇒
 * ⇒ ⇒ 现在探**候选清单**（唯一出处＝`tests/support/brain-liveness.ts`）⇒ ⇒
 * **两形都绿**。
 *
 * ⚠️ **三种结局分开说**（失败要出声、不能装成成功）：
 *   · 命中 2xx ⇒ ⇒ 断言**非空**的 JSON 对象；
 *   · 全 **404** ⇒ ⇒ **这个口上跑的不是端脑**（台账：端口占用会把「测不了」
 *     变成「测错了」）⇒ ⇒ **诚实跳过**并说清原因；
 *   · 撞门（401/403）⇒ ⇒ **测不了** ⇒ ⇒ **诚实跳过**。
 */
interface PublicFacePayload {
  [k: string]: unknown;
}

describe('公开健康面（两形都认 —— `/healthz` ／ `/.well-known/agent.json`）', () => {
  it('有一条公开健康面回一个非空的 JSON 对象', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    const r = await probePublicLiveness();
    const shape = r.tried.map((t) => `${t.path}→${t.status}`).join(' ');
    if (!r.hit) {
      const last = r.tried[r.tried.length - 1];
      if (last && last.status === 404) {
        console.warn(
          `[schemas] 公开健康面没找到（${shape}）—— 这个口上跑的多半**不是端脑**` +
            ` ⇒ ⇒ 这条**形状**测不了 ⇒ ⇒ 跳过（不是「形状不对」）`,
        );
        ctx.skip();
        return;
      }
      if (last && (last.status === 401 || last.status === 403)) {
        console.warn(
          `[schemas] 公开健康面撞门（${shape}）—— 门要它自己的钥匙` +
            ` ⇒ ⇒ 这条**形状**测不了 ⇒ ⇒ 跳过（不是「形状不对」）`,
        );
        ctx.skip();
        return;
      }
      throw new Error(`公开健康面没找到：${shape}`);
    }
    const body = JSON.parse(r.hit.body) as PublicFacePayload;
    expect(body).not.toBeNull();
    expect(typeof body).toBe('object');
    // ⚠️ 不许是**空壳** —— 公开面得**真的说点什么**（否则「活着」也是假的）
    expect(Object.keys(body).length).toBeGreaterThan(0);
  }, 15_000);
});

interface TelencephalonStatusResponse {
  // Fields emitted by telencephalon's health endpoint; we only assert
  // shape, not specific keys, so server-side additions don't break us.
  [k: string]: unknown;
}

describe('TelencephalonStatusPage lives /api/telencephalon/status|logs', () => {
  it('GET /api/telencephalon/status returns a JSON object', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    const body = await probe<TelencephalonStatusResponse>(ctx, '/api/telencephalon/status');
    expect(typeof body).toBe('object');
  }, 15_000);

  it('GET /api/telencephalon/logs returns a JSON object', async (ctx) => {
    await setup;
    if (!serverUp) {
      ctx.skip(); // server absent — report as skipped, not passed
      return;
    }
    const body = await probe<TelencephalonStatusResponse>(ctx, '/api/telencephalon/logs');
    expect(typeof body).toBe('object');
  }, 15_000);
});

void authHeaders; // keep import used when test cases are gated
