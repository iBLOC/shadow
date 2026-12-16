#!/usr/bin/env node
/**
 * 活跑 api-contract 套件 —— 让「打包时契约真跑」成为**结构事实**，而不是愿望。
 *
 * ## 为什么要有这个脚本（2026-12-14 实测）
 *
 * pnpm test:api 报的是「3 个测试文件通过 ／ **71 条断言全 skip**」
 * ⇒ ⇒ 「有 71 个用例」是**假象** ⇒ ⇒ 契约**一条没测**
 * ⇒ ⇒ 而它恰恰是 prebuild（⇒ pnpm tauri build 的 beforeBuildCommand）
 * 跑的那一步 ⇒ ⇒ **出包时证明的是「探针打空」，不是「契约成立」**。
 *
 * ## 这个脚本只干三件事（**判据一个字都不改**）
 *
 * ❶ **打一张真的脑面** —— 「独立大脑 server」形态（encephalon-server）
 *    ⇒ ⇒ 端口**当场挑一个空闲的回环口**（**不是** 60080 那个写死的口
 *    ⇒ ⇒ 那个口上可能坐着**用户桌面端自己的脑面**）⇒ ⇒ 地址由
 *    --port **显式给出** ⇒ ⇒ 再喂给 SHADOW_ENCEPHALON_URL
 *    ⇒ ⇒ **探针地址来源明确**（不再是端脑时代写死的默认值）。
 * ❷ **递两把真钥匙** —— admin token ＋ shadow key（各一把，运行时随机生成）
 *    ⇒ ⇒ 读门（**影子锁 ∪ admin token**；产品实现 src/lib/readDoorHeaders.ts）
 *    两把都能递 ⇒ ⇒ admin 类的探测**做得成** ⇒ ⇒ 不留「缺凭据而跳」。
 * ❸ **跑完报** —— 真的**通过／跳过／失败条数** ⇒ ⇒ 「全 skip」**判红**
 *    ⇒ ⇒ 「跑过但没测」从此**不是绿灯**。
 *
 * ⚠️ **它不碰判据** —— 探针路径（/healthz）、门形态、状态码语义
 * （404 只对带 {id} 占位符的路径放行、其余 404 判红）全部照旧
 * ⇒ ⇒ 这不是「把判据改松来变绿」，是**把地址与钥匙接对**。
 *
 * ## 两种模式（**报告里会写明用了哪一种**）
 *
 * · **自带台架** —— 没给 SHADOW_ENCEPHALON_URL ⇒ 本脚本起一台独立大脑
 *   server（端口＝系统分配的空闲回环口，--port 显式给出）。
 * · **用现成的** —— 给了 SHADOW_ENCEPHALON_URL ⇒ 用调用方给的地址
 *   （CI 里由 workflow 起）。
 *
 * ## 怎么用
 *
 *   cd shadow-desktop
 *   pnpm test:api:live
 *
 * ⚠️ **找不到大脑二进制 ⇒ ⇒ 硬失败**（不许「静默跳过」）
 *   ⇒ ⇒ 编法：cargo build --bin encephalon-server --no-default-features
 *   --features "encephalon hippocampus" -j 1（产物在 target/debug）。
 */

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `--fail-on-skip` ⇒ ⇒ 连「下游没就绪」那种跳过也判红（更严的档）。 */
const FAIL_ON_SKIP = process.argv.includes('--fail-on-skip');

const __dirname = dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(DESKTOP_ROOT, '..');

/** 独立大脑 server 二进制的候选位置（**第一个存在的那个**）。 */
function encephalonBinCandidates() {
  const out = [];
  if (process.env.SHADOW_ENCEPHALON_BIN) out.push(process.env.SHADOW_ENCEPHALON_BIN);
  const roots = [
    process.env.SHADOW_ENCEPHALON_REPO,
    join(REPO_ROOT, '..', 'encephalon'),
    'C:/Projects/iBLOC/encephalon',
    '/home/ibloc/Projects/encephalon',
  ].filter(Boolean);
  for (const root of roots) {
    out.push(join(root, 'target', 'debug', 'encephalon-server.exe'));
    out.push(join(root, 'target', 'debug', 'encephalon-server'));
    out.push(join(root, 'target', 'xplat-scratch', 'encephalon-server-xplat.exe'));
    out.push(join(root, 'target', 'release', 'encephalon-server.exe'));
    out.push(join(root, 'target', 'release', 'encephalon-server'));
  }
  return out;
}

function findEncephalonBin() {
  for (const candidate of encephalonBinCandidates()) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** 挑一个**当场空闲**的回环口 —— 端口由系统分配 ⇒ 不会撞上谁的脑面。 */
function freeLoopbackPort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
}

/** 一把真钥匙（32 字节随机 ⇒ base64url）。**只写文件、不打印**。 */
function randomKey() {
  return randomBytes(32).toString('base64url');
}

/** 大脑的 YAML —— 两把钥匙用**环境变量占位符**（不落明文）。 */
function writeServerConfig(dir, port) {
  const dollar = '$';
  const config = [
    'encephalon:',
    '  id: ""',
    '  instance_name: "api-contract-live"',
    '  bind:',
    '    http: "127.0.0.1:' + port + '"',
    '    mtls: "127.0.0.1:0"',
    '',
    '  admin:',
    '    api_key: "' + dollar + '{ENCEPHALON_ADMIN_KEY}"',
    '',
    '  shadow:',
    '    api_key: "' + dollar + '{ENCEPHALON_SHADOW_KEY}"',
    '',
    '  mds_discovery:',
    '    enabled: false',
    '    encryption_key_id: "default"',
    '    advertise_interval_sec: 30',
    '    discover_interval_sec: 60',
    '',
    '  trust_store:',
    '    auto_accept: false',
    '',
    '  storage:',
    '    neon_url: ""',
    '    pool_max: 10',
    '    audit_log_retention_days: 90',
    '',
    '  wasm_runtime:',
    '    auto_start_on_install: false',
    '    health_check_interval_sec: 30',
    '    max_concurrent_agents: 20',
    '',
    '  a2a_gateway:',
    '    request_timeout_ms: 30000',
    '    rate_limit_per_minute: 1000',
    '    audit_enabled: true',
    '',
  ].join('\n');
  const path = join(dir, 'config.yaml');
  writeFileSync(path, config, 'utf8');
  return path;
}

async function waitForHealth(baseUrl, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = 'no attempt';
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(baseUrl + '/healthz', { signal: AbortSignal.timeout(3000) });
      const body = await resp.text();
      if (resp.ok) return { ok: true, status: resp.status, body };
      last = 'HTTP ' + resp.status;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { ok: false, status: null, body: last };
}

function run(cmd, args, opts) {
  return new Promise((res) => {
    const child = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', (e) => res({ code: 127, stdout, stderr: String(e) }));
    child.on('close', (code) => res({ code: code === null ? 1 : code, stdout, stderr }));
  });
}

/** 数一数 vitest 的 JSON 读数 —— **条数是这里算出来的**，不是抄来的。 */
function summarize(resultJson) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  const failures = [];
  const skips = [];
  for (const file of resultJson.testResults ?? []) {
    for (const t of file.assertionResults ?? []) {
      const title = t.fullName || t.title || '(unnamed)';
      if (t.status === 'passed') passed += 1;
      else if (t.status === 'failed') {
        failed += 1;
        failures.push({ title, messages: (t.failureMessages ?? []).join('\n') });
      } else {
        skipped += 1;
        skips.push({ title, messages: (t.failureMessages ?? []).join('\n') });
      }
    }
  }
  return { passed, failed, skipped, failures, skips, total: passed + failed + skipped };
}

/**
 * 读门的**全部**钥匙（影子锁 ∪ admin token）—— 与产品实现
 * `src/lib/readDoorHeaders.ts` **同一规则**（各有就带、空的绝不带）。
 */
function doorHeaders(adminToken, shadowKey) {
  const headers = { 'Content-Type': 'application/json' };
  const shadow = (shadowKey ?? '').trim();
  const admin = (adminToken ?? '').trim();
  if (shadow) headers['X-Shadow-Key'] = shadow;
  if (admin) headers['X-Admin-Token'] = admin;
  return headers;
}

/** 从用例标题里取出「方法 + 路径」（例：'GET /api/encephalon/status returns …'）。 */
function parseProbe(title) {
  const m = /^(GET|POST|PUT|PATCH|DELETE)\s+(\/\S*)/.exec(String(title ?? '').trim());
  if (!m) return null;
  return { method: m[1], path: m[2] };
}

/**
 * 复核一条跳过 —— **自己再打一次**那个端点 ⇒ ⇒ 由端点的**真回包**判它
 * 到底属哪一类 ⇒ ⇒ **不靠**用例自己说的话。
 *
 * · **401 / 403** ⇒ 门要**它自己的**钥匙 ⇒ ⇒ 这一格的**形状**测不了
 *   ⇒ ⇒ 「健康面」⇒ ⇒ 报出来（**不是**契约问题）。
 * · **503** ⇒ 路由在，但它依赖的下游**没就绪** ⇒ ⇒ 同上。
 * · **200** ⇒ **它明明答得了** ⇒ ⇒ 那条跳过是**假的** ⇒ ⇒ 判红。
 * · **其它 / 判不了** ⇒ 保守 ⇒ ⇒ 判红（不许「解释不清就放过」）。
 */
async function classifySkip(skip, headers, baseUrl) {
  const probe = parseProbe(skip.title);
  if (!probe) {
    return { kind: 'unexplained', detail: '用例标题里没有「方法 + 路径」⇒ ⇒ 判不了' };
  }
  if (probe.method !== 'GET') {
    return {
      kind: 'manual',
      detail: probe.method + ' ⇒ ⇒ 不自动复核（免得有副作用）⇒ ⇒ 要人看',
    };
  }
  try {
    const resp = await fetch(baseUrl + probe.path, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    const body = await resp.text();
    if (resp.status === 401 || resp.status === 403) {
      return {
        kind: 'health',
        detail: '复核 ' + probe.path + ' → HTTP ' + resp.status + '（门要它自己的钥匙）',
      };
    }
    if (resp.status === 503) {
      return {
        kind: 'health',
        detail:
          '复核 ' + probe.path + ' → HTTP 503（路由在，下游没就绪）｜ body: ' + body.slice(0, 160),
      };
    }
    if (resp.ok) {
      return {
        kind: 'fake',
        detail:
          '复核 ' + probe.path + ' → HTTP ' + resp.status + '（它答得了 ⇒ ⇒ 那条跳过是假的）',
      };
    }
    return {
      kind: 'unexplained',
      detail: '复核 ' + probe.path + ' → HTTP ' + resp.status + '｜ body: ' + body.slice(0, 160),
    };
  } catch (e) {
    return {
      kind: 'unexplained',
      detail: '复核 ' + probe.path + ' → THROW ' + (e instanceof Error ? e.message : String(e)),
    };
  }
}

/**
 * 收工：把**自己起的那个**大脑停掉 ⇒ ⇒ **只停这一个 pid**（绝不按端口乱杀
 * —— 那个口上可能坐着**用户的桌面端**）⇒ ⇒ 而且**必须等它真的退了**再走
 * ⇒ ⇒ 否则 Windows 上「kill 完立刻 exit」会撞 libuv 的
 * `UV_HANDLE_CLOSING` 断言（进程崩在收尾上 ⇒ ⇒ 退出码变成一个看不懂的数
 * ⇒ ⇒ **读数被收尾的噪音盖住**）。
 */
async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  const closed = new Promise((res) => child.once('close', () => res(true)));
  try {
    child.kill();
  } catch {
    /* 已经死了 */
  }
  await Promise.race([closed, new Promise((res) => setTimeout(res, 3000))]);
  try {
    child.stdout?.destroy();
    child.stderr?.destroy();
  } catch {
    /* 收尾不该红 */
  }
}

const log = (...args) => console.log('[api-contract:live]', ...args);

async function main() {
  const explicitUrl = (process.env.SHADOW_ENCEPHALON_URL ?? '').trim();
  const started = [];
  let workDir = null;
  let server = null;
  let baseUrl = explicitUrl;
  let addressSource = explicitUrl
    ? '调用方给的 SHADOW_ENCEPHALON_URL'
    : '本脚本起的独立大脑 server（--port 显式给出的随机空闲回环口）';

  try {
    let adminToken = (process.env.SHADOW_TEST_ADMIN_TOKEN ?? '').trim();
    let shadowKey = (process.env.SHADOW_TEST_SHADOW_KEY ?? '').trim();

    if (!explicitUrl) {
      const bin = findEncephalonBin();
      if (!bin) {
        console.error(
          '[api-contract:live] 找不到「独立大脑 server」二进制 ⇒ ⇒ 硬失败（不许静默跳过）\n' +
            '  找过：\n    - ' +
            encephalonBinCandidates().join('\n    - ') +
            '\n  编法：cd <iBLOC>/encephalon && cargo build --bin encephalon-server ' +
            '--no-default-features --features "encephalon hippocampus" -j 1\n' +
            '  或者：SHADOW_ENCEPHALON_BIN = <exe 路径>',
        );
        return 2;
      }
      const port = await freeLoopbackPort();
      workDir = mkdtempSync(join(tmpdir(), 'shadow-api-contract-'));
      const identityDir = join(workDir, 'identity');
      const flowDir = join(workDir, 'flows');
      const lanceDir = join(workDir, 'lance');
      for (const d of [identityDir, flowDir, lanceDir]) mkdirSync(d, { recursive: true });

      if (!adminToken) adminToken = randomKey();
      if (!shadowKey) shadowKey = randomKey();
      // ⚠️ **两把钥匙只写文件、不打印** ⇒ ⇒ 不进日志、不进聊天、不进命令行。
      const adminFile = join(workDir, 'admin.key');
      const shadowFile = join(workDir, 'shadow.key');
      writeFileSync(adminFile, adminToken, 'utf8');
      writeFileSync(shadowFile, shadowKey, 'utf8');
      const configPath = writeServerConfig(workDir, port);

      baseUrl = 'http://127.0.0.1:' + port;
      log('起独立大脑 server：', bin);
      log('  地址（--port 显式给出）=', baseUrl, '｜ 端口来源＝系统分配的空闲回环口');
      log('  钥匙只写文件、不打印：admin=' + adminFile + ' shadow=' + shadowFile);

      server = spawn(bin, ['--port', String(port)], {
        cwd: workDir,
        env: {
          ...process.env,
          ENCEPHALON_ADMIN_KEY: adminToken,
          ENCEPHALON_SHADOW_KEY: shadowKey,
          ENCEPHALON_CONFIG: configPath,
          ENCEPHALON_IDENTITY_DIR: identityDir,
          ENCEPHALON_FLOW_DIR: flowDir,
          HIPPOCAMPUS_DATA_DIR: lanceDir,
          LANCE_URI: 'file://' + lanceDir,
          ENCEPHALON_BIND: '127.0.0.1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      started.push(server);
      let serverLog = '';
      server.stdout.on('data', (d) => {
        serverLog += d.toString();
      });
      server.stderr.on('data', (d) => {
        serverLog += d.toString();
      });
      server.on('error', (e) => {
        serverLog += 'spawn error: ' + String(e) + '\n';
      });

      const health = await waitForHealth(baseUrl, 120000);
      if (!health.ok) {
        console.error(
          '[api-contract:live] 大脑没在 ' + baseUrl + ' 上活起来 ⇒ ⇒ 硬失败\n' +
            '  最后一次读数：' + health.body + '\n' +
            '  —— 大脑自己的日志（末尾 40 行）：\n' +
            serverLog.split('\n').slice(-40).join('\n'),
        );
        return 3;
      }
      log('脑面活了：/healthz →', health.status);
    } else {
      log('用调用方给的脑面：', baseUrl, '（' + addressSource + '）');
      const health = await waitForHealth(baseUrl, 20000);
      if (!health.ok) {
        console.error(
          '[api-contract:live] 给的地址 ' + baseUrl + ' 不通 ⇒ ⇒ 硬失败（最后读数：' +
            health.body + '）',
        );
        return 3;
      }
    }

    // ── 跑契约 ────────────────────────────────────────────────────────────
    const resultFile = join(workDir ?? tmpdir(), 'vitest-result.json');
    const env = {
      ...process.env,
      SHADOW_ENCEPHALON_URL: baseUrl,
      SHADOW_TEST_ADMIN_TOKEN: adminToken,
      SHADOW_TEST_SHADOW_KEY: shadowKey,
      // ⚠️ **严格档** ⇒ ⇒ 脑面不通 ⇒ ⇒ **硬失败**（不是跳过）。
      RUN_API_TESTS: 'force-fail',
    };

    log('跑抓取器（把真地址写进 endpoints.json）…');
    const scrape = await run(process.execPath, ['tests/api-contract/scrape-endpoints.mjs'], {
      cwd: DESKTOP_ROOT,
      env,
    });
    process.stdout.write(scrape.stdout);
    if (scrape.stderr) process.stderr.write(scrape.stderr);
    if (scrape.code !== 0) {
      console.error('[api-contract:live] 抓取器红了 ⇒ ⇒ 硬失败');
      return 4;
    }

    log('跑契约套件（严格档）…');
    // ⚠️ **直接用 node 跑 vitest 的入口**（不走 pnpm）—— Windows 上
    //   `spawn pnpm` 会 ENOENT（pnpm 是 .cmd）⇒ ⇒ 而 .cmd 在打过补丁的
    //   Node 上还得开 shell ⇒ ⇒ 少一层依赖、少一个跨平台坑。
    const vitestEntry = join(DESKTOP_ROOT, 'node_modules', 'vitest', 'vitest.mjs');
    if (!existsSync(vitestEntry)) {
      console.error(
        '[api-contract:live] 找不到 vitest 的入口 ' + vitestEntry +
          ' ⇒ ⇒ 先 pnpm install（--frozen-lockfile）',
      );
      return 5;
    }
    const vitest = await run(
      process.execPath,
      [
        vitestEntry,
        'run',
        '--config',
        'vitest.api.config.ts',
        '--reporter=default',
        '--reporter=json',
        '--outputFile.json=' + resultFile,
      ],
      { cwd: DESKTOP_ROOT, env },
    );
    process.stdout.write(vitest.stdout);
    if (vitest.stderr) process.stderr.write(vitest.stderr);

    let resultJson = null;
    try {
      resultJson = JSON.parse(readFileSync(resultFile, 'utf8'));
    } catch {
      console.error('[api-contract:live] 读不到 vitest 的 JSON 读数 ⇒ ⇒ 判不了');
      return 5;
    }
    const s = summarize(resultJson);

    console.log('');
    log('════ 读数 ════');
    log('脑面地址：' + baseUrl + '（来源：' + addressSource + '）');
    log('通过 ' + s.passed + ' ｜ 跳过 ' + s.skipped + ' ｜ 失败 ' + s.failed + ' ｜ 合计 ' + s.total);
    // ⚠️ **每一条跳过都要复核** —— 不是「用例说它跳了」就算数
    //   ⇒ ⇒ 而是自己**再打一次**那个端点 ⇒ ⇒ 由端点的真回包判它属哪一族。
    const classified = [];
    if (s.skips.length > 0) {
      log('—— 跳过的条目（**逐条列出来** ＋ **自己再打一次**复核）：');
      const headers = doorHeaders(adminToken, shadowKey);
      for (const sk of s.skips) {
        const c = await classifySkip(sk, headers, baseUrl);
        classified.push({ skip: sk, cls: c });
        log('   > ' + sk.title);
        if (sk.messages) log('       用例自己说：' + sk.messages.split('\n')[0]);
        log('       复核结论：' + c.kind + ' —— ' + c.detail);
      }
    }
    if (s.failures.length > 0) {
      log('—— 失败的条目（原文）：');
      for (const f of s.failures) {
        log('   > ' + f.title);
        for (const line of (f.messages ?? '').split('\n').slice(0, 12)) log('       ' + line);
      }
    }
    console.log('');

    if (s.total === 0) {
      console.error('[api-contract:live] **0 条断言跑了** ⇒ ⇒ 这不是契约通过 ⇒ ⇒ 判红');
      return 6;
    }
    if (s.failed > 0) return 7;

    // ⚠️ **跳过要分类** —— 「跳了」不等于「跳得对」：
    //   · `fake`（端点答得了 ⇒ ⇒ 跳过是假的）⇒ ⇒ **判红**。
    //   · `unexplained`（判不了）⇒ ⇒ **判红**（保守）。
    //   · `health`（门要它自己的钥匙／下游没就绪）⇒ ⇒ **报出来**，
    //     默认**不判红**（它证明「路由在」⇒ ⇒ 不是契约问题）
    //     —— 但 `--fail-on-skip` 可以让它也判红。
    const fakeSkips = classified.filter((c) => c.cls.kind === 'fake');
    const unexplained = classified.filter((c) => c.cls.kind === 'unexplained');
    const manual = classified.filter((c) => c.cls.kind === 'manual');
    const health = classified.filter((c) => c.cls.kind === 'health');
    if (fakeSkips.length > 0) {
      console.error(
        '[api-contract:live] 有 ' +
          fakeSkips.length +
          ' 条跳过是**假的**（端点明明答得了）⇒ ⇒ 判红',
      );
      return 8;
    }
    if (unexplained.length > 0) {
      console.error(
        '[api-contract:live] 有 ' + unexplained.length + ' 条跳过**判不了** ⇒ ⇒ 判红（保守）',
      );
      return 8;
    }
    if (manual.length > 0) {
      console.error(
        '[api-contract:live] 有 ' + manual.length + ' 条跳过**要人看**（非 GET，不自动复核）⇒ ⇒ 判红',
      );
      return 8;
    }
    if (health.length > 0) {
      if (FAIL_ON_SKIP) {
        console.error(
          '[api-contract:live] 有 ' + health.length + ' 条跳过（下游没就绪）⇒ ⇒ --fail-on-skip ⇒ ⇒ 判红',
        );
        return 8;
      }
      console.warn(
        '[api-contract:live] ⚠️ 有 ' +
          health.length +
          ' 条跳过 —— 复核确认「门要它自己的钥匙／下游没就绪」⇒ ⇒ **形状测不了**，不是契约问题。',
      );
    }
    log(
      '✅ 契约跑了：' +
        s.passed +
        ' 条通过 / ' +
        s.skipped +
        ' 条跳过（已逐条复核）/ ' +
        s.failed +
        ' 条失败',
    );
    return 0;
  } finally {
    for (const child of started) {
      await stopServer(child);
    }
    if (workDir) {
      try {
        rmSync(workDir, { recursive: true, force: true });
      } catch {
        /* 收尾不该红 */
      }
    }
  }
}

/**
 * ⚠️⚠️ **别急着 `process.exit()`**（2026-12-14 实测踩到）—— Windows 上
 * 「子进程的句柄没关干净就立刻 exit」⇒ ⇒ 撞 libuv 的
 * `UV_HANDLE_CLOSING` 断言 ⇒ ⇒ 进程**崩在收尾上** ⇒ ⇒ 退出码变成一个
 * 看不懂的数（0xC0000409）⇒ ⇒ ⇒ **读数被收尾的噪音盖住** ⇒ ⇒ 明明
 * 「70 条通过」却看着像失败。
 * ⇒ ⇒ 现在：设 `process.exitCode`（读数就是读数）⇒ ⇒ 让进程**自然退**
 * ⇒ ⇒ 兜底 2 秒后才强退。
 */
function finish(code) {
  process.exitCode = code;
  const timer = setTimeout(() => process.exit(code), 2000);
  if (typeof timer.unref === 'function') timer.unref();
}

main().then(
  (code) => finish(code),
  (e) => {
    console.error('[api-contract:live] 自己炸了：', e);
    finish(9);
  },
);
