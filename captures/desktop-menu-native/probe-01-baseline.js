
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const root = document.documentElement;
  out.href = location.href;
  out.themeAttr = root.getAttribute('data-astryx-theme');
  out.dataTheme = root.getAttribute('data-theme');
  out.rootClass = root.className;
  out.bodyClass = document.body.className;
  const cs = getComputedStyle(root);
  const v = (n) => cs.getPropertyValue(n).trim();
  out.rootVars = {
    shadowLow: v('--shadow-low'), shadowMed: v('--shadow-med'), shadowHigh: v('--shadow-high'),
    elevSm: v('--shadow-elevation-sm'), elevMd: v('--shadow-elevation-md'), elevLg: v('--shadow-elevation-lg'),
    sbWidth: v('--scrollbar-width'), sbThumb: v('--scrollbar-thumb'), sbTrack: v('--scrollbar-track'),
    sbThumbHover: v('--scrollbar-thumb-hover'), sbRadius: v('--scrollbar-radius'),
  };
  const styles = [...document.querySelectorAll('style')];
  out.styleCount = styles.length;
  out.themeStyles = styles.filter(s => (s.textContent||'').includes('--shadow-low')).map(s => ({
    attrs: [...s.attributes].map(a=>a.name+'='+a.value).join(' '),
    text: (s.textContent||'').slice(0, 1200),
  }));
  out.bodyText = (document.body.innerText||'').slice(0, 300);
  out.headChildTags = [...document.head.children].map(e => e.tagName + (e.id ? '#'+e.id : ''));
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
