// ⚠️ **用 CDP 拦截，把「工作树的生产构建产物」喂给真机原生窗口。**
//    为什么不用「换源」那条路：换源（http://127.0.0.1:5178）⇒ ⇒ Tauri 的 ACL
//    按 origin 判 ⇒ ⇒ IPC 一律 "not allowed by ACL" ⇒ ⇒ 应用起不来（实测）。
//    这里换的是**资源**，不是 origin ⇒ ⇒ 页面仍在 http://tauri.localhost ⇒ ⇒ IPC 通。
//    用法：node captures/desktop-menu-native/cdp-serve-new-build.mjs   （常驻，Ctrl+C 结束）
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, basename, extname } from 'node:path';

const DIST = 'shadow-desktop/dist';
const CDP = process.env.CDP_PORT || '9222';
const ORIGIN = 'http://tauri.localhost';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 路径 ⇒ dist 里的文件（找不到 ⇒ null ⇒ 放行给原二进制）。 */
function resolveAsset(pathname) {
  const clean = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (!clean) return join(DIST, 'index.html');
  const direct = join(DIST, clean);
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  // 旧二进制的资源名带**旧哈希** ⇒ ⇒ 用「前缀 + 扩展名」对上新构建的文件名
  const name = basename(clean);
  const m = name.match(/^(.*?)-[A-Za-z0-9_-]{6,}(\.[A-Za-z0-9]+)$/);
  if (m) {
    const dir = join(DIST, 'assets');
    if (existsSync(dir)) {
      const cands = readdirSync(dir).filter((f) => f.startsWith(m[1] + '-') && f.endsWith(m[2]));
      if (cands.length === 1) return join(dir, cands[0]);
    }
  }
  return null;
}

async function main() {
  // ---- 1) 等 CDP 端点 ----
  let targets = null;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + CDP + '/json/list');
      const j = await r.json();
      const page = j.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) { targets = { page, list: j }; break; }
    } catch {}
    await sleep(1000);
  }
  if (!targets) { console.log('CDP-NO-PAGE'); process.exit(4); }
  console.log('TARGET ' + targets.page.url + ' | ' + targets.page.title);

  const ws = new WebSocket(targets.page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });

  const stats = { fulfilled: 0, continued: 0, missed: [] };
  const handlers = new Map();
  const on = (ev, fn) => handlers.set(ev, fn);

  ws.addEventListener('message', async (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
      return;
    }
    const fn = handlers.get(msg.method);
    if (fn) fn(msg.params);
  });

  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', (e) => rej(new Error('ws error')));
  });

  on('Fetch.requestPaused', async (p) => {
    let url;
    try { url = new URL(p.request.url); } catch { url = null; }
    const file = url && url.origin === ORIGIN ? resolveAsset(url.pathname) : null;
    if (!file) {
      stats.continued++;
      if (stats.missed.length < 40) stats.missed.push(p.request.url);
      try { await send('Fetch.continueRequest', { requestId: p.requestId }); } catch {}
      return;
    }
    const body = readFileSync(file).toString('base64');
    const ct = TYPES[extname(file)] || 'application/octet-stream';
    try {
      await send('Fetch.fulfillRequest', {
        requestId: p.requestId, responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: ct },
          { name: 'Cache-Control', value: 'no-store' },
        ],
        body,
      });
      stats.fulfilled++;
    } catch (e) {
      try { await send('Fetch.continueRequest', { requestId: p.requestId }); } catch {}
    }
  });

  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: ORIGIN + '/*', requestStage: 'Request' }] });
  console.log('INTERCEPT-READY ' + ORIGIN + '/* <= ' + DIST);

  // ---- 2) 重载页面 ⇒ ⇒ 页面去要资源 ⇒ ⇒ 被拦到 ⇒ ⇒ 换成新构建 ----
  await send('Page.reload', { ignoreCache: true });
  console.log('RELOADED');
  setInterval(() => {
    console.log('STATS fulfilled=' + stats.fulfilled + ' continued=' + stats.continued +
      ' missed=' + JSON.stringify(stats.missed.slice(0, 12)));
  }, 15000);
}

main().catch((e) => { console.log('ERR ' + String(e)); process.exit(5); });
