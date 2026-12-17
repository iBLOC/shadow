/**
 * OpenUI Lang 的**程序层** —— 官方提示词 ＋ 官方流式解析器 ＋ 官方消息协议。
 *
 * ## 这一层只做三件事
 *
 * ❶ **提示词**：`library.prompt()`（官方生成器）⇒ ⇒ 组件签名与语法规则
 *    **永远与本仓的目录一致** ⇒ ⇒ 不手抄第二份语法。
 * ❷ **解析**：`createStreamingParser()`（官方流式解析器）⇒ ⇒ 逐块喂文本
 *    ⇒ ⇒ **增量**组件树 ⇒ ⇒ 首帧早（官方要求 `root = X(...)` 写在第一行）。
 * ❸ **认脸**：这段文字是不是一段 OpenUI 程序（`root =` 开头 / 官方消息标记）。
 *
 * ⚠️ **官方优先**：这一层**不自己写解析器**、**不自己写提示词**
 * ⇒ ⇒ 协议漂移只可能发生在官方那一侧。
 */
// ⚠️ **解析器与消息协议取自 `@openuidev/lang-core`**（框架无关的那一半）
// ⇒ ⇒ 与 React 那一半（@openuidev/react-lang）**分工清楚**：
// 解析/协议 ⇒ lang-core；组件/渲染器 ⇒ react-lang。
import { createStreamingParser, parseMessage } from '@openuidev/lang-core';
import type { ParseResult, StreamParser } from '@openuidev/lang-core';

import { openUiLibrary } from './catalog';

/** 官方消息协议的标记前缀（`]]>openui:` 那一族）。 */
const OPENUI_MESSAGE_MARKER = ']]>openui:';

/**
 * 官方提示词**末尾**追加的两条规则（官方 `additionalRules` ⇒ ⇒ 官方生成器
 * 自己把它们排在提示词最后 ⇒ ⇒ 那是模型最后读到的那一段）。
 *
 * ⚠️ **为什么需要它们**（都是实测出来的、不是猜的）：
 *
 * ❶ **根组件**：官方提示词把库的 root（TaskCard）印进四条语法规则
 *    ⇒ ⇒ 模型会照着写 `root = TaskCard(...)` ⇒ ⇒ 那**不是**本库唯一能当根的
 *    组件 ⇒ ⇒ 这一条把「两个组件都能当根」说清楚。
 *
 * ❷ **可选参数是位置参数**：官方语法规则第 6 条说参数是**位置**的、第 7 条说
 *    可选参数只能**从末尾省** ⇒ ⇒ 模型想「有 status、没有 description」时
 *    会卡住（或写成冒号语法 ⇒ ⇒ 官方解析器**默默**按位置读 ⇒ ⇒ 值跑错位
 *    ⇒ ⇒ 界面显示错的字段）⇒ ⇒ 这一条把「中间要空就写 null」说清楚。
 */
export const OPENUI_ROOT_RULES: readonly string[] = [
  'Root component: the root statement must be exactly one of ' +
    '`root = TaskCard(...)` or `root = AgentStatusIndicator(...)`. ' +
    'Use AgentStatusIndicator when the reply reports the live status of an ' +
    'agent or a brain lobe; use TaskCard for a task, a to-do item or any other ' +
    'concrete work item. Never write `Root(...)` — there is no component named ' +
    'Root in this library.',
  'Optional arguments are positional. To leave an optional argument in the ' +
    'middle empty, pass null for it — e.g. `root = TaskCard("Ship the release", ' +
    'null, "in_progress", "high")`. Never use `name: value` syntax.',
  'Language: write every user-visible string (title, description, message) in ' +
    'the language the user is writing in. Keep the enumerated values ' +
    '(status, priority) exactly as the vocabulary lists them — those are ' +
    'protocol values, never translated.',
];

/**
 * 这一段文字**是不是**一段 OpenUI Lang 程序。
 *
 * ⚠️ 判据 = **官方语法规则的第一条**：入口语句必须叫 `root`
 * ⇒ ⇒ 程序的第一行是 `root = X(...)` ⇒ ⇒ 开头有这一行就是程序。
 * ⚠️ 也认官方消息协议（`]]>openui:content`）—— 那是**存下来的一条消息**的形状。
 *
 * ⚠️ **为什么用「开头」而不是「能不能解析出来」**：流式过程中半截文本常常
 * 也能解析出一个 root（官方解析器会补全）⇒ ⇒ 用「能不能解析」判 ⇒ ⇒ 气泡
 * 会在流式中途从「文字」翻成「面」⇒ ⇒ 用户看着像闪了一下 ⇒ ⇒ 那是**界面在
 * 说假话**。⇒ ⇒ 用**稳定的语法特征**判（第一行就是 `root =`）。
 */
export function looksLikeOpenUiProgram(text: string): boolean {
  const trimmed = text.trimStart();
  if (trimmed.startsWith(OPENUI_MESSAGE_MARKER)) return true;
  return /^root\s*=/.test(trimmed);
}

/**
 * 官方系统提示词（**官方生成器**出的，不是手抄的）。
 *
 * ⚠️ `preamble` 是**本应用给模型的那句话**（人设/角色）⇒ ⇒ 官方把它放在
 * 提示词的最前面 ⇒ ⇒ 人设与语法规则都在 ⇒ ⇒ 模型知道「用哪两个组件、
 * 语法怎么写」。
 */
export function openUiSystemPrompt(preamble?: string): string {
  return openUiLibrary.prompt({
    ...(preamble ? { preamble } : {}),
    additionalRules: [...OPENUI_ROOT_RULES],
  });
}

/**
 * 把官方提示词**附在用户那一轮后面** —— AG-UI 请求面**没有** system 字段
 * （大脑的系统提示在**会话创建**时固定）⇒ ⇒ 官方提示只能走「用户轮附加」
 * 这一条路 ⇒ ⇒ 这是**桌面端这一段**的形状，不是大脑的形状。
 */
export function openUiTurnInstruction(preamble?: string): string {
  return [
    '',
    'Answer this turn as an OpenUI Lang program for the desktop client.',
    'The program must follow the OpenUI Lang specification below verbatim.',
    '',
    openUiSystemPrompt(preamble),
  ].join('\n');
}

/**
 * 官方流式解析器（**每段文本一个**）。
 *
 * ⚠️ **不复用**：官方解析器内部带缓冲与去重 ⇒ ⇒ 两个消息共用一个会把上一条
 * 的文本算进来 ⇒ ⇒ 一个消息一个。
 */
export function createOpenUiStreamParser(): StreamParser {
  return createStreamingParser(openUiLibrary.toJSONSchema());
}

/**
 * 一段文本 ⇒ 一次解析（**流式**：逐块喂，只推增量）。
 *
 * ⚠️ `complete` 传 true 表示**这一段到头了** ⇒ ⇒ 官方解析器会把半截语句
 * 收口（否则 `meta.incomplete` 一直是 true）。
 */
export interface OpenUiParseSnapshot {
  /** 组件树（官方 ElementNode）—— null = 还没解析出根。 */
  root: ParseResult['root'];
  /** 官方解析器的元信息（错误 / 未解析引用 / 孤立语句 …）。 */
  meta: ParseResult['meta'];
  /** 这一段文本里官方消息协议的内容（没标记时是全文）。 */
  message: ReturnType<typeof parseMessage>;
}

/** 逐块喂文本 ⇒ 每次拿一份快照（**增量组件树**从这儿出）。 */
export class OpenUiProgramStream {
  private readonly parser: StreamParser;
  private text = '';

  constructor() {
    this.parser = createOpenUiStreamParser();
  }

  /** 喂一段增量文本 ⇒ ⇒ 最新快照。 */
  push(chunk: string, complete = false): OpenUiParseSnapshot {
    this.text += chunk;
    return this.snapshot(this.parser.set(this.text, complete));
  }

  /** 收口（这一段到头了）⇒ ⇒ 最新快照。 */
  finish(): OpenUiParseSnapshot {
    return this.snapshot(this.parser.set(this.text, true));
  }

  /** 累积文本（**原样**：不裁剪、不改写）。 */
  get accumulated(): string {
    return this.text;
  }

  private snapshot(result: ParseResult): OpenUiParseSnapshot {
    return {
      root: result.root,
      meta: result.meta,
      message: parseMessage(this.text, { streaming: true }),
    };
  }
}
