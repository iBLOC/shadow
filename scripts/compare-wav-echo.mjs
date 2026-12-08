#!/usr/bin/env node
// 回声对照器 —— **录到的（麦克风）× 原始声源**：波形相关 ＋ 包络相关 ＋ 最佳延迟。
// ============================================================================
//
// ## 它量的是什么
//
//   **「麦克风里有没有 agent 自己的声音」** —— 这一格是「全双工」的地基：
//     · 回声**原样进来** ⇒ ⇒ 朗读期间麦克风听到的是 agent ⇒ ⇒ 用户的话被吞
//     · 回声**被消掉** ⇒ ⇒ 朗读期间麦克风听到的是用户 ⇒ ⇒ 全双工才成立
//
//   ⚠️ **口径**：不是看 RMS 大小（回声被放大过也还是「原样」）⇒ ⇒ 看
//   **与原始声源的相关性**（语音段的**边界**能不能逐位对上 ⇒ ⇒ 那就是回声）。
//
// ## 出口码
//
//   0 跑完了（读数在 stdout） ／ 2 前提缺（文件读不了）。

import { readFileSync } from 'node:fs';

function readWav(path) {
  const b = readFileSync(path);
  let pos = 12, off = -1, len = 0;
  while (pos + 8 <= b.length) {
    const id = b.toString('ascii', pos, pos + 4);
    const n = b.readUInt32LE(pos + 4);
    if (id === 'data') { off = pos + 8; len = n; break; }
    pos += 8 + n + (n % 2);
  }
  if (off < 0) throw new Error('no data chunk: ' + path);
  const n = Math.min(len, b.length - off) >> 1;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = b.readInt16LE(off + i * 2) / 32768;
  return out;
}

const rms = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };

function bestCorr(a, b, lag) {
  const n = Math.min(a.length, b.length) - lag;
  if (n <= 0) return 0;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = a[i + lag], y = b[i]; num += x * y; da += x * x; db += y * y; }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

function envelope(x, win) {
  const out = [];
  for (let i = 0; i + win <= x.length; i += win) {
    let s = 0; for (let j = 0; j < win; j++) { const v = x[i + j]; s += v * v; }
    out.push(Math.sqrt(s / win));
  }
  return out;
}

const rec = readWav(process.argv[2]);
const src = readWav(process.argv[3]);
const rate = Number(process.argv[4] || 16000);
console.log('样本数 rec=' + rec.length + ' src=' + src.length);
console.log('RMS   rec=' + rms(rec).toFixed(6) + ' src=' + rms(src).toFixed(6) + ' 比=' + (rms(rec) / rms(src)).toFixed(4));

// 波形相关：粗扫（10 ms）→ 细扫（1 ms）
let best = -2, bestLag = 0;
for (let lag = 0; lag <= 1.5 * rate; lag += 160) { const c = bestCorr(rec, src, lag); if (c > best) { best = c; bestLag = lag; } }
for (let lag = Math.max(0, bestLag - 160); lag <= bestLag + 160; lag += 16) { const c = bestCorr(rec, src, lag); if (c > best) { best = c; bestLag = lag; } }
console.log('波形归一化互相关=' + best.toFixed(4) + ' @ lag=' + bestLag + ' 样本 (' + (bestLag / rate * 1000).toFixed(1) + ' ms)');

// 包络相关（10 ms 帧）
const w = Math.round(rate / 100);
const ea = envelope(rec, w), eb = envelope(src, w);
let eb2 = -2, ebLag = 0;
for (let lag = 0; lag <= 150; lag += 10) { const c = bestCorr(ea, eb, lag); if (c > eb2) { eb2 = c; ebLag = lag; } }
for (let lag = Math.max(0, ebLag - 10); lag <= ebLag + 10; lag++) { const c = bestCorr(ea, eb, lag); if (c > eb2) { eb2 = c; ebLag = lag; } }
console.log('包络归一化互相关=' + eb2.toFixed(4) + ' @ lag=' + ebLag + ' 帧 (' + (ebLag * 10) + ' ms)');
console.log('判据   回声在不在 = ' + (eb2 >= 0.35 ? '在（相关 ' + eb2.toFixed(4) + '）' : '不在（相关 ' + eb2.toFixed(4) + '）'));
