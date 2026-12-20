/**
 * 大脑就绪门的**判定** —— 纯函数 ⇒ ⇒ 判据直接钉。
 *
 * ## 为什么是**四个**态（不是三个）
 *
 * 移动端那扇门有三个态（`brain_startup_gate.dart`）⇒ ⇒ 桌面端照着搬
 * ⇒ ⇒ 但桌面端**多一种可能**：**大脑起来了，只是没给钥匙**（401/403）。
 *
 * ⚠️ 那不是「起不来」 ⇒ ⇒ 脑面**活着**（是它在回 401）⇒ ⇒
 * 说「大脑起不来」是**骗人** ⇒ ⇒ 而且「重试」对它**没用**
 * （钥匙不对，重试一万次还是 401）⇒ ⇒ 它得单独一态。
 *
 * ⚠️ 而「问不到」（连接被拒）**又不能**说成「起不来」⇒ ⇒
 * 大脑刚起来的那十几秒里，它就是「问不到」⇒ ⇒ 那一格叫「还在启动」。
 *
 * ## 一条规则：先看**原生脑面**自己报的那条
 *
 * ⚠️ 原生形态下脑面**自己**知道它起没起来
 * （`lib/brainFace.ts` → `get_brain_face_status`）⇒ ⇒
 * `conflict`（端口被别人占着）/ `failed`（绑定失败）**带系统原话**
 * ⇒ ⇒ 那是最具体的一条真话 ⇒ ⇒ **优先于**探活推出来的那条。
 */
import type { BrainFaceStatus } from './brainFace';
import type { BrainProbeResult } from './brainProbe';

export type BrainStartupPhase =
  /** 就绪 ⇒ ⇒ 放行。 */
  | 'ready'
  /** 还在启动（问不到 / 脑面还在 starting）⇒ ⇒ 转圈。 */
  | 'starting'
  /** 起不来（有**权威**失败：脑面报 conflict/failed，或服务端答了 5xx）。 */
  | 'failed'
  /** 大脑起来了，但没拿到访问钥匙（401/403）。 */
  | 'unauthorized';

export interface BrainStartupInputs {
  /** 最后一跳探活的结果。 */
  probe: BrainProbeResult;
  /** 原生脑面状态（**web 形态是 null** —— 那边没有脑面可问）。 */
  face: BrainFaceStatus | null;
}

/** 脑面自己说了「起不来」？（conflict / failed）⇒ ⇒ 最具体的一条真话。 */
function faceFailure(face: BrainFaceStatus | null): boolean {
  return face?.state === 'conflict' || face?.state === 'failed';
}

export function brainStartupPhaseOf(inputs: BrainStartupInputs): BrainStartupPhase {
  if (inputs.probe.ok) return 'ready';
  // ⚠️ 脑面自己报的失败**优先** ⇒ ⇒ 端口被别人占着这件事，
  // 探活只会说「401」（我们在跟别人的脑说话）⇒ ⇒ 那条更不具体。
  if (faceFailure(inputs.face)) return 'failed';
  // ⚠⚠ **「自称起来了，但那个口探不到」＝ 已经死了，不是还在启动**
  // （2026-12-20 真机实测那一刀）—— Rust 侧说 `listening` ⇒ ⇒ 前端
  // 探活却是 connection/timeout ⇒ ⇒ 真因是**那张面已经不在服务**
  // （海马体打开 Lance 记忆库 3 秒连不上就 panic ⇒ ⇒ `axum::serve`
  // 从来没跑 ⇒ ⇒ 口被释放）⇒ ⇒ 以前这里判 `starting` ⇒ ⇒ 界面
  // 永远转圈 ⇒ ⇒ **没有失败出口**。
  if (inputs.face?.state === 'listening') return 'failed';
  if (inputs.probe.kind === 'http') {
    const status = inputs.probe.status ?? 0;
    // ⚠️ 401/403 ⇒ **大脑活着**（是它在回）⇒ ⇒ 不是「起不来」。
    if (status === 401 || status === 403) return 'unauthorized';
    return 'failed';
  }
  // connection / timeout ⇒ 「问不到」⇒ ⇒ 还在启动。
  return 'starting';
}

/**
 * 这一态的**原话** —— 出错时**不许**换成一句自己编的文案。
 *
 * ⚠️ 顺序同上：脑面自己报的那条（系统错误原文）优先。
 */
export function brainStartupMessageOf(inputs: BrainStartupInputs): string | null {
  if (inputs.probe.ok) return null;
  if (faceFailure(inputs.face)) {
    const face = inputs.face!;
    return (
      face.error ??
      (face.state === 'conflict'
        ? `encephalon face ${face.addr} is held by another process`
        : `encephalon face ${face.addr} failed to bind`)
    );
  }
  // ⚠️ 自称在线却探不到 ⇒ ⇒ 说真话（带上真实原因，不许编）
  if (inputs.face?.state === 'listening') {
    return (
      inputs.face.error ??
      `brain face says it is listening on ${inputs.face.addr} but that port does not answer`
    );
  }
  return inputs.probe.message;
}
