const done = arguments[arguments.length - 1];
try { location.href = 'http://127.0.0.1:5178/index.html'; done({ ok: true, value: { nav: true } }); }
catch (e) { done({ ok: false, error: String(e) }); }