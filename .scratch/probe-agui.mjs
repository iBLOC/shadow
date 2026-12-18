import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'http://127.0.0.1:60091';
const KEY = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\shadow.key', 'utf8').trim();
const ADMIN = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\admin.key', 'utf8').trim();

async function jfetch(path, init) {
  const r = await fetch(BASE + path, init);
  const t = await r.text();
  if (!r.ok) throw new Error(path + ' -> HTTP ' + r.status + ' ' + t.slice(0, 400));
  return t ? JSON.parse(t) : null;
}

// 1) 种一条真任务
const title = '活体联调探针 ' + Date.now();
const task = await jfetch('/api/encephalon/tasks', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN },
  body: JSON.stringify({ title, description: '本周进展汇总', priority: 'high', tags: ['three-protocols'] }),
});
await jfetch('/api/encephalon/tasks/' + encodeURIComponent(task.id) + '/status', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Admin-Token': ADMIN },
  body: JSON.stringify({ status: 'InProgress' }),
});

// 2) 建会话
const conv = await jfetch('/shadow/v1/conversations', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Shadow-Key': KEY },
  body: JSON.stringify({}),
});

// 3) 真 AG-UI 流（抓全部帧）
const resp = await fetch(BASE + '/shadow/v1/conversations/' + encodeURIComponent(conv.id) + '/ag-ui:stream', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Shadow-Key': KEY },
  body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: 'a2ui:tasks' }] }] }),
});
const raw = await resp.text();
const frames = raw.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim());
mkdirSync(join(process.cwd()), { recursive: true });
writeFileSync(join(process.cwd(), 'probe-frames.txt'), raw, 'utf8');
const out = { conversationId: conv.id, taskId: task.id, taskTitle: title, status: resp.status, frames: frames.map(f => { try { return JSON.parse(f); } catch { return { __unparsed: f }; } }) };
writeFileSync(join(process.cwd(), 'probe-frames.json'), JSON.stringify(out, null, 2), 'utf8');
console.log('frames:', frames.length);
for (const f of out.frames) {
  console.log(' -', f.type, f.activityType || f.name || '', JSON.stringify(f.content ?? f.delta ?? '').slice(0, 200));
}
