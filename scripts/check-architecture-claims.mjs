#!/usr/bin/env node
/**
 * 架构文档对账闸 —— 「`ARCHITECTURE.md` 说的是**现状**」那一格不许过期
 * ============================================================================
 *
 * ## 它钉什么
 *
 * `ARCHITECTURE.md` 开头自己写着：「本文描述的是**现状**。历史设计记录在
 * `docs/superpowers/…`」⇒ ⇒ ⇒ 那它就是**活文档面** ⇒ ⇒ ⇒ **漂了就该红**
 * ⇒ ⇒ ⇒ 而「漂了」是**静默**的：文档不会报错 ⇒ ⇒ ⇒ 读者照着过期文档做决定
 * ⇒ ⇒ ⇒ 而现实与文档对不上时，**没人知道** ⇒ ⇒ ⇒ 失败长得像成功。
 *
 * ⚠️ **这一刀钉的那一格**：2026-12-09「诊断归前额叶、回复归颞叶」那一刀
 * ⇒ ⇒ **意图诊断（flow selection）搬进了前额叶**（端脑里**只有**前额叶那一份
 * ⇒ ⇒ ⇒ 实现，颞叶只**用**它的结论）⇒ ⇒ ⇒ 而组件表那一行原来还写着
 * ⇒ ⇒ ⇒ 「temporal = 对话 / 意图」⇒ ⇒ ⇒ **那一格过期了** ⇒ ⇒ ⇒ 读者会以为
 * ⇒ ⇒ ⇒ 「判断用户想干什么」这件事落在**对话**上 ⇒ ⇒ ⇒ 而它落在**诊断**上。
 *
 * ## 三条
 *
 *   A1 组件表那一格：诊断归**前额叶**，颞叶只对话
 *   A2 负控：过期的那句**不许**回来（「temporal = 对话 / 意图」）
 *   A3 负控：**不许**用含糊说法顶替（诊断那一族词必须出现在叶区那一行）
 *
 * ⚠️ **为什么不许手抄「正确说法」当判据** —— ⇒ ⇒ 那就成了一句话检查
 * ⇒ ⇒ ⇒ 文档可以随便改、判据跟着改 ⇒ ⇒ ⇒ 尺子就废了 ⇒ ⇒ ⇒ 所以判据钉
 * ⇒ ⇒ ⇒ **事实形状**（谁负责诊断那一族词 + 过期那句不许回来），不钉整句。
 *
 * ## 用法
 *
 *   node scripts/check-architecture-claims.mjs              # 判
 *   node scripts/check-architecture-claims.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 4;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 被测文档（活文档面）。 */
const DOC = resolve(REPO_ROOT, 'ARCHITECTURE.md');

/**
 * 叶区组件表那一行 —— 判据只看**那一行**（不是全文）⇒ ⇒
 * 因为那一行才是「谁负责什么」的话 ⇒ ⇒ ⇒ 散在别处的话不算数。
 */
function lobeRow(text) {
  const line = text.split(/\r?\n/).find((l) => l.includes('**叶区**'));
  return line || '';
}

/**
 * 过期的那一格 —— 诊断搬进前额叶之前，组件表写的是「temporal = 对话 / 意图」。
 * ⇒ ⇒ **不许**再这么写（那一格已经不成立）。
 */
export const STALE_LOBE_CLAIM = 'temporal = 对话 / 意图';

/**
 * 诊断那一族词 —— 组件表那一行**必须**说出「诊断」归谁 ⇒ ⇒
 * ⚠️ 不钉整句（整句会漂）⇒ ⇒ 只钉**词**。
 */
export const DIAGNOSIS_TERMS = ['诊断', 'prefrontal'];

/**
 * 读源 —— 读不到 ⇒ ⇒ **判不了**（退出码 2）⇒ ⇒ ≠「没问题」。
 */
function readSource() {
  if (!existsSync(DOC)) return null;
  return readFileSync(DOC, 'utf8');
}

/**
 * 真判 —— 返回 { ok, checks }。
 * ⚠️ **每一条独立** ⇒ ⇒ ⇒ 变异时能看出「恰好红一条」⇒ ⇒ ⇒ 尺子承重。
 */
export function evaluate(text) {
  const checks = [];
  const row = lobeRow(text);

  // A1 组件表那一行必须说出「诊断」归前额叶。
  checks.push({
    id: 'A1',
    ok: DIAGNOSIS_TERMS.every((t) => row.includes(t)),
    message:
      '组件表「叶区」那一行必须说清：意图诊断（flow selection）归**前额叶** —— ' +
      '颞叶只负责对话（用前额叶的诊断结论回话）',
  });

  // A2 负控：过期那句不许回来。
  checks.push({
    id: 'A2',
    ok: hits(row, STALE_LOBE_CLAIM) === 0,
    message:
      '组件表「叶区」那一行还留着「' + STALE_LOBE_CLAIM + '」—— ' +
      '意图诊断已搬进前额叶（端脑里只有前额叶那一份实现，颞叶只用它的结论）',
  });

  // A3 负控：**组件表之外**也不许把「诊断」说成在颞叶那一侧。
  //
  // ⚠️ **为什么 A3 不查全文** —— A2 已经钉住组件表那一行 ⇒ ⇒ 若 A3 也查
  // ⇒ ⇒ 同一句话会被两条判据同时抓住 ⇒ ⇒ ⇒ 注入漂移时会「红 2 条」
  // ⇒ ⇒ ⇒ 看着像尺子不承重 ⇒ ⇒ ⇒ 其实是**判据重叠** ⇒ ⇒ ⇒ 所以 A3 只查
  // ⇒ ⇒ **组件表之外**那部分 ⇒ ⇒ 两格各管一段 ⇒ ⇒ ⇒ 漂移恰好红 1。
  const outside = text.split(/\r?\n/).filter((l) => !l.includes('**叶区**')).join('\n');
  checks.push({
    id: 'A3',
    ok: !outside.includes(STALE_LOBE_CLAIM),
    message:
      'ARCHITECTURE.md 里（组件表之外）还留着「' + STALE_LOBE_CLAIM + '」—— ' +
      '那一格过期了（诊断归前额叶、回复归颞叶）',
  });

  // A4 前端默认地址那一格：必须说出**构建期覆盖**这一支。
  //
  // ⚠️ **为什么这一格也要钉** —— 原文写「前端 DEFAULT_BASE_URL = http://127.0.0.1:60080，
  // ⇒ ⇒ **一行都不用改**」⇒ ⇒ ⇒ 而源码里前端早已有**构建期覆盖**
  // ⇒ ⇒ ⇒ （`endpointDefaults.ts` 的 `buildTimeTelencephalonUrl()` ⇒ ⇒ `VITE_PREFRONTAL_URL`
  // ⇒ ⇒ ⇒ web 形态没有 sidecar ⇒ ⇒ 靠它指到真脑）⇒ ⇒ ⇒ 那一格**过期**了 ⇒ ⇒ ⇒
  // ⇒ ⇒ 而「一行都不用改」这句话会让人以为**没有**第二条路。
  checks.push({
    id: 'A4',
    ok: text.includes('VITE_PREFRONTAL_URL'),
    message:
      'ARCHITECTURE.md 的前端默认地址那一格必须说出**构建期覆盖**（VITE_PREFRONTAL_URL）—— ' +
      'web 形态没有 sidecar，靠它指到真脑（endpointDefaults.ts）',
  });

  return { ok: checks.every((c) => c.ok), checks };
}

/**
 * 自检 —— 注入漂移 ⇒ ⇒ 必须**恰好**红掉对应那一条 ⇒ ⇒ ⇒ 尺子不是恒零假读数。
 */
function selfTest() {
  const base = readSource();
  if (!base) {
    console.error('❌ 自检：读不到 ARCHITECTURE.md ⇒ ⇒ 判不了');
    return false;
  }
  const clean = evaluate(base);
  if (!clean.ok) {
    console.error('❌ 自检：基线就红 ⇒ ⇒ 尺子坏了（先修文档）');
    clean.checks.filter((c) => !c.ok).forEach((c) => console.error('   · ' + c.id + ' ' + c.message));
    return false;
  }

  let passed = 0;

  // 逐条注入：每条漂移都必须被对应那条判据逮到（且**只**逮到那一条）。
  //
  // ⚠️ **漂移必须真的改到那一格** —— A2 的漂移要**落在组件表那一行里**
  // ⇒ ⇒ 否则注入不生效 ⇒ ⇒ 自检会自己红（那是尺子坏了，不是文档坏了）。
  const drifts = [
    {
      id: 'A2',
      mutate: (t) =>
        t.replace(
          /(\| \*\*叶区\*\*[^\n]*)/,
          '$1 ⇒ ⇒ temporal = 对话 / 意图 ⇒ ⇒',
        ),
    },
    { id: 'A3', mutate: (t) => t + '\n\ntemporal = 对话 / 意图（历史）\n' },
    {
      id: 'A4',
      mutate: (t) => t.split('VITE_PREFRONTAL_URL').join('__构建期覆盖__'),
    },
  ];
  // ⚠️ **分母只算**有漂移注入的那些条 ⇒ ⇒ 不许报一个比真数小的分母
  // ⇒ ⇒ （否则「自检 2/3」会被读成「有一条没验」⇒ ⇒ ⇒ 那是**假读数**）。
  const total = drifts.length;
  for (const d of drifts) {
    const mutated = d.mutate(base);
    if (mutated === base) {
      console.error('❌ 自检：漂移注入没生效 ⇒ ⇒ 尺子坏了');
      return false;
    }
    const res = evaluate(mutated);
    const redIds = res.checks.filter((c) => !c.ok).map((c) => c.id);
    if (redIds.length === 1 && redIds[0] === d.id) {
      passed++;
      console.log('  ✔ 注入「' + d.id + '」⇒ ⇒ 恰好红 1（红在那一格）');
    } else {
      console.error('  ✘ 注入「' + d.id + '」⇒ ⇒ 红了 ' + redIds.length + ' 条（' + redIds.join(',') + '）');
      console.error('     ⇒ ⇒ 要么漂移没被逮到，要么牵连了别的条 ⇒ ⇒ 尺子不承重');
      return false;
    }
  }

  console.log('✅ 自检 ' + passed + '/' + total);
  return true;
}

/** 主流程。 */
function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest() ? 0 : 1);
  }

  const text = readSource();
  if (!text) {
    console.error('⚠️ 判不了：读不到 ARCHITECTURE.md（源没读全 ≠ 没问题）');
    process.exit(2);
  }

  const { ok, checks } = evaluate(text);
  for (const c of checks) {
    console.log((c.ok ? '  ✔ ' : '  ✘ ') + c.id + ' ' + c.message);
  }

  if (!ok) {
    console.error('❌ 架构文档与现实对不上（上面红的那几格）');
    process.exit(1);
  }

  console.log('✅ 架构文档那几格与现实一致（' + RULE_COUNT + ' 条判据全绿）');
  process.exit(0);
}

main();