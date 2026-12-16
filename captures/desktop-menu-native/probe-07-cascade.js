
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const list = document.querySelector('[role="listbox"]');
  const el = list || document.body;
  // top-level order of the app stylesheet
  let mainSheet = null;
  for (const sheet of [...document.styleSheets]) {
    if (!sheet.href || sheet.href.includes('fonts.googleapis')) continue;
    let rs = []; try { rs = [...sheet.cssRules]; } catch (e) { continue; }
    if (rs.some(r => (r.cssText||'').includes('border-color: hsl(var(--border))'))) { mainSheet = sheet; break; }
  }
  if (!mainSheet) { for (const sheet of [...document.styleSheets]) { if (!sheet.href) continue; } }
  out.sheetHref = mainSheet ? mainSheet.href : null;
  if (mainSheet) {
    out.topLevel = [...mainSheet.cssRules].map((r,i) => i + ': ' + (r.cssText||'').slice(0,70).replace(/\s+/g,' '));
  }
  // collect all rules (recursively) that set border-color and match el
  const matches = [];
  const layerRank = {};
  const walk = (rules, layerPath, orderRef) => {
    for (const r of rules) {
      orderRef.i++;
      if (r.cssRules && (r.constructor.name.includes('Layer') || r.constructor.name.includes('LayerBlock'))) {
        const name = (r.cssText.match(/@layer ([^ {]+)/)||[])[1] || r.cssText.slice(0,30);
        walk(r.cssRules, layerPath.concat(name), orderRef);
        continue;
      }
      if (r.cssRules) { walk(r.cssRules, layerPath.concat('?'), orderRef); continue; }
      const st = r.style;
      if (!st) continue;
      const bc = st.getPropertyValue('border-color') || st.borderColor;
      if (!bc) continue;
      let ok = false;
      try { ok = el.matches(r.selectorText); } catch (e) { ok = false; }
      if (!ok) continue;
      matches.push({ layers: layerPath.join('>'), sel: r.selectorText.slice(0,80), value: bc, order: orderRef.i });
    }
  };
  for (const sheet of [...document.styleSheets]) {
    let rs = []; try { rs = [...sheet.cssRules]; } catch (e) { continue; }
    walk(rs, [], { i: 0 });
  }
  out.borderColorRules = matches;
  out.computed = { borderColor: getComputedStyle(el).borderColor, color: getComputedStyle(el).color };
  done({ ok: true, value: out });
})().catch((e) => done({ ok: false, error: String(e) }));
