/**
 * 数字人（mirage）—— 前端那一侧的接缝。
 *
 * 规格：mirage 仓 docs/2026-12-16-host-wiring-spec.md
 *   · §3.1 桌面端**主路是 rlib** ⇒ ⇒ 前端这一侧**只认 Tauri 命令**，不认 C ABI。
 *   · §3.3 帧 → canvas（canvas ＋ ctx ＋ putImageData —— 抄 videoFrameSampler.ts 的形状）。
 *   · §6   数字人起不来 ⇒ ⇒ **退回那张 2D 脸**（不是一块空白）。
 *
 * ⚠️ **帧是逐帧过 IPC 的** —— RGBA8 180×320 ＝ 57 600 像素 ＝ **230 400 字节／帧**
 *    ⇒ ⇒ 走 JSON（`number[]`）约 0.9 MB/帧 ⇒ ⇒ 10 fps 约 **8.8 MB/s** ⇒ ⇒ **小窗档**可接受。
 *    ⚠️ **全屏档不能这么走**（1080p25 ＝ 207 MB/s 原始，JSON 更大）⇒ ⇒ 那一条**欠着**（零拷贝帧）。
 *
 * ⚠️ **web 构建没有这一层** —— 命令调不到 ⇒ ⇒ 界面退回 2D 脸（§6）。
 */
import { safeInvokeOrThrow } from './tauriSafe';

/** 数字人**此刻**的状态 —— 与 Rust 侧 AvatarStatus 一一对应。 */
export interface AvatarStatus {
  ready: boolean;
  reason: string | null;
  width: number;
  height: number;
  model: string | null;
}

/** 一帧像素 —— RGBA8，第 0 行是图像的**上**（帧契约）。 */
export interface AvatarFrame {
  width: number;
  height: number;
  rgba: number[];
}

/** 一次驱骨 —— 骨名 ＋ 欧拉角（度，XYZ 序）。 */
export interface AvatarPose {
  bone: string;
  euler: [number, number, number];
}

/** 一次调用的结果 —— **成功与失败都要说得清**。 */
export type AvatarCall<T> = { ok: true; value: T } | { ok: false; reason: string };

async function callAvatar<T>(cmd: string, args?: Record<string, unknown>): Promise<AvatarCall<T>> {
  try {
    const value = await safeInvokeOrThrow<T>(cmd, args);
    return { ok: true, value };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** 「抬右臂」那一档 —— 右臂绕 Z ＋70 度（实测看画面才定下来的）。 */
export const MIRAGE_RAISE_ARM: AvatarPose = { bone: 'RightUpperArm', euler: [0, 0, 70] };

export function fetchAvatarStatus(): Promise<AvatarCall<AvatarStatus>> {
  return callAvatar<AvatarStatus>('mirage_avatar_status');
}

export function fetchAvatarFrame(): Promise<AvatarCall<AvatarFrame>> {
  return callAvatar<AvatarFrame>('mirage_avatar_frame');
}

export function sendAvatarPose(pose: AvatarPose): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_set_pose', { pose });
}

export function playAvatarMotion(): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_play_motion');
}

export function resetAvatar(): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_reset');
}

/**
 * 帧 → canvas —— **真的把它画出来**（不是「拿到帧就算数」）。
 *
 * ⚠️ **两条路都留着** —— 有 ImageData 构造器就走它（规格 §3.3 的形状）；
 *    没有（某些测试台架）就走 createImageData ＋ data.set。
 */
export function drawAvatarFrame(canvas: HTMLCanvasElement | null, frame: AvatarFrame): boolean {
  if (!canvas) return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const image = toImageData(ctx, frame);
  if (!image) return false;
  ctx.putImageData(image, 0, 0);
  return true;
}

function toImageData(ctx: CanvasRenderingContext2D, frame: AvatarFrame): ImageData | null {
  if (typeof ImageData !== 'undefined') {
    return new ImageData(new Uint8ClampedArray(frame.rgba), frame.width, frame.height);
  }
  const image = ctx.createImageData(frame.width, frame.height);
  image.data.set(frame.rgba);
  return image;
}
