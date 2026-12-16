const done = arguments[arguments.length - 1];
const out = {};
try {
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); }
  done({ ok: true, value: { origin: location.origin, keys: Object.keys(out), data: out } });
} catch (e) { done({ ok: false, error: String(e) }); }