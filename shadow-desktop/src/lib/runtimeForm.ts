/**
 * 「现在是哪种形态」—— **叶子模块**（不 import 任何东西）。
 *
 * ## 为什么它独立成一个文件
 *
 * ⚠️ `lib/platform.ts` 也导出 `isTauri()`，而 `lib/brainEndpoint.ts`
 * （**地址解析的唯一口径**）**也要**判形态 ⇒ ⇒ 若 brainEndpoint 从 platform 取
 * ⇒ ⇒ **循环依赖**（platform → brainEndpoint → platform）
 * ⇒ ⇒ 形态判定**下沉**到本文件 ⇒ ⇒ platform 的 `isTauri` 改为**转发**这里
 * ⇒ ⇒ 判定逻辑**只有一份**（两份 ⇒ ⇒ 漂移 ⇒ ⇒ 那正是本仓反复踩的坑）。
 *
 * ⚠️ **为什么地址解析需要形态**（2026-12-22 真机事故那一刀）：
 *   桌面包**自己**带着脑面（sidecar 内嵌，端口运行时才分配）⇒ ⇒ 运行时
 *   实际口是**新鲜**的；而构建期地址是**构建那一刻**烧进去的 ⇒ ⇒ 可能是死的
 *   ⇒ ⇒ 两条形态**必须**用不同的优先级（见 `lib/brainEndpoint.ts`）。
 */

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  }
}

/** 两种形态：**tauri**（桌面包，带 sidecar）／**web**（纯网页，没有 sidecar）。 */
export type RuntimeForm = 'tauri' | 'web';

/**
 * 现在是 Tauri 形态吗？
 *
 * ⚠️ **判据与旧 `platform.isTauri()` 逐字一致** —— 那份改成了**转发**这里
 * ⇒ ⇒ 一处写、其它地方只读。
 */
export const isTauriForm = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
};

/** 当前形态。 */
export const currentRuntimeForm = (): RuntimeForm => (isTauriForm() ? 'tauri' : 'web');
