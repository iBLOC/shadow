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
 * 一次动作切换（**单调毫秒** ＋ 动作 id）。
 *
 * ⚠️ **为什么要有它** —— 「形象在做自然动作」这句话要有**证据**
 * ⇒ ⇒ 宿主侧记下每一次换动作的时刻 ⇒ ⇒ 截图旁边能贴出时间戳序列。
 */
export interface AvatarNaturalSwitch {
  atMs: number;
  id: string;
  nameZh: string;
}

/**
 * 自然动作层的状态读数 —— 与 Rust 侧 AvatarNaturalState 一一对应。
 *
 * ⚠️ **这不是那个正式的场景报告通道** —— C ABI 场景报告的欠账没修
 * ⇒ ⇒ 这一格是桌面端**自己**从 rlib 那一路问出来的。
 */
export interface AvatarNaturalState {
  enabled: boolean;
  speaking: boolean;
  currentId: string | null;
  currentNameZh: string | null;
  positionMs: number;
  durationMs: number | null;
  playing: boolean;
  libraryLen: number;
  seed: number;
  played: number;
  rejectedDebounce: number;
  rejectedGap: number;
  rejectedDuplicate: number;
  rejectedCooldown: number;
  rejectedNoCandidate: number;
  cooldownSkipped: number;
  switches: AvatarNaturalSwitch[];
}

/** 开／关**自然动作层**。 */
export function setAvatarNaturalEnabled(enabled: boolean): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_natural_enabled', { enabled });
}

/** 切自然动作的**状态**（待机／说话）—— 两档的动作倾向不同。 */
export function setAvatarNaturalSpeaking(speaking: boolean): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_natural_speaking', { speaking });
}

/** **「现在在播哪条」** —— 可核读数。 */
export function fetchAvatarNaturalState(): Promise<AvatarCall<AvatarNaturalState>> {
  return callAvatar<AvatarNaturalState>('mirage_avatar_natural_state');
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
