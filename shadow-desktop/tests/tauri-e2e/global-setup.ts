import { spawn, ChildProcess } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';

import { probeBrainFace } from '../support/brain-face-probe';

// Same P0-A fix as e2e-ui/global-setup.ts: cross-platform default. The Tauri shell
// itself spawns the embedded brain (the old sidecar manager was removed in be50b7f)
// the embedded encephalon), but we still need a per-platform test data dir here.
const TEST_DIR = process.env.SHADOW_TAURI_TEST_DIR ?? join(tmpdir(), 'shadow-tauri-test');
const VITE_PORT = 1420;
const WEBDRIVER_PORT = 4445;

// ⚠️ **脑面端口是随机的**（2026-12-10 随机端口那一刀）⇒ ⇒ 产品路径**永远**
//    绑 `127.0.0.1:0` ⇒ ⇒ 那个口由系统当场分配 ⇒ ⇒ 夹具**猜不到**它。
// ⇒ ⇒ 所以夹具**自己挑一个空闲口** ⇒ ⇒ 通过 `SHADOW_TELEENCEPHALON_BIND_PORT`
//    **显式**告诉应用绑那个口 ⇒ ⇒ **不是**「改产品默认值」⇒ ⇒ 产品默认仍是随机。
// ⇒ ⇒ ⚠️ **不许钉 60080** —— 本机 60080 上坐着**另一张真的脑面**
//    ⇒ ⇒ 钉它 = 正面撞车 ⇒ ⇒ 夹具也会跟着一起坏。
let brainFaceBaseUrl = '';
const READY_TIMEOUT_MS = 90_000;
const POLL_INTERVAL_MS = 500;

declare global {
  // eslint-disable-next-line no-var
  var __TAURI_CHILD__: ChildProcess | undefined;
  // eslint-disable-next-line no-var
  var __TAURI_TEST_DIR__: string | undefined;
}

export async function setup(): Promise<void> {
  if (process.env.SHADOW_TAURI_REUSE === '1') {
    console.log('[tauri-setup] SHADOW_TAURI_REUSE=1; assuming Tauri already running');
    return;
  }

  rmSync(TEST_DIR, { recursive: true, force: true });
  mkdirSync(TEST_DIR, { recursive: true });
  mkdirSync(join(TEST_DIR, 'lance'), { recursive: true });

  const telencephalonYaml = [
    'LANCE_URI: "file://' + TEST_DIR + '/lance"',
    '',
  ].join('\n');
  writeFileSync(join(TEST_DIR, 'telencephalon.yaml'), telencephalonYaml, 'utf8');

  // ⚠️ **先挑一个空闲口** ⇒ ⇒ 免得撞上本机那台**真的端脑面**（60080）。
  const port = await pickFreePort();
  brainFaceBaseUrl = `http://127.0.0.1:${port}`;
  // ⚠️ **夹具进程自己也要知道那个口**（`state-reset.ts` 等从这儿读）。
  process.env.SHADOW_TELENCEPHALON_URL = brainFaceBaseUrl;

  console.log('[tauri-setup] spawning pnpm tauri dev');
  const child = spawn('pnpm', ['tauri', 'dev'], {
    cwd: process.cwd(),
    // ⚠️ 2026-11-05：这里**曾经**设过 TELENCEPHALON_PORT ⇒ ⇒ 但**全栈没有任何读者**
    //    ⇒ ⇒ 那个 override **从未生效过**。
    // ⚠️ **2026-12-10 随机端口那一刀**：桌面端的脑面端口**不再是写死的 60080**
    //    （`telencephalon_http.rs` 的 `BIND_ADDR` ＝ 端口 0）⇒ ⇒ 夹具需要一个
    //    **已知**的口 ⇒ ⇒ 通过 `SHADOW_TELEENCEPHALON_BIND_PORT` **显式**钉住 ⇒ ⇒
    //    那个 override **现在真的有读者了**（`telencephalon_http::bind_addr()`）。
    env: {
      ...process.env,
      SHADOW_TELEENCEPHALON_BIND_PORT: String(port),
      TELENCEPHALON_CONFIG: join(TEST_DIR, 'telencephalon.yaml'),
      LANCE_URI: 'file://' + TEST_DIR + '/lance',
      TAURI_WEBDRIVER_PORT: String(WEBDRIVER_PORT),
      TAURI_TEST_NO_SINGLE_INSTANCE: '1',
      RUST_LOG: 'warn',
    },
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  globalThis.__TAURI_CHILD__ = child;
  globalThis.__TAURI_TEST_DIR__ = TEST_DIR;

  await waitAllReady();
  console.log('[tauri-setup] all three endpoints ready');
}

async function waitAllReady(): Promise<void> {
  await Promise.all([
    waitForUrl(`http://localhost:${VITE_PORT}`, 'vite'),
    // ⚠️ **判据用脑面真实存在的路由** ⇒ ⇒ 401（门关着）**也算「脑面在」**
    //    ⇒ ⇒ 而 404（那条路由压根没有）**不算** ⇒ ⇒ 别的服务在听同一个口
    //    ⇒ ⇒ 会被判红（不许把「有个东西在答」当成脑面在线）。
    waitForBrainFace(brainFaceBaseUrl, 'telencephalon'),
    waitForUrl(`http://localhost:${WEBDRIVER_PORT}/status`, 'webdriver'),
  ]);
}

async function waitForUrl(url: string, label: string): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < READY_TIMEOUT_MS) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return;
    } catch { /* not yet */ }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`[tauri-setup] ${label} did not become ready at ${url} within ${READY_TIMEOUT_MS}ms`);
}

/**
 * 挑一个**空闲**的端口 —— 让 OS 当场分配一个 ⇒ ⇒ 免得撞上本机那台
 * **真的端脑面**（60080）⇒ ⇒ 撞车 = 夹具跟着一起坏。
 *
 * ⚠️ **不是**「钉一个写死的口」—— 那是把撞车换了个地方。
 */
function pickFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

/**
 * 等脑面真的上线 —— 判据是**脑面真实存在的路由**（200 或门表的 401）。
 *
 * ⚠️ **不许拿 404 当「在」** —— 脑面对 `/healthz` 这类**只有独立 server 才有**
 * ⇒ ⇒ 的路由回 404 **是正常的** ⇒ ⇒ 用它判定 = 无效推断（失败长得像成功）。
 */
async function waitForBrainFace(baseUrl: string, label: string): Promise<void> {
  const start = Date.now();
  let last = '(没探过)';
  while (Date.now() - start < READY_TIMEOUT_MS) {
    const probe = await probeBrainFace(baseUrl);
    if (probe.ok) return;
    last = probe.reason;
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(
    `[tauri-setup] ${label} did not become ready at ${baseUrl} within ${READY_TIMEOUT_MS}ms (last: ${last})`
  );
}

function sleep(ms: number): Promise<void> {  return new Promise(r => setTimeout(r, ms));
}