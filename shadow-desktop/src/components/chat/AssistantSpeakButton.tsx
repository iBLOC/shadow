import { MessageSpeakButton } from './MessageSpeakButton';
import { speakableReply } from '../../lib/openui/speech';

/**
 * 助手消息的朗读按钮 —— **要念什么由这一格说了算**。
 *
 * ⚠️ **OpenUI 程序 ⇒ ⇒ 念「人话」，不念源码**（缺陷真身，2026-12-17）：
 * 这一格以前把 `msg.content`（那段程序源码）原样喂给 TTS ⇒ ⇒ 念出来是
 * 「root 等于 TaskCard …」那种胡话 ⇒ ⇒ 现在改成「从程序里派生人话」。
 *
 * ⚠️ **程序但没有可念的人话 ⇒ ⇒ 不给按钮** ⇒ ⇒ 「点了没反应」那种
 * 假成功也不会发生（界面上就没有那个按钮）。
 */
export function AssistantSpeakButton({ content }: { content: string }) {
  const target = speakableReply(content);
  if (!target) return null;
  return <MessageSpeakButton text={target.text} lang={target.locale} />;
}
