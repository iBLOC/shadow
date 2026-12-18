/**
 * 三协议活体台架的**桥**（证据脚手架，不是产品代码）。
 *
 * ⚠️ 它站在桌面端与**真大脑**之间：
 *   · 默认把请求**原样代理**给回环上的真端脑（127.0.0.1:60091）；
 *   · 某些档位下它**替大脑**做两件事（沿用仓里 openui.protocolRate.live.test.ts 的同一口径）：
 *       ① 调**真模型**（~/.shadow/providers.json 里那枚）；
 *       ② 把模型的增量**翻成大脑形状的 AG-UI 帧**。
 *   · A2UI 那块面**永远来自真大脑**（真 HTTP + 真 SSE + 真任务表）⇒ ⇒ 逐字不假。
 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const BRAIN = 'http://127.0.0.1:60091';
const PORT = 60101;
const SHADOW_KEY = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\shadow.key', 'utf8').trim();
const ADMIN_TOKEN = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\admin.key', 'utf8').trim();

const state = { scenario: 'brain', captured: [], notes: [] };
function note(s) { state.notes.push(s); console.log('[bridge]', s); }

// ---- 真模型（凭据只读进内存，绝不打日志）----
function readProvider() {
  const raw = JSON.parse(readFileSync(join(homedir(), '.shadow', 'providers.json'), 'utf8'));
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.find((p) => p && typeof p.base_url === 'string' && typeof p.api_key === 'string' && p.api_key.length > 0);
}
const provider = readProvider();

async function* modelStream(userText) {
  const resp = await fetch(provider.base_url.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + provider.api_key },
    body: JSON.stringify({
      model: provider.selected_model,
      stream: true,
      messages: [{ role: 'user', content: userText }],
    }),
  });
  if (!resp.ok) throw new Error('model HTTP ' + resp.status + ' ' + (await resp.text().catch(() => '')));
  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (payload === '[DONE]') return;
      let obj; try { obj = JSON.parse(payload); } catch { continue; }
      const d = obj?.choices?.[0]?.delta?.content;
      if (typeof d === 'string' && d !== '') yield d;
    }
  }
}

// ---- 大脑形状的 AG-UI 帧 ----
const frame = (ev) => 'data:' + JSON.stringify(ev) + '\n\n';

// ---- 真大脑的 A2UI 面（真 HTTP + 真 SSE + 真任务表）----
async function realBrainActivity() {
  const conv = await (await fetch(BRAIN + '/shadow/v1/conversations', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shadow-Key': SHADOW_KEY }, body: '{}',
  })).json();
  const resp = await fetch(BRAIN + '/shadow/v1/conversations/' + encodeURIComponent(conv.id) + '/ag-ui:stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shadow-Key': SHADOW_KEY },
    body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: 'a2ui:tasks' }] }] }),
  });
  const raw = await resp.text();
  const frames = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => { try { return JSON.parse(l.slice(5).trim()); } catch { return null; } }).filter(Boolean);
  const act = frames.find((f) => f.type === 'ACTIVITY_SNAPSHOT');
  return { activity: act, allFrames: frames, conversationId: conv.id };
}

function userTextOf(body) {
  const msgs = body?.messages ?? [];
  const last = msgs[msgs.length - 1];
  const c = last?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p) => (p && p.type === 'text' ? p.text : '')).filter(Boolean).join('\n');
  return '';
}

async function proxy(req, res, bodyBuf) {
  const target = BRAIN + req.url;
  const headers = { ...req.headers };
  delete headers['host'];
  delete headers['content-length'];
  headers['x-shadow-key'] = SHADOW_KEY;
  // ⚠️ **/a2a 在 admin 门后面** —— 桌面端在 web 形态拿不到 admin token
  //   ⇒ ⇒ 这一档由桥替它递（真 token 在桥手里，只递请求头，不落日志）。
  if (req.url.includes('/a2a')) headers['x-admin-token'] = ADMIN_TOKEN;
  else if (headers['x-admin-token']) headers['x-admin-token'] = ADMIN_TOKEN;
  const r = await fetch(target, {
    method: req.method, headers,
    ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body: bodyBuf }),
  });
  const out = {};
  r.headers.forEach((v, k) => { if (k !== 'content-encoding' && k !== 'content-length') out[k] = v; });
  res.writeHead(r.status, out);
  // ⚠️ **只有 HEAD 没有体** —— GET 有体（早先这里把 GET 也当无体 ⇒ ⇒ 体丢了）。
  if (req.method === 'HEAD') { res.end(); return; }
  const buf = Buffer.from(await r.arrayBuffer());
  res.end(buf);
}

const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const bodyBuf = Buffer.concat(chunks);
  const url = new URL(req.url, 'http://127.0.0.1:' + PORT);

  if (url.pathname === '/__control/scenario') {
    state.scenario = (bodyBuf.toString('utf8') || 'brain').trim();
    state.captured = [];
    note('scenario => ' + state.scenario);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, scenario: state.scenario }));
    return;
  }
  if (url.pathname === '/__control/state') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(state, null, 2));
    return;
  }
  if (url.pathname === '/__control/reset') {
    state.captured = []; state.notes = [];
    res.writeHead(200); res.end('{"ok":true}');
    return;
  }

  // ⚠️ **预检**：浏览器发 POST ＋ 自定义头 ⇒ ⇒ 先来一个 OPTIONS ⇒ ⇒ 不答它 ⇒ ⇒ 「Failed to fetch」。
  const origin = req.headers['origin'] || '*';
  const cors = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*',
    'Access-Control-Expose-Headers': '*',
    'Access-Control-Max-Age': '600',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  const isAgui = /\/ag-ui:stream$/.test(url.pathname);
  if (isAgui && state.scenario !== 'brain') {
    let body = null;
    try { body = JSON.parse(bodyBuf.toString('utf8')); } catch {}
    state.captured.push(body);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...cors });
    const send = (ev) => res.write(frame(ev));
    try {
      const userText = userTextOf(body);
      const runId = 'bridge-' + Date.now();
      send({ type: 'RUN_STARTED', threadId: 'bridge-thread', runId, protocolVersion: '1.0' });

      let programText = '';
      // ⚠️ **续轮判定**：AG-UI 的工具闭环是「下一次请求带回去」⇒ ⇒ 请求里出现 tool 角色的消息
      //   ⇒ ⇒ 这一发是**续轮** ⇒ ⇒ 答一句收口。
      const isContinuation = (body?.messages ?? []).some((m) => m && m.role === 'tool');
      if (state.scenario === 'a2ui-tool') {
        if (!isContinuation) {
          send({ type: 'TOOL_CALL_START', toolCallId: 'tc-1', toolCallName: 'show_a2ui_surface' });
          send({ type: 'TOOL_CALL_ARGS', toolCallId: 'tc-1', delta: '{"view":"tasks"}' });
          send({ type: 'TOOL_CALL_END', toolCallId: 'tc-1' });
          send({ type: 'RUN_FINISHED', threadId: 'bridge-thread', runId });
          res.end();
          return;
        }
        send({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' });
        send({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: '任务看板已经画在上面了。' });
        send({ type: 'TEXT_MESSAGE_END', messageId: 'm1' });
        send({ type: 'RUN_FINISHED', threadId: 'bridge-thread', runId });
        res.end();
        return;
      }
      if (state.scenario === 'openui' || state.scenario === 'three') {
        send({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' });
        for await (const d of modelStream(userText)) {
          programText += d;
          send({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: d });
        }
        send({ type: 'TEXT_MESSAGE_END', messageId: 'm1' });
      } else if (state.scenario === 'openui-fenced') {
        // ⚠️ **模型把程序包在 markdown 围栏里**（很常见的一种写法）⇒ ⇒ 测「第一行必须是 root =」那一格。
        programText = '```lang\nroot = TaskCard("围栏里的程序", null, "in_progress", "high")\n```';
        send({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' });
        send({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: programText });
        send({ type: 'TEXT_MESSAGE_END', messageId: 'm1' });
      } else if (state.scenario === 'openui-broken') {
        programText = 'root = TaskCard("断掉的程序", null, "not_a_status")';
        send({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' });
        send({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: programText });
        send({ type: 'TEXT_MESSAGE_END', messageId: 'm1' });
      } else if (state.scenario === 'unknown-event') {
        send({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' });
        send({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: '普通回复（这一轮里还夹着一个客户端不认识的 AG-UI 事件）' });
        send({ type: 'TEXT_MESSAGE_END', messageId: 'm1' });
        send({ type: 'SOME_FUTURE_EVENT', payload: { hello: 'world' } });
      }

      if (state.scenario === 'a2ui-unknown') {
        // ⚠️ **客户端不认识的组件类型** ⇒ ⇒ 官方 SDK 不画 ⇒ ⇒ 客户端要补占位。
        const real = await realBrainActivity();
        if (real.activity) {
          const activity = JSON.parse(JSON.stringify(real.activity));
          const comps = activity.content[0].createSurface.components;
          comps.push({
            id: 'chart0', component: 'FancyTrendChart', '@catalogId': 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
            title: '一个客户端不认识的组件', series: [1, 2, 3],
          });
          // ⚠️ **必须挂在 root 的 children 上** ⇒ ⇒ 否则官方 SDK 判「孤儿」⇒ ⇒ 整条拒。
          const root = comps.find((c) => c.id === 'root');
          if (root && Array.isArray(root.children)) root.children.push('chart0');
          send(activity);
        }
      }

      if (state.scenario === 'three' || state.scenario === 'a2ui-broken') {
        const real = await realBrainActivity();
        let activity = real.activity;
        if (state.scenario === 'a2ui-broken') {
          activity = JSON.parse(JSON.stringify(real.activity));
          activity.content[0].createSurface.components.forEach((c) => { if (c.component === 'TaskCard') c.id = 'task-0'; });
        }
        if (activity) send(activity);
      }

      if (state.scenario === 'three') {
        // ⚠️ **叶区工具结果的形状**（跨端契约，src/lib/agui/lobeToolResult.ts）：
        //    value.result 是**一串 JSON** ⇒ 成功 ⇒ {"ok":true,"output":…}
        send({
          type: 'CUSTOM', name: 'encephalon_tool_result',
          value: {
            agent: 'prefrontal',
            name: 'task_board_read',
            result: JSON.stringify({ ok: true, output: { tasks: 1, source: 'real-brain-task-table' } }),
            toolCallId: 'lobe-1',
          },
        });
      }

      send({ type: 'RUN_FINISHED', threadId: 'bridge-thread', runId });
      res.end();
    } catch (e) {
      note('scenario error: ' + String(e));
      send({ type: 'RUN_ERROR', message: String(e && e.message ? e.message : e), metadata: { runId } });
      res.end();
    }
    return;
  }

  if (isAgui) {
    // 'brain' 档：**原样代理**真大脑的流。
    const target = BRAIN + req.url;
    const headers = { ...req.headers }; delete headers['host']; delete headers['content-length'];
    headers['x-shadow-key'] = SHADOW_KEY;
    const r = await fetch(target, { method: req.method, headers, body: bodyBuf });
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'text/event-stream', ...cors });
    const reader = r.body.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; res.write(Buffer.from(value)); }
    res.end();
    return;
  }

  try { await proxy(req, res, bodyBuf); }
  catch (e) { res.writeHead(502); res.end(String(e)); }
});

server.listen(PORT, '127.0.0.1', () => console.log('[bridge] listening on 127.0.0.1:' + PORT));
