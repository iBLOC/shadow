
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const nav = async (p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); await sleep(1200); };
  const openSelect = async (el) => {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, clientX: r.x + 10, clientY: r.y + 10, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
    await sleep(700);
  };
  const measureSel = () => {
    const list = document.querySelector('[role="listbox"]');
    if (!list) return { found: false };
    const s = getComputedStyle(list);
    const vp = list.parentElement;
    const sv = getComputedStyle(vp);
    const r = list.getBoundingClientRect();
    return {
      found: true,
      boxShadow: s.boxShadow, background: s.backgroundColor, border: s.border, borderRadius: s.borderRadius,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      contentCls: String(list.className||'').slice(0,200),
      parentCls: String(vp.className||'').slice(0,200),
      vpOverflowY: sv.overflowY, vpScrollbarWidth: sv.scrollbarWidth, vpScrollbarColor: sv.scrollbarColor,
      vpGutter: vp.offsetWidth - vp.clientWidth, vpScrollH: vp.scrollHeight, vpClientH: vp.clientHeight,
      portalParent: vp.parentElement ? String(vp.parentElement.className||'').slice(0,120) : null,
      itemCount: list.querySelectorAll('[role="option"]').length,
    };
  };
  for (const route of ['/logs', '/memory', '/settings']) {
    await nav(route);
    out[route] = { href: location.pathname, title: (document.body.innerText||'').slice(0,120) };
    const combos = [...document.querySelectorAll('[role="combobox"]')];
    out[route].combos = combos.map(c => ({ text: (c.innerText||'').trim().slice(0,30), cls: String(c.className||'').slice(0,80), rect: (r=>({x:Math.round(r.x),y:Math.round(r.y)}))(c.getBoundingClientRect()) }));
    if (combos.length) {
      await openSelect(combos[0]);
      out[route].select = measureSel();
    }
  }
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
