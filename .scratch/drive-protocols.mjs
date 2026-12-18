/**
 * 三协议活体台架的**浏览器驱动**（证据脚手架，不是产品代码）。
 *
 * ⚠️ 它驱动的是**真页面**（vite dev server 的 web 形态）＋ **真客户端**（生产那一份
 * AguiClient → AguiDriver → runAguiTurn → 真组件）⇒ ⇒ 截图与 DOM 读数是用户看见的那一份。
 *
 * 用法：node drive-protocols.mjs <scenario> <outDir>
 */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// ⚠️ 这个脚本住在 .scratch（不在仓里）⇒ ⇒ 解析不到桌面端的 node_modules
// ⇒ ⇒ 用 createRequire 指着**工作树里那一份** @playwright/test。
const require = createRequire('C:/Projects/iBLOC/shadow/.worktrees/feat-auto-20261216-cb17bd38/shadow-desktop/package.json');
const { chromium } = require('@playwright/test');

const scenario = process.argv[2] || 'brain';
const outDir = process.argv[3] || 'C:/Projects/iBLOC/shadow/.worktrees/feat-auto-20261216-cb17bd38/artifacts/conversation-three-protocols-20261216';
const APP = 'http://127.0.0.1:5173/chat';
const BRIDGE = 'http://127.0.0.1:60101';
const SHADOW_KEY = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\shadow.key', 'utf8').trim();

mkdirSync(outDir, { recursive: true });

const report = { scenario, steps: [], readings: {}, consoleErrors: [], pageErrors: [] };

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

await context.addInitScript(([key]) => {
  // ⚠️ **每轮从空历史开始** ⇒ ⇒ 截图里的消息就是这一轮产生的那些。
  try { localStorage.clear(); } catch {}
  // ⚠️ **地址按「用户自己配的」写进去** —— web 形态下 store 的复原回调有 TDZ 缺陷
  //   （onRehydrateStorage 里 useEncephalonStore.setState 在模块体未完时跑 ⇒ ReferenceError）
  //   ⇒ ⇒ 非「用户配的」那一档复原后 baseUrl 停在空串 ⇒ ⇒ 启动门打相对 URL ⇒ ⇒ 卡在「正在启动大脑…」。
  //   ⇒ ⇒ 这一档（用户配的）走的是**另一条分支**（effective === 持久化值 ⇒ 不需要 setState）⇒ ⇒ 不碰那个雷。
  localStorage.setItem('shadow-encephalon-store', JSON.stringify({
    state: { connection: { baseUrl: 'http://127.0.0.1:60101', apiKey: key, userConfigured: true } },
    version: 3,
  }));
}, [SHADOW_KEY]);

const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => report.pageErrors.push(String(e).slice(0, 300)));

async function shot(name) {
  const file = join(outDir, name);
  await page.screenshot({ path: file, fullPage: true });
  report.steps.push({ step: name, file });
  console.log('[shot]', file);
}

console.log('[drive] goto', APP);
await page.goto(APP, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="conversation-new-button"]', { timeout: 60000 });
console.log('[drive] chat page ready (brain gate passed)');

// ⚠️ **先建会话**：空态下**输入区不渲染** ⇒ ⇒ 先有会话才有输入区。
await page.click('[data-testid="conversation-new-button"]');
await page.waitForSelector('[data-testid="conversation-new-text"]', { timeout: 15000 });
await page.click('[data-testid="conversation-new-text"]');
await page.waitForSelector('[data-testid="conversation-openui-mode"]', { timeout: 20000 });
await page.waitForTimeout(800);
await shot(scenario + '-00-chat-ready.png');

await fetch(BRIDGE + '/__control/scenario', { method: 'POST', body: scenario });
console.log('[drive] scenario =>', scenario);

if (scenario === 'openui' || scenario === 'three') {
  await page.click('[data-testid="conversation-openui-mode"]');
  report.readings.openuiTogglePressed = await page.getAttribute('[data-testid="conversation-openui-mode"]', 'aria-pressed');
  console.log('[drive] openui toggle aria-pressed =', report.readings.openuiTogglePressed);
}

const ASK = {
  brain: 'a2ui:tasks',
  openui: '帮我建一个任务：明天上午把发布说明写完，优先级高',
  three: '帮我建一个任务：明天上午把发布说明写完，优先级高',
  'openui-broken': '帮我建一个任务',
  'openui-fenced': '帮我建一个任务',
  'a2ui-tool': '把我的待办画出来',
  'a2ui-unknown': 'a2ui:tasks',
  'a2ui-broken': 'a2ui:tasks',
  'unknown-event': '随便回我一句',
}[scenario] || 'a2ui:tasks';

const ta = page.locator('textarea');
await ta.fill(ASK);
await page.keyboard.press('Enter');
console.log('[drive] sent:', ASK);

await page.waitForTimeout(scenario === 'brain' ? 9000 : 24000);

report.readings.dom = await page.evaluate(() => {
  const q = (sel) => Array.from(document.querySelectorAll(sel));
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  return {
    a2uiAguiSurface: q('[data-testid="a2ui-agui-surface"]').map(txt),
    a2uiTaskCard: q('[data-testid="a2ui-task-card"]').map((e) => ({ text: txt(e), status: e.getAttribute('data-status'), priority: e.getAttribute('data-priority') })),
    a2uiUnknownComponent: q('[data-testid="a2ui-unknown-component"]').map((e) => e.getAttribute('data-component-type')),
    a2uiNoRoot: q('[data-testid="a2ui-surface-no-root"]').map(txt),
    a2uiSurfaceEmpty: q('[data-testid="a2ui-surface"]').map((e) => e.getAttribute('data-surface-empty')),
    openuiSurface: q('[data-testid="openui-surface"]').map(txt),
    openuiTaskCard: q('[data-testid="openui-task-card"]').map((e) => ({ text: txt(e), status: e.getAttribute('data-status'), priority: e.getAttribute('data-priority') })),
    openuiAgentStatus: q('[data-testid="openui-agent-status"]').map((e) => ({ text: txt(e), status: e.getAttribute('data-status') })),
    openuiErrors: q('[data-testid="openui-surface-error"]').map(txt),
    bodyText: document.body.innerText.replace(/\s+/g, ' ').slice(0, 3000),
  };
});

report.readings.bridge = await (await fetch(BRIDGE + '/__control/state')).json();

await shot(scenario + '-01-conversation.png');

// ⚠️ **消息区特写**（裁剪）—— 只截「这一轮画出来的那几块」⇒ ⇒ 一眼看三协议的位置关系。
const clipSelectors = [
  '[data-testid="openui-surface"]',
  '[data-testid="openui-surface-errors"]',
  '[data-testid="a2ui-agui-surface"]',
  '[data-testid="a2ui-surface-error"]',
  '[data-testid="tool-call-report-status"]',
];
const boxes = [];
for (const sel of clipSelectors) {
  const loc = page.locator(sel).first();
  if ((await loc.count()) === 0) continue;
  const b = await loc.boundingBox();
  if (b) boxes.push(b);
}
if (boxes.length > 0) {
  const x = Math.min(...boxes.map((b) => b.x)) - 16;
  const y = Math.min(...boxes.map((b) => b.y)) - 16;
  const x2 = Math.max(...boxes.map((b) => b.x + b.width)) + 16;
  const y2 = Math.max(...boxes.map((b) => b.y + b.height)) + 16;
  const vp = page.viewportSize();
  const clip = {
    x: Math.max(0, x),
    y: Math.max(0, y),
    width: Math.min(vp.width - Math.max(0, x), x2 - x),
    height: Math.min(vp.height - Math.max(0, y), y2 - y),
  };
  if (clip.width > 10 && clip.height > 10) {
    const file = join(outDir, scenario + '-02-message-clip.png');
    await page.screenshot({ path: file, clip });
    report.steps.push({ step: scenario + '-02-message-clip.png', file, clip });
    console.log('[shot]', file);
  }
}

writeFileSync(join(outDir, scenario + '-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log('[drive] readings:', JSON.stringify(report.readings.dom, null, 2));
console.log('[drive] consoleErrors:', report.consoleErrors.length, 'pageErrors:', report.pageErrors.length);
await browser.close();
