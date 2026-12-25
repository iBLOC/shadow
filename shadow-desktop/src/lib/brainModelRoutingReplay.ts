/**
 * 桌面端的**路由面重放** —— 「脑面重启后把全局默认模型装回去」。
 * ============================================================================
 *
 * ⚠️ **为什么要有这一格**（2026-12-25 真机读数驱动）——
 *
 * 脑仓那份路由面状态（`native_lobes` 的 `default_model`）是**内存态**
 * （`encephalon/src/lobes/mod.rs:5155` `set_global_default_model` 只写
 * `Arc<RwLock<Option<String>>>`）⇒ ⇒ **脑面一重启就归零** ⇒ ⇒ 会话取值
 * 回落第三档 `get_available_model()` ⇒ ⇒ 它把**目录面 id 原样**带出去
 * （`llm/Qwen/Qwen3-0.6B`）⇒ ⇒ neuron 注册面是裸名 `qwen3-0.6b` ⇒ ⇒
 * `404 no_engine_for_model`。
 *
 * ⇒ ⇒ 所以桌面端必须补齐移动端那三件套里的**后两件**：
 * **durable 副本**（[brainModelRouting.ts]）＋ **开机/接管重放**（本模块）。
 *
 * ⚠️ **移动端为什么没有这个问题** —— 它三件套齐全：槽位
 * （`brain_model_routing`）＋ 接管/启动链重放 ＋ 运行时补发
 * （`shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart:574-645`）。
 *
 * ⚠️ **跨平台** —— 这一格只经 `fetch` 走 HTTP ⇒ ⇒ Windows／Linux／macOS
 * **同一份实现**（不许写平台专有分支）。
 */

import { neuronBareId } from './neuronModelId';
import { readBrainModelRoutingSnapshot } from './brainModelRouting';
import {
  encephalonClient,
  type ModelProvider,
  type LobeModelsPush,
} from './encephalonClient';

/** 重放的结果 —— **每一格都说真话**。 */
export interface RoutingReplayResult {
  /**
   * 真的重放了吗。
   *
   * ⚠️ `false` 有两种截然不同的成因 ⇒ ⇒ **不许混成一句**：
   * · `skipped` ＝ 没什么要重放（副本空 ＋ 路由面已有值）⇒ ⇒ 不是故障；
   * · `failed` ＝ 有东西要重放但**没成** ⇒ ⇒ 那是故障（必须说真话）。
   */
  replayed: boolean;
  /** 跳过的原因（replayed 为 false 且不是故障时）。 */
  skipped?: 'no-snapshot' | 'already-applied';
  /** 失败的原因（replayed 为 false 且是故障时）。 */
  error?: string;
}

/**
 * 找出**这一枚全局默认模型**归哪家供应商管。
 *
 * ⚠️ **判据与写路径逐字同源**（`CapabilityDefaultsCard.apply` 的 llm
 * 分支）—— 那儿用 `p.id !== 'builtin-neuron' && !!p.api_base &&
 * (p.models ?? []).some((m) => m.id === model)` ⇒ ⇒ 这里**必须同一把尺**
 * ⇒ ⇒ 否则「重放时找不到 owner」⇒ ⇒ 重放静默失败 ⇒ ⇒ 失败长得像成功。
 */
export function findRoutingOwner(
  providers: readonly ModelProvider[],
  modelId: string,
): ModelProvider | undefined {
  const id = (modelId ?? '').trim();
  if (!id) return undefined;
  return providers.find(
    (p) =>
      p.id !== 'builtin-neuron' &&
      !!p.api_base &&
      (p.models ?? []).some((m) => m.id === id),
  );
}

/**
 * 造出**要下发的那一份**路由负载。
 *
 * ⚠️ **路由键是「上游模型 id」（`model_id`）** —— 不是供应商目录的复合 id
 * ⇒ ⇒ 注册成目录 id ⇒ ⇒ 上游回 `Model not exist`（移动端
 * `upstreamModelIdOf` 的语义就是它）。
 *
 * ⚠️ **找不到 owner ⇒ ⇒ 返回 `null`** —— **不许发空负载**（把用户配的路由
 * 静默盖掉：`default_model` 变 null ⇒ ⇒ 用户选的模型当场消失 ⇒ ⇒ 失败长得
 * 像成功）。
 */
export function buildRoutingReplayPayload(
  providers: readonly ModelProvider[],
  modelId: string,
): LobeModelsPush | null {
  const id = (modelId ?? '').trim();
  if (!id) return null;
  const owner = findRoutingOwner(providers, id);
  if (!owner) return null;
  const upstream =
    owner.models?.find((m) => m.id === id)?.model_id?.trim() || id;
  return {
    providers: [{ id: owner.id, base_url: owner.api_base!, model: upstream }],
    default_model: upstream,
  };
}

/**
 * **重放一次** —— 把 durable 副本里的全局默认模型装回脑面路由面。
 *
 * ⚠️ **只在路由面真的空着时才发**（字段不出现＝不动）—— 否则每一次开机
 * 都要重发一遍 ⇒ ⇒ 白花一次远端引擎注册 ⇒ ⇒ 而且会把**用户后来在别的
 * 地方改的**全局默认**盖回旧值（失败长得像成功）。
 *
 * ⚠️ **读不到目录 ⇒ ⇒ 这一发整个不发** —— 拿空目录去下发会把用户配的路由
 * **静默盖掉** ⇒ ⇒ 槽位与脑面都**保持原样** ⇒ ⇒ 等下一次读到真目录再补发。
 */
export async function replayGlobalModelRouting(): Promise<RoutingReplayResult> {
  const snapshot = readBrainModelRoutingSnapshot();
  const wanted = (snapshot.defaultModel ?? '').trim();
  if (!wanted) return { replayed: false, skipped: 'no-snapshot' };

  let providers: ModelProvider[];
  try {
    providers = await encephalonClient.listProviders();
  } catch (e) {
    return { replayed: false, error: String(e) };
  }

  // ⚠️ **路由面已经有值 ⇒ ⇒ 不动** —— 用户可能后来在别处改过。
  try {
    const routing = await encephalonClient.getLobeRouting();
    const current = (routing?.default_model ?? '').trim();
    if (current) return { replayed: false, skipped: 'already-applied' };
  } catch {
    // ⚠️ **读不到路由面 ⇒ ⇒ 不当它有值** ⇒ ⇒ 继续往下（可能要重放）。
  }

  const payload = buildRoutingReplayPayload(providers, wanted);
  if (!payload) {
    // ⚠️ **说不清是哪一枚 ⇒ ⇒ 如实说**（不许静默跳过）。
    return {
      replayed: false,
      error: `no provider owns the saved global default model "${wanted}"`,
    };
  }
  try {
    await encephalonClient.setLobeModels(payload);
    return { replayed: true };
  } catch (e) {
    return { replayed: false, error: String(e) };
  }
}

/**
 * **给「已注册面」用的裸 id** —— 供判据与日志引用。
 *
 * ⚠️ **只归一，不改语义** —— 与写路径共用 [neuronBareId] ⇒ ⇒ 一份实现。
 */
export function bareRoutingModelId(id: string): string {
  return neuronBareId(id);
}
