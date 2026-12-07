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

import {
  localOnDiskIdsByCapability,
  neuronCatalogOnDisk,
} from '../telencephalonClient';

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

describe('localOnDiskIdsByCapability —— 盘上有的本地模型（按能力档分组）', () => {
  // ⚠️ **裸名 id**（去掉 engine 前缀）⇒ ⇒ 与「已注册面」同一形状 ⇒ ⇒
  // 下拉里显示的就是下发链点名的那个。
  it('下载完的那枚 ⇒ 归到它那一档（裸名 id）', () => {
    const out = localOnDiskIdsByCapability([
      {
        id: 'tts/vits-zh-aishell3',
        engine: 'tts',
        available: true,
        // ⚠️ **真值**：42,148,978 B ／ 7 件（int8 onnx 39,870,124 ＋
        // lexicon 2,042,943 ＋ tokens 1,671 ＋ 四个 .fst 234,240）。
        size_bytes: 42148978,
        file_count: 7,
        capabilities: ['tts'],
      },
    ]);
    expect(out).toEqual({ tts: ['vits-zh-aishell3'] });
  });

  it('负控：目录里有、目录是空的（零字节＋零文件）⇒ 不算盘上', () => {
    const out = localOnDiskIdsByCapability([
      {
        id: 'tts/vits-zh-aishell3',
        engine: 'tts',
        available: true,
        size_bytes: 0,
        file_count: 0,
        capabilities: ['tts'],
      },
    ]);
    expect(out).toEqual({});
  });

  it('负控：没下载的（available=false）⇒ 不算盘上', () => {
    const out = localOnDiskIdsByCapability([
      {
        id: 'tts/vits-zh-aishell3',
        engine: 'tts',
        available: false,
        size_bytes: 42148978,
        file_count: 7,
        capabilities: ['tts'],
      },
    ]);
    expect(out).toEqual({});
  });

  it('负控：没有能力词 ⇒ 不进任何一档（不猜）', () => {
    const out = localOnDiskIdsByCapability([
      {
        id: 'tts/vits-zh-aishell3',
        engine: 'tts',
        available: true,
        size_bytes: 42148978,
        file_count: 7,
        capabilities: [],
      },
    ]);
    expect(out).toEqual({});
  });
});
