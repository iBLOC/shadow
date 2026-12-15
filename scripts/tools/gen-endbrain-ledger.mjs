#!/usr/bin/env node
/**
 * 端脑残留闸 —— **登记台账的生成器**（重生成工具）
 * ============================================================================
 *
 * ## 纪律
 * ⚠️ **台账是「事实的投影」** ⇒ ⇒ 它的唯一合法来源是**闸自己那一套走面逻辑**
 *   （scripts/lib/endbrain-residue.mjs 的 walkFiles + CODE_FACES）
 *   ⇒ ⇒ 这里**直接 import 闸的引擎** ⇒ ⇒ 两边永远看到同一批文件
 *   ⇒ ⇒ 「台账与闸看到的不一样」这种漂移**不可能发生**。
 * ⚠️ **重生成只允许把计数调到实际值** ⇒ ⇒ 不许趁重生成偷偷加豁免。
 *   （豁免的「为什么留 / 什么时候撤」写在
 *     scripts/lib/endbrain-residue-registry.mjs 里 ⇒ ⇒ 改豁免要去改那儿。）
 *
 * 用法：node scripts/tools/gen-endbrain-ledger.mjs
 *
 * ⚠️ **ENDBRAIN_REPO_ROOTS 的值是一个 JSON 对象** `{仓名: 路径}`（**不是**路径列表）
 *   例：`ENDBRAIN_REPO_ROOTS='{"synapse":"C:/.../eb-b1-synapse-20261215"}'`
 *   ⚠️ **`shadow` 键被忽略**（本仓永远取 ROOT ＝ 闸所在的那个仓）
 *   ⇒ ⇒ 想对着 shadow 工作树重生成 ⇒ ⇒ **从那个工作树里跑**。
 */

import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// ⚠️ **命中判定与字面量切分都从闸的引擎 import** ⇒ ⇒ 台账与闸**永远看到同一批命中**
//   ⇒ ⇒ 「假阳性词形」（移动端脑／桌面端脑）也自动跟着走 ⇒ ⇒ 两边不会漂。
import { resolveRepos, walkFiles, maskFor, parseRepoRoots, findCnTerm, literalOf } from '../lib/endbrain-residue.mjs';
import { CODE_FACES, R1_COMMENT_LEDGER_EXPIRED } from '../lib/endbrain-residue-registry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const OUT = resolve(HERE, '..', 'lib', 'endbrain-residue-ledger.mjs');

/** why 三档：文案面 / 测试用例名 / 运行期文案。 */
function whyFor(rel) {
  if (/[\\/]i18n[\\/]/.test(rel) || /[\\/]l10n[\\/]/.test(rel)) return 'b3';
  if (/[\\/]__tests__[\\/]/.test(rel) || /\.(test|spec)\./.test(rel)) return 'test';
  return 'live';
}

// ⚠️ **ENDBRAIN_REPO_ROOTS** 允许对着「在飞的工作树」重生成 ⇒ ⇒
//   登记表描述的是**将要合进去的那份内容** ⇒ ⇒ 与合线次序**无关**。
const overrides = parseRepoRoots(process.env.ENDBRAIN_REPO_ROOTS || '');
const { repos, missing } = resolveRepos(ROOT, process.env.ENDBRAIN_FAMILY_ROOT || null, overrides);
for (const m of missing) {
  console.error('⚠️ 指定的仓根不存在：' + m.repo + ' ⇒ ⇒ 这一仓的台账这轮没重生成');
}
console.log('📍 仓根：' + Array.from(repos.entries()).map(([k, v]) => k + '=' + v).join(' ｜ '));
const strLedger = {};
const cmLedger = {};
let strTotal = 0;
let cmTotal = 0;

for (const face of CODE_FACES) {
  const repoRoot = repos.get(face.repo);
  if (!repoRoot) {
    console.error('⚠️ 受管仓没检出：' + face.repo + ' ⇒ ⇒ 这一仓的台账这轮没重生成');
    continue;
  }
  const rules = face.rules || ['R1', 'R2', 'R3'];
  for (const p of face.paths) {
    const list = [];
    walkFiles(repoRoot, p, list);
    for (const f of list) {
      const rel = face.repo + ':' + f.rel;
      let src;
      try {
        src = readFileSync(f.abs, 'utf8');
      } catch {
        continue;
      }
      const mask = maskFor(f.rel)(src);
      // ⚠️ **登记的是「那一句原文」，不是「几个」**（2026-12-15 实测撞到）：
      //   逐文件记个数 ⇒ ⇒ 「这个文件登记过 3 处」⇒ ⇒ 新写的**第 4 处**
      //   （一句全新的、用户会看见的话）**不被判红** ⇒ ⇒ 尺子失明。
      //   ⇒ ⇒ 这里登记**每一句允许的原文** ⇒ ⇒ 新句不在名单里 ⇒ ⇒ 判红。
      const forms = new Map();
      let nCm = 0;
      for (const i of findCnTerm(src)) {
        const k = mask[i] || 'code';
        if (k === 'string') {
          const lit = literalOf(mask, src, i);
          forms.set(lit, (forms.get(lit) || 0) + 1);
        } else if (k === 'comment' && rules.includes('R1')) nCm += 1;
      }
      const nStr = Array.from(forms.values()).reduce((a, b) => a + b, 0);
      if (nStr > 0 && rules.includes('R1')) {
        strLedger[rel] = { n: nStr, forms: Array.from(forms.keys()), why: whyFor(f.rel) };
        strTotal += nStr;
      }
      if (nCm > 0 && !R1_COMMENT_LEDGER_EXPIRED) {
        cmLedger[rel] = { n: nCm };
        cmTotal += nCm;
      }
    }
  }
}

// ⚠️ **整块用 JSON.stringify 落盘** —— 登记的「那一句原文」里可能有引号／反斜杠／换行
//   ⇒ ⇒ 手拼字符串 ⇒ ⇒ 一句带引号的测试名就会**把整个台账文件写坏**。
//   ⚠️ **键按字典序排**（可重生成 ⇒ ⇒ diff 干净 ⇒ ⇒ 审得动）。
function block(obj) {
  const sorted = {};
  for (const k of Object.keys(obj).sort()) sorted[k] = obj[k];
  return JSON.stringify(sorted, null, 2);
}
function blockCm(obj) {
  const keys = Object.keys(obj).sort();
  const out = [];
  for (const k of keys) out.push("  '" + k + "': { n: " + obj[k].n + " },");
  return out.join('\n');
}

const L = [];
L.push('/**');
L.push(' * 端脑残留闸 —— **R1 登记台账**（数据）');
L.push(' * ============================================================================');
L.push(' *');
L.push(' * ## 两本登记，各是什么');
L.push(' *');
L.push(' * ### 一、字符串位登记（R1_STRING_LEDGER）');
L.push(' * 字符串字面量里的「端脑」**单独一档**：本闸**放行并登记**。');
L.push(' * ⚠️ **登记的是「允许形态」（那一句原文），不是「几个」**（2026-12-15）：');
L.push(' *   逐文件记个数 ⇒ ⇒ 「登记过 3 处」⇒ ⇒ 新写的**第 4 处**（一句全新的话）');
L.push(' *   **不被判红** ⇒ ⇒ 尺子失明 ⇒ ⇒ 现在逐句登记 ⇒ ⇒ 新句不在名单里 ⇒ ⇒ 判红。');
L.push(' * ⚠️ 一部分是**用户看得见的文案**（i18n / l10n）⇒ ⇒ 那是**产品措辞**');
L.push(' *   （盘点文档 §8.2 的 B3 批次）⇒ ⇒ 不由本闸改。');
L.push(' * ⚠️ 一部分是**测试用例名** ⇒ ⇒ 改了会让测试名与台账/报告脱钩');
L.push(' *   ⇒ ⇒ 盘点文档 §8.4 列成「必须留」。');
L.push(' * ⚠️ **到期条件**：until ＝ B3 用户可见文案批次完成后撤掉这一档 ⇒ ⇒ 那时它自己会红。');
L.push(' *');
L.push(' * ### 二、注释位登记（R1_COMMENT_LEDGER）—— **已到期 · 整档作废**');
L.push(' * ⚠️ **B1 批次已于 2026-12-15 完成**（四个仓的注释口径全部改完）');
L.push(' *   ⇒ ⇒ 盘点文档 §8.3 说的「B1 完成后这一档就该被删掉」⇒ ⇒ 到期了');
L.push(' *   ⇒ ⇒ **注释位零容忍**：只许**史证词形**放行（端脑仓／端脑时代／旧版本路径／');
L.push(' *   两个分类名），其余一切 ⇒ ⇒ 一律判红。');
L.push(' * ⚠️ **这一本恒为空**（生成器不再写它）—— 判据在 lib/endbrain-residue.mjs，');
L.push(' *   到期开关在 lib/endbrain-residue-registry.mjs 的 R1_COMMENT_LEDGER_EXPIRED。');
L.push(' *');
L.push(' * ## 齿在哪');
L.push(' * ⚠️ 实际命中数 **超过**登记数 ⇒ ⇒ **判红** ⇒ ⇒ 新残留不许悄悄长出来。');
L.push(' * ⚠️ 实际命中数 **少于**登记数 ⇒ ⇒ 打印「可收窄」（不是红）。');
L.push(' *');
L.push(' * ## why 三档（字符串位用）');
L.push(' *   b3   用户可见文案（i18n / l10n）⇒ ⇒ 归 B3 批次');
L.push(' *   test 测试用例名 ⇒ ⇒ §8.4 必须留');
L.push(' *   live 运行期文案 / 内部标记');
L.push(' *');
L.push(' * ⚠️ **本文件是数据，不是判据** ⇒ ⇒ 判据在 ./endbrain-residue.mjs。');
L.push(' * ⚠️ **本文件由 scripts/tools/gen-endbrain-ledger.mjs 重生成**');
L.push(' *   （重生成只允许**把计数调到实际值**；不许趁重生成偷偷加豁免）。');
L.push(' */');
L.push('');
L.push('export const R1_STRING_LEDGER = ' + block(strLedger) + ';');
L.push('');
L.push('export const R1_COMMENT_LEDGER = {');
L.push(blockCm(cmLedger));
L.push('};');
L.push('');
L.push('/** 登记总处数（读数用 ⇒ ⇒ 不许手写一个会漂的数）。 */');
L.push('export const R1_STRING_LEDGER_TOTAL = ' + strTotal + ';');
L.push('export const R1_STRING_LEDGER_FILES = ' + Object.keys(strLedger).length + ';');
L.push('export const R1_COMMENT_LEDGER_TOTAL = ' + cmTotal + ';');
L.push('export const R1_COMMENT_LEDGER_FILES = ' + Object.keys(cmLedger).length + ';');
L.push('');
writeFileSync(OUT, L.join('\n'), 'utf8');
console.log(
  '✅ 台账已重生成：字符串位 ' + Object.keys(strLedger).length + ' 文件 / ' + strTotal +
  ' 处 ｜ 注释位 ' + Object.keys(cmLedger).length + ' 文件 / ' + cmTotal + ' 处'
);
