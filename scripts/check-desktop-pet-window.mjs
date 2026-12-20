#!/usr/bin/env node
/**
 * 桌面端**桌宠小窗**那一格 —— 「**桌宠那一面自己把启动画片摘掉**」这句话的守门人。
 * ============================================================================
 *
 * ## 这道闸钉的是什么
 *
 * 用户逐字：「**为什么桌宠中间还有个大logo 能不能去掉**」。
 *
 * 真因（2026-12-20 **装机级**实测 · 本机已装的那个包）：
 * 小窗正中那枚黑圆盘 ＝ `shadow-desktop/index.html` 里的
 * **第一帧启动画片**（`#boot-splash` ＝ 80×80 的蚀标 SVG）——
 * 实测读数：`bootSplash: "PRESENT"`、`svgRect [95,144,80,80]`、
 * `fill rgb(0,0,0)`、`body.children = [DIV#root, DIV#boot-splash]`、
 * `petSurface: "Y"`、`startupScreen: "N"`。
 *
 * ⇒ ⇒ **它是文档级的**（写在 `index.html` 里）⇒ ⇒ **平时摘它的是
 *   `StartupScreen`**（主界面那一面）⇒ ⇒ **桌宠那一面永远没有
 *   `StartupScreen`**（它只画自己那块画布）⇒ ⇒ 没人摘 ⇒ ⇒
 *   它 `position: fixed` 压在小窗正中 ⇒ ⇒ **那一枚不是人偶，是启动画片**。
 *
 * | | 改前 | 改后（当前 master） |
 * |---|---|---|
 * | 谁摘 | **没人**（主界面那一套摘不到小窗的 document） | **桌宠那一面自己摘**（`PetSurface` 挂载时调 `retireBootSplash()`） |
 * | 摘的是谁 | —— | `#boot-splash`（文档级那一枚） |
 * | 主窗第一帧 | 那一枚在 | **仍然在**（不许删！见 R5／R9） |
 *
 * ⚠️ **为什么是「桌宠窗自己摘」而不是别的做法** ——
 *   · **不许**把 `#boot-splash` 从 `index.html` 里删掉 ⇒ ⇒ 那是**主窗
 *     第一帧**（主界面的启动屏）⇒ ⇒ 删了主窗第一帧就是白的（R5／R9 钉着）；
 *   · **不许**用 CSS 把它藏起来 ⇒ ⇒ 那是「盖住」不是「摘掉」，
 *     节点还在文档里（R9 钉着）；
 *   · ⇒ ⇒ **正解**：桌宠那一面挂载时**自己**把那枚摘掉（R1／R2 钉着）。
 *
 * ## 十二条判据
 *
 * 正控八条：桌宠那一面调 `retireBootSplash()`（R1）＋ 那处调用在**挂载时**
 * （R2）＋ `main.tsx` 按**窗口身份**分流到 `PetSurface`（R3）
 * ＋ `BOOT_SPLASH_ID` 与 markup 的 id 逐字一致（R4）
 * ＋ **主窗那张蚀标仍在**且几何与 `ShadowMark.tsx` 逐字相同（R5）
 * ＋ `StartupScreen` 仍摘它（R6）
 * ＋ 既有那条**真跑**的 vitest 判据还在（R7）
 * ＋ pet label 三处一致（R8）；
 * 负控四条：不许用 CSS 藏它（R9）＋ 蚀标 `<svg` 只许一份（R10）
 * ＋ 不许自己再写一份 remove（R11）＋ 桌宠分支不许塞 `StartupScreen`（R12）。
 *
 * ## 用法
 *
 *   node scripts/check-desktop-pet-window.mjs              # 判
 *   node scripts/check-desktop-pet-window.mjs --self-test  # 判据自检（对抗式变异）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 *
 * ⚠️ **这一道只钉「源码面」** —— 「桌宠窗真机上那一枚真的没了」是**另一道**
 *    （`scripts/check-desktop-pet-window-installed.mjs`：装机可跑、
 *    输出 `KEY=VALUE` ＋ 退出码 ⇒ ⇒ 出包那道 CELL1 直接用它）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 14;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/** `export const PET_WINDOW_LABEL = 'pet';` 里的字面量。 */
export function readTsLabel(src) {
  const m = src.match(/PET_WINDOW_LABEL\s*=\s*'([^']*)'/);
  return m ? m[1] : null;
}

/** `pub const PET_LABEL: &str = "pet";` 里的字面量。 */
export function readRustLabel(src) {
  const m = src.match(/PET_LABEL\s*:\s*&str\s*=\s*"([^"]*)"/);
  return m ? m[1] : null;
}

/** `tauri.conf.json` 里那个桌宠窗的 label。 */
export function readConfLabel(src) {
  const m = src.match(/"label"\s*:\s*"([^"]*)"/);
  return m ? m[1] : null;
}

/** `<path data-part="front|back" d="...">` 的两笔几何。 */
export function readMarkPaths(src) {
  const out = [];
  const re = /data-part="(front|back)"\s+d="([^"]*)"/g;
  let m;
  while ((m = re.exec(src)) !== null) out.push(m[1] + '::' + m[2]);
  return out;
}

/** `#boot-splash` 那一格 CSS（从 `<style>` 里取）。 */
export function extractSplashCss(html) {
  const m = html.match(/#boot-splash\s*\{([^}]*)\}/);
  return m ? m[1] : null;
}

/**
 * 「那处调用在不在**挂载时**」—— 认的是**位置**，不是词。
 *
 * ⚠️ 为什么不能只看「有没有 useEffect(() => {」—— 文件里有好几个 effect
 *    ⇒ ⇒ 第一个未必是摘画片那一个 ⇒ ⇒ 认错位置就会假红。
 * ⇒ ⇒ 做法：找到 `retireBootSplash()` 那次调用，往前找最近的一个
 *    `useEffect(() => {`、往后找最近的 `}, []);` ⇒ ⇒ 两者之间就是它所在的
 *    那个 effect ⇒ ⇒ 那个 effect 的依赖必须是**空**（挂载即跑）。
 */
export function mountEffectAround(src, needle) {
  const callAt = src.indexOf(needle);
  if (callAt < 0) return null;
  // ⚠️ 窗口要够宽 —— 那处调用前面通常压着一大段注释（说清「为什么」）⇒ ⇒
  //    窗口太窄就找不到那个 `useEffect(() => {` ⇒ ⇒ 假红。
  const from = Math.max(0, callAt - 1600);
  const win = src.slice(from, callAt + 200);
  const callInWin = callAt - from;
  // ⚠️ **只在「调用之前」的那一段里找最近的一个 `useEffect(() => {`** ——
  //    往后找会挑中**下一个** effect（文件里往往紧跟着另一个）⇒ ⇒ 假红。
  const head = win.slice(0, callInWin + 1);
  const openAt = head.lastIndexOf('useEffect(() => {');
  // ⚠️ **从 openAt 往后找** —— 窗口里可能还压着**更早**那些 effect 的
  //    `}, []);` ⇒ ⇒ 从头找会挑中别人的那个 ⇒ ⇒ 假红。
  const closeAt = openAt < 0 ? -1 : win.indexOf('}, []);', openAt);
  if (openAt < 0 || closeAt < 0) return null;
  return { openAt, closeAt, body: win.slice(openAt, closeAt) };
}

/** 判据本体。 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const html = sources.html || '';
  const bootSplash = sources.bootSplash || '';
  const petSurface = sources.petSurface || '';
  const mainTs = sources.mainTs || '';
  const startup = sources.startup || '';
  const petTest = sources.petTest || '';
  const petWindow = sources.petWindow || '';
  const petRust = sources.petRust || '';
  const mark = sources.mark || '';
  const tauriConf = sources.tauriConf || '';
  const runtimeGate = sources.runtimeGate || '';
  const avatarFace = sources.avatarFace || '';

  // —— R1 —— 桌宠那一面调 retireBootSplash（真相源是那一个模块）
  if (hits(petSurface, "from '../../lib/bootSplash'") === 0
    || hits(petSurface, 'retireBootSplash') === 0) {
    add('R1', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '桌宠那一面不再调 retireBootSplash() ⇒ ⇒ 没人摘那一枚 ⇒ ⇒ 小窗正中又是那枚蚀标');
  }

  // —— R2 —— 那处调用在**挂载时**（不是等可见之后）
  const around = mountEffectAround(petSurface, 'retireBootSplash()');
  if (!around) {
    add('R2', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '那处调用不在「挂载即跑」（useEffect(..., [])）的 effect 里 ⇒ ⇒ 摘画片被挪到别处（可见之后？）⇒ ⇒ 那一格不再由挂载保证');
  } else if (hits(around.body, 'visible') > 0) {
    add('R2', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '那处调用被挂到「可见与否」的条件上 ⇒ ⇒ 窗藏着的时候那一枚还在 DOM 里 ⇒ ⇒ 摘画片不再是挂载保证');
  }

  // —— R3 —— main.tsx 按窗口身份分流到 PetSurface
  if (hits(mainTs, 'isPetWindow()') === 0 || hits(mainTs, '<PetSurface />') === 0) {
    add('R3', 'shadow-desktop/src/main.tsx',
      'main.tsx 没有按窗口身份（isPetWindow）分流到 PetSurface ⇒ ⇒ 桌宠那一面走的不是那一块');
  }

  // —— R4 —— BOOT_SPLASH_ID 与 markup 的 id 逐字一致
  const idMatch = bootSplash.match(/BOOT_SPLASH_ID\s*=\s*'([^']*)'/);
  const bootId = idMatch ? idMatch[1] : null;
  if (!bootId) {
    add('R4', 'shadow-desktop/src/lib/bootSplash.ts', 'BOOT_SPLASH_ID 读不出来');
  } else if (hits(html, 'id="' + bootId + '"') === 0) {
    add('R4', 'shadow-desktop/{src/lib/bootSplash.ts,index.html}',
      'BOOT_SPLASH_ID（' + bootId + '）与 index.html 里的 id 对不上 ⇒ ⇒ 摘它的人摘不到');
  }

  // —— R5 —— 主窗那张蚀标仍在 ＋ 几何与 ShadowMark.tsx 逐字相同
  const markupPaths = readMarkPaths(html);
  const tsPaths = readMarkPaths(mark);
  if (markupPaths.length !== 2 || tsPaths.length !== 2) {
    add('R5', 'shadow-desktop/index.html',
      'index.html 里那张蚀标的 path 不是两笔（markup ' + markupPaths.length + ' ／ TS ' + tsPaths.length + '）⇒ ⇒ 主窗第一帧那张被改过了');
  } else if (markupPaths[0] !== tsPaths[0] || markupPaths[1] !== tsPaths[1]) {
    add('R5', 'shadow-desktop/index.html',
      'index.html 里那张蚀标的几何与 components/brand/ShadowMark.tsx 对不上 ⇒ ⇒ 主窗第一帧与启动屏会「换了一张」');
  }
  if (hits(html, 'width="80"') === 0 || hits(html, 'height="80"') === 0) {
    add('R5', 'shadow-desktop/index.html', 'index.html 里那张蚀标不是 80×80 ⇒ ⇒ 与 StartupScreen 那一枚对不上');
  }

  // —— R6 —— StartupScreen 仍摘它（主界面那一层没被删）
  if (hits(startup, 'retireBootSplash') === 0) {
    add('R6', 'shadow-desktop/src/components/StartupScreen.tsx',
      'StartupScreen 不再摘启动画片 ⇒ ⇒ 主界面那一层被删了 ⇒ ⇒ 主窗会「两张都在」');
  }

  // —— R7 —— 既有那条**真跑**的 vitest 判据还在
  for (const need of ['boot-splash', 'getElementById', 'render(<PetSurface', 'toBeNull']) {
    if (hits(petTest, need) === 0) {
      add('R7', 'shadow-desktop/src/components/pet/__tests__/PetSurface.test.tsx',
        '既有那条「真跑」的判据缺了「' + need + '」⇒ ⇒ 挂载后 #boot-splash 不在 DOM 里 这条没人守了');
      break;
    }
  }

  // —— R8 —— pet label 三处一致
  const tsLabel = readTsLabel(petWindow);
  const rustLabel = readRustLabel(petRust);
  const confLabel = readConfLabel(tauriConf);
  if (!tsLabel || !rustLabel || !confLabel) {
    add('R8', 'shadow-desktop/{src/lib/petWindow.ts,src-tauri/src/pet_window.rs,src-tauri/tauri.conf.json}',
      'pet label 有一处读不出来（TS ' + tsLabel + ' ／ Rust ' + rustLabel + ' ／ conf ' + confLabel + '）');
  } else if (!(tsLabel === rustLabel && tsLabel === confLabel)) {
    add('R8', 'shadow-desktop/{src/lib/petWindow.ts,src-tauri/src/pet_window.rs,src-tauri/tauri.conf.json}',
      'pet label 三处不一致（TS ' + tsLabel + ' ／ Rust ' + rustLabel + ' ／ conf ' + confLabel + '）⇒ ⇒ 桌宠那一面认不出自己');
  }

  // —— R9 —— 负控：不许用 CSS 藏它
  const css = extractSplashCss(html);
  if (css === null) {
    add('R9', 'shadow-desktop/index.html', 'index.html 里没有 #boot-splash 那一格 CSS ⇒ ⇒ 那一枚的画法被改了');
  } else {
    for (const bad of ['display:none', 'display: none', 'visibility:hidden', 'visibility: hidden', 'opacity:0', 'opacity: 0']) {
      if (hits(css, bad) > 0) {
        add('R9', 'shadow-desktop/index.html',
          '那一枚被用 CSS（' + bad + '）藏起来 ⇒ ⇒ 那是「盖住」不是「摘掉」⇒ ⇒ 节点还在文档里');
      }
    }
  }

  // —— R10 —— 负控：那张蚀标的 <svg> 只许一份
  const svgCount = (html.match(/<svg/g) || []).length;
  if (svgCount !== 1) {
    add('R10', 'shadow-desktop/index.html',
      'index.html 里有 ' + svgCount + ' 个 <svg>（应为 1）⇒ ⇒ 又复制了一份蚀标 ⇒ ⇒ 复制品也会压在正中');
  }

  // —— R11 —— 负控：不许自己再写一份 remove（真相源唯一）
  //
  // ⚠️ **只认「手写摘那一枚」** —— 那个文件里还有 `style.remove()`（透明底色
  //    那个 style 元素的回收）⇒ ⇒ 那是另一件事 ⇒ ⇒ 不许误伤。
  if (hits(petSurface, "getElementById('boot-splash')") > 0
    || hits(petSurface, 'getElementById(BOOT_SPLASH_ID)') > 0) {
    add('R11', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '桌宠那一面自己写了一份摘启动画片的代码 ⇒ ⇒ 真相源散了 ⇒ ⇒ 下次改 id 就会漏掉一处');
  }

  // —— R12 —— 负控：桌宠分支不许塞主界面那一套
  const petBranchAt = mainTs.indexOf('petSurface ?');
  const petBranchEnd = mainTs.indexOf(') : (', petBranchAt);
  const petBranch = petBranchAt < 0 ? '' : mainTs.slice(petBranchAt, petBranchEnd > 0 ? petBranchEnd : petBranchAt + 400);
  if (petBranch && (hits(petBranch, 'StartupScreen') > 0 || hits(petBranch, '<App />') > 0)) {
    add('R12', 'shadow-desktop/src/main.tsx',
      '桌宠分支里塞了主界面那一套（StartupScreen / App）⇒ ⇒ 主窗的启动屏会跑进小窗 ⇒ ⇒ 那个前提一破，这一格就又说不清了');
  }

  // —— R13 —— 装机可跑的机器判据必须在（出包 CELL1 靠它）
  if (hits(runtimeGate, 'PET_WINDOW_BOOT_SPLASH') === 0 || hits(runtimeGate, '--self-test') === 0) {
    add('R13', 'scripts/check-desktop-pet-window-installed.mjs',
      '装机可跑的机器判据不在（或没有 PET_WINDOW_BOOT_SPLASH 这条机器可读的输出）⇒ ⇒ 出包 CELL1 没有自动判据可跑');
  }

  // —— R14 —— **第二枚居中物**（数字人没起来时的 96px 2D 回退脸）必须**可被机器认出**
  //
  // ⚠️ **为什么单立这一格** —— 小窗正中可能压着**两样**东西：
  //   ❶ 80×80 的**蚀标**（`#boot-splash`，文档级那一枚）；
  //   ❷ 96px 的**2D 静态脸**（`AvatarFace` ⇒ `/shadow-avatar.png`，
  //      数字人没 ready 时回退上去的，规格 §6「不是一块空白」）。
  //   ⇒ ⇒ 两样都在**正中** ⇒ ⇒ 验收只钉住 ❶ 是不够的
  //   ⇒ ⇒ ❷ 必须带一个**机器抓手**（`data-testid`）⇒ ⇒ 装机判据才能
  //   说出「此刻正中那一张**不是**它」。
  if (hits(petSurface, '<AvatarFace') === 0) {
    add('R14', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '桌宠那一面没有回退分支（AvatarFace）⇒ ⇒ 「数字人没起来」这一格的处理被删了 ⇒ ⇒ 小窗会是一片空白');
  }
  if (hits(avatarFace, 'data-testid="avatar-face"') === 0) {
    add('R14', 'shadow-desktop/src/components/brand/AvatarFace.tsx',
      'AvatarFace 没有 data-testid ⇒ ⇒ 装机判据**认不出**第二枚居中物 ⇒ ⇒ 「正中那一张是不是回退脸」判不了');
  }

  return findings;
}

/** 读不到的源 ⇒ ⇒ 退出码 2（**判不了**，不是「没问题」）。 */
function readSource(path) {
  if (!existsSync(path)) return { missing: path };
  try {
    return { text: readFileSync(path, 'utf8') };
  } catch (error) {
    return { missing: path + '（读不出来：' + error.message + '）' };
  }
}

const READS = [
  ['html', 'shadow-desktop/index.html', join(REPO_ROOT, 'shadow-desktop', 'index.html')],
  ['bootSplash', 'shadow-desktop/src/lib/bootSplash.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'bootSplash.ts')],
  ['petSurface', 'shadow-desktop/src/components/pet/PetSurface.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'pet', 'PetSurface.tsx')],
  ['mainTs', 'shadow-desktop/src/main.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'main.tsx')],
  ['startup', 'shadow-desktop/src/components/StartupScreen.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'StartupScreen.tsx')],
  ['petTest', 'shadow-desktop/src/components/pet/__tests__/PetSurface.test.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'pet', '__tests__', 'PetSurface.test.tsx')],
  ['petWindow', 'shadow-desktop/src/lib/petWindow.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'petWindow.ts')],
  ['petRust', 'shadow-desktop/src-tauri/src/pet_window.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'pet_window.rs')],
  ['mark', 'shadow-desktop/src/components/brand/ShadowMark.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'brand', 'ShadowMark.tsx')],
  ['tauriConf', 'shadow-desktop/src-tauri/tauri.conf.json', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'tauri.conf.json')],
  ['runtimeGate', 'scripts/check-desktop-pet-window-installed.mjs', join(REPO_ROOT, 'scripts', 'check-desktop-pet-window-installed.mjs')],
  ['avatarFace', 'shadow-desktop/src/components/brand/AvatarFace.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'brand', 'AvatarFace.tsx')],
];

function loadSources() {
  const missing = [];
  const sources = {};
  for (const row of READS) {
    const got = readSource(row[2]);
    if (got.missing) { missing.push(got.missing); continue; }
    sources[row[0]] = got.text;
  }
  return { sources, missing };
}

function main() {
  const { sources, missing } = loadSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：这些源没读全 ⇒ ⇒ 这一格**没验成**（≠ 没问题）');
    for (const m of missing) console.error('   · ' + m);
    process.exit(2);
  }
  const findings = evaluate(sources);
  const broken = new Set(findings.map((f) => f.rule));
  const passed = RULE_COUNT - broken.size;
  if (findings.length === 0) {
    console.log('✅ 桌宠小窗那一格：桌宠那一面自己把启动画片摘掉 —— ' + passed + '/' + RULE_COUNT + ' 条判据全过');
    console.log('   · 正控：桌宠那一面调 retireBootSplash ＋ 挂载时摘 ＋ main.tsx 按窗口身份分流 ＋ id 逐字一致 ＋ 主窗那张蚀标仍在（几何相同）＋ StartupScreen 仍摘 ＋ 真跑的那条 vitest 还在 ＋ label 三处一致');
    console.log('   · 负控：不许 CSS 藏它 ＋ 蚀标只许一份 ＋ 不许自己再写一份 remove ＋ 桌宠分支不许塞主界面那一套 ＋ 装机机器判据必须在');
    process.exit(0);
  }
  console.error('❌ 桌宠小窗那一格：桌宠那一面自己把启动画片摘掉 —— ' + passed + '/' + RULE_COUNT + ' 条判据全过');
  for (const f of findings) {
    console.error('   · [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  process.exit(1);
}

/** 自检：合成夹具 ⇒ ⇒ 一份合规 ＋ 每条判据各一道坏法（掏空 ⇒ 必红）。 */
function selfTest() {
  const good = {
    html: [
      '<div id="root"></div>',
      '<div id="boot-splash" aria-hidden="true">',
      '  <svg class="shadow-mark" viewBox="0 0 512 512" width="80" height="80" focusable="false">',
      '    <path data-part="front" d="M 83 256 A 150 150 0 1 1 383 256 A 150 150 0 1 1 83 256 Z" />',
      '    <path data-part="back" d="M 256 107.77 A 150 150 0 1 1 256 404.23 A 150 150 0 0 0 256 107.77 Z" />',
      '  </svg>',
      '</div>',
      '<style>#boot-splash { position: fixed; inset: 0; display: flex; pointer-events: none; }</style>',
    ].join(NL),
    bootSplash: "export const BOOT_SPLASH_ID = 'boot-splash';",
    petSurface: [
      "import { retireBootSplash } from '../../lib/bootSplash';",
      'export function PetSurface() {',
      '  useEffect(() => {',
      '    retireBootSplash();',
      '  }, []);',
      '  return <AvatarFace size={96} label="Shadow" />;',
      '}',
    ].join(NL),
    mainTs: [
      "import { PetSurface } from './components/pet/PetSurface';",
      "import { isPetWindow } from './lib/petWindow';",
      'const petSurface = isPetWindow();',
      'petSurface ? (',
      '  <ErrorBoundary>',
      '    <PetSurface />',
      '  </ErrorBoundary>',
      ') : (',
      '  <App />',
      ')',
    ].join(NL),
    startup: "import { BOOT_SPLASH_ID, retireBootSplash } from '../lib/bootSplash';" + NL +
      'useLayoutEffect(() => retireBootSplash(), []);',
    petTest: [
      "document.body.innerHTML = '<div id=\"boot-splash\"></div>';",
      'render(<PetSurface />);',
      'expect(document.getElementById(\'boot-splash\')).toBeNull();',
    ].join(NL),
    petWindow: "export const PET_WINDOW_LABEL = 'pet';",
    petRust: 'pub const PET_LABEL: &str = "pet";',
    mark: [
      '<svg viewBox="0 0 512 512" className="shadow-mark">',
      '  <path data-part="front" d="M 83 256 A 150 150 0 1 1 383 256 A 150 150 0 1 1 83 256 Z" />',
      '  <path data-part="back" d="M 256 107.77 A 150 150 0 1 1 256 404.23 A 150 150 0 0 0 256 107.77 Z" />',
      '</svg>',
    ].join(NL),
    tauriConf: '{ "app": { "windows": [ { "label": "pet", "url": "index.html" } ] } }',
    runtimeGate: "console.log('PET_WINDOW_BOOT_SPLASH=' + v);" + NL + "if (argv.includes('--self-test')) selfTest();",
    avatarFace: 'export function AvatarFace({ size = 28 }) { return <img data-testid="avatar-face" width={size} height={size} src={src} />; }',
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (base, fn) => { const c = clone(base); fn(c); return c; };

  const broken = [
    ['R1', '桌宠那一面不再调 retireBootSplash', mutate(good, (c) => {
      c.petSurface = c.petSurface.replace("import { retireBootSplash } from '../../lib/bootSplash';", '')
        .replace('    retireBootSplash();' + NL, '');
    })],
    ['R2', '那处调用被挪出挂载那一刻', mutate(good, (c) => {
      c.petSurface = c.petSurface.replace('  useEffect(() => {' + NL + '    retireBootSplash();' + NL + '  }, []);',
        '  const t = setTimeout(() => { retireBootSplash(); }, 100);');
    })],
    ['R3', 'main.tsx 不按窗口身份分流了', mutate(good, (c) => {
      c.mainTs = c.mainTs.replaceAll('isPetWindow', 'false');
    })],
    ['R4', 'BOOT_SPLASH_ID 与 markup 的 id 对不上', mutate(good, (c) => {
      c.bootSplash = "export const BOOT_SPLASH_ID = 'boot_splash';";
    })],
    ['R5', '主窗那张蚀标被删了（第一帧会白）', mutate(good, (c) => {
      c.html = c.html.replace(/<div id="boot-splash"[\s\S]*?<\/div>/, '');
    })],
    ['R5', '主窗那张蚀标的几何漂了', mutate(good, (c) => {
      c.html = c.html.replace('M 83 256 A 150 150 0 1 1 383 256', 'M 83 255 A 150 150 0 1 1 383 256');
    })],
    ['R6', 'StartupScreen 不再摘启动画片', mutate(good, (c) => {
      c.startup = 'export function StartupScreen() { return null; }';
    })],
    ['R7', '既有那条真跑的 vitest 判据被删了', mutate(good, (c) => {
      c.petTest = "it('① 数字人在', () => {});";
    })],
    ['R8', 'TS 里的 pet label 漂了', mutate(good, (c) => {
      c.petWindow = "export const PET_WINDOW_LABEL = 'petty';";
    })],
    ['R9', '改用 CSS 把那枚藏起来', mutate(good, (c) => {
      c.html = c.html.replace('pointer-events: none;', 'display: none;');
    })],
    ['R10', '复制了第二份蚀标', mutate(good, (c) => {
      c.html = c.html.replace('<div id="root"></div>',
        '<div id="root"></div><svg class="shadow-mark" viewBox="0 0 512 512"></svg>');
    })],
    ['R11', '桌宠那一面自己写了一份 remove', mutate(good, (c) => {
      c.petSurface = c.petSurface.replace('    retireBootSplash();',
        "    document.getElementById('boot-splash')?.remove();");
    })],
    ['R12', '桌宠分支里塞了主界面那一套', mutate(good, (c) => {
      c.mainTs = c.mainTs.replace('    <PetSurface />', '    <PetSurface />' + NL + '    <StartupScreen phase="starting" />');
    })],
    ['R13', '装机机器判据不见了', mutate(good, (c) => {
      c.runtimeGate = 'export {};';
    })],
    ['R14', '回退脸没有机器抓手（认不出第二枚居中物）', mutate(good, (c) => {
      c.avatarFace = 'export function AvatarFace() { return <img src={src} />; }';
    })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具 ⇒ 零条发现', evaluate(good).length === 0);
  for (const [rule, name, bad] of broken) {
    const found = evaluate(bad);
    const hit = found.some((f) => f.rule === rule);
    check('坏法「' + name + '」⇒ [' + rule + '] 必红', hit && found.length > 0);
  }

  console.log('自检：' + (total - failed) + '/' + total + ' 条通过');
  if (failed > 0) {
    console.error('❌ 判据自检没过 ⇒ ⇒ 这道闸自己坏了');
    process.exit(1);
  }
  process.exit(0);
}

const argv = process.argv.slice(2);
if (argv.includes('--self-test')) selfTest();
else if (argv.length > 0) {
  console.error('未知参数：' + argv.join(' '));
  process.exit(2);
} else main();
