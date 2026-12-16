// ⚠️ 「改后形态」的活体读数 —— 真机原生窗口（WebView2）里的 computed style
//    用法：node captures/desktop-menu-native/after-state.mjs   （需先起原生窗口）
import { writeFileSync } from 'node:fs';

const EVAL = 'http://127.0.0.1:4445/wdio/eval';

async function ev(name, script) {
  const res = await fetch(EVAL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ script, window_label: 'main', timeout_ms: 60000 }),
  });
  const txt = await res.text();
  let parsed;
  try { parsed = JSON.parse(txt); } catch { parsed = { raw: txt }; }
  return { name, value: parsed?.value ?? parsed };
}

const PRELUDE = [
  'const done = arguments[arguments.length - 1];',
  'const sleep = (ms) => new Promise(r => setTimeout(r, ms));',
  'const cs = (e) => { const s = getComputedStyle(e); return { boxShadow: s.boxShadow, background: s.backgroundColor, borderColor: s.borderColor, borderWidth: s.borderWidth, borderRadius: s.borderRadius, scrollbarWidth: s.scrollbarWidth, scrollbarColor: s.scrollbarColor, position: s.position }; };',
  'const report = (o) => done({ ok: true, value: o });',
  'const fail = (e) => done({ ok: false, error: String(e) });',
  'try {',
].join('\n');

const P = {};

P.theme = PRELUDE + [
  'const root = document.documentElement;',
  'const s = getComputedStyle(root);',
  'const v = (n) => s.getPropertyValue(n).trim();',
  'report({ href: location.href, theme: root.getAttribute(\'data-theme\'), rootClass: root.className, vars: {',
  '  shadowOverlay: v(\'--shadow-overlay\'), shadowOverlayEdge: v(\'--shadow-overlay-edge\'), shadowOverlayEdgeWidth: v(\'--shadow-overlay-edge-width\'),',
  '  elevLg: v(\'--shadow-elevation-lg\'), sbWidth: v(\'--scrollbar-width\'), sbRadius: v(\'--scrollbar-radius\'), sbThumb: v(\'--scrollbar-thumb\'), sbTrack: v(\'--scrollbar-track\'), sbThumbHover: v(\'--scrollbar-thumb-hover\'),',
  '}, supportsSelector: CSS.supports(\'selector(::-webkit-scrollbar)\'), supportsNotSelector: CSS.supports(\'not selector(::-webkit-scrollbar)\') });',
  '} catch (e) { fail(e); }',
].join('\n');

P.astryxMenu = PRELUDE + [
  'const trig = document.querySelector(\'[data-testid="conversation-new-button"]\');',
  'trig.click();',
  'await sleep(900);',
  'const item = [...document.querySelectorAll(\'[role="menuitem"]\')].find(e => e.getBoundingClientRect().width > 0);',
  'let surface = item; while (surface && getComputedStyle(surface).boxShadow === \'none\') surface = surface.parentElement;',
  'const r = surface.getBoundingClientRect();',
  'report({',
  '  menuItemText: item ? (item.innerText || \'\').trim().slice(0, 20) : null,',
  '  surfaceCls: String(surface.className || \'\').split(\' \').filter(c => c.startsWith(\'astryx-\')).join(\' \'),',
  '  boxShadow: getComputedStyle(surface).boxShadow,',
  '  background: getComputedStyle(surface).backgroundColor,',
  '  borderRadius: getComputedStyle(surface).borderRadius,',
  '  rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },',
  '  varsOnSurface: { overlay: getComputedStyle(surface).getPropertyValue(\'--shadow-overlay\').trim() },',
  '});',
  '} catch (e) { fail(e); }',
].join('\n');

P.radixSelect = PRELUDE + [
  'history.pushState({}, \'\', \'/logs\'); window.dispatchEvent(new PopStateEvent(\'popstate\'));',
  'await sleep(1400);',
  'const combo = document.querySelector(\'[role="combobox"]\');',
  'const rect = combo.getBoundingClientRect();',
  'const opt = { bubbles: true, cancelable: true, clientX: rect.x + 8, clientY: rect.y + 8, button: 0, pointerId: 1, pointerType: \'mouse\', isPrimary: true };',
  'combo.dispatchEvent(new PointerEvent(\'pointerdown\', opt)); combo.dispatchEvent(new MouseEvent(\'mousedown\', opt)); combo.dispatchEvent(new PointerEvent(\'pointerup\', opt)); combo.dispatchEvent(new MouseEvent(\'mouseup\', opt)); combo.click();',
  'await sleep(800);',
  'const list = document.querySelector(\'[role="listbox"]\');',
  'const rr = list.getBoundingClientRect();',
  'report({',
  '  found: !!list,',
  '  boxShadow: getComputedStyle(list).boxShadow,',
  '  background: getComputedStyle(list).backgroundColor,',
  '  borderColor: getComputedStyle(list).borderColor,',
  '  borderWidth: getComputedStyle(list).borderWidth,',
  '  borderRadius: getComputedStyle(list).borderRadius,',
  '  rect: { x: Math.round(rr.x), y: Math.round(rr.y), w: Math.round(rr.width), h: Math.round(rr.height) },',
  '  optionCount: list.querySelectorAll(\'[role="option"]\').length,',
  '});',
  '} catch (e) { fail(e); }',
].join('\n');

P.scroller = PRELUDE + [
  'const scrollers = [...document.querySelectorAll(\'*\')].filter(e => { const s = getComputedStyle(e); return (s.overflowY === \'auto\' || s.overflowY === \'scroll\') && e.scrollHeight > e.clientHeight + 4; });',
  'report({ count: scrollers.length, first: scrollers.slice(0, 3).map(e => { const s = getComputedStyle(e); return { cls: String(e.className || \'\').slice(0, 70), scrollbarWidth: s.scrollbarWidth, scrollbarColor: s.scrollbarColor, gutterPx: e.offsetWidth - e.clientWidth, clientW: e.clientWidth, offsetW: e.offsetWidth, scrollH: e.scrollHeight, clientH: e.clientHeight }; }) });',
  '} catch (e) { fail(e); }',
].join('\n');

const out = {};
for (const [k, script] of Object.entries(P)) {
  try { out[k] = (await ev(k, script)).value; } catch (e) { out[k] = { error: String(e) }; }
}
out.ua = await ev('ua', PRELUDE + 'report({ ua: navigator.userAgent });').then(r => r.value).catch(e => ({ error: String(e) }));
writeFileSync('captures/desktop-menu-native/after-report.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
