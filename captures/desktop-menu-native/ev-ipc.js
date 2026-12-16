
const done = arguments[arguments.length - 1];
(async () => {
  const out = {};
  const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
  out.hasInvoke = typeof inv === 'function';
  try { out.face = await window.__TAURI_INTERNALS__.invoke('get_brain_face_status'); } catch (e) { out.faceErr = String(e); }
  try { const t = await window.__TAURI_INTERNALS__.invoke('get_admin_token'); out.tokenLen = (t||'').length; } catch (e) { out.tokenErr = String(e); }
  try { out.path = await window.__TAURI_INTERNALS__.invoke('plugin:event|listen', { event: 'x', handler: 1 }); } catch (e) { out.evErr = String(e); }
  done({ ok: true, value: out });
})().catch(e => done({ ok: false, error: String(e) }));
