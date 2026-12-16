
const done = arguments[arguments.length - 1];
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  history.pushState({}, '', '/models'); window.dispatchEvent(new PopStateEvent('popstate'));
  await sleep(1400);
  const main = document.querySelector('main.flex-1');
  if (main) main.scrollTop = 260;
  await sleep(500);
  const out = {};
  const el = main || document.body;
  const s = getComputedStyle(el);
  out.standard = { scrollbarWidth: s.scrollbarWidth, scrollbarColor: s.scrollbarColor, overflowY: s.overflowY, gutter: el.offsetWidth - el.clientWidth };
  try {
    const ps = getComputedStyle(el, '::-webkit-scrollbar');
    const pt = getComputedStyle(el, '::-webkit-scrollbar-thumb');
    const pr = getComputedStyle(el, '::-webkit-scrollbar-track');
    out.pseudo = { width: ps.width, height: ps.height, thumbBg: pt.backgroundColor, thumbRadius: pt.borderRadius, thumbBorder: pt.border, trackBg: pr.backgroundColor };
  } catch (e) { out.pseudo = { error: String(e) }; }
  out.cssHasWebkitPseudo = [...document.styleSheets].some(ss => { try { return [...ss.cssRules].some(r => (r.cssText||'').includes('::-webkit-scrollbar')); } catch { return false; } });
  out.cssHasStandardScrollbar = [...document.styleSheets].some(ss => { try { return [...ss.cssRules].some(r => /scrollbar-width\s*:/.test(r.cssText||'')); } catch { return false; } });
  out.hasOverlayToken = getComputedStyle(document.documentElement).getPropertyValue('--shadow-overlay').trim();
  out.hasScrollbarToken = getComputedStyle(document.documentElement).getPropertyValue('--scrollbar-thumb').trim();
  done({ ok: true, value: out });
})().catch(e => done({ ok: false, error: String(e) }));
