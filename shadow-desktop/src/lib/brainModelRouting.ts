/**
 * 桌面端的**路由面 durable 副本** —— 「全局默认模型」那一枚。
 * ============================================================================
 *
 * ⚠️ **为什么要有这一格**（2026-12-25 真机读数驱动）——
 *
 * 桌面端把「全局默认模型」配成 mimo（能力档卡那一行的 llm），落盘的那份
 * `%APPDATA%\shadow\model-defaults.json` 里 **`defaults.llm` 有值**，
 * 而脑面那份默认模型配置的读者清单（`global_default_consumed`）**不含
 * `llm`** ⇒ ⇒ **那一格没有人读** ⇒ ⇒ 真正决定「对话用哪个模型」的是
 * **路由面** `POST /api/encephalon/lobes/models` 的 `default_model`。
 *
 * ⚠️ **而路由面是内存态** —— 脑仓 `set_global_default_model` 只写内存
 * ⇒ ⇒ **脑面一重启就归零** ⇒ ⇒ 会话取值回落第三档
 * `get_available_model()` ⇒ ⇒ 它把**目录面 id 原样**带出去
 * （`llm/Qwen/Qwen3-0.6B`）⇒ ⇒ neuron 注册面是裸名 `qwen3-0.6b` ⇒ ⇒
 * `404 no_engine_for_model`。
 *
 * ⚠️ **移动端为什么没有这个问题** —— 它有**三件套**：槽位
 * （`brain_model_routing`）＋ 接管/启动链重放 ＋ 运行时补发
 * （`shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart:574-645`）。
 * 桌面端**一件都没有** ⇒ ⇒ 这一格就是桌面端补上那三件套的**落点**。
 *
 * ⚠️ **键名与移动端同名**（`brain_model_routing`）—— 两端是**同一个决定**
 * ⇒ ⇒ 键名一致 ⇒ ⇒ 将来对账时不会看成两件事。
 */

/** 桌面端这份路由副本的 durable 键（与移动端**同名**）。 */
export const BRAIN_MODEL_ROUTING_STORAGE_KEY = 'brain_model_routing';

/**
 * 一份路由面 durable 副本的形状。
 *
 * ⚠️ **只装「全局默认」那一枚** —— 逐叶区覆盖那一半由
 * `LobeModelMatrixCard` 自己那份 `brain_lobe_capability_defaults` 管
 * ⇒ ⇒ 两份各管各的 ⇒ ⇒ 不混在一张表里（混了 ⇒ ⇒ 两处会互相盖）。
 */
export interface BrainModelRoutingSnapshot {
  /**
   * 全局默认模型（**上游模型 id**，不是目录面复合 id）。
   *
   * ⚠️ 空串 ＝ 回落本地（neuron 的盘上权重）。
   */
  defaultModel: string;
}

/** 读 durable 副本 —— 坏数据 ⇒ 空（不许把设置页卡死）。 */
export function readBrainModelRoutingSnapshot(): BrainModelRoutingSnapshot {
  try {
    const raw = globalThis.localStorage?.getItem(BRAIN_MODEL_ROUTING_STORAGE_KEY);
    if (!raw) return { defaultModel: '' };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { defaultModel: '' };
    }
    const v = (parsed as Record<string, unknown>).defaultModel;
    return { defaultModel: typeof v === 'string' ? v.trim() : '' };
  } catch {
    return { defaultModel: '' };
  }
}

/** 写 durable 副本的结果 —— **存没存住要分得清**。 */
export interface RoutingSnapshotWriteResult {
  /** 真的落盘了吗。 */
  ok: boolean;
  /** 没落盘的原因（ok 为 false 时有）。 */
  error?: string;
}

/**
 * 写 durable 副本。
 *
 * ⚠️ **返回「存没存住」，不许静默吞掉** —— 脑面那份是权威、本地这份只是
 * 「重启后重下发」的缓存 ⇒ ⇒ 写进不去**不等于**这次设置没生效 ⇒ ⇒ 但界面
 * **必须说真话**（「已下发到大脑，但本地副本没存住 ⇒ 重启后这一枚会回到
 * 默认」）⇒ ⇒ 否则用户以为「持久了」，重启一次设置全丢 ⇒ ⇒ **失败长得像
 * 成功**。
 *
 * ⚠️ **不抛错** —— 脑面那边已经写成功了 ⇒ ⇒ 抛错会把「**已经生效**」说
 * 成「全失败」⇒ ⇒ 调用方会重试（白重发一遍）⇒ ⇒ 那是另一种撒谎。
 */
export function writeBrainModelRoutingSnapshot(
  snapshot: BrainModelRoutingSnapshot,
): RoutingSnapshotWriteResult {
  const clean = { defaultModel: (snapshot?.defaultModel ?? '').trim() };
  try {
    const storage = globalThis.localStorage;
    // ⚠️ **没有 localStorage**（SSR / 无 DOM 的测试环境）⇒ ⇒ 那也是
    // 「没存住」⇒ ⇒ 不许用一个可选链把它悄悄吞成「存住了」。
    if (!storage) {
      return { ok: false, error: 'localStorage is not available' };
    }
    storage.setItem(BRAIN_MODEL_ROUTING_STORAGE_KEY, JSON.stringify(clean));
    return { ok: true };
  } catch (e) {
    // 存不进去（隐私模式 / 配额满）⇒ ⇒ **说清没存住**，别假装。
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
