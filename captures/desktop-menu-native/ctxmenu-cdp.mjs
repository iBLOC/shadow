// 真右键探针：用 CDP 的 Input.dispatchMouseEvent(button=right) 在真机原生窗口里
// 触发**真**的 contextmenu（合成事件走的是另一条路，量出来的东西不算数）。
// 用法：node ctxmenu-cdp.mjs [--json]
import { writeFileSync } from 'node:fs';

const CDP = process.env.CDP_PORT || '9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  let targets = null;
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + CDP + '/json/list');
      const j = await r.json();
      const page = j.find((t) => t.type === 'page' && t.url.startsWith('http://tauri.localhost'));
      if (page) { targets = page; break; }
    } catch {}
    await sleep(1000);
  }
  if (!targets) throw new Error('CDP-NO-PAGE');
  const ws = new WebSocket(targets.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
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
  const cs = (e) => { const s = getComputedStyle(e); return {
    tag: e.tagName, role: e.getAttribute('role') || '', cls: String(e.className || '').slice(0, 160),
    boxShadow: s.boxShadow, bg: s.backgroundColor, radius: s.borderRadius, position: s.position, zIndex: s.zIndex,
    rect: (r => ({x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}))(e.getBoundingClientRect())
  }; };
  const out = {};
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const menus = [...document.querySelectorAll('[role="menu"]')].filter(visible);
  out.openMenus = menus.map(cs);
  const items = [...document.querySelectorAll('[role="menuitem"]')].filter(visible);
  out.menuItems = items.map(e => ({ text: (e.innerText || '').trim().slice(0, 40), cls: String(e.className || '').slice(0, 80) }));
  const shadowed = [...document.querySelectorAll('body *')].filter(n => {
    const s = getComputedStyle(n); if (s.boxShadow === 'none') return false; return visible(n);
  }).slice(0, 12).map(cs);
  out.shadowedEls = shadowed;
  // 菜单表面的祖先链（看它是不是在 portal 里）
  const surf = shadowed.find(x => x.bg && x.bg !== 'rgba(0, 0, 0, 0)');
  if (surf) {
    const el = [...document.querySelectorAll('body *')].find(n => { const s = getComputedStyle(n); if (s.boxShadow === 'none') return false; return visible(n) && s.backgroundColor !== 'rgba(0, 0, 0, 0)'; });
    if (el) {
      out.surfaceChain = [];
      let p = el;
      for (let i = 0; i < 5 && p; i++) {
        const s = getComputedStyle(p);
        out.surfaceChain.push({ tag: p.tagName, cls: String(p.className || '').slice(0, 90), pos: s.position, z: s.zIndex, popover: p.getAttribute('popover') || '' });
        p = p.parentElement;
      }
      const sc = getComputedStyle(el);
      out.surfaceVars = {
        shadowLow: sc.getPropertyValue('--shadow-low').trim(),
        shadowOverlay: sc.getPropertyValue('--shadow-overlay').trim(),
        elevLg: sc.getPropertyValue('--shadow-elevation-lg').trim(),
      };
    }
  }
  return out;
})()`;

const FIND = `(() => {
  const bubbles = [...document.querySelectorAll('div')].filter(e => /max-w-\\[80%\\]/.test(String(e.className || '')));
  if (!bubbles.length) return null;
  const b = bubbles[0];
  const r = b.getBoundingClientRect();
  return { x: Math.round(r.x + 40), y: Math.round(r.y + r.height / 2), count: bubbles.length, cls: String(b.className||'').slice(0,80) };
})()`;

const main = async () => {
  const { send, close } = await connect();
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result && r.result.value;
  };
  // 关掉可能开着的下拉菜单
  await ev(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true})); return 1; })()`);
  await sleep(600);
  const target = await ev(FIND);
  if (!target) { console.log(JSON.stringify({ error: 'NO-MESSAGE-BUBBLE' })); close(); process.exit(2); }
  // **真右键**：mousePressed / mouseReleased，button=right
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'right', buttons: 2, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'right', buttons: 0, clickCount: 1 });
  await sleep(1500);
  const reading = await ev(READ);
  console.log(JSON.stringify({ target, reading }, null, 2));
  close();
  process.exit(0);
};
main().catch((e) => { console.log('ERR ' + String(e)); process.exit(3); });
