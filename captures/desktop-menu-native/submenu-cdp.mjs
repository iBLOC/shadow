// 子菜单浮出层探针：在真机原生窗口里打开探针页 ⇒ ⇒ 右键开菜单 ⇒ ⇒ 悬停子菜单行
// ⇒ ⇒ 读**浮出层那层表面**的 computed box-shadow。
import { writeFileSync } from 'node:fs';

const CDP = process.env.CDP_PORT || '9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  let target = null;
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + CDP + '/json/list');
      const j = await r.json();
      const page = j.find((t) => t.type === 'page');
      if (page) { target = page; break; }
    } catch {}
    await sleep(1000);
  }
  if (!target) throw new Error('CDP-NO-PAGE');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let seq = 0; const pending = new Map();
  ws.addEventListener('message', (ev) => {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    }
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
  return { send, close: () => ws.close() };
}

const READ = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const out = {};
  const menus = [...document.querySelectorAll('[role="menu"]')].filter(vis);
  out.menuSurfaces = menus.map(e => ({
    cls: String(e.className || '').slice(-60),
    testid: e.getAttribute('data-testid') || '',
    boxShadow: getComputedStyle(e).boxShadow,
    bg: getComputedStyle(e).backgroundColor,
    rect: (r => ({x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}))(e.getBoundingClientRect()),
  }));
  const sub = [...document.querySelectorAll('[data-testid="shadow-menu-submenu"]')].filter(vis);
  out.submenuSurfaces = sub.map(e => ({
    cls: String(e.className || '').slice(0, 120),
    boxShadow: getComputedStyle(e).boxShadow,
    bg: getComputedStyle(e).backgroundColor,
    rect: (r => ({x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}))(e.getBoundingClientRect()),
  }));
  out.rows = [...document.querySelectorAll('[role="menuitem"]')].filter(vis).map(e => (e.innerText || '').trim().slice(0, 30));
  return out;
})()`;

const main = async () => {
  const { send, close } = await connect();
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result && r.result.value;
  };
  // ---- ① 导航到探针页（同源 ⇒ 不动 ACL） ----
  await send('Page.enable');
  await send('Page.navigate', { url: process.argv[2] || 'http://tauri.localhost/probe/index.html' });
  await sleep(3000);
  const title = await ev('document.title + " | " + location.href');
  // ---- ② 真右键开右键菜单 ----
  const trig = await ev(`(() => { const e = document.querySelector('[data-testid="probe-ctx-trigger"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) }; })()`);
  if (!trig) { console.log(JSON.stringify({ error: 'NO-TRIGGER', title })); close(); process.exit(2); }
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: trig.x, y: trig.y, button: 'right', buttons: 2, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: trig.x, y: trig.y, button: 'right', buttons: 0, clickCount: 1 });
  await sleep(1200);
  const afterOpen = await ev(READ);
  // ---- ③ 悬停子菜单行（astryx 的子菜单是悬停/点击开） ----
  const row = await ev(`(() => { const rows = [...document.querySelectorAll('[role="menuitem"]')].filter(e => { const r = e.getBoundingClientRect(); return r.width>0&&r.height>0; }); const t = rows.find(e => (e.innerText||'').indexOf('子菜单') >= 0); if (!t) return null; const r = t.getBoundingClientRect(); return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) }; })()`);
  if (row) {
    // ⚠️ **先挪开再移过去** —— 指针已经在那一格时，浏览器不会再发 mouseover
    //   ⇒ ⇒ 子菜单就永远开不了（这是「改前」那一遍量不到浮出层的原因）。
    let read2 = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 40, y: 40, buttons: 0 });
      await sleep(350);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: row.x - 30, y: row.y, buttons: 0 });
      await sleep(250);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: row.x, y: row.y, buttons: 0 });
      await sleep(1200);
      read2 = await ev(READ);
      // 浮出层开没开：看**菜单表面数**（改前那版没有 testid 钩子 ⇒ 只能数层数）
      if (read2.menuSurfaces.length > 1 || read2.submenuSurfaces.length) break;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: row.x, y: row.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: row.x, y: row.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(1200);
      read2 = await ev(READ);
      if (read2.menuSurfaces.length > 1 || read2.submenuSurfaces.length) break;
    }
    console.log(JSON.stringify({ title, trig, row, afterOpen, afterHover: read2 }, null, 2));
  } else {
    console.log(JSON.stringify({ title, trig, row, afterOpen, error: 'NO-SUBMENU-ROW' }, null, 2));
  }
  close();
  process.exit(0);
};
main().catch((e) => { console.log('ERR ' + String(e)); process.exit(3); });
