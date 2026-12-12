#!/usr/bin/env node
/**
 * checkpoint 级 GGUF 可用性探针 —— **ModelScope 面**（这一刀真正的落点）
 * ============================================================================
 *
 * ## 它量的是哪一格
 *
 * 架构级那一格（能不能转／官方收不收）由 `gen-model-engine-matrix.mjs` 答；
 * 而 **「某个具体 checkpoint 有没有现成 GGUF」**这一格，在**这台环境**里该问的
 * 不是 huggingface.co ⇒ ⇒ 而是 **ModelScope** ——
 * ⚠️ **理由是仓内既有事实**，不是我的偏好：`check-neuron-model-download.mjs`
 *   的 N1 明写「国内默认源：ModelScope 排第一（modelscope ＜ hf-mirror ＜
 *   huggingface）⇒ ⇒ 客户端拿 `default_repo` 发起 pull 就落在魔搭上，
 *   **不撞被墙的 hf.co**」⇒ ⇒ ⇒ **拉下来的东西来自 ModelScope**
 *   ⇒ ⇒ 「装不装得上」只取决于 **ModelScope 上那个仓里有没有 `.gguf` 文件**。
 *   ⚠️ 本机实测（2026-12-10）：hf.co / hf-mirror / crates.io **SSL 全断**，
 *   而 `modelscope.cn` **通**（200 ＋ 真 JSON）⇒ ⇒ 这一格只能在这儿问。
 *
 * ## 判据（**不是猜**）
 *
 * 每个源仓逐条问两件事：
 *   ❶ `GET /api/v1/models/{repo}` ⇒ ⇒ 仓在不在、架构是什么、是不是量化版
 *      （`BaseModelRelation == "quantized"` ⇒ ⇒ 官方自己发的转换）
 *   ❷ `GET /api/v1/models/{repo}/repo/files?Revision=master&Root=` ⇒ ⇒
 *      **文件列表** ⇒ ⇒ 里面有没有 `.gguf`（含 `mmproj-*.gguf` 那一对）
 *      ⇒ ⇒ ⇒ 「有没有现成 GGUF」是**文件级事实**，不是推测。
 *
 * ## 清单从哪来
 *
 * `neuron/src/models/supported.rs` —— 每个 checkpoint 的**源仓 id** 就写在那儿
 * （`ModelSource::modelscope(…)` / `ModelSource::huggingface(…)`）
 * ⇒ ⇒ 清单**不另写一份** ⇒ ⇒ 仓改了 ⇒ ⇒ 探针自动跟着改。
 *
 * ## 用法
 *
 *   node scripts/probe-model-scope-gguf-availability.mjs            # 量并落盘
 *   node scripts/probe-model-scope-gguf-availability.mjs --print    # 只打 JSON
 *   node scripts/probe-model-scope-gguf-availability.mjs --check    # **只判不写**：与基线事实表逐条对账
 *   node scripts/probe-model-scope-gguf-availability.mjs --self-test
 *
 * 退出码：**0 绿 / 1 红（有查询失败／基线漂了）/ 2 判不了（网络不通 ⇒ ≠ 没问题）**。
 *
 * ## `--check` 为什么单独一档（**这一格要能被 CI 判**）
 *
 * 落盘那一档是**采集器**（改事实表）⇒ ⇒ 而 CI 要的是**判据**（事实表还准不准）
 * ⇒ ⇒ 于是分成两档：
 *   · 不带参数 ⇒ ⇒ 采集并落盘（**人／主机跑**⇒ ⇒ 事实表的唯一写入口）；
 *   · `--check` ⇒ ⇒ **只读线上、只读基线、只报漂移、绝不写盘**⇒ ⇒ CI 跑它
 *     ⇒ ⇒ 漂了 ⇒ 退出码 1（红）｜ 没漂 ⇒ 0（绿）｜ **网络不通 ⇒ 2（判不了）**
 *     ⇒ ⇒ 「判不了」不许伪装成「没漂」⇒ ⇒ 也不许伪装成「有漂」。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** ModelScope 的 API 根（**单一真源**⇒ ⇒ 别处不许再写一遍）。 */
export const MS_API = 'https://modelscope.cn/api/v1';

/** 源仓 id ⇒ ⇒ 源种类（哪个源优先拉）。 */
export function parseSupportedSources(rust) {
  const text = String(rust);
  // ❶ 常量块：const SRC_X: &[ModelSource] = &[ … ];
  const srcBlocks = new Map();
  const constRe = /const (SRC_[A-Z0-9_]+): &\[ModelSource\] = &\[([\s\S]*?)\];/g;
  let m = constRe.exec(text);
  while (m) {
    const repos = [];
    const callRe = /ModelSource::(modelscope|huggingface)\(\s*"([^"]+)"\s*\)/g;
    let c = callRe.exec(m[2]);
    while (c) { repos.push({ repo: c[2], kind: c[1] }); c = callRe.exec(m[2]); }
    srcBlocks.set(m[1], repos);
    m = constRe.exec(text);
  }
  // ❷ 模型条目：Self::Variant => SupportedModelInfo { id: "…", engine_impl: "…", sources: SRC_X, … }
  const models = [];
  const entryRe = /SupportedModelInfo\s*\{([\s\S]*?)\n\s*\}/g;
  let e = entryRe.exec(text);
  while (e) {
    const body = e[1];
    const idM = /id:\s*"([^"]+)"/.exec(body);
    const implM = /engine_impl:\s*"([^"]+)"/.exec(body);
    const srcM = /sources:\s*(SRC_[A-Z0-9_]+)/.exec(body);
    if (idM && srcM) {
      const repos = srcBlocks.get(srcM[1]) || [];
      models.push({ id: idM[1], engineImpl: implM ? implM[1] : '', sources: repos });
    } else if (idM) {
      // ⚠️ `sources: &[]` ⇒ ⇒ **没有一键拉源** ⇒ ⇒ 而这在仓里是**有意的**
      //   （`unsloth/Qwen3.8-Flash-Next-GGUF` 自带 runtime_only_reason：上游仓里
      //   有多套量化与分片，neuron 不替用户挑）⇒ ⇒ ⇒ 它「拉不到」**不是缺陷**
      //   ⇒ ⇒ 这一档必须单独记，**不许**混进「拉不到」那一档去当红。
      models.push({ id: idM[1], engineImpl: implM ? implM[1] : '', sources: [], runtimeOnly: /runtime_only_reason:\s*Some\(/.test(body) });
    }
    e = entryRe.exec(text);
  }
  // ⚠️ **清单＝所有 `SRC_*` 常量里的源仓**，不只是「被模型条目引用的那些」
  //   ⇒ ⇒ 否则**没被任何条目引用的常量会整块消失**（`unsloth/…-GGUF` 就是这样
  //   漏掉的 ⇒ ⇒ 而它恰恰是**产品真正要拉的那个 GGUF 仓**）⇒ ⇒ ⇒ 自检抓到了这一条。
  const all = new Map();
  for (const repos of srcBlocks.values()) {
    for (const r of repos) {
      if (!all.has(r.repo)) all.set(r.repo, { repo: r.repo, kinds: [] });
      if (all.get(r.repo).kinds.indexOf(r.kind) < 0) all.get(r.repo).kinds.push(r.kind);
    }
  }
  return { models, repos: [...all.values()] };
}
/** GET 一个 JSON（**网络错就抛**⇒ ⇒ 上层据此判「判不了」）。 */
export function httpGetJson(url, timeoutMs) {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = request(url, { method: 'GET', headers: { 'User-Agent': 'shadow-matrix-probe' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        const status = res.statusCode || 0;
        if (status < 200 || status >= 300) { resolvePromise({ status, body }); return; }
        try { resolvePromise({ status, json: JSON.parse(body) }); } catch (e) { resolvePromise({ status, body, parseError: e.message }); }
      });
    });
    req.setTimeout(timeoutMs, () => { req.destroy(new Error('timeout')); });
    req.on('error', (e) => rejectPromise(e));
    req.end();
  });
}

/** 仓元信息（存在？架构？是不是量化版）。 */
export async function probeRepoMeta(repo, timeoutMs) {
  const url = MS_API + '/models/' + repo;
  const res = await httpGetJson(url, timeoutMs);
  if (res.status === 404) return { repo, url, exists: false, status: 404 };
  if (res.status !== 200 || !res.json) {
    return { repo, url, exists: false, status: res.status, error: res.parseError || ('HTTP ' + res.status) };
  }
  const d = (res.json && res.json.Data) || {};
  return {
    repo,
    url,
    exists: true,
    status: res.status,
    architectures: Array.isArray(d.Architectures) ? d.Architectures : [],
    baseModel: Array.isArray(d.BaseModel) ? d.BaseModel : [],
    baseModelRelation: d.BaseModelRelation || '',
  };
}

/** 仓的文件列表（**「有没有 .gguf」是文件级事实**）。 */
export async function probeRepoFiles(repo, timeoutMs) {
  const url = MS_API + '/models/' + repo + '/repo/files?Revision=master&Root=';
  const res = await httpGetJson(url, timeoutMs);
  if (res.status !== 200 || !res.json) {
    return { filesUrl: url, status: res.status, error: res.parseError || ('HTTP ' + res.status), ggufFiles: [], totalGgufBytes: 0 };
  }
  const files = ((res.json && res.json.Data && res.json.Data.Files) || []);
  const ggufFiles = [];
  let totalGgufBytes = 0;
  for (const f of files) {
    const p = String(f.Path || f.Name || '');
    if (p.toLowerCase().indexOf('.gguf') < 0) continue;
    const size = Number(f.Size || 0);
    ggufFiles.push({ path: p, size, sha256: f.Sha256 || '' });
    totalGgufBytes += size;
  }
  ggufFiles.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { filesUrl: url, status: res.status, fileCount: files.length, ggufFiles, totalGgufBytes };
}

/** 逐条探一个源仓（元信息 ＋ 文件列表）。 */
export async function probeOne(repo, timeoutMs) {
  const meta = await probeRepoMeta(repo, timeoutMs);
  if (!meta.exists) return { ...meta, ggufFiles: [], totalGgufBytes: 0, fileCount: 0 };
  const files = await probeRepoFiles(repo, timeoutMs);
  return { ...meta, ...files };
}
/**
 * 逐 checkpoint 的**一键拉可行性**结论（**唯一出处**⇒ ⇒ 别处不许再判一遍）。
 * ⚠️ 口径＝**仓里登记的源**在**默认源（ModelScope）上在不在** ⇒ ⇒ 因为 N1
 *   明写 ModelScope 排第一、不撞被墙的 hf.co ⇒ ⇒ ⇒ 「默认源上没有」＝
 *   「**这台环境**一键拉不到」⇒ ⇒ 而**不是**「上游没有这个仓」。
 */
export function conclude(parsed, probes) {
  const byRepo = new Map(probes.map((p) => [p.repo, p]));
  const out = [];
  for (const m of parsed.models) {
    const base = { id: m.id, engineImpl: m.engineImpl, sources: m.sources.map((s) => s.repo) };
    if (m.runtimeOnly) {
      out.push({ ...base, verdict: 'runtime-only', detail: '仓里有意不走一键拉 ⇒ ⇒ 「拉不到」不是缺陷' });
      continue;
    }
    if (m.sources.length === 0) {
      out.push({ ...base, verdict: 'no-source', detail: '没有登记任何拉取源 ⇒ ⇒ 要用户自己把盘摆好' });
      continue;
    }
    const hits = m.sources.filter((s) => { const p = byRepo.get(s.repo); return p && p.exists; });
    const ggufHits = hits.filter((s) => { const p = byRepo.get(s.repo); return p.ggufFiles && p.ggufFiles.length > 0; });
    out.push({
      ...base,
      verdict: hits.length === 0 ? 'not-on-default-source' : (ggufHits.length ? 'pullable-with-gguf' : 'pullable'),
      ggufRepos: ggufHits.map((s) => s.repo),
      detail: hits.length === 0
        ? '默认源（ModelScope）上没有这个仓 ⇒ ⇒ 这台环境一键拉不到（hf.co 被墙）'
        : ('默认源命中 ' + hits.map((s) => s.repo).join('、') + (ggufHits.length ? '（含 .gguf）' : '')),
    });
  }
  return out;
}
/** 事实 fixture（**机器可读**⇒ ⇒ 闸比它；**生成物**⇒ ⇒ 别手改）。 */
export function renderFixture(parsed, probes, fetchedAt) {
  return JSON.stringify({
    generatedBy: 'scripts/probe-model-scope-gguf-availability.mjs',
    source: 'ModelScope API（' + MS_API + '）',
    fetchedAt,
    note: '「有没有现成 GGUF」＝**文件级事实**（仓的文件列表里有没有 .gguf）；查不到 ≠ 不存在 ⇒ ⇒ 覆盖面以本表为准',
    models: parsed.models.map((m) => ({ id: m.id, engineImpl: m.engineImpl, runtimeOnly: Boolean(m.runtimeOnly), sources: m.sources.map((s) => s.repo) })),
    conclusions: conclude(parsed, probes),
    repos: probes,
  }, null, 2) + NL;
}
/**
 * 比较面＝**事实表声称的那一面**（矩阵文档引用到的字段）⇒ ⇒ 别的字段不比
 * （`architectures`／`baseModel` 那些**没人声称**⇒ ⇒ 变了不该红）。
 */
export function claimProjection(facts) {
  const f = facts || {};
  return {
    repos: (f.repos || []).map((r) => ({
      repo: r.repo,
      exists: Boolean(r.exists),
      ggufFiles: (r.ggufFiles || []).map((g) => ({ path: g.path, size: Number(g.size || 0), sha256: g.sha256 || '' })),
    })),
    conclusions: (f.conclusions || []).map((c) => ({
      id: c.id,
      engineImpl: c.engineImpl || '',
      sources: (c.sources || []).slice(),
      verdict: c.verdict,
      ggufRepos: (c.ggufRepos || []).slice(),
      detail: c.detail || '',
    })),
  };
}

/**
 * 两份事实的**漂移清单**（空数组＝逐条一致）⇒ ⇒ **纯函数**⇒ ⇒ 自检能喂。
 */
export function diffClaims(oldFacts, newFacts) {
  const a = claimProjection(oldFacts);
  const b = claimProjection(newFacts);
  const out = [];
  const aRepos = new Map(a.repos.map((r) => [r.repo, r]));
  const bRepos = new Map(b.repos.map((r) => [r.repo, r]));
  for (const [repo, br] of bRepos) {
    const ar = aRepos.get(repo);
    if (!ar) { out.push('源仓 ' + repo + '：基线里没有这一条（⇒ 新增）'); continue; }
    if (ar.exists !== br.exists) {
      out.push('源仓 ' + repo + '：在不在变了（基线 ' + ar.exists + ' ⇒ 线上 ' + br.exists + '）');
    }
    const ap = ar.ggufFiles.map((f) => f.path + '@' + f.size + '#' + f.sha256).join('；');
    const bp = br.ggufFiles.map((f) => f.path + '@' + f.size + '#' + f.sha256).join('；');
    if (ap !== bp) {
      out.push('源仓 ' + repo + '：.gguf 文件清单变了（基线「' + (ap || '无') + '」⇒ 线上「' + (bp || '无') + '」）');
    }
  }
  for (const repo of aRepos.keys()) {
    if (!bRepos.has(repo)) out.push('源仓 ' + repo + '：基线里有、线上这一条不见了');
  }
  const aC = new Map(a.conclusions.map((c) => [c.id, c]));
  const bC = new Map(b.conclusions.map((c) => [c.id, c]));
  for (const [id, bc] of bC) {
    const ac = aC.get(id);
    if (!ac) { out.push('checkpoint ' + id + '：基线里没有这条结论'); continue; }
    if (ac.verdict !== bc.verdict) {
      out.push('checkpoint ' + id + '：结论变了（基线 ' + ac.verdict + ' ⇒ 线上 ' + bc.verdict + '）');
    }
    if (ac.detail !== bc.detail) {
      out.push('checkpoint ' + id + '：说明变了（基线「' + ac.detail + '」⇒ 线上「' + bc.detail + '」）');
    }
  }
  for (const id of aC.keys()) {
    if (!bC.has(id)) out.push('checkpoint ' + id + '：基线里有、线上没有这条结论');
  }
  return out;
}

/** 判据自检（**纯函数**⇒ ⇒ 零 I/O⇒ ⇒ 自检不会恒绿）。 */
function selfTest() {
  const rust = [
    'const SRC_A: &[ModelSource] = &[',
    '    ModelSource::modelscope("Qwen/Qwen3-0.6B"),',
    '    ModelSource::huggingface("Qwen/Qwen3-0.6B"),',
    '];',
    'const SRC_B: &[ModelSource] = &[',
    '    ModelSource::huggingface("unsloth/X-GGUF"),',
    '];',
    'fn info() -> SupportedModelInfo {',
    '    SupportedModelInfo {',
    '        id: "Qwen/Qwen3-0.6B",',
    '        engine: EngineType::Llm,',
    '        engine_impl: "mistralrs",',
    '        sources: SRC_A,',
    '        families: &["qwen3"],',
    '        runtime_only_reason: None,',
    '    }',
    '}',
  ].join(NL);
  const parsed = parseSupportedSources(rust);
  // ⚠️ 这条夹具**必须是多行、且写全 `SupportedModelInfo`** ⇒ ⇒ 否则解析器（它认的是
  //   `SupportedModelInfo {` 到 `\n}` 那一段）会**一条都解析不出来**⇒ ⇒ 用例就会
  //   在「取 models[0]」那一行**崩掉**（崩 ≠ 红：崩掉的自检等于没有自检）。
  const RUNTIME_ONLY_RUST = [
    'fn info() -> SupportedModelInfo {',
    '    SupportedModelInfo {',
    '        id: "a",',
    '        engine: EngineType::Llm,',
    '        engine_impl: "llamacpp",',
    '        sources: &[],',
    '        families: &[],',
    '        runtime_only_reason: Some(WHY),',
    '    }',
    '}',
  ].join(NL);
  const cases = [
    { name: '模型条目解析出 id／引擎／源仓', ok: parsed.models.length === 1 && parsed.models[0].id === 'Qwen/Qwen3-0.6B' && parsed.models[0].engineImpl === 'mistralrs' },
    { name: '**没被任何条目引用的常量也进清单**（上一版漏掉 ⇒ ⇒ 整整一块源仓消失）', ok: parsed.repos.length === 2 && parsed.repos.some((r) => r.repo === 'unsloth/X-GGUF') },
    { name: '源种类被记下来（同仓两个源都记）', ok: parsed.repos.some((r) => r.repo === 'Qwen/Qwen3-0.6B' && r.kinds.indexOf('modelscope') >= 0 && r.kinds.indexOf('huggingface') >= 0) },
    { name: '空源码 ⇒ 解析出 0 条（不是恒非空）', ok: parseSupportedSources('').models.length === 0 },
    { name: '`sources: &[]` ⇒ ⇒ 记成 runtime-only（不走一键拉，不是缺陷）', ok: parseSupportedSources(RUNTIME_ONLY_RUST).models.length === 1 && parseSupportedSources(RUNTIME_ONLY_RUST).models[0].runtimeOnly === true },
  ];
  // ⚠️ `--check` 的判据自检（**尺子有牙**）：一致 ⇒ 零漂移；多一个 .gguf ⇒ ⇒ 得报出来。
  const FACTS_A = {
    repos: [{ repo: 'x/y-GGUF', exists: true, ggufFiles: [{ path: 'a.gguf', size: 1, sha256: 'aa' }] }],
    conclusions: [{ id: 'x/y', engineImpl: 'llamacpp', sources: ['x/y-GGUF'], verdict: 'pullable-with-gguf', ggufRepos: ['x/y-GGUF'], detail: 'd' }],
  };
  const FACTS_B = JSON.parse(JSON.stringify(FACTS_A));
  FACTS_B.repos[0].ggufFiles.push({ path: 'b.gguf', size: 2, sha256: 'bb' });
  cases.push({ name: '基线与线上逐条一致 ⇒ ⇒ 零漂移', ok: diffClaims(FACTS_A, FACTS_A).length === 0 });
  cases.push({ name: '线上多了一个 .gguf ⇒ ⇒ 漂移清单里报得出来（**尺子有牙**）', ok: diffClaims(FACTS_A, FACTS_B).some((d) => d.indexOf('.gguf') >= 0) });
  cases.push({ name: '结论档位变了 ⇒ ⇒ 报得出来（不许只改说明就放过）', ok: diffClaims(FACTS_A, { repos: FACTS_A.repos, conclusions: [Object.assign({}, FACTS_A.conclusions[0], { verdict: 'pullable' })] }).some((d) => d.indexOf('结论变了') >= 0) });
  let failed = 0;
  for (const c of cases) { if (!c.ok) failed += 1; console.log((c.ok ? '✔' : '✘') + ' ' + c.name); }
  console.log('自检 ' + (cases.length - failed) + '/' + cases.length + ' 绿');
  return failed === 0 ? 0 : 1;
}
async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) { process.exit(selfTest()); }
  const timeoutMs = Number(process.env.PROBE_TIMEOUT_MS || 20000);
  const neuronRoot = sibling(REPO_ROOT, 'neuron');
  const rustPath = join(neuronRoot, 'src', 'models', 'supported.rs');
  if (!existsSync(rustPath)) {
    console.error('⚠ 判不了：读不到 ' + rustPath + ' ⇒ ⇒ 清单从哪来都不知道 ⇒ ⇒ 这一格**没验成**');
    process.exit(2);
  }
  const parsed = parseSupportedSources(readFileSync(rustPath, 'utf8'));
  if (parsed.repos.length === 0) {
    console.error('⚠ 判不了：supported.rs 里没解析出源仓 ⇒ ⇒ 清单是空的 ⇒ ⇒ 这一格**没验成**');
    process.exit(2);
  }
  console.log('· 源仓 ' + parsed.repos.length + ' 个（清单来自 neuron/src/models/supported.rs）');
  console.log('· 端点   ' + MS_API);
  const probes = [];
  let failed = 0;
  for (const r of parsed.repos) {
    let out;
    try {
      out = await probeOne(r.repo, timeoutMs);
    } catch (e) {
      console.error('⚠ 判不了：连不上 modelscope.cn（' + r.repo + '）⇒ ⇒ ' + (e && e.message));
      console.error('  ⇒ ⇒ 这一格**没验成**（网络不通 ≠ 没有 GGUF）');
      process.exit(2);
    }
    if (out.error) failed += 1;
    probes.push({ ...out, kinds: r.kinds });
    console.log('  ' + r.repo
      + ' ⇒ ' + (out.exists ? '在' : '**不在**（HTTP ' + out.status + '）')
      + '｜GGUF 文件 ' + (out.ggufFiles ? out.ggufFiles.length : 0)
      + '｜' + (out.totalGgufBytes ? (out.totalGgufBytes / 1073741824).toFixed(2) + ' GiB' : '—')
      + (out.baseModelRelation ? '｜' + out.baseModelRelation : ''));
  }
  const conclusions = conclude(parsed, probes);
  const byVerdict = {};
  for (const c of conclusions) byVerdict[c.verdict] = (byVerdict[c.verdict] || 0) + 1;
  console.log('· 一键拉可行性（默认源＝ModelScope）：');
  for (const c of conclusions) {
    if (c.verdict === 'pullable-with-gguf' || c.verdict === 'pullable') continue;
    console.log('  · ' + c.id + ' ⇒ ' + c.verdict + ' ⇒ ' + c.detail);
  }
  console.log('  计数：' + Object.keys(byVerdict).map((k) => k + ' ' + byVerdict[k]).join('｜'));
  // ⚠️ `--check` 那一档：**只判不写** ⇒ ⇒ CI 跑它不会改工作树。
  if (argv.includes('--check')) {
    const basePath = join(REPO_ROOT, 'fixtures', 'model-scope-gguf-availability.json');
    if (!existsSync(basePath)) {
      console.error('⚠ 判不了：没有基线事实表（' + basePath + '）⇒ ⇒ 没有可比的东西');
      process.exit(2);
    }
    if (failed > 0) {
      console.error('⚠ 判不了：有 ' + failed + ' 个源仓没查成 ⇒ ⇒ 这一面**没验成**（查不到 ≠ 不存在）');
      process.exit(2);
    }
    let base = null;
    try {
      base = JSON.parse(readFileSync(basePath, 'utf8'));
    } catch (err) {
      console.error('⚠ 判不了：基线事实表读不出来（' + (err && err.message) + '）');
      process.exit(2);
    }
    const drift = diffClaims(base, { repos: probes, conclusions });
    if (drift.length === 0) {
      console.log('✔ 事实表与线上逐条一致（源仓 ' + probes.length + '｜结论 ' + conclusions.length + '）⇒ ⇒ 基线还是准的');
      process.exit(0);
    }
    console.error('✘ 事实表与线上有 ' + drift.length + ' 处漂移 ⇒ ⇒ 该重跑探针（不带 --check）并重出矩阵');
    for (const d of drift.slice(0, 40)) console.error('  · ' + d);
    if (drift.length > 40) console.error('  · …（其余 ' + (drift.length - 40) + ' 处略）');
    process.exit(1);
  }
  const fetchedAt = new Date().toISOString().slice(0, 10);
  const json = renderFixture(parsed, probes, fetchedAt);
  if (argv.includes('--print')) { process.stdout.write(json); process.exit(failed > 0 ? 1 : 0); }
  const outPath = join(REPO_ROOT, 'fixtures', 'model-scope-gguf-availability.json');
  mkdirSync(join(REPO_ROOT, 'fixtures'), { recursive: true });
  writeFileSync(outPath, json, 'utf8');
  const withGguf = probes.filter((p) => p.ggufFiles && p.ggufFiles.length > 0);
  console.log('· 落盘   ' + outPath);
  console.log('· 读数   源仓 ' + probes.length + '｜在 ' + probes.filter((p) => p.exists).length
    + '｜带 .gguf 的 ' + withGguf.length + '｜查询失败 ' + failed);
  process.exit(failed > 0 ? 1 : 0);
}

/** 只有**直接被当脚本跑**时才 main ⇒ ⇒ 闸可以 import 本模块拿解析器（单一真源）。 */
const invokedDirectly = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((e) => {
    console.error('⚠ 判不了：' + (e && e.message));
    process.exit(2);
  });
}
