const done = arguments[arguments.length - 1];
try { location.reload(); done({ ok: true, value: { reload: true } }); }
catch (e) { done({ ok: false, error: String(e) }); }