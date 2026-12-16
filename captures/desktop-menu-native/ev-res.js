
const done = arguments[arguments.length - 1];
try {
  const res = performance.getEntriesByType('resource').map(e => ({ n: e.name.replace('http://127.0.0.1:5178',''), init: e.initiatorType, size: e.decodedBodySize, dur: Math.round(e.duration) }));
  const htmlFallback = res.filter(r => /\.js(\?|$)/.test(r.n) && r.size > 0 && r.size < 5000);
  done({ ok: true, value: { count: res.length, res, htmlFallback } });
} catch (e) { done({ ok: false, error: String(e) }); }
