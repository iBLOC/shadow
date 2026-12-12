/**
 * **公开健康面**的候选清单 —— **这一族有两形，路径不同**。
 *
 * ⚠️⚠️ **为什么不是「钉死一个路径」（2026-12-09 真机取证）** —— 「这台大脑
 * 活着吗」那一面，在这一族里有**两个形状**：
 *
 *   · **独立大脑 server**（`encephalon-server` ⇒ ⇒ `encephalon/src/a2a_server.rs`
 *     第 269 行：`.route("/healthz", get(healthz))`）⇒ ⇒ **有 `/healthz`**；
 *   · **端脑本体（telencephalon）** —— 那一层**没有** `/healthz`
 *     （`git grep healthz` 在端脑仓整棵树里 **0 命中**）⇒ ⇒ **404**；
 *   · **桌面 app 内嵌的端脑面**（＝端脑本体那一层）⇒ ⇒ 同样 **404**。
 *
 * ⇒ ⇒ 而**两形都有** `/.well-known/agent.json` ⇒ ⇒ 端脑的**门型表**把它列成
 * **open**（`telencephalon/src/api/door_policy.txt`：「/.well-known/agent.json
 * * open」）⇒ ⇒ 不带钥匙 **200** ⇒ ⇒ 而且**桌面端产品代码自己就探它**
 * （`telencephalonClient.health()` 在 web 形态打的就是它）⇒ ⇒
 *
 * ⇒ ⇒ **⇒ 探针必须两形都认**：先探 `/healthz`（独立 server 那一形），
 * **404 再回落** `/.well-known/agent.json`（端脑本体那一形）⇒ ⇒
 * **不许**把探针钉死在一个路径上 ⇒ ⇒ 否则**换一族就红**。
 *
 * ⚠️ **这一条是「真红过」的债** —— 2026-12-09 真机：合约套件钉死 `/healthz`
 * ⇒ ⇒ 端脑本体那一族**恒 404** ⇒ ⇒ **打包闸只要 60080 上有端脑就红**
 * ⇒ ⇒ **出不了安装包**（那一刀把「打包出不来」从**环境因**翻成了**仓库因**）。
 */

/**
 * **公开健康面**的候选路径 —— **按顺序探**，第一个 2xx 的就是答案。
 *
 * ⚠️ **顺序有讲究**：`/healthz` 在前（它是**独立大脑 server** 那一面），
 * `/.well-known/agent.json` 在后（它是**两形都有**的那一面）⇒ ⇒
 * ⇒ 宁可先问「更具体的那一面」。
 */
export const BRAIN_LIVENESS_PATHS = [
  '/healthz',
  '/.well-known/agent.json',
] as const;

/**
 * 探针的**一次尝试**的结果 —— **形状要说清**（失败要出声，不能装成成功）。
 */
export type LivenessAttempt = {
  path: string;
  status: number;
  body: string;
};

export type LivenessResult = {
  /** 命中的那条路径（`null` ＝ 一个都没命中） ⇒ ⇒ 「这个口上没有公开健康面」 */
  hit: LivenessAttempt | null;
  /** 每一次尝试（按顺序） ⇒ ⇒ 失败时**把形状带出去** */
  tried: LivenessAttempt[];
};

/**
 * 「这发是不是**公开健康面**」—— 判据只有一条：**2xx**。
 *
 * ⚠️ **门（401/403）与「这一面没有」（404）**要**分开** ⇒ ⇒ 前者说「测不了」
 * ⇒ ⇒ 后者说「换一族／换路径」⇒ ⇒ 混起来就**失败长得像成功**。
 */
export function isLivenessOk(status: number): boolean {
  return status >= 200 && status < 300;
}

/**
 * 「撞门了」的两种状态码 —— ⇒ ⇒ **测不了**（不是「面不对」）。
 */
export function isDoorClosed(status: number): boolean {
  return status === 401 || status === 403;
}
