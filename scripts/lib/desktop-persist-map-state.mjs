/**
 * 桌面端持久化 Map 字段闸 —— 判据引擎
 * ============================================================================
 *
 * ## 它补的是哪一格（真机读数 2026-12-20）
 *
 * ⚠️ 已装包（2026-12-19 15:52 那一版）在**设置页 → 视频**分区崩了：
 *   「TypeError: t.available.values is not a function」
 *   ⇒ ⇒ 真因：zustand 的 persist 走 JSON ⇒ ⇒ JSON.stringify(new Map()) ＝ {}
 *   ⇒ ⇒ 重启后 state.available 是**普通对象** ⇒ ⇒ 裸调 .values() 抛。
 *   ⇒ ⇒ 真机 localStorage 那份载荷逐字是
 *   {"catalog":[],"activeId":null,"available":{},…}。
 *
 * ## 三族判据
 *   R1 归一或排除 —— Map/Set 型 state 字段必须**要么**在 getItem 段里用共享
 *      归一函数（toMap／toSet）还原，**要么**压根不进载荷 ⇒ 否则红。
 *   R2 落盘形状 —— 进了载荷的 Map 字段必须摊成 entries（mapToEntries／
 *      Array.from(…entries())）⇒ 否则 JSON.stringify(Map) ＝ {} ⇒ ⇒ 红。
 *   R3 裸 .values() —— 能来自持久化的 Map 字段，调用点不许裸调 .values()
 *      ⇒ ⇒ 必须走容错读法（readMap）⇒ 否则红。
 *
 * ## ⚠️ 掏空判据 ⇒ 普通跑 EXIT=1
 * 每族判据各带一个变异样本（改坏真实树）⇒ ⇒ 变异样本没被抓住 ⇒ ⇒
 * 闸立刻红（kind=rule-disabled）⇒ ⇒ 失败不再长得像成功。
 *
 * 退出码：0 绿 ｜ 1 红 ｜ 2 判不了（读不到 ⇒ ≠ 没问题）
 *
 * ⚠️ **本文件只用双引号**（字符串字面量）—— 生成侧要求：单引号留给注释。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { stripComments } from "./strip-comments.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..", "..");

export const RULE_COUNT = 3;
export const DESKTOP_SRC = "shadow-desktop/src";
export const SHARED_NORMALIZERS = ["toMap", "toSet"];
export const SHARED_FLATTENERS = ["mapToEntries", "toEntries"];

const SOURCE_RE = /\.(ts|tsx)$/;
const TEST_RE = /(__tests__|\.test\.|\.spec\.)/;

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === "\n") line += 1;
  return line;
}

/** 取一段区域：从 start 记号到最近的一个 end 记号（**按代码位**，注释已剥）。 */
function region(code, start, ends) {
  const s = code.indexOf(start);
  if (s < 0) return { text: "", start: -1 };
  let e = code.length;
  for (const marker of ends) {
    const i = code.indexOf(marker, s + start.length);
    if (i >= 0 && i < e) e = i;
  }
  return { text: code.slice(s, e), start: s };
}

/** 解析一个 persist store（只认带 state 接口的那种）。 */
export function parseStore(rel, raw) {
  const code = stripComments(raw, {});
  if (!/persist\s*\(/.test(code)) return null;
  const iface = /interface\s+\w*State\s*\{([\s\S]*?)\n\}/.exec(code);
  if (!iface) return null;
  const fields = [];
  for (const line of iface[1].split("\n")) {
    const m = /^\s*([A-Za-z_$][\w$]*)\??\s*:\s*(Map|Set)</.exec(line);
    if (m) fields.push({ name: m[1], kind: m[2] });
  }
  if (!fields.length) return null;
  const getItem = region(code, "getItem:", ["setItem:", "partialize:"]);
  const setItem = region(code, "setItem:", ["removeItem:", "partialize:", "migrate:", "version:"]);
  const partialize = region(code, "partialize:", ["storage:", "getItem:", "setItem:", "name:", "version:"]);
  const hook = /export\s+const\s+(use\w+)/.exec(code);
  return {
    rel,
    fields,
    getItem,
    setItem,
    partialize,
    hasCustomStorage: /getItem\s*:/.test(code) || /setItem\s*:/.test(code),
    hook: hook ? hook[1] : null,
    code,
  };
}

/** getItem 段里有没有用共享归一函数还原这个字段。 */
export function isNormalized(store, name) {
  for (const fn of SHARED_NORMALIZERS) {
    const re = new RegExp(fn + "\\s*(<[^>]*>)?\\s*\\([^)]*\\b" + name + "\\b");
    if (re.test(store.getItem.text)) return true;
  }
  return false;
}

/** setItem 段里有没有把这个字段摊成 entries。 */
export function isFlattened(store, name) {
  for (const fn of SHARED_FLATTENERS) {
    const re = new RegExp(fn + "\\s*(<[^>]*>)?\\s*\\([^)]*\\b" + name + "\\b");
    if (re.test(store.setItem.text)) return true;
  }
  return new RegExp("Array\\.from\\([^)]*\\b" + name + "\\b[^)]*\\.entries\\(\\)").test(store.setItem.text);
}

/** partialize 有没有把这个字段显式排除掉。 */
export function partializeExcluded(store, name) {
  if (!store.partialize.text) return false;
  const body = store.partialize.text;
  if (/\.\.\./.test(body)) return false;
  const keys = [...body.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gm)].map((m) => m[1]);
  return !keys.includes(name);
}

/** 这个字段会不会进载荷。 */
export function isPersisted(store, name) {
  if (store.hasCustomStorage) {
    // ⚠️ 整状态展开（...value.state／...persisted）⇒ ⇒ 什么都会进载荷。
    if (/\.\.\.\s*(value\s*\.\s*state|state|persisted)\b/.test(store.setItem.text)) return true;
    return new RegExp("\\b" + name + "\\b").test(store.setItem.text);
  }
  return !partializeExcluded(store, name);
}

/** 消费这个 store 的产品代码文件（测试文件不算）。 */
export function consumers(store, files) {
  if (!store.hook) return [];
  const out = [];
  for (const [rel, raw] of files) {
    if (rel === store.rel) continue;
    if (TEST_RE.test(rel)) continue;
    if (!raw.includes(store.hook)) continue;
    out.push([rel, stripComments(raw, {})]);
  }
  return out;
}

/** 判据本体（纯函数）—— files: Map<相对路径, 源码>。 */
export function judge(files) {
  const violations = [];
  let storeCount = 0;
  let fieldCount = 0;
  for (const [rel, raw] of files) {
    const store = parseStore(rel, raw);
    if (!store) continue;
    storeCount += 1;
    for (const field of store.fields) {
      fieldCount += 1;
      const name = field.name;
      const persisted = isPersisted(store, name);
      const normalized = isNormalized(store, name);
      if (persisted && !normalized) {
        violations.push({
          kind: "map-field-not-restored",
          rel,
          field: name,
          why: "这个 Map/Set 字段会进载荷（JSON.stringify(Map) ＝ {}），但 getItem 段里没有用共享归一函数（toMap／toSet）还原它 ⇒ ⇒ 重启后它就是普通对象 ⇒ ⇒ .values() 抛 TypeError。",
        });
      }
      if (persisted && !isFlattened(store, name)) {
        violations.push({
          kind: "map-field-raw-persisted",
          rel,
          field: name,
          why: "这个 Map/Set 字段进了载荷却没摊成 entries ⇒ ⇒ JSON.stringify(Map) ＝ {} ⇒ ⇒ 落盘即中毒。",
        });
      }
      if (persisted || normalized) {
        for (const [crel, ccode] of consumers(store, files)) {
          const re = new RegExp("\\b[A-Za-z_$][\\w$]*\\." + name + "\\.values\\s*\\(");
          const m = re.exec(ccode);
          if (m) {
            violations.push({
              kind: "bare-values-call",
              rel: crel,
              field: name,
              line: lineOf(ccode, m.index),
              why: "这个字段能来自持久化（形状可能是普通对象）⇒ ⇒ 裸调 .values() 就是那份崩溃的形状 ⇒ ⇒ 必须走容错读法（readMap）。",
            });
          }
        }
      }
    }
  }
  return { violations, storeCount, fieldCount };
}

/** 读一棵源码树（相对仓根）⇒ Map<相对路径, 源码>。 */
export function readTree(root, rel) {
  const base = path.join(root, rel);
  const out = new Map();
  if (!fs.existsSync(base)) return out;
  const walk = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const relPath = prefix ? prefix + "/" + entry.name : entry.name;
      if (entry.isDirectory()) walk(abs, relPath);
      else if (SOURCE_RE.test(entry.name)) {
        out.set(rel + "/" + relPath, fs.readFileSync(abs, "utf8"));
      }
    }
  };
  walk(base, "");
  return out;
}

/** 找第一个 persist store（变异样本要打在它身上）。 */
export function findStore(files) {
  for (const [rel, raw] of files) {
    const store = parseStore(rel, raw);
    if (store) return store;
  }
  return null;
}

/** 在文件集里改一处（用于变异样本）⇒ 返回改到哪个文件。 */
function mutateFirst(files, matcher, replacement, where) {
  const out = new Map(files);
  for (const [rel, text] of files) {
    if (where && !where(rel, text)) continue;
    const next = text.replace(matcher, replacement);
    if (next !== text) {
      out.set(rel, next);
      return { rel, changed: true, files: out };
    }
  }
  return { rel: null, changed: false, files: out };
}

/** 每族判据的变异样本 —— **并入普通路径**。变异没被抓住 ⇒ ⇒ 判据被掏空 ⇒ ⇒ 闸红。 */
export function runMutations(files) {
  const results = [];

  // ⚠️ **变异必须打在「那个 store 自己身上」** —— 否则改到的是工具模块，
  //   判据根本没被碰到 ⇒ ⇒ 就会误报「判据被掏空」。
  // ⚠️ **要挑一个「落盘 ＋ 已归一」的字段** —— 否则变异打不到点上（等于没打）。
  let store = null;
  let persistedField = null;
  for (const [rel, raw] of files) {
    const s = parseStore(rel, raw);
    if (!s) continue;
    const f = s.fields.find((x) => isPersisted(s, x.name) && isNormalized(s, x.name));
    if (f) {
      store = s;
      persistedField = f;
      break;
    }
  }
  const m1 = { rel: null, changed: false, files };
  const m2 = { rel: null, changed: false, files };
  if (store && persistedField) {
    const target = files.get(store.rel) || "";
    const re = new RegExp("toMap(<[^>]*>)?\\(([^)]*" + persistedField.name + "[^)]*)\\)");
    const next = target.replace(re, "$2");
    if (next !== target) {
      m1.rel = store.rel;
      m1.changed = true;
      m1.files = new Map(files).set(store.rel, next);
    }
    const re2 = new RegExp("mapToEntries(<[^>]*>)?\\(([^)]*" + persistedField.name + "[^)]*)\\)");
    const next2 = next.replace(re2, "$2");
    if (next2 !== next) {
      m2.rel = store.rel;
      m2.changed = true;
      m2.files = new Map(files).set(store.rel, next2);
    }
  }
  results.push({
    name: "R1 变异：去掉 getItem 里的共享归一（toMap）",
    kind: "map-field-not-restored",
    applied: m1.changed,
    rel: m1.rel,
    caught: m1.changed && judge(m1.files).violations.some((v) => v.kind === "map-field-not-restored"),
  });

  results.push({
    name: "R2 变异：去掉 setItem 里的摊平（mapToEntries）",
    kind: "map-field-raw-persisted",
    applied: m2.changed,
    rel: m2.rel,
    caught: m2.changed && judge(m2.files).violations.some((v) => v.kind === "map-field-raw-persisted"),
  });

  const probeRel = DESKTOP_SRC + "/components/__persist_map_probe__.tsx";
  const probe = [
    "import { useVideoSourceStore } from \"../stores/videoSourceStore\";",
    "const s = useVideoSourceStore();",
    "const x = s.catalog.values();",
  ].join("\n");
  const m3files = new Map(files);
  m3files.set(probeRel, probe);
  results.push({
    name: "R3 变异：调用点裸调 .values()",
    kind: "bare-values-call",
    applied: true,
    rel: probeRel,
    caught: judge(m3files).violations.some((v) => v.kind === "bare-values-call"),
  });

  return results;
}

/** 普通跑：扫真仓 ＋ 跑变异样本。 */
export function runGate({ root = REPO_ROOT } = {}) {
  const files = readTree(root, DESKTOP_SRC);
  if (!files.size) throw new Error("读不到源码面：" + path.join(root, DESKTOP_SRC));
  const judged = judge(files);
  const mutations = runMutations(files);
  const violations = judged.violations.slice();
  for (const m of mutations) {
    if (!m.applied) {
      violations.push({
        kind: "rule-no-sample",
        rel: m.rel || "(未定位)",
        why: "变异样本「" + m.name + "」在本树上**无处可改**（那个形状压根不存在）⇒ ⇒ 这族判据在本树上没有正例 ⇒ ⇒ 它的死活证明不了 ⇒ ⇒ 如实报出来。",
      });
    } else if (!m.caught) {
      violations.push({
        kind: "rule-disabled",
        rel: m.rel || "(未定位)",
        why: "变异样本「" + m.name + "」**没有被抓住** ⇒ ⇒ 这族判据被掏空 ⇒ ⇒ 失败不再长得像成功。",
      });
    }
  }
  return {
    root,
    files: files.size,
    stores: judged.storeCount,
    fields: judged.fieldCount,
    violations,
    mutations,
  };
}
