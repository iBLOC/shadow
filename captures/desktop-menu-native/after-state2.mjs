// ⚠️ 「改后形态」的活体读数 —— 真机原生窗口（WebView2，tauri.localhost 原生源）里的 computed style。
//    ⚠️ 每个探针都必须包在 async IIFE 里：这个 eval 通道不吃**顶层 await**
//       （写成顶层 await ⇒ done() 永远不被调用 ⇒ 通道只能等到超时）。
//    用法：node captures/desktop-menu-native/after-state2.mjs
import { writeFileSync } from 'node:fs';

const EVAL = 'http://127.0.0.1:4445/wdio/eval';

async function ev(name, script) {
  const res = await fetch(EVAL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ script, window_label: 'main', timeout_ms: 45000 }),
  });
  const txt = await res.text();
  let parsed;
  try { parsed = JSON.parse(txt); } catch { parsed = { raw: txt }; }
  return { name, value: parsed?.value ?? parsed, error: parsed?.error };
}

const HEAD = [
  'const done = arguments[arguments.length - 1];',
  '(async () => {',
  '  const sleep = (ms) => new Promise(r => setTimeout(r, ms));',
  '  const rectOf = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };',
].join('\n');
const TAIL = ['})().catch((e) => done({ ok: false, error: String(e) }));'].join('\n');
const P = {};

P.theme = HEAD + [
  '  const s = getComputedStyle(document.documentElement);',
  '  const v = (n) => s.getPropertyValue(n).trim();',
  '  done({ ok: true, value: { href: location.href, ua: navigator.userAgent, theme: document.documentElement.getAttribute("data-theme"), rootClass: document.documentElement.className, vars: {',
  '    shadowOverlay: v("--shadow-overlay"), shadowOverlayEdge: v("--shadow-overlay-edge"), shadowOverlayEdgeWidth: v("--shadow-overlay-edge-width"),',
  '    elevSm: v("--shadow-elevation-sm"), elevMd: v("--shadow-elevation-md"), elevLg: v("--shadow-elevation-lg"),',
  '    sbWidth: v("--scrollbar-width"), sbRadius: v("--scrollbar-radius"), sbThumb: v("--scrollbar-thumb"), sbTrack: v("--scrollbar-track"), sbThumbHover: v("--scrollbar-thumb-hover"),',
  '  }, supportsSelector: CSS.supports("selector(::-webkit-scrollbar)"), supportsNotSelector: CSS.supports("not selector(::-webkit-scrollbar)") } });',
].join('\n') + TAIL;

P.astryxMenu = HEAD + [
  '  const trig = document.querySelector(\'[data-testid="conversation-new-button"]\');',
  '  if (!trig) { done({ ok: false, error: "NO-TRIGGER" }); return; }',
  '  trig.click();',
  '  await sleep(900);',
  '  const items = [...document.querySelectorAll(\'[role="menuitem"]\')].filter(e => e.getBoundingClientRect().width > 0);',
  '  const item = items[0];',
  '  let surface = item;',
  '  while (surface && getComputedStyle(surface).boxShadow === "none") surface = surface.parentElement;',
  '  const cs = getComputedStyle(surface);',
  '  const sc = getComputedStyle(surface);',
  '  done({ ok: true, value: {',
  '    triggerTestId: "conversation-new-button",',
  '    itemCount: items.length,',
  '    firstItemText: item ? (item.innerText || "").trim().slice(0, 24) : null,',
  '    surfaceTag: surface.tagName,',
  '    surfaceAstryxCls: String(surface.className || "").split(" ").filter(c => c.startsWith("astryx-")).join(" "),',
  '    surfaceClsHead: String(surface.className || "").slice(0, 120),',
  '    boxShadow: cs.boxShadow,',
  '    background: cs.backgroundColor,',
  '    borderRadius: cs.borderRadius,',
  '    rect: rectOf(surface),',
  '    overlayVarOnSurface: sc.getPropertyValue("--shadow-overlay").trim(),',
  '    insetEdge: sc.getPropertyValue("--shadow-overlay-edge").trim(),',
  '  } });',
].join('\n') + TAIL;

P.radixSelect = HEAD + [
  '  history.pushState({}, "", "/logs"); window.dispatchEvent(new PopStateEvent("popstate"));',
  '  await sleep(1600);',
  '  const combo = document.querySelector(\'[role="combobox"]\');',
  '  if (!combo) { done({ ok: false, error: "NO-COMBOBOX" }); return; }',
  '  const r = combo.getBoundingClientRect();',
  '  const opt = { bubbles: true, cancelable: true, clientX: r.x + 8, clientY: r.y + 8, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true };',
  '  combo.dispatchEvent(new PointerEvent("pointerdown", opt)); combo.dispatchEvent(new MouseEvent("mousedown", opt));',
  '  combo.dispatchEvent(new PointerEvent("pointerup", opt)); combo.dispatchEvent(new MouseEvent("mouseup", opt)); combo.click();',
  '  await sleep(900);',
  '  const list = document.querySelector(\'[role="listbox"]\');',
  '  if (!list) { done({ ok: false, error: "NO-LISTBOX" }); return; }',
  '  const cs = getComputedStyle(list);',
  '  done({ ok: true, value: {',
  '    route: location.pathname,',
  '    boxShadow: cs.boxShadow, background: cs.backgroundColor,',
  '    borderColor: cs.borderColor, borderWidth: cs.borderWidth, borderStyle: cs.borderStyle, borderRadius: cs.borderRadius,',
  '    contentCls: String(list.className || "").slice(0, 220),',
  '    rect: rectOf(list),',
  '    optionCount: list.querySelectorAll(\'[role="option"]\').length,',
  '  } });',
].join('\n') + TAIL;

P.scroller = HEAD + [
  '  const all = [...document.querySelectorAll("*")];',
  '  const scrollers = all.filter(e => { const s = getComputedStyle(e); return (s.overflowY === "auto" || s.overflowY === "scroll") && e.scrollHeight > e.clientHeight + 4; });',
  '  const rows = scrollers.slice(0, 5).map(e => { const s = getComputedStyle(e); return {',
  '    tag: e.tagName, cls: String(e.className || "").slice(0, 90),',
  '    overflowY: s.overflowY, scrollbarWidth: s.scrollbarWidth, scrollbarColor: s.scrollbarColor,',
  '    gutterPx: e.offsetWidth - e.clientWidth, clientW: e.clientWidth, offsetW: e.offsetWidth,',
  '    scrollH: e.scrollHeight, clientH: e.clientHeight, rect: rectOf(e),',
  '  }; });',
  '  done({ ok: true, value: { route: location.pathname, count: scrollers.length, rows } });',
].join('\n') + TAIL;

const out = {};
for (const [k, script] of Object.entries(P)) {
  try { const r = await ev(k, script); out[k] = r.error ? { error: r.error } : r.value; }
  catch (e) { out[k] = { error: String(e) }; }
}
writeFileSync('captures/desktop-menu-native/after-report.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
