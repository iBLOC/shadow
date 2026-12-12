/**
 * 「叶区 × 类型」矩阵卡 —— 两条写路径各归各的面。
 *
 * 判据：
 * - **行 = 端脑槽位表里这一叶区声明的档位**（`GET /lobes/model-slots`，
 *   ⚠️ 线上键叫 `type`——端脑 `CapabilityRequirement` 带 serde rename；
 *   夹具必须抄线上，不许抄愿望——2026-11-21 大小写案同一课）；
 * - **引擎档（asr / tts …）** ⇒ `setCapabilityDefaults(defaults,
 *   lobe_defaults)`（分档面），整份合并、只装显式覆盖；
 * - **llm** ⇒ `setLobeModels({providers: [], lobe_models})`（路由面，三态：
 *   跟随全局＝不进表、强制本地＝null、串＝该模型）；
 * - 两张表都从**当前覆盖表**合并 ⇒ 不抹掉别处写的叶区；
 * - **海马体卡在场**（它不是注册叶区，全靠槽位表被看见——2026-11-21）；
 * - **video_gen 候选来自目录面云 id**（注册表没有视频引擎）。
 *
 * ⚠️ 全局 setup 把 `t` 做成「键透传」⇒ 断言里用键名；但 `t(key, default)`
 * 返回的是 default 串（与 CapabilityDefaultsCard 的测试同一口径）。
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LobeModelMatrixCard } from '../LobeModelMatrixCard';
import {
  telencephalonClient,
  type BrainModelDefaults,
  type CapabilityDefaultsView,
  type LobeModelSlotSpec,
  type LobeRoutingView,
  type ModelProvider,
} from '../../../lib/telencephalonClient';

afterEach(() => {
  vi.restoreAllMocks();
  // ⚠️ 卡片会把逐叶区覆盖写进 localStorage（大脑重启后重下发的副本）⇒ ⇒
  // 不清会在用例之间串状态 ⇒ ⇒ 后一条用例的「重下发」路径被意外触发
  // （失败长得像成功的镜像：**前一条的状态长得像这一条的输入**）。
  globalThis.localStorage?.clear();
});

/**
 * ⚠️ **夹具 = 真线上形状**（键叫 `type`；叶区与槽位逐字对
 * `telencephalon/src/lobes/model_slots.rs` 的表）。
 */
const lobes: LobeModelSlotSpec[] = [
  {
    name: 'parietal',
    description: 'Sensory integration',
    slots: [
      { type: 'llm', required: true },
      { type: 'forecast', required: false, fallback: 'llm' },
    ],
  },
  {
    name: 'temporal',
    description: 'Conversation / chat',
    slots: [
      { type: 'llm', required: true },
      { type: 'asr', required: true },
      { type: 'tts', required: true },
      { type: 'translation', required: false, fallback: 'llm' },
      // ⚠️ 2026-11-21 这一刀新增（消费链 `api/videos.rs` 早就读这一档）。
      { type: 'video_gen', required: false },
    ],
  },
  {
    name: 'hippocampus',
    description: 'Long-term memory: vector retrieval + rerank + chat',
    slots: [
      // ⚠️⚠️ **第三格：对话模型**（2026-12-09）—— 用户原话：「海马体依然无法
      // 设置向量化 和重排 还有 llm 三个模型」⇒ ⇒ 端脑的槽位表线上**三枚**：
      // 对话 ＋ 向量 ＋ 重排 ⇒ ⇒ 夹具必须抄**线上**（抄愿望 ＝ 测一个不存在的
      // 端脑 ⇒ ⇒ 这一格会恒绿）。
      //
      // ⚠️ **对话那一格走**路由面**（不是分档默认面）** —— 客户端只按
      // `type === 'llm'` 分流 ⇒ ⇒ 这一格自动进路由面那一条写路径。
      { type: 'llm', required: false },
      // ⚠️ **端脑槽位表线上就长这样**（2026-11-23 产品刀）—— `required: false`
      // ＋ `global_default: true`（**这一格空着 ⇒ 用全局那一枚**）⇒ ⇒ 夹具
      // 必须抄**线上**（抄愿望 ＝ 测一个不存在的端脑）。
      { type: 'embedding', required: false, global_default: true },
      { type: 'rerank', required: false, global_default: true },
    ],
  },
  {
    // ⚠️ **枕叶**（2026-11-23 真机逐字抄：`GET /lobes/model-slots`）——
    // 这一叶区的**对话槽带 `image`** ⇒ ⇒ 桌面端那一格只列**能看图**的候选
    // （用户原话「llm 不能兼容成 vlm」）⇒ ⇒ 端脑槽位表的 `input` 那一列
    // **就是这一格的开关** ⇒ ⇒ 夹具必须抄**线上**（抄愿望 ＝ 测一个不存在的
    // 端脑 ⇒ ⇒ 这一格会恒绿 ⇒ ⇒ 形态对不对都看不出来）。
    name: 'occipital',
    description: 'Vision: image/video understanding + generation + object detection',
    slots: [
      { type: 'llm', required: true, fallback: null, input: ['text', 'image'], output: ['text'], global_default: false },
      { type: 'vision', required: false, fallback: 'vlm', input: ['image'], output: ['text'], global_default: false },
      { type: 'image_gen', required: false, fallback: null, input: ['text'], output: ['image'], global_default: false },
      { type: 'video_gen', required: false, fallback: null, input: ['text', 'image'], output: ['video'], global_default: false },
    ],
  },
];

/**
 * ⚠️ **老端脑的槽位线上没有 `global_default` 这一格**（那是 2026-11-23 产品刀
 * 才加的）⇒ ⇒ 老端脑的夹具不许带它（**夹具抄线上，不抄愿望**）。
 */
const legacyLobes: LobeModelSlotSpec[] = [
  {
    name: 'temporal',
    description: 'Conversation / chat',
    slots: [
      { type: 'llm', required: true },
      { type: 'asr', required: true },
      { type: 'tts', required: true },
    ],
  },
];

/**
 * ⚠️⚠️ **两处 mock 分开**（2026-11-20）—— 能力目录在**端脑**面、当前默认
 * 值在**大脑面**（用户裁决：「所有的默认模型都在大脑配置所有的种类」）⇒ ⇒
 * 混成一处 mock ⇒ ⇒ 测不出「客户端读错面」这一族（失败长得像成功）。
 */
const capsView: CapabilityDefaultsView = {
  capabilities: ['llm', 'asr', 'tts', 'image_gen', 'embedding', 'rerank', 'video_gen'],
  engine_resolved: ['asr', 'tts', 'image_gen'],
  per_lobe_capable: [
    'asr',
    'tts',
    'image_gen',
    'forecast',
    'vision',
    'translation',
    'rerank',
    'embedding',
    'video_gen',
  ],
  registered: {
    asr: ['whisper-model'],
    tts: ['voxcpm2'],
    embedding: ['bge-m3'],
    rerank: [],
  },
  served: ['llm', 'asr', 'tts', 'image_gen', 'embedding', 'rerank', 'video_gen', 'forecast', 'vision', 'translation'],
  // ⚠️ **端脑 capability-catalog 线上带着这一列**（2026-11-22 起）⇒ ⇒ 端脑
  // 说「全局默认**有人读**」的那几档（海马体那两档是 2026-11-23 加进去的）。
  global_default_consumed: [
    'asr',
    'tts',
    'image_gen',
    'video_gen',
    'translation',
    'rerank',
    'embedding',
  ],
};

const defaultsView: BrainModelDefaults = {
  defaults: { asr: 'global-asr', tts: '' },
  lobe_defaults: {},
};

const cloudProvider: ModelProvider = {
  id: 'qianwenai',
  name: 'Qwen AI MaaS',
  provider_type: 'openai_compatible',
  api_base: 'https://maas.example.com/compatible-mode/v1',
  models: [
    {
      id: 'qwenai-qwen38-max',
      name: 'qwen3.8-max',
      model_id: 'qwen3.8-max',
      is_default: true,
      // ⚠️ 端脑读面已把上游的 `chat` 归一到 `llm`（`normalize_word`）⇒ 客户端
      // 拿到的是词表内的词 ⇒ 矩阵卡不再自己合并 chat 桶（与 㔢 同一决定）。
      capabilities: ['llm'],
      supports_vision: false,
      supports_function_calling: true,
    },
    {
      // ⚠️ 目录面标了 `video_gen` 的云模型 ⇒ 矩阵卡那一行的候选来源
      // （视频档没有本地注册表——`videos.rs` 只查云供应商表）。
      id: 'qianwenai-video-3.1',
      name: 'happyhorse-1.1-t2v',
      model_id: 'happyhorse-1.1-t2v',
      is_default: false,
      capabilities: ['video_gen'],
      supports_vision: false,
      supports_function_calling: false,
    },
  ],
};

/**
 * ⚠️ **本机内置目录（neuron）** —— 逐字抄**真机**的
 * `GET /models/providers`（2026-11-23，SM-F946U）⇒ ⇒ 形状不许自造。
 *
 * ⚠️ **为什么它必须在夹具里**：端脑读面把内置条目**合成进** `list_providers`
 * ⇒ ⇒ 桌面端那一份候选里**真的有**本机模型 ⇒ ⇒ 「形态修对了 ⇒ ⇒ 枕叶那一档
 * 列得出本机那两枚 VL」这一格**只有带上它才判得到**（不带 ⇒ ⇒ 候选里压根
 * 没有本机模型 ⇒ ⇒ 这一格**恒绿**——形态对不对都看不出来）。
 *
 * ⚠️ **`available` 那一格**（端脑说权重在不在机器上）—— 真机上是
 * `false`（权重没下）⇒ ⇒ 那是**设备配置缺口**，不是这一格判的事：客户端按
 * 端脑给的**形态**筛候选，不自己判「能不能跑」（两端都不读那一列 ⇒ ⇒
 * 不是漂移，是**共同的欠账**）。
 */
const builtinNeuronProvider: ModelProvider = {
  id: 'builtin-neuron',
  name: '本地 neuron（内置）',
  provider_type: 'neuron',
  models: [
    {
      // ⚠️ **Mage-VL**：官方模型卡逐字吃文本 ＋ 图片 ＋ **视频** ⇒ ⇒ 形态 vlm。
      id: 'microsoft/Mage-VL',
      name: 'microsoft/Mage-VL',
      model_id: 'microsoft/Mage-VL',
      is_default: false,
      capabilities: ['llm'],
      input_modalities: ['text', 'image', 'video'],
      input_modalities_source: 'catalog',
      supports_vision: true,
      model_class: 'vlm',
      supports_function_calling: false,
    },
    {
      id: 'tencent/WeVisOne-VL-2B',
      name: 'tencent/WeVisOne-VL-2B',
      model_id: 'tencent/WeVisOne-VL-2B',
      is_default: false,
      capabilities: ['llm'],
      input_modalities: ['text', 'image'],
      input_modalities_source: 'catalog',
      supports_vision: true,
      model_class: 'vlm',
      supports_function_calling: false,
    },
    {
      // ⚠️ **负控**：本机**纯文本**模型（出厂清单里没有它 ⇒ ⇒ 模态空 ⇒ ⇒
      // 形态回落能力档 `llm`）⇒ ⇒ **不许**进枕叶那一档。
      id: 'Qwen/Qwen3-0.6B',
      name: 'Qwen/Qwen3-0.6B',
      model_id: 'Qwen/Qwen3-0.6B',
      is_default: false,
      capabilities: ['llm'],
      input_modalities: [],
      supports_vision: false,
      model_class: 'llm',
      supports_function_calling: false,
    },
    {
      // ⚠️ **本地视觉引擎**（能力档 `vision`）⇒ ⇒ 形态**必须仍是** vlm ⇒ ⇒
      // 上一刀「兜底 text 吃掉回落层」那一族回归在这一格也要被钉住。
      id: 'rf-detr-base',
      name: 'rf-detr-base',
      model_id: 'rf-detr-base',
      is_default: false,
      capabilities: ['vision'],
      input_modalities: [],
      supports_vision: false,
      model_class: 'vlm',
      supports_function_calling: false,
    },
  ],
};

const routing: LobeRoutingView = {
  default_model: null,
  lobe_models: {},
  lobe_capability_models: {},
};

function mockBackend(over: Partial<{
  routing: LobeRoutingView;
  caps: CapabilityDefaultsView;
  defaults: BrainModelDefaults;
  lobes: LobeModelSlotSpec[];
  // ⚠️ **供应商目录**（默认只有那一家云）—— 带上本机 neuron 目录 ⇒ ⇒
  // 候选里才有本机模型 ⇒ ⇒ 「枕叶那一格」才判得到。
  providers: ModelProvider[];
}> = {}) {
  vi.spyOn(telencephalonClient, 'getLobeModelSlots').mockResolvedValue(
    over.lobes ?? lobes,
  );
  vi.spyOn(telencephalonClient, 'getLobeRouting').mockResolvedValue(
    over.routing ?? routing,
  );
  vi.spyOn(telencephalonClient, 'getCapabilityDefaults').mockResolvedValue(
    over.caps ?? capsView,
  );
  // ⚠️ **大脑面那份**（默认模型的唯一真源）—— 与能力目录**分开 mock**。
  vi.spyOn(telencephalonClient, 'getBrainModelDefaults').mockResolvedValue(
    over.defaults ?? defaultsView,
  );
  vi.spyOn(telencephalonClient, 'listProviders').mockResolvedValue(
    over.providers ?? [cloudProvider],
  );
}

/** 取某叶区某档那一行的 select（label 里既有叶区名也有档名）。 */
async function selectOf(lobe: string, tierLabel: string): Promise<HTMLSelectElement> {
  const section = (await screen.findByText(lobe)).closest('section');
  expect(section).not.toBeNull();
  const label = [...section!.querySelectorAll('label')].find((l) =>
    (l.textContent ?? '').includes(tierLabel),
  );
  expect(label).toBeTruthy();
  return label!.querySelector('select') as HTMLSelectElement;
}

describe('LobeModelMatrixCard（叶区 × 类型）', () => {
  it('行 = 端脑槽位表声明的档；「跟随全局」显示全局那一档的当前值', async () => {
    mockBackend();
    render(<LobeModelMatrixCard />);

    await screen.findByText('parietal');
    // llm 的兜底标签是中文串（t(key, default) 返回 default）。
    const llmSel = await selectOf('parietal', '文本模型');
    expect(llmSel.value).toBe(''); // 跟随全局
    const first = [...llmSel.options][0];
    expect(first.textContent).toContain('lobeModelMatrix.followGlobalLocal');

    // asr 档：全局**有值** ⇒ 跟随全局那一项是「带值」那一条文案
    // （测试里 `t` 是键透传 ⇒ 认键名；真界面上它渲染成「跟随全局（global-asr）」）。
    const asrSel = await selectOf('temporal', 'asr');
    expect([...asrSel.options][0].textContent).toContain(
      'lobeModelMatrix.followGlobalWith',
    );
    // tts 档：全局没配 ⇒ 另一条文案（本地 / 第一个可用）。
    const ttsSel = await selectOf('temporal', 'tts');
    expect([...ttsSel.options][0].textContent).toContain(
      'lobeModelMatrix.followGlobalLocal',
    );
    // 候选来自**已注册面 ∪ 目录面云腿**（与 CapabilityDefaultsCard 同一套合成）。
    expect([...asrSel.options].map((o) => o.value)).toContain('whisper-model');
  });

  it('⚠️ 前额叶式越界不再发生：parietal 没有 asr 行（行由槽位表决定）', async () => {
    mockBackend();
    render(<LobeModelMatrixCard />);
    await screen.findByText('parietal');
    const section = (await screen.findByText('parietal')).closest('section');
    expect(section).not.toBeNull();
    // 顶叶声明的是 llm ＋ forecast —— asr 不许再被全局名单硬套进来。
    const labels = [...section!.querySelectorAll('label')];
    expect(labels.some((l) => (l.textContent ?? '').includes('asr'))).toBe(false);
    // forecast 这一档此刻没有注册候选 ⇒ 状态说明在场（不画空下拉）。
    expect(section!.textContent).toContain('lobeModelMatrix.noRegisteredEngine');
  });

  it('⚠️ 海马体卡在场（它不是注册叶区，全靠槽位表被看见）', async () => {
    mockBackend();
    render(<LobeModelMatrixCard />);
    await screen.findByText('hippocampus');
    // embedding 有已注册候选 ⇒ 给下拉。
    const embSel = await selectOf('hippocampus', 'embedding');
    expect([...embSel.options].map((o) => o.value)).toContain('bge-m3');
    // rerank 此刻没注册 ⇒ **不画空下拉**，只给状态说明（选了没人用＝谎话）。
    const section = (await screen.findByText('hippocampus')).closest('section');
    expect(section!.textContent).toContain('lobeModelMatrix.noRegisteredEngine');
  });

  /// ⚠️⚠️ **海马体那第三格（对话模型）⇒ ⇒ 桌面端也给它一格对话下拉**
  /// （2026-12-09）—— 用户原话：「海马体依然无法设置向量化 和重排 还有 llm
  /// 三个模型」。
  ///
  /// ⚠️ **承重是这一格**：那一格写的是**路由面**（`setLobeModels` 的
  /// `lobe_models`）⇒ ⇒ 端脑从这一列读它 ⇒ ⇒ 再递进**记忆那条链**⇒ ⇒
  /// 「界面上选的那枚」与「记忆真正跑的那枚」**必然是同一枚**。
  ///
  /// ⚠️ **桌面端产品代码零改动** —— 那一格是**对话**那一类 ⇒ ⇒ 复用既有的
  /// 路由面写路径（同一份实现，不另造一份）。
  it('⚠️ 海马体那第三格（对话）⇒ 桌面端也给下拉，且写**路由面**', async () => {
    mockBackend();
    const setLobe = vi
      .spyOn(telencephalonClient, 'setLobeModels')
      .mockResolvedValue({
        default_model: null,
        applied: {},
        overrides: { hippocampus: 'qwenai-qwen38-max' },
        unknown: [],
        registered: 0,
      });
    const setCaps = vi.spyOn(telencephalonClient, 'setCapabilityDefaults');
    render(<LobeModelMatrixCard />);

    const llmSel = await selectOf('hippocampus', '文本模型');
    expect([...llmSel.options].map((o) => o.value)).toContain(
      'qwenai-qwen38-max',
    );
    await userEvent.selectOptions(llmSel, 'qwenai-qwen38-max');

    expect(setLobe).toHaveBeenCalledTimes(1);
    const req = setLobe.mock.calls[0][0];
    expect(req.lobe_models).toEqual({ hippocampus: 'qwenai-qwen38-max' });
    // ⚠️ **对话那一格不许混进分档默认面**（那一面没有 `llm` 那一格 ⇒ ⇒ 塞
    // 进去会被静默丢掉 ⇒ ⇒ 「看起来下发了、其实没生效」）。
    expect(setCaps).not.toHaveBeenCalled();
  });

  it('⚠️ video_gen 行在颞叶，候选来自目录面云 id（没有本地视频注册表）', async () => {
    mockBackend();
    render(<LobeModelMatrixCard />);
    const videoSel = await selectOf('temporal', 'video_gen');
    expect([...videoSel.options].map((o) => o.value)).toContain(
      'qianwenai-video-3.1',
    );
  });

  it('选引擎档 ⇒ setCapabilityDefaults(defaults, lobe_defaults)，不碰路由面', async () => {
    mockBackend();
    const setCaps = vi
      .spyOn(telencephalonClient, 'setCapabilityDefaults')
      .mockResolvedValue({ ...defaultsView, lobe_defaults: {} });
    const setLobe = vi.spyOn(telencephalonClient, 'setLobeModels');
    render(<LobeModelMatrixCard />);

    const asrSel = await selectOf('temporal', 'asr');
    await userEvent.selectOptions(asrSel, 'whisper-model');

    expect(setCaps).toHaveBeenCalledTimes(1);
    const [defaults, lobeDefaults] = setCaps.mock.calls[0];
    expect(defaults).toEqual({ asr: 'global-asr', tts: '' });
    expect(lobeDefaults).toEqual({ temporal: { asr: 'whisper-model' } });
    // ⚠️ 引擎档不进路由面（那一面没有这个字段 ⇒ 会被静默丢掉）。
    expect(setLobe).not.toHaveBeenCalled();
  });

  it('⚠️ 合并写回：别的叶区已有的覆盖不许被抹掉', async () => {
    mockBackend({
      defaults: {
        ...defaultsView,
        lobe_defaults: { hippocampus: { embedding: 'bge-m3' } },
      },
    });
    const setCaps = vi
      .spyOn(telencephalonClient, 'setCapabilityDefaults')
      .mockResolvedValue({ ...defaultsView, lobe_defaults: {} });
    render(<LobeModelMatrixCard />);

    // 先让卡片读到「hippocampus 有覆盖」的视图（getBrainModelDefaults 已被
    // mock 成这份）⇒ 改 temporal 的 asr ⇒ 下发里 hippocampus 那条还在。
    const asrSel = await selectOf('temporal', 'asr');
    await userEvent.selectOptions(asrSel, 'whisper-model');

    expect(setCaps.mock.calls[0][1]).toEqual({
      hippocampus: { embedding: 'bge-m3' },
      temporal: { asr: 'whisper-model' },
    });
  });

  it('选「跟随全局」⇒ 那一格从覆盖表里删掉（不是存成空串）', async () => {
    mockBackend({
      defaults: {
        ...defaultsView,
        lobe_defaults: { temporal: { tts: 'voxcpm2', asr: 'whisper-model' } },
      },
    });
    const setCaps = vi
      .spyOn(telencephalonClient, 'setCapabilityDefaults')
      .mockResolvedValue({ ...defaultsView, lobe_defaults: {} });
    render(<LobeModelMatrixCard />);

    const asrSel = await selectOf('temporal', 'asr');
    expect(asrSel.value).toBe('whisper-model');
    await userEvent.selectOptions(asrSel, '');

    expect(setCaps.mock.calls[0][1]).toEqual({ temporal: { tts: 'voxcpm2' } });
  });

  it('⚠️ 删掉**最后一格** ⇒ 下发的必须是「空表」而不是省略这个字段', async () => {
    // 端脑那一面「缺席＝不动／出现＝整份替换（空表＝清空）」是三态
    // （真机 2026-11-13 逮到：以前空表与缺席同貌 ⇒ 清空被静默吞掉）。
    // ⇒ 客户端这边必须**把空表发出去**，省略字段就等于「什么都不改」。
    mockBackend({
      defaults: {
        ...defaultsView,
        lobe_defaults: { temporal: { asr: 'whisper-model' } },
      },
    });
    const setCaps = vi
      .spyOn(telencephalonClient, 'setCapabilityDefaults')
      .mockResolvedValue({ ...defaultsView, lobe_defaults: {} });
    render(<LobeModelMatrixCard />);

    const asrSel = await selectOf('temporal', 'asr');
    expect(asrSel.value).toBe('whisper-model');
    await userEvent.selectOptions(asrSel, '');

    const [, lobeDefaults] = setCaps.mock.calls[0];
    expect(lobeDefaults).toEqual({});
    expect(lobeDefaults).toBeDefined();
  });

  it('llm：选云模型 ⇒ setLobeModels({providers: [], lobe_models})，不带 default_model', async () => {
    mockBackend();
    const setLobe = vi
      .spyOn(telencephalonClient, 'setLobeModels')
      .mockResolvedValue({
        default_model: null,
        applied: {},
        overrides: { parietal: 'qwenai-qwen38-max' },
        unknown: [],
        registered: 0,
      });
    const setCaps = vi.spyOn(telencephalonClient, 'setCapabilityDefaults');
    render(<LobeModelMatrixCard />);

    const llmSel = await selectOf('parietal', '文本模型');
    // 云模型（capability=chat）必须出现在文本档的候选里（chat→llm 别名）。
    expect([...llmSel.options].map((o) => o.value)).toContain('qwenai-qwen38-max');
    await userEvent.selectOptions(llmSel, 'qwenai-qwen38-max');

    expect(setLobe).toHaveBeenCalledTimes(1);
    const req = setLobe.mock.calls[0][0];
    expect(req.providers).toEqual([]);
    expect(req.lobe_models).toEqual({ parietal: 'qwenai-qwen38-max' });
    // ⚠️ 不给 default_model ⇒ 端脑不动全局默认（三态：字段不出现＝不动）。
    expect('default_model' in req).toBe(false);
    expect(setCaps).not.toHaveBeenCalled();
  });

  it('llm：强制本地 ⇒ lobe_models 里是 null；跟随全局 ⇒ 删掉这个键', async () => {
    mockBackend({
      routing: { ...routing, lobe_models: { parietal: 'qwenai-qwen38-max' } },
    });
    const setLobe = vi
      .spyOn(telencephalonClient, 'setLobeModels')
      .mockResolvedValue({
        default_model: null,
        applied: {},
        overrides: {},
        unknown: [],
        registered: 0,
      });
    render(<LobeModelMatrixCard />);

    const llmSel = await selectOf('parietal', '文本模型');
    expect(llmSel.value).toBe('qwenai-qwen38-max');

    await userEvent.selectOptions(llmSel, '__local__');
    expect(setLobe.mock.calls[0][0].lobe_models).toEqual({ parietal: null });

    // 下一次写（跟随全局）⇒ 键被删掉，整份表变空。
    await userEvent.selectOptions(llmSel, '');
    expect(setLobe.mock.calls[1][0].lobe_models).toEqual({});
  });

  it('⚠️ 老端脑没 per_lobe_capable ⇒ 退回旧口径（engine_resolved），不许自己造名单', async () => {
    const legacy: CapabilityDefaultsView = {
      capabilities: capsView.capabilities,
      engine_resolved: ['asr', 'tts', 'image_gen'],
      registered: capsView.registered,
      served: capsView.served,
    };
    mockBackend({ caps: legacy, lobes: legacyLobes });
    render(<LobeModelMatrixCard />);
    // asr 在 engine_resolved 里 ⇒ 仍给下拉（与移动端 lobe_model_slots.dart 同规则）。
    const asrSel = await selectOf('temporal', 'asr');
    expect([...asrSel.options].map((o) => o.value)).toContain('whisper-model');
  });

  it('⚠️ 海马体那两格：端脑逐格声明「空着 ⇒ 用全局那一枚」⇒ 界面照说', async () => {
    mockBackend({
      defaults: {
        defaults: { asr: 'global-asr', embedding: 'bge-m3-global' },
        lobe_defaults: {},
      },
    });
    render(<LobeModelMatrixCard />);

    const embSel = await selectOf('hippocampus', 'embedding');
    // ⚠️ **端脑逐格声明**（槽位线上 `global_default: true`）⇒ ⇒ 空选项说的
    // 是「用全局那一枚」⇒ ⇒ **不是**那句泛泛的「跟随全局」。
    expect([...embSel.options][0].textContent).toContain(
      'lobeModelMatrix.slotUsesGlobalDefault',
    );
    expect([...embSel.options][0].textContent).not.toContain(
      'lobeModelMatrix.followGlobalWith',
    );
  });

  it('⚠️ 全局那一格**也空着** ⇒ 说真话（这一档此刻没有模型），不许说「本地 / 第一个可用」', async () => {
    // 默认那份额外里 embedding **没有**全局值 ⇒ ⇒ 这一格空着 ⇒ 顶上的是
    // 「全局那一枚」—— 而全局那一枚**也空着** ⇒ ⇒ 这一档没有模型。
    mockBackend();
    render(<LobeModelMatrixCard />);

    const embSel = await selectOf('hippocampus', 'embedding');
    expect([...embSel.options][0].textContent).toContain(
      'lobeModelMatrix.slotUsesGlobalButGlobalEmpty',
    );
    // ⚠️ **负控** —— 那句「跟随全局（本地 / 第一个可用）」对海马体向量档是
    // **谎话**（那一档**没有本地兜底**：对话模型给不出向量）。
    expect([...embSel.options][0].textContent).not.toContain(
      'lobeModelMatrix.followGlobalLocal',
    );
  });

  it('⚠️ 端脑说这一档的全局默认**没人读** ⇒ 界面不许装懂', async () => {
    mockBackend({
      caps: { ...capsView, global_default_consumed: ['asr', 'tts', 'image_gen'] },
      defaults: {
        defaults: { asr: 'global-asr', embedding: 'bge-m3-global' },
        lobe_defaults: {},
      },
    });
    render(<LobeModelMatrixCard />);

    const embSel = await selectOf('hippocampus', 'embedding');
    expect([...embSel.options][0].textContent).toContain(
      'lobeModelMatrix.slotGlobalNotRead',
    );
  });

  it('读不到槽位表 ⇒ 说真话，不画成「没有叶区」', async () => {
    mockBackend();
    const spy = vi
      .spyOn(telencephalonClient, 'getLobeModelSlots')
      .mockRejectedValue(new Error('lobes unreachable'));
    render(<LobeModelMatrixCard />);

    // ⚠️ **必须核 spy 真被调用过** —— 只断言界面文案的话，替身生不生效都
    // 看不出来（闸 R5「替身空转」抓的就是这种恒绿用例）。
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/lobes unreachable/)).toBeTruthy();
    expect(screen.queryByText('lobeModelMatrix.empty')).toBeNull();
  });

  it('⚠️ 枕叶那一档：形态 vlm 的**本机** VL 模型列得出来（形态这一格真的通了）', async () => {
    // ⚠️ **端脑读面把内置 neuron 目录合成进 `list_providers`** ⇒ ⇒ 这一格
    // 只有把本机目录放进夹具才判得到（不带 ⇒ ⇒ 候选里压根没有本机模型
    // ⇒ ⇒ 这一格**恒绿** —— 形态对不对都看不出来）。
    mockBackend({ providers: [cloudProvider, builtinNeuronProvider] });
    render(<LobeModelMatrixCard />);

    // 枕叶的对话槽带 `image`（端脑槽位表逐字）⇒ ⇒ 这一格只列能看图的。
    const llmSel = await selectOf('occipital', '文本模型');
    const ids = [...llmSel.options].map((o) => o.value);
    expect(ids).toContain('microsoft/Mage-VL');
    expect(ids).toContain('tencent/WeVisOne-VL-2B');
  });

  it('⚠️ 负控：本机**纯文本**模型不许进枕叶那一档（llm 不能兼容成 vlm）', async () => {
    mockBackend({ providers: [cloudProvider, builtinNeuronProvider] });
    render(<LobeModelMatrixCard />);

    const llmSel = await selectOf('occipital', '文本模型');
    const ids = [...llmSel.options].map((o) => o.value);
    expect(ids).not.toContain('Qwen/Qwen3-0.6B');
    // ⚠️ **对照**（同一份夹具、同一枚模型）⇒ ⇒ 纯文本槽位那一格**列得出**
    // 它 ⇒ ⇒ 证明筛的是「枕叶那一格」，不是「把本机模型全藏起来」。
    const parietalSel = await selectOf('parietal', '文本模型');
    expect([...parietalSel.options].map((o) => o.value)).toContain(
      'Qwen/Qwen3-0.6B',
    );
  });

  it('⚠️ 本地视觉引擎在枕叶的**视觉档**里仍然列着（形态没从 vlm 掉成 llm）', async () => {
    mockBackend({ providers: [cloudProvider, builtinNeuronProvider] });
    render(<LobeModelMatrixCard />);

    // ⚠️ 能力档 `vision` 的那一族（detr／rf-detr／rtdetr／yolo）—— 形态
    // 必须仍是 `vlm` ⇒ ⇒ 上一刀「兜底 text 吃掉回落层」那族回归在这一格
    // 也要被钉住（否则本地视觉引擎会从枕叶消失 ⇒ ⇒ 失败长得像成功）。
    const visionSel = await selectOf('occipital', 'vision');
    expect([...visionSel.options].map((o) => o.value)).toContain('rf-detr-base');
  });
});
