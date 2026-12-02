
/**
 * 台账条目「**删除声明**」—— **两把尺子共用的判据**（纯函数 · 零 I/O）
 * ============================================================================
 *
 * ## 它是什么
 * 一句话：**「这条台账条目是有意退役的」这句话长什么样、怎么才算数。**
 *
 * ## 为什么它必须**只有一份**
 * ⚠️ **两把尺子判同一族**：
 *   · scripts/check-precommit-hook.mjs（**暂存面**那把）—— 提交前：这一笔
 *     把哪条台账条目删掉了 ⇒ ⇒ 有没有**声明**；
 *   · scripts/check-ledger-readability.mjs 的 **R6**（**提交面**那把）——
 *     提交后：历史里哪一笔把哪条**整条删掉**了 ⇒ ⇒ 有没有**声明**。
 * ⇒ ⇒ 两边都认同一句话 ⇒ ⇒ **同一份实现** ⇒ ⇒ 不会两处漂
 * ⇒ ⇒ 否则「一把放行、另一把判红」⇒ ⇒ 用户懵。
 *
 * ## 声明的形状（**必须独占一行 ＋ 贴脸**）
 *     删除台账条目 <符号>
 * <符号> 可以是**方块字**（㥊）或**码位**（U+394A）⇒ ⇒ 两种都认。
 * ⇒ ⇒ **整行**（行首可有空白与项目符号）⇒ ⇒ 短语后面**紧跟**那个符号。
 *
 * ⚠️⚠️ **为什么必须「贴脸」（2026-12-02 这一刀自己撞出来的）** ——
 *   宽松口径（「删除台账条目」**任意位置**出现过 **且** 那个码位**任意位置**
 *   出现过 ⇒ ⇒ 算声明过）在**本仓会自证清白** ⇒ ⇒ 因为本仓的**提交信息带着
 *   整份台账条目的信封正文** ⇒ ⇒ 一条讲「删除声明机制」的条目正文里**同时**
 *   含这两个东西 ⇒ ⇒ 那笔提交**顺带**「声明」了它根本没删的那些码位
 *   ⇒ ⇒ **事故长得像声明** ⇒ ⇒ 闸漏放行。
 *   ⇒ ⇒ 所以：**短语后面紧跟的那个东西**必须**就是**那个符号
 *   ⇒ ⇒ 「删除台账条目 <符号>」这种**占位写法不算**（占位符不是符号）
 *   ⇒ ⇒ 「删除台账条目」与那个符号**隔得老远**也不算（那是散文，不是声明）。
 *
 * ⚠️⚠️ **而且它必须「独占一行」（2026-12-02 这一刀再收一格）** ——
 *   「贴脸」还**挡不住引述**：一条**引述**别人提交原话的散文
 *   （「③ 再把提交信息补上「删除台账条目 㥖（U+3956）」」）
 *   ⇒ ⇒ 那一句**贴脸 ＋ 真符号** ⇒ ⇒ 宽松口径下它**也**算声明
 *   ⇒ ⇒ 而那笔提交若**恰好**删了 U+3956 ⇒ ⇒ **事故长得像声明**。
 *   ⇒ ⇒ 所以：**声明必须自己独占一行**（行首写「删除台账条目 <符号>」）
 *   ⇒ ⇒ 引述（一行里前面还有别的话）⇒ ⇒ **不算声明**。
 *
 * ## 清单写法也认（同一句话退役了好几条）
 *     删除台账条目 㥊、㥐
 * ⇒ ⇒ 分隔符之后的符号**也算**（但分隔符之前必须**已经**有一个符号
 * ⇒ ⇒ 否则「删除台账条目 <符号>」里的占位后面再跟一个逗号也不算）。
 *
 * ## 身份键
 * 一律归一成**裸十六进制大写**（'394A'）⇒ ⇒ 「带 U+ 前缀」与「不带」
 * **逐字同款**（这一族已经踩过三次：豁免集 vs 事件、参照集 vs 占位集…）。
 */

import { normalizeEol } from './ledger-entries.mjs';

/** 声明短语（**两把尺子共用的那一句**）。 */
export const DECLARATION_PHRASE = '删除台账条目';

/**
 * 短语与符号之间允许出现的「间隔符」。
 * ⚠️ **不许把 ASCII 字母/数字放进这里** —— 否则「删除台账条目 A」
 *   会被当成「声明退役了 U+0041」⇒ ⇒ 而台账里真有 ASCII 符号时会误放行。
 */
const SKIP_CHARS = new Set([
  ' ', '\t', '　', '\r', '\n',
  '（', '）', '(', ')', '[', ']', '【', '】', '「', '」', '『', '』', '《', '》',
  '：', ':', '，', ',', '、', '；', ';', '／', '/', '-', '－', '—', '"', "'", '“', '”',
]);

/** 清单分隔符（一个符号之后 ⇒ ⇒ 还能续写）。 */
const LIST_SEP = new Set(['、', '，', ',', '；', ';', '／', '/', '：']);

/**
 * 身份键归一 —— **裸十六进制大写**。
 * 接受：'394A' ／ 'U+394A' ／ 'u+394a' ／ 单个符号字形（'㥊'）。
 */
export function normalizeIdentity(x) {
  const s = String(x == null ? '' : x).trim();
  if (s === '') return '';
  const bare = s.toUpperCase().replace(/^U\+/, '');
  if (/^[0-9A-F]{4,6}$/.test(bare)) return bare;
  const cps = Array.from(s);
  if (cps.length === 1) {
    return cps[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  }
  return '';
}

/**
 * 从一段文字里读出**一个**符号身份。
 * 返回 { identity, end }；读不出（占位符／ASCII 标点／到头了）⇒ ⇒ null。
 *
 * ⚠️ **ASCII 一律不算符号** ⇒ ⇒ 「删除台账条目 <符号>」里的 '<' 不算
 *   ⇒ ⇒ 占位写法**不是声明**（这一条是「防自证清白」的关键）。
 */
function readToken(text, i) {
  if (i >= text.length) return null;
  const rest = text.slice(i);
  const m = rest.match(/^[Uu]\+([0-9A-Fa-f]{4,6})/);
  if (m) return { identity: m[1].toUpperCase(), end: i + m[0].length };
  const cps = Array.from(rest);
  const ch = cps[0];
  const cp = ch.codePointAt(0);
  if (cp < 0x2000) return null;
  return { identity: cp.toString(16).toUpperCase().padStart(4, '0'), end: i + ch.length };
}

/**
 * 这段提交信息里**声明**了哪些台账条目退役？
 * 返回 Set<身份键>（裸十六进制大写）。
 *
 * ⚠️ **只在短语所在的**那一行**里找** ⇒ ⇒ 跨行的不是声明，是散文。
 */
export function declaredIdentities(message) {
  const text = normalizeEol(String(message == null ? '' : message));
  const out = new Set();
  for (const line of text.split('\n')) {
    // ⚠️⚠️ **声明必须独占一行** —— 行首（可有空白与项目符号）就是那个短语
    //   ⇒ ⇒ 一行里前面还有别的话（引述）⇒ ⇒ **不算声明**。
    const head = /^[ \t\u3000]*(?:[-*\u00b7\u2022>])?[ \t\u3000]*/.exec(line);
    const start = head ? head[0].length : 0;
    if (!line.startsWith(DECLARATION_PHRASE, start)) continue;
    let i = start + DECLARATION_PHRASE.length;
    while (i < line.length && SKIP_CHARS.has(line[i])) i++;
    const first = readToken(line, i);
    // ⚠️ **占位写法 ⇒ ⇒ 这一处不算声明**（不许往下扫这一行）
    if (!first) continue;
    out.add(first.identity);
    // 清单续写：「删除台账条目 㥊、㥐」
    let j = first.end;
    while (j < line.length) {
      const ch = line[j];
      if (!LIST_SEP.has(ch)) { j++; continue; }
      j++;
      while (j < line.length && SKIP_CHARS.has(line[j])) j++;
      const t = readToken(line, j);
      if (!t) break;
      out.add(t.identity);
      j = t.end;
    }
  }
  return out;
}

/**
 * 这段提交信息**声明了**那个码位吗？
 * @param message 提交信息全文
 * @param cp      码位（'394A' ／ 'U+394A' ／ 符号字形都行）
 */
export function declaresDeletion(message, cp) {
  const target = normalizeIdentity(cp);
  if (target === '') return false;
  return declaredIdentities(message).has(target);
}

/** 作者该写的那一行声明（给提示文案用）。 */
export function declarationLine(glyph, cp) {
  return DECLARATION_PHRASE + ' ' + (glyph || '') + '（U+' + String(cp).toUpperCase() + '）';
}
