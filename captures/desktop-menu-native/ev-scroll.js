
const done = arguments[arguments.length - 1];
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { routes: [], pseudo: null };
  const routes = ['/chat','/logs','/tasks','/providers','/models','/agents','/skills','/memory','/settings','/mcp','/flows','/documents','/identities'];
  for (const r of routes) {
    history.pushState({}, '', r); window.dispatchEvent(new PopStateEvent('popstate'));
    await sleep(1100);
    const scrollers = [...document.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 8; });
    out.routes.push({ route: r, path: location.pathname, count: scrollers.length,
      rows: scrollers.slice(0,3).map(e => { const s = getComputedStyle(e); return { tag: e.tagName, cls: String(e.className||'').slice(0,80), gutter: e.offsetWidth - e.clientWidth, clientW: e.clientWidth, scrollH: e.scrollHeight, clientH: e.clientHeight, sbWidth: s.scrollbarWidth, sbColor: s.scrollbarColor }; }) });
  }
  // 伪元素读数（Chromium 支持 getComputedStyle(el, '::-webkit-scrollbar')）
  const probe = document.querySelector('*');
  try {
    const ps = getComputedStyle(probe, '::-webkit-scrollbar');
    const pt = getComputedStyle(probe, '::-webkit-scrollbar-thumb');
    const pr = getComputedStyle(probe, '::-webkit-scrollbar-track');
    out.pseudo = { scrollbarWidth: ps.width, scrollbarHeight: ps.height, thumbBg: pt.backgroundColor, thumbBorderRadius: pt.borderRadius, trackBg: pr.backgroundColor };
  } catch (e) { out.pseudo = { error: String(e) }; }
  done({ ok: true, value: out });
})().catch(e => done({ ok: false, error: String(e) }));
