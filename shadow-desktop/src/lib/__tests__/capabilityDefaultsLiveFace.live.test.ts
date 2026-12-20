/**
 * **真脑面数据 × 出货代码** —— 「默认模型页」候选与红条的承载级读数（2026-12-20）。
 *
 * ⚠️ **为什么要有这一条**：真机页面（装机级）复测被机器级内存耗尽挡住
 * （整包出不来 ⇒ 见台账），而浏览器形态的 web 部署**没有 proxy** ⇒ ⇒ 打不到
 * 脑面 ⇒ ⇒ 这一条用**真脑面的三张面**（逐字取自 127.0.0.1 的脑面）
 * 喂**出货的判据函数** ⇒ ⇒ 读数＝页面那一格算出来的结果。
 *
 * ⚠️ **读数不是截图**：它是**承载级**（真数据 × 出货代码），不是**装机级**
 * （真包冷启动的页面）。两级不许混说。
 *
 * ⚠️ **跑法**（没设环境变量就跳过 ⇒ 不拖累常规套件）：
 *   $env:SHADOW_LIVE_BRAIN_URL='http://127.0.0.1:60138'
 *   $env:SHADOW_LIVE_ADMIN_TOKEN='<admin.key>'
 *   pnpm vitest run src/lib/__tests__/capabilityDefaultsLiveFace.live.test.ts
 */
import { describe, expect, it } from 'vitest';

import {
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  neuronRegisteredByCapability,
  unusableCapabilityDefaults,
  type CatalogProviderEntry,
} from '../capabilityDefaults';

const LIVE_BASE = process.env.SHADOW_LIVE_BRAIN_URL;
const LIVE_TOKEN = process.env.SHADOW_LIVE_ADMIN_TOKEN;

async function getJson(path: string): Promise<any> {
  const r = await fetch(LIVE_BASE + path, {
    headers: LIVE_TOKEN ? { 'X-Admin-Token': LIVE_TOKEN } : {},
    signal: AbortSignal.timeout(20000),
  });
  const txt = await r.text();
  try {
    return JSON.parse(txt);
  } catch {
    throw new Error(path + ' => HTTP ' + r.status + ' 非 JSON：' + txt.slice(0, 120));
  }
}

describe.skipIf(!LIVE_BASE || !LIVE_TOKEN)('真脑面 × 出货代码 —— 默认模型页那一格', () => {
  it('llm 档候选取注册面（不含目录 id）＋ embedding 档「盘上有」仍在 ＋ 红条不误报', async () => {
    const [providersRaw, registeredRaw, defaultsRaw] = await Promise.all([
      getJson('/models/providers'),
      getJson('/api/encephalon/neuron/preview/models'),
      getJson('/model/defaults'),
    ]);
    const providers: CatalogProviderEntry[] = providersRaw?.data ?? providersRaw ?? [];
    const registered = registeredRaw?.models ?? [];
    const brainDefaults = defaultsRaw?.defaults ?? {};

    const catalog = capabilityCandidatesByCapability(providers);
    const neuronRegistered = neuronRegisteredByCapability(registered);
    const options = capabilityOptionsByCapability(
      catalog,
      { engineResolved: [], registered: {} },
      { neuronRegistered },
    );
    const llmIds = options.llm?.map((o) => o.id) ?? [];
    const embeddingIds = options.embedding?.map((o) => o.id) ?? [];
    // eslint-disable-next-line no-console
    console.log('[live] 注册面 =', JSON.stringify(registered));
    // eslint-disable-next-line no-console
    console.log('[live] llm 候选 =', JSON.stringify(llmIds));
    // eslint-disable-next-line no-console
    console.log('[live] embedding 候选 =', JSON.stringify(embeddingIds));
    // eslint-disable-next-line no-console
    console.log('[live] 脑面默认 =', JSON.stringify(brainDefaults));

    // ❶ **目录 id 不许出现**（那一枚大脑解析不到 ⇒ 404）
    expect(llmIds).not.toContain('Qwen/Qwen3-0.6B');
    expect(llmIds).not.toContain('llm/Qwen/Qwen3-0.6B');
    // ❷ **注册面里的 id 在**（这才是能解析的那枚）
    expect(llmIds).toContain('qwen3-0.6b');
    // ❸ **云模型还在**（不许被收窄掉）
    expect(llmIds).toContain('mimo-v2.6-flash');
    // ❹ **embedding 档「盘上有」照旧**（懒注册成立）
    expect(embeddingIds).toContain('all-minilm-l6-v2');

    // ❺ **红条不误报**：脑面那个向量档（all-minilm-l6-v2）**不许**被报红
    const flagged = unusableCapabilityDefaults(
      brainDefaults,
      { engineResolved: [], registered: {} },
      catalog,
      {
        localOnDisk: { embedding: ['all-minilm-l6-v2'] },
        neuronRegistered,
      },
    );
    // eslint-disable-next-line no-console
    console.log('[live] 红条判到的档 =', JSON.stringify(flagged));
    expect(flagged.map((f) => f.modelId)).not.toContain('all-minilm-l6-v2');
  });
});
