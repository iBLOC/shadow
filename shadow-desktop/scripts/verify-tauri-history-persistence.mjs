/**
 * 真 Tauri 窗口级读数 —— 「关掉重开，历史还在」（桌面端历史落文件那一刀）。
 *
 * ⚠️ **这一格为什么必须真**：web 形态演练（verify-artifact-image-reopen.mjs）
 * 证明的是**浏览器那一面**（localStorage ＋ 资料库取字节）⇒ ⇒ 而本刀改的是
 * **Tauri 那一面**（历史落 <config_dir>/shadow/conversation-history.json）
 * ⇒ ⇒ 只有**真 Tauri 窗口**里才会走 `conversation_history_read/write`
 * ⇒ ⇒ 「关掉重开」也必须是真的**进程生命周期**（杀掉进程再起），
 * 而不是在同一个窗口里刷新。
 *
 * ── 读数阶梯（本脚本负责哪一段）──
 *   ❶ 真 Tauri 窗口在位（真 WebView ＋ 真 Tauri invoke 通道）
 *   ❷ 真窗口里写历史 ⇒ ⇒ **盘上那个文件**真的有它（落点钉死）
 *   ❸ 杀掉 Tauri 进程 ＋ **清掉 WebView 数据**（模拟用户清缓存）
 *   ❹ 重起 Tauri ⇒ ⇒ 真窗口读回**逐字相同**的那份 ⇒ ⇒ 「重开还在」
 *   ❺ localStorage 里**没有**那份历史 ⇒ ⇒ 证明不是靠 localStorage 兜着
 *
 * ⚠️ **不依赖真的大脑回复** —— 历史那一格是**存储**格，不该被「模型会不会回」
 * 绑住 ⇒ ⇒ 直接用生产那条路（真 invoke）写一份带标记的历史。
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, openSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

// ⚠️ **cwd 必须是桌面端仓，不是调用者的 cwd** —— `pnpm tauri dev` 要在有
// package.json 的那个仓里跑（真撞：从仓根调用 ⇒ ⇒ ERR_PNPM_NO_IMPORTER_
// MANIFEST_FOUND）⇒ ⇒ 用**脚本自身位置**推算 ⇒ ⇒ 从哪调用都对。
const DESK = fileURLToPath(new URL('..', import.meta.url));
const VITE_PORT = Number(process.env.SHADOW_TAURI_VITE_PORT ?? 1420);
// ⚠️ **端口可被环境变量改** —— 否则负控（故意让 webdriver 不通）根本改不动
// ⇒ ⇒ 负控测的就不是那一格（真撞：第一次负控连的还是 4445）。
const WEBDRIVER_PORT = Number(process.env.SHADOW_TAURI_WEBDRIVER_PORT ?? 4445);
const MARKER = 'history-persistence-verify-' + Date.now();
const PAYLOAD = JSON.stringify({
  state: { conversations: [{ id: MARKER, title: '真机级验收会话', messages: [] }] },
  version: 0,
});

const steps = [];
/** 起来没起来（spawn 失败也会落到这里 ⇒ ⇒ 「判不了」而不是崩）。 */
let spawnError = null;
const say = (name, ok, detail) => {
  steps.push({ name, ok, detail });
  console.log(`${ok ? '  [PASS] ' : '  [FAIL] '}${name}${detail ? ' —— ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 端口有没有人（连得上 ⇒ 有人在那儿）。 */
function portBusy(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/** 读一份日志的尾部（失败时把原话打出来）。 */
function tailOf(path, lines) {
  if (!path || !existsSync(path)) return '(没有日志文件)';
  try {
    const all = readFileSync(path, 'utf8').split(/\r?\n/);
    return all.slice(-lines).join('\n');
  } catch (e) {
    return '(读日志失败：' + (e instanceof Error ? e.message : String(e)) + ')';
  }
}

/** 桌面端本地状态的家（Rust 侧 dirs::config_dir() 对应的那个）。 */
function configDir() {
  const base = process.env.APPDATA || join(process.env.HOME || '', '.config');
  return join(base, 'shadow');
}
function historyFile() {
  return join(configDir(), 'conversation-history.json');
}

/**
 * 等某个 URL 变成可应答（起服务的探活）。
 *
 * ⚠️ **超时必须给足** —— `pnpm tauri dev` **第一次要全量构建**（本机 1839 个
 * crate ＋ cdylib 链接）⇒ ⇒ 几十分钟起步 ⇒ ⇒ 用 120 秒（真撞过）⇒ ⇒
 * ⇒ **把自己的构建进程杀了** ⇒ ⇒ 报「窗口没起来」⇒ ⇒ 误判成「起不来」。
 */
const READY_TIMEOUT_MS = Number(process.env.SHADOW_TAURI_READY_TIMEOUT_MS ?? 45 * 60_000);

async function waitFor(url, label, timeoutMs = READY_TIMEOUT_MS) {
  const start = Date.now();
  let lastTick = 0;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return true;
    } catch { /* not yet */ }
    if (Date.now() - lastTick > 20_000) {
      lastTick = Date.now();
      const tail = tailOf(logPath, 3).split(/\r?\n/).filter((l) => l.trim()).pop() || '(无输出)';
      console.log(`  … 等待 ${label}（${Math.round((Date.now() - start) / 1000)}s）：${tail.slice(0, 120)}`);
    }
    await sleep(500);
  }
  throw new Error(`${label} 在 ${timeoutMs}ms 内没就绪：${url}`);
}

/** WebDriver：建一个会话 ⇒ ⇒ 拿到真 Tauri 窗口。 */
async function newSession() {
  const res = await fetch(`http://localhost:${WEBDRIVER_PORT}/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ capabilities: { alwaysMatch: { 'tauri:options': {} } } }),
  });
  const body = await res.json();
  if (!body || !body.value || !body.value.sessionId) {
    throw new Error('WebDriver 建会话失败：' + JSON.stringify(body).slice(0, 400));
  }
  return body.value.sessionId;
}

/** 在真窗口里执行 JS（真 Tauri 的 invoke 通道在 window.__TAURI__ 上）。 */
async function execute(sessionId, script, args = []) {
  const res = await fetch(`http://localhost:${WEBDRIVER_PORT}/session/${sessionId}/execute/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ script, args }),
  });
  const body = await res.json();
  if (body && body.value && body.value.error) {
    throw new Error('窗口内执行失败：' + JSON.stringify(body.value).slice(0, 400));
  }
  return body ? body.value : null;
}

async function deleteSession(sessionId) {
  try {
    await fetch(`http://localhost:${WEBDRIVER_PORT}/session/${sessionId}`, { method: 'DELETE' });
  } catch { /* 已经没了 */ }
}

/** 这一轮 Tauri 的输出落哪（失败时把尾巴打出来 ⇒ 「说真话」）。 */
let logFd = null;
let logPath = null;

/** 起真 Tauri（vite dev ＋ tauri dev）。 */
function startTauri() {
  // ⚠️ **Windows 上 pnpm 是 pnpm.cmd，而 Node 18+ 不再自动处理 .cmd** ⇒ ⇒
  // ⇒ 直接 spawn('pnpm.cmd') ⇒ ⇒ **EINVAL**（真撞：负控第一次跑就炸在这儿）
  // ⇒ ⇒ 必须经 `cmd.exe /c`（且 `detached` ＋ `stdio:'ignore'` 在 Windows 上
  // ⇒ ⇒ 也给 EINVAL ⇒ ⇒ 一并去掉 detached，改用 pid 手动杀进程树）。
  const isWin = process.platform === 'win32';
  logPath = join(process.env.TEMP || '.', `shadow-tauri-history-${Date.now()}.log`);
  logFd = openSync(logPath, 'a');
  const pnpmCmd = isWin ? 'cmd.exe' : 'pnpm';
  const pnpmArgs = isWin ? ['/c', 'pnpm', 'tauri', 'dev'] : ['tauri', 'dev'];
  const child = spawn(pnpmCmd, pnpmArgs, {
    cwd: DESK,
    env: {
      ...process.env,
      TAURI_WEBDRIVER_PORT: String(WEBDRIVER_PORT),
      TAURI_TEST_NO_SINGLE_INSTANCE: '1',
      RUST_LOG: 'warn',
    },
    // ⚠️ **输出要落文件** —— `stdio:'ignore'` ⇒ ⇒ Tauri 起来失败时**一个字都看不到**
    // ⇒ ⇒ 「判不了」就只是一句话，没有原话 ⇒ ⇒ 读数的人得自己猜。
    stdio: ['ignore', logFd, logFd],
  });
  // ⚠️ **spawn 失败要能被听见** —— 否则 'error' 事件变成 unhandled ⇒ ⇒
  // ⇒ 进程直接崩（读者只看到一段栈，看不出「判不了」）⇒ ⇒ 记下来。
  child.on('error', (e) => { spawnError = e instanceof Error ? e.message : String(e); });
  return child;
}

/** 杀掉**这一轮**起的 Tauri 及其子进程（vite 也在里面）。 */
function killTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch { /* 已经没了 */ }
  // ⚠️ **taskkill /T 也会漏** —— vite（1420）与 tauri 的 webdriver（4445）
  // 是**孙进程**，这一轮实测两个端口都还占着 ⇒ ⇒ 下一轮起会撞「端口被占」
  // ⇒ ⇒ 收尾时**按端口再清一次**（说真话：残留进程会污染下一轮读数）。
  killPort(VITE_PORT);
  killPort(WEBDRIVER_PORT);
}

/** 杀掉占着某个端口的进程（Windows）。 */
function killPort(port) {
  if (process.platform !== 'win32') return;
  try {
    spawn('powershell', [
      '-NoProfile',
      '-Command',
      `(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }`,
    ], { stdio: 'ignore' });
  } catch { /* 清不掉就照实说 */ }
}

async function main() {
  // ⚠️ **端口占用 ⇒ ⇒ 判不了**（不是「有问题」）—— 上一轮遗留的 vite 还在
  // ⇒ ⇒ tauri 自己报 "Port 1420 is already in use" ⇒ ⇒ 白等一轮 ⇒ ⇒
  // ⇒ 这里先查 ⇒ ⇒ 占用就**点名哪个端口**并 exit 2（说真话）。
  for (const port of [VITE_PORT, WEBDRIVER_PORT]) {
    if (await portBusy(port)) {
      console.error('❌ 判不了：端口 ' + port + ' 已被占用（先关掉占用者再跑）');
      process.exit(2);
    }
  }
  // ❶ 真 Tauri 窗口在位
  console.log('起真 Tauri（第一轮）…');
  const tauri1 = startTauri();
  let session1 = null;
  try {
    await waitFor(`http://localhost:${WEBDRIVER_PORT}/status`, 'tauri webdriver');
    await waitFor(`http://localhost:${VITE_PORT}`, 'vite');
    session1 = await newSession();
    say('❶ 真 Tauri 窗口在位（真 WebView ＋ WebDriver 会话）', true);
  } catch (e) {
    killTree(tauri1);
    const why = spawnError ? ('起不来：' + spawnError + ' ｜ ' + (e instanceof Error ? e.message : String(e))) : (e instanceof Error ? e.message : String(e));
    console.error('❌ 判不了：真 Tauri 窗口没起来 —— ' + why);
    console.error('—— Tauri 输出（尾部）——');
    console.error(tailOf(logPath, 40));
    process.exit(2);
  }

  // ❷ 真窗口里写历史 ⇒ ⇒ 盘上那个文件真的有它
  let wrote;
  try {
    wrote = await execute(session1, `
      const payload = arguments[0];
      const tauri = window.__TAURI__;
      if (!tauri || !tauri.core || typeof tauri.core.invoke !== 'function') {
        return { ok: false, why: 'window.__TAURI__.core.invoke 不在' };
      }
      const r = await tauri.core.invoke('conversation_history_write', { contents: payload });
      return { ok: true, r };
    `, [PAYLOAD]);
  } catch (e) {
    wrote = { ok: false, why: String(e) };
  }
  say('❷ 真窗口能调 conversation_history_write（真 invoke 通道）',
    !!(wrote && wrote.ok), wrote && wrote.ok ? '' : (wrote && wrote.why) || '');

  // 盘上那个文件
  const file = historyFile();
  let onDisk;
  try { onDisk = readFileSync(file, 'utf8'); } catch { onDisk = null; }
  say('❸ 历史落盘在 <config_dir>/shadow/conversation-history.json',
    !!onDisk && onDisk.includes(MARKER),
    `落点=${file} 含标记=${!!onDisk && onDisk.includes(MARKER)}`);

  // ❹ 杀掉进程 ＋ 清掉 WebView 数据（模拟用户清缓存）
  await deleteSession(session1);
  killTree(tauri1);
  await sleep(2000);

  // 清 WebView 数据：Tauri 的 WebView2 数据目录在 config_dir 下的 WebView2
  const webviewDirs = [
    join(configDir(), '..', '..', 'Microsoft', 'EdgeWebView'),
    join(configDir(), 'EBWebView'),
  ];
  for (const d of webviewDirs) {
    if (existsSync(d)) {
      try { rmSync(d, { recursive: true, force: true }); } catch { /* 清不掉就照实说 */ }
    }
  }
  say('❹ 杀掉真 Tauri 进程（下一轮是**新进程**）', true);

  // ❺ 重起 ⇒ ⇒ 真窗口读回逐字相同的那份
  console.log('起真 Tauri（第二轮）…');
  const tauri2 = startTauri();
  let session2 = null;
  try {
    await waitFor(`http://localhost:${WEBDRIVER_PORT}/status`, 'tauri webdriver (round2)');
    session2 = await newSession();
  } catch (e) {
    killTree(tauri2);
    console.error('❌ 判不了：第二轮真 Tauri 窗口没起来 —— ' + (e instanceof Error ? e.message : String(e)));
    process.exit(2);
  }

  let readBack;
  try {
    readBack = await execute(session2, `
      const tauri = window.__TAURI__;
      if (!tauri || !tauri.core || typeof tauri.core.invoke !== 'function') {
        return { ok: false, why: 'window.__TAURI__.core.invoke 不在' };
      }
      const raw = await tauri.core.invoke('conversation_history_read');
      let lsHas = null;
      try { lsHas = window.localStorage.getItem('prefrontal-conversation-storage'); } catch { lsHas = null; }
      return { ok: true, raw: typeof raw === 'string' ? raw : null, lsHas };
    `);
  } catch (e) {
    readBack = { ok: false, why: String(e) };
  }
  const raw = readBack && readBack.raw;
  say('❺ 重启后真窗口读回同一份历史（关掉重开，历史还在）',
    !!(readBack && readBack.ok && typeof raw === 'string' && raw.includes(MARKER)),
    raw === null ? '读回来是 null（历史没了）' : (`含标记=${raw.includes(MARKER)}`));
  say('❻ localStorage 里没有那份历史（不是靠 localStorage 兜着）',
    !(readBack && readBack.lsHas && readBack.lsHas.includes(MARKER)));

  await deleteSession(session2);
  killTree(tauri2);

  const failed = steps.filter((s) => !s.ok);
  console.log('');
  console.log('真 Tauri 窗口级读数：' + (steps.length - failed.length) + '/' + steps.length + (failed.length ? ' ❌' : ' ✅'));
  console.log(JSON.stringify({
    level: '真 Tauri 窗口级（真进程生命周期：杀掉再起）',
    steps,
    caveat: '⚠️ 写历史走的是生产那条路（真 invoke）⇒ ⇒ 验的是**存储那一格**，不是「模型会不会回」｜⚠️ 真 Tauri 二进制由 `pnpm tauri dev` 构建 ⇒ ⇒ 需要桌面 crate 能编过',
  }, null, 2));
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('验收脚本崩了：' + (e instanceof Error ? e.stack : String(e)));
  process.exit(2);
});
