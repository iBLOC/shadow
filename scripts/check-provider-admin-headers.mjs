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
import { canPassDoor, scanRustHost, scanDartLeg, urlLiteralOf, classifyFace, literalHostOf, paramCallFace } from './lib/credentials.mjs';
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
// ⚠️ **第四族客户端 —— 移动端 Dart 腿**。这一腿的分母从 2026-11-30 才接进
// （此前只报「提到了哪条完整路径」，凭据判定是**另刀** ⇒ 手机那一侧的每一发
// 凭据**从没被量过** ⇒ 「另刀」就是「尺子看不见」的另一种写法）。
let MOBILE_SRC = join(REPO, 'shadow-mobile', 'lib');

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
 * 「别的面」这一桶存在的前提：**大脑面地址那个字面量**必须有**出处**。
 *
 * 真现场：`shadow-desktop/src/lib/endpointDefaults.ts` 里
 * `DEFAULT_TELEENCEPHALON_URL = 'http://127.0.0.1:60080'` ——
 * 桌面端默认打的那台端脑 ⇒ 「这一发的 host 等于它」才算「打大脑面」。
 *
 * ⚠️⚠️ 读不到／那一格不在 ⇒ **throw** ⇒ 退出码 2（「闸崩」不许与「闸判红」
 * 逐字同形 —— 与 Dart 腿同一口径）。不许猜一个默认地址：猜 ⇒ 假绿。
 */
function brainFaceLiteral(desktopSrc) {
  const p = resolve(desktopSrc, 'lib/endpointDefaults.ts');
  const raw = readFileSync(p, 'utf8');
  const m = /DEFAULT_TELEENCEPHALON_URL\s*=\s*['"`]([^'"`]+)['"`]/.exec(raw);
  if (!m) {
    throw new Error('endpointDefaults.ts 读到了，但没有 DEFAULT_TELEENCEPHALON_URL 那一格 ⇒ 「大脑面地址」没有出处，分母判不了');
  }
  const h = literalHostOf(m[1]);
  if (!h) throw new Error('DEFAULT_TELEENCEPHALON_URL 的值认不出 host：' + m[1]);
  return h;
}

/* ------------------------------------------------------------------ *
 * 3. 扫一个仓
 * ------------------------------------------------------------------ */

/**
 * 桌面 TS 腿**唯一**的判据：归面 → 判门 → 判钥匙。
 *
 * ⚠️⚠️ **四处盲区**（这一刀的病根，逐条钉住）：
 *   ① **URL 住在变量里**（`const url = ...; fetch(url, …)`）—— 旧尺子只看
 *      第一个参数的插值 ⇒ 那一发直接「URL 里没有 base 插值」⇒ 判不了；
 *   ② **base 是类字段**（`this.baseUrl = …`）／**base 是方法调用**
 *      （`${this.getBaseUrl()}…`）—— 旧尺子只找裸标识符的赋值；
 *   ③ **钥匙住在委托方法**（`headers: { ...this.headers, ...(await this.doorHeaders(m)) }`）
 *      —— 这一发的文本里没有凭据词元 ⇒ 只认词元的尺子报「必 401」⇒ **假红**；
 *   ④ **「别的面」没有桶** —— 打 neuron／外部 provider 的请求被塞进
 *      「判不了」桶 ⇒ 分母里混进「不该判」的发 ⇒ 读分母的人分不清
 *      「我看不见」与「它本来不归这道门」。
 * ⇒ ⇒ 所以：面追不到 ⇒ 「判不了」（自报）；面是别的进程 ⇒ 「别的面」（照实报告）。
 *
 * @returns bucket 之一：green / red / unknown / other / unlisted / open
 */
function judgeCall(code, callText, entries, brain, ctx, isUnifiedClient) {
  const method = methodOf(callText);
  const urlText = firstArg(callText);
  let lit = urlLiteralOf(code, urlText, ctx);
  // ⑫ 值住在**形参** ⇒ 实参住在**调用点**（真现场 ontologyClient 的 send<T>(url)）。
  // 裸标识符追不到赋值 ⇒ 它可能是所在函数的形参 ⇒ 同文件追该函数的调用点实参。
  if (lit === null) {
    const bare = /^([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(urlText.trim());
    if (bare) {
      const pf = paramCallFace(code, bare[1], brain, ctx, ctx && ctx.at);
      if (pf.lit) {
        lit = pf.lit;
      } else if (pf.face === 'other') {
        return { bucket: 'other', route: '(别的面) ' + urlText.slice(0, 40), how: pf.why + ' ⇒ 不受端脑门表管' };
      } else if (pf.face === 'brain') {
        return { bucket: 'unknown', route: '(路径认不出)', why: `面追到大脑（形参 ⟪${bare[1]}⟫ 经调用点实参）⇒ 路径是运行时值 ⇒ 静态判不了路由` };
      } else if (pf.why) {
        return { bucket: 'unknown', route: '(面认不出) ' + urlText.slice(0, 40), why: pf.why };
      }
    }
  }

  // ① 先归面 —— 顺序就是牙（`/v1/* * auto` 会把别的进程也吞进分母）。
  if (lit === null) {
    return {
      bucket: 'unknown',
      route: '(面认不出) ' + urlText.slice(0, 40),
      why: 'URL 不是字面量/模板 ⇒ 面追不到（可能是函数参数、Request 对象或运行时值）',
    };
  }
  const face = classifyFace(code, lit, brain, ctx);
  if (face.face === 'unknown') {
    return { bucket: 'unknown', route: '(面认不出) ' + urlText.slice(0, 40), why: face.why };
  }
  if (face.face === 'other') {
    return { bucket: 'other', route: '(别的面) ' + urlText.slice(0, 40), how: face.why + ' ⇒ 不受端脑门表管' };
  }

  // ② 判门
  const p = clientPathPattern(lit);
  if (!p) {
    return { bucket: 'unknown', route: '(路径认不出)', why: 'URL 的路径部分是运行时值 ⇒ 静态判不了路由' };
  }
  const call = doorOfCall(p, method, entries);
  const label = `${method} ${call.pattern}`;

  if (isUnifiedClient) {
    return { bucket: 'green', route: label, how: '走 telencephalonClient.request()（统一注入）' };
  }
  if (call.door === 'closed') {
    // ⚠️ **未进门型表** ⇒ 服务端**默认关**（fail-closed）⇒ 这一发「该不该进表」
    // 由 check-door-policy 判；这里照实报告，**不装绿也不判红**。
    return { bucket: 'unlisted', route: label, why: '未进门型表 ⇒ 服务端默认关；该不该进表由 check-door-policy 判' };
  }
  if (call.accepts === null) {
    return { bucket: 'unknown', route: label, why: `门 ${call.door} 认不出它认哪几把钥匙 ⇒ 判不了` };
  }
  if (call.accepts.length === 0) {
    // ⚠️ 「不受门管」与「带对了钥匙」是**两格**：把它算进 green 会让读数
    // 说不清「多少处真的验成了」⇒ 桶分家，判决仍不阻断。
    return { bucket: 'open', route: label, how: `${DOOR_LABEL.open} ⇒ 这一发不受门管` };
  }

  // ③ 判钥匙
  const cred = canPassDoor(code, callText, call.accepts);
  return cred.ok
    ? { bucket: 'green', route: label, door: call.door, how: cred.how }
    : { bucket: 'red', route: label, door: call.door, why: cred.how };
}

/**
 * @param {string} root 扫描根
 * @param {object[]} entries 权威门表条目（`lib/door-policy.mjs` 解析出的镜像）
 * @param {object} brain 大脑面地址的字面量出处（`{host, port}`）
 * @returns {{red, unknown, green, other, unlisted, scanned}}
 */
function scanClient(root, entries, brain) {
  const red = [];
  const unknown = [];
  const green = [];
  const other = [];
  const unlisted = [];
  let scanned = 0;

  const files = walk(root).filter((f) => /\.(ts|tsx)$/.test(f) && !/__tests__|\.test\.tsx?$/.test(f));

  // ⚠️ **面追不到 host，往往不是追不到，是跨文件**：
  // `useTelencephalonStore.getState().connection.baseUrl` 的真值住在
  // `stores/telencephalonStore.ts`，而那个又来自 `lib/endpointDefaults.ts`。
  // ⇒ 没有 codeMap ⇒ 「运行时真相」那一半永远进不了分母。
  const codeMap = new Map();
  const relOf = (f) => relative(REPO, f).replace(/\\/g, '/');
  for (const f of files) codeMap.set(relOf(f), stripComments(readFileSync(f, 'utf8'), { nested: false }));

  for (const f of files) {
    const rel = relOf(f);
    const code = codeMap.get(rel);
    const lineOf = makeLineIndex(code);
    scanned++;

    // 统一注入路径：`telencephalonClient.request()` 自己带那个头 ⇒ 豁免。
    const isUnifiedClient = /telencephalonClient\.ts$/.test(rel);

    let idx = -1;
    while ((idx = code.indexOf('fetch(', idx + 1)) !== -1) {
      const callText = extractCall(code, idx);
      const r = judgeCall(code, callText, entries, brain, { fileRel: rel, codeMap, at: idx }, isUnifiedClient);
      const line = lineOf(idx);
      if (r.bucket === 'red') red.push({ rel, line, ...r });
      else if (r.bucket === 'unknown') unknown.push({ rel, line, ...r });
      else if (r.bucket === 'other') other.push({ rel, line, ...r });
      else if (r.bucket === 'unlisted') unlisted.push({ rel, line, ...r });
      else green.push({ rel, line, ...r });
    }
  }
  return { red, unknown, green, other, unlisted, scanned };
}

/**
 * 移动端 Dart 腿的**真分母** —— 每一本 .dart 的原文交给
 * `scripts/lib/credentials.mjs::scanDartLeg`（注释剥掉／括号表／函数区间
 * 都在那把尺子里做 ⇒ 本文件不再重抄一份，重抄就会漂）。
 *
 * ⚠️ 旧版这一格只数「提到了哪条完整路径」 —— 那是**有没有调用**的判断，
 * 不是**带没带凭据**的判断 ⇒ ⇒ 「凭据判定另刀」四个字把手机那一侧
 * **49 发**的凭据判定挂了一年多，而闸照样报绿。
 * 通形：**尺子搬家时，旧尺子要连它那一格一起撤 —— 留着它，「绿」的含义
 * 就悄悄变了**（与「闸里有一条规则，但那条规则量的是旧口径」同一族）。
 */
function dartSources(root) {
  return walk(root)
    .filter((f) => f.endsWith('.dart'))
    .map((f) => ({ rel: relative(REPO, f).replace(/\\/g, '/'), raw: readFileSync(f, 'utf8') }));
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
  '# 移动端那一族的形状：auto 门按方法派生 / read 门',
  '/api/sessions/* * auto',
  '/v1/models * read',
  '# auto 按方法派生：真表里的 /v1/* 那一行（GET=读，POST=写）—— 叶区 TTS 腿现场',
  '/v1/audio/speech * auto',
  '# 真现场形状：插值**粘在字面段尾巴**（`/hippocampus${endpoint}`）⇒ 这一行必须匹配得上，',
  '# 否则「服务端有门、尺子看不见」（牙在 concreteize 的 glued 分支）',
  '/hippocampus/* * auto',
].join('\n');

const SELF_TEST_ENTRIES = parsePolicyText(SELF_TEST_POLICY).entries;

/**
 * ⚠️⚠️ **夹具必须抄真现场的「跨文件形状」，不抄省事形状**。
 *
 * 真代码里大脑地址**从来不在本文件**：
 *   `lib/endpointDefaults.ts` 写死字面量 → `lib/platform.ts` 的 `prefrontalUrl()`
 *   → `stores/telencephalonStore.ts` 的 `connection.baseUrl` → 页面里的
 *   `useTelencephalonStore((s) => s.connection.baseUrl)`。
 * 旧版夹具写 `const API_BASE = prefrontalUrl();` 而**没有** `prefrontalUrl` 的定义
 * ⇒ 旧尺子只靠「路径里有 `/models/providers` 这一串」认面 ⇒ 它**从不追 base**
 * ⇒ ⇒ base 是别的进程、URL 住在变量、钥匙住在委托方法 —— 三族形状**进不了自检**
 * ⇒ 自检全绿而尺子对真代码失明（「夹具抄假设不抄真回包形状」同一课，
 * 这一刀把它搬到**判据源**这一侧）。
 *
 * ⇒ ⇒ 新夹具：每一发都带**真形状的四跳**（字面量／类字段／方法调用／选择器／委托）。
 */
const SELF_TEST_BRAIN = literalHostOf('http://127.0.0.1:60080');
const SELF_TEST_MODULES = new Map([
  ['endpointDefaults.ts',
    "export const DEFAULT_TELEENCEPHALON_URL = 'http://127.0.0.1:60080';\n" +
    "export function buildTimeTelencephalonUrl(): string | null {\n" +
    "  return null;\n" +
    "}\n"],
  ['platform.ts',
    "import { buildTimeTelencephalonUrl, DEFAULT_TELEENCEPHALON_URL } from './endpointDefaults';\n" +
    "export function prefrontalUrl(): string {\n" +
    "  return buildTimeTelencephalonUrl() ?? DEFAULT_TELEENCEPHALON_URL;\n" +
    "}\n" +
    "export function neuronUrl(): string {\n" +
    "  return 'http://127.0.0.1:8085';\n" +
    "}\n"],
  ['telencephalonStore.ts',
    "import { DEFAULT_TELEENCEPHALON_URL } from './endpointDefaults';\n" +
    "const DEFAULT_BASE_URL = DEFAULT_TELEENCEPHALON_URL;\n" +
    "export const useTelencephalonStore = {\n" +
    "  getState: () => ({ connection: { baseUrl: DEFAULT_BASE_URL } }),\n" +
    "};\n"],
  ['telencephalonClient.ts',
    "import { DEFAULT_TELEENCEPHALON_URL } from './endpointDefaults';\n" +
    "export const telencephalonClient = {\n" +
    "  getBaseUrl(): string {\n" +
    "    return DEFAULT_TELEENCEPHALON_URL;\n" +
    "  },\n" +
    "};\n"],
  // ⚠️ 真现场的**目录形状**：`components/business/X/X.tsx` 写
  // `from '../../stores/telencephalonStore'`，而那一格又来自 `../../lib/endpointDefaults`
  // ⇒ 夹具若不复刻「嵌套 + `../`」，尺子对真代码失明（与「夹具抄假设不抄真形状」同一课）。
  ['components/stores/telencephalonStore.ts',
    "import { DEFAULT_TELEENCEPHALON_URL } from '../../lib/endpointDefaults';\n" +
    "const DEFAULT_BASE_URL = DEFAULT_TELEENCEPHALON_URL;\n" +
    "export const useTelencephalonStore = {\n" +
    "  getState: () => ({ connection: { baseUrl: DEFAULT_BASE_URL } }),\n" +
    "};\n"],
  ['lib/endpointDefaults.ts',
    "export const DEFAULT_TELEENCEPHALON_URL = 'http://127.0.0.1:60080';\n"],
  // ⚠️ 真现场每一行结尾是 **`\r\n`**。这一格**故意**用 CRLF 写：
  // 若夹具只用 `\n`，「行尾那个裸 `\r`」那一站永远进不了自检
  // ⇒ 尺子在 Windows 上对真代码失明（「夹具抄假设不抄真形状」同一课）。
  // ⚠️ 逗号后面那个**空格**也故意：`baseUrl: X, \r\n` ⇒ 表达式尾巴是 `X, `
  // ⇒ 「先剥逗号再 trim」剥不掉（逗号后面是空格）⇒ 这一格钉的是
  // **「先 trim 再剥逗号」**那一站 —— 退它 ⇒ 恰好这一格红。
  // ⚠️ 另一站（「`\r` 也算行尾」）**单退没有牙**：先剥逗号那站替它站岗 ⇒ 自检照绿；
  // 两站都退才见牙 —— 真扫描里恰好 5 行转回「判不了」。
  // ⇒ 通形:**冗余修复的牙要成对退** —— 只退一站的负控测不出备份那一站。
  ['stores/crlfStore.ts',
    "import { DEFAULT_TELEENCEPHALON_URL } from '../lib/endpointDefaults';\r\n" +
    "export const useCrlfStore = {\r\n" +
    "  getState: () => ({\r\n" +
    "    connection: {\r\n" +
    "      baseUrl: DEFAULT_TELEENCEPHALON_URL, \r\n" +
    "      apiKey: '',\r\n" +
    "    },\r\n" +
    "  }),\r\n" +
    "};\r\n"],
]);
const SELF_TEST_PRELUDE =
  "import { prefrontalUrl, neuronUrl } from './platform';\n" +
  "import { telencephalonClient } from './telencephalonClient';\n" +
  "import { useTelencephalonStore } from './telencephalonStore';\n";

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
    name: '⚠️ neuron 面 ⇒ 「别的面」桶（旧尺子把它塞进「判不了」⇒ 分母混进不该判的发）',
    code: "const NEURON_BASE = neuronUrl();\nawait fetch(`${NEURON_BASE}/models/providers`);",
    want: 'other',
  },
  {
    name: '注释里提到这条路由 ⇒ 不算命中',
    code: "const API_BASE = prefrontalUrl();\n// 以前这里打 ${API_BASE}/models/providers\nconst x = 1;",
    want: 'none',
  },
  {
    // ⚠️ 权威门表里有 `/v1/* * auto` ⇒ ⇒ 若**先**查门再归面，这一发会被收进分母
    // ⇒ 假红。旧版分母只有 providers 那一族，所以「先归面」这一跳**从未被判过**。
    name: '⚠️ 顺序就是牙：neuron 面的 `/v1/models` 归「别的面」⇒ 不被 `/v1/* auto` 误收进分母（若先判门，这一发会被判成「该带钥匙」⇒ 假红）',
    code: "const NEURON_BASE = neuronUrl();\nawait fetch(`${NEURON_BASE}/v1/models?engine=llm`);",
    want: 'other',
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
    name: '⚠️ **先归面再判门**：neuron 面上的 `/v1/agents/x` 归「别的面」⇒ 分母里没有这一发（若顺序反了，`/v1/* auto` 会把它误收 ⇒ 假红）',
    code: "const NEURON_BASE = neuronUrl();\nawait fetch(`${NEURON_BASE}/v1/agents/t1`);",
    want: 'other',
  },

  /* ---- 桌面端 TS 腿的**四处盲区**（这一刀要判住的那四格，每格一道负控） ---- */
  {
    name: '⚠️ 盲区①：URL 住在**上一条语句的变量**里（fetch(url)）+ 带钥匙 ⇒ 绿（旧尺子：url 不是模板 ⇒ 「判不了」⇒ 分母虚高）',
    code: "const API_BASE = prefrontalUrl();\nconst url = `${API_BASE}/models/providers`;\nawait fetch(url, { headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: '⚠️ 盲区①的负控：同一个变量 URL + 没带钥匙 ⇒ 红（追到变量 ≠ 放过这一发）',
    code: "const API_BASE = prefrontalUrl();\nconst url = `${API_BASE}/models/providers`;\nawait fetch(url);",
    want: 'red',
  },
  {
    name: '⚠️ 盲区①的另一支：URL 是 **Request 对象** ⇒ 「判不了」（追不到就不猜，自报盲区）',
    code: "const API_BASE = prefrontalUrl();\nconst req = new Request(`${API_BASE}/models/providers`);\nawait fetch(req);",
    want: 'unknown',
  },
  {
    name: '⚠️ 盲区②：base 是**类字段**（this.baseUrl = …）⇒ 没带钥匙 ⇒ 红（findAssignment 只认 const|let|var ⇒ 旧尺子**结构性**看不见这一族）',
    code: "class Svc {\n  baseUrl: string;\n  constructor() { this.baseUrl = prefrontalUrl(); }\n  run() { return fetch(`${this.baseUrl}/models/providers`); }\n}",
    want: 'red',
  },
  {
    name: '⚠️ 盲区②的正控：同一个类字段 + 带 adminHeaders() ⇒ 绿',
    code: "class Svc {\n  baseUrl: string;\n  constructor() { this.baseUrl = prefrontalUrl(); }\n  run() { return fetch(`${this.baseUrl}/models/providers`, { headers: await adminHeaders() }); }\n}",
    want: 'green',
  },
  {
    name: '⚠️ 盲区③：base 是**方法调用**（this.getBaseUrl()）＋ 插值**粘在字面段尾巴**（真现场 hippocampusClient.ts:117）⇒ 红（牙在 concreteize 的 glued 分支：坏掉 ⇒ 路径变成 `hippocampus{}` ⇒ 门表里的 `/hippocampus/*` 白写 ⇒ 这一发被判「未进门型表」）',
    code: "class Svc {\n  private getBaseUrl(): string {\n    return useTelencephalonStore.getState().connection.baseUrl || prefrontalUrl();\n  }\n  run(endpoint: string) {\n    const url = `${this.getBaseUrl()}/hippocampus${endpoint}`;\n    return fetch(url, { method: 'POST' });\n  }\n}",
    want: 'red',
  },
  {
    name: '⚠️ 盲区③的正控：同一条路 + 走**委托钥匙构建器** ⇒ 绿（真现场 hippocampusClient.ts:122／documentsClient.ts:296 的形状）',
    code: "class Svc {\n  private getBaseUrl(): string { return prefrontalUrl(); }\n  private doorHeaders(): Promise<Record<string, string>> {\n    return readDoorHeaders(useTelencephalonStore.getState().connection.apiKey);\n  }\n  run(endpoint: string) {\n    const url = `${this.getBaseUrl()}/hippocampus${endpoint}`;\n    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await this.doorHeaders()) } });\n  }\n}",
    want: 'green',
  },
  {
    name: '⚠️ 盲区④的负控：钥匙住在委托方法里，但**委托体里只有 Content-Type** ⇒ 红（「住在委托方法」≠「递了钥匙」）',
    code: "const API_BASE = prefrontalUrl();\nclass Svc {\n  private doorHeaders(): Record<string, string> { return { 'Content-Type': 'application/json' }; }\n  run() { return fetch(`${API_BASE}/models/providers`, { method: 'POST', headers: { ...(await this.doorHeaders()) } }); }\n}",
    want: 'red',
  },
  {
    name: '⚠️ 盲区⑤：打**外部 provider**（huggingface.co）⇒ 「别的面」桶（旧尺子把它塞进「判不了」⇒ 分母混进不该判的发 ⇒ 读分母的人分不清「我看不见」与「它不归这道门」）',
    code: "await fetch('https://huggingface.co/api/models?search=x', { headers: { Authorization: `Bearer ${hfToken}` } });",
    want: 'other',
  },
  {
    name: '⚠️ 盲区⑤的另一支：**内联字节**（data:  URI）不是网络面 ⇒ 「别的面」（旧尺子：面认不出 ⇒ 进「判不了」桶）',
    code: "await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABC');",
    want: 'other',
  },
  {
    name: '⚠️ 盲区⑤的 peer 支（订正）：局域网那台**别的机器**上的端脑 ⇒ **同一张面、同一套门** ⇒ 照样判（写死 peer host 不是「看不见」的理由）',
    code: "await fetch('http://10.0.0.9:60080/models/providers', { method: 'POST' });",
    want: 'red',
  },
  {
    name: '⚠️ 盲区⑤的 peer 支的另一格：peer host ＋ **不是大脑那个端口**（前额叶 8082）⇒ 「别的面」（端口这一格决定面，不是 host 是不是回环）',
    code: "await fetch('http://10.0.0.9:8082/api/agents', { method: 'POST' });",
    want: 'other',
  },
  {
    name: '⚠️ 路径**全是运行时值**（`${API_BASE}${path}`）⇒ 「判不了」（自报，不装绿也不判红）',
    code: "const API_BASE = prefrontalUrl();\nconst path = runtimePath();\nawait fetch(`${API_BASE}${path}`);",
    want: 'unknown',
  },
  {
    name: '⚠️ 盲区⑥（这一刀新钉）：**嵌套目录里的 `../` import** 必须归一 —— 真现场每一本桌面端文件都写 ' +
      "`from '../../stores/telencephalonStore'`；旧版只把 spec 接在目录后面 ⇒ key 变成 " +
      "`…/AddProviderModal/../../stores/…` ⇒ 查不到 ⇒ 整族「假判不了」（尺子钝，不是代码坏）",
    fileRel: 'components/business/AddProviderModal/AddProviderModal.tsx',
    prelude: "import { useTelencephalonStore } from '../../stores/telencephalonStore';\n",
    code: "const baseUrl = useTelencephalonStore((s) => s.connection.baseUrl);\n" +
      "await fetch(`${baseUrl}/models/providers`, { method: 'POST', headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: '⚠️ 盲区⑥的另一格（同一形状的**反证**）：归一后那一格**真找不到** ⇒ 诚实的读数是「判不了」，不是「没递钥匙」',
    fileRel: 'components/business/AddProviderModal/AddProviderModal.tsx',
    prelude: "import { useTelencephalonStore } from '../../store/telencephalonStore';\n",
    code: "const baseUrl = useTelencephalonStore((s) => s.connection.baseUrl);\n" +
      "await fetch(`${baseUrl}/models/providers`, { method: 'POST' });",
    want: 'unknown',
  },
  {
    name: '⚠️ 盲区⑦（这一刀新钉）：**CRLF 行尾的逗号** —— 真文件每一行结尾是 `\\r\\n`；' +
      '旧版先剥逗号再 trim ⇒ 切出来的尾巴是 `DEFAULT_TELEENCEPHALON_URL,\\r` ⇒ 逗号剥不掉 ⇒ ' +
      '「形状认不出」⇒ 对象字面量里的 base **整族**假判不了（Windows 独有的盲区）',
    fileRel: 'pages/CrlfProbePage.tsx',
    prelude: "import { useCrlfStore } from '../stores/crlfStore';\n",
    code: "const baseUrl = useCrlfStore.getState().connection.baseUrl;\n" +
      "await fetch(`${baseUrl}/models/providers`, { method: 'POST', headers: await adminHeaders() });",
    want: 'green',
  },
  {
    name: '⚠️ 盲区⑧（补三十三新钉）：base 的 return **整段裹在括号里**（真现场 documentsClient.ts:118／hippocampusClient.ts:117 的形状）⇒ 绿（那一站曾因 `balanced(e, 0, …)` 传参错位**从未生效** ⇒ 真现场四发恒「表达式形状认不出：(」；退它 ⇒ 恰好这一格红）',
    code: "class ParenClient {\n  private getBaseUrl(): string {\n    return (\n      useTelencephalonStore.getState().connection.baseUrl || prefrontalUrl()\n    );\n  }\n  run() {\n    const url = `${this.getBaseUrl()}/models/providers`;\n    return fetch(url, { headers: await adminHeaders() });\n  }\n}",
    want: 'green',
  },
  {
    name: '⚠️ 盲区⑨（补三十三新钉）：URL 变量的右边是**函数调用**（真现场 modelDownloadService.ts:187 `const url = getModelDownloadUrl(model)`）⇒ 「别的面」（函数 return 里的模板写死外部 host；旧尺子：右边不是字面量 ⇒ 那一发「URL 不是字面量/模板」失明；退追链那一站 ⇒ 恰好这一格红）',
    code: "const HF_MIRROR = 'https://huggingface.co';\nfunction modelUrl(repo: string): string {\n  return `${HF_MIRROR}/${repo}/resolve/main`;\n}\nconst url = modelUrl('x/y');\nawait fetch(url, { headers: { Authorization: `Bearer ${hfToken}` } });",
    want: 'other',
  },
  {
    name: '⚠️ 盲区⑩（补三十三新钉）：`getBaseUrl()` 是 **early-return** 形状（真现场 prefrontalClient.ts:330-335 —— 守卫支 `if (this.overrideBaseUrl) return …` 的值由调用方决定）⇒ 绿（每一支 return 都追、按分支同一规则合并；旧尺子只看第一个 return ⇒ 「每一支都追不到 host」假判不了；退成只看第一支 ⇒ 恰好这一格红）',
    code: "class MRClient {\n  private overrideBaseUrl?: string;\n  constructor(baseUrl?: string) {\n    this.overrideBaseUrl = baseUrl;\n  }\n  private getBaseUrl(): string {\n    if (this.overrideBaseUrl) return this.overrideBaseUrl;\n    return useTelencephalonStore.getState().connection.baseUrl;\n  }\n  run() {\n    const url = `${this.getBaseUrl()}/models/providers`;\n    return fetch(url, { headers: await adminHeaders() });\n  }\n}",
    want: 'green',
  },
  {
    name: '⚠️ 盲区⑪（补三十四新钉）：**模板字符串里的 `//`** 不是注释（真现场 discoveryClient.ts:80 `http://${host}:${port}/health` 的模板——旧版不认反引号 ⇒ URL 从 `//` 起整行被当注释抹掉 ⇒ 尺子看见半个 URL 还说「不是字面量」；同一行模板后面的代码也被抹 ⇒ 那一发整个失明）⇒ 写全 host 的模板 URL 照常判（POST＋只带影子锁 ⇒ 红；退模板那一站 ⇒ 恰好这一格红）',
    code: "await fetch(`http://127.0.0.1:60080/models/providers`, { method: 'POST', headers: { 'X-Shadow-Key': key } });",
    want: 'red',
  },
  {
    name: '⚠️ 盲区⑫（补三十五新钉）：URL 住在**形参**里 ⇒ 实参住在**调用点**（真现场 ontologyClient.ts:274 `send<T>(url)`／weatherClient 的 fetchImpl 包装）⇒ 调用点写全外部 host ⇒ 「别的面」（旧尺子：只说「URL 不是字面量/模板」；退形参那一站 ⇒ 恰好这一格红）',
    code: "class W {\n  private fetchJson(url: string): Promise<unknown> {\n    return fetch(url);\n  }\n  run(): Promise<unknown> {\n    return this.fetchJson(`https://api.example-weather.com/v1/forecast?x=1`);\n  }\n}",
    want: 'other',
  },
  {
    name: '⚠️ 盲区⑫的正控：同一形状、调用点写**大脑面**模板＋带钥匙 ⇒ 绿（各调用点字面量一致 ⇒ lit 透传、门表照判；退形参那一站 ⇒ 恰好这一格红）',
    code: "class B {\n  private send(url: string): Promise<unknown> {\n    return fetch(url, { headers: await adminHeaders() });\n  }\n  run(): Promise<unknown> {\n    const BASE = 'http://127.0.0.1:60080';\n    return this.send(`${BASE}/models/providers`);\n  }\n}",
    want: 'green',
  },
  {
    name: '⚠️ 盲区⑫的另一格：形参的函数**本文件里没有调用方** ⇒ 「判不了」并说「没有调用方」（不许猜面——跨文件调用点在这一站之外 ⇒ 只 claim 量过的；真现场 certificateStore.ts:38 requestCertificate 那一族）',
    code: "class D {\n  private orphan(url: string): Promise<unknown> {\n    return fetch(url);\n  }\n}",
    want: 'unknown',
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

/**
 * **第四族客户端（移动端 Dart 腿）的自检 —— 变异有牙**。
 *
 * ⚠️ 为什么这一族需要自己的夹具：Dart 的语法形状与 TS/Rust 都不同 ——
 * 集合字面量里的**条件条目没有花括号**、`http.Request('POST', uri)` 这一族
 * 的钥匙挂在**下一跳**（`request.headers.addAll(…)`）、构建器可以住在
 * **另一个文件**、同名构建器可以有多份。每一处都是「尺子看不见」的洞，
 * 而**看不见**长得像**没问题**。
 *
 * ⇒ 每一格都有一条正控 ＋ 一条变异：恒挂⇒绿／塞空串⇒红／条件递⇒⚠️／
 * 追不到⇒判不了／多份同名⇒不许猜⇒判不了／外部 host⇒别的面。
 */
const DART_SELF_TEST_CASES = [
  {
    name: 'D1 真现场探活形状：打 **open 门**的 agent card ⇒ 绿（这一发不受门管）',
    files: [`Future<void> probePeer(String url) async {
  final r = await _client.get(Uri.parse('$url/.well-known/agent.json'));
  print(r.statusCode);
}`],
    want: 'green',
  },
  {
    name: 'D2 回环 host ＋ 根本没带 headers ⇒ 红（门一上必 401）',
    files: [`Future<void> load() async {
  final r = await _http.get('http://127.0.0.1:60080/models/providers');
  print(r.statusCode);
}`],
    want: 'red',
  },
  {
    name: 'D3 写死外部 host（天气 API）⇒ ○ 别的面 ⇒ 不误伤分母',
    files: [`Future<void> weather() async {
  final r = await _http.get('https://wttr.in/Beijing?format=j1');
  print(r.body);
}`],
    want: 'other',
  },
  {
    name: 'D4 inline map 恒挂 admin ⇒ 绿',
    files: [`Future<void> create() async {
  await _http.post('http://127.0.0.1:60080/models/providers',
      headers: {'Content-Type': 'application/json', 'X-Admin-Token': adminToken()});
}`],
    want: 'green',
  },
  {
    name: 'D5 写门上只递 shadow key ⇒ 红（那道门只认 admin）',
    files: [`Future<void> create() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: {'X-Shadow-Key': key});
}`],
    want: 'red',
  },
  {
    name: 'D6 ⚠️ 钥匙挂在条件里 ⇒ 「条件递」：不判红，也不许算绿（旧版把这一格读成恒挂）',
    files: [`Map<String, String> _doorHeaders() {
  final h = <String, String>{};
  if (token != null) h['X-Shadow-Key'] = token;
  return h;
}

Future<void> load() async {
  await _http.get('http://127.0.0.1:60080/v1/models', headers: _doorHeaders());
}`],
    want: 'conditional',
    wantBuilders: 1,
    wantBrokenBuilders: 0,
  },
  {
    name: 'D7 ❌ 构建器塞**空串字面量** ⇒ 真红（空串与空串 ct_eq 相等 ⇒ 门被骗开）＋ 构建器报 ❌',
    files: [`Map<String, String> _doorHeaders() {
  return {'X-Admin-Token': ''};
}

Future<void> create() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: _doorHeaders());
}`],
    want: 'red',
    wantBuilders: 1,
    wantBrokenBuilders: 1,
  },
  {
    name: 'D8 表外构建器（名字不在词元表）⇒ 真追真值 ⇒ 绿（只认表 ⇒ 假红）',
    files: [`Map<String, String> doorHeaders() => {'X-Admin-Token': adminToken()};

Future<void> run() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: doorHeaders());
}`],
    want: 'green',
    wantBuilders: 1,
  },
  {
    name: 'D9 headers 递一个**追不到定义**的函数 ⇒ 判不了（旧版读成「没递任何头」＝假红）',
    files: [`Future<void> run() async {
  await _http.get('http://127.0.0.1:60080/v1/models', headers: mysteryHeaders());
}`],
    want: 'unknown',
  },
  {
    name: 'D10 同名构建器**两份**、调用文件没有本地定义 ⇒ 不许猜哪一份 ⇒ 判不了',
    files: [`Future<void> run() async {
  await _http.get('http://127.0.0.1:60080/v1/models', headers: _headers());
}`,
      `Map<String, String> _headers() => {'X-Admin-Token': a()};`,
      `Map<String, String> _headers() => {'X-Shadow-Key': b()};`],
    want: 'unknown',
  },
  {
    name: 'D11 同名两份但**每一处都在自己文件里有定义** ⇒ 读自己那份 ⇒ 判得住（不许把「多份」写成盲区）',
    files: [`Map<String, String> _headers() => {'X-Admin-Token': a()};

Future<void> run() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: _headers());
}`,
      `Map<String, String> _headers() => {'X-Admin-Token': c()};

Future<void> run2() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: _headers());
}`],
    want: 'green',
    wantSafe: true,
  },
  {
    name: 'D12 helper 形状：**路径住在调用点、钥匙住在构建器** ⇒ 逐调用点判 ⇒ 绿',
    files: [`class Api {
  Map<String, String> _auth() => {'X-Admin-Token': adminToken()};

  Future<void> request(String path) async {
    final r = await _http.post('\${base}$path', headers: _auth());
    print(r.statusCode);
  }

  void run() {
    request('/models/providers');
  }
}`],
    want: 'green',
    wantBuilders: 1,
  },
  {
    name: 'D13 helper 的构建器不带凭据 ⇒ 红（路径能判、钥匙那一格不能漏）',
    files: [`class Api {
  Map<String, String> _auth() => {'Content-Type': 'application/json'};

  Future<void> request(String path) async {
    final r = await _http.post('\${base}$path', headers: _auth());
    print(r.statusCode);
  }

  void run() {
    request('/models/providers');
  }
}`],
    want: 'red',
  },
  {
    name: 'D14 helper 调用点的路径是运行时值 ⇒ 判不了（照实说，不静默丢）',
    files: [`class Api {
  Map<String, String> _auth() => {'X-Admin-Token': adminToken()};

  Future<void> request(String path) async {
    final r = await _http.post('\${base}$path', headers: _auth());
    print(r.statusCode);
  }

  void run(String route) {
    request(route);
  }
}`],
    want: 'unknown',
  },
  {
    name: 'D15 `auto` 门上的 POST ⇒ 按方法派生成**写门** ⇒ 只带 shadow ⇒ 红',
    files: [`Future<void> send(String id) async {
  await _http.post('http://127.0.0.1:60080/api/sessions/$id/export', headers: {'X-Shadow-Key': key});
}`],
    want: 'red',
  },
  {
    name: 'D16 路径没进门型表 ⇒ ○（服务端默认关；该不该进表由 check-door-policy 判）',
    files: [`Future<void> ocr() async {
  await _http.post('http://127.0.0.1:60080/api/ontology/triples', headers: {'X-Admin-Token': adminToken()});
}`],
    want: 'unlisted',
  },
  {
    name: 'D17 构建器住在**另一个文件** ⇒ 有跨文件索引才真判得住 ⇒ 绿（旧版只能「判不了」）',
    files: [`Future<void> run() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: brainHeaders());
}`,
      `Map<String, String> brainHeaders() => {'X-Admin-Token': adminToken()};`],
    want: 'green',
    wantBuilders: 1,
  },
  {
    name: "D18 `http.Request('POST', uri)` ＋ `headers.addAll(…)` ⇒ 钥匙挂在**下一跳**这一族也要认",
    files: [`Future<void> send() async {
  final request = http.Request('POST', Uri.parse('http://127.0.0.1:60080/models/providers'));
  request.headers.addAll({'X-Admin-Token': adminToken()});
  final r = await request;
  print(r.statusCode);
}`],
    want: 'green',
  },
  {
    name: 'D19 内联 map 塞**空串字面量** ⇒ 真红（旧版只看头名 ⇒ 假绿）',
    files: [`Future<void> create() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: {'X-Admin-Token': ''});
}`],
    want: 'red',
  },
  {
    name: 'D20 构建器**转手**给另一份构建器 ⇒ 递归追真值 ⇒ 绿（不递归 ⇒ 假红）',
    files: [`class Api {
  Map<String, String> headers() => {..._auth()};
  Map<String, String> _auth() => {'X-Admin-Token': adminToken()};

  Future<void> run() async {
    await _http.post('http://127.0.0.1:60080/models/providers', headers: headers());
  }
}`],
    want: 'green',
    wantBuilders: 1,
    wantBrokenBuilders: 0,
  },
  {
    name: 'D21 同一构建器：一把恒挂真值 ＋ 一把挂在条件里 ⇒ 绿（恒挂那一把过门），不许因「有一把条件」判成坏构建器',
    files: [`Map<String, String> _doorHeaders() {
  final h = <String, String>{};
  h['X-Shadow-Key'] = key();
  if (admin != null) h['X-Admin-Token'] = admin;
  return h;
}

Future<void> load() async {
  await _http.get('http://127.0.0.1:60080/v1/models', headers: _doorHeaders());
}`],
    want: 'green',
    wantBuilders: 1,
    wantBrokenBuilders: 0,
  },
  {
    // ⚠️ 空串的另一族形状：不是字面量，而是**拿不到时的兜底**。
    // `verify_admin_token` 的 `ct_eq` 对「空」与「空」相等 ⇒ 两种都把门骗开；
    // 只看字面量 ⇒ 这一族从尺子底下溜走（假绿）。
    name: 'D22 构建器赋值 `?? \'\'` 兜底 ⇒ 真红（只认字面量 ⇒ 假绿）',
    files: [`Map<String, String> _doorHeaders() {
  final h = <String, String>{};
  h['X-Admin-Token'] = brainToken ?? '';
  return h;
}

Future<void> run() async {
  await _http.post('http://127.0.0.1:60080/models/providers', headers: _doorHeaders());
}`],
    want: 'red',
    wantBuilders: 1,
    wantBrokenBuilders: 1,
  },
  {
    name: 'D23 内联 map 里 `?: \'\'` 兜底 ⇒ 真红（同一族，另一形状）',
    files: [`Future<void> run() async {
  await _http.post('http://127.0.0.1:60080/models/providers',
      headers: {'X-Admin-Token': token ?: ''});
}`],
    want: 'red',
  },
  {
    // 这一格钉的是**顺序**：真钥匙挂在条件里、空串恒挂 ⇒
    // 若「条件递」先判，这一发读成 ⚠️（照实报告不阻断）⇒ 空串失明。
    name: 'D24 一把条件递的真钥匙 ＋ 一把恒挂的空串 ⇒ 真红（空串先判，不许被「条件递」掩盖）',
    files: [`Map<String, String> _doorHeaders() {
  final h = <String, String>{};
  if (key != null) h['X-Shadow-Key'] = key;
  h['X-Admin-Token'] = token ?? '';
  return h;
}

Future<void> load() async {
  await _http.get('http://127.0.0.1:60080/v1/models', headers: _doorHeaders());
}`],
    want: 'red',
    wantBuilders: 1,
    wantBrokenBuilders: 1,
  },
  {
    // 这一格钉的是**作用域**：`$url` 是 probePeer 的参数（运行时值），
    // 而同名 `url` 住在另一个函数里 ⇒ 追它 ⇒ 路由读成另一条真路由。
    name: 'D25 同名变量住在另一个函数 ⇒ 不许串值（参数不是常量）',
    files: [`Future<void> probePeer(String url) async {
  await _client.get('$url/.well-known/agent.json');
}

void discover() {
  final url = 'http://127.0.0.1:60080/models/providers';
  print(url);
}`],
    want: 'green',
  },
  {
    // 两格合钉：① **带类型参数的方法**（`_send<T>(…)`）必须进函数表，
    // 否则 helper 进不了表 ⇒ 它的调用点整族逃出分母；
    // ② 路由那一格的 **method 来自调用点的字面量**（POST），不是 helper
    // 内部那一发的 GET ⇒ 门判成 admin 而不是 read。
    name: 'D26 带类型参数的 helper ＋ 调用点的 method 字面量 ⇒ 逐点判门',
    files: [`Future<T> _send<T>(String method, String path) async {
  final uri = Uri.parse('http://127.0.0.1:60080$path');
  if (method == 'GET') return _http.get(uri, headers: {'X-Shadow-Key': key});
  return _http.post(uri, headers: {'X-Shadow-Key': key});
}

Future<void> create() async {
  await _send('POST', '/api/sessions/new');
}`],
    want: 'red',
  },
  {
    // 「先归面，再判门」 —— 面那一格在 **helper 调用点这一跳**也要判：
    // 地址住在局部变量的表达式里（`Uri.parse(kBase).replace(queryParameters: …)`），
    // 只认字面量的尺子看不见写死的外部 host ⇒ 第三方 API 逃进大脑分母。
    name: 'D27 helper 调用点写死外部 host ⇒ ○ 别的面（经 helper 这一跳也要归面）',
    files: [`const String kWeatherBase = 'https://api.open-meteo.com/v1/forecast';

Future<Map<String, dynamic>> _fetchJson(Uri uri) async {
  final r = await _http.get(uri);
  return jsonDecode(r.body);
}

Future<void> forecast() async {
  final uri = Uri.parse(kWeatherBase).replace(
      queryParameters: <String, String>{'latitude': '1'});
  await _fetchJson(uri);
}`],
    want: 'other',
  },
  {
    // 真现场 weather_client 的形状搬到回环 host 上：查询那一格是**字面量**，
    // 若不按语义切分，路径读成 `/v1/modelslimit10` ⇒ 「未进门型表」＝假读数。
    name: 'D28 queryParameters 的字面量不许当路径（切分按语义，不按「所有字面量」）',
    files: [`Future<Map<String, dynamic>> _get(Uri uri) async {
  return _http.get(uri);
}

Future<void> models() async {
  final uri = Uri.parse('http://127.0.0.1:60080/v1/models').replace(
      queryParameters: <String, String>{'limit': '10'});
  await _get(uri);
}`],
    want: 'red',
  },
  {
    // helper **体内**那一发由 helper 的钥匙形状判；调用点逐点判。
    // 若体内那一发不被跳过 ⇒ 它（路径是参数＝运行时值）重复进「判不了」，
    // 且它本身没有钥匙 ⇒ 读数多一条。
    name: 'D29 helper 体内那一发不重复判（调用点逐点判 ⇒ 2 条全绿）',
    files: [`Future<T> _request<T>(String method, String path) async {
  return _http.get(Uri.parse('http://127.0.0.1:60080$path'));
}

void a() { _request('GET', '/.well-known/agent.json'); }
void b() { _request('GET', '/.well-known/agent.json'); }`],
    want: 'green',
  },
  {
    // ⚠️ **上限本身是钝口**：真现场 weather_client.dart:286 那个 `uri` 表达式
    // 是「多行 ＋ 多参数」形状（712 字符），旧上限 600 ⇒ 追到一半就停 ⇒
    // 同一文件里 :234 看得见外部 host、:286 读成「判不了」＝**同一形状两个读数**。
    // 这一格钉住「长表达式也要追完」：退化（上限调低／inline 规则删）⇒ 这条
    // 从「红」滑进「判不了」⇒ 自检恰好红一条。
    name: 'D30 局部变量的表达式很长（多行多参数）⇒ 不许「追到一半就停」',
    files: [`const String kBrainBase = 'http://127.0.0.1:60080/models/providers';

Future<Map<String, dynamic>> _fetchJson(Uri uri) async {
  final r = await _http.get(uri);
  return jsonDecode(r.body);
}

Future<void> models() async {
  final uri = Uri.parse(kBrainBase).replace(
      queryParameters: <String, String>{
        'limit': '20',
        'offset': '0',
        'category': 'llm',
        'sort': 'updatedAt',
        'fields': 'id,name,provider,context_length,price_input,price_output,modalities,tags,notes,owner,updated_at',
        'filter': 'enabled=true,visible=true,deprecated=false,archived=false',
        'expand': 'capabilities,pricing,limits,rates,quotas,regions,licenses',
        'sortDir': 'desc',
        'lang': 'zh-CN,en-US,ja-JP,de-DE',
        'fields2': 'capabilities,pricing,limits,rates,quotas,regions,licenses,modifiers,segments',
        'template': 'compact|extended|raw|verbose|debug|trace|profile',
      },
  );
  await _fetchJson(uri);
}`],
    want: 'red',
  },
  {
    // ⚠️ **`async*`（Stream 生成器）那一族函数进不了函数表** —— 真现场
    // prefrontal_client.dart 的 `chatCompletionsStream({...}) async* {` 卡在
    // 「`)` → `async` → `{`」这条形状里（星号插在中间）⇒ 函数表漏一格 ⇒
    // ① 它体内的 `final uri = …` 被当成文件级可见 ⇒ 串到隔壁 `request`／
    // `requestList` 的 8 处站点（全读成 `/api/chat/completions`＝假读数）；
    // ② helper 那一半进不了表 ⇒ 调用点一族逃出分母。
    // 这一格钉「函数表认全形状」：退化（星号处理删掉）⇒ 这里从「绿 2」
    // 滑成「体内那一发被判／调用点不判」⇒ 自检恰好红一条。
    name: 'D31 async* 生成器进不了函数表 ⇒ helper 那一族调用点逃出分母',
    files: [`const String kBase = 'http://127.0.0.1:60080';

Stream<String> streamPosts(String path) async* {
  final uri = Uri.parse('$kBase$path');
  final r = await _http.get(uri);
  yield r.body;
}

void a() { streamPosts('/.well-known/agent.json'); }
void b() { streamPosts('/.well-known/agent.json'); }`],
    want: 'green',
  },
  {
    // ⚠️ **路径字面量里的每一段不是标识符** —— 真现场 group_service.dart:157
    // `_client.request('POST', '/api/group/create', body: {…})`：`group` 前面是
    // `/` ⇒ 旧尺子把它当标识符 ⇒ 隔壁 `final group = GroupInfo.fromJson(...)`
    // 喂饱 ⇒ 路径读成 `/api/GroupInfo.fromJson(await _client.request(`＝**假读数**。
    // 这一格钉「字符串外才替换」：退化（守卫删掉）⇒ 路径从真路由滑成垃圾
    // ⇒ 桶从「红」变成「未进表」⇒ 自检恰好红一条。
    // ⚠️ **夹具的门表也要挑**：迷你策略里有 `/models/* * admin` 通配 ⇒
    // 垃圾路径照样配到一道门 ⇒ 守卫删了也不红 ⇒ **尺子退化读不出来**。
    // 选 `/v1/models`（表里只有这一条精确行，没有通配兜底）⇒ 守卫删掉 ⇒
    // 路径变成 `/v1/ModelCatalog.fromJson(...)` ⇒ 未进表 ⇒ 恰好红一条。
    name: 'D32 路径字面量里的段名撞隔壁局部 ⇒ 不许在引号内替换标识符',
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<Map<String, dynamic>> request(String method, String path, {Map<String, dynamic>? body}) async {
  final uri = Uri.parse('$kBase$path');
  final r = await _http.post(uri, body: jsonEncode(body));
  return jsonDecode(r.body);
}

Future<void> listModels() async {
  final data = await request('GET', '/v1/models', body: null);
  final models = ModelCatalog.fromJson(data['data'], data['meta'], data['extra']);
  print(models);
}`],
    want: 'red',
  },
  {
    // ⚠️ **追赋值追的是「这一发作用域里」的那一份** —— 真现场
    // prefrontal_client.dart：`requestHeaders` 三份定义（`_request<T>@127`
    // 两把钥匙都在条件里；`request@589`／`requestList@636` 只有 Content-Type）。
    // 不带作用域锚 ⇒ helper 调用点配到隔壁函数的钥匙 ⇒ 「没递任何凭据」的
    // 真缺口读成「⚠️ 条件递」＝**假读数比假红更坑**（把缺陷写成已接受契约）。
    // 这一格钉作用域：尺子退化（丢 `at` 锚）⇒ 桶从「红」滑成「条件递」
    // ⇒ 自检恰好红一条。
    name: 'D33 同名变量住在隔壁函数 ⇒ 追赋值不许跨作用域喂钥匙',
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<Map<String, dynamic>> _request(String method, String path) async {
  final requestHeaders = {
    'Content-Type': 'application/json',
    if (token != null) 'X-Admin-Token': token,
  };
  final r = await _http.post(Uri.parse('$kBase$path'), headers: requestHeaders);
  return jsonDecode(r.body);
}

Future<void> request(String method, String path) async {
  final requestHeaders = {'Content-Type': 'application/json'};
  final r = await _http.post(Uri.parse('$kBase$path'), headers: requestHeaders);
  print(r.body);
}

void createFlow() { request('POST', '/models/providers'); }`],
    want: 'red',
  },
  {
    // ⚠️ **带 receiver 的同名方法不是这一族调用** —— 真现场 prefrontal_client.dart
    // 的 helper `request(method, path)` 被 permission_handler 的
    // `Permission.microphone.request()`／`Permission.camera.request()`
    // （四处）按「helper 名字」正则命中 ⇒ **假站点**进分母，读成「判不了」
    // ＝分母虚高（通形：**名字命中 ≠ 这一发是那个函数 —— 对象决定归属**）。
    // 这一格钉归属：尺子退化（receiver 守卫删掉／词元表放宽）⇒ 假站点进
    // 「判不了」桶 ⇒ 桶数从 1 变 2 ⇒ 自检恰好红一条；被排除的那几处也要
    // **照实自报**（wantSkipped），不许静默消失。
    name: 'D34 带 receiver 的同名方法（Permission.microphone.request）⇒ 不许进分母',
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<Map<String, dynamic>> request(String method, String path) async {
  final headers = {
    'Content-Type': 'application/json',
    if (shadowKey != null) 'X-Shadow-Key': shadowKey,
  };
  final r = await _http.post(Uri.parse('$kBase$path'), headers: headers);
  return jsonDecode(r.body);
}

Future<void> captureAudio() async {
  await Permission.microphone.request();
  await request('POST', '/v1/models');
}`],
    want: 'conditional',
    wantSkipped: 1,
  },
  {
    // ⚠️ **负控那一发** —— 「不带钥匙」正是这一发的**目的**。真现场
    // integration_test/account_export_test.dart:82（紧接一条
    // `expect(unkeyed.statusCode, anyOf(401, 403))`）。尺子只读请求形状、
    // 不读断言 ⇒ 负控读成**真红** ⇒ 连坐把后面 20+ 步又埋回去。
    // 这一格钉配对：尺子退化（负控规则删掉／配对改成「只看邻近」⇒ 变量名
    // 不再对得上）⇒ 这一发进「红」桶 ⇒ 桶数从 1 变 2 ⇒ 自检恰好红一条。
    name: 'D35 测试区负控（断言要求 401/403）⇒ 不许读成真红',
    rels: ['integration_test/negative_probe.dart'],
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<void> probe() async {
  final unkeyed = await http.get(Uri.parse('$kBase/shadow/v1/identity'));
  expect(unkeyed.statusCode, anyOf(401, 403), reason: '端脑面要求 shadow key ⇒ 不带 key 必须被拒');
}`],
    want: 'negative',
  },
  {
    // ⚠️ **负控规则不许变成「测试区一律放过」** —— 真现场
    // integration_test/xplat_memory_test.dart:176（admin 门只递 Content-Type，
    // 断言是 200）是**真缺陷**。若规则写成「测试区 ⇒ 不判」，这一发进
    // 「负控」桶 ⇒ 桶数从 1 变 2 ⇒ 恰好红一条 ⇒ 通形:**自报桶不许变成
    // 免判桶**。
    name: 'D36 测试区的真红（断言是 200，不是「必须被拒」）⇒ 负控规则不许放过',
    rels: ['integration_test/real_gap_probe.dart'],
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<void> probe() async {
  final r = await http.post(Uri.parse('$kBase/models/providers'), body: '{}',
      headers: {'Content-Type': 'application/json'});
  expect(r.statusCode, 200, reason: '注册成功');
}`],
    want: 'red',
  },
  {
    // ⚠️ **配对靠变量名，不靠「邻近」** —— 真现场 integration_test/account_export_test.dart
    // 里那一发有赋值目标（`final unkeyed = await http.get(...)`）；若尺子只看
    // 「后面 600 字符里有没有 401/403」，**隔壁那一发**的断言会把这一发喂饱 ⇒
    // 真红读成负控（通形：自报桶被邻近喂饱＝新的假绿）。这一格钉配对：
    // 尺子退化（配对放宽成「只看邻近」）⇒ 这一发进「负控」桶 ⇒ 恰好红一条。
    name: 'D37 负控配对要认「这一发的结果变量」⇒ 隔壁断言不许喂饱',
    rels: ['integration_test/pairing_probe.dart'],
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<void> probe() async {
  final r = await http.post(Uri.parse('$kBase/models/providers'), body: '{}',
      headers: {'Content-Type': 'application/json'});
  expect(r.statusCode, 200, reason: '注册成功');
  expect(guard.statusCode, anyOf(401, 403), reason: '隔壁那一发被拒');
}`],
    want: 'red',
  },
  {
    name: 'D38 负控配对「没有结果变量」⇒ 不许猜 ⇒ 留在红桶让人看见',
    rels: ['integration_test/no_target_probe.dart'],
    files: [`const String kBase = 'http://127.0.0.1:60080';

Future<void> probe() async {
  await http.post(Uri.parse('$kBase/models/providers'), body: '{}',
      headers: {'Content-Type': 'application/json'});
  expect(last.statusCode, anyOf(401, 403), reason: '这一发应当被拒');
}`],
    want: 'red',
  },
  {
    name: 'D39 base 住在**类级 getter**里 ⇒ 追真值判得住（旧版：作用域判据把 getter 自己那一格当成「隔壁函数的局部」⇒ 追不到 base ⇒ 判不了＝假读数）',
    files: [`static int? Function()? runtimeNeuronPort;

static String get _rustTtsUrl => 'http://127.0.0.1:\${runtimeNeuronPort?.call() ?? 0}/v1/audio/speech';

Map<String, String> _doorHeaders() {
  final h = <String, String>{};
  final token = adminToken;
  if (token != null) h['X-Admin-Token'] = token;
  return h;
}

Future<void> speakRust(String text) async {
  await http.post(Uri.parse(_rustTtsUrl),
      body: jsonEncode({'text': text}),
      headers: {'Content-Type': 'application/json', ..._doorHeaders()});
}`],
    want: 'conditional',
    wantBuilders: 1,
  },
  {
    name: 'D40 base 来自**函数返回的字面量**（名字不含 host 词 ⇒ 旧版只追变量赋值 ⇒ 路径抽不出 ⇒ 判不了）',
    files: [`String brainFace() {
  return 'http://127.0.0.1:60080';
}

Future<void> load() async {
  await http.get(Uri.parse('\${brainFace()}/v1/models'), headers: {'X-Shadow-Key': key()});
}`],
    want: 'green',
  },
  {
    name: 'D41 headers 里 `...await injected()` 追不到定义 ⇒ 「判不了」不许写成「没递任何头」（真现场 agui_client.dart:190-198 —— `readHeaders` 是注入的函数）',
    files: [`Future<void> stream(String conversationId) async {
  final Map<String, String> headers = <String, String>{
    'Content-Type': 'application/json',
    ...await readHeaders(),
  };
  final http.Request req = http.Request(
    'POST',
    Uri.parse('$baseUrl/shadow/v1/conversations/x/ag-ui:stream'),
  );
  req.headers.addAll(headers);
}`],
    want: 'unknown',
  },
  {
    name: 'D42 `...X()` 展开追到了**真构建器但没有凭据** ⇒ 仍是红（盲区不许吞掉真缺陷 —— 与 D41 是两格）',
    files: [`Map<String, String> plainHeaders() => {'Content-Type': 'application/json'};

Future<void> stream() async {
  final req = http.Request('POST', Uri.parse('http://127.0.0.1:60080/models/providers'));
  req.headers.addAll(<String, String>{...plainHeaders()});
}`],
    want: 'red',
  },
  {
    // ⚠️ **Dart 级联形状（`..headers.addAll(…)`）也是「钥匙挂在下一跳」那一族** ——
    // 真现场三处（device_benchmark.dart:494／companion_vad.dart:113／
    // vad_self_test.dart:377）**真的递了钥匙**，但旧尺子只认「带 receiver 的
    // 标识符」形状（`request.headers.addAll(…)`）⇒ ⇒ 那三处的 headersText 恒为
    // `""`（BLIND）⇒ ⇒ ⇒ **三个真绿被读成假红**（真现场都被报成「这一跳没递
    // 任何头」）。通形：**同一语义有两种语法形状，判据必须两种都量**。
    name: 'D43 级联形状（`..headers.addAll(…)`）递真凭据 ⇒ 绿（旧尺子读成红＝假红）',
    files: [`Future<void> send() async {
  final request = http.Request('POST', Uri.parse('http://127.0.0.1:60080/models/providers'))
    ..headers.addAll({'X-Admin-Token': adminToken()});
  final r = await request.send();
  print(r.statusCode);
}`],
    want: 'green',
  },
  {
    // ⚠️ **级联形状不许变成「一律放过」** —— 这一格钉住负控：级联形状递一个
    // **没有凭据**的 map ⇒ 仍是红（尺子退化 ⇒ 这一格从红滑进绿 ⇒ 自检恰好红一条）。
    name: 'D44 级联形状递的 map 里**没有凭据** ⇒ 仍是红（不许因为认得级联就放过）',
    files: [`Future<void> send() async {
  final request = http.Request('POST', Uri.parse('http://127.0.0.1:60080/models/providers'))
    ..headers.addAll({'Content-Type': 'application/json'});
  final r = await request.send();
  print(r.statusCode);
}`],
    want: 'red',
  },
  {
    // ⚠️ **级联形状里的「条件递」不许读成绿** —— 真现场那三处就是这个读数
    // （真递了钥匙，但钥匙挂在条件里 ⇒ 拿不到就不带）。尺子若把「条件递」算成
    // 绿 ⇒ **假绿**（「拿不到就不带凭据」被写成「带了凭据」）⇒ ⇒ 这一格钉住
    // 诚实的读数。
    name: 'D45 级联形状递的钥匙挂在条件里 ⇒ 条件递（不许读成绿）',
    files: [`Map<String, String> _headers(String token) {
  final h = <String, String>{};
  if (token.isNotEmpty) h['X-Admin-Token'] = token;
  return h;
}

Future<void> send() async {
  final request = http.Request('POST', Uri.parse('http://127.0.0.1:60080/models/providers'))
    ..headers.addAll(_headers(token));
  final r = await request.send();
  print(r.statusCode);
}`],
    want: 'conditional',
  },
];

function runDartSelfTest() {
  let failed = 0;
  let total = 0;
  for (const c of DART_SELF_TEST_CASES) {
    const s = scanDartLeg(
      // 负控那一格按**路径**判归属（真表里的「测试区」词元），所以夹具
      // 必须能带自己的 rel，不能一律叫 probe_N.dart。
      c.files.map((raw, i) => ({ rel: (c.rels || [])[i] || `probe_${i + 1}.dart`, raw })),
      SELF_TEST_ENTRIES,
    );
    const b = {
      green: s.green.length, red: s.red.length, conditional: s.conditional.length,
      unknown: s.unknown.length, other: s.other.length, unlisted: s.unlisted.length,
      negative: s.negative.length,
    };
    const sites = b.green + b.red + b.conditional + b.unknown + b.other + b.unlisted + b.negative;
    const wantOk = sites > 0 && b[c.want] === sites;
    const builderOk = c.wantBuilders === undefined || s.builders.length === c.wantBuilders;
    const brokenOk =
      c.wantBrokenBuilders === undefined ||
      s.builders.filter((x) => x.broken).length === c.wantBrokenBuilders;
    const safeOk = c.wantSafe === undefined || s.ambiguousBuilders.every((x) => x.safe === c.wantSafe);
    // 「排除」那一格也要判：被 receiver 守卫挡掉的处数必须**照实自报**，
    // 不许静默消失 ⇒ 自检钉住它。
    const skippedOk = c.wantSkipped === undefined || (s.skipped || []).length === c.wantSkipped;
    const ok = wantOk && builderOk && brokenOk && safeOk && skippedOk;
    total++;
    if (!ok) failed++;
    console.log(
      `  ${ok ? '✅' : '❌'} ${c.name} ⇒ 期望 ${c.want}，实测 ${JSON.stringify(b)}／构建器 ${s.builders.length}` +
        (c.wantBrokenBuilders !== undefined ? `／坏构建器 ${s.builders.filter((x) => x.broken).length}` : '') +
        (c.wantSafe !== undefined ? `／同名多份都有本地定义 ${s.ambiguousBuilders.every((x) => x.safe)}` : '') +
        (c.wantSkipped !== undefined ? `／自报排除 ${s.skipped.length}（期望 ${c.wantSkipped}）` : ''),
    );
  }
  return { failed, total };
}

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
function summarize(wiring, desktop, rust, dart = { red: [], unknown: [], conditional: [], builders: [] }) {
  // ⚠️ **构建器坏了也是真红**：那一行打印里写着 ❌，可旧版判决只数「站点」的红
  // ⇒ 一个坏构建器能打印红而退出 0 ⇒ 「闸说红、CI 说绿」同一形状。
  // 「条件递」的构建器不是坏 —— 真红只有一种：钥匙**塞空串**（空串与空串
  // `ct_eq` 相等 ⇒ 门被骗开）⇒ 阻断；挂在条件里 ⇒ 照实报告，不阻断。
  const builderRed =
    (rust.builders || []).filter((b) => b.broken).length +
    (dart.builders || []).filter((b) => b.broken).length;
  const red = desktop.red.length + rust.red.length + (dart.red || []).length + builderRed;
  const unknown = desktop.unknown.length + rust.unknown.length + (dart.unknown || []).length;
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
  // ⚠️ **「别的面」是第三种读数**（旧版把它塞进「判不了」⇒ 分母混进不该判的发）：
  // 那一发打的是别的进程／内联字节 ⇒ 门表管不到它 ⇒ 照实说出来，
  // 读分母的人才分得清「我看不见」与「它本来不归这道门」。
  const other = (desktop.other || []).length + (rust.other || []).length + (dart.other || []).length;
  if (other > 0) {
    lines.push({
      level: 'ok',
      text: `◍ ${other} 处打的是**别的进程／内联字节**（外部 provider／别的端口／data: URI）⇒ 不归端脑门表管；照实列出，不算绿也不算红。`,
    });
  }
  // ⚠️ **「条件递」是第三种读数**：钥匙挂在条件里 ⇒ 拿不到钥匙的那一发不带凭据。
  // 把它算进「绿」＝假绿；把它算进「红」＝把可达性那一半的债记成凭据那一半。
  // ⇒ 不阻断，但必须**说出来**（与「判不了」同一口径）。
  if ((dart.conditional || []).length > 0) {
    lines.push({
      level: 'warn',
      text: `⚠️ 移动端 ${dart.conditional.length} 处钥匙**挂在条件里**（拿不到就不带那个头）⇒ 不阻断（可达性是另一刀），但这一格**没验成**：不许算进「绿」。`,
    });
  }
  return { exit, red, unknown, conditional: (dart.conditional || []).length, lines };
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
    // ⚠️ **「别的面」是第三种读数**：它既不是绿也不是红，但**必须说出来**，
    // 否则读分母的人分不清「我看不见」与「它本来不归这道门」。
    const vOther = summarize(mounted, { red: [], unknown: [], other: rows(3) }, { red: [], unknown: [], other: rows(2) });
    const tOther = vOther.exit === 0 && vOther.red === 0 &&
      vOther.lines.some((l) => l.level === 'ok' && l.text.includes('别的进程') && l.text.includes('5 处'));
    total++;
    if (!tOther) failed++;
    console.log(`  ${tOther ? '✅' : '❌'} 「别的面」不阻断**但照实列出**（3＋2=5）⇒ 实测 exit ${vOther.exit}，自报行 ${vOther.lines.some((l) => l.text.includes('5 处')) ? '有' : '没有'}`);
    // ⚠️ Dart 腿的**第三种读数**（条件递）＋**坏构建器也是红**：
    // 两者都只出现在判决里，不数进站点红 ⇒ 旧尺子对它们完全失明。
    const v6 = summarize(mounted,
      { red: [], unknown: [] },
      { red: [], unknown: [] },
      { red: [], unknown: [], conditional: rows(3), builders: [{ ok: false, broken: true, name: '_headers' }] });
    const t6 = v6.exit === 1 && v6.red === 1 && v6.conditional === 3 &&
      v6.lines.some((l) => l.level === 'warn' && l.text.includes('挂在条件里'));
    total++;
    if (!t6) failed++;
    console.log(`  ${t6 ? '✅' : '❌'} Dart 腿判决：条件递不阻断但必须说出来，坏构建器算真红 ⇒ 实测 exit ${v6.exit}／红 ${v6.red}／条件递 ${v6.conditional}`);
    const v7 = summarize(mounted,
      { red: [], unknown: [] },
      { red: [], unknown: [] },
      { red: [], unknown: [], conditional: rows(3), builders: [{ ok: true, broken: false, name: '_headers' }] });
    const t7 = v7.exit === 0 && v7.red === 0 && v7.conditional === 3;
    total++;
    if (!t7) failed++;
    console.log(`  ${t7 ? '✅' : '❌'} 条件递单独不阻断（构建器健康时） ⇒ 期望 exit 0／红 0／条件递 3，实测 exit ${v7.exit}／红 ${v7.red}／条件递 ${v7.conditional}`);
    // ⚠️ **「条件递」的构建器不是坏构建器** —— 把「没有恒挂」算成红，
    // 就把可达性那一半的债记成凭据那一半（真现场 32 处全是条件递 ⇒
    // 整道闸永远红 ⇒ 红变成噪声 ⇒ 真红被淹没）。牙：broken 才算红。
    const v8 = summarize(mounted,
      { red: [], unknown: [] },
      { red: [], unknown: [] },
      { red: [], unknown: [], conditional: rows(3), builders: [{ ok: false, broken: false, allConditional: true, name: 'headers' }] });
    const t8 = v8.exit === 0 && v8.red === 0 && v8.conditional === 3;
    total++;
    if (!t8) failed++;
    console.log(`  ${t8 ? '✅' : '❌'} 条件递的构建器不算真红（可达性是另一刀） ⇒ 期望 exit 0／红 0，实测 exit ${v8.exit}／红 ${v8.red}`);
  }
  for (const c of SELF_TEST_CASES) {
    // ⚠️ 夹具**必须带真现场的跨文件形状**（见 SELF_TEST_MODULES）：
    // 旧版夹具只写 `const API_BASE = prefrontalUrl();` 而没有它的定义
    // ⇒ 尺子靠「路径里有 /models/providers」认面 ⇒ **从不追 base**
    // ⇒ base 住在变量／类字段／方法／委托四族形状进不了自检
    // ⇒ 自检全绿而尺子对真代码失明（「夹具抄假设不抄真形状」同一课）。
    // ⚠️ 有的夹具**故意站在嵌套目录里**（见 c.fileRel），因为真现场每一本文件
    // 都写 `from '../../stores/…'`；若夹具只站在根目录，`../` 那一格永远进不了自检。
    const code = stripComments((c.prelude ?? SELF_TEST_PRELUDE) + c.code, { nested: false });
    const idx = code.indexOf('fetch(');
    let got = 'none';
    if (idx !== -1) {
      const callText = extractCall(code, idx);
      // ⚠️ **顺序就是牙**：先归面（这发打的是大脑面还是别的进程），再判门。
      // 若先判门，`/v1/* * auto` 会把云端 provider 的 `/v1/models` 误收进
      // 大脑面 ⇒ 那一发被判成「该带钥匙」⇒ 假红。
      // ⇒ ⇒ 自检与真扫描走**同一个** judgeCall（同一把尺子，不抄第二份）。
      got = judgeCall(code, callText, SELF_TEST_ENTRIES, SELF_TEST_BRAIN,
        { fileRel: c.fileRel || 'probe.ts', codeMap: SELF_TEST_MODULES, at: idx }, false).bucket;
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
  // ⚠️ Dart 腿的夹具形状与 TS/Rust 不同（两种请求形状 ＋ 构建器按**名字解析**），
  // 但「退化一处 ⇒ 恰好一条红」的口径是同一个 ⇒ 三族进同一个分母。
  const dart = runDartSelfTest();
  failed += dart.failed;
  total += dart.total;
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
  // `--mobile <path>`：把**第四族客户端（移动端 Dart 腿）**指到别的 checkout
  // （反向验证：对着「拿掉构建器里那一格」的那一份跑 ⇒ 闸必须报红；
  //  复原 ⇒ sha256 逐字一致、退出码 0）。
  const mIdx = args.indexOf('--mobile');
  if (mIdx !== -1 && args[mIdx + 1]) {
    MOBILE_SRC = resolve(process.cwd(), args[mIdx + 1]);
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

  // ⚠️ 「别的面」这一桶的前提：大脑面那个地址必须有**出处**。读不到 ⇒ 退出码 2
  // （「闸崩」不许与「闸判红」逐字同形 —— 与 Dart 腿／门表那一格同一口径）。
  let brain;
  try {
    brain = brainFaceLiteral(DESKTOP_SRC);
  } catch (e) {
    console.error(`❌ 大脑面地址的出处读不到：${e.message}`);
    console.error('   ⇒ 没有出处就没有「哪张面」⇒ 分母判不了 ⇒ 退出码 2（不装绿，也不判红）。');
    return 2;
  }
  console.log(`  大脑面地址的出处: ${relative(DESKTOP_SRC, 'lib/endpointDefaults.ts').replace(/\\/g, '/')} ⇒ ${brain.host}${brain.port ? ':' + brain.port : ''}`);
  console.log('');

  const desktop = scanClient(DESKTOP_SRC, entries, brain);

  // ⚠️ **第四族客户端 —— 移动端 Dart 腿**（这一刀接进分母）。
  // 它的钥匙链形状与 TS／Rust 不同：凭据住在**构建器**（`_headers()`／
  // `_doorHeaders()`），而「钥匙拿不到就不带那个头」（绝不塞空串 —— 空串与
  // 空串 `ct_eq` 相等 ⇒ 等于把门骗开）⇒ ⇒ **「恒挂」与「条件递」必须分成
  // 两格**：只判「有没有头」会把「条件递」读成「有凭据」＝假绿。
  if (!existsSync(MOBILE_SRC)) {
    console.error(`❌ 移动端源码不可读：${relative(REPO, MOBILE_SRC).replace(/\\/g, '/')} ⇒ 第四族进不了分母 ⇒ 退出码 2。`);
    return 2;
  }
  const dart = scanDartLeg(dartSources(MOBILE_SRC), entries);

  console.log(`  桌面端: ${desktop.scanned} 个文件`);
  console.log(
    `    绿 ${desktop.green.length} / 红 ${desktop.red.length} / 判不了 ${desktop.unknown.length} / 别的面 ${desktop.other.length} / 未进门型表 ${desktop.unlisted.length}`,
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
  // 「别的面」也不是红：那一发打的是**别的进程／内联字节**，端脑门表管不到它。
  // 把它单列，读分母的人才分得清「我看不见」与「它本来不归这道门」（盲区⑤的病根）。
  for (const o of desktop.other) {
    console.log(`  ◍ ${o.rel}:${o.line}  ${o.route}  — ${o.how}`);
  }
  console.log('');

  console.log(`  移动端(Dart): ${dart.scanned} 发直接打大脑面 ＋ helper 调用点逐点判（钥匙住在构建器里）`);
  console.log(
    `    绿 ${dart.green.length} / 红 ${dart.red.length} / 条件递 ${dart.conditional.length} / 判不了 ${dart.unknown.length} / 别的面 ${dart.other.length} / 未进门型表 ${dart.unlisted.length} / 负控 ${dart.negative.length}`,
  );
  // ⚠️ **分母口径自己要说出来** —— 默认只扫 `shadow-mobile/lib`（产品腿）。
  // `test/`／`integration_test/` 里的每一发**也**打真端脑面（真机跑时），
  // 只是不是产品代码 ⇒ 这一族在默认口径里**不被判** ⇒ 照实说，
  // 不是「没有这一族」（通形:**尺子看不见的时候要说「我没看」，
  // 而不是沉默** —— 与「判不了」自报同一族）。
  const mobileRoot = join(REPO, 'shadow-mobile');
  const testRoots = ['test', 'integration_test']
    .map((d) => join(mobileRoot, d))
    .filter((p) => existsSync(p));
  if (testRoots.length && MOBILE_SRC !== mobileRoot) {
    console.log(
      `  ○ 测试区不在这一轮的分母（${testRoots.map((p) => relative(REPO, p).replace(/\\/g, '/')).join('、')}）` +
        ` ⇒ 这一族的凭据形状**不被判**；要判：--mobile <shadow-mobile 根目录>`,
    );
  }
  console.log('');
  for (const b of dart.builders) {
    // ✅ 恒挂真钥匙 ／ ⚠️ 条件递（不阻断，但没验成） ／ ❌ 真坏（塞空串／没有凭据）
    console.log(`  ${b.broken ? '❌' : b.ok ? '✅' : '⚠️'} ${b.rel}:${b.line}  构建器 ${b.name} → ${b.headers} — ${b.why}`);
  }
  if (dart.ambiguousBuilders.length) {
    // 「多份同名」不是缺陷，**跨文件调用猜哪一份**才是 ⇒ 逐名量「用它的文件
    // 自己有没有定义」：都有 ⇒ 每一处都读到自己那份 ⇒ 这一格判得住；
    // 有文件用它而自己没有定义 ⇒ 那处才是真盲区（那一发已判「判不了」）。
    for (const b of dart.ambiguousBuilders) {
      console.log(
        `  ${b.safe ? '✅' : '⚠️'} 同名构建器 ${b.name}() 有 ${b.where.split('，').length} 份（${b.where}）—— ` +
          (b.safe
            ? '每一处调用点所在的文件**自己有定义** ⇒ 读的是自己那份，不靠猜'
            : `这些文件用它却没有本地定义 ⇒ 那一发不许猜：${b.dangling.join('，')}`),
      );
    }
  }
  for (const g of dart.green) {
    console.log(`  ✅ ${g.rel}:${g.line}  ${g.route}  — ${g.how}`);
  }
  // 「条件递」不阻断：钥匙拿不到时这一发不带凭据 ⇒ 门一上就是 401，而
  // 「能不能拿到钥匙」是可达性那一半（与桌面 web 的已接受契约同族）⇒
  // 照实报告，不装绿，也不冒充真红。
  for (const c of dart.conditional) {
    console.log(`  ⚠️ ${c.rel}:${c.line}  ${c.route}  — 条件递：${c.why}`);
  }
  for (const u of dart.unknown) {
    console.log(`  ⚠️ ${u.rel}:${u.line}  ${u.route}  — 判不了：${u.why}`);
  }
  for (const r of dart.red) {
    console.log(`  ❌ ${r.rel}:${r.line}  ${r.route}  — ${r.why}`);
    console.log(`       ⇒ 门一上，这一发就是 401。`);
  }
  for (const o of dart.other) {
    console.log(`  ○ ${o.rel}:${o.line}  ${o.route}  — ${o.why}`);
  }
  for (const u of dart.unlisted) {
    console.log(`  ○ ${u.rel}:${u.line}  ${u.route}  — ${u.why}`);
  }
  // ⚠️ **负控那一发** —— 测试区里「故意不带钥匙」的探针（紧接一条「必须被拒」
  // 断言）不是缺陷，是**这一发的目的**；不阻断，但照实自报，不许静默归类。
  // 通形：**自报桶不是免判桶** —— 测试区真红照样红（见 D36 夹具）。
  if (dart.negative.length) {
    console.log(`  ○ 负控 ${dart.negative.length} 处（测试区探针，断言要求被拒 ⇒ 不带钥匙正是目的）：`);
    for (const n of dart.negative) {
      console.log(`    ${n.rel}:${n.line}  ${n.route}  — ${n.why}`);
    }
  }
  // ⚠️ **带 receiver 的同名方法被排除** —— 真现场 `Permission.microphone.request()`
  // （permission_handler）被「helper 名字」正则命中 ⇒ 四处**假站点**曾进分母。
  // 排除不是静默消失：每一处照实自报，将来谁改词元表都能看见这一格。
  if (dart.skipped && dart.skipped.length) {
    const byShape = new Map();
    for (const s of dart.skipped) {
      const k = s.receiver + '.' + s.name + '()';
      if (!byShape.has(k)) byShape.set(k, []);
      byShape.get(k).push(`${s.rel}:${s.line}`);
    }
    for (const [shape, where] of byShape) {
      console.log(`  ○ 排除 ${shape}（${where.length} 处：${where.join('，')}） — receiver 不在 HTTP 词元表 ⇒ 这一发不是这一族调用`);
    }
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

  const v = summarize(wiring, desktop, rust, dart);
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
