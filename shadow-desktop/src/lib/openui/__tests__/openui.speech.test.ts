import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { openUiProgramSpeech } from '../speech';

interface SpeechCase {
  id: string;
  program: string;
  text: string | null;
  locale: string | null;
}

/**
 * 仓根上的那份契约（**跨端同一份期望值**）。
 *
 * ⚠️ 从当前目录**往上找** ⇒ ⇒ 无论 vitest 是从仓根还是从 shadow-desktop
 * 起的 ⇒ ⇒ 都读**同一份**文件（不然两台机器读的不是同一份契约）。
 */
function repoFile(relative: string): string {
  let dir = process.cwd();
  for (let i = 0; i < 8; i += 1) {
    const candidate = resolve(dir, relative);
    if (existsSync(candidate)) return candidate;
    dir = resolve(dir, '..');
  }
  throw new Error('找不到仓内文件：' + relative);
}

const CASES = (
  JSON.parse(readFileSync(repoFile('fixtures/openui/speech-cases.json'), 'utf8')) as {
    cases: SpeechCase[];
  }
).cases;

describe('OpenUI 朗读口径（程序 ⇒ 人话）', () => {
  it('契约用例逐条对得上（跨端同一份期望值）', () => {
    expect(CASES.length).toBeGreaterThan(0);
    for (const c of CASES) {
      const speech = openUiProgramSpeech(c.program);
      if (c.text === null) {
        expect(speech, c.id).toBeNull();
        continue;
      }
      expect(speech, c.id).not.toBeNull();
      expect(speech?.text, c.id).toBe(c.text);
      expect(speech?.locale, c.id).toBe(c.locale);
    }
  });

  it('**绝不念源码** —— 念出来的话里不许出现赋值号／组件名（缺陷本身）', () => {
    for (const c of CASES) {
      const speech = openUiProgramSpeech(c.program);
      if (!speech) continue;
      expect(speech.text, c.id).not.toMatch(/root\s*=/);
      expect(speech.text, c.id).not.toContain('TaskCard(');
      expect(speech.text, c.id).not.toContain('AgentStatusIndicator(');
    }
  });

  it('不是程序 ⇒ ⇒ null（调用方照旧原样念那段文字）', () => {
    expect(openUiProgramSpeech('好的，我来帮你。')).toBeNull();
    expect(openUiProgramSpeech('')).toBeNull();
  });

  it('组件不认识 ⇒ ⇒ null（**绝不回落成念源码**）', () => {
    expect(openUiProgramSpeech('root = NotAComponent("x")')).toBeNull();
  });

  it('纯函数 ⇒ ⇒ 念几次都是同一句', () => {
    const program = 'root = TaskCard("写完发布说明", null, "in_progress", "high")';
    expect(openUiProgramSpeech(program)).toEqual(openUiProgramSpeech(program));
  });
});
