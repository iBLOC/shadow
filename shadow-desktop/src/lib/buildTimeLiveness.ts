/**
 * 构建期地址（`VITE_PREFRONTAL_URL`）的**探活结论** —— 进程内**单一真源**。
 *
 * ## 为什么需要它
 *
 * ⚠️ 构建期地址是**构建那一刻**烧进前端的 ⇒ ⇒ 到了运行时它**可能已经死了**
 *   （实测：2026-12-20 那台脑的随机口 60138 早已退场，而 12-22 的开发构建把
 *   它**烧进了前端** ⇒ ⇒ 前端探一个**没人听的死口** ⇒ ⇒ 而真脑在运行时随机口
 *   上好好地服务 ⇒ ⇒ 界面却判「大脑起不来」）。
 *
 * ⚠️ 而地址解析（`lib/brainEndpoint.ts`）是一条**同步**的纯函数
 *   ⇒ ⇒ 它自己**没法**发起探活 ⇒ ⇒ 探活结论放在这里
 *   ⇒ ⇒ 解析那一格**只读**这里（一处写、其它地方只读 ⇒ ⇒ 不漂）。
 *
 * ## 三态（不是两态）
 *
 * · `unknown` = **还没探** ⇒ ⇒ 构建期地址**先当它能用**（乐观）
 *   ⇒ ⇒ 否则 web 形态在第一跳之前会连 127.0.0.1:0（凭空制造一轮失败）；
 * · `alive` = **探通了**（服务端**答了** —— 哪怕 401/404/503，答了就是有东西在）；
 * · `dead` = **探不通**（连接层失败／超时）⇒ ⇒ 这一格**永久作废**
 *   ⇒ ⇒ 地址解析不再用它 ⇒ ⇒ 落回下一格（运行时实际口 ⇒ ⇒ 兜底端口 0）。
 */
export type BuildTimeLiveness = 'unknown' | 'alive' | 'dead';

let liveness: BuildTimeLiveness = 'unknown';

/** 当前结论。 */
export function getBuildTimeLiveness(): BuildTimeLiveness {
  return liveness;
}

/** 写下结论（探活那一跳**只写**这里）。 */
export function setBuildTimeLiveness(next: BuildTimeLiveness): void {
  liveness = next;
}

/** 复位（判据用：每个用例都要从干净状态起步）。 */
export function resetBuildTimeLiveness(): void {
  liveness = 'unknown';
}

/**
 * 探活结果 ⇒ ⇒ 结论。**“alive = 服务端答了”** —— 答了就是**有东西在服务**。
 *
 * ⚠️ **为什么 `http`（401/404/503）也算 alive** —— 那说明**那个口上有人应答**
 *   ⇒ ⇒ 地址**是活的** ⇒ ⇒ 不许因为它「不是 200」就判它死
 *   ⇒ ⇒ 否则界面会把一台**好好在跑**的大脑判成「起不来」。
 *   ⚠️ 只有**连接层**失败（connection）与**超时**（timeout）才是死。
 */
export function livenessOfProbe(probe: {
  ok: boolean;
  kind?: string;
}): BuildTimeLiveness {
  if (probe.ok) return 'alive';
  if (probe.kind === 'http') return 'alive';
  return 'dead';
}
