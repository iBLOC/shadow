import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * **百分比只有一把尺** —— 桌面端 **只有一处** 真的算下载百分比。
 * ============================================================================
 *
 * ## 这一族为什么从「三个消费方」改成「扫描式」
 *
 * ⚠️ 旧判据钉的是 **一份三个文件的名单**（模型页表格／模型卡／本机引擎面板）
 * ⇒ ⇒ 2026-12-18「客户端只消费 neuron 模型面」＋「拆三页」那两刀之后，
 * 其中两个文件 **已经不在了** ⇒ ⇒ 名单式判据开始指着**不存在的文件**
 * ⇒ ⇒ 要么判红、要么判不了 ⇒ ⇒ 尺子对准的是**历史**，不是**今天这份源码**。
 *
 * ⇒ ⇒ 现在改成 **扫描式**（扫遍 `src/`）：
 *
 *   ❶ **除实现那一处外，没有任何实现文件带那条内联公式**（真负控）；
 *   ❷ **凡调用 `pullPercent(` 的文件，必须从 `lib/pullPercent` import**；
 *   ❸ **实现只在 `src/lib/pullPercent.ts` 一处**。
 *
 * ⚠️ **扫的是「实现文件」** —— `__tests__` 目录与 `*.test.ts(x)` 不算
 * 「消费方」（测试文件自己会 **调用** `pullPercent` 去核它 ⇒ ⇒ 那是尺子的
 * 使用者，不是第二个口径）。
 *
 * ⚠️ **为什么这条判据值钱** —— 同一份下载任务在两个面板上显示的数字不一样
 * ⇒ ⇒ 用户看见的是「两个面板在吵」⇒ ⇒ 而这不是编译期能抓的形状。
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', '..');

/** 实现文件清单（测试文件不算「消费方」）。 */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (name === '__tests__' || name === 'node_modules') continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

/** 相对 `src/` 的路径（正斜杠 —— 与仓里其它脚本一个口径）。 */
function rel(file: string): string {
  return relative(SRC, file).split('\\').join('/');
}

const FILES = walk(SRC);

/** 实现住的那一处。 */
const IMPL_REL = 'lib/pullPercent.ts';
const IMPL_PATH = join(SRC, 'lib', 'pullPercent.ts');

/** ⚠️ **旧的自带公式** —— 谁再写一份，谁就跟别处显示不一样的数字。 */
const INLINE_FORMULA = 'Math.round((job.bytes_downloaded / job.total_bytes) * 100)';

/** 「从 lib/pullPercent import」那一行（相对写法深浅都认）。 */
const IMPORTS_FROM_LIB = /from\s+['"][^'"]*pullPercent['"]/;

describe('桌面端百分比口径只有一处', () => {
  it('❶ 除实现那一处外，没有任何实现文件带内联公式', () => {
    const offenders: string[] = [];
    for (const f of FILES) {
      if (f === IMPL_PATH) continue;
      if (readFileSync(f, 'utf8').includes(INLINE_FORMULA)) offenders.push(rel(f));
    }
    expect(offenders).toEqual([]);
  });

  it('❷ 凡调用 pullPercent( 的文件都必须从 lib/pullPercent import', () => {
    const offenders: string[] = [];
    for (const f of FILES) {
      if (f === IMPL_PATH) continue;
      const src = readFileSync(f, 'utf8');
      if (!src.includes('pullPercent(')) continue;
      if (!IMPORTS_FROM_LIB.test(src)) offenders.push(rel(f));
    }
    expect(offenders).toEqual([]);
  });

  it('❸ 实现只住在 lib/pullPercent.ts 一处', () => {
    const impls = FILES.filter((f) =>
      readFileSync(f, 'utf8').includes('export function pullPercent('),
    ).map(rel);
    expect(impls).toEqual([IMPL_REL]);

    const impl = readFileSync(IMPL_PATH, 'utf8');
    expect(impl).toContain('job.percent != null');
    // ⚠️ **算不出就是没有** —— 不许拿字节数冒充百分比。
    expect(impl).toContain('return undefined;');
  });

  it('❹ 尺子不是空转（扫到了实现文件，且那位真消费方就在里面）', () => {
    expect(FILES.length).toBeGreaterThan(50);
    const consumer = FILES.find(
      (f) => rel(f) === 'components/models/NeuronCatalogCard.tsx',
    );
    expect(consumer).toBeDefined();
    const src = readFileSync(consumer as string, 'utf8');
    expect(src).toContain('pullPercent(');
    expect(src).toContain('lib/pullPercent');
  });
});
