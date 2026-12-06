/**
 * **下载百分比**（2026-12-05「下载要百分比／后台下载／断点续传」那一刀）——
 *
 * ⚠️ **分母只有一个**（服务端算的「这份计划要下多少字节」）⇒ ⇒ 服务端给了
 * 就用它；服务端没给（老服务端）⇒ ⇒ 按字节自己算；两边都没有 ⇒ ⇒
 * **没有百分比**（**不许拿「已收字节」冒充** —— 假百分比比没有更坏：它说
 * 「快好了」，其实才下了一个头）。
 *
 * ⚠️ 与移动端 neuron_pull_percent_test.dart **同一口径**（两端不许各算各的
 * ⇒ ⇒ 同一份任务，两端显示的百分比必须一样）。
 */
import { describe, expect, it } from 'vitest';

// ⚠️ **口径只有一处** —— 实现住在 `src/lib/pullPercent.ts`（三处任务行共用）
// ⇒ ⇒ 改口径只改一个文件（改两处 ⇒ 迟早漂）。
import { pullPercent } from '../../../lib/pullPercent';
import type { NeuronPullJob } from '../../../lib/telencephalonClient';

const base: NeuronPullJob = {
  job_id: 'job-1',
  status: 'in_progress',
  reference: 'modelscope:Qwen/Qwen3-0.6B',
  engine: 'llm',
  bytes_downloaded: 0,
};

describe('下载百分比', () => {
  it('❶ 服务端给了百分比 ⇒ 原样用（分母以服务端为准）', () => {
    expect(
      pullPercent({ ...base, bytes_downloaded: 10, total_bytes: 1000, percent: 42 }),
    ).toBe(42);
  });

  it('❷ 服务端没给 ⇒ 按字节自己算', () => {
    expect(pullPercent({ ...base, bytes_downloaded: 250, total_bytes: 1000 })).toBe(25);
  });

  it('❸ 算不出 ⇒ **没有百分比**（不编）', () => {
    expect(pullPercent({ ...base, bytes_downloaded: 12345 })).toBeUndefined();
    expect(pullPercent({ ...base, bytes_downloaded: 10, total_bytes: 0 })).toBeUndefined();
  });

  it('❹ 越界 ⇒ 夹在 0..100（脏数据不许把进度条画爆）', () => {
    expect(pullPercent({ ...base, bytes_downloaded: 5000, total_bytes: 1000 })).toBe(100);
  });
});
