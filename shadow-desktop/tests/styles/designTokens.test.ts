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
  // ⚠️ **路径统一成正斜杠** —— 本机是 Windows（walk 给的是 `src\components\…`），
  // 而登记表与 CI（Linux）都是正斜杠 ⇒ ⇒ 不归一就会出现「同一文件两个 key」
  // （第一条逐文件判据就是这么红的：登记表里的 src/lib/cloudProviders.ts
  //  与扫描出的 src\lib\cloudProviders.ts 对不上）。
  const rel = (f: string) => f.slice(SRC.length + 1).split('\\').join('/');
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.match(NEUTRAL_SCALE) ?? []) neutral.push(`src/${rel(f)}: ${m}`);
    for (const m of text.match(HEX) ?? []) hex.push(`src/${rel(f)}: ${m}`);
  }
  return { neutral, hex, files: files.length };
}

/**
 * 硬编码 hex 的**登记表**（棘轮，2026-11-27 实测口径 ts＋tsx）。
 *
 * ## 为什么不是「总数 177」那种粗棘轮
 *
 * 实测分布把 177 处拆开来看，**130 处（73%）是第三方品牌色**：
 * `#ff6900`（阿里）／`#10a37f`（OpenAI）／`#d4a574`（Anthropic）／
 * `#6e5494`（Moonshot）／`#4285f4`（Google）…… 它们集中在
 * `cloudProviders.ts`（provider 元数据表）与消费方（供应商面板／设置页／供应商卡）。
 *
 * ⚠️ **品牌色不是债**：token 承载的是**语义**（`--primary` / `--border`），
 * 而品牌色是**别人公司的识别色** —— 把它塞进 token 等于把「OpenAI 是绿色」
 * 变成我们的语义，那是错的。⇒ ⇒ 粗棘轮会把「正当的品牌色」也判成债，
 * 进而逼人写出 `--color-openai: #10a37f` 这种假 token。
 *
 * ## 这个棘轮怎么转
 *
 * 按**文件**登记当前数量 ⇒ ⇒ ① 单文件只许降不许升；② **出现新文件带 hex
 * ⇒ 红**（新代码不该引新颜色）。想加一处正当的品牌色 ⇒ 先想清楚它是品牌还是
 * 语义；是品牌就在这张表里加一行并在提交信息里说明。
 */
const HEX_REGISTRY: Record<string, number> = {
  // ── 第三方品牌色（provider 元数据与它的消费方）──
  'src/lib/cloudProviders.ts': 39,
  'src/components/business/LegacyCloudProvidersPanel.tsx': 49,
  'src/pages/SetupPage.tsx': 42,
  'src/components/business/ProviderCard/ProviderCard.tsx': 15,
  'src/components/business/ProviderForm/ProviderForm.tsx': 4,
  // ── 生成物（由 design-tokens.json 投影，勿手改）──
  'src/styles/accent.g.ts': 13,
  // ── 智能体角色色（按 agent 区分的那一族，无 token 语义）──
  'src/components/business/AgentCard/AgentCard.tsx': 8,
  // ── 外观预览里的示例暗色值 ──
  'src/pages/SettingsPage.tsx': 3,
  // ── 判据里引用上游 astryx 的反色取值（`--color-accent` 的两端）──
  'src/styles/astryxTheme.ts': 2,
  'src/lib/clientTools.ts': 1,
  // ── 默认主题色种子 ──
  'src/stores/themeStore.ts': 1,
};

/** 兼容旧口径的总量上限（= 登记表之和，只许降）。 */
const HEX_BUDGET = Object.values(HEX_REGISTRY).reduce((a, b) => a + b, 0);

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

  it(`❸ 硬编码 hex 按**文件**登记：单文件只许降，新增文件带 hex ⇒ 红（总量上限 ${HEX_BUDGET}）`, () => {
    const byFile = new Map<string, number>();
    for (const hit of r.hex) {
      const file = hit.split(':')[0];
      byFile.set(file, (byFile.get(file) ?? 0) + 1);
    }

    const overBudget: string[] = [];
    const unregistered: string[] = [];
    for (const [file, n] of byFile) {
      const allowed = HEX_REGISTRY[file];
      if (allowed === undefined) unregistered.push(`${file}: ${n} 处（未登记）`);
      else if (n > allowed) overBudget.push(`${file}: ${n} 处 > 登记 ${allowed}`);
    }

    expect(unregistered, `新文件带硬编码颜色 —— 先判断它是品牌还是语义：\n${unregistered.join('\n')}`).toEqual([]);
    expect(overBudget, `超出登记数量（只许降）：\n${overBudget.join('\n')}`).toEqual([]);
    expect(r.hex.length).toBeLessThanOrEqual(HEX_BUDGET);
  });

  it('❹ 扫描器不是空转（真扫到了源码文件）', () => {
    // 「扫不到东西」与「没有问题」长得一模一样 ⇒ ⇒ 这一格把两者分开。
    expect(r.files).toBeGreaterThan(100);
  });
});
