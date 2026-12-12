// 官方 TS 解析器（@openuidev/lang-core 1.3.0）⇒ 对拍用的规范化输出。
//
// ⚠️ **这个脚本是「尺子的另一半」** —— 另一半是移动端 vendor 的 Dart 移植
// （shadow-mobile/tool/openui_parity_dump.dart）⇒ ⇒ 两边吐同一份规范 JSON
// ⇒ ⇒ 由父仓 scripts/check-openui-port-parity.mjs 逐字对账。
//
// 用法：
//   node scripts/openui-parity/official-dump.mjs <cases.json> <schema.json> <out.json>
//
// ⚠️ **官方包从哪儿来**（找不到 ⇒ ⇒ 退出码 2＝判不了，不是绿）：
//   (1) 环境变量 OPENUI_OFFICIAL_NODE_MODULES（@openuidev 的父目录）；
//   (2) shadow-desktop/node_modules（本仓桌面端装了官方依赖时）；
//   (3) 兄弟 worktree 的 shadow-desktop/node_modules（本机桌面端那条线还没并进来时）。
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** 找官方 @openuidev/lang-core 的安装位置（找不到 ⇒ null）。 */
export function findOfficialLangCore(repoRoot) {
  const candidates = [];
  if (process.env.OPENUI_OFFICIAL_NODE_MODULES) {
    candidates.push(process.env.OPENUI_OFFICIAL_NODE_MODULES);
  }
  candidates.push(join(repoRoot, 'shadow-desktop', 'node_modules'));
  // ⚠️ **兄弟 worktree 在「主检出」的 .worktrees 下** —— 本仓自己是主检出的
  // 一个 worktree ⇒ ⇒ dirname(repoRoot) 才是主检出的 .worktrees ⇒ ⇒ 两边都找。
  const worktreeRoots = [
    join(repoRoot, '.worktrees'),
    // ⚠️ 本仓自己就在主检出的 .worktrees 里 ⇒ ⇒ dirname(repoRoot) **就是**那个目录。
    dirname(repoRoot),
  ];
  for (const worktrees of worktreeRoots) {
    if (!existsSync(worktrees)) continue;
    for (const name of readdirSync(worktrees)) {
      candidates.push(join(worktrees, name, 'shadow-desktop', 'node_modules'));
    }
  }
  for (const base of candidates) {
    const p = join(base, '@openuidev', 'lang-core', 'dist', 'index.mjs');
    if (existsSync(p)) return base;
  }
  return null;
}

async function main() {
  const [casesPath, schemaPath, outPath] = process.argv.slice(2);
  if (!casesPath || !schemaPath || !outPath) {
    console.error('用法：node scripts/openui-parity/official-dump.mjs <cases> <schema> <out>');
    process.exit(2);
  }
  const base = findOfficialLangCore(REPO_ROOT);
  if (!base) {
    console.error('判不了：找不到官方 @openuidev/lang-core（npm 装在 shadow-desktop 的依赖里）');
    process.exit(2);
  }
  const langCore = await import(
    pathToFileURL(join(base, '@openuidev', 'lang-core', 'dist', 'index.mjs')).href
  );
  const { createParser, createStreamingParser } = langCore;
  const cases = JSON.parse(readFileSync(casesPath, 'utf8'));
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

  function canonValue(v) {
    if (v === null || v === undefined) return null;
    if (Array.isArray(v)) return v.map(canonValue);
    if (typeof v === 'object') {
      if (typeof v.typeName === 'string' && v.type === 'element') {
        const props = {};
        for (const [k, vv] of Object.entries(v.props ?? {})) props[k] = canonValue(vv);
        return {
          typeName: v.typeName,
          props,
          partial: v.partial ?? false,
          hasDynamicProps: v.hasDynamicProps ?? null,
          statementId: v.statementId ?? null,
        };
      }
      const o = {};
      for (const [k, vv] of Object.entries(v)) o[k] = canonValue(vv);
      return o;
    }
    if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
    return String(v);
  }

  const errCodes = (errs) =>
    (errs ?? [])
      .map((e) => e.code + '@' + (e.component ?? '') + ':' + (e.path ?? ''))
      .sort();

  function snapshot(res) {
    return {
      rootPresent: !!res.root,
      rootType: res.root?.typeName ?? null,
      rootProps: res.root ? canonValue(res.root).props : null,
      rootPartial: res.root?.partial ?? null,
      rootHasDynamic: res.root?.hasDynamicProps ?? null,
      incomplete: res.meta.incomplete,
      unresolved: [...(res.meta.unresolved ?? [])].sort(),
      orphaned: [...(res.meta.orphaned ?? [])].sort(),
      statementCount: res.meta.statementCount,
      errorCodes: errCodes(res.meta.errors),
    };
  }

  const oneShot = [];
  const streaming = [];
  for (const c of cases.cases) {
    const one = createParser(schema, 'root').parse(c.text);
    oneShot.push({ id: c.id, ...snapshot(one) });
    const p = createStreamingParser(schema, 'root');
    const half = Math.floor(c.text.length / 2);
    p.set(c.text.slice(0, half), false);
    const res = p.set(c.text, true);
    streaming.push({ id: c.id, ...snapshot(res) });
  }
  writeFileSync(outPath, JSON.stringify({ oneShot, streaming }, null, 2));
}

// ⚠️ **只有被直接执行时才跑** —— 这个文件同时被闸 import（取那个查找函数）
// ⇒ ⇒ import 时不许跑 main（那会读参数、还会 process.exit）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
