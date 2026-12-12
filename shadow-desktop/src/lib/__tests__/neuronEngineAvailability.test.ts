/**
 * 「WeVisOne 注册失败」那一刀（2026-12-08）的**桌面端判据**。
 *
 * ## 这一刀在修什么
 *
 * 真机读数（Fold 5 / SM-F946U，mobile-memory 档）：neuron 的目录面里
 * 「llm/tencent/WeVisOne-VL-2B」那一枚 engine_impl=mistralrs ⇒ ⇒ 而那一版
 * 产物里**没有**那一族引擎 ⇒ ⇒ 端脑回
 * **500「Invalid LLM engine: unknown LlmImpl: mistralrs」** ⇒ ⇒ 而**移动端**
 * 已经据实说「引擎没编」了，**桌面端还在按「盘上有没有」判** ⇒ ⇒ 两端口径
 * 分叉（同一枚模型，手机上选不到、电脑上能选 ⇒ ⇒ 选了必败）。
 *
 * ⇒ ⇒ 桌面端这一刀：**同一把尺**（neuron 的 supported / unsupported_reason）
 * ⇒ ⇒ 三处候选面都不许出现那一族。
 *
 * ⚠️ **这一组跑的是真数据** —— 「fixtures/neuron/catalog-models.json」＝ 真机上
 * GET /v1/models 的**逐字回包**（**54 条**）⇒ ⇒ 与移动端判据吃的是**同一份**
 * ⇒ ⇒ 两端对着同一批真实数据跑 ⇒ ⇒ 不会各说各话。
 *
 * ⚠️ **这 54 条是两次真机读数合起来的**（别当它是**一次**回包）：
 *   · **52 条**＝ Fold 5 / mobile-memory 档 2026-12-08 的回包；
 *   · **2 条**＝ `embedding/Qwen/Qwen3-Embedding-0.6B-GGUF` ＋
 *     `embedding/lainsoykaf/WeMM-Embedding-2B-GGUF`（neuron 2026-12-12 接上的
 *     两族**解码器型**向量化，官方 GGUF 那族与多模态那族）⇒ ⇒ 条目本体
 *     逐字取自**当前** neuron 的回包，而设备相关的四格（`available`／`path`／
 *     `size_bytes`／`file_count`）按 Fold 5 那台设备的真相写（这两族**没下到
 *     那台设备** ⇒ false/null）⇒ ⇒ 计数（`supported_count`／`available_count`）
 *     由 `data` **重算**，不是手填的。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  localOnDiskIdsByCapability,
  neuronModelId,
  neuronUnsupportedById,
  type NeuronCatalogEntry,
} from '../telencephalonClient';
import {
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  type CatalogProviderEntry,
} from '../capabilityDefaults';

/** 读父仓里的共享 fixture（候选路径三选一 —— 与移动端同一办法）。 */
function readSharedFixture(relative: string): string {
  const candidates = [
    resolve(process.cwd(), '..', relative),
    resolve(process.cwd(), relative),
    resolve(process.cwd(), '../..', relative),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return readFileSync(candidate, 'utf8');
  }
  throw new Error(
    '找不到共享 fixture。试过：' +
      candidates.join(' | ') +
      '（当前工作目录 ' +
      process.cwd() +
      '）',
  );
}

/** 真机目录面（Fold 5 / mobile-memory 档，读数 2026-12-08）。 */
const RAW_ROWS: NeuronCatalogEntry[] = (
  JSON.parse(readSharedFixture('fixtures/neuron/catalog-models.json')) as {
    data: NeuronCatalogEntry[];
  }
).data;

/**
 * 把某几枚改成「**盘上有**」—— 真机上 llm 那一档**一枚都没下载** ⇒ ⇒
 * 不改的话，这一档的候选本来就会被 available 那一格挡掉 ⇒ ⇒ 判据就成了
 * **恒绿**（尺子空转）。
 */
function withOnDisk(ids: string[]): NeuronCatalogEntry[] {
  return RAW_ROWS.map((row) =>
    ids.includes(row.id)
      ? { ...row, available: true, size_bytes: 123, file_count: 4 }
      : { ...row },
  );
}

/** 端脑「内置 neuron 供应商」那条读视图（桌面端候选的真实来源）。 */
function builtinNeuronProvider(rows: NeuronCatalogEntry[]): CatalogProviderEntry[] {
  return [
    {
      name: '本地 neuron（内置）',
      provider_type: 'neuron',
      models: rows.map((row) => ({
        // ⚠️ **裸名 id**（端脑 catalog_models_from_state 就是这么给的）⇒ ⇒
        // 与目录面那条**同一形状** ⇒ ⇒ 两边能对上。
        id: neuronModelId(row.id),
        name: neuronModelId(row.id),
        capabilities: row.capabilities ?? [],
        available: row.available,
      })),
    },
  ];
}

describe('真机目录面（共享 fixture，读数 2026-12-08）', () => {
  it('❶ 那一枚在真机目录面就说「不能服务」，并点名了哪一族引擎', () => {
    const e = RAW_ROWS.find((r) => r.id === 'llm/tencent/WeVisOne-VL-2B');
    expect(e, '真机目录面里必须有这一枚').toBeTruthy();
    expect(e?.supported).toBe(false);
    expect(e?.unsupported_reason ?? '').toContain('mistralrs');
  });

  it('❷ 映射的键是**裸名 id**（与候选面的 id 同一形状）', () => {
    const map = neuronUnsupportedById(RAW_ROWS);
    // ⚠️ **这一格钉住「键的形状」** —— 桌面端候选 id 来自端脑内置供应商那条
    // 读视图（裸名）⇒ ⇒ 映射也必须是裸名 ⇒ ⇒ 否则两边对不上 ⇒ ⇒ 那一族
    // 照样进下拉（= 这一刀白做）。
    expect(map['tencent/WeVisOne-VL-2B']).toContain('mistralrs');
    expect(map['llm/tencent/WeVisOne-VL-2B']).toBeUndefined();
  });

  it('❸ 负控：supported 为 true 的那一族不进这张表（不许把「能服务」说成「不能」）', () => {
    const map = neuronUnsupportedById(RAW_ROWS);
    expect(map['minicpm5-1b']).toBeUndefined();
    expect(map['qwen3-0.6b']).toBeUndefined();
  });
});

describe('盘上候选（localOnDiskIdsByCapability）', () => {
  it('❹ 权重**在盘上**、但那一族引擎没编 ⇒ ⇒ 仍不许进候选', () => {
    const rows = withOnDisk([
      'llm/tencent/WeVisOne-VL-2B',
      'llm/minicpm5-1b',
    ]);
    const out = localOnDiskIdsByCapability(rows);
    expect(out.llm ?? []).not.toContain('tencent/WeVisOne-VL-2B');
    // ⚠️ **对照组**（candle 那一族，真机目录面说能服务）⇒ ⇒ 照旧进。
    expect(out.llm ?? []).toContain('minicpm5-1b');
  });

  it('❺ 负控：supported 缺席（老大脑没这一列）⇒ ⇒ 放行（判不了 ≠ 判成不行）', () => {
    const rows: NeuronCatalogEntry[] = [
      {
        id: 'llm/qwen3-0.6b',
        engine: 'llm',
        available: true,
        size_bytes: 123,
        file_count: 4,
        capabilities: ['llm'],
      },
    ];
    const out = localOnDiskIdsByCapability(rows);
    expect(out.llm ?? []).toContain('qwen3-0.6b');
  });
});

describe('候选面（capabilityOptionsByCapability）', () => {
  it('❻ 那一族不进对话下拉 —— **哪怕权重在盘上**（那正是用户截图那一格）', () => {
    const rows = withOnDisk([
      'llm/tencent/WeVisOne-VL-2B',
      'llm/minicpm5-1b',
    ]);
    const candidates = capabilityCandidatesByCapability(builtinNeuronProvider(rows));
    const options = capabilityOptionsByCapability(
      candidates,
      { engineResolved: [], registered: {} },
      { unsupportedById: neuronUnsupportedById(rows) },
    );
    const ids = (options.llm ?? []).map((o) => o.id);
    expect(ids).not.toContain('tencent/WeVisOne-VL-2B');
    expect(ids).toContain('minicpm5-1b');
  });

  it('❼ 反例：**没有那把尺时它确实会进下拉** ⇒ ⇒ 这一格不是恒绿', () => {
    const rows = withOnDisk(['llm/tencent/WeVisOne-VL-2B']);
    const candidates = capabilityCandidatesByCapability(builtinNeuronProvider(rows));
    const options = capabilityOptionsByCapability(
      candidates,
      { engineResolved: [], registered: {} },
      // ⚠️ **故意不传那把尺**（＝ 2026-12-08 之前的桌面端行为）⇒ ⇒ 那一枚
      // 必然进下拉 ⇒ ⇒ 证明上面那条断言是真的在拦它。
      {},
    );
    expect((options.llm ?? []).map((o) => o.id)).toContain(
      'tencent/WeVisOne-VL-2B',
    );
  });

  it('❽ 「已注册面」那一档：**盘上 id** 里的那一族同样不许被并进去', () => {
    const rows = withOnDisk(['llm/tencent/WeVisOne-VL-2B']);
    const options = capabilityOptionsByCapability(
      {},
      { engineResolved: [], registered: { llm: [] } },
      {
        localOnDisk: { llm: ['tencent/WeVisOne-VL-2B', 'minicpm5-1b'] },
        unsupportedById: neuronUnsupportedById(rows),
      },
    );
    const ids = (options.llm ?? []).map((o) => o.id);
    expect(ids).not.toContain('tencent/WeVisOne-VL-2B');
    expect(ids).toContain('minicpm5-1b');
  });
});
