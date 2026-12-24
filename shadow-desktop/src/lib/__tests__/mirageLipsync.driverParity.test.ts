/**
 * 对源闸：**判据用的那份镜像**与 `mirage-core` 的 Rust 源码**逐字对齐**。
 *
 * ⚠️ **为什么要有这一格** —— 判据跑的是 TypeScript 镜像（真驱动要 cargo 编译，
 * 而这一刀明令零 cargo）⇒ ⇒ 「镜像与真驱动会不会漂」就是那条尺子本身的成色
 * ⇒ ⇒ 这一格把 Rust 源码里的常量**解析出来**逐个比对 ⇒ ⇒ 漂了就红。
 *
 * ⚠️ **源不在位时怎么办** —— 明说「这一格没验」（跳过并打一行响亮的日志），
 * **不许**拿「镜像自己跟自己比」冒充「与 Rust 源对齐」。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import {
  MIRROR_CONSTANTS,
  VOWELS,
  findMirageDriverSource,
  parseRustDriverConstants,
} from './helpers/resonanceDriverMirror';

const SOURCE = findMirageDriverSource();

describe('镜像 ↔ Rust 源码（对源闸）', () => {
  it('镜像自身的常量是自洽的（永远成立的那一格）', () => {
    // ⚠️ **静音门限必须小于增益分母** —— 否则「响度闸门」永远打不开。
    expect(MIRROR_CONSTANTS.SILENCE_RMS).toBeLessThan(MIRROR_CONSTANTS.GAIN_REF);
    // ⚠️ **三个频带必须互不重叠且递增** —— 重叠 ⇒ 「aa 永远赢不了」那一族。
    const { LOW, MID, HIGH } = MIRROR_CONSTANTS;
    expect(Math.max(...LOW)).toBeLessThan(Math.min(...MID));
    expect(Math.max(...MID)).toBeLessThan(Math.min(...HIGH));
    // ⚠️ **五个元音的名字与规范表一致**（VRM 1.0 的五个口型）。
    expect(MIRROR_CONSTANTS.CENTROIDS.map((c) => c.name).sort()).toEqual(
      [...VOWELS].sort(),
    );
    expect(MIRROR_CONSTANTS.WINDOW % 4).toBe(0);
  });

  describe.skipIf(!SOURCE)('与 mirage-core 的 resonance.rs 逐字比对', () => {
    const rust = SOURCE ? parseRustDriverConstants(readFileSync(SOURCE, 'utf8')) : null;

    it('能解析出 Rust 源码里的那几枚常量', () => {
      expect(rust).not.toBeNull();
    });

    it('窗口／静音门限／缓冲上限一致', () => {
      expect(rust?.WINDOW).toBe(MIRROR_CONSTANTS.WINDOW);
      expect(rust?.SILENCE_RMS).toBe(MIRROR_CONSTANTS.SILENCE_RMS);
      expect(rust?.KEEP_SECS).toBe(MIRROR_CONSTANTS.KEEP_SECS);
    });

    it('三个频带的取点一致', () => {
      expect(rust?.LOW).toEqual([...MIRROR_CONSTANTS.LOW]);
      expect(rust?.MID).toEqual([...MIRROR_CONSTANTS.MID]);
      expect(rust?.HIGH).toEqual([...MIRROR_CONSTANTS.HIGH]);
    });

    it('五个元音的能量模板一致', () => {
      expect(rust?.CENTROIDS).toEqual(
        MIRROR_CONSTANTS.CENTROIDS.map((c) => ({ name: c.name, c: [...c.c] })),
      );
    });

    it('增益分母与打分系数一致', () => {
      expect(rust?.GAIN_REF).toBe(MIRROR_CONSTANTS.GAIN_REF);
      expect(rust?.SCORE_SCALE).toBe(MIRROR_CONSTANTS.SCORE_SCALE);
    });
  });
});

if (!SOURCE) {
  // ⚠️ **响亮地说出来** —— 「这一格没验」不许伪装成「验过了」。
  console.warn(
    '[lipsync] 对源闸**没跑**：mirage-core 的 resonance.rs 不在位（源不在 ⇒ 与 Rust 的逐字对齐这一格未验）',
  );
}