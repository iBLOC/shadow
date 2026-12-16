import { readFileSync } from 'node:fs';
const script = readFileSync(process.argv[2], 'utf8');
const res = await fetch('http://127.0.0.1:4445/wdio/eval', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ script, window_label: 'main', timeout_ms: 60000 }),
});
const text = await res.text();
console.log('HTTP ' + res.status);
try { console.log(JSON.stringify(JSON.parse(text), null, 2)); } catch { console.log(text); }
