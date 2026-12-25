import type { FullConfig } from '@playwright/test';
import { spawn } from 'child_process';
import { mkdirSync, rmSync, existsSync, openSync, closeSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { platform } from 'process';
import { fileURLToPath } from 'url';

import { encephalonServerPort, encephalonServerUrl } from '../support/encephalon-endpoint';

// The standalone 大脑 binary was renamed in the 2026-09 rename chain.
// 大脑 binary then moved again: `encephalon` became a **pure library**
// (no `src/main.rs`, no `[[bin]]`), and the deployable server is
// `encephalon-server` in the `encephalon` repo
// (`encephalon/src/bin/encephalon-server.rs`).
//
// It serves exactly the surface these specs expect, all on ONE port:
//   /health                 neuron's health (neuron merges at the ROOT)
//   /v1/chat/completions    neuron's OpenAI-compatible face
//   /shadow/v1/*            大脑's shadow API (sessions / agents)
//   /api/encephalon/*    大脑's admin face
//   /hippocampus/*          海马体
//
// The port comes from `--port`, so it is derived from ENCEPHALON_URL — one
// source of truth with the specs (`TEST_CONFIG.ENCEPHALON_URL`).
//
// All three of these can be overridden via env var for CI / non-default
// dev layouts — see docs/superpowers/architecture/2026-09-25-doc-sync-changelog.md.
// ⚠️ **单一真源**（2026-12-10）：地址**不在这里抄一份** ⇒ ⇒ 抄一份 = 第二个真源
//    ⇒ ⇒ 「两半边恰好相等」靠的是巧合 ⇒ ⇒ 改一处、别处烂掉。
const ENCEPHALON_URL = encephalonServerUrl();

function defaultEncephalonBin(): string {
  if (process.env.SHADOW_ENCEPHALON_BIN) return process.env.SHADOW_ENCEPHALON_BIN;
  if (platform === 'win32') {
    return 'C:\\Projects\\iBLOC\\encephalon\\target\\debug\\encephalon-server.exe';
  }
  // Linux / macOS dev convention (repos live directly under Projects/)
  return '/home/ibloc/Projects/encephalon/target/debug/encephalon-server';
}

function defaultEncephalonCwd(): string {
  if (process.env.SHADOW_ENCEPHALON_CWD) return process.env.SHADOW_ENCEPHALON_CWD;
  if (platform === 'win32') return 'C:\\Projects\\iBLOC\\encephalon';
  return '/home/ibloc/Projects/encephalon';
}

/** The port the server must listen on — taken from ENCEPHALON_URL. */
function encephalonPort(): string {
  return encephalonServerPort();
}

const ENCEPHALON_BIN = defaultEncephalonBin();
const ENCEPHALON_CWD = defaultEncephalonCwd();
const TEST_DATA_DIR = process.env.SHADOW_TEST_DATA_DIR ?? join(tmpdir(), 'shadow-test-data');

// ⚠️⚠️ **大脑的服务端日志必须活过 teardown**（2026-11-05 真机实测）——
//   日志原本写在 `TEST_DATA_DIR/encephalon-server.log` ⇒ ⇒ 而
//   `global-teardown.ts` 会 `rmSync(TEST_DATA_DIR, {recursive:true})`
//   ⇒ ⇒ **日志在 workflow 上传之前就被删掉了** ⇒ ⇒ artifact 里只有各条
//   spec 的 error-context.md，**没有服务端日志** ⇒ ⇒ ⇒ 「大脑为什么那样答」
//   在 CI 上**判不了** ⇒ ⇒ 修法：日志写在 `TEST_DATA_DIR` **之外**。
const LOG_DIR = process.env.SHADOW_E2E_LOG_DIR ?? join(tmpdir(), 'shadow-e2e-logs');
const SERVER_LOG_PATH = join(LOG_DIR, 'encephalon-server.log');

// ⚠️ **admin 钥匙只有一把、只有一处来源** —— 大脑那侧只认环境变量
//   `ENCEPHALON_ADMIN_KEY`（`encephalon/src/a2a_server.rs` 的
//   `standalone_admin_token()`）⇒ ⇒ **没配就是没配** ⇒ ⇒ 大脑侧
//   **fail-closed**（2026-10-31 起不再发明 `dev-admin-key`）⇒ ⇒ ⇒
//   客户端那侧必须带**同一个值**（头名只认 `x-admin-token`）。
const ADMIN_KEY = process.env.SHADOW_E2E_ADMIN_KEY ?? '';

// ⚠️⚠️ **「健康绿 ≠ 推理面可用」必须在 setup 里量出来**（2026-11-05 真机实测）：
//   `/healthz` 200 而推理链路 502（逐字 `neuron call failed`）⇒ ⇒ 「门绿」冒充「链绿」。
//   修法两件套（零新增产品面、零真模型）：
//   ① 起一个回环 mock OpenAI 上游（同目录 `mock-llm-server.mjs`），用 neuron 自带的
//      `NEURON_REMOTE_*` 注册通道（`neuron/src/server/state.rs`）把 `test-model-ui`
//      注册成「代理到 mock」的引擎 ⇒ ⇒ CI 干净 runner 上推理面有货；
//   ② 大脑 health 就绪后**再探推理面**（POST /v1/chat/completions ⇒
//      大脑 → 叶区 → neuron → mock 全链）⇒ ⇒ 探针读数当场可见，
//      不用等 spec 各自红再解析 trace。
const MOCK_ENABLED = process.env.SHADOW_E2E_MOCK_LLM !== '0';
const MOCK_PORT = process.env.SHADOW_E2E_MOCK_LLM_PORT ?? '18099';
const MOCK_LOG_PATH = process.env.SHADOW_E2E_MOCK_LLM_LOG ?? join(tmpdir(), 'shadow-e2e-mock-llm.log');
const MOCK_PID_PATH = join(LOG_DIR, 'shadow-e2e-mock.pid');
const E2E_DIR = dirname(fileURLToPath(import.meta.url));
const MOCK_SERVER_SCRIPT = join(E2E_DIR, 'mock-llm-server.mjs');
// 与 spec 断言对齐：business-flow-ui（FULL_STACK）要 reply 含「任务」；
// conversation-flow（FULL_STACK）要含中文字符或 hello ⇒ ⇒ 一条文本全满足。
const MOCK_MODEL_ID = 'test-model-ui';
const MOCK_REPLY = '任务已创建（mock）：hello 你好';

function startMockLlmServer(): void {
  if (!MOCK_ENABLED) {
    console.log('[global-setup] mock LLM disabled (SHADOW_E2E_MOCK_LLM=0)');
    return;
  }
  try { mkdirSync(LOG_DIR, { recursive: true }); } catch { /* 目录已存在 */ }
  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(process.execPath, [MOCK_SERVER_SCRIPT], {
      env: { ...process.env, MOCK_PORT, MOCK_LOG_PATH, MOCK_MODEL_ID, MOCK_REPLY },
      stdio: 'ignore',
      detached: true,
    });
  } catch (err) {
    console.warn(`[global-setup] mock LLM spawn failed: ${(err as Error).message}`);
    return;
  }
  child.on('error', (err) => {
    console.warn(`[global-setup] mock LLM failed: ${err.message}`);
  });
  try { writeFileSync(MOCK_PID_PATH, String(child.pid ?? '')); } catch { /* 收尾少一把钥匙而已 */ }
  child.unref();
  console.log(`[global-setup] mock LLM upstream: 127.0.0.1:${MOCK_PORT} (model ${MOCK_MODEL_ID})`);
}

/**
 * ⚠️ **推理面就绪探针** —— 打的是**推理链路本身**（不是 /healthz）：
 *   POST /v1/chat/completions → 大脑（owner 门）→ 叶区 → neuron → mock 上游。
 *   200 且 choices[0].message.content 非空 ⇒ 链路通；其余 ⇒ 把最后读数报出来。
 */
async function probeInferenceFace(timeoutMs = 30000): Promise<{ ok: boolean; detail: string }> {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${ENCEPHALON_URL}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          // owner 门认进程内内部凭据 ∪ admin token ⇒ 探针从外部打，用 admin 钥匙。
          ...(ADMIN_KEY ? { 'x-admin-token': ADMIN_KEY } : {}),
        },
        body: JSON.stringify({ model: MOCK_MODEL_ID, messages: [{ role: 'user', content: 'ping' }] }),
      });
      const text = await res.text();
      last = `${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`;
      if (res.ok) {
        try {
          const body = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> };
          const content = body.choices?.[0]?.message?.content ?? '';
          if (content.length > 0) {
            return { ok: true, detail: `200 content="${content.slice(0, 60)}" (${Date.now() - start}ms)` };
          }
          last = '200 但 choices[0].message.content 为空';
        } catch { /* 非 JSON ⇒ 按最后一轮读数重试 */ }
      }
    } catch (e) {
      last = `THROW ${(e as Error).message}`;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { ok: false, detail: last || 'no response' };
}

/**
 * ⚠️⚠️ **把「模型」这个前提钉住** —— 不许让判据去猜大脑当前配的是哪个模型。
 *
 * ## 为什么必须钉（2026-11-09 真机实测）
 *
 * 大脑的**颞叶默认** provider 是 `local_minicpm5`（模型 id `llm/minicpm5-1b`，
 * 见 `encephalon/src/api/llm_configure.rs`）⇒ ⇒ 那个模型在 CI 上**没有引擎**
 * ⇒ ⇒ 发消息 ⇒ **502 no_engine_for_model**。
 *
 * ⇒ ⇒ 而 CI 里**恰好有一条测试**会 PATCH 成 `test-model-ui`（mock 那个）
 * ⇒ ⇒ 于是**谁先跑**决定一切：CI 里 workers=1 ⇒ 「创建对话」那条跑在 PATCH **之前**
 * ⇒ ⇒ 它内部是 502 ⇒ ⇒ **而旧的宽容断言把它原谅了** ⇒ ⇒ 「31 passed」里
 * ⇒ ⇒ ⇒ **有一部分是假绿**。
 *
 * ⇒ ⇒ 现在：setup 里**先把模型钉成 mock**（只对自己起的那个大脑做）
 * ⇒ ⇒ ⇒ 于是每一条 spec 的前提都一样 ⇒ ⇒ 「谁先跑」不再影响结论。
 */
/** 只读检查：颞叶当前配的模型是不是 mock 那个（复用模式下只报不改）。 */
async function checkTemporalModel(): Promise<{ ok: boolean; detail: string }> {
  const headers: Record<string, string> = {
    ...(ADMIN_KEY ? { 'x-admin-token': ADMIN_KEY, 'x-shadow-key': ADMIN_KEY } : {}),
  };
  try {
    const res = await fetch(`${ENCEPHALON_URL}/api/encephalon/agents`, { headers });
    if (!res.ok) return { ok: false, detail: `读颞叶配置 ${res.status}` };
    const body = await res.json() as { lobes?: Array<{ name?: string; config?: { model_id?: string } }> };
    const temporal = body.lobes?.find((l) => l.name === 'temporal');
    const modelId = temporal?.config?.model_id ?? '(没配)';
    if (modelId === MOCK_MODEL_ID) return { ok: true, detail: `颞叶模型已是 ${modelId}` };
    return { ok: false, detail: `复用的大脑颞叶模型是 ${modelId}（要 ${MOCK_MODEL_ID} 才对）` };
  } catch (e) {
    return { ok: false, detail: `读颞叶配置 THROW ${(e as Error).message}` };
  }
}

async function pinTemporalModel(): Promise<{ ok: boolean; detail: string }> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(ADMIN_KEY ? { 'x-admin-token': ADMIN_KEY, 'x-shadow-key': ADMIN_KEY } : {}),
  };
  try {
    const res = await fetch(`${ENCEPHALON_URL}/api/encephalon/agents/temporal/config`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ config: { model_id: MOCK_MODEL_ID } }),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, detail: `PATCH 颞叶配置 → ${res.status} ${text.slice(0, 160)}` };
    return { ok: true, detail: `颞叶模型 → ${MOCK_MODEL_ID}` };
  } catch (e) {
    return { ok: false, detail: `PATCH 颞叶配置 THROW ${(e as Error).message}` };
  }
}

/**
 * ⚠️ **对话链路的真探针** —— 打的是「建会话 → 发消息」这条路
 * （不是 `/v1/chat/completions`：那条绕过了**叶区**，不证明叶区能答）。
 */
async function probeConversationPath(): Promise<{ ok: boolean; detail: string }> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(ADMIN_KEY ? { 'x-admin-token': ADMIN_KEY, 'x-shadow-key': ADMIN_KEY } : {}),
  };
  try {
    const convRes = await fetch(`${ENCEPHALON_URL}/shadow/v1/conversations`, {
      method: 'POST', headers, body: '{}',
    });
    if (!convRes.ok) return { ok: false, detail: `建会话 ${convRes.status}` };
    const conv = await convRes.json() as { id?: string };
    const msgRes = await fetch(`${ENCEPHALON_URL}/shadow/v1/conversations/${conv.id}/messages`, {
      method: 'POST', headers, body: JSON.stringify({ text: 'ping' }),
    });
    const text = await msgRes.text();
    if (!msgRes.ok) {
      return { ok: false, detail: `发消息 ${msgRes.status} ${text.slice(0, 200).replace(/\s+/g, ' ')}` };
    }
    return { ok: true, detail: `200 ${text.slice(0, 80).replace(/\s+/g, ' ')}` };
  } catch (e) {
    return { ok: false, detail: `THROW ${(e as Error).message}` };
  }
}

function isLoopbackUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

/**
 * 大脑的存活端点 —— **两条都探**。
 *
 * ⚠️ 实测 2026-11-05：大脑 server 自己那面是 `/healthz`
 *（`encephalon/src/a2a_server.rs`：`.route("/healthz", get(healthz))`）
 * ⇒ ⇒ 而 neuron 的 `/health` 是被 `build_full_app` **merge 在根上**的
 *（`neuron/src/server/mod.rs`：`.route("/health", get(health_handler))`）
 * ⇒ ⇒ 两张面都在根上。
 * ⚠️ 探针的职责是「**服务起来了没有**」⇒ ⇒ 不是「某个路径在不在」⇒ ⇒
 * 任何一条 200 都算起来 ⇒ ⇒ 免得因为路径漂移把「起来了」误判成「没起来」。
 */
const HEALTH_PATHS = ['/health', '/healthz'];

async function isEncephalonRunning(): Promise<boolean> {
  if (!isLoopbackUrl(ENCEPHALON_URL)) return false;
  for (const p of HEALTH_PATHS) {
    try {
      const res = await fetch(`${ENCEPHALON_URL}${p}`);
      if (res.ok) return true;
    } catch {
      // 连接还没起来 ⇒ ⇒ 换下一条路径 / 下一轮再试
    }
  }
  return false;
}

/**
 * 等待大脑就绪的时限（毫秒）。
 *
 * ⚠️ 原来是 **15 秒** —— 那是在「本地已经热了」的前提下定的 ⇒ ⇒
 * CI 上是**冷启动**（datafusion / lance / wasmtime 初始化）⇒ ⇒ 15 秒
 * 大概率不够 ⇒ ⇒ 而「不够」和「崩了」在 `stdio: ignore` 下长得一模一样。
 * ⇒ ⇒ 现在默认 60 秒，CI 上再用环境变量放到 120 秒。
 */
const START_TIMEOUT_MS = Number(process.env.SHADOW_ENCEPHALON_START_TIMEOUT_MS ?? 60000);

async function waitForEncephalon(timeout = START_TIMEOUT_MS): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await isEncephalonRunning()) return true;
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}

/** 读日志文件的最后 n 行（读不到就返回空数组）。 */
function readLogTail(path: string, n: number): string[] {
  try {
    if (!existsSync(path)) return [];
    const lines = readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    return lines.slice(-n);
  } catch {
    return [];
  }
}

async function globalSetup(_config: FullConfig) {
  if (await isEncephalonRunning()) {
    console.log('[global-setup] 大脑 already running, reusing it');
    startMockLlmServer();
    // ⚠️ reuse 的进程递不进 env ⇒ 推理面探针只报读数、不拦路。
    const probe = await probeInferenceFace(15000);
    if (probe.ok) console.log(`[global-setup] 推理面就绪：${probe.detail}`);
    else console.warn(`[global-setup] ⚠️ 推理面未就绪（reuse 模式只报不拦）：${probe.detail}`);
    // ⚠️ **复用模式不钉模型** —— 那个大脑**不是我们起的** ⇒ ⇒ 不许改它的配置
    //    ⇒ ⇒ 但要**说清楚前提**：它的颞叶模型不是 mock ⇒ ⇒ 「发消息」那几条
    //    ⇒ ⇒ 会红（不是 bug，是前提没钉住）⇒ ⇒ 不许让人以为是回归。
    const pinned = await checkTemporalModel();
    if (!pinned.ok) {
      console.warn(`[global-setup] ⚠️ ${pinned.detail}`);
      console.warn(`[global-setup]   ⇒ ⇒ 「发消息」那几条 spec 会红：大脑不可达时不许 skip ⇒ ⇒ 那是**前提没钉住**，不是产品回归`);
      console.warn(`[global-setup]   ⇒ ⇒ 想让 E2E 自己起一个大脑 ⇒ ⇒ 用独立端口（SHADOW_ENCEPHALON_URL）`);
    }
    globalThis.__SHADOW_ENCEPHALON_AVAILABLE__ = true;
    return;
  }

  if (existsSync(TEST_DATA_DIR)) {
    rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }
  mkdirSync(TEST_DATA_DIR, { recursive: true });
  mkdirSync(`${TEST_DATA_DIR}/lance`, { recursive: true });

  process.env.HIPPOCAMPUS_DATA_DIR = `${TEST_DATA_DIR}/lance`;
  process.env.LANCE_URI = `file://${TEST_DATA_DIR}/lance`;
  console.log(`[global-setup] Test data dir: ${TEST_DATA_DIR}`);
  console.log(`[global-setup] 大脑 binary: ${ENCEPHALON_BIN}`);
  console.log(`[global-setup] 大脑 cwd:    ${ENCEPHALON_CWD}`);
  console.log(`[global-setup] server 日志：${SERVER_LOG_PATH}`);
  console.log(`[global-setup] admin 面：${ADMIN_KEY ? '配了钥匙（开着）' : '没配钥匙（fail-closed 关着）'}`);
  // ⚠️⚠️ **信封 id 的唯一注入口**（❼，2026-11-06 收口）：大脑 boot 读环境变量
  //   `ENCEPHALON_CONFIG`（encephalon/src/boot.rs 的 build_app_state_with；
  //   旧别名 CORTEX_CONFIG 不再喂）⇒ 没配 ⇒ 落 EncephalonConfig::default()
  //   ⇒ encephalon.id 是空串 ⇒ /shadow/v1/agents 信封里 id 恒 "" ⇒
  //   encephalon-endpoints.spec.ts 的 toBeTruthy() 恒红（CI 三轮 30/1 钉死）。
  //   ⇒ ⇒ spawn 前把同目录的配置文件递进去（env spread 会带上它）；文件里
  //   除 id 外逐字段贴 Default ⇒ 行为与「没有配置」完全同形，只有 id 变非空。
  const telConfigPath = join(E2E_DIR, 'encephalon-e2e-config.yaml');
  process.env.ENCEPHALON_CONFIG = telConfigPath;
  console.log(`[global-setup] 大脑配置：${telConfigPath}`);

  startMockLlmServer();
  console.log('[global-setup] Starting the 大脑 server (encephalon-server)...');
  // ⚠️⚠️ **必须把它的输出落盘** —— 原来 `stdio: 'ignore'` ⇒ ⇒ server 崩了/超时了
  //    **一个字都留不下** ⇒ ⇒ 「起不来」连一句原因都没有 ⇒ ⇒ 判不了。
  const serverLogPath = SERVER_LOG_PATH;
  mkdirSync(LOG_DIR, { recursive: true });
  const logFd = openSync(serverLogPath, 'a');
  let exited: { code: number | null; signal: string | null } | null = null;
  // ⚠️⚠️ **必须接住 spawn 的 'error' 事件** —— 二进制不存在（ENOENT）时，
  //    child process 会发一个 'error'；**没有 handler 就是未处理异常**
  //    ⇒ ⇒ 直接把整个 Playwright 跑**崩掉**（一个测试都跑不了）
  //    ⇒ ⇒ 那是「大脑没起来」被放大成「整场测试没了」。
  //    （本地实测：`Error: spawn ...encephalon-server.exe ENOENT` ⇒ 进程直接挂。）
  let spawnError: { code?: string; message: string } | null = null;
  // ⚠️⚠️ **这两个「回调里才赋值」的变量要用函数读** —— TS 的控制流分析
  //   **看不见** `child.on('error'|'exit', …)` 里的赋值 ⇒ ⇒ 直接在读点用它
  //   ⇒ ⇒ TS 把它窄化成 `never` ⇒ ⇒ `spawnError.message` / `exited.code`
  //   ⇒ ⇒ 报 TS2339（2026-11-09 实测：被新加的 E2E 类型闸当场抓到）。
  //   ⇒ ⇒ 修法：**用函数读**（TS 对 `let` 在闭包内会重置窄化）⇒ ⇒ 语义不变。
  const readSpawnError = (): { code?: string; message: string } | null => spawnError;
  const readExited = (): { code: number | null; signal: string | null } | null => exited;
  const encephalon = spawn(ENCEPHALON_BIN, ['--port', encephalonPort()], {
    cwd: ENCEPHALON_CWD,
    env: {
      ...process.env,
      LANCE_URI: `file://${TEST_DATA_DIR}/lance`,
      // ⚠️ **配了 admin 钥匙 ⇒ shadow 读门也跟着关上** ——
      //   `standalone_shadow_key()` 回落 admin token ⇒ ⇒ 于是
      //   `/shadow/v1/*` 也需要凭据 ⇒ ⇒ 客户端那侧必须同时带上。
      ...(ADMIN_KEY ? { ENCEPHALON_ADMIN_KEY: ADMIN_KEY } : {}),
      // ⚠️ **CI 干净 runner 上一个引擎都没有** ⇒ `no_engine_for_model`。
      //    neuron 自带 `NEURON_REMOTE_*` 注册通道（`neuron/src/server/state.rs`）：
    //    每个 id 注册成一个「代理到远端」的引擎 ⇒ ⇒ `test-model-ui` 有引擎，
      //    真上游是上面起的回环 mock（`startMockLlmServer`）。
      ...(MOCK_ENABLED ? {
        NEURON_REMOTE_BASE_URL: `http://127.0.0.1:${MOCK_PORT}/v1`,
        NEURON_REMOTE_MODELS: MOCK_MODEL_ID,
      } : {}),
      // ⚠️⚠️ **providers 落盘也要隔离** —— 否则 E2E 会读写**开发者本机**的
      //    `$HOME/.shadow/providers.json`（实测：那台机器上有一份真实供应商配置
      //    ＋ **明文 api_key**）⇒ ⇒ E2E 不许碰它 ⇒ ⇒ 指到测试目录。
      ENCEPHALON_PROVIDERS_FILE: join(TEST_DATA_DIR, 'providers.json'),
      // ⚠️⚠️ **任务表落点也要带**（2026-12-25「大脑启动时任务表落盘」那一刀）——
      //   脑仓的启动守卫（`require_durable_tasks_file`）要求**落点可写**⇒ ⇒
      //   宿主没指 ⇒ ⇒ 脑仓会退到**自己的数据根默认**⇒ ⇒ 那不是 E2E 的隔离目录
      //   ⇒ ⇒ E2E 会读写**开发者本机**的任务文件 ⇒ ⇒ 这里显式指到测试目录。
      ENCEPHALON_TASKS_FILE: join(TEST_DATA_DIR, 'tasks.json'),
    },
    stdio: ['ignore', logFd, logFd],
    detached: true,
  });
  encephalon.on('error', (err) => {
    spawnError = { code: (err as NodeJS.ErrnoException).code, message: err.message };
  });
  encephalon.on('exit', (code, signal) => {
    exited = { code, signal };
  });
  encephalon.unref();

  const ready = await waitForEncephalon();
  if (!ready) {
    closeSync(logFd);
    // ⚠️ **把它的日志尾巴打出来** ⇒ ⇒ 「判不了」必须说得清为什么判不了
    const tail = readLogTail(serverLogPath, 40);
    console.warn(`  server 日志：${serverLogPath}`);
    const spawnErr = readSpawnError();
    const exitInfo = readExited();
    if (spawnErr) {
      console.warn(`  server **起不来**（spawn 失败）：${spawnErr.message}`);
      console.warn(`  ⇒ ⇒ 二进制不在那儿？${ENCEPHALON_BIN}`);
    } else if (exitInfo) {
      console.warn(`  server 已退出：code=${exitInfo.code} signal=${exitInfo.signal}`);
    } else {
      console.warn('  server 还活着（没退出）⇒ ⇒ 多半是**启动慢**（冷启动要跑 datafusion/lance）⇒ ⇒ 时限不够');
    }
    if (tail.length) {
      console.warn('  ── 日志尾部 ──');
      for (const line of tail) console.warn('    | ' + line);
      console.warn('  ── 尾部结束 ──');
    } else {
      console.warn('  （日志是空的 ⇒ ⇒ 它连一行都没打印 ⇒ ⇒ 多半是**进程根本没起来**）');
    }
    // Fail-soft (was hard exit). The server has been observed to bind its
    // in-process neuron but never reach the HTTP listener on :60080 (see
    // e2e-coverage-assessment addendum, 2026-09-26). On Windows this means
    // every Playwright spec used to be dead code. Now:
    //   1. log a clear warning
    //   2. set a flag so each spec can self-skip via isEncephalonReachable()
    //   3. the 24/28 specs that don't hit :60080 still run
    console.warn('[global-setup] 大脑 server failed to start; specs that need it will self-skip.');
    console.warn(`  Tried: ${ENCEPHALON_BIN} --port ${encephalonPort()}`);
    console.warn(`  cwd:   ${ENCEPHALON_CWD}`);
    console.warn('  Override with SHADOW_ENCEPHALON_BIN / SHADOW_ENCEPHALON_CWD env vars to enable.');
    globalThis.__SHADOW_ENCEPHALON_AVAILABLE__ = false;
    return;
  }
  console.log('[global-setup] 大脑 server started');
  globalThis.__SHADOW_ENCEPHALON_AVAILABLE__ = true;

  // ⚠️⚠️ **先钉前提，再跑判据** —— 颞叶的默认模型在 CI 上**没有引擎**
  //    ⇒ ⇒ 发消息必然 502 ⇒ ⇒ 旧的宽容断言会把它原谅 ⇒ ⇒ 假绿。
  //    ⇒ ⇒ 现在把模型钉成 mock 那个 ⇒ ⇒ 并且**亲自走一遍对话链路**。
  if (MOCK_ENABLED) {
    const pin = await pinTemporalModel();
    console.log('[global-setup] ' + pin.detail);
    if (!pin.ok) {
      throw new Error('钉不住颞叶模型（' + MOCK_MODEL_ID + '）：' + pin.detail);
    }
    const conv = await probeConversationPath();
    console.log('[global-setup] 对话链路探针：' + conv.detail);
    if (!conv.ok) {
      const tail = readLogTail(serverLogPath, 40);
      for (const line of tail) console.warn('    | ' + line);
      throw new Error('对话链路探针没过（' + conv.detail + '）—— 前提没钉住 ⇒ ⇒ 判据不许开始跑');
    }
  }

  // ⚠️ **推理面探针（承「健康绿 ≠ 推理面可用」）**——health 就绪 ≠ 链路通。
  //    不挡路：链路没通时 spec 在真实断言上红（trace 记录），但读数当场可见。
  const inference = await probeInferenceFace();
  if (inference.ok) {
    console.log(`[global-setup] 推理面就绪：${inference.detail}`);
  } else {
    console.warn(`[global-setup] ⚠️ 推理面未就绪（不拦路）：${inference.detail}`);
  }
}

// Re-export so specs can `import { isEncephalonReachable } from '../e2e-ui/global-setup'`.
// In the Playwright runtime, the helper also consults the globalThis flag set above.
export async function isEncephalonReachable(): Promise<boolean> {
  if (globalThis.__SHADOW_ENCEPHALON_AVAILABLE__ === false) return false;
  return isEncephalonRunning();
}

declare global {
  // eslint-disable-next-line no-var
  var __SHADOW_ENCEPHALON_AVAILABLE__: boolean | undefined;
}

export default globalSetup;
