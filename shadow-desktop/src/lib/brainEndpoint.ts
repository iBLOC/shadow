/**
 * 端脑地址的**解析** —— **唯一**一处决定「前端到底连哪个地址」。
 *
 * ## 优先级（**一条规则，写死在这里**）
 *
 * ① **用户自己配的地址**（设置页里改的、持久化下来的）⇒ ⇒ **最优先**
 *    —— 用户配的地址**不许**被任何默认值盖掉。
 * ② **构建期 VITE_PREFRONTAL_URL** ⇒ ⇒ 次之
 *    —— web 形态**没有** sidecar ⇒ ⇒ 只能靠它指到真脑。
 * ③ **运行时实际端口**（Rust 侧 bind 成功后报上来的那个口）⇒ ⇒ 再次
 *    —— 桌面端脑面绑的是 `127.0.0.1:0` ⇒ ⇒ 端口**运行时**才知道。
 * ④ **兜底** = `http://127.0.0.1:0`（**端口 0** ＝ 不可连）⇒ ⇒ 如实失败。
 *
 * ⚠️ **为什么 ③ 在 ② 之后**：构建期 VITE 是**构建者**显式指定的
 * ⇒ ⇒ 它赢过「本机那个随机口」是**尊重构建者** ⇒ ⇒ 而用户在设置里配的
 * ⇒ ⇒ 赢过一切 ⇒ ⇒ 三者的相对顺序**只在这里**写一次。
 *
 * ⚠️ **为什么 ④ 不带端口**：端口随机 ⇒ ⇒ 一个写死的端口**必然**有概率
 * 落在**别人的服务**上 ⇒ ⇒ 本机实测 60080 上就坐着一台**真的端脑面**
 * ⇒ ⇒ 蒙端口 = 与陌生的大脑对话 ⇒ ⇒ 宁可**连不上**（界面说「问不到」）。
 *
 * ⚠️ **纯函数** ⇒ ⇒ 判据能脱离网络、脱离运行时直接钉。
 */

import {
  DEFAULT_TELEENCEPHALON_URL,
  buildTimeTelencephalonUrl,
} from './endpointDefaults';
import {
  brainBaseUrlFromAddr,
  getRuntimeBrainAddr,
  type RuntimeBrainAddr,
} from './runtimeBrainAddr';

/** 解析地址时能拿到的全部输入。 */
export interface BrainEndpointInput {
  /** 用户在设置里配的地址（没配 ⇒ null/空）。 */
  userUrl?: string | null;
  /** 那条 userUrl 是不是**用户自己配的**（不是默认值残留）。 */
  userConfigured?: boolean;
  /** Rust 侧报上来的实际地址（`host:port`）。 */
  runtimeAddr?: RuntimeBrainAddr | null;
  /** 构建期地址（一般由 buildTimeTelencephalonUrl() 给出）。 */
  buildTimeUrl?: string | null;
}

/** 按优先级解析出**真正要连**的 base URL。 */
export function resolveBrainBaseUrl(input: BrainEndpointInput = {}): string {
  const user = (input.userUrl ?? '').trim();
  if (input.userConfigured && user) return user;

  const buildTime = (input.buildTimeUrl ?? buildTimeTelencephalonUrl() ?? '').trim();
  if (buildTime) return buildTime;

  // ⚠️ **运行时地址从单一真源取** —— 没显式传 ⇒ ⇒ 用进程内缓存的那一份
  // ⇒ ⇒ （Rust 侧报上来的那个口）⇒ ⇒ 一处写、其它地方只读。
  const runtime = brainBaseUrlFromAddr(input.runtimeAddr ?? getRuntimeBrainAddr());
  if (runtime) return runtime;

  return DEFAULT_TELEENCEPHALON_URL;
}

/**
 * 那条持久化下来的地址**是不是用户自己配的**？
 *
 * ⚠️ **旧值识别**：旧版本的默认值是写死 60080 ⇒ ⇒ 迁移时认出它
 * ⇒ ⇒ 「那是默认值，不是用户配的」⇒ ⇒ 认错了 ⇒ 用户配的地址会被丢掉
 * ⇒ ⇒ 而「丢掉用户配置」正是这一族最坏的后果。
 */
export function isUserConfiguredUrl(url: string | null | undefined): boolean {
  const raw = (url ?? '').trim();
  if (!raw) return false;
  return raw !== 'http://127.0.0.1:60080';
}
