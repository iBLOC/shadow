#!/usr/bin/env node
/**
 * Legacy residue 闸 —— **跨仓入口**（一个入口扫全部 iBLOC 仓）
 *
 * ⚠️ 判据（算法）不在这里 ⇒ 在 `./lib/legacy-residue.mjs`（唯一一份）。
 *    每个仓的数据在 `./lib/legacy-registry.mjs`。
 *
 * ── 为什么要有这道闸（2026-11 的实测教训）────────────────────────────
 * 用户拍板：「Cortex 是过时概念应该删除」。
 * ⚠️ 但 iBLOC 这套栈是**十几个独立 git 仓** ⇒ 闸只住在 shadow 仓的话，
 *    **另外那些仓没人盯** ⇒ 实测真挖出来的：
 *      · prefrontal 的 tool 描述里写着「Execute a registered workflow in Cortex」
 *        —— **LLM 读得到的那一行**（模型据此理解工具）；
 *      · 三个叶区（occipital / parietal / temporal）**只认旧环境变量**
 *        `CORTEX_URL` ⇒ 新部署按新名配 `ENCEPHALON_URL` 就会**注册不上**。
 * ⇒ ⇒ 这道闸把**每个仓**都纳管进来。
 *
 * ── 覆盖面的可读性（防「静默漏掉」）─────────────────────────────────
 * ⚠️ 闸最危险的失败模式不是「报红」而是**「漏掉一个仓还报绿」**。
 * ⇒ 所以每次跑都打印：
 *    ① 自动发现了哪些仓；
 *    ② 哪些仓由**自己的**闸管（不重复扫）；
 *    ③ 哪些仓**没登记**在本表里（⇒ 明确列出来 ⇒ 看得见的缺口）。
 *
 * ── 三条「覆盖面」判据（2026-11-04 新加）────────────────────────────
 * ⚠️ 这三条不是样式，是**「绿灯到底意味着什么」的保证**：
 * ① **假绿**：一个仓扫了 **0 个文件**却报「✓ 残留 0 处」⇒ 判据对着空气跑
 *    ⇒ 那不是「干净」，是「没判」⇒ **阻断**。
 *    （真事：lance-graph 的 scanDirs 写的两个目录**都不存在** ⇒ 扫了 0 个文件，
 *      闸一路绿了整整一轮 —— 而它 69 个 Rust 文件 + 60 个 Python 文件从没被看过。）
 * ② **缺仓**：登记在册的仓**没检出** ⇒ 它的残留本闸看不见。
 *    ⇒ CI 上（检出清单是确定的）⇒ **阻断**；本地 ⇒ 明确列出来（看得见的缺口）。
 * ③ **CI 清单对账**：shadow 的 ci.yml 里 legacy-residue-stack 这个 job checkout 了
 *    哪些仓 ⇒ 与注册表算出来的 CI_CHECKOUT **必须一致**
 *    ⇒ YAML 少检一个仓 ⇒ **闸自己报红**（而不是 CI 悄悄少扫一半）。
 *
 * 用法（从 shadow 仓根跑）：
 *   node scripts/check-legacy-residue-all.mjs             # 主流程
 *   node scripts/check-legacy-residue-all.mjs --as-subscope  # 作为根仓闸的子范围（兄弟仓没检出 ⇒ 不阻断）
 *   node scripts/check-legacy-residue-all.mjs --self-test # 自检
 *
 * 退出码：0 = 全绿 / 1 = 有残留或覆盖缺口 / 2 = 判不了（豁免条目腐烂 / 引擎缺失）
 */

import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { runGate, runSelfTest, listTextFiles } from './lib/legacy-residue.mjs';
// ⚠️ 2026-12-15：判据 ④ 要**逐字节**比两份引擎 ⇒ ⇒ 必须**行尾归一**
//    （仓里 blob 全 LF；Windows 工作树 core.autocrlf 检出成 CRLF ⇒ ⇒
//    直接比字节 = 平台相关 ⇒ ⇒ 本地红 CI 绿，或反过来 ⇒ ⇒ 那不是判据是运气）。
import { normalizeEol } from './lib/eol.mjs';
import {
  REGISTRY,
  RETIRED_REPOS,
  SELF_OWNED,
  ENGINE_CARRIERS,
  SHADOW_ROOT,
  discoverRepos,
  repoSearchRoots,
  CI_CHECKOUT,
  LOCAL_ONLY,
  COMMON_EXCLUDE_DIRS,
  REPO_FAMILIES,
} from './lib/legacy-registry.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));

/** 在 CI 上跑？（GitHub Actions / 通用 CI 环境变量） */
const IS_CI = process.env.GITHUB_ACTIONS === 'true' || process.env.CI === 'true';
/**
 * ⚠️ **本轮是「根仓闸的一个子范围」吗？**（--as-subscope）
 *
 * ⚠️ **为什么要有这一档（2026-11-05 真 CI 首跑实测）** —— 根仓闸把跨仓闸当作
 *    **第四个范围** spawn 进来 ⇒ ⇒ 而 Desktop Build 那个 job **只检出本仓**
 *    ⇒ ⇒ 登记在册的兄弟仓在那里全是「没检出」⇒ ⇒ 判据 ② 判它们为**阻断**
 *    ⇒ ⇒ 那个 job **永远红**（实测：它红在「Cortex residue check」这一步，
 *    而闸自己的三个范围全绿 —— 残留 0 处）。
 * ⇒ ⇒ 而「兄弟仓没检出」是**环境问题**，不是代码问题 ⇒ ⇒ 跟本仓既有的
 *    「存在才扫」写法一致（见 check-brain-chain.mjs）⇒ ⇒ 子范围这一档**不阻断**。
 * ⇒ ⇒ 而**专门的**跨仓 job（legacy-residue-stack）直接跑本脚本 ⇒ ⇒ 没有这个
 *    标记 ⇒ ⇒ 那里「检出清单少一个仓」仍然**阻断**（那才是真缺口）。
 */
const AS_SUBSCOPE = process.argv.includes('--as-subscope');
/**
 * ⚠️ 2026-12-16：**只对「CI 检出清单」**（不扫任何仓）⇒ ⇒ 用作 CI 的**前置自检**。
 *
 * ⚠️ 为什么要有这一档：清单里写错一个仓 ⇒ ⇒ actions/checkout 404 ⇒ ⇒
 *    整个 job **死在 checkout 步骤** ⇒ ⇒ 后面的兄弟仓一个都检不出 ⇒ ⇒
 *    **全部闸步骤被跳过** ⇒ ⇒ 读数「0 道 ｜ 真判 0」——一盏说不出自己验了什么的灯。
 *    ⇒ ⇒ 这一档在**任何检出之前**先把清单对一遍 ⇒ ⇒ 坏了当场出声。
 * ⚠️ 它**不是闸**（CI 里不走 run-gate-once）⇒ ⇒ 不落判读记录 ⇒ ⇒ 不重复计分母。
 */
const CI_MANIFEST_ONLY = process.argv.includes('--ci-manifest-only');

const line = '='.repeat(72);
console.log(line);
console.log('Legacy residue 闸 —— 跨仓入口');
console.log(line);

// ⚠️ 兄弟仓在两个可能的位置（本地 = shadow 的兄弟目录；CI = shadow 仓根之下）
//    ⇒ 两个都扫 ⇒ 否则另一种布局下会「扫到 0 个仓却报全绿」（假绿）。
const searchRoots = repoSearchRoots(SHADOW_ROOT);
const repos = discoverRepos(searchRoots, SHADOW_ROOT);
const found = new Map(repos.map((r) => [r.name, r.path]));

// ⚠️ 2026-12-15：**兄弟仓可以在隔离工作树里** —— 家族的纪律是「改动只落隔离工作树」
//    ⇒ ⇒ 判据 ④ 必须能**指着工作树**判 ⇒ ⇒ 否则这道闸只能对着主检出跑
//    ⇒ ⇒ 它自己在工作树里没法被验（而工作树里的引擎正是本刀要验的那一份）。
//    ⇒ 环境变量：SHADOW_SIBLING_REPOS="名字=路径;名字=路径"（分号分隔，Windows 路径带盘符）。
//    ⚠️ **只影响「在哪儿找」**，不影响「判什么」⇒ ⇒ 判据语义一字未改。
for (const pair of (process.env.SHADOW_SIBLING_REPOS || '').split(';')) {
  const s = pair.trim();
  if (!s) continue;
  const idx = s.lastIndexOf('=');
  if (idx <= 0) {
    console.error('  ⚠️ SHADOW_SIBLING_REPOS 有一条写坏了（要「名字=路径」）：' + s);
    continue;
  }
  const nm = s.slice(0, idx).trim();
  const pth = resolve(s.slice(idx + 1).trim());
  if (!nm || !pth) continue;
  found.set(nm, pth);
  const hit = repos.find((r) => r.name === nm);
  if (hit) {
    hit.path = pth;
    hit.override = true;
  } else {
    repos.push({ name: nm, path: pth, override: true });
  }
}
repos.sort((a, b) => a.name.localeCompare(b.name));

console.log('');
console.log('▶ 自动发现的仓（所有带 .git 目录的一层子目录）');
for (const r of searchRoots) console.log('  扫描位置：' + r);
for (const r of repos) {
  const own = r.override
    ? '（**路径覆盖** · SHADOW_SIBLING_REPOS）'
    : (SELF_OWNED.has(r.name)
        ? '（自有闸）'
        : (RETIRED_REPOS[r.name]
            ? '（已退役 · 不判）'
            : (REGISTRY[r.name] ? '（本表管）' : '（⚠️ 未登记）')));
  console.log('  · ' + r.name.padEnd(24) + own);
}

// ⚠️ **未登记的仓 = 看得见的缺口** —— 明确列出来（这是本闸最重要的一段输出）
// ⚠️ **已退役的仓不算「未登记」** —— 退役是**主动**不做这一格（登记在 RETIRED_REPOS 里），
//    不是「漏了」⇒ ⇒ 不阻断（但会在上面的清单里打印出来 ⇒ 看得见）。
const unregistered = repos.filter(
  (r) => !SELF_OWNED.has(r.name) && !RETIRED_REPOS[r.name] && !REGISTRY[r.name],
);
if (unregistered.length > 0) {
  console.log('');
  console.log('✗ 未登记的仓（它们的 cortex 残留**本闸看不见** —— 这是**缺口**，不是干净）：');
  for (const r of unregistered) {
    console.log('  · ' + r.name + '  ⇒ 要么在 lib/legacy-registry.mjs 里登记，要么它本来就干净（那就写进注释里说明）。');
  }
  console.log('');
  console.log('  ⇒ ⚠️ 这一格**阻断**（退出码 1）：「有闸但漏了仓」比「没有闸」更危险');
  console.log('    （前者读起来像「已经清干净了」）。');
}

// ── 判据 ③：CI 清单对账（YAML 与注册表必须一致）──────────────────────
/**
 * 读 shadow 仓 ci.yml 里 `legacy-residue-stack` 这一个 job 的 checkout 清单。
 * ⚠️ 只认这一个 job —— 别的 job 也 checkout 兄弟仓（desktop-e2e 那个 job 就 checkout 了 9 个）
 *    ⇒ 把整份 YAML 的 repository: 都算进来会**误判成对不上**。
 * @returns {string[]|null} 仓名列表；null = 找不到这个 job
 */
function readCiCheckoutList() {
  const ymlPath = join(SHADOW_ROOT, '.github', 'workflows', 'ci.yml');
  if (!existsSync(ymlPath)) return null;
  const src = readFileSync(ymlPath, 'utf8');
  const lines = src.split(/\r?\n/);
  const start = lines.findIndex((l) => /^ {2}legacy-residue-stack:\s*$/.test(l));
  if (start < 0) return null;
  const names = new Set();
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    // 下一个 job 开始（两个空格缩进 + 非空格）⇒ 本 job 段落结束
    if (/^ {2}\S/.test(l)) break;
    const m = l.match(/repository:\s*iBLOC\/([A-Za-z0-9._-]+)/);
    if (m) names.add(m[1]);
  }
  return [...names].sort();
}

/**
 * **判据 ⑤**：给一份「检出清单」，指出里面**不该在**的仓。
 *
 * ⚠️ 为什么要单独拎出来（2026-12-16 真 CI 实测）：清单里混进一个**GitHub 上
 *    不存在**的仓（当时是 mirage）⇒ ⇒ actions/checkout 404 ⇒ ⇒ **整个 job
 *    死在 checkout 步骤** ⇒ ⇒ 后面的兄弟仓一个都检不出 ⇒ ⇒ 全部闸被跳过
 *    ⇒ ⇒ 读数「0 道 ｜ 真判 0」——一盏**说不出自己验了什么**的灯。
 * ⇒ ⇒ 这一族要在**检出之前**就被抓住 ⇒ ⇒ 故做成纯函数（可喂合成夹具做负控）。
 *
 * @param {string[]|null} list 仓名列表（ci.yml 的检出清单）
 * @returns {{localOnly: string[], unregistered: string[]}}
 */
function ciListProblems(list) {
  const names = list || [];
  return {
    // ⚠️ **CI 检不出的仓**（纯本地仓 / 不在 GitHub / 只是某个仓的 clone）
    //    ⇒ ⇒ 它在 checkout 步骤**必然 404** ⇒ ⇒ 必须拦在清单之外。
    localOnly: names.filter((n) => LOCAL_ONLY[n]),
    // ⚠️ **没人管的仓**（不在注册表里）⇒ ⇒ 它的残留**没有闸在看**。
    //    ⚠️ SELF_OWNED 的仓**不是坏仓** —— encephalon 检出是为判据 ④
    //    比对引擎副本 ⇒ ⇒ 必须豁免。
    unregistered: names.filter((n) => !REGISTRY[n] && !SELF_OWNED.has(n)),
  };
}

/**
 * **判据 ④ⓒ（2026-12-21 收口）**：ci.yml 的 legacy-residue-stack 检出清单里
 * **必须包含全部副本仓**（ENGINE_CARRIERS）。
 *
 * ⚠️ 为什么要这一格：判据 ④ 在 CI 上跑不跑，取决于那个 job **有没有检出副本仓**。
 *    旧对账把「另检出 SELF_OWNED 的仓」当成纯信息 ⇒ ⇒ 哪天 ci.yml 把 encephalon
 *    那条 checkout 删了 ⇒ ⇒ 对账照旧「对得上」（CI_CHECKOUT 本来就不含 SELF_OWNED）
 *    ⇒ ⇒ 判据 ④ 在 CI 上**永远没判到**还没人知道 ⇒ ⇒ 「未检出不阻断」的 CI 版形状。
 * ⇒ ⇒ 故做成纯函数（可喂合成夹具做负控）。
 *
 * @param {string[]|null} list 仓名列表（ci.yml 的检出清单）
 * @returns {{carrierMissing: string[]}}
 */
function ciCarrierProblems(list) {
  const names = list || [];
  return { carrierMissing: ENGINE_CARRIERS.filter((n) => !names.includes(n)) };
}

let ciList = null;
let ciMissing = [];
let ciExtra = [];
let ciSelfOwned = [];
// ⚠️ 2026-12-16（**判据 ⑤**）：清单里混进的**两类坏仓**。
let ciLocalOnly = [];
let ciUnregistered = [];
// ⚠️ 2026-12-21（**判据 ④ⓒ**）：副本仓不在清单里 ⇒ 那个 job 不检出它 ⇒ CI 上判据 ④ 永远没判到。
let ciCarrierMissing = [];
{
  ciList = readCiCheckoutList();
  const want = new Set(CI_CHECKOUT);
  const got = new Set(ciList || []);
  ciMissing = CI_CHECKOUT.filter((n) => !got.has(n));
  // ⚠️ **SELF_OWNED 的仓不是「多检」** —— 它们自己管自己的残留，
  //    但**判据 ④（引擎副本一致性）要比对它们的引擎副本** ⇒ ⇒ 必须检出。
  //    ⇒ ⇒ 把它剔出「多检」（否则会报一条**假的**漂移）⇒ ⇒ 但要**打印出来**。
  ciExtra = [...got].filter((n) => !want.has(n) && !SELF_OWNED.has(n));
  ciSelfOwned = [...got].filter((n) => SELF_OWNED.has(n) && n !== 'shadow');
  // ⚠️ 2026-12-16（**判据 ⑤**）：「多检」这个笼统说法要**拆开** ——
  //    ① **CI 检不出的仓**（LOCAL_ONLY）⇒ ⇒ 它**必然死在 checkout 步骤**；
  //    ② **没人管的仓**（不在注册表里）⇒ ⇒ 它的残留**没有闸在看**。
  //    ⇒ ⇒ 两类都**阻断**（原来「多检无害」的说法会把这一族放过去）。
  const problems = ciListProblems(ciList);
  ciLocalOnly = problems.localOnly;
  ciUnregistered = problems.unregistered;
  // ⚠️ 2026-12-21（**判据 ④ⓒ**）：副本仓必须在清单里 ⇒ ⇒ 判据 ④ 在 CI 上才真的跑。
  ciCarrierMissing = ciCarrierProblems(ciList).carrierMissing;
  console.log('');
  console.log('▶ CI 清单对账（ci.yml 的 legacy-residue-stack job ↔ 注册表）');
  if (ciList === null) {
    console.log('  ⚠️ 在 ci.yml 里找不到 legacy-residue-stack 这个 job ⇒ 对不了账。');
  } else {
    console.log('  ci.yml 检出 ' + ciList.length + ' 个仓 / 注册表要求 ' + CI_CHECKOUT.length + ' 个');
    for (const n of CI_CHECKOUT) {
      console.log('    ' + (got.has(n) ? '✓' : '✗') + ' ' + n);
    }
    if (ciSelfOwned.length > 0) {
      console.log('  · 另检出 SELF_OWNED 的仓（判据 ④ 要比对引擎副本，**不被本闸扫描**）：' + ciSelfOwned.join(', '));
    }
    if (ciExtra.length > 0) {
      console.log('  ✗ ci.yml 多检了：' + ciExtra.join(', ') + '  ⇒ 这几仓要么「CI 检不出」要么「没人管」（明细见下面的判据 ⑤）⇒ ⇒ 说明两边漂了。');
    }
    if (ciMissing.length > 0) {
      console.log('  ✗ ci.yml **少检了**：' + ciMissing.join(', '));
      console.log('    ⇒ 这些仓的残留在 CI 上**没人判** ⇒ 阻断。');
      console.log('    ⇒ 修法：在 ci.yml 的 legacy-residue-stack job 里补 checkout 步骤。');
    }
    // ⚠️ 2026-12-16（**判据 ⑤**）：下面两类**同样阻断** —— 原来它们被笼统地
    //    叫「多检（无害）」⇒ ⇒ 而「无害」恰好是那一族的真名：清单里写一个
    //    检不出的仓 ⇒ ⇒ 整个 job 死在 checkout 步骤 ⇒ ⇒ 一盏说不出自己验了什么的灯。
    if (ciLocalOnly.length > 0) {
      console.log('  ✗ ci.yml 清单里混进了 **CI 检不出的仓**：' + ciLocalOnly.join(', '));
      console.log('    ⇒ 这些仓**在 GitHub 上不存在**（纯本地仓 / 不在 GitHub）⇒ ⇒ actions/checkout **必然 404**');
      console.log('    ⇒ ⇒ 整个 job 会**死在 checkout 步骤** ⇒ ⇒ 后面的兄弟仓一个都检不出 ⇒ ⇒ 全部闸被跳过');
      console.log('    ⇒ ⇒ 修法：从 ci.yml 的清单里去掉 ⇒ ⇒ 并在 lib/legacy-registry.mjs 登记 ciCheckout:false ＋ ciReason。');
    }
    if (ciUnregistered.length > 0) {
      console.log('  ✗ ci.yml 清单里检出了 **没人管的仓**：' + ciUnregistered.join(', '));
      console.log('    ⇒ 它们**不在注册表里** ⇒ ⇒ 它们的残留**没有闸在看** ⇒ ⇒ 阻断。');
      console.log('    ⇒ ⇒ 修法：登记进 lib/legacy-registry.mjs（写清扫哪些目录）⇒ ⇒ 或者从清单里去掉。');
    }
    // ⚠️ 2026-12-21（**判据 ④ⓒ**）：清单里必须有副本仓（与判据 ⑤ 反向：⑤ 抓多进来的，④ⓒ 抓漏掉的）。
    if (ciCarrierMissing.length > 0) {
      console.log('  ✗ ci.yml 清单里**没有副本仓**（判据 ④ 要比对引擎的仓）：' + ciCarrierMissing.join(', '));
      console.log('    ⇒ 清单里没有它 ⇒ 那个 job 不检出它 ⇒ ⇒ 判据 ④ 在 CI 上**永远没判到** ⇒ ⇒ 阻断。');
      console.log('    ⇒ ⇒ 修法：在 ci.yml 的 legacy-residue-stack job 里给它补 checkout 步骤。');
    }
  }
}

// ⚠️ 2026-12-16：**只对清单**这一档（CI 的前置自检）⇒ ⇒ 不扫任何仓 ⇒ ⇒
//    它的作用是「**在任何检出之前**就说清楚清单坏在哪」。
if (CI_MANIFEST_ONLY) {
  const bad = ciMissing.length > 0 || ciLocalOnly.length > 0 || ciUnregistered.length > 0 || ciCarrierMissing.length > 0;
  console.log('');
  console.log(bad
    ? '✗ CI 检出清单**对不上**（见上面）⇒ ⇒ 修好再检出（这一步不扫仓）。'
    : '✓ CI 检出清单对得上（判据 ③ 逐字一致 ＋ 判据 ⑤ 零坏仓 ＋ 判据 ④ⓒ 副本仓都在）⇒ ⇒ 可以检出。');
  process.exit(bad ? 1 : 0);
}

// ── 判据 ④：引擎副本一致性（全家族任何一份副本都必须与 shadow 一致）────────
// ⚠️ 这份引擎在 shadow 与脑仓**各有一份**（独立 git 仓 ⇒ 没法 import 同一份
//    ⇒ ⇒ 只能复制 ⇒ ⇒ 复制品的一致性只能靠**闸**来守）。
//    2026-11-06 改名刀：本仓那份改姓 scripts/lib/legacy-residue.mjs；
//    脑仓那份保持旧名 scripts/lib/cortex-residue.mjs。
//    ⚠️ 2026-12-15 改法：**旧名也照样比** —— 原写法是「旧名存在 ⇒ 只打印注记、
//    不比对、不阻断」⇒ ⇒ 脑仓那份引擎「存在但不被比」⇒ ⇒ 两仓漂了没人知道
//    ⇒ ⇒ 2026-12-15 那次断链（脑仓引擎压根不在 ⇒ 闸 EXIT=2「判不了」）
//    就是这么漏过去的 ⇒ ⇒ 现在：**名字是旧名，内容照样逐字节比** ⇒ ⇒ 漂了判红。
//    ⚠️ 比之前**归一行尾**（行尾无关）—— 仓里 blob 全 LF，Windows 工作树
//    core.autocrlf 检出成 CRLF ⇒ ⇒ 直接比字节 = 平台相关（本地红 / CI 绿）
//    ⇒ ⇒ 那不是判据，是运气 ⇒ ⇒ 只归一行尾，内容差异仍然判漂移。
//    ⚠️ 2026-12-21 **收口**（台账 P2 ④❸ ＋ context.md 待定⑩）三腿：④ⓐ 比对面从
//    SELF_OWNED 扩到**全家族**（任何已检出仓里出现任一名字的副本都必须逐字一致）；
//    ④ⓑ 副本仓**已检出**而副本两名字都不在 ⇒ **阻断**（原来只打印「不判」）；
//    ④ⓒ ci.yml 的 legacy-residue-stack 检出清单**必须含全部副本仓**（见上面）。

/**
 * **判据 ④ⓐ／④ⓑ（2026-12-21 收口）的判读纯函数**：给「各仓副本」的**事实表**，
 * 判出「漂移」与「缺失」⇒ ⇒ 主流程与自检**用同一份**（自检测的就是主流程用的那一份）：
 * 负控喂合成夹具 ⇒ 正控喂本轮真实读数。
 *
 * @param {string|null} mineText 本仓引擎归一行尾后的文本（null = 本仓那份读不到 ⇒ 没法判漂移）
 * @param {Array<{name: string, present: boolean, text?: string}>} entries
 *   **已检出仓**的副本事实表：present=true ⇒ text = 副本归一行尾后的文本；
 *   present=false = 仓已检出而两名字都不在。整仓未检出的对象**不进表** ⇒ 不判 ⇒ 不误伤
 *   （desktop subscope 的既有口径；CI 那一格由判据 ④ⓒ 保证检出清单含副本仓）。
 * @param {string[]} carriers 应当带副本的仓名（ENGINE_CARRIERS）
 * @returns {{drifted: string[], missing: string[]}} drifted = 内容不一致（④ⓐ ⇒ 阻断）；
 *   missing = 应当带副本的仓已检出而副本不在（④ⓑ ⇒ 阻断）。
 */
function engineParityProblems(mineText, entries, carriers) {
  const drifted = [];
  const missing = [];
  for (const e of entries) {
    if (!e.present) {
      if (carriers.includes(e.name)) missing.push(e.name);
      continue;
    }
    if (mineText !== null && e.text !== mineText) drifted.push(e.name);
  }
  return { drifted, missing };
}

let cannotJudge = 0;
const parityGaps = [];
let parityChecked = 0;
// ⚠️ 2026-12-21（**判据 ④ⓑ 收口**）：副本仓**已检出**而副本两名字都不在 ⇒ **阻断**
//    （原写法只打印「仓里没有这份引擎 ⇒ 不判」就 continue —— 2026-12-15 断链的形状；
//    那次靠退出码 2 兜底 ⇒ ⇒ ⓑ 把它变成判据 ④ 自己的红）。
const engineMissing = [];
// ⚠️ 比对事实表：自检的**副本正控**从这里取本轮真实读数 ⇒ 自检测的就是这一轮的主流程。
const parityEntries = [];
{
  const ENGINE_REL = join('scripts', 'lib', 'legacy-residue.mjs');
  // ⚠️ 2026-11-06 改名刀前的旧名（encephalon 副本仍在用 ⇒ 见下面的回退分支）
  const OTHER_LEGACY_REL = join('scripts', 'lib', 'cortex-residue.mjs');
  const mine = join(SHADOW_ROOT, ENGINE_REL);
  let mineBuf = null;
  try { mineBuf = readFileSync(mine); } catch { /* 本仓那份读不到 */ }
  // ⚠️ **本仓那份（单一真源）归一行尾后的文本** —— 比对时用它 ⇒ ⇒ 平台无关。
  const mineText = mineBuf ? normalizeEol(mineBuf.toString('utf8')) : '';
  console.log('');
  console.log('▶ 判据 ④：引擎副本一致性（shadow 的 scripts/lib/legacy-residue.mjs ↔ 全家族任何仓的任一名字副本）');
  if (!mineBuf) {
    console.error('  ✗ 本仓的引擎副本读不到 ⇒ ⇒ 判不了');
    cannotJudge++;
  } else {
    // ⚠️ 2026-12-21（**判据 ④ⓐ 收口**）：比对面从 SELF_OWNED 扩到**全部比对对象** ——
    //    任何**已检出**的仓里出现任一名字的副本 ⇒ 都必须与本仓逐字一致（行尾归一后）。
    //    旧写法只比 SELF_OWNED ⇒ ⇒ 普通仓里混进一份漂了的副本，闸看不见它。
    //    ⚠️ shadow 自己不比（它是单一真源）；退役仓连「有无副本」也不判（端脑层已废除）。
    //    ⚠️ 副本仓即使整仓未检出也要打印一行「没判到」⇒ 看得见的缺口（不阻断；
    //       CI 那一格由判据 ④ⓒ 保证检出清单含副本仓）。
    const parityTargets = repos.map((r) => r.name);
    for (const c of ENGINE_CARRIERS) {
      if (!parityTargets.includes(c)) parityTargets.push(c);
    }
    parityTargets.sort((a, b) => a.localeCompare(b));
    for (const name of parityTargets) {
      if (name === 'shadow') continue;
      if (RETIRED_REPOS[name]) continue;
      const carrier = ENGINE_CARRIERS.includes(name);
      const p = found.get(name);
      if (!p) {
        console.log('  · ' + name.padEnd(24) + (carrier ? '（副本仓）' : '') + '未检出 ⇒ ⇒ 本轮没判到' + (carrier ? '（CI 上由判据 ④ⓒ 保证检出）' : ''));
        continue;
      }
      let other = null;
      let otherIsOldName = false;
      try { other = readFileSync(join(p, ENGINE_REL)); } catch { other = null; }
      if (!other) {
        // ⚠️ 2026-11-06 改名刀：本仓引擎已改姓 legacy-residue.mjs；encephalon
        //    的副本保持旧名 cortex-residue.mjs（本刀不动那个独立仓）⇒
        //    新名读不到时试旧名；两个名字都没有 ⇒ 它没有这份引擎。
        try { other = readFileSync(join(p, OTHER_LEGACY_REL)); otherIsOldName = true; } catch { other = null; }
      }
      if (!other) {
        if (carrier) {
          // ⚠️ 2026-12-21（**判据 ④ⓑ 收口**）：已检出而副本不在 ⇒ **阻断**（ⓑ 这一格的红）。
          console.error('  ✗ ' + name.padEnd(24) + '（副本仓）已检出而 scripts/lib/legacy-residue.mjs 与旧名 cortex-residue.mjs **都不在** ⇒ ⇒ 判据 ④ 没得比 ⇒ ⇒ **阻断**');
        } else {
          console.log('  · ' + name.padEnd(24) + '无副本（它本就不该带 ⇒ 不判）');
        }
        parityEntries.push({ name: name, present: false });
        continue;
      }
      // ⚠️ **行尾归一后的副本文本** —— 必须在**回退读完**之后算（否则拿到的是空串）。
      const otherText = normalizeEol(other.toString('utf8'));
      parityChecked++;
      parityEntries.push({ name: name, present: true, text: otherText, bytes: other.length, oldName: otherIsOldName, same: otherText === mineText });
    }
    // ⚠️ 判读用**与自检同一个纯函数** ⇒ 自检测的就是主流程用的那一份判据。
    const verdict = engineParityProblems(mineText, parityEntries, ENGINE_CARRIERS);
    for (const e of parityEntries) {
      if (!e.present) continue;
      if (e.oldName) {
        // ⚠️ 2026-12-15：**旧名副本现在也要比** —— 原写法只打印注记（不比对、不阻断）
        //    ⇒ ⇒ 「存在但不被比」⇒ ⇒ 漂了没人知道 ⇒ ⇒ 断链那次就是这么漏过去的。
        console.log('  · ' + e.name.padEnd(24) + '持改名前的旧名副本 scripts/lib/cortex-residue.mjs ⇒ 名字是旧名，**内容照样逐字节比**');
      }
      // ⚠️ **行尾归一后再比** ⇒ ⇒ 平台无关；内容差异仍然判漂移。
      if (!verdict.drifted.includes(e.name)) {
        console.log('  ✓ ' + e.name.padEnd(24) + '内容相同（行尾归一后 ' + mineText.length + ' 字符 / 磁盘 ' + e.bytes + ' 字节）');
      } else {
        console.error('  ✗ ' + e.name.padEnd(24) + '与本仓**内容不同**（行尾归一后：' + mineText.length + ' vs ' + e.text.length + ' 字符）⇒ ⇒ 两个仓各判各的（判据会漂）⇒ ⇒ **阻断**');
      }
    }
    for (const n of verdict.drifted) parityGaps.push(n);
    for (const n of verdict.missing) engineMissing.push(n);
    if (parityChecked === 0) {
      console.log('  · 本轮没有可比对的副本（兄弟仓未检出 ⇒ 已逐仓打印「未检出」）⇒ ⇒ 这一格没判到');
    }
  }
}


// ── 判据 ②：登记在册却没检出的仓 ────────────────────────────────────
const missingRegistered = Object.keys(REGISTRY).filter((n) => !found.has(n));
const localOnlyMissing = missingRegistered.filter((n) => LOCAL_ONLY[n]);
const ciRequiredMissing = missingRegistered.filter((n) => !LOCAL_ONLY[n]);

if (missingRegistered.length > 0) {
  console.log('');
  console.log('▶ 登记在册但**没检出**的仓');
  for (const n of localOnlyMissing) {
    console.log('  · ' + n.padEnd(24) + 'CI 检不出（' + LOCAL_ONLY[n] + '）');
  }
  for (const n of ciRequiredMissing) {
    console.log('  · ' + n.padEnd(24) + (AS_SUBSCOPE
      ? '**没检出**（本 job 没检出兄弟仓 ⇒ 这一格在本 job 里**没覆盖**）'
      : '✗ **没检出** ⇒ 它的残留本闸看不见'));
  }
  if (ciRequiredMissing.length > 0 && IS_CI && !AS_SUBSCOPE) {
    console.log('');
    console.log('  ⇒ ⚠️ 在 CI 上：检出清单是**确定的** ⇒ 没检出 = ci.yml 少 checkout 了一个仓');
    console.log('    ⇒ 这一格**阻断**（退出码 1）：CI 悄悄少扫一半，比没有闸更危险。');
  } else if (ciRequiredMissing.length > 0 && AS_SUBSCOPE) {
    console.log('');
    console.log('  ⇒ 本轮是**根仓闸的一个子范围** ⇒ ⇒ 这个 job 没检出兄弟仓是**环境问题**（不是代码问题）');
    console.log('    ⇒ ⇒ 这一格在本 job 里**没覆盖** ⇒ ⇒ 跨仓那一格由 legacy-residue-stack job 负责 ⇒ ⇒ **不阻断**。');
  } else if (ciRequiredMissing.length > 0) {
    console.log('');
    console.log('  ⇒ 本地没 clone 这些仓 ⇒ 本闸这一次**没覆盖**它们（这一项本地不阻断；CI 上会阻断）。');
  }
}

if (process.argv.includes('--self-test')) {
  console.log('');
  console.log('▶ 自检（判据有没有分辨力）');
  let failed = 0;
  let tested = 0;
  // ⚠️ 2026-12-16（**判据 ⑤**）：**清单负控** —— 证明这一族坏仓**会被抓住**
  //    （不是「清单里没有就没事」的空转）⇒ ⇒ 喂合成夹具 ⇒ ⇒ 可数读数。
  const manifestCases = [];
  {
    const clean = readCiCheckoutList();
    const p0 = ciListProblems(clean);
    manifestCases.push({
      name: '正控：现装的清单 ⇒ 零坏仓',
      ok: p0.localOnly.length === 0 && p0.unregistered.length === 0,
    });
    const localOnlyName = Object.keys(LOCAL_ONLY)[0];
    manifestCases.push({
      name: '负控 A：清单里混进「CI 检不出的仓」⇒ 必被抓住',
      ok: ciListProblems([...(clean || []), localOnlyName]).localOnly.length === 1,
    });
    manifestCases.push({
      name: '负控 B：清单里混进「没人管的仓」⇒ 必被抓住',
      ok: ciListProblems([...(clean || []), 'not-a-registered-repo-xyz']).unregistered.length === 1,
    });
    // ⚠️ 2026-12-21（**判据 ④ⓒ**）：清单对账也要证明「副本仓漏了会被抓住」。
    manifestCases.push({
      name: '正控 B：现装清单含全部副本仓 ⇒ 判据 ④ⓒ 零缺失',
      ok: ciCarrierProblems(clean).carrierMissing.length === 0,
    });
    manifestCases.push({
      name: '负控 C：清单里去掉副本仓 ⇒ 必被抓住',
      ok: ciCarrierProblems((clean || []).filter((n) => !ENGINE_CARRIERS.includes(n))).carrierMissing.length === ENGINE_CARRIERS.length,
    });
  }
  // ① shadow 仓根（它自己有闸，但这里也要证明引擎可用）
  {
    const r = runSelfTest({
      root: SHADOW_ROOT,
      label: 'shadow（仓根）',
      allowed: [
        // ⚠️ 假 token 是自检夹具（判据本体的测试件），不是守门人自己的命名 ⇒ 不随改名刀改姓
      { token: '__cortex_selftest_probe__', reason: '自检用的假 token' },
      ],
    });
    console.log(r.out);
    if (r.code !== 0) failed++;
  }
  // ② 每个登记的仓 —— 用它**自己的**豁免清单跑一遍自检
  //    （证明「这个仓的豁免表没把判据废掉」）
  for (const r of repos) {
    const cfg = REGISTRY[r.name];
    if (!cfg) continue;
    const res = runSelfTest({
      root: r.path,
      label: r.name,
      families: cfg.families || REPO_FAMILIES,
      allowed: [
        ...(cfg.allowed || []),
        // ⚠️ 假 token 是自检夹具（判据本体的测试件），不是守门人自己的命名 ⇒ 不随改名刀改姓
      { token: '__cortex_selftest_probe__', reason: '自检用的假 token' },
      ],
    });
    const ok = res.code === 0;
    console.log((ok ? '✓' : '✗') + ' 自检 —— ' + r.name + (ok ? '' : ' （红）'));
    tested++;
    if (!ok) {
      failed++;
      console.log(res.out);
    }
  }
  console.log('');
  // ⚠️ 读数必须是 **N/N**（可数）⇒ ⇒ 否则闸纪律闸判「读数不可比」。
  if (failed === 0) {
    console.log('✓ 自检：' + tested + '/' + tested + ' 仓全绿');
  } else {
    console.error('✗ 自检：' + (tested - failed) + '/' + tested + ' 项红');
  }
  // ⚠️ 清单负控的读数排在「仓全绿」那一档**之后** ⇒ ⇒ 判据纪律闸读的是
  //    **第一个** N/N ⇒ ⇒ 不许被「3/3」顶掉（那一档才是这道闸的分母）。
  const manifestFailed = manifestCases.filter((c) => !c.ok).length;
  for (const c of manifestCases) {
    console.log((c.ok ? '✓' : '✗') + ' 清单负控 —— ' + c.name);
  }
  if (manifestFailed === 0) {
    console.log('✓ 清单负控：' + manifestCases.length + '/' + manifestCases.length + ' 通过');
  } else {
    console.error('✗ 清单负控：' + (manifestCases.length - manifestFailed) + '/' + manifestCases.length + ' 项红');
  }
  // ⚠️ 2026-12-21（**判据 ④ 收口**）：**副本负控** —— 证明 ④ⓐ（漂移）与 ④ⓑ（缺失）
  //    两格的判读**会被抓住**、且「副本仓整仓未检出」**不误伤**；正控用本轮真实读数
  //    （parityEntries）⇒ 自检测的就是这一轮主流程用的那一份判据。
  //    ⚠️ 排序纪律：这一档的 N/N 排在「仓全绿」「清单负控」**之后** ⇒ ⇒ 判据纪律闸读
  //    输出里**第一个** N/N ⇒ ⇒ 不许顶掉前面的档。
  const parityCases = [];
  {
    const aRes = engineParityProblems('engine-text', [{ name: 'carrier-x', present: false }], ['carrier-x']);
    parityCases.push({
      name: '负控 A：副本仓已检出而副本两名字都不在 ⇒ 必被抓住（④ⓑ）',
      ok: aRes.missing.length === 1 && aRes.drifted.length === 0,
    });
    const bRes = engineParityProblems('engine-text', [{ name: 'somewhere-else', present: true, text: 'drifted-text' }], ['carrier-x']);
    parityCases.push({
      name: '负控 B：普通仓里混进漂移副本 ⇒ 必被抓住（④ⓐ；旧写法只比 SELF_OWNED ⇒ 看不见它）',
      ok: bRes.drifted.length === 1 && bRes.missing.length === 0,
    });
    const cRes = engineParityProblems('engine-text', [], ['carrier-x']);
    parityCases.push({
      name: '负控 C：副本仓整仓未检出（不在事实表）⇒ 不误伤',
      ok: cRes.missing.length === 0 && cRes.drifted.length === 0,
    });
    // ⚠️ 正控（真实面）：本轮真实比对里副本仓的副本**确属一致**。
    //    副本仓本轮没检出 ⇒ 这一格跳过（环境问题 ⇒ 不算分母 ⇒ 读数是 3/3 而非 4/4）。
    const liveCarrier = parityEntries.find((e) => e.present && ENGINE_CARRIERS.includes(e.name));
    if (liveCarrier) {
      parityCases.push({
        name: '正控：本轮真实比对 —— ' + liveCarrier.name + ' 的副本内容一致',
        ok: liveCarrier.same === true,
      });
    } else {
      console.log('· 副本正控 —— 本轮没有已检出的副本仓 ⇒ 跳过（环境问题，不算分母）');
    }
  }
  const parityFailed = parityCases.filter((c) => !c.ok).length;
  for (const c of parityCases) {
    console.log((c.ok ? '✓' : '✗') + ' 副本负控 —— ' + c.name);
  }
  if (parityCases.length > 0) {
    if (parityFailed === 0) {
      console.log('✓ 副本负控：' + parityCases.length + '/' + parityCases.length + ' 通过');
    } else {
      console.error('✗ 副本负控：' + (parityCases.length - parityFailed) + '/' + parityCases.length + ' 项红');
    }
  }
  console.log(line);
  process.exit(failed > 0 || manifestFailed > 0 || parityFailed > 0 ? 1 : 0);
}

/**
 * 判据 ①（加强）：**配置本身要成立** ——
 *   · 每个 scanDir 都必须真的扫到 ≥1 个文件（否则 = 目录名写错了 / 仓改名了）；
 *   · 每个**顶层目录**都必须有交代（扫到了 / 排除了 / 登记成刻意不扫）。
 *
 * ⚠️ 为什么要有这条：2026-11-04 实测 lance-graph 的 scanDirs 写的两个目录
 *    **都不存在** ⇒ 闸「扫了 0 个文件」却一路绿 ⇒ 它的 69 个 Rust 文件 +
 *    60 个 Python 文件**从来没被看过** ⇒ 「有闸但漏了」那一族。
 *    ⇒ 这类错**只有把配置本身当被测对象**才抓得到。
 *
 * @returns {string[]} 配置上的缺口（空数组 = 配置成立）
 */
function checkRepoConfig(repoPath, cfg) {
  const problems = [];
  const excludeDirs = cfg.excludeDirs || [];
  const excludeFiles = cfg.excludeFiles || [];
  // ⚠️ 「扫描目标指不到文件」由**引擎**统一判（退出码 2）⇒ 这里不重复。
  let topDirs = [];
  try {
    topDirs = readdirSync(repoPath, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== '.git')
      .map((e) => e.name);
  } catch {
    /* 读不到就跳过这一项 */
  }
  const accounted = new Set([
    ...(cfg.scanDirs || []),
    ...excludeDirs,
    ...COMMON_EXCLUDE_DIRS,
    ...(cfg.ignoredTopDirs || []).map((x) => x.dir),
  ]);
  // ⚠️ 2026-12-16（**G1**）：判据族必须**显式** —— 默认全开；
  //    要关掉「端脑」这一族的仓**必须**写 familiesReason ⇒ ⇒ 不许静默关。
  const fams = cfg.families || REPO_FAMILIES;
  if (!fams.includes('endbrain') && !cfg.familiesReason) {
    problems.push('这一仓**没开**「端脑」族（families=' + JSON.stringify(fams) + '）⇒ ⇒ 端脑残留没人判 ⇒ ⇒ 要么开，要么写 familiesReason 说明为什么');
  }
  for (const d of topDirs) {
    if (accounted.has(d)) continue;
    // 点目录 = 工具/配置目录（.github / .idea / .venv …）⇒ 默认不扫
    if (d.startsWith('.')) continue;
    const n = listTextFiles(join(repoPath, d), { excludeDirs, excludeFiles }).length;
    if (n === 0) continue; // 空目录（git 不追踪空目录）⇒ 不算缺口
    problems.push('顶层目录 ' + d + ' 没有交代（既没被扫，也没登记成刻意不扫）');
  }
  return problems;
}

console.log('');
console.log('▶ 逐仓判');
let failed = 0;
let checked = 0;
const scanned = new Map();
const vacuous = [];
const configGaps = [];
for (const r of repos) {
  // ⚠️ 2026-12-12：**已退役的仓**（端脑层已废除 ⇒ 源码并入大脑仓）⇒ ⇒ **不判**它。
  //    ⇒ ⇒ 显式跳过并打印理由（而不是给它一个空扫描面 ⇒ 那会命中「假绿 ⇒ 阻断」）。
  if (RETIRED_REPOS[r.name]) {
    console.log('');
    console.log('· ' + r.name + ' —— 已退役（' + RETIRED_REPOS[r.name].reason + '）⇒ ⇒ 本闸不判它。');
    continue;
  }
  if (SELF_OWNED.has(r.name)) {
    // ⚠️ 标成「自有闸」但**闸文件不在** ⇒ 它的覆盖是**假装的** ⇒ 阻断。
    // ⚠️ 双名接受（2026-11-06 改名刀）：自有闸的新姓是 check-legacy-residue.mjs；
    //    encephalon 的闸保持旧名 check-cortex-residue.mjs（本刀不动那个独立仓）
    //    ⇒ 新名在 ⇒ 用新名；旧名在 ⇒ 打「独立仓未随本刀改」注并按旧名交代；
    //    两个都不在 ⇒ 才是「没人判」⇒ 阻断。
    const ownNew = join(r.path, 'scripts', 'check-legacy-residue.mjs');
    const ownOld = join(r.path, 'scripts', 'check-cortex-residue.mjs');
    let own = ownNew;
    if (!existsSync(ownNew)) {
      if (existsSync(ownOld)) {
        own = ownOld;
        console.log('· ' + r.name + ' —— 自有闸仍是改名前的旧名 scripts/check-cortex-residue.mjs（独立仓未随本刀改）');
      } else {
        console.error('✗ ' + r.name + ' —— 标成「自有闸」但仓里既没有 scripts/check-legacy-residue.mjs 也没有旧名 scripts/check-cortex-residue.mjs ⇒ 没人判它 ⇒ 阻断。');
        failed++;
      }
    }
    console.log('');
    console.log('· ' + r.name + ' —— 跳过（自有闸：' + relative(SHADOW_ROOT, own) + '）');
    continue;
  }
  const cfg = REGISTRY[r.name];
  if (!cfg) {
    console.log('');
    console.log('· ' + r.name + ' —— 跳过（未登记）');
    continue;
  }
  if (!existsSync(r.path)) {
    console.error('✗ ' + r.name + ' —— 目录不存在');
    failed++;
    continue;
  }
  console.log('');
  console.log('▶ ' + r.name);
  const res = runGate({
    root: r.path,
    label: r.name,
    scanDirs: cfg.scanDirs || [],
    scanFiles: cfg.scanFiles || [],
    excludeDirs: cfg.excludeDirs || [],
    excludeFiles: cfg.excludeFiles || [],
    allowed: cfg.allowed || [],
    // ⚠️ 2026-12-16（**G1／G6**）：判据族**逐仓**登记 ⇒ ⇒ 「端脑」这一族
    //    由注册表的 REPO_FAMILIES **默认全开**（漏登记 ⇒ ⇒ 假绿 ⇒ ⇒ 不许）。
    families: cfg.families || REPO_FAMILIES,
  });
  // ⚠️ 判据 ①（加强）：**配置本身**也要成立 ⇒ 缺口列出来 ⇒ 阻断。
  for (const p of checkRepoConfig(r.path, cfg)) configGaps.push(r.name + '：' + p);
  console.log(res.out);
  checked++;
  const n = res.scannedFiles ?? 0;
  scanned.set(r.name, n);
  // ⚠️ 判据 ①：**扫了 0 个文件** = 判据对着空气跑 ⇒ 「✓ 残留 0 处」是**假绿** ⇒ 阻断。
  if (res.code === 0 && n === 0) {
    vacuous.push(r.name);
    console.error('');
    console.error('✗ ' + r.name + ' —— **扫了 0 个文件** ⇒ 判据对着空气跑 ⇒ 「✓ 残留 0 处」是**假绿** ⇒ 阻断。');
    console.error('  ⇒ 查 lib/legacy-registry.mjs 里这个仓的 scanDirs ⇒ 目录名写错了 / 仓改名了。');
    failed++;
  }
  // ⚠️ 退出码 2 = **判不了**（豁免条目腐烂 / 扫描目标指不到文件）
  //    ⇒ ⇒ 那是「环境缺」，不是「有问题」⇒ ⇒ 必须与真正的失败分开。
  if (res.code === 2) {
    cannotJudge++;
    console.error('  ⇒ ' + r.name + ' 这一格是「判不了」（退出码 2）⇒ ⇒ 不是「有问题」，但也不能算通过。');
  } else if (res.code !== 0) {
    failed++;
  }
}

console.log('');
console.log('▶ 覆盖面（这一轮到底判了哪些仓）');
for (const r of repos) {
  if (RETIRED_REPOS[r.name]) {
    console.log('  · ' + r.name.padEnd(24) + '已退役（本闸不判）');
    continue;
  }
  if (SELF_OWNED.has(r.name)) {
    console.log('  · ' + r.name.padEnd(24) + '自有闸（本闸不重复扫）');
    continue;
  }
  const cfg = REGISTRY[r.name];
  if (!cfg) {
    console.log('  · ' + r.name.padEnd(24) + '⚠️ 未登记（阻断）');
    continue;
  }
  console.log('  · ' + r.name.padEnd(24) + '扫了 ' + (scanned.get(r.name) ?? 0) + ' 个文件'
    + '（判据族：' + (REGISTRY[r.name].families || REPO_FAMILIES).join('＋') + '）');
}
for (const n of Object.keys(LOCAL_ONLY)) {
  console.log('  · ' + n.padEnd(24) + 'CI 检不出（' + LOCAL_ONLY[n] + '）'
    + (found.has(n) ? '　—— 本地已扫' : '　—— 本地也没有'));
}

if (configGaps.length > 0) {
  console.log('');
  console.log('✗ 配置缺口（判据对着空气跑 ⇒ 绿灯是**假的**）:');
  for (const g of configGaps) console.log('  · ' + g);
  console.log('  ⇒ 修法：把目录名改对；或者确实不该扫 ⇒ 登记进 ignoredTopDirs（写清理由）。');
}

console.log('');
console.log(line);
// ⚠️ 2026-12-16：判据 ⑤ 的两格**必须**进「全绿」的条件 ⇒ ⇒ 否则会出现
//    「一边印『✓ 全绿』，一边以退出码 1 结束」⇒ ⇒ 那是一盏自相矛盾的灯。
// ⚠️ 2026-12-21（**判据 ④ 收口**）：④ⓑ（副本缺失）／④ⓒ（清单缺副本仓）两格同样**必须**进「全绿」条件。
if (failed === 0 && unregistered.length === 0 && ciMissing.length === 0 && (AS_SUBSCOPE || ciRequiredMissing.length === 0) && configGaps.length === 0 && parityGaps.length === 0 && engineMissing.length === 0 && cannotJudge === 0 && ciLocalOnly.length === 0 && ciUnregistered.length === 0 && ciCarrierMissing.length === 0) {
  console.log(AS_SUBSCOPE && checked === 0
    ? '✓ 本轮**没覆盖跨仓**（这个 job 没检出兄弟仓 ⇒ 扫了 0 个仓）⇒ ⇒ 这一格由 legacy-residue-stack job 负责 ⇒ ⇒ **不是「全绿」，是「没判」**。'
    : '✓ 全绿（扫了 ' + checked + ' 个仓 / ' + [...scanned.values()].reduce((a, b) => a + b, 0) + ' 个文件）');
  if (unregistered.length === 0) {
    console.log('  （未登记的仓数为 0 ⇒ 没有看得见的缺口。）');
  }
} else {
  if (failed > 0) console.error(failed + ' 个仓 / 判据有阻断问题。');
  if (unregistered.length > 0) {
    console.error('✗ 另有 ' + unregistered.length + ' 个仓未登记 ⇒ 它们的残留本闸看不见（见上面清单）⇒ 阻断。');
  }
  if (ciMissing.length > 0) {
    console.error('✗ ci.yml 的 legacy-residue-stack job 少 checkout 了 ' + ciMissing.length + ' 个仓 ⇒ CI 上没人判它们 ⇒ 阻断。');
  }
  if (ciLocalOnly.length > 0) {
    console.error('✗ ci.yml 的检出清单里混进了 ' + ciLocalOnly.length + ' 个「CI 检不出的仓」⇒ ⇒ 必然死在 checkout 步骤 ⇒ ⇒ 后面的仓与闸全被跳过 ⇒ 阻断。');
  }
  if (ciUnregistered.length > 0) {
    console.error('✗ ci.yml 的检出清单里检出了 ' + ciUnregistered.length + ' 个「没人管的仓」⇒ ⇒ 它们的残留没有闸在看 ⇒ 阻断。');
  }
  if (ciRequiredMissing.length > 0 && IS_CI && !AS_SUBSCOPE) {
    console.error('✗ 另有 ' + ciRequiredMissing.length + ' 个登记在册的仓在 CI 上没检出 ⇒ 覆盖缺口 ⇒ 阻断。');
  }
  if (configGaps.length > 0) {
    console.error('✗ 另有 ' + configGaps.length + ' 处配置缺口 ⇒ 判据没覆盖到 ⇒ 阻断。');
  }
  if (parityGaps.length > 0) {
    console.error('✗ 另有 ' + parityGaps.length + ' 个仓的引擎副本与本仓字节不同 ⇒ 判据会漂 ⇒ 阻断。');
  }
  if (engineMissing.length > 0) {
    console.error('✗ 另有 ' + engineMissing.length + ' 个副本仓已检出而引擎副本两名字都不在（判据 ④ⓑ）⇒ ⇒ 判据 ④ 没得比 ⇒ 阻断。');
  }
  if (ciCarrierMissing.length > 0) {
    console.error('✗ ci.yml 的 legacy-residue-stack 检出清单缺 ' + ciCarrierMissing.length + ' 个副本仓（判据 ④ⓒ）⇒ ⇒ CI 上判据 ④ 永远没判到 ⇒ 阻断。');
  }
  if (cannotJudge > 0) {
    console.error('✗ 另有 ' + cannotJudge + ' 个仓是「判不了」（退出码 2）⇒ ⇒ 不是「有问题」。');
  }
}
console.log(line);
// ⚠️ 退出码三态：0 通过 / 1 有问题 / **2 判不了**
//    ⇒ ⇒ 「判不了」在批量跑闸的清单里**长得跟「通过」一模一样** ⇒ ⇒ 必须分得开。
const blocked =
  failed > 0 || unregistered.length > 0 || ciMissing.length > 0 ||
  (IS_CI && !AS_SUBSCOPE && ciRequiredMissing.length > 0) || configGaps.length > 0 ||
  parityGaps.length > 0 || engineMissing.length > 0 ||
  ciLocalOnly.length > 0 || ciUnregistered.length > 0 || ciCarrierMissing.length > 0;
if (blocked) process.exit(1);
if (cannotJudge > 0) process.exit(2);
process.exit(0);
