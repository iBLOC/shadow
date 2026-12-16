#!/usr/bin/env node
/**
 * 桌面端「**真浏览器级**」读数 —— 本体面（③）与模态面（②）。
 *
 * ## 为什么有它
 *
 * ⚠️ 这一刀的 ②（模态上屏）与 ③（内置那一栏）在**判据级**全绿 ⇒ ⇒ 但桌面端
 *   **从没上过真浏览器/真壳** ⇒ ⇒ 「不许说『桌面端已真机验证』」那一句一直
 *   挂着 ⇒ ⇒ 这一支就是去把那一句销掉的。
 *
 * ⚠️ 而且它**当场逮到一个判据级逮不到的产品洞**：
 *   `ontologyClient.setTenantId(...)` 在桌面端**产品代码里从没人调过**
 *   ⇒ ⇒ 本体面永远拿不到租户 ⇒ ⇒ 桌面端的「内置」那一栏**从来没有成立过**
 *   （判据级全绿，是因为把 `currentTenant` 与客户端都 mock 了）⇒ ⇒ 这一支
 *   打完真浏览器就会红 ⇒ ⇒ 修完再跑 ⇒ ⇒ 绿。
 *
 * ## 它跑的是真东西
 *
 * · **真 Chromium**（Playwright；`HEADED=1` ⇒ 真窗口，默认 headless）。
 * · **真前端**（web 形态：同一份 `src/`，真 React／真 store／真 persist／真
 *   fetch／真 localStorage）⇒ ⇒ 构建期地址用 `VITE_PREFRONTAL_URL` 指到
 *   **真的大脑**。
 * · **真的大脑**（默认 `http://127.0.0.1:41000` ⇒ adb 转发到设备上的大脑）
 *   ⇒ ⇒ 读数是**真部署**上的读数，不是替身。
 *
 * ## 退出码
 *
 * **0 绿 / 1 红 / 2 判不了**（设备不在／大脑不通／门关着 ⇒ ⇒ **≠ 没问题**）。
 *
 * ## 钥匙
 *
 * admin token 走**环境变量** `SHADOW_ADMIN_TOKEN` ⇒ ⇒ **不打印、不落盘、
 * 不写进报告** ⇒ ⇒ 报告里只有「带没带钥匙」这一位。
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(__dirname, '..');
const OUT_ROOT = path.resolve(DESKTOP, '..', 'artifacts', 'desktop-ontology-truth');

// ⚠️⚠️ **端口必须在大脑的 CORS 白名单里** —— `encephalon/src/api/cors.rs`
//   的 `default_allowed_origins()`：1420 / 5173 / 4173 ＋ tauri 两个 origin。
//   ⇒ ⇒ 探针自己挑一个**白名单外**的端口 ⇒ ⇒ 浏览器**每一个**跨源请求都被挡
//   ⇒ ⇒ 一屏 7 个红指向**探针**，不是产品（2026-11-24 实撞过一次）。
//   ⇒ ⇒ 这里只在**白名单内**挑一个还空着的端口。
const WEB_PORT_CANDIDATES = [4173, 5173, 1420];
const BRAIN = (process.env.SHADOW_BRAIN_URL || 'http://127.0.0.1:41000').replace(/\/+$/, '');
const TOKEN = (process.env.SHADOW_ADMIN_TOKEN || '').trim();
const HEADED = process.env.HEADED !== '0';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** 一发 GET（**node:http**，不是 fetch —— fetch 的 keep-alive 会把退出码搞坏）。 */
function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { reject(e); return; }
    const req = http.request(
      { hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: 'GET', headers },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { body += c; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );
    req.on('error', reject);
    req.setTimeout(8000, () => { req.destroy(new Error('timeout')); });
    req.end();
  });
}

/** 已装的 playwright chromium（版本可能与当前 playwright 期望的差一档）。 */
function findInstalledChromium() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const found = [];
  try {
    for (const d of fs.readdirSync(base)) {
      if (d.startsWith('chromium-')) found.push(path.join(base, d, 'chrome-win64', 'chrome.exe'));
    }
  } catch { /* 目录不存在 ⇒ 没有 */ }
  found.sort().reverse();
  for (const f of found) if (fs.existsSync(f)) return f;
  return null;
}

/** 这个端口有没有人占着（不抢、不杀）。 */
function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(port, '127.0.0.1');
  });
}

const findings = [];
function check(name, ok, detail) {
  findings.push({ name, ok: !!ok, detail: detail == null ? '' : String(detail) });
  console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail ? '  —— ' + detail : ''));
}

const children = [];
function launch(label, cmd, args, opts) {
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  children.push(child);
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  return child;
}

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { const r = await httpGet(url); if (r.status < 500) return true; } catch { /* not up yet */ }
    await sleep(300);
  }
  return false;
}

async function buildWeb() {
  console.log('[build] 构建 web 产物（构建期地址指到 ' + BRAIN + '）…');
  const build = spawn(
    process.execPath,
    [path.join(DESKTOP, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', 'vite.config.web.ts', '--mode', 'web'],
    { cwd: DESKTOP, env: { ...process.env, VITE_PREFRONTAL_URL: BRAIN }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  children.push(build);
  let out = '';
  build.stdout.on('data', (c) => { out += c; });
  build.stderr.on('data', (c) => { out += c; });
  const code = await new Promise((resolve) => build.on('close', resolve));
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  fs.writeFileSync(path.join(OUT_ROOT, 'build.log'), out, 'utf8');
  if (code !== 0) throw new Error('web 构建失败（看 build.log）：' + out.slice(-1200));
  console.log('[build] 完成');
}

let browser;
const netLog = [];
try {
  if (!TOKEN) throw new Error('没有 SHADOW_ADMIN_TOKEN（本体面那扇门要它）');

  // ── 前置：大脑在不在、门开不开、租户是谁 ──────────────────────────────
  const agent = await httpGet(BRAIN + '/.well-known/agent.json');
  if (agent.status !== 200) throw new Error('大脑身份面不通（' + agent.status + '）');
  const ident = await httpGet(BRAIN + '/shadow/v1/identity', { 'X-Admin-Token': TOKEN });
  if (ident.status !== 200) throw new Error('大脑身份读面不通（' + ident.status + '）');
  const persona = JSON.parse(ident.body).persona || 'default';
  const schema = await httpGet(BRAIN + '/hippocampus/api/ontology/' + persona + '/schema', { 'X-Admin-Token': TOKEN });
  if (schema.status !== 200) throw new Error('本体面读不通（' + schema.status + '）⇒ ⇒ 门没开');
  const wire = JSON.parse(schema.body);
  const wireClasses = Object.keys(wire.classes || {});
  const wireAttrs = Object.keys(wire.attributes || {});
  console.log('[preflight] 租户=' + persona + ' 出厂类=' + wireClasses.length + ' 属性=' + wireAttrs.length);

  let WEB_PORT = null;
  for (const p of WEB_PORT_CANDIDATES) {
    if (await portFree(p)) { WEB_PORT = p; break; }
  }
  if (!WEB_PORT) throw new Error('白名单里的端口全被占了（' + WEB_PORT_CANDIDATES.join('/') + '）');
  console.log('[web] 预览端口 ' + WEB_PORT + '（在大脑的 CORS 白名单里）');

  await buildWeb();
  launch('preview', process.execPath,
    [path.join(DESKTOP, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--config', 'vite.config.web.ts',
     '--port', String(WEB_PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: DESKTOP });
  if (!(await waitForHttp('http://127.0.0.1:' + WEB_PORT + '/', 120000))) throw new Error('web preview 没起来');

  const launchOpts = {
    headless: !HEADED,
    // ⚠️ **绕代理** —— 本机 ProxyEnable=1 ⇒ 不绕的话 Chromium 会把 localhost 也发给那个死代理。
    args: ['--no-proxy-server', '--proxy-bypass-list=<-loopback>'],
  };
  // ⚠️ **别让「浏览器没装」变成假绿**：这台机器上 playwright 期望的 chromium
  // 版本与已装的那几档**对不上** ⇒ ⇒ 优先用**系统 Chrome**（Playwright 官方
  // 支持 `channel: 'chrome'`）⇒ ⇒ 再退到已装的 playwright chromium。
  const SYSTEM_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  let browserKind = 'playwright-chromium';
  if (fs.existsSync(SYSTEM_CHROME)) {
    launchOpts.channel = 'chrome';
    browserKind = 'system-chrome';
  } else {
    const local = findInstalledChromium();
    if (local) launchOpts.executablePath = local;
  }
  browser = await chromium.launch(launchOpts);
  console.log('[browser] ' + (HEADED ? 'headed（真窗口）' : 'headless') + ' ' + browserKind + ' 已起');

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  await ctx.addInitScript(
    ({ token }) => {
      localStorage.setItem('shadow_setup_complete', '1');
      localStorage.setItem('shadow-admin-token', token);
    },
    { token: TOKEN },
  );
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/hippocampus/') || u.includes('/v1/models') || u.includes('/shadow/v1/identity')) {
      netLog.push({ url: u.replace(BRAIN, ''), status: r.status() });
    }
  });

  // ── 面③：本体面（/ontology） ─────────────────────────────────────────
  await page.goto('http://127.0.0.1:' + WEB_PORT + '/ontology', { waitUntil: 'commit', timeout: 120000 });
  // ⚠️ **不用 `document`**（那是浏览器全局，eslint 的 node 环境里不存在 ⇒ ⇒
  // ⇒ 5 个 no-undef）⇒ ⇒ 用 Playwright 自己的 locator 读屏。
  await page.getByText(/内置|built-in|读不到本体面|Cannot reach the ontology face|还没有本体模型/)
    .first().waitFor({ timeout: 90000 }).catch(() => {});
  await sleep(2500);
  const ontoText = await page.locator('body').innerText();
  await page.screenshot({ path: path.join(OUT_ROOT, 'ontology.png'), fullPage: true }).catch(() => {});

  const schemaHits = netLog.filter((n) => n.url.includes('/hippocampus/api/ontology/') && n.url.includes('/schema'));
  check('③ 本体面：桌面端真的向真的大脑要了 schema（不是替身）',
    schemaHits.length > 0 && schemaHits.every((h) => h.status === 200),
    schemaHits.map((h) => h.status + ' ' + h.url).join(' | ') || '(零请求)');
  check('③ 出厂骨架在屏上（出厂那一栏真的有条目）',
    /(内置|built-in)/i.test(ontoText) && wireClasses.every((id) => ontoText.includes(id)),
    '出厂类=' + wireClasses.join('/') + ' 屏上内置字样=' + /(内置|built-in)/i.test(ontoText));
  check('③ 关系类型也在屏上',
    ['located_in', 'belongs_to', 'participates_in', 'related_to'].every((id) => ontoText.includes(id)),
    '屏上四类关系齐全');
  check('③ 用户新增那一栏在屏上（「爱好」归用户新增，不是出厂）',
    /(用户新增|user-added)/i.test(ontoText) && wireAttrs.every((id) => ontoText.includes(id)),
    '用户属性=' + wireAttrs.join('/'));
  check('③ 同一页的模板包编辑器：没有「要一个租户」那条红错',
    !/要一个租户|need a tenant/i.test(ontoText),
    /要一个租户/.test(ontoText) ? '屏上挂着那条红错' : '没有那条红错');
  check('③ 没有停在「读不到本体面」',
    !/读不到本体面|Cannot reach the ontology face/.test(ontoText),
    ontoText.includes('读不到本体面') ? '屏上是错误态' : '读到了');

  // ── 面②：模态面（/models） ───────────────────────────────────────────
  await page.goto('http://127.0.0.1:' + WEB_PORT + '/models', { waitUntil: 'commit', timeout: 120000 });
  await page.getByText(/已安装模型|Installed models|支持模型|Supported/)
    .first().waitFor({ timeout: 90000 }).catch(() => {});
  await sleep(3500);
  const badges = [];
  for (const node of await page.locator('[title]').all()) {
    const title = (await node.getAttribute('title')) || '';
    if (!/上游标注|Upstream/.test(title)) continue;
    badges.push({ title, text: (await node.innerText()).trim() });
  }
  const modelText = await page.locator('body').innerText();
  await page.screenshot({ path: path.join(OUT_ROOT, 'models.png'), fullPage: true }).catch(() => {});
  const modelsHits = netLog.filter((n) => n.url.includes('/v1/models'));
  check('② 模型面：真的向真的大脑要了 /v1/models',
    modelsHits.length > 0 && modelsHits.every((h) => h.status === 200),
    modelsHits.map((h) => h.status + ' ' + h.url).join(' | ') || '(零请求)');
  check('② 模型卡上真的亮着模态徽章（来源＝上游标注）',
    badges.length > 0,
    badges.slice(0, 6).map((b) => b.text + '｜' + b.title).join(' ／ ') || '(零徽章)');
  check('② 徽章上的词是 canonical 那一套（text／image／audio）',
    badges.some((b) => /(^|\s|\/)(text|image|audio|video|pdf)(\s|\/|$)/.test(b.text)),
    badges.slice(0, 6).map((b) => b.text).join(' ／ '));

  fs.mkdirSync(OUT_ROOT, { recursive: true });
  fs.writeFileSync(path.join(OUT_ROOT, 'report.json'), JSON.stringify({
    brain: BRAIN, tenant: persona, headed: HEADED, browserKind, webPort: WEB_PORT,
    wire: { classes: wireClasses, attributes: wireAttrs },
    net: netLog, badges, consoleErrors: consoleErrors.slice(0, 20), findings,
  }, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT_ROOT, 'ontology-text.txt'), ontoText, 'utf8');
  fs.writeFileSync(path.join(OUT_ROOT, 'models-text.txt'), modelText, 'utf8');

  const failed = findings.filter((f) => !f.ok);
  console.log('==== 合计：' + (findings.length - failed.length) + ' 过 / ' + failed.length + ' 红 ====');
  process.exitCode = failed.length === 0 ? 0 : 1;
} catch (err) {
  console.error('✘ 判不了：' + (err && err.message ? err.message : String(err)));
  process.exitCode = 2;
} finally {
  if (browser) await browser.close().catch(() => {});
  for (const c of children) { try { c.kill(); } catch { /* already gone */ } }
}