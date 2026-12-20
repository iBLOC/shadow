/**
 * 脑面的状态 —— **这个 App 自己的**大脑上线了吗？在**哪个口**上？
 *
 * ⚠️ 为什么前端需要知道这件事：
 *
 * 桌面前端连的是 **Rust 侧报上来的那个实际地址**（端口是**系统当场**
 * ⇒ ⇒ **分配**的 ⇒ ⇒ 编译期不知道）⇒ ⇒ 桌面端自己的脑面起不来时，
 * 前端**不会**说「连不上自己的大脑」⇒ ⇒ 它**照常连上去**⇒ ⇒ 而那个
 * 端口上是谁，桌面端不控制 ⇒ ⇒ 用户的对话跑进了**陌生的大脑**（身份、
 * 记忆、叶区全不是他的）⇒ ⇒ 界面上只剩大脑自己吐的那句错
 * （「Failed to get models: error sending request for url
 * (http://127.0.0.1:56334/v1/models)」）⇒ ⇒ **失败长得像成功**。
 *
 * ⇒ 所以把「那张面上是谁」摆到明面上：`conflict` / `failed` ⇒
 * 界面必须说真话，而不是让用户去猜那个端口是谁的。
 */

import { safeInvoke } from './tauriSafe';
import { setRuntimeBrainAddr } from './runtimeBrainAddr';

/**
 * `bound` —— 端口**已经占住**，但那张面**还没开始服务**（2026-12-20）。
 *
 * ⚠️ 为什么多这一态：以前「bind 成功」就直接写 `listening` ⇒ ⇒
 * 「占住口」被当成「在线」⇒ ⇒ 中间死了状态还在撒谎。
 */
export type BrainFaceState = 'starting' | 'bound' | 'listening' | 'conflict' | 'failed';

export interface BrainFaceStatus {
  /** starting / bound / listening / conflict / failed */
  state: BrainFaceState;
  /**
   * 脑面地址 —— **本次实际绑到的那个**（端口是系统分配的 ⇒ ⇒ 每次都
   * ⇒ ⇒ 不一样；还没绑上时是**请求**的地址 `127.0.0.1:0` ⇒ ⇒ 那个
   * ⇒ ⇒ 端口号**不是**一个能连的地址）。
   */
  addr: string;
  /** 出错时的真实原因（系统错误原文）—— 不许换成别的理由。 */
  error?: string | null;
  /**
   * **降级说明** —— 大脑**起来了**，但**长期记忆这次不可用**（2026-12-20）。
   *
   * ⚠️ 空 ＝ 没有降级。⚠️ 有值 ⇒ 界面**必须说**（不许静悄悄地「记忆空着」
   *     —— 那看起来像「用户本来就没有记忆」⇒ ⇒ 失败长得像成功）。
   */
  degraded?: string | null;
  /** 桌面端自己的面是否在线。false ⇒ 前端连的不是这个 App 的大脑。 */
  owned: boolean;
}

/**
 * 读脑面状态 —— 读不到就返回 null（web 构建 / 命令不存在）。
 *
 * ⚠️ **顺带把「实际地址」写进单一真源** —— 端口是系统当场分配的 ⇒ ⇒
 * ⇒ ⇒ Rust 侧一旦报上来 ⇒ ⇒ 前端各处**立刻**就该用它 ⇒ ⇒ 一处写、
 * ⇒ ⇒ 其它地方只读 ⇒ ⇒ 「两处各存一份」会漂。
 *
 * ⚠️ **只有 `listening` 才算** —— `conflict` / `failed` 时 Rust 报的是
 * ⇒ ⇒ **请求**的地址（端口 0）⇒ ⇒ 那不是一个能连的地址。
 */
export async function getBrainFaceStatus(): Promise<BrainFaceStatus | null> {
  const status = await safeInvoke<BrainFaceStatus>('get_brain_face_status');
  // ⚠️ `bound` 也要记地址（2026-12-20 真机实测那一刀）—— 端口在 bind
  // 成功那一刻**就是真的**了 ⇒ ⇒ 前端可以早一点开始探活 ⇒ ⇒
  // 「还在启动」那一格不再空转。
  if (status && (status.state === 'bound' || status.state === 'listening')) {
    setRuntimeBrainAddr(status.addr);
  }
  return status;
}
