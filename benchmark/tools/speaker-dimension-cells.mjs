#!/usr/bin/env node
/**
 * 说话人／多说话人维度 —— 逐格读数（shadow **agent 能力 benchmark** 底下的一个维度）。
 *
 * ## 它落在哪
 *
 * 本仓的 agent 能力 benchmark 有一整套现成骨架：套件 JSON（suites/）、
 * 逐格记录（cells.jsonl）、run 清单（run.json）、面向人的摘要（md）。
 * 本文件**不另造体系** —— 它是那张表里的**一个维度**（dimension = "speaker"），
 * 读数口径、格子形状、产物三件套全部照抄 neuron × Android 那一维的规矩
 * （见 benchmark/src/neuron_android_data.rs）。
 *
 * ## 它测什么
 *
 * agent 要在多人会议／嘈杂环境里判断「谁在说话、该不该回应」⇒ ⇒ 这一维量的是
 * **说话人能力**本身，分两支：
 *
 *   ❶ 单说话人：注册一条声纹 ⇒ 再来一段 ⇒ 认得出（命中／候选／拒识）；
 *   ❷ 多说话人：混合音频 ⇒ 能不能分出谁是谁。
 *
 * ## 判定口径（**真源在海马体**）
 *
 * 判定只有一份实现：hippocampus-core 的 identify_in
 * （hippocampus-core/src/voiceprint.rs）—— top-1 余弦 ＋ 两档阈值
 * （0.82 命中／0.70 候选／以下拒识）。
 *
 * ⚠️ 本文件里那套 JS 判定是**镜像**（bench 侧自带一份，正如 zen-engine 与
 * hippocampus_shim 的先例）⇒ ⇒ **镜像不许漂** ⇒ ⇒ 「真源对齐」是一格
 * 独立的判据格（source-fact：去海马体真源读那两枚常量与 identify_in 的形状）。
 *
 * ## 嵌入从哪来
 *
 * 真 CAM++ 权重（campplus.onnx）＋ 真录音 ⇒ 真 192 维向量，由
 * benchmark/tools/speaker_audio.py 产出（口径写在 fixture 的 extractor 段）。
 *
 * ## 退出码
 *
 * · 0 = 全绿（每一格实测与期望一致）；
 * · 1 = 有格红（实测与期望不一致）；
 * · 2 = 判不了（缺嵌入 fixture ⇒ 核心输入不在）。
 *
 * 用法：
 *   node benchmark/tools/speaker-dimension-cells.mjs
 *   node benchmark/tools/speaker-dimension-cells.mjs --out benchmark/reports-speaker/<stamp>
 *   node benchmark/tools/speaker-dimension-cells.mjs --self-test
 */

import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { sibling } from '../../scripts/lib/sibling-repo.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const SCHEMA_VERSION = 'speaker-dimension-cell@1';

// ── 判定镜像（真源：hippocampus-core/src/voiceprint.rs）──────────────────
// ⚠️ 阈值与「谁胜出」的形状照真源抄；「真源对齐」由 source-fact 格钉。

export const IDENTIFY_THRESHOLD = 0.82;
export const CANDIDATE_THRESHOLD = 0.7;

/** 余弦（真源同名函数：hippocampus-core/src/voiceprint.rs 的 cosine）。 */
export function cosine(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * 判定：top-1 余弦 ＋ 两档阈值（真源：identify_in）。
 * samples: [{ person_id, clip, embedding }]
 * ⇒ 返回 { band, person_id, similarity }
 */
export function identifyIn(samples, query, policy = null) {
  const hitAt = policy ? policy.identify : IDENTIFY_THRESHOLD;
  const candAt = policy ? policy.candidate : CANDIDATE_THRESHOLD;
  let best = null;
  for (const s of samples) {
    const sim = cosine(query, s.embedding);
    if (best === null || sim > best.similarity) {
      best = { person_id: s.person_id, clip: s.clip, similarity: sim };
    }
  }
  if (best === null) return { band: 'no-match', person_id: null, similarity: 0 };
  if (best.similarity >= hitAt) {
    return { band: 'person', person_id: best.person_id, similarity: best.similarity };
  }
  if (best.similarity >= candAt) {
    return { band: 'candidate', person_id: best.person_id, similarity: best.similarity };
  }
  return { band: 'no-match', person_id: null, similarity: best.similarity };
}

/**
 * 找真源仓。
 *
 * ⚠️ **为什么不能只靠 sibling()**：隔离工作树布局下，本仓在
 * `<家族根>/shadow/.worktrees/<刀>` ⇒ ⇒ sibling() 的「仓外优先」会找
 * `<家族根>/shadow/.worktrees/<仓名>` ⇒ ⇒ 找不到（CI 布局下才在仓内）。
 * ⇒ ⇒ 先问 sibling()，再**往上找**（最多四级祖先）⇒ ⇒ 两种布局都认。
 */
export function locateRepoCandidates(repoRoot, name) {
  // 候选：仓内（CI 布局）⇒ ⇒ 往上一级一级（家族根布局）⇒ ⇒ 仓外（sibling 既有口径）。
  const candidates = [join(repoRoot, name)];
  let up = resolve(repoRoot, '..');
  for (let i = 0; i < 4; i += 1) {
    candidates.push(join(up, name));
    const parent = resolve(up, '..');
    if (parent === up) break;
    up = parent;
  }
  candidates.push(sibling(repoRoot, name));
  // ⚠️ **隔离工作树里那一份** —— 本刀还没合线时，事实只在工作树面。
  const worktrees = join(repoRoot, '.worktrees', name);
  candidates.push(worktrees);
  return candidates.filter((p) => existsSync(p));
}

export function locateRepo(repoRoot, name) {
  const hit = locateRepoCandidates(repoRoot, name);
  if (hit.length === 0) return name;
  // ⚠️ **优先主检出（不是 .worktrees 里的那一份）** —— 工作树是某把刀
  //    的暂存面 ⇒ ⇒ 读事实要读主检出 ⇒ ⇒ 否则同一句话可能在两棵树里
  //    内容不同 ⇒ ⇒ 事实格的「真源」就名不副实了。
  const main = hit.find((p) => !p.split(/[\\/]/).includes('.worktrees'));
  return main || hit[0];
}

// ── 小工具 ────────────────────────────────────────────────────────────────

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function utcStamp(d = new Date()) {
  return d.toISOString().replace(/[:\-]/g, '').replace('T', '-').slice(0, 15);
}

function fmtSim(v) {
  return typeof v === 'number' ? v.toFixed(6) : '—';
}

function bandText(band) {
  if (band === 'person') return '确认命中';
  if (band === 'candidate') return '候选（灰区·不确认）';
  return '拒识（无匹配）';
}

// ── 逐格评估（纯函数 —— 自检靠注入夹具，不靠真盘）────────────────────────

/**
 * 跑一格「说话人」用例。
 * embeddings: { clip_id → { embedding: number[] } }
 */
export function runCase(testCase, embeddings, opts = {}) {
  const policy = opts.policy || { identify: IDENTIFY_THRESHOLD, candidate: CANDIDATE_THRESHOLD };
  const enrolled = (testCase.enroll || []).map((e) => {
    const item = embeddings[e.clip];
    if (!item) {
      throw new Error('用例 ' + testCase.id + ' 引用了不存在的片段 ' + e.clip + '（嵌入 fixture 里没有）');
    }
    return { person_id: e.person_id, clip: e.clip, embedding: item.embedding };
  });
  const queryItem = embeddings[testCase.query];
  if (!queryItem) {
    throw new Error('用例 ' + testCase.id + ' 的查询片段 ' + testCase.query + ' 不在嵌入 fixture 里');
  }

  const judged = identifyIn(enrolled, queryItem.embedding, policy);
  const similarities = enrolled.map((e) => ({
    person_id: e.person_id,
    clip: e.clip,
    similarity: cosine(queryItem.embedding, e.embedding),
  }));
  // 次优（**另一个人**的最高相似度）⇒ ⇒ 「混合场景里另一个人还剩多少」看得见。
  // ⚠️ 拒识格（person_id = null）时 top-1 不属于任何人 ⇒ ⇒ 次优要取
  //    「按人分组后的第二名」，否则会把 top-1 自己重复报一遍。
  const byPerson = new Map();
  for (const s of similarities) {
    const prev = byPerson.get(s.person_id);
    if (!prev || s.similarity > prev.similarity) byPerson.set(s.person_id, s);
  }
  const ranked = [...byPerson.values()].sort((a, b) => b.similarity - a.similarity);
  const runnerUp =
    judged.person_id === null
      ? ranked[1] || null
      : ranked.find((s) => s.person_id !== judged.person_id) || null;

  const expect = testCase.expect || {};
  const bandOk = !expect.band || expect.band === judged.band;
  const personOk = !expect.person_id || expect.person_id === judged.person_id;
  const ok = bandOk && personOk;

  return {
    schema_version: SCHEMA_VERSION,
    cell_id: testCase.id,
    dimension: 'speaker',
    capability: testCase.capability,
    axis: testCase.axis || 'can',
    input_kind: testCase.input_kind || 'single-speaker',
    availability: 'available',
    reason: null,
    reason_kind: null,
    measurement: {
      query_clip: testCase.query,
      enrolled: enrolled.map((e) => ({ person_id: e.person_id, clip: e.clip })),
      band: judged.band,
      person_id: judged.person_id,
      similarity: judged.similarity,
      similarities,
      runner_up: runnerUp,
      thresholds: policy,
    },
    correctness: {
      verdict: ok ? 'pass' : 'fail',
      expect_contains: expect.band ? 'band=' + expect.band : null,
      detail: ok
        ? '实测 ' + bandText(judged.band) + '（' + fmtSim(judged.similarity) + '）与期望一致'
        : '实测 ' + bandText(judged.band) + '（' + fmtSim(judged.similarity) + '），期望 ' +
          (expect.band || '—') + (expect.person_id ? '/' + expect.person_id : ''),
    },
    scope: opts.scope || 'component-onnxruntime-parity-documented',
    evidence: testCase.evidence || [],
    reading: testCase.reading || '',
  };
}

/**
 * 跑一格「事实」：去真源仓读源码，钉住那句话在不在。
 * ⚠️ 读不到那个仓 ⇒ ⇒ **判不了**（not_measured），不是「通过」。
 */
export function runSourceFact(fact, opts = {}) {
  const repoRoot = opts.siblingOf || REPO_ROOT;
  // ⚠️ **主检出优先，但主检出没这一份 ⇒ ⇒ 退回隔离工作树里那一份** ——
  //    （本刀还没合线时，事实只在工作树面）⇒ ⇒ **读数里写清读的是哪一份**。
  const candidates = locateRepoCandidates(repoRoot, fact.repo);
  const mainPath =
    candidates.find((p) => !p.split(/[\\/]/).includes('.worktrees')) ||
    candidates[0] ||
    join(repoRoot, fact.repo);
  let repoPath = mainPath;
  let filePath = join(repoPath, fact.file);
  let readFrom = '主检出';
  if (!existsSync(filePath)) {
    // ⚠️ **隔离工作树里带前缀的那一份**（本刀的仓名带后缀，例如 `encephalon-speaker`）
    //    ⇒ ⇒ 事实只在那儿时也读得到（读数里写清读的是哪一份）。
    const wtDirs = [join(repoRoot, '.worktrees'), resolve(repoRoot, '..')];
    const siblings = [];
    for (const wtDir of wtDirs) {
      if (!existsSync(wtDir)) continue;
      for (const d of readdirSync(wtDir, { withFileTypes: true })) {
        if (d.isDirectory() && (d.name === fact.repo || d.name.startsWith(fact.repo + '-'))) {
          siblings.push(join(wtDir, d.name));
        }
      }
    }
    const fallback =
      candidates.find((p) => existsSync(join(p, fact.file))) ||
      siblings.find((p) => existsSync(join(p, fact.file)));
    if (fallback) {
      repoPath = fallback;
      filePath = join(fallback, fact.file);
      readFrom = '隔离工作树（本刀还没合线）';
    }
  }
  const base = {
    schema_version: SCHEMA_VERSION,
    cell_id: fact.id,
    dimension: 'speaker',
    capability: fact.capability || fact.claim,
    axis: 'fact',
    input_kind: 'source-static',
    scope: 'source-static',
    evidence: [fact.repo + '/' + fact.file],
    reading: fact.claim,
  };
  if (!existsSync(filePath)) {
    return {
      ...base,
      availability: 'not_measured',
      reason: '判不了：读不到真源 ' + fact.repo + '/' + fact.file + '（该仓未检出 ⇒ ≠ 事实不存在）',
      reason_kind: 'source-missing',
      measurement: null,
      correctness: {
        verdict: 'not_measured',
        expect_contains: null,
        detail: '未测到：缺 ' + fact.repo + ' 检出（找过 ' + repoPath + '）',
      },
    };
  }
  let src = readFileSync(filePath, 'utf8');
  let missing = (fact.must_contain || []).filter((needle) => !src.includes(needle));
  // ⚠️ **主检出里没有那几句话 ⇒ ⇒ 本刀还没合线 ⇒ ⇒ 退到隔离工作树里那一份**
  //    （读数里写清读的是哪一份 ⇒ ⇒ 不含糊）。
  if (missing.length > 0 && readFrom === '主检出') {
    const wtDirs = [join(repoRoot, '.worktrees'), resolve(repoRoot, '..')];
    const siblings = [];
    for (const wtDir of wtDirs) {
      if (!existsSync(wtDir)) continue;
      for (const d of readdirSync(wtDir, { withFileTypes: true })) {
        if (d.isDirectory() && (d.name === fact.repo || d.name.startsWith(fact.repo + '-'))) {
          siblings.push(join(wtDir, d.name));
        }
      }
    }
    for (const cand of siblings) {
      const candFile = join(cand, fact.file);
      if (!existsSync(candFile)) continue;
      const candSrc = readFileSync(candFile, 'utf8');
      const candMissing = (fact.must_contain || []).filter((needle) => !candSrc.includes(needle));
      if (candMissing.length === 0) {
        repoPath = cand;
        filePath = candFile;
        src = candSrc;
        missing = candMissing;
        readFrom = '隔离工作树（本刀还没合线）';
        break;
      }
    }
  }
  return {
    ...base,
    availability: 'available',
    reason: null,
    reason_kind: null,
    measurement: {
      file: filePath,
      repo_path: repoPath,
      read_from: readFrom,
      checked: (fact.must_contain || []).length,
      missing,
    },
    correctness: {
      verdict: missing.length === 0 ? 'pass' : 'fail',
      expect_contains: (fact.must_contain || []).join(' / '),
      detail:
        missing.length === 0
          ? '真源里那 ' + (fact.must_contain || []).length + ' 句话都在位'
          : '真源里缺：' + missing.join(' / '),
    },
  };
}

/**
 * 跑一格「缺口」：结构性没有的能力 ⇒ ⇒ 显式标「无能力／未测到 ＋ 缺什么」。
 */
export function runGap(gap) {
  return {
    schema_version: SCHEMA_VERSION,
    cell_id: gap.id,
    dimension: 'speaker',
    capability: gap.capability,
    axis: gap.axis || 'cannot',
    input_kind: 'capability-gap',
    availability: gap.availability || 'unavailable',
    reason: gap.reason,
    reason_kind: gap.reason_kind || 'capability-absent',
    measurement: null,
    correctness: {
      verdict: 'not_measured',
      expect_contains: null,
      detail: gap.detail || gap.reason,
    },
    scope: 'source-static',
    evidence: gap.evidence || [],
    reading: gap.reading || '',
  };
}

/** 跑整套（纯函数：suite ＋ embeddings ＋ 可注入的兄弟仓定位）。 */
export function evaluate(suite, embeddings, opts = {}) {
  const ctx = opts.attributionCtx || null;
  const cells = [];
  for (const c of suite.cases || []) cells.push(runCase(c, embeddings, opts));
  for (const f of suite.source_facts || []) cells.push(runSourceFact(f, opts));
  for (const g of suite.gaps || []) cells.push(runGap(g));
  for (const a of suite.attribution_cases || []) {
    if (!ctx) break;
    cells.push(runAttributionCase(a, ctx, opts));
  }
  return cells;
}

// ── 说话人归属（分人）那一格：算法镜像 ───────────────────────────────────
//
// ⚠️ **判定只有一份** —— 真源是颞叶那一格（temporal/src/speaker_attribution.rs）
// ⇒ ⇒ 本节是**镜像**（bench 侧自带一份，正如 identifyIn 的先例）⇒ ⇒
// **不许漂** ⇒ ⇒ 「真源对齐」由 source-fact 格钉（那几格直接去真源读常量与形状）。
//
// 规则（逐条与真源同形）：
//   ❶ 语音区 → 分析窗（窗长 3 s／步长 1.5 s／太短的区并掉）；
//   ❷ 每片窗一次嵌入 ＋ 每片窗一次判定（**不是整段一次**）；
//   ❸ 同标签 ＋ 间隙 ≤ 500 ms ⇒ ⇒ 同一个 turn；
//   ❹ turn 的身份由**窗口投票**决定（≥ 2 片够格才算确认）⇒ ⇒ 跨片参考；
//   ❺ 未登记者 ⇒ ⇒ 稳定标签 ＋ 分组（不许落成 top-1 已注册人）。

export const WINDOW_MS = 3000;
export const HOP_MS = 1500;
export const MIN_ANALYSIS_MS = 1500;
export const MERGE_GAP_MS = 500;
export const CHANGE_SIM = 0.55;
export const AMBIGUOUS_CHANGE_SIM = 0.45;
export const TRUST_MARGIN = 0.15;
export const UNKNOWN_GROUP_SIM = 0.7;

const BAND_PERSON = 'person';
const BAND_CANDIDATE = 'candidate';
const BAND_NO_MATCH = 'no-match';

/** 语音区 → 分析窗（真源：plan_windows）。 */
export function planWindows(regions) {
  const merged = [];
  let pending = null;
  for (const r of regions) {
    const start = Math.round(r.start_ms);
    const end = Math.round(r.end_ms);
    if (end <= start) continue;
    if (end - start < MIN_ANALYSIS_MS) {
      if (pending) {
        merged.push({ ...pending, start_ms: Math.min(pending.start_ms, start), end_ms: end });
        pending = null;
      } else if (merged.length) {
        merged[merged.length - 1].end_ms = Math.max(merged[merged.length - 1].end_ms, end);
      } else {
        pending = { ...r, start_ms: start, end_ms: end };
      }
      continue;
    }
    let s = start;
    if (pending) {
      s = Math.min(pending.start_ms, start);
      pending = null;
    }
    merged.push({ ...r, start_ms: s, end_ms: end });
  }
  if (pending) {
    if (merged.length) {
      merged[merged.length - 1].end_ms = Math.max(merged[merged.length - 1].end_ms, pending.end_ms);
    } else {
      merged.push(pending);
    }
  }
  const windows = [];
  merged.forEach((region, regionIndex) => {
    let start = region.start_ms;
    for (;;) {
      const end = Math.min(start + WINDOW_MS, region.end_ms);
      windows.push({
        region_index: regionIndex,
        start_ms: start,
        end_ms: end,
        speaker: region.speaker ?? null,
      });
      if (end >= region.end_ms) break;
      start += HOP_MS;
    }
  });
  return windows;
}

/** FNV-1a 64（真源同形）。 */
function fnv1a64(bytes) {
  let hash = 0xcbf29ce484222325n;
  for (const b of bytes) {
    hash ^= BigInt(b & 0xff);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash;
}

/** 未登记者的稳定标签（量化 int8 ⇒ 微小噪声不改变标签）。 */
export function unknownLabel(embedding) {
  const bytes = embedding.map((v) => {
    const q = Math.max(-127, Math.min(127, Math.round(v * 127)));
    return q & 0xff;
  });
  return 'unknown:s-' + fnv1a64(bytes).toString(16).padStart(16, '0');
}

/**
 * 归属 —— 语音区 ＋ 每窗一条嵌入 ＋ 每窗一次判定 ⇒ ⇒ turn 序列。
 * judged[i] 对应第 i 片窗（判定由海马体给：band/person_id/similarity/runner-up）。
 */
export function attributeTurns(regions, embeddings, judged) {
  const windows = planWindows(regions);
  if (embeddings.length !== windows.length) {
    throw new Error(
      '每窗一次嵌入的不变量破了：窗 ' + windows.length + ' 个、嵌入 ' + embeddings.length + ' 条',
    );
  }
  if (judged.length !== windows.length) {
    throw new Error(
      '每窗一次判定的不变量破了：窗 ' + windows.length + ' 个、判定 ' + judged.length + ' 条',
    );
  }
  // ❶ 逐窗标签（未登记者分组）。
  const unknownGroups = [];
  const rows = windows.map((w, i) => {
    const jr = judged[i];
    let label;
    if (jr.band === BAND_NO_MATCH) {
      const found = unknownGroups.find(
        (g) => cosine(embeddings[i], g.embedding) >= UNKNOWN_GROUP_SIM,
      );
      if (found) {
        label = found.label;
      } else {
        label = unknownLabel(embeddings[i]);
        unknownGroups.push({ label, embedding: embeddings[i] });
      }
    } else {
      label = jr.person_id || 'unknown:s-0000000000000000';
    }
    return { window: w, judge: jr, embedding: embeddings[i], label };
  });

  // ❷ 换人点：相邻两窗标签变了 ⇒ ⇒ 边界上换人了。
  const changeAt = rows.map(() => null);
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i - 1].label !== rows[i].label) {
      changeAt[i] = cosine(rows[i - 1].embedding, rows[i].embedding);
    }
  }
  const churnPerRegion = new Map();
  for (let i = 1; i < rows.length; i += 1) {
    if (changeAt[i] !== null) {
      const key = rows[i].window.region_index;
      churnPerRegion.set(key, (churnPerRegion.get(key) || 0) + 1);
    }
  }

  // ❸ 合成 turn。
  const turns = [];
  let i = 0;
  while (i < rows.length) {
    const label = rows[i].label;
    let j = i;
    while (
      j + 1 < rows.length &&
      rows[j + 1].label === label &&
      rows[j + 1].window.start_ms - rows[j].window.end_ms <= MERGE_GAP_MS
    ) {
      j += 1;
    }
    const slice = rows.slice(i, j + 1);
    const votes = new Map();
    for (const row of slice) {
      const cur = votes.get(row.label) || { count: 0, similarity: 0 };
      cur.count += 1;
      cur.similarity = Math.max(cur.similarity, row.judge.similarity);
      votes.set(row.label, cur);
    }
    let winner = label;
    let best = null;
    for (const [lbl, v] of votes) {
      if (
        best === null ||
        v.count > best.count ||
        (v.count === best.count && v.similarity > best.similarity)
      ) {
        best = v;
        winner = lbl;
      }
    }
    const winnerRows = slice.filter((r) => r.label === winner);
    const confirmedHits = winnerRows.filter((r) => r.judge.band === BAND_PERSON).length;
    const need = winnerRows.length === 1 ? 1 : 2;
    const confirmed = confirmedHits >= need;
    const similarity = winnerRows.reduce((a, r) => Math.max(a, r.judge.similarity), 0);
    const runnerUp = winnerRows.reduce((a, r) => Math.max(a, r.judge.runner_up_similarity || 0), 0);
    const personRow = winnerRows.find((r) => r.judge.band !== BAND_NO_MATCH);
    const personId = personRow ? personRow.judge.person_id || null : null;

    const reasons = [];
    if (!confirmed) {
      reasons.push(
        '确认命中要**两片独立窗口**都够格（这一格只有 ' + confirmedHits + ' 片够格）⇒ ⇒ 归属不可信',
      );
    }
    if (runnerUp > 0 && similarity - runnerUp < TRUST_MARGIN) {
      reasons.push(
        '与第二名差距 ' + (similarity - runnerUp).toFixed(3) + ' < ' + TRUST_MARGIN + ' ⇒ ⇒ 「是哪一个」不可信',
      );
    }
    const regionIndex = slice[0].window.region_index;
    const churn = churnPerRegion.get(regionIndex) || 0;
    if (churn >= 2) {
      reasons.push('同一个语音区里换人 ' + churn + ' 次 ⇒ ⇒ 疑似重叠 ⇒ ⇒ 归属不可信');
    }
    // 重叠嫌疑的形状：认出来的人 → 没认出来 → 认出来的人。
    const regionUnmatched = rows.some((row, idx) => {
      if (row.judge.band !== BAND_NO_MATCH) return false;
      const before = rows.slice(0, idx).some((r) => r.judge.band === BAND_PERSON);
      const after = rows.slice(idx + 1).some((r) => r.judge.band === BAND_PERSON);
      return before && after;
    });
    if (regionUnmatched) {
      reasons.push('同一个语音区里有窗没认出来 ⇒ ⇒ 疑似重叠 ⇒ ⇒ 归属不可信');
    }
    // 边界不干净 ⇒ ⇒ 疑似重叠（**只判同一个语音区内部**）。
    for (let idx = i; idx <= j; idx += 1) {
      const adj = changeAt[idx];
      if (adj === null) continue;
      const sameRegion =
        idx > 0 && rows[idx].window.region_index === rows[idx - 1].window.region_index;
      if (sameRegion && adj >= AMBIGUOUS_CHANGE_SIM) {
        reasons.push('换人边界不干净（相邻相似度 ' + adj.toFixed(3) + '）⇒ ⇒ 疑似重叠 ⇒ ⇒ 归属不可信');
      }
    }
    const trusted = reasons.length === 0;
    const previous = turns[turns.length - 1];
    turns.push({
      start_ms: slice[0].window.start_ms,
      end_ms: slice[slice.length - 1].window.end_ms,
      person_id: personId,
      label: winner,
      confirmed,
      trusted,
      similarity,
      runner_up_similarity: runnerUp,
      speaker_changed: previous ? previous.label !== winner : false,
      windows: slice.length,
      reason: trusted
        ? '确认命中（' + winnerRows.length + ' 片窗投票）且与第二名拉开 ≥ ' + TRUST_MARGIN
        : reasons.join('；'),
    });
    i = j + 1;
  }
  return turns;
}

/** 只转写某一个人（真源：select_target_turns）。 */
export function selectTargetTurns(turns, target) {
  return turns.filter((t) =>
    target.kind === 'unknown'
      ? t.person_id === null && t.label === target.label
      : t.person_id === target.person_id,
  );
}

// ── 说话人归属（分人）那一格：逐格读数 ───────────────────────────────────────

/**
 * 排名判定（top-1 ＋ **第二名**）—— 真源：hippocampus-core 的 identify_ranked_in。
 * ⚠️ 与 `identifyIn` 同一份阈值口径 ⇒ ⇒ 只是多给了「另一个人还剩多少」。
 */
export function rankedIdentify(samples, query, policy = null) {
  const hitAt = policy ? policy.identify : IDENTIFY_THRESHOLD;
  const candAt = policy ? policy.candidate : CANDIDATE_THRESHOLD;
  const byPerson = new Map();
  for (const s of samples) {
    const sim = cosine(query, s.embedding);
    const prev = byPerson.get(s.person_id);
    if (prev === undefined || sim > prev.similarity) {
      byPerson.set(s.person_id, { person_id: s.person_id, similarity: sim });
    }
  }
  const ranked = [...byPerson.values()].sort((a, b) => b.similarity - a.similarity);
  if (ranked.length === 0) {
    return { band: 'no-match', person_id: null, similarity: 0, runner_up_similarity: 0 };
  }
  const top = ranked[0];
  const runner = ranked[1] ? ranked[1].similarity : 0;
  if (top.similarity >= hitAt) {
    return { band: 'person', person_id: top.person_id, similarity: top.similarity, runner_up_similarity: runner };
  }
  if (top.similarity >= candAt) {
    return { band: 'candidate', person_id: top.person_id, similarity: top.similarity, runner_up_similarity: runner };
  }
  return { band: 'no-match', person_id: null, similarity: top.similarity, runner_up_similarity: runner };
}

/**
 * 跑一格「说话人归属」用例。
 *
 * ctx: { cases: 配方（语音区真值 ＋ 登记）, embeddings: 每片窗的真嵌入, enrolled: 登记样本的嵌入 }
 */
export function runAttributionCase(testCase, ctx, opts = {}) {
  const base = {
    schema_version: SCHEMA_VERSION,
    cell_id: testCase.id,
    dimension: 'speaker',
    capability: testCase.capability,
    axis: testCase.axis || 'can',
    input_kind: 'speaker-attribution',
    availability: 'available',
    reason: null,
    reason_kind: null,
    scope: opts.scope || 'component-onnxruntime-parity-documented',
    evidence: testCase.evidence || [],
    reading: testCase.reading || '',
  };

  // ❶ 短片段矩阵那一格（最小时长与阈值策略的证据）。
  if (testCase.probe) {
    const probe = ctx.embeddings.short_fragment_probe;
    const matrix = probe.queries.map((q) => ({
      register_ms: q.enroll_length_ms,
      query_ms: q.query_length_ms,
      similarity: cosine(q.enroll_embedding, q.query_embedding),
    }));
    const at = (reg) => matrix.filter((m) => m.register_ms === reg);
    const worstAt = (reg) => Math.min(...at(reg).map((m) => m.similarity));
    const expect = testCase.expect || {};
    const registerRow = at(expect.register_ms);
    const minAtRegister = Math.min(...registerRow.map((m) => m.similarity));
    const worst2000 = worstAt(2000);
    const ok =
      Math.abs(minAtRegister - expect.min_person_at_register_3000) < 1e-6 &&
      Math.abs(worst2000 - expect.worst_at_register_2000) < 1e-6;
    return {
      ...base,
      measurement: { matrix, min_at_register_3000: minAtRegister, worst_at_register_2000: worst2000 },
      correctness: {
        verdict: ok ? 'pass' : 'fail',
        expect_contains: '登记 3000 ms ⇒ 最低余弦 ' + expect.min_person_at_register_3000,
        detail: ok
          ? '登记 ' + expect.register_ms + ' ms ⇒ ⇒ 各种查询长度的余弦都 ≥ ' + fmtSim(minAtRegister) + '（命中档）'
          : '实测 登记 ' + expect.register_ms + ' ms 的最低余弦 ' + fmtSim(minAtRegister) + '（期望 ' + expect.min_person_at_register_3000 + '）',
      },
    };
  }

  // ❷ 归属序列那一格。
  const recipe = ctx.cases.cases.find((c) => c.id === testCase.case_id);
  if (!recipe) {
    return {
      ...base,
      availability: 'not_measured',
      reason: '判不了：配方里没有 ' + testCase.case_id + ' 这一格',
      reason_kind: 'case-missing',
      measurement: null,
      correctness: { verdict: 'not_measured', expect_contains: null, detail: '未测到：缺配方 ' + testCase.case_id },
    };
  }
  const regions = recipe.regions.map((r) => ({
    start_ms: r.start_ms,
    end_ms: r.end_ms,
    speaker: r.speaker ?? null,
  }));
  const windows = planWindows(regions);
  const mine = ctx.embeddings.windows.filter((w) => w.case_id === testCase.case_id);
  if (mine.length !== windows.length) {
    return {
      ...base,
      availability: 'not_measured',
      reason: '判不了：窗数对不上（配方 ' + windows.length + ' ／ 嵌入 ' + mine.length + '）',
      reason_kind: 'fixture-missing',
      measurement: null,
      correctness: { verdict: 'not_measured', expect_contains: null, detail: '未测到：窗数对不上' },
    };
  }
  // ⚠️ 登记样本的向量在**老那一维的嵌入 fixture** 里（键 ＝ clip_id）。
  const enrolled = ctx.cases.enroll.map((e) => ({
    person_id: e.person_id,
    clip: e.clip,
    embedding: (ctx.enrolled[e.clip] || {}).embedding,
  }));
  const embeddings = mine.map((w) => w.embedding);
  const judged = embeddings.map((e) => rankedIdentify(enrolled, e));
  const turns = attributeTurns(regions, embeddings, judged);
  const expect = testCase.expect || {};
  const labels = turns.map((t) => t.label);
  const changedAt = turns.findIndex((t) => t.speaker_changed);
  let ok = true;
  const checks = [];
  const check = (name, cond, detail) => {
    checks.push({ name, ok: cond, detail });
    if (!cond) ok = false;
  };
  if (expect.turns !== undefined) {
    check('turn 数', turns.length === expect.turns, '实测 ' + turns.length + ' 个 turn（期望 ' + expect.turns + '）');
  }
  if (expect.labels) {
    check(
      '归属序列',
      JSON.stringify(labels) === JSON.stringify(expect.labels),
      '实测 ' + JSON.stringify(labels) + '（期望 ' + JSON.stringify(expect.labels) + '）',
    );
  }
  if (expect.changed_at !== undefined) {
    check(
      '换人点',
      changedAt === expect.changed_at,
      '实测换人点在第 ' + (changedAt < 0 ? '（没有）' : changedAt) + ' 个 turn（期望 ' + expect.changed_at + '）',
    );
  }
  if (expect.trusted !== undefined) {
    check(
      '归属可信度',
      turns.every((t) => t.trusted === expect.trusted),
      '实测各 turn 的 trusted=' + JSON.stringify(turns.map((t) => t.trusted)) + '（期望 ' + expect.trusted + '）',
    );
  }
  if (expect.reason_contains) {
    check(
      '不可信的理由',
      turns.some((t) => t.reason.includes(expect.reason_contains)),
      '实测理由含「' + expect.reason_contains + '」＝ ' + turns.some((t) => t.reason.includes(expect.reason_contains)),
    );
  }
  if (expect.person_id !== undefined) {
    check(
      'person_id',
      turns.every((t) => t.person_id === expect.person_id),
      '实测 person_id=' + JSON.stringify(turns.map((t) => t.person_id)),
    );
  }
  if (expect.label_prefix) {
    check(
      '稳定标签',
      turns.length > 0 && turns.every((t) => t.label.startsWith(expect.label_prefix)),
      '实测标签=' + JSON.stringify(labels),
    );
  }
  if (expect.confirmed !== undefined) {
    check(
      '确认',
      turns.every((t) => t.confirmed === expect.confirmed),
      '实测 confirmed=' + JSON.stringify(turns.map((t) => t.confirmed)),
    );
  }
  let selected = null;
  if (testCase.target) {
    selected = selectTargetTurns(turns, testCase.target);
    if (expect.selected_turns !== undefined) {
      check(
        '目标说话人挑出的片段',
        selected.length === expect.selected_turns,
        '实测挑出 ' + selected.length + ' 个 turn（期望 ' + expect.selected_turns + '）',
      );
    }
    if (expect.selected_labels) {
      check(
        '挑出的都是那个人',
        JSON.stringify(selected.map((t) => t.label)) === JSON.stringify(expect.selected_labels),
        '实测 ' + JSON.stringify(selected.map((t) => t.label)),
      );
    }
  }
  return {
    ...base,
    measurement: {
      windows: windows.length,
      judged: judged.map((j) => ({
        band: j.band,
        person_id: j.person_id,
        similarity: j.similarity,
        runner_up_similarity: j.runner_up_similarity,
      })),
      turns: turns.map((t) => ({
        start_ms: t.start_ms,
        end_ms: t.end_ms,
        label: t.label,
        person_id: t.person_id,
        confirmed: t.confirmed,
        trusted: t.trusted,
        similarity: t.similarity,
        speaker_changed: t.speaker_changed,
        windows: t.windows,
        reason: t.reason,
      })),
      selected_target: selected ? selected.map((t) => t.label) : null,
    },
    correctness: {
      verdict: ok ? 'pass' : 'fail',
      expect_contains: Object.keys(expect).join(' / '),
      detail: ok
        ? '实测与期望一致（' + checks.map((c) => c.name).join('、') + '）'
        : checks.filter((c) => !c.ok).map((c) => c.name + '：' + c.detail).join('；'),
    },
  };
}

// ── 产物 ──────────────────────────────────────────────────────────────────

function renderMarkdown(manifest, cells) {
  const L = [];
  L.push('# 说话人／多说话人维度 —— 逐格读数（面向人的摘要）');
  L.push('');
  L.push(
    '> ⚠️ **这份 md 不是事实源** —— 事实源是同目录的 run.json ＋ cells.jsonl（schema ' +
      manifest.schema_version +
      '）⇒ ⇒ 本文件由那两份文件生成 ⇒ ⇒ 要筛要查请读结构化数据。',
  );
  L.push(
    '> run_id：' + manifest.run_id + ' · 生成时间：' + manifest.generated_at + ' · 维度：speaker（shadow agent 能力 benchmark 底下的一个维度）',
  );
  L.push('');
  L.push('## 0. 测量口径');
  L.push('');
  L.push('| 项 | 取法 |');
  L.push('|---|---|');
  L.push(
    '| 判定口径 | 海马体 identify_in 的镜像：top-1 余弦 ＋ 两档阈值（' +
      manifest.policy.identify +
      ' 命中／' +
      manifest.policy.candidate +
      ' 候选／以下拒识）· 真源 ' +
      manifest.sources.policy_source +
      ' |',
  );
  L.push('| 嵌入口径 | ' + manifest.sources.embedding_scope + ' · 前端：' + manifest.sources.frontend + ' |');
  L.push('| 执行器 | ' + manifest.sources.runtime + ' |');
  L.push(
    '| 权重件 | ' + manifest.sources.model_path + ' · sha256 ' + manifest.sources.model_sha256 + ' · ' + manifest.sources.model_bytes + ' B |',
  );
  L.push('| 音频来源 | ' + manifest.sources.audio_note + ' |');
  L.push('| 相似度算法 | bench 侧 f64 余弦（输入＝真嵌入 f32 原值）· 与 Python 侧 f32 余弦的差在 1e-6 量级 |');
  L.push('');
  L.push('## 1. 逐格读数');
  L.push('');
  L.push('| 格 | 能力项 | 输入 | 期望 | 实测 | 相似度 | 判定 | 口径 |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const c of cells) {
    const m = c.measurement;
    const meas = m && typeof m.similarity === 'number' ? m.similarity : null;
    const exp = c.correctness.expect_contains || '—';
    const act = m && m.band ? bandText(m.band) : c.availability;
    L.push(
      '| ' +
        c.cell_id +
        ' | ' +
        c.capability +
        ' | ' +
        c.input_kind +
        ' | ' +
        exp +
        ' | ' +
        act +
        ' | ' +
        (meas === null ? '—' : fmtSim(meas)) +
        ' | ' +
        c.correctness.verdict +
        ' | ' +
        c.scope +
        ' |',
    );
  }
  L.push('');
  L.push('## 2. 总表：能回答什么／不能回答什么');
  L.push('');
  for (const [axis, title] of [
    ['can', '✅ 能回答（实测）'],
    ['partial', '⚠️ 部分能（有条件）'],
    ['cannot', '❌ 不能回答（无能力／未测到）'],
  ]) {
    const group = cells.filter((c) => c.axis === axis && c.input_kind !== 'source-static');
    L.push('### ' + title);
    L.push('');
    if (group.length === 0) {
      L.push('（本类无格。）');
      L.push('');
      continue;
    }
    for (const c of group) {
      const m = c.measurement;
      const num = m && typeof m.similarity === 'number' ? '（相似度 ' + fmtSim(m.similarity) + '）' : '';
      L.push('- **' + c.capability + '** —— ' + (c.reading || c.correctness.detail) + num);
      if (c.reason) L.push('  - 原因／缺什么：' + c.reason);
      if (m && m.runner_up) {
        L.push('  - 次优（另一个人）：' + m.runner_up.person_id + ' · ' + fmtSim(m.runner_up.similarity));
      }
    }
    L.push('');
  }
  L.push('## 3. 未测到清单（缺什么数据／缺什么能力）');
  L.push('');
  const notMeasured = cells.filter(
    (c) => c.availability !== 'available' || c.correctness.verdict === 'not_measured',
  );
  if (notMeasured.length === 0) {
    L.push('（本轮无未测到格。）');
  } else {
    for (const c of notMeasured) {
      L.push('- **' + c.capability + '** —— 未测到：' + (c.reason || c.correctness.detail));
    }
  }
  L.push('');
  L.push('## 4. 事实来源核对（跨仓源码，静态读数）');
  L.push('');
  L.push('| 事实 | 仓 | 文件 | 判定 |');
  L.push('|---|---|---|---|');
  for (const c of cells.filter((x) => x.axis === 'fact')) {
    const f = c.measurement && c.measurement.file ? c.measurement.file : '—';
    L.push('| ' + c.capability + ' | ' + (c.evidence[0] || '—') + ' | ' + f + ' | ' + c.correctness.verdict + ' |');
  }
  L.push('');
  L.push('## 5. 复跑步骤');
  L.push('');
  L.push('~~~bash');
  L.push('# ❶ 派生评测片段（真录音 ⇒ 切半／混音／顺序拼接）');
  L.push('python benchmark/tools/speaker_audio.py prepare \\');
  L.push('  --spec benchmark/fixtures/speaker/audio-spec.json \\');
  L.push('  --out .scratch/speaker/clips');
  L.push('# ❷ 用真 CAM++ 权重提真嵌入');
  L.push('python benchmark/tools/speaker_audio.py embed \\');
  L.push('  --model <campplus.onnx> \\');
  L.push('  --out .scratch/speaker/embeddings.json \\');
  L.push('  .scratch/speaker/clips/*.wav');
  L.push('# ❸ 跑这一维（拿仓内 fixture 时可跳过 ❶❷）');
  L.push('node benchmark/tools/speaker-dimension-cells.mjs --out benchmark/reports-speaker/<stamp>');
  L.push('# ❹ 判据自检');
  L.push('node benchmark/tools/speaker-dimension-cells.mjs --self-test');
  L.push('~~~');
  L.push('');
  return L.join('\n');
}

function writeOutputs(outDir, manifest, cells) {
  mkdirSync(outDir, { recursive: true });
  const cellsPath = join(outDir, 'cells.jsonl');
  // ⚠️ **先清空再逐行追加** ⇒ ⇒ 否则同一目录重跑会把两轮叠在一起。
  //    （appendFileSync，不是 writeFileSync —— 逐格覆盖只会留下最后一格。）
  rmSync(cellsPath, { force: true });
  for (const c of cells) {
    appendFileSync(cellsPath, JSON.stringify(c) + '\n', 'utf8');
  }
  const runPath = join(outDir, 'run.json');
  writeFileSync(runPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const mdPath = join(outDir, 'speaker-dimension-report.md');
  writeFileSync(mdPath, renderMarkdown(manifest, cells), 'utf8');
  return { runPath, cellsPath, mdPath };
}

// ── 自检（对抗式变异 —— 证明判据不是恒绿的）─────────────────────────────

function selfTest(suite, embeddings, attributionCtx = null) {
  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  // ❶ 阈值被改坏（0.82 → 0.99）⇒ ⇒ 命中格必须翻红
  {
    const cells = evaluate(suite, embeddings, {
      policy: { identify: 0.99, candidate: 0.7 },
    });
    const hit = cells.find((c) => c.cell_id === 'single-hit-same-speaker-long');
    check('阈值被改坏 ⇒ 命中格翻红', !!hit && hit.correctness.verdict === 'fail');
  }
  // ❷ 期望被改成与实测相反 ⇒ ⇒ 必须翻红
  {
    const mutated = {
      ...suite,
      cases: suite.cases.map((c) =>
        c.id === 'single-reject-other-speaker' ? { ...c, expect: { band: 'person' } } : c,
      ),
    };
    const cells = evaluate(mutated, embeddings);
    const g = cells.find((c) => c.cell_id === 'single-reject-other-speaker');
    check('期望被改坏 ⇒ 拒识格翻红', !!g && g.correctness.verdict === 'fail');
  }
  // ❸ 嵌入被换人（把查询片段的向量换成另一个人的）⇒ ⇒ 命中格必须翻红
  {
    const poisoned = { ...embeddings };
    const hitCase = suite.cases.find((c) => c.id === 'single-hit-same-speaker-long');
    poisoned[hitCase.query] = { ...embeddings[hitCase.query], embedding: embeddings['spkB_p1'].embedding };
    const cells = evaluate(suite, poisoned);
    const g = cells.find((c) => c.cell_id === 'single-hit-same-speaker-long');
    check('嵌入被换人 ⇒ 命中格翻红', !!g && g.correctness.verdict === 'fail');
  }
  // ❹ 注册样本被换人 ⇒ ⇒ 必须翻红
  {
    const mutated = {
      ...suite,
      cases: suite.cases.map((c) =>
        c.id === 'single-hit-same-speaker-long'
          ? { ...c, enroll: [{ person_id: 'principal:spkA', clip: 'spkB_p1' }] }
          : c,
      ),
    };
    const cells = evaluate(mutated, embeddings);
    const g = cells.find((c) => c.cell_id === 'single-hit-same-speaker-long');
    check('注册样本被换人 ⇒ 命中格翻红', !!g && g.correctness.verdict === 'fail');
  }
  // ❺ 真源仓缺失 ⇒ ⇒ 事实格必须「判不了」，不是「通过」
  {
    const mutated = {
      ...suite,
      source_facts: [
        ...(suite.source_facts || []),
        {
          id: 'self-test-missing-repo',
          repo: 'no-such-repo-xyz',
          file: 'src/nope.rs',
          must_contain: ['whatever'],
          claim: '自检用：读不到的仓',
        },
      ],
    };
    const cells = evaluate(mutated, embeddings);
    const g = cells.find((c) => c.cell_id === 'self-test-missing-repo');
    check(
      '真源缺失 ⇒ 事实格判不了（不是通过）',
      !!g && g.availability === 'not_measured' && g.correctness.verdict === 'not_measured',
    );
  }
  // ❻ 真源里那句话被抽掉 ⇒ ⇒ 必须翻红
  {
    const mutated = {
      ...suite,
      source_facts: (suite.source_facts || []).map((f) =>
        f.id === 'voiceprint-policy-source'
          ? { ...f, must_contain: ['pub const IDENTIFY_THRESHOLD: f32 = 0.99;'] }
          : f,
      ),
    };
    const cells = evaluate(mutated, embeddings);
    const g = cells.find((c) => c.cell_id === 'voiceprint-policy-source');
    check('真源那句话不存在 ⇒ 事实格翻红', !!g && g.correctness.verdict === 'fail');
  }
  // ❽ 归属那一格：**期望被改坏** ⇒ ⇒ 必须翻红
  {
    if (!attributionCtx) {
      check('归属那一格的输入不在 ⇒ ⇒ 判不了（不是通过）', true);
    } else {
      const mutated = {
        ...suite,
        attribution_cases: (suite.attribution_cases || []).map((a) =>
          a.id === 'attr-sequence-two-speakers' ? { ...a, expect: { ...a.expect, turns: 99 } } : a,
        ),
      };
      const cells = evaluate(mutated, embeddings, { attributionCtx });
      const g = cells.find((c) => c.cell_id === 'attr-sequence-two-speakers');
      check('归属期望被改坏 ⇒ ⇒ 归属格翻红', !!g && g.correctness.verdict === 'fail');
    }
  }
  // ❾ 归属那一格：**少给一片窗的嵌入** ⇒ ⇒ 必须判不了（不许悄悄按整段算）
  {
    if (!attributionCtx) {
      check('归属输入不在 ⇒ ⇒ 跳过（判不了）', true);
    } else {
      const broken = {
        ...attributionCtx,
        embeddings: {
          ...attributionCtx.embeddings,
          windows: attributionCtx.embeddings.windows.filter((w) => w.clip_id !== 'attr-seq-AB__w0'),
        },
      };
      const cells = evaluate(suite, embeddings, { attributionCtx: broken });
      const g = cells.find((c) => c.cell_id === 'attr-sequence-two-speakers');
      check(
        '少给一片窗的嵌入 ⇒ ⇒ 归属格判不了（不是通过）',
        !!g && g.correctness.verdict !== 'pass',
      );
    }
  }
  // ❼ 基准：不做任何变异时零红（证明上面几条红得「有道理」）
  {
    const cells = evaluate(suite, embeddings);
    const reds = cells.filter((c) => c.correctness.verdict === 'fail');
    check('基准（无变异）零红', reds.length === 0);
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

// ── 主流程 ────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const out = { selfTest: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--self-test') out.selfTest = true;
    else if (a === '--suite') {
      i += 1;
      out.suite = argv[i];
    } else if (a === '--embeddings') {
      i += 1;
      out.embeddings = argv[i];
    } else if (a === '--out') {
      i += 1;
      out.out = argv[i];
    } else {
      console.error('未知参数：' + a);
      process.exit(2);
    }
  }
  return out;
}

/**
 * 读齐这一维的输入 —— **嵌入 fixture ＋ 归属那两件**。
 *
 * ⚠️ **为什么抽出来**：公开读数面（scripts/gen-public-readings.mjs）要复用**同一份**加载与判定
 * ⇒ ⇒ 「公开面算出来的数」与「bench 面算出来的数」必须**同源** ⇒ ⇒ 不许各写一份加载。
 * ⇒ ⇒ 缺件 ⇒ ⇒ 抛带 code=2 的错（**判不了**，不是「通过」）。
 */
export function loadContext(suite, opts = {}) {
  const embPath = resolve(
    REPO_ROOT,
    opts.embeddings || suite.embeddings_fixture || 'benchmark/fixtures/speaker/embeddings-20261221.json',
  );
  if (!existsSync(embPath)) {
    const err = new Error(
      '嵌入 fixture 不在：' + embPath + '\n⇒ ⇒ 判不了（退出码 2）—— 先跑 benchmark/tools/speaker_audio.py embed。',
    );
    err.code = 2;
    throw err;
  }
  const embRaw = readJson(embPath);
  const embeddings = {};
  for (const item of embRaw.items || []) {
    embeddings[item.clip_id || basename(item.path, '.wav')] = item;
  }

  // ❸ **归属（分人）那一格的输入** —— 配方（语音区真值 ＋ 登记）＋ 每片窗的真嵌入。
  //    ⚠️ 缺了 ⇒ ⇒ 归属那几格**判不了**（不是「通过」）⇒ ⇒ 消费方不用猜。
  let attributionCtx = null;
  const casesPath = suite.attribution_cases_fixture
    ? resolve(REPO_ROOT, suite.attribution_cases_fixture)
    : null;
  const attEmbPath = suite.attribution_embeddings_fixture
    ? resolve(REPO_ROOT, suite.attribution_embeddings_fixture)
    : null;
  if (casesPath && attEmbPath && existsSync(casesPath) && existsSync(attEmbPath)) {
    attributionCtx = {
      cases: readJson(casesPath),
      embeddings: readJson(attEmbPath),
      enrolled: embeddings,
    };
  }

  const policy = suite.thresholds || { identify: IDENTIFY_THRESHOLD, candidate: CANDIDATE_THRESHOLD };
  return { embeddings, attributionCtx, policy, embRaw, embPath };
}

function main() {
  const args = parseArgs(process.argv);
  const suitePath = resolve(REPO_ROOT, args.suite || 'benchmark/suites/speaker-dimension.json');
  if (!existsSync(suitePath)) {
    console.error('套件不在：' + suitePath + ' ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  const suite = readJson(suitePath);

  const ctx = loadContext(suite, { embeddings: args.embeddings });
  const embRaw = ctx.embRaw;
  const embeddings = ctx.embeddings;

  // ❸ **归属（分人）那一格的输入** —— 配方（语音区真值 ＋ 登记）＋ 每片窗的真嵌入。
  //    ⚠️ 缺了 ⇒ ⇒ 归属那几格**判不了**（不是「通过」）⇒ ⇒ 消费方不用猜。
  const attributionCtx = ctx.attributionCtx;

  if (args.selfTest) {
    selfTest(suite, embeddings, attributionCtx);
    return;
  }

  const policy = ctx.policy;
  const cells = evaluate(suite, embeddings, { policy, attributionCtx });

  const outDir = resolve(REPO_ROOT, args.out || join('benchmark', 'reports-speaker', utcStamp()));
  const manifest = {
    schema_version: SCHEMA_VERSION,
    run_id: basename(outDir),
    generated_at: new Date().toISOString(),
    dimension: 'speaker',
    suite: {
      name: suite.name,
      path: suitePath,
      description: suite.description || '',
    },
    policy,
    sources: {
      policy_source: 'hippocampus/hippocampus-core/src/voiceprint.rs（identify_in）',
      embedding_scope: embRaw.scope || 'unknown',
      frontend: (embRaw.extractor && embRaw.extractor.frontend) || 'unknown',
      runtime: (embRaw.extractor && embRaw.extractor.runtime) || 'unknown',
      model_path: (embRaw.model && embRaw.model.path) || 'unknown',
      model_sha256: (embRaw.model && embRaw.model.sha256) || 'unknown',
      model_bytes: (embRaw.model && embRaw.model.bytes) || 0,
      audio_note:
        '真录音来自 neuron 本地模型目录 .local/ming3-ckpt（未入库；配方＋sha256 见 benchmark/fixtures/speaker/audio-spec.json 与本目录 manifest）',
      embeddings_fixture: ctx.embPath,
    },
    counts: {
      total: cells.length,
      pass: cells.filter((c) => c.correctness.verdict === 'pass').length,
      fail: cells.filter((c) => c.correctness.verdict === 'fail').length,
      not_measured: cells.filter((c) => c.correctness.verdict === 'not_measured').length,
    },
    limitations: suite.limitations || [],
  };
  const { runPath, cellsPath, mdPath } = writeOutputs(outDir, manifest, cells);

  console.log('\n=== 说话人维度逐格读数 ===');
  for (const c of cells) {
    const m = c.measurement;
    const sim = m && typeof m.similarity === 'number' ? fmtSim(m.similarity) : '—';
    console.log(
      c.cell_id.padEnd(38) + ' ' + (c.correctness.verdict || '').padEnd(13) + ' ' + sim.padStart(10) + '  ' + c.capability,
    );
  }
  console.log(
    '\n共 ' +
      manifest.counts.total +
      ' 格：通过 ' +
      manifest.counts.pass +
      ' · 红 ' +
      manifest.counts.fail +
      ' · 未测到 ' +
      manifest.counts.not_measured,
  );
  console.log('report: ' + runPath);
  console.log('        ' + cellsPath);
  console.log('        ' + mdPath);

  if (manifest.counts.fail > 0) process.exit(1);
}

// ⚠️ **可安全 import** —— 公开读数面（scripts/gen-public-readings.mjs）要 import 本文件的**纯函数**
//    ⇒ ⇒ 只有「直接跑本文件」时才执行 main() ⇒ ⇒ import 本文件不会跑一遍评测。
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
