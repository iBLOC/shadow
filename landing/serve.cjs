#!/usr/bin/env node
/**
 * 落地页本地预览服务 —— **零依赖**（只用 node 内置模块）
 * ============================================================================
 *
 * ## 它做什么
 *
 *   node landing/serve.cjs            # 起在 8791 端口，服务 landing/dist/
 *   node landing/serve.cjs 8080       # 换端口
 *
 * ⚠️ **先构建再预览** ⇒ ⇒ 服务的是**产物**（landing/dist/）而不是源码目录
 * ⇒ ⇒ 本地看到的就是**将要上线的那一份**。
 *
 * ⚠️ **零依赖、零外呼** ⇒ ⇒ 它只服务本地文件，不转发、不代理、不打点。
 *
 * ## 退出码
 *
 *   0 正常退出 ｜ 2 判不了（产物目录不存在 ⇒ ⇒ 先跑 node landing/build.mjs）
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const HERE = __dirname;
const DIST = path.join(HERE, 'dist');
const PORT = Number(process.argv[2] || 8791);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

if (!fs.existsSync(DIST)) {
  console.error('❌ 判不了：产物目录不在 ' + DIST + ' ⇒ ⇒ 先跑 node landing/build.mjs');
  process.exit(2);
}

const ROOT = path.resolve(DIST);

const srv = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  const abs = path.resolve(path.join(ROOT, rel));
  // 目录穿越守卫：解析后必须仍在 ROOT 之内
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }
  fs.readFile(abs, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found: ' + rel);
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream',
      'content-length': buf.length,
    });
    res.end(buf);
  });
});

srv.listen(PORT, '127.0.0.1', () => {
  console.log('落地页预览： http://127.0.0.1:' + PORT + '/');
  console.log('（服务的是产物 landing/dist/ ⇒ ⇒ 与将要上线的同一份）');
});