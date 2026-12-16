
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const sheet = [...document.styleSheets].find(s => s.href && s.href.includes('assets/index-'));
  const href = sheet ? sheet.href : null;
  out.href = href;
  try {
    const txt = await (await fetch(href)).text();
    out.cssHead = txt.slice(0, 700);
    const layerStatements = [...txt.matchAll(/@layer\s+[a-zA-Z0-9_,\s-]+;/g)].map(m => m[0]).slice(0, 10);
    out.layerStatements = layerStatements;
    out.scrollbarSnippet = (txt.match(/[^}]*scrollbar[^}]*}/g) || []).slice(0, 6);
  } catch (e) { out.fetchErr = String(e); }
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
