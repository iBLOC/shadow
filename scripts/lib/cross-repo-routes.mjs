/**
 * **跨仓路由面** —— 「这条路由归哪个仓那张面」（2026-11-22 这一刀）。
 *
 * ⚠️ **为什么要有这一档**：端脑路由面闸里「查不到归因」那一族（客户端在调、
 *   端脑那张面**没有**）**分不清两件完全不同的事**：
 *   · 「**哪个仓拥有这条路由**」⇒ ⇒ 归因得到 ⇒ ⇒ 能指名道姓说「它归前额叶那张面」
 *   · 「**压根没有这条路由**」⇒ ⇒ 真未知 ⇒ ⇒ 只报不红。
 *
 * ⚠️ **实测（那一族的真身）**：移动端那族 `/api/soul/*`、`/api/group/*`、
 *   `/api/chat/completions` 归**前额叶**（`prefrontal/src/server/routes.rs`）
 *   ⇒ ⇒ 而端脑**从来没有**这些路由（端脑 git 全历史零命中，真机那份 `.so` 的
 *   路由表里也没有）⇒ ⇒ 手机**只配一个地址**（端脑）⇒ ⇒ **跨面**
 *   ⇒ ⇒ 真机必然 404 ⇒ ⇒ 「失败长得像成功」。
 *
 * ⚠️ **零 I/O 靠注入**（承 `sibling-repo.mjs` 的形状）⇒ ⇒ 自检喂合成夹具，
 *   不需要真把兄弟仓摆出来 ⇒ ⇒ 自检不会恒绿。
 */
import { join } from 'node:path';

/** 兄弟仓的**服务面**清单 —— 路由归谁，就看谁家源码里 `.route(...)`。 */
export const CROSS_REPO_FACES = [
  { repo: 'prefrontal', label: '前额叶', roots: ['src'] },
  { repo: 'hippocampus', label: '海马体', roots: ['hippocampus-server/src'] },
  { repo: 'neuron', label: 'neuron', roots: ['src'] },
  { repo: 'amygdala', label: '杏仁核', roots: ['src'] },
  { repo: 'occipital', label: '枕叶', roots: ['src'] },
  { repo: 'parietal', label: '顶叶', roots: ['src'] },
];

/** 一段源码里的 `.route("…")` 声明 ⇒ ⇒ 骨架 ⇒ 记录。 */
export function extractRoutesFromText(text, site, toSkeleton) {
  const out = new Map();
  const re = /\.route\(\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const lit = m[1];
    const skel = toSkeleton(lit);
    if (!out.has(skel)) out.set(skel, { skeleton: skel, literals: new Set(), sites: [] });
    const rec = out.get(skel);
    rec.literals.add(lit);
    rec.sites.push(site);
  }
  return out;
}

/** 递归列出目录下的文件（io 注入 ⇒ ⇒ 自检零 I/O）。 */
function walkDir(dir, io) {
  const out = [];
  let entries = [];
  try {
    entries = io.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walkDir(p, io));
    else out.push(p);
  }
  return out;
}

/**
 * 跨仓路由面索引 ⇒ ⇒ **骨架 → 拥有它的那张面**。
 *
 * @param faces [{repo,label,root,roots}] —— `root` 是仓根的绝对路径
 * @param io    {existsSync, readFileSync, readdirSync} —— 注入 ⇒ 自检零 I/O
 * @param toSkeleton (path) => string —— **注入** ⇒ ⇒ 与闸那套口径逐字一致
 */
export function collectCrossRepoRoutes(faces, io, toSkeleton) {
  const index = new Map();
  const perFace = [];
  for (const face of faces) {
    let count = 0;
    let present = false;
    for (const sub of face.roots) {
      const dir = join(face.root, sub);
      if (!io.existsSync(dir)) continue;
      present = true;
      for (const file of walkDir(dir, io)) {
        if (!file.endsWith('.rs')) continue;
        const part = extractRoutesFromText(io.readFileSync(file, 'utf8'), file, toSkeleton);
        for (const [skel, rec] of part) {
          if (!index.has(skel)) {
            index.set(skel, {
              skeleton: skel, repo: face.repo, label: face.label,
              literals: new Set(), sites: [],
            });
          }
          const agg = index.get(skel);
          for (const l of rec.literals) agg.literals.add(l);
          agg.sites.push(...rec.sites);
          count++;
        }
      }
    }
    perFace.push({ repo: face.repo, label: face.label, count, present });
  }
  return { index, perFace };
}