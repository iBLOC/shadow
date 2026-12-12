import { describe, expect, it, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import {
  ENCEPHALON_SERVER_DEFAULT_URL,
  encephalonServerPort,
  encephalonServerUrl,
  requireEncephalonUrl,
} from '../support/encephalon-endpoint';

/**
 * 端脑地址的**单一真源**尺子（2026-12-10 · 「大脑那张面改随机端口」那一刀）。
 *
 * ## 它守的是什么（不是「风格」，是**失败长得像成功**）
 *
 * 桌面测试族里曾经有**六份**各自抄写的 60080 ⇒ ⇒ 其中一份
 * （`tests/support/brain-api.ts`）指的是**桌面那张随机端口的脑面**
 * ⇒ ⇒ 而那个默认口上坐着**别人的**脑面 ⇒ ⇒ 蒙端口 ＝ 与**陌生的大脑**对话
 * ⇒ ⇒ 界面看不出异常 ⇒ ⇒ 那一格会**假装测过**。
 *
 * ## ⚠️ 为什么钉的是「**形状**」而不是「某个字符串只许出现一次」
 *
 * 单元测试里**大量**拿 `'http://127.0.0.1:60080'` 当**任意地址值**用
 * （mock、URL 规范化用例、store 夹具）⇒ ⇒ 那些**不是**第二个真源
 * ⇒ ⇒ 一刀「全树只许出现一次」会**误伤** ⇒ ⇒ 而误伤的尺子会被关掉
 * ⇒ ⇒ 于是尺子钉的是**解析形状**：「读那个环境变量 ＋ 回落一个写死的地址」
 * ——那个形状**只许**在真源里出现。
 */

/** 单一真源文件（相对 shadow-desktop/）。 */
const SOURCE_REL = 'tests/support/encephalon-endpoint.ts';
/** 本尺子自己（它天然含那两个字面量 ⇒ ⇒ 扫描时必须排除自己）。 */
const SELF_REL = 'tests/lib/encephalonEndpointSource.test.ts';

/** 那个默认地址的**具体值**（由尺子钉住；真源里那一份必须与它逐字一致）。 */
const DEFAULT_URL = 'http://127.0.0.1:60080';
/** localhost 那一份（IPv6 坑：先解析成 ::1 ⇒ ⇒ 打到没人听的地址）。 */
const LOCALHOST_URL = 'http://localhost:60080';
/** 端脑地址的环境变量名。 */
const ENV_NAME = 'SHADOW_ENCEPHALON_URL';

/**
 * 「读环境变量 ＋ 回落一个**写死的地址**」——**这个形状只许在真源里**。
 *
 * ⚠️ 回落**空串**（`?? ''`）是**另一族**的合法形状（tauri-e2e 那一族
 * 「没配就是没配」）⇒ ⇒ 所以判据只抓**回落一个地址**的那种。
 */
const INLINE_FALLBACK_RE = new RegExp(ENV_NAME + "\\s*(?:\\?\\?|\\|\\|)\\s*['\"]http");

/** 那六个文件**不许自己解析地址** ⇒ ⇒ 必须引那个模块。 */
const CONSUMERS = [
  'tests/e2e-ui/config.ts',
  'tests/e2e-ui/global-setup.ts',
  'tests/e2e-ui/e2e-strict.ts',
  'tests/e2e-ui/e2e-task-scheduling.spec.ts',
  'tests/api-contract/server-check.ts',
  'tests/support/brain-api.ts',
];

const ORIGINAL_ENV = process.env[ENV_NAME];

afterEach(() => {
  if (ORIGINAL_ENV === undefined) {
    delete process.env[ENV_NAME];
  } else {
    process.env[ENV_NAME] = ORIGINAL_ENV;
  }
});

/** 递归列出 tests/ 下的 .ts 源文件（相对 shadow-desktop/）。 */
function listTestSources(dir = resolve(process.cwd(), 'tests')): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) {
      if (name !== 'node_modules') out.push(...listTestSources(abs));
    } else if (name.endsWith('.ts')) {
      out.push(abs);
    }
  }
  return out;
}

function read(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), 'utf8');
}

/** 除本尺子自己以外的全部 .ts 源（相对 shadow-desktop/）。 */
function otherSources(): string[] {
  return listTestSources()
    .map((abs) => relative(process.cwd(), abs).replace(/\\/g, '/'))
    .filter((rel) => rel !== SELF_REL);
}

function countOccurrences(haystack: string, needle: string): number {
  let n = 0;
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    n += 1;
    i = haystack.indexOf(needle, i + needle.length);
  }
  return n;
}

describe('端脑地址的单一真源（桌面测试族）', () => {
  it('R1：读那个环境变量**不许内联回落一个写死的地址**（只许真源解析）', () => {
    const holders: string[] = [];
    for (const rel of otherSources()) {
      if (INLINE_FALLBACK_RE.test(read(rel))) holders.push(rel);
    }
    expect(holders, '内联写死地址当回落：' + holders.join(', ')).toEqual([]);
    // 真源里那个回落**必须**是空串（⇒ ⇒ 写死的地址只许在常量那一份）。
    expect(INLINE_FALLBACK_RE.test(read(SOURCE_REL))).toBe(false);
  });

  it('R2：localhost 那一份**不许存在**（IPv6 坑）', () => {
    const holders: string[] = [];
    for (const rel of otherSources()) {
      if (read(rel).includes(LOCALHOST_URL)) holders.push(rel);
    }
    expect(holders, 'localhost 那一份还在：' + holders.join(', ')).toEqual([]);
  });

  it('R3：brain-api **不许**有写死的默认（那是「别人的脑面」）', () => {
    const src = read('tests/support/brain-api.ts');
    expect(src).not.toContain("'" + DEFAULT_URL + "'");
    expect(src).not.toContain(LOCALHOST_URL);
    expect(src).toContain('requireEncephalonUrl');
  });

  it('R4：那六个文件**必须引那个模块**（不许自己解析地址）', () => {
    const problems: string[] = [];
    for (const rel of CONSUMERS) {
      const src = read(rel);
      // ⚠️ 只看**模块名**（同目录的那个是 './encephalon-endpoint'）⇒ ⇒ 不看路径形状。
      if (!src.includes('encephalon-endpoint')) {
        problems.push(rel + ' ⇒ 没有引那个单一真源');
      }
      if (src.includes('process.env.' + ENV_NAME)) {
        problems.push(rel + ' ⇒ 自己读那个环境变量了 ⇒ ⇒ 各读各的');
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('R5：.mjs 抓取器那份副本与真源**逐字一致**（.mjs 读不了 .ts ⇒ ⇒ 尺子代劳）', () => {
    const src = read('tests/api-contract/scrape-endpoints.mjs');
    expect(src).toContain("'" + DEFAULT_URL + "'");
    expect(ENCEPHALON_SERVER_DEFAULT_URL).toBe(DEFAULT_URL);
    expect(countOccurrences(read(SOURCE_REL), "'" + DEFAULT_URL + "'")).toBe(1);
  });

  it('行为：环境变量优先 ⇒ ⇒ 地址换了，端口跟着地址走', () => {
    process.env[ENV_NAME] = 'http://127.0.0.1:60194';
    expect(encephalonServerUrl()).toBe('http://127.0.0.1:60194');
    // ⚠️ 端口**从地址解析** ⇒ ⇒ 不许落回默认的 60080（地址与端口不许对不上）。
    expect(encephalonServerPort()).toBe('60194');
  });

  it('行为：没配就落默认（独立 server 那一族）', () => {
    delete process.env[ENV_NAME];
    expect(encephalonServerUrl()).toBe(DEFAULT_URL);
    expect(encephalonServerPort()).toBe('60080');
  });

  it('行为：桌面那张面**必须显式给地址**（没配 ⇒ ⇒ 报错，不许蒙端口）', () => {
    delete process.env[ENV_NAME];
    expect(() => requireEncephalonUrl()).toThrow(/蒙端口/);
    process.env[ENV_NAME] = 'http://127.0.0.1:60194/';
    expect(requireEncephalonUrl()).toBe('http://127.0.0.1:60194');
  });
});
