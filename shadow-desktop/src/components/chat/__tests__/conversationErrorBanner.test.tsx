/**
 * **对话页那条错误横幅** —— 「通用契约 ＋ 上下文动作」。
 *
 * ⚠️ 这一族钉的是**出口给不给**（不是文案好不好看）：
 * ❶ 配置缺口族 ⇒ ⇒ 两个出口都在（云供应商／本地模型）；
 * ❷ 真失败族 ⇒ ⇒ **一个出口都不给**（给了就是**假出口**）；
 * ❸ 别的错误（归档／删除失败也走这条横幅）⇒ ⇒ 也不给。
 *
 * ⚠️ 与移动端 lib/widgets/tts_error_banner.dart **逐字同源**。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ConversationErrorBanner } from '../ConversationErrorBanner';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
  }),
}));

afterEach(() => {
  cleanup();
});

describe('对话页错误横幅 —— 上下文动作', () => {
  it('❶ 配置缺口族 ⇒ ⇒ 两个出口都在', () => {
    render(
      <ConversationErrorBanner
        message="这台大脑还没装语音识别引擎"
        kind="noEngineRegistered"
      />,
    );
    expect(
      screen.getByTestId('conversation-asr-shortcut-cloud-provider'),
    ).toBeTruthy();
    expect(
      screen.getByTestId('conversation-asr-shortcut-local-model'),
    ).toBeTruthy();
  });

  it('❷ 真失败族 ⇒ ⇒ **一个出口都不给**（不许假出口）', () => {
    render(
      <ConversationErrorBanner message="转写失败（HTTP 503）" kind="failed" />,
    );
    expect(
      screen.queryByTestId('conversation-asr-shortcut-cloud-provider'),
    ).toBeNull();
    expect(
      screen.queryByTestId('conversation-asr-shortcut-local-model'),
    ).toBeNull();
  });

  it('❸ 没有归因 ⇒ ⇒ 也不给出口（横幅是通用契约）', () => {
    render(<ConversationErrorBanner message="归档失败" />);
    expect(
      screen.queryByTestId('conversation-asr-shortcut-cloud-provider'),
    ).toBeNull();
  });

  it('❹ 点出口 ⇒ ⇒ 跳到**桌面端自己的那一页**', () => {
    const onNavigate = vi.fn();
    render(
      <ConversationErrorBanner
        message="这台大脑还没装语音识别引擎"
        kind="modelNotRegistered"
        onNavigate={onNavigate}
      />,
    );
    fireEvent.click(
      screen.getByTestId('conversation-asr-shortcut-cloud-provider'),
    );
    expect(onNavigate).toHaveBeenCalledWith('/providers');
    fireEvent.click(
      screen.getByTestId('conversation-asr-shortcut-local-model'),
    );
    expect(onNavigate).toHaveBeenCalledWith('/models/download');
  });

  it('❻ **云腿已接上 ⇒ ⇒ 「添加云供应商」指向供应商页**（那一步做完就通）', () => {
    const onNavigate = vi.fn();
    render(
      <ConversationErrorBanner
        message="这台大脑还没装语音识别引擎"
        kind="noEngineRegistered"
        asrReadiness={{ cloudExitCompletes: true }}
        onNavigate={onNavigate}
      />,
    );
    fireEvent.click(
      screen.getByTestId('conversation-asr-shortcut-cloud-provider'),
    );
    expect(onNavigate).toHaveBeenCalledWith('/providers');
    // ⚠️ **云腿接上了 ⇒ ⇒ 不必再给「指档」那一枚**（那一格已经过了）。
    expect(
      screen.queryByTestId('conversation-asr-shortcut-pick-tier'),
    ).toBeNull();
  });

  it('❼ **云腿没接上 ⇒ ⇒ 「添加云供应商」仍落供应商页**（钮上的字就是承诺）＋ 另给一枚「指档」', () => {
    const onNavigate = vi.fn();
    render(
      <ConversationErrorBanner
        message="这台大脑还没装语音识别引擎"
        kind="noEngineRegistered"
        asrReadiness={{ cloudExitCompletes: false }}
        onNavigate={onNavigate}
      />,
    );
    // ⚠️ 真机读数（2026-11-25，MIX4，界面级）：能力档页的「语音识别」下拉里
    // **只有**供应商目录里的模型 ⇒ ⇒ 零供应商时那一格**无从指起**（下拉逐字
    // 只有「不指定」）⇒ ⇒ 「先指档，再谈供应商」把顺序说反了 ⇒ ⇒ 「添加云
    // 供应商」必须落**供应商页**（钮上的字就是它的承诺）。
    fireEvent.click(
      screen.getByTestId('conversation-asr-shortcut-cloud-provider'),
    );
    expect(onNavigate).toHaveBeenCalledWith('/providers');
    // ⚠️ **那一格（指档）要给出来** —— 它才是缺的那一步。
    expect(screen.getByTestId('conversation-asr-shortcut-pick-tier')).toBeTruthy();
    // ⚠️ **还要说清「还差哪一格」**（不只是多一枚按钮）。
    expect(
      screen.getByTestId('conversation-asr-tier-hint').textContent,
    ).toContain('voice.asr.tierNotSet');
  });
  it('❽ **判据读不到（null）⇒ ⇒ 回落供应商页**（判不了 ≠ 没有）', () => {
    const onNavigate = vi.fn();
    render(
      <ConversationErrorBanner
        message="这台大脑还没装语音识别引擎"
        kind="noEngineRegistered"
        asrReadiness={null}
        onNavigate={onNavigate}
      />,
    );
    fireEvent.click(
      screen.getByTestId('conversation-asr-shortcut-cloud-provider'),
    );
    expect(onNavigate).toHaveBeenCalledWith('/providers');
    expect(
      screen.queryByTestId('conversation-asr-shortcut-pick-tier'),
    ).toBeNull();
  });
  it('❺ 那句话逐字摆在横幅上（证据不丢）', () => {
    render(
      <ConversationErrorBanner
        message="这台大脑还没装语音识别引擎"
        kind="noEngineRegistered"
      />,
    );
    expect(
      screen.getByTestId('conversation-lifecycle-error').textContent,
    ).toContain('这台大脑还没装语音识别引擎');
  });
});
