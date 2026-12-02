
/**
 * 「提交前的台账**条目不许被静悄悄删掉**」—— **纯判定**（不碰 git，好测）。
 * ============================================================================
 *
 * ## 为什么要有这一条
 *
 * 2026-11-13 一天里出现过两次同一形态的损失：
 *   · 并行会话用**过期的整文件快照**去写 AGENTS.md ⇒ ⇒ 把别人刚落链的
 *     几条条目顶掉（那次丢 876 行）；
 *   · 我自己也有一次「工作树面比 HEAD 落后」，提交前靠手工 grep -c 才核出来。
 * ⇒ ⇒ 台账是本仓**唯一的存证面**：条目被静默顶掉 ⇒ ⇒ 读账的人会以为
 *     那几刀没发生过 ⇒ ⇒ **失败长得像成功**。
 *
 * ## 判据（**按身份逐条点名**，不是比数量）
 *
 * 「**HEAD 里有这个台账** ＋ **暂存面里少了某个圈码**」⇒ ⇒ 判红。
 * ⇒ ⇒ 其余一律放行：新增台账文件、没少任何身份、读不到任一侧正文。
 *
 * ⚠️⚠️ **为什么从「比数量」升级成「按身份」（2026-12-02 这一刀量出来的）** ——
 *   旧口径是「暂存面条目数 < HEAD 条目数」⇒ ⇒ **「丢 1 条 ＋ 加 1 条」
 *   数量持平 ⇒ ⇒ 放行** ⇒ ⇒ 那一条**静悄悄消失了**而闸报绿
 *   ⇒ ⇒ **失败长得像成功**。
 *   ⇒ ⇒ 现在按**码位身份**逐条点名 ⇒ ⇒ 丢的那一条**无论数量平不平**都红。
 *
 * ⚠️ **合法撞号**：本仓台账里**存在合法撞号**（基线登记在案）⇒ ⇒
 *   所以**不能**按「符号去重后的集合大小」比 ⇒ ⇒ 要按**占位计数**
 *   （同一码位占 N 位 ⇒ 少一位也是少 ⇒ ⇒ 但归零与少一位要**分开说**）。
 *
 * ## 合法退役的放行：**提交信息里逐条声明**
 *
 * 「删除台账条目 <符号>」⇒ ⇒ 那一格放行（形状与提交面那把 **R6** 同款
 * ⇒ ⇒ 两把尺子说同一种话 ⇒ ⇒ 解析实现在 scripts/lib/ledger-declaration.mjs）。
 *
 * ⚠️ **判不了 ⇒ ⇒ 放行**（钩子绝不卡人）：任一侧正文读不出来 ⇒ ⇒ 判不了。
 */

import { ENTRY_HEADER_RE, LEDGER_PATHS, normalizeEol } from './ledger-entries.mjs';
import { declaresDeletion } from './ledger-declaration.mjs';

export { LEDGER_PATHS };

/** 台账里的**条目数**（按头部行数；每条 '**Updated**:' 算一条）。 */
export function countLedgerEntries(text) {
  if (typeof text !== 'string' || text === '') return 0;
  // ⚠️ 每次**新建**正则：共享的是带 g 的字面量，直接 matchAll 会踩
  // lastIndex 的残留（同一进程里连跑两次会少算）。
  const re = new RegExp(ENTRY_HEADER_RE.source, 'gm');
  let n = 0;
  while (re.exec(text) !== null) n++;
  return n;
}

/**
 * 台账里每个圈码的**占位数**（按**码位身份**）。
 * 返回 Map<身份键（裸十六进制大写）, { cp, glyph, count }>。
 *
 * ⚠️ **按占位计数而不是去重集合** —— 本仓台账里**存在合法撞号**
 *   ⇒ ⇒ 「同一个符号出现两次」是**两条**，不是一条。
 */
export function ledgerOccupancy(text) {
  const out = new Map();
  if (typeof text !== 'string' || text === '') return out;
  for (const line of normalizeEol(text).split('\n')) {
    const m = line.match(ENTRY_HEADER_RE);
    if (!m) continue;
    const glyph = m[1];
    const cp = glyph.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    const cur = out.get(cp);
    if (cur) cur.count++;
    else out.set(cp, { cp, glyph, count: 1 });
  }
  return out;
}

/**
 * HEAD 面 → 暂存面：**丢了哪些身份**（按占位计数差）。
 *
 * 返回 { lost, headCount, stagedCount }：
 *   · lost 里每一项 { cp, glyph, lost, head, staged, entire }
 *   · entire ＝ 该圈码的占位**归零**（整条不见了）
 *     ⇒ ⇒ 与「只是少了一份」（还在占位）**分开说**。
 */
export function diffLedgerOccupancy(headText, stagedText) {
  const head = ledgerOccupancy(headText);
  const staged = ledgerOccupancy(stagedText);
  const lost = [];
  let headCount = 0;
  let stagedCount = 0;
  for (const [, h] of head) headCount += h.count;
  for (const [, s] of staged) stagedCount += s.count;
  for (const [cp, h] of head) {
    const s = staged.get(cp);
    const sc = s ? s.count : 0;
    if (sc < h.count) {
      lost.push({
        cp,
        glyph: h.glyph,
        lost: h.count - sc,
        head: h.count,
        staged: sc,
        entire: sc === 0,
      });
    }
  }
  return { lost, headCount, stagedCount };
}

/**
 * 丢的那些身份，提交信息里**逐个**声明了吗？
 *
 * ⚠️ **逐个** ⇒ ⇒ 只声明了其中一条 ⇒ ⇒ 其余的**照红**
 *   ⇒ ⇒ 「声明」不是一句「我删了点东西」，是**点名**。
 */
export function judgeLedgerLoss({ lost, message }) {
  const undeclared = [];
  const declared = [];
  for (const l of lost || []) {
    if (message != null && declaresDeletion(message, l.cp)) declared.push(l);
    else undeclared.push(l);
  }
  return { undeclared, declared, ok: undeclared.length === 0 };
}

/**
 * 判定**一本**台账：暂存面比 HEAD 少了哪些身份？
 * 返回 { violation, note }：violation 为 null 表示「这一本没少」。
 */
export function checkLedgerShrunk({ headHasFile, headText, stagedText }) {
  if (!headHasFile) {
    return { violation: null, note: 'HEAD 里没有这个台账（新增文件）⇒ ⇒ 不判' };
  }
  if (typeof headText !== 'string' || typeof stagedText !== 'string') {
    return { violation: null, note: '台账两侧正文读不全 ⇒ ⇒ 判不了 ⇒ ⇒ 放行（fail-safe）' };
  }
  const { lost, headCount, stagedCount } = diffLedgerOccupancy(headText, stagedText);
  if (headCount === 0) {
    return { violation: null, note: 'HEAD 侧数不出条目（没有可比基线）⇒ ⇒ 放行' };
  }
  if (lost.length === 0) {
    return {
      violation: null,
      note: '台账没有少任何身份（条目数 ' + stagedCount + ' ≥ HEAD ' + headCount + '）⇒ ⇒ 放行',
    };
  }
  return {
    violation: { lost, head: headCount, staged: stagedCount, lostCount: lost.length },
    note: '',
  };
}

/**
 * 判定**几本**台账一起（提交前那把尺子的主判定）。
 *
 * 入参：
 *   · ledgers —— [{ path, headHasFile, headText, stagedText }]
 *   · message —— 提交信息全文（**可为 null** ⇒ ⇒ 没人能声明 ⇒ ⇒ 全部未声明）
 *
 * 返回 { violation, note }：
 *   · violation 为 null ⇒ ⇒ 放行；
 *   · 否则 violation = { lost, undeclared, declared, lostCount }
 *     （undeclared 非空 ⇒ ⇒ 真违规；全空 ⇒ ⇒ 都被声明过 ⇒ ⇒ 合法退役）。
 */
export function checkLedgersShrunk({ ledgers, message = null }) {
  const lost = [];
  const notes = [];
  for (const L of ledgers || []) {
    const res = checkLedgerShrunk({
      headHasFile: L.headHasFile,
      headText: L.headText,
      stagedText: L.stagedText,
    });
    if (res.violation) {
      for (const l of res.violation.lost) lost.push({ ...l, ledger: L.path });
    } else if (res.note) {
      notes.push(L.path + '：' + res.note);
    }
  }
  if (lost.length === 0) {
    return { violation: null, note: notes.join(' ｜ ') || '台账没有少任何身份 ⇒ ⇒ 放行' };
  }
  const { undeclared, declared } = judgeLedgerLoss({ lost, message });
  return {
    violation: { lost, undeclared, declared, lostCount: lost.length },
    note: '',
  };
}
