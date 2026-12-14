import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ttsService } from '../../../lib/tts';
import { MessageSpeakButton } from '../MessageSpeakButton';

// tts.ts 内部策略（大脑腿 → Web Speech 兜底、哪些错误不降级）由
// src/lib/__tests__/tts.test.ts 钉死；**这一层只钉按钮与服务的接缝**：
// 按下确实调了 speak、参数逐字、再按一次确实 stop、失败确实出声。
const i18nState = vi.hoisted(() => ({ language: 'zh-CN' }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: i18nState,
  }),
}));

vi.mock('../../../lib/tts', () => ({
  ttsService: {
    // ⚠️ **返回值形状要与真接口一致**（2026-11-16：`speak` 改回
    // `TtsSpeakResult`）⇒ ⇒ 替身回 `undefined` ⇒ ⇒ 按钮读
    // `result.skippedMuted` 会炸 ⇒ ⇒ 替身必须回真形状。
    speak: vi.fn(async () => ({ spoke: true, skippedMuted: false })),
    stop: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  i18nState.language = 'zh-CN';
});

describe('MessageSpeakButton — 朗读按钮与服务接缝', () => {
  it('按下 ⇒ ttsService.speak 恰好一次，文本逐字、lang=zh-CN', async () => {
    render(<MessageSpeakButton text="回复一个字：好" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('回复一个字：好', {
      lang: 'zh-CN',
    });
  });

  it('en 界面 ⇒ 兜底腿按 en-US 选音色（zh 前缀规则的另一侧分支）', async () => {
    i18nState.language = 'en-US';
    render(<MessageSpeakButton text="hello" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('hello', { lang: 'en-US' });
  });

  // ── 音色按**内容**判（2026-12-08 第六刀）──────────────────────────

  it('⚠️ 中文界面 ＋ 英文内容 ⇒ 音色按**内容**给 en-US（界面语言只兜底）', async () => {
    // ⚠️ **承重**：旧逻辑（界面语言决定音色）在这里给 zh-CN ⇒ ⇒ 英文被中文
    // 嗓子念 ⇒ ⇒ **胡话**（失败长得像成功）。
    i18nState.language = 'zh-CN';
    render(<MessageSpeakButton text="hello world, this is English" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('hello world, this is English', {
      lang: 'en-US',
    });
  });

  it('⚠️ 英文界面 ＋ 中文内容 ⇒ 音色按**内容**给 zh-CN', async () => {
    // ⚠️ **承重**：旧逻辑在这里给 en-US ⇒ ⇒ 中文被英文嗓子念 ⇒ ⇒ 胡话。
    i18nState.language = 'en-US';
    render(<MessageSpeakButton text="你好，这是中文回复" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('你好，这是中文回复', {
      lang: 'zh-CN',
    });
  });

  it('⚠️ 日文内容 ⇒ ja-JP（五档，不许只有中英两档）', async () => {
    i18nState.language = 'zh-CN';
    render(<MessageSpeakButton text="こんにちは、元気ですか" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('こんにちは、元気ですか', {
      lang: 'ja-JP',
    });
  });

  it('⚠️ 判不出语种 ⇒ 界面语言兜底（不是默认中文）', async () => {
    // 「2026」既无汉字也无字母 ⇒ ⇒ 判不出 ⇒ ⇒ 界面语言兜底。
    i18nState.language = 'en-US';
    render(<MessageSpeakButton text="2026" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('2026', { lang: 'en-US' });
  });

  it('朗读中再按 ⇒ stop 恰好一次，结束后按钮复位', async () => {
    let release: () => void = () => {};
    (ttsService.speak as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    render(<MessageSpeakButton text="长文本" />);
    const btn = screen.getByTestId('message-speak');

    fireEvent.click(btn);
    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    // 第二次按 = 停止（title 已切成 stopSpeaking ⇒ 图标态真的翻过去）。
    await waitFor(() => {
      expect(btn.getAttribute('title')).toBe('conversation.stopSpeaking');
    });
    fireEvent.click(btn);
    expect(ttsService.stop).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => {
      expect(btn.getAttribute('title')).toBe('conversation.speak');
    });
  });

  it('被打断 ⇒ speak 回 interrupted ⇒ 界面**看得见**「已打断」', async () => {
    // ⚠️ **「被打断」既不是故障、也不是「静音跳过」** ⇒ ⇒ 它**必须有自己的
    // 名字** ⇒ ⇒ 界面不许把它说成「朗读坏了」（那是「失败长得像成功」）。
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: false,
      skippedMuted: false,
      interrupted: true,
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(screen.getByTestId('message-speak-interrupted')).toBeInTheDocument();
    });
    expect(screen.getByTestId('message-speak-interrupted').textContent).toBe(
      'conversation.speakInterrupted',
    );
    // ⚠️ **负控**：被打断**不是**静音跳过 ⇒ ⇒ 那枚「已跳过」不许出现。
    expect(screen.queryByTestId('message-speak-skipped')).toBeNull();
  });

  it('设备静音 ⇒ speak 回 skippedMuted ⇒ 界面**看得见**「已跳过」', async () => {
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: false,
      skippedMuted: true,
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(screen.getByTestId('message-speak-skipped')).toBeInTheDocument();
    });
    // 文案走 i18n 键（测试里 `t` 直接回键名）。
    expect(screen.getByTestId('message-speak-skipped').textContent).toBe(
      'conversation.speakSkippedMuted',
    );
  });

  it('被跳过了 ⇒ 旁边出现「仍要朗读」开关 ⇒ 点它 ⇒ **强制出声**（force）', async () => {
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: false,
      skippedMuted: true,
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(screen.getByTestId('message-speak-anyway')).toBeInTheDocument();
    });

    // ⚠️ **前置换掉**：第二次调用要走「强制」那条路 ⇒ ⇒ 替身得回真出声
    // ⇒ ⇒ 否则还是回 skippedMuted ⇒ ⇒ 提示不会消失（看着像没点动）。
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: true,
      skippedMuted: false,
    });
    fireEvent.click(screen.getByTestId('message-speak-anyway'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(2);
    });
    // ⚠️ **force 必须逐字带上** ⇒ ⇒ 否则「仍要朗读」还是会被静音判定拦下
    // ⇒ ⇒ 按钮看着能点、实际还是没声（失败长得像成功）。
    expect(ttsService.speak).toHaveBeenLastCalledWith('任何文本', {
      lang: 'zh-CN',
      force: true,
    });
    // 强制出声成功了 ⇒ ⇒ 那句提示不许一直挂着。
    await waitFor(() => {
      expect(screen.queryByTestId('message-speak-skipped')).toBeNull();
    });
  });

  it('没静音 ⇒ 不出现跳过提示（不许一直挂着一句）', async () => {
    // ⚠️ **前置写死** —— `clearAllMocks` 只清调用记录、**不清实现**
    // ⇒ ⇒ 上一条用例的「静音」实现会漏过来 ⇒ ⇒ 这一条必须自己摆好。
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: true,
      skippedMuted: false,
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('message-speak-skipped')).toBeNull();
  });

  it('speak 抛（网络/门禁类不降级的错误）⇒ console.warn 出真因', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    (ttsService.speak as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('HTTP 500: boom'),
    );

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(warn).toHaveBeenCalled();
    });
    expect(String(warn.mock.calls[0][1])).toContain('HTTP 500');
    warn.mockRestore();
  });

  // ── 诚实降级（2026-12-05「选了 A、跑了 B」那一刀）──────────────────

  it('⚠️ 降级出声 ⇒ 界面**看得见**「已改用系统语音」＋ 真因（不许静默冒充配置生效）', async () => {
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: true,
      skippedMuted: false,
      downgradedReason: '本机内存装不下这个模型：换个小的本地模型',
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(screen.getByTestId('message-speak-downgraded')).toBeInTheDocument();
    });
    // ⚠️ **真因上屏**（i18n 键拼 reason——测试里 `t` 直接回键名＋参数）。
    expect(screen.getByTestId('message-speak-downgraded').textContent).toContain(
      'conversation.speakDowngraded',
    );
  });

  it('⚠️ 负控：没降级 ⇒ 那一行不许出现', async () => {
    (ttsService.speak as ReturnType<typeof vi.fn>).mockResolvedValue({
      spoke: true,
      skippedMuted: false,
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('message-speak-downgraded')).toBeNull();
  });

  it('⚠️ 再按一次（下一轮朗读）⇒ 上一轮的降级提示**清掉**（不许一直挂着）', async () => {
    const impl = (ttsService.speak as ReturnType<typeof vi.fn>);
    impl.mockResolvedValueOnce({
      spoke: true,
      skippedMuted: false,
      downgradedReason: '装不下',
    });

    render(<MessageSpeakButton text="任何文本" />);
    fireEvent.click(screen.getByTestId('message-speak'));
    await waitFor(() => {
      expect(screen.getByTestId('message-speak-downgraded')).toBeInTheDocument();
    });

    // 第二轮：正常出声（没有降级）⇒ 提示要消失。
    impl.mockResolvedValueOnce({ spoke: true, skippedMuted: false });
    fireEvent.click(screen.getByTestId('message-speak'));
    await waitFor(() => {
      expect(screen.queryByTestId('message-speak-downgraded')).toBeNull();
    });
  });
});
