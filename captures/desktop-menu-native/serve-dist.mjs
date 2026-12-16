// 把**工作树的生产构建产物**（dist/）用 http 喂给真机原生窗口。
//   node captures/desktop-menu-native/serve-dist.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname } from 'node:path';

const ROOT = 'shadow-desktop/dist';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  const p = (req.url || '/').split('?')[0];
  let file = join(ROOT, p);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(ROOT, 'index.html');
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
server.listen(5178, '127.0.0.1', () => console.log('SERVE http://127.0.0.1:5178 root=' + ROOT));
