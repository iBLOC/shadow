import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * B5 判据（2026-11-27）—— **设计数值只有一个来源**。
 *
 * ## 这一族钉的是什么
 *
 * 仓里有两条既有契约：
 * · `design-tokens.json` 是**设计数值的唯一真相源**（`scripts/gen_tokens.mjs` 投影到两端）；
 * · 视觉语言硬规则①：「**基底无彩** —— 任何硬编码颜色都必须来自 token」。
 *
 * 但闸从来没判过这件事 ⇒ ⇒ 「样式混乱」里最机械的那一半（同一个灰在十个文件里
 * 写成十个不同的 class）**永远不会变红**。
 *
 * ## 两格，口径不同
 *
 * ❶ **中性色阶（gray/slate/zinc/neutral/stone）必须 0 处** —— 它们**都有**
 *    语义令牌替代（`muted-foreground` / `border` / `bg-muted` / `bg-accent`…）
 *    ⇒ ⇒ 用原始色阶**没有任何正当理由** ⇒ ⇒ 硬零。
 * ❷ **状态色（green/red/yellow/blue…）允许** —— 它们承载「运行中 / 失败 / 警告」，
 *    是**语义**不是装饰；我们暂时没有把它们全收进 token ⇒ ⇒ **不硬零**
 *    （钉死它会把真话钉成假话：状态色本来就该出现）。
 * ❸ **硬编码 hex 走棘轮** —— 现状 123 处（多数是品牌几何与状态色的常量表）。
 *    棘轮的意义：**只许降不许升**（新代码加一个 hex ⇒ ⇒ 红）。这是「逐步收债」
 *    唯一不会倒退的写法 —— 一次要求归零会逼人写假的 `#000000 → 变量`。
 */

const SRC = join(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (name === '__tests__' || name === 'node_modules') continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

/** 中性色阶 class（bg-gray-500 / text-slate-400 / border-zinc-700 …）。 */
const NEUTRAL_SCALE = /\b(?:bg|text|border|ring|from|via|to|fill|stroke|divide)-(?:gray|slate|zinc|neutral|stone)-\d{2,3}\b/g;

/** 硬编码 hex（6 位）。 */
const HEX = /#[0-9a-fA-F]{6}\b/g;

function scan(): { neutral: string[]; hex: string[]; files: number } {
  const files = walk(SRC);
  const neutral: string[] = [];
  const hex: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.match(NEUTRAL_SCALE) ?? []) neutral.push(`${f.replace(SRC, 'src')}: ${m}`);
    for (const m of text.match(HEX) ?? []) hex.push(`${f.replace(SRC, 'src')}: ${m}`);
  }
  return { neutral, hex, files: files.length };
}

/**
 * 硬编码 hex 的**上限**（棘轮基线，2026-11-27 实测 **177**）。
 *
 * ⚠️ **这个数是「ts ＋ tsx」的口径**。另一个口径（只扫 tsx）量出来是 123
 * ⇒ ⇒ 两个尺子给出两个数 —— 记在这里，免得下一个人以为是同一件事。
 *
 * ⚠️ 只许往下调：收完一批债就把这个数改小。**不许为了让闸绿而调大**。
 */
const HEX_BUDGET = 177;

describe('设计数值单一来源（B5）', () => {
  const r = scan();

  it('❶ 中性色阶 class 零处（灰一律走 muted/border/accent 语义令牌）', () => {
    expect(r.neutral).toEqual([]);
  });

  it('❷ 状态色**不受**这条约束（真话：运行中/失败本来就该有颜色）', () => {
    // ⚠️ 这一格是**负控**：证明 ❶ 的扫描口径没有把状态色一起扫进来
    // （否则 ❶ 会逼人把状态色也改掉 —— 那是另一种假话）。
    const text = 'bg-green-500 text-red-600 border-yellow-500/30';
    expect(text.match(NEUTRAL_SCALE) ?? []).toEqual([]);
  });

  it('❷b 正控：正则**抓得到**中性色阶（否则 ❶ 的「0 处」是扫描器空转）', () => {
    // 「扫不到东西」与「没有问题」长得一模一样 ⇒ ⇒ 这一格把两者分开。
    const text = 'bg-gray-500/20 text-slate-400 border-zinc-700';
    const hits = text.match(NEUTRAL_SCALE) ?? [];
    expect(hits).toEqual(['bg-gray-500', 'text-slate-400', 'border-zinc-700']);
  });

  it(`❸ 硬编码 hex 不超过棘轮基线 ${HEX_BUDGET} 处（只许降不许升）`, () => {
    expect(r.hex.length, `超了 ${r.hex.length - HEX_BUDGET} 处：\n${r.hex.slice(0, 8).join('\n')}`).toBeLessThanOrEqual(
      HEX_BUDGET,
    );
  });

  it('❹ 扫描器不是空转（真扫到了源码文件）', () => {
    // 「扫不到东西」与「没有问题」长得一模一样 ⇒ ⇒ 这一格把两者分开。
    expect(r.files).toBeGreaterThan(100);
  });
});
