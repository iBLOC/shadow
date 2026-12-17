import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ttsService } from '../../../lib/tts';
import { AssistantSpeakButton } from '../AssistantSpeakButton';

// ⚠️ **这一层钉的是「按钮到底把什么喂给 TTS」** —— 缺陷真身（2026-12-17）：
// OpenUI 模式下这一格以前喂的是**那段程序源码** ⇒ ⇒ 念出来是
// 「root 等于 TaskCard …」那种胡话 ⇒ ⇒ 现在必须喂**人话**。
const i18nState = vi.hoisted(() => ({ language: 'zh-CN' }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: i18nState,
  }),
}));

vi.mock('../../../lib/tts', () => ({
  ttsService: {
    speak: vi.fn(async () => ({ spoke: true, skippedMuted: false })),
    stop: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  i18nState.language = 'zh-CN';
});

describe('AssistantSpeakButton — 助手消息那一格要念什么', () => {
  it('OpenUI 程序 ⇒ ⇒ 念「人话」，**不念源码**（缺陷真身，2026-12-17）', async () => {
    render(
      <AssistantSpeakButton
        content={'root = TaskCard("写完发布说明", "截止时间：明天上午", "in_progress", "high")'}
      />,
    );

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith(
      '写完发布说明。截止时间：明天上午。状态：进行中。优先级：高。',
      { lang: 'zh-CN' },
    );
    // ⚠️ **绝不念源码** ⇒ ⇒ 那段程序一个字都不许进 TTS。
    const spoken = (ttsService.speak as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as string;
    expect(spoken).not.toContain('root =');
    expect(spoken).not.toContain('TaskCard(');
  });

  it('英文程序 ⇒ ⇒ 英文的词 ＋ en-US 的嗓子（嘴和词同一档）', async () => {
    render(
      <AssistantSpeakButton
        content={'root = TaskCard("Ship the release", null, "in_progress", "high")'}
      />,
    );

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith(
      'Ship the release. Status: in progress. Priority: high.',
      { lang: 'en-US' },
    );
  });

  it('普通回复 ⇒ ⇒ 原样念（普通对话**一个字都不受影响**）', async () => {
    render(<AssistantSpeakButton content="这是一条普通回复" />);

    fireEvent.click(screen.getByTestId('message-speak'));

    await waitFor(() => {
      expect(ttsService.speak).toHaveBeenCalledTimes(1);
    });
    expect(ttsService.speak).toHaveBeenCalledWith('这是一条普通回复', {
      lang: 'zh-CN',
    });
  });

  it('程序但没有可念的人话 ⇒ ⇒ **不给按钮**（点了没反应那种假成功不会发生）', () => {
    const { container } = render(
      <AssistantSpeakButton content={'root = NotAComponent("x")'} />,
    );
    expect(container.querySelector('[data-testid="message-speak"]')).toBeNull();
  });
});
