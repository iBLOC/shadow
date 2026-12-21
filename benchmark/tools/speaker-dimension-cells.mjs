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

import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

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
export function locateRepo(repoRoot, name) {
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

  const hit = candidates.filter((p) => existsSync(p));
  if (hit.length === 0) return candidates[candidates.length - 1];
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
  const repoPath = locateRepo(repoRoot, fact.repo);
  const filePath = join(repoPath, fact.file);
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
  const src = readFileSync(filePath, 'utf8');
  const missing = (fact.must_contain || []).filter((needle) => !src.includes(needle));
  return {
    ...base,
    availability: 'available',
    reason: null,
    reason_kind: null,
    measurement: {
      file: filePath,
      repo_path: repoPath,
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
  const cells = [];
  for (const c of suite.cases || []) cells.push(runCase(c, embeddings, opts));
  for (const f of suite.source_facts || []) cells.push(runSourceFact(f, opts));
  for (const g of suite.gaps || []) cells.push(runGap(g));
  return cells;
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

function selfTest(suite, embeddings) {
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

function main() {
  const args = parseArgs(process.argv);
  const suitePath = resolve(REPO_ROOT, args.suite || 'benchmark/suites/speaker-dimension.json');
  if (!existsSync(suitePath)) {
    console.error('套件不在：' + suitePath + ' ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  const suite = readJson(suitePath);

  const embPath = resolve(
    REPO_ROOT,
    args.embeddings || suite.embeddings_fixture || 'benchmark/fixtures/speaker/embeddings-20261221.json',
  );
  if (!existsSync(embPath)) {
    console.error(
      '嵌入 fixture 不在：' + embPath + '\n⇒ ⇒ 判不了（退出码 2）—— 先跑 benchmark/tools/speaker_audio.py embed。',
    );
    process.exit(2);
  }
  const embRaw = readJson(embPath);
  const embeddings = {};
  for (const item of embRaw.items || []) {
    embeddings[item.clip_id || basename(item.path, '.wav')] = item;
  }

  if (args.selfTest) {
    selfTest(suite, embeddings);
    return;
  }

  const policy = suite.thresholds || { identify: IDENTIFY_THRESHOLD, candidate: CANDIDATE_THRESHOLD };
  const cells = evaluate(suite, embeddings, { policy });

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
      embeddings_fixture: embPath,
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

main();
