#!/usr/bin/env node
/**
 * Android 基准机上的「模型 × 后端 × 加速开关」**真机执行器**。
 *
 * 一格 = （模型 × 后端 × 加速开关）。每一格**起一个独立的 neuron 实例**
 * （pin 在**启动时**读 ⇒ ⇒ 每格必须一个新进程），跑同一套提示词与生成参数，
 * 采四类指标：可用性 / 速度（TTFT + tok/s）/ 内存（常驻 + 峰值）/ 显存
 *（取不到就写「未测到 ＋ 原因」，**不许**拿内存冒充显存），
 * 外加**端到端正确性判定**（「出了字」≠「出了人话」）。
 *
 * 口径纪律：不在宿主侧造 MNN / LiteRT / QNN 旁路（后端一律走 neuron 的 `engine_impl`）；
 * 加速开关一律走 neuron 的环境开关，并用 `GET /v1/test/pin` **读回**确认「钉住了」；
 * 不可用的组合**照样占一行**（总表以组合为行）。
 *
 * ```powershell
 * node benchmark/tools/neuron-android-cells.mjs --dry-run
 * node benchmark/tools/neuron-android-cells.mjs --backend candle --model qwen2.5-0.5b
 * ```
 */

import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const T = String.fromCharCode(96);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const ADB = process.env.ADB || 'C:/Users/87462/AppData/Local/Android/Sdk/platform-tools/adb.exe';
const MATRIX_PATH = join(REPO, 'benchmark', 'suites', 'neuron-android-matrix.json');

// ---- 参数 ----
function parseArgs(argv) {
  const out = {
    matrix: MATRIX_PATH,
    out: null,
    serial: null,
    port: 18099,
    backend: null,
    model: null,
    platform: 'android',
    reps: 3,
    warmup: 1,
    maxTokens: 64,
    dryRun: false,
    resume: null,
    rerunIds: null,
    deviceRoot: '/data/local/tmp/neuron-bench',
    serverBin: 'neuron_server',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--matrix') out.matrix = resolve(argv[++i]);
    else if (a === '--out') out.out = resolve(argv[++i]);
    else if (a === '--serial') out.serial = argv[++i];
    else if (a === '--port') out.port = Number(argv[++i]);
    else if (a === '--backend') out.backend = argv[++i];
    else if (a === '--model') out.model = argv[++i];
    else if (a === '--platform') out.platform = argv[++i];
    else if (a === '--reps') out.reps = Number(argv[++i]);
    else if (a === '--warmup') out.warmup = Number(argv[++i]);
    else if (a === '--max-tokens') out.maxTokens = Number(argv[++i]);
    else if (a === '--device-root') out.deviceRoot = argv[++i];
    // ⚠️ `serverBin` 早就在 `args` 里（默认值 'neuron_server'），但**没有 CLI 开关**
    //   ⇒ ⇒ 想跑「另一份产物」（例如带 llamacpp / 带 mnn 的那份 neuron）只能改代码
    //   ⇒ ⇒ 这一格补上开关：设备侧 `./<serverBin>` 用哪份产物，由命令行说了算。
    else if (a === '--server-bin') out.serverBin = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--resume') out.resume = resolve(argv[++i]);
    // ⚠ `--rerun id1,id2` ⇒ ⇒ **点名重跑**这几格并合并进 `--resume` 那份报告
    //   （修完一格之后只有受影响的格子该重跑 ⇒ ⇒ 而手改报告里的数字是纪律不许的）
    else if (a === '--rerun') out.rerunIds = new Set(String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean));
    else { console.error('unknown arg: ' + a); process.exit(2); }
  }
  return out;
}

const args = parseArgs(process.argv);
const matrix = JSON.parse(readFileSync(args.matrix, 'utf8'));

/**
 * **序列号按「机型」解析**，不靠人记着传参。
 *
 * ⚠️ **为什么不能只写死一个序列号**：这台折叠屏走 **WiFi adb（mDNS）** ⇒ ⇒ adb 守护进程
 * 一重启，设备重新注册出来的序列号就**带上了「(2)」这类后缀**（实测：
 * `adb-RFCW70FK31W-0kuJYy._adb-tls-connect._tcp` → `adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp`）
 * ⇒ ⇒ 写死的序列号在长跑里必然中途失效 ⇒ ⇒ 长跑直接崩（实测第 4 格崩在「fetch failed」）。
 *
 * ⇒ ⇒ 解析顺序：**显式 `--serial` ＞ 矩阵里记的那个 ＞ 按机型（`model:`/`device:`）在
 * `adb devices -l` 里找**。矩阵里仍然记着序列号（可核对），但**选择逻辑**是活的。
 */
let SERIAL = args.serial || matrix.device.serial;
function adbDeviceLines() {
  try {
    return execFileSync(ADB, ['devices', '-l'], { encoding: 'utf8', timeout: 20000 })
      .split('\n')
      .slice(1)
      .map((l) => l.trim())
      .filter((l) => l.length && l.includes(' device '));
  } catch {
    return [];
  }
}
function resolveSerial() {
  if (args.serial) return args.serial;
  const lines = adbDeviceLines();
  // ⚠️ **mDNS 的序列号里带空格**（`adb-RFCW70FK31W-0kuJYy (2)._adb-tls-connect._tcp`）
  // ⇒ ⇒ **不能**按空白切（实测会切成 `adb-RFCW70FK31W-0kuJYy` ⇒ ⇒ 设备「找不到」）。
  // ⇒ ⇒ 取「 device 」之前的**整段**。
  const serialOf = (line) => line.replace(/\s+device\s+.*$/, '').trim();
  const present = lines.map(serialOf);
  if (present.includes(SERIAL)) return SERIAL;
  const want = (matrix.device.model || '').toUpperCase();
  const codename = (matrix.device.codename || '').toUpperCase();
  const hit = lines.find((l) => {
    const up = l.toUpperCase();
    return (want && up.includes('MODEL:' + want)) || (codename && up.includes('DEVICE:' + codename));
  });
  if (hit) {
    const s = serialOf(hit);
    if (s !== SERIAL) console.log('[neuron-android-cells] 设备换了序列号 ⇒ 改用 ' + s + '（机型匹配；矩阵里记的是 ' + SERIAL + '）');
    return s;
  }
  return SERIAL;
}
SERIAL = resolveSerial();

// ---- adb ----
function adb(argsList, timeoutMs = 30000) {
  return execFileSync(ADB, ['-s', SERIAL, ...argsList], {
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
}
function sh(cmd, timeoutMs = 30000) {
  return adb(['shell', cmd], timeoutMs);
}
function shSafe(cmd, timeoutMs = 30000) {
  try { return sh(cmd, timeoutMs); } catch { return ''; }
}

// ---- 遥测 ----
/** 进程内存：VmRSS ＝ 常驻，VmHWM ＝ 峰值（内核自己记的峰值，不需要采样）。 */
function procMemory(pid) {
  if (!pid) return null;
  const raw = shSafe('cat /proc/' + pid + '/status 2>/dev/null');
  const rss = /VmRSS:\s+(\d+) kB/.exec(raw);
  const hwm = /VmHWM:\s+(\d+) kB/.exec(raw);
  if (!rss) return null;
  return {
    rss_bytes: Number(rss[1]) * 1024,
    peak_rss_bytes: hwm ? Number(hwm[1]) * 1024 : null,
  };
}
function devicePid() {
  // ⚠️ **要问的是「这一轮用的那份产物」** —— 写死 `neuron_server` ⇒ ⇒ 换了
  //   `--server-bin`（带 llamacpp / 带 mnn 的那份）就 pidof 不到 ⇒ ⇒ **内存读数全空**
  //   （VmRSS / VmHWM 取不到，而显存那栏会显示「不在 GPU 列表里」⇒ ⇒ 两者都像「没测到」）。
  const p = shSafe('pidof ' + String(args.serverBin).replace(/^\.\//, '')).trim().split(/\s+/)[0];
  return p && /^\d+$/.test(p) ? p : null;
}

/** 显存（GPU 内存）：`dumpsys gpu` 的 per-proc 行。进程不在列表里 ⇒ 那一格没有 GPU 分配。 */
function gpuMemory(pid) {
  const raw = shSafe('dumpsys gpu', 20000);
  const global = /Global total:\s*(\d+)/.exec(raw);
  let proc = null;
  if (pid) {
    const m = new RegExp('Proc ' + pid + ' total:\\s*(\\d+)').exec(raw);
    if (m) proc = Number(m[1]);
  }
  return {
    global_total_bytes: global ? Number(global[1]) : null,
    proc_bytes: proc,
    proc_listed: proc !== null,
  };
}

function gpuBusy() {
  const raw = shSafe('cat /sys/class/kgsl/kgsl-3d0/gpubusy 2>/dev/null').trim();
  return raw || null;
}

function battery() {
  const raw = shSafe('dumpsys battery');
  const pick = (k) => {
    const m = new RegExp(k + ':\\s*(\\S+)').exec(raw);
    return m ? m[1] : null;
  };
  return {
    ac_powered: pick('AC powered'),
    usb_powered: pick('USB powered'),
    wireless_powered: pick('Wireless powered'),
    status: pick('status'),
    level: pick('level'),
    voltage_mv: pick('voltage'),
    temperature_deci_c: (() => {
      const m = /temperature:\s*(\d+)/.exec(raw);
      return m ? Number(m[1]) : null;
    })(),
    current_ma: (() => {
      const m = /current:\s*(\d+)/.exec(raw);
      return m ? Number(m[1]) : null;
    })(),
  };
}

function thermal() {
  const raw = shSafe('cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null').trim();
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? { raw_milli_c: n, celsius: +(n / 1000).toFixed(1) } : null;
}

/** 设备上其它进程的 CPU 负载（背景噪声基线）—— 横向比较只在同一供电/负载状态下成立。 */
function otherProcessLoad() {
  // ⚠️ **别在设备侧用 `head` 截断**：`dumpsys cpuinfo | head -12` 会把 dumpsys 的管道打断
  // ⇒ ⇒ 它在 stderr 里吐一句「Failed to write while dumping service cpuinfo: Broken pipe」
  // ⇒ ⇒ 取全文、在**宿主侧**截前 12 行。
  const raw = shSafe('dumpsys cpuinfo', 20000);
  const rows = [];
  for (const line of raw.split('\n').slice(0, 14)) {
    const m = /^\s*([\d.]+)%\s+\d+\s+(\S+)/.exec(line);
    if (m) rows.push({ name: m[2], cpu_pct: Number(m[1]) });
  }
  return rows;
}

function collectTelemetry() {
  const pid = devicePid();
  return {
    at: new Date().toISOString(),
    pid,
    memory: procMemory(pid),
    gpu: gpuMemory(pid),
    gpu_busy: gpuBusy(),
    battery: battery(),
    thermal: thermal(),
    other_process_load: otherProcessLoad(),
  };
}

// ---------------------------------------------------------------------------
// neuron 实例生命周期（**每格一个新进程**：pin 是启动时读的）
// ---------------------------------------------------------------------------

/**
 * 起一个设备侧 neuron 实例。
 *
 * ⚠️ **必须持有这个 adb shell 子进程**：detach（`nohup … &` / `setsid`）之后
 * adb 会话一断，进程组被 SIGTERM 带走 ⇒ ⇒ 请求中途空回复（curl exit 52）。
 */
function startNeuron(env) {
  const cmd = [
    'cd ' + args.deviceRoot,
    '&& env',
    // ⚠️ **LD_LIBRARY_PATH 必须给**：MNN / llama.cpp 这两条腿的 C++ 运行时是
    //   **动态链接 NDK 的 `libc++_shared.so`**（bench payload 里带着，9,486,376 B）
    //   ⇒ ⇒ 不给这条路径，设备侧的 linker 直接报「libc++_shared.so not found」
    //   ⇒ ⇒ 那一格会记成「neuron 起不来」，而病根只是**环境变量没给**。
    'LD_LIBRARY_PATH=' + args.deviceRoot,
    'NEURON_MODEL_DIRS=' + args.deviceRoot + '/models',
    'NEURON_HOST=127.0.0.1',
    'NEURON_PORT=' + args.port,
    ...Object.entries(env).map(([k, v]) => k + '=' + v),
    './' + args.serverBin,
  ].join(' ');
  const child = spawn(ADB, ['-s', SERIAL, 'shell', cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = [];
  const cap = (d) => { logs.push(d.toString()); if (logs.length > 400) logs.shift(); };
  child.stdout.on('data', cap);
  child.stderr.on('data', cap);
  return { child, logs };
}

async function stopNeuron(handle) {
  if (!handle) return;
  // ⚠️ **要 kill 的是「这一轮用的那份产物」** —— 之前写死 `killall neuron_server`，
  //   而 `--server-bin` 可以换产物名（带 llamacpp / 带 mnn 的那份）⇒ ⇒ killall 打错名字
  //   ⇒ ⇒ 上一格的进程**留在设备上**（还占着端口）⇒ ⇒ 下一格的实例起不来
  //   ⇒ ⇒ 那一格会被记成「neuron 起不来」，而病根只是**上一格没被杀掉**。
  try { shSafe('killall ' + String(args.serverBin).replace(/^\.\//, ''), 10000); } catch { /* 忽略 */ }
  try { handle.child.kill(); } catch { /* 忽略 */ }
  await new Promise((r) => setTimeout(r, 800));
}

async function waitHealth(port, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/health', { signal: AbortSignal.timeout(3000) });
      if (res.ok) { await res.text(); return { ok: true, waited_ms: timeoutMs - (deadline - Date.now()) }; }
      last = 'HTTP ' + res.status;
    } catch (e) {
      last = String(e.message || e);
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  return { ok: false, error: last };
}

async function getJson(path, timeoutMs = 20000) {
  try {
    const res = await fetch('http://127.0.0.1:' + args.port + path, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { error: 'HTTP ' + res.status, body: (await res.text()).slice(0, 400) };
    return await res.json();
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

// ---------------------------------------------------------------------------
// 测量（口径：**两个平台必须用同一份**）
// ---------------------------------------------------------------------------

/** 提示词固定两条：一条**能判对错**（数字题），一条**能测吞吐**（长输出）。 */
export const PROMPTS = {
  correctness: {
    id: 'correctness',
    text: '只回答一个数字，不要解释：17 + 25 等于几？',
    expect_contains: '42',
  },
  throughput: {
    id: 'throughput',
    text: '请用中文写一段大约 150 字的话，介绍大语言模型是什么。',
    expect_contains: null,
  },
};

/**
 * 流式测一次：TTFT ＝ 请求发出到**第一个内容 token**；decode_ms ＝ 第一个 token 到最后一个。
 * ⚠️ neuron's 流式面**不发 usage** ⇒ ⇒ token 数另取（非流式那次给的权威 `completion_tokens`）。
 */
async function measureStream(promptText) {
  const body = JSON.stringify({
    model: args.modelOverride || currentCell.model,
    messages: [{ role: 'user', content: promptText }],
    max_tokens: args.maxTokens,
    temperature: 0,
    stream: true,
  });
  const t0 = Date.now();
  const res = await fetch('http://127.0.0.1:' + args.port + '/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
    signal: AbortSignal.timeout(600000),
  });
  if (!res.ok) {
    return { ok: false, http_status: res.status, error: (await res.text()).slice(0, 600) };
  }
  let tFirst = null;
  let text = '';
  let chunkCount = 0;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      let obj;
      try { obj = JSON.parse(payload); } catch { continue; }
      chunkCount += 1;
      const delta = obj.choices && obj.choices[0] && obj.choices[0].delta;
      const piece = (delta && (delta.content || delta.reasoning_content)) || '';
      if (piece && tFirst === null) tFirst = Date.now();
      text += piece;
    }
  }
  const tEnd = Date.now();
  return {
    ok: true,
    ttft_ms: tFirst === null ? null : tFirst - t0,
    decode_ms: tEnd - (tFirst === null ? t0 : tFirst),
    total_ms: tEnd - t0,
    chunk_count: chunkCount,
    text: text.trim(),
  };
}

/** 非流式测一次：拿**权威**的 `usage.completion_tokens`（流式面没有）。 */
async function measureNoStream(promptText) {
  const body = JSON.stringify({
    model: args.modelOverride || currentCell.model,
    messages: [{ role: 'user', content: promptText }],
    max_tokens: args.maxTokens,
    temperature: 0,
    stream: false,
  });
  const t0 = Date.now();
  const res = await fetch('http://127.0.0.1:' + args.port + '/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
    signal: AbortSignal.timeout(600000),
  });
  const tEnd = Date.now();
  if (!res.ok) {
    return { ok: false, http_status: res.status, error: (await res.text()).slice(0, 600) };
  }
  const j = await res.json();
  return {
    ok: true,
    total_ms: tEnd - t0,
    usage: j.usage || null,
    completion_tokens: j.usage ? j.usage.completion_tokens : null,
    finish_reason: j.choices && j.choices[0] ? j.choices[0].finish_reason : null,
    text: (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '').trim(),
  };
}

function median(xs) {
  const v = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}

// ---------------------------------------------------------------------------
// 一格怎么跑
// ---------------------------------------------------------------------------

let currentCell = { model: '' };

function deviceModelPath(cell) {
  return args.deviceRoot + '/models/' + cell.capability + '/' + cell.model;
}

/** 这一格要钉的 pin：后端钉在能力槽上，加速开关钉在旋钮上。 */
function pinEnvFor(cell) {
  const env = {
    // ⚠️ **钉的是「分派目标」，不是后端轴上那个 id** —— 「模型族实现变体」那一格
    //    （例如 Mage-VL：后端轴是 candle、实现是 mage_vl）钉成 candle ⇒ ⇒ 跑到
    //    **通用 candle 腿** ⇒ ⇒ 那一格的读数**不是这一格的东西** ⇒ ⇒ 假读数。
    NEURON_TEST_BACKEND: cell.capability + '=' + (cell.neuron_dispatch || cell.backend),
  };
  const eq = cell.accel.indexOf('=');
  const knob = eq >= 0 ? cell.accel.slice(0, eq) : cell.accel;
  const value = eq >= 0 ? cell.accel.slice(eq + 1) : '';
  env.NEURON_TEST_ACCEL = knob + '=' + value;
  if (cell.capability === 'llm') {
    env.NEURON_LLM_DEFAULT_MODEL = cell.model;
    env.NEURON_LLM_MODEL_PATH = deviceModelPath(cell);
  }
  // ⚠️ **每格可以带自己的环境变量**（矩阵的 `env` 段）⇒ ⇒ 例如「把调度器预算抬到
  //   某一格单独试」这类**实验档**可以写在格子里，而不是改全局口径。
  for (const [k, v] of Object.entries(cell.env || {})) env[k] = String(v);
  return { env, knob, value };
}

/** pin 读回 与 请求 是否一致（**不许**只信自己写的标签）。 */
function pinAgrees(pin, cell, knob, value) {
  if (!pin || pin.error) return { agrees: false, why: '读回失败：' + (pin && pin.error) };
  const b = pin.backend_pins && pin.backend_pins[cell.capability];
  const want = cell.neuron_dispatch || cell.backend;
  if (b !== want) {
    return { agrees: false, why: '后端 pin 读回＝' + b + '，请求＝' + want };
  }
  const a = pin.accel_pins && pin.accel_pins[knob];
  if (a !== value) {
    return { agrees: false, why: '加速 pin 读回＝' + a + '，请求＝' + value };
  }
  return { agrees: true, why: null };
}

/**
 * 后端 × 加速档 的**回落表**（逐条钉在 neuron 源码上）。
 *
 * ⚠️ **请求跑通了 ≠ 那一档真生效了**：neuron 的 candle 腿把 `Vulkan` **静默**回落成 CPU
 *（`neuron/src/llm/candle_runtime.rs:548` ⇒ `DeviceSelection::Vulkan => Ok(Device::Cpu)`，
 ***连日志都没有**）⇒ ⇒ 不钉这张表的话，「device=vulkan」那一格会拿 CPU 的读数
 *冒充 Vulkan 读数（**假绿**）。
 */
const ACCEL_FALLBACK = {
  // ⚠️ **Mage-VL 那一族（candle 引擎里的 Mage-VL 实现）**：它的设备档**根本不是开关**
  //    —— neuron's mage_vl/runtime.rs 的 `resolve_device()` **不读** `NEURON_DEVICE`：
  //    `Device::new_cuda(0)` 成功 ⇒ CUDA/BF16；否则 CPU/F32 ⇒ ⇒ 矩阵里那一档是
  //    **记账口径**（渠道的设备档），不是「拧了这个旋钮才切过去的」。
  'mage_vl@device=cpu':
    '这一族的设备是**运行时自选**（neuron/src/mage_vl/runtime.rs 的 `resolve_device()`：`Device::new_cuda(0)` 成功 ⇒ CUDA/BF16；否则 CPU/F32）⇒ ⇒ `NEURON_DEVICE` / `NEURON_TEST_ACCEL` 对这一族**不生效** ⇒ 这一档只是**记账口径**（渠道的设备档）⇒ ⇒ 真跑的是哪一档要看引擎实际用的设备，不是 pin 读回。',
  'mage_vl@device=cuda':
    '同款：这一族**不读** `NEURON_DEVICE`（设备是运行时自选 —— neuron/src/mage_vl/runtime.rs 的 `resolve_device()`）⇒ ⇒ 这一档只是**记账口径**（渠道的设备档）⇒ ⇒ 真跑的是哪一档要看引擎实际用的设备，不是 pin 读回。',
  'candle@device=vulkan':
    'neuron/src/llm/candle_runtime.rs:548 —— `DeviceSelection::Vulkan => Ok(Device::Cpu)`（**静默回落**，连日志都没有）',
  // ⚠️ llama.cpp 腿的 Vulkan 档：**产物里根本没有 Vulkan 后端**（不是「回落」，是「压根没编进来」）。
  //   证据（实测）：aarch64-linux-android 产物（--features candle,llamacpp）里 strings 查不到
  //   `vkCreateInstance` / `ggml_vk` / `ggml_backend_vk`；同一台机上带 MNN 的那份产物**能**查到
  //   `vkCreateInstance`（MNN 的 Vulkan 后端在）⇒ ⇒ 两份产物可直接对照。
  'llamacpp@device=vulkan':
    'neuron 的 Cargo.toml 里**没有** llamacpp 的 vulkan feature（Cargo.toml:614 `llamacpp`、:556 `llamacpp-cuda` ⇒ **没有** vulkan 那一档）⇒ ⇒ llama.cpp 的产物里**没有 Vulkan 后端**（实测：strings 查不到 `vkCreateInstance` / `ggml_vk`）⇒ ⇒ 这一档**全层回落 CPU**（llama.cpp 自己读回 `supports_gpu_offload=false`）',
};

/**
 * ⚠️ **矩阵已经判死的组合** —— 这几种状态不是「跑一下才知道」，而是**结构上跑不起来**：
 *   · not-in-channel —— 渠道里没有这个 neuron feature（要出带这个 feature 的构建）；
 *   · not-wired     —— neuron 只登记了后端位，**运行时没接线**（今天跑不起来）；
 *   · not-in-neuron —— neuron 源码里根本没这个后端。
 *
 * ⚠️ **为什么单独列出来**：这三种的病根完全不同（渠道缺 feature / 缺接线 / 缺后端）
 * ⇒ ⇒ 混成一句「渠道带不了这个后端」＝ 把「接线没做」说成「渠道没带」⇒ ⇒ 读的人
 * 会去改渠道表，而真病在 runtime。
 */
const MATRIX_DEAD = new Set(['not-in-channel', 'not-wired', 'not-in-neuron']);

function matrixDeadReason(cell) {
  if (cell.status_reason) return cell.status_reason;
  if (cell.status === 'not-wired') {
    return 'neuron 只登记了这个后端位，运行时未接线 ⇒ 这一格今天跑不起来（缺的是接线，不是渠道 feature）';
  }
  if (cell.status === 'not-in-neuron') return 'neuron 源码里没有这个后端 ⇒ 这一格不存在';
  return '渠道带不了这个后端';
}

async function runCell(cell) {
  currentCell = cell;
  const { env, knob, value } = pinEnvFor(cell);
  const rec = {
    id: cell.id,
    platform: cell.platform,
    channel: cell.channel,
    model: cell.model,
    capability: cell.capability,
    backend: cell.backend,
    accel: cell.accel,
    accel_kind: cell.accel_kind,
    accel_env: cell.accel_env,
    matrix_status: cell.status,
    availability: { status: 'unavailable', reason: null },
    speed: null,
    memory: null,
    vram: null,
    correctness: null,
    pin_readback: null,
    accel_effective: null,
    accel_fallback_reason: null,
    telemetry: { baseline: null, load: null },
    notes: [],
  };

  // ① 矩阵已经判死的组合 —— 原样带过来，占一行。
  //    ⚠️ 这几种状态不是「跑一下才知道」，而是**结构上跑不起来**：
  //      · not-in-channel —— 渠道里没有这个 neuron feature（要出带这个 feature 的构建）；
  //      · not-wired     —— neuron 只登记了后端位，**运行时没接线**；
  //      · not-in-neuron —— neuron 源码里根本没这个后端。
  if (MATRIX_DEAD.has(cell.status)) {
    rec.availability = { status: 'unavailable', reason: matrixDeadReason(cell) };
    return rec;
  }

  // ② 设备上有没有这枚模型的权重。
  const wpath = deviceModelPath(cell);
  let hasWeights = false;
  // `2>/dev/null`：权重不存在是**常态**（160 多格里只有 1 枚在设备上）⇒ ⇒ 不该刷一屏 ls 报错。
  try { sh('ls -d ' + wpath + ' 2>/dev/null', 20000); hasWeights = true; } catch { hasWeights = false; }
  if (!hasWeights) {
    rec.availability = {
      status: 'unavailable',
      reason: '设备上没有这枚模型的权重（' + wpath + '）—— 矩阵状态：' + cell.status,
    };
    return rec;
  }

  // ③ 起一个专属实例（pin 是启动时读的）。
  const handle = startNeuron(env);
  try {
    const health = await waitHealth(args.port);
    if (!health.ok) {
      rec.availability = { status: 'unavailable', reason: 'neuron 起不来：' + health.error };
      rec.notes.push('server log 尾部：' + handle.logs.join('').slice(-400));
      return rec;
    }

    // ④ pin 读回。
    const pin = await getJson('/v1/test/pin');
    rec.pin_readback = pin;
    const agree = pinAgrees(pin, cell, knob, value);
    if (!agree.agrees) {
      rec.availability = { status: 'partial', reason: 'pin 没钉住：' + agree.why };
      rec.notes.push('读回＝' + JSON.stringify(pin));
      return rec;
    }
    rec.availability = { status: 'available', reason: null };

    // ④b 这一档**真的生效了吗**（pin 读回只说明「请求被钉住了」，不说明「引擎真用了那一档」）。
    // ⚠️ **回落表按「分派目标」查** —— 回落是**执行腿**的事（通用 candle 腿与
    //    candle 引擎里的 Mage-VL 实现**不是同一条腿**）⇒ ⇒ 用后端轴查会张冠李戴。
    const fb = ACCEL_FALLBACK[(cell.neuron_dispatch || cell.backend) + '@' + cell.accel];
    if (fb) {
      rec.accel_effective = false;
      rec.accel_fallback_reason = fb;
      rec.availability = {
        status: 'partial',
        reason: '加速档不成立（回落 CPU）⇒ 下面的数字是 CPU 的读数，不能当这一档的读数：' + fb,
      };
      rec.notes.push('注意：/v1/test/pin 读回的 effective.device 报的是**请求的**档位，不是引擎实际用的设备 ⇒ 读回面本身看不到这种回落。');
    } else {
      rec.accel_effective = true;
    }

    // ⑤ 基线遥测（跑之前）。
    rec.telemetry.baseline = collectTelemetry();

    // ⑥ 预热（把权重加载也算进第一次；正式读数从预热之后取）。
    if (args.warmup > 0) {
      const w = await measureStream(PROMPTS.throughput.text);
      if (!w.ok) rec.notes.push('预热失败：HTTP ' + w.http_status + ' ' + (w.error || '').slice(0, 200));
    }

    // ⑦ 正式读数：吞吐提示词 ×（流式测 TTFT/解码时长 ＋ 非流式拿权威 token 数）。
    const reps = [];
    for (let i = 0; i < args.reps; i++) {
      const s = await measureStream(PROMPTS.throughput.text);
      const n = await measureNoStream(PROMPTS.throughput.text);
      const tokens = n.ok ? n.completion_tokens : null;
      reps.push({
        i,
        stream: s,
        nostream: n,
        tokens_per_s:
          s.ok && n.ok && tokens && s.decode_ms > 0
            ? +(tokens / (s.decode_ms / 1000)).toFixed(3)
            : null,
      });
    }
    // ⚠️ **请求跑不通 ⇒ 这一格不是「可用」** —— 前面那次判定只看「进程起来了 ＋ pin 钉住了」
    //   ⇒ ⇒ 引擎加载失败（HTTP 400 `model_too_large` 之类）会被记成「可用」⇒ ⇒ **假绿**。
    //   ⇒ ⇒ 「可用」必须意味着**真的出结果了**。
    const anyOk = reps.some(
      (r) => (r.stream && r.stream.ok) || (r.nostream && r.nostream.ok)
    );
    // ⚠️ **失败要「最后才落」** —— 下面 `rec.speed = {...}` 与 `rec.memory = {...}`
    //   是**在这之后**赋值的 ⇒ ⇒ 在这里置 null 会被它们**盖掉**（真踩过：闸报
    //   「记「不可用」却带着速度读数」）⇒ ⇒ 这里只**记下**失败与理由，最后再落。
    let failedReason = null;
    if (!anyOk) {
      const first = reps[0] || {};
      const err =
        (first.stream && first.stream.error) ||
        (first.nostream && first.nostream.error) ||
        '请求失败（引擎没能出结果，细节为空）';
      // ⚠️ **加速档本来就不成立的话，那个理由不许被覆盖掉** —— 回落原因与请求失败
      //   是**两件**事（一个是「档位没编进来」，一个是「引擎没出结果」）⇒ ⇒ 并列写。
      const fb = rec.accel_fallback_reason
        ? '；并且这一档本来就不成立：' + rec.accel_fallback_reason
        : '';
      failedReason =
        '请求失败（引擎没能出结果）：' + String(err).slice(0, 300) + fb;
    }
    const ttfts = reps.map((r) => (r.stream.ok ? r.stream.ttft_ms : null));
    const tps = reps.map((r) => r.tokens_per_s);
    const decode = reps.map((r) => (r.stream.ok ? r.stream.decode_ms : null));
    rec.speed = {
      ttft_ms_median: median(ttfts),
      ttft_ms_samples: ttfts,
      tokens_per_s_median: median(tps),
      tokens_per_s_samples: tps,
      decode_ms_median: median(decode),
      total_ms_median: median(reps.map((r) => (r.stream.ok ? r.stream.total_ms : null))),
      completion_tokens_median: median(reps.map((r) => (r.nostream.ok ? r.nostream.completion_tokens : null))),
      reps,
    };

    // ⑧ 正确性判定（「出了字」≠「出了人话」）。
    const cs = await measureStream(PROMPTS.correctness.text);
    const cn = await measureNoStream(PROMPTS.correctness.text);
    const ctext = (cs.ok ? cs.text : '') || (cn.ok ? cn.text : '');
    let verdict = 'error';
    let detail = '请求失败：' + JSON.stringify(cs).slice(0, 200);
    if (cs.ok || cn.ok) {
      if (!ctext) { verdict = 'fail'; detail = '出了请求但没有内容'; }
      else if (ctext.includes(PROMPTS.correctness.expect_contains)) { verdict = 'pass'; detail = '命中期望：' + PROMPTS.correctness.expect_contains; }
      else { verdict = 'mismatch'; detail = '可运行但结果不符（输出里没有 ' + PROMPTS.correctness.expect_contains + '）'; }
    }
    rec.correctness = {
      verdict,
      detail,
      expect_contains: PROMPTS.correctness.expect_contains,
      text: ctext,
      ttft_ms: cs.ok ? cs.ttft_ms : null,
      total_ms: cs.ok ? cs.total_ms : null,
    };

    // ⑨ 负载遥测（跑之后）。
    rec.telemetry.load = collectTelemetry();
    const base = rec.telemetry.baseline;
    const load = rec.telemetry.load;
    rec.memory = {
      baseline_rss_bytes: base && base.memory ? base.memory.rss_bytes : null,
      load_rss_bytes: load && load.memory ? load.memory.rss_bytes : null,
      peak_rss_bytes:
        load && load.memory && load.memory.peak_rss_bytes
          ? load.memory.peak_rss_bytes
          : base && base.memory ? base.memory.peak_rss_bytes : null,
      source: '/proc/<pid>/status 的 VmRSS / VmHWM（VmHWM 是内核记的峰值）',
    };
    // ⚠️ **「不可用」的格子不许带着速度/内存读数**（口径：不可用 ＝ **没有读数**，
    //   而不是「有读数但为零」）⇒ ⇒ 速度与内存都置 null，理由写在这条里。
    if (failedReason) {
      rec.speed = null;
      rec.memory = null;
      rec.availability = { status: 'unavailable', reason: failedReason };
    }
    rec.vram = {
      measured: true,
      proc_bytes: load && load.gpu ? load.gpu.proc_bytes : null,
      global_total_bytes: load && load.gpu ? load.gpu.global_total_bytes : null,
      reason:
        load && load.gpu && load.gpu.proc_listed
          ? 'dumpsys gpu 的 per-proc 行（这一格真的占着 GPU 内存）'
          : '这一格没有 GPU 分配 ⇒ 进程不在 dumpsys gpu 的 Proc 列表里 ⇒ 该进程 GPU 内存＝0（**实测的 0**，不是估算）',
    };
  } finally {
    await stopNeuron(handle);
  }
  return rec;
}

// ---------------------------------------------------------------------------
// 报告
// ---------------------------------------------------------------------------

function fmtBytes(n) {
  if (n === null || n === undefined) return '—';
  if (n === 0) return '0 B';
  const u = ['B', 'KiB', 'MiB', 'GiB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i += 1; }
  return (i === 0 ? v : v.toFixed(1)) + ' ' + u[i];
}

function fmtMs(n) {
  return n === null || n === undefined ? '—' : n + ' ms';
}

function availabilityText(a) {
  if (!a) return '—';
  if (a.status === 'available') return '可用';
  if (a.status === 'partial') return '部分可用（' + (a.reason || '') + '）';
  return '不可用：' + (a.reason || '原因未记录');
}

/** 显存栏：**实测的 0** 与「没测到」是两回事 —— 前者要写出来，后者要写原因。 */
function vramText(v) {
  if (!v) return '—';
  if (v.proc_bytes !== null && v.proc_bytes !== undefined) return fmtBytes(v.proc_bytes);
  if (v.measured) return '0 B（实测：这一格没有 GPU 分配）';
  return '未测到：' + (v.reason || '原因未记录');
}

function correctnessText(c) {
  if (!c) return '—';
  if (c.verdict === 'pass') return '✔ 通过（' + c.detail + '）';
  if (c.verdict === 'mismatch') return '✖ 可运行但结果不符';
  if (c.verdict === 'fail') return '✖ ' + (c.detail || '不通过');
  return '✖ ' + (c.detail || '错误');
}

function renderMd(report) {
  const T = String.fromCharCode(96);
  const L = [];
  L.push('# neuron 后端矩阵 · Android 真机报告');
  L.push('');
  L.push('> 生成时间：' + report.generated_at + ' · 生成器：' + T + report.generator + T);
  L.push('> 设备：' + report.device.model + '（' + report.device.codename + ' / ' + report.device.soc + ' / Android ' + report.device.android + '）');
  L.push('> 序列号：实际用的 ' + T + (report.device.serial_used || report.device.serial) + T + (report.device.serial_used && report.device.serial_used !== report.device.serial ? '（矩阵里记的是 ' + T + report.device.serial + T + ' —— WiFi adb 重连后序列号会漂，见架构文档 §5.1）' : ''));
  L.push('> 矩阵来源：' + T + 'benchmark/suites/neuron-android-matrix.json' + T + '（' + report.matrix_stats.models + ' 枚模型 · ' + report.matrix_stats.cells + ' 格）');
  L.push('> 序列号口径：' + (report.device.serial_policy || '—'));
  L.push('');
  L.push('## 0. 测量口径');
  L.push('');
  const p = report.protocol;
  L.push('| 项 | 取法 |');
  L.push('|---|---|');
  L.push('| TTFT | 请求发出 → **第一个内容 token** 到达（流式面） |');
  L.push('| 吞吐 tok/s | 权威 token 数（非流式 ' + T + 'usage.completion_tokens' + T + '）÷ 解码时长（首个 token → 末个 token） |');
  L.push('| 预热 / 重复 | 预热 ' + p.warmup + ' 次（权重加载算在预热里）＋ 正式 ' + p.reps + ' 次，取**中位数** |');
  L.push('| 生成参数 | max_tokens=' + p.max_tokens + ' · temperature=' + p.temperature + ' · stream（TTFT）／非流式（token 数） |');
  L.push('| 常驻内存 | ' + T + '/proc/<pid>/status' + T + ' 的 VmRSS（跑完时采） |');
  L.push('| 峰值内存 | 同上 VmHWM（内核记的峰值，不靠采样） |');
  L.push('| 显存 | ' + T + 'dumpsys gpu' + T + ' 的 per-proc 行；进程不在列表里 ⇒ 该进程 GPU 内存＝0（**实测的 0**） |');
  L.push('| 功耗 | **未测到** —— 设备 fuelgauge 没有 ' + T + 'current_now' + T + '（只有 device/fg_data/online/power/subsystem/type/uevent/wakeup84） |');
  L.push('| 正确性 | 固定数字题「17 + 25 等于几？」⇒ 期望输出含 ' + T + '42' + T + '；**出了字 ≠ 出了人话** ⇒ 分「通过／可运行但结果不符／失败」 |');
  L.push('| 提示词 | ' + T + 'correctness' + T + '：' + p.prompts.correctness.text + T + ' ／ ' + T + 'throughput' + T + '：' + p.prompts.throughput.text + T + ' |');
  L.push('');
  L.push('## 1. 已测组合（逐格）');
  L.push('');
  const measured = report.rows.filter((r) => r.availability && r.availability.status !== 'unavailable');
  if (!measured.length) {
    L.push('（本次没有跑出任何可用格 —— 原因见第 3 节。）');
  } else {
    L.push('| 模型 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT（中位） | tok/s（中位） | 生成 token | 常驻内存 | 峰值内存 | 显存 | 正确性 |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of measured) {
      L.push('| ' + [
        r.model, r.backend, r.accel,
        availabilityText(r.availability),
        r.accel_effective === null ? '—' : r.accel_effective ? '✔' : '✖（回落 CPU）',
        fmtMs(r.speed ? r.speed.ttft_ms_median : null),
        r.speed && r.speed.tokens_per_s_median !== null ? r.speed.tokens_per_s_median : '—',
        r.speed && r.speed.completion_tokens_median !== null ? r.speed.completion_tokens_median : '—',
        fmtBytes(r.memory ? r.memory.load_rss_bytes : null),
        fmtBytes(r.memory ? r.memory.peak_rss_bytes : null),
        vramText(r.vram),
        correctnessText(r.correctness),
      ].join(' | ') + ' |');
    }
  }
  L.push('');
  L.push('## 2. 总表（组合为行；不可用的组合照样占一行）');
  L.push('');
  L.push('| # | 平台 | 渠道 | 模型 | 能力槽 | 后端 | 加速开关 | 可用性 | 加速档真生效 | TTFT | tok/s | 常驻内存 | 峰值内存 | 显存 | 正确性 |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  report.rows.forEach((r, i) => {
    L.push('| ' + [
      i + 1, r.platform, r.channel, r.model, r.capability, r.backend, r.accel,
      availabilityText(r.availability),
      r.accel_effective === null ? '—' : r.accel_effective ? '✔' : '✖（回落 CPU）',
      fmtMs(r.speed ? r.speed.ttft_ms_median : null),
      r.speed && r.speed.tokens_per_s_median !== null ? r.speed.tokens_per_s_median : '—',
      fmtBytes(r.memory ? r.memory.load_rss_bytes : null),
      fmtBytes(r.memory ? r.memory.peak_rss_bytes : null),
      vramText(r.vram),
      correctnessText(r.correctness),
    ].join(' | ') + ' |');
  });
  L.push('');
  L.push('## 3. 没跑成 / 打折的格子：原因');
  L.push('');
  const byReason = new Map();
  for (const r of report.rows) {
    if (r.availability && r.availability.status === 'available') continue;
    const k = r.availability ? r.availability.reason || r.availability.status : '未知';
    if (!byReason.has(k)) byReason.set(k, []);
    byReason.get(k).push(r.id);
  }
  for (const [k, ids] of byReason) {
    L.push('- **' + k + '** —— ' + ids.length + ' 格' + (ids.length <= 8 ? '：' + ids.join('、') : ''));
  }
  L.push('');
  if (report.windows) {
    L.push('## 4. Windows 侧');
    L.push('');
    L.push('- 状态：**' + report.windows.status + '** —— ' + report.windows.reason);
    L.push('- 「今天就能测」的 Windows 组合数：' + report.windows.ready_cells + '（' + report.windows.breakdown + '）');
    L.push('- 入口：' + T + report.windows.entry + T + '；与 Android 侧**同一份提示词、同一套生成参数、同一套测量口径与打分** ⇒ ⇒ 两边数字可以并排比。');
    L.push('- ⚠️ GPU 不是跨平台的一个档：Windows 的 CUDA 读数**不与** Android 的任何一格合并呈现。');
  }
  L.push('');
  L.push('## 4b. neuron 仓的改动清单（**不在 shadow 工作树里**）');
  L.push('');
  if (!report.neuron_changes) {
    L.push('（报告里没有 neuron 改动清单 —— 生成器没带出来。）');
  } else {
    const nc = report.neuron_changes;
    L.push('> ⚠️ **本次有一部分改动在 neuron 仓，不在 shadow 工作树里** ⇒ ⇒ **不会随 shadow 的合并/PR 走**');
    L.push('> ⇒ 接手的人必须把下面这几处单独带过去，否则矩阵里的 pin 读回面与 mnn 后端位都不存在。');
    L.push('');
    L.push('| 项 | 值 |');
    L.push('|---|---|');
    L.push('| neuron 仓绝对路径 | ' + T + nc.neuron_repo.abs_path + T + ' |');
    L.push('| 在 shadow 工作树里 | ' + (nc.neuron_repo.in_shadow_worktree ? '是' : '**否**') + ' |');
    L.push('| 随 shadow 合并走 | ' + (nc.neuron_repo.follows_shadow_merge ? '是' : '**否**') + ' |');
    L.push('');
    L.push('| 文件 | 这一刀改了什么 | 为什么 |');
    L.push('|---|---|---|');
    for (const c of nc.changes || []) {
      L.push('| ' + T + c.file + T + ' | ' + c.knife + ' | ' + c.why + ' |');
    }
    L.push('');
    L.push('锚点回源核对：' + (nc.verification || '—'));
  }
  L.push('');
  L.push('## 5. 这份报告**没有**证明什么');
  L.push('');
  for (const n of report.limitations) L.push('- ' + n);
  L.push('');
  return L.join('\n');
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main() {
  const all = matrix.cells;
  const selected = all.filter((c) => {
    if (c.platform !== args.platform) return false;
    if (args.backend && c.backend !== args.backend) return false;
    if (args.model && c.model !== args.model) return false;
    return true;
  });

  // ---- 补跑模式：把上一份报告里**崩掉的格子**重跑一遍并原地替换 ----
  //
  // ⚠️ 为什么要有它：长跑里设备掉线／adb 守护进程重启会让**某一格**崩掉
  // ⇒ ⇒ 整轮不能因为一格就重跑（那要几十分钟）⇒ ⇒ 只补崩掉的那几格。
  if (args.resume) {
    const prev = JSON.parse(readFileSync(args.resume, 'utf8'));
    const broken = prev.rows.filter((r) => r.availability && (r.availability.reason || '').includes('跑崩了'));
    // ⚠ **点名重跑**：`--rerun id1,id2` ⇒ ⇒ 只跑这几格 ⇒ ⇒ 每一行的读数都来自
    //   **它自己那一轮**（不许手改报告里的数字）。
    const rerunIds = args.rerunIds && args.rerunIds.size ? [...args.rerunIds] : broken.map((r) => r.id);
    console.log('[neuron-android-cells] 补跑：' + rerunIds.length + ' 格' + (args.rerunIds && args.rerunIds.size ? '（点名的）' : '（崩掉的）'));
    for (const id of rerunIds) {
      const cell = matrix.cells.find((c) => c.id === id);
      if (!cell) { console.log('  · 矩阵里没有这格了，跳过：' + id); continue; }
      SERIAL = resolveSerial();
      try { adb(['forward', 'tcp:' + args.port, 'tcp:' + args.port]); } catch { /* 下一格再试 */ }
      let fresh;
      try {
        fresh = await runCell(cell);
      } catch (e) {
        fresh = Object.assign({}, r, { availability: { status: 'unavailable', reason: '补跑仍然崩了：' + String((e && e.message) || e).slice(0, 300) } });
      }
      prev.rows = prev.rows.map((x) => (x.id === fresh.id ? fresh : x));
      console.log('  · ' + fresh.id + ' ⇒ ' + availabilityText(fresh.availability) +
        (fresh.speed ? ' · TTFT ' + fresh.speed.ttft_ms_median + ' ms · ' + fresh.speed.tokens_per_s_median + ' tok/s' : ''));
    }
    prev.generated_at = new Date().toISOString();
    prev.resumed = { at: new Date().toISOString(), reran: rerunIds };
    const outDir = dirname(args.resume);
    writeFileSync(join(outDir, 'neuron-android-report.json'), JSON.stringify(prev, null, 2) + '\n', 'utf8');
    writeFileSync(join(outDir, 'neuron-android-report.md'), renderMd(prev), 'utf8');
    console.log('[neuron-android-cells] 已更新 ' + join(outDir, 'neuron-android-report.json'));
    return;
  }

  const runnable = selected.filter((c) => !MATRIX_DEAD.has(c.status));
  if (args.dryRun) {
    console.log('[neuron-android-cells] 干跑：计划 ' + selected.length + ' 格（其中矩阵判定结构上跑不起来的 ' + (selected.length - runnable.length) + ' 格会直接记「不可用」）');
    for (const c of runnable) {
      const { env } = pinEnvFor(c);
      console.log('  · ' + c.id + '  ⇒  ' + JSON.stringify(env));
    }
    console.log('[neuron-android-cells] 端口 ' + args.port + ' · 设备 ' + SERIAL);
    return;
  }

  console.log('[neuron-android-cells] 设备 ' + SERIAL + ' · 端口 ' + args.port + ' · 计划 ' + runnable.length + ' 格');
  try { adb(['forward', 'tcp:' + args.port, 'tcp:' + args.port]); } catch (e) { console.error('forward 失败：' + e.message); }

  const measuredIds = new Set(runnable.map((c) => c.id));
  const rows = [];
  for (const c of selected) {
    if (measuredIds.has(c.id)) {
      // ⚠️ **一格坏了不许拖垮整轮**（设备掉线／adb 守护进程重启／模型崩了……）
      // ⇒ ⇒ 单格异常就记「不可用 ＋ 原因」，继续跑下一格；整轮结束时再汇总。
      SERIAL = resolveSerial();
      // 端口转发也要跟着重建（adb 守护进程重启 ⇒ 转发全丢）⇒ ⇒ 每格都补一次。
      try { adb(['forward', 'tcp:' + args.port, 'tcp:' + args.port]); } catch { /* 下一格再试 */ }
      let rec;
      try {
        rec = await runCell(c);
      } catch (e) {
        rec = {
          id: c.id, platform: c.platform, channel: c.channel, model: c.model,
          capability: c.capability, backend: c.backend, accel: c.accel,
          accel_kind: c.accel_kind, accel_env: c.accel_env, matrix_status: c.status,
          availability: { status: 'unavailable', reason: '这一格跑崩了：' + String((e && e.message) || e).slice(0, 300) },
          speed: null, memory: null, vram: null, correctness: null,
          pin_readback: null, accel_effective: null, accel_fallback_reason: null,
          telemetry: { baseline: null, load: null },
          notes: ['单格异常已隔离，不影响其它格'],
        };
      }
      rows.push(rec);
      console.log('  · ' + c.id + ' ⇒ ' + availabilityText(rec.availability) +
        (rec.speed ? ' · TTFT ' + rec.speed.ttft_ms_median + ' ms · ' + rec.speed.tokens_per_s_median + ' tok/s' : ''));
    } else {
      rows.push({
        id: c.id, platform: c.platform, channel: c.channel, model: c.model,
        capability: c.capability, backend: c.backend, accel: c.accel,
        accel_kind: c.accel_kind, accel_env: c.accel_env, matrix_status: c.status,
        availability: { status: 'unavailable', reason: matrixDeadReason(c) },
        speed: null, memory: null, vram: null, correctness: null,
        pin_readback: null, telemetry: { baseline: null, load: null }, notes: [],
      });
    }
  }

  const windowsCells = all.filter((c) => c.platform === 'windows');
  const windowsReady = windowsCells.filter((c) => c.status === 'ready');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  const outDir = args.out || join(REPO, 'benchmark', 'reports-neuron-android', stamp);
  mkdirSync(outDir, { recursive: true });

  const report = {
    schema: 'shadow.neuron-android-report/1',
    generated_at: new Date().toISOString(),
    generator: 'benchmark/tools/neuron-android-cells.mjs',
    device: Object.assign({}, matrix.device, {
      serial_used: SERIAL,
      serial_recorded: matrix.device.serial,
      serial_policy:
        '解析顺序：显式 --serial ＞ 矩阵里记的那个 ＞ 按机型（model: ' + matrix.device.model +
        ' / device: ' + matrix.device.codename + '）在 adb devices -l 里找 ⇒ ⇒ 序列号漂了也不怕',
      serial_fallback_note:
        '⚠️ 这台机走 **WiFi adb（mDNS）** ⇒ adb 守护进程一重启，序列号就可能带上「(2)」这类后缀 ⇒ ⇒ 写死的序列号在长跑里必然中途失效 ⇒ ⇒ 选设备的逻辑是活的（按机型回退），矩阵里仍然记着序列号（可核对）。',
    }),
    // ⚠️ **neuron 仓的改动清单** —— 这一刀有一半改动**不在 shadow 工作树里**
    // ⇒ ⇒ 报告必须带着它走（否则接手的人只合并了 shadow 就以为完事了）。
    neuron_changes: matrix.neuron_changes || null,
    matrix_stats: matrix.stats,
    protocol: {
      prompts: PROMPTS,
      max_tokens: args.maxTokens,
      temperature: 0,
      warmup: args.warmup,
      reps: args.reps,
      ttft_definition: '请求发出到第一个内容 token 到达',
      throughput_definition: '权威 completion_tokens ÷ 解码时长',
      memory_definition: '/proc/<pid>/status 的 VmRSS（常驻）与 VmHWM（峰值）',
      vram_definition: 'dumpsys gpu 的 per-proc 行；不在列表里 ⇒ 该进程 GPU 内存＝0（实测的 0）',
      power_definition: '未测到 —— 设备 fuelgauge 没有 current_now',
    },
    summary: {
      total_rows: rows.length,
      available: rows.filter((r) => r.availability.status === 'available').length,
      partial: rows.filter((r) => r.availability.status === 'partial').length,
      unavailable: rows.filter((r) => r.availability.status === 'unavailable').length,
    },
    rows,
    windows: {
      status: '未跑（排期由用户定）',
      reason: 'Windows 长跑由用户另行排期，本轮只交付入口与计划；入口与 Android 侧共用同一份提示词/生成参数/测量口径/打分。',
      ready_cells: windowsReady.length,
      breakdown: 'desktop-cpu ' + windowsCells.filter((c) => c.channel === 'desktop-cpu' && c.status === 'ready').length + ' 格 ＋ desktop-gpu ' + windowsCells.filter((c) => c.channel === 'desktop-gpu' && c.status === 'ready').length + ' 格',
      entry: 'benchmark/src/neuron_android.rs（bench neuron-android）+ benchmark/suites/neuron-android-e2e.json',
    },
    limitations: [
      '⚠️ **加速开关只有 CPU 这一档真跑出来**：device=vulkan 在 Android 上没有对应的 candle 设备 ⇒ 那一格是「不可用」，不是「没测」。',
      '⚠️ **QNN/HTP 那一列**：neuron 侧**没有**这个开关（加速开关只有 device/dtype/isq/flash-attn 四个）⇒ ⇒ 缺的是 neuron 侧的实现（落点：' + T + 'neuron/src/vision/ort_runtime.rs' + T + ' 的 EP 选择），不是宿主侧能补的旁路；设备侧另有 /dev/adsprpc-smd 权限位限制。',
      '⚠️ **Windows 侧未跑**：CUDA 档需要带 cuda/flash-attn 的 neuron 构建（构建期要 nvcc/CUDA 13.4），本轮不跑。',
      '⚠️ **功耗未测到**：设备 fuelgauge 没有 current_now ⇒ 横向功耗比较无从谈起。',
      '⚠️ **设备有后台负载**（iqiyi / system_server / bilibili 等）⇒ 速度数字带设备噪声；报告里给了每次的其它进程负载行以便对照。',
      '⚠️ 本轮只跑了**移动端渠道编得出来的后端**（candle）；mistralrs/llamacpp/tract/sherpa/ort/litert 在手机上**没有构建产物** ⇒ 那些组合记「渠道带不了」，不是「没测」。',
      '⚠️ **MNN 那一列（4 格）跑的是 bench 侧那份带 mnn 的独立 neuron 实例**（`--features candle,mnn,mnn-vulkan`）⇒ ⇒ **产品渠道 mobile-android 今天还没带这一档**（App 侧那一跳没转发 ⇒ ⇒ 见渠道表 `known_gaps` 的 `mobile-mnn-hop`）⇒ ⇒ 格子的 `product_channel_ready` ＝ false ⇒ ⇒ 别把这一列的数字当成出货能力。',
    ],
  };

  writeFileSync(join(outDir, 'neuron-android-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  writeFileSync(join(outDir, 'neuron-android-report.md'), renderMd(report), 'utf8');
  console.log('[neuron-android-cells] 写入 ' + join(outDir, 'neuron-android-report.json'));
  console.log('[neuron-android-cells] 写入 ' + join(outDir, 'neuron-android-report.md'));
  console.log('[neuron-android-cells] 可用 ' + report.summary.available + ' / 部分 ' + report.summary.partial + ' / 不可用 ' + report.summary.unavailable + '（共 ' + report.summary.total_rows + ' 行）');
}

main().catch((e) => {
  console.error('[neuron-android-cells] 炸了：' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
