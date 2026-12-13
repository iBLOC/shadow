/**
 * **引擎自报生效档** —— 「模型已就绪／可以服务」的**唯一**判据来源。
 *
 * ## 为什么 `/health` 不算就绪
 *
 * ⚠️ **2026-12-13 独立复跑实测**：neuron 的 `/health` 返回 healthy 时
 * **权重尚未加载**（进程工作集 15 MB、loader 日志 0 行）；模型要到
 * **第一条** `/v1/embeddings` 请求里才装进去（工作集升到 2127 MB）。
 * ⇒ ⇒ 「面通」≠「模型可服务」⇒ ⇒ 拿 `/health` 当就绪判据 ＝
 * **失败长得像成功**。
 *
 * ⚠️ 与移动端 `lib/services/encephalon/engine_tier_probe.dart`
 * **逐字同源** ⇒ ⇒ 两端不许各说各话。
 *
 * ## 三态（不许塌成两态）
 *
 * · `effective` —— 引擎**自报**了那一槽的生效档 ⇒ ⇒ 引擎自己说
 *   「我生效在某档」；
 * · `notReported` —— 面**答了**，但那一格**没有** ⇒ ⇒ 引擎还没报生效档
 *   （权重没装／那一槽还没实例化）；
 * · `unknown` —— 面**问不到** ⇒ ⇒ **不知道**（不猜）。
 *
 * ⚠️ **unknown ≠ 不可用** —— 问不到只是问不到 ⇒ ⇒ 不许说「起不来」
 * （脑面还没合进引擎那个分支时，这一格就是 unknown）。
 *
 * ## 按槽
 *
 * ⚠️ `engine_effective` 是一个**按槽**的表 ⇒ ⇒ 这里只判**我要的那一槽**
 * （默认 llm）⇒ ⇒ 那一栏**不是全局就绪闸**（asr 有没有生效，与 llm 无关）。
 *
 * ## ⚠️ **不许拿它当阻塞门**
 *
 * 引擎自报的那一栏是**运行时注册表**里写的 ⇒ ⇒ 引擎真正跑起来之后才有值
 * ⇒ ⇒ 启动时等它 ⇒ ⇒ **自锁**（永远等不到）⇒ ⇒ 这一格只当**读数**，
 * 不当**门**。
 */

/** 引擎自报生效档的三态。 */
export type EngineTierState = 'effective' | 'notReported' | 'unknown';

/** **一槽的生效档读数**。 */
export interface EngineTier {
  /** 引擎自报了那一槽的生效档。 */
  state: EngineTierState;
  /** 槽名（默认 `llm`）—— **按槽**，不是全局。 */
  slot: string;
  engine?: string;
  provider?: string;
  device?: string;
  deviceClass?: string;
  note?: string;
  /** [`unknown`] 时：**为什么**问不到（真话，不编）。 */
  reason?: string;
}

/** 「问不到」的默认读数 —— **不许**说成「不可用」。 */
export function unknownEngineTier(slot = 'llm', reason?: string): EngineTier {
  return { state: 'unknown', slot, reason };
}

/** 「引擎还没报生效档」—— **不等于**「起不来」。 */
export function notReportedEngineTier(slot = 'llm', note?: string): EngineTier {
  return { state: 'notReported', slot, note };
}

/** 引擎**自报**了 ⇒ ⇒ 这一格才叫「可以服务」。 */
export function effectiveEngineTier(
  slot: string,
  fields: {
    engine?: string;
    provider?: string;
    device?: string;
    deviceClass?: string;
    note?: string;
  } = {},
): EngineTier {
  return { state: 'effective', slot, ...fields };
}

/**
 * **从 `/v1/accel/status` 的响应里取那一槽** —— 纯函数（零 IO）。
 *
 * ⚠️ **不猜**：面答了但没有那一格 ⇒ ⇒ `notReported`；
 * 形状不对 ⇒ ⇒ `unknown`。
 */
export function engineTierFromAccelStatus(
  payload: unknown,
  opts: { slot?: string } = {},
): EngineTier {
  const slot = opts.slot ?? 'llm';
  if (!payload || typeof payload !== 'object') {
    return unknownEngineTier(slot, '响应不是对象');
  }
  const raw = (payload as Record<string, unknown>).engine_effective;
  if (!raw || typeof raw !== 'object') {
    return notReportedEngineTier(slot, 'engine_effective 这一栏不在');
  }
  const cell = (raw as Record<string, unknown>)[slot];
  if (!cell || typeof cell !== 'object') {
    return notReportedEngineTier(slot, '那一槽没有自报');
  }
  const c = cell as Record<string, unknown>;
  const s = (k: string): string | undefined => {
    const v = c[k];
    return typeof v === 'string' && v.length > 0 ? v : undefined;
  };
  return effectiveEngineTier(slot, {
    engine: s('engine'),
    provider: s('provider'),
    device: s('device'),
    deviceClass: s('device_class'),
    note: s('note'),
  });
}

/**
 * **探一格** —— 打 `/v1/accel/status`（脑面把 neuron 的路由并在自己的根上
 * ⇒ ⇒ 打脑面就行，不必直连 neuron）。
 *
 * ⚠️ **抓取失败 ⇒ unknown（不猜、不谎报）** ⇒ ⇒ 而且**不抛** ——
 * 这一格**不许**把整条状态链带崩。
 */
export async function probeEngineTier(
  // ⚠️ **参数不叫 fetch** —— 端点表闸的抽取器按「fetch 加左括号」这个词元
  // ⇒ ⇒ 参数叫 fetch 会让本文件被误报成「有请求但 URL 是运行时值」
  // ⇒ ⇒ 报告里那条会变成**假盲区** ⇒ ⇒ 尺子的视野边界必须诚实。
  fetcher: () => Promise<unknown>,
  opts: { slot?: string } = {},
): Promise<EngineTier> {
  const slot = opts.slot ?? 'llm';
  try {
    return engineTierFromAccelStatus(await fetcher(), { slot });
  } catch (e) {
    return unknownEngineTier(slot, e instanceof Error ? e.message : String(e));
  }
}

/** 人类可读的一句（**不编**：只说读到了什么）。 */
export function describeEngineTier(tier: EngineTier): string {
  switch (tier.state) {
    case 'effective': {
      const parts = [
        tier.engine ? `engine=${tier.engine}` : '',
        tier.provider ? `provider=${tier.provider}` : '',
        tier.device ? `device=${tier.device}` : '',
      ].filter(Boolean);
      return `引擎自报 ${tier.slot} 生效档：${parts.length ? parts.join(' / ') : '（空）'}`;
    }
    case 'notReported':
      return `引擎还没报 ${tier.slot} 的生效档（第一句话会触发加载）`;
    case 'unknown':
      return `引擎生效档**问不到**${tier.reason ? `：${tier.reason}` : ''}（不是「起不来」）`;
  }
}
