// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';

import { openUiLibrary, OPENUI_COMPONENT_NAMES } from '../catalog';
import {
  OPENUI_AGENT_STATUS_VALUES,
  OPENUI_TASK_PRIORITY_VALUES,
  OPENUI_TASK_STATUS_VALUES,
} from '../vocab';
import {
  OPENUI_ROOT_RULES,
  OpenUiProgramStream,
  looksLikeOpenUiProgram,
  openUiSystemPrompt,
  openUiTurnInstruction,
} from '../program';
import {
  AGENT_STATUS_VALUES,
  TASK_PRIORITY_VALUES,
  TASK_STATUS_VALUES,
} from '../../a2uiProtocol';

/**
 * OpenUI Lang 目录（桌面端）—— 判据钉的是**机制**，不是「跑过就算」。
 *
 * ⚠️ **两条协议、同一套词表**：OpenUI 的 TaskCard 与 A2UI 的 TaskCard 是
 * **同一个业务组件的两条协议** ⇒ ⇒ 词表必须逐字一致 ⇒ ⇒ 漂了就红。
 */

describe('openui 目录', () => {
  it('只有两个组件（与 A2UI 目录同形）', () => {
    expect(Object.keys(openUiLibrary.components).sort()).toEqual(
      [...OPENUI_COMPONENT_NAMES].sort(),
    );
  });

  it('词表与 A2UI 那一份逐字一致（两个协议说同一套话）', () => {
    expect([...OPENUI_TASK_STATUS_VALUES]).toEqual([...TASK_STATUS_VALUES]);
    expect([...OPENUI_TASK_PRIORITY_VALUES]).toEqual([...TASK_PRIORITY_VALUES]);
    expect([...OPENUI_AGENT_STATUS_VALUES]).toEqual([...AGENT_STATUS_VALUES]);
  });

  it('root 必须是**真实存在**的组件（提示词里会印四次）', () => {
    expect(openUiLibrary.root).toBe('TaskCard');
    expect(Object.keys(openUiLibrary.components)).toContain(openUiLibrary.root!);
  });
});

describe('官方提示词', () => {
  it('含两个组件的签名（官方生成器出的，不是手抄的）', () => {
    const prompt = openUiSystemPrompt('You are the shadow assistant.');
    expect(prompt).toContain('TaskCard(title: string');
    expect(prompt).toContain('AgentStatusIndicator(agentName: string');
    expect(prompt).toContain('You are the shadow assistant.');
  });

  it('末尾三条规则说清「两个组件都能当根」「位置参数」与「用户语言」', () => {
    const prompt = openUiSystemPrompt();
    for (const rule of OPENUI_ROOT_RULES) {
      expect(prompt).toContain(rule);
    }
    expect(prompt).toContain('`root = AgentStatusIndicator(...)`');
    // ⚠️ **语言规则不许消失** —— 「OpenUI 回英文」那道防线：
    //   可见文案随用户语言 ＋ 协议值（status/priority）照词表原样、绝不翻译。
    expect(OPENUI_ROOT_RULES).toContain(
      'Language: write every user-visible string (title, description, message) in ' +
        'the language the user is writing in. Keep the enumerated values ' +
        '(status, priority) exactly as the vocabulary lists them — those are ' +
        'protocol values, never translated.',
    );
    expect(prompt.indexOf('Language: write every user-visible string')).toBeGreaterThan(
      prompt.indexOf('Optional arguments are positional'),
    );
  });

  it('用户轮附加的那一段 = 官方提示词（逐字）', () => {
    const instruction = openUiTurnInstruction('p');
    expect(instruction).toContain(openUiSystemPrompt('p'));
  });
});

describe('官方流式解析器', () => {
  it('TaskCard 程序 ⇒ ⇒ 出根、零错', () => {
    const s = new OpenUiProgramStream();
    s.push('root = TaskCard("Buy milk", null, "in_progress", "high")', true);
    const result = s.finish();
    expect(result.root?.typeName).toBe('TaskCard');
    expect(result.meta.errors).toEqual([]);
    expect(result.root && result.root.props['status']).toBe('in_progress');
  });

  it('AgentStatusIndicator 程序 ⇒ ⇒ 出根、零错', () => {
    const s = new OpenUiProgramStream();
    s.push('root = AgentStatusIndicator("prefrontal", "thinking", "working")', true);
    const result = s.finish();
    expect(result.root?.typeName).toBe('AgentStatusIndicator');
    expect(result.meta.errors).toEqual([]);
  });

  it('冒号语法 ⇒ ⇒ 官方解析器**报错**（尺子有牙：不是所有文本都能过）', () => {
    const s = new OpenUiProgramStream();
    s.push('root = TaskCard("Buy milk", status: "in_progress")', true);
    const result = s.finish();
    expect(result.meta.errors.length).toBeGreaterThan(0);
  });

  it('**半截文本也能出根** ⇒ ⇒ 首帧早（官方流式语义）', () => {
    const s = new OpenUiProgramStream();
    const snap = s.push('root = TaskCard("Buy mi');
    expect(snap.root?.typeName).toBe('TaskCard');
  });

  it('逐块喂 ⇒ ⇒ 组件树是**增量**的（第二块让 status 落位）', () => {
    const s = new OpenUiProgramStream();
    s.push('root = TaskCard("Buy milk"');
    const before = s.push(', null, "in_progress")', true);
    expect(before.root?.props['status']).toBe('in_progress');
  });
});

describe('认脸（这段文字是不是 OpenUI 程序）', () => {
  it('第一行是 root = ⇒ ⇒ 是', () => {
    expect(looksLikeOpenUiProgram('root = TaskCard("x")')).toBe(true);
    expect(looksLikeOpenUiProgram('\n  root = TaskCard("x")')).toBe(true);
  });

  it('散文 ⇒ ⇒ 不是（普通对话不受影响）', () => {
    expect(looksLikeOpenUiProgram('好的，我来帮你。')).toBe(false);
    expect(looksLikeOpenUiProgram('')).toBe(false);
  });

  it('官方消息协议的标记 ⇒ ⇒ 是', () => {
    expect(looksLikeOpenUiProgram(']]>openui:content\nroot = TaskCard("x")')).toBe(true);
  });
});
