
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const trig = document.querySelector('[data-testid="conversation-new-button"]');
  out.trigFound = !!trig;
  trig.click();
  await new Promise(r => setTimeout(r, 800));
  const cs = (e) => { const s = getComputedStyle(e); return {
    tag: e.tagName, role: e.getAttribute('role') || '', cls: String(e.className||'').slice(0,90),
    boxShadow: s.boxShadow, borderRadius: s.borderRadius, background: s.backgroundColor,
    position: s.position, zIndex: s.zIndex, overflowY: s.overflowY,
    rect: (r => ({x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)}))(e.getBoundingClientRect()),
  }; };
  const items = [...document.querySelectorAll('[role="menuitem"]')];
  out.itemCount = items.length;
  const visible = items.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  out.visibleItems = visible.length;
  out.firstVisibleText = visible[0] ? (visible[0].innerText||'').trim().slice(0,30) : null;
  // walk ancestors of a visible item
  out.ancestors = [];
  let e = visible[0];
  for (let i = 0; i < 7 && e; i++) { out.ancestors.push(cs(e)); e = e.parentElement; }
  // any element with a non-none box-shadow inside the overlay
  const shadowed = [...document.querySelectorAll('body *')].filter(n => {
    const s = getComputedStyle(n); if (s.boxShadow === 'none') return false;
    const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  }).slice(0, 12).map(cs);
  out.shadowedEls = shadowed;
  // theme vars as seen by the menu surface
  const surface = out.ancestors.find(a => a.boxShadow && a.boxShadow !== 'none');
  if (surface) {
    const el = visible[0];
    let s2 = el; while (s2 && getComputedStyle(s2).boxShadow === 'none') s2 = s2.parentElement;
    if (s2) {
      const sc = getComputedStyle(s2);
      out.surfaceVars = { shadowLow: sc.getPropertyValue('--shadow-low').trim(), shadowMed: sc.getPropertyValue('--shadow-med').trim(), shadowHigh: sc.getPropertyValue('--shadow-high').trim(), elevLg: sc.getPropertyValue('--shadow-elevation-lg').trim() };
      out.surfaceParentChain = [];
      let p = s2.parentElement;
      for (let i=0;i<3 && p;i++) { out.surfaceParentChain.push({tag:p.tagName, cls:String(p.className||'').slice(0,80), pos:getComputedStyle(p).position, z:getComputedStyle(p).zIndex}); p = p.parentElement; }
    }
  }
  out.pageBg = getComputedStyle(document.body).backgroundColor;
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
