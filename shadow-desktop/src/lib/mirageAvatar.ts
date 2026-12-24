/**
 * 数字人（mirage）—— 前端那一侧的接缝。
 *
 * 规格：mirage 仓 docs/2026-12-16-host-wiring-spec.md
 *   · §3.1 桌面端**主路是 rlib** ⇒ ⇒ 前端这一侧**只认 Tauri 命令**，不认 C ABI。
 *   · §3.3 帧 → canvas（canvas ＋ ctx ＋ putImageData —— 抄 videoFrameSampler.ts 的形状）。
 *   · §6   数字人起不来 ⇒ ⇒ **退回那张 2D 脸**（不是一块空白）。
 *
 * ⚠️ **帧是逐帧过 IPC 的** —— RGBA8 540×960 ＝ 518 400 **像素**
 *    ＝ **2 073 600 字节／帧**（2026-12-24 清晰度那一刀：360×640 → 540×960，
 *    正好是桌宠窗 270×480 物理像素的 2 倍 ⇒ ⇒ 真超采样）
 *    ⇒ ⇒ 走 JSON（`number[]`）每帧约 **8.3 MB 文本** ⇒ ⇒ 20 fps 就是
 *    **166 MB/s** 的字符串 ⇒ ⇒ 桌宠那种**连续取帧**根本扛不住
 *    ⇒ ⇒ **走二进制**（ArrayBuffer）⇒ ⇒ 一次 memcpy。
 *    ⚠️ 线格式（头部 13 字节）与 Rust 侧 `FRAME_HEADER_BYTES` 一一对应。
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

/**
 * 一帧像素 —— RGBA8，第 0 行是图像的**上**（帧契约）。
 *
 * ⚠️ **是 `Uint8ClampedArray`（不是 number[]）** —— 帧走二进制
 *    ⇒ ⇒ 像素**原样**就是画布要的东西 ⇒ ⇒ 不用把 57 万个数再转一遍。
 */
export interface AvatarFrame {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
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

/**
 * 帧的**线格式**头部长度 —— 与 Rust 侧 `FRAME_HEADER_BYTES` 一一对应。
 *
 * | 偏移 | 长度 | 含义 |
 * |------|------|------|
 * | 0    | 1    | 状态：0 = 正常，1 = 失败 |
 * | 1    | 4    | 宽（u32，小端） |
 * | 5    | 4    | 高（u32，小端） |
 * | 9    | 4    | 原因文字的字节数（u32，小端） |
 * | 13   | n    | 原因文字（UTF-8）—— 只有失败时才有 |
 * | 13+n | w*h*4 | RGBA8 像素（第 0 行是图像的**上**） |
 */
export const FRAME_HEADER_BYTES = 13;

export function fetchAvatarStatus(): Promise<AvatarCall<AvatarStatus>> {
  return callAvatar<AvatarStatus>('mirage_avatar_status');
}

/**
 * 取一帧 —— **二进制**。
 *
 * ⚠️ **失败也要说得出为什么** —— 失败那一帧**没有像素**，只有一段
 *    UTF-8 原文（渲染侧的真实原因）⇒ ⇒ 这里原样带回来。
 */
export async function fetchAvatarFrame(): Promise<AvatarCall<AvatarFrame>> {
  try {
    const payload = await safeInvokeOrThrow<ArrayBuffer>('mirage_avatar_frame');
    return parseAvatarFrame(payload);
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** 解析一帧（线格式 → 画布要的形状）。 */
export function parseAvatarFrame(payload: ArrayBuffer): AvatarCall<AvatarFrame> {
  if (!payload || payload.byteLength < FRAME_HEADER_BYTES) {
    return {
      ok: false,
      reason: `帧太短（${payload?.byteLength ?? 0} 字节，连头部都不够）`,
    };
  }
  const view = new DataView(payload);
  const status = view.getUint8(0);
  const width = view.getUint32(1, true);
  const height = view.getUint32(5, true);
  const reasonBytes = view.getUint32(9, true);
  if (status !== 0) {
    const reason = new TextDecoder().decode(
      new Uint8Array(payload, FRAME_HEADER_BYTES, reasonBytes),
    );
    return { ok: false, reason: reason || '渲染侧没说出原因' };
  }
  const need = width * height * 4;
  if (payload.byteLength < FRAME_HEADER_BYTES + need) {
    return {
      ok: false,
      reason: `帧的像素不全（要 ${need} 字节，只有 ${payload.byteLength - FRAME_HEADER_BYTES} 字节）`,
    };
  }
  return {
    ok: true,
    value: {
      width,
      height,
      rgba: new Uint8ClampedArray(payload, FRAME_HEADER_BYTES, need),
    },
  };
}

/**
 * 取帧的**名义间隔**（毫秒）—— **默认 60 fps** ⇒ ⇒ 17 ms（＝ round(1000/60)）。
 *
 * ⚠️ **口径（2026-12-25 改钉）** —— 这一格早先写的是 **50 ms（＝20 fps）**。
 *    ⇒ ⇒ 用户逐字：「允许设置桌宠帧率，**默认 60 帧**」。
 *
 * ⚠️ **现在两个常量必须相等** —— 后端 `NATURAL_STEP_MS` 也是 **17**
 *    ⇒ ⇒ 判据钉的是「**前后端对齐**」（后端那道判据直接读**这个文件**）
 *    ⇒ ⇒ 单边改会被逮到。
 *
 * ⚠️ **为什么是 17 而不是 16** —— 1000/60 ＝ 16.67 ⇒ ⇒ 截断成 16 会让
 *    「名义帧率」变成 62.5 ⇒ ⇒ 取整 17 ⇒ ⇒ 离 60 更近（58.8 fps）。
 *
 * ⚠️ **兜底** —— 后端还切了**真实时间模式**（动作按真实经过时间推进）
 *    ⇒ ⇒ 机器跟不上时**帧率会自己降**，但**动作速度不会变**。
 */
export const FRAME_INTERVAL_MS = 17;

/**
 * **默认帧率（fps）** —— 60（用户 2026-12-25 逐字）。
 *
 * ⚠️ **默认值只有这一处** —— Rust 侧 `pet_settings::DEFAULT_FPS` 也是 60
 *    ⇒ ⇒ 两边必须一致（闸钉着）。
 */
export const DEFAULT_FPS = 60;

/** 帧的订阅者 —— 一个**泵**取帧，**多块画布**共用。 */
export type FrameListener = (frame: AvatarFrame | null, reason?: string) => void;

const frameListeners = new Set<FrameListener>();
let pumpTimer: number | null = null;
let pumpInFlight = false;
/**
 * **当前的帧间隔（毫秒，浮点）** —— 由设置里的**帧率**换来的。
 *
 * ⚠️ **为什么是浮点** —— 1000/60 ＝ 16.67 ms ⇒ ⇒ 累加器按它推进
 *    ⇒ ⇒ 长时间平均**正好 60 帧/秒**（`setInterval(17)` 只有 58.8）。
 */
let frameIntervalMs = 1000 / DEFAULT_FPS;
/** **下一次该出帧的时刻**（`performance.now()` 那一把尺）。 */
let pumpDueAt = 0;

async function pumpTick() {
  if (pumpInFlight) return;
  pumpInFlight = true;
  try {
    const r = await fetchAvatarFrame();
    if (r.ok) {
      frameListeners.forEach((l) => l(r.value));
    } else {
      frameListeners.forEach((l) => l(null, r.reason));
    }
  } finally {
    pumpInFlight = false;
  }
}

/**
 * 订阅帧 —— 返回退订函数。
 *
 * ⚠️ **为什么是「一个泵，多块画布」** —— 渲染器**只有一份**
 *    （进程里那一个 `Avatar`）⇒ ⇒ 渲染要抢同一把锁
 *    ⇒ ⇒ 两处各拉各的 ⇒ ⇒ 打开控制面板时，常驻那一块会被**分走一半帧率**
 *    ⇒ ⇒ 一个泵取一次、**广播**给所有画布 ⇒ ⇒ 谁都不掉帧。
 */
/**
 * **改帧率** —— 落到帧泵（**「设置值 → 实际节流」的那一环**）。
 *
 * ⚠️ **为什么泵要重起** —— 间隔变了 ⇒ ⇒ 旧的定时器还在按老间隔跑
 *    ⇒ ⇒ 不重起就等于「设了不生效」（失败长得像成功）。
 */
export function setAvatarFrameRate(fps: number): void {
  const next = 1000 / Math.max(1, Math.round(fps));
  if (Math.abs(next - frameIntervalMs) < 0.001) return;
  frameIntervalMs = next;
  if (pumpTimer !== null) {
    window.clearTimeout(pumpTimer);
    pumpTimer = null;
    pumpDueAt = 0;
    startPump();
  }
}

/** **起泵**（还没有订阅者时什么都不做）。 */
function startPump(): void {
  if (pumpTimer !== null) return;
  if (frameListeners.size === 0) return;
  pumpDueAt = 0;
  schedulePump();
}

/**
 * **排下一次出帧** —— 累加器推进（**不追帧**）。
 *
 * ⚠️ **为什么不用 `setInterval`** —— 间隔是浮点（16.67 ms）⇒ ⇒ `setInterval`
 *    只能取整 ⇒ ⇒ 长期只有 58.8 fps ⇒ ⇒ 累加器把 16/17 毫秒交替发出去
 *    ⇒ ⇒ 长时间平均**正好 60 帧/秒**。
 */
function schedulePump(): void {
  if (frameListeners.size === 0) {
    pumpTimer = null;
    return;
  }
  const now = performance.now();
  if (pumpDueAt + frameIntervalMs <= now) {
    // ⚠️ **落后超过一整个间隔 ⇒ ⇒ 重新对齐** —— 追帧会变成雪崩（越慢越慢）。
    pumpDueAt = now + frameIntervalMs;
  }
  const delay = Math.max(0, Math.round(pumpDueAt - now));
  pumpTimer = window.setTimeout(() => {
    pumpDueAt += frameIntervalMs;
    void pumpTick();
    schedulePump();
  }, delay);
}

export function subscribeFrames(listener: FrameListener): () => void {
  frameListeners.add(listener);
  startPump();
  return () => {
    frameListeners.delete(listener);
    if (frameListeners.size === 0 && pumpTimer !== null) {
      window.clearTimeout(pumpTimer);
      pumpTimer = null;
      pumpDueAt = 0;
    }
  };
}

export function sendAvatarPose(pose: AvatarPose): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_set_pose', { pose });
}

export function playAvatarMotion(): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_play_motion');
}

/**
 * **按 id 播一条**（动作库管理页的「预览」走这一条）。
 *
 * ⚠️ **用户动作与内置同域唯一** ⇒ ⇒ 宿主只递 id，**不递动作字节**
 *    ⇒ ⇒ 「库里有没有这一条」「这一条能不能播」**全在 mirage 侧判**
 *    ⇒ ⇒ 客户端**没有第二份动作表**。
 */
export function playAvatarMotionById(id: string): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_play_motion_id', { id });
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

/**
 * **喂一段 PCM 给数字人驱动** —— 「TTS 出声 ⇒ 桌宠嘴动」的那条线。
 *
 * ⚠️ **约定** —— **单声道 i16**、采样率＝驱动要的那个（16 000）
 * ⇒ ⇒ 重采样在调用方做（这一层不做隐式转换）。
 *
 * ⚠️ **时间基准不在宿主手里** —— 驱动那份时间轴跟着缓冲一起走
 * ⇒ ⇒ 宿主只递字节 ⇒ ⇒ 不会出现「两份时间轴打架」那个坑。
 *
 * ⚠️ **为什么走 number[] 而不是二进制** —— Tauri 的命令参数走 JSON
 * ⇒ ⇒ 一次 40 ms 的块＝640 个数 ≈ 4 KB 文本（可接受）
 * ⇒ ⇒ 真要省带宽得另开一条原始字节通道（`tauri::ipc::Request`）—— 那是另一刀。
 */
export function pushAvatarPcm(pcm: Int16Array): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_push_pcm', { pcm: Array.from(pcm) });
}

/**
 * **把口型那一份音频丢掉** —— 缓冲与时间轴**一起**清。
 *
 * ⚠️ **为什么必须有这一格** —— 一轮朗读放完（或被掐断）之后，驱动里还留着
 * 那一轮最后几十毫秒 ⇒ ⇒ 「当前秒数」停在最后一个音上 ⇒ ⇒ 权重非零
 * ⇒ ⇒ 嘴**卡在**那个口型上不动。
 */
export function resetAvatarLipsync(): Promise<AvatarCall<boolean>> {
  return callAvatar<boolean>('mirage_avatar_lipsync_reset');
}

/** **「现在在播哪条」** —— 可核读数。 */
export function fetchAvatarNaturalState(): Promise<AvatarCall<AvatarNaturalState>> {
  return callAvatar<AvatarNaturalState>('mirage_avatar_natural_state');
}

/**
 * 一次**用户事件**的回执 —— 与 Rust 侧 AvatarUserEventOutcome 一一对应。
 *
 * ⚠️ **原因码**（没转的时候说清是**哪一种**）：
 * 1 ＝ 防抖／2 ＝ 冷却／3 ＝ 同动作去重／4 ＝ 动作库里没有。
 */
export interface AvatarUserEventOutcome {
  triggered: boolean;
  reason: number | null;
  motionId: string | null;
}

/** 原因码 → 字面量（界面／日志要说清「为什么没转」）。 */
export const AVATAR_USER_EVENT_REASONS: Record<number, string> = {
  1: 'debounce',
  2: 'cooldown',
  3: 'busy',
  4: 'unavailable',
};

/**
 * **上报一个用户事件**（发消息／说话）—— 由 mirage 侧判要不要转一圈。
 *
 * ⚠️ **客户端只报事件，不传动作 id** —— 「转哪一条」「什么时候转」
 * ⇒ ⇒ 全在 mirage 侧判定（家族纪律：能力提供方实现接口并持有状态）。
 * ⇒ ⇒ 桌面端连「转圈」这个动作 id 都不该知道。
 */
export function notifyAvatarUserEvent(
  kind: 'message' | 'speech',
): Promise<AvatarCall<AvatarUserEventOutcome>> {
  return callAvatar<AvatarUserEventOutcome>('mirage_avatar_user_event', { kind });
}

/**
 * 帧 → canvas —— **真的把它画出来**（不是「拿到帧就算数」）。
 *
 * ⚠️ **alpha 留着** —— 桌宠是**透明背景**的 ⇒ ⇒ 画布的底色要透出来
 *    ⇒ ⇒ `putImageData` 不许把 alpha 抹平。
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
    return new ImageData(frame.rgba, frame.width, frame.height);
  }
  const image = ctx.createImageData(frame.width, frame.height);
  image.data.set(frame.rgba);
  return image;
}
