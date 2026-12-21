#!/usr/bin/env node
/**
 * 端脑残留闸 —— **注册表**（只有数据）
 * ============================================================================
 *
 * ⚠️ **判据（算法）不在这里** ⇒ 在 ./endbrain-residue.mjs。
 *    这里只有**数据**：扫哪些面、哪些形态是史证、哪些字样是契约、哪些端口必须留。
 *
 * ── 为什么要有这道闸（2026-12-15 的实测）──────────────────────────────
 * 用户问：「端脑都清理了，怎么还判断端脑还在不在跑？」
 * ⇒ ⇒ 实测的答案是：**「端脑」二字没有任何一道闸在盯** ⇒ ⇒
 *   scripts/lib/legacy-residue.mjs:71 的判据本体是 CORTEX_RE = /cortex/i
 *   ⇒ ⇒ 它盯 cortex，**不盯 telencephalon，也不盯「端脑」二字**。
 * ⇒ ⇒ 于是「清理完了」这件事**没有任何自动化证据** ⇒ ⇒ 只能靠人记得。
 * ⇒ ⇒ 这道闸把那条证据补上。
 *
 * ── 扫描面（六个代码面 ＋ 闸家族）──────────────────────────────────────
 * ⚠️ **只扫运行时代码面**，不扫 docs/（那是决策史 ⇒ §8.4 必须留）。
 * ⚠️ **台账三本 AGENTS.md 不在面里**（家族约定：只追加不改写）。
 *
 * ── 豁免表的纪律 ──────────────────────────────────────────────────────
 * 每一条豁免都必须带：**为什么留**（why）＋ **什么时候撤**（until）。
 * ⚠️ 没有到期条件的豁免＝永久白名单＝尺子会失明 ⇒ ⇒ 不许写。
 */

import { R1_STRING_LEDGER, R1_COMMENT_LEDGER } from './endbrain-residue-ledger.mjs';

/**
 * **判据族数**（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。
 *
 * ⚠️ **2026-12-15：4 ⇒ 6** —— 本刀新增两族：
 *   · **R5 用户可见文案面**（i18n / l10n / 生成物 / 落地页）⇒ ⇒ **零容忍**；
 *   · **R6 文档现状真相源面**（README / ARCHITECTURE / INDEX …）⇒ ⇒ 只许**史证词形**。
 * ⚠️ **R4 的性质变了**（族数不变）：原来是「名义委托」给落地页闸的 P12
 *   ⇒ ⇒ 在本闸里**恒真**（它自己从不判）⇒ ⇒ 现在**直接调 P12 的判据本体**
 *   ⇒ ⇒ 真判（改坏落地页那一格 ⇒ ⇒ 本闸当场红）。
 */
/**
 * ⚠️ **2026-12-21：6 ⇒ 7** —— 本刀新增 **R7 英文 `endbrain` 标识符族**：
 *   · **为什么必须有它**：R1 只盯**中文**「端脑」、R2 只盯 **telencephalon**
 *     ⇒ ⇒ 英文 `endbrain` 标识符（`endbrainTestUrl`／`EndbrainGate`／`ENDBRAIN_URL`）
 *     在**六族里都无人判** ⇒ ⇒ 「那一层已废除」这件事在**英文标识符层没有任何证据**。
 *   · **它抓的那一类回归**：**新写一个带 endbrain 的标识符或模块名**（不是中文措辞）
 *     ⇒ ⇒ 旧六族对它**完全失明**（连文件名都不看）。
 */
export const RULE_COUNT = 7;

/**
 * **扫描面** —— 哪些仓的哪些目录进这道闸。
 *
 * ⚠️ shadow 那一行是**本仓自己**（⇒ 根＝闸文件所在仓的根 ⇒ 换工作树也判得到）。
 * ⚠️ 兄弟仓（encephalon / synapse / neuron）**只读**判定 ⇒ ⇒ 本闸不改它们一行。
 */
export const CODE_FACES = [
  // ⚠️ **2026-12-16：客户端测试面也进面**（G7 那一刀）—— 桌面端 `tests/`（e2e／api-contract）
  //   与移动端 `test/` 此前**不在面里** ⇒ ⇒ 里面那 1449 行断言字面量谁都不判
  //   ⇒ ⇒ 「清完了」在那一族**没有证据** ⇒ ⇒ 现在进面 ⇒ ⇒ R1 对它**零容忍**。
  //   ⚠️ 判据语义**没放宽**（只加面，不松判据）⇒ ⇒ 面变大 ⇒ ⇒ 扫到的文件更多 ⇒ ⇒ 更严。
  // ⚠️ **2026-12-21 加 R7**：这一面**本来就含**移动端单测（`shadow-mobile/test`）
  //   ⇒ ⇒ 那一族里的英文标识符此前**六族全不判** ⇒ ⇒ 现在 R7 判它（代码位＋模块路径）。
  { repo: 'shadow', own: true, paths: ['shadow-desktop/src', 'shadow-desktop/src-tauri/src', 'shadow-mobile/lib', 'shadow-desktop/tests', 'shadow-mobile/test'], rules: ['R1', 'R2', 'R3', 'R7'] },
  // ⚠️ 闸家族自己**只在 R2 的面里** —— 「已退役仓的登记项」就住在
  //    scripts/lib/legacy-registry.mjs 里 ⇒ ⇒ 那条登记必须**判得到**。
  // ⚠️ **但它不在 R1 的面里**：那些文件里全是**端脑那一段的历史说明**
  //    （「端脑这一层已于 2026-12-12 废除」之类）⇒ ⇒ 那是**史证**
  //    ⇒ ⇒ 判「中文措辞」会把史证判成错 ⇒ ⇒ 尺子失明。
  { repo: 'shadow', own: true, paths: ['scripts'], gateFamily: true, rules: ['R2'] },
  // ⚠️ **2026-12-21 扩面 —— 盲区面**：这些目录此前**不在任何闸的眼里**
  //   ⇒ ⇒ 里面那 145 处残留谁都不判 ⇒ ⇒ 「清完了」没有证据。
  //   ⚠️ **判据语义没放宽**（只加面）⇒ ⇒ 面变大 ⇒ ⇒ 更严。
  //   ⚠️ **R1（中文措辞）不在这些面上**：措辞属 B1 批次 ⇒ ⇒ 本刀范围不含 ⇒ ⇒ 登记为欠账。
  { repo: 'shadow', own: true, paths: ['shadow-esp32/app'], rules: ['R2', 'R7'] },
  { repo: 'shadow', own: true, paths: ['shadow-mobile/android'], rules: ['R2', 'R7'] },
  { repo: 'shadow', own: true, paths: ['shadow-mobile/integration_test'], rules: ['R2', 'R7'] },
  { repo: 'shadow', own: true, paths: ['shadow-mobile/tool'], rules: ['R7'] },
  { repo: 'shadow', own: true, paths: ['shadow-mobile/scripts'], rules: ['R7'] },
  { repo: 'shadow', own: true, paths: ['shadow-desktop/scripts'], rules: ['R7'] },
  { repo: 'shadow', own: true, paths: ['fixtures'], rules: ['R2', 'R7'] },
  { repo: 'shadow', own: true, paths: ['.github/workflows'], rules: ['R2', 'R7'] },
  { repo: 'shadow', own: true, paths: ['benchmark'], rules: ['R2', 'R7'] },
  { repo: 'encephalon', own: false, paths: ['src'], rules: ['R1', 'R2', 'R3', 'R7'] },
  // ⚠️ **2026-12-21 加 R7**：synapse 那个**测试函数名**（src/tenant.rs 里的
  //   `the_endbrains_own_principal_shape_survives_intact`）此前**六族全不判**
  //   ⇒ ⇒ 「唯一一处活标识符残留」在闸眼里**根本不存在** ⇒ ⇒ 现在 R7 判它。
  { repo: 'synapse', own: false, paths: ['src'], rules: ['R1', 'R2', 'R3', 'R7'] },
  { repo: 'neuron', own: false, paths: ['src'], rules: ['R1', 'R2', 'R3', 'R7'] },
];

/** 源文件扩展名 → 用哪套 mask。 */
export const SOURCE_KINDS = {
  rust: ['.rs'],
  // ⚠️ Dart 走 JS 那套 mask（Dart 的注释与字符串语法同族）。
  js: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'],
  dart: ['.dart'],
  // ⚠️ **文案面**（i18n / l10n）—— JSON 的每个字面量都落在字符串位
  //   ⇒ ⇒ R1 的「字符串位登记台账」才管得到用户看得见的那批文案
  //   ⇒ ⇒ 不进面 ⇒ ⇒ 用户可见文案的新残留闸就看不见 ⇒ ⇒ 假绿。
  text: ['.json', '.arb'],
  // ⚠️ **2026-12-21 扩面**：设备端 C（esp32 固件）—— 它此前**不在任何闸的眼里**。
  c: ['.c', '.h'],
  // ⚠️ **2026-12-21 扩面**：宿主 Kotlin（移动端 Android 侧）—— 同上。
  kotlin: ['.kt', '.kts'],
  // ⚠️ **2026-12-21 扩面**：`` 行注释族（CI 的 YAML ／ 基准的 TOML ／ PowerShell ／ Kconfig 的 .conf）
  //   ⇒ ⇒ 它们要用**另一套位置视图**（hashCodeMask）⇒ ⇒ 见 lib/strip-comments.mjs。
  hash: ['.yml', '.yaml', '.toml', '.ps1', '.conf'],
};

/** 通用排除目录（生成物 / 依赖 / 缓存 ⇒ 不是源码）。 */
// ⚠️ **`.worktrees` 必须排除**（2026-12-15 补）：隔离工作树就住在本仓的
//   `.worktrees/` 下面 ⇒ ⇒ 文档面那族**从仓根走** ⇒ ⇒ 不排它 ⇒ ⇒
//   ⇒ 同一份文档会被扫两遍（而且扫的是**别的工作树**的内容）⇒ ⇒ 结论会说错。
export const EXCLUDE_DIRS = ['.git', '.worktrees', 'node_modules', 'target', 'dist', 'build', 'out', 'coverage', 'l10n_gen'];
/**
 * **R5 的面** —— **用户可见文案面**（零容忍）。
 *
 * ⚠️ **为什么单设一面（2026-12-15）**：R1 的字符串位是**逐文件登记**的
 *   ⇒ ⇒ 「用户看得见的那批文案」与「测试用例名」混在同一本台账里
 *   ⇒ ⇒ 用户把「端脑」写回 i18n 时，只要那个文件的登记数没超就**不会被判红**
 *   ⇒ ⇒ **尺子失明**。⇒ ⇒ 文案面必须**零容忍、不留豁免口**。
 * ⚠️ **面里有什么**：桌面 i18n（json）＋ 移动 l10n（arb）＋ **l10n 生成物**（dart）
 *   ＋ **落地页**（html）⇒ ⇒ 全部是**用户屏幕上的字**。
 */
export const UI_TEXT_FACES = [
  {
    repo: 'shadow',
    own: true,
    paths: [
      'shadow-desktop/src/i18n',
      'shadow-mobile/lib/l10n',
      'shadow-mobile/lib/generated/l10n',
      'landing',
    ],
    include: [/\.json$/, /\.arb$/, /\.dart$/, /\.html$/],
    rules: ['R5'],
  },
];

/**
 * **R6 的面** —— **文档现状真相源面**。
 *
 * ⚠️ **口径**：文档面有三种东西，**分家**：
 *   ① **现状真相源**（README / ARCHITECTURE / INDEX / 子仓文档）
 *      ⇒ ⇒ 读者会当成**今天的事实**⇒ ⇒ **必须清**（本面）。
 *   ② **带日期的决策/实测记录**（文件名带日期 ⇒ 史）⇒ ⇒ **不改原文**
 *      ⇒ ⇒ 改了就是把历史记录改假（端脑专项决策记录本身也在这一族里）。
 *   ③ **台账**（AGENTS.md）⇒ ⇒ 家族纪律「只追加不改写」⇒ ⇒ 不在面里。
 * ⚠️ **为什么用「排除规则」而不是逐份点名**：点名清单会腐烂
 *   （新加一份 README 就漏了）⇒ ⇒ 这里用「**排除史证族 ＋ 收其余**」。
 */
export const DOC_FACES = [
  {
    repo: 'shadow',
    own: true,
    include: [/\.md$/],
    exclude: [
      /(^|\/)AGENTS\.md$/,               // 台账 ⇒ 只追加不改写
      /\d{4}-\d{2}-\d{2}/,               // 带日期的决策/实测记录 ⇒ 史证
      /^docs\/superpowers\/(?!architecture\/INDEX\.md$)/, // 决策史档案（INDEX 单独在面里）
      /^docs\/audit-snapshots\//,
      /^benchmark\/docs\/integration-notes\//,
      // ⚠️ **G3（2026-12-16 补）**：`.local/` 是**未跟踪的台账草稿**（本机 scratch／备份）
      //   ⇒ ⇒ 它不是「读者会当成今天的事实」那一族 ⇒ ⇒ 文档面**不收它**
      //   ⇒ ⇒ 修的是「绝对违规数被草稿主导 ⇒ ⇒ 那个数不能当健康指标」这一格
      //   ⇒ ⇒（改前主检口径：违规 459456 条／源文件 2945 个，噪声几乎全来自这里）。
      //   ⚠️ **只排草稿，不排任何已跟踪文档** ⇒ ⇒ 判据语义**没放宽**。
      /(^|\/)\.local(\/|$)/,
    ],
    rules: ['R6'],
  },
];

/**
 * **R4 的面** —— 落地页（**真判**：判据本体在落地页措辞闸的 P12）。
 */
export const LANDING_FACE = {
  repo: 'shadow',
  own: true,
  path: 'landing/index.html',
  rules: ['R4'],
};

/**
 * **每族判据的最小覆盖面** —— **掏空 ⇒ ⇒ 判红**（不许静默默认绿）。
 *
 * ⚠️ **为什么需要它**：把某一族的面**删空**或把它的判据**掏成恒真**，
 *   闸会「什么都没扫到 ⇒ ⇒ 没违规 ⇒ ⇒ 绿」⇒ ⇒ **失败长得像成功**。
 *   ⇒ ⇒ 每族必须**扫到**这个数以上的单位，否则**普通跑当场红**。
 * ⚠️ **判据掏空**由**探针**管（见 lib/endbrain-residue.mjs 的 RULE_PROBES）：
 *   探针是**合成坏样本** ⇒ ⇒ 判据不咬它 ⇒ ⇒ 闸自己红。
 */
/**
 * ⚠️ **2026-12-21 加 R7** —— 最小覆盖面 **20**：
 *   ⇒ ⇒ 新面（esp32／Kotlin／integration_test／tool／scripts／fixtures／CI／benchmark）
 *   加起来是**几百个文件** ⇒ ⇒ 20 是「这一族被掏空了」的**地板线**，不是它的实际覆盖面。
 */
export const RULE_MIN_COVERAGE = { R1: 1, R2: 1, R3: 1, R4: 1, R5: 5, R6: 8, R7: 20 };


/**
 * **测试路径** ⇒ 不算「产品路径」。
 *
 * ⚠️ **为什么必须排除**：桌面端的单元测试里有 **62 处** :60080 假地址
 *   （baseUrl: 'http://127.0.0.1:60080' 之类）⇒ ⇒ 那是**夹具**，不是产品默认
 *   ⇒ ⇒ 判据若把它们算进「产品路径写死端口」⇒ ⇒ 红 62 条 ⇒ ⇒ 尺子失明。
 * ⚠️ 但**测试文件不是不看** —— 它们仍然进 R1（中文「端脑」）与 R2（telencephalon）的面。
 */
export const TEST_PATH_RE =
  /(^|[\\/])(__tests__|__mocks__|tests?|e2e|fixtures)([\\/]|$)|\.(test|spec)\.[a-z0-9]+$/i;

/**
 * **闸自己的负控夹具** —— 文件里那些 :60080 是**故意写的**（判据的牙齿）。
 *
 * ⚠️ **一处都不许动**（改了闸就没牙）⇒ ⇒ 这道新闸把它们**排除在扫描面外**。
 * ⚠️ 规则本身**不扫 scripts/**（R3 的面＝产品代码面）⇒ ⇒ 这里是把排除写明，
 *   免得将来有人把面放宽时把这批夹具扫进来 ⇒ ⇒ 新闸当场自己红。
 */
/**
 * **判据内白名单**（**G4**，2026-12-16）—— 闸的**判据族文件**里那些**必须留**的「端脑」措辞。
 * ============================================================================
 *
 * ## 为什么要有这张表（实测来的，不是拍脑袋）
 *   闸的判据族文件**自己**就带着大量「端脑」措辞 —— 因为**尺子得写得出它在量什么**
 *   （判据字面量／规则 id／允许清单／负控夹具／改名史条目）⇒ ⇒ 那些措辞是**尺子的
 *   一部分**，不是「活代码里的残留」⇒ ⇒ 但它们**长在仓里**⇒ ⇒ 谁都看得见 ⇒ ⇒
 *   「端脑还在不在」在判据族文件这一格里**永远是「在」**⇒ ⇒ 那一格的读数失真。
 *   ⇒ ⇒ 故：**逐文件登记**（每条带「为什么留」＋「什么时候撤」）⇒ ⇒ 看得见的豁免。
 *
 * ## 纪律
 *   · **只登记判据族文件**（尺子自己的文件）⇒ ⇒ 产品代码面里的「端脑」一个字都不许进这张表。
 *   · 每条必须带 **why** ＋ **until** ⇒ ⇒ 没有到期条件的豁免＝永久白名单＝尺子会失明。
 *   · **防腐烂**：登记了却已经**不再含「端脑」措辞**的文件 ⇒ ⇒ 闸当场报「这条已腐烂」
 *     ⇒ ⇒ 撤得掉，才说明这张表是活的（由 scripts/check-endbrain-residue.mjs 验）。
 *   · ⚠️ **这张表不豁免任何判定**（R1 的面仍不扫 scripts/）⇒ ⇒ 它是**账**不是**法**：
 *     「判据族文件里那些「端脑」措辞都属哪一类」被**逐条写下来**⇒ ⇒ 不再是
 *     「没人解释的一堆字」⇒ ⇒ 要不要把 R1 的面扩到 scripts/ 是**下一刀**的裁决。
 */
export const CRITERION_FAMILY_ALLOWED = [
  {
    file: 'scripts/lib/endbrain-residue.mjs',
    why: '**判据本体**（R1–R6 的判定实现 ＋ 判据探针 ＋ 假阳性词形表）—— 尺子得写得出它在量什么 ⇒ ⇒ 这些「端脑」是**判据字面量**。',
    until: '判据改口径时同步改这里（改完就重新对账）',
  },
  {
    file: 'scripts/lib/endbrain-residue-registry.mjs',
    why: '**判据族注册表**（扫描面／豁免表／史证词形／规则 id）⇒ ⇒ 「端脑」是**被量的那个词**。',
    until: '同上（判据族改口径时同步）',
  },
  {
    file: 'scripts/lib/endbrain-residue-ledger.mjs',
    why: '**R1 字符串位登记台账**的生成产物（登记「哪个文件的哪个字面量里有端脑」）⇒ ⇒ 登记项本身就是**被登记的那个词**。',
    until: '同上（台账重生成时同步）',
  },
  {
    file: 'scripts/check-endbrain-residue.mjs',
    why: '**本闸的入口**（判据族数／自检／判据探针的说明文字）⇒ ⇒ 提到「端脑」是在**说自己在量什么**。',
    until: '同上（闸改口径时同步）',
  },
  {
    file: 'scripts/check-landing-claims.mjs',
    why: '**落地页措辞闸的 P12 判据本体**＋它的**负控夹具**（故意写的那句「端脑」标题）⇒ ⇒ 改它＝把闸的牙拔掉。',
    until: '落地页闸改口径时同步',
  },
  {
    file: 'scripts/lib/legacy-residue.mjs',
    why: '**跨仓 legacy 闸的引擎副本**（判据本体 ＋ 豁免两分法）⇒ ⇒ 提到「端脑」是在**说自己在量什么**。',
    until: 'legacy 闸改口径时同步（⚠️ 与脑仓那份副本必须逐字一致）',
  },
  {
    file: 'scripts/lib/legacy-registry.mjs',
    why: '**跨仓 legacy 闸的注册表**（各仓扫描面／豁免清单／退役仓登记）⇒ ⇒ 「端脑」要么是**被量的那个词**，要么是**退役仓登记项**。',
    until: '同上',
  },
  {
    file: 'scripts/check-legacy-residue-all.mjs',
    why: '**跨仓 legacy 闸的入口**（覆盖面／判据 ①②③④）⇒ ⇒ 提到「端脑」是在**说自己在量什么**。',
    until: '同上',
  },
  {
    file: 'scripts/check-legacy-residue.mjs',
    why: '**shadow 自有 legacy 闸的入口**（三范围 ＋ 允许清单）⇒ ⇒ 同上。',
    until: '同上',
  },
  {
    file: 'shadow-desktop/scripts/check-legacy-residue.mjs',
    why: '**桌面端自有 legacy 闸的入口** ⇒ ⇒ 同上。',
    until: '同上',
  },
  {
    file: 'scripts/lib/accel-family.mjs',
    why: '**自检夹具**（探针失败理由里那句「缺 telencephalon」）⇒ ⇒ 与 :60080 负控夹具同族 ⇒ ⇒ 改它＝把夹具改坏。',
    until: '闸家族改成新口径后删掉',
  },
  {
    file: 'scripts/check-neuron-ownership.mjs',
    why: '**退役目录名与退役仓的登记簿**（9 个 tel* 退役目录名 ＋ 端脑仓副本的存在性判据）⇒ ⇒ 那些「端脑」指的是**当时那个已废除的仓** ⇒ ⇒ 史证。',
    until: '永不（§8.4 必须留）',
  },
  {
    file: 'scripts/check-neuron-accel-chain.mjs',
    why: '**加速链的判据与改名史**（「端脑已并入大脑仓」「端脑那一跳的转发」）⇒ ⇒ 史证／判据说明。',
    until: '永不（改名史）',
  },
  {
    file: 'scripts/check-stale-mobile-hippocampus-claim.mjs',
    why: '**过时宣称的判据**（「端脑不带海马体」是它要抓的那句旧宣称）⇒ ⇒ 判据本体。',
    until: '该宣称彻底消失时删掉',
  },
  {
    file: 'scripts/tools/gen-endbrain-ledger.mjs',
    why: '**登记台账的生成器**（史证词形表／假阳性词形表）⇒ ⇒ 判据本体。',
    until: '同上',
  },
];
export const GATE_NEGATIVE_FIXTURES = [
  'scripts/lib/legacy-residue.mjs',
  'scripts/check-bind-exposure.mjs',
  'scripts/check-lan-discovery.mjs',
  'scripts/check-publish-address.mjs',
  'scripts/check-provider-admin-headers.mjs',
  'scripts/check-endbrain-residue.mjs',
  // ⚠️ 落地页措辞闸的 P12 **自带负控夹具**（那一条「端脑」标题是故意写的）
  //   ⇒ ⇒ 与本闸的夹具同族 ⇒ ⇒ 排除。
  'scripts/check-landing-claims.mjs',
  'scripts/lib/endbrain-residue.mjs',
  'scripts/lib/endbrain-residue-registry.mjs',
];

/**
 * **R1 的「史证词形」白名单** —— 注释里出现「端脑」时，只有这些形态允许保留。
 *
 * ⚠️ **这是词形级白名单，不是逐行登记** ⇒ ⇒ 注释行会漂（改一行就换行号）
 *   ⇒ ⇒ 逐行登记必然腐烂 ⇒ ⇒ 词形级才活得下来。
 * ⚠️ **正向白名单，不靠否定** ⇒ ⇒ 「失败长得像成功」这件事被堵住。
 *
 * 语义：「端脑」在**注释**里指的是**当时那个已废除的端脑仓**（史证）⇒ ⇒ 保留原样。
 * 其它一切（指今天的大脑 / 指一个旧版本的大脑）⇒ ⇒ B1 批次改成「大脑」／「脑面」。
 */
export const R1_HISTORY_FORMS = [
  /端脑仓/,          // 端脑仓目录 / 端脑仓那份 —— 那个仓的历史
  /端脑时代/,        // 端脑时代
  /端脑\s*v\d/i,     // 端脑 v0.2 / 端脑 V1
  /端脑\s*crate/i,   // 端脑 crate（那个 crate 的历史）
  /端脑并入/,        // 端脑并入大脑仓
  /端脑已废/,        // 端脑已废除
  /端脑退役/,        // 端脑已退役
  /端脑\s*那一代/,   // 端脑那一代
  // ⚠️ **两个分类名（2026-11-27 那刀定下的既有契约名）已到期 · 2026-12-16 撤**
  //   原来放行的是「端脑已退役」（目录里有但 available 为假）与「端脑不认」（压根没有）。
  //   ⇒ ⇒ B3 批次已把 i18n 的措辞改成**「大脑已停用」／「大脑不认」**
  //   ⇒ ⇒ 这两个旧名**在产品里已经不存在** ⇒ ⇒ 引用它们 = 指向一个**不存在的契约名**
  //   ⇒ ⇒ 按本档自己的「到期条件」（B3 改完 i18n 就跟着改新名）**当场撤掉**。
  //   ⚠️ **撤之前量过**：这两个词形在 shadow 的代码面 ＋ encephalon／synapse／neuron 的 src 里
  //   **零命中** ⇒ ⇒ 撤掉**不会**把任何受管面判红 ⇒ ⇒ 撤得掉，才说明这张表是活的。
  //   ⚠️ 撤掉之后 ⇒ ⇒ 「端脑已退役」／「端脑不认」在受管面里**一律判红**（零容忍）。
  // ⚠️ **2026-12-15 新增**（文档面那两句史证）：
  //   「端脑这一层已废除」／「端脑这一层已于 2026-12-12 废除并并入大脑仓」
  //   ⇒ ⇒ 根 README.md 与根 ARCHITECTURE.md 的那两行**必须留**（§8.4 必须留）。
  /端脑这一层/,
];

/**
 * **「端脑」的两个假阳性词形** —— 「移动端脑」「桌面端脑」。
 *
 * ⚠️ **为什么必须单列（2026-12-15 实测撞到）**：
 *   「移动端脑不带海马体」「桌面端脑面内嵌的 neuron」里那个「端脑」
 *   **不是**「端脑」这个词 ⇒ ⇒ 它是「移动端／桌面端」＋「脑（面）」两个词挨在一起。
 *   ⇒ ⇒ 逐字扫「端脑」会把它们**误判**成残留 ⇒ ⇒ 尺子误红 ⇒ ⇒ 尺子被关掉。
 * ⚠️ **口径**：命中处**前后各 4 字**的窗口里出现下列任一词形 ⇒ ⇒ 这一处不算。
 *   ⇒ ⇒ 只豁免**这两个复合词**，不放宽别处。
 */
export const CN_FALSE_FORMS = [/移动端脑/, /桌面端脑/];

/**
 * **R1 的字符串位登记台账** —— 字符串字面量里的「端脑」逐文件登记。
 *
 * ⚠️ **为什么单独一档**：字符串里有一部分是**用户看得见的文案**（i18n / l10n）
 *   ⇒ ⇒ 那是**产品措辞**（盘点文档 §8.2 的 B3 批次）⇒ ⇒ 本闸**放行并登记**。
 * ⚠️ **到期条件**：until 写的是「B3 批次做完就撤这一档」⇒ ⇒ 到那时它自己会红。
 */
export { R1_STRING_LEDGER, R1_COMMENT_LEDGER };

/**
 * **R1 的注释位登记台账** —— 注释里的「端脑」逐文件登记（B1 批次的活清单）。
 *
 * ⚠️ **这一档是临时的**：盘点文档 §8.3 写着「B1 完成后 B0 的豁免表可以收窄」
 *   ⇒ ⇒ B1 把注释清干净 ⇒ ⇒ **这一档就该被删掉**
 *   ⇒ ⇒ 删掉之后注释位自动变成**零容忍**（只剩「史证词形」放行）。
 * ⚠️ **到期条件**：until = B1 批次完成（提交日 2026-12-15）。
 */
export const R1_COMMENT_LEDGER_UNTIL = 'B1 机械改批次完成后删掉这一档 ⇒ ⇒ 注释位零容忍';

/**
 * ⚠️ **B1 已完成（2026-12-15）⇒ ⇒ 注释位登记档**整档到期**。
 *
 * ⇒ ⇒ 注释位从「登记容忍」变成**零容忍**：只许**史证词形**放行，
 *   其余一切（「端脑」指今天的大脑）⇒ ⇒ **一律判红**。
 * ⚠️ **怎么做到**：引擎读这一格；为真 ⇒ ⇒ **不看**登记档
 *   ⇒ ⇒ 登记表里的注释位那一本**恒为空**（生成器也不写它）。
 * ⚠️ **为什么敢现在到期**：B1 批次把四个仓的注释口径全部改完
 *   ⇒ ⇒ 剩下的命中**逐条都是史证**（端脑仓／端脑时代／旧版本路径／两个分类名）。
 */
export const R1_COMMENT_LEDGER_EXPIRED = true;

/**
 * **R2 的豁免表** —— telencephalon 只许出现在这些地方。
 *
 * ⚠️ 每条豁免的形状：allow 里的正则**必须整体覆盖**那一处命中
 *   ⇒ ⇒ 「命中了但形态不对」照样判红（不是「文件里出现过就放过」）。
 */
/**
 * **R7 的史证词形** —— 注释里出现英文 `endbrain` 时，只有这些形态允许保留。
 * ⚠️ **口径与 R1 逐条对齐**：指**当时那个已废除的端脑仓**（史）⇒ ⇒ 保留；
 *   指**今天的大脑** ⇒ ⇒ 改（口径是 `encephalon` ／ 中文「大脑」／「脑面」）。
 */
export const R7_HISTORY_FORMS = [
  /endbrain repo/i,
  /endbrain era/i,
  /endbrain\s*v\d/i,
  /endbrain crate/i,
  /endbrain merged/i,
  /endbrain abolished/i,
  /endbrain retired/i,
];

/**
 * **R7 的豁免表** —— 英文 `endbrain` 只许出现在这些地方。
 * ⚠️ 每条豁免都带 **why（为什么留）** ＋ **until（什么时候撤）**
 *   ⇒ ⇒ 没有到期条件的白名单＝尺子失明 ⇒ ⇒ 不许写。
 */
export const R7_EXEMPTIONS = [
  {
    id: 'legacy-env-fallback',
    repos: ['shadow'],
    // ⚠️ **不锚文件**（与 R2 那条旧环境变量回退同口径）⇒ ⇒ 旧名在哪儿出现都算这一条回退。
    allow: [/ENDBRAIN_URL/],
    why: '旧环境变量名的**兼容回落**（新名 `ENCEPHALON_URL` 优先 ⇒ 旧名仍被接受 ⇒ 零破坏）',
    until: 'B4 兼容层拆除批次（旧名不再被接受时）才撤',
  },
  {
    id: 'gate-instrument-name',
    repos: ['shadow'],
    files: ['.github/workflows/ci.yml'],
    allow: [/Endbrain residue check/, /check-endbrain-residue/],
    why: '**闸的仪器名** —— 这道闸量的就是「端脑残留」⇒ ⇒ 仪器名描述的是「**它在量什么**」，不是「那一层还在」⇒ ⇒ 不算残留',
    until: '闸家族整体改名批次（与台账历史条目同批处理）',
  },
  {
    id: 'coverage-matrix-doc-pinned-path',
    repos: ['shadow'],
    files: ['fixtures/release/coverage-matrix.json'],
    allow: [/endbrain_endpoint_test\.dart/],
    why: '**带日期的对账文档**（2026-12-11-release-e2e-coverage-matrix.md:115）与覆盖矩阵的投影**逐字钉着**这个文件名 ⇒ ⇒ 改名＝改史 ⇒ ⇒ 本刀保留并登记',
    until: '覆盖矩阵与那份对账文档**同批**改名时一并改',
  },
  {
    id: 'coverage-matrix-doc-pinned-file',
    repos: ['shadow'],
    files: ['shadow-mobile/test/unit/endbrain_endpoint_test.dart'],
    allow: [/endbrain_endpoint_test\.dart/],
    why: '**带日期的对账文档**（2026-12-11-release-e2e-coverage-matrix.md:115）与覆盖矩阵的证据栏**逐字钉着**这个文件名 ⇒ ⇒ 改名要连带改那份史证文档 ⇒ ⇒ 本刀保留并登记（欠账）',
    until: '覆盖矩阵与那份对账文档**同批**改名时一并改',
  },
];

export const R2_EXEMPTIONS = [
  {
    id: 'compat-layer',
    repos: ['encephalon'],
    files: ['src/api/mod.rs'],
    region: 'legacy-route-alias',
    allow: [/\/api\/telencephalon/, /\/telencephalon\/lobes\//],
    why: '旧路由前缀兼容层 —— 未升级客户端的过渡层（挂在门的外侧）',
    until: 'B4 兼容层拆除批次（需外部用量读数）才撤',
  },
  {
    id: 'a2a-wire-prefix',
    repos: ['synapse', 'encephalon'],
    files: ['src/a2a/protocol.rs', 'src/a2a/client.rs'],
    allow: [/__telencephalon_meta_v1__/, /TELENCEPHALON_META_PREFIX/],
    why: 'A2A 信封的旧元数据键 —— 线上 wire 契约，旧消息里存的就是它',
    until: 'B4 兼容层拆除批次才撤',
  },
  {
    id: 'legacy-env-fallback',
    // ⚠️ 末尾的 * 不可省：encephalon/src/config/mod.rs:78 是**动态拼装**
    //   （format!("TELENCEPHALON_{}", suffix)）⇒ ⇒ 光有 [A-Z0-9_]+ 盖不住它。
    allow: [/TELENCEPHALON_[A-Z0-9_]*/],
    why: '旧环境变量名的兼容回退（新名 ENCEPHALON_* 优先，旧名仍被接受）',
    until: 'B4 兼容层拆除批次才撤',
  },
  {
    id: 'live-lobe-prefix',
    repos: ['synapse'],
    files: ['src/lobe/encephalon_registration.rs'],
    allow: [/\/telencephalon\/lobes/],
    why: '活路由前缀 —— 今天这条叶区注册路由仍以旧前缀对外',
    until: 'B4 兼容层拆除批次才撤',
  },
  {
    id: 'ziti-live-tests',
    repos: ['synapse'],
    files: ['src/transport/ziti/live_tests.rs'],
    allow: [/\/api\/telencephalon\/status/],
    why: '测试专用模块（声明带 #[cfg(test)]）里的旧前缀路由 —— 不是产品路径',
    until: 'B4 兼容层拆除批次才撤',
  },
  // ⚠️ **原 B1 豁免 `hippo-param` 已撤销**（2026-12-15）：synapse 的参数名
  //   `telencephalon_public_url` → `brain_public_url` 已改完 ⇒ ⇒ 那条「改完即可删」
  //   的豁免**当场删掉** ⇒ ⇒ 撤得掉，才说明豁免表是活的（不是永久白名单）。
  {
    id: 'retired-repo-registry',
    repos: ['shadow'],
    files: ['scripts/lib/legacy-registry.mjs'],
    allow: [/telencephalon:\s*\{/],
    why: '退役仓登记项 —— 闸的纪律：认得它，但不再管它',
    until: '永不（家族面一直有这个登记项）',
  },
  {
    id: 'retired-repo-registry-dead-entry',
    repos: ['shadow'],
    files: ['scripts/lib/legacy-registry.mjs'],
    allow: [/'telencephalon-verify'/],
    why: '死数据：它指向一个**已不存在**的 clone（盘点文档 §9 ❸ 的 P2 债）⇒ ⇒ 暂留待销账',
    until: '§9 ❸ 销账时删掉这条登记',
  },
  {
    id: 'retired-dir-names',
    repos: ['shadow'],
    files: ['scripts/check-neuron-ownership.mjs'],
    // ⚠️ 第二个形态不可省：同一个名字还出现在一处**正则字面量**里
    //   （check-neuron-ownership.mjs:4006 的 /^telencephalon-verify$/）⇒ ⇒ 没有引号。
    allow: [/'telencephalon[^']*'/, /telencephalon-verify/],
    why: '退役目录名登记（盘点文档 §8.4「必须留」：9 个 tel* 退役目录名 ＋ 它们在别处的引用）',
    until: '永不（§8.4 必须留）',
  },
  {
    id: 'accel-family-fixture',
    repos: ['shadow'],
    files: ['scripts/lib/accel-family.mjs'],
    allow: [/缺 telencephalon/],
    why: '自检夹具里的探针失败理由（闸自己的负控 ⇒ 与 60080 负控夹具同族）',
    until: '闸家族改成新口径后删掉',
  },
  {
    id: 'esp32-legacy-mdns-value',
    repos: ['shadow'],
    files: ['shadow-esp32/app/src/dialog_task.c'],
    allow: [/telencephalon\.local/],
    why: '设备端**旧 mDNS 名**（盘点文档 §8.4「必须留」：改 mDNS **值**要设备端与大脑端一起改 ⇒ ⇒ 只改宏名不动值）',
    until: 'B4 兼容层拆除批次才撤',
  },
  {
    id: 'coverage-matrix-fixture-id',
    repos: ['shadow'],
    files: ['fixtures/release/coverage-matrix.json'],
    allow: [/telencephalon_status/],
    why: '覆盖矩阵的**fixture id**（盘点文档 §⑦：它是矩阵 id，不是端脑标识符 ⇒ ⇒ 改了要连带改消费它的那道闸）',
    until: '覆盖矩阵的 id 分族改名时一并改',
  },
];

/**
 * **R3 的豁免表** —— :60080 只许出现在这些地方。
 *
 * ⚠️ **锚的是端口形态 :60080** ⇒ ⇒ 毫秒常量（diffMs / 60080）不误红。
 */
export const R3_EXEMPTIONS = [
  {
    id: 'legacy-default-url',
    repos: ['shadow'],
    files: ['shadow-desktop/src/lib/endpointDefaults.ts'],
    allow: [/LEGACY_DEFAULT_ENCEPHALON_URL = 'http:\/\/127\.0\.0\.1:60080'/],
    why: '旧持久化值的识别标记（盘点文档 §8.4「必须留」：有测试钉着）',
    until: '永不（§8.4 必须留）',
  },
  // ⚠️ **原 B2 豁免 `brain-endpoint-legacy` 已撤销**（2026-12-15）：
  //   脑面地址迁移修复那一刀把 `raw !== 'http://127.0.0.1:60080'` 那个**逐字比较**
  //   换成了「**回环族 ＋ 裸数字常量 60080**」⇒ ⇒ 那个字面量**已不存在**
  //   ⇒ ⇒ 这条豁免**匹配不到任何东西**＝**死条目**（白名单里的空位 ⇒ ⇒ 尺子失明）
  //   ⇒ ⇒ **当场撤掉** ⇒ ⇒ 撤得掉，才说明豁免表是活的。
  //   ⚠️ **顺带**：`:60080` 这个**端口形态**在该文件里也不复存在
  //   （常量是裸数字 `60080` ⇒ ⇒ R3 本来就不咬它）⇒ ⇒ 撤豁免**不会**误红。
  {
    id: 'skill-router-default',
    repos: ['encephalon'],
    files: ['src/a2a/skill_router.rs'],
    allow: [/"http:\/\/localhost:60080"\.to_string\(\)/],
    why: 'A2A 技能路由的兜底地址（盘点文档 §8.2 的 B2 批次会去掉）',
    until: 'B2 去 60080 硬依赖批次完成后撤销',
  },
  {
    id: 'system-status-default',
    repos: ['encephalon'],
    files: ['src/api/system_status.rs'],
    allow: [/"http:\/\/localhost:60080"\.to_string\(\)/],
    why: '系统状态面读不到配置时的兜底地址（B2 批次会去掉）',
    until: 'B2 去 60080 硬依赖批次完成后撤销',
  },
  {
    id: 'lobes-defaults',
    repos: ['encephalon'],
    files: ['src/lobes/mod.rs'],
    allow: [/"http:\/\/localhost:60080"\.into\(\)/],
    why: '叶区侧的兜底地址（B2 批次会去掉）',
    until: 'B2 去 60080 硬依赖批次完成后撤销',
  },
  {
    id: 'decision-store-default',
    repos: ['synapse'],
    files: ['src/decision/store.rs'],
    allow: [/"http:\/\/127\.0\.0\.1:60080"\.into\(\)/],
    why: '决策存储侧的兜底地址（B2 批次会去掉）',
    until: 'B2 去 60080 硬依赖批次完成后撤销',
  },
  {
    id: 'hippo-default',
    repos: ['synapse'],
    files: ['src/hippo_target.rs'],
    allow: [/"http:\/\/localhost:60080"/],
    why: '海马体地址链的兜底 —— 独立 server 形态还要不要固定默认口是产品决策（盘点文档 §8.2 B2 #4 待裁）',
    until: 'B2 批次裁决后撤销',
  },
];
