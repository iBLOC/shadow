/**
 * 分档候选面 —— **两套命名空间的并集**（本地注册表 ＋ 云供应商目录）。
 *
 * ⚠️ 哪几档要并：大脑的分流是「解析出的 id 先查**云供应商模型表** ⇒ 命中
 * 就代理云端；否则才进本地引擎注册表」⇒ ⇒ 目录面里标了那一档的云模型 id
 * **真的能用**：
 * · `image_gen`：`api/images.rs` 一直有云腿；
 * · `asr` / `tts`：`api/voice.rs` 2026-11-14 起补上同一形状的云腿
 *   （小米 MiMo 的 `mimo-v2.5-tts` / `mimo-v2.5-asr` 就是从这里进的分档卡）。
 *
 * ⚠️ **但内置 neuron 目录的本地 id 不并**（asr/tts 档）：那是另一套命名
 * 空间（`whisper-base` 要**注册**了才能用）⇒ ⇒ 并进来就是「存得进去、
 * 用不了」（2026-11-09 实测根因——别让它回来）。
 *
 * ⚠️ 与移动端 `brain_model_source_provider.dart` 的 `catalogResolvedTiers`
 * ＋ `cloudOnlyUnionTiers` 是同一条判据的两份实现 —— 这两份**必须同一
 * 口径**（本文件钉桌面这份）。
 */
import { describe, expect, it } from 'vitest';

import {
  CATALOG_RESOLVED_TIERS,
  CLOUD_ONLY_UNION_TIERS,
  TELEENCEPHALON_UNSERVED_TIERS,
  capabilityCandidatesByCapability,
  capabilityOptionsByCapability,
  clearedCapabilityDefaults,
  isServedCapability,
  isVisionCapableOption,
  unusableCapabilityDefaults,
  type CatalogProviderEntry,
  type CapabilityModelCandidate,
  type EngineResolvedInfo,
  consumedCapabilityTiers,
  unconsumedCapabilityTiers,
} from '../capabilityDefaults';

const catalog: Record<string, CapabilityModelCandidate[]> = {
  image_gen: [
    { id: 'moss-image', label: 'Candle · MOSS', cloud: false },
    { id: 'cogview-4', label: 'Zhipu · CogView-4', cloud: true },
  ],
  asr: [
    { id: 'whisper-base', label: '本地 neuron（内置） · whisper-base', cloud: false },
    { id: 'mimo-v2.5-asr', label: 'Xiaomi MiMo · mimo-v2.5-asr', cloud: true },
  ],
  tts: [
    { id: 'voxcpm2', label: '本地 neuron（内置） · voxcpm2', cloud: false },
    { id: 'mimo-v2.5-tts', label: 'Xiaomi MiMo · mimo-v2.5-tts', cloud: true },
    {
      id: 'mimo-v2.5-tts-voiceclone',
      label: 'Xiaomi MiMo · mimo-v2.5-tts-voiceclone',
      cloud: true,
    },
    {
      id: 'mimo-v2.5-tts-voicedesign',
      label: 'Xiaomi MiMo · mimo-v2.5-tts-voicedesign',
      cloud: true,
    },
  ],
  // ⚠️ 官方目录里的**对话**那三条（2026-11-15 逐字）⇒ ⇒ 它们**不许**混进
  // 语音档 ⇒ ⇒ 这一格是「分档要真分对」的负控。
  llm: [
    { id: 'mimo-v2.6-pro', label: 'Xiaomi MiMo · mimo-v2.6-pro', cloud: true },
    { id: 'mimo-v2.6-flash', label: 'Xiaomi MiMo · mimo-v2.6-flash', cloud: true },
    {
      id: 'mimo-v2.6-pro-ultraspeed',
      label: 'Xiaomi MiMo · mimo-v2.6-pro-ultraspeed',
      cloud: true,
    },
  ],
};

describe('capabilityCandidatesByCapability —— 云/本地分家', () => {
  it('内置 neuron 目录 ⇒ cloud:false；云供应商 ⇒ cloud:true', () => {
    const providers: CatalogProviderEntry[] = [
      {
        name: '本地 neuron（内置）',
        provider_type: 'neuron',
        models: [{ id: 'whisper-base', capability: 'asr' }],
      },
      {
        // ⚠️ **官方目录真表**（2026-11-15 逐字：7 条，其中 4 条语音）⇒ ⇒
        // 夹具不许再用假 id（官方目录里没有 `mimo-2.5-tts` 那种）。
        name: 'Xiaomi MiMo',
        provider_type: 'openai_compatible',
        models: [
          { id: 'mimo-v2.5-asr', capability: 'asr' },
          { id: 'mimo-v2.5-tts', capability: 'tts' },
          { id: 'mimo-v2.5-tts-voiceclone', capability: 'tts' },
          { id: 'mimo-v2.5-tts-voicedesign', capability: 'tts' },
          { id: 'mimo-v2.6-pro', capability: 'llm' },
          { id: 'mimo-v2.6-flash', capability: 'llm' },
          { id: 'mimo-v2.6-pro-ultraspeed', capability: 'llm' },
        ],
      },
    ];
    const out = capabilityCandidatesByCapability(providers);
    expect(out.asr?.map((c) => [c.id, c.cloud])).toEqual([
      ['whisper-base', false],
      ['mimo-v2.5-asr', true],
    ]);
    expect(out.tts?.map((c) => [c.id, c.cloud])).toEqual([
      ['mimo-v2.5-tts', true],
      ['mimo-v2.5-tts-voiceclone', true],
      ['mimo-v2.5-tts-voicedesign', true],
    ]);
    // ⚠️ 对话那三条归对话档（不许混进语音档）。
    expect(out.llm?.map((c) => c.id)).toEqual([
      'mimo-v2.6-pro',
      'mimo-v2.6-flash',
      'mimo-v2.6-pro-ultraspeed',
    ]);
  });
});

describe('isVisionCapableOption —— 「能不能看图」判的是**形态**（不是能力档）', () => {
  it('形态优先：vlm / vslm ⇒ 能看图；llm / slm ⇒ 不能', () => {
    expect(isVisionCapableOption({ modelClass: 'vlm' })).toBe(true);
    expect(isVisionCapableOption({ modelClass: 'vslm' })).toBe(true);
    // ⚠️ **负控** —— 用户原话「llm 不能兼容成 vlm」⇒ ⇒ 形态 `llm` 的那一枚
    // **不许**被当成能看图 ⇒ ⇒ 枕叶那一档不许拿它当选项（给一个必然失败
    // 的选项 ＝ 失败长得像成功）。
    expect(isVisionCapableOption({ modelClass: 'llm' })).toBe(false);
    expect(isVisionCapableOption({ modelClass: 'slm' })).toBe(false);
  });

  it('⚠️ 形态缺席（老大脑）⇒ 才看模态；形态与模态矛盾时**形态说了算**', () => {
    // 旧版大脑只给模态 ⇒ ⇒ 模态里有 image ⇒ 能看图。
    expect(isVisionCapableOption({ inputModalities: ['text', 'image'] })).toBe(true);
    expect(isVisionCapableOption({ inputModalities: ['text'] })).toBe(false);
    // ⚠️ **大脑说它是 vlm ⇒ 就是 vlm**（哪怕模态那一列空着）⇒ ⇒ 客户端
    // **不许**自己再推一遍（推两遍 ⇒ ⇒ 两份真相 ⇒ ⇒ 必漂）。
    expect(isVisionCapableOption({ modelClass: 'vlm', inputModalities: [] })).toBe(true);
    // ⚠️ 形态与模态**矛盾**时（大脑由模态推形态 ⇒ ⇒ 线上不会发生）⇒ ⇒
    // **形态优先**（判据顺序钉死）—— 不许在这儿按模态把它翻过来。
    expect(
      isVisionCapableOption({ modelClass: 'llm', inputModalities: ['text', 'image'] }),
    ).toBe(false);
  });
});

describe('capabilityOptionsByCapability —— 已注册面 ∪ 目录面（三档）', () => {
  it('image_gen：本地注册的在前、目录面的补在后、同 id 只留一条', () => {
    const info: EngineResolvedInfo = {
      engineResolved: ['image_gen'],
      registered: { image_gen: ['moss-image'] },
    };
    const out = capabilityOptionsByCapability(catalog, info);
    expect(out.image_gen.map((o) => o.id)).toEqual(['moss-image', 'cogview-4']);
    // 同一个 id 两套显示名更让人困惑 ⇒ 用目录面那份。
    expect(out.image_gen[0].label).toBe('Candle · MOSS');
  });

  it('asr/tts：只并**云供应商**的 id（小米 MiMo），内置目录的本地 id 不并', () => {
    const info: EngineResolvedInfo = {
      engineResolved: ['asr', 'tts'],
      registered: { asr: ['whisper-model'], tts: [] },
    };
    const out = capabilityOptionsByCapability(catalog, info);
    // whisper-model（已注册面）在前；目录面里只有云的 mimo-v2.5-asr 补进来，
    // 内置的 whisper-base **不许**回来（那是「选了必然失败」的另一族）。
    expect(out.asr.map((o) => o.id)).toEqual(['whisper-model', 'mimo-v2.5-asr']);
    // 本地一个都没注册 ⇒ 目录面里云的 MiMo（官方三条 TTS）就是全部候选。
    expect(out.tts.map((o) => o.id)).toEqual([
      'mimo-v2.5-tts',
      'mimo-v2.5-tts-voiceclone',
      'mimo-v2.5-tts-voicedesign',
    ]);
  });

  it('放行名单是四档（asr/tts/image_gen/video_gen —— 改名单要连移动端一起改）', () => {
    // ⚠️ **video_gen 入列**（2026-11-21）：大脑 `videos.rs` 的门面走云供应商表
    // （与 images/voice 同形）⇒ 目录面标了 video_gen 的云 id **真的能用**；
    // 不在列 ⇒ 能力页视频档候选永远空（用户原话「视频模型无法被选择」）。
    expect([...CATALOG_RESOLVED_TIERS].sort()).toEqual([
      'asr',
      'image_gen',
      'tts',
      'video_gen',
    ]);
    // 其中只收云条目的三档（image_gen 维持整档并的原状；video_gen 没有
    // 本地引擎命名空间 ⇒ 只并云）。
    expect([...CLOUD_ONLY_UNION_TIERS].sort()).toEqual(['asr', 'tts', 'video_gen']);
  });
});

/**
 * **一键修复**（2026-12-20）—— 判据说真话之后，红条里剩下那一批是**真的**
 * 用不了 ⇒ ⇒ 只报一条红字 ＝ 把活留给用户 ⇒ ⇒ 给一个「重置成不指定」的
 * 一键出口。
 */
describe('clearedCapabilityDefaults —— 一键修复（重置成「不指定」）', () => {
  it('只清掉点名的那几档；别的档位一个字不许动', () => {
    const next = clearedCapabilityDefaults(
      { llm: 'mimo-v2.6-flash', embedding: 'wemm-embedding-2b' },
      { llm: 'mimo-v2.6-flash', asr: 'mimo-v2.5-asr', embedding: 'wemm-embedding-2b' },
      ['embedding'],
    );
    expect(next.embedding).toBeUndefined();
    expect(next.asr).toBe('mimo-v2.5-asr');
    expect(next.llm).toBe('mimo-v2.6-flash');
  });

  it('⚠️ 基线是「本地副本 ∪ 大脑当前值」（大脑那一面是整份替换）', () => {
    // 只拿本地那份去发 ⇒ ⇒ 大脑那边设过的档位会被抹掉。
    const next = clearedCapabilityDefaults(
      { llm: 'mimo-v2.6-flash' },
      { asr: 'mimo-v2.5-asr' },
      ['embedding'],
    );
    expect(next).toEqual({ llm: 'mimo-v2.6-flash', asr: 'mimo-v2.5-asr' });
  });

  it('空名单 ⇒ 原样返回（不许顺手抹别的档）', () => {
    expect(
      clearedCapabilityDefaults({ llm: 'mimo-v2.6-flash' }, { asr: 'x' }, []),
    ).toEqual({ llm: 'mimo-v2.6-flash', asr: 'x' });
  });
});
describe('unusableCapabilityDefaults —— 别把「能用」报成「用不了」', () => {
  const info: EngineResolvedInfo = {
    engineResolved: ['asr', 'tts', 'image_gen'],
    registered: { asr: ['whisper-model'], tts: [], image_gen: [] },
  };

  it('云模型 id（在目录面里）⇒ 不算用不了（三档同理）', () => {
    expect(
      unusableCapabilityDefaults(
        { image_gen: 'cogview-4', asr: 'mimo-v2.5-asr', tts: 'mimo-v2.5-tts' },
        info,
        catalog,
      ),
    ).toEqual([]);
  });

  it('⚠️ 内置目录的本地 id（asr/tts）照旧要报（大脑解析不到）', () => {
    const flagged = unusableCapabilityDefaults(
      { asr: 'whisper-base', tts: 'voxcpm2' },
      info,
      catalog,
    );
    expect(flagged.map((f) => f.modelId).sort()).toEqual(['voxcpm2', 'whisper-base']);
  });

  it('⚠️ 放行不是「一律不报」：两处都不在的 id 照旧要说', () => {
    expect(
      unusableCapabilityDefaults({ image_gen: 'not-anywhere' }, info, catalog),
    ).toHaveLength(1);
    expect(
      unusableCapabilityDefaults({ tts: 'gone-model' }, info, catalog),
    ).toHaveLength(1);
  });

  it('不传目录面 ⇒ 回到旧口径（目录面的云 id 会被报 —— 调用方必须传）', () => {
    expect(
      unusableCapabilityDefaults({ image_gen: 'cogview-4' }, info),
    ).toHaveLength(1);
    expect(
      unusableCapabilityDefaults({ tts: 'mimo-v2.5-tts' }, info),
    ).toHaveLength(1);
  });

  it('⚠️ 「盘上有」⇒ 放行（2026-12-20 真机读数驱动 —— 报假红条就是这一格）', () => {
    // ⚠️ 真机逐字：桌面端「默认模型」页顶部那条红条点名「向量模型 ·
    // wemm-embedding-2b」⇒ ⇒ 而**盘上真的有**那份权重（2,227,999,488 B，
    // 两件并排）⇒ ⇒ 真机 POST `/v1/embeddings`（model=wemm-embedding-2b）
    // ⇒ ⇒ **2048 维、26 s 出结果** ⇒ ⇒ 那条路本来就能跑 ⇒ ⇒
    // 「已注册面此刻为空」≠「跑不起来」（neuron 的懒注册是**消费时**才填）。
    const embedInfo: EngineResolvedInfo = {
      engineResolved: [],
      registered: { embedding: [] },
    };
    expect(
      unusableCapabilityDefaults(
        { embedding: 'wemm-embedding-2b' },
        embedInfo,
        catalog,
        { localOnDisk: { embedding: ['wemm-embedding-2b'] } },
      ),
    ).toEqual([]);
  });

  it('⚠️ 负控：盘上没有 ⇒ 照旧要报（放行不是「一律不报」）', () => {
    const embedInfo: EngineResolvedInfo = {
      engineResolved: [],
      registered: { embedding: [] },
    };
    // 盘上是**别的**那一枚 ⇒ ⇒ 这一枚不在盘上 ⇒ ⇒ 照旧报。
    expect(
      unusableCapabilityDefaults(
        { embedding: 'wemm-embedding-2b' },
        embedInfo,
        catalog,
        { localOnDisk: { embedding: ['all-minilm-l6-v2'] } },
      ).map((f) => f.modelId),
    ).toEqual(['wemm-embedding-2b']);
    // 这一档压根不在「盘上」那张表里 ⇒ ⇒ 照旧报。
    expect(
      unusableCapabilityDefaults({ embedding: 'wemm-embedding-2b' }, embedInfo, catalog).map(
        (f) => f.modelId,
      ),
    ).toEqual(['wemm-embedding-2b']);
  });
});

/**
 * ⚠️ **第 10 档 `video_gen`**（2026-11-16）—— 「词表里有」与「大脑服务」
 * 是**两句话**。
 *
 * ⚠️ 大脑 → neuron **整条链没有视频生成端点**（官方那套是「创建 ⇒ 轮询
 * ⇒ 取文件」三步）⇒ ⇒ 这一档在词表里、大脑**不服务** ⇒ ⇒ 客户端必须
 * 说清「这一档现在调不了」⇒ ⇒ 否则给用户一个必然失败的选项
 * （**存得进去、用不了**）。
 */
describe('第 10 档 video_gen —— 「词表里有」≠「大脑服务」', () => {
  const videoCatalog: Record<string, CapabilityModelCandidate[]> = {
    video_gen: [
      { id: 'MiniMax-H3', label: 'MiniMax · H3', cloud: true },
      { id: 'MiniMax-Hailuo-2.3', label: 'MiniMax · Hailuo-2.3', cloud: true },
    ],
  };

  it('大脑没给 served（老大脑）⇒ 视频那一档判为「不服务」', () => {
    expect(isServedCapability('video_gen')).toBe(false);
    // 负控：别的档照旧服务（不许一刀切全灭）。
    expect(isServedCapability('image_gen')).toBe(true);
    expect(isServedCapability('llm')).toBe(true);
    // ⚠️ 兜底档里**只有**视频这一档（改名单要连移动端一起改）。
    expect([...TELEENCEPHALON_UNSERVED_TIERS]).toEqual(['video_gen']);
  });

  it('大脑给了 served ⇒ 以大脑为准（将来大脑真加了门面就自动放行）', () => {
    const info: EngineResolvedInfo = {
      engineResolved: [],
      registered: {},
      served: ['llm', 'image_gen'],
    };
    expect(isServedCapability('video_gen', info)).toBe(false);
    const later: EngineResolvedInfo = {
      engineResolved: [],
      registered: {},
      served: ['llm', 'image_gen', 'video_gen'],
    };
    expect(isServedCapability('video_gen', later)).toBe(true);
  });

  it('候选一律标「此刻用不了」（不许给用户一个必然失败的选项）', () => {
    const info: EngineResolvedInfo = { engineResolved: [], registered: {} };
    const out = capabilityOptionsByCapability(videoCatalog, info);
    expect(out.video_gen.map((o) => o.id)).toEqual([
      'MiniMax-H3',
      'MiniMax-Hailuo-2.3',
    ]);
    expect(out.video_gen.every((o) => o.usableNow === false)).toBe(true);
  });

  it('配了视频那一档 ⇒ 要报「用不了」（大脑不服务，不是引擎没注册）', () => {
    const info: EngineResolvedInfo = { engineResolved: [], registered: {} };
    const flagged = unusableCapabilityDefaults(
      { video_gen: 'MiniMax-H3' },
      info,
      videoCatalog,
    );
    expect(flagged.map((f) => f.capability)).toEqual(['video_gen']);
    expect(flagged[0].modelId).toBe('MiniMax-H3');
  });

  it('大脑说服务了这一档 ⇒ 不再报（大脑说了算）', () => {
    const info: EngineResolvedInfo = {
      engineResolved: [],
      registered: {},
      served: ['llm', 'video_gen'],
    };
    expect(
      unusableCapabilityDefaults({ video_gen: 'MiniMax-H3' }, info, videoCatalog),
    ).toEqual([]);
  });
});

/**
 * 「**全局默认有人读**」那两个纯函数 —— 大脑那份清单是**单一真源**。
 *
 * ⚠️ **与移动端 `brain_model_source_provider.dart` 的
 * `consumedCapabilityTiers`／`unconsumedCapabilityTiers` 逐字同源** ——
 * 两端不许各造一份口径（漂了就是「界面说跟全局、大脑压根不读」）。
 */
describe('全局默认有人读（大脑那份清单）', () => {
  // ⚠️ **大脑词表十一档**（线上形状）。
  const CAPS = [
    'llm',
    'asr',
    'tts',
    'vad',
    'rerank',
    'embedding',
    'vision',
    'forecast',
    'image_gen',
    'video_gen',
    'translation',
  ];

  it('大脑说了 ⇒ 以它为准（**对话档除外**：它的全局默认走路由面）', () => {
    const consumed = consumedCapabilityTiers(
      CAPS,
      ['asr', 'tts', 'image_gen', 'video_gen', 'translation', 'rerank', 'embedding'],
      ['asr', 'tts', 'image_gen'],
    );
    expect(consumed).toEqual([
      'asr',
      'tts',
      'rerank',
      'embedding',
      'image_gen',
      'video_gen',
      'translation',
    ]);
    // ⚠️ **对话档不在其中** —— 大脑那份名单里本来就没有它（它走路由面）。
    expect(consumed).not.toContain('llm');
  });

  it('大脑没说（老大脑）⇒ 退回旧口径；连旧口径都是空 ⇒ ⇒ **不替它判**', () => {
    expect(consumedCapabilityTiers(CAPS, undefined, ['asr', 'tts'])).toEqual([
      'asr',
      'tts',
    ]);
    // ⚠️ **大脑没说、旧的也没说** ⇒ ⇒ 全部候选档（不猜谁有人读）。
    expect(consumedCapabilityTiers(CAPS, undefined, [])).toEqual(
      CAPS.filter((c) => c !== 'llm'),
    );
    // ⚠️ **「没人读」那一列**：大脑没说 ⇒ ⇒ **空列表**（不许编一句「这几类没人读」）。
    expect(unconsumedCapabilityTiers(CAPS, undefined, [])).toEqual([]);
  });

  it('大脑说了 ⇒ 「没人读」的那几档**不在**有读者的名单里（互补）', () => {
    expect(consumedCapabilityTiers(CAPS, ['asr', 'tts'], [])).toEqual([
      'asr',
      'tts',
    ]);
    expect(unconsumedCapabilityTiers(CAPS, ['asr', 'tts'], [])).toEqual([
      'vad',
      'rerank',
      'embedding',
      'vision',
      'forecast',
      'image_gen',
      'video_gen',
      'translation',
    ]);
    // ⚠️ **大脑说「没人读」的那几档** ⇒ ⇒ 界面**不许**给它们下拉
    // （给了个没人用的下拉 ＝ 失败长得像成功）。
    expect(unconsumedCapabilityTiers(CAPS, [], ['asr'])).toContain('embedding');
  });
});

/**
 * ⚠️⚠️ **2026-12-06 用户逐字**：「生成图片的模型我没有下载 mossimage
 * 但是还是能选是为什么」⇒ ⇒ 根因：**目录面里「还没下载」的本地权重被整档
 * 并进下拉**（`image_gen` 在 `CATALOG_RESOLVED_TIERS` 里、而**不在**
 * `CLOUD_ONLY_UNION_TIERS` 里 ⇒ ⇒ 内置目录那半**整档并**）⇒ ⇒ 选它 ⇒ ⇒
 * 出图时大脑按 id 去引擎注册表找 ⇒ ⇒ 没下载就没注册 ⇒ ⇒
 * `ModelNotRegistered`（**存得进去、用不了**）。
 *
 * ⚠️ **判据是大脑那一列 `available`（盘上真的有吗）** ⇒ ⇒ 客户端只搬运。
 * ⚠️ 与移动端 `brain_model_source_provider.dart` 的同一格**逐字同源**。
 */
describe('本地候选：没下载的权重不许进下拉（2026-12-06 那一刀）', () => {
  const localCatalog: Record<string, CapabilityModelCandidate[]> = {
    image_gen: [
      {
        id: 'moss-image',
        label: '本地 neuron（内置） · moss-image',
        cloud: false,
        available: false,
      },
      {
        id: 'cogview-4',
        label: 'Zhipu · CogView-4',
        cloud: true,
        available: true,
      },
    ],
  };

  it('本地（内置目录）候选 available=false ⇒ 不进下拉', () => {
    const out = capabilityOptionsByCapability(localCatalog, {
      engineResolved: ['image_gen'],
      registered: { image_gen: [] },
    });
    expect(out.image_gen.map((o) => o.id)).toEqual(['cogview-4']);
  });

  it('本地候选 available=true ⇒ 进下拉（下载过就选得动）', () => {
    const out = capabilityOptionsByCapability(
      {
        image_gen: [
          {
            id: 'moss-image',
            label: '本地 neuron（内置） · moss-image',
            cloud: false,
            available: true,
          },
        ],
      },
      { engineResolved: ['image_gen'], registered: { image_gen: [] } },
    );
    expect(out.image_gen.map((o) => o.id)).toEqual(['moss-image']);
  });

  it('available 缺席（老大脑没这字段）⇒ 照旧进下拉（判不了 ≠ 没有）', () => {
    const out = capabilityOptionsByCapability(
      {
        image_gen: [
          { id: 'moss-image', label: '本地 neuron（内置） · moss-image', cloud: false },
        ],
      },
      { engineResolved: ['image_gen'], registered: { image_gen: [] } },
    );
    expect(out.image_gen.map((o) => o.id)).toEqual(['moss-image']);
  });

  it('云候选不受这一格约束（云模型不在本机跑）', () => {
    const out = capabilityOptionsByCapability(
      {
        image_gen: [
          { id: 'cogview-4', label: 'Zhipu · CogView-4', cloud: true, available: false },
        ],
      },
      { engineResolved: ['image_gen'], registered: { image_gen: [] } },
    );
    expect(out.image_gen.map((o) => o.id)).toEqual(['cogview-4']);
  });

  it('负控：已注册面里的 id 不受这一格约束（注册过就解析得到）', () => {
    const out = capabilityOptionsByCapability(localCatalog, {
      engineResolved: ['image_gen'],
      registered: { image_gen: ['moss-image'] },
    });
    expect(out.image_gen.map((o) => o.id)).toEqual(['moss-image', 'cogview-4']);
  });

  it('搬运判据：大脑那一列 available 真的被带进候选', () => {
    const out = capabilityCandidatesByCapability([
      {
        name: '本地 neuron（内置）',
        provider_type: 'neuron',
        models: [
          { id: 'moss-image', capability: 'image_gen', available: false },
          { id: 'moss-image-2', capability: 'image_gen', available: true },
        ],
      },
    ]);
    expect(out.image_gen?.map((c) => [c.id, c.available])).toEqual([
      ['moss-image', false],
      ['moss-image-2', true],
    ]);
    expect(out.image_gen?.every((c) => c.cloud === false)).toBe(true);
  });
});

describe('capabilityOptionsByCapability —— **盘上有的本地模型**也并进来（2026-12-06）', () => {
  // ⚠️ **为什么要有这一格**（这一刀查出来的缺口）：asr/tts 那两档的目录面
  // 本地条目被 [CLOUD_ONLY_UNION_TIERS] 挡掉（大脑按 id 解析 ⇒ 内置目录
  // 那套 id 要**注册**了才解析得到）⇒ ⇒ 产品里「已注册面」是**空的**
  // （没人设 `NEURON_TTS_RUNTIME`）⇒ ⇒ **下载完的本地模型一格都进不去**
  // ⇒ ⇒ 用户装了 42 MB 的 `vits-zh-aishell3` 却在下拉里看不见它。
  //
  // ⚠️ 移动端 2026-12-04 补过这一段、桌面端一直没补 ⇒ ⇒ **两端不同形**。
  const ttsCatalog: Record<string, CapabilityModelCandidate[]> = {
    tts: [
      {
        id: 'vits-zh-aishell3',
        label: '本地 neuron（内置） · vits-zh-aishell3',
        cloud: false,
        available: true,
      },
      {
        id: 'mimo-v2.5-tts',
        label: 'Xiaomi MiMo · mimo-v2.5-tts',
        cloud: true,
      },
    ],
  };
  const info: EngineResolvedInfo = {
    engineResolved: ['tts'],
    registered: { tts: [] },
  };

  it('下载完的本地模型 ⇒ 进 tts 下拉（裸名 id）', () => {
    const out = capabilityOptionsByCapability(ttsCatalog, info, {
      localOnDisk: { tts: ['vits-zh-aishell3'] },
    });
    expect(out.tts.map((o) => o.id)).toEqual(['mimo-v2.5-tts', 'vits-zh-aishell3']);
  });

  it('负控：不在「盘上」那张表里 ⇒ 不许进下拉（没下载＝选了必然失败）', () => {
    const out = capabilityOptionsByCapability(ttsCatalog, info, {
      localOnDisk: { tts: [] },
    });
    expect(out.tts.map((o) => o.id)).toEqual(['mimo-v2.5-tts']);
  });

  it('目录面里没有这一档 ⇒ 「盘上」那批也要列出来（不许整档跳过）', () => {
    const out = capabilityOptionsByCapability({}, info, {
      localOnDisk: { tts: ['vits-zh-aishell3'] },
    });
    expect(out.tts.map((o) => o.id)).toEqual(['vits-zh-aishell3']);
  });

  it('负控：已注册面里已有的 id ⇒ 只留一条（不许重复）', () => {
    const out = capabilityOptionsByCapability(ttsCatalog, {
      engineResolved: ['tts'],
      registered: { tts: ['vits-zh-aishell3'] },
    }, {
      localOnDisk: { tts: ['vits-zh-aishell3'] },
    });
    expect(out.tts.map((o) => o.id)).toEqual([
      'vits-zh-aishell3',
      'mimo-v2.5-tts',
    ]);
  });
});
