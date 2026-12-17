
import { createStreamingParser, parseMessage } from '@openuidev/lang-core';

import { detectTextLanguage, localeForLanguage } from '../language';
import { openUiLibrary } from './catalog';
import { looksLikeOpenUiProgram } from './program';
import {
  OPENUI_SPEECH_COMPONENTS,
  OPENUI_SPEECH_FALLBACK_LOCALE,
  OPENUI_SPEECH_LABELS,
  OPENUI_SPEECH_LOCALES,
} from './speech.generated';

/**
 * 一段程序 ⇒ 要念的「人话」。
 *
 * ⚠️ `locale` 与话里的词**必须同一档** ⇒ ⇒ 否则是「嘴说中文、词说英文」
 * ⇒ ⇒ 那正是「胡话」（失败长得像成功）。
 */
export interface OpenUiProgramSpeech {
  /** 要念的文本（人话；**不含任何源码**）。 */
  text: string;
  /** 念它用哪个 locale。 */
  locale: string;
}

/** 念出来的一段（要么是自由文本，要么是「前缀 ＋ 词表说法」）。 */
type SpeechPart =
  | { kind: 'text'; value: string }
  | { kind: 'enum'; vocab: string; value: string; label: Record<string, string> };

/**
 * 一段程序 ⇒ 它的根组件（组件名 ＋ 字段）；解析不出来 ⇒ ⇒ null。
 *
 * ⚠️ **官方解析器**（`@openuidev/lang-core`）—— 本仓**不自己写解析器**
 * ⇒ ⇒ 协议漂移只可能发生在官方那一侧。
 */
function parseRoot(program: string): { typeName: string; props: Record<string, unknown> } | null {
  try {
    const parser = createStreamingParser(openUiLibrary.toJSONSchema());
    const result = parser.set(program, true);
    const root = result.root;
    if (!root) return null;
    return { typeName: root.typeName, props: root.props };
  } catch (e) {
    // ⚠️ **不许静默**（静默吞异常那一族）⇒ ⇒ 留痕，但**不打断朗读**：
    // 解析不了 ⇒ ⇒ 这一段没有可念的人话 ⇒ ⇒ 界面按「没有」处理。
    console.warn('[openui:speech] 解析这段程序失败 ⇒ ⇒ 这一轮没有可念的人话：', e);
    return null;
  }
}

/**
 * 内容语种 ⇒ 朗读语种。
 *
 * ⚠️ **嘴和词必须同一档** ⇒ ⇒ 否则「中文嗓子念 pending」＝胡话。
 * ⚠️ 语种是**从字节读出的事实**（`detectTextLanguage`）—— 界面语言只兜底
 * ⇒ ⇒ 两端同一口径（跨仓闸钉着）。
 */
function speechLocaleOf(content: string): string {
  const locale = localeForLanguage(detectTextLanguage(content));
  return OPENUI_SPEECH_LOCALES[locale] ? locale : OPENUI_SPEECH_FALLBACK_LOCALE;
}

/**
 * 一段 OpenUI 程序 ⇒ 要念的「人话」。
 *
 * ⚠️ **不是程序 ⇒ ⇒ null**（调用方照旧原样念那段文字）。
 * ⚠️ **是程序但没有可念的人话 ⇒ ⇒ null**（**绝不回落成念源码**）。
 */
/**
 * 一条回复 ⇒ 要念的话。
 *
 * ⚠️ **不是 OpenUI 程序 ⇒ ⇒ 原样念**（普通对话**一个字都不受影响**）。
 * ⚠️ **是程序但没有可念的人话 ⇒ ⇒ null**（界面据此不给朗读按钮 ⇒ ⇒
 * 「点了没反应」那种假成功也不会发生）。
 * ⚠️ **locale 只在程序那条路上给**（普通回复的语种仍由按钮自己按内容判）。
 */
export function speakableReply(content: string): { text: string; locale?: string } | null {
  if (!looksLikeOpenUiProgram(content)) {
    if (content.trim() === '') return null;
    return { text: content };
  }
  const speech = openUiProgramSpeech(content);
  if (!speech) return null;
  return { text: speech.text, locale: speech.locale };
}

export function openUiProgramSpeech(program: string): OpenUiProgramSpeech | null {
  if (!looksLikeOpenUiProgram(program)) return null;

  // ⚠️ **官方消息协议**（存下来的一条消息：`]]>openui:content`）⇒ ⇒ 先取正文。
  const source = parseMessage(program, { streaming: false }).content;

  const root = parseRoot(source);
  if (!root) return null;

  // ⚠️ 目录里没有这个组件 ⇒ ⇒ 不念（**绝不把源码念出来**）。
  const spec = OPENUI_SPEECH_COMPONENTS[root.typeName];
  if (!spec) return null;

  const parts: SpeechPart[] = [];
  for (const slot of spec.slots) {
    const raw = root.props[slot.prop];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value) continue;
    if (slot.kind === 'text') {
      parts.push({ kind: 'text', value });
      continue;
    }
    // ⚠️ **词表里没有这一档 ⇒ ⇒ 不念这一格**（绝不把源码里的原值念出来）。
    if (!OPENUI_SPEECH_LABELS[slot.vocab]?.[value]) continue;
    parts.push({ kind: 'enum', vocab: slot.vocab, value, label: slot.label });
  }

  // ⚠️ **一句人话都没有 ⇒ ⇒ 不出声**（光秃秃的「状态：待办」没有上下文，
  // 对用户没有意义 ⇒ ⇒ 而且它会让界面看着「有朗读」却什么也没说）。
  const content: string[] = [];
  for (const part of parts) if (part.kind === 'text') content.push(part.value);
  if (content.join(' ').trim() === '') return null;

  const locale = speechLocaleOf(content.join(' '));
  const rules = OPENUI_SPEECH_LOCALES[locale];
  const sentences: string[] = [];
  for (const part of parts) {
    if (part.kind === 'text') {
      sentences.push(part.value);
      continue;
    }
    const prefix = part.label[locale] ?? part.label[OPENUI_SPEECH_FALLBACK_LOCALE] ?? '';
    const word =
      OPENUI_SPEECH_LABELS[part.vocab]?.[part.value]?.[locale] ??
      OPENUI_SPEECH_LABELS[part.vocab]?.[part.value]?.[OPENUI_SPEECH_FALLBACK_LOCALE] ??
      '';
    const sentence = prefix + word;
    if (sentence.trim() !== '') sentences.push(sentence);
  }
  if (sentences.length === 0) return null;

  return { text: sentences.join(rules.join) + rules.end, locale };
}
