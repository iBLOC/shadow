#!/usr/bin/env node
/**
 * 菜单宽度普查用的**替身大脑** —— 只答「让页面能渲染」的那几个面。
 *
 * ## 为什么需要它
 * 桌面端有一道「等大脑就绪」的门 ⇒ ⇒ 大脑没起来时**页面根本不渲染**
 * ⇒ ⇒ 真浏览器里量不到任何菜单（量到的是启动屏）。
 * ⇒ ⇒ 这里起一个最小替身：答探活面 + 身份面 + 会话面 ⇒ ⇒ 页面渲染 ⇒ ⇒ 菜单能量。
 *
 * ⚠️ **它必须让每一个请求都成功** —— dev 形态下装了一个 fetch 拦截器
 *   （src/lib/httpInterceptor.ts）⇒ ⇒ 任何非 2xx 都会弹**全局错误对话框**
 *   ⇒ ⇒ 那道对话框的遮罩会挡住所有点击 ⇒ ⇒ 量不了菜单。
 *   ⇒ ⇒ 所以：未知的路径一律回 **200**（而不是 404）。
 *
 * ⚠️ **模型面故意回 401** —— 前端据此判「问不到」而不是「没配」
 *   ⇒ ⇒ 不会把用户踢去引导页（那也会挡住页面）。
 *
 * 用法：node scripts/stub-brain-menu-census.mjs --port=8731
 */
import http from 'node:http';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)];
  }),
);
const PORT = Number(args.port || 8731);

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
}

function sendJson(res, status, obj) {
  cors(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

/** 一条带两条消息的会话 ⇒ ⇒ 右键菜单有触发区（消息气泡）。 */
const conversations = [
  {
    id: 'census-conv-1',
    title: '宽度普查会话',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    archived: false,
    messages: [
      { id: 'm1', role: 'user', content: '这是一条用于宽度普查的用户消息', created_at: new Date().toISOString() },
      { id: 'm2', role: 'assistant', content: '这是一条用于宽度普查的助手消息', created_at: new Date().toISOString() },
    ],
  },
];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;

  if (req.method === 'OPTIONS') {
    cors(res);
    res.writeHead(204);
    res.end();
    return;
  }
  req.on('data', () => {});
  req.on('end', () => {
    // 探活面（web 形态）⇒ 200 ⇒ ⇒ 门放行。
    if (p === '/.well-known/agent.json') {
      sendJson(res, 200, { name: 'shadow-census-stub', version: '0.0.0' });
      return;
    }
    // 身份面 ⇒ 200（未识别 ⇒ 兜底租户）。
    if (p === '/shadow/v1/identity') {
      sendJson(res, 200, { identified: false, principal: null, persona: null, device: null });
      return;
    }
    // 会话面 ⇒ 一条带消息的会话（右键菜单要有触发区）。
    if (p === '/shadow/v1/conversations' && req.method === 'GET') {
      sendJson(res, 200, conversations);
      return;
    }
    // 模型面 ⇒ 200 + 空形状（「问到了，确实是空的」）。
    // ⚠️ **必须 200**：dev 形态的 fetch 拦截器会把任何非 2xx 弹成
    //   **全局错误对话框** ⇒ ⇒ 它的遮罩会挡住所有点击 ⇒ ⇒ 量不了菜单。
    // ⚠️ 空形状的语义是「没配模型」⇒ ⇒ 前端**不踢引导页**（2026-12-13 起）。
    if (p === '/models/providers') {
      sendJson(res, 200, []);
      return;
    }
    if (p === '/v1/models') {
      sendJson(res, 200, { data: [] });
      return;
    }
    // ⚠️ **形状要对** —— 有些面被前端当**数组**读 ⇒ ⇒ 回 {} 会让页面崩
    //   （崩了的页面量不到菜单）⇒ ⇒ 这些面一律回空数组。
    // ⚠️ **agents 面是对象**（不是数组）—— {encephalon:{…}, agents:[]}。
    if (p === '/shadow/v1/agents') {
      sendJson(res, 200, {
        encephalon: { id: 'census-brain', instance_name: 'census', default_agent: 'shadow' },
        agents: [],
      });
      return;
    }
    const LIST_PATHS = [
      '/api/flows',
      '/api/encephalon/admin/agents/installed',
      '/api/encephalon/mcp/agents',
    ];
    if (LIST_PATHS.some((lp) => p === lp || p.startsWith(lp + '/'))) {
      sendJson(res, 200, []);
      return;
    }
    // 会话列表（另一个面：归档箱）。
    if (p === '/shadow/v1/conversations/archived') {
      sendJson(res, 200, []);
      return;
    }
    // 其余一律 200（不许 404 ⇒ ⇒ 否则会弹全局错误对话框挡住菜单）。
    sendJson(res, 200, {});
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[stub-brain] listening on http://127.0.0.1:' + PORT);
});
