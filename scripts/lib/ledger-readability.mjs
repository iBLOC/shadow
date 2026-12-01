/**
 * 「台账可读性」的判据（纯函数，无 I/O）
 * ============================================================================
 *
 * ## 它守什么
 *
 * 2026-12-01 三次实测事故（同一个族，三种形态）：
 *
 *   ① **整份压扁** —— 父仓 AGENTS.md 被并发会话的提交从 **590 条**压成
 *      **9 条**（⇒ ⇒ 移动端台账里 28 处「父仓 → U+XXXX」枚举全部悬空）。
 *   ② **整条丢失** —— 父仓 U+3934 条**查无此条**（工作树与 HEAD 都没有）。
 *   ③ **整条压成一行** —— 桌面端 U+3906 条在盘上是**一整行 8908 字符**，
 *      **34 个段落换行被写成了 ASCII 逗号**（⇒ ⇒ git diff 只报「1 行插入」，
 *      真内容 35 行；段落结构全塌）。
 *
 * ## ⚠️ 为什么既有账本闸（check-ledger-codepoints.mjs）红不了形态 ③
 *
 * 形态 ③ 里：**条目数不变、码位不变、圈码声明照旧在** ⇒ ⇒
 * 「码位两两不同 ＋ 注解与真实码位一致」**一条都红不了** ⇒ ⇒
 * 台账**已经不能读**，而闸报「零违规」⇒ ⇒ **假绿**。
 *
 * ⇒ ⇒ 所以要**另立一格**：闸查的是「自洽」，这一格查的是「**可读**」⇒ ⇒
 * 两者是不同的性质 ⇒ ⇒ 不能用同一道闸冒充。
 *
 * ## 三条判据
 *
 *   R1 **单行条目**：一条条目的**正文**必须**跨行**（标题行独占一行 ⇒ ⇒
 *      正文另起行）⇒ ⇒ 形态 ③ 会在这一条上红。
 *   R2 **段落被逗号替代**：段落之间的分隔必须是**换行** ⇒ ⇒ 不许用
 *      连续 ASCII 逗号顶替 ⇒ ⇒ 形态 ③ 的直接指纹。
 *   R3 **正文不许悬空**：每条条目的正文里**至少要有一个独占行首的段落
 *      标记行**（① ② ③ … 或全角空格缩进的 ❶ ❷ ❸ …）⇒ ⇒ 「标题行
 *      ＋ 一整段正文挤在一行」不许过。
 *
 * ## ⚠️ 豁免的出处＝**历史事实**，不是「今天某个文件里的一行」
 *
 * 与 check-ledger-codepoints.mjs 同一套家法：形态 ①②③ 之外的**存量**
 * （基线 commit 上就有 46 条单行条目 ＋ 51 条无独占段落标记行）⇒ ⇒
 * **不是本族事故**⇒ ⇒ 豁免 ⇒ ⇒ 但豁免集**钉死指纹**（sha256 of 身份集）
 * ⇒ ⇒ 改豁免集就是**代码改动**⇒ ⇒ review 看得见 ⇒ ⇒ 「悄悄洗白」被堵死。
 *
 * 身份键＝「账本名 ＋ 条目的圈码」⇒ ⇒ 改一个字就换了身份 ⇒ ⇒
 * 拿旧豁免去盖新条目行不通。
 */

import { createHash } from 'node:crypto';

import { extractEntries } from './ledger-codepoints.mjs';

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 3;

/**
 * 基线 commit —— 豁免集的唯一出处。
 * ⚠️ 与 check-ledger-codepoints.mjs 用**同一个** commit ⇒ ⇒ 两道闸的
 * 「历史边界」是同一条 ⇒ ⇒ 免得两道闸各说各话。
 */
export const BASELINE_COMMIT = 'b26af2956d3267be1ec358fc646edeb074c48d17';

/**
 * ⚠️⚠️ **豁免集的身份指纹** —— 钉死在这里（与账本闸同款封条）。
 *
 * 豁免集 ＝ 基线 commit 上「单行条目」与「无独占段落标记行」的**身份集**
 * （身份键 ＝ 账本名:圈码）⇒ ⇒ 它的 sha256 钉在这里 ⇒ ⇒
 * 想给它加一条豁免 ⇒ ⇒ 必须改这个文件 ⇒ ⇒ **代码改动**⇒ ⇒ review 看得见。
 */
export const BASELINE_EXEMPT_DIGEST =
  '35e654a97d801fe9484a07fdc46ff2c1b090b7faaa395a9a880eb742c4714407';

/** 段落标记行（独占行首）：① ② ③ … ／ 全角空格缩进的 ❶ ❷ ❸ … */
const PARA_LINE = /^[\u2460-\u2469\u246a-\u2473]/;
const PARA_LINE_INDENT = /^\u3000[\u2776-\u277f]/;

/** 连续的 ASCII 逗号（≥2 个）—— 段落被逗号顶替的指纹。 */
const COMMA_RUN = /,{2,}/;

/**
 * 身份键 —— 账本名 ＋ 圈码 ⇒ ⇒ 改一个字就换身份 ⇒ ⇒ 旧豁免盖不住新条目。
 * @param {string} ledger 账本名
 * @param {string|null} cp 圈码（十六进制，无 U+ 前缀）
 */
export function identityKey(ledger, cp) {
  return ledger + ':' + (cp || 'NO-CP');
}

/**
 * 切出每条条目的**正文行**（不含标题行）。
 * ⚠️ 用账本库自己的 extractEntries ⇒ ⇒ **两种锚形状都认**（父仓
 * 的冒号在加粗外 ＋ 移动端／桌面端的冒号在加粗内）⇒ ⇒ 免得新闸与既有
 * 账本闸对「什么是一条目」各说各话。
 *
 * @param {string} text 台账全文
 * @returns {{cp: string|null, head: string, bodyLines: string[], startLine: number}[]}
 */
export function entryBodies(text) {
  const { entries, lines } = extractEntries(text);
  const out = [];
  for (let k = 0; k < entries.length; k++) {
    const start = entries[k].line - 1;
    const end = k + 1 < entries.length ? entries[k + 1].line - 1 : lines.length;
    out.push({
      cp: entries[k].actual,
      head: lines[start],
      bodyLines: lines.slice(start + 1, end),
      startLine: start,
      endLine: end,
    });
  }
  return out;
}

/**
 * 纯函数：台账全文 ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 *
 * @param {{name: string, text: string}[]} ledgers
 * @param {{exempt?: string[]}} opts
 * @returns {{rule: string, ledger: string, cp: string|null, detail: string}[]}
 */
export function evaluate(ledgers, opts = {}) {
  const exempt = new Set((opts.exempt || []).map((x) => String(x)));
  const findings = [];
  const add = (rule, ledger, cp, detail) => findings.push({ rule, ledger, cp, detail });

  for (const l of ledgers) {
    const text = String(l.text || '');
    const bodies = entryBodies(text);

    // R1 —— 单行条目（正文必须跨行）
    for (const b of bodies) {
      const key = identityKey(l.name, b.cp);
      if (b.bodyLines.length <= 1) {
        if (exempt.has(key)) continue;
        add('R1', l.name, b.cp,
          '这条的正文**没有跨行**（标题行之外最多一行）⇒ ⇒ 整条挤在一行里 ⇒ ⇒ ' +
          '「一个条目」在盘上其实只有一行 ⇒ ⇒ diff 会把 N 行报成 1 行 ⇒ ⇒ ' +
          '历史那一刀的形态（**换行被顶替**）');
      }
    }

    // R2 —— 段落不许被连续 ASCII 逗号顶替
    {
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(COMMA_RUN);
        if (!m) continue;
        const owner = ownerCp(bodies, i);
        if (exempt.has(identityKey(l.name, owner))) continue;
        add('R2', l.name, owner,
          '第 ' + (i + 1) + ' 行有 **' + m[0].length + ' 个连续 ASCII 逗号**（' +
          m[0] + '）⇒ ⇒ 段落之间的换行被写成逗号了 ⇒ ⇒ 条目被压成一行 ⇒ ⇒ ' +
          'diff 看不出真实行数');
        break; // 每本账本只报第一条 ⇒ ⇒ 读起来是「哪里坏了」而不是「坏在哪几十行」
      }
    }

    // R3 —— 正文里至少要有一个独占行首的段落标记行
    for (const b of bodies) {
      if (b.bodyLines.length <= 1) continue; // R1 已经报过了
      if (exempt.has(identityKey(l.name, b.cp))) continue;
      const hasPara = b.bodyLines.some(
        (x) => PARA_LINE.test(x) || PARA_LINE_INDENT.test(x),
      );
      if (!hasPara) {
        add('R3', l.name, b.cp,
          '这条的正文里**没有任何独占行首的段落标记行**（① ② ③ … 或全角空格缩进的 ❶ ❷ …）⇒ ⇒ ' +
          '段落结构全塌在一行里 ⇒ ⇒ 读的人看不出这条分了哪几段');
      }
    }
  }

  return findings;
}

/**
 * 找出「某一行属于哪一条条目」的圈码（靠**行号区间**算 ⇒ ⇒ 不依赖正文内容）。
 */
function ownerCp(bodies, lineIdx) {
  let cur = null;
  for (const b of bodies) {
    if (b.startLine <= lineIdx) cur = b.cp;
    else break;
  }
  return cur;
}

/**
 * 豁免集的规范串 —— 身份键排序后逗号连接。
 * ⚠️ 指纹钉死 ⇒ ⇒ 想加豁免必须改指纹（＝改代码）⇒ ⇒ review 看得见。
 */
export function exemptDigest(exempt) {
  const canon = [...new Set(exempt)].sort().join(',');
  return createHash('sha256').update(canon).digest('hex');
}

/**
 * 基线 commit 上的豁免集（现场从台账全文重算）。
 * @param {{name: string, text: string}[]} ledgers 基线上的三本账本全文
 */
export function baselineExemptSet(ledgers) {
  const set = new Set();
  for (const l of ledgers) {
    const bodies = entryBodies(l.text || '');
    for (const b of bodies) {
      const key = identityKey(l.name, b.cp);
      if (b.bodyLines.length <= 1) {
        set.add(key);
        continue;
      }
      const hasPara = b.bodyLines.some(
        (x) => PARA_LINE.test(x) || PARA_LINE_INDENT.test(x),
      );
      if (!hasPara) set.add(key);
    }
  }
  return [...set].sort();
}
