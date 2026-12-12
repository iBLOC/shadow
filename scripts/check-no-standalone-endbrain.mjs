#!/usr/bin/env node
/**
 * 端脑不会独立部署 —— 这道闸把那条口径**钉死**。
 *
 * ## 为什么要有它
 *
 * 2026-12-09 用户逐字：「端脑不会独立部署，清理文档和代码中其他观点」
 * ⇒ ⇒ 那是一条**架构口径**，不是一句措辞 ⇒ ⇒ 而口径只写在文档里**必然回潮**
 * ⇒ ⇒ ⇒ 所以要把它变成**可跑的判据**。
 *
 * ## 这条口径说的是什么
 *
 * · **大脑** = encephalon（宿主；**HTTP 面在这一层初始化**）⇒ ⇒ **它可以独立跑**
 *   （二进制 encephalon-server ⇒ ⇒ /healthz 那一面在它身上）；
 * · **端脑** = telencephalon（叶区那一层）⇒ ⇒ **它没有独立可执行形态**
 *   ⇒ ⇒ ⇒ **「独立端脑」这个形态不存在**。
 *
 * ⇒ ⇒ 端脑那一层**只能**被宿主**进程内嵌**（桌面 Embedded::boot()／手机 JNI／
 * 大脑仓的 surface::build_brain_face）⇒ ⇒ 而**它自己不起口**。
 *
 * ## 判据（五条）
 *
 * · **R1 文案层** —— tracked 文件里**断言式**的旧词 ⇒ ⇒ **红**。
 *   ⚠️ **被「」引住的不算** —— 那是在**点名那个被废弃的词** ⇒ ⇒ 引住 = **在说它不成立**。
 * · **R2 代码层** —— 端脑仓**不得**有可执行面（src/bin/ 下任何 tracked 文件／
 *   Cargo.toml 里的 [[bin]]）⇒ ⇒ **红**。
 * · **R3 代码层** —— 端脑仓**不得**暴露「自己起一个口」的入口（pub mod server／
 *   src/server.rs／任何 server::serve 的引用）⇒ ⇒ **红**。
 * · **R4 账本层** —— 账本是**只追加**的历史记录 ⇒ ⇒ **cutoff 之前**的条目豁免；
 *   **cutoff 之后**的条目**不许**再出现断言式旧词 ⇒ ⇒ **红**。
 * · **R5 第二扇门** —— 端脑仓**不得**有 tracked 的 examples/*.rs
 *   ⇒ ⇒ cargo 会把**每个 example 自动编成可执行体**（除非 manifest 写
 *   「autoexamples = false」⇒ ⇒ 本仓**没写**）⇒ ⇒ 那就是「端脑可独立跑」的
 *   **另一扇门** ⇒ ⇒ ⇒ **红**。
 *
 * ## 这一版补掉的三个洞（2026-12-09 第二刀）
 *
 * ❶ **R2 只看 src/bin/ 与 [[bin]] ⇒ ⇒ 漏了 examples/ 这扇门** —— 实测
 *    **两个未跟踪的 example 各自 bind 了一个 listener**（把端脑那张面单独 serve
 *    出去）⇒ ⇒ 「删掉 src/server.rs 就封住了」是**错的** ⇒ ⇒ ⇒ 封门要封两扇。
 * ❷ **「」豁免只认「紧邻」⇒ ⇒ 长引号段里的旧词照样红** —— 而「引住 = 在点名
 *    那个被废弃的词」这条**本意**是**段**级的 ⇒ ⇒ ⇒ 改成「落在某对 「…」 之间」。
 * ❸ **账本的 cutoff 只认「**Updated**:」行 ⇒ ⇒ 补记**（新写的文本，却**嵌在**
 *    旧条目里）**逃过了判据** ⇒ ⇒ ⇒ 补记标记也算**条目边界**。
 *
 * ## 存量债务怎么管
 *
 * ⚠️ **只堵增量** —— 兄弟正在飞的仓**在飞面**上 ⇒ ⇒ **不代改** ⇒ ⇒ 那些逐条
 * **登记成存量债务**（面 ＋ 种类 ＋ **条数**，不依赖行号）⇒ ⇒ 闸**今天绿**
 * ⇒ ⇒ 但**新增一条就红** ⇒ ⇒ 与 check-state-surface.mjs 的 KNOWN_DEBT **同族形状**。
 *
 * ## 用法
 *
 * · node scripts/check-no-standalone-endbrain.mjs ⇒ ⇒ 判（0 绿／1 红／2 判不了）；
 * · --self-test ⇒ ⇒ **自检**（负控：注入违例必须红）；
 * · --json ⇒ ⇒ 机读。
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
/** 这道闸自己 —— **不扫自己**（它的源码里写着那些旧词当判据 ⇒ ⇒ 自曝＝恒红）。 */
const SELF_REL = "scripts/check-no-standalone-endbrain.mjs";

/**
 * 兄弟仓的定位：**仓外优先、仓内兜底**（与 check-cors-allowlist.mjs 同款）。
 *
 * ⚠️ **为什么不能写死 「../」** —— 本机它在 <repo>/../（C:\Projects\iBLOC\telencephalon）；
 *   而 CI 的 workflow 把兄弟仓 checkout 到**工作区根**、shadow 自己**也在**根
 *   ⇒ ⇒ 那时它在 <repo>/ **里面** ⇒ ⇒ 写死 「../」 ⇒ ⇒ CI 上**永远指空**
 *   ⇒ ⇒ ⇒ 「有闸但没人跑」那一族穿着「已接线」的外衣 ⇒ ⇒ ⇒ 两个候选都试。
 */
function resolveSibling(name, explicit) {
  const candidates = explicit ? [explicit] : [resolve(REPO, "..", name), resolve(REPO, name)];
  for (const c of candidates) {
    if (existsSync(join(c, ".git"))) return c;
  }
  return candidates[0];
}

/** 家族里要扫的仓（**只扫 tracked** ⇒ ⇒ worktree 副本／临时副本天然不在面里）。 */
export function repos(opts = {}) {
  return [
    { id: "shadow", root: REPO },
    { id: "telencephalon", root: resolveSibling("telencephalon", opts.telencephalon) },
    { id: "encephalon", root: resolveSibling("encephalon", opts.encephalon) },
  ];
}

const EXT = /\.(md|rs|ts|tsx|dart|mjs|js|kt|py|json|ya?ml|toml|txt)$/i;

/**
 * 断言式旧词（**最长优先** ⇒ ⇒ 一处只算一次）。
 *
 * ⚠️ **两种拼法都要逮** —— 「端脑 server」（有空格）与「端脑二进制」（无空格）
 *    是**同一族语法**：**端脑没有 server、没有二进制** ⇒ ⇒ ⇒ 没有合法用途。
 *    ⚠️ **「端脑服务」「端脑面」「端脑进程」不在这一族里** —— 那三个说的是
 *    **组件**（端脑那一层被内嵌在宿主进程里 ⇒ ⇒ 「端脑进程」＝**宿主进程**）
 *    ⇒ ⇒ 不是「端脑可独立跑」⇒ ⇒ 不判。
 */
export const STALE_RE = /独立运行的端脑|独立部署端脑|独立端脑\s*(server|服务器|二进制)|独立端脑|端脑\s*(server|服务器|二进制)/g;

/** 账本层的 cutoff —— 之前的条目是**历史**，豁免。 */
export const CUTOFF = "2026-12-09";

/** 存量债务（面 ＋ 种类 ＋ **条数**）⇒ ⇒ **不依赖行号**。 */
export const KNOWN_DEBT = [
  {
    repo: "telencephalon",
    kind: "stale-wording",
    files: ["src/boot.rs", "src/neuron_embed.rs"],
    count: 3,
    why: "端脑仓的 src/boot.rs（2 处）＋ src/neuron_embed.rs（1 处）写的是「独立端脑」⇒ ⇒ 指的是**独立大脑**（encephalon-server）⇒ ⇒ 而这两个文件**在兄弟的在飞面上** ⇒ ⇒ **不代改**",
    when: "兄弟交回那两个文件时 ⇒ ⇒ 换那 4 个字（「独立端脑」→「独立大脑」）＋ 把「独立运行的端脑」那处改掉",
  },
  {
    repo: "encephalon",
    kind: "stale-wording",
    files: ["src/a2a_server.rs", "Cargo.toml", "src/surface.rs"],
    count: 10,
    why: "大脑仓的 src/a2a_server.rs（8 处）＋ Cargo.toml（1 处）＋ src/surface.rs（1 处）写的都是「独立端脑服务器」⇒ ⇒ 那个二进制**是独立大脑**（encephalon-server）⇒ ⇒ 而这三个文件**在兄弟的在飞面上** ⇒ ⇒ **不代改**",
    when: "兄弟交回那三个文件时 ⇒ ⇒ 统一改成「独立大脑 server（encephalon-server）」",
  },
  {
    repo: "shadow",
    kind: "ledger-stale-wording",
    files: ["AGENTS.md"],
    count: 3,
    why: "父仓 AGENTS.md 里**兄弟新落的那一条**（2026-12-09）有 3 处写「独立端脑二进制」⇒ ⇒ 它指的**就是**独立大脑那个二进制（encephalon-server）⇒ ⇒ 而父仓那本账**在兄弟的在飞面上** ⇒ ⇒ **不代改**（改它＝改别人的在飞面）",
    when: "兄弟交回那本账时 ⇒ ⇒ 那 3 处改成「独立大脑二进制（encephalon-server）」",
  },
  {
    repo: "shadow",
    kind: "stale-wording",
    files: ["docs/superpowers/architecture/2026-10-31-agent-surface-endpoint-lock-matrix.md"],
    count: 6,
    why: "父仓 docs/superpowers/architecture/2026-10-31-agent-surface-endpoint-lock-matrix.md 那 6 处（其中第 345 行把 telencephalon::server::serve 当成那个形态的出处 ⇒ ⇒ **那个入口已按本口径删掉** ⇒ ⇒ 那一条引用**现在指向一个不存在的函数**）＋ .github/workflows/ci.yml 那 1 处（「端脑 server 的冷编」⇒ ⇒ 而那一步编的其实是**独立大脑**）⇒ ⇒ 两个文件**都在兄弟的在飞面上** ⇒ ⇒ **不代改**",
    when: "兄弟交回那两个文件时 ⇒ ⇒ 统一改成「独立大脑 server（encephalon-server）」",
  },
];

/**
 * 「被引住」的判定 —— **落在某对 「…」 之间**。
 *
 * ⚠️ **为什么不认「紧邻」** —— 账本里写的是「我上一条台账里那句
 * 「独立端脑 server（encephalon-server）」**用词混了**」⇒ ⇒ 那对引号**包着**
 * 整句 ⇒ ⇒ 而紧邻判定会把**段内**的旧词当违例 ⇒ ⇒ ⇒ 那是**误伤自己**。
 */
function isQuoted(text, start, end) {
  const open = text.lastIndexOf("「", start - 1);
  const close = text.lastIndexOf("」", start - 1);
  if (open < 0 || open < close) return false; // 不在任何引号段里
  return text.indexOf("」", end) >= 0; // 那段引号得闭合
}

/** 扫一段文本 ⇒ ⇒ 违例清单。 */
export function scanText(repo, path, text, opts = {}) {
  const out = [];
  const lines = text.split(/\r?\n/);
  const isLedger = /(^|[\\/])AGENTS\.md$/i.test(path);

  if (!isLedger) {
    lines.forEach((line, i) => {
      STALE_RE.lastIndex = 0;
      let m;
      while ((m = STALE_RE.exec(line)) !== null) {
        if (isQuoted(line, m.index, m.index + m[0].length)) continue;
        out.push({ repo, path, line: i + 1, kind: "stale-wording", text: m[0], snippet: line.trim().slice(0, 160) });
      }
    });
  }

  if (isLedger) {
    let inScope = false;
    lines.forEach((line, i) => {
      // ⚠️ **两个边界都要认** —— 条目头（「**Updated**: 日期」）与**补记标记**
      // （「（2026-12-09 补记⑥）」）⇒ ⇒ 补记是**新写的文本**却**嵌在旧条目**里
      // ⇒ ⇒ 只认条目头 ⇒ ⇒ 补记**逃过判据** ⇒ ⇒ ⇒ 那就是第二个洞。
      const dm = /^\*\*Updated:?\*+?:?\s*(\d{4}-\d{2}-\d{2})/.exec(line);
      const bm = /(\d{4}-\d{2}-\d{2})\s*补记/.exec(line);
      if (dm || bm) {
        const date = dm ? dm[1] : bm[1];
        inScope = !opts.ledgerCutoff || date >= opts.ledgerCutoff;
        return;
      }
      if (!inScope) return;
      STALE_RE.lastIndex = 0;
      let m;
      while ((m = STALE_RE.exec(line)) !== null) {
        if (isQuoted(line, m.index, m.index + m[0].length)) continue;
        out.push({ repo, path, line: i + 1, kind: "ledger-stale-wording", text: m[0], snippet: line.trim().slice(0, 160) });
      }
    });
  }

  if (repo === "telencephalon") {
    const rel = path.replace(/\\/g, "/");
    if (/^src\/bin\//.test(rel)) {
      out.push({ repo, path, line: 0, kind: "standalone-binary", text: "src/bin/**", snippet: "端脑仓**不得**有可执行面 ⇒ ⇒ 端脑只能被宿主进程内嵌" });
    }
    if (rel === "Cargo.toml") {
      lines.forEach((line, i) => {
        if (/^\s*\[\[bin\]\]/.test(line)) {
          out.push({ repo, path, line: i + 1, kind: "standalone-binary", text: "[[bin]]", snippet: "端脑仓**不得**声明可执行面" });
        }
      });
    }
    // ⚠️ **第二扇门** —— cargo 会把**每个 example 自动编成可执行体**
    //    ⇒ ⇒ 端脑仓里放一个「起一张面」的 example ⇒ ⇒ 就是「端脑可独立跑」
    //    ⇒ ⇒ 探针要放在**大脑仓**的 examples/ 里（那边已有两个）。
    if (/^examples\/[^/]+\.rs$/.test(rel)) {
      out.push({ repo, path, line: 0, kind: "standalone-example", text: "examples/*.rs", snippet: "端脑仓**不得**有 example（cargo 自动编成可执行体 ⇒ ⇒ 那是「端脑可独立跑」的**另一扇门**）⇒ ⇒ 探针请放大脑仓的 examples/" });
    }
    if (rel === "src/server.rs") {
      out.push({ repo, path, line: 0, kind: "standalone-serve", text: "src/server.rs", snippet: "端脑仓**不得**暴露「自己起一个口」的入口" });
    }
    lines.forEach((line, i) => {
      // ⚠️ **只认 crate 根那一处** —— src/mcp/mod.rs 的 pub mod server; 是
      // **MCP server 模块**（wasm JSON-RPC 桥），跟「端脑自己起一个口」**毫无关系**
      // ⇒ ⇒ 第一版闸把它也逮住 ⇒ ⇒ **尺子自己撞了** ⇒ ⇒ ⇒ 收窄到 src/lib.rs。
      if (rel === "src/lib.rs" && /^\s*pub\s+mod\s+server\s*;/.test(line)) {
        out.push({ repo, path, line: i + 1, kind: "standalone-serve", text: "pub mod server;", snippet: "端脑仓**不得**暴露「自己起一个口」的入口" });
      }
      if (/server::serve\s*\(/.test(line)) {
        out.push({ repo, path, line: i + 1, kind: "standalone-serve", text: "server::serve(", snippet: "端脑仓**不得**暴露「自己起一个口」的入口" });
      }
    });
  }

  return out;
}

/** 取一个仓的 tracked 文件（**只读 tracked**）。 */
export function trackedFiles(root) {
  if (!existsSync(join(root, ".git"))) return null;
  let raw = "";
  try {
    raw = execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
  return raw.split("\0").filter(Boolean).filter((p) => EXT.test(p));
}

/** 跑全家族。 */
export function audit(opts = {}) {
  const violations = [];
  const missing = [];
  for (const r of repos(opts)) {
    const files = trackedFiles(r.root);
    if (!files) {
      missing.push(r.id);
      continue;
    }
    for (const p of files) {
      // ⚠️ **不扫自己** —— 这道闸的源码里写着那些旧词当判据 ⇒ ⇒ 自曝＝恒红。
      if (r.id === "shadow" && p.replace(/\\/g, "/") === SELF_REL) continue;
      let text = "";
      try {
        text = readFileSync(join(r.root, p), "utf8");
      } catch {
        continue;
      }
      violations.push(...scanText(r.id, p, text, { ledgerCutoff: opts.ledgerCutoff === undefined ? CUTOFF : opts.ledgerCutoff }));
    }
  }
  return { violations, missing };
}

/** 债务登记 ⇒ ⇒ {repo: {kind: count}}。 */
export function debtMap() {
  const out = {};
  for (const d of KNOWN_DEBT) {
    const key = d.repo + "|" + d.kind;
    if (!out[key]) out[key] = { count: 0, files: new Set() };
    out[key].count += d.count;
    for (const f of d.files || []) out[key].files.add(f);
  }
  return out;
}

function report(violations, missing, opts) {
  const repoList = opts.repos || repos();
  const dm = debtMap();
  const actual = {};
  for (const v of violations) {
    const key = v.repo + "|" + v.kind;
    if (!actual[key]) actual[key] = { count: 0, files: new Set() };
    actual[key].count += 1;
    actual[key].files.add(v.path.replace(/\\/g, "/"));
  }
  const lines = [];
  const reds = [];
  for (const key of Object.keys(actual)) {
    const registered = dm[key];
    const n = actual[key].count;
    const files = [...actual[key].files];
    if (!registered) {
      reds.push("[" + key + "] 实测 " + n + " 处、**未登记** ⇒ ⇒ 请登记或修掉");
    } else if (n > registered.count) {
      reds.push("[" + key + "] 登记 " + registered.count + " 处，实测 " + n + " 处 ⇒ ⇒ **新增了** ⇒ ⇒ 闸红");
    } else if (n < registered.count) {
      reds.push("[" + key + "] 登记 " + registered.count + " 处，实测 " + n + " 处 ⇒ ⇒ **清单过期** ⇒ ⇒ 请销账");
    } else {
      const extra = files.filter((f) => !registered.files.has(f));
      if (extra.length) {
        reds.push("[" + key + "] 条数对上了但**换了文件** ⇒ ⇒ 实测多出：" + extra.join("、") + " ⇒ ⇒ 请登记或修掉");
      } else {
        lines.push("ℹ️ 存量债务 [" + key + "]：登记 " + registered.count + " 处，实测 " + n + " 处（豁免）");
      }
    }
  }
  for (const key of Object.keys(dm)) {
    if (!actual[key]) {
      reds.push("[" + key + "] 登记 " + dm[key].count + " 处，实测 0 处 ⇒ ⇒ **清单过期** ⇒ ⇒ 请销账");
    }
  }
  if (opts.json) {
    console.log(JSON.stringify({ violations, missing, reds }, null, 2));
    return reds.length === 0 && missing.length === 0;
  }
  console.log("闸：端脑不会独立部署（R1 文案／R2 可执行面／R3 自己起口的入口／R4 新账本条目／R5 examples 这扇门）");
  console.log("仓：" + repoList.map((r) => r.id + "（" + r.root + "）").join(" ｜ "));
  if (missing.length) console.log("⚠️ 判不了的仓：" + missing.join("、") + " ⇒ ⇒ 不当通过");
  for (const l of lines) console.log(l);
  if (reds.length) {
    console.log("✘ " + reds.length + " 处违规：");
    for (const r of reds) console.log("   " + r);
    const byFile = new Map();
    for (const v of violations) {
      const key = v.repo + " :: " + v.path + ":" + v.line;
      if (!byFile.has(key)) byFile.set(key, v);
    }
    let i = 0;
    for (const v of byFile.values()) {
      if (i++ >= 25) break;
      console.log("   · " + v.repo + " " + v.path + ":" + v.line + " [" + v.kind + "] 「" + v.text + "」");
    }
    return false;
  }
  console.log("✓ 零违规");
  return true;
}

/** 自检（**负控**：注入违例必须红）。 */
export function selfTest() {
  const results = [];
  const ok = (name, cond) => results.push({ name, ok: !!cond });
  let v = scanText("telencephalon", "src/x.rs", "// 独立端脑服务器递给端脑的 admin token");
  ok("断言式旧词被逮到", v.some((x) => x.kind === "stale-wording"));
  v = scanText("telencephalon", "src/x.rs", "// 「独立端脑」这个形态不存在");
  ok("被引住的旧词不算违例", v.length === 0);
  v = scanText("telencephalon", "src/bin/whatever.rs", "fn main() {}");
  ok("端脑仓出现 src/bin/ 被逮到", v.some((x) => x.kind === "standalone-binary"));
  v = scanText("telencephalon", "Cargo.toml", "[package]\nname = \"x\"\n\n[[bin]]\nname = \"y\"");
  ok("端脑仓出现 [[bin]] 被逮到", v.some((x) => x.kind === "standalone-binary"));
  v = scanText("telencephalon", "src/lib.rs", "pub mod server;");
  ok("pub mod server 被逮到", v.some((x) => x.kind === "standalone-serve"));
  v = scanText("telencephalon", "src/server.rs", "pub async fn serve() {}");
  ok("src/server.rs 被逮到", v.some((x) => x.kind === "standalone-serve"));
  v = scanText("telencephalon", "src/boot.rs", "telencephalon::server::serve(state, addr).await");
  ok("server::serve 引用被逮到", v.some((x) => x.kind === "standalone-serve"));
  v = scanText("shadow", "AGENTS.md", "**Updated**: 2026-12-10 (x)\n\n独立端脑服务器在这里。", { ledgerCutoff: CUTOFF });
  ok("新账本条目里的断言式旧词被逮到", v.some((x) => x.kind === "ledger-stale-wording"));
  v = scanText("shadow", "AGENTS.md", "**Updated**: 2026-11-01 (x)\n\n独立端脑服务器在这里。", { ledgerCutoff: CUTOFF });
  ok("cutoff 之前的历史条目豁免", v.length === 0);
  v = scanText("telencephalon", "src/x.rs", "// 独立大脑 server（encephalon-server）那张面");
  ok("「独立大脑」这种正确写法不被逮到", v.length === 0);

  // —— 第二刀新增的负控 ——
  v = scanText("shadow", "docs/x.md", "冷编端脑 server 全链");
  ok("「端脑 server」这族语法被逮到", v.some((x) => x.kind === "stale-wording"));
  v = scanText("shadow", "docs/x.md", "端脑二进制不在：$BIN");
  ok("「端脑二进制」这族语法被逮到", v.some((x) => x.kind === "stale-wording"));
  v = scanText("shadow", "docs/x.md", "我上一条台账里那句「独立端脑 server（encephalon-server）」用词混了");
  ok("长引号段里的旧词不算违例（段级豁免）", v.length === 0);
  v = scanText("shadow", "docs/x.md", "端脑服务 / 端脑面 / 端脑进程");
  ok("组件形态词（服务／面／进程）不被逮到", v.length === 0);
  v = scanText("telencephalon", "examples/probe_server.rs", "fn main() {}");
  ok("端脑仓出现 examples/ 被逮到（第二扇门）", v.some((x) => x.kind === "standalone-example"));
  v = scanText("encephalon", "examples/a2a_server.rs", "fn main() {}");
  ok("大脑仓的 examples/ 不判（那边才是合规的家）", v.length === 0);
  v = scanText("shadow", "AGENTS.md", "**Updated**: 2026-12-08 (x)\n\n（2026-12-09 补记①）\n\n独立端脑二进制在这里。", { ledgerCutoff: CUTOFF });
  ok("补记（新文本）逃不过判据", v.some((x) => x.kind === "ledger-stale-wording"));
  v = scanText("shadow", "AGENTS.md", "**Updated**: 2026-12-08 (x)\n\n（2026-12-01 补记①）\n\n独立端脑二进制在这里。", { ledgerCutoff: CUTOFF });
  ok("cutoff 之前的补记豁免", v.length === 0);

  for (const r of results) console.log((r.ok ? "✅" : "❌") + " " + r.name);
  const good = results.filter((r) => r.ok).length;
  console.log("自检：" + good + "/" + results.length);
  return good === results.length;
}

const argv = process.argv.slice(2);
if (argv.includes("--self-test")) {
  process.exit(selfTest() ? 0 : 1);
}

// CLI 覆盖（与同族闸同款）：--telencephalon <dir> ／ --brain <dir>
function optValue(flag) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? resolve(argv[i + 1]) : undefined;
}
const opts = { telencephalon: optValue("--telencephalon"), encephalon: optValue("--brain") };
const { violations, missing } = audit(opts);
const okAll = report(violations, missing, { json: argv.includes("--json"), repos: repos(opts) });
process.exit(okAll ? 0 : missing.length ? 2 : 1);
