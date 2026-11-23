/**
 * 大脑探活 —— **带超时、带形状**的一跳。
 *
 * ## 为什么不能直接用 `telencephalonClient.health()`
 *
 * ⚠️ 那条路**抛错** ⇒ ⇒ 抛出来的是一句**字符串** ⇒ ⇒ 「问不到」与
 * 「服务端答了、但不是 200」在调用方眼里是**同一件事** ⇒ ⇒ 于是：
 *
 * * **401**（大脑起来了，只是没给钥匙）被当成「还没起来」；
 * * **503**（大脑面答了，但它坏了）也被当成「还在启动」；
 * * 而最要命的：**探活挂住** ⇒ ⇒ `await` 永远不返回 ⇒ ⇒ 重试循环
 *   **整个冻住** ⇒ ⇒ 那个「10 秒上界」**根本轮不到检查** ⇒ ⇒
 *   脑若真起不来 ⇒ ⇒ 门**永远转圈**（把用户锁死）。
 *
 * ⇒ ⇒ 这一跳自己发 fetch、自己带**上界**、自己报**形状**。
 *
 * ## 一条规则、一处实现
 *
 * ⚠️ 「形态决定打哪条路」这条规则**也**住在 `telencephalonClient.health()`
 * 里 ⇒ ⇒ 本模块**复制**了它 ⇒ ⇒ 复制就是漂移源 ⇒ ⇒ 所以
 * `__tests__/brainProbe.test.ts` 有一条判据**逐字比**两者的 URL
 * （同形态下必须**完全相同**）⇒ ⇒ 谁改一边，另一边立刻红。
 *
 * ## 为什么上界罩住的是**整跳**、不是只有 fetch
 *
 * ⚠️ 读门那一步（`readDoorHeaders` → `invoke('get_admin_token')`）也是
 * **异步**的 ⇒ ⇒ 它挂住的话，**只**给 fetch 加 `AbortController` 没用
 * ⇒ ⇒ 所以上界罩的是**整个 promise**（`Promise.race`）⇒ ⇒
 * 无论卡在哪一步，这一跳**必定**在 `timeoutMs` 内有答案。
 */
import { readDoorHeaders } from './readDoorHeaders';
import { isTauri } from './platform';

/** 探活失败的**三种形状** —— 不许塌成一句字符串。 */
export type BrainProbeFailureKind =
  /** **问不到**（连接层失败：连接被拒 / DNS 不通 / 网络断了）。 */
  | 'connection'
  /** **服务端答了，但不是 200**（⇒ 大脑面活着，它在说「不行」）。 */
  | 'http'
  /** **这一跳没问着**（上界到了还没答）。 */
  | 'timeout';

export type BrainProbeResult =
  | { ok: true; payload: unknown }
  | { ok: false; kind: BrainProbeFailureKind; status?: number; message: string };

/**
 * 每一跳探活的**上界**。
 *
 * ⚠️ 为什么是 3 秒而不是更长 —— 原生冷启动实测脑在 **T0+14.4s** 才起来
 * ⇒ ⇒ 这一跳问的是「**此刻**答不答」⇒ ⇒ 上界只管**这一跳**，
 * 不管「等多久」⇒ ⇒ 3 秒足够把一次请求问完，又不至于让用户干等。
 */
export const BRAIN_PROBE_TIMEOUT_MS = 3_000;

/**
 * 形态决定打哪条路 —— 与 `telencephalonClient.health()` **同一条规则**。
 *
 * * **Tauri 形态** ⇒ `/api/telencephalon/status`（**模型面**）；
 * * **web 形态** ⇒ `/.well-known/agent.json`（**身份面**）。
 */
export function brainProbeUrl(baseUrl: string, tauri: boolean): string {
  return tauri
    ? `${baseUrl}/api/telencephalon/status`
    : `${baseUrl}/.well-known/agent.json`;
}

export interface BrainProbeOptions {
  /** 大脑面地址（用户可配的那一个）。 */
  baseUrl: string;
  /** 影子锁（没有就不带那个头 —— 见 `lib/readDoorHeaders.ts` 的纪律）。 */
  shadowKey?: string;
  /** 这一跳的上界（默认 `BRAIN_PROBE_TIMEOUT_MS`）。 */
  timeoutMs?: number;
  /** 形态（默认按平台判）。 */
  tauri?: boolean;
  /** 换掉 fetch（判据用）。 */
  fetchImpl?: typeof fetch;
}

/**
 * 探活一跳 —— **必定**在 `timeoutMs` 内返回（挂住也不许冻住调用方）。
 */
export async function probeBrain(opts: BrainProbeOptions): Promise<BrainProbeResult> {
  const timeoutMs = opts.timeoutMs ?? BRAIN_PROBE_TIMEOUT_MS;
  const tauri = opts.tauri ?? isTauri();
  const url = brainProbeUrl(opts.baseUrl, tauri);
  const controller = new AbortController();
  let timedOut = false;

  // ⚠️ `work` **自己吞掉所有错** ⇒ ⇒ 它永远不会 reject ⇒ ⇒
  // `Promise.race` 之后不会留下「没人接的 rejection」。
  const work = (async (): Promise<BrainProbeResult> => {
    try {
      const headers = await readDoorHeaders(opts.shadowKey);
      const doFetch = opts.fetchImpl ?? fetch;
      const resp = await doFetch(url, { headers, signal: controller.signal });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return {
          ok: false,
          kind: 'http',
          status: resp.status,
          message: `telencephalon ${resp.status}: ${text || resp.statusText}`,
        };
      }
      return { ok: true, payload: await resp.json() };
    } catch (e) {
      if (timedOut) {
        return {
          ok: false,
          kind: 'timeout',
          message: `probe timed out after ${timeoutMs}ms`,
        };
      }
      return {
        ok: false,
        kind: 'connection',
        message: e instanceof Error ? e.message : String(e),
      };
    }
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<BrainProbeResult>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      // ⛔ 掐掉还在飞的 fetch ⇒ ⇒ 别让上一次探活在后台继续挂着。
      controller.abort();
      resolve({
        ok: false,
        kind: 'timeout',
        message: `probe timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);
  });

  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
