/**
 * **百分比只有一把尺** —— 桌面端三处任务行（模型页表格／模型卡／本机引擎
 * 面板）必须共用 `src/lib/pullPercent.ts` 那一处实现。
 *
 * ⚠️ 为什么这条判据是**形状**而不是渲染：这三处渲染都各自算过一次百分比
 * （各写各的公式）⇒ ⇒ 同一份任务在两个面板上显示的数字不一样 ⇒ ⇒ 用户
 * 看见的是「两个面板在吵」⇒ ⇒ 而这不是编译期能抓的形状。
 *
 * ⚠️ **负控**：任何一个消费方都不许再自带公式（自带 ⇒ 两份口径 ⇒ 迟早
 * 漂；这是本条判据真正要拦的那一半）。
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', '..');

const CONSUMERS = [
  'pages/ModelsPage.tsx',
  'components/models/NeuronCatalogCard.tsx',
  'components/business/LocalEnginePanel/LocalEnginePanel.tsx',
] as const;

/** ⚠️ **旧的自带公式** —— 谁再写一份，谁就跟别的面板显示不一样的数字。 */
const INLINE_FORMULA = 'Math.round((job.bytes_downloaded / job.total_bytes) * 100)';

describe('桌面端百分比口径只有一处', () => {
  it('❶ 三处任务行都从 lib/pullPercent 取口径', () => {
    for (const rel of CONSUMERS) {
      const src = readFileSync(join(SRC, rel), 'utf8');
      expect(src, rel + ' 没有从 lib/pullPercent 取口径').toContain(
        'lib/pullPercent',
      );
      expect(src, rel + ' 没有调用共享口径').toContain('pullPercent(');
    }
  });

  it('❷ 负控：任何消费方都不许自带百分比公式', () => {
    for (const rel of CONSUMERS) {
      const src = readFileSync(join(SRC, rel), 'utf8');
      expect(src, rel + ' 又自己算了一遍百分比').not.toContain(INLINE_FORMULA);
    }
  });

  it('❸ 实现只住在 lib/pullPercent.ts 一处（不许散落在消费方里）', () => {
    const impl = readFileSync(join(SRC, 'lib', 'pullPercent.ts'), 'utf8');
    expect(impl).toContain('export function pullPercent(');
    expect(impl).toContain('job.percent != null');
    // ⚠️ **算不出就是没有** —— 不许拿字节数冒充百分比。
    expect(impl).toContain('return undefined;');
  });
});
