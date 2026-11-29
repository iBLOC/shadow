import { stripComments, matchBrace, matchDelim, skipString, skipCharOrLifetime, makeLineIndex } from './strip-comments.mjs';
// ⚠️⚠️ **路由→门这一跳走镜像**（`lib/door-policy.mjs`）—— 权威在端脑的
// `src/api/door.rs` ＋ `src/api/door_policy.txt`，而镜像本身由
// `check-door-policy-parity.mjs` 机器对账。
// ⇒ 闸里**再写一把匹配器** ⇒ ⇒ 「哪条路由归哪扇门」就有两份答案
// ⇒ ⇒ 一份认 `/models/providers/*`（前缀）另一份不认 ⇒ ⇒ 分母静默缩水。
import { doorOfCall } from './door-policy.mjs';

/**
 * 客户端凭据判定 —— **共享判据**（providers 闸与 A/B 面闸用同一份 ⇒ 免得两个闸各说各话）。
 *
 * ⚠️ 这份判据**不只认 JS 形状**：桌面端打大脑面有**三族客户端** ——
 * TS（浏览器/Tauri 前端）、Dart（移动端）、**Rust（Tauri 宿主腿）**。
 * Rust 那一族住在 `scripts/lib/credentials.mjs` 下半部分的
 * 「Rust 宿主腿」段 ⇒ ⇒ 同一个真源、同一份判据 ⇒ ⇒ **抄一次就会漂一次**。
 *
 * ## 这份判据解决的是什么坑
 *
 * 「这一发带没带凭据」**看不出来**的三个写法，第三版才认全：
 *   ① `headers: await adminHeaders()` —— 带值；
 *   ② `headers: { ...(await adminHeaders()) }` —— **展开**；
 *   ③ `{ headers }` —— **简写属性**（值是同名变量）⇒ ⇒ 值可能来自**别处的赋值**。
 *
 * ⚠️⚠️ **「红」比「漏报」更坑**：「红」会让人去改**已经改对了**的代码 ⇒ ⇒ 会引入新 bug。
 * ⇒ ⇒ 所以这里宁可**追变量**（`findAssignment`）也不轻易判红。
 *
 * ⚠️ 取 `headers:` 的值时**不能按第一个逗号截断** ⇒ ⇒ 对象字面量按**括号配平**取整个
 * （展开写法 `...(await adminHeaders())` 会被切掉 ⇒ 明明带了凭据却被误报成红）。
 */

export const ADMIN_HEADER = 'X-Admin-Token';
export const ADMIN_GETTER = 'adminHeaders';
export const SHADOW_HEADER = 'X-Shadow-Key';
export const SHADOW_GETTER = 'shadowHeaders|getApiKey|shadowKey';

/**
 * ⚠️⚠️ **读门的「钥匙构建器」** —— 客户端把「影子锁 ∪ admin token」收进
 * **一处共享实现**（`readDoorHeaders` / client 的 `readHeaders()`）。
 *
 * ⇒ ⇒ 它**同时**递两把（各一把，**拿不到就不带那个头** ⇒ 绝不塞空串）
 * ⇒ ⇒ 判据上 admin 与 shadow **都算「递了」**
 * ⇒ ⇒ **拿不拿得到由「可达性」那一半决定**
 * （Tauri：admin 恒有 ⇒ 绿；web：用户自备 ⇒ 条件绿；桌面影子锁：无处可配 ⇒ 拿不到）。
 *
 * ⚠️⚠️ **为什么必须认它**（这条是「假红」的根源）：
 * 客户端把凭据收进**一处共享实现**之后 ⇒ ⇒ 那一发的文本里
 * **不再出现** `adminHeaders` / `X-Admin-Token` ⇒ ⇒ 判据若只认旧形状
 * ⇒ ⇒ **假红**（明明递了两把钥匙却报「必 401」）
 * ⇒ ⇒ 而「红」比漏报**更坑**：会让人去改**已经改对了**的代码 ⇒ ⇒ 引入新 bug。
 */
export const READ_DOOR_BUILDERS = 'readDoorHeaders|readHeaders|_headers';
// ⚠️ **`_headers`（移动端）**：telencephalon_client 的读门构建器（影子锁 ∪
// admin，拿不到就不带）—— 裸 `_http.post/delete` 那一族用 `headers: _headers(...)`
// ⇒ ⇒ 只认桌面两个词元时**就地看失明** ⇒ ⇒ 明明递了两把钥匙却报「必 401」
// ⇒ ⇒ 假红。移动端四个同名实现（telencephalon／brain_face／documents）全是
// 同一族（两把都递、空值不下发）⇒ ⇒ 词元全局安全。

/**
 * 这一段文本里有没有「读门钥匙构建器」的**调用**？
 *
 * ⚠️ 要求带**左括号** ⇒ ⇒ 只认「调用它」⇒ ⇒ 不会把一个**同名变量**
 * 误判成「递了凭据」。
 */
export function hasReadDoorBuilder(text) {
  if (!text) return false;
  return new RegExp('\\b(' + READ_DOOR_BUILDERS + ')\\s*\\(').test(text);
}

/** 在文件里找 `const|let|var <name> = <rhs>` 的 rhs 文本。 */
export function findAssignment(code, name) {
  // ⚠️ 允许**类型注解**：`const headers: Record<string, string> = {...}`
  //    （TypeScript 客户端全是这种写法 ⇒ 不允许的话赋值根本找不到 ⇒ 误报成红）
  const re = new RegExp(
    '\\b(?:const|let|var)\\s+' + name.replace(/[$]/g, '\\$') + '\\s*(?::[^=;\\n]+)?=\\s*',
    'g',
  );
  const m = re.exec(code);
  if (!m) return null;
  let i = m.index + m[0].length;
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
      if (depth === 0) break;
      depth--;
    } else if (ch === ';' && depth === 0) break;
    else if (ch === '\n' && depth === 0) break;
    i++;
  }
  return code.slice(m.index + m[0].length, i);
}

/**
 * `headers:` 后面那个值的**完整文本**。
 * ⚠️ **别在第一个逗号处截断**（第一版的错在这儿 ⇒ 展开写法被切掉 ⇒ 误报成红）。
 */
export function headerValue(callText) {
  const m = /\bheaders\s*:\s*/.exec(callText);
  if (!m) return null;
  const start = m.index + m[0].length;
  let i = start;
  while (i < callText.length && /\s/.test(callText[i])) i++;

  if (callText[i] === '{') {
    // 括号配平 ⇒ 取整个对象字面量（含展开）。
    let depth = 0;
    for (let j = i; j < callText.length; j++) {
    const ch = callText[j];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return callText.slice(start, j + 1);
    }
    }
    return callText.slice(start);
  }

  let depth = 0;
  for (let j = i; j < callText.length; j++) {
    const ch = callText[j];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) return callText.slice(start, j);
      depth--;
    } else if (ch === ',' && depth === 0) return callText.slice(start, j);
  }
  return callText.slice(start);
}

/**
 * 这个请求带没带**某一种**凭据？
 * @param {string} code 整个文件（用来追变量的赋值）
 * @param {string} callText 那一发的完整文本
 * @param {'admin'|'shadow'} kind
 */
/**
 * 这个变量**后来**被塞过凭据吗？
 *
 * ⚠️ 真实形状（桌面端 SSE 那条）：
 *   const headers: Record<string, string> = { 'Content-Type': 'application/json' };
 *   if (this.apiKey) headers['X-Shadow-Key'] = this.apiKey;
 *   await fetch(url, { headers, body });
 * ⇒ ⇒ 凭据**不在初始化表达式里** ⇒ ⇒ 只看赋值 ⇒ 看不见 ⇒ ⇒ 会误报成红。
 */
export function credentialViaMutation(code, name, kind) {
  const CRED =
    kind === 'admin'
      ? new RegExp('\\b(' + ADMIN_GETTER + '|' + ADMIN_HEADER + ')\\b')
      : new RegExp('\\b(' + SHADOW_GETTER + '|' + SHADOW_HEADER + ')\\b');
  const esc = name.replace(/[$]/g, '\\$');
  // name['X-Shadow-Key'] = …  /  name.X = …
  const reProp = new RegExp('\\b' + esc + '\\s*(\\[[^\\]]*\\]|\\.[A-Za-z_$][\\w$]*)\\s*=\\s*([^;\\n]*)', 'g');
  let m;
  while ((m = reProp.exec(code)) !== null) {
    if (CRED.test(m[1]) || CRED.test(m[2])) return true;
  }
  // name = …（重新赋值）
  const reAssign = new RegExp('\\b' + esc + '\\s*=\\s*([^;\\n]*)', 'g');
  while ((m = reAssign.exec(code)) !== null) {
    if (CRED.test(m[1])) return true;
  }
  return false;
}

/**
 * 这一发是不是**走读门钥匙构建器**（⇒ ⇒ **两把都递**）？
 *
 * ⚠️ 三种写法都要认（与 `credentialIn` 的三种形状**同形**）：
 *   ① `headers: await readDoorHeaders(k)` —— 直接调用；
 *   ② `headers`（简写）⇒ 值来自 `const headers = await this.readHeaders()`；
 *   ③ `headers: { ...(await readDoorHeaders(k)) }` —— 展开。
 *
 * ⚠️⚠️ **为什么这条要单独判、而不是塞进那个正则**：
 * 客户端把凭据收进**一处共享实现**之后 ⇒ ⇒ 那一发的文本里
 * **不再出现** `adminHeaders` / `X-Admin-Token` ⇒ ⇒ 只认旧形状的判据
 * ⇒ ⇒ **假红**（明明递了两把钥匙却报「必 401」）
 * ⇒ ⇒ 而「红」比漏报**更坑**：会让人去改**已经改对了**的代码。
 */
export function readDoorBuilderIn(code, callText) {
  const value = headerValue(callText);
  if (value !== null) {
    if (hasReadDoorBuilder(value)) return true;
    const ident = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*$/.exec(value);
    if (ident) {
      const rhs = findAssignment(code, ident[1]);
      if (rhs && hasReadDoorBuilder(rhs)) return true;
    }
    return false;
  }
  const shorthand = /[{,]\s*headers\s*[,}]/.test(callText);
  if (shorthand) {
    const rhs = findAssignment(code, 'headers');
    if (rhs && hasReadDoorBuilder(rhs)) return true;
  }
  return false;
}

export function credentialIn(code, callText, kind) {
  // ⚠️⚠️ **读门钥匙构建器 ⇒ 两把都递** ⇒ ⇒ admin 与 shadow **都算「递了」**
  // ⇒ ⇒ 「拿不拿得到」由**可达性**那一半决定（Tauri 恒有 / web 用户自备 /
  // ⇒ ⇒ ⇒ 桌面影子锁无处可配），**不由**这一发决定。
  if (readDoorBuilderIn(code, callText)) {
    return { ok: true, how: '走**读门钥匙构建器**（影子锁 ∪ admin token ⇒ 两把都递）' };
  }
  const CRED =
    kind === 'admin'
      ? new RegExp('\\b(' + ADMIN_GETTER + '|' + ADMIN_HEADER + ')\\b')
      : new RegExp('\\b(' + SHADOW_GETTER + '|' + SHADOW_HEADER + ')\\b');

  // ① / ② `headers: <表达式或对象字面量>`
  const value = headerValue(callText);
  if (value !== null) {
    if (CRED.test(value)) return { ok: true, how: '直接带 ' + kind + ' 凭据' };
    // 值是一个裸标识符 ⇒ 追它的赋值。
    const ident = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*$/.exec(value);
    if (ident) {
      const rhs = findAssignment(code, ident[1]);
      if (rhs && CRED.test(rhs)) {
        return { ok: true, how: 'headers = ' + ident[1] + '（它来自 ' + kind + ' 凭据）' };
      }
      // ⚠️ 凭据可能在**赋值之后**才被塞进去（SSE 那条就是这样）⇒ ⇒ 追「变异」。
      if (credentialViaMutation(code, ident[1], kind)) {
        return { ok: true, how: 'headers = ' + ident[1] + '（它后来被塞过 ' + kind + ' 凭据）' };
      }
      return { ok: false, how: 'headers = ' + ident[1] + '，但它不带 ' + kind + ' 凭据' };
    }
    return { ok: false, how: '有 headers，但不是 ' + kind + ' 凭据' };
  }

  // ③ `{ headers }` —— 简写属性 ⇒ 值是同名变量。
  const shorthand = /[{,]\s*headers\s*[,}]/.test(callText);
  if (shorthand) {
    const rhs = findAssignment(code, 'headers');
    if (rhs && CRED.test(rhs)) {
      return { ok: true, how: 'headers（简写）—— 它来自 ' + kind + ' 凭据' };
    }
    if (credentialViaMutation(code, 'headers', kind)) {
      return { ok: true, how: 'headers（简写）—— 它后来被塞过 ' + kind + ' 凭据' };
    }
    return { ok: false, how: 'headers（简写）—— 但它不带 ' + kind + ' 凭据' };
  }

  return { ok: false, how: '这个请求**根本没带 headers**' };
}

/**
 * 这一发**能不能过**这道门？
 *
 * ⚠️ 门认**好几把**钥匙时（读门 = shadow **或** admin）⇒ 有**任意一把**就行。
 * @param {string[]} accepts 这道门认的钥匙（`shadow` / `admin` / `internal`）
 */
export function canPassDoor(code, callText, accepts) {
  const clientCanHold = accepts.filter((k) => k !== 'internal');
  if (clientCanHold.length === 0) {
    return {
      ok: false,
      how: '这道门只认端脑进程内的内部凭据 ⇒ 客户端根本过不了（也不该过）',
    };
  }
  const tried = [];
  for (const kind of clientCanHold) {
    const r = credentialIn(code, callText, kind);
    if (r.ok) return { ok: true, how: r.how + '（这道门认 ' + clientCanHold.join(' 或 ') + '）' };
    tried.push(kind + '：' + r.how);
  }
  return { ok: false, how: '没有这道门认的凭据 —— ' + tried.join('；') };
}

/* ==================================================================== *
 * 第三族客户端：Rust 宿主腿（Tauri）
 * ==================================================================== *
 *
 * ⚠️⚠️ **「分母缺一族」这个病**（本段存在的理由）：
 * 打大脑面 `x-admin-token` / `x-shadow-key` 那几张门，客户端有**三族**：
 *   ① TS（桌面前端）② Dart（移动端）③ **Rust（`shadow-desktop/src-tauri/src`）**。
 * Rust 那一腿**比 TS 更靠近门** —— 它是真进程里 `reqwest` 发的那一发 ——
 * 而凭据闸的分母只数①② ⇒ ⇒ **19 处生产请求在尺子的视野之外**。
 * 「闸绿」≠「这一族被量过」（与「在册 ≠ 可达」「送到 ≠ 生效」同一族）。
 *
 * ## Rust 那一族的「每一跳」是**三跳**，不是一跳
 *
 *   1. 请求链上挂了构建器 —— `.headers(brain_headers())`
 *   2. 构建器**真插**那个头 —— `headers.insert(HeaderName::from_static("x-admin-token"), v)`
 *      （⚠️ 只在字符串里提到头名、没有 insert ⇒ 尺子钝）
 *   3. 值来自**真源** —— `crate::admin_token::admin_token()`
 *      （⚠️ 只读 env 或写死字面量 ⇒ 「有钥匙」是假话；
 *      ⇒ 写死字面量正是 auth-backdoors 那一族要拦的形状）
 *
 * ⚠️ 钥匙住在 **helper 定义**里（`brain_get`/`brain_post`/…），调用点只递
 * base+path ⇒ ⇒ 判据必须在**helper 定义**处取 attach，再把结论**摊到每个调用点**。
 * （若按调用点所在函数体裸搜 `.headers(` ⇒ 调用点没有它 ⇒ ⇒ **假红**。）
 */

/** Rust 里认得的凭据头名 ⇒ kind。 */
export const RUST_HEADER_KINDS = {
  'x-admin-token': 'admin',
  'x-shadow-key': 'shadow',
  'x-internal-token': 'internal',
};

/**
 * 「真源」那一格：admin token 的**唯一**来源（进程内 OnceLock）。
 * ⚠️ 只读 env / 写死字面量 ⇒ 不算真源 ⇒ 判红（钥匙来路不明 = 后门形状）。
 */
export const RUST_ADMIN_TRUTH_SOURCE =
  /\badmin_token\s*\(\s*\)|\bget_admin_token\s*\(\s*\)|\bdesktop_admin_token\s*\(\s*\)/;

/** `#[cfg(test)]`／`#[cfg(...test...)]` 的**区间**（行号不变 ⇒ 只判生产区）。 */
export function rustTestRanges(code) {
  const out = [];
  const re = /#\[\s*cfg\s*\(([^)]*)\)\s*\]/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    if (!/\btest\b/.test(m[1])) continue;
    const open = code.indexOf('{', m.index + m[0].length);
    if (open < 0 || open > m.index + m[0].length + 200) continue;
    const close = matchBrace(code, open);
    if (close < 0) continue;
    out.push([m.index, close]);
    re.lastIndex = close + 1;
  }
  return out;
}

/** fn 定义（`pub`／`pub(crate)`／`async` 都认）＋ 参数表 + 函数体。 */
export function rustFnRanges(code) {
  const out = [];
  const re = /\bfn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    const open = m.index + m[0].length - 1;
    const close = matchDelim(code, open);
    if (close < 0) continue;
    const brace = code.indexOf('{', close + 1);
    if (brace < 0 || brace > close + 400) continue;
    const end = matchBrace(code, brace);
    if (end < 0) continue;
    const params = splitTopLevelRust(code.slice(open + 1, close)).map((p, i) => {
      const id = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(p.trim());
      return { name: id ? id[1] : null, index: i };
    });
    out.push({ name: m[1], start: m.index, end, body: code.slice(brace + 1, end), params });
    re.lastIndex = end;
  }
  return out;
}

/** 按顶层逗号切（括号配平、字符串/char-lifetime 跳过）。 */
export function splitTopLevelRust(text) {
  const out = [];
  let depth = 0, start = 0, i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') { i = skipString(text, i); continue; }
    if (ch === "'") { i = skipCharOrLifetime(text, i); continue; }
    if (ch === '(' || ch === '[' || ch === '{') { depth++; i++; continue; }
    if (ch === ')' || ch === ']' || ch === '}') { if (depth > 0) depth--; i++; continue; }
    if (ch === ',' && depth === 0) { out.push(text.slice(start, i)); start = i + 1; i++; continue; }
    i++;
  }
  out.push(text.slice(start));
  return out;
}

/** `open` 那个 `(` 的第 nth（0 基）个顶层参数文本。 */
export function rustArgAt(code, open, nth) {
  return splitTopLevelRust(firstArgOfRust(code, open))[nth] ?? null;
}

function firstArgOfRust(code, open) {
  let depth = 0, i = open + 1;
  while (i < code.length) {
    const ch = code[i];
    if (ch === '"') { i = skipString(code, i); continue; }
    if (ch === "'") { i = skipCharOrLifetime(code, i); continue; }
    if (ch === '(' || ch === '{' || ch === '[') { depth++; i++; continue; }
    if (ch === ')' || ch === '}' || ch === ']') {
      if (depth === 0) return code.slice(open + 1, i);
      depth--; i++; continue;
    }
    i++;
  }
  return code.slice(open + 1);
}

/**
 * 请求链：`<客户端>.get(...)... .send()`。
 * ⚠️ 只认**客户端 receiver**（`client`／`reqwest`／`.new()`）⇒ ⇒
 * `map.get(key)` 这种同名方法不会被当成一发请求（否则尺子会数字典读取）。
 */
export function rustRequestChain(body) {
  const re = /\.([a-z]+)\s*\(/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const method = m[1].toUpperCase();
    if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'].includes(method)) continue;
    const receiver = body.slice(Math.max(0, m.index - 60), m.index);
    if (!/(client|reqwest|\.new\(\))/i.test(receiver)) continue;
    const open = m.index + m[0].length - 1;
    const url = firstArgOfRust(body, open);
    if (!url.trim()) continue;
    const send = body.indexOf('.send(', open);
    if (send < 0) continue;
    return { method, url, urlPos: m.index, sendPos: send };
  }
  return null;
}

/**
 * 这一跳**真递**了哪几把钥匙 —— 两个形状都要认：
 *   A. `.headers(<ident>)` / `.headers(<ident>())` ⇒ 查构建器 registry
 *   B. `.header("x-admin-token", value)` ⇒ 就地递
 *
 * ⚠️⚠️ 旧版只认裸标识符（`\.headers\(\s*([A-Za-z_]\w*)\s*\)`）⇒ ⇒
 * `.headers(brain_headers())`（**带括号**的真形状）**扫不到** ⇒ ⇒ 假红。
 * ⚠️ 钥匙必须在 `.send()` **之前**递。
 */
export function rustChainAttaches(body, builders, sendPos, params = []) {
  const out = [];
  const guards = rustConditionRanges(body);
  const guardOf = (pos) => guards.find((g) => pos > g.start && pos < g.end) || null;
  // ⚠️⚠️ **这一格曾经是假红的入口**：只认裸标识符的 `.headers(brain_headers())`
  // ⇒ 而宿主腿里跨模块的写法是 `.headers(crate::provider_manager::brain_headers())`
  // ⇒ 正则**不匹配** ⇒ 这一发「没递任何头」⇒ 真递钥匙的形状被判 401。
  // ⇒ ⇒ 通形:**尺子只认一种写法，另一写法就失明**（与「只认带 scheme 的 URL」同族）。
  const re =
    /\.headers\(\s*((?:[A-Za-z_][A-Za-z0-9_]*::)*[A-Za-z_][A-Za-z0-9_]*)(?:\s*\(\s*\))?\s*\)|\.header\(\s*("[^"]+)"\s*,/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    if (m.index > sendPos) continue;
    const guard = guardOf(m.index);
    const conditional = !!guard && /\.is_empty\s*\(\s*\)/.test(guard.cond);
    if (m[1]) {
      // `crate::provider_manager::brain_headers` ⇒ 构建器登记住在**函数名**那一层，
      // 所以查表用最后一段；`via` 保留全路径，读读数的人能看到是哪模块。
      const ident = m[1].split('::').filter(Boolean).pop();
      const builder = builders.get(ident);
      if (builder) {
        // ⚠️⚠️ **条件性不许停在构建器那一跳**：构建器内部 `if !token.is_empty()`
        // 里的 insert ⇒ 每一发都是条件挂 ⇒ 站点也必须判条件挂。
        // 旧版只量**站点**那一层的条件 ⇒ 构建器行 ❌、站点行 ✅ ⇒
        // 「打印里的红」与「判决里的红」脱钩 ⇒ **失败长得像成功**。
        // ⇒ ⇒ 通形:**上一跳的缺陷要往下传**（与「送到 ≠ 生效」同一族，
        // 只是方向相反：上游坏 ⇒ 下游跟着坏）。
        for (const t of builder.pairs) {
          out.push({
            ...t,
            via: ident,
            pos: m.index,
            conditional: conditional || t.conditional,
            cond: guard ? guard.cond : t.cond,
          });
        }
      } else {
        out.push({
          kind: null,
          via: ident,
          ok: false,
          unresolved: true,
          why: `.headers(${ident}) —— ${ident} 不是认得的钥匙构建器 ⇒ 判不了`,
          pos: m.index,
          conditional,
          cond: guard ? guard.cond : null,
        });
      }
    } else {
      // ⚠️ 捕获组带引号（`"x-admin-token"`）⇒ 不剥引号 ⇒ 查不到 kind ⇒ ⇒
      // **真递钥匙的 inline 形状被判成「不是凭据头」**（假红比假绿更坑：
      // 会让人去改已经改对的代码）。
      const header = m[2].replace(/"/g, '');
      const name = header.toLowerCase();
      const kind = RUST_HEADER_KINDS[name] ?? null;
      // ⚠️⚠️ **这里曾经是一把钝尺**：正则 `m[0]` 是 `.header("x-admin-token",`
      // （含头名与逗号），按 `m.index + m[0].length - 1` 算「开括号」⇒ 算到的其实是
      // **逗号** ⇒ 从逗号往后找 `)` ⇒ 只剩值本身 ⇒ `splitTopLevelRust` 只有一格
      // ⇒ `argAt(…, 1)` 取到 `null` ⇒ ⇒ **值永远是空串** ⇒ 「来自真源（）」恒绿。
      // ⇒ 「inline 头写死字面量／只读 env／值住在参数里」这一族**结构性看不见**
      // ⇒ ⇒ 通形:**取参数要从开括号算，不是从正则的末尾算**（正则多吃掉几个字符，
      // 尺子就钝一格，而自检照样绿——旧 R6 那条「绿」是巧合，不是判据）。
      const open = body.indexOf('(', m.index);
      const value = (rustArgAt(body, open, 1) || '').trim();
      if (!kind) {
        out.push({ kind: null, header, via: 'inline:' + header, ok: false, unknownHeader: true,
          why: `递的头 ${header} 不是凭据头`, pos: m.index, conditional, cond: guard ? guard.cond : null });
        continue;
      }
      out.push({ kind, header, via: 'inline:' + header, ...rustValueTruth(kind, value, body, params), pos: m.index, conditional, cond: guard ? guard.cond : null });
    }
  }
  return out;
}

/**
 * 一个头值**到底是不是一把真钥匙**（第 2、3 跳）：
 *   - 写死字面量 ⇒ 假（后门形状）；
 *   - admin 那一把必须来自真源 `admin_token()`（env 单独读 ⇒ 不算）；
 *   - **钥匙住在函数参数里** ⇒ 「判不了」——真值在**调用点**那一层，
 *     静态看不见 ⇒ 不许说「来自真源」。
 *
 * ⚠️⚠️ 这一格是**补二十九**新钉的牙（旧版恒判「来自真源」⇒ 假绿）：
 * 桌面宿主腿里 `identity_import(code, shadow_key)` 的钥匙是**前端递进来的参数**，
 * 而桌面前端**没有**影子锁可配（`telencephalon_http.rs:395` 原话：「桌面前端的
 * `X-Shadow-Key` 仍然递不出来 ⇒ 它走的是 admin 那一支」）⇒ ⇒ 那一跳挂在
 * `if !shadow_key.trim().is_empty()` 里 ⇒ ⇒ **参数为空时不带钥匙** ⇒ ⇒ 必 401。
 * 「挂了一个条件里的钥匙」与「没挂钥匙」在界面上**长得一模一样**。
 */
export function rustValueTruth(kind, value, body, params = []) {
  const literal = /^\s*"[^"]*"\s*$/.test(value) || /from_static\s*\(\s*"[^"]*"\s*\)/.test(value);
  if (literal) return { ok: false, why: '值是写死的字面量 ⇒ 不是真钥匙' };
  if (kind === 'admin' && !RUST_ADMIN_TRUTH_SOURCE.test(body)) {
    return { ok: false, why: '值没有来自真源 admin_token()（只读 env／来源不明）' };
  }
  // 值形状 `shadow_key` / `&shadow_key` / `shadow_key.trim()` ⇒ 根名字是**参数**
  const root = /^\s*(&\s*)?([A-Za-z_][A-Za-z0-9_]*)(?:\s*\.\s*[A-Za-z_]+\s*\(\s*\))?\s*$/.exec(value);
  if (root && params.some((p) => p.name === root[2])) {
    return {
      ok: false,
      unresolved: true,
      why: `钥匙住在**函数参数** ${root[2]} 里 ⇒ 真值由调用方递进来，静态看不见 ⇒ 判不了（不许说「来自真源」）`,
    };
  }
  return { ok: true, why: '来自真源（' + (value || '').slice(0, 40) + '）' };
}

/**
 * 「钥匙构建器」registry：一个 fn 若**真插**某个凭据头 ⇒ 它是构建器。
 *
 * ⚠️⚠️ 判据落在 **insert/append/header 调用**上，不是「字符串里出现头名」：
 * 只把 `"x-admin-token"` 写在注释或字符串里而不 insert ⇒ ⇒ 尺子**不能**把它当成
 * 「递了钥匙」（否则「构建器存在」这一格是**假绿**）。
 */
export function rustHeaderBuilders(code) {
  const map = new Map();
  for (const fn of rustFnRanges(code)) {
    const pairs = [];
    const guards = rustConditionRanges(fn.body);
    const re = /\.(insert|append|header)\s*\(/g;
    let m;
    while ((m = re.exec(fn.body)) !== null) {
      const open = m.index + m[0].length - 1;
      const nameArg = (rustArgAt(fn.body, open, 0) || '').trim();
      const lit = /"([^"]+)"/.exec(nameArg);
      const name = lit ? lit[1].toLowerCase() : null;
      if (!name) continue;
      const kind = RUST_HEADER_KINDS[name] ?? null;
      const value = kind ? (rustArgAt(fn.body, open, 1) || '').trim() : '';
      const guard = guards.find((g) => m.index > g.start && m.index < g.end) || null;
      const conditional = !!guard && /\.is_empty\s*\(\s*\)/.test(guard.cond);
      pairs.push({
        header: name,
        kind,
        via: fn.name,
        ...(kind ? rustValueTruth(kind, value, fn.body, fn.params) : { ok: false, why: `递的头 ${name} 不是凭据头` }),
        conditional,
        cond: guard ? guard.cond : null,
        pos: m.index,
      });
    }
    if (pairs.length) map.set(fn.name, { name: fn.name, body: fn.body, start: fn.start, pairs });
  }
  return map;
}

/** URL 表达式里的**路径部分**（`format!("{}{}", base, "/models/providers")` ⇒ `/models/providers`）。 */
export function rustUrlPathOf(urlExpr) {
  const t = (urlExpr || '').trim();
  const fmt = /^\s*&?\s*format!\s*\((.*)\)\s*$/s.exec(t);
  if (fmt) {
    const args = splitTopLevelRust(fmt[1]);
    const joined = args.map((a) => {
      const lit = /^\s*(&\s*)?"([^"]*)"$/.exec((a || '').trim());
      // ⚠️ **组 2 才是头名／路径** —— 组 1 是那个可选的 `&`。
      // 取 lit[1] ⇒ 每个字面量都拼成空串 ⇒ ⇒ 整份 URL 变成 "" ⇒ ⇒
      // **这张尺子永远认不出路径** ⇒ ⇒ inline 站点全被归成「另一张路由」
      // ⇒ ⇒ 分母静默缩水（真缺陷能长期存活的原因，与「只认裸标识符的
      // `.headers(`」同族）。
      return lit ? lit[2] : '{}';
    }).join('');
    const m = /^[a-z][a-z0-9+.-]*:\/\/[^/]*(\/.*)?$/i.exec(joined);
    if (m) return (m[1] || '/').replace(/\{\}+/g, '{}');
    // ⚠️ **没有 scheme 的真形状**：`format!("{}{}", base, "/models/providers")`
    // ⇒ 拼完是 `{}{}{}/models/providers` —— 占位符就是 base。
    // 不剥这一截 ⇒ ⇒ 路径**认不出** ⇒ ⇒ 这一发被归成「另一张路由」
    // ⇒ ⇒ 分母缩水（与「只认裸标识符的 `.headers(`」同一族：
    // **尺子只认一种写法，另一写法就失明**）。
    const slash = joined.indexOf('/');
    if (slash >= 0) return joined.slice(slash).replace(/\{\}+/g, '{}');
    return null;
  }
  const lit = /^\s*&?\s*"([^"]*)"$/.exec(t);
  if (lit) {
    const m = /^[a-z][a-z0-9+.-]*:\/\/[^/]+(\/.*)?$/i.exec(lit[1]);
    return m ? (m[1] || '/') : (lit[1].startsWith('/') ? lit[1] : null);
  }
  return null;
}

/** 把 `format!("/models/providers/{}", id)` 归一成可匹配的路径模式。 */
export function rustPathPattern(argText) {
  const t = (argText || '').trim();
  const fmt = /^\s*&?\s*format!\s*\(\s*"([^"]*)"/.exec(t);
  if (fmt) return fmt[1].replace(/\{[^}]*\}/g, '{}');
  const lit = /^\s*&?\s*"([^"]*)"$/.exec(t);
  if (lit) return lit[1];
  return null;
}

/**
 * base 归因：这一发打的是**哪张面**？
 * ⚠️ 与 TS 闸的 NEURON／UNKNOWN 口径同形 —— **别的面不判**，
 * 「判不了」要**说出来**（不许静默丢掉）。
 */
export function rustBaseFace(expr) {
  const t = (expr || '').trim();
  if (!t) return { face: 'unknown', why: 'base 是空的' };
  if (/\bbrain_base\s*\(\s*\)/.test(t) || /DEFAULT_ADDR/.test(t)) return { face: 'brain' };
  if (/neuron|prefrontal|opencode/i.test(t)) return { face: 'other', why: '别的面：' + t.slice(0, 30) };
  const lit = /^\s*&?\s*"([^"]*)"$/.exec(t);
  if (lit) return { face: 'other', why: '写死地址：' + lit[1] };
  const fmt = /^\s*&?\s*format!\s*\(\s*"([^"]*)"/.exec(t);
  if (fmt) return { face: 'other', why: '别的进程／运行时 base：' + fmt[1] };
  return { face: 'unknown', why: 'base 来源认不出来：' + t.slice(0, 40) };
}

/**
 * helper 的 URL 形状：`brain_get(base, path)` ⇒ base 来自参数 0、path 来自参数 1。
 * 认不出 ⇒ null ⇒ 调用点**判不了**（照实报告）。
 */
export function rustHelperShape(fn, chain) {
  const url = (chain.url || '').trim();
  const names = fn.params.map((p) => p.name);
  const baseIdx = names.findIndex((n) => /^(base|addr|host)$/.test(n || ''));
  const pathIdx = names.findIndex((n) => /^(path|route|endpoint)$/.test(n || ''));
  if (baseIdx >= 0 && pathIdx >= 0) return { baseIdx, pathIdx, staticPath: null };
  if (baseIdx >= 0 && rustPathPattern(url)) return { baseIdx, pathIdx: -1, staticPath: rustPathPattern(url) };
  return null;
}

// ⚠️ 尺子搬家记录：这里曾经有一把**第二尺子**（`rustRouteMatch`：段数相等 +
// `{}` 通配），它只认 providers 那一族路由的形状 ⇒ ⇒ 权威门表里的 `*` 尾巴／
// `auto`／前缀匹配**一概看不见** ⇒ ⇒ 「分母缺一门」。路由→门这一跳现在**只剩**
// `lib/door-policy.mjs` 的 `doorOfCall`（镜像 + 一致性闸判过）
// ⇒ ⇒ 通形:**同一件事不许有两份实现**。

/**
 * 「钥匙挂在条件里」这一格的尺子：找出**条件块**的区间。
 *
 * ⚠️ 判据只在条件里有 `.is_empty()` 时才咬 ⇒ ⇒ 构建器里那个
 * `if let Ok(value) = HeaderValue::from_str(&token)`（值构不成头就不挂头，
 * **fail-closed**）不算「挂在条件里」——它判的是「能不能构成头」，
 * 不是「这把钥匙存不存在」。把两者混为一谈 ⇒ ⇒ 真构建器被判红。
 */
export function rustConditionRanges(body) {
  const out = [];
  const re = /\bif\b/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const brace = body.indexOf('{', m.index);
    if (brace < 0) continue;
    const end = matchBrace(body, brace);
    if (end < 0) continue;
    out.push({ start: brace, end, cond: body.slice(m.index + 2, brace).trim() });
  }
  return out;
}

/**
 * URL 表达式若是**本地绑定**（`let url = format!("http://{}/x", DEFAULT_ADDR);
 * client.get(&url)` ⇒ 链上的 `&url`），解析回真表达式。
 *
 * ⚠️ 不解析 ⇒ 「URL 是运行时值」这一格**永远判不了** ⇒ ⇒ 尺子钝。
 * ⚠️ 参数名不解析（它的真值在**调用点**那一层，另一条路径已经处理）。
 */
export function rustResolveLocal(body, urlText, params) {
  const t = (urlText || '').trim().replace(/^&/, '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(t)) return urlText;
  if ((params || []).some((p) => p.name === t)) return urlText;
  const re = new RegExp('\\b(?:let\\s+)?(?:mut\\s+)?' + t + '\\s*=\\s*');
  const m = re.exec(body);
  if (!m) return urlText;
  // ⚠️ 真形状常常**跨行**：
  //   let url = format!(
  //       "http://{}/shadow/v1/identity",
  //       crate::telencephalon_http::DEFAULT_ADDR
  //   );
  // ⇒ ⇒ 按「第一个换行」截断 ⇒ 只拿到 `format!(` ⇒ ⇒ 这一发变成「判不了」
  // ⇒ ⇒ 尺子钝（与「按第一个逗号截断 headers」同一族教训）。
  let i = m.index + m[0].length, depth = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === '"') { i = skipString(body, i); continue; }
    if (ch === "'") { i = skipCharOrLifetime(body, i); continue; }
    if (ch === '(' || ch === '[' || ch === '{') { depth++; i++; continue; }
    if (ch === ')' || ch === ']' || ch === '}') { if (depth > 0) depth--; i++; continue; }
    if (ch === ';' && depth === 0) return body.slice(m.index + m[0].length, i);
    i++;
  }
  return body.slice(m.index + m[0].length);
}

/**
 * 扫 Rust 宿主腿（`src-tauri/src`）。
 * @param {Array<{rel:string, raw:string}>} sources 已读好的文件
 * @param {Array} entries **权威门表**（`telencephalon/src/api/door_policy.txt`）
 *   经 `lib/door-policy.mjs` 解析出的镜像条目 —— 不是 providers.rs 那一族路由。
 *
 * ⚠️⚠️ **两遍**：helper 与构建器是**跨文件**的（`brain_get` 住在
 * provider_manager.rs，调用点在 external_tools.rs）⇒ ⇒ 第一遍建**全局** registry，
 * 第二遍才判站点。只按文件内 registry 判 ⇒ ⇒ 跨文件调用点**不进分母**
 * ⇒ ⇒ 「分母缺一族」变成「分母缺一文件」——同一个病，换了一层皮。
 */
export function scanRustHost(sources, entries) {
  const red = [], unknown = [], green = [], test = [], other = [], unlisted = [], builders = [];

  const parsed = sources.map((src) => {
    const code = stripComments(src.raw, { nested: true, rust: true });
    return {
      rel: src.rel, code,
      lineOf: makeLineIndex(code),
      ranges: rustTestRanges(code),
      fns: rustFnRanges(code),
      builders: rustHeaderBuilders(code),
    };
  });

  const globalBuilders = new Map();
  for (const p of parsed) for (const [k, v] of p.builders) if (!globalBuilders.has(k)) globalBuilders.set(k, v);

  // ⚠️ **只有被链上引用过的头源才算「构建器」**。一个发请求的 fn 里 inline 挂头
  // （`identity_import` 那种）是**站点**，不是构建器 ⇒ 不筛 ⇒ 同一处报两次
  // （一次「构建器 ❌」＋一次「站点 ❌」）⇒ 「红」这一格的分母含糊。
  const referenced = new Set();
  const refRe = /\.headers\(\s*((?:[A-Za-z_][A-Za-z0-9_]*::)*[A-Za-z_][A-Za-z0-9_]*)/g;
  for (const p of parsed) {
    let mm;
    while ((mm = refRe.exec(p.code)) !== null) {
      referenced.add(mm[1].split('::').filter(Boolean).pop());
    }
  }

  // 「钥匙构建器」单独报 —— 第 2/3 跳的牙在这里。
  for (const p of parsed) {
    for (const b of p.builders.values()) {
      if (!b.pairs.some((x) => x.kind)) continue;
      if (!referenced.has(b.name)) continue;
      builders.push({
        rel: p.rel, line: p.lineOf(b.start), name: b.name,
        ok: b.pairs.some((x) => x.kind && x.ok && !x.conditional),
        headers: b.pairs.map((x) => x.header).join(', '),
        why: b.pairs
          .map((x) => (x.conditional ? `挂在条件里（if ${x.cond}）⇒ 条件为假时这一发不带这一头` : x.why))
          .join('；'),
      });
    }
  }

  // helper registry（全局）：URL 由参数拼出来的 fn ⇒ 它的「站点」是**调用点**。
  const helpers = new Map();
  for (const p of parsed) {
    const visible = new Map([...globalBuilders, ...p.builders]);
    for (const fn of p.fns) {
      const chain = rustRequestChain(fn.body);
      if (!chain) continue;
      const shape = rustHelperShape(fn, chain);
      if (!shape) continue;
      helpers.set(fn.name, {
        fn, chain, shape,
        attaches: rustChainAttaches(fn.body, visible, chain.sendPos, fn.params),
        defRel: p.rel, defLine: p.lineOf(fn.start),
      });
    }
  }

  const pushSite = (rec, attaches) => {
    const verdict = rustAttachesPass(attaches, rec.accepts);
    if (verdict.ok) green.push(rec);
    else if (verdict.unknown) unknown.push({ ...rec, why: verdict.why });
    else red.push({ ...rec, why: verdict.why });
  };

  // ── 站点 A：helper 的调用点（跨文件） ──
  for (const helper of helpers.values()) {
    const callRe = new RegExp('(?<![A-Za-z0-9_])' + helper.fn.name + '\\s*\\(', 'g');
    for (const p of parsed) {
      let m;
      while ((m = callRe.exec(p.code)) !== null) {
        if (p.rel === helper.defRel && m.index >= helper.fn.start && m.index <= helper.fn.end) continue;
        const open = m.index + m[0].length - 1;
        const line = p.lineOf(m.index);
        const baseArg = rustArgAt(p.code, open, helper.shape.baseIdx);
        const pathArg = helper.shape.pathIdx >= 0
          ? rustArgAt(p.code, open, helper.shape.pathIdx)
          : helper.shape.staticPath;
        const pattern = rustPathPattern(pathArg);
        const attachText = helper.attaches.map((a) => a.via).join(',') || '无';
        if (p.ranges.some(([a, b]) => m.index >= a && m.index <= b)) {
          // ⚠️ 测试区里的调用点**不在分母**（它们打的是假端脑），
          // 但照实记录 —— 「分母 17」这个数要有出处。
          test.push({ rel: p.rel, line, route: helper.chain.method + ' ' + (pattern || '(路径认不出)'), via: attachText, why: '测试区（假端脑）⇒ 不在分母' });
          continue;
        }
        // ⚠️ **先归面，再判门**：权威门表里有 `/v1/* * auto` 这样的行，
        // 若先查门，打**别的进程**的 base（neuron／opencode／写死地址）
        // 也被归进「大脑面」⇒ ⇒ 假红。分母的定义要先于分母的判。
        const face = rustBaseFace(baseArg);
        if (face.face === 'other') {
          other.push({ rel: p.rel, line, route: helper.chain.method + ' ' + (pattern || '(路径认不出)'), why: face.why });
          continue;
        }
        if (face.face === 'unknown') {
          unknown.push({ rel: p.rel, line, route: helper.chain.method + ' ' + (pattern || '(路径认不出)'), why: 'base 来源认不出来 ⇒ 对端是哪台机器判不了' });
          continue;
        }
        if (!pattern) {
          unknown.push({ rel: p.rel, line, route: helper.chain.method + ' (路径认不出)', why: 'helper 调用点的路径是运行时值 ⇒ 静态判不了路由' });
          continue;
        }
        const call = doorOfCall(pattern, helper.chain.method, entries);
        if (call.door === 'closed') {
          unlisted.push({ rel: p.rel, line, route: helper.chain.method + ' ' + pattern, why: '未进门型表 ⇒ 服务端默认关；该不该进表由 check-door-policy 判' });
          continue;
        }
        if (!call.accepts) {
          unknown.push({ rel: p.rel, line, route: helper.chain.method + ' ' + pattern, why: '门表那一格的门型认不出 ⇒ 判不了' });
          continue;
        }
        if (call.accepts.length === 0) {
          green.push({ rel: p.rel, line, route: helper.chain.method + ' ' + call.pattern, via: attachText, door: 'open', accepts: [] });
          continue;
        }
        pushSite({ rel: p.rel, line, route: helper.chain.method + ' ' + call.pattern, via: attachText, door: call.door, accepts: call.accepts, helper: helper.fn.name }, helper.attaches);
      }
    }
  }

  // ── 站点 B：inline 请求（URL 住在函数体里） ──
  for (const p of parsed) {
    for (const fn of p.fns) {
      if (helpers.has(fn.name)) continue; // 站点在调用点，定义处不算
      const chain = rustRequestChain(fn.body);
      if (!chain) continue;
      const visible = new Map([...globalBuilders, ...p.builders]);
      const attaches = rustChainAttaches(fn.body, visible, chain.sendPos, fn.params);
      const urlExpr = rustResolveLocal(fn.body, chain.url, fn.params);
      const pattern = rustUrlPathOf(urlExpr) ?? rustPathPattern(urlExpr);
      const line = p.lineOf(fn.start);
      const attachText = attaches.map((a) => a.via).join(',') || '无';
      if (p.ranges.some(([a, b]) => fn.start >= a && fn.start <= b)) {
        test.push({ rel: p.rel, line, route: chain.method + ' ' + (pattern || '?'), via: attachText, why: '测试区（假端脑）⇒ 不在分母' });
        continue;
      }
      const face = rustBaseFace(urlExpr);
      if (face.face === 'other') {
        other.push({ rel: p.rel, line, route: chain.method + ' ' + (pattern || '(外部 URL)'), why: face.why });
        continue;
      }
      if (!pattern) {
        // 对端来源静态不可判 —— 分两种，别糊在一起：
        //   ① fn 体内**没有**大脑 base 词元 ⇒ 对端由调用方传入（外部地址）
        //      ⇒ 不是这张门 ⇒ 归「别的面」（不误伤）；
        //   ② fn 体内**有**大脑 base，路径却是运行时值 ⇒ 真「判不了」
        //      ⇒ 照实报告，不许静默丢掉。
        if (!/DEFAULT_ADDR|brain_base|telencephalon_http/.test(fn.body)) {
          other.push({ rel: p.rel, line, route: chain.method + ' (URL 由调用方传入)', why: 'fn 内没有大脑 base 词元 ⇒ 对端是外部地址，不是这张门' });
        } else {
          unknown.push({ rel: p.rel, line, route: chain.method + ' (URL 是运行时值)', why: '对端是大脑，但路径来自运行时值 ⇒ 静态判不了路由' });
        }
        continue;
      }
      const call = doorOfCall(pattern, chain.method, entries);
      if (call.door === 'closed') {
        unlisted.push({ rel: p.rel, line, route: chain.method + ' ' + pattern, why: '未进门型表 ⇒ 服务端默认关；该不该进表由 check-door-policy 判' });
        continue;
      }
      if (!call.accepts) {
        unknown.push({ rel: p.rel, line, route: chain.method + ' ' + pattern, why: '门表那一格的门型认不出 ⇒ 判不了' });
        continue;
      }
      if (call.accepts.length === 0) {
        green.push({ rel: p.rel, line, route: chain.method + ' ' + call.pattern, via: attachText, door: 'open', accepts: [] });
        continue;
      }
      pushSite({ rel: p.rel, line, route: chain.method + ' ' + call.pattern, via: attachText, door: call.door, accepts: call.accepts }, attaches);
    }
  }

  return { red, unknown, green, test, other, unlisted, builders, files: sources.length };
}

/**
 * 「这一发能不能过这道门」 —— Rust 版，**按确定性排序**：
 *   ① 有一把真钥匙（kind ∈ accepts 且 `ok`）⇒ 过；
 *   ② 钥匙挂在 `if !key.is_empty()` 里 ⇒ 条件为假时这一发**不带凭据** ⇒ 红；
 *   ③ 递的头不被这道门认 ⇒ 红；
 *   ④ 真值住在函数参数里 ⇒ 「判不了」（不判红、也不装绿）；
 *   ⑤ 递的头不是凭据 ⇒ 红。
 *
 * ⚠️⚠️ 顺序就是牙：真钥匙优先 ⇒ ⇒ 「admin 恒有 + shadow 挂在条件里」
 * 是**过**（有一把就够）；而「只有一把条件里的钥匙」是**红**。
 * 若把「判不了」排在最前 ⇒ ⇒ 条件里的钥匙会被记成「判不了」⇒ ⇒
 * 真缺陷**停在 unknown** 那一格（判不了比红更隐蔽）。
 */
export function rustAttachesPass(attaches, accepts) {
  if (!attaches.length) {
    return { ok: false, why: '这一跳没递任何头 ⇒ 门一上必 401' };
  }
  const acceptSet = new Set(accepts);
  // ⚠️⚠️ **这一格曾经是假绿的入口**：`ok` 量的是「值的形状是不是一把真钥匙」，
  // 不是「这一发**恒**带这把钥匙」。一把挂在 `if !key.is_empty()` 里的钥匙
  // 在①那一格与恒挂的钥匙**逐字同形** ⇒ 「条件为假时不带凭据」这一族
  // 结构性看不见 ⇒ ⇒ **通形:「钥匙真」与「钥匙恒挂」是两格**
  // （与「送到 ≠ 生效」「在册 ≠ 可达」同族）。
  for (const a of attaches) {
    if (a.kind && acceptSet.has(a.kind) && a.ok && !a.conditional) {
      return { ok: true, why: `${a.via} 递 ${a.header}（真钥匙，且恒挂）` };
    }
  }
  for (const a of attaches) {
    if (a.conditional && a.kind && acceptSet.has(a.kind)) {
      return { ok: false, why: `${a.via} 递 ${a.header} —— 挂在条件里（if ${a.cond}）⇒ 条件为假时这一发**不带任何凭据** ⇒ 必 401` };
    }
  }
  for (const a of attaches) {
    if (a.unresolved) return { ok: false, unknown: true, why: a.why };
    if (!a.kind) continue;
    if (!acceptSet.has(a.kind)) {
      return { ok: false, why: `递的是 ${a.header}（经由 ${a.via}），这道门只认 ${[...acceptSet].join('/')} ⇒ 必 401` };
    }
    if (!a.ok) return { ok: false, why: `${a.via} 递 ${a.header} —— ${a.why}` };
    return { ok: true, why: `${a.via} 递 ${a.header}（真钥匙）` };
  }
  return { ok: false, why: '递的头不是凭据 ⇒ 必 401' };
}
