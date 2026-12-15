/**
 * 大脑地址的**解析** —— **唯一**一处决定「前端到底连哪个地址」。
 *
 * ## 优先级（**一条规则，写死在这里**）
 *
 * ① **用户自己配的地址**（设置页里改的、持久化下来的）⇒ ⇒ **最优先**
 *    —— 用户配的地址**不许**被任何默认值盖掉。
 * ② **构建期 VITE_PREFRONTAL_URL** ⇒ ⇒ 次之
 *    —— web 形态**没有** sidecar ⇒ ⇒ 只能靠它指到真脑。
 * ③ **运行时实际端口**（Rust 侧 bind 成功后报上来的那个口）⇒ ⇒ 再次
 *    —— 桌面脑面绑的是 `127.0.0.1:0` ⇒ ⇒ 端口**运行时**才知道。
 * ④ **兜底** = `http://127.0.0.1:0`（**端口 0** ＝ 不可连）⇒ ⇒ 如实失败。
 *
 * ⚠️ **为什么 ③ 在 ② 之后**：构建期 VITE 是**构建者**显式指定的
 * ⇒ ⇒ 它赢过「本机那个随机口」是**尊重构建者** ⇒ ⇒ 而用户在设置里配的
 * ⇒ ⇒ 赢过一切 ⇒ ⇒ 三者的相对顺序**只在这里**写一次。
 *
 * ⚠️ **为什么 ④ 不带端口**：端口随机 ⇒ ⇒ 一个写死的端口**必然**有概率
 * 落在**别人的服务**上 ⇒ ⇒ 本机实测 60080 上就坐着一台**真的脑面**
 * ⇒ ⇒ 蒙端口 = 与陌生的大脑对话 ⇒ ⇒ 宁可**连不上**（界面说「问不到」）。
 *
 * ⚠️ **纯函数** ⇒ ⇒ 判据能脱离网络、脱离运行时直接钉。
 */

import {
  DEFAULT_ENCEPHALON_URL,
  buildTimeEncephalonUrl,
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
  /** 构建期地址（一般由 buildTimeEncephalonUrl() 给出）。 */
  buildTimeUrl?: string | null;
}

/** 按优先级解析出**真正要连**的 base URL。 */
export function resolveBrainBaseUrl(input: BrainEndpointInput = {}): string {
  const user = (input.userUrl ?? '').trim();
  if (input.userConfigured && user) return user;

  const buildTime = (input.buildTimeUrl ?? buildTimeEncephalonUrl() ?? '').trim();
  if (buildTime) return buildTime;

  // ⚠️ **运行时地址从单一真源取** —— 没显式传 ⇒ ⇒ 用进程内缓存的那一份
  // ⇒ ⇒ （Rust 侧报上来的那个口）⇒ ⇒ 一处写、其它地方只读。
  const runtime = brainBaseUrlFromAddr(input.runtimeAddr ?? getRuntimeBrainAddr());
  if (runtime) return runtime;

  return DEFAULT_ENCEPHALON_URL;
}

/**
 * 那条持久化下来的地址**是不是用户自己配的**？
 *
 * ⚠️ **旧值识别**：旧版本的默认值是写死 60080 ⇒ ⇒ 迁移时认出它
 * ⇒ ⇒ 「那是默认值，不是用户配的」⇒ ⇒ 认错了 ⇒ 用户配的地址会被丢掉
 * ⇒ ⇒ 而「丢掉用户配置」正是这一族最坏的后果。
 *
 * ⚠️⚠️ **2026-12-15 那一刀（真机实测撞出来的根因）**：旧判据是**逐字比较**
 *   ⇒ ⇒ 只认 `127.0.0.1` 那**一种**拼法 ⇒ ⇒ 而同一个旧默认值还有别的拼法
 *   （`localhost`／`[::1]`／带路径的那种）⇒ ⇒ 那些被**洗白成「用户自己配的」**
 *   ⇒ ⇒ 运行时实际端口**接管不了** ⇒ ⇒ 前端每秒探一个**没人听**的旧口
 *   ⇒ ⇒ 界面永远停在「正在启动大脑…」⇒ ⇒ 而大脑面**其实已经起来了**。
 *   ⇒ ⇒ 所以这里改成**解析之后按「回环 ＋ 旧端口」判族** ⇒ ⇒ 不再比字符串。
 */

/** 旧默认族的那个端口（端口随机化之前写死的那个）。 */
const LEGACY_DEFAULT_PORT = 60080;

/**
 * 旧默认族的**回环主机** —— 同一个旧默认地址的几种拼法都落在这里。
 *
 * ⚠️ **为什么必须一次认全**：洗白任何**一种**拼法 ⇒ ⇒ 那个用户的客户端就永远起不来
 *   ⇒ ⇒ 「同一个旧默认值」的**族**不能只认一半。
 */
const LEGACY_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/**
 * 解析一个地址 ⇒ ⇒ 主机（小写、IPv6 去方括号）＋ 端口。**认不出来 ⇒ null**。
 *
 * ⚠️ **没写协议 ⇒ ⇒ 补 `http://`** —— 否则 `new URL('localhost:60080')`
 *   会把 `localhost:` 当成协议名 ⇒ ⇒ 主机与端口全丢 ⇒ ⇒ 旧默认族认不出来。
 */
function parseHostPort(raw: string): { host: string; port: string } | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const url = new URL(withScheme);
    return {
      host: url.hostname.replace(/^\[/, '').replace(/\]$/, '').toLowerCase(),
      port: url.port,
    };
  } catch {
    // ⚠️ **认不出来 ⇒ ⇒ 返回 null** ⇒ ⇒ 上面那一层**保守当成用户配的**
    //   ⇒ ⇒ 绝不因为解析失败而把用户配置丢掉。
    return null;
  }
}

/**
 * 那条持久化下来的地址**是不是用户自己配的**？
 *
 * ✅ **现在的口径**：**回环 ＋ 旧默认端口** ⇒ ⇒ 「不是用户配的」（旧默认族）
 * ⇒ ⇒ 其余（局域网、别的端口、认不出来的）⇒ ⇒ 「是用户配的」。
 *
 * ⚠️ **为什么「认不出来」要算「用户配的」** —— 旧判据是「除了那一个精确字面量，
 *   其余都是用户配的」⇒ ⇒ 这里保持同一保守方向 ⇒ ⇒ **绝不**因为解析失败
 *   而把用户配置丢掉（那一族最坏的后果）。
 */
export function isUserConfiguredUrl(url: string | null | undefined): boolean {
  const raw = (url ?? '').trim();
  if (!raw) return false;
  const parsed = parseHostPort(raw);
  if (!parsed) return true;
  // ⚠️ **端口不是旧默认那个 ⇒ ⇒ 用户配的**（不许连坐：局域网端口、别的端口都算）。
  if (parsed.port !== String(LEGACY_DEFAULT_PORT)) return true;
  // ⚠️ **旧默认族**（回环 ＋ 旧端口）⇒ ⇒ **不是**用户配的 ⇒ ⇒ 迁移时清空它。
  return !LEGACY_LOOPBACK_HOSTS.has(parsed.host);
}
