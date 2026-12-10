/**
 * 探测「脑面在不在」—— **判据不许把「别的服务在听同一个口」当成脑面在线**。
 *
 * ## 为什么不能用 /healthz 判定（2026-12-10 用户纠正）
 *
 * `/healthz` 与 `/encephalon/health` **只**挂在**独立大脑 server** 上
 * （`encephalon/src/a2a_server.rs`）⇒ ⇒ 桌面端/移动端那张**进程内**的脑面
 * **天生没有** ⇒ ⇒ 脑面对这两条回 **404** ⇒ ⇒ **404 不能用来判定
 * 「这不是脑面」**（那是无效推断）。
 *
 * ## 判据形状
 *
 * 打脑面**真实存在**的路由 ⇒ ⇒ 两条都要成立：
 *
 * ① **200** ⇒ ⇒ 脑面在；
 * ② **401** 且错误体是端脑**门表**的 `telencephalon_door_closed`
 *    （带 `door` / `policy_line`）⇒ ⇒ 脑面**也在**（门关着而已）
 *    ⇒ ⇒ 这一格才是「脑面在」与「**别的服务在听同一个口**」的分辨力。
 *
 * ⚠️ 别的服务在同一个口上 ⇒ ⇒ 它**不会**答端脑的门表错误体 ⇒ ⇒ 判红。
 */

export interface BrainFaceProbe {
  /** 脑面在不在？ */
  ok: boolean;
  /** HTTP 状态码（0 ＝ 连不上）。 */
  status: number;
  /** 人话版的判据结论。 */
  reason: string;
}

/** 脑面**真实存在**的管理面路由（探针用的那一条）。 */
export const BRAIN_FACE_PROBE_PATH = '/api/telencephalon/status';

/** 端脑门表的错误标记 —— 401 的时候**只有**它才说明「脑面在」。 */
export const DOOR_ERROR_MARKER = 'telencephalon_door_closed';

/**
 * 纯分类器 —— **不碰网络** ⇒ ⇒ 能被单测钉住 ⇒ ⇒ 也能在 webview 里跑。
 */
export function classifyBrainFaceResponse(status: number, body: string): BrainFaceProbe {
  if (status === 200) {
    return { ok: true, status, reason: '脑面在（管理面放行）' };
  }
  if (status === 401) {
    if ((body ?? '').includes(DOOR_ERROR_MARKER)) {
      return { ok: true, status, reason: '脑面在（门关着：门表答的 401）' };
    }
    return {
      ok: false,
      status,
      reason: '401 但不是端脑门表的错 ⇒ ⇒ 那个口上**不是**脑面',
    };
  }
  return { ok: false, status, reason: `脑面不在线（${status}）` };
}

/**
 * 探一次脑面 —— **从 Node 侧**打（夹具用）。
 *
 * ⚠️ **不许用 404 当「在」** —— 那是这一族坏法的源头（失败长得像成功）。
 */
export async function probeBrainFace(baseUrl: string): Promise<BrainFaceProbe> {
  const url = `${(baseUrl ?? '').replace(/\/$/, '')}${BRAIN_FACE_PROBE_PATH}`;
  if (!baseUrl) {
    return { ok: false, status: 0, reason: '没有脑面地址 ⇒ ⇒ 判不了' };
  }
  try {
    const res = await fetch(url);
    return classifyBrainFaceResponse(res.status, await res.text());
  } catch (e) {
    return {
      ok: false,
      status: 0,
      reason: `连不上 ${url}：${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
