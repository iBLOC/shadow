#!/usr/bin/env node
/**
 * **「记忆／向量检索真跑」第二层那道闸** —— 把 2026-12-22 真机实测读到的
 * 「模型名没递进 ⇒ ⇒ 回落 hash-bag」这一族**逐条钉死**。
 *
 * ## 它守的是什么（真机实测的因果链，不是猜的）
 *
 * 装位件实跑读数：写记忆 200 但 embedding: null｜检索 200 但 source 全是
 * Keyword｜应用日志 404 ModelNotRegistered: text-embedding-3-small。
 *
 * 逐条定位到的断点（每一条都有读数）：
 *
 *   | 判据 | 抓什么 | 真机证据 |
 *   |---|---|---|
 *   | R1 | 海马体不许把「模型名那一格」**擦成空**（缺席 ≠ 变更） | 手递 model:null 之后 34 ms 的一次调用就带着兜底名 404 |
 *   | R2 | 没被告知用哪枚模型时，**不许拿兜底名去问上游** | 上游对兜底名必然 404 ⇒ ⇒ 404 之后回落 hash-bag |
 *   | R3 | 桌面端模型那一格必须**粘**（这轮查不到就沿用上一枚） | 擦掉之后桌面端因为「没变」而**再也不递** ⇒ ⇒ 永远烂在兜底名里 |
 *   | R4 | 检索面必须**报全部命中通道**（向量通道的贡献可见） | 同时被关键词与向量找到的记忆永远报 Keyword |
 *   | R5 | 桌面端这条链的记忆库必须**写时就带向量** | 热层开着 ⇒ ⇒ 写回包 embedding:null ＋ 刚写的记忆语义搜不到 |
 *   | R6 | 冷分支写入必须**先问 provider**（问不到才兜底） | 兜底向量与真向量混在一个索引里 ⇒ ⇒ 真向量永远匹配不上 |
 *
 * ## 退出码
 *
 * · 0 = 全绿；· 1 = 有红；· 2 = 判不了（仓读不出来 ⇒ ⇒ **不是**「通过」）。
 *
 * ## 用法
 *
 *   node scripts/check-embedding-model-handover.mjs
 *   node scripts/check-embedding-model-handover.mjs --self-test
 *   node scripts/check-embedding-model-handover.mjs --before   # 对着改前的仓读数
 *   node scripts/check-embedding-model-handover.mjs --root <dir>
 */

import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..');

/** 家族根 —— 兄弟仓的父目录（本地全家族检出 ＋ CI 上两仓并排）。 */
function findFamilyRoot(start) {
  let up = resolve(start, '..');
  let fallback = null;
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(up, 'hippocampus'))) {
      // ⚠️ **家族根的形状是「shadow 与 hippocampus 并排」**（CI 上也是这个形状）
      // ⇒ ⇒ 只看见 hippocampus 那一格**不算** ⇒ ⇒ 隔离工作树目录里就摆着
      // ⇒ ⇒ 一堆同名仓 ⇒ ⇒ 停在那里 ⇒ ⇒ 读到的全是工作树（改前读数会失真）。
      if (existsSync(join(up, 'shadow'))) return up;
      if (!fallback) fallback = up;
    }
    const parent = resolve(up, '..');
    if (parent === up) break;
    up = parent;
  }
  return fallback;
}

/** 兄弟仓的候选（主检出优先 ⇒ ⇒ 再退到隔离工作树）。 */
function candidatesFor(repo, root) {
  const out = [];
  const push = (p) => {
    if (existsSync(p) && !out.includes(p)) out.push(p);
  };
  // ⚠️ 闸自己就在 shadow 仓里 ⇒ ⇒ shadow 那一面**先读自己这一棵树**
  // （否则改前的那个工作树会被当成「真相源」）。
  if (repo === 'shadow') push(REPO_ROOT);
  push(join(root, repo));
  const bases = [
    join(root, repo, '.worktrees'),
    join(root, '.worktrees'),
    join(root, 'shadow', '.worktrees'),
    root,
  ];
  for (const base of bases) {
    if (!existsSync(base)) continue;
    for (const e of readdirSync(base, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      if (e.name === repo || e.name.startsWith(repo + '-')) push(join(base, e.name));
    }
  }
  return out;
}

/** 这一份是不是隔离工作树。
 *
 * ⚠️ **用字符串包含，不切分路径**（2026-12-22 当场逮到）：切分用的正则里那
 * 一个反斜杠在传输中掉了一截 ⇒ ⇒ 「工作树」认不出来 ⇒ ⇒ **改前读数读到了
 * 工作树**（改前红只红了一半）⇒ ⇒ 判据读的不是它以为读的那一份。
 */
function isWorktreePath(dir) {
  return String(dir).includes('.worktrees');
}

/** **剥掉注释** —— 判据只认**代码**，不许被注释里的字样带偏。
 *
 * ⚠️ 这一格是 2026-12-22 自检当场逮到的：判据原文里写着「不许再拿兜底名去
 * 问上游」，而**代码里那行注释**恰好写着旧写法 ⇒ ⇒ 判据被自己的注释带偏。
 */
function stripComments(src) {
  if (src === null || src === undefined) return null;
  const withoutBlocks = src.replace(/\/\*[\s\S]*?\*\//g, '');
  return withoutBlocks
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
}

/** 找到**含那几句话**的那一份（主检出优先 ⇒ ⇒ 没合线时退到工作树）。 */
function findSource(repo, file, needles, root) {
  const dirs = candidatesFor(repo, root);
  if (!dirs.length) return { repo, file, src: null, path: null, dir: null, missing: needles, judged: false };
  const hits = [];
  for (const dir of dirs) {
    const path = join(dir, file);
    const src = existsSync(path) ? readFileSync(path, 'utf8') : null;
    const missing = src === null ? needles : needles.filter((n) => !src.includes(n));
    hits.push({
      repo,
      file,
      src,
      code: stripComments(src),
      path,
      dir,
      missing,
      isMain: !isWorktreePath(dir) && dir !== REPO_ROOT,
    });
  }
  const withAll = hits.find((h) => h.missing.length === 0);
  if (withAll) return withAll;
  const main = hits.find((h) => h.isMain);
  return main || hits[0];
}

/** 这一族要读的那几份源（**判据的真相源面**）。 */
const FILES = [
  { key: 'hippo-handler', repo: 'hippocampus', file: 'hippocampus-server/src/handlers_embedding.rs', needles: ['set_embedding_model(Some('] },
  { key: 'hippo-client', repo: 'hippocampus', file: 'hippocampus-core/src/embedding/client.rs', needles: ['hash_bag_embedding(t, self.dimension)'] },
  { key: 'hippo-types', repo: 'hippocampus', file: 'hippocampus-core/src/types.rs', needles: ['pub sources: Vec<RetrievalSource>'] },
  { key: 'hippo-engine', repo: 'hippocampus', file: 'hippocampus-core/src/hybrid_rag/engine.rs', needles: ['Vec<(RetrievalSource, f32)>'] },
  { key: 'hippo-storage', repo: 'hippocampus', file: 'hippocampus-storage/src/lance/storage.rs', needles: ['current_embedder'] },
  { key: 'desktop-endpoint', repo: 'shadow', file: 'shadow-desktop/src-tauri/src/embedding_endpoint.rs', needles: ['last_model'] },
  { key: 'desktop-main', repo: 'shadow', file: 'shadow-desktop/src-tauri/src/main.rs', needles: ['HIPPOCAMPUS_HOT_ENABLED'] },
];

/** **直接读一面临时树**（变异用 / 改前用）—— 不许再回落到工作树。
 *
 * ⚠️ 2026-12-22 自检当场逮到的第二处：`collectSources` 会优先读**闸自己
 * 那一棵树** ⇒ ⇒ 变异落在临时树上却读不到 ⇒ ⇒ 变异判据形同虚设。
 */
function collectFromTree(tree) {
  const out = {};
  for (const f of FILES) {
    const path = join(tree, f.repo, f.file);
    const src = existsSync(path) ? readFileSync(path, 'utf8') : null;
    out[f.key] = {
      repo: f.repo,
      file: f.file,
      src,
      code: stripComments(src),
      path,
      dir: tree,
      missing: [],
      judged: true,
    };
  }
  return out;
}

function collectSources(root) {
  const out = {};
  for (const f of FILES) {
    out[f.key] = findSource(f.repo, f.file, f.needles, root);
  }
  return out;
}

const ok = (detail) => ({ verdict: 'pass', detail });
const bad = (detail) => ({ verdict: 'fail', detail });
const skip = (detail) => ({ verdict: 'skip', detail });

const criteria = [
  {
    id: 'R1',
    title: '海马体：「用哪枚向量模型」那一格不许被「缺席」擦成空',
    check: (s) => {
      const h = s['hippo-handler'];
      if (!h || h.code === null) return skip('海马体那个 handler 读不出来');
      if (h.code.includes('set_embedding_model(req.model.clone())')) {
        return bad('handler 把载荷里的模型名原样写进去 ⇒ ⇒ model:null 会把那一格擦成空');
      }
      if (h.code.includes('set_embedding_model(None)')) {
        return bad('handler 会把那一格写成空 ⇒ ⇒ 兜底名 ⇒ ⇒ 上游 404 ⇒ ⇒ 回落 hash-bag');
      }
      if (!h.code.includes('set_embedding_model(Some(')) {
        return bad('handler 没有「带了就写」的那一种写法 ⇒ ⇒ 缺席与变更仍然分不开');
      }
      return ok('缺席 ≠ 变更：没带模型名就不动那一格');
    },
  },
  {
    id: 'R2',
    title: '海马体：没有被告知用哪一枚模型时，不许拿兜底名去问上游',
    check: (s) => {
      const c = s['hippo-client'];
      if (!c || c.code === null) return skip('海马体那个 embedding client 读不出来');
      if (c.code.includes('embeddings(texts)')) {
        return bad('client 还在拿 provider 的兜底名去问上游 ⇒ ⇒ 必然 404 ⇒ ⇒ 回落 hash-bag');
      }
      if (!c.code.includes('hash_bag_embedding(t, self.dimension)')) {
        return bad('client 没有本地兜底空间那一格 ⇒ ⇒ 「没有被告知」变成了「拿兜底名问上游」');
      }
      return ok('没有被告知 ⇒ ⇒ 走本地兜底空间（两侧同款 ⇒ ⇒ 索引不混空间）');
    },
  },
  {
    id: 'R3',
    title: '桌面端：模型那一格必须「粘」（这轮查不到就沿用上一枚）',
    check: (s) => {
      const d = s['desktop-endpoint'];
      if (!d || d.code === null) return skip('桌面端那个递交面读不出来');
      if (!d.code.includes('fn last_model')) {
        return bad('桌面端没有「沿用上一枚」那一格 ⇒ ⇒ 一次查不到就把模型擦成空');
      }
      if (!d.code.includes('None => self.last_model()')) {
        return bad('桌面端没有把「这轮没查到」接到沿用值上 ⇒ ⇒ 擦掉之后再也补不回来');
      }
      if (d.code.includes('let model = self.current_embedding_model(client, &base).await;')) {
        return bad('桌面端还是直接拿这一轮查到的值（查不到就是空）⇒ ⇒ 擦掉那一格');
      }
      return ok('模型那一格是粘的：查不到就沿用，绝不递空');
    },
  },
  {
    id: 'R4',
    title: '检索面：必须报全部命中通道（向量通道的贡献可见）',
    check: (s) => {
      const t = s['hippo-types'];
      const e = s['hippo-engine'];
      if (!t || t.code === null) return skip('海马体那个结果类型读不出来');
      if (!e || e.code === null) return skip('海马体那个检索引擎读不出来');
      if (!t.code.includes('pub sources: Vec<RetrievalSource>')) {
        return bad('SearchResult 没有「所有命中通道」那一格 ⇒ ⇒ 向量通道的贡献看不见');
      }
      if (!e.code.includes('Vec<(RetrievalSource, f32)>')) {
        return bad('检索引擎没有记「每一格对这条命中的贡献」⇒ ⇒ 报不出主导的那一格');
      }
      if (e.code.includes('sources.first().copied()')) {
        return bad('检索引擎还在只报第一个命中的那一格 ⇒ ⇒ 同时被关键词与向量找到的记忆永远报 Keyword');
      }
      return ok('报主导的那一格 ＋ 报全部（向量通道在工作这件事看得见了）');
    },
  },
  {
    id: 'R5',
    title: '桌面端这条链：记忆库必须写时就带向量',
    check: (s) => {
      const m = s['desktop-main'];
      if (!m || m.code === null) return skip('桌面端那个入口读不出来');
      if (!m.code.includes('HIPPOCAMPUS_HOT_ENABLED')) {
        return bad('桌面端没有指记忆库这一格 ⇒ ⇒ 热层默认开着 ⇒ ⇒ 写回包 embedding:null');
      }
      if (!m.code.includes('point_the_hippocampus_at_write_time_vectors')) {
        return bad('桌面端没有把「写时就带向量」那一格接上');
      }
      const callAt = m.code.indexOf('point_the_hippocampus_at_write_time_vectors();');
      const bootAt = m.code.indexOf('shadow_desktop_lib::run()');
      if (callAt < 0 || bootAt < 0 || callAt > bootAt) {
        return bad('那一格指晚了（大脑起来之后才指）⇒ ⇒ 热层已经建好了');
      }
      return ok('桌面端这条链写时就带向量（刚写进去的记忆语义可搜）');
    },
  },
  {
    id: 'R6',
    title: '存储：冷分支写入必须先问 provider（问不到才兜底）',
    check: (s) => {
      const st = s['hippo-storage'];
      if (!st || st.code === null) return skip('海马体那个存储面读不出来');
      if (!st.code.includes('current_embedder')) {
        return bad('存储不取在位的那枚 embedder ⇒ ⇒ provider 明明在也直接写兜底向量');
      }
      if (!st.code.includes('embed_query(&memory.content)')) {
        return bad('存储写入前不问 provider ⇒ ⇒ 写入侧与查询侧不是同一把尺子');
      }
      return ok('写入侧与查询侧同一把尺子（索引里不会混进别的空间）');
    },
  },
];

function runAll(sources) {
  return criteria.map((c) => {
    const r = c.check(sources);
    return { id: c.id, title: c.title, verdict: r.verdict, detail: r.detail };
  });
}

function report(results) {
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  for (const r of results) {
    if (r.verdict === 'pass') {
      pass += 1;
      console.log('PASS ' + r.id + '  ' + r.title + '  —— ' + r.detail);
    } else if (r.verdict === 'fail') {
      fail += 1;
      console.error('FAIL ' + r.id + '  ' + r.title + '  —— ' + r.detail);
    } else {
      skipped += 1;
      console.log('SKIP ' + r.id + '  ' + r.title + '  —— ' + r.detail);
    }
  }
  console.log('EMBEDDING_MODEL_HANDOVER 过 ' + pass + ' ／ 红 ' + fail + '（判不了 ' + skipped + '）');
  return { pass, fail, skipped };
}

/** 把收集到的源摊成一面临时家族树（给变异用）。 */
function buildTempTree(sources) {
  const tree = mkdtempSync(join(tmpdir(), 'emb-handover-gate-'));
  for (const f of FILES) {
    const s = sources[f.key];
    if (!s || s.src === null || !s.path) continue;
    const dst = join(tree, f.repo, f.file);
    mkdirSync(dirname(dst), { recursive: true });
    writeFileSync(dst, s.src);
  }
  return tree;
}

/** **改前红** —— 把主检出（改前那一面）摊成一面树再判一次。 */
function buildBeforeTree(root) {
  const tree = mkdtempSync(join(tmpdir(), 'emb-handover-gate-before-'));
  for (const f of FILES) {
    const dirs = candidatesFor(f.repo, root);
    const dir = dirs.find((d) => !isWorktreePath(d) && d !== REPO_ROOT);
    if (!dir) {
      console.log('SKIP-FILE ' + f.repo + '/' + f.file + ' —— 主检出没有这一份（判不了）');
      continue;
    }
    const src = join(dir, f.file);
    if (!existsSync(src)) continue;
    const dst = join(tree, f.repo, f.file);
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(src, dst);
  }
  return tree;
}

function mutate(tree, rel, fn) {
  const path = join(tree, rel);
  if (!existsSync(path)) return false;
  writeFileSync(path, fn(readFileSync(path, 'utf8')));
  return true;
}

function selfTest(root) {
  const sources = collectSources(root);
  let total = 0;
  let failed = 0;
  const check = (name, good) => {
    total += 1;
    if (good) {
      console.log('PASS ' + name);
    } else {
      failed += 1;
      console.error('FAIL ' + name);
    }
  };
  const base = runAll(sources);
  check('基准（无变异）零红', base.filter((r) => r.verdict === 'fail').length === 0);

  const mutations = [
    {
      id: 'R1',
      name: '「模型名那一格被缺席擦掉」⇒ ⇒ R1 红',
      apply: (tree) =>
        mutate(tree, 'hippocampus/hippocampus-server/src/handlers_embedding.rs', (src) =>
          src.replace('set_embedding_model(Some(model.to_string()))', 'set_embedding_model(req.model.clone())')
        ),
    },
    {
      id: 'R2',
      name: '「拿兜底名去问上游」⇒ ⇒ R2 红',
      apply: (tree) =>
        mutate(tree, 'hippocampus/hippocampus-core/src/embedding/client.rs', (src) =>
          src.replace(
            'crate::embedding::hash_bag_embedding(t, self.dimension)',
            'self.provider.embeddings(texts).await.unwrap()'
          )
        ),
    },
    {
      id: 'R3',
      name: '「模型那一格不粘（查不到就递空）」⇒ ⇒ R3 红',
      apply: (tree) =>
        mutate(tree, 'shadow/shadow-desktop/src-tauri/src/embedding_endpoint.rs', (src) =>
          src.replace('None => self.last_model(),', 'None => None,')
        ),
    },
    {
      id: 'R4',
      name: '「检索面只报第一个命中的那一格」⇒ ⇒ R4 红',
      apply: (tree) =>
        mutate(tree, 'hippocampus/hippocampus-core/src/hybrid_rag/engine.rs', (src) =>
          src.split('Vec<(RetrievalSource, f32)>').join('Vec<RetrievalSource>')
        ),
    },
    {
      id: 'R5',
      name: '「桌面端不指记忆库那一格（热层默认开着）」⇒ ⇒ R5 红',
      apply: (tree) =>
        mutate(tree, 'shadow/shadow-desktop/src-tauri/src/main.rs', (src) =>
          src.split('HIPPOCAMPUS_HOT_ENABLED').join('HIPPOCAMPUS_HOT_DISABLED')
        ),
    },
    {
      id: 'R6',
      name: '「冷分支写入不先问 provider」⇒ ⇒ R6 红',
      apply: (tree) =>
        mutate(tree, 'hippocampus/hippocampus-storage/src/lance/storage.rs', (src) =>
          src.split('current_embedder').join('no_embedder_at_all')
        ),
    },
  ];

  for (const m of mutations) {
    const tree = buildTempTree(sources);
    m.apply(tree);
    const mutated = collectFromTree(tree);
    const results = runAll(mutated);
    const target = results.find((r) => r.id === m.id);
    check(m.name, !!target && target.verdict === 'fail');
    rmSync(tree, { recursive: true, force: true });
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('自检通过');
}

const argv = process.argv.slice(2);
const rootArg = argv.indexOf('--root');
const root = rootArg >= 0 && argv[rootArg + 1] ? resolve(argv[rootArg + 1]) : findFamilyRoot(REPO_ROOT);

if (argv.includes('--self-test')) {
  selfTest(root);
  process.exit(0);
}

let sources;
if (argv.includes('--before')) {
  const tree = buildBeforeTree(root);
  sources = collectFromTree(tree);
  console.log('（改前读数 —— 家族根 ' + root + ' 的主检出那一面）');
} else {
  sources = collectSources(root);
}

const results = runAll(sources);
const summary = report(results);
if (summary.fail > 0) process.exit(1);
if (summary.skipped > 0) process.exit(2);
process.exit(0);
