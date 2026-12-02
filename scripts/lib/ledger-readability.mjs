/**
 * 「台账可读性」的判据（纯函数，无 I/O）
 * ============================================================================
 *
 * ## 它守什么
 *
 * 2026-12-01 三次实测事故（同一个族，三种形态）：
 *
 *   ① **整份压扁** —— 父仓 AGENTS.md 被并发会话整份覆写，从 **590 条**压成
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
 * ## 四条判据
 *
 *   R1 **单行条目**：一条条目的**正文**必须**跨行**（标题行独占一行 ⇒ ⇒
 *      正文另起行）⇒ ⇒ 形态 ③ 会在这一条上红。
 *   R2 **段落被逗号替代**：段落之间的分隔必须是**换行** ⇒ ⇒ 不许用
 *      连续 ASCII 逗号顶替 ⇒ ⇒ 形态 ③ 的直接指纹。
 *   R3 **正文不许悬空**：每条条目的正文里**至少要有一个独占行首的段落
 *      标记行**（① ② ③ … 或全角空格缩进的 ❶ ❷ ❸ …）⇒ ⇒ 「标题行
 *      ＋ 一整段正文挤在一行」不许过。
 *
 * ## ⚠️ R6 的两处真撞（2026-12-02 第二刀）
 *
 *   ❸ **拿整份台账的切分器去切一行 diff 片段 ⇒ ⇒ 一条都扫不到**
 *      —— entryBodies 是按「**整份台账**的结构」切条目的 ⇒ ⇒ 喂它
 *      **一行** ⇒ ⇒ 它切不出条目 ⇒ ⇒ cp 为 null ⇒ ⇒ 整趟历史扫描
 *      **静悄悄扫了个空** ⇒ ⇒ 闸报「零违规」⇒ ⇒ **尺子失灵**
 *      ⇒ ⇒ 改用**标题行正则**直接取圈码。
 *   ❹ **豁免集与事件的码位形状必须同款**（**这一族第三次**）
 *      —— 豁免集那边算出的是**带前缀**的（'U+3422'）⇒ ⇒ 事件那边是
 *      **裸**的（'3422'）⇒ ⇒ 指纹必然不符 ⇒ ⇒ 闸报「判不了」（退出码 2）
 *      ⇒ ⇒ 而实情是「豁免集没问题」⇒ ⇒ 白白卡住整道闸
 *      ⇒ ⇒ 判据里统一归一（去 U+ 前缀）。
 *
 * ## ⚠️ R5 的两处真撞（这一刀自己踩出来的，两个都是「尺子失灵」）
 *
 *   ❶ **参照系用静止的历史切片 ⇒ ⇒ 新长出来的那一片天然盲**
 *      —— 第一版拿**基线 commit（b26af295）**当参照系 ⇒ ⇒ 真文件反向
 *      验证时删掉真台账里**最新那一条**（U+394A，它在基线之后才存在）
 *      ⇒ ⇒ 闸报**零违规** ⇒ ⇒ **尺子失灵** ⇒ ⇒ 改用**提交树面（HEAD）
 *      此刻**的占位集 ⇒ ⇒ 它**永远包含**最新的那些条目。
 *   ❷ **比对的两个集合，元素的形状必须逐字同款**
 *      —— 参照集与占位集里是**裸十六进制**（'394A'）⇒ ⇒ 而承接集算出来
 *      的是**带前缀**的（'U+394A'）⇒ ⇒ 两边**永不相等** ⇒ ⇒ 承接
 *      **永远放行不了** ⇒ ⇒ 真文件反向验证（删一条 ＋ 写一句「承 U+394A
 *      条」）**仍然判红** ⇒ ⇒ 尺子没按设计工作 ⇒ ⇒ 判据里统一归一。
 *   R4 **整本不许塌**：**工作树面**的条目数相对**提交树面**塌了 ⇒ ⇒
 *      形态 ① 那一格（**数量塌陷**）⇒ ⇒ 详见下面那一节的取证。
 *   R5 **被删的那条**：**参照系（提交树面）占着的码位，如今这个面不占**
 *      ⇒ ⇒ **按码位身份逐条点名**（不是比数量）⇒ ⇒ 形态 ② 那一格
 *      ⇒ ⇒ 「被别条承接」的合法续作放行 ⇒ ⇒ 详见下面那一节的取证。
 *   R6 **提交面已经删掉的那一条**：**回放历史** ⇒ ⇒ 某笔提交把某条
 *      **整条删掉**（占位 ≥1 → 0）⇒ ⇒ 那一格 R5 **看不见**（参照系里
 *      也没有它）⇒ ⇒ 「**删除台账条目 <符号>」**声明过 ⇒ ⇒ 合法退役
 *      ⇒ ⇒ 放行。
 *
 * ## ⚠️ R4 的口径：**比例**，不是绝对数
 *
 * ⚠️⚠️ **「条目退役」是合法演进** —— 提交面回退闸明确把「B 把那一条删掉」
 * 划在射程**之外**（否则闸恒红）⇒ ⇒ 所以「条目数少了」**本身不是病**。
 *
 * ⇒ ⇒ 实测（父仓最近 40 次提交）：合法演进最多一次掉 **5 条**（676→681 那批
 * 里掉 5，其余各掉 1）⇒ ⇒ 而形态 ① 是 **683 → 9（掉 674）**。
 *
 * ⇒ ⇒ 所以判据用**比例**：掉到 **50% 以下**（即少于一半）⇒ ⇒ 判红
 * ⇒ ⇒ 合法退役（掉 1～5 条 ⇒ 掉幅 < 2%）**碰不到它** ⇒ ⇒ 闸不会恒红。
 *
 * ## ⚠️ 为什么 R4 必须判**工作树面**
 *
 * ⚠️⚠️ **实测出来的盲区**（2026-12-01，本机的真形状）：
 *   把工作树面的父仓台账压成 **1 条**（**不进暂存区**）⇒ ⇒
 *     · 提交前闸（check-precommit-hook.mjs）⇒ ⇒ **EXIT=0**
 *       （它判的是「**暂存面** vs HEAD」⇒ ⇒ 这一笔没动暂存区 ⇒ ⇒ 不判）；
 *     · 暂存面回退闸（check-index-revert.mjs）⇒ ⇒ **看不见**（同因）；
 *     · 提交面回退闸 ⇒ ⇒ 只扫**历史**⇒ ⇒ 这一笔还没进历史 ⇒ ⇒ 看不见；
 *     · 码位闸 ⇒ ⇒ **41 条红**（靠「移动端枚举指向父仓旧号」**间接**逮到
 *       ⇒ ⇒ 若那批枚举恰好不引用被压掉的那几条 ⇒ ⇒ 它一条都红不了）。
 *   ⇒ ⇒ **「工作树面」那一格没有任何闸在看** ⇒ ⇒ 而那正是并发会话覆写
 *   ⇒ ⇒ **发生的地方**（工作树）⇒ ⇒ 这一格必须补。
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
export const RULE_COUNT = 6;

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

/**
 * ⚠️ R4 的阈值 —— **掉到 50% 以下**才判红。
 *
 * ⚠️ 为什么不是「少一条就红」：**条目退役是合法演进**（提交面回退闸明确
 * 把它划在射程之外）⇒ ⇒ 实测合法演进最多一次掉 5 条（掉幅 < 2%）
 * ⇒ ⇒ 而事故是 683 → 9（掉 99%）⇒ ⇒ 50% 这一刀把两者分得很开。
 */
export const COLLAPSE_RATIO = 0.5;

/** 段落标记行（独占行首）：① ② ③ … ／ 全角空格缩进的 ❶ ❷ ❸ … */
const PARA_LINE = /^[\u2460-\u2469\u246a-\u2473]/;
const PARA_LINE_INDENT = /^\u3000[\u2776-\u277f]/;

/** 连续的 ASCII 逗号（≥2 个）—— 段落被逗号顶替的指纹。 */
const COMMA_RUN = /,{2,}/;

/**
 * **台账条目标题行的形状** —— 与账本库同款（两种锚形状都认）。
 * ⚠️ R6 的历史扫描要用它从**单行 diff 片段**里取圈码 ⇒ ⇒ 不能拿
 *   entryBodies 切（那是按整份台账的结构切的 ⇒ ⇒ 喂一行切不出来 ⇒ ⇒
 *   一条都扫不到 ⇒ ⇒ 尺子失灵）。
 */
export const HEADER_LINE_RE =
  /^\*\*Updated(?::)?\*\*:?\s*[12]\d{3}-\d{2}-\d{2}\s+\(([^\s(]) \*\*/;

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
 * @returns {{cp: string|null, head: string, bodyLines: string[], startLine: number, endLine: number}[]}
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
 * @param {{exempt?: string[], counts?: {worktree: {name: string, count: number}[], commit: {name: string, count: number}[]}}} opts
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

  // R5 —— 被删的那条（**按码位身份逐条点名**，不按条目数）
  //
  // ⚠️⚠️ **为什么 R4 碰不到这一格**：R4 比的是**条目数** ⇒ ⇒ 一条被删 ⇒
  //   只掉 1 ⇒ ⇒ 掉幅 < 50% ⇒ ⇒ R4 **不红** ⇒ ⇒ 这一格必须**另立**。
  //
  // ⚠️⚠️ **参照系＝「提交树面（HEAD）」，不是固定基线** —— 这一刀自己
  //   踩出来的（2026-12-02 真文件反向验证）：
  //   第一版拿**基线 commit（b26af295）**当参照系 ⇒ ⇒ 反向验证时把真
  //   台账里**最新那一条**（U+394A）删掉 ⇒ ⇒ 闸报**零违规** ⇒ ⇒
  //   **尺子失灵** ⇒ ⇒ 查出来：那条是**基线之后**才有的（基线父仓只有
  //   215 条 ⇒ ⇒ U+394A 不在其中）⇒ ⇒ **基线看不见它**。
  //   ⇒ ⇒ 参照系必须是「**提交树面此刻占着的码位**」⇒ ⇒ 它**永远包含**
  //   最新的那些条目 ⇒ ⇒ 删哪一条都看得见。
  //   ⚠️ 通形：**参照系要覆盖「参照系之后才长出来的东西」** ⇒ ⇒ 拿一个
  //   **静止的历史切片**当参照系 ⇒ ⇒ 新长出来的那一片**天然盲**。
  //
  // ⚠️ **口径＝「提交树面占过的码位，如今这个面里不占」** ⇒ ⇒ 逐条点名
  //   （不是数量）⇒ ⇒ 掉 1 条也照样红 ⇒ ⇒ 这正是形态 ② 那一格。
  //
  // ⚠️ **「合法退役」怎么表达**：一条被删掉但**被别条承接**（正文里写着
  //   「承 U+XXXX 条」／「承 某某 条」）⇒ ⇒ 那是**续作**（这条的结论
  //   被下一条继承并写在新条目里）⇒ ⇒ 合法 ⇒ ⇒ 不红。
  //   ⚠️ 实测：真历史里「曾占位、如今查无此条」共 **2 枚**
  //   （U+3422／U+37B1）⇒ ⇒ **两条都被承接**（都有「承 … 条」的引用）
  //   ⇒ ⇒ 「承接」这个形状是**真账本里已有的**形状，不是本刀新造的。
  if (opts.referenceOccupied && opts.occupied) {
    // ⚠️⚠️ **码位形状必须统一**（这一刀自己踩出来的）：三条集合里的码位
    //   一律是**裸十六进制**（'394A'）⇒ ⇒ 而「承接集」那边算出来的是
    //   **带前缀**的（'U+394A'）⇒ ⇒ 第一版两边**永不相等** ⇒ ⇒
    //   ⇒ 承接**永远放行不了** ⇒ ⇒ 真文件反向验证（删一条 + 写一句
    //   「承 U+394A 条」）仍然判红 ⇒ ⇒ **尺子没按设计工作**。
    //   ⚠️ 通形：**比对的两个集合，元素的形状必须逐字同款** ⇒ ⇒
    //   ⇒ 「一个带前缀、一个不带」这种差，在集合里是**静默的**。
    const norm = (x) => String(x).toUpperCase().replace(/^U\+/, '');
    const base = new Set((opts.referenceOccupied || []).map(norm));
    const occ = new Set((opts.occupied || []).map(norm));
    const carried = new Set((opts.inherited || []).map(norm));
    const lost = [...base].filter((cp) => !occ.has(cp)).sort();
    for (const cp of lost) {
      if (carried.has(cp)) continue; // 被别条承接 ⇒ ⇒ 合法续作 ⇒ ⇒ 不红
      add('R5', opts.faceName || '跨面', cp,
        '这一条（**码位 ' + cp + '**）在**提交树面（HEAD）**上**占着位**' +
        '（有条目）⇒ ⇒ ' +
        '如今**这个面里查无此条** ⇒ ⇒ 它被**整条删掉**了 ⇒ ⇒ ' +
        '整本数量只掉 1 ⇒ ⇒ **R4（比数量、掉幅 < 50%）碰不到** ⇒ ⇒ ' +
        '这一格就是它 ⇒ ⇒ 要么它被别条**承接**（正文里写「承 … 条」），' +
        '要么它**没有**——⇒ ⇒ 后者就是「整条丢失」那一族（失败长得像成功）');
    }
  }

  // R6 —— 提交面**已经**删掉的那一条（**判删除事件本身**）
  //
  // ⚠️⚠️ **为什么 R5 看不见这一格**：R5 的参照系是**提交树面（HEAD）此刻**
  //   占着的码位 ⇒ ⇒ 一条若**已经进了历史**（被某笔提交删掉了）⇒ ⇒
  //   参照系里**也没有它** ⇒ ⇒ 差集为空 ⇒ ⇒ R5 **不红** ⇒ ⇒ 那一格
  //   只能靠「引用悬空」**间接**逮到 ⇒ ⇒ 而那条若没人引用 ⇒ ⇒ 闸报零违规。
  //
  // ⚠️⚠️ **口径＝「判删除事件」，不是「判事后有没有承接」** —— 这一刀
  //   取证出来的（2026-12-02 真历史逐笔量）：
  //   · 真历史里**占位归零且从未回来**的条目共 **2 枚**
  //     （U+3422 于 ⟪e96b5650⟫、U+37B1 于 ⟪4d7398e7⟫）；
  //   · 两笔的形态**都是**「旧条整条删掉 ＋ 同一笔里写进继任者」；
  //   · ⚠️ 但**继任者正文里写的不是「承 U+37B1 条」**（写的是别的条）
  //     ⇒ ⇒ 「事后承接」这个口径**认不出**它们 ⇒ ⇒ 若拿它当判据 ⇒ ⇒
  //     **合法退役会被误判成事故**（误指控）。
  //   ⇒ ⇒ 所以 R6 判的是**那一笔提交做了什么**：某条从占位 ≥1 掉到 **0**
  //   ⇒ ⇒ 那一条**被整条删掉了** ⇒ ⇒ 这一格必须有人负责。
  //
  // ⚠️ **「删重复副本」不是整条删除** —— 实测 ⟪243060ee⟫ 那笔掉 3 条，
  //   但每条都是 **2 → 1**（同码位还有一份占着）⇒ ⇒ 那只是**去重**
  //   ⇒ ⇒ 判据只看 **1 → 0**（占位归零）⇒ ⇒ 去重碰不到它。
  //
  // ⚠️ **豁免**：合法退役要有机器可读的凭据 ⇒ ⇒ 「**这一笔提交自己
  //   声明了它删的是哪一条**」（提交信息里点名那个码位）⇒ ⇒ 放行。
  //   ⚠️ 为什么不认「事后承接」：见上面 ⇒ ⇒ 那会误指控合法退役。
  //   ⚠️ 豁免集**钉基线 commit 的历史事实 ＋ 钉指纹** ⇒ ⇒ 改它＝改代码。
  if (opts.deletionEvents) {
    for (const ev of opts.deletionEvents || []) {
      // ⚠️ **码位形状统一归一**（去 U+ 前缀 ⇒ ⇒ 两边可比 ⇒ ⇒ 这一刀第三次
      //   踩「两边形状不同」那一族：豁免集那边是带前缀的、事件那边是裸的
      //   ⇒ ⇒ 豁免**永远放行不了** ⇒ ⇒ 合法退役会被误判成事故）。
      const cp = String(ev.cp || '').toUpperCase().replace(/^U\+/, '');
      if (!cp) continue;
      if (exempt.has('deleted:' + cp)) continue; // 基线上的合法退役 ⇒ ⇒ 放行
      if (ev.declared) continue; // 那一笔自己声明了 ⇒ ⇒ 合法退役
      add('R6', ev.ledger || '父仓', cp,
        '提交 ⟪' + String(ev.sha || '').slice(0, 7) + '⟫ 把这一条（**码位 ' + cp +
        '**）**整条删掉了**（占位 ' + ev.from + ' → 0）⇒ ⇒ ' +
        '它**已经进了历史** ⇒ ⇒ R5（参照系＝提交树面此刻）**看不见它** ⇒ ⇒ ' +
        '这一格没有任何别的闸在看 ⇒ ⇒ 要么那一笔**声明**了它在删哪一条' +
        '（合法退役），要么它**是事故**（失败长得像成功）');
    }
  }

  // R4 —— 整本不许塌（工作树面 vs 提交树面）
  if (opts.counts && opts.counts.worktree && opts.counts.commit) {
    const wt = new Map((opts.counts.worktree || []).map((x) => [x.name, x.count]));
    const cm = new Map((opts.counts.commit || []).map((x) => [x.name, x.count]));
    for (const [name, wtCount] of wt) {
      const cmCount = cm.get(name);
      if (typeof cmCount !== 'number' || cmCount <= 0) continue; // 没有可比基线 ⇒ ⇒ 不判
      if (wtCount >= cmCount) continue; // 持平或变多 ⇒ ⇒ 合法演进
      const ratio = wtCount / cmCount;
      if (ratio >= COLLAPSE_RATIO) continue; // 掉幅 < 50% ⇒ ⇒ 合法退役那一档
      add('R4', name, null,
        '工作树面**只 ' + wtCount + ' 条**，提交树面有 **' + cmCount + ' 条**（' +
        Math.round((1 - ratio) * 100) + '% 塌了）⇒ ⇒ 整本被顶掉了 ⇒ ⇒ ' +
        '这一格没有任何别的闸在看（提交前闸只看暂存面／暂存面回退闸同因／' +
        '提交面回退闸只扫历史）⇒ ⇒ 并发会话整份覆写了共享台账？');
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
