import { describe, expect, it } from 'vitest';

import { VoiceEndpointDetector } from '../voiceEndpointDetector';

/**
 * **端点判定（客户端 VAD）**的判据 —— 与移动端那份**逐条对齐**。
 *
 * ⚠️ 移动端那份是 Dart（lib/services/voice_endpoint_detector.dart）⇒ ⇒
 * 两端的参数与裁决顺序**必须一样** ⇒ ⇒ 一边调过阈值，另一边不用重调 ⇒ ⇒
 * ⇒ 这一份钉的是**语义**，不是实现。
 */

/** 可控的假时钟（毫秒）。 */
function fakeClock() {
  let now = 0;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('VoiceEndpointDetector —— 端点判定', () => {
  it('❶ **安静期不许触发端点** —— 一进长对话就是安静 ⇒ ⇒ 那会把「还没说话」当成「说完了」', () => {
    const clock = fakeClock();
    const detector = new VoiceEndpointDetector({ now: clock.now });

    for (let i = 0; i < 60; i += 1) {
      clock.advance(100);
      expect(detector.onAmplitude(0)).toBe(false);
    }
    expect(detector.isSpeaking).toBe(false);
  });

  it('❷ 说话之后静音够久 ⇒ ⇒ **恰好一次**端点', () => {
    const clock = fakeClock();
    const detector = new VoiceEndpointDetector({ now: clock.now });

    for (let i = 0; i < 10; i += 1) {
      clock.advance(100);
      detector.onAmplitude(0.5);
    }
    expect(detector.isSpeaking).toBe(true);

    let endpoints = 0;
    for (let i = 0; i < 14; i += 1) {
      clock.advance(100);
      if (detector.onAmplitude(0)) endpoints += 1;
    }
    expect(endpoints).toBe(1);

    // ⚠️ 端点之后再喂静音 ⇒ ⇒ **不许**再触发（否则一次话发两遍）。
    let again = 0;
    for (let i = 0; i < 30; i += 1) {
      clock.advance(100);
      if (detector.onAmplitude(0)) again += 1;
    }
    expect(again).toBe(0);
  });

  it('❸ **太短不算一段** —— 咳嗽／碰麦 ⇒ ⇒ 那不是一段话', () => {
    const clock = fakeClock();
    const detector = new VoiceEndpointDetector({ now: clock.now });

    for (let i = 0; i < 3; i += 1) {
      clock.advance(100);
      detector.onAmplitude(0.5);
    }
    let endpoints = 0;
    for (let i = 0; i < 20; i += 1) {
      clock.advance(100);
      if (detector.onAmplitude(0)) endpoints += 1;
    }
    expect(endpoints).toBe(0);
  });

  it('❹ 噪声底会**适应**环境，但阈值**封顶** —— 恒定喂 0.4 ⇒ ⇒ 没有上限的话人声自己都高不过阈值', () => {
    const clock = fakeClock();
    const detector = new VoiceEndpointDetector({ now: clock.now });

    let starts = 0;
    for (let i = 0; i < 60; i += 1) {
      clock.advance(100);
      // 开口事件没有对外暴露，但「在说话」是它的真源 ⇒ ⇒ 用它断言。
      detector.onAmplitude(0.4);
      if (detector.isSpeaking) starts += 1;
    }
    expect(starts).toBeGreaterThan(0);
    expect(detector.threshold).toBeLessThanOrEqual(0.35);
  });

  it('❺ **滚动窗口**只由最近的那些拍算 ⇒ ⇒ 窗口满了以后噪声底不回头看老值', () => {
    const clock = fakeClock();
    const detector = new VoiceEndpointDetector({ now: clock.now, windowSize: 4 });

    for (let i = 0; i < 4; i += 1) {
      clock.advance(100);
      detector.onAmplitude(0.9);
    }
    for (let i = 0; i < 4; i += 1) {
      clock.advance(100);
      detector.onAmplitude(0.1);
    }
    expect(detector.noiseFloor).toBeGreaterThan(0.09);
    expect(detector.noiseFloor).toBeLessThan(0.11);
  });

  it('❻ reset ⇒ ⇒ 状态归零（每次开一段都调）', () => {
    const clock = fakeClock();
    const detector = new VoiceEndpointDetector({ now: clock.now });

    for (let i = 0; i < 10; i += 1) {
      clock.advance(100);
      detector.onAmplitude(0.5);
    }
    expect(detector.isSpeaking).toBe(true);

    detector.reset();
    expect(detector.isSpeaking).toBe(false);
    expect(detector.noiseFloor).toBe(0);
    expect(detector.threshold).toBeGreaterThan(0);
  });
});
