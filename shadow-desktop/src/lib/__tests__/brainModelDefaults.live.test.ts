/**
 * 真客户端探针 —— 桌面端**真** §TelencephalonClient§ 打**真**大脑面。
 *
 * ## 为什么要有它（2026-11-21）
 *
 * 「默认模型归大脑面」那一刀的读数停在**编译级 ＋ 台架单测 ＋ 静态闸** ——
 * ⇒ ⇒ **客户端发的那份载荷，从来没有真被大脑面收过**。
 * ⇒ ⇒ 而那一格正是最容易「每段各自绿、整条不通」的地方：
 * 线形（平铺 vs 嵌套）静默丢字段、三态（缺席 vs 空表）写坏别人的表、
 * 门罩（读门 / 写门）把写操作 401 掉。
 *
 * ## 它怎么跑
 *
 * ⚠️ **要一个真服务器**：先起「长驻的真脸」，它把地址写进文件：
 *   ❶ §cargo test --test model_defaults_http -- --ignored --nocapture§
 *      （端脑仓那一侧；§SHADOW_LIVE_BRAIN_ADDR_FILE§ 指到哪个文件）
 *   ❷ 桌面端带着那个地址跑：
 *      §npx vitest run src/lib/__tests__/brainModelDefaults.live.test.ts§
 *
 * ⚠️ **没设 §SHADOW_LIVE_BRAIN_URL§ ⇒ 整组跳过** ⇒ ⇒ CI 与全量跑**不受影响**
 * ⇒ ⇒ 这一格是**手动**的端到端读数，不是常驻判据。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { TelencephalonClient } from '../telencephalonClient';

const LIVE_URL = process.env.SHADOW_LIVE_BRAIN_URL;
const SHADOW_KEY = process.env.SHADOW_LIVE_BRAIN_SHADOW_KEY ?? '';
const ADMIN_TOKEN = process.env.SHADOW_LIVE_BRAIN_ADMIN_TOKEN ?? '';

/** ⚠️ 没有真服务器 ⇒ **跳过**（不许拿「没跑」冒充「绿」）。 */
const live = LIVE_URL ? describe : describe.skip;

live('桌面端真客户端 ↔ 真大脑面', () => {
  let client: TelencephalonClient;

  beforeAll(() => {
    // ⚠️ **真钥匙从真地方来** —— web 版 admin token 就在 localStorage
    // （与生产同一处，见 lib/adminToken.ts）⇒ ⇒ 这里不是「造一个假的头」。
    window.localStorage.setItem('shadow-admin-token', ADMIN_TOKEN);
    client = new TelencephalonClient({ baseUrl: LIVE_URL as string, apiKey: SHADOW_KEY });
  });

  it('❶ 读得到大脑面那份默认模型（**平铺**，不是嵌套两层）', async () => {
    const view = await client.getBrainModelDefaults();
    expect(view).toHaveProperty('defaults');
    expect(view).toHaveProperty('lobe_defaults');
    // ⚠️ **嵌套两层** ⇒ ⇒ serde 静默丢字段 ⇒ ⇒ 「写进去了、界面说改好了、
    // 其实存的是空的」⇒ ⇒ 顶层不许是表套表。
    expect(view.defaults).not.toHaveProperty('defaults');
  });

  it('❷ 写进去 ⇒ 读回同一份（**真**线形：平铺两格）', async () => {
    const receipt = await client.setBrainModelDefaults(
      { tts: 'live-voice', rerank: 'live-rr' },
      { hippocampus: { embedding: 'live-emb' } },
    );
    expect(receipt.defaults?.tts).toBe('live-voice');
    expect(receipt.lobe_defaults?.hippocampus?.embedding).toBe('live-emb');

    const back = await client.getBrainModelDefaults();
    expect(back.defaults?.tts).toBe('live-voice');
    expect(back.lobe_defaults?.hippocampus?.embedding).toBe('live-emb');
  });

  it('❸ 三态之一：只改全局 ⇒ 逐叶区那份**不动**', async () => {
    // ⚠️ **不传 lobeDefaults** ⇒ ⇒ 键**不带** ⇒ ⇒ 大脑面那份「不动」
    // ⇒ ⇒ 客户端「顺手带上空表」＝把别人的逐叶区表整张清掉（那一族）。
    await client.setBrainModelDefaults({ tts: 'live-voice-2' });
    const view = await client.getBrainModelDefaults();
    expect(view.defaults?.tts).toBe('live-voice-2');
    expect(view.lobe_defaults?.hippocampus?.embedding).toBe('live-emb');
  });

  it('❹ 能力目录读端脑新路由（且**不含** defaults 那两格）', async () => {
    const caps = await client.getCapabilityDefaults();
    expect(caps).not.toHaveProperty('defaults');
    expect(caps).not.toHaveProperty('lobe_defaults');
  });
});
