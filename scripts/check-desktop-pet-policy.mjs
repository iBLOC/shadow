#!/usr/bin/env node
/**
 * 桌面端**陪伴形态策略**那一格 —— 「**形象恒在桌面最上层、不再侵入应用**」的守门人。
 * ============================================================================
 *
 * ## 这道闸钉的是什么
 *
 * 用户逐字（2026-12-20）：「**修改一下策略不管窗口是否关闭 数字形象始终位于
 * 桌面最上层而不再侵入应用**」。
 *
 * 老策略是「**两态互斥**」：
 *   ❶ **应用内** —— 主窗口开着 ⇒ ⇒ 形象在**应用里**（桌宠窗不在）；
 *   ❷ **桌面上** —— 主窗口关了 ⇒ ⇒ 形象变成透明桌宠（主窗口不在）。
 * ⇒ ⇒ 同时开着就是「**两只形象**」⇒ ⇒ 切态必须收掉另一态。
 *
 * 新策略是「**单态 · 形象恒在**」：
 *   ❶ **形象只存在那只透明小窗里** —— 主窗口开着**还是**关着，它**都在**
 *      ⇒ ⇒ 「应用内那一份形象」这态**收掉**（否则又是两只形象）；
 *   ❷ **始终在桌面最上层** —— 桌宠窗**永远**置顶 ⇒ ⇒ 主窗口开着时它仍然
 *      **压在应用窗之上**、看得见；
 *   ❸ **不再侵入应用** —— 不许抢走用户的键盘焦点、不进任务栏、
 *      不在用户打字时吞按键、不抢剪贴板 ⇒ ⇒ 交互（点/拖）仍然可用。
 *
 * | | 老策略（两态互斥） | 新策略（形象恒在） |
 * |---|---|---|
 * | 主窗口开着 | 形象在**应用里**（桌宠窗收掉） | 形象在**桌宠小窗**里，**置顶** |
 * | 主窗口关了 | 形象变成桌宠 | 形象**照旧**在桌宠小窗里，**置顶** |
 * | 形象份数 | 换着来（切换缝隙里可能两只） | **恒一份**，且**只**在桌宠小窗里 |
 * | 焦点 | `open_pet` **`set_focus()`** 抢焦点 | **不抢**（连焦点都不许落在它身上） |
 *
 * ⚠️ **这一道钉「源码面」** —— 「真机上主窗口开着时桌宠还在上层、点应用窗
 *    后焦点仍在应用」是**另一道**（`scripts/check-desktop-pet-window-installed.mjs`
 *    ⇒ ⇒ 装机可跑、输出 `KEY=VALUE` ＋ 退出码）。
 *
 * ## 二十二条判据
 *
 * 正控十七：
 *   应用里不许有常驻形象（R1）＋ 形象那一面还在（R2）
 *   ＋ `open_pet` 不许 `set_focus`（R3）＋ 必须 `set_focusable(false)`（R4）
 *   ＋ 必须 `set_always_on_top(true)`（R5）
 *   ＋ 主窗口开合不许收桌宠（R6）＋ 老的两态函数不许回来（R7）
 *   ＋ 托盘「桌宠」走 `toggle_pet`（R8）＋ 托盘「显示/隐藏窗口」只动主窗口（R9）
 *   ＋ 启动就叫起床宠（R10）＋ 关主窗不许藏桌宠（R11）
 *   ＋ 可见性事件契约还在（R12）＋ 隐藏时停帧泵（R13）
 *   ＋ 控制面板不许在桌宠在场时画第二份（R14）
 *   ＋ **唤醒侧「形象在不在」必须问桌宠那一把尺**（R20）
 *   ＋ **唤醒命中只把主窗叫出来，不许切两态**（R21）
 *   ＋ **唤醒侧不许自己判可见性**（R22）；
 * 负控五：桌宠窗透明（R15）＋ 无边框（R16）＋ 始终置顶（R17）
 *   ＋ 不进任务栏（R18）＋ 桌宠那一面不许碰剪贴板（R19）。
 *
 * ## 用法
 *
 *   node scripts/check-desktop-pet-policy.mjs              # 判
 *   node scripts/check-desktop-pet-policy.mjs --self-test  # 判据自检（对抗式变异）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 22;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/**
 * 只留**代码行**（把 `//` 之后的东西整行去掉）。
 *
 * ⚠️ **为什么需要它** —— 判据要判的是**行为**，不是**说法**
 *    ⇒ ⇒ 注释里提到一个函数名不该把判据带歪。
 */
export function codeOnly(src) {
  if (!src) return '';
  return src
    .split(NL)
    .map((l) => {
      const i = l.indexOf('//');
      return i >= 0 ? l.slice(0, i) : l;
    })
    .filter((l) => l.trim().length > 0)
    .join(NL);
}

/**
 * 取某个 Rust 函数**函数体**那一段（从 `pub fn <name>` 到下一个 `pub fn`）。
 *
 * ⚠️ **为什么认「位置」而不是认词** —— 「不许抢焦点」这种判据要是靠
 *    `includes('set_focus')` 就会**误伤** `set_focusable(`（它是另一件事
 *    ⇒ ⇒ 反而是**要**的那一件）⇒ ⇒ 必须定位到**函数体**再判。
 */
export function fnBody(src, name) {
  if (!src) return '';
  const needle = 'pub fn ' + name;
  const start = src.indexOf(needle);
  if (start < 0) return '';
  const rest = src.slice(start);
  // ⚠️ **函数体到「顶格的那个 }」为止** —— Rust 里顶层项都在第 0 列
  //    ⇒ ⇒ 内层的 } 都是缩进的 ⇒ ⇒ 不会误切。
  //    ⚠️ **为什么不用「下一个 pub fn」** —— 下一个顶层项可能是
  //    §pub async fn§（命令那一族）**或** #[cfg(test)] 模块
  //    ⇒ ⇒ 按「下一个 pub fn」切会一路吃到文件尾 ⇒ ⇒ 把测试模块里的
  //    字符串也当成函数体 ⇒ ⇒ 假红。
  const end = rest.indexOf(NL + '}');
  const body = end < 0 ? rest : rest.slice(0, end);
  return codeOnly(body);
}

/** 从某个标记往后取一段（判据用的「那一段上下文」）。 */
export function sliceAfter(src, marker, len) {
  if (!src) return '';
  const at = src.indexOf(marker);
  if (at < 0) return '';
  return src.slice(at, at + len);
}

/**
 * 取托盘菜单里**某一个分支**的正文 —— 从那一行到**下一个分支**为止。
 *
 * ⚠️ **为什么不用「往后取 N 个字符」** —— 窗口一宽就把**别的分支**
 *    （乃至 setup 里那一段）吃进来了 ⇒ ⇒ 那些行里的字样会被算成
 *    「这一支在动桌宠」⇒ ⇒ 假红（2026-12-20 自检当场抓到过一次）。
 */
export function trayBranch(src, id) {
  const lines = (src || '').split(NL);
  const start = lines.findIndex((l) => l.includes('"' + id + '" => {'));
  if (start < 0) return '';
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    if (i > start && /^\s*"/.test(lines[i]) && lines[i].includes('=> {')) break;
    out.push(lines[i]);
  }
  return out.join(NL);
}

/**
 * 取从某一行开始、到**某个收尾行**为止的那一段（闭包体）。
 *
 * ⚠️ **为什么按行切** —— 按字符数切会把**后面的无关代码**吃进来
 *    ⇒ ⇒ 判据就会对不相干的行下结论 ⇒ ⇒ 假红。
 */
export function blockUntil(src, marker, endTrimmed) {
  const lines = (src || '').split(NL);
  const start = lines.findIndex((l) => l.includes(marker));
  if (start < 0) return '';
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    out.push(lines[i]);
    if (lines[i].trim() === endTrimmed) break;
  }
  return out.join(NL);
}

/** 判据本体。 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const petRust = sources.petRust || '';
  const libRs = sources.libRs || '';
  const tauriConf = sources.tauriConf || '';
  const petSurface = sources.petSurface || '';
  const petWindowTs = sources.petWindowTs || '';
  const layoutTs = sources.layoutTs || '';
  const dialogTs = sources.dialogTs || '';
  const installedGate = sources.installedGate || '';
  const companionWidgetExists = sources.companionWidgetExists === true;
  const wakeMod = sources.wakeMod || '';
  const WAKE_FILE = 'shadow-desktop/src-tauri/src/wake/mod.rs';

  const openPet = fnBody(petRust, 'open_pet');
  const showMain = fnBody(petRust, 'show_main');
  const hideMain = fnBody(petRust, 'hide_main');

  // —— R1 —— 应用里**不许**有常驻形象（「应用内那一份」这态收掉）
  if (hits(layoutTs, 'CompanionWidget') > 0) {
    add('R1', 'shadow-desktop/src/components/Layout.tsx',
      '主界面还挂着 CompanionWidget ⇒ ⇒ 应用里仍有**常驻**那一份形象 ⇒ ⇒ 又是两只形象');
  }
  if (companionWidgetExists) {
    add('R1', 'shadow-desktop/src/components/pet/CompanionWidget.tsx',
      '「应用内那一份形象」那个组件还在（哪怕没挂）⇒ ⇒ 随时能被挂回来 ⇒ ⇒ 「只有一份」没人守');
  }

  // —— R2 —— 形象那一面还在（**唯一**那一份画布）
  if (hits(petSurface, 'useAvatarFrames') === 0 || !/<canvas/.test(petSurface)) {
    add('R2', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '桌宠那一面没有画布／没订阅帧泵 ⇒ ⇒ 那只小窗里没有人偶 ⇒ ⇒ 形象没了');
  }

  // —— R3 —— open_pet **不许**抢焦点（set_focus）
  //
  // ⚠️ **只认 `set_focus(`** —— `set_focusable(false)` 里也含「set_focus」
  //    这几个字 ⇒ ⇒ 认词会**误伤**那一件（而那一件是**要**的）。
  if (openPet.includes('set_focus(')) {
    add('R3', 'shadow-desktop/src-tauri/src/pet_window.rs',
      'open_pet 里出现了 set_focus( ⇒ ⇒ 桌宠**抢走**用户的键盘焦点 ⇒ ⇒ 用户在应用里打字时键被吞');
  }

  // —— R4 —— 焦点**根本不许**落在桌宠身上
  if (!openPet.includes('set_focusable(false)')) {
    add('R4', 'shadow-desktop/src-tauri/src/pet_window.rs',
      'open_pet 里没有 set_focusable(false) ⇒ ⇒ 桌宠仍可能拿到焦点（点它也会）⇒ ⇒ 还是抢');
  }

  // —— R5 —— 每次露面都要**再钉一次置顶**
  if (!openPet.includes('set_always_on_top(true)')) {
    add('R5', 'shadow-desktop/src-tauri/src/pet_window.rs',
      'open_pet 里没有把桌宠钉成置顶 ⇒ ⇒ 主窗口开着时它会被压在应用窗下面 ⇒ ⇒ 不在桌面最上层');
  }

  // —— R6 —— 主窗口开合**不许**收桌宠
  for (const [name, body] of [['show_main', showMain], ['hide_main', hideMain]]) {
    if (!body) {
      add('R6', 'shadow-desktop/src-tauri/src/pet_window.rs',
        name + ' 读不出来 ⇒ ⇒ 「形象恒在」这一格判不了');
      continue;
    }
    if (body.includes('close_pet')) {
      add('R6', 'shadow-desktop/src-tauri/src/pet_window.rs',
        name + ' 里出现了收桌宠 ⇒ ⇒ 主窗口一开一关，形象就跟着消失 ⇒ ⇒ 「形象恒在」破了');
    }
  }

  // —— R7 —— 老的两态函数**不许**回来
  for (const pair of [[petRust, 'shadow-desktop/src-tauri/src/pet_window.rs'],
    [libRs, 'shadow-desktop/src-tauri/src/lib.rs']]) {
    for (const old of ['enter_app_mode', 'enter_pet_mode']) {
      if (hits(pair[0], old) > 0) {
        add('R7', pair[1],
          '老的两态函数（' + old + '）又出现了 ⇒ ⇒ 「两态互斥」那套要长回来了 ⇒ ⇒ 又是两只形象');
      }
    }
  }

  // —— R8 —— 托盘「桌宠」那一项走**设置那一把尺**（显隐**桌宠自己** ＋ **落盘**）
  //
  // ⚠️ **为什么改钉（2026-12-25「桌宠可控面」）** —— 老口径是「走 toggle_pet
  //    （只切窗口的显隐）」⇒ ⇒ 托盘翻了、设置页那一格还写着「开」⇒ ⇒ 两把尺。
  //    ⇒ ⇒ 现在托盘翻的是**设置**（并落盘）⇒ ⇒ 两边不会漂。
  const petBranch = trayBranch(libRs, 'pet');
  if (!petBranch) {
    add('R8', 'shadow-desktop/src-tauri/src/lib.rs', '托盘菜单里读不到「桌宠」那一项');
  } else {
    if (!petBranch.includes('toggle_enabled')) {
      add('R8', 'shadow-desktop/src-tauri/src/lib.rs',
        '托盘「桌宠」那一项不走设置那一把尺（toggle_enabled）⇒ ⇒ 它只切窗口不落盘 ⇒ ⇒ 托盘与设置页那一格会漂');
    }
    if (petBranch.includes('enter_pet_mode') || petBranch.includes('enter_app_mode')) {
      add('R8', 'shadow-desktop/src-tauri/src/lib.rs',
        '托盘「桌宠」那一项还在切两态 ⇒ ⇒ 「形态」又变成两态了');
    }
  }

  // —— R9 —— 托盘「显示/隐藏窗口」**只**动主窗口
  const showBranch = trayBranch(libRs, 'show');
  const hideBranch = trayBranch(libRs, 'hide');
  if (!showBranch.includes('show_main')) {
    add('R9', 'shadow-desktop/src-tauri/src/lib.rs',
      '托盘「显示窗口」那一项不走 show_main ⇒ ⇒ 主窗口与桌宠又缠在一起了');
  }
  if (!hideBranch.includes('hide_main')) {
    add('R9', 'shadow-desktop/src-tauri/src/lib.rs',
      '托盘「隐藏窗口」那一项不走 hide_main ⇒ ⇒ 主窗口与桌宠又缠在一起了');
  }
  for (const pair of [['显示窗口', showBranch], ['隐藏窗口', hideBranch]]) {
    if (pair[1].includes('close_pet') || pair[1].includes('open_pet')) {
      add('R9', 'shadow-desktop/src-tauri/src/lib.rs',
        '托盘「' + pair[0] + '」那一项在动桌宠的显隐 ⇒ ⇒ 主窗口开合会让形象消失 ⇒ ⇒ 「形象恒在」破了');
    }
  }

  // —— R10 —— 启动时的桌宠**由持久化设置决定**（2026-12-25 改钉）
  //
  // ⚠️ **为什么改钉** —— 老口径是「启动就把形象叫出来（形象恒在 ⇒ 启动就该在）」。
  //    ⇒ ⇒ 用户 2026-12-25 逐字：「虚拟形象默认应该是**关闭**的」
  //    ⇒ ⇒ 新口径：**默认关** ⇒ ⇒ 启动时**按设置**决定要不要露面。
  //    ⇒ ⇒ 「形象恒在」那一格仍由 R6／R11 钉着（主窗口开合不许收桌宠）。
  const setupAt = libRs.indexOf('setup_tray(app)');
  const openAt = libRs.indexOf('pet_window::open_pet(app.handle())');
  const guardAt = libRs.indexOf('effective_visible()');
  if (openAt < 0) {
    add('R10', 'shadow-desktop/src-tauri/src/lib.rs',
      '启动时没有「叫起床宠」那一格 ⇒ ⇒ 用户在设置里开了开关也等不到它');
  } else if (guardAt < 0) {
    add('R10', 'shadow-desktop/src-tauri/src/lib.rs',
      '叫起床宠那一行**没有按设置判**（effective_visible）⇒ ⇒ 「默认关闭」这一格破了 ⇒ ⇒ 新装/升级后首次启动仍会弹出桌宠窗');
  } else if (setupAt < 0 || openAt < setupAt || openAt > setupAt + 2500 || guardAt < setupAt || guardAt > openAt) {
    add('R10', 'shadow-desktop/src-tauri/src/lib.rs',
      '叫起床宠的那一行不在启动那一段里（或没被设置那一格护着）⇒ ⇒ 「按设置决定」这一格没接上');
  }

  // —— R11 —— 关主窗**不许**藏桌宠
  const closeBlock = blockUntil(libRs, 'WindowEvent::CloseRequested', '});');
  if (!closeBlock) {
    add('R11', 'shadow-desktop/src-tauri/src/lib.rs', '主窗口的关闭处理读不出来');
  } else {
    if (closeBlock.includes('close_pet') || closeBlock.includes('enter_pet_mode')) {
      add('R11', 'shadow-desktop/src-tauri/src/lib.rs',
        '主窗口一关就把桌宠藏了 ⇒ ⇒ 形象会随主窗口一起消失 ⇒ ⇒ 「形象恒在」破了');
    }
  }

  // —— R12 —— 可见性事件契约**不许**破
  if (hits(petRust, 'pet://visibility') === 0 || hits(petRust, 'tell_visibility') === 0) {
    add('R12', 'shadow-desktop/src-tauri/src/pet_window.rs',
      'Rust 侧的可见性事件（pet://visibility）那一格不见了 ⇒ ⇒ 前端不知道自己在不在屏幕上');
  }
  if (hits(petWindowTs, 'pet://visibility') === 0 || hits(petWindowTs, 'subscribePetVisibility') === 0) {
    add('R12', 'shadow-desktop/src/lib/petWindow.ts',
      '前端订阅可见性事件那一格不见了 ⇒ ⇒ 事件契约断链 ⇒ ⇒ 隐藏时停帧泵那一格失守');
  }

  // —— R13 —— 隐藏时**停帧泵**（看不见还拉帧＝白烧 IPC 带宽）
  const framesAt = petSurface.indexOf('useAvatarFrames(');
  if (framesAt < 0) {
    add('R13', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '桌宠那一面不订阅帧泵了 ⇒ ⇒ 小窗里没有人偶');
  } else {
    const call = petSurface.slice(framesAt, framesAt + 220);
    if (!call.includes('visible')) {
      add('R13', 'shadow-desktop/src/components/pet/PetSurface.tsx',
        '拉帧那一格没有被「看得见」门控 ⇒ ⇒ 藏着也在拉帧 ⇒ ⇒ 白烧 540×960×4 的 IPC 带宽');
    }
  }

  // —— R14 —— 应用里的控制面板**不许**在桌宠在场时再画一份
  if (hits(dialogTs, 'usePetOnScreen') === 0 || hits(dialogTs, 'showVisualHere') === 0) {
    add('R14', 'shadow-desktop/src/components/chat/MirageAvatarDialog.tsx',
      '控制面板那一格不看桌宠在不在 ⇒ ⇒ 桌宠在场时应用里**又画一份** ⇒ ⇒ 又是两只形象');
  }

  // —— R15 —— 桌宠窗**透明**
  if (!/"transparent"\s*:\s*true/.test(tauriConf)) {
    add('R15', 'shadow-desktop/src-tauri/tauri.conf.json',
      '桌宠窗不透明 ⇒ ⇒ 小窗是一块盖在桌面上的矩形色块');
  }

  // —— R16 —— 桌宠窗**无边框**
  if (!/"decorations"\s*:\s*false/.test(tauriConf)) {
    add('R16', 'shadow-desktop/src-tauri/tauri.conf.json', '桌宠窗有边框 ⇒ ⇒ 那是一个应用窗口，不是桌宠');
  }

  // —— R17 —— 桌宠窗**始终置顶**（配置那一层）
  if (!/"alwaysOnTop"\s*:\s*true/.test(tauriConf)) {
    add('R17', 'shadow-desktop/src-tauri/tauri.conf.json',
      '桌宠窗不是置顶 ⇒ ⇒ 主窗口开着时它会被压在下面 ⇒ ⇒ 不在桌面最上层');
  }

  // —— R18 —— 桌宠窗**不进任务栏**
  if (!/"skipTaskbar"\s*:\s*true/.test(tauriConf)) {
    add('R18', 'shadow-desktop/src-tauri/tauri.conf.json',
      '桌宠窗进任务栏 ⇒ ⇒ 它就是一个应用窗口 ⇒ ⇒ 「桌面的一部分」破了');
  }

  // —— R19 —— 负控：桌宠那一面**不许**碰剪贴板
  if (hits(petSurface, 'clipboard') > 0 || hits(petSurface, 'writeText') > 0) {
    add('R19', 'shadow-desktop/src/components/pet/PetSurface.tsx',
      '桌宠那一面碰剪贴板了 ⇒ ⇒ 它会抢用户的剪贴板 ⇒ ⇒ 「不侵入应用」破了');
  }

  // —— R20 —— 唤醒侧「形象在不在」必须问**桌宠那一把尺**（可见性口径）
  //
  // ⚠️ **为什么这一条是这一刀的一部分** —— 唤醒契约（docs/…-desktop-keyword-wake-contract.md）
  //    把「唤醒的唯一开关」定义成原生侧的 `presence(app)` ⇒ ⇒ 「形象在不在」
  //    ⇒ ⇒ **形象恒在**改的正是「形象在不在」的含义 ⇒ ⇒ 唤醒那一侧必须跟着改。
  //    ⚠️ **Stop 路径那一格**：形象被用户请下屏幕 ⇒ ⇒ 唤醒要**跟着停**
  //    ⇒ ⇒ 判据必须是**可见性**（`pet_window::pet_visible`）
  //    ⇒ ⇒ 拿「窗口对象在不在」当口径 ⇒ ⇒ 形象恒在 ⇒ ⇒ 对象进程活着就一直在
  //    ⇒ ⇒ **唤醒永远停不下来**（契约那条 Stop 路径破了）。
  const wakeCode = codeOnly(wakeMod);
  const presenceAt = wakeCode.indexOf('fn presence(');
  if (presenceAt < 0) {
    add('R20', WAKE_FILE,
      '唤醒侧读不到「形象在不在」那一格 ⇒ ⇒ 「形象收掉 ⇒ ⇒ 唤醒跟着停」这一格判不了');
  } else {
    const presenceEnd = wakeCode.indexOf(NL + '}', presenceAt);
    const presenceBody = presenceEnd > 0
      ? wakeCode.slice(presenceAt, presenceEnd)
      : wakeCode.slice(presenceAt, presenceAt + 400);
    if (presenceBody.includes('is_some()')) {
      add('R20', WAKE_FILE,
        '唤醒侧拿「窗口对象在不在」当「形象在不在」⇒ ⇒ 形象恒在那只小窗里（对象进程活着就一直在）⇒ ⇒ 形象收掉了唤醒还开着 ⇒ ⇒ 契约那条 Stop 路径破了');
    }
    if (!presenceBody.includes('pet_visible')) {
      add('R20', WAKE_FILE,
        '唤醒侧没有问 pet_window::pet_visible ⇒ ⇒ 「形象在不在」有了第二把尺 ⇒ ⇒ 桌宠那一面与唤醒这一面会漂');
    }
  }

  // —— R21 —— 唤醒命中 ⇒ 只把主窗叫出来（不许切回两态）
  const hitAt = wakeCode.indexOf('fn handle_utterance(');
  if (hitAt < 0) {
    add('R21', WAKE_FILE, '唤醒侧读不到「命中那一格」⇒ ⇒ 判不了');
  } else {
    const hitEnd = wakeCode.indexOf(NL + '}', hitAt);
    const hitBody = hitEnd > 0
      ? wakeCode.slice(hitAt, hitEnd)
      : wakeCode.slice(hitAt, hitAt + 900);
    if (!hitBody.includes('show_main')) {
      add('R21', WAKE_FILE,
        '命中那一格没有把主窗口叫出来（show_main）⇒ ⇒ 叫到名字主窗不弹 ⇒ ⇒ 用户看不见「它被叫醒了」');
    }
    if (hitBody.includes('enter_app_mode(') || hitBody.includes('enter_pet_mode(') || hitBody.includes('close_pet(')) {
      add('R21', WAKE_FILE,
        '命中那一格还在切两态／收桌宠 ⇒ ⇒ 形象会随命中消失 ⇒ ⇒ 「形象恒在」破了');
    }
  }

  // —— R22 —— 唤醒侧**不许**自己判可见性（一把尺）
  if (wakeCode.includes('is_visible(')) {
    add('R22', WAKE_FILE,
      '唤醒侧自己判可见性 ⇒ ⇒ 「形象在不在」有了第二把尺 ⇒ ⇒ 桌宠那一面与唤醒这一面会漂');
  }

  // —— 装机机器判据必须在（真机那一格靠它）
  if (hits(installedGate, 'PET_WINDOW_ALWAYS_ON_TOP') === 0
    || hits(installedGate, 'PET_WINDOW_VISIBLE_WITH_MAIN') === 0) {
    add('R14', 'scripts/check-desktop-pet-window-installed.mjs',
      '装机机器判据里没有新策略那两条读数 ⇒ ⇒ 真机那一格（主窗开着时桌宠在不在上层）没人量');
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
  ['petRust', 'shadow-desktop/src-tauri/src/pet_window.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'pet_window.rs')],
  ['libRs', 'shadow-desktop/src-tauri/src/lib.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'lib.rs')],
  ['tauriConf', 'shadow-desktop/src-tauri/tauri.conf.json', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'tauri.conf.json')],
  ['petSurface', 'shadow-desktop/src/components/pet/PetSurface.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'pet', 'PetSurface.tsx')],
  ['petWindowTs', 'shadow-desktop/src/lib/petWindow.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'petWindow.ts')],
  ['layoutTs', 'shadow-desktop/src/components/Layout.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'Layout.tsx')],
  ['dialogTs', 'shadow-desktop/src/components/chat/MirageAvatarDialog.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'chat', 'MirageAvatarDialog.tsx')],
  ['installedGate', 'scripts/check-desktop-pet-window-installed.mjs', join(REPO_ROOT, 'scripts', 'check-desktop-pet-window-installed.mjs')],
  ['wakeMod', 'shadow-desktop/src-tauri/src/wake/mod.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'wake', 'mod.rs')],
];

/** 「应用内那一份」那个组件 —— **必须不在**（它在 ⇒ 就是一条发现，不是判不了）。 */
const COMPANION_WIDGET = join(REPO_ROOT, 'shadow-desktop', 'src', 'components', 'pet', 'CompanionWidget.tsx');

function loadSources() {
  const missing = [];
  const sources = {};
  for (const row of READS) {
    const got = readSource(row[2]);
    if (got.missing) { missing.push(got.missing); continue; }
    sources[row[0]] = got.text;
  }
  sources.companionWidgetExists = existsSync(COMPANION_WIDGET);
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
    console.log('✅ 桌宠策略那一格：形象恒在桌面最上层、不侵入应用 —— ' + passed + '/' + RULE_COUNT + ' 条判据全过');
    console.log('   · 正控：应用里没有常驻形象 ＋ 形象那一面还在 ＋ open_pet 不抢焦点（focusable=false）＋ 每次露面再钉置顶 ＋ 主窗口开合不收桌宠 ＋ 两态函数不许回来 ＋ 托盘只显隐各自那扇窗 ＋ 启动即在 ＋ 关主窗不藏桌宠 ＋ 可见性事件契约还在 ＋ 隐藏停帧泵 ＋ 控制面板不画第二份 ＋ 唤醒侧只问桌宠那一把尺（R20–R22）');
    console.log('   · 负控：透明 ＋ 无边框 ＋ 置顶 ＋ 不进任务栏 ＋ 桌宠那一面不许碰剪贴板');
    process.exit(0);
  }
  console.error('❌ 桌宠策略那一格：形象恒在桌面最上层、不侵入应用 —— ' + passed + '/' + RULE_COUNT + ' 条判据全过');
  for (const f of findings) {
    console.error('   · [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  process.exit(1);
}

/** 自检：合成夹具 ⇒ ⇒ 一份合规 ＋ 每条判据各一道坏法（掏空 ⇒ 必红）。 */
function selfTest() {
  const good = {
    petRust: [
      'pub const PET_LABEL: &str = "pet";',
      'pub const PET_VISIBILITY_EVENT: &str = "pet://visibility";',
      'fn tell_visibility(app: &AppHandle<R>) { let _ = app.emit(PET_VISIBILITY_EVENT, PetVisibility { visible }); }',
      'pub fn open_pet<R: Runtime>(app: &AppHandle<R>) -> Result<(), PetWindowError> {',
      '    let _ = w.set_always_on_top(true);',
      '    let _ = w.set_focusable(false);',
      '    let _ = w.show();',
      '    tell_visibility(app, true);',
      '    Ok(())',
      '}',
      'pub fn close_pet<R: Runtime>(app: &AppHandle<R>) -> Result<bool, PetWindowError> {',
      '    w.hide()?;',
      '    tell_visibility(app, false);',
      '    Ok(true)',
      '}',
      'pub fn show_main<R: Runtime>(app: &AppHandle<R>) {',
      '    let _ = w.show();',
      '    let _ = w.set_focus();',
      '}',
      'pub fn hide_main<R: Runtime>(app: &AppHandle<R>) {',
      '    let _ = w.hide();',
      '}',
    ].join(NL),
    libRs: [
      'fn setup_tray(app) {',
      '    let menu = Menu::with_items(app, &[&show_i, &hide_i, &pet_i, &quit_i])?;',
      '    tray.on_menu_event(|app, event| match event.id.as_ref() {',
      '        "show" => {',
      '            pet_window::show_main(app);',
      '        }',
      '        "hide" => {',
      '            pet_window::hide_main(app);',
      '        }',
      '        "pet" => {',
      '            let h = app.clone();',
      '            tauri::async_runtime::spawn(async move {',
      '                if let Err(e) = pet_settings::toggle_enabled(&h).await { tracing::error!("{e}"); }',
      '            });',
      '        }',
      '        "quit" => { app.exit(0); }',
      '        _ => {}',
      '    });',
      '}',
      'fn setup(app) {',
      '    setup_tray(app);',
      '    if pet_settings::effective_visible() {',
      '        if let Err(e) = pet_window::open_pet(app.handle()) { tracing::error!("{e}"); }',
      '    }',
      '    window.on_window_event(move |event| {',
      '        if let WindowEvent::CloseRequested { api, .. } = event {',
      '            api.prevent_close();',
      '            let _ = window_clone.hide();',
      '        }',
      '    });',
      '}',
    ].join(NL),
    tauriConf: JSON.stringify({
      app: {
        windows: [
          { label: 'main' },
          {
            label: 'pet',
            transparent: true,
            decorations: false,
            alwaysOnTop: true,
            skipTaskbar: true,
          },
        ],
      },
    }),
    petSurface: [
      "import { useAvatarFrames } from '../../lib/useAvatarFrames';",
      'export function PetSurface() {',
      '  const [visible, setVisible] = useState(false);',
      '  useAvatarFrames(canvasRef, status?.ready === true && visible, setReason);',
      '  return <canvas ref={canvasRef} />;',
      '}',
    ].join(NL),
    petWindowTs: [
      "export const PET_VISIBILITY_EVENT = 'pet://visibility';",
      'export function subscribePetVisibility(onVisibility) { return () => {}; }',
    ].join(NL),
    layoutTs: 'export function Layout() { return <div>{/* 应用里没有形象 */}</div>; }',
    dialogTs: [
      "import { usePetOnScreen } from '../../lib/petWindow';",
      'const petOnScreen = usePetOnScreen();',
      'const showVisualHere = petOnScreen !== true;',
    ].join(NL),
    installedGate: "console.log('PET_WINDOW_ALWAYS_ON_TOP=' + v);" + NL + "console.log('PET_WINDOW_VISIBLE_WITH_MAIN=' + v);",
    wakeMod: [
      'fn presence(app: &AppHandle) -> bool {',
      '    crate::pet_window::pet_visible(app)',
      '}',
      'fn handle_utterance(app: &AppHandle, text: &str) {',
      '    crate::pet_window::show_main(app);',
      '    let _ = app.emit(WAKE_HIT_EVENT, hit);',
      '}',
    ].join(NL),
    companionWidgetExists: false,
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (base, fn) => { const c = clone(base); fn(c); return c; };

  const broken = [
    ['R1', '应用里又挂了常驻形象', mutate(good, (c) => { c.layoutTs = '<CompanionWidget />'; })],
    ['R1', '「应用内那一份」那个组件还在', mutate(good, (c) => { c.companionWidgetExists = true; })],
    ['R2', '桌宠那一面没有画布了', mutate(good, (c) => { c.petSurface = 'export function PetSurface() { return null; }'; })],
    ['R3', 'open_pet 又抢焦点了', mutate(good, (c) => { c.petRust = c.petRust.replace('let _ = w.set_focusable(false);', 'let _ = w.set_focus();'); })],
    ['R4', '桌宠仍可能拿到焦点', mutate(good, (c) => { c.petRust = c.petRust.replace('let _ = w.set_focusable(false);', ''); })],
    ['R5', '露面时不再钉置顶', mutate(good, (c) => { c.petRust = c.petRust.replace('let _ = w.set_always_on_top(true);', ''); })],
    ['R6', '主窗口开合把桌宠收了', mutate(good, (c) => { c.petRust = c.petRust.replace('pub fn hide_main<R: Runtime>(app: &AppHandle<R>) {' + NL + '    let _ = w.hide();', 'pub fn hide_main<R: Runtime>(app: &AppHandle<R>) {' + NL + '    let _ = close_pet(app);' + NL + '    let _ = w.hide();'); })],
    ['R7', '老的两态函数回来了', mutate(good, (c) => { c.petRust += NL + 'pub fn enter_app_mode(app) { close_pet(app); }'; })],
    ['R8', '托盘「桌宠」只切窗口不落盘', mutate(good, (c) => { c.libRs = c.libRs.replace('pet_settings::toggle_enabled(&h).await', 'pet_window::toggle_pet(app)'); })],
    ['R9', '托盘「显示窗口」在动桌宠', mutate(good, (c) => { c.libRs = c.libRs.replace('pet_window::show_main(app);', 'pet_window::show_main(app); let _ = pet_window::close_pet(app);'); })],
    ['R10', '启动不按设置决定（默认关闭破了）', mutate(good, (c) => { c.libRs = c.libRs.replace('if pet_settings::effective_visible() {', 'if true {'); })],
    ['R10', '启动不叫起床宠', mutate(good, (c) => { c.libRs = c.libRs.replace('if let Err(e) = pet_window::open_pet(app.handle()) { tracing::error!("{e}"); }', ''); })],
    ['R11', '关主窗把桌宠藏了', mutate(good, (c) => { c.libRs = c.libRs.replace('let _ = window_clone.hide();', 'let _ = window_clone.hide(); let _ = pet_window::close_pet(&h);'); })],
    ['R12', '可见性事件契约断了', mutate(good, (c) => { c.petWindowTs = c.petWindowTs.replace('pet://visibility', 'pet://gone'); })],
    ['R13', '藏着还在拉帧', mutate(good, (c) => { c.petSurface = c.petSurface.replace('status?.ready === true && visible', 'true'); })],
    ['R14', '控制面板不看桌宠在不在', mutate(good, (c) => { c.dialogTs = 'const showVisualHere = true;'; })],
    ['R15', '桌宠窗不透明', mutate(good, (c) => { c.tauriConf = c.tauriConf.replace('"transparent":true', '"transparent":false'); })],
    ['R16', '桌宠窗有边框', mutate(good, (c) => { c.tauriConf = c.tauriConf.replace('"decorations":false', '"decorations":true'); })],
    ['R17', '桌宠窗不置顶', mutate(good, (c) => { c.tauriConf = c.tauriConf.replace('"alwaysOnTop":true', '"alwaysOnTop":false'); })],
    ['R18', '桌宠窗进任务栏', mutate(good, (c) => { c.tauriConf = c.tauriConf.replace('"skipTaskbar":true', '"skipTaskbar":false'); })],
    ['R19', '桌宠那一面碰剪贴板', mutate(good, (c) => { c.petSurface += NL + 'navigator.clipboard.writeText("x");'; })],
    ['R20', '唤醒侧拿「窗口对象在不在」当形象在不在', mutate(good, (c) => { c.wakeMod = c.wakeMod.replace('crate::pet_window::pet_visible(app)', 'app.get_webview_window(crate::pet_window::PET_LABEL).is_some()'); })],
    ['R21', '唤醒命中又切回两态', mutate(good, (c) => { c.wakeMod = c.wakeMod.replace('crate::pet_window::show_main(app);', 'crate::pet_window::enter_app_mode(app);'); })],
    ['R22', '唤醒侧自己判可见性', mutate(good, (c) => { c.wakeMod = c.wakeMod.replace('crate::pet_window::pet_visible(app)', 'app.get_webview_window(crate::pet_window::PET_LABEL).and_then(|w| w.is_visible().ok()).unwrap_or(false)'); })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  const goodFindings = evaluate(good);
  check('合规夹具 ⇒ 零条发现', goodFindings.length === 0);
  for (const f of goodFindings) {
    console.log('    · [夹具误红] [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  for (const bad of broken) {
    const found = evaluate(bad[2]);
    const hit = found.some((f) => f.rule === bad[0]);
    check('坏法「' + bad[1] + '」⇒ [' + bad[0] + '] 必红', hit && found.length > 0);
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
