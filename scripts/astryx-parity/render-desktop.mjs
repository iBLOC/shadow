#!/usr/bin/env node
/**
 * astryx 跨端基准片 —— **桌面端渲染器**
 *
 *   node scripts/astryx-parity/render-desktop.mjs
 *
 * 做四件事：
 *   ① 构建基准片页面（vite，独立配置，不碰应用主构建）
 *   ② 起一个本地静态服务（file:// 下 ES module 会被 CORS 拦 ⇒ ⇒ 必须走 http）
 *   ③ 用 Chromium（Playwright）明暗各渲一张 PNG
 *   ④ 把浏览器自己解析出来的**名义值**写进 astryx-parity/desktop-resolved.json
 *
 * ⚠️ 实测值来自**浏览器自己的 CSS 引擎**（getComputedStyle）⇒ ⇒ 不是抄源码，
 *    是「这一端真的渲染成了什么」。
 */

import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DESKTOP = join(ROOT, 'shadow-desktop');
const DIST = join(ROOT, 'astryx-parity', 'dist');
const OUT = join(ROOT, 'astryx-parity');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

function build() {
  console.log('→ 构建基准片页面（vite，独立配置）');
  const r = spawnSync(
    'pnpm',
    ['exec', 'vite', 'build', '--config', 'astryx-parity/vite.config.ts'],
    { cwd: DESKTOP, encoding: 'utf8', shell: true },
  );
  if (r.status !== 0) {
    console.error(r.stdout || '');
    console.error(r.stderr || '');
    throw new Error('vite build 失败');
  }
  console.log((r.stdout || '').trim().split('\n').slice(-6).join('\n'));
}

function serve(dir) {
  // ⚠️ vite 的 root 是 shadow-desktop ⇒ ⇒ 产物落在 dist/astryx-parity/index.html
  //    （资源在 dist/assets/）⇒ ⇒ 入口页与资源目录不同层，这里分别指。
  const indexFile = join(dir, 'astryx-parity', 'index.html');
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = url === '/' ? indexFile : join(dir, url);
    if (!file.startsWith(dir)) {
      res.writeHead(403).end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) {
      file = indexFile;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => {
    server.listen(0, '127.0.0.1', () => ok({ server, port: server.address().port }));
  });
}

async function main() {
  build();
  const { server, port } = await serve(DIST);
  const require = createRequire(join(DESKTOP, 'package.json'));
  const { chromium } = require('@playwright/test');

  const browser = await chromium.launch();
  const resolved = { light: {}, dark: {} };
  try {
    for (const mode of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width: 800, height: 800 },
        deviceScaleFactor: 1,
      });
      await page.goto('http://127.0.0.1:' + port + '/?mode=' + mode, {
        waitUntil: 'networkidle',
      });
      await page.waitForFunction('window.__ready === true', null, { timeout: 30000 });
      const measured = await page.evaluate('window.__resolved');
      resolved[mode] = measured;
      const target = join(OUT, 'desktop-' + mode + '.png');
      await page.locator('#sheet').screenshot({ path: target });
      console.log('  ✓ ' + target + '（' + Object.keys(measured).length + ' 角色实测）');
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  mkdirSync(OUT, { recursive: true });
  const out = {
    _note:
      '桌面端**实测值** —— 由 scripts/astryx-parity/render-desktop.mjs 产出：' +
      '浏览器自己的 CSS 引擎解析出来的名义值（带 alpha，未合成）。',
    generatedBy: 'scripts/astryx-parity/render-desktop.mjs',
    end: 'desktop',
    values: resolved,
  };
  writeFileSync(join(OUT, 'desktop-resolved.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log('  ✓ ' + join(OUT, 'desktop-resolved.json'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
