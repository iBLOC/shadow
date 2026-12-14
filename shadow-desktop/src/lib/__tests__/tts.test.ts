import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';

const mockSpeech = vi.fn();
const mockClearErrorDialog = vi.fn();

// ⚠️ **设备静音探针的替身** —— 真实现问 Rust（`device_audio_state`）
// ⇒ ⇒ 这里替身可改 ⇒ ⇒ 「静音时零合成请求」那一格才钉得住。
// ⚠️ 默认值是「**查不到**」（不是「有声音」）⇒ ⇒ 网页版那一格的行为
// 就是这样 ⇒ ⇒ 既有判据不用改口径。
const mockProbeDeviceAudio = vi.hoisted(() =>
  vi.fn(async () => ({ muted: false, known: false })),
);

// ⚠️ **主路径走端脑 voice 门面**（2026-11-21 订正）—— 旧版打 neuron 的
// `/v1/audio/speech`（本地引擎-only）⇒ 配置的 tts 默认/云腿/音色继承整条
// 被绕过。替身跟着换面（签名：text, voice?, model?, lobe?）。
vi.mock('../encephalonClient', () => ({
  encephalonClient: {
    synthesizeSpeech: (...args: unknown[]) => mockSpeech(...args),
  },
}));

vi.mock('../deviceAudio', () => ({
  probeDeviceAudio: (...args: unknown[]) => mockProbeDeviceAudio(...args),
  DEVICE_AUDIO_UNKNOWN: { muted: false, known: false },
}));

vi.mock('../../stores/errorDialogStore', () => ({
  useErrorDialogStore: {
    getState: () => ({ show: vi.fn(), clear: mockClearErrorDialog }),
  },
}));

class MockUtterance {
  text: string;
  lang = '';
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

interface MockSpeechSynthesis {
  speaking: boolean;
  cancel: ReturnType<typeof vi.fn>;
  speak: ReturnType<typeof vi.fn>;
  getVoices: ReturnType<typeof vi.fn>;
}

let mockSpeechSynthesis: MockSpeechSynthesis;
let mockVoices: Array<{ lang: string; name: string }>;

beforeEach(() => {
  mockVoices = [
    { lang: 'zh-CN', name: 'Tingting' },
    { lang: 'en-US', name: 'Alex' },
  ];
  mockSpeechSynthesis = {
    speaking: false,
    cancel: vi.fn(),
    speak: vi.fn((utterance: MockUtterance) => {
      setTimeout(() => utterance.onend?.(), 5);
    }),
    getVoices: vi.fn(() => mockVoices),
  };
  // Mutate the existing jsdom window rather than replacing it via spread:
  // a `{ ...window, ... }` plain object loses the prototype getters for
  // `localStorage` and friends, which makes `localStorage.clear()` throw.
  (globalThis as any).window.speechSynthesis = mockSpeechSynthesis;
  (globalThis as any).window.SpeechSynthesisUtterance = MockUtterance;
  (globalThis as any).SpeechSynthesisUtterance = MockUtterance;
  if (!globalThis.URL.createObjectURL) {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  }
  if (!globalThis.URL.revokeObjectURL) {
    globalThis.URL.revokeObjectURL = vi.fn();
  }
  class MockAudio {
    src = '';
    paused = true;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    play() {
      setTimeout(() => this.onended?.(), 5);
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }
  (globalThis as any).Audio = MockAudio;
  (globalThis as any).window.Audio = MockAudio;
  mockSpeech.mockReset();
  mockProbeDeviceAudio.mockReset();
  mockProbeDeviceAudio.mockResolvedValue({ muted: false, known: false });
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ttsService — Web Speech fallback', () => {
  it('uses OpenAI path when encephalon TTS succeeds', async () => {
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    const { ttsService } = await import('../tts');
    await ttsService.speak('你好');

    expect(mockSpeech).toHaveBeenCalledOnce();
    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });

  // ⚠️ **走门面、不写死**（2026-11-21 音色刀）—— 主路径打端脑 voice 门面
  // （与移动端同一条），model/voice **不递**（让端脑按「分档默认 → 继承的
  // tts_voice → 族默认」解析）；lobe='temporal'（朗读是颞叶技能，带上它
  // 叶区级 tts 覆盖才生效）。旧版写死 'tts-1'/'alloy' 各自误伤过一族。
  it('⚠️ 主路径走 voice 门面：不写死 model/voice，带 temporal 叶区', async () => {
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    const { ttsService } = await import('../tts');
    // ⚠️ 文本与别的用例不同 —— audioCache 是模块级的（同文本同 opts
    // 会命中缓存 ⇒ 一发都不烧 ⇒ 「门面被调」钉不住）。
    await ttsService.speak('门面形状探针');

    expect(mockSpeech).toHaveBeenCalledWith('门面形状探针', undefined, undefined, 'temporal');
  });

  it('⚠️ 显式给的 model/voice 照递（显式优先于继承）', async () => {
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    const { ttsService } = await import('../tts');
    await ttsService.speak('显式音色探针', { model: 'speech-02-hd', voice: 'female-yujie' });

    expect(mockSpeech).toHaveBeenCalledWith(
      '显式音色探针',
      'female-yujie',
      'speech-02-hd',
      'temporal',
    );
  });

  it('falls back to Web Speech when encephalon returns STRUCT_ERROR|5030|', async () => {
    const structErrBody =
      'STRUCT_ERROR|5030|{"code":5030,"hint":"configure_model","message":"LLM_NOT_REGISTERED","user_message":"驱动模型未配置","options":[]}|';
    mockSpeech.mockRejectedValue(new Error(`HTTP 400: ${structErrBody}`));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    await ttsService.speak('你好');

    expect(mockSpeech).toHaveBeenCalledOnce();
    expect(mockSpeechSynthesis.cancel).toHaveBeenCalled();
    expect(mockSpeechSynthesis.speak).toHaveBeenCalledOnce();
  });

  it('falls back to Web Speech when encephalon returns HTTP 404 (TTS not registered)', async () => {
    mockSpeech.mockRejectedValue(new Error('HTTP 404: Not Found'));

    const { ttsService } = await import('../tts');
    await ttsService.speak('hello');

    await new Promise((r) => setTimeout(r, 20));
    expect(mockSpeechSynthesis.speak).toHaveBeenCalledOnce();
  });

  it('falls back to Web Speech when NoRegisteredModel is in error message', async () => {
    mockSpeech.mockRejectedValue(new Error('HTTP 503: NoRegisteredModel: TTS not loaded'));

    const { ttsService } = await import('../tts');
    await ttsService.speak('hello');

    await new Promise((r) => setTimeout(r, 20));
    expect(mockSpeechSynthesis.speak).toHaveBeenCalledOnce();
  });

  it('does NOT fall back on network errors (rethrows)', async () => {
    mockSpeech.mockRejectedValue(new Error('Network error: fetch failed'));

    const { ttsService } = await import('../tts');
    await expect(ttsService.speak('hello')).rejects.toThrow('Network error');

    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('does NOT fall back on HTTP 500 (rethrows)', async () => {
    mockSpeech.mockRejectedValue(new Error('HTTP 500: Internal Server Error'));

    const { ttsService } = await import('../tts');
    await expect(ttsService.speak('hello')).rejects.toThrow(/500/);

    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('respects allowFallback=false (no fallback even on 5030)', async () => {
    const structErrBody =
      'STRUCT_ERROR|5030|{"code":5030,"hint":"configure_model"}|';
    mockSpeech.mockRejectedValue(new Error(`HTTP 400: ${structErrBody}`));

    const { ttsService } = await import('../tts');
    await expect(ttsService.speak('hello', { allowFallback: false })).rejects.toThrow();

    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('skips Web Speech if browser does not support it', async () => {
    delete (globalThis as any).window.speechSynthesis;

    const structErrBody =
      'STRUCT_ERROR|5030|{"code":5030,"hint":"configure_model"}|';
    mockSpeech.mockRejectedValue(new Error(`HTTP 400: ${structErrBody}`));

    const { ttsService } = await import('../tts');
    // ⚠️ **口径变了**（2026-11-16）：`speak` 现在回 `TtsSpeakResult`
    // ⇒ ⇒ 这一格从「回 undefined」改成「回**没出声但不是静音跳过**」
    // （Web Speech 不可用 ⇒ 兜底腿也没了 ⇒ 既没出声，也不是静音跳过）。
    await expect(ttsService.speak('hello')).resolves.toEqual({
      spoke: false,
      skippedMuted: false,
      interrupted: false,
    });
  });

  it('respects user-disabled preference', async () => {
    localStorage.setItem('shadow.tts.enabled', 'false');

    const { ttsService } = await import('../tts');
    await ttsService.speak('hello');

    expect(mockSpeech).not.toHaveBeenCalled();
    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('uses cache on repeat OpenAI-path calls', async () => {
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    const { ttsService } = await import('../tts');
    await ttsService.speak('repeat me');
    await ttsService.speak('repeat me');
    await ttsService.speak('repeat me');

    expect(mockSpeech).toHaveBeenCalledOnce();
  });
});

describe('ttsService — 设备静音 ⇒ 不烧 TTS 算力', () => {
  it('静音 ⇒ **一次合成请求都不发**（省算力）且结果说清是「静音跳过」', async () => {
    mockProbeDeviceAudio.mockResolvedValue({ muted: true, known: true });
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('静音这轮');

    // ⚠️ **零请求**才是这一刀的目的（省 TTS 算力）—— 不是「少放一次」。
    expect(mockSpeech).not.toHaveBeenCalled();
    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
    expect(result).toEqual({ spoke: false, skippedMuted: true, interrupted: false });
  });

  it('「查不到」⇒ **照常合成**（宁可多烧一次，也绝不静默吞掉声音）', async () => {
    mockProbeDeviceAudio.mockResolvedValue({ muted: false, known: false });
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('查不到这轮');

    expect(mockSpeech).toHaveBeenCalledOnce();
    expect(result.skippedMuted).toBe(false);
  });

  it('有声音 ⇒ 照常合成（静音跳过不许变成常态）', async () => {
    mockProbeDeviceAudio.mockResolvedValue({ muted: false, known: true });
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('有声音这轮');

    expect(mockSpeech).toHaveBeenCalledOnce();
    expect(result.skippedMuted).toBe(false);
  });

  it('「仍要朗读」（force）⇒ **照常合成**（用户执意要听 ⇒ 别替他省这一次）', async () => {
    mockProbeDeviceAudio.mockResolvedValue({ muted: true, known: true });
    mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('还是要听', { force: true });

    // ⚠️ **force 必须真的绕过探针** ⇒ ⇒ 不是「查到了但没跳」⇒ ⇒ 探针
    // 压根不该被问。
    expect(mockProbeDeviceAudio).not.toHaveBeenCalled();
    expect(mockSpeech).toHaveBeenCalledOnce();
    expect(result.skippedMuted).toBe(false);
  });

  it('静音 ⇒ **连 Web Speech 兜底都不走**（没人听得见 ⇒ 一律不发声）', async () => {
    mockProbeDeviceAudio.mockResolvedValue({ muted: true, known: true });
    mockSpeech.mockRejectedValue(new Error('HTTP 404: Not Found'));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    await ttsService.speak('静音兜底这轮');

    expect(mockSpeech).not.toHaveBeenCalled();
    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });
});

describe('ttsService — Web Speech voice selection', () => {
  it('picks voice with exact lang match', async () => {
    const { __test_internals } = await import('../tts');
    const voice = __test_internals.pickWebSpeechVoice('zh-CN');
    expect(voice).not.toBeNull();
    expect(voice?.lang).toBe('zh-CN');
  });

  it('falls back to language prefix match', async () => {
    const { __test_internals } = await import('../tts');
    const voice = __test_internals.pickWebSpeechVoice('zh-TW');
    expect(voice).not.toBeNull();
    expect(voice?.lang).toMatch(/^zh/);
  });

  it('returns null when speechSynthesis is unavailable', async () => {
    delete (globalThis as any).window.speechSynthesis;
    const { __test_internals } = await import('../tts');
    expect(__test_internals.pickWebSpeechVoice('zh-CN')).toBeNull();
  });
});

describe('ttsService — model-not-registered detection', () => {
  it('detects STRUCT_ERROR|5030|', async () => {
    const { __test_internals } = await import('../tts');
    expect(
      __test_internals.isModelNotRegisteredError(
        new Error('HTTP 400: STRUCT_ERROR|5030|{"code":5030}|'),
      ),
    ).toBe(true);
  });

  it('detects HTTP 404', async () => {
    const { __test_internals } = await import('../tts');
    expect(
      __test_internals.isModelNotRegisteredError(new Error('HTTP 404: Not Found')),
    ).toBe(true);
  });

  it('detects LLM_NOT_REGISTERED in message', async () => {
    const { __test_internals } = await import('../tts');
    expect(
      __test_internals.isModelNotRegisteredError(
        new Error('LLM_NOT_REGISTERED: drive model'),
      ),
    ).toBe(true);
  });

  it('does NOT match network errors', async () => {
    const { __test_internals } = await import('../tts');
    expect(
      __test_internals.isModelNotRegisteredError(new Error('Network error')),
    ).toBe(false);
  });

  it('does NOT match generic 500 errors', async () => {
    const { __test_internals } = await import('../tts');
    expect(
      __test_internals.isModelNotRegisteredError(new Error('HTTP 500: Oops')),
    ).toBe(false);
  });
});

describe('ttsService — playback control', () => {
  it('stop() cancels Web Speech utterance', async () => {
    const { ttsService } = await import('../tts');
    mockSpeechSynthesis.speaking = true;
    ttsService.stop();
    expect(mockSpeechSynthesis.cancel).toHaveBeenCalled();
  });

  it('isPlaying() reflects Web Speech speaking state', async () => {
    const { ttsService } = await import('../tts');
    mockSpeechSynthesis.speaking = true;
    expect(ttsService.isPlaying()).toBe(true);
    mockSpeechSynthesis.speaking = false;
    expect(ttsService.isPlaying()).toBe(false);
  });

  // ── 诚实降级（2026-12-05「选了 A、跑了 B」那一刀）──────────────────

  it('⚠️ 配了但本机装不下（InsufficientResources）⇒ 照样兜底 ＋ downgradedReason 带人话', async () => {
    mockSpeech.mockRejectedValue(
      new Error(
        'HTTP 400: {"error":{"code":4004,"message":"neuron TTS: InsufficientResources —— 本机内存装不下这个模型：换个小的本地模型（如 voxcpm-0.5b）"}}',
      ),
    );

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('你好');

    // 兜底照走（Web Speech 出声）。
    await new Promise((r) => setTimeout(r, 20));
    expect(mockSpeechSynthesis.speak).toHaveBeenCalledOnce();
    // ⚠️ **降级要有名字**——带的是端脑人话原话（不是整坨 JSON）。
    expect(result.downgradedReason).toBeDefined();
    expect(result.downgradedReason).toContain('本机内存装不下');
    expect(result.downgradedReason).not.toContain('"error"');
  });

  it('⚠️ model_too_large（llm 调度器那族）⇒ 同样降级 ＋ 带原话', async () => {
    mockSpeech.mockRejectedValue(
      new Error(
        "HTTP 400: {\"error\":{\"type\":\"model_too_large\",\"message\":\"model 'minicpm5-2b' needs ~13100000000 bytes which exceeds the scheduler memory budget of 12885573600 bytes\"}}",
      ),
    );

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('你好');

    await new Promise((r) => setTimeout(r, 20));
    expect(mockSpeechSynthesis.speak).toHaveBeenCalledOnce();
    expect(result.downgradedReason).toContain('exceeds the scheduler memory budget');
  });

  it('⚠️ 负控：没配模型（5030）⇒ 兜底但**不带** downgradedReason（系统语音是合法默认）', async () => {
    mockSpeech.mockRejectedValue(new Error('HTTP 400: STRUCT_ERROR|5030|LLM_NOT_REGISTERED|'));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    const result = await ttsService.speak('你好');

    await new Promise((r) => setTimeout(r, 20));
    expect(mockSpeechSynthesis.speak).toHaveBeenCalledOnce();
    expect(result.downgradedReason).toBeUndefined();
  });

  it('⚠️ 负控：401 门禁 ⇒ 不兜底（原样上抛）', async () => {
    mockSpeech.mockRejectedValue(new Error('HTTP 401: door_closed'));

    vi.resetModules();
    const { ttsService } = await import('../tts');
    await expect(ttsService.speak('你好')).rejects.toThrow('HTTP 401');
    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('⚠️ humanizedErrorMessage：解不开的 JSON ⇒ 原话摘录（160 截断）', async () => {
    vi.resetModules();
    const { __test_internals } = await import('../tts');
    expect(__test_internals.humanizedErrorMessage(new Error('not-json-at-all'))).toBe(
      'not-json-at-all',
    );
    const long = 'x'.repeat(200);
    expect(
      (__test_internals.humanizedErrorMessage(new Error(long)) as string).length,
    ).toBeLessThanOrEqual(161);
    expect(__test_internals.isModelTooLargeError(new Error('model_too_large: x'))).toBe(true);
    expect(__test_internals.isModelTooLargeError(new Error('HTTP 401: door'))).toBe(false);
  });
});
