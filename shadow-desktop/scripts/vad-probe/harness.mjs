#!/usr/bin/env node
/**
 * **桌面端 VAD 探针的共用件**（2026-11-24）
 *
 * ## 这一份为什么存在
 *
 * 两个仪器要共用同一套「合成音频 → 打包 → 真服务器 → 真 Chrome → CDP 取读数」
 * 的链条 ⇒ ⇒ 抽到这里 ⇒ ⇒ **共用件必须只有一份**（两份拷贝早晚会飘）。
 *
 * ## 这里的纪律
 *
 * ❶ **不判对错** —— 只负责**造输入**与**取读数**；判定在各自的仪器里。
 * ❷ **失败要说真话** —— 浏览器起不来／麦克风拿不到 ⇒ ⇒ 抛出来 ⇒ ⇒ 仪器判
 *    「**判不了**」⇒ ⇒ **零值不许当读数**。
 * ❸ **打包器返回成功 ≠ 产物存在** ⇒ ⇒ 打包后**必须核对产物大小**。
 * ❹ **输入幅度 ≠ 实测幅度** —— Chrome 的假麦克风对 WAV 有自己的增益处理 ⇒ ⇒
 *    实测值**必须量**（标定腿）⇒ ⇒ 任何场景的幅度都**先标定再选**。
 */

import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { request, createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export const CHROME_CANDIDATES = [
  process.env.SHADOW_CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 找 Chrome/Edge（第一个存在的）。 */
export function findChrome() {
  return CHROME_CANDIDATES.find((p) => existsSync(p)) ?? null;
}

/**
 * **合成 WAV** —— 48kHz／16bit／立体声。
 *
 * ⚠️ **段可以任意排** ⇒ ⇒ 标定腿要「阶梯」，场景腿要「安静→说话→安静」。
 * ⚠️ **amp 是 WAV 里的幅度，不是实测 RMS** ⇒ ⇒ 实测要另外量。
 *
 * @param {string} path
 * @param {{ms:number, amp:number, tone:boolean}[]} segs
 */
export function writeWav(path, segs) {
  const sampleRate = 48000;
  const channels = 2;
  const samples = [];
  let phase = 0;
  let seed = 20261124;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed / 0x7fffffff) * 2 - 1;
  };
  for (const seg of segs) {
    const n = Math.round((seg.ms / 1000) * sampleRate);
    for (let i = 0; i < n; i += 1) {
      const t = i / sampleRate;
      let v;
      if (seg.tone) {
        phase += (2 * Math.PI * 220) / sampleRate;
        const env = 0.6 + 0.4 * Math.sin(2 * Math.PI * 3.1 * t);
        v = seg.amp * env * (0.6 * Math.sin(phase) + 0.25 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase));
        v += seg.amp * 0.05 * rand();
      } else {
        v = seg.amp * rand();
      }
      samples.push(Math.max(-1, Math.min(1, v)));
    }
  }
  const bytesPerSample = 2;
  const dataSize = samples.length * channels * bytesPerSample;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
  buf.writeUInt16LE(channels * bytesPerSample, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (const s of samples) {
    const v = Math.round(s * 32767);
    for (let c = 0; c < channels; c += 1) {
      buf.writeInt16LE(v, off);
      off += 2;
    }
  }
  writeFileSync(path, buf);
  return { samples: samples.length, seconds: +(samples.length / sampleRate).toFixed(2) };
}

/** 找 esbuild 的 **JS 入口**（pnpm 布局在 .pnpm 下面）。 */
export function resolveEsbuild(root) {
  const direct = join(root, 'node_modules', 'esbuild', 'lib', 'main.js');
  if (existsSync(direct)) return direct;
  const pnpmDir = join(root, 'node_modules', '.pnpm');
  if (!existsSync(pnpmDir)) return null;
  for (const name of readdirSync(pnpmDir)) {
    if (!name.startsWith('esbuild@')) continue;
    const candidate = join(pnpmDir, name, 'node_modules', 'esbuild', 'lib', 'main.js');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * **打包探针页** —— 必须用 esbuild 的 **JS API**（lib/main.js 是库入口，
 * 当 CLI 跑会 **exit 0 却什么都不产出**）⇒ ⇒ 打包后**核对产物大小**。
 */
export async function bundleProbe(outDir, esbuildBin, root) {
  const esbuildMod = await import(pathToFileURL(esbuildBin).href);
  const esbuild = esbuildMod.default ?? esbuildMod;
  const outJs = join(outDir, 'probe.js');
  await esbuild.build({
    entryPoints: [join(root, 'scripts', 'vad-probe', 'main.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    outfile: outJs,
    logLevel: 'silent',
  });
  if (!existsSync(outJs) || statSync(outJs).size < 100) {
    throw new Error('esbuild 没产出（退出码骗人）');
  }
  writeFileSync(
    join(outDir, 'index.html'),
    '<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>VAD 真振幅探针</title></head>' +
      '<body><pre id="out">运行中…</pre><script type="module" src="./probe.js"></script></body></html>',
  );
  return { outJs, bytes: statSync(outJs).size };
}

/** 极简 http 服务器（**必须绑 127.0.0.1** ⇒ ⇒ secure context ⇒ ⇒ getUserMedia 可用）。 */
export function startServer(outDir, port) {
  const server = createServer((req, res) => {
    const raw = (req.url ?? '/').split('?')[0];
    const name = raw === '/' ? '/index.html' : raw;
    const file = join(outDir, name.replace(/^\//, ''));
    if (!file.startsWith(outDir) || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'content-type': name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
    });
    res.end(readFileSync(file));
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

export function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = request(url, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => {
        data += c;
      });
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.end();
  });
}

export async function waitFor(fn, timeoutMs, stepMs = 300) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      await sleep(stepMs);
    }
  }
  throw lastErr ?? new Error('timeout');
}

/** CDP 连接（Node 内置 WebSocket）—— 顺带收集**浏览器侧事件**（失败要说真话）。 */
export async function cdpConnect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('CDP WebSocket 连接失败'));
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
      return;
    }
    if (msg.method) {
      if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? a.type).join(' ');
        events.push('[console.' + msg.params.type + '] ' + text);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails ?? {};
        events.push('[异常] ' + (d.exception?.description ?? d.text ?? '未知异常'));
      } else if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry ?? {};
        events.push('[' + (e.level ?? 'log') + '] ' + (e.text ?? ''));
      }
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const mid = ++id;
      pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  return {
    send,
    events,
    close: () => {
      try {
        ws.close();
      } catch {
        /* 已经关了 */
      }
    },
  };
}

/**
 * **跑一个场景** —— 起 Chrome（假麦克风 ＋ 指定 WAV）→ 打开探针页 → 取读数。
 *
 * ⚠️ **每次一个 Chrome** —— 假麦克风的 WAV 是**启动参数** ⇒ ⇒ 换输入必须重起。
 */
export async function runScenario(opts) {
  const { chromePath, cdpPort, userDataDir, wavPath, httpPort, durationMs } = opts;
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--remote-debugging-port=' + cdpPort,
      '--user-data-dir=' + userDataDir,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + wavPath.replace(/\\/g, '/'),
      '--autoplay-policy=no-user-gesture-required',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let cdp = null;
  try {
    const targets = await waitFor(async () => {
      const raw = await httpGet('http://127.0.0.1:' + cdpPort + '/json/list');
      const list = JSON.parse(raw);
      const page = list.find((t) => t.type === 'page');
      if (!page) throw new Error('还没有 page target');
      return page;
    }, 30000);

    cdp = await cdpConnect(targets.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable').catch(() => {});
    const url = 'http://127.0.0.1:' + httpPort + '/index.html?ms=' + durationMs;
    await cdp.send('Page.navigate', { url });

    let probe = null;
    let lastSeen = null;
    await waitFor(
      async () => {
        const r = await cdp.send('Runtime.evaluate', {
          expression: 'window.__VAD_RESULT__ ? JSON.stringify(window.__VAD_RESULT__) : null',
          returnByValue: true,
        });
        const v = r?.result?.result?.value;
        if (!v) {
          const pe = await cdp.send('Runtime.evaluate', {
            expression:
              'document.getElementById("out") ? document.getElementById("out").textContent : ("no-out:" + location.href)',
            returnByValue: true,
          });
          lastSeen = pe?.result?.result?.value ?? 'null';
          throw new Error('探针还没就绪（页面：' + String(lastSeen).slice(0, 200) + '）');
        }
        probe = JSON.parse(v);
        if (!probe.done) throw new Error('探针还在录');
        return true;
      },
      Math.max(45000, durationMs + 30000),
    );
    return { probe, events: cdp.events.slice(0, 20), lastSeen };
  } finally {
    try {
      cdp?.close();
    } catch {
      /* ignore */
    }
    try {
      chrome.kill();
    } catch {
      /* ignore */
    }
  }
}
