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

/** 判据族数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 4;

/**
 * **扫描面** —— 哪些仓的哪些目录进这道闸。
 *
 * ⚠️ shadow 那一行是**本仓自己**（⇒ 根＝闸文件所在仓的根 ⇒ 换工作树也判得到）。
 * ⚠️ 兄弟仓（encephalon / synapse / neuron）**只读**判定 ⇒ ⇒ 本闸不改它们一行。
 */
export const CODE_FACES = [
  { repo: 'shadow', own: true, paths: ['shadow-desktop/src', 'shadow-desktop/src-tauri/src', 'shadow-mobile/lib'], rules: ['R1', 'R2', 'R3'] },
  // ⚠️ 闸家族自己**只在 R2 的面里** —— 「已退役仓的登记项」就住在
  //    scripts/lib/legacy-registry.mjs 里 ⇒ ⇒ 那条登记必须**判得到**。
  // ⚠️ **但它不在 R1 的面里**：那些文件里全是**端脑那一段的历史说明**
  //    （「端脑这一层已于 2026-12-12 废除」之类）⇒ ⇒ 那是**史证**
  //    ⇒ ⇒ 判「中文措辞」会把史证判成错 ⇒ ⇒ 尺子失明。
  { repo: 'shadow', own: true, paths: ['scripts'], gateFamily: true, rules: ['R2'] },
  { repo: 'encephalon', own: false, paths: ['src'], rules: ['R1', 'R2', 'R3'] },
  { repo: 'synapse', own: false, paths: ['src'], rules: ['R1', 'R2', 'R3'] },
  { repo: 'neuron', own: false, paths: ['src'], rules: ['R1', 'R2', 'R3'] },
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
};

/** 通用排除目录（生成物 / 依赖 / 缓存 ⇒ 不是源码）。 */
export const EXCLUDE_DIRS = ['.git', 'node_modules', 'target', 'dist', 'build', 'out', 'coverage', 'l10n_gen'];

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
  // ⚠️ **两个分类名**（2026-11-27 那刀定下的**既有契约名**）：
  //   「端脑已退役」＝ 目录里有但 available 为假；「端脑不认」＝ 目录里压根没有。
  //   ⇒ ⇒ 注释里**引用**这两个名字（产品文案本身在 i18n 里 ⇒ ⇒ 归 B3 批次）
  //   ⇒ ⇒ 是引用既有契约，不是今天的口径 ⇒ ⇒ 放行。
  //   ⚠️ **到期条件**：B3 批次把 i18n 的措辞改掉时，这一格跟着改成新名。
  /「端脑已退役」/,
  /「端脑不认」/,
];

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
  {
    id: 'brain-endpoint-legacy',
    repos: ['shadow'],
    files: ['shadow-desktop/src/lib/brainEndpoint.ts'],
    allow: [/raw !== 'http:\/\/127\.0\.0\.1:60080'/],
    why: '「用户没配过地址」的判别 —— 拿旧默认口当基线（盘点文档 §8.2 的 B2 批次会去掉）',
    until: 'B2 去 60080 硬依赖批次完成后撤销',
  },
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
