import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * **「语音输入打断朗读」那一族 —— 服务层**（2026-11-23 这一刀）。
 *
 * ⚠️ **用户逐字**：「仅当用户**语音输入**时才打断 TTS 播放」⇒ ⇒ 这一族
 * 钉的是**打断那一格本身**（接缝那一格在
 * `src/components/ui/__tests__/voice-button.test.tsx`）。
 *
 * ⚠️ **承重那一格**：打断时**正在等的那次 `speak()` 必须落定** ⇒ ⇒
 * 不落定 ⇒ ⇒ 朗读按钮永远停在「正在朗读」⇒ ⇒ 而声音早就没了
 * ⇒ ⇒ **界面在骗人**。
 */

const mockSpeech = vi.hoisted(() => vi.fn());
const mockProbeDeviceAudio = vi.hoisted(() =>
  vi.fn(async () => ({ muted: false, known: false })),
);

vi.mock('../telencephalonClient', () => ({
  telencephalonClient: {
    synthesizeSpeech: (...args: unknown[]) => mockSpeech(...args),
  },
}));

vi.mock('../deviceAudio', () => ({
  probeDeviceAudio: (...args: unknown[]) => mockProbeDeviceAudio(...args),
  DEVICE_AUDIO_UNKNOWN: { muted: false, known: false },
}));

vi.mock('../../stores/errorDialogStore', () => ({
  useErrorDialogStore: {
    getState: () => ({ show: vi.fn(), clear: vi.fn() }),
  },
}));

/**
 * **可控的假播放器** —— 不像既有那份替身那样 5ms 后自动播完 ⇒ ⇒
 * 「正在播」这一段是**真的停在那儿**的 ⇒ ⇒ 打断那一格才测得到。
 */
class ControllableAudio {
  static instances: ControllableAudio[] = [];
  src = '';
  paused = true;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(src?: string) {
    if (src) this.src = src;
    ControllableAudio.instances.push(this);
  }

  play() {
    this.paused = false;
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
  }

  /** 播完了（由用例决定什么时候发生）。 */
  finish() {
    this.onended?.();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 等到播放器真的起来（合成是异步的 ⇒ ⇒ 不能凭感觉等）。 */
async function waitForAudio(index = 0): Promise<ControllableAudio> {
  for (let i = 0; i < 100; i++) {
    if (ControllableAudio.instances.length > index) {
      return ControllableAudio.instances[index];
    }
    await sleep(5);
  }
  throw new Error('播放器没起来');
}

beforeEach(() => {
  ControllableAudio.instances = [];
  mockSpeech.mockReset();
  mockSpeech.mockResolvedValue(new Blob(['mp3-data'], { type: 'audio/mpeg' }));
  mockProbeDeviceAudio.mockReset();
  mockProbeDeviceAudio.mockResolvedValue({ muted: false, known: false });
  if (!globalThis.URL.createObjectURL) {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  }
  if (!globalThis.URL.revokeObjectURL) {
    globalThis.URL.revokeObjectURL = vi.fn();
  }
  (globalThis as any).Audio = ControllableAudio;
  (globalThis as any).window.Audio = ControllableAudio;
  localStorage.clear();
});

describe('ttsService — 打断那一格', () => {
  it('❶ 打断 ⇒ 正在等的那次播放**落定**（不许永远挂着 ⇒ 界面不许停在「正在朗读」）', async () => {
    const { ttsService } = await import('../tts');

    const pending = ttsService.speak('长一点的那一轮');
    const audio = await waitForAudio();

    ttsService.stop();

    // ⚠️ **承重**：这一句**必须能返回** ⇒ ⇒ 旧行为（stop 只清音频、
    // 不了结那个 promise）会让这一行**永远等下去** ⇒ ⇒ 用例超时变红。
    const result = await pending;
    expect(result.spoke).toBe(false);
    expect(audio.paused).toBe(true);
  });

  it('❷ 打断 ⇒ 结果说「没出声」（不许回「spoke: true」—— 那会让界面以为放完了）', async () => {
    const { ttsService } = await import('../tts');

    const pending = ttsService.speak('被打断的那一轮');
    await waitForAudio();
    ttsService.stop();

    const result = await pending;
    expect(result.spoke).toBe(false);
    expect(result.skippedMuted).toBe(false);
  });

  it('❸ 负控：没打断 ⇒ 那次播放照旧在等（打断机制不许误伤正常朗读）', async () => {
    const { ttsService } = await import('../tts');

    const pending = ttsService.speak('正常那一轮');
    const audio = await waitForAudio();

    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await sleep(20);
    expect(settled).toBe(false);

    audio.finish();
    const result = await pending;
    expect(result.spoke).toBe(true);
  });

  it('❺ 在途的合成被打断 ⇒ 这一轮不许再出声（承重）', async () => {
    // ⚠️ **这一格是承重的**：朗读是**先合成再播** ⇒ ⇒ 合成是**一次网络
    // 往返** ⇒ ⇒ 用户在那一段里开口 ⇒ ⇒ 那一刻**还没播** ⇒ ⇒ 只停
    // 「正在播的」等于没停 ⇒ ⇒ 合成回来以后照样会播 ⇒ ⇒ 「打断」看起来
    // 没生效（失败长得像成功）。
    let release: (blob: Blob) => void = () => {};
    mockSpeech.mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          release = resolve;
        }),
    );
    const { ttsService } = await import('../tts');

    const pending = ttsService.speak('在途这一轮');
    await sleep(10);
    ttsService.stop(); // ← 用户开始语音输入
    release(new Blob(['mp3-data'], { type: 'audio/mpeg' }));
    await sleep(20);

    expect(
      ControllableAudio.instances,
      '被打断的那一轮不许再出声',
    ).toHaveLength(0);
    const result = await pending;
    expect(result.spoke).toBe(false);
  });

  it('❹ 打断**上一轮** ⇒ 不许误伤下一轮（打断不是永久闸）', async () => {
    const { ttsService } = await import('../tts');

    const first = ttsService.speak('第一轮');
    await waitForAudio(0);
    ttsService.stop();
    await first;

    const second = ttsService.speak('第二轮');
    const audio2 = await waitForAudio(1);
    audio2.finish();

    const result = await second;
    expect(result.spoke).toBe(true);
  });
});
