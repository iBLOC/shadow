#!/usr/bin/env node
/**
 * 真桌面级探针 —— **桌面端原生窗口**里「本机跑不动」那一格（2026-12-08）。
 *
 * ## 这一刀钉的是什么
 *
 * neuron's 目录面早就据实说「那一族引擎没编进这一版产物」（`supported: false`
 * ＋ 人话理由）⇒ ⇒ 客户端据实说的那一格（候选面不进 ＋ **卡片上明写「本机不
 * 支持」＋ 大脑的原话**）⇒ ⇒ **必须能在用户眼前那个窗口里看到**。
 *
 * ## 怎么读原生窗口（不用截图猜）
 *
 * Tauri 的 WebView2 支持 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=
 * --remote-debugging-port=<port>` ⇒ ⇒ 那个端口上是 **CDP** ⇒ ⇒ 用
 * Playwright 的 `connectOverCDP` 附上去 ⇒ ⇒ **真读真点**（UA 那一行会自证是
 * WebView2（`Edg/…`）而不是普通浏览器）。
 *
 * ⚠️ **首启那道门要自己过** —— 首次启动落在 `/setup`（选供应商的向导）⇒ ⇒
 * 探针把 `shadow_setup_complete` 置上并把路由推到要读的那一页 ⇒ ⇒ 那是
 * **产品自己**的路由（不是绕过业务逻辑）。
 *
 * ⚠️ **两张卡都读** —— 「模型页」那张卡（`SupportedModelCard`）与「模型下载页」
 * 那张目录卡（`NeuronCatalogCard`）是**同一枚模型的两个入口** ⇒ ⇒ 两边必须
 * 说同一句 ⇒ ⇒ 只读一张＝漏一半。
 *
 * ## 用法
 *
 *   # ① 起一个带调试端口的原生窗口（env 要在**起它的那一层**）
 *   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9227 \
 *     src-tauri/target/debug/shadow-desktop.exe
 *   # ② 探针附上去读
 *   node scripts/probe-desktop-window-models.mjs --cdp http://localhost:9227
 *
 *   （不给 --cdp 时探针自己起一个 exe 并附上去。）
 *
 * ## 退出码
 *
 *   0 绿 ／ 1 红 ／ **2 判不了**（附不上／那一格没出现 ⇒ ⇒ 那是「尺子空转」，
 *   不许当成「没问题」）。
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEFAULT_EXE = join(ROOT, 'src-tauri', 'target', 'debug', 'shadow-desktop.exe');

const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const PORT = Number(argOf('--port', '9227'));
const EXE = resolve(argOf('--exe', DEFAULT_EXE));
const CDP = argOf('--cdp', '');
const TIMEOUT_MS = Number(argOf('--timeout-ms', '180000'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 退出码：**2 ＝ 判不了**（不许拿「没读到」当「通过」）。 */
const bail = (why) => {
  console.error('判不了：' + why);
  process.exit(2);
};

/** 要读的两张卡（**同一枚模型的两个入口**）。 */
const PAGES = [
  {
    path: '/models',
    label: '模型页（模型那张卡）',
    id: 'llm/tencent/WeVisOne-VL-2B',
    control: 'llm/qwen3-0.6b',
    // ⚠️ **「已安装」与「本机不支持」两件同时为真** —— 权重在盘上、引擎没编
    //   ⇒ ⇒ 两枚徽章必须**并存**（不许用一件顶掉另一件）。
    must: ['已安装'],
  },
  {
    path: '/models/download',
    label: '模型下载页（目录那张卡）',
    id: 'tencent/WeVisOne-VL-2B',
    control: 'qwen3-0.6b',
    must: ['已下载'],
  },
];

const BADGE = '本机不支持';

/**
 * 读某个模型 id 那张卡的全部文字（逐字）。
 *
 * ⚠️ **要取整张卡** —— 徽章与理由在**卡片的兄弟容器**里（不在 id 那行的子树
 * 里）⇒ ⇒ 只往上爬父节点**够不着** ⇒ ⇒ 要爬到**卡片根**（`bg-card`／
 * `astryx-card`／目录卡的 `data-testid`）才算拿到那张卡。
 *
 * ⚠️ **锚点要精确** —— 「包含这个 id 的元素」在 DOM 里是一整条祖先链（外层
 * 那个网格也包含它）⇒ ⇒ 取最深那个（标题那格）⇒ ⇒ 再往上爬到卡片根。
 * 真窗口里逮到过这个坑：爬过头 ⇒ ⇒ 拿到整张网格 ⇒ ⇒ 「有没有徽章」这一格
 * 判不出来。
 */
const CARD = (id) =>
  [
    '(() => {',
    '  const KEY = ' + JSON.stringify(id) + ';',
    '  // ① 最精确：某个元素的直接文本逐字等于 KEY（标题那一格）',
    '  let title = null;',
    '  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);',
    '  let n;',
    '  while ((n = walker.nextNode())) {',
    "    if ((n.nodeValue || '').trim() === KEY) { title = n.parentElement; break; }",
    '  }',
    '  // ② 退一步：目录卡自带 data-testid（neuron-catalog-<entry.id>）',
    '  if (!title) {',
    "    const tagged = [...document.querySelectorAll('[data-testid^=\"neuron-catalog-\"]')]",
    "      .find(e => (e.textContent || '').includes(KEY));",
    "    return tagged ? (tagged.innerText || '').slice(0, 2000) : null;",
    '  }',
    '  // ③ 往上走到卡片根（bg-card／astryx-card／目录卡的 testid）',
    '  let el = title;',
    '  for (let i = 0; i < 12 && el.parentElement; i++) {',
    '    const up = el.parentElement;',
    "    const cls = String(up.className || '');",
    "    const tid = String(up.getAttribute('data-testid') || '');",
    "    if (cls.includes('bg-card') || cls.includes('astryx-card') || tid.startsWith('neuron-catalog-')) {",
    "      return (up.innerText || '').slice(0, 2000);",
    '    }',
    '    el = up;',
    '  }',
    "  return (el.innerText || '').slice(0, 2000);",
    '})()',
  ].join('\n');

/** 过首启那道门 ＋ 把路由推到目标页。 */
const ENTER = (path) =>
  [
    '(() => {',
    "  try { localStorage.setItem('shadow_setup_complete', 'true'); } catch (e) {}",
    "  history.pushState({}, '', " + JSON.stringify(path) + ");",
    "  window.dispatchEvent(new PopStateEvent('popstate'));",
    '  return location.pathname;',
    '})()',
  ].join('\n');

async function main() {
  let child = null;
  let profile = null;
  const cleanup = () => {
    try { child?.kill(); } catch { /* 已经退了 */ }
    try { if (profile) rmSync(profile, { recursive: true, force: true }); } catch { /* 临时目录留着也无妨 */ }
  };
  process.on('exit', cleanup);

  let cdpUrl = CDP;
  if (!cdpUrl) {
    if (!existsSync(EXE)) {
      bail('桌面 exe 不存在：' + EXE + '（先 `cargo build`）');
    }
    profile = mkdtempSync(join(tmpdir(), 'shadow-desktop-probe-'));
    child = spawn(EXE, [], {
      env: {
        ...process.env,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + PORT,
        WEBVIEW2_USER_DATA_FOLDER: profile,
      },
      stdio: 'ignore',
    });
    cdpUrl = 'http://localhost:' + PORT;
  }

  // ⚠️ **附上去** —— 附不上 ⇒ ⇒ 那一格**判不了**，不是「通过」。
  let browser = null;
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      browser = await chromium.connectOverCDP(cdpUrl, { timeout: 15000 });
      break;
    } catch {
      await sleep(2000);
    }
  }
  if (!browser) {
    cleanup();
    bail('CDP 端口 ' + cdpUrl + ' 附不上（exe 起不来？端口没开？）');
  }
  const ctx = browser.contexts()[0];
  const page =
    (ctx?.pages() ?? []).find((p) => (p.url() || '').includes('localhost')) ??
    ctx?.pages()[0];
  if (!page) {
    cleanup();
    bail('CDP 附上了但没有页面');
  }

  // ⚠️ **探针自证：附的是真窗口不是普通浏览器**（UA 那一行）。
  console.log('窗口 UA：' + (await page.evaluate(() => navigator.userAgent)));
  console.log('是 Tauri 壳：' + (await page.evaluate(() => Boolean(window.__TAURI_INTERNALS__))));
  console.log('起始路径：' + page.url());

  // ⚠️ **重载一次** —— 页面里那个模块实例可能是**改动前**的（dev server 改了
  // 源码，已经打开的页面不会自己换模块）⇒ ⇒ 不重载 ⇒ ⇒ 量到的是旧行为。
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.evaluate(() => { try { localStorage.setItem('shadow_setup_complete', 'true'); } catch (e) {} });

  // ⚠️ **直读这台大脑的目录面原样 JSON** —— 那一列是**编译期事实**，客户端
  //    只是搬运 ⇒ ⇒ 读原始数据最硬（不走界面、不走缓存）。
  const raw = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    let token = null;
    try {
      token = await invoke('get_admin_token');
    } catch (e) {
      try { token = await invoke('get_shadow_key'); } catch (e2) { token = null; }
    }
    try {
      const r = await fetch('http://127.0.0.1:60080/v1/models', {
        headers: token ? { 'X-Admin-Token': token } : {},
      });
      const j = await r.json();
      const rows = j.data || [];
      const wevis = rows.find((e) => e.id === 'llm/tencent/WeVisOne-VL-2B') || null;
      const candle = rows.find((e) => e.id === 'llm/qwen3-0.6b') || null;
      return {
        status: r.status,
        total: rows.length,
        supported: rows.filter((e) => e.supported === true).length,
        unsupported: rows.filter((e) => e.supported === false).length,
        wevis: wevis && {
          id: wevis.id, engine_impl: wevis.engine_impl,
          supported: wevis.supported, reason: wevis.unsupported_reason,
        },
        candle: candle && { id: candle.id, engine_impl: candle.engine_impl, supported: candle.supported },
      };
    } catch (e) {
      return { error: String(e) };
    }
  });
  console.log('目录面原样读数：' + JSON.stringify(raw));

  const out = [];
  for (const pg of PAGES) {
    await page.evaluate(ENTER(pg.path));
    await page.waitForTimeout(3000);
    // ⚠️ **滚到底** —— 那张目录卡在页面很下面（上面是 GGUF 那张卡）⇒ ⇒ 不滚
    // ⇒ ⇒ 它还没进 DOM ⇒ ⇒ 「没找到」＝ 没量，不是「没有」。
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    // ⚠️ **等那一格真的出现** —— 目录面读不到 ⇒ ⇒ 那一格**判不了**。
    let seen = false;
    while (Date.now() < deadline) {
      const body = (await page.evaluate(() => document.body.innerText)) || '';
      if (body.includes('WeVisOne-VL-2B')) { seen = true; break; }
      await sleep(2000);
    }
    if (!seen) {
      out.push({ ...pg, status: '判不了', why: '那一枚没有出现在这一页（目录面读不到？大脑没起来？）' });
      continue;
    }
    const wevis = await page.evaluate(CARD(pg.id));
    const control = await page.evaluate(CARD(pg.control));
    // ⚠️ **取不到那张卡 ⇒ ⇒ 判不了**（不许当成「界面没标」＝红）——
    //   「没找到」与「找到了但没标」是两件事。
    if (wevis === null) {
      out.push({ ...pg, status: '判不了', why: '这一页上找不到那一枚的卡片' });
      continue;
    }
    out.push({
      ...pg,
      status: '读到',
      wevis: wevis ?? '',
      control: control ?? '',
      badge: (wevis ?? '').includes(BADGE),
      reason: (wevis ?? '').includes('mistralrs'),
      controlClean: !((control ?? '').includes(BADGE)),
      mustOk: (pg.must ?? []).every((m) => (wevis ?? '').includes(m)),
    });
  }

  // ⚠️ **候选下拉那一格** —— 「本机跑不动」那一枚**不许**出现在候选里
  //    （它 9337 MB 在盘上 ⇒ ⇒ 若它还在下拉里 ⇒ ⇒ 过滤是**空洞**的
  //    ⇒ ⇒ 用户照样会选中它、照样起不来 ⇒ ⇒ 这一格必须量）。
  await page.evaluate(ENTER('/models'));
  await page.waitForTimeout(3000);
  const selects = await page.evaluate(() =>
    [...document.querySelectorAll('select')].map((s) => {
      const lab = s.closest('label');
      const span = lab ? lab.querySelector('span') : null;
      return {
        label: ((span && span.textContent) || '').trim(),
        options: Array.from(s.options).map((o) => o.value),
      };
    }),
  );
  const llmSelect =
    selects.find((s) => s.label.includes('文本模型')) ||
    selects.find((s) => s.options.some((o) => o.toLowerCase().includes('qwen3-0.6b'))) ||
    null;
  const dropdown = llmSelect
    ? {
        label: llmSelect.label,
        options: llmSelect.options,
        wevisListed: llmSelect.options.some((o) => o.includes('WeVisOne')),
        controlListed: llmSelect.options.some((o) => o.toLowerCase().includes('qwen3-0.6b')),
      }
    : null;

  cleanup();
  try { await browser.close(); } catch { /* 关不掉也无妨 */ }

  let red = 0;
  let unknown = 0;
  for (const r of out) {
    console.log('=== ' + r.label + '（' + r.path + '）===');
    if (r.status !== '读到') {
      console.log('  判不了：' + r.why);
      unknown += 1;
      continue;
    }
    console.log('  那一枚的卡片（逐字）：' + JSON.stringify(r.wevis));
    console.log('  对照组（candle 那一族）：' + JSON.stringify(r.control));
    console.log('  有「本机不支持」徽章：' + r.badge + '｜带大脑的原话（mistralrs）：' + r.reason + '｜对照组干净：' + r.controlClean + '｜两枚徽章并存：' + r.mustOk);
    if (!r.badge || !r.reason || !r.controlClean || !r.mustOk) red += 1;
  }
  console.log('=== 候选下拉（llm 档）===');
  if (!dropdown) {
    console.log('  判不了：这一页上找不到 llm 档那个下拉');
    unknown += 1;
  } else {
    console.log('  下拉那一档：' + dropdown.label + '｜候选（逐字）：' + JSON.stringify(dropdown.options));
    console.log('  那一枚不在候选里：' + !dropdown.wevisListed + '｜对照组在候选里：' + dropdown.controlListed);
    if (dropdown.wevisListed || !dropdown.controlListed) red += 1;
  }
  if (red > 0) {
    console.error('❌ 有 ' + red + ' 处红 ⇒ ⇒ 界面在装没事');
    process.exit(1);
  }
  if (unknown > 0) {
    console.error('⚠️ 有 ' + unknown + ' 处判不了 ⇒ ⇒ 这一格没量（不许当成通过）');
    process.exit(2);
  }
  console.log('✅ 真桌面级读数：两张卡都明写「本机不支持」＋ 大脑的原话；对照组照旧');
  process.exit(0);
}

main().catch((e) => {
  console.error('判不了：' + (e instanceof Error ? e.message : String(e)));
  process.exit(2);
});
