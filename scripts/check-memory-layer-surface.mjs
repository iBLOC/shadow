#!/usr/bin/env node
/**
 * 「**记忆层真的被用上**」这一格的接缝闸（2026-11-23 真机取证那一刀）。
 *
 * ## 这一格为什么值得单独一道闸
 *
 * ⚠️ 2026-11-21 的「常驻挂」那一刀把**检索**做对了（每轮按本轮这句话查一次
 * 海马体，查到就挂进提示词）⇒ ⇒ 判据也钉了「检索在」「块在」⇒ ⇒ 全绿。
 *
 * ⚠️ 但 2026-11-23 真机那一格把**「挂上」与「被用上」**分开了：
 * 同一台设备、同一句「我叫什么？」——
 *
 * * persona **不提**记忆 ⇒ ⇒ 大脑答「**我这边没有查到你的名字记录**…可能是
 *   记忆查询出现了问题」；
 * * persona **只加一句**「回答涉及用户个人信息的问题时以 `[相关记忆]` 为准，
 *   不要因为『不确定』就去问用户」⇒ ⇒ 大脑答「**Test Zero**」。
 *
 * ⇒ ⇒ **检索是通的、块是挂上的，模型却不用它** ⇒ ⇒ 因为客户端的 persona
 * 把「不确定 → 询问用户」写成了硬规则 ⇒ ⇒ 那一段的权重压过了提示词末尾那块
 * 光秃秃的事实 ⇒ ⇒ **「失败长得像成功」**：界面正常、回答正常、只是**没有记忆**。
 *
 * ⇒ ⇒ 所以承重的那一格在**大脑**（端脑的记忆层自带用法说明）⇒ ⇒ 两端受益；
 * 两端 persona 各自也提一句（**双保险**，且语义上本来也该有）。
 *
 * ## 五段
 *
 * ❶ **端脑面** —— 记忆块**自带用法**（`compose_system_prompt` 用上
 *    `MEMORY_BLOCK_HINT`，且那段文字里说清「以这一段为准」）。
 * ❷ **端脑判据面** —— 那两条单测在（自带用法 ＋ 空记忆逐字不变）。
 * ❸ **移动端 persona** —— 提 `[相关记忆]` 且说「以…为准」。
 * ❹ **桌面端 persona** —— 同上（`SHADOW_NEURON_SYSTEM`）。
 * ❺ **两端口径不许自相矛盾** —— persona 里那条「不确定 → 询问用户」必须
 *    带「先看 `[相关记忆]`」⇒ ⇒ 否则同一段提示词里两句话互相打 ⇒ ⇒
 *    判据钉的是**口径**，不是某一句词。
 *
 * ## 用法
 *
 *   node scripts/check-memory-layer-surface.mjs              # 判
 *   node scripts/check-memory-layer-surface.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（兄弟仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);
const MOBILE_ROOT = join(REPO_ROOT, 'shadow-mobile');
const DESKTOP_ROOT = join(REPO_ROOT, 'shadow-desktop');

export const RULE_COUNT = 5;

function readIn(root, rel) {
  // ⚠️ 读不到 ⇒ 返回 **null**（不是空串）⇒ ⇒ 上层才能把「判不了」与
  //   「文件真的是空的」分开（纪律 D5：闸必须能用退出码 2 表达「判不了」）。
  if (!root) return null;
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 负控只判**代码**。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

export function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

export function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/**
 * 只取**字符串字面量里面**的那一段（persona 是提示词 ⇒ 它的内容在字面量里）
 * ⇒ ⇒ 注释里写一句「[相关记忆]」骗不过这一关。
 */
export function literalBody(src, fromMarker, toMarker) {
  const start = src.indexOf(fromMarker);
  if (start < 0) return '';
  const rest = src.slice(start + fromMarker.length);
  const end = toMarker ? rest.indexOf(toMarker) : rest.length;
  return end < 0 ? rest : rest.slice(0, end);
}

function collect() {
  const tel = sibling(REPO_ROOT, 'telencephalon');
  return {
    telLobes: readIn(tel, 'src/lobes/mod.rs'),
    mobPrompt: readIn(MOBILE_ROOT, 'lib/agents/main_agent/main_agent_prompt.dart'),
    deskClient: readIn(DESKTOP_ROOT, 'src/lib/telencephalonClient.ts'),
  };
}

export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const telLobes = stripComments(sources.telLobes || '');
  const mobPrompt = stripComments(sources.mobPrompt || '');
  const deskClient = stripComments(sources.deskClient || '');

  // ── M1 端脑面：记忆块自带用法 ────────────────────────────────────────
  {
    const missing = requireAll(telLobes, [
      'MEMORY_BLOCK_HINT',
      '[相关记忆]',
    ]);
    if (missing.length) {
      add('M1', 'telencephalon/src/lobes/mod.rs', '记忆层不带用法说明：缺 ' + missing.join(' / '));
    }
    // ⚠️ 判**用法说明的内容**（不是判名字在场）—— 光有常量名没有实质内容，
    // 那一格照样是空的（承 2026-11-23「判存在性 ≠ 判那一位」）。
    const hintAt = telLobes.indexOf('const MEMORY_BLOCK_HINT');
    const hintBody = hintAt < 0 ? '' : telLobes.slice(hintAt, telLobes.indexOf(';', hintAt));
    if (hintBody && !hintBody.includes('以这一段为准')) {
      add('M1', 'telencephalon/src/lobes/mod.rs', '用法说明里没有「以这一段为准」⇒ ⇒ 模型仍可能不用它');
    }
  }

  // ── M2 端脑判据面：那两条单测在 ──────────────────────────────────────
  {
    const missing = requireAll(telLobes, [
      'fn the_memory_layer_tells_the_model_how_to_use_it',
      'fn no_recalled_memory_keeps_the_prompt_exactly_as_before',
    ]);
    if (missing.length) {
      add('M2', 'telencephalon/src/lobes/mod.rs', '判据被删了：缺 ' + missing.join(' / '));
    }
  }

  // ── M3 移动端 persona：提记忆且说「以…为准」 ──────────────────────────
  {
    const persona = literalBody(mobPrompt, "defaultSystemPrompt = '''", "'''");
    if (!persona) {
      add('M3', 'shadow-mobile/…/main_agent_prompt.dart', '没找到 defaultSystemPrompt 字面量');
    } else {
      if (hits(persona, '[相关记忆]') === 0) {
        add('M3', 'shadow-mobile/…/main_agent_prompt.dart', 'persona 里一个字都没提记忆');
      }
      if (!persona.includes('以') || !persona.includes('为准')) {
        add('M3', 'shadow-mobile/…/main_agent_prompt.dart', 'persona 提了记忆却没说「以它为准」⇒ ⇒ 模型仍会反问用户');
      }
    }
  }

  // ── M4 桌面端 persona：同 M3 ──────────────────────────────────────────
  {
    const persona = literalBody(deskClient, 'const SHADOW_NEURON_SYSTEM =', ';');
    if (!persona) {
      add('M4', 'shadow-desktop/src/lib/telencephalonClient.ts', '没找到 SHADOW_NEURON_SYSTEM');
    } else {
      if (hits(persona, '[相关记忆]') === 0) {
        add('M4', 'shadow-desktop/src/lib/telencephalonClient.ts', 'persona 里一个字都没提记忆');
      }
      if (!persona.includes('answer from that block')) {
        add('M4', 'shadow-desktop/src/lib/telencephalonClient.ts', 'persona 提了记忆却没说「以它为准」');
      }
    }
  }

  // ── M5 两端口径不许自相矛盾 ──────────────────────────────────────────
  {
    const persona = literalBody(mobPrompt, "defaultSystemPrompt = '''", "'''");
    if (persona) {
      // ⚠️ 找的是**「询问用户」那一行**（错误处理那一格），不是任意一个
      // 「不确定」—— 记忆那一节里也有一句「不要因为『不确定』就反问用户」
      // ⇒ ⇒ 找错了行就会把**正确**的提示词判成红的（判据自己也会骗人）。
      const askAt = persona.indexOf('询问用户');
      if (askAt < 0) {
        add('M5', 'shadow-mobile/…/main_agent_prompt.dart', 'persona 里没有「询问用户」这一格（口径变了 ⇒ 请重新裁决）');
      } else {
        const nlAt = persona.indexOf(NL, askAt);
        const line = persona.slice(askAt, nlAt < 0 ? persona.length : nlAt);
        if (!line.includes('[相关记忆]')) {
          add('M5', 'shadow-mobile/…/main_agent_prompt.dart', '「不确定 → 询问用户」没带「先看 [相关记忆]」⇒ ⇒ 与记忆那一节自相矛盾');
        }
      }
    }
  }

  return findings;
}

/** 合成夹具（自检用）—— 每一段都要能被变异打掉。 */
export function fixture(over = {}) {
  const base = {
    telLobes: [
      'const MEMORY_BLOCK_HINT: &str = "（系统从长期记忆里检索到的用户事实，回答涉及用户个人信息的问题时**以这一段为准**。）";',
      'fn compose_system_prompt(prompt: &TurnPrompt) -> String {',
      '    parts.push(format!("[相关记忆]\\n{MEMORY_BLOCK_HINT}\\n{}", prompt.memory.join("\\n")));',
      '}',
      '#[test] fn the_memory_layer_tells_the_model_how_to_use_it() { }',
      '#[test] fn no_recalled_memory_keeps_the_prompt_exactly_as_before() { }',
    ].join(NL),
    mobPrompt: [
      "class MainAgentPrompt {",
      "  static const String defaultSystemPrompt = '''",
      '你是用户的AI影子。',
      '### 4. 长期记忆',
      '系统会给你一段 `[相关记忆]`，回答涉及用户个人信息的问题时**以它为准**。',
      '- 不确定 → 询问用户（**但先看 `[相关记忆]`** —— 那里有的就别问）',
      "''';",
      '}',
    ].join(NL),
    deskClient: [
      'const SHADOW_NEURON_SYSTEM =',
      "  'The system may append a [相关记忆] block: facts about this user retrieved from long-term memory. ' +",
      '  "When a question is about the user\'s own information, answer from that block. ";',
    ].join(NL),
  };
  return { ...base, ...over };
}

/** 自检：每条判据一种坏法 ⇒ ⇒ 各自**恰好**命中自己那条。 */
function selfTest() {
  // ⚠️ 变异必须**只**打掉一条 ⇒ ⇒ 用**局部改写**而不是整段替换
  // （整段替换会把别的判据一起带走 ⇒ ⇒ 「恰好命中自己那条」就测不出来了）。
  const cases = [
    ['M1', (b) => ({ ...b, telLobes: b.telLobes.replace('以这一段为准', '以事实为准') })],
    ['M2', (b) => ({ ...b, telLobes: b.telLobes.replace('fn the_memory_layer_tells_the_model_how_to_use_it', 'fn some_other_test') })],
    ['M3', (b) => ({ ...b, mobPrompt: b.mobPrompt.replace('系统会给你一段 `[相关记忆]`，回答涉及用户个人信息的问题时**以它为准**。', '系统会给你一些事实。') })],
    ['M4', (b) => ({ ...b, deskClient: b.deskClient.replace('[相关记忆]', '（无）') })],
    ['M5', (b) => ({ ...b, mobPrompt: b.mobPrompt.replace('（**但先看 `[相关记忆]`** —— 那里有的就别问）', '') })],
  ];
  let failed = 0;
  for (const [rule, mutate] of cases) {
    const findings = evaluate(mutate(fixture()));
    const hit = findings.filter((f) => f.rule === rule);
    const others = findings.filter((f) => f.rule !== rule);
    if (hit.length === 0) {
      console.log('  ❌ ' + rule + ' 变异**没被逮到**（这条判据钝了）');
      failed++;
    } else if (others.length > 0) {
      console.log('  ⚠️ ' + rule + ' 变异牵连了别的判据：' + others.map((f) => f.rule).join(','));
      failed++;
    } else {
      console.log('  ✅ ' + rule + ' 恰好命中自己那条');
    }
  }
  const base = evaluate(fixture());
  if (base.length > 0) {
    console.log('  ❌ 夹具基线不是全绿：' + base.map((f) => f.rule + ' ' + f.file).join(' | '));
    failed++;
  } else {
    console.log('  ✅ 夹具基线全绿');
  }
  if (failed > 0) {
    console.log('❌ 自检失败：' + failed + ' 处');
    return 1;
  }
  console.log('✅ 判据自检通过：' + cases.length + '/' + cases.length);
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const sources = collect();
  // ⚠️ 纪律 D5（no-cannot-judge-exit）：源读不到 ⇒ ⇒ 那一格**从没被查过**
  //   ⇒ ⇒ 必须说「判不了」（退出码 2），不许打成绿。
  const missing = Object.keys(sources).filter((k) => sources[k] === null);
  if (missing.length > 0) {
    console.log(
      '⚠ **判不了**（退出码 2）：读不到 ' + missing.join(' / ') +
      ' ⇒ ⇒ 那几格从没被查过 ⇒ ⇒ 不许当成绿。',
    );
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    for (const f of findings) {
      console.log('❌ [' + f.rule + '] ' + f.file + ' —— ' + f.detail);
    }
    console.log('❌ 记忆层接缝闸红：' + findings.length + ' 条');
    process.exit(1);
  }
  console.log('✅ 记忆层接缝闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

if (process.argv[1] && process.argv[1].endsWith('check-memory-layer-surface.mjs')) {
  main();
}
