/**
 * ⚠️ **真浏览器真振幅探针**（2026-11-24）
 *
 * ## 为什么要有这一页
 *
 * 桌面端的 VAD 输入是**真麦克风的真能量**（WebAudio RMS）⇒ ⇒ 判据层喂的是
 * **手写的数字**（单测）⇒ ⇒ 「阈值 0.02／3 倍／800ms／0.35」**从没在真环境里
 * 量过一次** ⇒ ⇒ **真浏览器那一格一直欠着**。
 *
 * ## 这一页的纪律
 *
 * ❶ **不许在这里另写一份 RMS 逻辑** ⇒ ⇒ 它**直接 import 产品模块**
 *    （src/lib/voiceEndpointDetector.ts）⇒ ⇒ 量到的就是**产品那条链**。
 * ❷ **不许自己判对错** ⇒ ⇒ 只**如实记录**读数（每一拍的能量 ＋ 阈值演化 ＋
 *    状态迁移时刻）⇒ ⇒ 判定在仪器那一侧（Node）⇒ ⇒ 免得「页内自证」。
 * ❸ **失败要说真话**：拿不到麦克风 ⇒ ⇒ `error` 如实写进结果 ⇒ ⇒ 仪器判
 *    **「判不了」**（EXIT=2），**不许**当成「读到的是安静的」⇒ ⇒ **零值不许当读数**。
 *
 * ## 时长可配（`?ms=`）
 *
 * 标定腿与场景腿的音频长度不同 ⇒ ⇒ 探针页读 URL 上的 `ms` ⇒ ⇒ 录够就停。
 */

import {
  createWebAudioMeter,
  VoiceEndpointDetector,
} from '../../src/lib/voiceEndpointDetector';

export interface VadProbeEvent {
  type: 'speech-start' | 'speech-end' | 'endpoint';
  at: number;
  threshold: number;
  noiseFloor: number;
}

export interface VadProbeResult {
  done: boolean;
  error: string | null;
  /** [相对毫秒, 能量 0..1] */
  levels: Array<[number, number]>;
  /** 阈值变化点：[相对毫秒, 阈值] */
  thresholds: Array<[number, number]>;
  events: VadProbeEvent[];
  /** 逐帧：[相对毫秒, 能量, 当时的阈值, 当时的噪声底] —— **档位判定要靠它** */
  frames: Array<[number, number, number, number]>;
}

const result: VadProbeResult = {
  done: false,
  error: null,
  levels: [],
  thresholds: [],
  events: [],
  frames: [],
};
(window as unknown as { __VAD_RESULT__: VadProbeResult }).__VAD_RESULT__ = result;

/** 录多久（毫秒）—— `?ms=` 可覆盖（标定腿与场景腿长度不同）。 */
const params = new URLSearchParams(location.search);
const DURATION_MS = Number(params.get('ms') ?? 9000);

void (async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const detector = new VoiceEndpointDetector();
    const meter = createWebAudioMeter(stream);
    const t0 = performance.now();
    let lastThreshold = Number.NaN;

    meter.subscribe((level) => {
      const at = performance.now() - t0;
      result.levels.push([Math.round(at), Number(level.toFixed(6))]);

      const speakingBefore = detector.isSpeaking;
      const endpoint = detector.onAmplitude(level);
      const threshold = Number(detector.threshold.toFixed(6));
      const noiseFloor = Number(detector.noiseFloor.toFixed(6));
      result.frames.push([Math.round(at), Number(level.toFixed(6)), threshold, noiseFloor]);

      if (threshold !== lastThreshold) {
        lastThreshold = threshold;
        result.thresholds.push([Math.round(at), threshold]);
      }
      if (detector.isSpeaking !== speakingBefore) {
        result.events.push({
          type: detector.isSpeaking ? 'speech-start' : 'speech-end',
          at: Math.round(at),
          threshold,
          noiseFloor,
        });
      }
      if (endpoint) {
        result.events.push({ type: 'endpoint', at: Math.round(at), threshold, noiseFloor });
      }
    });

    window.setTimeout(() => {
      result.done = true;
      meter.stop();
      stream.getTracks().forEach((track) => track.stop());
      const out = document.getElementById('out');
      if (out) {
        out.textContent = JSON.stringify(
          {
            levels: result.levels.length,
            events: result.events,
            thresholds: result.thresholds.length,
          },
          null,
          2,
        );
      }
    }, DURATION_MS);
  } catch (e) {
    // ⚠️ **失败要说真话** —— 仪器据此判「判不了」，不许当成「读数是安静的」。
    result.error = e instanceof Error ? e.message : String(e);
    result.done = true;
  }
})();
