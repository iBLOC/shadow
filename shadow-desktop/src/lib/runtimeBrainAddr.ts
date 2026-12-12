/**
 * 「运行时实际地址」的形状判据 —— **纯函数、叶子文件**（不 import 任何东西）。
 *
 * ## 为什么需要它
 *
 * ⚠️ 桌面端脑面绑的是 `127.0.0.1:0` ⇒ ⇒ **端口是系统当场分配的**
 * ⇒ ⇒ 前端**编译期不知道**那个端口 ⇒ ⇒ 它只能从 **Rust 侧**问出来
 * ⇒ ⇒ （`get_brain_face_status` 的 `addr` ＝ 本进程自己占住的那个口）。
 *
 * ⚠️ **「没绑上」的那一格必须能分辨** —— Rust 侧在 bind 成功**之前**
 * ⇒ ⇒ 报回来的是**请求**的地址（`127.0.0.1:0`）⇒ ⇒ **端口 0**
 * ⇒ ⇒ **不是一个能连的地址** ⇒ ⇒ 把它当地址去连 ⇒ ⇒ 连的是**没人听的 0 号口**
 * ⇒ ⇒ 界面说「连不上」而真因是「地址还没拿到」⇒ ⇒ **失败长得像成功**。
 */

/** Rust 侧报上来的实际地址（形状 `host:port`，例如 `127.0.0.1:54321`）。 */
export type RuntimeBrainAddr = string;

/**
 * **进程内**缓存的运行时实际地址 —— **单一真源**。
 *
 * ⚠️ **为什么要有它**：桌面端脑面绑 `127.0.0.1:0` ⇒ ⇒ 那个端口**运行时**
 * ⇒ ⇒ 才知道 ⇒ ⇒ 谁都需要它（store / client / platform 的兜底）⇒ ⇒
 * ⇒ ⇒ 一处存 ⇒ ⇒ 其它地方**只读** ⇒ ⇒ 「两处各存一份」会漂。
 *
 * ⚠️ **为什么不用 store 存**：store 是**持久化**的 ⇒ ⇒ 而这个端口
 * ⇒ ⇒ **每次启动都不一样** ⇒ ⇒ 落盘就成了一具**尸体**（上一轮的端口）
 * ⇒ ⇒ ⇒ 复原时连的是**没人听的旧口** ⇒ ⇒ **失败长得像成功**。
 */
let runtimeAddr: RuntimeBrainAddr | null = null;

/** 写下**运行时实际地址**（Rust 侧 bind 成功后报上来的那个）。 */
export function setRuntimeBrainAddr(addr: RuntimeBrainAddr | null): void {
  const raw = (addr ?? '').trim();
  runtimeAddr = raw ? raw : null;
}

/** 运行时实际地址 —— **还没拿到 ⇒ null**。 */
export function getRuntimeBrainAddr(): RuntimeBrainAddr | null {
  return runtimeAddr;
}

/**
 * 这个地址**能不能拿来连**？
 *
 * ⚠️ **端口 0 不行** —— 它是「**还没绑上**」的形状（Rust 侧请求 127.0.0.1:0）
 * ⇒ ⇒ 端口 0 **永远**连不上 ⇒ ⇒ 拿它去连 ⇒ ⇒ 得到的是一句无意义的错。
 *
 * ⚠️ **空串也不行** —— 那是「**没拿到**」。
 */
export function isUsableBrainAddr(addr: string | null | undefined): boolean {
  const raw = (addr ?? '').trim();
  if (!raw) return false;
  const idx = raw.lastIndexOf(':');
  if (idx < 0) return false;
  const port = Number(raw.slice(idx + 1));
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return false;
  return raw.slice(0, idx).trim().length > 0;
}

/**
 * 实际地址 ⇒ base URL（`http://127.0.0.1:54321`）。
 *
 * ⚠️ **不能用的地址 ⇒ null**（不返回「猜一个」）—— 宁可**没有地址**，
 * 也不许拿一个**猜的**端口顶上去（那正是 2026-11-02 那次事故的形状：
 * 请求成功 ⇒ ⇒ 只是回了一个**别人的**答案 ⇒ ⇒ 界面上看不出任何异常）。
 */
export function brainBaseUrlFromAddr(addr: string | null | undefined): string | null {
  if (!isUsableBrainAddr(addr)) return null;
  const raw = (addr as string).trim()!;
  return raw.startsWith('http://') || raw.startsWith('https://')
    ? raw
    : `http://${raw}`;
}
