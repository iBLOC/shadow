/**
 * 大脑地址的**单一真源**（桌面测试族）。
 *
 * ## 为什么要有这个文件
 *
 * 2026-12-10「大脑那张面改随机端口」那一刀之后，桌面端**进程内**那张脑面
 * 绑的是 `127.0.0.1:0` ⇒ ⇒ 端口**运行时**才知道 ⇒ ⇒ 而测试族里曾经有
 * **六份**各自抄写的 60080 ⇒ ⇒ 改一处、另五处烂掉 ⇒ ⇒ 而且其中一份
 * `support/brain-api.ts` 指的是**桌面那张面**（随机端口）却仍默认 60080
 * ⇒ ⇒ 那个口上坐着**别人的**脑面 ⇒ ⇒ 「蒙端口」＝ 与**陌生的大脑**对话。
 *
 * ## 两张面，两个语义（不许混）
 *
 * | 面 | 谁在用 | 地址从哪来 | 默认 |
 * |---|---|---|---|
 * | **独立大脑 server**（`encephalon-server` 子进程，端口由 `--port` 给出） | e2e-ui 族 | `SHADOW_ENCEPHALON_URL` | `http://127.0.0.1:60080`（**只属于这个形态**，见下方） |
 * | **独立大脑 server**（同上） | **api-contract 族** | `SHADOW_ENCEPHALON_URL`（**必须显式给**） | **无默认** ⇒ 没配就报错（`requireStandaloneServerUrl`） |
 * | **桌面端进程内那张脑面**（随机端口） | tauri-e2e 族、wdio 族 | `SHADOW_ENCEPHALON_URL`（**必须显式给**） | **无默认** ⇒ 没配就报错 |
 *
 * ⚠️ **60080 那个默认值只属于「独立大脑 server」形态，且**在那个形态下**真的成立**
 *   ——它成立的条件是「**那台 server 真的跑在那个口上**」⇒ ⇒ 而**谁**跑、**哪个口**
 *   是**运行方**才知道的事实 ⇒ ⇒ 于是：
 *
 * · **e2e-ui 族**用它当回落 ⇒ ⇒ 因为那一族自己会起 server、且**默认口就是 60080**
 *   （`global-setup.ts` 从这个地址解析端口再喂给 `--port`）⇒ ⇒ 那个口上坐的
 *   **就是自己起的那个** ⇒ ⇒ 默认成立。
 * · **api-contract 族不用它** ⇒ ⇒ 那一族是**契约闸**（它要说「端点漂没漂」）
 *   ⇒ ⇒ 蒙一个口 ⇒ ⇒ 可能打到**别人**的脑面 ⇒ ⇒ 「打到了别的脑面」长得像
 *   「契约成立」⇒ ⇒ **失败长得像成功** ⇒ ⇒ 所以那一族**必须显式给地址**
 *   ⇒ ⇒ 没配就**报错**（说真话），而不是回落一个口去撞运气。
 *
 * ⚠️ 独立 server 的默认口**必须固定** —— 那个子进程是自己起自己的
 * （`--port`），端口由**它自己**从地址里解析 ⇒ ⇒ 「端口 0」在这里
 * **不可用**（没人知道它绑了哪个口）。而**桌面端那张面**相反：端口由系统
 * 当场分配 ⇒ ⇒ 蒙一个写死的口 ＝ 打到**别人**的脑面上 ⇒ ⇒ **不许有默认**。
 *
 * ⚠️ 默认用 `127.0.0.1` 而不是 `localhost` —— localhost 在 IPv6 优先的
 * 机器上先解析成 `::1` ⇒ ⇒ 打到没人听的地址（`check-e2e-encephalon-wiring.mjs`
 * 的孪生 2 就是这一问）。
 */

/** 独立大脑 server 的默认地址（**只有这一处**）。 */
export const ENCEPHALON_SERVER_DEFAULT_URL = 'http://127.0.0.1:60080';

/** 独立大脑 server 的地址 —— 环境变量优先，没配才落默认。 */
export function encephalonServerUrl(): string {
  // ⚠️ **回落的是空串，不是写死的地址** ⇒ ⇒ 「写死的地址」只许出现**一次**
  //    （就在上面那行常量里）⇒ ⇒ 别的文件不许再内联一份。
  const url = (process.env.SHADOW_ENCEPHALON_URL ?? '').trim();
  return url.length > 0 ? url : ENCEPHALON_SERVER_DEFAULT_URL;
}

/**
 * 独立大脑 server 的端口 —— **从地址解析** ⇒ ⇒ 地址与端口不许对不上。
 *
 * ⚠️ 解析不出来 ⇒ ⇒ 落回**默认地址**的端口（说真话），**不许**静默用
 * 一个与地址无关的数。
 */
export function encephalonServerPort(): string {
  try {
    const { port } = new URL(encephalonServerUrl());
    if (port) return port;
  } catch {
    // 地址不是 URL ⇒ ⇒ 落回默认地址的端口
  }
  return new URL(ENCEPHALON_SERVER_DEFAULT_URL).port;
}

/**
 * 地址是不是**显式给**的 —— **没给 ⇒ 这一族不许蒙端口**。
 *
 * ⚠️ **为什么要有这一问**（2026-12-14 实测）：api-contract 族原先回落 60080
 * ⇒ ⇒ 而本机那个口上常常坐着**另一张真的大脑面** ⇒ ⇒ 「探针打到了别人的脑面」
 * 与「探针打空了」长得**一模一样**（都表现为「没有读数」）⇒ ⇒ ⇒
 * 「契约一条没测」被伪装成「服务器没开」⇒ ⇒ ⇒ **失败长得像成功**。
 * ⇒ ⇒ 所以那一族改成：**地址必须显式给**；没给 ⇒ ⇒ 判「不可达」并说清原因
 * ⇒ ⇒ **绝不**去打一个猜的口。
 */
export function encephalonServerUrlIsExplicit(): boolean {
  return (process.env.SHADOW_ENCEPHALON_URL ?? '').trim().length > 0;
}

/**
 * 独立大脑 server 形态的地址 —— **必须显式给出**（不许蒙端口）。
 *
 * ⚠️ 这一族（api-contract）打的是**独立大脑 server**那张面 ⇒ ⇒ 它的端口
 * 由**它自己**的 `--port` 给出 ⇒ ⇒ 「哪个口」是**运行方**才知道的事实
 * ⇒ ⇒ 没配 ⇒ ⇒ **报错**（说真话），而不是回落 60080 去撞运气。
 *
 * ⚠️ 怎么给：跑 `shadow-desktop/scripts/run-api-contract-live.mjs`
 *   （它自己起一台 server 并把地址喂进来）⇒ ⇒ 或者调用方自己起、
 *   然后 `SHADOW_ENCEPHALON_URL=http://127.0.0.1:<端口>`。
 */
export function requireStandaloneServerUrl(): string {
  const url = (process.env.SHADOW_ENCEPHALON_URL ?? '').trim();
  if (url.length === 0) {
    throw new Error(
      'SHADOW_ENCEPHALON_URL 没设 ⇒ ⇒ 不知道独立大脑 server 在哪个口 ⇒ ⇒ ' +
        '蒙端口 = 与**陌生的大脑**对话 ⇒ ⇒ 这一族**必须显式给地址**' +
        '（跑 shadow-desktop/scripts/run-api-contract-live.mjs，它会自己起一台并把地址喂进来）',
    );
  }
  return url.replace(/\/$/, '');
}

/**
 * 大脑地址 —— **必须显式给出**（不许蒙端口）。
 *
 * ⚠️ 这一族打的是**某一张具体的脑面** ⇒ ⇒ 「哪个口」是**调用方**才知道的
 * 事实 ⇒ ⇒ 蒙一个写死的口 ＝ 与**陌生的大脑**对话（本机 60080 上就坐着
 * 一张**真的**大脑面 ⇒ ⇒ 界面看不出异常 ⇒ ⇒ 失败长得像成功）。
 */
export function requireEncephalonUrl(): string {
  const url = (process.env.SHADOW_ENCEPHALON_URL ?? '').trim();
  if (url.length === 0) {
    throw new Error(
      'SHADOW_ENCEPHALON_URL 没设 ⇒ ⇒ 不知道大脑在哪个口 ⇒ ⇒ ' +
      '蒙端口 = 与**陌生的大脑**对话（本机 60080 上就坐着一张**真的**大脑面）',
    );
  }
  return url.trim().replace(/\/$/, '');
}
