#!/usr/bin/env node
/**
 * **「记忆／向量检索真跑」那道闸** —— 四类回归，一类都跑不掉。
 *
 * ## 它守的是什么（2026-12-21 实测的根因）
 *
 * 写记忆 200 但 embedding: null｜检索 200 但 source: Keyword｜库内 384 维只有 3
 * 个非零（hash-bag）⇒ ⇒ 而 POST /v1/embeddings 实测 200／1.19 s 出真 384 维
 * ⇒ ⇒ **维度不是阻塞点** ⇒ ⇒ 阻塞点是「**向量底址冻在启动那一刻**」：
 *
 * | 判据 | 怎么判 | 抓什么回归 |
 * |---|---|---|
 * | R1 | 海马体服务里 EMBEDDING_API_BASE **只许出现在启动初值那一处** ＋ 底址是运行时 slot ＋ 指纹不再自己读环境 | 「底址又变回启动快照」 |
 * | R2 | 桌面端必须有一处把向量端点递给海马体 | 「桌面端没递向量端点」 |
 * | R3 | 桌面端必须有一处写「用哪枚向量模型」那一格 | 「桌面端没写向量模型」 |
 * | R4 | neuron 必须暴露记忆库那一列的实际维度 | 「neuron 没暴露记忆库向量维度」 |
 *
 * ## 退出码
 *
 * · 0 = 全绿；· 1 = 有红；· 2 = 判不了（兄弟仓一个都没检出 ⇒ ⇒ **不是**「通过」）。
 *
 * ## 用法
 *
 *   node scripts/check-embedding-endpoint-runtime.mjs
 *   node scripts/check-embedding-endpoint-runtime.mjs --self-test
 *   node scripts/check-embedding-endpoint-runtime.mjs --before     # 对着改前的仓读数
 *   node scripts/check-embedding-endpoint-runtime.mjs --root <dir> # 指定家族根
 */

import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..');

/** 家族根 —— 四个仓的父目录。 */
function findFamilyRoot(start) {
  let up = start;
  for (let i = 0; i < 8; i += 1) {
    if (
      existsSync(join(up, 'shadow')) &&
      existsSync(join(up, 'hippocampus')) &&
      existsSync(join(up, 'neuron')) &&
      existsSync(join(up, 'synapse'))
    ) {
      return up;
    }
    const parent = resolve(up, '..');
    if (parent === up) break;
    up = parent;
  }
  return null;
}

/** 兄弟仓的候选（主检出优先 ⇒ ⇒ 再退到隔离工作树）。 */
function candidatesFor(repo, root) {
  const out = [];
  const push = (p) => {
    if (existsSync(p) && !out.includes(p)) out.push(p);
  };
  push(join(root, repo));
  const own = join(root, repo, '.worktrees');
  if (existsSync(own)) {
    for (const e of readdirSync(own, { withFileTypes: true })) {
      if (e.isDirectory()) push(join(own, e.name));
    }
  }
  for (const base of [join(root, '.worktrees'), root]) {
    if (!existsSync(base)) continue;
    for (const e of readdirSync(base, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      if (e.name === repo || e.name.startsWith(repo + '-')) push(join(base, e.name));
    }
  }
  return out;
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
      path,
      dir,
      missing,
      isMain: !dir.split(/[\\/]/).includes('.worktrees'),
    });
  }
  const main = hits.find((h) => h.isMain);
  if (main && main.missing.length === 0) return main;
  const withAll = hits.find((h) => h.missing.length === 0);
  if (withAll) return withAll;
  return main || hits[0];
}

/** 这一族要读的那几份源（**判据的真相源面**）。 */
const FILES = [
  { key: 'hippo-server', repo: 'hippocampus', file: 'hippocampus-server/src/lib.rs', needles: ['embedding_base_slot'] },
  { key: 'hippo-client', repo: 'hippocampus', file: 'hippocampus-core/src/embedding/client.rs', needles: ['set_base_url'] },
  { key: 'hippo-identity', repo: 'hippocampus', file: 'hippocampus-storage/src/lance/embedding_identity.rs', needles: ['normalize_host'] },
  { key: 'desktop', repo: 'shadow', file: 'shadow-desktop/src-tauri/src/embedding_endpoint.rs', needles: ['EmbeddingEndpointSync'] },
  { key: 'neuron-router', repo: 'neuron', file: 'src/server/mod.rs', needles: ['storage-defaults'] },
  { key: 'neuron-defaults', repo: 'neuron', file: 'src/server/storage_defaults.rs', needles: ['memoryEmbeddingDim'] },
];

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
    title: '海马体：底址是运行时 slot（不许再冻在启动那一刻），指纹由上层传入',
    check: (s) => {
      const lib = s['hippo-server'];
      if (!lib || lib.src === null) return bad('海马体服务那份源读不出来');
      const hits = lib.src.split('std::env::var("EMBEDDING_API_BASE")').length - 1;
      if (hits !== 1) {
        return bad('海马体服务里 EMBEDDING_API_BASE 读了 ' + hits + ' 处（只许出现在启动初值那处）');
      }
      if (!lib.src.includes('embedding_base_slot') || !lib.src.includes('with_base_slot')) {
        return bad('底址不是运行时 slot（embedding_base_slot / with_base_slot 缺一）');
      }
      const client = s['hippo-client'];
      if (!client || client.src === null) return bad('海马体那个 embedding client 读不出来');
      if (!client.src.includes('self.provider.set_base_url(&base)')) {
        return bad('embedding client 用之前不取当前底址 ⇒ ⇒ 底址仍是启动快照');
      }
      const identity = s['hippo-identity'];
      if (!identity || identity.src === null) return bad('存储那份指纹读不出来');
      if (identity.src.includes('std::env::var')) {
        return bad('指纹这一层还在自己读环境 ⇒ ⇒ 启动快照仍是真相源');
      }
      return ok('底址是活的；指纹由上层传入；同一台脑换口不许丢索引');
    },
  },
  {
    id: 'R2',
    title: '桌面端：必须有一处把向量端点递给海马体',
    check: (s) => {
      const d = s['desktop'];
      if (!d || d.src === null) {
        return bad('桌面端没有「把向量端点递过去」那一处（src-tauri/embedding_endpoint.rs 不存在）');
      }
      if (!d.src.includes('/hippocampus/api/embedding-endpoint')) {
        return bad('桌面端没有把向量端点递给海马体（缺那条路由）');
      }
      if (!d.src.includes('.post(')) {
        return bad('桌面端没有把向量端点 POST 过去');
      }
      return ok('桌面端用时取当前脑面地址并递过去');
    },
  },
  {
    id: 'R3',
    title: '桌面端：必须有一处写「用哪枚向量模型」那一格',
    check: (s) => {
      const d = s['desktop'];
      if (!d || d.src === null) {
        return bad('桌面端没有写「用哪枚向量模型」那一格（那一处不存在）');
      }
      if (!d.src.includes('set_embedding_model')) {
        return bad('桌面端没有写向量模型那一格（set_embedding_model 零命中）');
      }
      if (!d.src.includes('"embedding"')) {
        return bad('桌面端没有读脑面 defaults 里的 embedding 那一档');
      }
      return ok('向量模型那一格终于有主人在改');
    },
  },
  {
    id: 'R4',
    title: 'neuron：必须暴露记忆库那一列的实际维度',
    check: (s) => {
      const router = s['neuron-router'];
      const defaults = s['neuron-defaults'];
      if (!router || router.src === null) return bad('neuron 的路由面读不出来');
      if (!router.src.includes('/v1/preview/storage-defaults')) {
        return bad('neuron 没有暴露 storage-defaults');
      }
      if (!defaults || defaults.src === null) {
        return bad('neuron 没有 storage-defaults 的实现');
      }
      if (!defaults.src.includes('memoryEmbeddingDim')) {
        return bad('neuron 没有报出记忆库那一列的向量维度');
      }
      return ok('记忆库那一列的实际维度由 neuron 给（客户端不许自己猜）');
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
  console.log('EMBEDDING_ENDPOINT_RUNTIME 过 ' + pass + ' ／ 红 ' + fail + '（判不了 ' + skipped + '）');
  return { pass, fail, skipped };
}

/** 把收集到的源摊成一面临时家族树（给变异用）。 */
function buildTempTree(sources) {
  const tree = mkdtempSync(join(tmpdir(), 'emb-gate-'));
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
  const tree = mkdtempSync(join(tmpdir(), 'emb-gate-before-'));
  for (const f of FILES) {
    const dirs = candidatesFor(f.repo, root);
    const dir = dirs.find((d) => !d.split(/[\\/]/).includes('.worktrees')) || dirs[0];
    if (!dir) continue;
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
  if (!existsSync(path)) return;
  writeFileSync(path, fn(readFileSync(path, 'utf8')));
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
      name: '「底址又变回启动快照」（启动后再读一次环境）⇒ ⇒ R1 红',
      apply: (tree) =>
        mutate(tree, 'hippocampus/hippocampus-server/src/lib.rs', (src) =>
          src.replace(
            'let emb_base_env: Option<String> = std::env::var("EMBEDDING_API_BASE").ok();',
            'let emb_base_env: Option<String> = std::env::var("EMBEDDING_API_BASE").ok();\n    let _read_again = std::env::var("EMBEDDING_API_BASE").ok();'
          )
        ),
    },
    {
      id: 'R2',
      name: '「桌面端没递向量端点」⇒ ⇒ R2 红',
      apply: (tree) =>
        mutate(tree, 'shadow/shadow-desktop/src-tauri/src/embedding_endpoint.rs', (src) =>
          src.split('/hippocampus/api/embedding-endpoint').join('/hippocampus/api/gone')
        ),
    },
    {
      id: 'R3',
      name: '「桌面端没写向量模型」⇒ ⇒ R3 红',
      apply: (tree) =>
        mutate(tree, 'shadow/shadow-desktop/src-tauri/src/embedding_endpoint.rs', (src) =>
          src.split('set_embedding_model').join('write_model_somewhere')
        ),
    },
    {
      id: 'R4',
      name: '「neuron 没暴露记忆库向量维度」⇒ ⇒ R4 红',
      apply: (tree) =>
        mutate(tree, 'neuron/src/server/mod.rs', (src) =>
          src.split('/v1/preview/storage-defaults').join('/v1/preview/gone')
        ),
    },
  ];

  for (const m of mutations) {
    const tree = buildTempTree(sources);
    m.apply(tree);
    const mutated = collectSources(tree);
    const results = runAll(mutated);
    const target = results.find((r) => r.id === m.id);
    check(m.name, !!target && target.verdict === 'fail');
    rmSync(tree, { recursive: true, force: true });
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

const argv = process.argv.slice(2);
const rootArg = argv.indexOf('--root');
const root =
  rootArg >= 0 && argv[rootArg + 1]
    ? resolve(argv[rootArg + 1])
    : findFamilyRoot(REPO_ROOT);

if (!root) {
  console.error('❌ 找不到家族根（shadow / hippocampus / neuron / synapse 的父目录）⇒ ⇒ 判不了');
  process.exit(2);
}

if (argv.includes('--self-test')) {
  selfTest(root);
} else if (argv.includes('--before')) {
  const tree = buildBeforeTree(root);
  const results = runAll(collectSources(tree));
  report(results);
  rmSync(tree, { recursive: true, force: true });
  if (results.some((r) => r.verdict === 'fail')) process.exit(1);
} else {
  const results = runAll(collectSources(root));
  const { pass, fail } = report(results);
  if (fail > 0) process.exit(1);
  if (pass === 0) {
    console.error('❌ 一条也判不了 ⇒ ⇒ 判不了（退出码 2）—— 绝不当成绿');
    process.exit(2);
  }
}
