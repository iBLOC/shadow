/**
 * 台账「**条目正文**」那一层 —— 两把尺子共用的判据（2026-11-11 抽）。
 *
 * ## 它是什么
 * 台账不是一整块文本，它是**若干条**。这一层只回答一件事：
 * **「某一份台账文本里，每一条的正文逐字是什么？」**
 * 形状：**条正文 ＝ 从该条的 `**Updated**:` 行到下一条的 `**Updated**:` 行**（尾部空行裁掉）**。
 *
 * ## 为什么它住在**自己的文件**里
 * ⚠️ **两把尺子判的是同一族**：
 *   · `scripts/lib/index-revert.mjs`（**暂存面**那把）—— 提交前：暂存区相对 HEAD 有没有静悄悄回退
 *   · `scripts/lib/commit-revert.mjs`（**提交面**那把）—— 提交后：历史里有没有静悄悄回退
 * ⇒ ⇒ 两边都要判「**某一条台账条目的正文 == 它历史上逐字相同的那一版**」⇒ ⇒
 * ⇒ ⇒ **「台账一条怎么切」必须只有一份** ⇒ ⇒ 否则迟早漂（一个裁尾部空行、一个不裁
 * ⇒ ⇒ ⇒ 同一族两种结论 ⇒ ⇒ 那道闸就不可信）。
 * ⇒ ⇒ 而它原来住在**暂存面那把的文件里** ⇒ ⇒ 提交面那把要接同一份判据 ⇒ ⇒ 就得动在飞面
 * ⇒ ⇒ ⇒ **共享的东西必须住在自己的文件里** ⇒ ⇒ 与「谁在飞」无关。
 *
 * ## 换行归一（⚠️ 硬需求）
 * Windows 上工作树是 CRLF、blob 里是 LF ⇒ ⇒ 不归一 ⇒ ⇒ 同一份内容在两个面上**逐字不等**
 * ⇒ ⇒ 「这条正文 == 历史上那一版」的比较**永远不成立** ⇒ ⇒ 那一档**恒不触发**
 * ⇒ ⇒ 而且**自检抓不到它**（夹具在同一台机器上生成 ⇒ ⇒ 两面同形）⇒ ⇒ 真形状必须在另一个面上造。
 */
import { OWN_CLAIM } from './ledger-codepoints.mjs';

export function normalizeEol(text) {
  return String(text == null ? '' : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * 一行台账条目的形状 —— **两种标题形状都认**。
 *
 * ⚠️ **父仓与移动端／桌面端的冒号位置不一样**（官方码位判据 `scripts/lib/ledger-codepoints.mjs`
 *    逐字记着这一点）：
 *   · 父仓：`\*\*Updated\*\*: 2026-11-08 (㐃 **…`（冒号在加粗**外**）
 *   · 移动端／桌面端：`\*\*Updated:\*\* 2026-11-08 (㐃 **…`（冒号在加粗**内**）
 * ⇒ ⇒ 原来这里只认父仓那一种 ⇒ ⇒ **移动端／桌面端两本账本一条都切不出来**
 * ⇒ ⇒ 「条目级」那一档在它们身上**恒不触发** ⇒ ⇒ **静默的射程缺口**。
 * ⇒ ⇒ 官方码位判据自己用的是**合并形状**（`^\*\*Updated(?::)?\*\*:?\s*[12]\d{3}-…`）
 * ⇒ ⇒ 这里与它**对齐** ⇒ ⇒ 两处判据不许各认各的。
 */
export const ENTRY_HEADER_RE = /^\*\*Updated(?::)?\*\*:?\s+\S+\s+\((.)\s+\*\*/;
export const ENTRY_HEADER_RE_G = new RegExp(ENTRY_HEADER_RE.source, 'gm');

/** 台账条目的**符号**集合。 */
export function ledgerSymbols(text) {
  const out = new Set();
  for (const m of normalizeEol(text).matchAll(ENTRY_HEADER_RE_G)) out.add(m[1]);
  return out;
}

/**
 * 台账**条目正文**（按符号分块）—— 返回 `Map<符号, 正文逐字>`。
 *
 * ⚠️ **尾部空行必须裁掉** ⇒ ⇒ 否则「在两条之间插一条新条目」会把**前一条**的正文切短
 *   ⇒ ⇒ 制造假阳性（台账的惯例是**往顶上插** ⇒ ⇒ 前一条的正文不受影响）。
 * ⚠️ 同一符号出现多次 ⇒ ⇒ 取**第一次**（先说的先得）。
 */
export function ledgerEntries(text) {
  const lines = normalizeEol(text).split('\n');
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(ENTRY_HEADER_RE);
    if (m) starts.push({ sym: m[1], line: i });
  }
  const out = new Map();
  for (let k = 0; k < starts.length; k++) {
    const sym = starts[k].sym;
    if (out.has(sym)) continue;
    const from = starts[k].line;
    const to = k + 1 < starts.length ? starts[k + 1].line : lines.length;
    let end = to;
    while (end > from && lines[end - 1].trim() === '') end--;
    out.set(sym, lines.slice(from, end).join('\n'));
  }
  return out;
}

/**
 * **条目级回退的收窄条件** —— **面无关**的那一条（2026-11-11 抽）。
 * ============================================================================
 *
 * ## 它是什么
 * 一句话：**「从【from】退回【to】」这一族里，只有当【from】**真的含有**【to】没有的行时，
 * 才算「被退回」；否则那是**合法演进**（去重／回填旧内容）。**
 *
 * ## 为什么它必须**面无关**
 * ⚠️ **同一族的收窄条件，两面拿得到的东西不一样**（这是 2026-11-11 兄弟会话提的问题）：
 *   · **提交面**（`commit-revert.mjs`）—— 事件里有「A」＝ B 的父链上最近改过该文件的提交
 *     ⇒ ⇒ 「A 的增量」拿得到 ⇒ ⇒ 收窄条件天然可判；
 *   · **暂存面**（`index-revert.mjs` 的 R5）—— **没有「A」这个对象**
 *     ⇒ ⇒ 若把条件写成「A 真的引入过新行」⇒ ⇒ 那一条在暂存面**落进「判不了」那一格**。
 * ⇒ ⇒ **解法不是给两面各写一条判据（那会漂），而是把条件改写成面无关的形状。**
 *
 * ## 面无关的写法
 * 把「A 的增量」换成「**退回前的那一版 vs 被退回到的那一版**」：
 *   · 提交面：`from` ＝ A 的那一版（退回事件里的 A），`to` ＝ A^ 的那一版；
 *   · 暂存面：`from` ＝ **HEAD** 的那一版（暂存面拿得到，且逐字就在判据手里），
 *     `to` ＝ 历史上被匹配到的那一版。
 * ⇒ ⇒ **两面都判得了 ⇒ ⇒ 不落「判不了」那一格** ⇒ ⇒ 而且**同一份实现** ⇒ ⇒ 不会两处漂。
 *
 * ## 为什么这一条**必须**成立（真历史实测，不是推的）
 * 真样本 `0ab9bec`（**合法去重**）—— A 把同一段**重复插了两份**，B 删掉一份
 * ⇒ ⇒ 这一条的正文**逐字**变回 A 之前的版本 ⇒ ⇒ 「逐字等于旧版」这一条**单独**会误判红
 * ⇒ ⇒ 而那一笔**一行新内容都没引入**（行集合一模一样，只是份数变了）
 * ⇒ ⇒ ⇒ **判据要问「退回前的那一版到底有没有多出来的东西」，而不只是「是不是回到了旧版」**。
 *
 * ⚠️ **归一**：行比较一律 `trimEnd()` 后去空行 ⇒ ⇒ Windows 上工作树是 CRLF、blob 里是 LF
 *   ⇒ ⇒ 不归一 ⇒ ⇒ 同一份内容在两个面上逐字不等 ⇒ ⇒ 这一档**恒不触发**。
 */
export function entryContentLines(body) {
  return String(body == null ? '' : body)
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');
}

/** 这一条在【from】里比【to】**多出来的行**（行集合，去掉空白行）。 */
export function entryIntroducedLines(fromBody, toBody) {
  const to = new Set(entryContentLines(toBody));
  return entryContentLines(fromBody).filter((l) => !to.has(l));
}

/**
 * **收窄条件**（面无关）：`from` ＝ 退回**前**的那一版，`to` ＝ 被退回到的那一版。
 * 返回 true ＝ 这一族**够格**判红；false ＝ 合法演进（去重等）⇒ ⇒ 留在提示层。
 *
 * ⚠️ **两个面传进来的【from】来源不同，但形状一样** —— 这就是「面无关」的含义：
 *   · 提交面：`entryRevertNarrowing(tAfter, tBefore)`（A 的版本 vs A^ 的版本）；
 *   · 暂存面：`entryRevertNarrowing(headBody, oldBody)`（HEAD 的版本 vs 历史上那一版）。
 */
export function entryRevertNarrowing(fromBody, toBody) {
  return entryIntroducedLines(fromBody, toBody).length > 0;
}

/** 台账面（符号不许在暂存面里凭空消失）。 */
export const LEDGER_PATHS = [
  'AGENTS.md',
  'shadow-mobile/AGENTS.md',
  'shadow-desktop/AGENTS.md',
];

/** 条目级豁免登记（要把某条退回旧版时，必须在这里写清为什么）。 */
export const LEDGER_ENTRY_EXEMPTIONS = [
  // { ledger: 'AGENTS.md', symbol: '㓵', why: '…' }
];

/** 条目级豁免查表。 */
export function isEntryExempt(ledger, symbol) {
  return LEDGER_ENTRY_EXEMPTIONS.some(e => e && e.ledger === ledger && e.symbol === symbol);
}

/* ============================================================================
 * ⚠️ **兼容头形**（2026-12-26 那一刀加）—— **只加新导出；既有导出一个字未改**
 * ============================================================================
 *
 * ## 它治的是什么
 *
 * 家族闸的条目头形状是 `**Updated**`（带加粗标记）⇒ ⇒ 而 **neuron 仓**的台账条目头是
 * `Updated 2026-12-24 (**…`（**没有加粗标记**）⇒ ⇒ 官方口径在那一本账上**只数得出 1 条**
 * （2026-12-26 实测：官方 **1** ／ 兼容 **19**〔本地工作副本〕· **24**〔远端 master〕）
 * ⇒ ⇒ 判定**偏宽松**（那一本账上的条目级判据几乎全不触发）。
 *
 * ## 为什么**不**去放宽 `ENTRY_HEADER_RE`
 *
 * ⚠️ `ENTRY_HEADER_RE` 是**既有闸**（暂存面／提交面那两把回退闸 ＋ 收窄闸）共用的判据
 * ⇒ ⇒ 改它 ⇒ ⇒ 既有闸的判定**就地变了** ⇒ ⇒ 那不是「兼容扩展」，那是「改闸」
 * ⇒ ⇒ 而且会**静悄悄**改掉别的刀留下的读数。
 * ⇒ ⇒ 所以这里**另开**一个导出（`…_COMPAT`）⇒ ⇒ **既有闸一个字未动**。
 *
 * ## 兼容口径要额外做的那一步
 *
 * · `**Updated**: 2026-11-08 (㐃 **…`   ← 父仓（冒号在加粗**外**）
 * · `**Updated:** 2026-11-08 (㐃 **…`   ← 移动端／桌面端（冒号在加粗**内**）
 * · `Updated 2026-12-24 (**「…」…`     ← **neuron**（**无加粗标记**；且**头里没有方块字**）
 *
 * ⇒ ⇒ 第三种形状里**方块字不在标题上** ⇒ ⇒ 它的码位**只能从正文里那句**
 *   「本条占 U+XXXX（glyph）」取 ⇒ ⇒ 这就是兼容口径要额外做的一步。
 *
 * ⚠️ **本块只被「跨机占号预检」那把读数工具用** ⇒ ⇒ **既有闸不碰它** ⇒ ⇒ 零影响。
 */

/** 兼容头形：**三种**都认（加粗 ／ 冒号在加粗内 ／ 无加粗标记）。 */
export const ENTRY_HEADER_RE_COMPAT =
  /^\*{0,2}Updated(?::)?\*{0,2}:?\s+[12]\d{3}-\d{2}-\d{2}\s+\(/;
export const ENTRY_HEADER_RE_COMPAT_G = new RegExp(ENTRY_HEADER_RE_COMPAT.source, 'gm');

/** 兼容头形里**带方块字**的那一种（`(㐃 **`）—— ⇒ ⇒ 官方口径那种形状。 */
export const ENTRY_HEADER_RE_COMPAT_CIRCLED =
  /^\*{0,2}Updated(?::)?\*{0,2}:?\s+[12]\d{3}-\d{2}-\d{2}\s+\(([^\s(*]) \*\*/;

/**
 * 台账**条目正文**（**兼容口径**）—— 返回 `Map<键, 正文逐字>`。
 *
 * ⚠️ **键的形状**：标题里**有**方块字 ⇒ ⇒ 键＝那个**字形**（与官方口径同）；
 *   标题里**没有**（neuron 那种）⇒ ⇒ 键＝正文里那句「本条占 U+XXXX」的**十六进制**；
 *   两者都没有 ⇒ ⇒ 键＝`#<序号>`（**无圈码条目**，官方口径按 R5 归那一类）。
 *
 * @param {string} text
 */
export function ledgerEntriesCompat(text) {
  const lines = normalizeEol(text).split('\n');
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    if (!ENTRY_HEADER_RE_COMPAT.test(lines[i])) continue;
    const circled = lines[i].match(ENTRY_HEADER_RE_COMPAT_CIRCLED);
    starts.push({ sym: circled ? circled[1] : null, line: i });
  }
  const out = new Map();
  for (let k = 0; k < starts.length; k++) {
    const from = starts[k].line;
    const to = k + 1 < starts.length ? starts[k + 1].line : lines.length;
    let end = to;
    while (end > from && lines[end - 1].trim() === '') end--;
    const body = lines.slice(from, end).join('\n');
    let sym = starts[k].sym;
    if (!sym) {
      OWN_CLAIM.lastIndex = 0;
      const m = OWN_CLAIM.exec(body);
      if (m) sym = m[1].toUpperCase();
    }
    const key = sym || ('#' + (k + 1));
    if (out.has(key)) continue;
    out.set(key, body);
  }
  return out;
}

/**
 * 台账**条目起点**（**兼容口径**）—— 返回 `[{line, sym}]`（**逐头行数，不按符号去重**）。
 *
 * ⚠️ **为什么要另给这一份**：`ledgerEntriesCompat` 返回的是 `Map` ⇒ ⇒ **同符号的两条会并成一条**
 *   ⇒ ⇒ 「条目条数」那个读数会**偏小** ⇒ ⇒ 而官方口径那份（`extractEntries`）是**逐头行**数的
 *   ⇒ ⇒ 两边**不同粒度**就没法比 ⇒ ⇒ 这里给一份**同粒度**的（数头行）。
 */
export function ledgerEntryStartsCompat(text) {
  const lines = normalizeEol(text).split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!ENTRY_HEADER_RE_COMPAT.test(lines[i])) continue;
    const circled = lines[i].match(ENTRY_HEADER_RE_COMPAT_CIRCLED);
    out.push({ line: i + 1, sym: circled ? circled[1] : null });
  }
  return out;
}

/**
 * 台账**声明的码位**（**兼容口径**）—— 返回十六进制**码位串**集合。
 *
 * ⚠️ 与官方 `declaredCodepoints` 的差别：官方那份靠**标题里的方块字**取码位
 *   ⇒ ⇒ 在 neuron 那种「头里没有方块字」的账本上**取不到** ⇒ ⇒ 兼容口径**从正文那句
 *   「本条占 U+XXXX」取** ⇒ ⇒ 两份口径在那一本账上给出**不同的读数**（这一格是本刀的实测点）。
 */
export function ledgerCodepointsCompat(text) {
  const out = new Set();
  for (const [key] of ledgerEntriesCompat(text)) {
    if (!key || key.startsWith('#')) continue;
    if (/^[0-9A-F]{4,6}$/.test(key)) out.add(key.toUpperCase());
  }
  return out;
}

