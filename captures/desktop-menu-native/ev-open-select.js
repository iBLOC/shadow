
const done = arguments[arguments.length - 1];
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  history.pushState({}, '', '/logs'); window.dispatchEvent(new PopStateEvent('popstate'));
  await sleep(1600);
  const combo = document.querySelector('[role="combobox"]');
  if (!combo) { done({ ok: false, error: 'NO-COMBOBOX' }); return; }
  const r = combo.getBoundingClientRect();
  const opt = { bubbles: true, cancelable: true, clientX: r.x + 8, clientY: r.y + 8, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  combo.dispatchEvent(new PointerEvent('pointerdown', opt)); combo.dispatchEvent(new MouseEvent('mousedown', opt));
  combo.dispatchEvent(new PointerEvent('pointerup', opt)); combo.dispatchEvent(new MouseEvent('mouseup', opt)); combo.click();
  await sleep(1000);
  const list = document.querySelector('[role="listbox"]');
  const cs = list ? getComputedStyle(list) : null;
  done({ ok: true, value: { open: !!list, boxShadow: cs ? cs.boxShadow : null, borderWidth: cs ? cs.borderWidth : null, borderColor: cs ? cs.borderColor : null, cls: list ? String(list.className).slice(0,200) : null, rect: list ? (rr => ({x: Math.round(rr.x), y: Math.round(rr.y), w: Math.round(rr.width), h: Math.round(rr.height)}))(list.getBoundingClientRect()) : null, overlay: getComputedStyle(document.documentElement).getPropertyValue('--shadow-overlay').trim() } });
})().catch(e => done({ ok: false, error: String(e) }));
