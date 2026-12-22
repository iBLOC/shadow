/**
 * Platform detection and feature flags for shadow-desktop.
 *
 * The same frontend codebase produces two distinct artefacts:
 * - **Tauri desktop**: bundled with native WebView, has access to Rust
 *   commands, secure storage, system tray, file system, etc.
 * - **Web SPA**: `pnpm build:web` outputs a plain static site; no native
 *   capabilities, all persistence falls back to `localStorage`.
 *
 * Components should use the predicates here (instead of checking
 * `'__TAURI__'` directly) so that the same code path is taken whether
 * the renderer is the Tauri WebView, a regular browser tab, or a
 * PWA installed from a browser.
 */

import { buildTimeEncephalonUrl } from './endpointDefaults';
import { resolveBrainBaseUrl } from './brainEndpoint';
// ⚠️ **形态判定下沉到叶子模块**（2026-12-22 真机事故那一刀）——
// ⇒ ⇒ `lib/brainEndpoint.ts`（地址解析的唯一口径）**也要**判形态
// ⇒ ⇒ 若它从本文件取 ⇒ ⇒ **循环依赖**（platform → brainEndpoint → platform）
// ⇒ ⇒ 判定逻辑**只有一份**（两份 ⇒ ⇒ 漂移 ⇒ ⇒ 那正是本仓反复踩的坑）。
import { isTauriForm } from './runtimeForm';

/**
 * 现在是 Tauri 形态吗？
 *
 * ⚠️ **这一格是转发** —— 判定逻辑住在 `lib/runtimeForm.ts`（叶子模块）
 * ⇒ ⇒ 一处写、其它地方只读。
 */
export const isTauri = (): boolean => isTauriForm();

export const isWeb = (): boolean => !isTauri();

export const isMobileWeb = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
};

export const isDev = (): boolean => {
  if (typeof import.meta === 'undefined') return false;
  return Boolean(import.meta.env?.DEV);
};

export type Platform = 'tauri' | 'web-desktop' | 'web-mobile';

export const detectPlatform = (): Platform => {
  if (isTauri()) return 'tauri';
  if (isMobileWeb()) return 'web-mobile';
  return 'web-desktop';
};

/**
 * 大脑（encephalon）的地址 —— 桌面端**唯一**的后端。
 *
 * ⚠️ 这个函数叫 prefrontalUrl，但它**不是**「前额叶服务」的地址 ——
 * 大脑把前额叶**内嵌**成自己的一张面（/api/encephalon/prefrontal/*），
 * 而 lib/prefrontalClient.ts 说的是 **prefrontal 独立仓**时代的方言
 * （裸 /api/* + {success,data} 信封）⇒ ⇒ 它今天打的是大脑，但**路径与
 * 响应形状都对不上** ⇒ ⇒ 逐条对照见 scripts/client-endpoint-map.txt
 * （node scripts/check-client-endpoint-map.mjs 盯着那张表不许过期）。
 *
 * - 默认 **http://127.0.0.1:0**（**端口 0** ＝「还没分配」⇒ ⇒ **不可连**）
 *   —— 2026-12-10 随机端口那一刀：Tauri 形态下那张脑面绑的是
 *   `127.0.0.1:0` ⇒ ⇒ 那个口由**系统当场分配** ⇒ ⇒ 真实地址由 **Rust 侧**
 *   交过来（`get_brain_face_status` 的 `addr`）⇒ ⇒ 这里解出来的**只有**
 *   「用户自己配的 > 构建期 VITE > 运行时实际端口」这三档（`lib/brainEndpoint.ts`）。
 *   web 形态下**没有** sidecar，需要构建期地址（VITE_PREFRONTAL_URL）指过去。
 *
 * ⚠️ **它不是「客户端的大脑地址」** —— 客户端的那一个地址是
 * `encephalonClient.getBaseUrl()`（用户可在设置里改 ⇒ 持久化）。
 * ⇒ ⇒ 本函数只服务**旧前额叶方言**的客户端（`lib/prefrontalClient.ts`）
 * ⇒ ⇒ 以及「没有 store 时的兜底」。
 *
 * ⚠️ 旧注释写着「Tauri 默认 8082 / web 用同源」—— 那是从 2026-08-16
 * (7970925) 之前的旧契约留下来的，**今天不成立**；而 platform.test.ts
 * 里对应的那条断言被 it.skip 掉了 ⇒ ⇒ 没人发现 ⇒ ⇒ 现在两处都钉真实契约。
 */
export const prefrontalUrl = (): string =>
  resolveBrainBaseUrl({ buildTimeUrl: buildTimeEncephalonUrl() });

/**
 * ⚠️ 这里**曾经**有过**第二个后端地址** —— `neuronUrl()`
 * （`VITE_NEURON_URL` / `localhost:8085` / `localhost:8083`）—— 客户端拿它
 * 直连 neuron's 自己的 listener 做模型管理（`/v1/models*`）。
 *
 * ⚠️⚠️ **2026-11-02 删掉**（用户拍板：「**坚持嵌入式，所有的入口都在大脑，
 * 由大脑负责路由和分发**」）：
 *
 * * **它本来就不必要** —— neuron's route table 已经被大脑挂在**根**上
 *   （`encephalon/src/api/mod.rs` 的 `build_full_app` ⇒
 *   `outer.merge(neuron_router)`）⇒ ⇒ 大脑那张面**自己就有**
 *   `/v1/models` / `/v1/models/pull` ⇒ ⇒ 客户端只要**一个**地址就够。
 * * **它是一条绕过大脑的入口** —— 直连 neuron ⇒ ⇒ 大脑**不知道** ⇒ ⇒
 *   「谁在读模型列表 / 谁在删模型 / 谁在拉模型」在大脑那一侧**不可见**。
 * * **它是漂移源** —— 用户在设置里改了大脑地址 ⇒ ⇒ 这一半还在打 8085
 *   ⇒ ⇒ 「供应商来自新大脑、本地模型来自老机器」—— 同一个页面两张脸。
 *
 * ⇒ ⇒ 桌面端**只有一个**大脑地址：`encephalonClient.getBaseUrl()`
 * （= store 的 `connection.baseUrl`：用户可配、持久化、重启后复原）。
 */

/**
 * Whether a given OS-level feature is available.
 * Use this to hide / disable UI elements that would otherwise 404
 * when the user runs the web build.
 */
export const features = {
  windowControl: isTauri(),
  tray: isTauri(),
  secureStorage: isTauri(),
  notifications: isTauri(),
  fileSystem: isTauri(),
  desktopOnlyPages: isTauri() ? [] as string[] : ['setup', 'models'],
  // ⚠️ **webrtc / webRtcPeerConnection 两个能力位删掉了**（2026-11-23）——
  // ⇒ ⇒ 客户端那条 WebRTC 腿**整条拆了**（陪伴模式面板 ＋ 独立语音页 ＋
  // webrtcCompanion ＋ companionModeStore）⇒ ⇒ 那条路走的是大脑**没有**的
  // `/api/sessions/{id}/ws` ⇒ ⇒ **死的** ⇒ ⇒ ⇒ 桌面端现在的语音是**HTTP
  // 闭环**（客户端录一段 → voice/transcribe → AG-UI HTTP 送出去）⇒ ⇒
  // ⇒ ⇒ 「这个平台支不支持 WebRTC」**不再是客户端的能力** ⇒ ⇒ 能力位不许留。
  mDNS: isTauri(),
  persistentState: true,
} as const;
