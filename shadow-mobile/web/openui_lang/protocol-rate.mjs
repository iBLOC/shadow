#!/usr/bin/env node
/**
 * **OpenUI Lang 协议产线率 + 流式首帧** —— 真模型 + **真产物** + 真官方渲染器。
 *
 * ## 这一族测的是哪一段
 *
 * ⚠️ **测的是「移动端这一段」**：模型产出的 OpenUI Lang 程序 ⇒ ⇒ **生产那一份
 * 产物**（assets/openui/openui.bundle.js，官方 @openuidev/react-lang 1.3.0
 * + @openuidev/lang-core 1.3.0）⇒ ⇒ **生产那一份提示词**
 * （assets/openui/openui.prompt.json，官方生成器出的）⇒ ⇒ 官方渲染器。
 *
 * ⚠️ **与桌面端那笔同口径可对照**：
 * · **产线率** = 「这一次的回复能被官方解析器解出组件树 **且** 官方解析器零错」
 *   的比例 ⇒ ⇒ 判据是**官方解析器**给的（不是我们自己数的）⇒ ⇒ 与桌面端
 *   openui.protocolRate.live.test.ts 逐字同口径。
 * · **首帧（WebView 渲染段）** = 「第一块增量喂进渲染器」到「官方渲染器真的
 *   把卡片画上屏（DOM 里有节点）」之间的毫秒数（**我们能控制的那一段**）。
 * · **首帧（端到端段）** = 「发出请求」到「卡片真的画上屏」之间的毫秒数
 *   （**含模型的等待** ⇒ ⇒ 这一段主要由模型决定）。
 *
 * ⚠️ **两段不许混用** —— 渲染段不含模型等待，端到端段含 ⇒ ⇒ 报数时必须
 * 说清是哪一段。
 *
 * ## ⚠️ 这一份读数的**权威等级**
 *
 * ⚠️ **宿主级（jsdom 跑生产产物）** ⇒ ⇒ 它量的是**官方渲染器 + 生产产物**
 * ⇒ ⇒ **不是** Android WebView 那一档（真机那一档由
 * lib/services/openui/openui_surface.dart 的 onFirstPaint 量 ⇒ ⇒ 两个数
 * **分开报**）。
 * ⚠️ jsdom 里 JS→Dart 的桥是**直接函数调用** ⇒ ⇒ **比真机快** ⇒ ⇒ 渲染段
 * 这一格是**下界**。
 *
 * ## 怎么跑
 *
 *     node protocol-rate.mjs --node-modules <path-to-node_modules> --samples 20
 *
 * ⚠️ **模型凭据从本机 ~/.shadow/providers.json 读** ⇒ ⇒ **不落仓库、
 * 不打日志**（那个文件里有 api_key ⇒ ⇒ 只取 base_url／model／key，key
 * 本身**绝不**进日志或报告）。
 *
 * ⚠️ **退出码**：产线率 ≥ 80% ⇒ 0；< 80% ⇒ **1**（按约定停在这里，证据在
 * 报告里）；跑不了（没凭据／端点不通／产物不在）⇒ **2**（**判不了** ≠ 绿）。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', '..', 'assets', 'openui');
const BUNDLE = join(ASSETS, 'openui.bundle.js');
const PROMPT_JSON = join(ASSETS, 'openui.prompt.json');

/** 样本：任务那一族 + 叶区状态那一族（两个组件都要被问到）。 */
const ASKS = [
  '帮我建一个任务：明天上午把发布说明写完，优先级高',
  '把「修掉登录页那个白屏」记成一个待办，状态是进行中',
  '我现在有哪些待办？给我看最重要的那一条',
  '前额叶现在在做什么？给我看它的状态',
  '海马体那边跑得怎么样？显示一下状态',
  '颞叶是不是卡住了？看看它现在的状态和一句话说明',
  '记一个任务：下周把回归测试补齐，中等优先级',
  '把「给客户发报价单」列为逾期任务',
  '端脑的叶区现在谁在干活？给我看状态',
  '列一个任务：更新依赖版本，低优先级',
];

/** 端脑那个系统提示词的**基线**（与桌面端那一族同口径）。 */
const BASELINE_SYSTEM = 'You are the shadow assistant.';

function parseArgs(argv) {
  const out = { nodeModules: '', samples: 20, report: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--node-modules') { out.nodeModules = argv[i + 1] ?? ''; i += 1; continue; }
    if (a.startsWith('--node-modules=')) { out.nodeModules = a.slice('--node-modules='.length); continue; }
    if (a === '--samples') { out.samples = Number(argv[i + 1] ?? 20); i += 1; continue; }
    if (a.startsWith('--samples=')) { out.samples = Number(a.slice('--samples='.length)); continue; }
    if (a === '--report') { out.report = argv[i + 1] ?? ''; i += 1; continue; }
    if (a.startsWith('--report=')) { out.report = a.slice('--report='.length); continue; }
  }
  return out;
}

/** 找一份可用的 node_modules（**显式指定 → 环境变量 → 本地**）。 */
function resolveNodeModules(explicit) {
  const candidates = [
    explicit,
    process.env.SHADOW_OPENUI_NODE_MODULES ?? '',
    join(HERE, 'node_modules'),
  ].filter(Boolean);
  for (const c of candidates) {
    const p = resolve(c);
    if (existsSync(join(p, 'jsdom', 'package.json'))) return p;
  }
  return null;
}

/** 本机供应商配置（**只读**；key **绝不**进日志／报告）。 */
function readProvider() {
  const path = join(homedir(), '.shadow', 'providers.json');
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    const providers = Array.isArray(raw) ? raw : [raw];
    const hit = providers.find(
      (p) =>
        p && typeof p.base_url === 'string' && typeof p.api_key === 'string' &&
        p.api_key.length > 0 && typeof p.selected_model === 'string',
    );
    return hit ?? null;
  } catch {
    return null;
  }
}

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(Math.max(rank, 0), sorted.length - 1)] ?? null;
}

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 起一份**生产那一份产物**（jsdom）⇒ ⇒ 官方渲染器在里头真渲染。
 *
 * ⚠️ **不重新打包** ⇒ ⇒ 量的就是**进 APK 的那一份字节**。
 */
async function openRenderer(nodeModules, bundleSource) {
  const require = createRequire(import.meta.url);
  const { JSDOM } = require(join(nodeModules, 'jsdom'));
  const html =
    '<!doctype html><html><body><div id="openui-root"></div></body></html>';
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const { window } = dom;
  const frames = [];
  window.flutterBridge = {
    postMessage: (s) => {
      try { frames.push(JSON.parse(s)); } catch { /* 坏形状不算帧 */ }
    },
  };
  window.eval(bundleSource);
  // ⚠️ **等产物自己挂上来** —— 官方入口在 DOMContentLoaded 之后挂 React 树 ⇒ ⇒
  // 这一段等的是**产物**（不是我们塞进去的那一段）⇒ ⇒ 量到的是真实启动。
  await new Promise((resolve) => {
    if (window.document.readyState === 'complete') resolve();
    else window.addEventListener('load', resolve, { once: true });
  });
  for (let k = 0; k < 100 && !window.shadowOpenUi; k += 1) {
    await tick(20);
  }
  if (!window.shadowOpenUi) {
    throw new Error('产物没有挂上 window.shadowOpenUi（bundle 形状变了？）');
  }
  return {
    window,
    frames,
    /** 喂一段程序（**与生产那一侧逐字同形**：喂**累积**的那一段）。 */
    feed: (program, streaming) => {
      window.shadowOpenUi.setProgram(program, streaming);
    },
    /** 最近一份「画上屏」的帧。 */
    lastPainted: () => {
      for (let i = frames.length - 1; i >= 0; i -= 1) {
        if (frames[i].painted === true) return frames[i];
      }
      return null;
    },
    /** 最近一份帧（收流后的最终结论）。 */
    lastFrame: () => (frames.length ? frames[frames.length - 1] : null),
    close: () => dom.window.close(),
  };
}

/** 调模型（**流式**）⇒ ⇒ 一块一块吐增量。 */
async function* streamModel(cfg, userText) {
  const response = await fetch(cfg.base_url + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + cfg.api_key,
    },
    body: JSON.stringify({
      model: cfg.selected_model,
      stream: true,
      messages: [
        { role: 'system', content: BASELINE_SYSTEM },
        { role: 'user', content: userText },
      ],
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error('model HTTP ' + response.status);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let idx = buffer.indexOf('\n');
    while (idx >= 0) {
      const line = buffer.slice(0, idx).replace(/\r$/, '').trim();
      buffer = buffer.slice(idx + 1);
      idx = buffer.indexOf('\n');
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      let parsed;
      try { parsed = JSON.parse(payload); } catch { continue; }
      const content = parsed?.choices?.[0]?.delta?.content;
      if (typeof content === 'string' && content.length > 0) yield content;
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const nodeModules = resolveNodeModules(args.nodeModules);
  if (!nodeModules) {
    console.error('找不到可用的 node_modules（jsdom 不在里面）');
    console.error('用法：node protocol-rate.mjs --node-modules <path-to-node_modules>');
    return 2;
  }
  if (!existsSync(BUNDLE) || !existsSync(PROMPT_JSON)) {
    console.error('产物不在 ' + ASSETS + ' ⇒ ⇒ 先跑 build.mjs + gen-prompt.mjs');
    return 2;
  }
  const cfg = readProvider();
  if (!cfg) {
    console.error('~/.shadow/providers.json 里没有可用的云供应商 ⇒ ⇒ 测不了');
    return 2;
  }
  const promptJson = JSON.parse(readFileSync(PROMPT_JSON, 'utf8'));
  const instruction = promptJson.instruction;
  const systemPrompt = promptJson.systemPrompt;
  if (typeof instruction !== 'string' || typeof systemPrompt !== 'string') {
    console.error('openui.prompt.json 里没有 instruction／systemPrompt');
    return 2;
  }
  const bundleSource = readFileSync(BUNDLE, 'utf8');

  const readings = [];
  for (let i = 0; i < args.samples; i += 1) {
    const ask = ASKS[i % ASKS.length];
    // ⚠️ **生产形状**：用户轮 = 官方提示词（instruction）+ 用户真正问的那句。
    const userText = instruction + '\n' + ask;
    const renderer = await openRenderer(nodeModules, bundleSource);
    let reply = '';
    let firstDeltaAt = null;
    let firstPaintAt = null;
    const requestAt = Date.now();
    try {
      for await (const delta of streamModel(cfg, userText)) {
        if (firstDeltaAt === null) firstDeltaAt = Date.now();
        reply += delta;
        renderer.feed(reply, true);
        // ⚠️ **等渲染器把这一帧画完**（React 提交 ⇒ effect ⇒ 查 DOM ⇒ 回报）。
        await tick(0);
        await tick(0);
        const painted = renderer.lastPainted();
        if (painted && firstPaintAt === null) firstPaintAt = Date.now();
      }
      // ⚠️ **收流** ⇒ ⇒ 官方解析器把半截语句收口 ⇒ ⇒ 最终判据在这一刻。
      renderer.feed(reply, false);
      for (let k = 0; k < 8; k += 1) {
        await tick(2);
        const painted = renderer.lastPainted();
        if (painted && firstPaintAt === null) firstPaintAt = Date.now();
      }
    } catch (error) {
      readings.push({
        ask,
        ok: false,
        errorCount: -1,
        rootType: null,
        replyChars: reply.length,
        ttftMs: null,
        firstFrameFromFirstDeltaMs: null,
        firstFrameFromRequestMs: null,
        error: String(error),
        raw: reply.slice(0, 400),
      });
      renderer.close();
      continue;
    }
    const final = renderer.lastFrame();
    readings.push({
      ask,
      // ⚠️ **产线率的判据 = 官方解析器的结论**（与桌面端逐字同口径）。
      ok: !!final && final.rootType !== null && final.errorCount === 0,
      errorCount: final ? final.errorCount : -1,
      rootType: final ? final.rootType : null,
      replyChars: reply.length,
      ttftMs: firstDeltaAt !== null ? firstDeltaAt - requestAt : null,
      firstFrameFromFirstDeltaMs:
        firstPaintAt !== null && firstDeltaAt !== null
          ? firstPaintAt - firstDeltaAt
          : null,
      firstFrameFromRequestMs:
        firstPaintAt !== null ? firstPaintAt - requestAt : null,
      error: null,
      raw: reply.slice(0, 400),
    });
    renderer.close();
    const last = readings[readings.length - 1];
    console.log(
      'sample ' + (i + 1) + '/' + args.samples +
        ' ok=' + last.ok + ' root=' + last.rootType,
    );
  }

  const okCount = readings.filter((r) => r.ok).length;
  const rate = readings.length > 0 ? okCount / readings.length : 0;
  const firstFrameValues = readings
    .map((r) => r.firstFrameFromFirstDeltaMs)
    .filter((v) => typeof v === 'number');
  const e2eValues = readings
    .map((r) => r.firstFrameFromRequestMs)
    .filter((v) => typeof v === 'number');
  const ttftValues = readings
    .map((r) => r.ttftMs)
    .filter((v) => typeof v === 'number');
  const byRoot = {};
  for (const r of readings) {
    const key = r.rootType ?? 'none';
    byRoot[key] = (byRoot[key] ?? 0) + 1;
  }
  const report = {
    authority: 'host-level (jsdom running the production bundle)',
    note:
      '渲染段这一格是下界（jsdom 的桥是直接函数调用 ⇒ ⇒ 比 Android WebView 快）',
    model: cfg.selected_model,
    samples: readings.length,
    okCount,
    protocolRate: rate,
    rootTypes: byRoot,
    firstFrameFromFirstDeltaMs: {
      p50: percentile(firstFrameValues, 50),
      p90: percentile(firstFrameValues, 90),
      max: firstFrameValues.length ? Math.max(...firstFrameValues) : null,
    },
    firstFrameFromRequestMs: {
      p50: percentile(e2eValues, 50),
      p90: percentile(e2eValues, 90),
    },
    modelTtftMs: {
      p50: percentile(ttftValues, 50),
      p90: percentile(ttftValues, 90),
    },
    readings,
  };
  const reportPath =
    args.report ||
    join(homedir(), '.shadow', 'openui-mobile-protocol-rate.json');
  try {
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  } catch {
    /* 报告落点写不了 ⇒ ⇒ 读数仍在控制台 */
  }
  console.log('OPENUI_MOBILE_PROTOCOL_RATE ' + JSON.stringify(report, null, 2));
  console.log('report → ' + reportPath);

  // ⚠️ **停止线**：产线率 < 80% ⇒ ⇒ 这一族**停** ⇒ ⇒ 报证据。
  if (rate < 0.8) {
    console.error('产线率 ' + rate + ' < 0.8 ⇒ ⇒ 按约定停在这里（证据见报告）');
    return 1;
  }
  return 0;
}

process.exit(await main());
