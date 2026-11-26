/**
 * **neuron 目录条目的「已下载」判据** —— 「标志位」与「事实」要分开。
 *
 * ⚠️ **真机读数（2026-11-25）**：`available=true` 而 `size_bytes=0`／
 * `file_count=0` ⇒ ⇒ 那个目录**是空的** ⇒ ⇒ 拿 `available` 说「已下载」
 * ＝**说假话** ⇒ ⇒ 用户点完「下载」看到一枚绿勾，却什么也没拿到。
 *
 * ⚠️ 与移动端 `NeuronCatalogEntry.isOnDisk` **逐字同源**。
 */
import { describe, expect, it } from 'vitest';

import { neuronCatalogOnDisk } from '../telencephalonClient';

describe('neuron 目录条目 —— 盘上真有吗', () => {
  it('❶ available=true 但零字节 ＋ 零文件 ⇒ ⇒ **不在盘上**（不许发绿勾）', () => {
    expect(
      neuronCatalogOnDisk({
        available: true,
        size_bytes: 0,
        file_count: 0,
      }),
    ).toBe(false);
  });

  it('❷ available=true 且有体量 ⇒ ⇒ 在盘上（绿勾照旧）', () => {
    expect(
      neuronCatalogOnDisk({
        available: true,
        size_bytes: 1234,
        file_count: 4,
      }),
    ).toBe(true);
  });

  it('❸ 体量字段没填（null）⇒ ⇒ 保留旧口径（不许在别的设备上把真的说成没有）', () => {
    expect(neuronCatalogOnDisk({ available: true })).toBe(true);
  });

  it('❹ available=false ⇒ ⇒ 永远不在盘上', () => {
    expect(
      neuronCatalogOnDisk({
        available: false,
        size_bytes: 1234,
      }),
    ).toBe(false);
  });
});
