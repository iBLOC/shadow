
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const rules = [];
  for (const sheet of [...document.styleSheets]) {
    let rs = [];
    try { rs = [...sheet.cssRules]; } catch (e) { rules.push({ href: sheet.href, err: 'CORS' }); continue; }
    for (const r of rs) {
      if (r.cssRules) {
        for (const r2 of r.cssRules) {
          if (r2.selectorText === '*' || (r2.selectorText||'').includes('border-border')) {
            rules.push({ layer: r.cssText.slice(0,80), sel: r2.selectorText, css: r2.cssText.slice(0,300) });
          }
        }
      } else if (r.selectorText === '*') {
        rules.push({ sel: r.selectorText, css: r.cssText.slice(0,300) });
      }
    }
  }
  out.baseStarRules = rules.slice(0, 12);
  // what does the select content actually compute for border-color and where does it come from
  const list = document.querySelector('[role="listbox"]');
  if (list) {
    const s = getComputedStyle(list);
    out.listbox = { borderColor: s.borderColor, borderWidth: s.borderWidth, borderStyle: s.borderStyle, color: s.color, background: s.backgroundColor, boxShadow: s.boxShadow };
    const par = list.parentElement;
    out.parentBorder = { cls: String(par.className||'').slice(0,120), borderColor: getComputedStyle(par).borderColor, borderWidth: getComputedStyle(par).borderWidth };
  }
  // count css rules that set border-color in base layer
  let baseBorderColor = [];
  for (const sheet of [...document.styleSheets]) {
    let rs = []; try { rs = [...sheet.cssRules]; } catch (e) { continue; }
    for (const r of rs) {
      if (r.cssRules && r.cssText.startsWith('@layer')) {
        for (const r2 of r.cssRules) {
          if ((r2.style && r2.style.borderColor) || (r2.style && r2.style.getPropertyValue('border-color'))) {
            baseBorderColor.push({ layer: r.cssText.split('{')[0], sel: r2.selectorText, borderColor: r2.style.borderColor || r2.style.getPropertyValue('border-color') });
          }
        }
      }
    }
  }
  out.layerBorderColorRules = baseBorderColor.slice(0, 15);
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
