/**
 * **视频采样** —— 把摄像头变成一串图片附件。
 *
 * ## 为什么是「采帧成图片」
 *
 * ⚠️ **桌面端到端脑**今天**没有**实时视频通道 ⇒ ⇒ 而端脑是**通用 AG-UI 服务**
 * ⇒ ⇒ 不许为它新造一条协议 ⇒ ⇒ ⇒ 于是「视频对话」在桌面端落地成
 * **客户端定期抓一帧 ⇒ ⇒ 变成图片附件 ⇒ ⇒ 随这一轮一起送上去** ⇒ ⇒
 * ⇒ ⇒ **端脑零改动** ⇒ ⇒ ⇒ 端脑**看得见**（它收到的是图片）。
 *
 * ⚠️ 这一族**不是**「假装有视频」—— 帧是**真的**（getUserMedia ＋ canvas
 * 抓帧）⇒ ⇒ 端脑收到的是**真的画面**。
 *
 * ## 采样间隔
 *
 * ⚠️ 默认 2000 ms ⇒ ⇒ 太快会把附件塞爆（每一帧都是一张 PNG）⇒ ⇒
 * ⇒ ⇒ 太慢又不像「对话」⇒ ⇒ 默认值取中间，且**每一轮只留有限张**。
 */

export interface VideoFrameSamplerOptions {
  /** 采样间隔（毫秒）。 */
  intervalMs?: number;
  /** 抓帧失败时的回调（说真话）。 */
  onError?: (message: string) => void;
}

export interface VideoFrameSampler {
  /** 开摄像头并开始采帧。 */
  start(onFrame: (dataUrl: string) => void): Promise<void>;
  /** 停（关摄像头、停定时器）。 */
  stop(): void;
  /** 现在开着吗。 */
  readonly running: boolean;
}

export function createVideoFrameSampler(
  options: VideoFrameSamplerOptions = {},
): VideoFrameSampler {
  const intervalMs = options.intervalMs ?? 2000;
  let stream: MediaStream | null = null;
  let timer: number | null = null;
  let video: HTMLVideoElement | null = null;

  const stop = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video) {
      video.srcObject = null;
      video = null;
    }
  };

  return {
    get running() {
      return timer !== null;
    },
    async start(onFrame) {
      if (timer !== null) return;
      try {
        const media = await navigator.mediaDevices.getUserMedia({ video: true });
        stream = media;
        const el = document.createElement('video');
        el.srcObject = media;
        el.muted = true;
        await el.play();
        video = el;

        const grab = () => {
          if (!video) return;
          const width = video.videoWidth || 640;
          const height = video.videoHeight || 480;
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(video, 0, 0, width, height);
          onFrame(canvas.toDataURL('image/png'));
        };
        // ⚠️ **先抓一帧** ⇒ ⇒ 开了就有画面（不是等两秒才看到东西）。
        grab();
        timer = window.setInterval(grab, intervalMs);
      } catch (e) {
        stop();
        const message = e instanceof Error ? e.message : String(e);
        options.onError?.(message);
        throw e;
      }
    },
    stop,
  };
}
