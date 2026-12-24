#!/usr/bin/env node
/**
 * 桌宠小窗**装机验收**判据 —— 「**桌宠窗里那一枚启动画片真的没了**」这句话的**机器可判**形态。
 * ============================================================================
 *
 * ## 它是什么
 *
 * **源码面**的那道闸（`scripts/check-desktop-pet-window.mjs`）钉的是「代码里
 * 有没有那一行调用」⇒ ⇒ 而**装机级**那一格要问的是「**装好的那个包**里，
 * 桌宠小窗打开后 `#boot-splash` 到底在不在 DOM 里」。
 *
 * ⇒ ⇒ **这一道就是出包那道 CELL1 的可执行版本**：旧件跑它 ⇒ **红**；
 * 新件跑它 ⇒ **绿**。输出是 `KEY=VALUE` 的机器可读行 ＋ 退出码。
 *
 * ## 它怎么跑（真机 · 真 WebView2 · 真那个包）
 *
 *   node scripts/check-desktop-pet-window-installed.mjs --app="C:\...\shadow-desktop.exe"
 *
 * · 端口上已经有那个包在跑 ⇒ ⇒ **直接接上**（不重开一个）；
 * · 没有 ⇒ ⇒ **用 `--app` 那个可执行文件起一个**（带
 *   `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>`）
 *   ⇒ ⇒ 跑完**关掉它**（除非 `--keep`）。
 * · **先把桌宠那一面重新加载一遍**（默认开；`--no-reload` 可关）⇒ ⇒
 *   量的是「这一份前端**刚加载**的样子」⇒ ⇒ 不被上一次加载残留骗到
 *   （否则「上一次喂进去的新前端」会把旧包也读成 GONE ⇒ ⇒ 旧件红／新件绿成空话）。
 * · CDP 里按**窗口 label** 认出桌宠那一面（`pet`）⇒ ⇒ 读它的 DOM
 *   ⇒ ⇒ 顺手**真调一次** `pet_window_open`（走的是 Rust 那条真命令）
 *   ⇒ ⇒ 等帧到 ⇒ ⇒ 再读一遍。
 *
 * ## 判据（五条）
 *
 * | 键 | 含义 |
 * |---|---|
 * | `PET_WINDOW_BOOT_SPLASH` | **CELL1**：`GONE` ／ `PRESENT`（旧包就是 PRESENT ⇒ 红） |
 * | `PET_WINDOW_SURFACE` | 那一面挂载了 `PetSurface`（`Y` ／ `N`） |
 * | `PET_WINDOW_CANVAS_PX` | 画布上**非零 alpha 的像素数**（人偶真的画上去了） |
 * | `PET_WINDOW_AVATAR_READY` | 数字人状态 ready（`true` ／ `false`） |
 * | `PET_WINDOW_LABEL` | 那一面的窗口 label（必须是 `pet`） |
 * | `PET_WINDOW_AVATAR_FALLBACK` | **第二枚居中物**：96px 的 2D 回退脸在不在场（必须是 `N`） |
 * | `PET_WINDOW_VISIBLE_WITH_MAIN` | **新策略那一格**：主窗口开着时桌宠窗**仍可见**（必须是 `Y`） |
 * | `PET_WINDOW_ALWAYS_ON_TOP` | 桌宠窗**置顶**吗（形象恒在桌面最上层 ⇒ 必须是 `true`） |
 * | `PET_WINDOW_FOCUSED` | 桌宠窗**占着键盘焦点**吗（不许占 ⇒ 必须是 `false`） |
 * | `MAIN_WINDOW_FOCUSED` | 主窗口**占着键盘焦点**吗（点应用窗后焦点仍在应用 ⇒ 必须是 `true`） |
 * | `PET_SETTINGS_ENABLED` | 桌宠开关（**默认关** ⇒ 装机后首次启动应是 `false`） |
 * | `PET_SETTINGS_SIZE_PERCENT` | 桌宠大小（百分比） |
 * | `PET_SETTINGS_FPS` | 桌宠帧率（默认 `60`） |
 * | `PET_SETTINGS_GAME_MODE` | 游戏模式（运行时态） |
 * | `PET_SETTINGS_EFFECTIVE_VISIBLE` | 此刻桌宠**该不该在屏幕上**（＝ 开关 ＆ 非游戏模式） |
 * | `PET_SETTINGS_FRAME_INTERVAL_MS` | 名义帧间隔（60 fps ⇒ `17` ms） |
 * | `PET_SETTINGS_DISPLAY_PX` | 桌宠窗显示尺寸（物理像素） |
 * | `PET_SETTINGS_FRAME_PX` | 离屏帧尺寸（**显示像素的 2 倍**） |
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（包起不来／CDP 连不上／没有那个窗
 * ⇒ ⇒ 那是「这一格没验成」，**不是**「没问题」）。
 *
 * ## 用法
 *
 *   node scripts/check-desktop-pet-window-installed.mjs --app="<exe>" [--port=9333] [--keep] [--no-reload] [--json]
 *   node scripts/check-desktop-pet-window-installed.mjs --self-test
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 10;

/** 默认的装机路径（NSIS 的 currentUser 安装位）。 */
export const DEFAULT_APP_PATH = join(
  homedir(),
  'AppData',
  'Local',
  'Shadow Desktop',
  'shadow-desktop.exe',
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** CDP 的一趟往返。 */
function cdpEval(target, expr) {
  return new Promise((resolve) => {
    let ws;
    try {
      ws = new WebSocket(target.webSocketDebuggerUrl);
    } catch (e) {
      resolve(null);
      return;
    }
    let id = 0;
    const pending = new Map();
    const send = (method, params) =>
      new Promise((res) => {
        const i = ++id;
        pending.set(i, res);
        try {
          ws.send(JSON.stringify({ id: i, method, params }));
        } catch (e) {
          pending.delete(i);
          res(null);
        }
      });
    ws.addEventListener('message', (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
    });
    ws.addEventListener('open', () => {
      send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
        .then((x) => {
          try { ws.close(); } catch (e) { /* ignore */ }
          const v = x && x.result && x.result.result ? x.result.result.value : undefined;
          resolve(v === undefined ? null : v);
        })
        .catch(() => {
          try { ws.close(); } catch (e) { /* ignore */ }
          resolve(null);
        });
    });
    ws.addEventListener('error', () => {
      try { ws.close(); } catch (e) { /* ignore */ }
      resolve(null);
    });
  });
}

async function listTargets(port) {
  try {
    const res = await fetch('http://127.0.0.1:' + port + '/json/list');
    const body = await res.json();
    return Array.isArray(body) ? body : [];
  } catch (e) {
    return [];
  }
}

/** 按**窗口 label** 认出那一面（前端按它分流：`isPetWindow()`）。 */
export async function findTargetByLabel(port, label) {
  const targets = await listTargets(port);
  for (const t of targets) {
    if (!t.webSocketDebuggerUrl) continue;
    const got = await cdpEval(
      t,
      "window.__TAURI_INTERNALS__ ? (window.__TAURI_INTERNALS__.metadata.currentWindow||{}).label : ''",
    );
    if (String(got) === label) return t;
  }
  return null;
}

/** 发一条 CDP 命令（不需要返回值的那种：Page.enable / Page.reload）。 */
function cdpSend(target, method, params) {
  return new Promise((resolve) => {
    let ws;
    try {
      ws = new WebSocket(target.webSocketDebuggerUrl);
    } catch (e) {
      resolve(null);
      return;
    }
    let id = 0;
    const pending = new Map();
    const send = (method2, params2) =>
      new Promise((res) => {
        const i = ++id;
        pending.set(i, res);
        try {
          ws.send(JSON.stringify({ id: i, method: method2, params: params2 }));
        } catch (e) {
          pending.delete(i);
          res(null);
        }
      });
    ws.addEventListener('message', (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
    });
    ws.addEventListener('open', () => {
      send(method, params)
        .then((x) => {
          try { ws.close(); } catch (e) { /* ignore */ }
          resolve(x);
        })
        .catch(() => {
          try { ws.close(); } catch (e) { /* ignore */ }
          resolve(null);
        });
    });
    ws.addEventListener('error', () => {
      try { ws.close(); } catch (e) { /* ignore */ }
      resolve(null);
    });
  });
}

/** 桌宠那一面的读数（DOM ＋ 数字人状态）。 */
export const PET_PROBE_EXPR = `(async () => {
  const I = window.__TAURI_INTERNALS__;
  const bs = document.getElementById('boot-splash');
  const c = document.querySelector('canvas');
  let px = -1;
  if (c) {
    try {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      px = n;
    } catch (e) { px = -1; }
  }
  let ready = false;
  let model = null;
  try {
    const s = await I.invoke('mirage_avatar_status');
    ready = Boolean(s && s.ready);
    model = (s && s.model) || null;
  } catch (e) { /* 问不到 ⇒ ready=false */ }
  // ⚠️ **新策略那几格** —— 可见？置顶？占不占焦点？主窗在场？
  //    ⇒ ⇒ 只有**宿主**知道 ⇒ ⇒ 从 Rust 那条真命令取。
  let state = null;
  try {
    const s2 = await I.invoke('pet_window_state');
    state = s2 && typeof s2 === 'object' ? s2 : null;
  } catch (e) { state = null; }
  // ⚠️ **桌宠设置那一格**（2026-12-25「桌宠可控面」）—— 真机读数：
  //    开关／大小／帧率／游戏模式 ＋ **算出来的**间隔与尺寸。
  //    ⇒ ⇒ 这一格是「设置值 → 实际节流」在**装机面**上的那把尺。
  let settings = null;
  try {
    const s3 = await I.invoke('pet_settings_get');
    settings = s3 && typeof s3 === 'object' ? s3 : null;
  } catch (e) { settings = null; }
  return JSON.stringify({
    label: I.metadata.currentWindow.label,
    bootSplash: bs ? 'PRESENT' : 'GONE',
    surface: document.querySelector('[data-testid=pet-surface]') ? 'Y' : 'N',
    fallback: document.querySelector('[data-testid=avatar-face]') ? 'Y' : 'N',
    canvas: c ? (c.getAttribute('data-testid') || (c.width + 'x' + c.height)) : 'none',
    px,
    ready,
    model,
    state,
    settings,
  });
})()`;

export async function probePetWindow(target) {
  const raw = await cdpEval(target, PET_PROBE_EXPR);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

/**
 * 判据（纯函数 ⇒ ⇒ 自检能拿它做夹具）。
 *
 * @param {object} r 读数（probePetWindow 的返回）
 * @returns {{ok: boolean, lines: string[], failed: string[]}}
 */
export function judge(r) {
  const lines = [];
  const failed = [];
  const push = (key, value) => lines.push(key + '=' + value);

  if (!r) {
    return { ok: false, lines: ['VERDICT=CANNOT_JUDGE'], failed: ['读数没拿到'] };
  }

  push('PET_WINDOW_LABEL', r.label ?? '?');
  push('PET_WINDOW_BOOT_SPLASH', r.bootSplash ?? '?');
  push('PET_WINDOW_SURFACE', r.surface ?? '?');
  push('PET_WINDOW_AVATAR_FALLBACK', r.fallback ?? '?');
  push('PET_WINDOW_CANVAS', r.canvas ?? 'none');
  push('PET_WINDOW_CANVAS_PX', String(typeof r.px === 'number' ? r.px : -1));
  push('PET_WINDOW_AVATAR_READY', r.ready ? 'true' : 'false');
  if (r.model) push('PET_WINDOW_AVATAR_MODEL', r.model);

  // ⚠️ **桌宠设置那一格**（2026-12-25）—— 装机级读数（**不新增判据条数**）。
  //    ⚠️ **这些是读数不是判据** —— 「实际是不是 60 fps」「改大小有没有立刻生效」
  //    「游戏模式有没有真隐藏」要人眼/计时确认 ⇒ ⇒ 那一格属**装机后**的验证。
  const ps = r.settings || null;
  push('PET_SETTINGS_ENABLED', ps ? String(ps.enabled) : '?');
  push('PET_SETTINGS_SIZE_PERCENT', ps ? String(ps.sizePercent) : '?');
  push('PET_SETTINGS_FPS', ps ? String(ps.fps) : '?');
  push('PET_SETTINGS_GAME_MODE', ps ? String(ps.gameMode) : '?');
  push('PET_SETTINGS_EFFECTIVE_VISIBLE', ps ? String(ps.effectiveVisible) : '?');
  push('PET_SETTINGS_FRAME_INTERVAL_MS', ps ? String(ps.frameIntervalMs) : '?');
  push('PET_SETTINGS_DISPLAY_PX', ps ? (ps.displayWidth + 'x' + ps.displayHeight) : '?');
  push('PET_SETTINGS_FRAME_PX', ps ? (ps.frameWidth + 'x' + ps.frameHeight) : '?');

  // ⚠️ **新策略那四格** —— 「主窗口开着时桌宠还在不在」「置顶吗」
  //    「占不占键盘焦点」⇒ ⇒ 读数来自 Rust 那条真命令（宿主才知道）。
  const st = r.state || null;
  const stMain = r.stateWithMain || null;
  const hasState = !!st;
  const hasStateMain = !!stMain;
  const visibleWithMain = hasStateMain
    && stMain.visible === true
    && stMain.mainVisible === true;
  push('PET_WINDOW_VISIBLE_WITH_MAIN', visibleWithMain ? 'Y' : (hasStateMain ? 'N' : '?'));
  push('PET_WINDOW_ALWAYS_ON_TOP', !hasState ? '?' : (st.alwaysOnTop === true ? 'true' : 'false'));
  push('PET_WINDOW_FOCUSED', !hasState ? '?' : (st.focused === true ? 'true' : 'false'));
  push('MAIN_WINDOW_FOCUSED', !hasState ? '?' : (st.mainFocused === true ? 'true' : 'false'));

  // C1 —— CELL1：那一枚启动画片不在 DOM 里
  if (r.bootSplash !== 'GONE') {
    failed.push('C1 桌宠窗里 #boot-splash 还在（' + (r.bootSplash ?? '?') + '）⇒ ⇒ 小窗正中那枚蚀标还在');
  }
  // C2 —— 那一面挂载了 PetSurface
  if (r.surface !== 'Y') {
    failed.push('C2 桌宠那一面没有挂载 PetSurface ⇒ ⇒ 那一格走错了地方');
  }
  // C3 —— 人偶真的画上去了（非零 alpha 像素）
  if (!(typeof r.px === 'number' && r.px > 0)) {
    failed.push('C3 桌宠画布上没有像素（px=' + r.px + '）⇒ ⇒ 小窗里没有人偶');
  }
  // C4 —— 数字人 ready
  if (!r.ready) {
    failed.push('C4 数字人没 ready ⇒ ⇒ 那一格退回了 2D 脸');
  }
  // C5 —— 那一面的 label 必须是 pet
  if (r.label !== 'pet') {
    failed.push('C5 那一面的窗口 label 不是 pet（' + (r.label ?? '?') + '）⇒ ⇒ 认错窗了');
  }
  // C6 —— **第二枚居中物**：96px 的 2D 回退脸不许在场
  //
  // ⚠️ **为什么单立这一格** —— 小窗正中可能压着**两样**东西：
  //   ❶ 80×80 的**蚀标**（`#boot-splash`）；
  //   ❷ 96px 的**2D 静态脸**（`AvatarFace` ⇒ `/shadow-avatar.png`，
  //      数字人没 ready 时回退上去的，规格 §6「不是一块空白」）。
  //   ⇒ ⇒ 两样都在**正中** ⇒ ⇒ 只钉住 ❶ 不够 ⇒ ⇒ 这一格说：
  //   「此刻正中那一张**是数字人**，不是回退脸，也不是蚀标」。
  if (r.fallback !== 'N') {
    failed.push('C6 桌宠窗正中压着那张 96px 的 2D 回退脸（数字人没 ready）⇒ ⇒ 正中那一枚仍不是人偶');
  }

  // C7 —— **主窗口开着时，桌宠窗仍可见**（新策略的核心那一格）
  //
  // ⚠️ **这一格在「叫主窗口」之后立刻读** —— 读的是「用户点应用窗
  //    那一刻」的状态 ⇒ ⇒ 老策略（两态互斥）会把桌宠收掉 ⇒ ⇒ 这里必红
  //    ⇒ ⇒ 「旧件红／新件绿」不是一句空话。
  if (visibleWithMain !== true) {
    failed.push('C7 主窗口开着时桌宠窗不在了（' + (r.stateWithMain ? 'visible=' + r.stateWithMain.visible + ' mainVisible=' + r.stateWithMain.mainVisible : '读数没拿到') + '）⇒ ⇒ 形象随主窗口消失了 ⇒ ⇒ 「形象恒在」破了');
  }

  // C8 —— **桌宠窗置顶**（形象恒在桌面最上层 ⇒ 压在应用窗之上）
  if (!hasState || st.alwaysOnTop !== true) {
    failed.push('C8 桌宠窗不是置顶（alwaysOnTop=' + (hasState ? String(st.alwaysOnTop) : '?') + '）⇒ ⇒ 主窗口开着时它会被压在下面');
  }

  // C9 —— **桌宠窗不许占着键盘焦点**（「不再侵入应用」）
  if (!hasState || st.focused !== false) {
    failed.push('C9 桌宠窗占着键盘焦点（focused=' + (hasState ? String(st.focused) : '?') + '）⇒ ⇒ 它抢走了用户正在用的那个窗口的焦点');
  }

  // C10 —— **点应用窗后焦点仍在应用**（主窗口占着焦点）
  if (!hasState || st.mainFocused !== true) {
    failed.push('C10 主窗口没占着键盘焦点（mainFocused=' + (hasState ? String(st.mainFocused) : '?') + '）⇒ ⇒ 点应用窗后焦点不在应用上');
  }

  lines.push('CELL1_BOOT_SPLASH=' + (r.bootSplash === 'GONE' ? 'PASS' : 'FAIL'));
  lines.push('CELL2_PET_WITH_MAIN=' + (visibleWithMain ? 'PASS' : 'FAIL'));
  lines.push('CELL3_PET_ALWAYS_ON_TOP=' + (hasState && st.alwaysOnTop === true ? 'PASS' : 'FAIL'));
  lines.push('CELL4_NO_FOCUS_STEAL=' + (hasState && st.focused === false ? 'PASS' : 'FAIL'));
  lines.push('VERDICT=' + (failed.length === 0 ? 'PASS' : 'FAIL'));
  return { ok: failed.length === 0, lines, failed };
}

function parseArgs(argv) {
  const opts = {
    app: process.env.SHADOW_DESKTOP_EXE || DEFAULT_APP_PATH,
    port: 9333,
    timeoutSec: 120,
    keep: false,
    json: false,
    selfTest: false,
    noReload: false,
  };
  for (const arg of argv) {
    if (arg === '--self-test') opts.selfTest = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--keep') opts.keep = true;
    else if (arg === '--no-reload') opts.noReload = true;
    else if (arg.startsWith('--app=')) opts.app = arg.slice('--app='.length);
    else if (arg.startsWith('--port=')) opts.port = Number(arg.slice('--port='.length));
    else if (arg.startsWith('--timeout=')) opts.timeoutSec = Number(arg.slice('--timeout='.length));
    else {
      console.error('未知参数：' + arg);
      process.exit(2);
    }
  }
  return opts;
}

/** 端口上有没有那个包在跑。 */
async function isPortLive(port) {
  const targets = await listTargets(port);
  return targets.length > 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) return selfTest();

  let child = null;
  let launched = false;

  if (!(await isPortLive(opts.port))) {
    if (!existsSync(opts.app)) {
      console.error('❌ 判不了：找不到那个包（' + opts.app + '）⇒ ⇒ 这一格**没验成**（≠ 没问题）');
      console.error('   · 用 --app=<exe> 指到要验的那个可执行文件');
      process.exit(2);
    }
    child = spawn(opts.app, [], {
      env: {
        ...process.env,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + opts.port,
      },
      stdio: 'ignore',
    });
    launched = true;
    const deadline = Date.now() + opts.timeoutSec * 1000;
    while (Date.now() < deadline) {
      if (await isPortLive(opts.port)) break;
      await sleep(1000);
    }
    if (!(await isPortLive(opts.port))) {
      if (child) child.kill();
      console.error('❌ 判不了：那个包起了，但 CDP 端口 ' + opts.port + ' 没起来 ⇒ ⇒ 这一格**没验成**');
      process.exit(2);
    }
  }

  const cleanup = async () => {
    if (launched && child && !opts.keep) {
      try { child.kill(); } catch (e) { /* ignore */ }
    }
  };

  try {
    let pet = await findTargetByLabel(opts.port, 'pet');
    if (!pet) {
      const deadline = Date.now() + opts.timeoutSec * 1000;
      while (Date.now() < deadline && !pet) {
        await sleep(1000);
        pet = await findTargetByLabel(opts.port, 'pet');
      }
    }
    if (!pet) {
      console.error('❌ 判不了：CDP 里找不到 label=pet 的那个窗 ⇒ ⇒ 这一格**没验成**（≠ 没问题）');
      process.exit(2);
    }

    // ❶ **先把那一面重新加载一遍** ⇒ ⇒ 量的是「这一份前端**刚加载**的样子」
    //    ⇒ ⇒ 不被上一次加载残留骗到（那一格要是留着别人喂进去的前端，
    //    旧包也会读成 GONE ⇒ ⇒ 旧件红／新件绿就成了一句空话）。
    //    ⚠️ reload 之后渲染进程会换 ⇒ ⇒ 必须**重新找**那个 target。
    if (!opts.noReload) {
      await cdpSend(pet, 'Page.enable');
      await cdpSend(pet, 'Page.reload', {});
      let fresh = null;
      const reloadDeadline = Date.now() + 30000;
      while (Date.now() < reloadDeadline) {
        await sleep(1000);
        fresh = await findTargetByLabel(opts.port, 'pet');
        if (fresh) break;
      }
      if (!fresh) {
        console.error('❌ 判不了：重新加载之后找不到 label=pet 的那个窗 ⇒ ⇒ 这一格**没验成**');
        process.exit(2);
      }
      pet = fresh;
      // 等那一面挂上（PetSurface 挂载 ⇒ 那一行 retireBootSplash 也就跑了）
      for (let i = 0; i < 20; i += 1) {
        await sleep(1000);
        const s = await probePetWindow(pet);
        if (s && s.surface === 'Y') break;
      }
    }

    // ❷ 先读一次（窗还藏着时的状态也算）
    const before = await probePetWindow(pet);
    // ❸ **先把主窗口叫到前面来**（＝「点应用窗」那一动作）
    //
    // ⚠️ **为什么先叫主窗口** —— 新策略那一格要问的是
    //    「**主窗口开着的时候**桌宠还在不在」⇒ ⇒ 得先把主窗口叫出来
    //    ⇒ ⇒ 然后**立刻**读一次状态（这时桌宠该**仍在**）。
    //    ⚠️ 老策略（两态互斥）在这一格会把桌宠收掉 ⇒ ⇒ 旧件必红。
    const main = await findTargetByLabel(opts.port, 'main');
    const invoker = main || pet;
    await cdpEval(invoker, "window.__TAURI_INTERNALS__.invoke('show_window').then(()=>'OK').catch(()=>'ERR')");
    await sleep(1500);
    const withMain = await probePetWindow(pet);
    const stateWithMain = withMain ? withMain.state : null;
    // ❹ 走**真的 Rust 命令**让桌宠露面（与托盘那一项同一条路）
    await cdpEval(invoker, "window.__TAURI_INTERNALS__.invoke('pet_window_open').then(()=>'OK').catch(()=>'ERR')");
    // ❹ 等帧到（人偶画上去）
    let after = before;
    for (let i = 0; i < 40; i += 1) {
      await sleep(1000);
      after = await probePetWindow(pet);
      if (after && typeof after.px === 'number' && after.px > 0) break;
    }
    const verdict = judge({ ...(after || before), stateWithMain });
    if (opts.json) {
      console.log(JSON.stringify({ readings: after || before, verdict: verdict.lines, ok: verdict.ok }, null, 2));
    } else {
      for (const line of verdict.lines) console.log(line);
      for (const f of verdict.failed) console.error('   · ' + f);
    }
    await cleanup();
    process.exit(verdict.ok ? 0 : 1);
  } catch (error) {
    await cleanup();
    console.error('❌ 判不了：' + error.message + ' ⇒ ⇒ 这一格**没验成**（≠ 没问题）');
    process.exit(2);
  }
}

/** 自检：判据本身 ⇒ ⇒ 一份合规读数 ＋ 每条判据各一道坏法（掏空 ⇒ 必红）。 */
function selfTest() {
  const good = {
    label: 'pet',
    bootSplash: 'GONE',
    surface: 'Y',
    fallback: 'N',
    canvas: 'pet-canvas',
    px: 23488,
    ready: true,
    model: 'anna.vrm',
    // ⚠️ **新策略那几格** —— 读数来自 Rust 那条真命令（宿主才知道）。
    state: { visible: true, alwaysOnTop: true, focused: false, mainVisible: true, mainFocused: true },
    stateWithMain: { visible: true, alwaysOnTop: true, focused: false, mainVisible: true, mainFocused: true },
  };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (base, fn) => { const c = clone(base); fn(c); return c; };

  const broken = [
    ['C1', '旧包那一枚还在（boot-splash=PRESENT）', mutate(good, (c) => { c.bootSplash = 'PRESENT'; })],
    ['C2', '那一面没挂 PetSurface', mutate(good, (c) => { c.surface = 'N'; })],
    ['C3', '画布上没有像素', mutate(good, (c) => { c.px = 0; })],
    ['C4', '数字人没 ready', mutate(good, (c) => { c.ready = false; })],
    ['C5', '认错窗了', mutate(good, (c) => { c.label = 'main'; })],
    ['C6', '正中压着 96px 回退脸', mutate(good, (c) => { c.fallback = 'Y'; })],
    ['C7', '主窗口开着时桌宠不见了', mutate(good, (c) => { c.stateWithMain.visible = false; })],
    ['C8', '桌宠窗不置顶', mutate(good, (c) => { c.state.alwaysOnTop = false; })],
    ['C9', '桌宠窗抢走了键盘焦点', mutate(good, (c) => { c.state.focused = true; })],
    ['C10', '点应用窗后焦点不在应用上', mutate(good, (c) => { c.state.mainFocused = false; })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  const ok = judge(good);
  check('合规读数 ⇒ 绿', ok.ok === true);
  check('合规读数 ⇒ CELL1=PASS', ok.lines.includes('CELL1_BOOT_SPLASH=PASS'));
  check('合规读数 ⇒ 输出机器可读行', ok.lines.includes('PET_WINDOW_BOOT_SPLASH=GONE'));
  check('合规读数 ⇒ 输出新策略那几行', ok.lines.includes('PET_WINDOW_VISIBLE_WITH_MAIN=Y')
    && ok.lines.includes('PET_WINDOW_ALWAYS_ON_TOP=true')
    && ok.lines.includes('PET_WINDOW_FOCUSED=false')
    && ok.lines.includes('MAIN_WINDOW_FOCUSED=true'));
  check('合规读数 ⇒ 新策略那几格 PASS', ok.lines.includes('CELL2_PET_WITH_MAIN=PASS')
    && ok.lines.includes('CELL3_PET_ALWAYS_ON_TOP=PASS')
    && ok.lines.includes('CELL4_NO_FOCUS_STEAL=PASS'));

  for (const [rule, name, bad] of broken) {
    const v = judge(bad);
    const hit = v.failed.some((f) => f.startsWith(rule + ' '));
    check('坏法「' + name + '」⇒ [' + rule + '] 必红', hit && v.ok === false);
  }
  check('读数没拿到 ⇒ 判不了（不是绿）', judge(null).ok === false);

  console.log('自检：' + (total - failed) + '/' + total + ' 条通过');
  if (failed > 0) {
    console.error('❌ 判据自检没过 ⇒ ⇒ 这道闸自己坏了');
    process.exit(1);
  }
  process.exit(0);
}

main();
