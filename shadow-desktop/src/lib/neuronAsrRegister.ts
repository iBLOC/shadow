/**
 * **下载完的 ASR 模型 ⇒ ⇒ 自动注册引擎** —— 纯函数 ＋ 一个写面调用。
 * ============================================================================
 *
 * ## 为什么搬进 lib
 *
 * 2026-12-18「客户端只消费 neuron 模型面」那一刀把**客户端自带的那张
 * 静态模型表**（`lib/modelDownloadService.ts`）连同浏览器下载器与
 * 客户端删除器一起拆了 ⇒ ⇒ 目录面改由 **neuron 的支持面／可得面**供给
 * ⇒ ⇒ 状态层（`stores/modelDownloadStore.ts`）接管了「下载完 ⇒ ⇒ 注册
 * ASR 引擎」这一格 ⇒ ⇒ **状态层不该 import components** ⇒ ⇒ 这一份
 * 搬进 lib。
 *
 * ⚠️ **重导出保留旧路径** —— `components/models/NeuronCatalogCard.tsx`
 * 仍 re-export 这两个函数 ⇒ ⇒ 既有测试的 import 路径不变。
 */

import {
  encephalonClient,
  shouldRegisterAsrEngine,
  type NeuronCatalogEntry,
} from './encephalonClient';
import { neuronBareId } from './neuronModelId';

/**
 * **任务 ⇒ 目录条目** —— 引擎 ＋ reference 各自对上就算同一条。
 *
 * ⚠️ **目录此刻还在手里** —— 任务完结那一刻目录还没刷新 ⇒ ⇒ 得趁刷新前查
 * ⇒ ⇒ 查不到就**不注册**（不许拿一个猜出来的条目去注册）。
 */
export function entryForPullJob(
  job: { engine: string; reference: string },
  entries: readonly NeuronCatalogEntry[],
): NeuronCatalogEntry | null {
  for (const e of entries) {
    if (e.engine === job.engine && (e.default_repo ?? '') === job.reference) {
      return e;
    }
  }
  return null;
}

/**
 * **下载完的 ASR 模型 ⇒ ⇒ 自动注册**（真机读数：大脑的注册面
 * `POST /api/encephalon/neuron/admin/model` ⇒
 * `engine=candle|whisper` ⇒ ⇒ **200**；`sherpa`／`tract` 那一族
 * ⇒ ⇒ **500「Invalid ASR engine」**）。
 *
 * ⚠️ **引擎名不猜**：目录条目自带 `engine_impl`（大脑自报的真
 * AsrImpl 名）⇒ ⇒ 不许客户端自己拼一个。
 *
 * ⚠️ **失败要带出去**（不许静悄悄、也不许换个引擎名糊过去）。
 *
 * ⚠️ 与移动端 `neuron_download_sheet.dart` 的 `_registerAsrIfNeeded`
 * **逐字同源** ⇒ ⇒ 两端「下载完能不能转写」是同一件事。
 */
export async function registerAsrEngineIfNeeded(
  entry: NeuronCatalogEntry,
): Promise<{ registered: boolean; error?: string }> {
  if (!shouldRegisterAsrEngine(entry)) {
    // ⚠️ 不注册的理由**要说清楚**（条目没带 asr 能力词／engine_impl）。
    console.warn(
      `[neuron] 不注册 ASR 引擎（条目没带可用的 asr 能力词／engine_impl）(${entry.id})`,
    );
    return { registered: false };
  }
  const engine = (entry.engine_impl ?? '').trim();
  // ⚠️ **同一份归一**（2026-12-20 真机读数驱动）—— 原来这里是**手写的
  // 第三份**「剥第一段」⇒ ⇒ 三份判据各不相同 ⇒ ⇒ 一处修了一处忘。
  // ⇒ ⇒ 现在统一走 [neuronBareId]：**只有第一段是引擎段才剥** ⇒ ⇒
  // 命名空间（`Qwen/`）不许丢 ⇒ ⇒ `asr/whisper-base` 照旧剥成
  // `whisper-base`。
  const modelId = neuronBareId(entry.id);
  try {
    await encephalonClient.neuron.registerModel({
      capability: 'asr',
      modelId,
      engine,
      ...(entry.path ? { pathOrRepo: entry.path } : {}),
    });
    console.info(`[neuron] ASR 引擎已注册 (${entry.id}, engine=${engine})`);
    return { registered: true };
  } catch (e) {
    // ⚠️ **说真话**：注册失败 ≠ 下载失败，但**不许当没事发生**。
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`[neuron] ASR 引擎注册失败 (${entry.id}, engine=${engine}): ${msg}`);
    return { registered: false, error: msg };
  }
}
