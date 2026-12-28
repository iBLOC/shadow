#!/usr/bin/env node
/**
 * 菜单浮层宽度 —— **真渲染量测**那一层（2026-12-19 菜单宽度那一刀）。
 * ============================================================================
 *
 * ## 为什么必须是真渲染
 * ⚠️ 宽度这件事**只有真浏览器能量** —— jsdom 没有布局 ⇒ ⇒ 量出来的是 0。
 * ⚠️ 而「面板＝触发器宽」这一族口径**写在组件库里**（Radix 把触发器像素宽
 *   写成行内 min-width；astyx 把 menuWidth 落成 min-width）
 *   ⇒ ⇒ 不真渲染就看不见它 ⇒ ⇒ 静态断言只能证明「规则写对了」，
 *   **证明不了「渲染出来确实没超宽」**。
 *
 * ## 它量什么
 * 对**产品真实页面**（不是台架、不是复制品）里每一个能打开的菜单面：
 *   · 浮层实际渲染宽度（getBoundingClientRect().width）；
 *   · 侧栏基准宽度（Layout.tsx 那个 aside）；
 *   · 判据：浮层宽度 <= 侧栏宽度。
 *
 * ## 退出码
 *   0 绿（所有菜单面都不宽于侧栏）｜ 1 红（有面超宽）｜ 2 判不了（起不来）
 *
 * 用法：
 *   node scripts/lib/desktop-menu-width-render.mjs --out=<目录>
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');
export const DESKTOP_DIR = path.join(REPO_ROOT, 'shadow-desktop');

/** 找一个空闲端口（绑 0 ⇒ 操作系统给一个）。 */
export function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

/** 等一个 HTTP 端点答上来。 */
export async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await new Promise((resolve) => {
      const req = fetch(url, { method: "GET" }).then(() => resolve(true)).catch(() => resolve(false));
      const t = setTimeout(() => resolve(false), 4000);
      req.then((v) => { clearTimeout(t); resolve(v); });
    });
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

/** 找一个能用的 playwright（工作树优先 ⇒ 回落主检出）。 */
export function loadPlaywright() {
  const candidates = [
    [DESKTOP_DIR, "playwright"],
    [DESKTOP_DIR, "@playwright/test"],
    ["C:/Projects/iBLOC/shadow/shadow-desktop", "playwright"],
    ["C:/Projects/iBLOC/shadow/shadow-desktop", "@playwright/test"],
  ];
  for (const [base, name] of candidates) {
    try {
      const req = createRequire(path.join(base, "package.json"));
      const mod = req(name);
      if (mod && mod.chromium) return { chromium: mod.chromium, from: base + "/" + name };
    } catch {
      /* 下一个 */
    }
  }
  return null;
}

/** 浏览器可执行文件：playwright 自带 ⇒ 系统 Chrome/Edge ⇒ 扫描缓存。 */
export function resolveExecutable(chromium) {
  try {
    if (chromium) {
      const p = chromium.executablePath();
      if (p && fs.existsSync(p)) return p;
    }
  } catch {
    /* 落到扫描 */
  }
  const system = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const p of system) if (fs.existsSync(p)) return p;
  const root = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (!fs.existsSync(root)) return null;
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith("chromium-")).sort();
  for (const d of dirs.reverse()) {
    for (const rel of [["chrome-win", "chrome.exe"], ["chrome-win64", "chrome.exe"], ["chrome-linux", "chrome"]]) {
      const p = path.join(root, d, rel[0], rel[1]);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

/**
 * 起「替身大脑 + vite dev」那一套（真产品页面要这两样才画得出来）。
 * ⚠️ 替身大脑**一切 2xx ＋ 形状正确** —— dev 形态的 fetch 拦截器会把任何
 *   非 2xx 弹成全局错误对话框（遮罩挡住一切点击）⇒ ⇒ 量不到菜单。
 */
export async function startStack({ brainPort, vitePort, onLog } = {}) {
  const log = onLog || (() => {});
  const bp = brainPort || (await findFreePort());
  const vp = vitePort || (await findFreePort());
  const kids = [];
  const kill = () => {
    for (const k of kids) {
      try { k.kill("SIGTERM"); } catch { /* 已死 */ }
    }
  };
  try {
    const brain = spawn(process.execPath, ["scripts/stub-brain-menu-census.mjs", "--port=" + bp], {
      cwd: DESKTOP_DIR,
      stdio: ["ignore", "pipe", "pipe"],
    });
    kids.push(brain);
    brain.stdout.on("data", (d) => log("[brain] " + String(d).trim()));
    brain.stderr.on("data", (d) => log("[brain!] " + String(d).trim()));

    const viteBin = path.join(DESKTOP_DIR, "node_modules", "vite", "bin", "vite.js");
    if (!fs.existsSync(viteBin)) {
      kill();
      throw new Error("shadow-desktop/node_modules 读不到（vite 装了吗？）");
    }
    const vite = spawn(process.execPath, [viteBin, "--config", "vite.config.ts", "--port", String(vp), "--strictPort", "--host", "127.0.0.1"], {
      cwd: DESKTOP_DIR,
      stdio: ["ignore", "pipe", "pipe"],
    });
    kids.push(vite);
    vite.stdout.on("data", (d) => log("[vite] " + String(d).trim()));
    vite.stderr.on("data", (d) => log("[vite!] " + String(d).trim()));

    const brainUrl = "http://127.0.0.1:" + bp;
    const url = "http://127.0.0.1:" + vp;
    const brainOk = await waitForHttp(brainUrl + "/.well-known/agent.json", 30000);
    const viteOk = await waitForHttp(url + "/", 90000);
    if (!brainOk || !viteOk) {
      kill();
      throw new Error("起不来：替身大脑=" + (brainOk ? "ok" : "不响") + " ／ vite=" + (viteOk ? "ok" : "不响"));
    }
    return { brainUrl, url, stop: kill };
  } catch (e) {
    kill();
    throw e;
  }
}

/**
 * 页面里跑的探针：读回**每一个可见菜单面**的渲染宽度 + 侧栏基准 + 归因。
 * ⚠️ 「可见」的判据＝**盒模型有面积**（width>0 且 height>0）。
 */
const PROBE = () => {
  const cs = (el) => (el ? getComputedStyle(el) : null);
  // ⚠️ **侧栏基准的取法**：主导航侧栏是 Layout.tsx 那个 aside；
  //   但 dev 形态下 @openuidev/devtools 会往页面里塞一个
  //   `aside[role=dialog]`（OpenUI Inspect）⇒ ⇒ 裸 `querySelector("aside")`
  //   会取到它 ⇒ ⇒ 基准就错了 ⇒ ⇒ 只认**没有 role 的**那个 aside。
  const asides = [...document.querySelectorAll("aside")];
  const aside = asides.find((a) => !a.getAttribute("role")) || null;
  const sidebar = aside
    ? { width: Math.round(aside.getBoundingClientRect().width), cls: String(aside.className).slice(0, 120) }
    : null;

  // ⚠️ **归因**：哪些 CSS 规则命中了它、并且声明了宽度相关属性。
  const rulesFor = (el, props) => {
    const out = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules || [])) {
        if (!rule.selectorText || !rule.style) continue;
        const hits = props.filter((p) => rule.style[p]).map((p) => p + ":" + rule.style[p]);
        if (!hits.length) continue;
        try { if (!el.matches(rule.selectorText)) continue; } catch { continue; }
        out.push(rule.selectorText + " => " + hits.join("; "));
      }
    }
    return out;
  };

  // ⚠️ **2026-12-20 组件库统一那一刀：把「浮层档阴影」解析出来**
  //   ⇒ ⇒ 真渲染里能**逐字**比较「菜单面画的那道影」与「令牌算出来的那道影」
  //   ⇒ ⇒ 这一格是**阴影残留**的机器判据（双影／换档／裸 rgba 一律逮到）。
  const expectedOverlayShadow = (() => {
    try {
      const probe = document.createElement('div');
      probe.style.boxShadow = 'var(--shadow-overlay)';
      probe.style.position = 'absolute';
      probe.style.visibility = 'hidden';
      document.body.appendChild(probe);
      const v = getComputedStyle(probe).boxShadow;
      probe.remove();
      return v;
    } catch {
      return '';
    }
  })();

  const surfaces = [...document.querySelectorAll("[role=menu], [role=listbox]")].map((el) => {
    const r = el.getBoundingClientRect();
    const s = cs(el);
    const parent = el.parentElement;
    const ps = parent ? cs(parent) : null;
    const pr = parent ? parent.getBoundingClientRect() : null;
    return {
      role: el.getAttribute("role"),
      cls: el.getAttribute("class") || "",
      hasMenuSurface: el.classList.contains("menu-surface"),
      parentHasPopoverAttr: parent ? parent.hasAttribute("popover") : false,
      parentIsPopover: parent ? parent.matches("[popover]") : false,
      widthRules: rulesFor(el, ["min-width", "max-width", "width"]),
      visible: r.width > 0 && r.height > 0,
      rect: { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) },
      minWidth: s.minWidth,
      maxWidth: s.maxWidth,
      width: s.width,
      padding: s.padding,
      // ⚠️ **阴影这一族（2026-12-20）** —— 真渲染读回 computed 值。
      boxShadow: s.boxShadow,
      wrapperBoxShadow: ps ? ps.boxShadow : null,
      expectedOverlayShadow,
      shadowMatchesToken: s.boxShadow === expectedOverlayShadow,
      wrapperShadowIsNone: ps ? ps.boxShadow === 'none' : null,
      // ⚠️ **滚动条这一族** —— 槽位宽（offsetWidth − clientWidth）＋ 标准属性读回。
      scrollbarGutter: el.offsetWidth - el.clientWidth,
      scrollbarWidthProp: s.scrollbarWidth,
      scrollbarColorProp: s.scrollbarColor,
      // ⚠️ **令牌读回** —— 上限由侧栏令牌派生这一格。
      capToken: s.getPropertyValue('--menu-surface-max-width').trim(),
      sidebarToken: s.getPropertyValue('--sidebar-width').trim(),
      scrollbarWidthToken: s.getPropertyValue('--scrollbar-width').trim(),
      inTopLayer: !!el.closest("[popover]"),
      parentCls: parent ? (parent.getAttribute("class") || "").slice(0, 160) : "",
      parentRect: pr ? { w: Math.round(pr.width), h: Math.round(pr.height) } : null,
      parentMinWidth: ps ? ps.minWidth : null,
      parentMaxWidth: ps ? ps.maxWidth : null,
    };
  });

  // ⚠️ **2026-12-20：滚动条真身那一格** —— 菜单面在真渲染里常常**不溢出**
  //   ⇒ ⇒ 量不到槽位 ⇒ ⇒ 另找页面上**真的在滚**的容器量它 ⇒ ⇒
  //   「滚动条走全局那一套」这一格才有**正读数**（不是 0 ＝ 没量到）。
  const scrollers = [...document.querySelectorAll('*')]
    .filter((el) => {
      const s = getComputedStyle(el);
      const canScroll = /auto|scroll/.test(s.overflowY);
      return canScroll && el.scrollHeight > el.clientHeight + 2;
    })
    .slice(0, 5)
    .map((el) => {
      const s = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        cls: String(el.className || '').slice(0, 80),
        gutterY: el.offsetWidth - el.clientWidth,
        scrollbarWidth: s.scrollbarWidth,
        scrollbarColor: s.scrollbarColor,
        token: s.getPropertyValue('--scrollbar-width').trim(),
      };
    });

  return { sidebar, surfaces, scrollers };
};

/**
 * 每一格＝「哪个页面 + 怎么打开 + 量哪个面」。
 * ⚠️ 打开方式必须走**产品的真交互**（点真按钮 / 真触发器）——
 *   手动塞 DOM 出来的那不是产品的菜单。
 */
function buildCases(page) {
  return [
    // ⚠️ **2026-12-28 口径反转：新建会话入口已退役 ⇒ ⇒ 这一格改成「不许在」的负向探针**
    //   ⇒ ⇒ 以前这里是「点开它、量它有多宽」⇒ ⇒ 那一刀把入口删掉后必然「点不到」
    //   ⇒ ⇒ 现在只问「它在不在」⇒ ⇒ 它回来就判红。
    {
      id: "chat-create-menu-retired",
      name: "对话页 ⊕ 新建会话入口（已退役 ⇒ 只判「不许在」）",
      route: "/chat",
      retired: true,
      retiredProbe: async (page) =>
        (await page.locator('[data-testid="conversation-new-button"]').count()) > 0,
      open: async () => {},
      pick: (v) => v.find((x) => x.role === "menu"),
    },
    {
      id: "chat-create-submenu-retired",
      name: "对话页 ⊕ 新建会话菜单 → 一级子菜单（已退役 ⇒ 只判「不许在」）",
      route: "/chat",
      retired: true,
      retiredProbe: async (page) =>
        (await page.getByText(/会话类型|Session type/).count()) > 0,
      open: async () => {},
      pick: (v) => v.filter((x) => x.role === "menu").pop(),
    },
    {
      id: "chat-context-menu",
      name: "对话页 消息气泡右键菜单",
      route: "/chat",
      open: async () => {
        const bubble = page.getByText("这是一条用于宽度普查的用户消息").first();
        await bubble.click({ button: "right", timeout: 15000 });
        await page.waitForTimeout(1000);
      },
      pick: (v) => v.find((x) => x.role === "menu"),
    },
    {
      id: "memory-select",
      name: "记忆页 维度筛选下拉选择（Radix Select）",
      route: "/memory",
      open: async () => {
        const trigger = page.locator("[role=\"combobox\"]").first();
        await trigger.click({ timeout: 15000 });
        await page.waitForTimeout(900);
      },
      pick: (v) => v.find((x) => x.role === "listbox"),
    },
    {
      id: "logs-select",
      name: "日志页 来源筛选下拉选择（Radix Select）",
      route: "/logs",
      open: async () => {
        const trigger = page.locator("[role=\"combobox\"]").first();
        await trigger.click({ timeout: 15000 });
        await page.waitForTimeout(900);
      },
      pick: (v) => v.find((x) => x.role === "listbox"),
    },
    {
      id: "settings-select",
      name: "设置页 语言下拉选择（Radix Select）",
      route: "/settings",
      open: async () => {
        // ⚠️ 设置页是**分区页** ⇒ ⇒ 语言那一格在「界面」那一区 ⇒ ⇒ 先切区。
        await page.click("[data-testid=\"settings-section-ui\"]", { timeout: 15000 });
        await page.waitForTimeout(1200);
        const trigger = page.locator("[role=\"combobox\"]").first();
        await trigger.scrollIntoViewIfNeeded({ timeout: 15000 });
        await page.waitForTimeout(600);
        await trigger.click({ timeout: 15000 });
        await page.waitForTimeout(900);
      },
      pick: (v) => v.find((x) => x.role === "listbox"),
    },
  ];
}

/**
 * 关掉可能挡住交互的**全局错误对话框**（dev 形态的 fetch 拦截器会弹它）。
 * ⚠️ 它不是产品的菜单面 ⇒ ⇒ 关掉它才量得到真菜单。
 */
async function dismissErrorDialog(page) {
  for (let i = 0; i < 4; i += 1) {
    const close = page.locator("[role=alertdialog] button").first();
    if ((await close.count()) === 0) break;
    await close.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
}

/**
 * **量** —— 真浏览器、真产品页面、逐个菜单面量宽度。
 * @returns {{ report: object, failures: string[] }}
 */
export async function measureMenuWidths({ url, brainUrl, outDir, executablePath } = {}) {
  const OUT = path.resolve(outDir || path.join(DESKTOP_DIR, "captures", "menu-width-census"));
  const pw = loadPlaywright();
  if (!pw) throw new Error("找不到 playwright（shadow-desktop/node_modules 装了吗？）");
  const { chromium, from } = pw;
  const exe = executablePath || resolveExecutable(chromium);

  fs.mkdirSync(OUT, { recursive: true });
  const report = {
    url,
    at: new Date().toISOString(),
    playwright: from,
    executablePath: exe,
    cases: [],
    failures: [],
    shots: [],
  };

  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  // ⚠️ **大脑地址要跨刷新活下来** —— 桌面端的 store 只把「用户自己配的」地址落盘
  //   ⇒ ⇒ 构建期地址在每次刷新后都会丢 ⇒ ⇒ 页面会卡在「正在启动大脑…」
  //   ⇒ ⇒ 菜单量不到 ⇒ ⇒ 这里在**每个页面脚本之前**把替身地址种进 localStorage。
  await ctx.addInitScript((brain) => {
    try {
      localStorage.setItem(
        "shadow-encephalon-store",
        JSON.stringify({
          state: { connection: { baseUrl: brain, apiKey: "", userConfigured: true } },
          version: 3,
        }),
      );
    } catch {
      /* 隐私模式等 ⇒ 忽略 */
    }
    // ⚠️ **对话也要有一条带消息的** —— 右键菜单的触发区是**消息气泡**
    const now = new Date().toISOString();
    localStorage.setItem(
      "prefrontal-conversation-storage",
      JSON.stringify({
        state: {
          conversations: [
            {
              id: "census-conv-1",
              title: "宽度普查会话",
              createdAt: now,
              updatedAt: now,
              archived: false,
              kind: "text",
              messages: [
                { id: "m1", role: "user", content: "这是一条用于宽度普查的用户消息", timestamp: now },
                { id: "m2", role: "assistant", content: "这是一条用于宽度普查的助手消息", timestamp: now },
              ],
            },
          ],
          activeConversationId: "census-conv-1",
        },
        version: 0,
      }),
    );
  }, brainUrl);

  const shot = async (name) => {
    const file = path.join(OUT, name + ".png");
    await page.screenshot({ path: file });
    report.shots.push(path.relative(REPO_ROOT, file).split(path.sep).join("/"));
  };

  const judge = (caseName, p, pick) => {
    const visible = p.surfaces.filter((x) => x.visible);
    const target = pick(visible);
    if (!target) {
      report.failures.push(caseName + "：没量到可见的菜单面");
      return;
    }
    const sidebarW = p.sidebar ? p.sidebar.width : null;
    const rec = {
      case: caseName,
      role: target.role,
      width: target.rect.w,
      height: target.rect.h,
      sidebarWidth: sidebarW,
      ok: sidebarW === null ? null : target.rect.w <= sidebarW,
      cls: target.cls,
      minWidth: target.minWidth,
      maxWidth: target.maxWidth,
      parentCls: target.parentCls,
      parentWidth: target.parentRect ? target.parentRect.w : null,
      parentMinWidth: target.parentMinWidth,
      inTopLayer: target.inTopLayer,
      hasMenuSurface: target.hasMenuSurface,
      parentHasPopoverAttr: target.parentHasPopoverAttr,
      parentIsPopover: target.parentIsPopover,
      widthRules: target.widthRules,
      // ⚠️ **2026-12-20：阴影／滚动条／令牌读数**（可数）
      boxShadow: target.boxShadow,
      wrapperBoxShadow: target.wrapperBoxShadow,
      expectedOverlayShadow: target.expectedOverlayShadow,
      shadowMatchesToken: target.shadowMatchesToken,
      wrapperShadowIsNone: target.wrapperShadowIsNone,
      scrollbarGutter: target.scrollbarGutter,
      scrollbarWidthProp: target.scrollbarWidthProp,
      scrollbarColorProp: target.scrollbarColorProp,
      capToken: target.capToken,
      sidebarToken: target.sidebarToken,
      scrollbarWidthToken: target.scrollbarWidthToken,
    };
    report.cases.push(rec);
    if (rec.ok === false) {
      report.failures.push(caseName + "：浮层 " + target.rect.w + "px > 侧栏 " + sidebarW + "px");
    }
  };

  for (const c of buildCases(page)) {
    try {
      await page.goto(url + c.route, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForSelector("aside:not([role])", { timeout: 40000 });
      await page.waitForTimeout(1800);
      await dismissErrorDialog(page);
      if (c.retired) {
        // ⚠️ **退役入口只判「在不在」**（2026-12-28 口径反转）
        //   ⇒ ⇒ 它一回来就判红（render-retired-entry-present）。
        const present = await c.retiredProbe(page);
        report.cases.push({
          case: c.name,
          retired: true,
          present: !!present,
          width: null,
          sidebarWidth: null,
        });
        await shot("01-" + c.id);
        continue;
      }
      await c.open();
      const p = await page.evaluate(PROBE);
      await shot("01-" + c.id);
      judge(c.name, p, c.pick);
    } catch (e) {
      report.failures.push(c.name + "：打开失败 ⇒ " + (e && e.message ? e.message : String(e)));
      try { await shot("01-" + c.id + "-FAILED"); } catch { /* 忽略 */ }
    }
  }

  await browser.close();
  return { report, failures: report.failures };
}
