
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const desc = (el) => el ? {
    tag: el.tagName,
    text: (el.innerText||el.textContent||'').trim().slice(0,40),
    cls: (el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className||'')).slice(0,160),
    attrs: [...el.attributes].map(a=>a.name+'='+String(a.value).slice(0,70)).join(' | ').slice(0,300),
    aria: el.getAttribute('aria-label') || el.getAttribute('aria-haspopup') || el.getAttribute('data-state') || '',
  } : null;
  const buttons = [...document.querySelectorAll('button,[role="button"],[role="menuitem"],[data-astryx-component]')];
  out.buttons = buttons.slice(0, 40).map(desc);
  out.buttonCount = buttons.length;
  // scrollers
  const scrollers = [...document.querySelectorAll('*')].filter(e => {
    const s = getComputedStyle(e);
    return (s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 4;
  }).slice(0, 6);
  out.scrollers = scrollers.map(e => {
    const s = getComputedStyle(e);
    return { cls: String(e.className||'').slice(0,120), scrollbarWidth: s.scrollbarWidth, scrollbarColor: s.scrollbarColor,
             gutter: e.offsetWidth - e.clientWidth, clientW: e.clientWidth, offsetW: e.offsetWidth,
             scrollH: e.scrollHeight, clientH: e.clientHeight, overflowY: s.overflowY };
  });
  out.scrollerCount = scrollers.length;
  // any element with our scrollbar token applied?
  const anyEl = document.querySelector('div');
  const s2 = getComputedStyle(anyEl);
  out.anyElScrollbar = { scrollbarWidth: s2.scrollbarWidth, scrollbarColor: s2.scrollbarColor };
  out.bodyBg = getComputedStyle(document.body).backgroundColor;
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
