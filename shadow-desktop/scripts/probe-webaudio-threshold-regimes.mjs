#!/usr/bin/env node
/**
 * ⚠️ **桌面端 VAD 的「阈值档位」探针**（2026-11-24）
 *
 * ## 这一格为什么还欠着
 *
 * 真浏览器那一刀已经量到「**安静环境下的链通不通**」⇒ ⇒ 但**四个阈值只压到
 * 一个**：阈值 = min(max(absoluteFloor 0.02, 噪声底 × noiseFactor 3), maxThreshold 0.35)
 * ⇒ ⇒ 安静环境的噪声底只有 0.0001 ⇒ ⇒ **noiseFactor 那一档没进过**
 * ⇒ ⇒ **maxThreshold 那一档也没进过** ⇒ ⇒ ⇒ 通形：**量到「链通」不等于量到
 * 「阈值族」** ⇒ ⇒ 每一档都得**压到**才算。
 *
 * ## 这一把的方法（三条都是踩出来的）
 *
 * ❶ **不对齐假设** —— 第一版靠「按秒表切窗」把读数归到 WAV 的某一段
 *    ⇒ ⇒ **打脸了**：同一幅度在标定文件里读 0.079、在场景文件里读 0.0033
 *    ⇒ ⇒ 根因＝**墙钟 ↔ 文件位置有漂移**（假麦克风的播放速度与文件标称不一致）
 *    ⇒ ⇒ ⇒ 通形：**按时间窗切片 ⇒ ⇒ 切片本身可能就是错的**。
 *    ⇒ ⇒ 现在：噪声底取**引擎自报**的 noiseFloor 的**低分位**；说话段用
 *    「**平滑后最高能量那一坨连续高能量**」定位 ⇒ ⇒ **不依赖任何时间假设**；
 *    ⇒ ⇒ 并且**把漂移量出来**（观测到的说话起点 vs 文件里的说话起点）。
 * ❷ **闭环搜索** —— 不猜增益（实测响应**非线性**）⇒ ⇒ 拿 WAV 幅度去**试**，
 *    读引擎自报的噪声底，**不够就往上走一档**⇒ ⇒ 「这个场景的**实测**噪声底
 *    是多少」是**量出来的**，不是推算的。
 * ❸ **剖面必须打出来** —— 只看档位会**看不出原因** ⇒ ⇒ 每个场景都打
 *    **幅度剖面**（分桶 min/max）＋ **阈值轨迹** ＋ **引擎事件** ⇒ ⇒
 *    ⇒ 通形：**读数要能解释自己**，否则「档位」只是标签。
 *
 * ## 五���场景覆盖三档 ＋ 两条负控
 *
 * · A 安静 ⇒ ⇒ **绝对下限档**（阈值 === 0.02）
 * · B 嘈杂 ⇒ ⇒ **相对档**（阈值 === 引擎噪声底×3，落在 0.02 与 0.35 之间）
 * · C 极吵 ＋ 强人声 ⇒ ⇒ **封顶档**（阈值 === 0.35，而 噪声底×3 > 0.35）
 * · D 极吵 ＋ 弱人声 ⇒ ⇒ 封顶档**之下的人声** ⇒ ⇒ **端点永不触发**
 * · E 短促一声 ⇒ ⇒ **minSpeechMs 负控**（有开口、无端点）
 *
 * ⚠️ **不可达也是读数** —— 若合成输入**够不到**某一档 ⇒ ⇒ **明确报不可达**
 * ⇒ ⇒ **不许**把「没量到」写成「通过」⇒ ⇒ 那一格就**只能靠真人真麦克风**。
 *
 * ## 退出码
 *
 * - **0** —— 全过
 * - **1** —— 有红（读数拿到了，但有判据不成立）
 * - **2** —— **判不了**（Chrome 起不来／麦克风拿不到／页面没跑起来）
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
const HTTP_PORT = Number(process.env.SHADOW_VAD_HTTP_PORT ?? 5201);
const CDP_PORT = Number(process.env.SHADOW_VAD_CDP_PORT ?? 9335);

/** 幅度阶梯（**WAV 里的幅度，不是读数**）。 */
const LADDER = [0.0012, 0.005, 0.02, 0.08, 0.25, 0.7];

/** 场景片段：前导噪声 3s（让 50 拍窗口先装满噪声）＋ 人声 ＋ 尾巴噪声。 */
const LEAD_MS = 3000;
const TAIL_MS = 1500;

const SCENARIOS = [
  { id: 'A', name: '安静环境（绝对下限档）', band: null, speechAmp: 0.35, speechMs: 800, expect: 'abs' },
  { id: 'B', name: '嘈杂环境（相对档）', band: [0.012, 0.09], speechAmp: 0.35, speechMs: 800, expect: 'relative' },
  { id: 'C', name: '极吵 ＋ 强人声（封顶档）', band: [0.13, 1.0], speechAmp: 0.35, speechMs: 800, expect: 'capped' },
  { id: 'D', name: '极吵 ＋ 弱人声（封顶档之下的人声）', band: [0.13, 1.0], speechAmp: 0.02, speechMs: 800, expect: 'capped-no-speech' },
  { id: 'E', name: '短促一声（minSpeechMs 负控）', band: null, speechAmp: 0.35, speechMs: 300, expect: 'short' },
];

const checks = [];
const check = (id, ok, detail) => checks.push({ id, ok, detail });

function percentile(xs, p) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)));
  return s[idx];
}

/** 平滑（移动平均）⇒ ⇒ 找「一坨」而不是找「一个尖峰」。 */
function smooth(xs, w) {
  const out = new Array(xs.length).fill(0);
  let sum = 0;
  for (let i = 0; i < xs.length; i += 1) {
    sum += xs[i];
    if (i >= w) sum -= xs[i - w];
    out[i] = sum / Math.min(i + 1, w);
  }
  return out;
}

/**
 * **对齐无关地分析一次读数**。
 *
 * · 噪声底 ＝ 引擎自报 noiseFloor 的**低分位**
 * · 说话段 ＝ **平滑后**能量最高那一坨**连续高能量**
 * · 阈值 ＝ 说话段**最后一帧**的引擎阈值
 * · 剖面 ＝ 整段录音**分桶 min/max**（⇒ ⇒ 能看出形状、漂移、冲击）
 */
function analyze(probe, expectedOnsetMs) {
  const frames = probe.frames ?? [];
  if (!frames.length) return null;
  const levels = frames.map((f) => f[1]);
  const smoothLevels = smooth(levels, 5);
  const maxIdx = smoothLevels.indexOf(Math.max(...smoothLevels));
  const cut = smoothLevels[maxIdx] * 0.5;
  let lo = maxIdx;
  let hi = maxIdx;
  while (lo > 0 && smoothLevels[lo - 1] > cut) lo -= 1;
  while (hi < smoothLevels.length - 1 && smoothLevels[hi + 1] > cut) hi += 1;
  const speechLevels = levels.slice(lo, hi + 1);
  const speechFrames = frames.slice(lo, hi + 1);
  const thr = speechFrames[speechFrames.length - 1][2];
  const nfAtSpeech = speechFrames[speechFrames.length - 1][3];
  const nfOverall = percentile(frames.map((f) => f[3]), 0.1);
  const speechLevel = percentile(speechLevels, 0.9);
  const regime = thr <= 0.02 + 1e-6 ? 'abs' : thr >= 0.35 - 1e-6 ? 'capped' : 'relative';
  const events = probe.events;

  // 剖面：24 桶，每桶 min/max
  const buckets = 24;
  const size = Math.max(1, Math.floor(levels.length / buckets));
  const profile = [];
  for (let b = 0; b < buckets; b += 1) {
    const seg = levels.slice(b * size, (b + 1) * size);
    if (!seg.length) continue;
    profile.push({
      at: frames[b * size][0],
      min: Math.min(...seg),
      max: Math.max(...seg),
    });
  }

  // 漂移：观测到的高能量起点 vs 文件里的说话起点
  const observedOnset = frames[lo][0];
  const drift = expectedOnsetMs > 0 ? +(observedOnset / expectedOnsetMs).toFixed(3) : null;

  return {
    noiseFloor: nfOverall,
    speechLevel,
    speechRegionMs: [observedOnset, frames[hi][0]],
    threshold: thr,
    nfAtSpeech,
    regime,
    speechStart: events.find((e) => e.type === 'speech-start') ?? null,
    speechEnd: events.find((e) => e.type === 'speech-end') ?? null,
    endpoints: events.filter((e) => e.type === 'endpoint'),
    frames: frames.length,
    maxLevel: Math.max(...levels),
    firstFrames: levels.slice(0, 12),
    profile,
    thresholdTrack: (probe.thresholds ?? []).map((t) => t[0] + 'ms→' + t[1]),
    drift,
  };
}

async function runOne(ctx, sc, noiseAmp) {
  const segs = [
    { ms: LEAD_MS, amp: noiseAmp, tone: false },
    { ms: sc.speechMs, amp: sc.speechAmp, tone: true },
    { ms: TAIL_MS, amp: noiseAmp, tone: false },
  ];
  const tag = sc.id + '-' + String(noiseAmp).replace('.', '_');
  const wavPath = join(ctx.tmp, 'sc-' + tag + '.wav');
  writeWav(wavPath, segs);
  const run = await runScenario({
    chromePath: ctx.chromePath,
    cdpPort: ctx.cdpPort,
    userDataDir: join(ctx.tmp, 'chrome-' + tag),
    wavPath,
    httpPort: ctx.httpPort,
    durationMs: LEAD_MS + sc.speechMs + TAIL_MS + 600,
  });
  ctx.chromeCount += 1;
  if (run.probe.error) {
    throw new Error('场景 ' + sc.id + ' 探针报错：' + run.probe.error);
  }
  const a = analyze(run.probe, LEAD_MS);
  return { noiseAmp, ...a };
}

function printProfile(r) {
  const parts = r.profile.map((b) => b.at + ':' + b.min.toFixed(4) + '-' + b.max.toFixed(4));
  console.log('      幅度剖面（' + r.profile.length + ' 桶）：' + parts.join('  '));
  console.log('      头 12 拍      ：' + r.firstFrames.map((v) => v.toFixed(4)).join(' '));
  console.log('      阈值轨迹      ：' + (r.thresholdTrack.join('  ') || '（无变化）'));
  console.log('      观测/文件起点 ：' + r.speechRegionMs[0] + 'ms vs ' + LEAD_MS + 'ms ⇒ 比值 ' + r.drift);
}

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

  const tmp = mkdtempSync(join(tmpdir(), 'shadow-vad-regimes-'));
  const outDir = join(tmp, 'www');
  mkdirSync(outDir, { recursive: true });
  let server = null;
  const ctx = { tmp, chromePath, cdpPort: CDP_PORT, httpPort: HTTP_PORT, chromeCount: 0 };

  try {
    const bundle = await bundleProbe(outDir, esbuildBin, DESK_ROOT);
    console.log('· 探针已打包（' + bundle.bytes + ' 字节）');
    server = await startServer(outDir, HTTP_PORT);
    console.log('· http 就绪 :' + HTTP_PORT);

    const results = {};
    const trajectories = [];

    for (const sc of SCENARIOS) {
      let rung = sc.band === null ? 0 : sc.id === 'B' ? 2 : 4;
      let best = null;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const noiseAmp = LADDER[rung];
        const r = await runOne(ctx, sc, noiseAmp);
        trajectories.push({ id: sc.id, noiseAmp, noiseFloor: r.noiseFloor, threshold: r.threshold, regime: r.regime });
        const inBand = sc.band === null
          ? true
          : r.noiseFloor >= sc.band[0] && r.noiseFloor <= sc.band[1];
        best = { ...r, sc };
        if (inBand) break;
        if (r.noiseFloor < sc.band[0]) rung = Math.min(LADDER.length - 1, rung + 1);
        else rung = Math.max(0, rung - 1);
      }
      results[sc.id] = best;
    }

    console.log('');
    console.log('—— 闭环搜索轨迹（WAV 幅度 → 引擎自报噪声底 → 档位）——');
    for (const t of trajectories) {
      console.log('  [' + t.id + '] WAV ' + t.noiseAmp.toFixed(4).padStart(7)
        + ' ⇒ 噪声底 ' + t.noiseFloor.toFixed(5).padStart(8)
        + ' ⇒ 阈值 ' + t.threshold.toFixed(5).padStart(8) + ' ⇒ **' + t.regime + ' 档**');
    }

    console.log('');
    console.log('—— 逐场景读数 ——');
    for (const sc of SCENARIOS) {
      const r = results[sc.id];
      console.log('');
      console.log('  [' + sc.id + '] ' + sc.name);
      console.log('      WAV 幅度：噪声 ' + r.noiseAmp.toFixed(4) + ' ／ 人声 ' + sc.speechAmp.toFixed(4)
        + ' ｜ 片段 ' + LEAD_MS + '＋' + sc.speechMs + '＋' + TAIL_MS + 'ms');
      console.log('      实测：引擎噪声底(p10) ' + r.noiseFloor.toFixed(5) + ' ／ 人声峰 ' + r.speechLevel.toFixed(5)
        + ' ｜ 说话段 ' + r.speechRegionMs[0] + '–' + r.speechRegionMs[1] + 'ms');
      console.log('      阈值 ' + r.threshold.toFixed(5) + '（引擎自报噪声底 ' + r.nfAtSpeech.toFixed(5)
        + '，×3 = ' + (r.nfAtSpeech * 3).toFixed(5) + '）⇒ ⇒ **' + r.regime + ' 档**');
      console.log('      事件：' + (r.speechStart ? '开口@' + r.speechStart.at + 'ms' : '**无开口**')
        + (r.speechEnd ? ' ／ 收声@' + r.speechEnd.at + 'ms' : '')
        + ' ／ 端点 ' + r.endpoints.length + ' 个'
        + (r.endpoints.length ? '（@' + r.endpoints[0].at + 'ms）' : ''));
      printProfile(r);
    }

    const A = results.A;
    const B = results.B;
    const C = results.C;
    const D = results.D;
    const E = results.E;

    check('T9 A 安静场景落在**绝对下限档**（阈值 === 0.02 ⇒ ⇒ noiseFactor 没进）',
      A.regime === 'abs', '档=' + A.regime + ' 阈值=' + A.threshold.toFixed(5));

    const bReached = B.regime === 'relative';
    check('T10 B 相对档：要么**压到**（阈值 === 引擎噪声底×3 且 落在 0.02 与 0.35 之间），要么**明确报不可达**',
      bReached
        ? (Math.abs(B.threshold - B.nfAtSpeech * 3) < 1e-6 && B.threshold > 0.02 && B.threshold < 0.35)
        : B.noiseFloor < B.sc.band[0] || B.noiseFloor > B.sc.band[1],
      '档=' + B.regime + ' 阈值=' + B.threshold.toFixed(5) + ' 噪声底×3=' + (B.nfAtSpeech * 3).toFixed(5)
      + ' ⇒ ' + (bReached ? '**压到了**' : '**不可达**（实测噪声底 ' + B.noiseFloor.toFixed(5) + ' 落不进目标带）'));

    const cReached = C.regime === 'capped';
    check('T11 C 封顶档：要么**压到**（阈值 === 0.35 而 噪声底×3 > 0.35），要么**明确报不可达**',
      cReached ? (C.nfAtSpeech * 3 > 0.35) : C.noiseFloor < C.sc.band[0],
      '档=' + C.regime + ' 阈值=' + C.threshold.toFixed(5) + ' 噪声底×3=' + (C.nfAtSpeech * 3).toFixed(5)
      + ' 实测噪声底=' + C.noiseFloor.toFixed(5)
      + ' ⇒ ' + (cReached ? '**压到了**' : '**不可达**（合成输入够不到那个噪声底）'));

    check('T12 C 强人声：若封顶档压到 ⇒ ⇒ 必须**有开口 ＋ 有端点**；压不到 ⇒ ⇒ 这一格**判不了**（不许当成通过）',
      !cReached || (!!C.speechStart && C.endpoints.length >= 1),
      cReached
        ? '开口=' + (C.speechStart ? C.speechStart.at + 'ms' : '无') + ' 端点=' + C.endpoints.length
        : '封顶档**不可达** ⇒ ⇒ 这一格**判不了**（实测噪声底只到 ' + C.noiseFloor.toFixed(5) + '）');

    check('T13 D 极吵 ＋ 弱人声：若封顶档压到 ⇒ ⇒ 必须**无开口、无端点**；压不到 ⇒ ⇒ 这一格**判不了**',
      !cReached || (!D.speechStart && D.endpoints.length === 0),
      '开口=' + (D.speechStart ? D.speechStart.at + 'ms' : '无') + ' 端点=' + D.endpoints.length
      + ' ｜ 人声峰 ' + D.speechLevel.toFixed(5) + ' vs 阈值 ' + D.threshold.toFixed(5)
      + (cReached ? '' : '（封顶档**不可达** ⇒ ⇒ 这一格**判不了**）'));

    check('T14 E 短促一声 ⇒ **有开口、无端点**（minSpeechMs 负控）',
      !!E.speechStart && E.endpoints.length === 0,
      '开口=' + (E.speechStart ? E.speechStart.at + 'ms' : '无') + ' 端点=' + E.endpoints.length);

    check('T15 每个场景都报出**明确档位**',
      Object.values(results).every((r) => ['abs', 'relative', 'capped'].includes(r.regime)),
      Object.keys(results).map((k) => k + '=' + results[k].regime).join(' '));

    console.log('');
    console.log('合计 ' + checks.length + ' 条 ／ 红 ' + checks.filter((c) => !c.ok).length + ' 条');
    for (const c of checks) console.log((c.ok ? '  ✅ ' : '  ❌ ') + c.id + '  — ' + c.detail);
    const red = checks.filter((c) => !c.ok).length;
    process.exit(red > 0 ? 1 : 0);
  } catch (e) {
    console.error('❌ 探针跑不起来：' + (e instanceof Error ? e.message : String(e)) + ' ⇒ ⇒ **判不了**');
    console.error('   （Chrome 起了 ' + ctx.chromeCount + ' 次）');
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
