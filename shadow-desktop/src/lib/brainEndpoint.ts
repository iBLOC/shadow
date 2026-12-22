/**
 * 大脑地址的**解析** —— **唯一**一处决定「前端到底连哪个地址」。
 *
 * ## 优先级（**一条规则，写死在这里**）
 *
 * ① **用户自己配的地址**（设置页里改的、持久化下来的）⇒ ⇒ **最优先**
 *    —— 用户配的地址**不许**被任何默认值盖掉。
 *    ⚠️ **例外只有一个**：那条地址**恰好就是构建期地址**、而它**已经探不通**
 *    ⇒ ⇒ 它就不是「用户的选择」，是**构建那一刻烧进去的旧地址**
 *    ⇒ ⇒ 运行时实际口**可以**接管它（这一格就是 ③ 的落点）。
 * ② **按形态分流**（2026-12-22 真机事故那一刀）：
 *    · **Tauri 形态**（桌面包，脑面**就在包里**，端口**运行时**才分配）
 *      ⇒ ⇒ **运行时实际口**优先 ⇒ ⇒ **构建期地址**次之；
 *    · **web 形态**（纯网页，**没有** sidecar ⇒ ⇒ 构建期地址是**唯一**入口）
 *      ⇒ ⇒ **构建期地址**优先 ⇒ ⇒ **运行时实际口**次之。
 * ③ **构建期地址必须探得通才用** —— 探不通 ⇒ ⇒ 这一格**永久作废**
 *    ⇒ ⇒ 落回下一格（运行时实际口 ⇒ ⇒ 兜底端口 0）。
 * ④ **兜底** = `http://127.0.0.1:0`（**端口 0** ＝ 不可连）⇒ ⇒ 如实失败。
 *
 * ⚠️ **为什么 Tauri 形态要把运行时实际口提到构建期地址前面**
 *   （2026-12-22 真机实测撞出来的根因）：
 *   构建期地址是**构建那一刻**烧进去的 ⇒ ⇒ 到了运行时它**可能已经死了**
 *   （实测：12-20 那台脑的随机口 60138 早已退场，而 12-22 的开发构建把它
 *   **烧进了前端** ⇒ ⇒ 前端探一个**没人听的死口** ⇒ ⇒ 而真脑在运行时随机口
 *   上好好地服务 ⇒ ⇒ 界面却判「大脑起不来」——**失败长得像成功**）。
 *   ⇒ ⇒ 运行时实际口是**这台机器上这台脑此刻**的地址 ⇒ ⇒ 它必须赢。
 *   ⇒ ⇒ 而 **web 形态不能这么排** —— 那边**没有** sidecar ⇒ ⇒ 构建期地址
 *   是**唯一**能指到真脑的入口 ⇒ ⇒ 顺序反过来。
 *
 * ⚠️ **为什么 ④ 不带端口**：端口随机 ⇒ ⇒ 一个写死的端口**必然**有概率
 *   落在**别人的服务**上 ⇒ ⇒ 本机实测 60080 上就坐着一台**真的脑面**
 *   ⇒ ⇒ 蒙端口 = 与陌生的大脑对话 ⇒ ⇒ 宁可**连不上**（界面说「问不到」）。
 *
 * ⚠️ **纯函数** ⇒ ⇒ 判据能脱离网络、脱离运行时直接钉。
 *   探活是**异步**的 ⇒ ⇒ 塞不进这里 ⇒ ⇒ 结论放在**单一真源**
 *   （`lib/buildTimeLiveness.ts`）⇒ ⇒ 这一格**只读**它。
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
import { getBuildTimeLiveness } from './buildTimeLiveness';
import { currentRuntimeForm, type RuntimeForm } from './runtimeForm';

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
  /** 形态（默认按**当前运行时**判 —— 判据用时可显式钉住）。 */
  form?: RuntimeForm;
}

/**
 * 把一个地址**归一**成可比较的形状。
 *
 * ⚠️ **只对「同一台机器上的同一个地址」做等价判断** —— 所以：
 *   · 协议与主机**大小写不敏感**（`HTTP://LOCALHOST` ≡ `http://localhost`）；
 *   · 末尾的斜杠**不算差别**（`/api` ≡ `/api/`）；
 *   · 路径**保持原样**（路径大小写**是**有意义的 ⇒ ⇒ 不许一起小写）。
 */
function normalizeUrlForCompare(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  const m = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*)(.*)$/i.exec(s);
  if (!m) return s.replace(/\/+$/, '');
  const scheme = m[1].toLowerCase();
  const host = m[2].toLowerCase();
  const rest = m[3].replace(/\/+$/, '');
  return `${scheme}${host}${rest}`;
}

/**
 * 那条地址**是不是构建期地址**？
 *
 * ⚠️ **为什么要有这一格** —— 构建期地址是**构建那一刻**烧进去的
 * ⇒ ⇒ 它**不是**用户的选择 ⇒ ⇒ 即便它被持久化成了「用户配的」
 * ⇒ ⇒ 运行时实际口**也**要能接管它 ⇒ ⇒ 否则「构建期地址会**永久**盖掉
 * 运行时活地址」那个缺陷就会从持久化那条路**绕回来**。
 *
 * ⚠️ **只认「同一条地址」** ⇒ ⇒ 用户配的**别的**地址（局域网、别的端口）
 * ⇒ ⇒ 一律**不受**这一格影响 ⇒ ⇒ 「用户配的永远赢」那条规则原样保留。
 */
export function isBuildTimeUrl(
  url: string | null | undefined,
  buildTimeUrl?: string | null,
): boolean {
  const a = normalizeUrlForCompare(url);
  const b = normalizeUrlForCompare(
    buildTimeUrl ?? buildTimeEncephalonUrl() ?? '',
  );
  if (!a || !b) return false;
  return a === b;
}

/** 按优先级解析出**真正要连**的 base URL。 */
export function resolveBrainBaseUrl(input: BrainEndpointInput = {}): string {
  const user = (input.userUrl ?? '').trim();
  const buildTime = (input.buildTimeUrl ?? buildTimeEncephalonUrl() ?? '').trim();

  // ⚠️ **运行时地址从单一真源取** —— 没显式传 ⇒ ⇒ 用进程内缓存的那一份
  // ⇒ ⇒ （Rust 侧报上来的那个口）⇒ ⇒ 一处写、其它地方只读。
  const runtime = brainBaseUrlFromAddr(input.runtimeAddr ?? getRuntimeBrainAddr());

  // ⚠️ **构建期地址探不通 ⇒ ⇒ 这一格永久作废** ⇒ ⇒ 落回下一格。
  const buildTimeDead = getBuildTimeLiveness() === 'dead';

  // ⚠️ **用户配的地址赢过一切** —— **例外只有一个**：它就是构建期地址、
  // 而构建期地址**已经探不通** ⇒ ⇒ 那不是「用户的选择」，是**烧进去的旧地址**
  // ⇒ ⇒ 运行时实际口**可以**接管它（这正是「探不通落回运行时实际口」）。
  const userIsDeadBuildTime = buildTimeDead && isBuildTimeUrl(user, buildTime);
  if (input.userConfigured && user && !userIsDeadBuildTime) return user;

  const useBuildTime = Boolean(buildTime) && !buildTimeDead;

  const form = input.form ?? currentRuntimeForm();
  if (form === 'tauri') {
    // ⚠️ **Tauri 形态：运行时实际口优先** —— 它是这台机器上这台脑**此刻**的地址。
    if (runtime) return runtime;
    if (useBuildTime) return buildTime;
    return DEFAULT_ENCEPHALON_URL;
  }
  // ⚠️ **web 形态：没有 sidecar** ⇒ ⇒ 构建期地址是**唯一**入口 ⇒ ⇒ 它优先。
  if (useBuildTime) return buildTime;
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
