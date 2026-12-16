#!/usr/bin/env node
/**
 * Legacy residue 闸 —— **统一入口**（shadow 仓）
 *
 * 三个范围各有自己的**数据**（扫哪些目录 ＋ 哪些 token 豁免）⇒ 但**判据只有一处**
 * （`scripts/lib/legacy-residue.mjs`）⇒ 三边不会漂。
 *
 * ⚠️ 第四个范围是**跨仓**的（scripts/check-legacy-residue-all.mjs）——
 *    iBLOC 这套栈是十几个独立 git 仓 ⇒ 只守本仓 ⇒ 另外那些仓没人盯。
 *
 * 用法（从 shadow 仓根跑）：
 *   node scripts/check-legacy-residue.mjs             # 主流程
 *   node scripts/check-legacy-residue.mjs --self-test # 自检
 *
 * 退出码：0 = 三边都干净 / 1 = 有残留 / 2 = 判不了（豁免条目腐烂）
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runGate, runSelfTest } from './lib/legacy-residue.mjs';
import { checkTopLevelCoverage, renderCoverage, coverageSelfTest } from './lib/coverage-reconciliation.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SUB = [
  { script: 'shadow-desktop/scripts/check-legacy-residue.mjs', what: '桌面端（src / src-tauri / tests / scripts）' },
  { script: 'shadow-mobile/scripts/check-legacy-residue.mjs', what: '移动端（lib / test / android / scripts）' },
  // ⚠️ **跨仓闸** —— iBLOC 这套栈是十几个独立 git 仓 ⇒ 只守 shadow 仓
  //    ⇒ 另外那些仓没人盯（2026-11 实测：prefrontal 的 tool 描述里还写着
  //    「Execute a registered workflow in Cortex」—— **LLM 读得到的那一行**）。
  // ⇒ ⇒ 这一项把**所有兄弟仓**也纳管进来（判据只有一份 ⇒ 各仓只提供数据）。
  // ⚠️ --as-subscope ⇒ ⇒ 跨仓闸在「兄弟仓没检出」时**不阻断**（那个 job 只检出本仓
  //    ⇒ ⇒ 那是环境问题）⇒ ⇒ 跨仓那一格由 legacy-residue-stack job 负责。
  { script: 'scripts/check-legacy-residue-all.mjs', what: '跨仓（工作区里所有 iBLOC 仓）', args: ['--as-subscope'] },
];

/** 根仓自己的范围：脚本目录 ＋ 能力清单 ＋ fixtures */
const ROOT_OPTS = {
  root: ROOT,
  label: 'shadow（仓根）',
  // ⚠️ 2026-12-16（**G1**）：**本仓的 legacy 闸只开 cortex 族** ——
  //    「端脑」这一族由**本仓自有的端脑残留闸**判（scripts/check-endbrain-residue.mjs：
  //    R1–R6 六族 ＋ 客户端测试面 ＋ 字符串位登记台账）⇒ ⇒ 那一道更严、判得更全
  //    ⇒ ⇒ 这里**不重复开**（重复开 ⇒ ⇒ 判据族文件自己那一堆端脑措辞全要豁免
  //    ⇒ ⇒ 豁免清单变成垃圾桶 ⇒ ⇒ 尺子失明）。
  families: ['cortex'],
  // ⚠️ **覆盖面本身就是被测对象** —— 2026-11 实测发现两个漏网：
  //    ① benchmark/（164 个追踪文件）② shadow-esp32/（固件代码 + 文档）
  //    ⇒ 它们**不在**旧清单里 ⇒ 闸报「全绿」而它们其实没人看。
  // ⇒ ⇒ 现在显式纳入（shadow-desktop / shadow-mobile 由各自的薄壳负责）。
  scanDirs: ['scripts', 'benchmark/src', 'benchmark/tests', 'benchmark/tools', 'benchmark/suites',
             'shadow-esp32/app', 'shadow-esp32/tools',
             // ⚠️ 2026-11-05：这些目录原先登记成「没人判」的**存量缺口**
             //    ⇒ ⇒ 实测它们**旧词 0 命中** ⇒ ⇒ 于是**直接纳入扫描**（比登记债更彻底）。
             //    · .github —— CI 配置（**最该判的活配置**）⇒ ⇒ 纳入后，闸自己的
             //      说明文字 / step 名 / job 名要**逐条登记豁免**（见 allowed）。
             //    · brand / fixtures / state —— 品牌资产 / 测试夹具 / 撤销账本。
             // ⚠️ 2026-11-11：`.githooks`（提交前钩子，sh 脚本）原先**没人交代** ⇒ ⇒ 闸报
             //    「顶层目录没有交代 ⇒ ⇒ 这一格没人判」⇒ ⇒ 与 `.github` 同族 ⇒ ⇒ **纳入扫描**
             //    （不是登记成不扫）⇒ ⇒ 钩子里要是出现旧名，闸会当场报出来。
             '.github', '.githooks', 'brand', 'fixtures', 'state',
             // ⚠️ 2026-11-17：`a2ui/`（A2UI 自建目录的**发布契约** catalog.json）——
             //    与 `fixtures/` 同族（跨端契约文件）⇒ ⇒ 纳入扫描（不是登记成不扫），
             //    否则闸会报「顶层目录没有交代 ⇒ ⇒ 这一格没人判」。
             'a2ui',
             // ⚠️ 2026-12-03：`tools/`（astryx-spike 前端小工具，9 个跟踪文件）与
             //    `bench-helper-apk/`（基准探针 APK 工程，Kotlin）此前没人交代 ⇒ ⇒
             //    实测两者旧词 0 命中 ⇒ ⇒ 与 `.github` 同族 ⇒ ⇒ 纳入扫描（不是登记成不扫）。
             'tools', 'bench-helper-apk'],
  // ⚠️ 2026-11-05：仓根的两个**面向用户**的文档纳入扫描（实测旧词 0 命中 ⇒ ⇒ 纳入是安全的）
  //    ⇒ ⇒ 以后谁往里面写旧名，闸会当场报出来（而不是「没人看」）。
  scanFiles: ['agent-surface.json', 'benchmark/README.md', 'shadow-esp32/README.md',
             'README.md', 'ARCHITECTURE.md', 'design-tokens.json'],
  excludeDirs: [
    'node_modules', '.git', 'target', 'dist', 'build', 'docs',
    // ⚠️ 2026-12-03：bench-helper-apk 纳入扫描 ⇒ 它的 Gradle 本地缓存（.gradle／.kotlin）
    //    是构建机的缓存目录 ⇒ 排除（build/ target/ 已在上方管住）。
    '.gradle', '.kotlin',
    // ⚠️ benchmark/ 下有 **100+ 个 reports*/runs*/target*** 目录（评测产物）
    //    ⇒ 不排除的话闸会扫几万份产物报告 ⇒ 慢且噪声大。
    'reports', 'reports-agentic-probe', 'reports-behavior-subject', 'reports-brain-main',
    'reports-brain-qwen06', 'reports-brain-qwen06-fixed', 'reports-brain-traced',
    'reports-browser-smoke', 'reports-cost', 'reports-delta-fileloop', 'reports-delta-first',
    'reports-delta-toolloop', 'reports-desktop-behavior', 'reports-desktop-full',
    'reports-desktop-full-t600', 'reports-desktop-postfix', 'reports-desktop-probe',
    'reports-desktop-sql-repro', 'reports-desktop-v3', 'reports-desktop-v4',
    'reports-ds-cut', 'reports-final', 'reports-gaia-free4', 'reports-gaia-free4-t900',
    'reports-gaia-mimo', 'reports-gaia-native', 'reports-gaia-native-v2', 'reports-gaia-web',
    'reports-gaia50', 'reports-glm5', 'reports-longctx', 'reports-mimo', 'reports-new',
    'reports-no-prior', 'reports-oneshot-probe', 'reports-parity', 'reports-parity-native',
    'reports-prior-debug', 'reports-prior-final', 'reports-prior-main', 'reports-prior-multi',
    'reports-prior-rate', 'reports-round10', 'reports-round11', 'reports-round12',
    'reports-round13', 'reports-round14', 'reports-round2', 'reports-round3',
    'reports-round4', 'reports-round5', 'reports-round6', 'reports-round7', 'reports-round9',
    'reports-rulesmoke', 'reports-scorer-fixed', 'reports-swe-50', 'reports-swe-50-all',
    'reports-swe-50-posix', 'reports-swe-agentic', 'reports-swe-budget', 'reports-swe-gold',
    'reports-swe-gold-postclean', 'reports-swe-loop', 'reports-swe-mimo', 'reports-swe-r3-v2',
    'reports-swe50', 'reports-swe50-r3', 'reports-task7-traj', 'reports-tau2-addendum',
    'reports-tau2-addendum-v2', 'reports-tau2-free3', 'reports-tau2-mimo', 'reports-tau2-mimo-t900',
    'reports-tau2-native', 'reports-tau2-native-v2', 'reports-tau2-qwen38', 'reports-tau2-r2',
    'reports-tau2-r3', 'reports-tau2-v3', 'reports-tau2-verify', 'reports-tau2-wired',
    'reports-tb-budget', 'reports-tb-ds-after-cut', 'reports-tb-ds-baseline', 'reports-tb-glm53',
    'reports-tb-mimo', 'reports-tb-native', 'reports-tb-native-v2', 'reports-tb-plan',
    'reports-tool-loop-v13', 'reports-traced-release', 'reports-traced-smoke', 'reports-usage-check',
    'runs-task7-traj', 'runs-tau2-v3-traj', 'target-prior', 'target-scorer', 'target-trace',
    // ⚠️ 本地草稿区（**未跟踪** ⇒ ⇒ 不是交付物 ⇒ ⇒ 不判）
    'artifacts',
  ],
  excludeFiles: [
    'debug.log',                // 本地日志（**未跟踪** ⇒ ⇒ 不是交付物）
    // ⚠️ 2026-12-04：`_thiscut_flutter_test.log` **从「顶层登记」搬到这里** ——
    //    登记（allowedTopDirs）会被「登记已过期（登记了但已经不存在）」判红 ⇒ ⇒
    //    而它是**未跟踪**的本地日志（.gitignore 已盖）⇒ ⇒ 干净 checkout（CI）里**根本不存在**
    //    ⇒ ⇒ 登记成「刻意不扫」＝ 在 CI 上把这道闸判红（存量：ci.yml 的 legacy-residue job 一直红）。
    //    ⇒ ⇒ 改按**文件名排除**（排除名单不查存在性 ⇒ 存在与否都不红）—— 与上面 debug.log 同族。
    '_thiscut_flutter_test.log',
    // ⚠️ 2026-11-05：原先排除的 `.cortex-self-test-probe.tmp` **已销账** ——
    //    自检的探针现在写进**系统临时目录**（共享引擎的改动 ⇒ ⇒ 两份副本一起改）
    //    ⇒ ⇒ 仓根再也不会出现那个文件 ⇒ ⇒ 留着那条排除就是「登记了却已修好」。
    'check-legacy-residue.mjs',  // 闸自己
    'legacy-residue.mjs',         // 引擎自己（它当然知道这个词）
    // ⚠️ 跨仓闸的两个文件 —— 它们**当然**知道这个词（它们就是守这个概念的）
    //    ⇒ 必须显式排除，否则闸会把自己判红。
    // ⚠️ 2026-11-06 改名刀：这四个文件由旧名（check-cortex-residue*.mjs /
    //    cortex-registry.mjs）改姓为 legacy-residue / legacy-registry，排除名单同步换新名。
    'check-legacy-residue-all.mjs',
    'legacy-registry.mjs',
  ],
  /**
   * 顶层对账的登记（每个顶层条目必须三选一：被扫 / 被排除 / 被登记）。
   * ⚠️ 两档：**skip** = 刻意不扫（别人家的闸管 / 账本 / 工具目录）
   *    **debt** = **没人判的存量缺口**（放行但**必须打印** —— 登记不是认可）
   */
  allowedTopDirs: [
    {
      dir: 'shadow-desktop',
      kind: 'skip',
      reason: '由**桌面端自己的闸**管（shadow-desktop/scripts/check-legacy-residue.mjs）⇒ ⇒ 仓根不重复扫它。',
    },
    {
      dir: 'shadow-mobile',
      kind: 'skip',
      reason: '由**移动端自己的闸**管（shadow-mobile/scripts/check-legacy-residue.mjs）⇒ ⇒ 仓根不重复扫它。',
    },
    {
      dir: 'AGENTS.md',
      kind: 'skip',
      reason: '**项目账本**（知识库：大量记录旧产品名的改名史 ⇒ ⇒ 那是史证，不是活代码）。',
    },
    {
      dir: '.gitignore',
      kind: 'skip',
      reason: '版本控制配置（不含业务字面量）。',
    },
    {
      dir: 'captures',
      kind: 'skip',
      reason: '**媒体截图**（astryx-spike 的 2 张 PNG）⇒ 无代码字面量 ⇒ 没有可判的东西。',
    },
    // ⚠️ 2026-12-04：`_thiscut_flutter_test.log` 的「刻意不扫」登记**已销账** ——
    //    它是**未跟踪**的本地日志（.gitignore 已盖）⇒ ⇒ 干净 checkout（CI）里不存在
    //    ⇒ ⇒ 留在登记册里会被「登记已过期」判红 ⇒ ⇒ 改走 excludeFiles（按文件名排除，不查存在性）。
  ],
  allowed: [
    {
      token: 'Cortex 残留闸',
      kind: 'history',
      reason: '**闸自己的说明文字**（CI 里那道闸 step 的注释）⇒ ⇒ 只在注释 / 文档行豁免 ⇒ ⇒ 出现在代码行照样判红。',
    },
    {
      token: 'Cortex 是过时概念应该删除',
      kind: 'history',
      reason: '**用户拍板的原话**，记在闸的注释里 ⇒ ⇒ 史证。',
    },
    {
      token: '启动 Cortex',
      kind: 'history',
      reason: '**闸的注释里举例**（界面那句旧文案）⇒ ⇒ 史证。',
    },
    {
      token: 'cortex = 残留',
      kind: 'history',
      reason: '**闸的注释里描述判据本身** ⇒ ⇒ 史证。',
    },
    // ⚠️ 2026-11-11 实测补上：提交面回退闸的**登记簿**（scripts/lib/commit-revert-registry.mjs）
    //    要逐字引述一笔 2026-08-17 的历史提交标题（好让人能核对原话）⇒ ⇒ 那串标题里含旧名
    //    ⇒ ⇒ **只豁免这一整串**（精确匹配）⇒ ⇒ 裸的旧名在活代码里**照样判红**
    //    ⇒ ⇒ 这不是「给旧名开后门」，是给**一条引文**开后门。
    {
      token: 'test: add global setup to auto-start cortex and fix all 80 tests',
      kind: 'history',
      reason: '2026-08-17 那笔历史提交的标题**逐字**（登记簿要能核对原话 ⇒ ⇒ 引文必须逐字）⇒ ⇒ **只豁免这一整串** ⇒ ⇒ 裸的旧名在活代码里照样判红。',
    },
    {
      token: 'Execute a registered workflow in Cortex',
      kind: 'history',
      reason: '**闸的注释里引用的兄弟仓真缺陷**（LLM 读得到的那一行）⇒ ⇒ 史证。',
    },
    // ⚠️ 2026-11-06 改名刀销账四条豁免：cortex-registry / Cortex residue check /
    //    Cortex residue (cross-repo) / cross-repo Cortex gate —— 闸文件名、CI step 名、
    //    job 名、run: 块错误文案已全部改姓，这四条在扫描面不再出现；
    //    留着就是「登记了却已修好」的腐烂豁免。
    {
      token: 'desktop-no-cortex-bypass',
      reason: '闸的**规则 ID**（check-brain-chain.mjs）—— docs/superpowers/architecture/2026-10-29-brain-chain.md 逐条列了它们 ⇒ 改 ID 就等于让那份历史文档失效（历史文档不许改）。',
    },
    {
      token: 'desktop-sidecar-mounts-cortex',
      reason: '同上（闸的规则 ID）。',
    },
    {
      token: 'mobile-chat-through-cortex',
      reason: '同上（闸的规则 ID）。',
    },
    {
      token: 'cortex-status',
      reason: '桌面端路由路径 /cortex-status（内部 URL，不出现在界面上）。能力清单正在被别的会话改，本轮不动它。',
    },
    {
      token: 'cortex-residue',
      reason:
        '**旧闸名的字面引用**（2026-11-06 改名刀把 check-cortex-residue.mjs / check-cortex-residue-all.mjs' +
        '改姓为 legacy-residue，闸名 / CI job / step / 横幅同步改）⇒ ⇒ 改名谱系注与 CI 说明注释里' +
        '逐字保留旧名原文（史证 + 引用兼容）⇒ ⇒ 本 token 因此在扫描面仍有出现 ⇒ ⇒ **真契约**。',
    },
    {
      token: 'CORTEX_URL',
      reason: '**旧环境变量名的字面量**（叶区 LEGACY_*_ENV 别名契约）—— scripts/check-lobe-model-slots.mjs 的 fixture 钉着它（期望值字面量 ＋ 夹具 Rust 源码 pub const LEGACY_ENCEPHALON_URL_ENV 那一行）⇒ 改了就是拆掉别名兼容契约的判据 ⇒ **真契约**。',
    },
    {
      token: 'CORTEX_ADMIN_KEY',
      reason: '同上（LEGACY_ADMIN_KEY_ENV 那一行，同一张 fixture 的另一半）⇒ **真契约**。',
    },
    {
      token: '2026-08-16-cortex-data-channel-device-router.md',
      kind: 'history',
      reason: '**历史文档的文件名**（docs/implementation-notes/ 下那份实现记录）—— 改名会断掉所有指向它的链接 ⇒ 史证，不许改。',
    },
    {
      token: 'CONFIG_SHADOW_CORTEX_HOST',
      kind: 'history',
      reason: '**旧 Kconfig 配置项名**（2026-08-16 的变更记录里提到它）—— 活代码里已改成 CONFIG_SHADOW_ENCEPHALON_HOST ⇒ 这里只是**变更记录里的历史证据**。',
    },
    {
      token: '发给 cortex + Answer 解析',
      kind: 'history',
      reason: '**变更记录里的旧称**（2026-08-16 的 v0.7 里程碑描述）—— 史证，不许改。',
    },
  ],
};

const line = '═'.repeat(72);
console.log(line);
console.log('Legacy residue 闸 —— 统一入口');
console.log(line);

if (process.argv.includes('--self-test')) {
  const r = runSelfTest({ ...ROOT_OPTS, label: 'shadow（仓根）' });
  console.log(r.out);
  // ⚠️ 判据库自己的自检（覆盖面那一格）—— 2026-11-11 之前它**导出了但从没被调用**
  //    ⇒ ⇒ 「闸的自检」没自证覆盖面 ⇒ ⇒ 死代码；接线后两份自检一起跑，退出码取严。
  const c = coverageSelfTest();
  console.log('');
  console.log(c.out);
  process.exit(Math.max(r.code, c.code));
}

let failed = 0;
// ⚠️ **「判不了」（退出码 2）与「真有问题」（退出码 1）必须分开** ——
//    分不开的话，批量跑闸的清单里「判不了」长得跟「通过」一模一样。
let cannotJudge = 0;

// ① 根仓自己
{
  console.log('');
  console.log('▶ scripts/ ＋ agent-surface.json（仓根）');
  console.log('  （仓根脚本与能力清单）');
  const r = runGate(ROOT_OPTS);
  console.log(r.out);
  if (r.code === 2) {
    cannotJudge++;
    console.error('  ✗ 这一格是「判不了」（退出码 2）⇒ ⇒ 不是「有问题」，但也不能算通过。');
  } else if (r.code !== 0) {
    failed++;
  }
}

// ③ 顶层对账 —— 「残留 0 处」只对**被扫的那些文件**成立
//    ⇒ ⇒ 每个顶层条目必须三选一被交代（扫 / 排除 / 登记）
//    ⇒ ⇒ 都没交代 ⇒ ⇒ 「0 处」在那一格是**空话** ⇒ ⇒ 阻断。
{
  console.log('');
  console.log('▶ 顶层对账（仓根范围的覆盖面）');
  const cov = checkTopLevelCoverage({
    root: ROOT,
    label: 'shadow（仓根）',
    scanDirs: ROOT_OPTS.scanDirs,
    scanFiles: ROOT_OPTS.scanFiles,
    excludeDirs: ROOT_OPTS.excludeDirs,
    excludeFiles: ROOT_OPTS.excludeFiles,
    allowedTopDirs: ROOT_OPTS.allowedTopDirs,
  });
  for (const l of renderCoverage(cov)) console.log(l);
  if (cov.gaps.length > 0) {
    failed++;
    console.error('  ✗ 顶层对账有 ' + cov.gaps.length + ' 处缺口 ⇒ ⇒ 「残留 0 处」在那几处是空话。');
  }
  if (cov.stale.length > 0) {
    failed++;
    console.error('  ✗ 顶层登记已过期 ⇒ ⇒ 要销账。');
  }
}

// ② 两个子项目（各自的薄壳）
for (const p of SUB) {
  console.log('');
  console.log('▶ ' + p.script);
  console.log('  （' + p.what + '）');
  const res = spawnSync(process.execPath, [join(ROOT, p.script), ...(p.args || [])], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status === 2) {
    cannotJudge++;
    console.error('  ✗ ' + p.script + ' 退出码 2 ⇒ ⇒ 那一格是「判不了」，不是「有问题」。');
  } else if (res.status !== 0) {
    failed++;
    console.error('  ✗ ' + p.script + ' 退出码 ' + res.status);
  }
}

console.log('');
console.log(line);
if (failed === 0 && cannotJudge === 0) {
  console.log('全部 ' + (SUB.length + 1) + ' 个范围通过。');
} else if (failed === 0) {
  console.error(cannotJudge + ' / ' + (SUB.length + 1) + ' 个范围是「判不了」（退出码 2）⇒ ⇒ 不是「有问题」。');
} else {
  console.error(failed + ' / ' + (SUB.length + 1) + ' 个范围有阻断问题。');
}
console.log(line);
// ⚠️ 退出码三态：0 通过 / 1 有问题 / **2 判不了**
//    ⇒ ⇒ 「判不了」不许长得跟「通过」一模一样。
if (failed > 0) process.exit(1);
if (cannotJudge > 0) process.exit(2);
process.exit(0);
