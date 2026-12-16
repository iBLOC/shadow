// ⚠️ **把「工作树构建产物」装进真机原生窗口**（已装包的 WebView2）。
//    做法：原生窗口的 WebView 导航到本地静态服务器（dist/）＋ 把旧源的 localStorage 搬过去。
//    ⚠️ 为什么搬 localStorage：换源＝换 origin＝换存储 ⇒ ⇒ 否则首启向导会把界面带走。
//    用法：node captures/desktop-menu-native/load-built-in-native.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const EVAL = 'http://127.0.0.1:4445/wdio/eval';
const HERE = 'captures/desktop-menu-native/';

async function ev(script, timeout_ms = 60000) {
  const res = await fetch(EVAL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ script, window_label: 'main', timeout_ms }),
  });
  const txt = await res.text();
  try { return JSON.parse(txt); } catch { return { raw: txt }; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dump = await ev(readFileSync(HERE + 'ev-dump-storage.js', 'utf8'));
console.log('DUMP origin=' + JSON.stringify(dump?.value?.origin) + ' keys=' + JSON.stringify(dump?.value?.keys));
const store = dump?.value?.data || {};
writeFileSync(HERE + 'localstorage-from-tauri-origin.json', JSON.stringify(store, null, 2));

await ev(readFileSync(HERE + 'ev-nav.js', 'utf8'));
await sleep(4500);

const restoreScript = [
  'const done = arguments[arguments.length - 1];',
  'const data = ' + JSON.stringify(store) + ';',
  'try { let n = 0; for (const k of Object.keys(data)) { localStorage.setItem(k, data[k]); n++; } done({ ok: true, value: { origin: location.origin, restored: n } }); }',
  'catch (e) { done({ ok: false, error: String(e) }); }'
].join('\n');
const restore = await ev(restoreScript);
console.log('RESTORE=' + JSON.stringify(restore?.value));

await ev(readFileSync(HERE + 'ev-reload.js', 'utf8'));
await sleep(7000);

const verify = await ev(readFileSync(HERE + 'ev-verify.js', 'utf8'));
console.log('VERIFY=' + JSON.stringify(verify?.value, null, 2));
writeFileSync(HERE + 'load-result.json', JSON.stringify(verify?.value ?? verify, null, 2));
