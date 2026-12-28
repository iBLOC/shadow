#!/usr/bin/env node
/**
 * 聊天记录时间线 —— **真浏览器实拍**（Chromium ＋ 真构建产物）＋ **脑面接口打桩**。
 *
 * ## 它拍什么
 *
 * ① **没有新建会话入口**（侧栏那一列整个没了）
 * ② **连续时间线**（入口即那条一直在的聊天；正本那一段直接摆出来）
 * ③ **引用定位并高亮**（点引用 ⇒ 跳到时间线上那一条并高亮）
 * ④ **多选态**（勾选框 ＋ 「复制为聊天记录 JSON」）
 * ⑤ **空态**（还没有聊天记录）
 *
 * ## ⚠️ 为什么打桩（诚实说明）
 *
 * 脑面的**读口游标信封**（§13.3）与**问句检索口**（§14.2）**今天还没落地**
 * ⇒ ⇒ 真浏览器会拿到「读不到」⇒ ⇒ 拍不出形态 ⇒ ⇒ 这里**只把这两条请求打桩**，
 * ⇒ ⇒ 其余（构建、路由、渲染、交互）**全是真的**。
 *
 * ⇒ ⇒ 所以这几张图是「**形态图**」，**不是**「接通脑面后的读数」——
 * ⇒ ⇒ 读数里必须这么写，不许当「真接口读数」记。
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(HERE, '..');
const OUT = path.join(DESKTOP, 'captures', 'chat-timeline-20261228');
const PORT = Number(process.env.SHADOW_CAPTURE_PORT || 5198);
const DIST = path.join(DESKTOP, 'dist-web');

function loadPlaywright() {
  const candidates = [
    [DESKTOP, 'playwright'],
    [DESKTOP, '@playwright/test'],
    ['C:/Projects/iBLOC/shadow/shadow-desktop', 'playwright'],
    ['C:/Projects/iBLOC/shadow/shadow-desktop', '@playwright/test'],
  ];
  for (const [base, name] of candidates) {
    try {
      const req = createRequire(path.join(base, 'package.json'));
      const mod = req(name);
      if (mod && mod.chromium) return { chromium: mod.chromium, from: base + '/' + name };
    } catch {
      /* 下一个 */
    }
  }
  throw new Error('找不到 playwright（工作树与主检出都试过了）');
}

function resolveExecutable(chromium) {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch {
    /* 落到扫描 */
  }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (!fs.existsSync(root)) return null;
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium-')).sort();
  for (const d of dirs.reverse()) {
    for (const rel of [['chrome-win', 'chrome.exe'], ['chrome-win64', 'chrome.exe'], ['chrome-linux', 'chrome']]) {
      const p = path.join(root, d, rel[0], rel[1]);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function serve(root, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      let file = path.join(root, decodeURIComponent(url.pathname));
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        file = path.join(root, 'index.html');
      }
      const ext = path.extname(file);
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      res.end(fs.readFileSync(file));
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

/** 正本那一段（**按 §13.2 的字段名**）。 */
const CANONICAL = [
  {
    id: 'm1',
    session_id: 'sess-1',
    role: 'user',
    content: '我们昨天聊了什么？',
    created_at: '2026-12-28T01:00:00Z',
    speaker: null,
    seq: 1,
    artifact_ids: null,
  },
  {
    id: 'm2',
    session_id: 'sess-1',
    role: 'assistant',
    content: '昨天我们定了时间线的形态：入口即一条一直在的聊天，往上翻就是历史。',
    created_at: '2026-12-28T01:00:05Z',
    speaker: null,
    seq: 2,
    artifact_ids: null,
  },
  {
    id: 'm3',
    session_id: 'sess-1',
    role: 'user',
    content: '那要找以前的事怎么办？',
    created_at: '2026-12-28T01:00:12Z',
    speaker: null,
    seq: 3,
    artifact_ids: null,
  },
];

const SEED = {
  state: {
    conversations: [
      {
        id: 'conv-1',
        kind: 'text',
        title: 'chat history',
        messages: [],
        createdAt: '2026-12-28T09:00:00.000Z',
        updatedAt: '2026-12-28T09:00:00.000Z',
        sessionId: 'sess-1',
      },
    ],
    activeConversationId: 'conv-1',
    persistError: null,
  },
  version: 0,
};

const AGUI_SSE = [
  'data: ' + JSON.stringify({ type: 'TEXT_MESSAGE_START', messageId: 'a1' }),
  'data: ' + JSON.stringify({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'a1', delta: '昨天我们定了时间线的形态：入口即一条一直在的聊天。' }),
  'data: ' + JSON.stringify({ type: 'TEXT_MESSAGE_END', messageId: 'a1' }),
  'data: ' + JSON.stringify({ type: 'RUN_FINISHED' }),
  '',
].join('\n');

async function main() {
  if (!fs.existsSync(DIST)) {
    console.error('dist-web 不存在 ⇒ ⇒ 先跑 pnpm build:web');
    process.exit(2);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = loadPlaywright();
  const executablePath = resolveExecutable(chromium);
  const server = await serve(DIST, PORT);
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const shots = [];

  const newPage = async (seed) => {
    // ⚠️ **服务 Worker 必须掐掉** —— web 构建带 SW（src/sw.ts）
    // ⇒ ⇒ 它把探活那一跳接过去、回「503 offline」⇒ ⇒ 门永远开不了。
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      serviceWorkers: 'block',
    });
    if (seed) {
      await context.addInitScript((value) => {
        window.localStorage.setItem('prefrontal-conversation-storage', JSON.stringify(value));
      }, seed);
    }
    const page = await context.newPage();
    // ⚠️ **一条路由，按路径分派** —— Playwright 是「后注册的先赢」，
    // ⇒ ⇒ 宽的那条不能最后注册（否则会把 messages/recall 那一格也吃掉）。
    await page.route(
      (u) =>
        u.port !== String(PORT) ||
        u.pathname.startsWith('/api/') ||
        u.pathname.startsWith('/shadow/') ||
        u.pathname.startsWith('/.well-known/'),
      async (route, request) => {
        const url = new URL(request.url());
        const p = url.pathname;
        if (p.endsWith('/messages')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              items: CANONICAL,
              next_cursor: 'cur-1',
              prev_cursor: null,
              has_more: false,
              degraded_sources: [],
            }),
          });
          return;
        }
        if (p.endsWith('/recall')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              outcome: 'hits',
              hits: [
                {
                  message_id: 'm2',
                  session_id: 'sess-1',
                  role: 'assistant',
                  created_at: '2026-12-28T01:00:05Z',
                  seq: 2,
                  snippet: '昨天我们定了时间线的形态：入口即一条一直在的聊天。',
                },
              ],
              sources_used: ['hippocampus'],
              degraded_sources: [],
            }),
          });
          return;
        }
        if (p.includes('/ag-ui:stream')) {
          await route.fulfill({
            status: 200,
            contentType: 'text/event-stream',
            body: AGUI_SSE,
          });
          return;
        }
        // 其余（探活／状态面）⇒ ⇒ 一律答「好的」。
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'ok', addr: '127.0.0.1:0' }),
        });
      },
    );
    return { context, page };
  };

  const shoot = async (page, name) => {
    const file = path.join(OUT, name);
    await page.screenshot({ path: file, fullPage: false });
    shots.push(name);
    console.log('  📷 ' + name);
  };

  // ①② 连续时间线（**没有新建会话入口**）
  {
    const { context, page } = await newPage(SEED);
    await page.goto('http://127.0.0.1:' + PORT + '/chat', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="chat-timeline"]', { timeout: 15000 });
    await page.waitForSelector('[data-message-id="m3"]', { timeout: 15000 });
    const hasNew = await page.locator('[data-testid="conversation-new-button"]').count();
    const hasArchiveBox = await page.locator('[data-testid="conversation-archive-box-toggle"]').count();
    const hasSearch = await page.locator('input[placeholder*="searchPlaceholder"]').count();
    console.log('  新建会话入口数=' + hasNew + ' 归档箱数=' + hasArchiveBox + ' 搜索框数=' + hasSearch);
    await shoot(page, '01-continuous-timeline.png');

    // ③ 引用定位并高亮：发一句 ⇒ 引用条 ⇒ 点引用
    const input = page.locator('textarea[placeholder]').first();
    await input.fill('我们昨天聊了什么');
    await input.press('Enter');
    await page.waitForSelector('[data-testid="chat-recall-hit"]', { timeout: 15000 });
    await page.locator('[data-testid="chat-recall-hit"]').first().click();
    await page.waitForTimeout(600);
    await shoot(page, '02-citation-highlight.png');

    // ④ 多选态
    await page.locator('[data-testid="chat-timeline-selection-toggle"]').click();
    await page.waitForSelector('[data-testid="chat-timeline-select"]', { timeout: 10000 });
    await page.locator('[data-testid="chat-timeline-select"]').nth(1).click();
    await page.waitForTimeout(300);
    await shoot(page, '03-selection-mode.png');
    await context.close();
  }

  // ⑤ 空态（还没有聊天记录）
  {
    const { context, page } = await newPage(null);
    await page.goto('http://127.0.0.1:' + PORT + '/chat', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="chat-timeline-empty"]', { timeout: 15000 });
    await shoot(page, '04-empty-state.png');
    await context.close();
  }

  await browser.close();
  server.close();
  console.log('✔ 拍完 ' + shots.length + ' 张 ⇒ ' + OUT);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
