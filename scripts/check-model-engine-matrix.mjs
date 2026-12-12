#!/usr/bin/env node
/**
 * 模型引擎支持矩阵 —— **漂移闸**（fixture ↔ 上游逐条对账）
 * ============================================================================
 *
 * ## 它守的是什么
 *
 * `fixtures/model-engine-matrix.json` 是**生成物**⇒ ⇒ 上游换了它不会自己变
 * ⇒ ⇒ 没有闸 ⇒ ⇒ **过期读数长得像现状**⇒ ⇒ 「结论」在骗人。
 *
 * ## 规则（12 条）
 *
 *   M1   fixture 读不到 / 解析不了 ⇒ ⇒ **判不了**（退出码 2，不是绿）
 *   M2   fixture 记的上游 commit == Cargo.lock 现在的 commit
 *   M3   统计逐项一致（架构数／两侧覆盖数／对账结论数）
 *   M4   章节白名单一致（上游改节名 ⇒ ⇒ 形态归类要重算）
 *   M5   人工表**覆盖上游清单的每一个架构**（漏一条 ⇒ ⇒ 那一族没人判）
 *   M6   人工表里的 GGUF 串**在上游兼容表的 arch 列里还在**（不许编）
 *   M7   人工表**不得有上游清单外的架构**（过期了）
 *   M8   ⚠️ **不许 fallback 编架构串** ＋ 别名必须在上游注册表里
 *   M9   转换器声明的投影类型**在 mtmd 的 PROJECTOR_TYPE 里还在**
 *   M10  legacy 手术脚本**在上游还在**
 *   M11  仓内 checkpoint 目录逐条一致
 *   M12  逐架构的 verdict 逐条一致
 *
 * ⚠️ **M8 是这道闸最要紧的一条** —— 上一版的解析在 `MODEL_ARCH` 查不到时
 *   fallback 成 `枚举名.toLowerCase()`⇒ ⇒ 给 GPT-OSS 编出了 `gpt_oss`
 *   （上游真源是 `gpt-oss`）⇒ ⇒ **失败长得像成功**⇒ ⇒ 闸不许再放过它。
 *
 * ## 用法
 *
 *   node scripts/check-model-engine-matrix.mjs              # 判
 *   node scripts/check-model-engine-matrix.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（判不了 ≠ 没问题）。
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parseSupportedSources } from './probe-model-scope-gguf-availability.mjs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LC_ALIAS_BY_ARCH,
  LC_SURGERY_BY_ARCH,
  MISTRAL_GGUF_BY_ARCH,
  MODEL_SECTIONS,
  buildMatrix,
  locateSources,
  parseConverters,
  parseLlamaArchNames,
  parseMistralRsGgufTables,
  parseMistralRsModels,
  parseModelArchNames,
  parseProjectorTypes,
  parseRepoCatalog,
} from './gen-model-engine-matrix.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 16;

/** 逐架构要比的那几个字段（**唯一出处**⇒ ⇒ 别处不许再写一份）。 */
const ARCH_FIELDS = ['arch', 'modality', 'mistralRsGgufArch', 'llamaCppGgufArch', 'llamaCppProjector', 'verdict'];

/** 架构的复合键（形态/架构名）⇒ ⇒ 同名架构（Qwen3ForCausalLM）不互相覆盖。 */
export function archKey(row) {
  return row.modality + '/' + row.arch;
}

/** 取一行里要比的那几个字段（**逐字段白名单**⇒ ⇒ 不许整行 JSON 直比）。 */
export function archTuple(row) {
  const out = {};
  for (const f of ARCH_FIELDS) out[f] = row[f] === undefined ? '' : row[f];
  return out;
}

/** 两个 commit 算不算同一份（**允许一长一短**，现场只拿得到短 hash 时也认）。 */
export function commitMatches(a, b) {
  if (!a || !b) return false;
  const x = String(a);
  const y = String(b);
  if (x.length === y.length) return x === y;
  const short = x.length < y.length ? x : y;
  const long = x.length < y.length ? y : x;
  return short.length >= 7 && long.startsWith(short);
}

/** 仓内目录那条的比对口径（逐 id）。 */
export function catalogTuple(row) {
  return { id: row.id, engine: row.engine, gguf: Boolean(row.gguf) };
}
/**
 * 纯函数：一份 fixture ＋ 一份「现场重算」⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(inputs) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });
  const fixture = inputs.fixture || {};
  const live = inputs.live || {};
  const FIXTURE_FILE = 'fixtures/model-engine-matrix.json';
  const GEN_FILE = 'scripts/gen-model-engine-matrix.mjs';

  // M2 —— **自洽**：矩阵钉的那份上游 == 现场读的那份上游
  //     ⚠️ 不拿「任意一份 Cargo.lock」当基准 ⇒ ⇒ CI 里检的是哪一版 neuron 会
  //     让这条红得没有意义 ⇒ ⇒ 基准只能是**现场读到的那棵树**。
  const fc = fixture.sources || {};
  const lc = live.commits || {};
  if (!commitMatches(fc.mistralRsCommit, lc.mistralRsCommit)) {
    add('M2', FIXTURE_FILE, 'fixture 记的 mistral.rs commit（' + (fc.mistralRsCommit || '空') +
      '）与现场读的那份上游（' + (lc.mistralRsCommit || '判不出') + '）对不上 ⇒ ⇒ 矩阵钉的版本与现场那棵树不是同一份');
  }
  if (!commitMatches(fc.llamaCppRsCommit, lc.llamaCppRsCommit)) {
    add('M2', FIXTURE_FILE, 'fixture 记的 llama-cpp-rs commit（' + (fc.llamaCppRsCommit || '空') +
      '）与现场读的那份上游（' + (lc.llamaCppRsCommit || '判不出') + '）对不上 ⇒ ⇒ 矩阵钉的版本与现场那棵树不是同一份');
  }

  // M13 —— **跨仓漂移**：neuron 的 Cargo.lock 现在指向哪一版上游
  //      ⇒ ⇒ neuron 换了上游 ⇒ ⇒ 矩阵该重出 ⇒ ⇒ 这一条是这道闸**真正要守的**。
  const lk = live.lockCommits || {};
  if (!commitMatches(fc.mistralRsCommit, lk.mistralRsCommit)) {
    add('M13', 'neuron/Cargo.lock', 'neuron 现在钉的 mistral.rs 是 ' + (lk.mistralRsCommit || '判不出') +
      '，而矩阵记的是 ' + (fc.mistralRsCommit || '空') + ' ⇒ ⇒ neuron 换了上游 ⇒ ⇒ 矩阵该重出');
  }
  if (!commitMatches(fc.llamaCppRsCommit, lk.llamaCppRsCommit)) {
    add('M13', 'neuron/Cargo.lock', 'neuron 现在钉的 llama-cpp-rs 是 ' + (lk.llamaCppRsCommit || '判不出') +
      '，而矩阵记的是 ' + (fc.llamaCppRsCommit || '空') + ' ⇒ ⇒ neuron 换了上游 ⇒ ⇒ 矩阵该重出');
  }

  // M3 —— 统计逐项
  const fsum = fixture.summary || {};
  const lsum = live.summary || {};
  for (const key of Object.keys(lsum)) {
    const same = Array.isArray(lsum[key]) || Array.isArray(fsum[key])
      ? JSON.stringify(fsum[key]) === JSON.stringify(lsum[key])
      : fsum[key] === lsum[key];
    if (!same) {
      add('M3', FIXTURE_FILE, '统计项 ' + key + '：fixture 记 ' + String(fsum[key]) +
        '，现场重算 ' + String(lsum[key]) + ' ⇒ ⇒ 漂了 ⇒ ⇒ 该重出矩阵');
    }
  }
  for (const key of Object.keys(fsum)) {
    if (!(key in lsum)) add('M3', FIXTURE_FILE, 'fixture 里的统计项 ' + key + ' 现场重算时不见了 ⇒ ⇒ 字段改了');
  }

  // M4 —— 章节白名单
  if ((fixture.sections || []).join('|') !== (live.sections || []).join('|')) {
    add('M4', GEN_FILE, '章节白名单对不上：fixture [' + (fixture.sections || []).join('、') +
      '] 现场 [' + (live.sections || []).join('、') + '] ⇒ ⇒ 上游改节名了 ⇒ ⇒ 形态归类要重算');
  }

  // M5 —— 人工表覆盖上游清单的每一个架构
  for (const key of live.archKeys || []) {
    if (!(key in MISTRAL_GGUF_BY_ARCH)) {
      add('M5', GEN_FILE, '人工表漏了 ' + key + ' ⇒ ⇒ 那一族的官方 GGUF 结论没人判');
    }
  }

  // M6 —— 人工表的值必须在上游兼容表里
  const upstream = new Set(live.ggufArchValues || []);
  for (const key of Object.keys(MISTRAL_GGUF_BY_ARCH)) {
    const v = MISTRAL_GGUF_BY_ARCH[key];
    if (v && !upstream.has(v)) {
      add('M6', GEN_FILE, '人工表把 ' + key + ' 记成 ' + v +
        '，而上游 GGUF 兼容表的 arch 列里没有这个串 ⇒ ⇒ 编的');
    }
  }

  // M7 —— 人工表不得有上游清单外的架构
  const archSet = new Set(live.archKeys || []);
  for (const key of Object.keys(MISTRAL_GGUF_BY_ARCH)) {
    if (!archSet.has(key)) add('M7', GEN_FILE, '人工表里有多余的 ' + key + '（上游清单里没有）⇒ ⇒ 过期了');
  }

  // M8 —— 不许 fallback 编架构串 ＋ 别名必须在上游注册表里
  for (const x of live.modelArchUnresolved || []) {
    add('M8', GEN_FILE, x + ' ⇒ ⇒ 这个 MODEL_ARCH 在 constants.py 的 MODEL_ARCH_NAMES 里查不到' +
      ' ⇒ ⇒ **不许 fallback 编一个架构串**（上一版正是在这儿给 GPT-OSS 编出 gpt_oss）');
  }
  for (const x of live.aliasUnknown || []) {
    add('M8', GEN_FILE, '别名 ' + x + ' 在上游转换注册表里不存在 ⇒ ⇒ 编的');
  }

  // M9 —— 投影类型 mtmd 认不认
  for (const x of live.projectorUnknown || []) {
    add('M9', GEN_FILE, '转换器声明的投影类型 ' + x + ' 不在 mtmd 的 PROJECTOR_TYPE 里 ⇒ ⇒ 声明了却吃不了');
  }

  // M10 —— legacy 手术脚本还在不在
  for (const x of live.surgeryMissing || []) {
    add('M10', GEN_FILE, 'legacy 手术脚本 ' + x + ' 在上游 tools/mtmd/legacy-models/ 里不见了 ⇒ ⇒ 那一族的路径没了');
  }

  // M11 —— 仓内 checkpoint 目录
  const fcat = new Map((fixture.repoCatalog || []).map((r) => [r.id, catalogTuple(r)]));
  const lcat = new Map((live.repoCatalog || []).map((r) => [r.id, catalogTuple(r)]));
  for (const [id, t] of lcat) {
    const f = fcat.get(id);
    if (!f) { add('M11', FIXTURE_FILE, '仓内 checkpoint 目录里多了一条 ' + id + '（fixture 没有）⇒ ⇒ 矩阵过期'); continue; }
    if (f.engine !== t.engine || f.gguf !== t.gguf) {
      add('M11', FIXTURE_FILE, '仓内 checkpoint ' + id + ' 对不上：fixture [' + f.engine + (f.gguf ? '/GGUF' : '') +
        '] 现场 [' + t.engine + (t.gguf ? '/GGUF' : '') + ']');
    }
  }
  for (const id of fcat.keys()) {
    if (!lcat.has(id)) add('M11', FIXTURE_FILE, 'fixture 里的 checkpoint ' + id + ' 现场已经没有了 ⇒ ⇒ 矩阵过期');
  }

  // M12 —— 逐架构 verdict
  const fmap = new Map((fixture.architectures || []).map((r) => [archKey(r), archTuple(r)]));
  const lmap = new Map((live.architectures || []).map((r) => [archKey(r), archTuple(r)]));
  for (const [key, t] of lmap) {
    const f = fmap.get(key);
    if (!f) { add('M12', FIXTURE_FILE, '现场多出架构 ' + key + '（fixture 没有）⇒ ⇒ 该重出'); continue; }
    for (const fld of ARCH_FIELDS) {
      if (f[fld] !== t[fld]) {
        add('M12', FIXTURE_FILE, '架构 ' + key + ' 的 ' + fld + ' 对不上：fixture「' + f[fld] + '」现场「' + t[fld] + '」');
      }
    }
  }
  for (const key of fmap.keys()) {
    if (!lmap.has(key)) add('M12', FIXTURE_FILE, 'fixture 里的架构 ' + key + ' 上游已经没有了 ⇒ ⇒ 该重出');
  }

  // M14 —— checkpoint 级事实表必须有出处（**没有出处的事实＝没有事实**）
  const facts = live.probeFacts;
  const FACTS_FILE = 'fixtures/model-scope-gguf-availability.json';
  if (!facts) {
    add('M14', FACTS_FILE, '没有那份事实表 ⇒ ⇒ checkpoint 级 GGUF 可用性这一格**没人判**（跑 scripts/probe-model-scope-gguf-availability.mjs）');
  } else {
    if (!facts.fetchedAt) add('M14', FACTS_FILE, '事实表没有抓取日期 ⇒ ⇒ 读数是哪一版没人知道');
    for (const r of facts.repos || []) {
      if (!r.url) add('M14', FACTS_FILE, '源仓 ' + r.repo + ' 没有出处 URL ⇒ ⇒ 这一条没法复核');
      if (r.exists && !r.filesUrl) add('M14', FACTS_FILE, '源仓 ' + r.repo + ' 没有文件列表出处 ⇒ ⇒ 「有没有 .gguf」这一条没法复核');
    }
  }

  // M15 —— 事实表覆盖 supported.rs 里的**每一个**源仓（且不多不少）
  const declared = new Set(live.supportedRepos || []);
  const landed = new Set(((facts && facts.repos) || []).map((r) => r.repo));
  for (const repo of declared) {
    if (!landed.has(repo)) add('M15', FACTS_FILE, '源仓 ' + repo + ' 没有事实记录 ⇒ ⇒ 那一格没人判（仓里刚加／改了源仓？）');
  }
  for (const repo of landed) {
    if (!declared.has(repo)) add('M15', FACTS_FILE, '事实表里有多余的源仓 ' + repo + '（supported.rs 已经没有了）⇒ ⇒ 事实表过期了');
  }

  // M16 —— 矩阵里那一段与事实表**逐条一致**（两份事实不许各说各话）
  const mc = (fixture.checkpointAvailability && fixture.checkpointAvailability.conclusions) || [];
  const pc = (facts && facts.conclusions) || [];
  if (mc.length !== pc.length) {
    add('M16', FIXTURE_FILE, '矩阵里的 checkpoint 结论 ' + mc.length + ' 条，事实表 ' + pc.length + ' 条 ⇒ ⇒ 两份对不上 ⇒ ⇒ 该重出矩阵');
  } else {
    for (let i = 0; i < pc.length; i += 1) {
      if (!mc[i] || mc[i].id !== pc[i].id || mc[i].verdict !== pc[i].verdict) {
        add('M16', FIXTURE_FILE, 'checkpoint ' + pc[i].id + ' 的结论对不上（矩阵「' + (mc[i] && mc[i].verdict) + '」事实「' + pc[i].verdict + '」）');
      }
    }
  }

  return findings;
}
/** 合成夹具（自检用）—— 底座用**真的人工表**⇒ ⇒ 表变了自检照样成立。 */
function baseInputs() {
  const archKeys = Object.keys(MISTRAL_GGUF_BY_ARCH);
  const architectures = archKeys.map((key) => {
    const i = key.indexOf('/');
    const modality = key.slice(0, i);
    const arch = key.slice(i + 1);
    const ms = MISTRAL_GGUF_BY_ARCH[key];
    const isPipe = modality === 'embedding' || modality === 'speech' || modality === 'image';
    const verdict = isPipe ? 'not-a-gguf-pipeline' : (ms ? 'same' : 'neither');
    return { modality, arch, mistralRsGgufArch: ms, llamaCppGgufArch: verdict === 'same' ? ms : '', llamaCppProjector: '', verdict };
  });
  const ggufArchValues = [...new Set(archKeys.map((k) => MISTRAL_GGUF_BY_ARCH[k]).filter(Boolean))];
  const summary = {
    mistralRsTotal: archKeys.length,
    verdictSame: architectures.filter((a) => a.verdict === 'same').length,
  };
  const repoCatalog = [{ id: 'x/y-GGUF', engine: 'llamacpp', gguf: true }];
  const probeRepos = [{ repo: 'x/y-GGUF', url: 'https://modelscope.cn/api/v1/models/x/y-GGUF', exists: true, filesUrl: 'https://modelscope.cn/api/v1/models/x/y-GGUF/repo/files', ggufFiles: [{ path: 'a.gguf', size: 1 }] }];
  const probeConclusions = [{ id: 'x/y-GGUF', engineImpl: 'llamacpp', verdict: 'pullable-with-gguf', sources: ['x/y-GGUF'], ggufRepos: ['x/y-GGUF'], detail: 'd' }];
  const commits = { mistralRsCommit: 'aaaa', llamaCppRsCommit: 'bbbb' };
  return {
    fixture: {
      sources: Object.assign({}, commits),
      summary: Object.assign({}, summary),
      sections: MODEL_SECTIONS.slice(),
      architectures: architectures.map((a) => Object.assign({}, a)),
      repoCatalog: repoCatalog.map((c) => Object.assign({}, c)),
      checkpointAvailability: { conclusions: probeConclusions.map((x) => Object.assign({}, x)) },
    },
    live: {
      commits: Object.assign({}, commits),
      lockCommits: Object.assign({}, commits),
      summary: Object.assign({}, summary),
      sections: MODEL_SECTIONS.slice(),
      archKeys: archKeys.slice(),
      ggufArchValues: ggufArchValues.slice(),
      modelArchUnresolved: [],
      aliasUnknown: [],
      projectorUnknown: [],
      surgeryMissing: [],
      repoCatalog: repoCatalog.map((c) => Object.assign({}, c)),
      supportedRepos: ['x/y-GGUF'],
      probeFacts: { fetchedAt: '2026-12-10', repos: probeRepos.map((r) => Object.assign({}, r)), conclusions: probeConclusions.map((x) => Object.assign({}, x)) },
      architectures: architectures.map((a) => Object.assign({}, a)),
    },
  };
}

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

function selfTest() {
  const base = baseInputs();
  const withCommit = clone(base);
  withCommit.live.commits.mistralRsCommit = 'cccc';
  const withLockCommit = clone(base);
  withLockCommit.live.lockCommits.mistralRsCommit = 'cccc';
  const withSummary = clone(base);
  withSummary.fixture.summary.mistralRsTotal = 999;
  const withSections = clone(base);
  withSections.live.sections = ['Text models'];
  const withNewArch = clone(base);
  withNewArch.live.archKeys.push('text/NewArchForCausalLM');
  const withBadValue = clone(base);
  withBadValue.live.ggufArchValues = withBadValue.live.ggufArchValues.filter((v) => v !== 'llama');
  const withDroppedArch = clone(base);
  withDroppedArch.live.archKeys = withDroppedArch.live.archKeys.slice(1);
  const withUnresolved = clone(base);
  withUnresolved.live.modelArchUnresolved = ['GptOssForCausalLM⇒GPT_OSS'];
  const withBadAlias = clone(base);
  withBadAlias.live.aliasUnknown = ['Phi4MMForCausalLM⇒Phi4ForCausalLMX'];
  const withBadProj = clone(base);
  withBadProj.live.projectorUnknown = ['Gemma3ForConditionalGeneration⇒GEMMA9'];
  const withMissingScript = clone(base);
  withMissingScript.live.surgeryMissing = ['llava_surgery.py'];
  const withNewCatalog = clone(base);
  withNewCatalog.live.repoCatalog.push({ id: 'new/model', engine: 'llamacpp', gguf: true });
  const withWrongVerdict = clone(base);
  withWrongVerdict.live.architectures[0].verdict = 'diff';
  const withNoSource = clone(base);
  withNoSource.live.probeFacts.repos[0].url = '';
  const withUncoveredRepo = clone(base);
  withUncoveredRepo.live.supportedRepos.push('z/w');
  const withMismatchedFacts = clone(base);
  withMismatchedFacts.fixture.checkpointAvailability.conclusions[0].verdict = 'pullable';

  const shapes = [
    { name: '合规（fixture 与现场重算逐字一致）', expect: [], src: base },
    { name: '现场读的那份上游与矩阵钉的不是同一份', expect: ['M2'], src: withCommit },
    { name: 'neuron 的 Cargo.lock 换了上游（矩阵该重出）', expect: ['M13'], src: withLockCommit },
    { name: '统计漂了（架构数对不上）', expect: ['M3'], src: withSummary },
    { name: '章节白名单漂了（上游改节名）', expect: ['M4'], src: withSections },
    { name: '上游多了一条架构，人工表没跟上', expect: ['M5'], src: withNewArch },
    { name: '人工表里的 GGUF 串上游没有（编的）', expect: ['M6'], src: withBadValue },
    { name: '上游少了一条架构，人工表过期', expect: ['M7'], src: withDroppedArch },
    { name: 'MODEL_ARCH 在真源里查不到（会 fallback 编串）', expect: ['M8'], src: withUnresolved },
    { name: '别名在上游注册表里不存在', expect: ['M8'], src: withBadAlias },
    { name: '转换器声明的投影类型 mtmd 不认', expect: ['M9'], src: withBadProj },
    { name: 'legacy 手术脚本在上游不见了', expect: ['M10'], src: withMissingScript },
    { name: '仓内 checkpoint 目录多了一条', expect: ['M11'], src: withNewCatalog },
    { name: '逐架构的 verdict 对不上', expect: ['M12'], src: withWrongVerdict },
    { name: '事实表里有一条没有出处（没法复核）', expect: ['M14'], src: withNoSource },
    { name: 'supported.rs 里的源仓没被事实表覆盖', expect: ['M15'], src: withUncoveredRepo },
    { name: '矩阵里的 checkpoint 结论与事实表不一致', expect: ['M16'], src: withMismatchedFacts },
  ];

  let total = 0;
  let failed = 0;
  for (const shape of shapes) {
    total += 1;
    const findings = evaluate(shape.src);
    const got = findings.map((f) => f.rule);
    const ok = shape.expect.length === 0
      ? findings.length === 0
      : shape.expect.every((r) => got.includes(r));
    if (!ok) failed += 1;
    console.log((ok ? '✔' : '✘') + ' ' + shape.name + ' ⇒ 期望 [' + shape.expect.join(',') + ']，实际 [' + got.join(',') + ']');
    for (const f of findings) console.log('    · [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
  }
  console.log('自检 ' + (total - failed) + '/' + total + ' 绿');
  return failed === 0 ? 0 : 1;
}
/** 现场那棵上游树的 git HEAD（判不出 ⇒ ⇒ 空串 ⇒ ⇒ 上层当「判不了」处理）。 */
export function gitHead(dir) {
  const r = spawnSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (!r || r.status !== 0) return '';
  return String(r.stdout || '').trim();
}

/**
 * 现场那棵上游树的身份 ⇒ ⇒ git HEAD 优先 ⇒ ⇒ 判不出就退回 **cargo checkout 目录名**
 * （那个目录名**就是** commit 的前 7 位）⇒ ⇒ 没有 git 也能判「是不是同一份」。
 */
export function upstreamIdentity(dir) {
  const head = gitHead(dir);
  if (head) return head;
  const parts = String(dir).replace(/[\\/]+$/, '').split(/[\\/]/);
  const base = parts[parts.length - 1] || '';
  return /^[0-9a-f]{7,40}$/.test(base) ? base : '';
}

/** 读判据源（读不到 ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2，不假装绿）。 */
export function readLive(repoRoot) {
  const loc = locateSources(repoRoot);
  const mistralDocs = join(loc.mistralDir, 'docs', 'src', 'content', 'docs', 'reference');
  const files = {
    models: join(mistralDocs, 'supported-models.md'),
    gguf: join(mistralDocs, 'gguf-support.md'),
    archCpp: join(loc.llamaCpp, 'src', 'llama-arch.cpp'),
    mtmd: join(loc.llamaCpp, 'tools', 'mtmd', 'mtmd.cpp'),
    mtmdImpl: join(loc.llamaCpp, 'tools', 'mtmd', 'mtmd-impl.h'),
    constants: join(loc.llamaCpp, 'gguf-py', 'gguf', 'constants.py'),
    catalog: join(loc.neuronRoot, 'docs', 'reference', 'models.md'),
  };
  const missing = Object.keys(files).filter((k) => !existsSync(files[k]));
  if (missing.length > 0) throw new Error('读不到源：' + missing.map((k) => files[k]).join('、'));
  const convDir = join(loc.llamaCpp, 'conversion');
  if (!existsSync(convDir)) throw new Error('读不到 llama.cpp 的 conversion 目录');
  const converters = parseConverters(convDir);
  const modelArchNames = parseModelArchNames(readFileSync(files.constants, 'utf8'));
  const projectors = parseProjectorTypes([readFileSync(files.mtmdImpl, 'utf8'), readFileSync(files.mtmd, 'utf8')]);
  const ggufTables = parseMistralRsGgufTables(readFileSync(files.gguf, 'utf8'));
  const matrix = buildMatrix({
    mistralRsModels: parseMistralRsModels(readFileSync(files.models, 'utf8')),
    converters,
    modelArchNames,
    llamaArchNames: parseLlamaArchNames(readFileSync(files.archCpp, 'utf8')),
    projectors,
  });
  if (matrix.rows.length === 0) throw new Error('官方清单读出来 0 条架构 ⇒ ⇒ 判不了');
  if (matrix.missingManual.length > 0) throw new Error('人工表漏条 ⇒ ⇒ 判不了：' + matrix.missingManual.join('、'));

  // 矩阵覆盖到的 llama.cpp 架构名（含别名）⇒ ⇒ 判据只管这一圈。
  const covered = new Set(matrix.rows.map((r) => r.llamaCppArch));
  const modelArchUnresolved = [];
  const projectorUnknown = [];
  for (const arch of covered) {
    const rec = converters.get(arch);
    if (!rec) continue;
    if (rec.modelArch && !modelArchNames.has(rec.modelArch)) {
      modelArchUnresolved.push(arch + '⇒' + rec.modelArch);
    }
    for (const p of rec.projectors) {
      if (!projectors.has(p)) projectorUnknown.push(arch + '⇒' + p);
    }
  }
  const aliasUnknown = [];
  for (const alias of Object.keys(LC_ALIAS_BY_ARCH)) {
    const target = LC_ALIAS_BY_ARCH[alias];
    if (!converters.has(target)) aliasUnknown.push(alias + '⇒' + target);
  }
  const surgeryMissing = [];
  for (const arch of Object.keys(LC_SURGERY_BY_ARCH)) {
    for (const f of LC_SURGERY_BY_ARCH[arch]) {
      if (!existsSync(join(loc.llamaCpp, 'tools', 'mtmd', 'legacy-models', f))) surgeryMissing.push(f);
    }
  }
  const rustPath = join(loc.neuronRoot, 'src', 'models', 'supported.rs');
  const supportedRepos = existsSync(rustPath)
    ? parseSupportedSources(readFileSync(rustPath, 'utf8')).repos.map((r) => r.repo)
    : [];
  const probePath = join(repoRoot, 'fixtures', 'model-scope-gguf-availability.json');
  let probeFacts = null;
  if (existsSync(probePath)) {
    try { probeFacts = JSON.parse(readFileSync(probePath, 'utf8')); } catch (e) { probeFacts = null; }
  }
  return {
    supportedRepos,
    probeFacts,
    commits: { mistralRsCommit: upstreamIdentity(loc.mistralDir), llamaCppRsCommit: upstreamIdentity(loc.llamaDir) },
    lockCommits: { mistralRsCommit: loc.mistralCommit, llamaCppRsCommit: loc.llamaCommit },
    summary: matrix.summary,
    sections: MODEL_SECTIONS.slice(),
    archKeys: matrix.rows.map((r) => archKey(r)),
    ggufArchValues: [...ggufTables.archValues],
    modelArchUnresolved,
    aliasUnknown,
    projectorUnknown,
    surgeryMissing,
    repoCatalog: parseRepoCatalog(readFileSync(files.catalog, 'utf8')),
    architectures: matrix.rows,
  };
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) process.exit(selfTest());
  const fixturePath = join(REPO_ROOT, 'fixtures', 'model-engine-matrix.json');
  if (!existsSync(fixturePath)) {
    console.error('⚠ 判不了：读不到 fixtures/model-engine-matrix.json ⇒ ⇒ 没有基线可比 ⇒ ⇒ 这一格**没验成**');
    process.exit(2);
  }
  let fixture;
  try {
    fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
  } catch (e) {
    console.error('⚠ 判不了：fixture 解析不了：' + e.message);
    process.exit(2);
  }
  let live;
  try {
    live = readLive(REPO_ROOT);
  } catch (e) {
    console.error('⚠ 判不了：' + e.message);
    process.exit(2);
  }
  const findings = evaluate({ fixture, live });
  if (findings.length === 0) {
    const s = live.summary;
    console.log('✔ 模型引擎矩阵漂移闸：' + RULE_COUNT + '/' + RULE_COUNT + ' 绿');
    console.log('  · 上游 commit 对得上：mistral.rs ' + live.commits.mistralRsCommit.slice(0, 12) +
      '…／llama-cpp-rs ' + live.commits.llamaCppRsCommit.slice(0, 12) + '…');
    console.log('  · 架构 ' + s.mistralRsTotal + '（文本 ' + s.mistralRsText + ' ＋ 多模态 ' + s.mistralRsMultimodal +
      '）｜官方 GGUF 覆盖 ' + s.mistralRsGgufSupported + '｜llama.cpp 认得 ' + s.llamaCppRecognized);
    console.log('  · 对账：same ' + s.verdictSame + '｜diff ' + s.verdictDiff + '｜ms-only ' + s.verdictMsOnly +
      '｜lc-only ' + s.verdictLcOnly + '｜neither ' + s.verdictNeither + '｜非 GGUF 管线 ' + s.verdictNotGgufPipeline);
    process.exit(0);
  }
  console.error('✘ 模型引擎矩阵漂移闸：' + findings.length + ' 条红');
  for (const f of findings) console.error('  · [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
  process.exit(1);
}

main();
