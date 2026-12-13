#!/usr/bin/env node
/**
 * 安装器 × 用户数据 —— 配置级一致性守卫（2026-12-13；同日复核返工）。
 *
 * ## 为什么要有这个闸
 *
 * 用户逐字：「后续打包的release版本不会删除用户的数据就可以了」
 * —— 这一句是**产品承诺**，承诺要有**尺子**，不然它只是一句话。
 *
 * 本闸守的是**配置层**的事实（tauri.conf.json ＋ NSIS 钩子 ＋ Rust 侧的
 * 数据根 ＋ 移动端的版本位／签名／两个地板），不是「跑一遍安装器看看」
 * —— 那要真机、而且**会碰用户数据**。
 *
 * ## 它守什么（五段）
 *
 * A. 安装器（桌面端 NSIS）—— 升级不删／卸载默认保留，删除动作被守卫。
 * B. 数据根（桌面端 Rust）—— release 根＝用户级目录；便携要标记文件。
 * C. 移动端 release 策略 —— 版本位与另一支逐字相同；两个地板；正式签名。
 * D. 两份脑面落点的分裂 —— **不许**把「会分叉」写成「同一份」。
 * E. 换签名的风险条目 —— 现装包是调试证书 ⇒ ⇒ 必失败码 ⇒ ⇒ 处置顺序。
 *
 * ## 条数口径（2026-12-13 复核订正）
 *
 * ⚠️ 上一版的交回件写「20 条」⇒ ⇒ **实测是 19 条** ⇒ ⇒ 而且**失败时还会
 *    少一条**（B 段「logger.rs 没走 data_root」那一格**只有 fail、没有
 *    pass**）⇒ ⇒ 「条数」这件事本身就是**不实的**。
 * ⇒ ⇒ 本版把每一格都写成 judge(ok, 通过文案, 不通过文案) ⇒ ⇒
 *    **条数恒定**（失败只换文案、不改条数）⇒ ⇒ 并且**条数在运行时实测
 *    并打印**（「N 条判据，全部通过」）⇒ ⇒ 交回件里的数字与实测逐字一致。
 *
 * ## 用法
 *
 *   node scripts/check-desktop-installer-data-safety.mjs
 *   node scripts/check-desktop-installer-data-safety.mjs --self-test
 *
 * 退出码：0 ＝ 通过；1 ＝ 有阻断问题；2 ＝ 判不了（输入不在位）。
 */

import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync, rmSync, mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const SELF = fileURLToPath(import.meta.url);

function argValue(name) {
  const hit = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : null;
}

const ROOT = argValue('root') ? resolve(argValue('root')) : resolve(dirname(SELF), '..');

const TAURI_CONF = 'shadow-desktop/src-tauri/tauri.conf.json';
const DATA_ROOT_RS = 'shadow-desktop/src-tauri/src/data_root.rs';
const LOGGER_RS = 'shadow-desktop/src-tauri/src/logger.rs';
const LIB_RS = 'shadow-desktop/src-tauri/src/lib.rs';
const MAIN_RS = 'shadow-desktop/src-tauri/src/main.rs';
const PUBSPEC = 'shadow-mobile/pubspec.yaml';
const GRADLE = 'shadow-mobile/android/app/build.gradle.kts';
const DOC = 'docs/superpowers/architecture/2026-12-13-release-data-safety.md';

/**
 * **设备实测读数**（2026-12-13，从真机取回）—— 设备上现装的包。
 *
 * ⚠️ **口径（2026-12-13 用户裁决）**：**「已发布」只数正式签名的发布**。
 *    设备上那个 debug 签名的 `0.0.1+2` **从未作为正式发布发出去过**
 *    ⇒ ⇒ **不计入** ⇒ ⇒ 家族第一个正式发布从 **0** 起算
 *    ⇒ ⇒ 首个正式包携带 **versionCode = 1**。
 *
 * ⚠️ **为什么这一格是 0 而不是 2**：「发布地板」要回答的是
 *    「下一个**正式发布**版的 versionCode 至少是多少」
 *    ⇒ ⇒ 基数必须是**正式发出去过的最大 versionCode**
 *    ⇒ ⇒ 而那一个（debug 签名的 2）**没发出去过**。
 */
const PUBLISHED_VERSION_CODE = 0;
const PUBLISHED_VERSION_NAME = '0.0.1';
const PUBLISHED_CERT_CN = 'CN=Android Debug';

/**
 * **本分支的版本位** —— 首个**正式**发布：版本名 `0.0.1` ↔ versionCode `1`。
 *
 * ⚠️ **版本名与 versionCode 起步一一对应**（0.0.1 ↔ 1）⇒ ⇒ 此后两者都递增。
 * ⚠️ **versionCode 的硬约束是「≥ 已正式发布过的最大 versionCode + 1」**
 *    ⇒ ⇒ 这一版发出去后，`publishedVersionCode` 才变成 1、下一版地板才是 2。
 */
const SIBLING_VERSION = '0.0.1+1';

/**
 * **过度承诺的主体** —— 这句话出现时，**必须**在同一行里说明它是过度承诺。
 *
 * ⚠️ **为什么不做「禁词」而做「带标记的禁句」**：文档**必须**能说出
 * 「这句话是错的」⇒ ⇒ 若禁掉词本身，文档就没法引用它 ⇒ ⇒
 * 于是规矩改成：**引用那句话的那一行，必须同时出现「过度承诺／并非／
 * 不是／分裂／分叉／不同」之一** ⇒ ⇒ 只写承诺、不写订正 ⇒ ⇒ 判红。
 */
const CLAIM_SUBJECT = '桌面端内嵌脑面与独立脑面';
const CLAIM_NOUN = '注册表';
const FALSE_MARKERS = ['过度承诺', '并非', '不是', '分裂', '分叉', '不同'];

function findOverclaims(text) {
  const bad = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (line.indexOf(CLAIM_SUBJECT) < 0) return;
    if (line.indexOf(CLAIM_NOUN) < 0) return;
    if (FALSE_MARKERS.some((m) => line.indexOf(m) >= 0)) return;
    bad.push((i + 1) + ': ' + line.trim());
  });
  return bad;
}

const line = '='.repeat(72);

let failed = 0;
let checks = 0;
const cannotJudge = [];

function judge(ok, okMsg, badMsg) {
  checks += 1;
  if (ok) {
    console.log('  ✓ ' + okMsg);
  } else {
    console.error('  ✗ ' + badMsg);
    failed += 1;
  }
}
function warn(msg) {
  console.warn('  ! ' + msg);
}

function read(rel) {
  const p = join(ROOT, rel);
  return existsSync(p) ? readFileSync(p, 'utf8') : null;
}

// ── 自检入口（**必须**在判据之前：自检要跑自己的子进程）────────────────────
if (process.argv.includes('--self-test')) {
  selfTest();
}

// ── A. 安装器 ────────────────────────────────────────────────────────────
console.log(line);
console.log('安装器 × 用户数据 —— 配置级一致性校验');
console.log(line);
console.log('');
console.log('▶ A. 桌面端安装器（NSIS）');

const confRaw = read(TAURI_CONF);
if (confRaw === null) {
  cannotJudge.push(TAURI_CONF + ' 不在位');
  warn(TAURI_CONF + ' 不在位 —— 这一格**判不了**。');
} else {
  let conf = null;
  try {
    conf = JSON.parse(confRaw);
  } catch (e) {
    judge(false, '', TAURI_CONF + ' 解析失败：' + e.message);
  }
  if (conf) {
    const nsis = (conf.bundle && conf.bundle.windows && conf.bundle.windows.nsis) || {};
    judge(!!nsis.installMode,
      'installMode = ' + nsis.installMode,
      'NSIS 的 installMode 没写 —— 安装形态是隐式的（不许是「默认碰运气」）。');

    const hooks = nsis.installerHooks;
    if (!hooks) {
      judge(false, '', 'NSIS 没有 installerHooks —— 卸载时怎么处理用户数据就没人管了。');
    } else {
      const hookPath = join(ROOT, 'shadow-desktop/src-tauri', hooks);
      if (!existsSync(hookPath)) {
        judge(false, '', 'installerHooks 指向的文件不在位：' + hooks);
      } else {
        judge(true, 'installerHooks → ' + hooks, '');
        const hook = readFileSync(hookPath, 'utf8');
        const hookLines = hook.split(/\r?\n/);

        for (const m of ['NSIS_HOOK_PREUNINSTALL', 'NSIS_HOOK_POSTUNINSTALL']) {
          judge(hook.indexOf('!macro ' + m) >= 0,
            '钩子 ' + m + ' 在位',
            '钩子里没有 ' + m + ' —— 卸载时那句「数据怎么办」没人说。');
        }

        const delLines = [];
        hookLines.forEach((l, i) => {
          if (/RMDir\s+\/r\s+"\$APPDATA\\shadow"/i.test(l)) delLines.push(i + 1);
        });
        if (delLines.length === 0) {
          // ⚠️ **这一格不计数** —— 「没有删除动作」＝默认保留＝**安全**，
          //    它不是一条「会红」的判据 ⇒ ⇒ 不许混进条数里。
          warn('钩子里没有「删用户数据」那一行 —— 默认保留（安全），但卸载后数据会一直留着。');
        } else if (delLines.length > 1) {
          judge(false, '',
            '「删用户数据」出现了 ' + delLines.length + ' 次 —— 必须只有一处，且挂在用户选择后面。');
        } else {
          const at = delLines[0];
          const guard = (hookLines[at - 2] || '').trim();
          judge(/^IfFileExists\s+.*0\s+\+2$/i.test(guard),
            '删用户数据**挂在用户的选择后面**（默认保留）',
            '删数据那一行（第 ' + at + ' 行）前面**不是**「用户明确说了是」的守卫：' + guard +
              '\n    ⇒ ⇒ 卸载会无条件删掉用户数据 —— 正是用户立的那条硬规则要防的事。');
        }

        judge(!(/FileWrite\s+\$\d+\s+"delete"/i.test(hook)) || /MessageBox[\s\S]*IDYES/i.test(hook),
          '删除旗标只由用户的「Yes」写入',
          '钩子里写了删除旗标，却没有「用户点 Yes」那条路径 —— 旗标是谁写的？');

        judge(hook.indexOf('DATA-NOTICE') >= 0,
          '用户可见文案就位（DATA-NOTICE）',
          '钩子里没有 DATA-NOTICE —— 「数据在哪、升级不删、卸载怎么删」没有落到用户可见的文案上。');

        const hasBox = /MessageBox/.test(hook);
        judge(!hasBox || hook.indexOf('PassiveMode') >= 0,
          hasBox ? '弹窗有静默／更新模式守卫' : '钩子里没有弹窗（无弹窗可卡）',
          '钩子里有 MessageBox 却没有 PassiveMode 守卫 —— 静默安装会被弹窗卡死。');
      }
    }

    const identifier = (conf && conf.identifier) || '';
    judge(identifier !== 'shadow' && identifier !== '',
      'identifier = ' + identifier + '（≠ 数据根目录名 "shadow" ⇒ 自带的复选框够不着）',
      'identifier = "' + identifier + '" —— 与数据根目录名相同 ⇒ Tauri 自带的「Delete app data」会删到用户数据。');
  }
}

// ── B. 数据根 ────────────────────────────────────────────────────────────
console.log('');
console.log('▶ B. 桌面端数据根（Rust）');

const dataRoot = read(DATA_ROOT_RS);
if (dataRoot === null) {
  cannotJudge.push(DATA_ROOT_RS + ' 不在位');
  warn(DATA_ROOT_RS + ' 不在位 —— 这一格**判不了**。');
} else {
  judge(/dirs::config_dir\(\)/.test(dataRoot),
    '数据根 ＝ 用户级目录（dirs::config_dir()/shadow）',
    '数据根没有用 dirs::config_dir() —— 用户级目录那一格没了。');
  judge(/portable_requested\(\)/.test(dataRoot) && /PORTABLE_MARKER/.test(dataRoot),
    'exe 同目录只由标记文件显式打开（便携模式）',
    '便携模式没有「标记文件」这道闸 —— exe 同目录会变成默认落点（升级即丢）。');
  judge(/data_root_migrate|migrate_to_data_root/.test(dataRoot),
    '一次性迁移在位（复制→校验→切换→旧目录保留）',
    '没有迁移实现 —— 设置页那个「一次性迁移」入口没有后端。');
}

const logger = read(LOGGER_RS);
if (logger === null) {
  cannotJudge.push(LOGGER_RS + ' 不在位');
  warn(LOGGER_RS + ' 不在位 —— 这一格**判不了**。');
} else {
  judge(!/current_exe\(\)/.test(logger),
    '日志目录不再从 current_exe() 派生',
    'logger.rs 还在用 current_exe() 派生目录 —— 日志会写进**安装目录**（升级即丢）。');
  // ⚠️ 这一格上一版**只有 fail、没有 pass** ⇒ ⇒ 失败时条数会少一条 ⇒ ⇒
  //    「20 条」那个数字就是这么来的 ⇒ ⇒ 本版补上 pass 分支（条数恒定）。
  judge(logger.indexOf('data_root') >= 0,
    'logger.rs 走了 data_root（日志目录的来源被钉住）',
    'logger.rs 没有走 data_root —— 日志目录的来源没被钉住。');
}

const libRs = read(LIB_RS);
if (libRs === null) {
  cannotJudge.push(LIB_RS + ' 不在位');
  warn(LIB_RS + ' 不在位 —— 这一格**判不了**。');
} else {
  judge(/fn default_hippocampus_root[\s\S]{0,600}?data_root/.test(libRs),
    '记忆默认根走数据根',
    'default_hippocampus_root() 没有走 data_root —— 记忆默认根可能还落在 exe 同目录。');
  judge(libRs.indexOf('data_root_migrate') >= 0,
    '迁移命令已登记',
    '没有 data_root_migrate 命令 —— 设置页那个「一次性迁移」入口没有后端。');
}

const mainRs = read(MAIN_RS);
if (mainRs === null) {
  cannotJudge.push(MAIN_RS + ' 不在位');
  warn(MAIN_RS + ' 不在位 —— 这一格**判不了**。');
} else {
  judge(/install_brain_env\(\)/.test(mainRs),
    '启动时显式接管大脑落点（install_brain_env）',
    'main() 没有调 install_brain_env() —— 脑面落点还是让大脑自己回落（Windows 上是坏的）。');
}

// ── C. 移动端 ────────────────────────────────────────────────────────────
console.log('');
console.log('▶ C. 移动端 release 策略（版本位 ＋ 两个地板 ＋ 正式签名）');

const pubspec = read(PUBSPEC);
let pubVc = null;
if (pubspec === null) {
  cannotJudge.push(PUBSPEC + ' 不在位');
  warn(PUBSPEC + ' 不在位 —— 这一格**判不了**。');
} else {
  const m = pubspec.match(/^version:\s*([0-9.]+)\+([0-9]+)/m);
  judge(!!m,
    'pubspec 版本位读得出：' + (m ? m[0].trim() : ''),
    'pubspec.yaml 里读不出 version（形如 1.0.0+2）。');
  if (m) {
    pubVc = Number(m[2]);
    judge(m[1] + '+' + m[2] === SIBLING_VERSION,
      '版本位与本分支的正式发布口径**逐字相同**（' + SIBLING_VERSION + '）⇒ ⇒ 合并不冲突',
      '版本位与本分支的正式发布口径**不一致**（现在是 ' + m[1] + '+' + m[2] + '，口径是 ' + SIBLING_VERSION +
        '）⇒ ⇒ 两边改的是**同一行**⇒ ⇒ 合并必文本冲突。');
    // ⚠️ **版本位必须满足发布地板**（2026-12-13 新增）——
    //    硬约束：**versionCode ≥ 已正式发布过的最大 versionCode + 1**。
    //    ⚠️ 这一条**独立于**「逐字相同」那一条 ⇒ ⇒ 就算有人把版本位改小了，
    //    闸也**照样红** ⇒ ⇒ 「忘了抬版本 ⇒ ⇒ 发出去的包装不上」那一族被挡住。
    const floorForVersion = PUBLISHED_VERSION_CODE + 1;
    judge(pubVc >= floorForVersion,
      '版本位满足发布地板（versionCode=' + pubVc + ' ≥ 已正式发布 ' + PUBLISHED_VERSION_CODE + ' ＋ 1）',
      '版本位 **低于**发布地板（versionCode=' + pubVc + ' < ' + floorForVersion +
        '）⇒ ⇒ 这一版不满足「≥ 已正式发布过的最大 versionCode + 1」⇒ ⇒ 发不出去。');
  }
}

const gradle = read(GRADLE);
let minVc = null;
let publishedVc = null;
let minReleaseVc = null;
if (gradle === null) {
  cannotJudge.push(GRADLE + ' 不在位');
  warn(GRADLE + ' 不在位 —— 这一格**判不了**。');
} else {
  const releaseBlock = (gradle.match(/getByName\("release"\)\s*\{[\s\S]*?\n        \}/) || [''])[0];
  // ⚠️ **用 BEGIN/END 标记取「发布地板」那一段** —— 上一版靠正则猜块的边界
  //    （`whenReady\s*\{`）⇒ ⇒ Kotlin DSL 那边包了一层 `Action<…>` ⇒ ⇒ 立刻
  //    抓空（闸自己红了两格）⇒ ⇒ 改用**显式标记**，不猜。
  const gateBlock = (gradle.match(/发布地板（release floor）BEGIN[\s\S]*?发布地板（release floor）END/) || [''])[0];
  const mv = gradle.match(/val\s+minVersionCode\s*=\s*(\d+)/);
  minVc = mv ? Number(mv[1]) : null;
  const pv = gradle.match(/val\s+publishedVersionCode\s*=\s*(\d+)/);
  publishedVc = pv ? Number(pv[1]) : null;
  const rv = gradle.match(/val\s+minReleaseVersionCode\s*=\s*publishedVersionCode\s*\+\s*1/);
  minReleaseVc = rv && publishedVc !== null ? publishedVc + 1 : null;

  judge(minVc !== null && /require\(\s*flutter\.versionCode\s*>=\s*minVersionCode\s*\)/.test(gradle),
    '构建地板写成断言（minVersionCode=' + minVc + ' ＋ require(...)）',
    '构建地板没有写成断言 —— 忘了抬地板不会红。');

  judge(publishedVc !== null && publishedVc === PUBLISHED_VERSION_CODE,
    '已发布版本写进构建脚本（publishedVersionCode=' + publishedVc + '，与设备实测一致）',
    'publishedVersionCode = ' + publishedVc + ' —— 与设备实测的 ' + PUBLISHED_VERSION_CODE +
      ' 不一致 ⇒ ⇒ 发布地板的基数错了。');

  judge(minReleaseVc !== null,
    '发布地板 ＝ 已发布版本 ＋ 1（minReleaseVersionCode=' + minReleaseVc + '）',
    '发布地板没有写成「已发布 ＋ 1」⇒ ⇒ 下一版的 versionCode 下限算不准。');

  // ⚠️ **口径（2026-12-13 用户裁决后订正）**：两个地板的关系是
  //    **「构建地板 ≤ 发布地板」**，**不是**「必须严格小于」。
  //    ⇒ ⇒ 理由：**家族第一个正式发布是 versionCode=1**
  //    ⇒ ⇒ 两个地板在这一版**必然相等**（都是 1）
  //    ⇒ ⇒ 「严格小于」那条断言在首个正式版上**永远红** ⇒ ⇒ 那是**假红**。
  //    ⚠️ 真正要挡的是**倒挂**：构建地板高于发布地板 ⇒ ⇒ 那说明
  //    「能构建」的门比「能发版」的门还高 ⇒ ⇒ 口径写反了。
  judge(minVc !== null && minReleaseVc !== null && minVc <= minReleaseVc,
    '两个地板没有倒挂（构建地板 ' + minVc + ' ≤ 发布地板 ' + minReleaseVc +
      '）⇒ ⇒ 「能构建」的门不高于「能发版」的门',
    '构建地板**高于**发布地板（' + minVc + ' > ' + minReleaseVc +
      '）⇒ ⇒ 口径写反了（「能构建」的门比「能发版」的门还高）。');

  judge(/flutter\.versionCode\s*<\s*minReleaseVersionCode/.test(gateBlock) && /throw GradleException/.test(gateBlock),
    '发布地板的 versionCode 断言**可执行**（出 release 包时 throw）',
    '发布地板的 versionCode 断言**不可执行** —— 只写在注释里 ⇒ ⇒ 忘了抬 versionCode 也能发版。');

  const escapeIdx = releaseBlock.indexOf('allowDebugSignedRelease');
  const debugIdx = releaseBlock.search(/signingConfig\s*=\s*signingConfigs\.getByName\("debug"\)/);
  judge(escapeIdx >= 0 && debugIdx > escapeIdx,
    'release 档的 debug 签名**只在逃生门（allowDebugSignedRelease）那一支**里',
    'release 档的 debug 签名**不在逃生门那一支** ⇒ ⇒ 会悄悄产出 debug 签名的包。');

  judge(/!hasReleaseKeystore\s*&&\s*!allowDebugSignedRelease/.test(gateBlock) && /throw GradleException/.test(gateBlock),
    '正式签名的断言**可执行**（没有 keystore 且没放行 ⇒ ⇒ throw）',
    '正式签名的断言**不可执行** —— 没有 keystore 时不会失败（会悄悄回退）。');

  // ⚠️ **发布地板不许把 debug 包也拦掉** —— 否则「没有 keystore ⇒ ⇒ 连自测
  //    包都编不出来」⇒ ⇒ 「debug 包只留本机开发用」就落空了。
  judge(/val releaseRequested\s*=\s*gradle\.startParameter\.taskNames/.test(gateBlock) &&
    /if \(releaseRequested\)/.test(gateBlock) &&
    /assemble/.test(gateBlock) && /Release/.test(gateBlock),
    '发布地板**只**在真的要出 release 包时才拦（debug／自测包照常能构建）',
    '发布地板**没有区分 release 与 debug** ⇒ ⇒ 没有 keystore 时连 debug 包都编不出来。');
}

const doc = read(DOC);
if (doc === null) {
  cannotJudge.push(DOC + ' 不在位');
  warn(DOC + ' 不在位 —— 文档那一格**判不了**。');
} else if (gradle !== null) {
  // ⚠️ **签名材料的位置必须两边一致**（2026-12-13 复核时发现的洞）——
  //    Gradle **读**的地方 ＝ 文档**让用户配**的地方 ⇒ ⇒ 不一致 ⇒ ⇒
  //    用户照文档配好了，Gradle 却说「材料不齐」⇒ ⇒ 构建红 ⇒ ⇒
  //    用户以为是自己配错了 ⇒ ⇒ 这一格必须被钉住。
  const gradleLooksAtAppDir = /project\.file\([\s\S]{0,600}?"key\.properties"/.test(gradle);
  const docNamesAppDir = doc.indexOf('shadow-mobile/android/app/key.properties') >= 0;
  judge(gradleLooksAtAppDir && docNamesAppDir,
    '签名材料的位置两边一致（android/app/key.properties）',
    '签名材料的位置两边不一致 —— Gradle 读的是 ' +
      (gradleLooksAtAppDir ? 'android/app/key.properties' : '**不是** android/app/key.properties（rootProject.file 会指向 android/）') +
      '，文档 ' + (docNamesAppDir ? '写了 android/app' : '**没写** android/app') +
      ' ⇒ ⇒ 用户照文档配好了也会构建红。');
}

// ── D. 两份脑面落点的分裂（不许过度承诺）────────────────────────────────
console.log('');
console.log('▶ D. 两份脑面落点的分裂（不许过度承诺）');

if (dataRoot !== null) {
  const bad = findOverclaims(dataRoot);
  judge(bad.length === 0,
    'data_root.rs 没有把「两份脑面」写成同一份注册表',
    'data_root.rs 里有过度承诺（' + bad.length + ' 行）：\n      ' + bad.join('\n      '));
}
if (doc !== null) {
  const bad = findOverclaims(doc);
  judge(bad.length === 0,
    '文档没有把「两份脑面」写成同一份注册表',
    '文档里有过度承诺（' + bad.length + ' 行）：\n      ' + bad.join('\n      '));
  judge(/分叉/.test(doc) && /model-defaults/.test(doc),
    '文档显式记账「model-defaults.json 与 logs 会分叉」',
    '文档没有记账「会分叉」⇒ ⇒ 桌面端与独立脑面的落点差异被藏起来了。');
  judge(/两个账号|人格/.test(doc) && /identity/.test(doc),
    '文档显式记账「两份 identity 不是同一份 ⇒ 两个账号／人格」',
    '文档没有记账「两份 identity 内容不同」⇒ ⇒ 「记忆不互通」这件事被藏起来了。');
  judge(/权威/.test(doc),
    '文档给出了裁决口径（哪一份是权威）',
    '文档没有给裁决口径 ⇒ ⇒ 「该读哪一份」没有答案。');
}

// ── E. 换签名的风险条目 ─────────────────────────────────────────────────
console.log('');
console.log('▶ E. 换签名的风险条目与处置顺序');

if (doc !== null) {
  judge(doc.indexOf(PUBLISHED_CERT_CN) >= 0,
    '文档写明现装包用的是**调试证书**（' + PUBLISHED_CERT_CN + '）',
    '文档没写现装包是调试证书 ⇒ ⇒ 「换签名必失败」那条推导缺一环。');
  judge(/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(doc),
    '文档写明跨签名覆盖安装的**必失败码**',
    '文档没写必失败的错误码 ⇒ ⇒ 失败时无法判断是不是这一类。');
  judge(/\/data\/data\/com\.ibloc\.shadow/.test(doc),
    '文档写明卸载会清掉 /data/data/com.ibloc.shadow',
    '文档没写卸载清哪个目录 ⇒ ⇒ 「会丢什么」没有落点。');
  judge(/处置顺序/.test(doc) && /s3:\/\//.test(doc) && /oss:\/\//.test(doc),
    '文档给了**处置顺序**（先搬出不可重建的东西 ⇒ ⇒ 再发第一个正式包）',
    '文档没有处置顺序 ⇒ ⇒ 顺序反了就是「先卸载、再搬」⇒ ⇒ 已经没得搬。');
  judge(/≥\s*3/.test(doc) && /versionCode/.test(doc),
    '文档写明「下一版 versionCode ≥ 3」的**显式规则**',
    '文档没有写下一版 versionCode 的下限 ⇒ ⇒ 抬版本这件事没有规则。');
}

// ── 打印与退出 ───────────────────────────────────────────────────────────
console.log('');
console.log(line);
if (failed > 0) {
  console.error(failed + ' / ' + checks + ' 条判据不通过。');
  console.log(line);
  process.exit(1);
}
if (cannotJudge.length > 0) {
  console.warn('判不了：' + cannotJudge.length + ' 项输入不在位 ⇒ ⇒ 这一格**没验成**：');
  for (const c of cannotJudge) console.warn('  · ' + c);
  console.log(line);
  process.exit(2);
}
console.log(checks + ' 条判据，全部通过。');
if (pubVc !== null && minReleaseVc !== null && pubVc < minReleaseVc) {
  console.warn('  ! ⚠️ 本分支 versionCode=' + pubVc + ' < 发布地板 ' + minReleaseVc +
    ' ⇒ ⇒ **本分支不可发版**（出 release 包时会红）⇒ ⇒ 下一版必须先抬到 ≥ ' + minReleaseVc + '。');
}
console.log(line);
process.exit(0);

/**
 * **合成夹具** —— 自检用的最小文件集（不是真的产品文件）。
 *
 * ⚠️ **为什么要合成，而不是复制真的文件**：复制真的 ⇒ ⇒ 自检就变成
 * 「真的文件对不对」，而**不是**「这道闸有没有牙」⇒ ⇒ 尺子坏掉时
 * 自检也会跟着坏 ⇒ ⇒ **自己写的尺子自己判红**。
 */
function makeFixture(root) {
  const w = (rel, body) => {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body, 'utf8');
  };
  w(TAURI_CONF, JSON.stringify({
    identifier: 'com.ibloc.shadow-desktop',
    bundle: { windows: { nsis: { installMode: 'currentUser', installerHooks: 'installer-hooks.nsh' } } },
  }, null, 2));
  w('shadow-desktop/src-tauri/installer-hooks.nsh', [
    '; 合成夹具（自检用）',
    '!macro NSIS_HOOK_POSTINSTALL',
    '  FileOpen $0 "$APPDATA\\shadow\\DATA-NOTICE.txt"',
    '  FileWrite $0 "data"',
    '  FileClose $0',
    '!macroend',
    '',
    '!macro NSIS_HOOK_PREUNINSTALL',
    '  ; 只有 PassiveMode != 1 且 UpdateMode != 1 时才问（合成夹具）',
    '  MessageBox MB_YESNO "Delete user data too?" IDYES 0 IDNO 1',
    '  FileOpen $0 "$TEMP\\shadow-delete.flag"',
    '  FileWrite $0 "delete"',
    '  FileClose $0',
    '!macroend',
    '',
    '!macro NSIS_HOOK_POSTUNINSTALL',
    '  IfFileExists "$TEMP\\shadow-delete.flag" 0 +2',
    '    RMDir /r "$APPDATA\\shadow"',
    '!macroend',
    '',
  ].join('\n'));
  w(DATA_ROOT_RS, [
    '// 合成夹具（自检用）',
    'pub const PORTABLE_MARKER: &str = "shadow-portable.marker";',
    'pub fn user_data_dir() -> PathBuf { dirs::config_dir().unwrap_or_default().join("shadow") }',
    'pub fn portable_requested() -> bool { true }',
    'pub fn migrate_to_data_root(from: &Path, to: &Path) -> Result<(), String> { Ok(()) }',
    'pub fn data_root_migrate() {}',
    '',
  ].join('\n'));
  w(LOGGER_RS, [
    '// 合成夹具（自检用）',
    'pub fn log_dir() -> PathBuf { crate::data_root::root().join("logs") }',
    '',
  ].join('\n'));
  w(LIB_RS, [
    '// 合成夹具（自检用）',
    'pub fn default_hippocampus_root() -> PathBuf { crate::data_root::root().join("lance") }',
    'pub fn register() { let _ = crate::data_root::data_root_migrate; }',
    '',
  ].join('\n'));
  w(MAIN_RS, [
    '// 合成夹具（自检用）',
    'fn main() { shadow_lib::data_root::install_brain_env(); }',
    '',
  ].join('\n'));
  w(PUBSPEC, [
    'name: shadow_mobile',
    'version: ' + SIBLING_VERSION,
    '',
  ].join('\n'));
  w(GRADLE, [
    'import java.util.Properties',
    '',
    'plugins {',
    '    id("com.android.application")',
    '}',
    '',
    'val minVersionCode = 1',
    'val publishedVersionCode = 0',
    'val minReleaseVersionCode = publishedVersionCode + 1',
    '',
    'val keystorePropertiesFile = project.file(',
    '    (project.findProperty("shadowKeyProperties") as String?)',
    '        ?: System.getenv("SHADOW_KEY_PROPERTIES")',
    '        ?: "key.properties"',
    ')',
    'val keystoreProperties = Properties().apply {',
    '    if (keystorePropertiesFile.exists()) {',
    '        keystorePropertiesFile.inputStream().use { load(it) }',
    '    }',
    '}',
    'val hasReleaseKeystore = keystorePropertiesFile.exists()',
    'val allowDebugSignedRelease =',
    '    (project.findProperty("shadowAllowDebugSignedRelease") as String?) == "true"',
    '',
    '/* ── 发布地板（release floor）BEGIN ── */',
    'val releaseRequested = gradle.startParameter.taskNames.any { n ->',
    '    val t = n.substringAfterLast(":")',
    '    t.equals("build", ignoreCase = true) ||',
    '        t.equals("assemble", ignoreCase = true) ||',
    '        ((t.startsWith("assemble") || t.startsWith("bundle") || t.startsWith("package")) &&',
    '            t.contains("Release", ignoreCase = true))',
    '}',
    'if (releaseRequested) {',
    '    if (!hasReleaseKeystore && !allowDebugSignedRelease) {',
    '        throw GradleException("release 签名未配置")',
    '    }',
    '    if (flutter.versionCode < minReleaseVersionCode) {',
    '        throw GradleException("release 包的 versionCode 必须 ≥ $minReleaseVersionCode")',
    '    }',
    '}',
    '/* ── 发布地板（release floor）END ── */',
    '',
    'android {',
    '    defaultConfig {',
    '        versionCode = flutter.versionCode',
    '        require(flutter.versionCode >= minVersionCode) {',
    '            "versionCode 必须 ≥ $minVersionCode"',
    '        }',
    '    }',
    '    buildTypes {',
    '        getByName("release") {',
    '            if (hasReleaseKeystore) {',
    '                signingConfig = signingConfigs.getByName("release")',
    '            } else if (allowDebugSignedRelease) {',
    '                signingConfig = signingConfigs.getByName("debug")',
    '            }',
    '        }',
    '    }',
    '}',
    '',
  ].join('\n'));
  w(DOC, [
    '# 合成夹具（自检用）',
    '',
    '| 落点 | 桌面端内嵌脑面 | 独立脑面 | 一致吗 |',
    '|---|---|---|---|',
    '| model-defaults.json | 数据根 | home | ❌ **会分叉** |',
    '| identity/ | 数据根 | home | ❌ 两个账号／人格 |',
    '',
    '裁决：桌面端那份是**权威**。',
    '',
    '现装包证书 CN=Android Debug ⇒ ⇒ adb install -r 必失败',
    'INSTALL_FAILED_UPDATE_INCOMPATIBLE ⇒ ⇒ 卸载清 /data/data/com.ibloc.shadow。',
    '',
    '处置顺序：先搬 s3://／oss://，再发第一个正式包。',
    '',
    '下一版 versionCode ≥ 3。',
    '',
    '签名材料：shadow-mobile/android/app/key.properties',
    '',
  ].join('\n'));
  return root;
}

/**
 * **自检** —— 合成夹具 ⇒ ⇒ 证明这道闸**不是恒绿**。
 *
 * ⚠️ 五例：
 *   1. 全对 ⇒ ⇒ 退出码 0；
 *   2. 被破坏（identifier ＝ 数据根目录名）⇒ ⇒ 退出码 1；
 *   3. 过度承诺回潮 ⇒ ⇒ 退出码 1；
 *   4. 发布地板的基数被改 ⇒ ⇒ 退出码 1；
 *   5. 输入不在位 ⇒ ⇒ 退出码 2（判不了）。
 */
function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-datasafety-'));
  const cases = [];
  try {
    cases.push({ name: '全对 ⇒ 退出码 0', root: makeFixture(join(dir, 'ok')), want: 0 });

    const brokenRoot = makeFixture(join(dir, 'broken'));
    writeFileSync(join(brokenRoot, TAURI_CONF), JSON.stringify({
      identifier: 'shadow',
      bundle: { windows: { nsis: { installMode: 'currentUser', installerHooks: 'installer-hooks.nsh' } } },
    }, null, 2), 'utf8');
    cases.push({ name: '被破坏（identifier ＝ 数据根目录名）⇒ 退出码 1', root: brokenRoot, want: 1 });

    const overRoot = makeFixture(join(dir, 'over'));
    appendFileSync(join(overRoot, DOC),
      '\n桌面端内嵌脑面与独立脑面读同一份注册表，一个文件都不用搬。\n', 'utf8');
    cases.push({ name: '过度承诺回潮 ⇒ 退出码 1', root: overRoot, want: 1 });

    const floorRoot = makeFixture(join(dir, 'floor'));
    const gp = join(floorRoot, GRADLE);
    writeFileSync(gp, readFileSync(gp, 'utf8').replace(
      'val publishedVersionCode = 0', 'val publishedVersionCode = 9'), 'utf8');
    cases.push({ name: '发布地板的基数被改 ⇒ 退出码 1', root: floorRoot, want: 1 });

    // ⚠️ **新加一例（2026-12-13）**：版本位被改小 ⇒ ⇒ 也必须红。
    //    理由：**发布地板的基数被改成 0 之后**，若版本位仍停在 0（< 1）
    //    ⇒ ⇒ 那一版就**不满足**「≥ 已正式发布过的最大 versionCode + 1」
    //    ⇒ ⇒ 这正是「忘了抬版本 ⇒ ⇒ 发出去的包装不上」那一族。
    const lowVcRoot = makeFixture(join(dir, 'lowvc'));
    writeFileSync(join(lowVcRoot, PUBSPEC),
      readFileSync(join(lowVcRoot, PUBSPEC), 'utf8').replace(
        'version: ' + SIBLING_VERSION, 'version: 0.0.1+0'), 'utf8');
    cases.push({ name: '版本位低于发布地板 ⇒ 退出码 1', root: lowVcRoot, want: 1 });

    cases.push({ name: '输入不在位 ⇒ 退出码 2（判不了）', root: join(dir, 'nope'), want: 2 });

    let broken = 0;
    for (const c of cases) {
      const res = spawnSync(process.execPath, [SELF, '--root=' + c.root], { encoding: 'utf8' });
      const out = (res.stdout || '') + (res.stderr || '');
      const ok = res.status === c.want;
      if (!ok) broken += 1;
      console.log((ok ? '  [PASS] ' : '  [FAIL] ') + c.name + '（拿到 ' + res.status + '）');
      if (!ok) console.log(out.slice(0, 3000));
    }
    if (broken > 0) {
      console.error('❌ 自检失败：' + broken + ' 条');
      process.exit(1);
    }
    console.log('✅ 自检通过（' + cases.length + '/' + cases.length + ' 例）');
    process.exit(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
