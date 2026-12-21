/**
 * **视频采样** —— 把摄像头变成一串图片附件。
 *
 * ## 为什么是「采帧成图片」
 *
 * ⚠️ **桌面端到大脑**今天**没有**实时视频通道 ⇒ ⇒ 而大脑是**通用 AG-UI 服务**
 * ⇒ ⇒ 不许为它新造一条协议 ⇒ ⇒ ⇒ 于是「视频对话」在桌面端落地成
 * **客户端定期抓一帧 ⇒ ⇒ 变成图片附件 ⇒ ⇒ 随这一轮一起送上去** ⇒ ⇒
 * ⇒ ⇒ **大脑零改动** ⇒ ⇒ ⇒ 大脑**看得见**（它收到的是图片）。
 *
 * ## 为什么走 Rust 原生（2026-12-20）
 *
 * ⚠️ 以前走 webview 的 `getUserMedia({video:true})` ⇒ ⇒ 而 wry 0.55.1
 * （tauri 2.11.2 锁定）的 `PermissionRequested` 处理器**只自动放行剪贴板**
 * ⇒ ⇒ 相机请求没人应答 ⇒ WebView2 默认拒绝 ⇒ ⇒ **永远 NotAllowedError**
 * （真机对照实验：同一台机器同一台相机，授权档出帧 640×480@30，不授权档
 * label 全空＋NotAllowedError）。⇒ ⇒ 采帧整体搬到 **Rust 原生**
 * （`src-tauri/src/camera/`，Media Foundation；非 Windows 平台诚实报
 * `CAMERA_UNSUPPORTED_PLATFORM`）—— 权限闸从根上不存在。
 *
 * ## 设备点名
 *
 * ⚠️ `camera_capture` 支持 `deviceId` 点名（`enumerate_uvc` 给的 id）
 * ⇒ ⇒ 不许让引擎「自挑默认」—— 本机枚举里有 **ToDesk 虚拟相机**，
 * 默认序未必是真相机。今天先走默认序（与旧行为同形）；点名 UI 落在
 * `VideoSourcesCard`（枚举面）那侧。
 *
 * ## 采样间隔
 *
 * ⚠️ 默认 2000 ms ⇒ ⇒ 太快会把附件塞爆（每一帧都是一张 JPEG）⇒ ⇒
 * ⇒ ⇒ 太慢又不像「对话」⇒ ⇒ 默认值取中间，且**每一轮只留有限张**。
 */

import { invoke } from '@tauri-apps/api/core';

export interface VideoFrameSamplerOptions {
  /** 采样间隔（毫秒）。 */
  intervalMs?: number;
  /** 采帧失败时的回调（说真话）。 */
  onError?: (message: string) => void;
}

export interface VideoFrameSampler {
  /** 开摄像头并开始采帧。 */
  start(onFrame: (dataUrl: string) => void): Promise<void>;
  /** 停（停定时器）。 */
  stop(): void;
  /** 现在开着吗。 */
  readonly running: boolean;
}

interface CameraFramePayload {
  jpegB64: string;
  width: number;
  height: number;
  label: string;
}

export function createVideoFrameSampler(
  options: VideoFrameSamplerOptions = {},
): VideoFrameSampler {
  const intervalMs = options.intervalMs ?? 2000;
  let timer: number | null = null;

  const stop = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };

  return {
    get running() {
      return timer !== null;
    },
    async start(onFrame) {
      if (timer !== null) return;
      const grab = async () => {
        const f = await invoke<CameraFramePayload>('camera_capture');
        onFrame(`data:image/jpeg;base64,${f.jpegB64}`);
      };
      const grabOrStop = async () => {
        try {
          await grab();
        } catch (e) {
          // ⚠️ **说真话**：任何一次采帧失败都把「开着」收掉（相机拔了/
          // 被独占了 ⇒ 不许界面上挂着「已开」的假象），错误交 onError。
          stop();
          const message = e instanceof Error ? e.message : String(e);
          options.onError?.(message);
          throw e;
        }
      };
      // ⚠️ **先抓一帧** ⇒ ⇒ 开了就有画面（不是等两秒才看到东西）；
      //    第一帧的失败沿 start 的 Promise 抛出去（调用方 catch 它）。
      await grabOrStop();
      timer = window.setInterval(() => {
        void grabOrStop().catch(() => {
          /* 已由 onError 说出去 */
        });
      }, intervalMs);
    },
    stop,
  };
}
