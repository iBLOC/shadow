#!/usr/bin/env node
/**
 * 「providers 面上了门之后，客户端会不会 401」—— 判定闸。
 *
 * ## 为什么需要它（2026-10-31）
 *
 * 端脑把 `/models/providers*` 放到了**门**后面（`telencephalon` 的
 * `providers::router_with_admin` ⇒ **没配 token ⇒ fail-closed 401**）。
 *
 * ⚠️ 2026-10-31 起这张面是**三道门**（读=shadow∪admin / 写=admin /
 * 主人=进程内内部凭据∪admin），不是「一道门罩整张表」—— 理由是
 * **门不能掐断主人**（端脑自己经回环打云端代理 ⇒ 整表罩 admin 门 ⇒
 * 主人被自己的门挡住，而那个 401 还会被说成「用户的云 key 坏了」）。
 *
 * ⇒ 但**客户端那一侧的要求没变**：打这张面的请求**一律带 admin token**
 * ⇒ 而 admin token 能开这三道门里的每一道 ⇒ ⇒ 这个闸的判据仍然成立。
 *
 * ⇒ 于是「客户端**每一处**打这张面的请求有没有带凭据」就成了一个
 * **必须逐处回答**的问题 —— 而且**答错的后果不是报错，是静默退化**：
 *
 * * `AppInitializer` / `ModelOnboardingPage` 的那两发是「**有没有配好模型**」
 *   的**探测** ⇒ 401 ⇒ `hasCloud` 恒为 false ⇒ ⇒ **用户明明配好了，
 *   却被判定成「没配好」⇒ 踢回设置向导** ⇒ 那是「失败长得像成功」；
 * * `AddProviderModal` 的那三发是「**新增供应商**」的写操作 ⇒ 401 ⇒
 *   ⇒ **按钮直接失败**（而且是 Tauri 模式下也失败 —— 那一格不是 web-only）。
 *
 * ⚠️ 靠人读代码数点子是不可靠的（漏一处 ⇒ 门一上就坏）⇒ ⇒ 这里做成**闸**：
 * **机器可判** ⇒ 「门一上之前」跑一次，就知道清单。
 *
 * ## 分母里有**三族客户端**（2026-11-29 收第三族）
 *
 * * **TS** —— 浏览器 / Tauri 前端（`shadow-desktop/src`）；
 * * **Dart** —— 移动端（`shadow-mobile/lib`）；
 * * **Rust** —— Tauri **宿主腿**（`shadow-desktop/src-tauri/src`）：
 *   `brain_get`／`brain_post`／`brain_post_secret`／`brain_put`／`brain_delete`
 *   这五个 helper 的**调用点**是真站点（跨文件！`external_tools.rs` 也调用它们），
 *   钥匙住在 `brain_headers()`。
 *
 * Rust 那一腿的判据是**三跳**，每一跳都要单独钉（与 `max_tokens`
 * 「送到 ≠ 生效」同一族）：
 *   ① 请求链上真挂 `.headers(brain_headers())`；
 *   ② 构建器**真插**那个头（头名写在注释／字符串里不算）；
 *   ③ 插的**值**来自真源 `admin_token()`（写死字面量／只读 env ⇒ 红）。
 *
 * ⇒ 只钉① ⇒ 「挂了一个递错钥匙的构建器」照样绿；只钉③ ⇒ 「构建器存在但
 * 链条没挂」照样绿 ⇒ ⇒ **三段各判各的**。
 *
 * ## 判据来自哪里（不是手抄）
 *
 * ⚠️ 分母**不是某几个路由文件**，而是**权威门表**
 * `../telencephalon/src/api/door_policy.txt`（81 行）经
 * `scripts/lib/door-policy.mjs` 的镜像推出「这一发归哪扇门 → 那扇门认哪几把钥匙」
 * ⇒ ⇒ **服务端改了门，闸自动跟着改**；
 * ⇒ 门表读不到 / 解析不出 ⇒ **退出码 2**（判据过期/源不在）⇒ **绝不「静默全绿」**。
 *
 * ## 退出码 —— 「真红」与「判不了」必须分家
 *
 * * `0` —— 没有真红。**但**若有「判不了」的调用点（base 是运行时值／路径抽不出），
 *   必须**说出来**：那一格**没验成**，不是「没问题」（通形:**盲区不阻断，但必须自报**，
 *   与 `check-client-endpoint-map` 的 blind 同一口径）；
 * * `1` —— **有真红**（调用点确实没带这道门认的凭据 ⇒ 门一上就会 401），
 *   或这张面**还没挂门**；
 * * `2` —— **探测器坏了**（门表读不到 / 解析不出 / 自检不过）⇒
 *   ⇒ 「不知道」**不等于**「没问题」，也**不等于**「有问题」。
 *
 * ## 用法
 *
 * ```powershell
 * node scripts/check-provider-admin-headers.mjs            # 判定
 * node scripts/check-provider-admin-headers.mjs --self-test # 探测器自检
 * ```
 */
import { sibling } from './lib/sibling-repo.mjs';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments, makeLineIndex } from './lib/strip-comments.mjs';
// ⚠️⚠️ **判据只有一处** —— 头名、取钥匙的入口、「这一发带没带凭据」全从
// `scripts/lib/credentials.mjs` 来 ⇒ ⇒ **本文件不再抄一份** ⇒ ⇒ 抄一次就会
// 漂一次 ⇒ ⇒ 漂了就会出**假红**（明明递了钥匙却报「必 401」）⇒ ⇒ 而「红」
// 比漏报更坑：会让人去改**已经改对**的代码 ⇒ ⇒ 引入新 bug。
import { findAssignment, canPassDoor, scanRustHost } from './lib/credentials.mjs';
// ⚠️⚠️ **分母搬家**：路由→门这一跳**只经** `lib/door-policy.mjs` 的镜像
// （与端脑 `src/api/door.rs` 逐条对齐，由 check-door-policy-parity 判住）。
// 本文件里**不许再写一把第二尺子** ⇒ ⇒ 抄一次漂一次 ⇒ 漂了出假红。
import { parsePolicyText, doorOfCall } from './lib/door-policy.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = resolve(HERE, '..');
// 端脑仓的位置：默认是**兄弟仓**（`../telencephalon`）⇒ 可用
// `--telencephalon <path>` 或环境变量 `SHADOW_TELENCEPHALON_DIR` 指到别处
// （反向验证时就是要对着一个**历史 worktree** 跑）。
let TELENCEPHALON_DIR =
  process.env.SHADOW_TELENCEPHALON_DIR ||
  sibling(REPO, 'telencephalon');
// ⚠️ **分母住在门表，不在 providers.rs**：`providers.rs` 只是**这一族路由**的定义处，
// 而「归哪道门」住在服务端真正读的 `src/api/door_policy.txt`（81 行）。
let TELENCEPHALON_SRC = resolve(TELENCEPHALON_DIR, 'src', 'api', 'providers.rs');
let DOOR_POLICY = resolve(TELENCEPHALON_DIR, 'src', 'api', 'door_policy.txt');
let DESKTOP_SRC = join(REPO, 'shadow-desktop', 'src');
// ⚠️ **第三族客户端 —— Tauri 宿主腿（Rust）**。
// 桌面端打这张面有两族：浏览器/Tauri 前端是 TS，宿主进程是 Rust。
// 2026-11-29 之前这份闸的分母只有 TS ＋ Dart ⇒ ⇒ 宿主腿 19 处真调用
// （`provider_manager.rs`／`external_tools.rs`）**不在分母**
// ⇒ ⇒ 「分母缺一族」：门表、TS、Dart 三面都判，Rust 那一族**看不见**
// ⇒ ⇒ 门一上，宿主腿的每一发都会 401，而闸照样报「全绿」
// ⇒ ⇒ **失败长得像成功**。
let TAURI_SRC = join(REPO, 'shadow-desktop', 'src-tauri', 'src');
const MOBILE_LIB = join(REPO, 'shadow-mobile', 'lib');

// ⚠️ **头名 / 取钥匙的入口 / 「这一发带没带凭据」** —— 一律从
// `scripts/lib/credentials.mjs` 来（端脑的 admin token 头 = `X-Admin-Token`；
// 客户端取那把钥匙的入口 = `adminHeaders`；shadow key 头 = `X-Shadow-Key`，
// 而桌面端把它叫 `apiKey` ⇒ 判据里两个名字都得认，否则「带了 shadow key
// 的读请求」会被误报成红）。
// ⇒ ⇒ **本文件不再抄一份** ⇒ ⇒ 抄一次就会漂一次 ⇒ ⇒ 漂了就会出**假红**。

function printHelp() {
  console.log(`
「客户端会不会 401」判定闸 —— 分母 = 服务端**真正读的那份**门型表

  node scripts/check-provider-admin-headers.mjs              判定
  node scripts/check-provider-admin-headers.mjs --self-test  探测器自检（TS ＋ Rust 夹具）
  node scripts/check-provider-admin-headers.mjs --tauri <path>  把宿主腿指到别的 checkout（反向验证）
  node scripts/check-provider-admin-headers.mjs --doors        把整份门表逐行打印

退出码：0 = 全绿 / 1 = 有红 / 2 = 判不了（门表读不到／坏了／自检不过）
`.trim());
}

/* ------------------------------------------------------------------ *
 * 1. 判据源：服务端**真正读的那份**门型表
 * ------------------------------------------------------------------ */

// ⚠️ 这一节曾经从 `providers.rs` 的源码里**猜门**（读 `route_layer(...)` 的
// 括号内容、认 `require_admin_token` 等词元）⇒ ⇒ 只看得见那一族路由 ⇒
// 「分母缺一门」。门型住在**表**里，不在源码里 ⇒ 源码那一侧的解析全部撤掉。

// 「哪道门认哪几把钥匙」住在 **`lib/door-policy.mjs` 的 ACCEPTS_BY_DOOR**，
// 不在这里 —— 闸抄一份 ⇒ 漂一次 ⇒ 假红（明明递了钥匙却报「必 401」）。

const DOOR_LABEL = {
  open: '显式开口（无凭据）',
  read: '读门（shadow 或 admin）',
  admin: '写门（只有 admin）',
  owner: '主人门（内部凭据或 admin）',
  shadow: 'shadow 门（只有 shadow key）',
  auto: '按方法派生（GET/HEAD=读，其余=写）',
  closed: '未进门型表（服务端默认关）',
};

// ⚠️ **尺子搬家记录**：这里曾经有一把 `stripTestModule()` —— 因为旧分母是从
// `providers.rs` **源码**里扒 `.route(...)`，测试段里的**假对端 router** 会写出
// 同一个 `(方法, 路径)`，于是同一个端点出现两行、结论相反（潜伏的假红）。
// 分母换成权威门表之后，**闸不再读 Rust 源码里的路由** ⇒ 那一族风险不存在了
// ⇒ 旧尺子连同它的自检格一起撤掉。
// **通形:分母换源时，旧源上的守卫要一起撤 —— 一把量不到任何真东西的尺子
// 照样绿，而「绿」的含义已经悄悄变了。**
// （Rust 宿主腿那一侧的 `#[cfg(test)]` 区间判断**仍然有效** —— 那判的是
// **客户端**调用点，不是判据源，见 `lib/credentials.mjs` 的 `rustTestRanges`。）

/**
 * **分母 = 权威门表**（`telencephalon/src/api/door_policy.txt`）。
 *
 * ⚠️⚠️ 旧版分母是 `providers.rs` 里那一族 `.route(...)`（十几条）⇒ ⇒
 * 大脑面上其余 60+ 道门**结构性看不见** ⇒ ⇒ 「分母缺一门」：
 * 那 60+ 道门上的客户端调用点**一条都没判过**，而闸报「全绿」。
 *
 * ⇒ 这一份表是服务端中间件**真正读的那份**（`check-door-policy` 判它完备，
 * `check-door-policy-parity` 判 JS 镜像与 Rust 逐条一致）⇒ ⇒ 拿它作分母
 * ＝ 拿服务端事实作分母；**不再**从 Rust 源码里猜门。
 */
function loadDoorTable() {
  if (!existsSync(DOOR_POLICY)) {
    throw new Error(`判据源不存在：${DOOR_POLICY} ⇒ 分母读不到 ⇒ 判不了（闸崩不许与闸判绿同形）`);
  }
  const { entries, errors } = parsePolicyText(readFileSync(DOOR_POLICY, 'utf8'));
  if (errors.length) {
    throw new Error(
      `门表解析失败（${errors.length} 行）：${errors.slice(0, 3).join(' | ')}\n` +
        '   ⇒ 这不是「这张面没有门」，是**表坏了／我读不懂** ⇒ 别把「没读到」说成「没问题」。',
    );
  }
  if (!entries.length) throw new Error(`门表是空的：${DOOR_POLICY} ⇒ 判不了`);
  // ⚠️ 防「整张表被摘门」：若表里**一道锁门都没有** ⇒ 不是「全绿」，是服务端出事。
  const locked = entries.filter((e) => e.door !== 'open');
  if (!locked.length) {
    throw new Error(
      `门表里**没有一道锁门**（${entries.length} 行全是 open）：${DOOR_POLICY}\n` +
        '   ⇒ 这张面**谁都能进** ⇒ 不是「客户端全绿」，是**门被摘了**。',
    );
  }
  return { entries, locked: locked.length };
}

/**
 * **这道门到底挂上去了没有？** —— 读 `api/mod.rs` 的接线那一行。
 *
 * ⚠️⚠️ **这一条是本闸最要紧的一步**（2026-10-31 真机实测补上）：
 *
 * 门**定义**在 `providers.rs` 里 ≠ 门**生效**。真正决定的是
 * `api/mod.rs` 挂的是哪一个：
 *
 * - `.merge(providers::router_with_admin(...))` ⇒ **挂了**；
 * - `.merge(providers::router(...))` ⇒ **没挂**（无门版）⇒
 *   ⇒ **这张面现在谁都能进**（真机实测：读 200 / 写 422 到了处理函数）。
 *
 * ⇒ 只看 `providers.rs` 的闸 ⇒ 会报「红 1」⇒ 看着像「基本就绪」⇒
 * ⇒ **真相是「门根本没挂」** ⇒ 又一个「失败长得像成功」。
 *
 * @returns {{mounted: boolean|null, reason: string}}
 */
function parseWiring() {
  const apiMod = resolve(TELENCEPHALON_DIR, 'src', 'api', 'mod.rs');
  if (!existsSync(apiMod)) {
    return { mounted: null, reason: `找不到 ${apiMod}` };
  }
  const code = stripComments(readFileSync(apiMod, 'utf8'), { nested: true, rust: true });
  const names = [
    ...code.matchAll(/\.merge\(\s*providers::([A-Za-z_][A-Za-z0-9_]*)\s*\(/g),
  ].map((m) => m[1]);
  if (names.length === 0) {
    return { mounted: false, reason: 'api/mod.rs 里没有 merge(providers::…) ⇒ 这张面没挂进来' };
  }
  const withDoor = names.filter((n) => /admin|door/i.test(n));
  if (withDoor.length > 0) {
    return { mounted: true, reason: `挂的是 ${withDoor.join(', ')}` };
  }
  return { mounted: false, reason: `挂的是 ${names.join(', ')}（**无门版**）⇒ 这张面现在没有门` };
}

/**
 * 客户端这一发的**路径模式**。
 *
 * ⚠️ **为什么不能用「字面量尾巴」**：客户端的 URL 常长这样 ——
 * `` `${baseUrl}/models/providers/${providerId}/fetch-models` ``
 * ⇒ 路径里有**插值段**（对应服务端的 `{id}`）⇒ 只取插值之后的字面量
 * ⇒ 变成 `/fetch-models` ⇒ **再也匹配不上服务端那条路由**
 * ⇒ ⇒ 那一发会被**静默漏掉** ⇒ ⇒ 「少报」比「多报」更坏（看着像「没问题」）。
 *
 * ⇒ 所以这里把 URL 还原成**模式**：插值段 ⇒ `{}`（通配段）。
 *
 * @returns {string|null} 认不出来 ⇒ `null`
 */
function clientPathPattern(urlText) {
  const t = urlText.trim();
  let content = null;
  if (t.startsWith('`') && t.endsWith('`')) content = t.slice(1, -1);
  else if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    content = t.slice(1, -1);
  } else return null;

  // 绝对 URL ⇒ 取它的路径部分。
  const abs = /^[a-z][a-z0-9+.-]*:\/\/[^/]+(\/.*)?$/i.exec(content);
  if (abs) content = abs[1] || '/';

  // 开头的 `${base}` 是**哪张面**，不是路径的一部分 ⇒ 去掉它。
  content = content.replace(/^\$\{[^}]*\}/, '');
  // 剩下的插值段 ⇒ 通配段。
  content = content.replace(/\$\{[^}]*\}/g, '{}');

  content = content.split('?')[0].split('#')[0];
  if (!content.startsWith('/')) return null;
  return content;
}

// ⚠️ 这里曾经有一把**第二尺子**（`routeMatches`／`matchRoute`：段数相等 +
// `{}` 通配，只认 providers 那一族路由的形状）⇒ ⇒ 权威门表里的 `*` 尾巴／
// `auto`／前缀匹配**一概看不见** ⇒ ⇒ 「分母缺一门」的另一半。
// 「这一发打的是哪扇门」现在**只剩** `lib/door-policy.mjs` 的 `doorOfCall`
// （镜像 + check-door-policy-parity 判住）⇒ ⇒ **通形:同一件事不许有两份实现。**

/** 这个 fetch 用的是哪个 HTTP 方法？（没写 ⇒ GET） */
function methodOf(callText) {
  const m = /\bmethod\s*:\s*['"`]([A-Za-z]+)['"`]/i.exec(callText);
  return m ? m[1].toUpperCase() : 'GET';
}

/* ------------------------------------------------------------------ *
 * 2. 客户端扫描
 * ------------------------------------------------------------------ */

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'build') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/**
 * 第三族客户端的源码 —— `src-tauri/src` 下**所有** `.rs`（含子目录：
 * `feishu_mcp/`／`recording/`）。
 *
 * ⚠️ 分母是**目录形状**决定的：只读顶层 ⇒ 子目录里的调用点不进分母
 * ⇒ 「分母缩水」与「分母缺一族」是同一个病（补二十七 ❺ 收的那一族）。
 */
function readRustSources(dir) {
  return walk(dir)
    .filter((p) => p.endsWith('.rs'))
    .map((p) => ({
      rel: relative(REPO, p).replace(/\\/g, '/'),
      raw: readFileSync(p, 'utf8'),
    }));
}

/** 从 `fetch(` 起，取出**整个调用**的文本（括号配平，跳过字符串/模板）。 */
function extractCall(code, start) {
  let i = start + 'fetch'.length;
  let depth = 0;
  let inStr = null;
  while (i < code.length) {
    const ch = code[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i++; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return code.slice(start, i + 1);
    }
    i++;
  }
  return code.slice(start);
}

/**
 * 调用文本里的第一个参数（URL）文本。
 *
 * ⚠️⚠️ **「只有一个参数」的老坑**（2026-10-31 自检抓到）：
 * 原实现只在遇到 `,`（深度 0）时返回 ⇒ 而 `fetch(\`${BASE}/path\`)` **没有逗号**
 * ⇒ 扫描会**跑过 call 自己的闭括号**，把后面的代码也当成 URL
 * ⇒ ⇒ 那一发**匹配不上任何路由 ⇒ 被静默漏掉** ⇒ ⇒ 「少报」比「多报」更坏
 * （看着像「没问题」）。
 *
 * ⇒ 所以：**遇到深度 0 的闭括号**（= call 自己的 `)`）⇒ 那就是第一个参数的末尾。
 */
function firstArg(callText) {
  const open = callText.indexOf('(');
  let i = open + 1;
  let depth = 0;
  let inStr = null;
  for (; i < callText.length; i++) {
    const ch = callText[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '(' || ch === '{' || ch === '[') {
      depth++;
      continue;
    }
    if (ch === ')' || ch === '}' || ch === ']') {
      if (depth === 0) return callText.slice(open + 1, i);
      depth--;
      continue;
    }
    if (ch === ',' && depth === 0) return callText.slice(open + 1, i);
  }
  return callText.slice(open + 1);
}

/**
 * URL 参数里，**紧跟在插值 `}` 之后**（或开头）的路径字面量。
 * @returns {string|null}
 */
function pathLiteral(urlText) {
  const m = /\$\{[^}]*\}\s*([^`'"$]*)/.exec(urlText);
  if (m) return m[1].split('?')[0].split('#')[0];
  const s = urlText.replace(/^["'`]/, '').split('?')[0].split('#')[0];
  return s.startsWith('/') ? s : null;
}

/** `${BASE}` 里的那个 base 变量名。 */
function baseVar(urlText) {
  const m = /\$\{\s*([A-Za-z_$][A-Za-z0-9_$.]*)\s*\}/.exec(urlText);
  return m ? m[1] : null;
}

/** 这份代码打的是**哪张面**？ */
function classifySurface(code, urlText) {
  const base = baseVar(urlText);
  if (!base) {
    // 不是插值 ⇒ 要么是绝对 URL，要么是常量字面量 ⇒ 判不了。
    return { surface: 'UNKNOWN', reason: 'URL 里没有 base 插值' };
  }
  const rhs = findAssignment(code, base);
  if (rhs === null) {
    return { surface: 'UNKNOWN', reason: `找不到 ${base} 的赋值` };
  }
  if (/neuronUrl\s*\(/.test(rhs)) return { surface: 'NEURON', reason: `${base} = neuronUrl()` };
  if (/prefrontalUrl\s*\(/.test(rhs)) return { surface: 'TELE', reason: `${base} = prefrontalUrl()` };
  // ⚠️ **端脑面的地址有三个合法出处** ⇒ ⇒ 认得出来才判得准：
  // * `prefrontalUrl()` —— platform 的**兜底**地址（写死）；
  // * `store.connection.baseUrl` —— 用户在设置里改的（**运行时真相**）；
  // * `telencephalonClient.getBaseUrl()` —— **client 手里那个**
  //   （store 复原时推给它的 ⇒ ⇒ 与「列表」那一发**同一个地址**）。
  // ⇒ ⇒ 「列表」与「探针」必须打**同一台**端脑 ⇒ ⇒ 第三种形状也得认。
  if (/connection\.baseUrl|useTelencephalonStore|telencephalonStore|telencephalonClient/.test(rhs)) {
    return {
      surface: 'TELE',
      reason: `${base} = 端脑面（store.connection.baseUrl / telencephalonClient.getBaseUrl()）`,
    };
  }
  return { surface: 'UNKNOWN', reason: `${base} 的来源认不出来` };
}

/* ------------------------------------------------------------------ *
 * 3. 扫一个仓
 * ------------------------------------------------------------------ */

/**
 * @param {string} root 扫描根
 * @param {object[]} entries 权威门表条目（`lib/door-policy.mjs` 解析出的镜像）
 * @returns {{red: object[], unknown: object[], green: object[], unlisted: object[], scanned: number}}
 */
function scanClient(root, entries) {
  const red = [];
  const unknown = [];
  const green = [];
  const unlisted = [];
  let scanned = 0;

  const files = walk(root).filter((f) => /\.(ts|tsx)$/.test(f) && !/__tests__|\.test\.tsx?$/.test(f));
  for (const f of files) {
    const raw = readFileSync(f, 'utf8');
    const code = stripComments(raw, { nested: false });
    const lineOf = makeLineIndex(code);
    scanned++;

    // 统一注入路径：`telencephalonClient.request()` 自己带那个头 ⇒ 豁免。
    const isUnifiedClient = /telencephalonClient\.ts$/.test(f.replace(/\\/g, '/'));

    let idx = -1;
    while ((idx = code.indexOf('fetch(', idx + 1)) !== -1) {
      const callText = extractCall(code, idx);
      const urlText = firstArg(callText);
      const method = methodOf(callText);
      const rel = relative(REPO, f).replace(/\\/g, '/');
      const line = lineOf(idx);

      // ⚠️⚠️ **先归面，再判门** —— 顺序就是牙：
      // 权威表里有 `/v1/* * auto` 这一行 ⇒ ⇒ 若不先认「这一发打的是 neuron／
      // 前额叶／别的进程」，那一行会把**别的进程**的调用也纳进分母
      // ⇒ ⇒ 假红（人家那台机器根本没有这道门）。
      const { surface, reason } = classifySurface(code, urlText);
      if (surface === 'NEURON') {
        green.push({ rel, line, route: '(别的进程) ' + urlText.slice(0, 40), how: `打在 neuron 面（${reason}）⇒ 不受这道门管` });
        continue;
      }
      if (surface === 'UNKNOWN') {
        unknown.push({ rel, line, route: '(面认不出) ' + urlText.slice(0, 40), why: reason });
        continue;
      }

      const p = clientPathPattern(urlText);
      if (!p) {
        unknown.push({ rel, line, route: '(路径认不出)', why: 'URL 的路径部分是运行时值 ⇒ 静态判不了路由' });
        continue;
      }
      const call = doorOfCall(p, method, entries);
      const label = `${method} ${call.pattern}`;

      if (isUnifiedClient) {
        green.push({ rel, line, route: label, how: '走 telencephalonClient.request()（统一注入）' });
        continue;
      }
      if (call.door === 'closed') {
        // ⚠️ **未进门型表** ⇒ 服务端**默认关**（fail-closed）⇒ 这一发「该不该进表」
        // 由 check-door-policy 判；这里照实报告，**不装绿也不判红**。
        unlisted.push({ rel, line, route: label, why: '未进门型表 ⇒ 服务端默认关；该不该进表由 check-door-policy 判' });
        continue;
      }
      if (call.accepts === null) {
        unknown.push({ rel, line, route: label, why: `门 ${call.door} 认不出它认哪几把钥匙 ⇒ 判不了` });
        continue;
      }
      if (call.accepts.length === 0) {
        green.push({ rel, line, route: label, how: `${DOOR_LABEL.open} ⇒ 这一发不受门管` });
        continue;
      }
      const cred = canPassDoor(code, callText, call.accepts);
      if (cred.ok) {
        green.push({ rel, line, route: label, door: call.door, how: cred.how });
      } else {
        red.push({ rel, line, route: label, door: call.door, why: cred.how });
      }
    }
  }
  return { red, unknown, green, unlisted, scanned };
}

/**
 * 移动端：这张面**是不是**被调用了？（dart 只做「有没有」判断）
 *
 * ⚠️ 这里用**完整路由**（不含 `{…}` 的那些），**不用**前缀 ——
 * 前缀 `/models` 会把移动端一大堆 `/v1/models`、本地路由 `/models` 一锅端
 * （第一版扫出 26 条**全是误报**）⇒ ⇒ 只有 `/models/providers` 与
 * `/api/telencephalon/chat/completions` 这种**完整路径**才值得报。
 */
function scanMobile(root, concreteRoutes) {
  const hits = [];
  if (!existsSync(root)) return hits;
  for (const f of walk(root).filter((f) => f.endsWith('.dart'))) {
    const raw = readFileSync(f, 'utf8');
    const code = stripComments(raw, { nested: false });
    const lineOf = makeLineIndex(code);
    for (const route of concreteRoutes) {
      let i = -1;
      while ((i = code.indexOf(route, i + 1)) !== -1) {
        const before = i > 0 ? code[i - 1] : '';
        if (/[A-Za-z0-9_]/.test(before)) continue; // 路径段边界
        hits.push({ rel: relative(REPO, f).replace(/\\/g, '/'), line: lineOf(i), route });
      }
    }
  }
  return hits;
}

/* ------------------------------------------------------------------ *
 * 4. 自检 —— 探测器自己也得有守卫
 * ------------------------------------------------------------------ */

/**
 * 自检用的**服务端门表**（合成）—— 不依赖兄弟仓 ⇒ 自检自带判据源。
 *
 * ⚠️⚠️ 它**不是**一份「对象表」，而是**同一份格式的门型文本**，走**同一个解析器**
 * （`lib/door-policy.mjs` 的 `parsePolicyText`）⇒ ⇒ 真表形状变了而夹具的形状不变
 * ⇒ ⇒ 尺子钝 ⇒ ⇒ 旧版夹具用 `read_door`／`admin_door` 这类**自造词元**，
 * 真表里的 `*` 尾巴／`*` 方法／`auto` 三种形状**进不了自检**（旧版分母里没有它们，
 * 所以旧尺子对它们**失明**，而自检照样全绿）。
 *
 * ⇒ 刻意复刻真表的**三处形状**：一个路径**两道门**（GET/POST）、
 * `*` 尾巴前缀匹配、`auto` 按方法派生、`open` 显式开口。
 */
// ⚠️ 门表一行**只有三格**（pattern / method / door）⇒ 行内注释会被解析器
// 数成第 4 格 ⇒ 夹具自己坏了 ⇒ 闸以「判不了」（退出码 2）自喊。
// 注释只能写成整行 `#`（真表里的注释同一形状）。
const SELF_TEST_POLICY = [
  '# 自检夹具 —— 与真表同一形状、同一解析器、同一镜像',
  '# 一个路径两道门（GET/POST）：旧尺子只认 providers 那一族',
  '/models/providers GET read',
  '/models/providers POST admin',
  '# `*` 尾巴 + `*` 方法：旧尺子看不见（段数相等 + `{}` 通配才匹配）',
  '/models/providers/* * admin',
  '/models/* * admin',
  '/api/telencephalon/chat/completions * owner',
  '# `auto`：GET=读，其余=写 —— 按方法派生，表里没有第二行',
  '/v1/agents/* * auto',
  '# 显式开口：不收钥匙 ⇒ 这一发不受门管',
  '/.well-known/agent.json * open',
  '# 真缺陷现场（补二十九这一刀要修的那格）：前缀门 + 条件挂钥匙',
  '/shadow/v1/* * read',
  '/shadow/v1/conversations/* DELETE admin',
].join('\n');

const SELF_TEST_ENTRIES = parsePolicyText(SELF_TEST_POLICY).entries;

const SELF_TEST_CASES = [
  {
    name: '端脑面 GET + 直接带 adminHeaders() ⇒ 绿（admin 能开读门）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: '端脑面 GET + 只带 shadow key ⇒ 绿（读门认 shadow）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { headers: { 'X-Shadow-Key': key } });",
    want: 'green',
  },
  {
    name: '端脑面 GET + 根本没带 headers ⇒ 红',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`);",
    want: 'red',
  },
  {
    name: '端脑面 POST（同一路径！）+ 只带 shadow key ⇒ 红（写门只认 admin）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { method: 'POST', headers: { 'X-Shadow-Key': key } });",
    want: 'red',
  },
  {
    name: '端脑面 POST + 带 adminHeaders() ⇒ 绿',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { method: 'POST', headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: 'headers 变量来自 adminHeaders() ⇒ 绿',
    code: "const API_BASE = prefrontalUrl();\nconst headers = await adminHeaders();\nawait fetch(`${API_BASE}/models/providers`, { headers });",
    want: 'green',
  },
  {
    name: '⚠️ 展开写法（...(await adminHeaders()) 在对象字面量里）⇒ 绿（不能被截断误报成红）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await adminHeaders()) } });",
    want: 'green',
  },
  {
    name: '⚠️ 展开写法 + 只带 shadow key ⇒ 红（写门只认 admin）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await shadowHeaders()) } });",
    want: 'red',
  },
  {
    name: '端脑面 + 带的是别的头 ⇒ 红',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { headers: { 'Content-Type': 'application/json' } });",
    want: 'red',
  },
  {
    name: 'neuron 面 ⇒ 不受这道门管',
    code: "const NEURON_BASE = neuronUrl();\nawait fetch(`${NEURON_BASE}/models/providers`);",
    want: 'green',
  },
  {
    name: '注释里提到这条路由 ⇒ 不算命中',
    code: "const API_BASE = prefrontalUrl();\n// 以前这里打 ${API_BASE}/models/providers\nconst x = 1;",
    want: 'none',
  },
  {
    // ⚠️ 权威门表里有 `/v1/* * auto` ⇒ ⇒ 若**先**查门再归面，这一发会被收进分母
    // ⇒ 假红。旧版分母只有 providers 那一族，所以「先归面」这一跳**从未被判过**。
    name: '⚠️ 顺序就是牙：neuron 面的 `/v1/models` 归「别的进程」⇒ 绿（不被 `/v1/* auto` 误收）',
    code: "const NEURON_BASE = neuronUrl();\nawait fetch(`${NEURON_BASE}/v1/models?engine=llm`);",
    want: 'green',
  },
  {
    name: '端脑面 + 路由在插值里（/models/{provider}/{model}）⇒ 红',
    code: "const baseUrl = useTelencephalonStore((s) => s.connection.baseUrl);\nawait fetch(`${baseUrl}/models/foo/bar`, { method: 'DELETE' });",
    want: 'red',
  },
  {
    name: '⚠️ 带插值段的路径（${providerId}）也要匹配上 ⇒ 没带凭据 ⇒ 红（不能被静默漏掉）',
    code: "const baseUrl = useTelencephalonStore((s) => s.connection.baseUrl);\nawait fetch(`${baseUrl}/models/providers/${providerId}/fetch-models`, { method: 'POST' });",
    want: 'red',
  },
  {
    name: '带插值段的路径 + 带 adminHeaders() ⇒ 绿',
    code: "const baseUrl = useTelencephalonStore((s) => s.connection.baseUrl);\nawait fetch(`${baseUrl}/models/providers/${providerId}/fetch-models`, { method: 'POST', headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: '端脑面 + base 来自 client（telencephalonClient.getBaseUrl()）⇒ 绿（闸认得这个形状）',
    code: "const API_BASE = telencephalonClient.getBaseUrl();\nawait fetch(\`\${API_BASE}/models/providers\`, { headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: '主人面（内部凭据）+ 客户端带 admin ⇒ 绿',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/api/telencephalon/chat/completions`, { method: 'POST', headers: await adminHeaders() });",
    want: 'green',
  },
  {
    // ⚠️ **这一条钉的是「共享实现比本地副本多出来的那一部分」** ——
    // 本地副本的 findAssignment **不认 TypeScript 类型注解** ⇒ ⇒ 这一条会红。
    name: '共享判据：TypeScript 类型注解的赋值也能追到凭据 ⇒ 绿',
    code: "const API_BASE = prefrontalUrl();\nconst headers: Record<string, string> = await adminHeaders();\nawait fetch(`${API_BASE}/models/providers`, { headers });",
    want: 'green',
  },
  {
    // ⚠️ 本地副本**没有** credentialViaMutation ⇒ ⇒ 认不出「赋值之后才塞凭据」。
    name: '共享判据：赋值之后才被塞进凭据（SSE 形状）⇒ 绿',
    code: "const API_BASE = prefrontalUrl();\nconst headers = { 'Content-Type': 'application/json' };\nif (token) headers['X-Admin-Token'] = token;\nawait fetch(`${API_BASE}/models/providers`, { method: 'POST', headers, body: '{}' });",
    want: 'green',
  },
  {
    // ⚠️ 本地副本**不认**「读门钥匙构建器」⇒ ⇒ 这一条会红。
    name: '共享判据：走读门钥匙构建器（readDoorHeaders）⇒ 绿（那道门认 shadow 或 admin）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers`, { headers: await readDoorHeaders(k) });",
    want: 'green',
  },

  /* ---- 分母搬到权威门表之后，**新形状**必须有牙（旧尺子对这些形状失明） ---- */
  {
    name: '⚠️ `auto` 门 + GET ⇒ 派生成**读门** ⇒ 没带凭据 ⇒ 红（旧分母里没有 auto）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/v1/agents/t1`);",
    want: 'red',
  },
  {
    name: '⚠️ `auto` 门 + GET + shadow key ⇒ 绿（读门认 shadow）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/v1/agents/t1`, { headers: { 'X-Shadow-Key': k } });",
    want: 'green',
  },
  {
    name: '⚠️ `auto` 门 + POST ⇒ 派生成**写门** ⇒ 只带 shadow ⇒ 红（同一前缀，方法不同门不同）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/v1/agents/t1`, { method: 'POST', headers: { 'X-Shadow-Key': k } });",
    want: 'red',
  },
  {
    name: '⚠️ `*` 尾巴前缀匹配（`/models/providers/*`）也要进分母 ⇒ 没带凭据 ⇒ 红',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/models/providers/p7/test`, { method: 'POST' });",
    want: 'red',
  },
  {
    name: '⚠️ `open` 显式开口 ⇒ 不收钥匙 ⇒ 绿（这一发不受门管，不许判红）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/.well-known/agent.json`);",
    want: 'open',
  },
  {
    name: '⚠️ 门表里没有的路由 ⇒ 服务端**默认关** ⇒ 照实报告（不装绿、也不判红）',
    code: "const API_BASE = prefrontalUrl();\nawait fetch(`${API_BASE}/totally/unlisted/path`, { method: 'POST' });",
    want: 'unlisted',
  },
  {
    name: '⚠️ **先归面再判门**：neuron 面上的 `/v1/agents/x` 归「别的进程」⇒ 绿（若顺序反了，`/v1/* auto` 会把它误收进分母 ⇒ 假红）',
    code: "const NEURON_BASE = neuronUrl();\nawait fetch(`${NEURON_BASE}/v1/agents/t1`);",
    want: 'green',
  },
];

/**
 * Rust 宿主腿的自检夹具 —— **每一条都对应一个「尺子看不见」的形状**。
 *
 * ⚠️ 夹具里的 Rust 形状必须是**真仓里的真写法**（`format!("{}{}", base, path)`、
 * `client.get(...).headers(brain_headers()).send()`）—— 抄假设的形状，
 * 尺子对真代码就失明（与「夹具要抄真回包形状不抄假设」同一课）。
 */
const RUST_TRUTH =
  'headers.insert(HeaderName::from_static("x-admin-token"), HeaderValue::from_str(&crate::admin_token::admin_token()).unwrap());';
const RUST_GET = 'fn brain_get(base: &str, path: &str) -> Value {\n' +
  '    let client = reqwest::Client::new();\n' +
  '    client.get(format!("{}{}", base, path)).headers(brain_headers()).send().unwrap()\n' +
  '}\n';
const RUST_SITE = 'fn list_providers() { brain_get(&brain_base(), "/models/providers"); }\n';

const RUST_SELF_TEST_CASES = [
  {
    name: 'R1 helper 经真源构建器递 admin 钥匙 ⇒ 绿',
    want: 'green',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut headers = HeaderMap::new();\n' +
      '    ' + RUST_TRUTH + '\n' +
      '    headers.insert("content-type", HeaderValue::from_static("application/json"));\n' +
      '    headers\n' +
      '}\n' + RUST_GET + RUST_SITE,
    ],
  },
  {
    name: 'R2 helper 没挂任何头 ⇒ 红（门一上必 401）',
    want: 'red',
    files: [
      'fn brain_get(base: &str, path: &str) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", base, path)).send().unwrap()\n' +
      '}\n' + RUST_SITE,
    ],
  },
  {
    name: 'R3 写门上只递 shadow key ⇒ 红（写门只认 admin）',
    want: 'red',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    h.insert("x-shadow-key", HeaderValue::from_str(&key).unwrap());\n' +
      '    h\n' +
      '}\n' +
      'fn brain_post(base: &str, path: &str, body: String) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.post(format!("{}{}", base, path)).headers(brain_headers()).send().unwrap()\n' +
      '}\n' +
      'fn add_provider() { brain_post(&brain_base(), "/models/providers", body); }\n',
    ],
  },
  {
    name: 'R4 admin 值只读 env ⇒ 红（真源是 admin_token()，不是 env）',
    want: 'red',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    h.insert(HeaderName::from_static("x-admin-token"), HeaderValue::from_str(&std::env::var("SHADOW_ADMIN_TOKEN").unwrap()).unwrap());\n' +
      '    h\n' +
      '}\n' + RUST_GET + RUST_SITE,
    ],
  },
  {
    name: 'R5 admin 值写死字面量 ⇒ 红（硬编码钥匙＝后门形状）',
    want: 'red',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    h.insert(HeaderName::from_static("x-admin-token"), HeaderValue::from_static("dev-admin-key"));\n' +
      '    h\n' +
      '}\n' + RUST_GET + RUST_SITE,
    ],
  },
  {
    name: 'R6 inline `.header("x-admin-token", 真源)` ⇒ 绿（捕获组带引号 ⇒ 不剥就判「不是凭据头」）',
    want: 'green',
    files: [
      'fn preview_provider() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.post(format!("{}{}", brain_base(), "/models/providers"))\n' +
      '        .header("x-admin-token", crate::admin_token::admin_token())\n' +
      '        .send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R7 读门上递 shadow key ⇒ 绿（那道门认 shadow ∪ admin）',
    want: 'green',
    files: [
      'fn read_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    h.insert("x-shadow-key", HeaderValue::from_str(&shadow_key()).unwrap());\n' +
      '    h\n' +
      '}\n' +
      'fn brain_get(base: &str, path: &str) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", base, path)).headers(read_headers()).send().unwrap()\n' +
      '}\n' + RUST_SITE,
    ],
  },
  {
    name: 'R8 `.headers(认不得的构建器)` ⇒ 判不了（不装绿、也不判红）',
    want: 'unknown',
    files: [
      'fn brain_get(base: &str, path: &str) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", base, path)).headers(mystery_headers()).send().unwrap()\n' +
      '}\n' + RUST_SITE,
    ],
  },
  {
    name: 'R9 base 是别的进程 ⇒ 别的面（不误伤）',
    want: 'other',
    files: [
      'fn opencode_ping() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.post(format!("http://127.0.0.1:{}", inst.port)).send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R10 路径是运行时值 ⇒ 判不了（照实说，不静默丢）',
    want: 'unknown',
    files: [
      'fn brain_get(base: &str, path: &str) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", base, path)).headers(brain_headers()).send().unwrap()\n' +
      '}\n' +
      'fn call_it() { brain_get(&brain_base(), runtime_route()); }\n',
    ],
  },
  {
    name: 'R11 `#[cfg(test)]` 里的调用点 ⇒ 不在分母（假端脑）',
    want: 'test',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    ' + RUST_TRUTH + '\n' +
      '    h\n' +
      '}\n' + RUST_GET +
      '#[cfg(test)]\nmod tests {\n' +
      '    fn fake() { brain_get("http://127.0.0.1:1", "/models/providers"); }\n' +
      '}\n',
    ],
  },
  {
    name: 'R12 inline URL 没有 scheme（`format!("{}{}", brain_base(), "/route")`）⇒ 路径认得出 ⇒ 绿',
    want: 'green',
    files: [
      'fn fetch_providers_inline() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", brain_base(), "/models/providers"))\n' +
      '        .header("x-shadow-key", shadow_key())\n' +
      '        .send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R13 构建器真插的只有非凭据头（注释里的头名不算）⇒ 红',
    want: 'red',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    // 以前这里 insert 过 "x-admin-token"，后来搬走了\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    h.insert("content-type", HeaderValue::from_static("application/json"));\n' +
      '    h\n' +
      '}\n' + RUST_GET + RUST_SITE,
    ],
  },
  {
    name: 'R14 helper 住在 A 文件、调用点在 B 文件 ⇒ 跨文件进分母 ⇒ 绿',
    want: 'green',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    ' + RUST_TRUTH + '\n' +
      '    h\n' +
      '}\n' +
      'fn brain_post(base: &str, path: &str, body: String) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.post(format!("{}{}", base, path)).headers(brain_headers()).send().unwrap()\n' +
      '}\n',
      'fn seed() { brain_post(&brain_base(), "/models/providers", body); }\n',
    ],
  },
  // ⚠️ R15–R20：分母换成权威门表之后，Rust 腿才**第一次**看得见
  // `open`／`auto`／前缀门／未进门型表这四种形状；每一格都有牙。
  {
    name: 'R15 钥匙挂在条件里（`if !shadow_key.trim().is_empty()`）⇒ 条件为假时这一发不带任何凭据 ⇒ 红',
    want: 'red',
    files: [
      'fn identity_import(code: String, shadow_key: String) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    let mut request = client.post(format!("{}{}", brain_base(), "/shadow/v1/identity"))\n' +
      '        .json(&serde_json::json!({ "code": code }));\n' +
      '    if !shadow_key.trim().is_empty() {\n' +
      '        request = request.header("X-Shadow-Key", shadow_key.trim());\n' +
      '    }\n' +
      '    request.send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R16 条件里的 shadow ＋ 始终挂的 admin 构建器 ⇒ 绿（修 R15 的正控）',
    want: 'green',
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    ' + RUST_TRUTH + '\n' +
      '    h\n' +
      '}\n' +
      'fn identity_import(code: String, shadow_key: String) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    let mut request = client.post(format!("{}{}", brain_base(), "/shadow/v1/identity"))\n' +
      '        .headers(brain_headers());\n' +
      '    if !shadow_key.trim().is_empty() {\n' +
      '        request = request.header("X-Shadow-Key", shadow_key.trim());\n' +
      '    }\n' +
      '    request.send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R17 `open` 门（显式不收钥匙）⇒ 绿，不许判红',
    want: 'green',
    files: [
      'fn agent_card() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", brain_base(), "/.well-known/agent.json")).send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R18 路径未进门型表 ⇒ ○ 未进门型表（不装绿、也不判红；服务端默认关）',
    want: 'unlisted',
    files: [
      'fn probe() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", brain_base(), "/totally/unlisted/path")).headers(brain_headers()).send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R19 `auto` 门上的 POST ⇒ 派生成写门 ⇒ 只带 shadow ⇒ 红',
    want: 'red',
    files: [
      'fn agent_run() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.post(format!("{}{}", brain_base(), "/v1/agents/t7"))\n' +
      '        .header("x-shadow-key", shadow_key()).send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R20 钥匙值来自函数参数 ⇒ 判不了（不许说「来自真源」⇒ 旧版那一格是假绿）',
    want: 'unknown',
    files: [
      'fn bridge(key: String) {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", brain_base(), "/models/providers"))\n' +
      '        .header("x-shadow-key", key).send().unwrap()\n' +
      '}\n',
    ],
  },
  // ⚠️ R21/R22：inline 头**值**那一格曾经恒是空串（开括号算错）⇒ 下面两条
  // 在旧版里都是绿；它们是「尺子钝」的铁证，现在必须红。
  {
    name: 'R21 inline 头值写死字面量 ⇒ 红（旧版取值为空串 ⇒ 恒绿）',
    want: 'red',
    files: [
      'fn probe_lit() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", brain_base(), "/models/providers"))\n' +
      '        .header("x-admin-token", "dev-admin-key").send().unwrap()\n' +
      '}\n',
    ],
  },
  {
    name: 'R22 inline 头值只读 env ⇒ 红（真源是 admin_token()，不是 env）',
    want: 'red',
    files: [
      'fn probe_env() {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    client.get(format!("{}{}", brain_base(), "/models/providers"))\n' +
      '        .header("x-admin-token", std::env::var("SHADOW_ADMIN_TOKEN").unwrap_or_default()).send().unwrap()\n' +
      '}\n',
    ],
  },
  // ⚠️ R23：跨模块写法 `.headers(crate::provider_manager::brain_headers())` ——
  // 旧版正则只认裸标识符 ⇒ 真挂钥匙的站点被判「没递任何头」⇒ **假红**。
  // 这一格是「identity_import 修完之后闸能不能看见它」的直接牙。
  {
    name: 'R23 跨模块的钥匙构建器（`crate::…::brain_headers()`）⇒ 认得 ⇒ 绿（旧版只认裸标识符 ⇒ 假红）；且发请求的 fn 不算构建器（同一处不许报两次）',
    want: 'green',
    wantBuilders: 1,
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    ' + RUST_TRUTH + '\n' +
      '    h\n' +
      '}\n' +
      'fn identity_import(code: String, shadow_key: String) -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    let mut request = client.post(format!("{}{}", brain_base(), "/shadow/v1/identity"))\n' +
      '        .headers(crate::provider_manager::brain_headers());\n' +
      '    if !shadow_key.trim().is_empty() {\n' +
      '        request = request.header("X-Shadow-Key", shadow_key.trim());\n' +
      '    }\n' +
      '    request.send().unwrap()\n' +
      '}\n',
    ],
  },
  // ⚠️ R24：**条件性不许停在构建器那一跳**。构建器内部 `if !token.is_empty()`
  // 里的 insert ⇒ 每一发都是条件挂 ⇒ 站点必须红。旧版只看**站点**那一层的
  // 条件 ⇒ 构建器行报 ❌ 而站点判绿 ⇒ 打印与判决脱钩（失败长得像成功）。
  {
    name: 'R24 构建器内部挂在条件里 ⇒ 每一发都条件挂 ⇒ 站点红（旧版站点判绿 ⇒ 尺子瞎）',
    want: 'red',
    wantBuilders: 1,
    files: [
      'fn brain_headers() -> HeaderMap {\n' +
      '    let mut h = HeaderMap::new();\n' +
      '    let token = crate::admin_token::admin_token().to_string();\n' +
      '    if !token.is_empty() {\n' +
      '        h.insert(HeaderName::from_static("x-admin-token"), HeaderValue::from_str(&token).unwrap());\n' +
      '    }\n' +
      '    h\n' +
      '}\n' +
      'fn list_providers() -> Value {\n' +
      '    let client = reqwest::Client::new();\n' +
      '    let resp = client.get(format!("{}{}", brain_base(), "/models/providers"))\n' +
      '        .headers(crate::provider_manager::brain_headers())\n' +
      '        .send().unwrap();\n' +
      '    resp\n' +
      '}\n',
    ],
  },
];

function runRustSelfTest() {
  let failed = 0;
  let total = 0;
  for (const c of RUST_SELF_TEST_CASES) {
    const s = scanRustHost(
      c.files.map((raw, i) => ({ rel: `probe_${i + 1}.rs`, raw })),
      SELF_TEST_ENTRIES,
    );
    const b = {
      green: s.green.length, red: s.red.length, unknown: s.unknown.length,
      other: s.other.length, test: s.test.length, unlisted: s.unlisted.length,
    };
    const sites = b.green + b.red + b.unknown + b.other + b.test + b.unlisted;
    const wantOk = sites > 0 && b[c.want] === sites;
    const builderOk = c.wantBuilders === undefined || s.builders.length === c.wantBuilders;
    const ok = wantOk && builderOk;
    total++;
    if (!ok) failed++;
    console.log(
      `  ${ok ? '✅' : '❌'} ${c.name} ⇒ 期望 ${c.want}${c.wantBuilders !== undefined ? '／构建器 ' + c.wantBuilders : ''}，实测 ${JSON.stringify(b)}／构建器 ${s.builders.length}`,
    );
  }
  return { failed, total };
}

/**
 * 汇总判决 —— **真红**与**判不了**是两格，不许共用同一个计数：
 *
 * * 真红 = 「这一发确实没有这道门认的凭据」⇒ 阻断（退出码 1）；
 * * 判不了 = **尺子的盲区**（base 是运行时值／抽不出路径）⇒ 不阻断，
 *   但必须**说出来** —— 它是欠刀清单，不是「没问题」。
 *
 * ⚠️⚠️ 把 unknown 算进 bad ⇒ 「看不见」与「确实没带钥匙」逐字同形 ⇒
 * 真缺陷的读数被盲区噪声稀释（27 处判不了混进 1 处真红 ⇒ 读数变成「28」，
 * 而那 28 里没有一条能指出该改哪一行）⇒ ⇒ **通形:读数要分家，
 * 否则「有多少处没验成」这一格本身就成了噪声**。
 */
function summarize(wiring, desktop, rust) {
  // ⚠️ **构建器坏了也是真红**：那一行打印里写着 ❌，可旧版判决只数「站点」的红
  // ⇒ 一个坏构建器能打印红而退出 0 ⇒ 「闸说红、CI 说绿」同一形状。
  const builderRed = (rust.builders || []).filter((b) => !b.ok).length;
  const red = desktop.red.length + rust.red.length + builderRed;
  const unknown = desktop.unknown.length + rust.unknown.length;
  const lines = [];
  let exit = 0;
  if (wiring.mounted === false) {
    exit = 1;
    lines.push({ level: 'error', text: `❌ 这张面还没挂门（${wiring.reason}）⇒ 门一上会有 ${red} 处 401。` });
  } else if (red > 0) {
    exit = 1;
    lines.push({ level: 'error', text: `❌ ${red} 处打这张面的请求**确实**没有这道门认的凭据 ⇒ 门一上就会 401。` });
  } else {
    lines.push({ level: 'ok', text: '✅ 分母里每一处**能判**的调用点都带了这道门认的凭据。' });
  }
  if (unknown > 0) {
    lines.push({
      level: 'warn',
      text: `⚠️ 另有 ${unknown} 处**判不了**（base 是运行时值／路径抽不出）⇒ 这一格**没验成**，不是「没问题」；不阻断，欠刀照记。`,
    });
  }
  return { exit, red, unknown, lines };
}

function runSelfTest() {
  let failed = 0;
  let total = 0;

  // ⚠️ 分母搬到**门表**之后，判据源不再解析 Rust 源码 ⇒ 「测试段里的假 router」
  // 这一族风险**不存在了** ⇒ 那把旧尺子（源码解析 + `#[cfg(test)]` 截断）
  // 整条撤掉，连它的自检格一起撤。
  // 留着它 = 一把量不到任何真东西的尺子，而自检照样全绿 ⇒
  // **通形:尺子搬家，旧尺子要连它的自检一起撤，否则「绿」的含义悄悄变了。**
  // 新尺子的牙：夹具与真表**同一解析器**，坏行必须**自喊**（不静默吞掉）。
  {
    const bad = parsePolicyText('/models/providers GET read\n/models/providers BADGATE read\n');
    const t1 = bad.errors.length === 1 && bad.entries.length === 1;
    total++;
    if (!t1) failed++;
    console.log(`  ${t1 ? '✅' : '❌'} 门表坏行自喊（不静默吞）⇒ 期望 1 错／1 条，实测 ${bad.errors.length} 错／${bad.entries.length} 条`);
    const t2 = SELF_TEST_ENTRIES.some((e) => e.tailWildcard && e.method === null);
    total++;
    if (!t2) failed++;
    // ⚠️ 模板字符串里的反引号必须**转义** —— 不转义时这条打印被解析成
    // 「字符串 * 字符串 * 字符串」⇒ 输出是裸的 `NaN` ⇒ 这一格**没说话**
    // （断言照样跑，可读数是噪声）。通形:**自检的输出也是判据的一部分**。
    console.log(`  ${t2 ? '✅' : '❌'} 夹具里有「\`*\` 方法 + \`*\` 尾巴」那一行（旧尺子看不见的形状）⇒ 实测 ${t2 ? '有' : '没有'}`);
  }
  // ⚠️ **判决本身也要有牙**：把「判不了」算进阻断 ⇒ 读数 28 里没有一行能
  // 指出该改哪一处；把「判不了」干脆不报 ⇒ 盲区装绿。两条都要判。
  {
    // ⚠️ 夹具喂的是**行数组**，不是计数 —— 计数喂进去 `.length` 是 undefined，
    // 判决格自己就假红（尺子自己坏，而「坏」长得像「判红」）。
    const mounted = { mounted: true, reason: '' };
    const rows = (n) => Array.from({ length: n }, (_, i) => ({ n: i }));
    const v1 = summarize(mounted, { red: [], unknown: rows(5) }, { red: [], unknown: [] });
    const t3 = v1.exit === 0 && v1.red === 0 && v1.unknown === 5 &&
      v1.lines.some((l) => l.level === 'warn' && l.text.includes('没验成'));
    total++;
    if (!t3) failed++;
    console.log(`  ${t3 ? '✅' : '❌'} 判决分家：判不了 ⇒ 不阻断（EXIT 0）**但必须说出来**（那一格没验成）⇒ 实测 exit ${v1.exit}／红 ${v1.red}／判不了 ${v1.unknown}`);
    const v2 = summarize(mounted, { red: rows(2), unknown: rows(5) }, { red: rows(1), unknown: rows(3) });
    const t4 = v2.exit === 1 && v2.red === 3 && v2.unknown === 8;
    total++;
    if (!t4) failed++;
    console.log(`  ${t4 ? '✅' : '❌'} 真红必须阻断，且红／盲区各算各的 ⇒ 期望 exit 1／红 3／判不了 8，实测 exit ${v2.exit}／红 ${v2.red}／判不了 ${v2.unknown}`);
    const v3 = summarize({ mounted: false, reason: '门没挂' }, { red: rows(4), unknown: [] }, { red: [], unknown: [] });
    const t5 = v3.exit === 1 && v3.red === 4;
    total++;
    if (!t5) failed++;
    console.log(`  ${t5 ? '✅' : '❌'} 面没挂门时仍按真红阻断 ⇒ 期望 exit 1／红 4，实测 exit ${v3.exit}／红 ${v3.red}`);
  }
  for (const c of SELF_TEST_CASES) {
    const code = stripComments(c.code, { nested: false });
    const idx = code.indexOf('fetch(');
    let got = 'none';
    if (idx !== -1) {
      const callText = extractCall(code, idx);
      const urlText = firstArg(callText);
      // ⚠️ **顺序就是牙**：先归面（这发打的是大脑面还是别的进程），再判门。
      // 若先判门，`/v1/* * auto` 会把云端 provider 的 `/v1/models` 误收进
      // 大脑面 ⇒ 那一发被判成「该带钥匙」⇒ 假红。
      const { surface } = classifySurface(code, urlText);
      if (surface === 'NEURON') got = 'green';
      else if (surface === 'UNKNOWN') got = 'unknown';
      else {
        const p = clientPathPattern(urlText);
        if (!p) got = 'unknown';
        else {
          const call = doorOfCall(p, methodOf(callText), SELF_TEST_ENTRIES);
          if (call.door === 'closed') got = 'unlisted';
          else if (call.accepts === null) got = 'unknown';
          else if (call.accepts.length === 0) got = 'open';
          else got = canPassDoor(code, callText, call.accepts).ok ? 'green' : 'red';
        }
      }
    }
    const ok = got === c.want;
    total++;
    if (!ok) failed++;
    console.log(`  ${ok ? '✅' : '❌'} ${c.name} ⇒ 期望 ${c.want}，实测 ${got}`);
  }
  // ⚠️ **第三族客户端的自检是另一套形状**（Rust 的钥匙链三跳），
  // 与 TS 夹具共用同一个「恰好一条红」的口径 ⇒ 两边进同一个分母。
  const rust = runRustSelfTest();
  failed += rust.failed;
  total += rust.total;
  return { failed, total };
}

/* ------------------------------------------------------------------ *
 * 5. 主流程
 * ------------------------------------------------------------------ */

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return 0;
  }

  // `--telencephalon <path>`：把判据源指到别的 checkout
  // （反向验证时对着一个**历史 worktree** 跑）。
  const tIdx = args.indexOf('--telencephalon');
  if (tIdx !== -1 && args[tIdx + 1]) {
    TELENCEPHALON_DIR = resolve(process.cwd(), args[tIdx + 1]);
    TELENCEPHALON_SRC = resolve(TELENCEPHALON_DIR, 'src', 'api', 'providers.rs');
    DOOR_POLICY = resolve(TELENCEPHALON_DIR, 'src', 'api', 'door_policy.txt');
  }
  // `--desktop <path>`：把**被判定方**指到别的 checkout
  // （反向验证：对着「补头之前」的客户端跑 ⇒ 闸必须报红）。
  const dIdx = args.indexOf('--desktop');
  if (dIdx !== -1 && args[dIdx + 1]) {
    DESKTOP_SRC = resolve(process.cwd(), args[dIdx + 1]);
  }
  // `--tauri <path>`：把**第三族客户端（宿主腿）**指到别的 checkout
  // （反向验证：对着「拿掉 `.headers(brain_headers())` 的那一份」跑
  // ⇒ 闸必须报红；复原 ⇒ 逐字一致、退出码 0）。
  const rIdx = args.indexOf('--tauri');
  if (rIdx !== -1 && args[rIdx + 1]) {
    TAURI_SRC = resolve(process.cwd(), args[rIdx + 1]);
  }

  if (args.includes('--self-test')) {
    console.log('探测器自检 —— 判据本身会不会看错：');
    const st = runSelfTest();
    const failed = st.failed;
    if (failed > 0) {
      console.error(`\n❌ 自检没过（${failed} 条）⇒ 探测器坏了 ⇒ 退出码 2。`);
      return 2;
    }
    console.log('\n✅ 自检全过（' + (st.total - st.failed) + '/' + st.total + '）。');
    return 0;
  }
  let table;
  try {
    table = loadDoorTable();
  } catch (e) {
    console.error(`❌ 判据源不可用：${e.message}`);
    console.error('   ⇒ 「不知道」不等于「没问题」⇒ 退出码 2。');
    return 2;
  }
  const entries = table.entries;
  const wiring = parseWiring();

  console.log('大脑面 —— 客户端凭据判定闸');
  console.log(`  判据源（分母）: ${relative(REPO, DOOR_POLICY).replace(/\\/g, '/')}`);
  const doorTally = {};
  for (const e of entries) doorTally[e.door] = (doorTally[e.door] ?? 0) + 1;
  console.log(
    `  门表 ${entries.length} 行：` +
      Object.entries(doorTally).map(([d, n]) => `${DOOR_LABEL[d] ?? d} ${n}`).join(' ／ '),
  );
  if (args.includes('--doors')) {
    for (const e of entries) {
      const accepts = e.accepts === null ? '认不出来' : e.accepts.length === 0 ? '不收钥匙' : e.accepts.join(' 或 ');
      console.log(`    ${(e.method ?? '*').padEnd(6)} ${e.pattern.padEnd(46)} ${DOOR_LABEL[e.door] ?? e.door} — 认 ${accepts}`);
    }
  }
  console.log('');

  if (wiring.mounted === false) {
    console.error('  ⚠️⚠️⚠️ 这张面**现在没有门** —— ' + wiring.reason);
    console.error('     ⇒ 下面这份清单是「**门挂上之后**」会 401 的地方；');
    console.error('     ⇒ 而**现在**，这张面谁都能进（真机实测：读 200 / 写到了处理函数）。');
    console.error('');
  } else if (wiring.mounted === true) {
    console.log(`  ✅ 门**挂上了**：${wiring.reason}`);
  } else {
    console.log(`  ⚠️ 判不了门挂没挂：${wiring.reason}`);
  }
  console.log('');

  const desktop = scanClient(DESKTOP_SRC, entries);

  // ⚠️ 移动端这一腿**只报「提到了哪条完整路径」** —— 它的凭据判定是**另刀**
  // （Dart 那一侧的钥匙链形状与 TS/Rust 不同，不能借用同一把尺子）。
  // 只取**没有 `*`** 的行：带 `*` 的行（`/shadow/v1/*`）会把不相干的字符串
  // 一锅端 ⇒ 第一版扫出 26 条**全是误报**（同一课：分母形状决定读数形状）。
  const literalRoutes = [...new Set(entries.filter((r) => !r.pattern.includes('*')).map((r) => r.pattern))];
  const mobileHits = scanMobile(MOBILE_LIB, literalRoutes);

  console.log(`  桌面端: ${desktop.scanned} 个文件`);
  console.log(
    `    绿 ${desktop.green.length} / 红 ${desktop.red.length} / 判不了 ${desktop.unknown.length} / 未进门型表 ${desktop.unlisted.length}`,
  );
  console.log('');

  for (const h of desktop.green) {
    console.log(`  ✅ ${h.rel}:${h.line}  ${h.route}  — ${h.how}`);
  }
  for (const u of desktop.unknown) {
    console.log(`  ⚠️ ${u.rel}:${u.line}  ${u.route}  — 判不了：${u.why}`);
  }
  for (const r of desktop.red) {
    console.log(`  ❌ ${r.rel}:${r.line}  ${r.route}  — ${r.why}`);
    console.log(`       ⇒ 门一上，这一发就是 401。`);
  }
  // 「未进门型表」不是红：服务端对**表里没有的路由**是 fail-closed（默认关），
  // 「该不该进表」由 check-door-policy 判 ⇒ 照实列出来，不装绿也不判红。
  for (const u of desktop.unlisted) {
    console.log(`  ○ ${u.rel}:${u.line}  ${u.route}  — ${u.why}`);
  }
  console.log('');
  if (mobileHits.length > 0) {
    const byRoute = {};
    for (const m of mobileHits) byRoute[m.route] = (byRoute[m.route] ?? 0) + 1;
    console.log(`  移动端提到 ${Object.keys(byRoute).length} 条完整路径（共 ${mobileHits.length} 处）—— 凭据判定另刀，照实报告：`);
    for (const [route, n] of Object.entries(byRoute)) console.log(`     ${route}  ×${n}`);
  } else {
    console.log('  移动端: 0 处提到门表里的完整路径 ⇒ 这道门不会把手机锁在外面。');
  }
  console.log('');

  // ⚠️ **第三族客户端 —— Tauri 宿主腿（Rust）**。
  // 读不到 ⇒ 「判不了」⇒ 退出码 2：**那一族进不了分母时，这份闸对它
  // 是瞎的，而「瞎」不等于「绿」**（与「闸崩」不再与「闸判红」逐字同形
  // 同一课 —— 崩和判红必须长得不一样）。
  if (!existsSync(TAURI_SRC)) {
    console.error(`❌ 宿主腿源码不可读：${relative(REPO, TAURI_SRC)} ⇒ 第三族进不了分母 ⇒ 退出码 2。`);
    return 2;
  }
  const rust = scanRustHost(readRustSources(TAURI_SRC), entries);
  console.log(`  宿主腿（Rust）: ${rust.files} 个 .rs，钥匙构建器 ${rust.builders.length} 个`);
  console.log(
    `    绿 ${rust.green.length} / 红 ${rust.red.length} / 判不了 ${rust.unknown.length} / 别的面 ${rust.other.length} / 测试区 ${rust.test.length} / 未进门型表 ${rust.unlisted.length}`,
  );
  console.log('');
  for (const b of rust.builders) {
    console.log(`  ${b.ok ? '✅' : '❌'} ${b.rel}:${b.line}  构建器 ${b.name} → ${b.headers}${b.why ? ' — ' + b.why : ''}`);
  }
  for (const g of rust.green) {
    console.log(`  ✅ ${g.rel}:${g.line}  ${g.route}  — ${g.via}`);
  }
  for (const u of rust.unknown) {
    console.log(`  ⚠️ ${u.rel}:${u.line}  ${u.route}  — 判不了：${u.why}`);
  }
  for (const r of rust.red) {
    console.log(`  ❌ ${r.rel}:${r.line}  ${r.route}  — ${r.why}`);
    console.log(`       ⇒ 门一上，这一发就是 401。`);
  }
  // 「别的面」不是红：那一发打的是**别的进程**（opencode／内嵌预览），
  // 不是这张门 ⇒ 照实列出来，但不阻断 ⇒ 也不静默丢掉。
  for (const o of rust.other) {
    console.log(`  ○ ${o.rel}:${o.line}  ${o.route}  — ${o.why}`);
  }
  console.log('');

  const v = summarize(wiring, desktop, rust);
  for (const l of v.lines) {
    if (l.level === 'error') console.error(l.text);
    else console.log(l.text);
  }
  return v.exit;
}

// ⚠️ **直接跑才判** —— 被 import（探针／反向验证）时不自动跑、不 exit：
// 否则「拿真文件做反向验证」的探针会被这份闸的默认行为打断。
const SELF = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  process.exit(main());
}
