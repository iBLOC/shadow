import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CapabilityDefaultsCard } from '../CapabilityDefaultsCard';
import {
  encephalonClient,
  type BrainModelDefaults,
  type CapabilityDefaultsView,
  type ModelProvider,
} from '../../../lib/encephalonClient';
import { CAPABILITY_DEFAULTS_STORAGE_KEY } from '../../../lib/capabilityDefaults';
// ⚠️ **下拉判据的同一把尺**（2026-12-17 菜单重建那一刀）—— 原生 `<select>`
// 换成了组件库 Select（Radix 底座 ＋ 我们的菜单语言）⇒ ⇒ DOM 里**再没有
// `<select>`／`<option>`** ⇒ ⇒ 读数改走「**触发器**（role=combobox）＋
// **弹层里的候选**（role=option）」⇒ ⇒ 开／读／选三件事的仪式收在共享抓手里。
import {
  closeOptions,
  openOptions,
  selectValue,
  selectedValue,
  triggerOf,
} from '../../../../tests/helpers/select';

// ⚠️ stub 还原纪律（与仓库其它 vitest 同一条）：不还原会泄漏给同 worker
// 的后续文件 ⇒ 失败长得像成功。
afterEach(() => {
  vi.restoreAllMocks();
  globalThis.localStorage?.removeItem(CAPABILITY_DEFAULTS_STORAGE_KEY);
});

// ⚠️ 全局 setup 把 `react-i18next` 的 `t` 做成**键透传** ⇒ 断言里用的是键名。

// ⚠️ **十一档**（2026-11-17 视频第 10 档 ＋ 翻译那一档）—— 大脑词表
// 11 档了 ⇒ ⇒ 假数据必须跟大脑**同一份** ⇒ ⇒ 否则这张卡在测一个**不存在的大脑**。
const ELEVEN_CAPS = ['llm', 'asr', 'tts', 'vad', 'rerank', 'embedding', 'vision', 'forecast', 'image_gen', 'video_gen', 'translation'];

/**
 * ⚠️ **大脑说「全局默认有人读」的那几档**（2026-11-22 起大脑 capability-catalog
 * 一直带着这一列）⇒ ⇒ **单一真源** ⇒ ⇒ 客户端据此决定**给不给那一档下拉**。
 *
 * ⚠️ **这就是大脑在真机上发的那一份**（设备 SM-F946U 实测：asr／tts／image_gen／
 * video_gen／translation／rerank／embedding —— **七档**）⇒ ⇒ 夹具抄线上。
 */
const GLOBAL_DEFAULT_CONSUMED = ['asr', 'tts', 'image_gen', 'video_gen', 'translation', 'rerank', 'embedding'];

/**
 * 大脑**服务**的那几档（`served`）—— 大脑说了算。
 *
 * ⚠️ **不含** `vad` / `video_gen`（词表里有、大脑整条链没有服务路径）
 * ⇒ ⇒ 那两档的候选必须标成「此刻用不了」。
 */
const SERVED_CAPS = ['llm', 'asr', 'tts', 'rerank', 'embedding', 'vision', 'forecast', 'image_gen'];

/**
 * ⚠️⚠️ **两处 mock 分开**（2026-11-20）—— 能力目录在**大脑**面、当前默认
 * 值在**大脑面**（用户裁决：「所有的默认模型都在大脑配置所有的种类」）⇒ ⇒
 * 混成一处 mock ⇒ ⇒ 测不出「客户端读错面」这一族（失败长得像成功）。
 */
function defaultsView(voices?: Record<string, string[]>): CapabilityDefaultsView {
  return {
    capabilities: ELEVEN_CAPS,
    engine_resolved: ['asr', 'tts', 'image_gen'],
    registered: { asr: [], tts: [], image_gen: [] },
    served: SERVED_CAPS,
    // ⚠️ **大脑那份「全局默认有人读」的名单**（线上一直带着这一列）。
    global_default_consumed: GLOBAL_DEFAULT_CONSUMED,
    // ⚠️ **音色清单**（2026-11-23 MiMo 族补上）—— 大脑 capability-catalog
    // 的 `voices`（模型 id → 内置音色清单）⇒ ⇒ 音色下拉的候选**全靠它**。
    ...(voices ? { voices } : {}),
  };
}

/** **大脑面那份默认模型配置**（默认模型的唯一真源）。 */
function brainDefaultsView(
  defaults: Record<string, string> = {},
  ttsVoice?: string | null,
): BrainModelDefaults {
  return {
    defaults,
    // ⚠️ **第三格**（音色）—— 缺席 ≠ 清空 ⇒ ⇒ 只在显式给了的时候才带上。
    ...(ttsVoice !== undefined ? { tts_voice: ttsVoice } : {}),
  };
}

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
      // ⚠️ 大脑读面已把上游的 `chat` 归一到 `llm`（`normalize_word`）⇒ ⇒
      // 客户端拿到的是词表内的词，不再需要 chat→llm 别名。
      capabilities: ['llm', 'tools'],
      supports_vision: false,
      supports_function_calling: true,
    },
  ],
};

const builtinProvider: ModelProvider = {
  id: 'builtin-neuron',
  name: 'builtin-neuron',
  provider_type: 'builtin',
  api_base: 'http://127.0.0.1:60080',
  models: [
    {
      id: 'minicpm5-1b',
      name: 'minicpm5-1b',
      model_id: 'minicpm5-1b',
      is_default: false,
      capabilities: ['llm'],
      supports_vision: false,
      supports_function_calling: false,
    },
  ],
};

/**
 * 视频模型那一条（2026-11-17）—— 大脑词表里有 `video_gen` 档、供应商目录里
 * 也有这条模型 ⇒ ⇒ 那一档**有候选** ⇒ ⇒ 才能测「候选被标成不可用」。
 */
const videoProvider: ModelProvider = {
  id: 'minimax',
  name: 'MiniMax',
  provider_type: 'openai_compatible',
  api_base: 'https://api.minimax.cn/v1',
  models: [
    {
      id: 'MiniMax-H3',
      name: 'H3',
      model_id: 'MiniMax-H3',
      is_default: false,
      capabilities: ['video_gen'],
      supports_vision: false,
      supports_function_calling: false,
    },
  ],
};

function mockBackend(
  opts: {
    defaults?: Record<string, string>;
    voices?: Record<string, string[]>;
    ttsVoice?: string | null;
    /** ⚠️ **注册面覆盖**（2026-12-20）—— 真机「页面加载那一刻」的注册面
     *  与「消费过一次之后」的不一样 ⇒ ⇒ 这一格必须能夹具出来。 */
    registered?: Record<string, string[]>;
  } = {},
) {
  vi.spyOn(encephalonClient, 'getCapabilityDefaults').mockResolvedValue({
    ...defaultsView(opts.voices),
    ...(opts.registered ? { registered: opts.registered } : {}),
  });
  // ⚠️ **大脑面那份**（默认模型的唯一真源）—— 与能力目录**分开 mock**。
  vi.spyOn(encephalonClient, 'getBrainModelDefaults').mockResolvedValue(
    brainDefaultsView(opts.defaults, opts.ttsVoice),
  );
  vi.spyOn(encephalonClient, 'listProviders').mockResolvedValue([
    cloudProvider,
    builtinProvider,
    videoProvider,
  ]);
}


/**
 * 找「某一档」的**下拉触发器**（卡片每档一行 label ＋ 下拉）。
 *
 * ⚠️ **按角色找，不按标签名找** —— 换装之后 DOM 里再没有 `<select>` 元素
 * ⇒ ⇒ 找**控件**（role=combobox）才是找下拉 ⇒ ⇒ 找错就永远红。
 */
async function findRowTrigger(labelKey: string) {
  const label = await screen.findByText(labelKey);
  const row = label.closest('label');
  expect(row).not.toBeNull();
  return triggerOf(row!);
}

// ⚠️ setup 的 t(key, 'default') 返回 **default 串** ⇒ llm 行的标签是
// 卡片里的 CAPABILITY_FALLBACK_LABELS 兜底（'文本模型'），不是键名。
const LLM_ROW_LABEL = '文本模型';

describe('CapabilityDefaultsCard（分档默认卡 · llm 路由真消费面）', () => {
  it('llm 行候选含云模型（chat→llm 别名）＋ 词表没有 chat 行', async () => {
    mockBackend();
    render(<CapabilityDefaultsCard />);

    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);
    const values = (await openOptions(llmTrigger)).map((o) => o.value);
    expect(values).toContain('qwenai-qwen38-max'); // 云模型（capability=chat）进文本模型档
    expect(values).toContain('minicpm5-1b'); // 内置（capability=llm）照旧

    // ⚠️ **有下拉的行数＝「大脑说有人读的那几档」＋ 对话档**（2026-11-23）——
    // 大脑说**没人读**的那三档（vad／vision／forecast）**不给下拉**（选了没人用
    // ＝ 失败长得像成功）⇒ ⇒ 11 档 − 3 档 ＋ 对话档 ＝ 8 个下拉。
    // ⚠️ 数的是**触发器**（role=combobox）—— 换装之后 DOM 里没有 `<select>` 了。
    expect(document.querySelectorAll('[role="combobox"]')).toHaveLength(8);
  });

  it('image_gen 档的标签是「图片生成」（兜底词表十档齐全，不再露出原始能力词）', async () => {
    mockBackend();
    render(<CapabilityDefaultsCard />);

    // 修前：image_gen 不在 CAPABILITY_FALLBACK_LABELS ⇒ t(key, cap) 的
    // default 就是 'image_gen' 原样露出；修后十档每档都有中文兜底，
    // 且 i18n 表（zh/en）补了 capabilityDefaults.image_gen ⇒ 真翻译也在。
    const row = await findRowTrigger('图片生成');
    expect(row).not.toBeNull();
    // 认得出的能力词不允许以原始词形态出现在标签上。
    expect(screen.queryByText('image_gen')).not.toBeInTheDocument();
    expect(screen.queryByText('forecast')).not.toBeInTheDocument();
  });

  it('⚠️ 大脑说**没人读**的那几档 ⇒ ⇒ 不给下拉（但**要说出来**）', async () => {
    mockBackend();
    render(<CapabilityDefaultsCard />);

    // ⚠️ **大脑说没人读的那三档**（vad／vision／forecast）⇒ ⇒ 那一行**不许
    // 存在**（给了个没人用的下拉 ＝ 失败长得像成功）⇒ ⇒ 行数由下拉数钉住
    // （11 档 − 3 档 ＋ 对话档 ＝ 8，见上一条用例）。
    await screen.findByText(LLM_ROW_LABEL);
    expect(document.querySelectorAll('[role="combobox"]')).toHaveLength(8);
    // ⚠️ **但要说出来**（不是悄悄藏掉）—— 用户会找「向量模型去哪了」。
    expect(screen.getByText('capabilityDefaults.tiersNotRead')).toBeTruthy();
  });

  it('大脑说**有人读**的那几档 ⇒ ⇒ 照旧给下拉（含海马体那两档）', async () => {
    mockBackend();
    render(<CapabilityDefaultsCard />);

    // ⚠️ **海马体那两档**（2026-11-23 产品刀）⇒ ⇒ 大脑把它们加进「有人读」名单
    // ⇒ ⇒ 界面**必须给下拉**（用户原话：「rerank embedding 模型等等都无法被
    // 选择」）⇒ ⇒ 这一格不许因为「清单变了」就把下拉收掉。
    const embRow = await findRowTrigger('向量模型');
    expect(embRow).not.toBeNull();
    const rerankRow = await findRowTrigger('重排模型');
    expect(rerankRow).not.toBeNull();
  });

  it('负控：对话档（文本模型）**照旧有下拉**（它的全局默认走路由面）', async () => {
    mockBackend();
    render(<CapabilityDefaultsCard />);
    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);
    expect((await openOptions(llmTrigger)).map((o) => o.value)).toContain(
      'qwenai-qwen38-max',
    );
  });

  it('⚠️ 大脑不服务那一档 ⇒ 那一档的候选**不可选**、且**说清原因**', async () => {
    mockBackend();
    render(<CapabilityDefaultsCard />);

    // 视频那一档：大脑整条链没有视频生成端点 ⇒ ⇒ 大脑的 `served` 里没有它
    // ⇒ ⇒ 它的候选必须**不可选**（不许给用户一个必然失败的选项）。
    const videoTrigger = await findRowTrigger('视频生成');
    const videoOptions = (await openOptions(videoTrigger)).filter(
      (o) => o.value !== '',
    );
    expect(videoOptions.length).toBeGreaterThan(0);
    for (const o of videoOptions) {
      expect(o.disabled).toBe(true);
      // ⚠️ 只标 disabled 只会让用户以为「这个模型没了」⇒ ⇒ 必须说清原因
      // （setup 的 t 是**键透传** ⇒ ⇒ 断言里看到的是**键名**；真翻译由
      // i18n 键位完整性闸管）。
      expect(o.label).toContain('capabilityDefaults.optionUnserved');
    }

    // 负控：大脑**服务**的那档照旧可选（不许一刀切全禁）。
    // ⚠️ 先关掉上一个弹层 —— 否则两个弹层的候选同在 DOM 里 ⇒ ⇒ 读到串台。
    await closeOptions(videoTrigger);
    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);
    const llmOptions = (await openOptions(llmTrigger)).filter((o) => o.value !== '');
    expect(llmOptions.length).toBeGreaterThan(0);
    expect(llmOptions.every((o) => !o.disabled)).toBe(true);
  });

  it('选云模型 ⇒ setCapabilityDefaults 之外还调 setLobeModels（注册＋全局默认；payload 无 api_key）', async () => {
    mockBackend();
    const setLobeModels = vi
      .spyOn(encephalonClient, 'setLobeModels')
      .mockResolvedValue({
        default_model: 'qwenai-qwen38-max',
        applied: {},
        overrides: {},
        unknown: [],
        registered: 1,
      });
    vi.spyOn(encephalonClient, 'setCapabilityDefaults').mockResolvedValue(brainDefaultsView());

    render(<CapabilityDefaultsCard />);
    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);

    await selectValue(llmTrigger, 'qwenai-qwen38-max');

    await waitFor(() => expect(setLobeModels).toHaveBeenCalledTimes(1));
    // ⚠️ 路由键是**上游 id**（model_id='qwen3.8-max'），不是目录复合 id。
    expect(setLobeModels).toHaveBeenCalledWith({
      providers: [
        {
          id: 'qianwenai',
          base_url: 'https://maas.example.com/compatible-mode/v1',
          model: 'qwen3.8-max',
        },
      ],
      default_model: 'qwen3.8-max',
    });
    // ⚠️ key 不出大脑：注册条目不带 api_key 字段。
    const pushed = setLobeModels.mock.calls[0][0];
    expect(JSON.stringify(pushed)).not.toContain('api_key');
    expect(encephalonClient.setCapabilityDefaults).toHaveBeenCalledTimes(1);
    // 本地副本照常落（先大脑后本地的「本地」半边）。
    expect(globalThis.localStorage.getItem(CAPABILITY_DEFAULTS_STORAGE_KEY)).toContain('qwenai-qwen38-max');
  });

  it('清空（选「未设置」）⇒ setLobeModels default_model: null（回落本地）', async () => {
    mockBackend({ defaults: { llm: 'qwenai-qwen38-max' } });
    const setLobeModels = vi
      .spyOn(encephalonClient, 'setLobeModels')
      .mockResolvedValue({ default_model: null, applied: {}, overrides: {}, unknown: [], registered: 0 });
    vi.spyOn(encephalonClient, 'setCapabilityDefaults').mockResolvedValue(brainDefaultsView());

    render(<CapabilityDefaultsCard />);
    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);
    expect(selectedValue(llmTrigger)).toBe('qwenai-qwen38-max');

    await selectValue(llmTrigger, '');

    await waitFor(() => expect(setLobeModels).toHaveBeenCalledTimes(1));
    expect(setLobeModels).toHaveBeenCalledWith({ providers: [], default_model: null });
  });

  it('选内置模型（builtin-neuron）⇒ 不动路由（只写分档默认）', async () => {
    mockBackend();
    const setLobeModels = vi.spyOn(encephalonClient, 'setLobeModels');
    vi.spyOn(encephalonClient, 'setCapabilityDefaults').mockResolvedValue(brainDefaultsView());

    render(<CapabilityDefaultsCard />);
    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);

    await selectValue(llmTrigger, 'minicpm5-1b');

    await waitFor(() => expect(encephalonClient.setCapabilityDefaults).toHaveBeenCalledTimes(1));
    expect(setLobeModels).not.toHaveBeenCalled();
  });

  it('setLobeModels 拒绝 ⇒ 说真话报错，本地副本不落（先大脑后本地）', async () => {
    mockBackend();
    const rejectedLobePush = vi
      .spyOn(encephalonClient, 'setLobeModels')
      .mockRejectedValue(new Error('boom: neuron 503'));
    vi.spyOn(encephalonClient, 'setCapabilityDefaults').mockResolvedValue(brainDefaultsView());

    render(<CapabilityDefaultsCard />);
    const llmTrigger = await findRowTrigger(LLM_ROW_LABEL);

    await selectValue(llmTrigger, 'qwenai-qwen38-max');

    // ⚠️ **必须核替身真被调用过** —— 只断言文案与 localStorage 的话，这个
    // reject 替身生不生效都看不出来（闸 R5「替身空转」抓的就是恒绿用例：
    // 装配了失败，却没人证明这条路径真的走到它）。
    await waitFor(() => expect(rejectedLobePush).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/capabilityDefaults\.failed/)).toBeInTheDocument();
    expect(globalThis.localStorage.getItem(CAPABILITY_DEFAULTS_STORAGE_KEY)).toBeNull();
  });
});

// ⚠️⚠️ **TTS 音色行**（2026-11-21 音色刀 ＋ 2026-11-23 MiMo 族补判据）
// —— 这一段**原来一条判据都没有**（整个文件里没有一处提到 `voices`）⇒ ⇒
// 桌面那个音色下拉**从没有过判据**（移动端有 ＋ 自检在 CI 里）⇒ ⇒
// 两端不对等 ⇒ ⇒ 这一段补齐。
describe('CapabilityDefaultsCard（TTS 音色行 · 目录面 voices 驱动）', () => {
  /** 音色那一行的**下拉触发器**（标签是 `t('capabilityDefaults.voice', '音色')`）。 */
  async function findVoiceTrigger() {
    const label = await screen.findByText('音色');
    const row = label.closest('label');
    expect(row).not.toBeNull();
    return triggerOf(row!);
  }

  /** MiMo（小米）那族的九枚官方预置音色 —— **文档出处**。 */
  const MIMO_VOICES = [
    'mimo_default',
    '冰糖',
    '茉莉',
    '苏打',
    '白桦',
    'Mia',
    'Chloe',
    'Milo',
    'Dean',
  ];

  it('⚠️ MiMo 那一族：九枚（含中文音色）逐字在下拉里', async () => {
    mockBackend({
      defaults: { tts: 'mimo-v2.5-tts' },
      voices: { 'mimo-v2.5-tts': MIMO_VOICES },
      ttsVoice: 'mimo_default',
    });
    render(<CapabilityDefaultsCard />);

    const voiceTrigger = await findVoiceTrigger();
    const values = (await openOptions(voiceTrigger)).map((o) => o.value);
    // ⚠️ **voice id 可以是中文**（MiniMax 那族是英文连字符）⇒ ⇒ 一个
    // 「只认 ASCII id」的界面在这一族上**会整列丢掉** ⇒ ⇒ 逐枚点清。
    for (const v of MIMO_VOICES) {
      expect(values).toContain(v);
    }
    // 当前那枚也要是对的那枚（换模型后现音色不在清单里时另有话说）。
    expect(selectedValue(voiceTrigger)).toBe('mimo_default');
  });

  it('选一枚中文音色 ⇒ 只写第三格（不碰别的档）', async () => {
    mockBackend({
      defaults: { tts: 'mimo-v2.5-tts', llm: 'qwenai-qwen38-max' },
      voices: { 'mimo-v2.5-tts': MIMO_VOICES },
      ttsVoice: 'mimo_default',
    });
    const setDefaults = vi
      .spyOn(encephalonClient, 'setBrainModelDefaults')
      .mockResolvedValue(brainDefaultsView({ tts: 'mimo-v2.5-tts' }, '冰糖'));
    render(<CapabilityDefaultsCard />);

    const voiceTrigger = await findVoiceTrigger();
    await selectValue(voiceTrigger, '冰糖');

    await waitFor(() => expect(setDefaults).toHaveBeenCalledTimes(1));
    const [defaults, lobeDefaults, ttsVoice] = setDefaults.mock.calls[0];
    // ⚠️ **只动第三格** —— 音色写入不许顺手改/删任何一档（整份替换语义）。
    expect(ttsVoice).toEqual({ value: '冰糖' });
    expect(lobeDefaults).toBeUndefined();
    expect(defaults).toMatchObject({ llm: 'qwenai-qwen38-max' });
  });

  it('⚠️ 当前音色不在清单里（换模型后）⇒ 明说，不静默换', async () => {
    mockBackend({
      defaults: { tts: 'mimo-v2.5-tts' },
      voices: { 'mimo-v2.5-tts': MIMO_VOICES },
      ttsVoice: 'female-shaonv',
    });
    render(<CapabilityDefaultsCard />);

    const voiceTrigger = await findVoiceTrigger();
    // 现音色**仍在下拉里**（抹掉它＝静默改设置）⇒ ⇒ 并且说清它不在清单里。
    expect((await openOptions(voiceTrigger)).map((o) => o.value)).toContain('female-shaonv');
    expect(await screen.findByText(/capabilityDefaults\.voiceNotInList/)).toBeInTheDocument();
  });

/**
 * ⚠️ **那条红条**（2026-12-20 真机读数驱动）——
 * 「向量模型 · wemm-embedding-2b」被报成「这台大脑还没注册 —— 设置存住了，
 * 但引擎注册前跑不起来」⇒ ⇒ 而**盘上真的有**那份权重（2,227,999,488 B，两件
 * 并排）⇒ ⇒ 真机 POST `/v1/embeddings` ⇒ ⇒ **2048 维、26 s 出结果**
 * ⇒ ⇒ **那条路本来就能跑** ⇒ ⇒ 红条是**假话**。
 *
 * ⚠️ **根因**：判据只查「已注册面」，而 neuron's 懒注册让「盘上有 ⇒ 消费时
 * 解析得到」成立 ⇒ ⇒ 注册表此刻为空 ≠ 跑不起来 ⇒ ⇒ 判据必须与**下拉候选
 * 同源**（「已注册面 ∪ 盘上那批」）。
 */
describe('CapabilityDefaultsCard —— 那条红条（真机读数驱动）', () => {
  /** ⚠️ **页面加载那一刻**的注册面 —— embedding 那一档注册表**是空的**。 */
  const PAGE_LOAD_REGISTERED = {
    asr: [],
    tts: [],
    image_gen: [],
    embedding: [],
  };

  it('⚠️「盘上有」⇒ 不报「还没注册」（改前会报 —— 那正是真机那条红条）', async () => {
    mockBackend({
      defaults: { embedding: 'wemm-embedding-2b' },
      registered: PAGE_LOAD_REGISTERED,
    });
    // ⚠️ **盘上真的有**（真机逐字：2,227,999,488 B、两个文件）。
    vi.spyOn(encephalonClient.neuron, 'catalog').mockResolvedValue([
      {
        id: 'embedding/wemm-embedding-2b',
        engine: 'embedding',
        available: true,
        size_bytes: 2227999488,
        file_count: 2,
        capabilities: ['embedding'],
      },
    ]);

    render(<CapabilityDefaultsCard />);

    // ⚠️ **红条不许出现** —— 能跑却报「跑不起来」＝假话。
    await waitFor(() =>
      expect(screen.queryByText('capabilityDefaults.unusableNow')).toBeNull(),
    );
    // 而下拉里**有**这一枚 ⇒ ⇒ 改前就是「下拉里有、下面却标它用不了」。
    const embTrigger = await findRowTrigger('向量模型');
    expect((await openOptions(embTrigger)).map((o) => o.value)).toContain(
      'wemm-embedding-2b',
    );
  });

  it('⚠️ 盘上没有 ⇒ 红条照旧报，**并且给一键修复的出口**', async () => {
    mockBackend({
      defaults: { embedding: 'wemm-embedding-2b' },
      registered: PAGE_LOAD_REGISTERED,
    });
    // ⚠️ **盘上没有**（目录面 available=false ⇒ ⇒ 那份权重没下载）。
    vi.spyOn(encephalonClient.neuron, 'catalog').mockResolvedValue([
      {
        id: 'embedding/wemm-embedding-2b',
        engine: 'embedding',
        available: false,
        size_bytes: 2227999488,
        file_count: 0,
        capabilities: ['embedding'],
      },
    ]);
    const setCapabilityDefaults = vi
      .spyOn(encephalonClient, 'setCapabilityDefaults')
      .mockResolvedValue(brainDefaultsView());

    render(<CapabilityDefaultsCard />);

    expect(await screen.findByText('capabilityDefaults.unusableNow')).toBeInTheDocument();
    // ⚠️ **一键修复**（不是只报一条红字 ⇒ ⇒ 把活留给用户）。
    fireEvent.click(screen.getByText('capabilityDefaults.repairUnusable'));
    await waitFor(() => expect(setCapabilityDefaults).toHaveBeenCalledTimes(1));
    // ⚠️ **重置成「不指定」** ＝ 那一档从表里**删掉**（不是配成空串）。
    expect(setCapabilityDefaults.mock.calls[0][0]).not.toHaveProperty('embedding');
  });
});
  it('⚠️ 模型没有内置音色清单 ⇒ 不画空下拉，只给一句状态话', async () => {
    mockBackend({ defaults: { tts: 'voxcpm2' }, voices: {} });
    render(<CapabilityDefaultsCard />);

    expect(await screen.findByText(/capabilityDefaults\.voiceNoList/)).toBeInTheDocument();
    // 「选了没人用」＝失败长得像成功 ⇒ ⇒ 不许给一个空下拉。
    expect(screen.queryByText('音色')).not.toBeInTheDocument();
  });
});
