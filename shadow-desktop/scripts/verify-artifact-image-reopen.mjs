#!/usr/bin/env node
/**
 * **真浏览器级读数** —— 「历史里那张图」（桌面端按引用取字节）这一刀
 * ============================================================================
 *
 * ## 它证明什么
 *
 * 这一刀（桌面端 + 父仓）把「**生成得出来**」与「**重开还看得见**」分成两格：
 * · **写盘那一份**不再留 base64（只留 `artifactId` 引用）；
 * · **卡片**按引用去资料库（文档面）取回字节重画。
 *
 * ⚠️ **jsdom 判据只到「每一半各自成立」** —— 「重开之后那张图还在」这条
 * **要走过整条链**：写盘 ⇒ 重开 ⇒ 按引用取回 ⇒ 真的画出来。
 * ⇒ ⇒ 这一支**在真 Chromium 里**走一遍（桌面端客户端是**纯 HTTP**，
 * 不走 Tauri invoke ⇒ ⇒ 浏览器就是它的真运行面）。
 *
 * ## 它怎么做（零依赖）
 *
 * · **假的大脑**（http）：只答三件事 ——
 *   `GET /.well-known/agent.json`（web 形态的探活 ⇒ 不然页面**根本不渲染**）、
 *   `GET /hippocampus/api/documents/{tenant}/{id}/content`（**字节在这儿**）、
 *   其余一律 404（⇒ 「问不到」≠「没配好」⇒ ⇒ 不会被踢去向导）。
 * · **静态服务器**：伺服 `dist-web/`（`pnpm build:web` 的产物）＋ SPA 回落。
 * · **真 Chrome**：`--headless=new` ＋ **裸 CDP**（Node 自带 WebSocket ⇒ 不用 puppeteer）。
 *
 * ## 它断言什么（三段）
 *
 *   ❶ **当场**：种子带 base64 ⇒ 卡片走 **data:** 那一支（现场那张图在）。
 *   ❷ **写盘**：点一下侧栏会话（真交互 ⇒ 真写盘）⇒ ⇒ **localStorage 里
 *      不再有 base64**，只剩 `artifactId`。
 *   ❸ **重开**：刷新页面 ⇒ ⇒ 卡片按引用去**资料库**取回字节 ⇒ ⇒
 *      `<img>` 的 src 是 **blob:**、`naturalWidth > 0`，且**假的大脑确实收到了
 *      那一次取字节**（⇒ 字节真的来自资料库，不是缓存里的 base64）。
 *
 * ## 用法
 *
 *   node scripts/verify-artifact-image-reopen.mjs
 *
 * 退出码：**0 绿 / 1 红**（任何一段断言没过 ⇒ 把**原话**打出来）。
 *
 * ⚠️ **需要本机有 Chrome**（找不到就退出码 2「判不了」⇒ ≠「没问题」）。
 * ⚠️ **要先把 web 产物构建出来**：`pnpm build:web`（产物在 `dist-web/`）。
 */

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = resolve(HERE, '..');
const WEB_ROOT = join(DESKTOP_ROOT, 'dist-web');

/** 那一枚**假字节**：8×8 的真 PNG（颜色：靛蓝）。 */
const ARTIFACT_ID = 'art-verify-1';
const B64_MARKER = 'QlJOS1VFRi1CQjRFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1yZWFtZQ';
const CONV_TITLE = '验证会话';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

/* ------------------------------ PNG（真字节） ------------------------------ */

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/** 一张**真** PNG（不是占位字节 ⇒ 浏览器能解 ⇒ naturalWidth > 0）。 */
function makePng(width, height, rgb) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const off = y * (1 + width * 3);
    raw[off] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      raw[off + 1 + x * 3] = rgb[0];
      raw[off + 2 + x * 3] = rgb[1];
      raw[off + 3 + x * 3] = rgb[2];
    }
  }
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------ 假的大脑 ------------------------------ */

/**
 * **假的大脑** —— 只答三件事。
 *
 * ⚠️ **探活那一口是必须的** —— 桌面端在 `brainReady` 之前**根本不渲染**
 * ⇒ ⇒ 探活不答 ⇒ ⇒ 页面只有转圈 ⇒ ⇒ 「判不了」长得像「坏了」。
 */
function startFakeBrain(pngBytes, negative) {
  const state = { contentHits: 0, healthHits: 0, paths: [] };
  // ⚠️ **CORS 是必须的** —— app 跑在 web 产物的 origin（127.0.0.1:随机口）
  // ⇒ ⇒ 假的大脑在**另一个口** ⇒ ⇒ 跨源 ⇒ ⇒ 不给头浏览器就把请求掐了
  // ⇒ ⇒ 客户端看到的是「大脑起不来（network_error）」⇒ ⇒ 失败长得像
  // 「后端坏了」⇒ ⇒ 这里把头给足。
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Max-Age': '600',
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.paths.push(url.pathname);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    // ❶ web 形态的探活
    if (url.pathname === '/.well-known/agent.json') {
      state.healthHits += 1;
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'healthy', addr: '127.0.0.1', id: 'fake-brain' }));
      return;
    }
    // ❷ 文档面的**字节**（裸字节，不是 JSON）
    if (url.pathname.endsWith('/content')) {
      state.contentHits += 1;
      // ⚠️ **负控**：把那份字节抽走 ⇒ ⇒ 客户端必须**原话说出来**
      // （海马体真的回的就是这一句 404 —— 见 documentsClient 的契约注释）。
      if (negative) {
        res.writeHead(404, { ...cors, 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('this document was indexed by metadata only - it has no bytes');
        return;
      }
      res.writeHead(200, { ...cors, 'Content-Type': 'image/png' });
      res.end(pngBytes);
      return;
    }
    // ❸ 其余一律「问不到」⇒ ⇒ 客户端不许拿它说「没配模型」
    res.writeHead(404, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found (fake brain)' }));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, state, port: server.address().port }));
  });
}

/* ------------------------------ 静态服务器 ------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json; charset=utf-8',
};

/** 伺服 `dist-web/` ＋ SPA 回落（`/chat` 这种没有扩展名的 ⇒ 回 index.html）。 */
function startStaticServer(root) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    let file = join(root, rel);
    if (!existsSync(file) || extname(file) === '') {
      if (rel !== '' && existsSync(join(root, rel))) file = join(root, rel);
      else file = join(root, 'index.html');
    }
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(e));
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

/* ------------------------------ 裸 CDP ------------------------------ */

/** 一枚极小的 CDP 客户端（Node 自带 WebSocket ⇒ 零依赖）。 */
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = [];
    /** 页面自己的报错（失败要原话说出来 ⇒ ⇒ 诊断时一并打出来）。 */
    this.logs = [];
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message}（${JSON.stringify(msg.error.data ?? null)}）`));
        else resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        this.logs.push('EXC ' + (d?.exception?.description ?? d?.text ?? 'unknown'));
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const type = msg.params?.type;
        if (type === 'error' || type === 'warning') {
          const text = (msg.params?.args ?? [])
            .map((a) => a.value ?? a.description ?? a.unserializableValue ?? '')
            .join(' ');
          this.logs.push(type.toUpperCase() + ' ' + text);
        }
      }
      for (const cb of [...this.listeners]) cb(msg);
    });
  }

  send(method, params = {}) {
    const id = ++this.seq;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 超时：${method}`));
        }
      }, 30000);
    });
  }

  on(cb) {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((x) => x !== cb);
    };
  }

  once(method, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`等不到事件：${method}`));
      }, timeoutMs);
      const off = this.on((m) => {
        if (m.method === method) {
          clearTimeout(timer);
          off();
          resolve(m.params);
        }
      });
    });
  }

  /** 在页面里跑一段表达式（回 JSON 值）。 */
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) {
      throw new Error(`页面里炸了：${r.exceptionDetails.text} ${JSON.stringify(r.exceptionDetails.exception?.description ?? '')}`);
    }
    return r.result?.value;
  }

  /** 轮询到表达式为真（或超时 ⇒ **原话**）。 */
  async waitFor(expression, label, timeoutMs = 25000) {
    const deadline = Date.now() + timeoutMs;
    let last = null;
    while (Date.now() < deadline) {
      try {
        last = await this.evaluate(expression);
        if (last) return last;
      } catch (e) {
        last = e.message;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`等不到「${label}」（超时 ${timeoutMs}ms）｜最后一次读数：${JSON.stringify(last)}`);
  }
}

/** 找到本机的 Chrome/Edge。 */
function findBrowser() {
  for (const p of CHROME_CANDIDATES) if (existsSync(p)) return p;
  return null;
}

/** 起浏览器 ⇒ ⇒ 等 DevTools 端口 ⇒ ⇒ 连上那个页。 */
async function launchBrowser(url) {
  const bin = findBrowser();
  if (!bin) throw new Error('本机没有 Chrome/Edge ⇒ ⇒ 判不了（不是「没问题」）');
  // ⚠️ **profile 目录必须每次独有** —— 复用同一个目录时，上一轮留下的
  // `DevToolsActivePort`（陈货）会被这一轮**先读到** ⇒ ⇒ 拿着一个已经
  // 没人监听的端口去问 `/json/list` ⇒ ⇒ 「浏览器没有可连的页目标」。
  // ⇒ ⇒ 每次开一个全新的临时目录（留在系统临时区，由系统自己清）。
  const profile = mkdtempSync(join(tmpdir(), 'shadow-artifact-image-verify-'));
  const child = spawn(
    bin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--window-size=1440,900',
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=0`,
      url,
    ],
    { stdio: 'ignore' },
  );

  const portFile = join(profile, 'DevToolsActivePort');
  const deadline = Date.now() + 20000;
  let port = null;
  while (Date.now() < deadline) {
    if (existsSync(portFile)) {
      const lines = readFileSync(portFile, 'utf8').split(/\r?\n/);
      if (lines[0] && /^\d+$/.test(lines[0].trim())) {
        port = Number(lines[0].trim());
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!port) {
    child.kill();
    throw new Error('浏览器起来了，但没给出 DevTools 端口 ⇒ ⇒ 判不了');
  }

  // 等那个**页**的目标出来
  let target = null;
  const tDeadline = Date.now() + 20000;
  while (Date.now() < tDeadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await resp.json();
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch {
      /* 还没起来 */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!target) {
    child.kill();
    throw new Error('浏览器没有可连的页目标 ⇒ ⇒ 判不了');
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP WebSocket 连不上')), { once: true });
  });
  return { cdp: new Cdp(ws), child, port, profile };
}

/* ------------------------------ 主流程 ------------------------------ */

async function main() {
  // ⚠️ **负控模式** —— 把资料库那份字节**抽走** ⇒ ⇒ 尺子必须变红
  // ⇒ ⇒ 而且界面必须**原话说出来**（不许假装画出图）。
  const negative = process.argv.includes('--negative');
  const steps = [];
  const say = (name, ok, detail) => {
    steps.push({ name, ok, detail });
    console.log(`${ok ? '  [PASS] ' : '  [FAIL] '}${name}${detail ? ' —— ' + detail : ''}`);
  };

  if (!existsSync(join(WEB_ROOT, 'index.html'))) {
    console.error('❌ 判不了：没有 dist-web/index.html ⇒ ⇒ 先跑 pnpm build:web');
    process.exit(2);
  }

  const png = makePng(8, 8, [58, 71, 213]);
  const brain = await startFakeBrain(png, negative);
  const web = await startStaticServer(WEB_ROOT);
  const appUrl = `http://127.0.0.1:${web.port}/chat`;
  console.log('假的大脑：127.0.0.1:' + brain.port + ' ｜ web 产物：http://127.0.0.1:' + web.port);

  let browser = null;
  // ⚠️ **不预置** —— 截图路径在 ❺ 才产生（下面 552 行才赋值）⇒ ⇒ 预置一个
  // null 只会是「赋值了但从没被读过」⇒ ⇒ eslint 的 no-useless-assignment
  // 会红（420:7）⇒ ⇒ 这里留空，等真截图时再落。
  let shot;
  try {
    browser = await launchBrowser(appUrl);
    const { cdp } = browser;

    // ⚠️ **先导航到应用 origin** —— localStorage 是**按 origin** 隔离的
    // ⇒ ⇒ 在 about:blank 上读它会被浏览器拒（SecurityError）⇒ ⇒
    // ⇒ 种子必须写在**应用的 origin** 上（这正是「第一遍跑炸了」的原因）。
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    // ⚠️ **种子必须先于应用脚本落地** —— 桌面端在 brainReady 之前**根本不渲染**
    // ⇒ ⇒ 「等挂载完再下种子」与「有种子才挂载」**互相等死**（真撞：挂载等待
    // 30s 超时、页面永远空着）。改走 CDP 的 `Page.addScriptToEvaluateOnNewDocument`
    // ⇒ ⇒ 种子在**新文档的任何脚本之前**执行 ⇒ ⇒ 应用一睁眼历史就在。
    // ⚠️ **只种一次**（marker 幂等）—— 不然后面的「重开」会被重新种回 base64，
    // 「重开后写盘那份仍然只有引用」那条读数就被种子自己污染了。
    const seeded = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        if (localStorage.getItem('__verify_seeded__') === '1') return;
        localStorage.setItem('__verify_seeded__', '1');
        localStorage.setItem('shadow_setup_complete', 'true');
        localStorage.setItem('shadow-encephalon-store', JSON.stringify({
          state: { connection: { baseUrl: 'http://127.0.0.1:${brain.port}', apiKey: '' } },
          version: 0,
        }));
        const now = new Date().toISOString();
        const conv = {
          id: 'conv-verify-1',
          title: '${CONV_TITLE}',
          messages: [{
            id: 'm-1',
            role: 'assistant',
            content: '',
            timestamp: now,
            tool_call: {
              id: 'c-1',
              name: 'generate_image',
              args: {},
              status: 'succeeded',
              result: {
                report: '已生成 1 张图片（1024x1024），已展示给用户。',
                images: [{
                  b64: '${B64_MARKER}',
                  size: '1024x1024',
                  mime: 'image/png',
                  artifactId: '${ARTIFACT_ID}',
                }],
              },
            },
          }],
          createdAt: now,
          updatedAt: now,
        };
        localStorage.setItem('prefrontal-conversation-storage', JSON.stringify({
          state: { conversations: [conv], activeConversationId: 'conv-verify-1', persistError: null },
          version: 0,
        }));
      })()`,
    });
    await cdp.send('Page.navigate', { url: appUrl });
    await cdp.waitFor(
      'location.origin.startsWith("http://127.0.0.1")',
      '导航到应用 origin',
      20000,
    );
    say('种子挂在「新文档」上（先于应用脚本）', !!seeded.identifier);

    // （❶ 种子已改挂在「新文档」上 —— 见上方 addScriptToEvaluateOnNewDocument。）

    // ❷ 重载 ⇒ ⇒ 让 app 按种子起来
    await cdp.send('Page.reload', { ignoreCache: false });
    await cdp.waitFor(`!!document.querySelector('[data-testid="tool-call-images"] img')`, '当场那张图（data: 那一支）', 30000);
    const live = await cdp.evaluate(`(() => {
      const img = document.querySelector('[data-testid="tool-call-images"] img');
      return { src: img?.getAttribute('src')?.slice(0, 32) ?? null, isData: (img?.getAttribute('src') ?? '').startsWith('data:') };
    })()`);
    say('❶ 当场：种子带 base64 ⇒ 卡片走 data: 那一支', live.isData === true, 'src=' + live.src);

    // ⚠️ **种子只伺候这一次冷启动** —— 后面的「重开」必须读**应用自己写的那份**
    // （种子还挂着 ⇒ 重开被重新种回 base64 ⇒ 幂等那条读数被种子自己污染）。
    if (seeded.identifier) {
      await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seeded.identifier });
    }

    // ❸ **真交互** ⇒ ⇒ 真写盘：点侧栏那一条会话
    await cdp.evaluate(`(() => {
      const el = document.querySelector('[data-testid="conversation-item-text"]');
      if (el) el.click();
      return !!el;
    })()`);
    await new Promise((r) => setTimeout(r, 800));
    const persisted = await cdp.evaluate(`(() => {
      const raw = localStorage.getItem('prefrontal-conversation-storage') ?? '';
      return { hasB64: raw.includes('${B64_MARKER}'), hasRef: raw.includes('${ARTIFACT_ID}'), len: raw.length };
    })()`);
    say('❷ 写盘：localStorage 里**不再有 base64**，只剩引用', persisted.hasB64 === false && persisted.hasRef === true, `len=${persisted.len}`);

    // ❹ **重开**：刷新 ⇒ ⇒ 只剩引用 ⇒ ⇒ 必须去资料库取字节
    const before = brain.state.contentHits;
    await cdp.send('Page.reload', { ignoreCache: false });
    if (negative) {
      // ⚠️ **负控**：资料库那份字节**取不回** ⇒ ⇒ 界面必须**原话说出来**
      // ⇒ ⇒ 而且**不许**画出一张图（失败长得像成功那一族）。
      const failed = await cdp.waitFor(`(() => {
        const box = document.querySelector('[data-testid="tool-call-artifact-image-0-failed"]');
        if (!box) return false;
        return {
          text: (box.textContent ?? '').slice(0, 200),
          hasImg: !!document.querySelector('[data-testid="tool-call-artifact-image-0-image"]'),
        };
      })()`, '负控：取不回时界面那句原话', 30000);
      say(
        '负控被逮到：资料库没有那份字节 ⇒ 界面**原话说出来** ＋ 没有假装画出图',
        failed.hasImg === false && failed.text.includes('404'),
        'text=' + failed.text,
      );
    } else {
      const reopened = await cdp.waitFor(`(() => {
        const img = document.querySelector('[data-testid="tool-call-artifact-image-0-image"]');
        if (!img) return false;
        return { src: (img.getAttribute('src') ?? '').slice(0, 16), w: img.naturalWidth, h: img.naturalHeight };
      })()`, '重开后按引用取回的那张图', 30000);
      const hits = brain.state.contentHits - before;
      say(
        '❸ 重开：卡片按 artifactId 去资料库取回字节 ⇒ 真的画出来',
        typeof reopened.src === 'string' && reopened.src.startsWith('blob:') && reopened.w > 0 && hits > 0,
        `src=${reopened.src} natural=${reopened.w}x${reopened.h} 取字节次数=${hits}`,
      );
    }

    // ❺ 截图（证据）
    const shotData = await cdp.send('Page.captureScreenshot', { format: 'png' });
    shot = join(tmpdir(), 'shadow-artifact-image-reopen.png');
    writeFileSync(shot, Buffer.from(shotData.data, 'base64'));

    // ❻ 重开后写盘那份**仍然**没有 base64（幂等）
    const after = await cdp.evaluate(`(() => {
      const raw = localStorage.getItem('prefrontal-conversation-storage') ?? '';
      return { hasB64: raw.includes('${B64_MARKER}'), hasRef: raw.includes('${ARTIFACT_ID}') };
    })()`);
    say('❹ 重开后写盘那份仍然只有引用（幂等）', after.hasB64 === false && after.hasRef === true);
  } catch (e) {
    // ⚠️ **失败要原话说出来** —— 「等不到那个元素」本身**不够**：
    // ⇒ ⇒ 把页面此刻的样子（地址／正文／有哪些 testid／localStorage 键
    // ／**页面自己的报错**）一并打出来 ⇒ ⇒ 读数的人不用再猜。
    console.error('—— 页面诊断 ——');
    console.error('失败：' + (e instanceof Error ? e.message : String(e)));
    try {
      const diag = await browser.cdp.evaluate(`(() => ({
        href: location.href,
        title: document.title,
        body: (document.body?.innerText ?? '').slice(0, 400),
        testids: [...document.querySelectorAll('[data-testid]')]
          .map((e) => e.getAttribute('data-testid'))
          .slice(0, 60),
        lsKeys: Object.keys(localStorage),
      }))()`);
      console.error(JSON.stringify(diag, null, 2));
      // ⚠️ 页面侧拿不到 Node 侧的 CDP 日志（真撞：模板里引用 `browser.cdp.logs`
      // ⇒ 页面内 ReferenceError ⇒ 诊断必失败）⇒ ⇒ 日志在 **Node 侧**打印。
      console.error('CDP 日志（Node 侧）：' + JSON.stringify((browser?.cdp?.logs ?? []).slice(-25), null, 2));
    } catch (de) {
      console.error('诊断也拿不到：' + (de instanceof Error ? de.message : String(de)));
      console.error('CDP 日志：' + JSON.stringify(browser?.cdp?.logs ?? [], null, 2));
    }
    throw e;
  } finally {
    try { browser?.child.kill(); } catch { /* 已经在飞了 */ }
    brain.server.close();
    web.server.close();
  }

  const failed = steps.filter((s) => !s.ok);
  console.log('');
  console.log('真浏览器级读数：' + (steps.length - failed.length) + '/' + steps.length + (failed.length ? ' ❌' : ' ✅'));
  console.log(JSON.stringify({
    level: '真浏览器级（Chromium headless ＋ 桌面端 web 产物 ＋ 假的大脑）',
    steps,
    screenshot: shot,
    caveat: '⚠️ **不是 Tauri 壳**（桌面端客户端是纯 HTTP ⇒ 浏览器就是它的真运行面）｜⚠️ 资料库那一份字节是**假的大脑**给的 ⇒ 证明的是**客户端那条链**（按引用取回 ⇒ 画出来），不是海马体那一面',
  }, null, 2));
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('❌ 判不了：' + (e instanceof Error ? e.message : String(e)));
  process.exit(2);
});
