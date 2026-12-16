
const done = arguments[arguments.length - 1];
const out = {};
try {
  out.href = location.href;
  out.hasTauri = typeof window.__TAURI_INTERNALS__ !== 'undefined';
  out.rootChildren = document.getElementById('root') ? document.getElementById('root').children.length : -1;
  out.bodyLen = document.body.innerHTML.length;
  out.bodyText = (document.body.innerText || '').slice(0, 300);
  out.rootHtml = (document.getElementById('root')?.innerHTML || '').slice(0, 400);
  out.errors = (window.__probeErrors || []).slice(0, 5);
  out.brainText = (document.body.innerText||'').includes('大脑');
  done({ ok: true, value: out });
} catch (e) { done({ ok: false, error: String(e) }); }
