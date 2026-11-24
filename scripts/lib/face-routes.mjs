/**
 * 「这张脸挂着的路由」—— 从端脑的**装配清单**重建真相面。
 *
 * ⚠️ **为什么要有这一档**（2026-11-22 这一刀实测出来的）：
 *   闸原来的真相面＝「端脑**整仓**扫 `.route("…")`」⇒ ⇒ 那张表里**混着**
 *   **没挂到任何面上的路由** —— 实测：`thalamus::router` 那三条
 *   `/api/telencephalon/thalamus/{sensors,push,query}` 在端脑里**写了**，
 *   但 `api/mod.rs` **压根没 merge 它** ⇒ ⇒ 全仓零调用点 ⇒ ⇒ 「端脑有这条
 *   路由」是个**假事实** ⇒ ⇒ 「产物里缺 N 条」这个数字**分不清**
 *   「产物真落后」与「本来就该没有」⇒ ⇒ **信号被稀释**。
 *
 * ⚠️ **怎么重建**：从 `api/mod.rs` 的**装配清单**（`.merge(x::router(…))`）
 *   出发 ⇒ ⇒ 递归 ⇒ ⇒ 只收「**这张面真的 merge 进来的**」那些函数里的
 *   `.route("…")` ⇒ ⇒ **「面」这一维度**就进来了。
 *
 *   四件必须处理的事（少一件就漏路由 —— 实测每件都真的发生过）：
 *   · **cfg 守卫**：`#[cfg(feature = "hippocampus")]` 块里的 merge
 *     ⇒ ⇒ 那个构建没开这个 feature ⇒ ⇒ 那张面**没有**那些路由。
 *   · **use 别名**：`use crate::flow::api::{FlowApiState, router as flow_router}`
 *     ⇒ ⇒ merge 写的是 `flow_router` ⇒ ⇒ 不解开就找不到那个模块。
 *   · **函数委托**：`pub fn router(…) { router_with_state(…) }`
 *     ⇒ ⇒ `.route()` 在**被调的那一个**里 ⇒ ⇒ 不跟进去就整片漏掉。
 *   · **模块不在 src/api 下**：flow 面在 `src/flow/api/` ⇒ ⇒ 模块路径要按
 *     **整棵 src 树**解析，不能只看 `src/api/`。
 *
 * ⚠️ **这一档量的是「挂没挂」，不是「有没有写」** —— 两个问题两个查法。
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';

/** 递归列目录里的文件。 */
export function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, out);
    else out.push(p);
  }
  return out;
}

/**
 * **模块路径 ⇒ 文件** —— 按整棵 src 树建一次表。
 *
 * ⚠️ **为什么不能靠拼路径猜**：`api/shadow.rs` 与 `api/shadow/agui.rs`
 *   同时存在 ⇒ ⇒ 「模块 shadow」既可能是前者也可能是目录 ⇒ ⇒ 只能扫。
 */
export function buildModuleMap(srcDir) {
  const map = new Map();
  for (const f of walkFiles(srcDir)) {
    if (!f.endsWith('.rs')) continue;
    const rel = relative(srcDir, f).replace(/\\/g, '/');
    const parts = rel.replace(/\.rs$/, '').split('/');
    let modPath;
    if (parts[parts.length - 1] === 'mod') {
      parts.pop();
      modPath = parts.join('::');
    } else {
      modPath = parts.join('::');
    }
    if (!modPath) continue;
    if (!map.has(modPath)) map.set(modPath, f);
  }
  return map;
}

/** `use …` 里的**别名** —— alias ⇒ 真实路径。 */
export function parseUseAliases(text) {
  const map = new Map();
  const src = String(text || '');
  // use a::b::c::{X, y as z};
  const braced = /use\s+([A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)\s*::\s*\{([^}]*)\}\s*;/g;
  let m;
  while ((m = braced.exec(src)) !== null) {
    const base = m[1];
    for (const item of m[2].split(',')) {
      const t = item.trim();
      if (!t) continue;
      const am = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)$/);
      if (am) map.set(am[2], base + '::' + am[1]);
      else map.set(t, base + '::' + t);
    }
  }
  // use a::b as c;
  const plain = /use\s+([A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)\s*;/g;
  while ((m = plain.exec(src)) !== null) map.set(m[2], m[1]);
  return map;
}

/** 顶层逗号切分（括号内不算）。 */
export function splitTop(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of String(s || '')) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/**
 * cfg 守卫对某个 profile 是否**开着**。
 *
 * ⚠️ **认不出来的守卫 ⇒ 当作开着**（并在 unresolved 里点名）—— 宁可多收，
 *   不可悄悄漏：漏了 ⇒ ⇒ 那条路由会被当成「没挂」⇒ ⇒ **假红**。
 */
export function cfgEnabled(expr, profile) {
  if (!expr) return true;
  const e = String(expr).trim();
  if (!e) return true;
  const any = e.match(/^any\s*\(([\s\S]*)\)$/);
  if (any) return splitTop(any[1]).some((x) => cfgEnabled(x, profile));
  const all = e.match(/^all\s*\(([\s\S]*)\)$/);
  if (all) return splitTop(all[1]).every((x) => cfgEnabled(x, profile));
  const not = e.match(/^not\s*\(([\s\S]*)\)$/);
  if (not) return !cfgEnabled(not[1], profile);
  const feat = e.match(/^feature\s*=\s*"([^"]+)"$/);
  if (feat) return profile.has(feat[1]);
  return true;
}

/**
 * **剥注释**（字符串字面量里的 // 不算）——
 *
 * ⚠️ **为什么必须剥**（2026-11-22 这一刀实测踩到的）：Rust 文档注释里
 *   常写「fn router_with_admin(…)」这样的**函数名** ⇒ ⇒ 按函数名找函数体
 *   会**撞上那行注释** ⇒ ⇒ 括号配平抓到一个**错的体** ⇒ ⇒ 那一整个模块的
 *   路由**全漏**（实测：providers 那张面 6 条 OpenAI 兼容路由全丢）。
 *   同理，被注释掉的 `.route(…)` 也不该算声明。
 */
export function stripComments(text) {
  const src = String(text || '');
  let out = '';
  let i = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += src[i + 1] || ''; i += 2; continue; }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/**
 * **剥测试模块**（#[cfg(test)] 那一块）——
 *
 * ⚠️ **为什么必须剥**（2026-11-22 这一刀实测）：测试模块里**也有**
 *   `.route("/v1/models", …)` 这类声明（实测：端脑 providers.rs 3966 行、
 *   voice.rs 1189 行……）⇒ ⇒ 不剥 ⇒ ⇒ 「声明面」里多出**只在测试里存在**的
 *   路由 ⇒ ⇒ 「声明了但这张面没挂」那一族被**灌水**⇒ ⇒ 那个诊断就废了
 *   ⇒ ⇒ 而那 3 条 thalamus 死路由**恰恰被淹在里面**。
 */
export function stripTestModules(text) {
  let src = String(text || '');
  for (let guard = 0; guard < 64; guard++) {
    const at = src.indexOf('#[cfg(test)]');
    if (at < 0) break;
    const brace = src.indexOf('{', at);
    if (brace < 0) break;
    let depth = 0;
    let end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    if (end < 0) break;
    src = src.slice(0, at) + src.slice(end);
  }
  return src;
}

/** 文件里某个函数的**函数体**（括号配平）。 */
export function findFnBody(text, name) {
  const src = stripComments(text);
  const re = new RegExp('fn\\s+' + name + '\\s*\\(', 'g');
  let m;
  while ((m = re.exec(src)) !== null) {
    let i = m.index, depth = 0, started = false;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '{') { depth++; started = true; }
      else if (c === '}') {
        depth--;
        if (started && depth === 0) {
          return { body: src.slice(m.index, i + 1), at: m.index, end: i + 1 };
        }
      } else if (c === ';' && !started) break;
    }
  }
  return null;
}

/** 函数体里的 `.route("…")` 字面量。 */
export function routesInBody(body) {
  const out = [];
  const re = /\.route\(\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(body)) !== null) out.push(m[1]);
  return out;
}

/** 函数体里的 `.merge(callee(…))` 调用。 */
export function mergesInBody(body) {
  const out = [];
  const re = /\.merge\(\s*([A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)\s*\(/g;
  let m;
  while ((m = re.exec(body)) !== null) out.push(m[1]);
  return out;
}

/**
 * 装配清单 —— **带 cfg 守卫**的 `.merge(…)`。
 *
 * ⚠️ **守卫按「块」记**：`#[cfg(feature = "x")]` 后面那个块里的 merge
 *   归那个守卫管 ⇒ ⇒ 靠**括号深度**跟踪，不靠「上一行是不是 cfg」。
 */
export function parseMergeList(text, span) {
  const src = stripComments(text);
  const lines = src.split(/\r?\n/);
  let depth = 0;
  const stack = [];
  const pending = [];
  const out = [];
  let offset = 0;
  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, '');
    const lineStart = offset;
    offset += raw.length + 1;
    const cm = line.match(/^\s*#\[cfg\((.*)\)\]/);
    if (cm) { pending.push({ depth: depth + 1, guard: cm[1] }); continue; }
    const mm = line.match(/\.merge\(\s*([A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)\s*\(/);
    if (mm) {
      // ⚠️ **只认装配入口那个函数体里的 merge**（2026-11-22 这一刀）——
      //   端脑 `api/mod.rs` 里还有 `build_admin` 那样**另一张面**，
      //   它也 merge 了几张 router ⇒ ⇒ 不限定范围 ⇒ ⇒ **它们被算进这张面**
      //   ⇒ ⇒ 「这张面挂着的」那张表就**掺水**了。
      // ⚠️ **比对要用 merge 的真实位置**（不是行首）—— 同一行里
      //   「fn 头」在前、merge 在后 ⇒ ⇒ 用行首比 ⇒ ⇒ merge 被误判成
      //   「不在那个函数体里」⇒ ⇒ 整张面空了（实测：自检 ⑲⑳ 两条红）。
      const at = lineStart + mm.index;
      const outOfSpan = span && (at < span.from || at >= span.to);
      let guard = null;
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].depth <= depth) { guard = pending[i].guard; pending.splice(i, 1); break; }
      }
      if (!outOfSpan) {
        out.push({ callee: mm[1], guard, line: raw.trim() });
      }
    }
    for (const ch of line) {
      if (ch === '{') { depth++; stack[depth] = null; }
      else if (ch === '}') { depth--; stack.length = Math.min(stack.length, depth + 1); }
    }
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].depth > depth) pending.splice(i, 1);
    }
  }
  return out;
}

/**
 * **重建「这张脸挂着的路由」**。
 *
 * @param opts.crateSrc     端脑仓的 src/ 根（模块路径按它解析）
 * @param opts.entryModule  装配清单所在模块（如 `api`）
 * @param opts.entryFn      装配清单所在函数（如 `build_unlocked`）
 * @param opts.profile      该构建开着的 feature 集合（Set）
 */
export function collectFaceRoutes(opts) {
  const crateSrc = opts.crateSrc;
  const profile = opts.profile instanceof Set ? opts.profile : new Set(opts.profile || []);
  const modMap = buildModuleMap(crateSrc);
  const mounted = new Map();
  const unresolved = [];
  const seen = new Set();

  const entryFile = modMap.get(opts.entryModule);
  if (!entryFile) {
    return { mounted, unresolved: [{ why: '装配清单所在模块找不到：' + opts.entryModule }], profile: [...profile] };
  }
  const entryText = stripComments(readFileSync(entryFile, 'utf8'));
  const aliases = parseUseAliases(entryText);

  const resolveCallee = (callee, scopeModule) => {
    // 别名 → 真实路径
    let full = callee;
    if (aliases.has(callee)) full = aliases.get(callee);
    let modPath, fnName;
    if (full.indexOf('::') >= 0) {
      const segs = full.split('::');
      fnName = segs.pop();
      modPath = segs.join('::');
    } else {
      // 裸名 ⇒ 本文件里的函数（委托）
      return { kind: 'local', fnName: full };
    }
    if (modPath.indexOf('crate::') === 0) {
      const abs = modPath.slice('crate::'.length);
      const f = modMap.get(abs);
      return f ? { kind: 'module', file: f, modPath: abs, fnName } : { kind: 'missing', modPath };
    }
    // 相对当前模块作用域
    const cand = scopeModule ? scopeModule + '::' + modPath : modPath;
    const f = modMap.get(cand) || modMap.get(modPath);
    return f ? { kind: 'module', file: f, modPath: modMap.has(cand) ? cand : modPath, fnName } : { kind: 'missing', modPath };
  };

  const visitLocal = (file, fnName, chain, guard) => {
    const key = file + '#' + fnName;
    if (seen.has(key)) return;
    seen.add(key);
    const text = stripComments(readFileSync(file, 'utf8'));
    const f = findFnBody(text, fnName);
    if (!f) {
      unresolved.push({ why: '函数找不到：' + fnName, file });
      return;
    }
    for (const r of routesInBody(f.body)) {
      if (!mounted.has(r)) mounted.set(r, []);
      mounted.get(r).push({ chain: chain.concat(fnName), file, guard });
    }
    // 委托：同文件里被调到的另一个函数
    const defined = new Set();
    const dre = /\bfn\s+([a-z_][a-z0-9_]*)\s*\(/g;
    let dm;
    while ((dm = dre.exec(text)) !== null) defined.add(dm[1]);
    for (const name of defined) {
      if (name === fnName) continue;
      if (!new RegExp('\\b' + name + '\\s*\\(').test(f.body)) continue;
      visitLocal(file, name, chain.concat(fnName), guard);
    }
  };

  const visitModule = (file, modPath, fnName, chain, guard) => {
    const key = file + '#' + fnName;
    if (seen.has(key)) return;
    seen.add(key);
    const text = stripComments(readFileSync(file, 'utf8'));
    const f = findFnBody(text, fnName);
    if (!f) {
      unresolved.push({ why: '函数找不到：' + fnName, file });
      return;
    }
    for (const r of routesInBody(f.body)) {
      if (!mounted.has(r)) mounted.set(r, []);
      mounted.get(r).push({ chain: chain.concat(fnName), file, guard });
    }
    // 委托（同文件）
    const defined = new Set();
    const dre = /\bfn\s+([a-z_][a-z0-9_]*)\s*\(/g;
    let dm;
    while ((dm = dre.exec(text)) !== null) defined.add(dm[1]);
    for (const name of defined) {
      if (name === fnName) continue;
      if (!new RegExp('\\b' + name + '\\s*\\(').test(f.body)) continue;
      visitModule(file, modPath, name, chain.concat(fnName), guard);
    }
    // 嵌套 merge
    for (const callee of mergesInBody(f.body)) {
      const r = resolveCallee(callee, modPath);
      if (r.kind === 'local') visitLocal(file, r.fnName, chain.concat(fnName), guard);
      else if (r.kind === 'module') visitModule(r.file, r.modPath, r.fnName, chain.concat(fnName), guard);
      else unresolved.push({ why: '模块找不到：' + r.modPath, callee });
    }
  };

  const entry = findFnBody(entryText, opts.entryFn);
  if (!entry) {
    return { mounted, unresolved: [{ why: '装配入口函数找不到：' + opts.entryFn, file: entryFile }], profile: [...profile] };
  }
  // ⚠️ **只取装配入口那个函数体里的 merge**（另一个函数＝另一张面）。
  const entrySpan = { from: entry.at, to: entry.end };
  for (const mg of parseMergeList(entryText, entrySpan)) {
    if (!cfgEnabled(mg.guard, profile)) {
      unresolved.push({ why: '该构建没开这个 feature ⇒ 这张面没有它', guard: mg.guard, callee: mg.callee, skipped: true });
      continue;
    }
    const r = resolveCallee(mg.callee, opts.entryModule);
    if (r.kind === 'local') visitLocal(entryFile, r.fnName, [opts.entryFn], mg.guard);
    else if (r.kind === 'module') visitModule(r.file, r.modPath, r.fnName, [opts.entryFn], mg.guard);
    else unresolved.push({ why: '模块找不到：' + r.modPath, callee: mg.callee });
  }

  return { mounted, unresolved, profile: [...profile] };
}
