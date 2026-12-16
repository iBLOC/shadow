const done = arguments[arguments.length - 1];
const s = getComputedStyle(document.documentElement);
const v = (n) => s.getPropertyValue(n).trim();
done({ ok: true, value: {
  origin: location.origin,
  href: location.href,
  ua: navigator.userAgent,
  overlay: v('--shadow-overlay'),
  edge: v('--shadow-overlay-edge'),
  sbThumb: v('--scrollbar-thumb'),
  sbWidth: v('--scrollbar-width'),
  supportsWebkitPseudo: CSS.supports('selector(::-webkit-scrollbar)'),
  scripts: [...document.querySelectorAll('script[src]')].map(x => x.getAttribute('src')).slice(0, 6),
  styles: [...document.querySelectorAll('link[rel="stylesheet"]')].map(x => x.getAttribute('href')).slice(0, 6),
  bodyText: (document.body.innerText || '').slice(0, 200),
} });