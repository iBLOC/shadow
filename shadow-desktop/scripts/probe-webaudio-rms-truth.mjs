#!/usr/bin/env node
/**
 * ⚠️ **桌面端 VAD 的「真浏览器真振幅」探针**（2026-11-24）
 *
 * ## 这一格为什么空着
 *
 * 桌面端的 VAD 吃的是**真麦克风的真能量**（WebAudio RMS）⇒ ⇒ 单测里喂的是
 * **手写的数字**⇒ ⇒ 「absoluteFloor 0.02／noiseFactor 3／hangover 800ms／
 * maxThreshold 0.35」这四个阈值**从没在真环境里量过一次** ⇒ ⇒ **真浏览器那一格
 * 一直欠着**。
 *
 * ## 这一把怎么量
 *
 * ❶ **真 Chrome**（--headless=new）⇒ ⇒ **真的** WebAudio ⇒ ⇒ **真的**
 *    AnalyserNode ⇒ ⇒ **真的** 麦克风输入路径。
 * ❷ **假麦克风设备**（--use-fake-device-for-media-stream）⇒ ⇒ 麦克风那一格
 *    不需要真人 ⇒ ⇒ **可自动、可复跑**。
 * ❸ **喂一段合成音频**（--use-file-for-fake-audio-capture）⇒ ⇒ 输入是
 *    **已知形状**：安静 → 「说话」→ 安静 ⇒ ⇒ 判据可以**按形状**判。
 *    ⚠️ 但它**不是真人真麦克风** ⇒ ⇒ 本探针给的是「**链通不通 ＋ 阈值在某个
 *    幅度下行为如何**」⇒ ⇒ 「真人真环境的幅度分布」**仍然欠着**。
 *    ⚠️ **安静环境只压到「绝对下限」那一档** ⇒ ⇒ 另外两档（相对档／封顶档）
 *    由 **probe-webaudio-threshold-regimes.mjs** 压。
 * ❹ **量的是产品模块**：探针 scripts/vad-probe/main.ts **直接 import**
 *    src/lib/voiceEndpointDetector.ts ⇒ ⇒ 不是抄一份逻辑。
 *    ⚠️ 打包用 **esbuild**（vite 自带的那个）—— ⚠️ **不用 vite dev server**：
 *    实测它在这条 .ts 请求上**挂住**（stderr 全空、请求永不返回）⇒ ⇒
 *    ⇒ 改用 esbuild 打包 ＋ **自带的极简 http 服务器**（127.0.0.1 是
 *    **secure context** ⇒ ⇒ getUserMedia 可用）。
 *
 * ## 退出码
 *
 * - **0** —— 全过
 * - **1** —— 有红（读数拿到了，但有判据不成立）
 * - **2** —— **判不了**（Chrome 起不来／麦克风拿不到／页面没跑起来）
 *   ⇒ ⇒ **绝不**把「没读到」当成「读到的是安静」⇒ ⇒ **零值不许当读数**。
 *
 * ⚠️ **不许在跑全套测试的同时跑这把** —— 它会起 Chrome、占端口。
 */

import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findChrome,
  resolveEsbuild,
  writeWav,
  bundleProbe,
  startServer,
  runScenario,
} from './vad-probe/harness.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESK_ROOT = join(HERE, '..');
const HTTP_PORT = Number(process.env.SHADOW_VAD_HTTP_PORT ?? 5199);
const CDP_PORT = Number(process.env.SHADOW_VAD_CDP_PORT ?? 9333);

/** 这一把喂的形状：安静 → 说话 → 安静（**判据按形状判**）。 */
const SEGMENTS = [
  { ms: 1200, amp: 0.0025, tone: false },
  { ms: 2200, amp: 0.30, tone: true },
  { ms: 1800, amp: 0.0025, tone: false },
];

const checks = [];
const check = (id, ok, detail) => {
  checks.push({ id, ok, detail });
};

async function main() {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error('❌ 找不到 Chrome/Edge ⇒ ⇒ **判不了**');
    process.exit(2);
  }
  const esbuildBin = resolveEsbuild(DESK_ROOT);
  if (!esbuildBin) {
    console.error('❌ 找不到 esbuild ⇒ ⇒ **判不了**');
    process.exit(2);
  }

  const tmp = mkdtempSync(join(tmpdir(), 'shadow-vad-probe-'));
  const wavPath = join(tmp, 'fake-mic.wav');
  const wavInfo = writeWav(wavPath, SEGMENTS);
  const outDir = join(tmp, 'www');
  mkdirSync(outDir, { recursive: true });

  let server = null;
  try {
    // ⚠️ **打包器返回成功 ≠ 产物存在** ⇒ ⇒ 打包后**必须核对产物**。
    const bundle = await bundleProbe(outDir, esbuildBin, DESK_ROOT);
    console.log('· 探针已打包（' + bundle.bytes + ' 字节）');

    server = await startServer(outDir, HTTP_PORT);
    console.log('· http 就绪 :' + HTTP_PORT);

    const run = await runScenario({
      chromePath,
      cdpPort: CDP_PORT,
      userDataDir: join(tmp, 'chrome-profile'),
      wavPath,
      httpPort: HTTP_PORT,
      durationMs: 9000,
    });
    console.log('· Chrome 就绪（' + chromePath + '）');

    if (run.probe.error) {
      console.error('❌ 探针报错了：' + run.probe.error + ' ⇒ ⇒ **判不了**');
      process.exit(2);
    }

    const probe = run.probe;
    const levels = probe.levels.map((x) => x[1]);
    const ats = probe.levels.map((x) => x[0]);
    const speechStart = probe.events.find((e) => e.type === 'speech-start') ?? null;
    const endpoints = probe.events.filter((e) => e.type === 'endpoint');

    const max = levels.length ? Math.max(...levels) : 0;
    const min = levels.length ? Math.min(...levels) : 0;
    const hotIdx = levels.findIndex((v) => v > 0.1);
    const hotCount = levels.filter((v) => v > 0.1).length;
    const coldCount = levels.filter((v) => v < 0.02).length;

    check('T1 读到了足够的拍数（≈9s@50ms）', levels.length >= 120, levels.length + ' 拍');
    check('T2 能量**在变**（不是恒定假值）', max - min > 0.05, 'min=' + min.toFixed(5) + ' max=' + max.toFixed(5));
    check('T3 既有「说话」高拍又有「安静」低拍', hotCount >= 20 && coldCount >= 20, 'hot=' + hotCount + ' cold=' + coldCount);
    check('T4 判定出了「开口」', !!speechStart, speechStart ? '@' + speechStart.at + 'ms' : '无');
    check('T5 判定出了「端点」', endpoints.length >= 1, endpoints.length + ' 个');
    if (speechStart && hotIdx >= 0) {
      const firstHotAt = ats[hotIdx];
      check('T6 开口**不早于**第一拍高能量（且 400ms 内跟上）',
        speechStart.at >= firstHotAt && speechStart.at - firstHotAt <= 400,
        'firstHot=' + firstHotAt + 'ms speechStart=' + speechStart.at + 'ms');
      check('T7 端点在开口之后', endpoints.length === 0 || endpoints[0].at > speechStart.at,
        endpoints.length ? 'endpoint@' + endpoints[0].at + 'ms' : '无端点');
    } else {
      check('T6 开口**不早于**第一拍高能量', false, '缺 speech-start 或缺高能量');
      check('T7 端点在开口之后', false, '缺前置读数');
    }

    console.log('');
    console.log('—— 真振幅读数 ——');
    console.log('  拍数            : ' + levels.length);
    console.log('  能量 min/max    : ' + min.toFixed(5) + ' / ' + max.toFixed(5));
    console.log('  高拍(>0.1)/低拍 : ' + hotCount + ' / ' + coldCount);
    console.log('  阈值变化点      : ' + probe.thresholds.length + ' 末值 ' +
      (probe.thresholds.length ? probe.thresholds[probe.thresholds.length - 1][1] : 'n/a'));
    console.log('  事件            : ' + JSON.stringify(probe.events));
    console.log('  合成音频        : ' + wavInfo.seconds + 's（安静→说话→安静）');
    console.log('');
    for (const c of checks) console.log((c.ok ? '  ✅ ' : '  ❌ ') + c.id + '  — ' + c.detail);
    const red = checks.filter((c) => !c.ok).length;
    console.log('');
    console.log('合计 ' + checks.length + ' 条 ／ 红 ' + red + ' 条');
    process.exit(red > 0 ? 1 : 0);
  } catch (e) {
    console.error('❌ 探针跑不起来：' + (e instanceof Error ? e.message : String(e)) + ' ⇒ ⇒ **判不了**');
    process.exit(2);
  } finally {
    try {
      server?.close();
    } catch {
      /* ignore */
    }
    try {
      rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

main().catch((e) => {
  console.error('❌ 探针跑不起来：' + (e instanceof Error ? e.message : String(e)) + ' ⇒ ⇒ **判不了**');
  process.exit(2);
});
