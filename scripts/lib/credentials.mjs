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
// ⚠️ **`_headers`（移动端）**：encephalon_client 的读门构建器（影子锁 ∪
// admin，拿不到就不带）—— 裸 `_http.post/delete` 那一族用 `headers: _headers(...)`
// ⇒ ⇒ 只认桌面两个词元时**就地看失明** ⇒ ⇒ 明明递了两把钥匙却报「必 401」
// ⇒ ⇒ 假红。移动端四个同名实现（encephalon／brain_face／documents）全是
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

/**
 * 从 `start` 起取**一个表达式**，直到语句结束（深度 0 的 `;`／换行／闭括号）。
 *
 * ⚠️ 逗号**不**截断（对象字面量里的逗号是内容）。
 * ⇒ 「取表达式」这一跳**只有一把尺子**：变量赋值／类字段赋值／函数返回三处
 * 共用它 ⇒ 否则一处认逗号另一处不认 ⇒ 追链会漂（通形:**同一件事不许有两份实现**）。
 */
export function takeExpression(code, start) {
  let i = start;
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
    // ⚠️ **`\r` 也是行尾**：真现场是 CRLF ⇒ 行尾那一站是 `\r` 然后 `\n`。
    // 旧版只认 `\n` ⇒ 切出来的表达式尾巴带一个裸 `\r` ⇒
    // 「行尾逗号剥不掉」⇒ 对象字面量里的 base 整族假判不了
    // （Windows 独有的盲区：尺子看不见，不是代码有问题）。
    else if (ch === '\r' && depth === 0) break;
    else if (ch === '\n' && depth === 0) break;
    i++;
  }
  return code.slice(start, i);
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
  return takeExpression(code, m.index + m[0].length);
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
  // ⚠️ 名字里可能带**点**（`this.headers`／`opts.headers`）—— 不转义 ⇒
  // `.` 匹配任意字符 ⇒ 尺子喂饱自己（假绿）。
  const esc = name.replace(/[.$]/g, '\\$&');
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
/**
 * `headers: await this.doorHeaders(method)` —— 钥匙住在**委托方法**里：
 * 这一发的文本里**没有** `readDoorHeaders`／`X-Admin-Token` 任何词元 ⇒
 * 只认词元的尺子 return false ⇒ ⇒ 「必 401」的**假红**
 * （真现场：`documentsClient.ts:292`／`hippocampusClient.ts:118`／
 * `prefrontalClient.ts:371` 全是这一形状）。
 *
 * ⇒ 追**被调用那个函数的定义**，看它返回的东西里有没有那一格。
 * ⚠️ 追不到定义 ⇒ 不算「没递」⇒ 让「判不了」桶说话，不许猜。
 */
export function delegateBodies(code, value) {
  const re = /([A-Za-z_$][A-Za-z0-9_$]*(?:\s*\.\s*[A-Za-z_$][A-Za-z0-9_$]*)*)\s*\(/g;
  const out = [];
  let m;
  while ((m = re.exec(value || '')) !== null) {
    const name = m[1].trim().split('.').pop();
    if (!name) continue;
    const body = jsFunctionBody(code, name);
    if (body) out.push(body);
  }
  return out;
}

export function delegateReadDoorBuilder(code, value) {
  return delegateBodies(code, value).some((b) => hasReadDoorBuilder(b));
}

export function readDoorBuilderIn(code, callText) {
  const value = headerValue(callText);
  if (value !== null) {
    if (hasReadDoorBuilder(value)) return true;
    const ident = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*$/.exec(value);
    if (ident) {
      const rhs = findAssignment(code, ident[1]);
      if (rhs && hasReadDoorBuilder(rhs)) return true;
    }
    // 委托那一支：值是**调用**（不是裸标识符）⇒ 追函数体
    if (delegateReadDoorBuilder(code, value)) return true;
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
    // ⚠️ 钥匙住在**委托方法**里（`headers: { ...this.headers, ...(await this.doorHeaders(method)) }`）
    // ⇒ 这一发的文本里没有凭据词元 ⇒ 只认词元的尺子报「必 401」⇒ ⇒ 假红。
    for (const body of delegateBodies(code, value)) {
      if (CRED.test(body)) return { ok: true, how: '走**委托方法**（其函数体里带 ' + kind + ' 凭据）' };
    }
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
    if (rhs) {
      for (const body of delegateBodies(code, rhs)) {
        if (CRED.test(body)) return { ok: true, how: 'headers（简写）—— 委托方法的函数体里带 ' + kind + ' 凭据' };
      }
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
 * 桌面端 JS 腿：**先归面，再判门**（补三十二这一刀的共享判据）
 * ==================================================================== *
 *
 * 上一轮桌面端这一腿只有一把**扁平**尺子：
 *   `` `${API_BASE}/models/providers` `` —— base 必须是**一个裸标识符**，
 *   而且必须有一行 `const API_BASE = …`。
 * ⇒ ⇒ 真实客户端里 base 的四种写法**全都看不见** ⇒ ⇒ 那一发进「判不了」桶：
 *   ① URL 住在**上一条语句的变量**里（`const url = `${this.getBaseUrl()}…`; fetch(url)`）；
 *   ② base 是**类字段**（`this.baseUrl = …` —— `findAssignment` 结构上只认
 *      `const|let|var`，成员赋值进不了它的视野）；
 *   ③ base 是**方法调用**（`this.getBaseUrl()` —— 插值正则停在 `(`）；
 *   ④ 钥匙住在**委托方法**里（`headers: ...(await this.doorHeaders(method))`，
 *      构建器在**另一处**的函数体里 ⇒ 「调用名」这一跳没追）。
 * ⇒ ⇒ 桌面端那一腿的分母**不是「全判」而是「全判不了」**，而「判不了」在报告里
 *    跟「没问题」长得像（桶不同，但读者一眼看不出）⇒ 「尺子看不见」比「尺子判红」更危险。
 *
 * ⚠️⚠️ **「别的面」这一格必须有桶**：云端 provider（huggingface.co）、
 * peer 机器上的另一台端脑、局域网探活……这些**没有**我们的门 ⇒
 * 若把它们的路径喂进门表，`/v1/* * auto` 那一行会把**别的进程**的调用
 * 也纳进分母 ⇒ ⇒ **假红**（人家那台机器根本没有这道门）。
 * ⇒ 归面发生在判门**之前** ⇒ 「先归面，再判门」的顺序就是牙。
 */

/** 回环 host 的写法（真机上内嵌大脑也是回环，只是端口不同）。 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);

/** 表达式文本里的字面 host（没有 ⇒ null）。 */
export function literalHostOf(text) {
  const m = /https?:\/\/([A-Za-z0-9._-]+)(?::(\d+))?/i.exec(text || '');
  return m ? { host: m[1].toLowerCase(), port: m[2] } : null;
}

/**
 * 这个字面 host 属于**哪张面**？（对照大脑面的默认地址）
 *
 * ⚠️ **「别的面」这一格不能写成「不是回环就是别的进程」** —— 桌面端与移动端
 * 都支持「局域网上的另一台大脑」（发现式选择器配的就是这种地址），
 * 那**同一张面、同一套门** ⇒ 归大脑面；只有**端口也不是大脑那个端口**
 * 的写死 host（huggingface.co／天气 API／前额叶 8082）才是「别的面」。
 * ⇒ 口径与 Dart 腿的 `dartFace` 一致：写死外部 host ⇒ 不进分母。
 */
export function faceOfHost(host, brain) {
  if (!host) return null;
  const brainPort = brain.port || '';
  if (host.host === brain.host && (!host.port || host.port === brainPort)) {
    return { face: 'brain', why: '写死大脑面地址：' + host.host + (host.port ? ':' + host.port : '') };
  }
  if (brainPort && host.port === brainPort) {
    return { face: 'brain', why: '写死 host，但端口是大脑面那个端口 ⇒ 局域网上的另一台大脑：' + host.host + ':' + host.port };
  }
  if (LOOPBACK_HOSTS.has(host.host)) {
    return { face: 'other', why: '回环但端口不是大脑面：' + host.host + ':' + (host.port || '?') };
  }
  return { face: 'other', why: '写死外部 host：' + host.host };
}

/**
 * `this.<field> = <expr>`（类字段赋值）的**所有**表达式。
 * ⚠️ `==` 不是赋值 ⇒ 锚点带负向断言；否则 `if (this.baseUrl == x)` 会被当成赋值。
 */
export function jsMemberValues(code, field) {
  const esc = field.replace(/[$]/g, '\\$');
  const re = new RegExp('\\bthis\\s*\\.\\s*' + esc + '\\s*=(?!=)', 'g');
  const out = [];
  let m;
  while ((m = re.exec(code)) !== null) {
    const e = takeExpression(code, m.index + m[0].length);
    if (e.trim()) out.push(e);
  }
  return out;
}

/**
 * `<name>` 的**函数定义体**（`function name(){}`／`name(): T { ... }`／`name => ...`）。
 *
 * ⚠️ 调用点 `this.getBaseUrl()` 与定义 `getBaseUrl(): string {` 在文本上
 * **只差一个前缀** ⇒ ⇒ 判「定义」靠两格：
 *   ❶ 名字前面**不是** `.`（调用点总带 `this.`／对象前缀）；
 *   ❷ 括号之后（可带返回类型）紧跟 `{` 或 `=>`。
 * ⇒ 缺 ❶ ⇒ 每一个调用点都会被当成定义 ⇒ 尺子钝。
 */
export function jsFunctionBody(code, name) {
  const esc = name.replace(/[$]/g, '\\$');
  const re = new RegExp(
    '\\b' + esc + '\\s*\\([^()]*\\)\\s*(?::[^{=;\\n]+)?\\s*(?:=>|\\{)',
    'g',
  );
  let m;
  while ((m = re.exec(code)) !== null) {
    const before = code[m.index - 1];
    if (before && /[A-Za-z0-9_$.]/.test(before)) continue; // 调用点
    const open = m.index + m[0].length - 1;
    if (code[open] === '{') {
      const close = matchBrace(code, open);
      if (close !== -1) return code.slice(open + 1, close);
      return code.slice(open + 1);
    }
    return takeExpression(code, open + 1);
  }
  return null;
}

/** 形参默认值：`constructor(baseUrl: string = 'http://localhost:8082')`。 */
export function jsParamDefault(code, name) {
  const esc = name.replace(/[$]/g, '\\$');
  const re = new RegExp('\\b' + esc + '\\s*(?::[^=,;)]+)?=\\s*', 'g');
  let m;
  while ((m = re.exec(code)) !== null) {
    const before = code.slice(Math.max(0, m.index - 12), m.index);
    if (/[a-zA-Z0-9_$.,(]\s*$/.test(before)) {
      const e = takeExpression(code, m.index + m[0].length);
      if (e.trim()) return e;
    }
  }
  return null;
}

/**
 * 跨文件追 base —— `useEncephalonStore.getState().connection.baseUrl` 的
 * **那一格住在另一本文件** ⇒ 只在当前文件找赋值 ⇒ 看不见 ⇒ 「判不了」。
 *
 * ⚠️ 判据源是**导入语句本身**（不是文件名猜测）：`import { X } from './y'`
 * ⇒ 解析相对路径 ⇒ 在闸已经读过的源码表里找 `y` ⇒ 追 `X` 的定义。
 */
export function importTargetRel(fileRel, spec) {
  if (!spec.startsWith('.')) return null;
  // ⚠️ **`../` 必须归一**：真现场桌面端每一本文件都写 `from '../../stores/…'`。
  // 旧版只把 spec 接在目录后面（不解析 `..`）⇒ key 变成
  // `…/AddProviderModal/../../stores/encephalonStore` ⇒ 查不到 ⇒
  // 「不是本文件导入的 store」⇒ 跨文件追 base **整族**假判不了
  // （尺子看不见，不是代码有问题 —— 与 Map 索引／函数体偏移同族）。
  const parts = (fileRel.includes('/') ? fileRel.slice(0, fileRel.lastIndexOf('/')) : '')
    .split('/').filter(Boolean);
  for (const seg of spec.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

/** `name` 是从哪本文件导入的？认不出来 ⇒ `null`（不猜）。 */
export function importedFrom(fileRel, code, name) {
  const esc = name.replace(/[$.]/g, '\\$&');
  const re = /import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    for (const part of m[1].split(',')) {
      const p = part.trim();
      if (!p) continue;
      const as = /\bas\s+([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(p);
      const local = as ? as[1] : p.split(/\s+/)[0];
      if (local === name) return importTargetRel(fileRel, m[2]);
    }
  }
  const def = new RegExp('import\\s+' + esc + '\\s+from\\s*[\'"]([^\'"]+)[\'"]').exec(code);
  return def ? importTargetRel(fileRel, def[1]) : null;
}

/**
 * import 的 spec 常常**没有扩展名**（`from './encephalonStore'），
 * 而闸读过的源码表 keyed 带扩展名 ⇒ 直接查 key ⇒ 「查无此模块」
 * ⇒ ⇒ 跨文件那一跳**假判不了**（尺子看不见，不是代码有问题）。
 * ⇒ 按 `.ts`／`.tsx`／`.js`／`.mjs` 逐一探；都探不到 ⇒ `null`（不猜）。
 */
/**
 * ⚠️ **codeMap 有两种形状**：真扫描用 `Map`（`scanClient` 里 `new Map()`），
 * 探针／夹具用普通对象。`ctx.codeMap[key]` 对 **Map 恒是 undefined**
 * ⇒ 每一处跨文件那一跳都「查无此模块」⇒ 「假判不了」——
 * 尺子看不见，不是代码有问题（这一格此前**整族**失明：跨文件追 base
 * 的四条路（getState／选择器／导入的函数／导入的对象方法）全都走 moduleKey）。
 * ⇒ ⇒ 取模块源码走**这一条**唯一的路，两种形状都认。
 */
export function moduleSource(ctx, key) {
  if (!ctx || !ctx.codeMap || !key) return null;
  const m = ctx.codeMap;
  if (typeof m.get === 'function') return m.get(key) ?? null;
  return m[key] ?? null;
}

export function moduleKey(ctx, targetRel) {
  if (!ctx || !ctx.codeMap || !targetRel) return null;
  if (moduleSource(ctx, targetRel)) return targetRel;
  for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
    if (moduleSource(ctx, targetRel + ext)) return targetRel + ext;
  }
  return null;
}

/** 对象字面量里 `field: <expr>` 的**每一支**表达式（类型声明 `field: string;` 也进来，
 *  它追不到 host ⇒ 自动变成「这一跳没有 host」，不会把面归错）。 */
export function objectMemberExprs(code, field) {
  const esc = field.replace(/[$.]/g, '\\$&');
  const re = new RegExp('\\b' + esc + '\\s*:\\s*', 'g');
  const out = [];
  let m;
  while ((m = re.exec(code)) !== null) {
    const before = code[m.index - 1];
    if (before && /[A-Za-z0-9_$]/.test(before)) continue;
    // ⚠️ **先 trim 再剥逗号**：真现场是 **CRLF** ⇒ `takeExpression` 在行尾换行处
    // 断，切出来的尾巴是 `DEFAULT_BASE_URL,\r`。旧版先剥逗号再 trim ⇒ `\r` 挡在
    // 逗号后面 ⇒ `,+$` 不匹配 ⇒ 表达式带着逗号 ⇒ 「形状认不出」⇒
    // **每一处对象字面量里的 base 都假判不了**（Windows 独有的盲区：
    // 尺子看不见，不是代码有问题 —— 与 Map 索引／函数体偏移同族）。
    const e = takeExpression(code, m.index + m[0].length).trim().replace(/,+$/, '').trim();
    if (e) out.push(e);
  }
  return out;
}

/** 深度 0 的箭头函数体（`x => y`／`() => y`）。 */
function arrowBody(e) {
  let depth = 0;
  let inStr = null;
  for (let i = 0; i < e.length; i++) {
    const ch = e[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;
    else if (depth === 0 && e.startsWith('=>', i)) return e.slice(i + 2);
  }
  return null;
}

/** 深度 0 的 `||`／`??` 切分（字符串内不切）。 */
function splitBranches(expr) {
  const out = [];
  let depth = 0;
  let inStr = null;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;
    else if (depth === 0 && (expr.startsWith('||', i) || expr.startsWith('??', i))) {
      out.push(expr.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  out.push(expr.slice(start));
  return out.filter((s) => s.trim());
}

/** 整段文本是不是**一对配平**的括号包裹（字符串里的括号不算）？ */
function balanced(text, openCh, closeCh) {
  let depth = 0;
  let inStr = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0 && i !== text.length - 1) return false;
    }
  }
  return depth === 0;
}

/**
 * 追一个表达式直到**拿到 host**：变量赋值 → 类字段 → 函数返回 → 形参默认值。
 *
 * ⚠️ 深度上限 3 ＋ `seen` 集 ⇒ 环（`a = b; b = a`）不会让尺子吊死；
 * ⚠️ 追不到 ⇒ 返回「判不了」并**点名那一跳**（而不是猜「大概是大脑面」）。
 * ⚠️ `||`／`??` 的**每个分支**都要追：一个分支是大脑面另一个是别的进程 ⇒
 *   这一发打哪张面**静态说不清** ⇒ 「判不了」比猜更诚实。
 */
export function resolveFaceExpr(code, expr, brain, seen = new Set(), depth = 0, ctx = null) {
  let e = (expr || '').trim().replace(/^await\s+/, '');
  if (!e) return { face: 'unknown', why: '空表达式' };
  // ⚠️ **预算是尺子的，不是代码的**：真现场那一族（client 变量 → 选择器 → store 里的
  // 那一格 → `?? ` 两支 → 跨文件 import → 写死字面量）一条链就有 6 跳。旧版预算 4 跳
  // ⇒ 每一处真链都在**最后那一跳**被判「判不了」⇒ 整族失明（尺子钝，不是代码坏）。
  if (depth > 8) return { face: 'unknown', why: `追链超过尺子预算 8 跳（不是代码问题，是尺子看不见）：${e.slice(0, 30)}` };

  const h = literalHostOf(e);
  if (h) return faceOfHost(h, brain);

  // ⚠️ **括号包裹的表达式**（真现场 documentsClient.ts:118／hippocampusClient.ts:117：
  // `return (
  //   store.baseUrl || prefrontalUrl()
  // );` ⇒ base 的 return 那一句**整段裹在括号里**）⇒ 剥掉括号再追。
  // ⚠️⚠️ 这一站曾经**从未生效**：`balanced(e, 0, '(', ')')` 把 `0` 当开括号字符
  // 传进三参签名 ⇒ 「开括号 = NUL」永远匹配不上 ⇒ 那一站恒假 ⇒ 真现场四发
  // 「表达式形状认不出：(」⇒ 假判不了（自检没有这一形状的夹具 ⇒ 尺子钝没人知道）。
  // ⇒ 修法＝把实参传对；牙＝盲区⑧夹具（退化回 `0` ⇒ 恰好那一格红）。
  if (e.startsWith('(') && balanced(e, '(', ')')) {
    return resolveFaceExpr(code, e.slice(1, -1), brain, seen, depth, ctx);
  }

  // `null`／`undefined` 那一支是**运行时值**（没有写死 host）⇒ 诚实的措辞是
  // 「这一跳的面由别处决定」，而不是「找不到 null 的赋值」——后者读起来像代码坏。
  if (/^\s*(?:null|undefined)\s*$/.test(e)) return { face: 'unknown', why: '运行时值（没有写死 host）' };

  // ⚠️ **一支追不到 host ≠ 整条链判不了**：`buildTimeEncephalonUrl() ?? DEFAULT_…`
  // 的第一支是运行时配置（没有写死 host），第二支是真 host ⇒ ⇒ 这一发的**面**
  // 由写死的支决定；只有**每一支都**追不到才叫「判不了」。
  // 反过来：只要有一支写死的是**别的进程**的 host ⇒ 「别的面」（顺序就是牙）。
  const branches = splitBranches(e);
  if (branches.length > 1) {
    const faces = branches.map((b) => resolveFaceExpr(code, b, brain, new Set(seen), depth + 1, ctx));
    const known = faces.filter((f) => f.face !== 'unknown');
    // 「判不了」的理由要**每一支都说出来**：只报第一支会让读表的人以为另一支没追。
    if (!known.length) return { face: 'unknown', why: `${faces.length} 支都追不到 host：${faces.map((f) => f.why).join('；')}` };
    if (known.some((f) => f.face === 'other')) {
      return { face: 'other', why: known.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
    }
    const extra = faces.length - known.length;
    return {
      face: 'brain',
      why: known[0].why + (extra ? `；另有 ${extra} 支是运行时值（没有写死 host）` : ''),
    };
  }

  // ⚠️ **环的钥匙必须带「哪本文件」**：`DEFAULT_TELEENCEPHALON_URL` 在 platform.ts
  // 里没有赋值 ⇒ 下一跳是**另一本文件里的同一个名字** ⇒ 旧版按裸标识符判环
  // ⇒ 「追链成环」⇒ 每一处跨文件那一跳都假判不了（尺子看不见，不是代码有问题）。
  // 真正的环是「同一本文件里同一表达式追回自己」⇒ 键 = 文件 + 表达式。
  const ringKey = ((ctx && ctx.fileRel) || '') + '|' + e;
  if (seen.has(ringKey)) return { face: 'unknown', why: '追链成环（同一文件里的同一表达式追回自己）：' + e.slice(0, 30) };
  seen.add(ringKey);

  // zustand 那一族：`useXStore.getState().connection.baseUrl` ——
  // 那一格住在**另一本文件**的对象字面量里 ⇒ 跨文件追，不猜。
  const store = /^\s*(?:this\s*\.\s*)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\.\s*getState\s*\(\s*\)\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*(?:\s*\.\s*[A-Za-z_$][A-Za-z0-9_$]*)*)\s*$/.exec(e);
  if (store && ctx && ctx.codeMap) {
    const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, store[1]));
    if (!target) {
      return { face: 'unknown', why: `${store[1]} 不是本文件导入的 store ⇒ 状态那一格追不到` };
    }
    const field = store[2].split('.').filter(Boolean).pop();
    const exprs = objectMemberExprs(moduleSource(ctx, target), field);
    if (!exprs.length) return { face: 'unknown', why: `${target} 里没有 ${field} 这一格` };
    const sub = { fileRel: target, codeMap: ctx.codeMap };
    const faces = exprs.map((x) => resolveFaceExpr(moduleSource(ctx, target), x, brain, new Set(seen), depth + 1, sub));
    const known = faces.filter((f) => f.face !== 'unknown');
    if (!known.length) return { face: 'unknown', why: `${store[1]}.getState().${field} 的每一支都追不到 host` };
    if (known.some((f) => f.face === 'other')) {
      return { face: 'other', why: known.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
    }
    return { face: 'brain', why: `${store[1]}.getState().${field} 的兜底追到大脑地址（${known[0].why}）` };
  }

  // zustand 的**选择器**形状：`useXStore((s) => s.connection.baseUrl)` ——
  // 真现场（`AddProviderModal.tsx:21`／`EncephalonStatusPage.tsx:38`）就是
  // 这一写法 ⇒ 只认 `.getState()` 那一支 ⇒ 那三发写操作进「判不了」桶
  // ⇒ 「尺子看不见」的另一半（探测那两发的分母恰恰在这儿）。
  const selector = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\(\s*\(?([A-Za-z_$][A-Za-z0-9_$]*)\)?\s*=>\s*([A-Za-z_$][A-Za-z0-9_$]*(?:\s*\.\s*[A-Za-z_$][A-Za-z0-9_$]*)*)\s*\)$/.exec(e);
  if (selector && ctx && ctx.codeMap) {
    const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, selector[1]));
    if (!target) {
      return { face: 'unknown', why: `${selector[1]} 不是本文件导入的 store ⇒ 状态那一格追不到` };
    }
    const field2 = selector[3].split('.').filter(Boolean).pop();
    const exprs2 = objectMemberExprs(moduleSource(ctx, target), field2);
    if (!exprs2.length) return { face: 'unknown', why: `${target} 里没有 ${field2} 这一格` };
    const sub2 = { fileRel: target, codeMap: ctx.codeMap };
    const faces2 = exprs2.map((x) => resolveFaceExpr(moduleSource(ctx, target), x, brain, new Set(seen), depth + 1, sub2));
    const known2 = faces2.filter((f) => f.face !== 'unknown');
    if (!known2.length) return { face: 'unknown', why: `${selector[1]}((s) => s.${field2}) 的每一支都追不到 host` };
    if (known2.some((f) => f.face === 'other')) {
      return { face: 'other', why: known2.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
    }
    return { face: 'brain', why: `${selector[1]}((s) => s.${field2}) 追到大脑地址（${known2[0].why}）` };
  }

  const ident = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*$/.exec(e);
  if (ident) {
    const rhs = findAssignment(code, ident[1]);
    if (rhs) return resolveFaceExpr(code, rhs, brain, seen, depth + 1, ctx);
    const def = jsParamDefault(code, ident[1]);
    if (def) return resolveFaceExpr(code, def, brain, seen, depth + 1, ctx);
    // 本文件没有 ⇒ 它可能是**导入**进来的（判据源在另一本文件）
    if (ctx && ctx.codeMap) {
      const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, ident[1]));
      if (target) {
        return resolveFaceExpr(
          moduleSource(ctx, target), ident[1], brain, seen, depth + 1,
          { fileRel: target, codeMap: ctx.codeMap },
        );
      }
    }
    return { face: 'unknown', why: `找不到 ${ident[1]} 的赋值或默认值（本文件与它导入的模块里都没有）` };
  }

  const member = /^\s*this\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*$/.exec(e);
  if (member) {
    const vals = jsMemberValues(code, member[1]);
    if (!vals.length) return { face: 'unknown', why: `this.${member[1]} 只有声明，没有赋值` };
    const faces = vals.map((v) => resolveFaceExpr(code, v, brain, new Set(seen), depth + 1, ctx));
    const known = faces.filter((f) => f.face !== 'unknown');
    if (!known.length) return { face: 'unknown', why: `this.${member[1]} 的每一支都追不到 host` };
    if (known.some((f) => f.face === 'other')) {
      return { face: 'other', why: known.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
    }
    return { face: 'brain', why: known[0].why };
  }

  // `this.getBaseUrl()`／`getBaseUrl()`／`prefrontalUrl()` —— 追**函数体里的 return**
  const call = /^\s*(?:this\s*\.\s*)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(e);
  if (call) {
    const body = jsFunctionBody(code, call[1]);
    if (body) {
      // ⚠️ **每一支 return 都要追**（allReturnExprs）—— early-return 的守卫支
      // （真现场 prefrontalClient 的 `if (this.overrideBaseUrl) return …`）值由
      // 调用方决定 ⇒ 只看第一个 return ⇒ 整族假判不了（盲区⑩）。
      // 合并规则与 `||`／`??` 分支同一口径：有已知支 ⇒ 已知支决定；
      // 有一支写死别的进程 ⇒ 「别的面」；全追不到 ⇒ 「判不了」并点名每一支。
      const rets = allReturnExprs(body);
      if (!rets.length) return { face: 'unknown', why: `${call[1]}() 的函数体里没有 return ⇒ 追不到 base` };
      const rfaces = rets.map((rx) => resolveFaceExpr(code, rx, brain, new Set(seen), depth + 1, ctx));
      const rknown = rfaces.filter((f) => f.face !== 'unknown');
      if (!rknown.length) return { face: 'unknown', why: `${call[1]}() 的每一支 return 都追不到 host：${rfaces.map((f) => f.why).join('；')}` };
      if (rknown.some((f) => f.face === 'other')) {
        return { face: 'other', why: rknown.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
      }
      const remp = rfaces.length - rknown.length;
      return { face: 'brain', why: rknown[0].why + (remp ? `；另有 ${remp} 支 return 是运行时值（没有写死 host）` : '') };
    }
    // 定义住在**另一本文件**：`import { prefrontalUrl } from './endpointDefaults'`
    // ⇒ 本文件里没有它的函数体 ⇒ 旧尺子判「认不出」⇒ 「尺子看不见」的另一半。
    if (ctx && ctx.codeMap) {
      const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, call[1]));
      if (target) {
        const targetCode = moduleSource(ctx, target);
        const b2 = jsFunctionBody(targetCode, call[1]);
        if (b2) {
          // ⚠️⚠️ **每一支 return 都要追** —— 与「定义在本文件」那一支**同一口径**。
          //    旧版跨文件这一支只看**第一个** return ⇒ ⇒ 一个多分支的地址解析
          //    （用户配置 > 构建期 > 运行时 > 兜底）⇒ ⇒ 只看到第一支（运行时值）
          //    ⇒ ⇒ **假判不了** ⇒ ⇒ 30 处「绿」退成「判不了」（2026-12-10 实测）。
          //    ⚠️ 作用域也要对：return 的表达式在**定义它的那本文件**里求值 ⇒ ⇒
          //    解析必须用**目标模块**的代码 ＋ 目标模块的 fileRel。
          const rets2 = allReturnExprs(b2);
          if (!rets2.length) {
            return { face: 'unknown', why: `${call[1]}() 的定义在 ${target}，但函数体里没有 return` };
          }
          const sub2 = { fileRel: target, codeMap: ctx.codeMap };
          const rfaces2 = rets2.map((rx) =>
            resolveFaceExpr(targetCode, rx, brain, new Set(seen), depth + 1, sub2));
          const rknown2 = rfaces2.filter((f) => f.face !== 'unknown');
          if (!rknown2.length) {
            return { face: 'unknown', why: `${call[1]}() 的每一支 return 都追不到 host：${rfaces2.map((f) => f.why).join('；')}` };
          }
          if (rknown2.some((f) => f.face === 'other')) {
            return { face: 'other', why: rknown2.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
          }
          const remp2 = rfaces2.length - rknown2.length;
          return { face: 'brain', why: rknown2[0].why + (remp2 ? `；另有 ${remp2} 支 return 是运行时值（没有写死 host）` : '') };
        }
      }
    }
    return { face: 'unknown', why: `${call[1]}() 的定义追不到（本文件与它导入的模块里都没有）` };
  }

  // `someImport.getBaseUrl()` —— 接收者住在另一本文件 ⇒ 跨文件追那个方法
  const methodCall = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(e);
  if (methodCall && ctx && ctx.codeMap && !/\.\s*getState\s*\(/.test(e) && !/^\s*this\s*\./.test(e)) {
    const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, methodCall[1]));
    if (!target) {
      return { face: 'unknown', why: `${methodCall[1]} 不是本文件导入的对象 ⇒ 追不到它的方法` };
    }
    const body2 = jsFunctionBody(moduleSource(ctx, target), methodCall[2]);
    if (!body2) return { face: 'unknown', why: `${methodCall[1]}.${methodCall[2]}() 的定义追不到` };
    const ret2 = /\breturn\b/.exec(body2);
    if (!ret2) return { face: 'unknown', why: `${methodCall[1]}.${methodCall[2]}() 的函数体里没有 return` };
    // 同一条教训：`ret2.index` 是**函数体里的**偏移 ⇒ 切段要从**函数体**起算。
    return resolveFaceExpr(
      moduleSource(ctx, target), takeExpression(body2, ret2.index + 6), brain,
      seen, depth + 1, { fileRel: target, codeMap: ctx.codeMap },
    );
  }

  // 箭头函数赋值：`const getBaseUrl = () => …`
  const ab = arrowBody(e);
  if (ab) return resolveFaceExpr(code, ab, brain, seen, depth + 1, ctx);

  return { face: 'unknown', why: '表达式形状认不出：' + e.slice(0, 40) };
}

/** 模板文本拆成「字面段」＋「插值表达式」序列（括号配平，不靠正则尾巴）。 */
export function splitTemplate(content) {
  const out = [];
  let i = 0;
  let lit = '';
  while (i < content.length) {
    const ch = content[i];
    if (ch === '\\') { lit += ch + (content[i + 1] || ''); i += 2; continue; }
    if (ch === '$' && content[i + 1] === '{') {
      let depth = 0;
      let j = i + 1;
      for (; j < content.length; j++) {
        const c = content[j];
        if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (depth === 0) break;
        }
      }
      out.push({ kind: 'expr', text: content.slice(i + 2, j) });
      i = j + 1;
      continue;
    }
    lit += ch;
    i++;
  }
  if (lit.trim()) out.unshift({ kind: 'lit', text: lit });
  return out.filter((p) => p.text.trim());
}

/**
 * `fetch(url, …)` 里那个 `url` 是**裸标识符**时，追它的赋值 ⇒
 * 拿到模板字面量文本 ⇒ 才可能归面／判路径。
 *
 * ⚠️ 追不到（住在形参／响应 payload／Request 对象里）⇒ `null`
 * ⇒ 那一发进「判不了」桶 —— **不许猜**它是哪张面。
 */
export function urlLiteralOf(code, argText, ctx = null) {
  const t = (argText || '').trim();
  if (/^(`|["'])/.test(t)) return t;
  const ident = /^([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(t);
  if (!ident) return null;
  const rhs = findAssignment(code, ident[1]);
  if (!rhs) return null;
  const r = rhs.trim().replace(/^await\s+/, '');
  if (/^(`|["'])/.test(r)) return r;
  // ⚠️ 右边**不是字面量**（真现场 modelDownloadService.ts:187：
  // `const url = getModelDownloadUrl(model); fetch(url, …)`）⇒ 旧版直接 null
  // ⇒ 那一发「URL 不是字面量/模板」⇒ 失明。⇒ 顺着函数 return 往里追，
  // 直到拿到模板/字面量为止（盲区⑨夹具退化那一站 ⇒ 恰好那一格红）。
  return chaseUrlLiteral(code, r, ctx);
}

/**
 * 裸标识符 URL 的**追链到字面量**那一站：赋值右边不是字面量时，顺着
 * 「函数 return」往里追，直到拿到模板/字面量为止。
 *
 * ⚠️ 只追**写死的字面量**：追到的是运行时值（形参、成员读取）⇒ null
 * ⇒ 调用方照旧「判不了」⇒ **不许猜**（与 resolveFaceExpr 同一口径）。
 */
function chaseUrlLiteral(code, expr, ctx = null, depth = 0) {
  if (depth > 6) return null;
  const t = (expr || '').trim().replace(/^await\s+/, '');
  if (/^(`|["'])/.test(t)) return t;
  const ident = /^([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(t);
  if (ident) {
    const rhs = findAssignment(code, ident[1]);
    if (rhs) return chaseUrlLiteral(code, rhs, ctx, depth + 1);
    const def = jsParamDefault(code, ident[1]);
    if (def) return chaseUrlLiteral(code, def, ctx, depth + 1);
    if (ctx && ctx.codeMap) {
      const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, ident[1]));
      if (target) return chaseUrlLiteral(moduleSource(ctx, target), ident[1], ctx, depth + 1);
    }
    return null;
  }
  const call = /^\s*(?:this\s*\.\s*)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(t);
  if (call) {
    const body = jsFunctionBody(code, call[1]);
    if (body) {
      for (const rx of allReturnExprs(body)) {
        const gotLocal = chaseUrlLiteral(body, rx, ctx, depth + 1);
        if (gotLocal) return gotLocal;
      }
    }
    if (ctx && ctx.codeMap) {
      const target = moduleKey(ctx, importedFrom(ctx.fileRel, code, call[1]));
      if (target) {
        const b2 = jsFunctionBody(moduleSource(ctx, target), call[1]);
        if (b2) {
          for (const rx of allReturnExprs(b2)) {
            const gotImport = chaseUrlLiteral(b2, rx, ctx, depth + 1);
            if (gotImport) return gotImport;
          }
        }
      }
    }
    return null;
  }
  return null;
}

/**
 * 函数体里**所有**顶层 `return` 的表达式（括号配平；嵌套块／字符串里的 return 不算）。
 *
 * ⚠️ 为什么不只要第一个：真现场 prefrontalClient.ts 的 `getBaseUrl()` 是
 * **early-return** 形状 —— `if (this.overrideBaseUrl) return this.overrideBaseUrl;`
 * 打头，而那一支的值由**调用方**决定 ⇒ 只看第一个 return ⇒ 「每一支都追不到」
 * ⇒ 假判不了；**每一支都追**＋按 `||`／`??` 的同一合并规则（有一支写死别的进程
 * ⇒ 「别的面」；有已知支 ⇒ 已知支决定＋点名其余是运行时值）⇒ 面判得出
 * （盲区⑩夹具退化那一站 ⇒ 恰好那一格红）。
 */
function allReturnExprs(body) {
  const out = [];
  let depth = 0;
  let inStr = null;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '{' || ch === '(' || ch === '[') { depth++; continue; }
    if (ch === '}' || ch === ')' || ch === ']') { depth--; continue; }
    if (depth === 0 && body.startsWith('return', i) &&
        !/[A-Za-z0-9_$]/.test(body[i - 1] || ' ') &&
        !/[A-Za-z0-9_$]/.test(body[i + 6] || ' ')) {
      out.push(takeExpression(body, i + 6));
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 「值住在形参」那一站 —— fetch 的 URL 是**形参** ⇒ 实参住在**调用点**。
 * 真现场四族：ontologyClient 的 `send<T>(url)`（带泛型的具名方法）／
 * certificateStore 的 `requestCertificate: async (resonanceUrl) =>`（对象属性上的箭头）／
 * weatherClient 的 `((input) => fetch(input, init))` 赋给 `this.fetchImpl`（匿名箭头）／
 * 零调用方的死链。⇒ 旧尺子对这一族只会说「URL 不是字面量/模板」——它明明可判。
 * ------------------------------------------------------------------ */

/** 跳过一段 '…'／"…" 字符串（转义照走）。返回结束后的下标。 */
function skipQuoted(code, i) {
  const q = code[i];
  const n = code.length;
  i++;
  while (i < n) {
    if (code[i] === '\\') { i += 2; continue; }
    if (code[i] === q) return i + 1;
    i++;
  }
  return i;
}

/** 跳过一段 `…` 模板（`${…}` 插值里的字符串/嵌套模板递归跳）。返回结束后的下标。 */
function skipTpl(code, i) {
  const n = code.length;
  i++;
  while (i < n) {
    if (code[i] === '\\') { i += 2; continue; }
    if (code[i] === '`') return i + 1;
    if (code[i] === '$' && code[i + 1] === '{') {
      i += 2;
      let d = 1;
      while (i < n && d > 0) {
        const c = code[i];
        if (c === '\\') { i += 2; continue; }
        if (c === "'" || c === '"') { i = skipQuoted(code, i); continue; }
        if (c === '`') { i = skipTpl(code, i); continue; }
        if (c === '{') d++;
        else if (c === '}') d--;
        i++;
      }
      continue;
    }
    i++;
  }
  return i;
}

/** 从 open 起**字符串感知**地找配平的收括号（模板/字符串里的括号不算深度）。 */
function argClose(code, open) {
  const openCh = code[open];
  const closeCh = openCh === '(' ? ')' : openCh === '{' ? '}' : openCh === '[' ? ']' : null;
  if (!closeCh) return -1;
  let depth = 0;
  let i = open;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === '"' || ch === "'") { i = skipQuoted(code, i); continue; }
    if (ch === '`') { i = skipTpl(code, i); continue; }
    if (ch === openCh) { depth++; i++; continue; }
    if (ch === closeCh) { depth--; if (depth === 0) return i; i++; continue; }
    i++;
  }
  return -1;
}

/** 实参表按顶层逗号切段（字符串感知）。 */
function splitArgs(text) {
  const out = [];
  let depth = 0;
  let start = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === '"' || ch === "'") { i = skipQuoted(text, i); continue; }
    if (ch === '`') { i = skipTpl(text, i); continue; }
    if (ch === '(' || ch === '{' || ch === '[') { depth++; i++; continue; }
    if (ch === ')' || ch === '}' || ch === ']') { depth--; i++; continue; }
    if (ch === ',' && depth === 0) { out.push(text.slice(start, i)); start = i + 1; i++; continue; }
    i++;
  }
  out.push(text.slice(start));
  return out;
}

/** 从 pos 往前找最近的未配平 '('（启发式：参数表里极少有括号字面量）。 */
function prevUnmatchedOpen(code, pos) {
  let depth = 0;
  for (let i = pos; i >= 0; i--) {
    const ch = code[i];
    if (ch === ')') depth++;
    else if (ch === '(') {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

/**
 * 形参槽：⟪name⟫ 是哪个（哪些）函数的形参 ⇒ 〔可调用词元, 参数序号〕。
 *
 * ⚠️ **只认「这一发所在函数」的槽**（⟪at⟫ 必须落在函数体范围内）——
 * 同名形参在别的函数里也有 ⇒ 不许跨函数冒认（跨函数冒认 ⇒ 别的调用方的
 * 字面量算到这一发头上 ⇒ 假绿）。箭头表达式体近似到行尾（真现场都是单行）。
 */
function paramSlotsOf(code, name, at) {
  const out = [];
  const esc = name.replace(/[$]/g, '\\$');
  const re = new RegExp('\\b' + esc + '\\b\\s*(?=[,:)])', 'g');
  let m;
  while ((m = re.exec(code)) !== null) {
    const open = prevUnmatchedOpen(code, m.index - 1);
    if (open === -1) continue;
    const close = argClose(code, open);
    if (close === -1) continue;
    // 参数表收括号后（跳过返回类型）必须是 `{` 或 `=>` ⇒ 才是函数头
    let j = close + 1;
    while (j < code.length && /\s/.test(code[j])) j++;
    if (code[j] === ':') {
      j++;
      while (j < code.length && code[j] !== '{' && !(code[j] === '=' && code[j + 1] === '>') && code[j] !== ';') j++;
      if (code[j] === ';') continue;
    }
    const isBrace = code[j] === '{';
    const isArrow = code[j] === '=' && code[j + 1] === '>';
    if (!isBrace && !isArrow) continue;
    let bodyOpen;
    let bodyClose;
    if (isBrace) {
      bodyOpen = j;
      bodyClose = argClose(code, j);
      if (bodyClose === -1) bodyClose = code.length;
    } else {
      bodyOpen = j;
      bodyClose = code.indexOf('\n', j);
      if (bodyClose === -1) bodyClose = code.length;
    }
    if (at !== undefined && at !== null && !(bodyOpen <= at && at <= bodyClose)) continue;
    // 函数头 ⇒ 可调用词元（跳过 `<…>` 泛型；匿名/async ⇒ 回溯找赋值目标的末段）
    let h = open - 1;
    while (h >= 0 && /\s/.test(code[h])) h--;
    if (code[h] === '>') {
      let d = 0;
      while (h >= 0) {
        if (code[h] === '>') d++;
        else if (code[h] === '<') { d--; if (d === 0) break; }
        h--;
      }
      h--;
      while (h >= 0 && /\s/.test(code[h])) h--;
    }
    const fnameEnd = h;
    while (h >= 0 && /[A-Za-z0-9_$]/.test(code[h])) h--;
    const fname = code.slice(h + 1, fnameEnd + 1);
    let token = fname;
    if (fname === '' || fname === 'async' || fname === 'function') {
      while (h >= 0) {
        const c = code[h];
        if (/\s/.test(c)) { h--; continue; }
        if (c === '(' || c === '?' || c === '|' || c === '=' || c === ':' || c === ',') { h--; continue; }
        break;
      }
      const e2 = h;
      while (h >= 0 && /[A-Za-z0-9_$.]/.test(code[h])) h--;
      const chain = code.slice(h + 1, e2 + 1);
      token = chain.split('.').filter(Boolean).pop() || '';
    }
    if (!token) continue;
    const index = splitArgs(code.slice(open + 1, close))
      .findIndex((p) => new RegExp('^\\s*(?:async\\s+)?' + esc + '\\b').test(p));
    if (index === -1) continue;
    out.push({ token, index, open });
  }
  return out;
}

/**
 * token 的**调用点**实参表（跳过定义处——收括号后跟 `{`/`=>` 的是定义——与槽自身）。
 */
function callSitesOf(code, token, skipOpens) {
  const out = [];
  const esc = token.replace(/[$]/g, '\\$');
  const re = new RegExp('\\b' + esc + '\\s*(?:<[^<>]*>)?\\s*\\(', 'g');
  let m;
  while ((m = re.exec(code)) !== null) {
    const open = m.index + m[0].length - 1;
    if (skipOpens && skipOpens.has(open)) continue;
    const close = argClose(code, open);
    if (close === -1) continue;
    let j = close + 1;
    while (j < code.length && /\s/.test(code[j])) j++;
    if (code[j] === ':') {
      j++;
      while (j < code.length && code[j] !== '{' && !(code[j] === '=' && code[j + 1] === '>') && code[j] !== ';') j++;
    }
    if (code[j] === '{' || (code[j] === '=' && code[j + 1] === '>')) continue;
    out.push(code.slice(open + 1, close));
  }
  return out;
}

/**
 * 「值住在形参」的归面：这一发的 URL 是所在函数的形参 ⇒ 同文件里追该函数的
 * 调用点实参，逐个追到字面量，按分支规则合并。
 *
 * ⚠️ 调用点实参**一致** ⇒ 返回 ⟪lit⟫（门表照判——绿/红都判得出）；
 * ⚠️ 多个调用点字面量不一致 ⇒ 逐个归面按分支规则合并（一致的大脑面 ⇒
 *   返回 brain 但没有 lit ⇒ 路径那一格照实判不了）；
 * ⚠️ 本文件里没有调用方 ⇒ ⟪why⟫ 说「没有调用方」（只 claim 量过的：
 *   跨文件调用点在这一站之外，**不许**因此说「死链」）。
 */
export function paramCallFace(code, name, brain, ctx = null, at = null) {
  const slots = paramSlotsOf(code, name, at);
  if (!slots.length) return {};
  const skip = new Set(slots.map((s) => s.open));
  const lits = [];
  let calls = 0;
  for (const slot of slots) {
    for (const argsText of callSitesOf(code, slot.token, skip)) {
      calls++;
      const arg = splitArgs(argsText)[slot.index];
      if (arg === undefined || arg.trim() === '') continue;
      const got = chaseUrlLiteral(code, arg, ctx, 0);
      if (got) lits.push(got);
    }
  }
  if (calls === 0) return { why: `形参 ⟪${name}⟫ 所在的函数在本文件里没有调用方 ⇒ 这一发的实参静态追不到` };
  if (!lits.length) return {};
  const uniq = [...new Set(lits)];
  if (uniq.length === 1) {
    const face = classifyFace(code, uniq[0], brain, ctx);
    return face.face === 'unknown' ? {} : { face: face.face, why: face.why, lit: uniq[0] };
  }
  const faces = uniq.map((u) => classifyFace(code, u, brain, ctx));
  const known = faces.filter((f) => f.face !== 'unknown');
  if (!known.length) return {};
  if (known.some((f) => f.face === 'other')) {
    return { face: 'other', why: known.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
  }
  return { face: 'brain', why: known[0].why + `（经形参 ⟪${name}⟫ 的 ${uniq.length} 个调用点实参）` };
}

/**
 * 「这一发打的是**哪张面**」 —— 只从 URL 字面量里能追到的 host 推出。
 *
 * @returns {face:'brain'|'other'|'unknown', why:string}
 */
export function classifyFace(code, urlText, brain, ctx = null) {
  const t = (urlText || '').trim();
  let content = null;
  if (t.startsWith('`') && t.endsWith('`')) content = t.slice(1, -1);
  else if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    content = t.slice(1, -1);
  }
  if (content === null) {
    return { face: 'unknown', why: 'URL 不是字面量/模板（可能是变量、Request 对象或参数）' };
  }
  // ⚠️ `data:`／`blob:` —— 没有 host、不归任何门 ⇒ 「别的面」桶：
  // 照实报告，不装绿（它不是「递了钥匙的请求」），也不判红（它没有门）。
  if (/^(data|blob):/i.test(content)) {
    return { face: 'other', why: '内联字节（' + content.slice(0, 10) + '…）不是网络面 ⇒ 不受门表管' };
  }
  const parts = splitTemplate(content);
  const faces = [];
  const hops = [];
  for (const p of parts) {
    if (p.kind === 'lit') {
      const h = literalHostOf(p.text);
      if (h) faces.push(faceOfHost(h, brain));
      continue;
    }
    const r = resolveFaceExpr(code, p.text, brain, new Set(), 0, ctx);
    if (r.face === 'unknown') { hops.push(r.why); continue; } // 这一跳没有 host ⇒ 当作路径段，不归面
    faces.push(r);
  }
  if (!faces.length) {
    return { face: 'unknown', why: hops.length ? 'base 追不到 host —— ' + hops[0] : 'URL 里没有 host' };
  }
  if (faces.some((f) => f.face === 'other')) {
    return { face: 'other', why: faces.filter((f) => f.face === 'other').map((f) => f.why).join('；') };
  }
  return { face: 'brain', why: faces[0].why };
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
 * 而桌面前端**没有**影子锁可配（`encephalon_http.rs:395` 原话：「桌面前端的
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
  //       crate::encephalon_http::DEFAULT_ADDR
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
 * @param {Array} entries **权威门表**（`encephalon/src/api/door_policy.txt`）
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
        // 真红那一格只有一种：钥匙**塞空串**（空串与空串 `ct_eq` 相等 ⇒ 门被骗开）。
        broken: b.pairs.some((x) => x.kind && !x.ok),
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
        if (!/DEFAULT_ADDR|brain_base|encephalon_http/.test(fn.body)) {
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

/* ------------------------------------------------------------------ *
 * 4. 移动端 Dart 腿 —— 「这一发能不能过这道门」
 * ------------------------------------------------------------------ */

/**
 * ⚠️⚠️ **接收者白名单 —— Dart 的 `.get(`/`.delete(` 不是 HTTP 专属。**
 * `db.delete(...)`（SQLite）、`_settings.get(...)`（SharedPreferences）、
 * `file.delete(...)`／`dir.delete(...)` 都同形 ⇒ 不认接收者 ⇒ 门表里
 * `/v1/* * auto` 那一行会把**一次 SQLite 删除**当成「打大脑的一发」
 * ⇒ 假红 ⇒ 而「红」比漏报更坑（会让人去改已经改对的代码）。
 */
export const DART_HTTP_RECEIVERS = new Set(['http', '_http', 'http2', '_client', 'client', 'dio', '_dio']);

/** 「读门钥匙构建器」的词元：影子锁 ∪ admin，拿不到就**不带那个头**（绝不塞空串）。 */
export const DART_READ_DOOR_BUILDERS = ['_doorHeaders', '_headers', 'readDoorHeaders', 'readHeaders'];

const DART_NOT_FUNCS = new Set(['if', 'for', 'while', 'do', 'switch', 'catch', 'return', 'await', 'try', 'else', 'then', 'case', 'assert', 'throw', 'new', 'super']);

/** Dart 的字符串字面量（含三引号与 `${…}` 插值）⇒ 返回结束后的下标。 */
export function skipDartString(src, i) {
  const n = src.length;
  const q = src[i];
  if (q !== "'" && q !== '"') return i + 1;
  const triple = src[i + 1] === q && src[i + 2] === q;
  const term = triple ? q + q + q : q;
  let j = i + (triple ? 3 : 1);
  while (j < n) {
    if (src[j] === '\\') { j += 2; continue; }
    if (src[j] === '$' && src[j + 1] === '{') {
      let k = j + 1, depth = 0;
      while (k < n) {
        const c = src[k];
        // ⚠️ 每一支都要推进 k —— 只 depth += 1 而不 k += 1 ⇒
        // ⇒ **遇到第一个 `${` 就死循环**（本刀第一版真跑 213 本 .dart 时闸跑不完的真因）
        if (c === '{') { depth += 1; k += 1; continue; }
        if (c === '}') { depth -= 1; if (depth === 0) { k += 1; break; } k += 1; continue; }
        if (c === "'" || c === '"') { k = skipDartString(src, k); continue; }
        k += 1;
      }
      j = k;
      continue;
    }
    if (src.startsWith(term, j)) return j + term.length;
    j += 1;
  }
  return n;
}

/**
 * **一遍扫完的括号配平表** —— open 下标 ⇒ close 下标。
 *
 * ⚠️⚠️ 为什么不能「每次问一对、每次从头扫」：
 * Dart 文件里函数／调用的括号有**上千对**，每对扫一遍全文 ⇒
 * ⇒ **平方级**（本刀第一版真跑 60 本 .dart 时，闸**跑不完**）。
 * ⇒ 一遍建表（O(n)），后面每次配平 O(1)。
 * ⚠️ 字符串里的括号不算（Dart 的 `'…'`／`"…"`／三引号／`${…}` 都要跳）。
 */
export function dartBracketPairs(code) {
  const pairs = new Map();
  const stack = [];
  const closeOf = { ')': '(', ']': '[', '}': '{' };
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "'" || ch === '"') { i = skipDartString(code, i); continue; }
    if (ch === '(' || ch === '[' || ch === '{') { stack.push([ch, i]); i += 1; continue; }
    if (ch === ')' || ch === ']' || ch === '}') {
      // 括号本来就不配平（源码异常）⇒ 丢掉栈顶，别把后面的配对错位
      if (stack.length && stack[stack.length - 1][0] === closeOf[ch]) {
        pairs.set(stack.pop()[1], i);
      }
      i += 1;
      continue;
    }
    i += 1;
  }
  return pairs;
}

/** Dart 的括号配平（字符串里的括号不算）—— 有表用表，没表现扫。 */
export function dartMatchDelim(src, open, pairs) {
  if (pairs && pairs.has(open)) return pairs.get(open);
  const openCh = src[open];
  const closeCh = openCh === '{' ? '}' : openCh === '(' ? ')' : openCh === '[' ? ']' : null;
  if (!closeCh) return -1;
  let depth = 0, i = open;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"') { i = skipDartString(src, i); continue; }
    if (ch === openCh) { depth += 1; i += 1; continue; }
    if (ch === closeCh) { depth -= 1; if (depth === 0) return i; i += 1; continue; }
    i += 1;
  }
  return -1;
}

/** 顶层逗号切参数（括号／字符串内的逗号不算）。 */
export function dartTopLevelArgs(text) {
  const out = [];
  let depth = 0, start = 0, i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "'" || ch === '"') { i = skipDartString(text, i); continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') { if (depth > 0) depth -= 1; }
    else if (ch === ',' && depth === 0) { out.push(text.slice(start, i).trim()); start = i + 1; }
    i += 1;
  }
  out.push(text.slice(start).trim());
  return out.filter((a) => a !== '');
}

/** 参数名列表（含 `{…}` 命名可选参数）。 */
export function dartParamNames(paramsText) {
  const names = [];
  for (const chunk of dartTopLevelArgs(paramsText)) {
    const t = chunk.trim();
    if (!t) continue;
    if (t.startsWith('{')) {
      const inner = t.slice(1, t.endsWith('}') ? t.length - 1 : t.length).trim();
      for (const p of dartTopLevelArgs(inner)) {
        const nm = p.split('=')[0].trim().split(/\s+/).filter(Boolean).pop();
        if (nm) names.push(nm);
      }
      continue;
    }
    const nm = t.split('=')[0].trim().split(/\s+/).filter(Boolean).pop();
    if (nm) names.push(nm);
  }
  return names;
}

/** 函数／getter 的区间 —— 「追变量」只能在同一函数体内追。 */
export function dartFnRanges(code, pairs) {
  const out = [];
  const re = /(?<![A-Za-z0-9_.])([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  // ⚠️ **带类型参数的方法** —— `Future<T> _request<T>(String method, String path, {…})`
  // 第一个尺子要求「名字紧贴 `(`」；类型参数插在中间 ⇒ **名字与括号之间隔着一个 `>`**
  // ⇒ 声明根本进不了函数表 ⇒ helper 的调用点一族被读成「直接打大脑」，
  // 而路径那一格是参数 ⇒ 折叠成 `/{}` ⇒ 「未进门型表」＝**假读数**
  // （真现场 documents_client.dart 的四处 switch 分支打的是
  // `POST /api/documents/upload` 一类真路由）。
  // 通形：**读法／形状有几族，尺子必须每一族都认** —— 与「箭头体看不见」同一课。
  const gren = /(?<![A-Za-z0-9_.])([A-Za-z_][A-Za-z0-9_]*)\s*<[^<>]*>\s*\(/g;
  const cand = [];
  let m;
  while ((m = re.exec(code)) !== null) cand.push(m);
  while ((m = gren.exec(code)) !== null) cand.push(m);
  cand.sort((a, b) => a.index - b.index);
  for (const m of cand) {
    const name = m[1];
    if (DART_NOT_FUNCS.has(name)) continue;
    const open = m.index + m[0].length - 1;
    const close = dartMatchDelim(code, open, pairs);
    if (close < 0) continue;
    let j = close + 1;
    while (j < code.length && /\s/.test(code[j])) j += 1;
    if (code.startsWith('async', j)) { j += 5; while (j < code.length && /\s/.test(code[j])) j += 1; }
    // ⚠️ **`async*`（Stream 生成器）** —— `Stream<String> chatCompletionsStream({…}) async* {`
    // 尺子只认「`)` 后面紧跟 `async` 然后 `{`」⇒ 那个星号卡在中间 ⇒
    // 这一族函数进不了函数表 ⇒ 它**体内的局部变量**被当成文件级可见 ⇒
    // 串到别的函数：真现场 prefrontal_client.dart 的 `request`／`requestList`
    // 里 8 处站点全都读成 `/api/chat/completions`（那是 `chatCompletionsStream`
    // 里 `final uri = …`）＝**同一形状两个读数**，helper 那一半也进不了表。
    // 通形：**作用域判据坐在函数表上 —— 表漏一种形状，作用域就漏一格。**
    if (code[j] === '*') { j += 1; while (j < code.length && /\s/.test(code[j])) j += 1; }
    if (code[j] === '{') {
      const end = dartMatchDelim(code, j, pairs);
      if (end < 0) continue;
      out.push({
        name, start: m.index, end, bodyStart: j + 1,
        body: code.slice(j + 1, end),
        params: dartParamNames(code.slice(open + 1, close)),
      });
      continue;
    }
    // ⚠️ **箭头体** —— `Map<String, String> _headers(...) => <String, String>{ … }`
    // 只认 `{` 紧跟 `)` 的函数 ⇒ 移动端那一族读门构建器（`_headers`）
    // **整根尺子看不见**（「构建器函数体找不到」＝判不了，而真现场恒挂条件钥匙）。
    // 通形：读法有几种形状，尺子必须每一种都认 —— 与「元数据两读法」同一族。
    if (code.startsWith('=>', j)) {
      let k = j + 2;
      while (k < code.length && /\s/.test(code[k])) k += 1;
      let end;
      if (code[k] === '{') {
        end = dartMatchDelim(code, k, pairs);
        if (end < 0) continue;
      } else {
        let d = 0, q = k;
        while (q < code.length) {
          const ch = code[q];
          if (ch === "'" || ch === '"') { q = skipDartString(code, q); continue; }
          if (ch === '(' || ch === '[' || ch === '{') d += 1;
          else if (ch === ')' || ch === ']' || ch === '}') { if (d > 0) d -= 1; }
          else if (ch === ';' && d === 0) break;
          q += 1;
        }
        end = q;
      }
      out.push({
        name, start: m.index, end, bodyStart: k,
        body: code.slice(k, end + 1),
        params: dartParamNames(code.slice(open + 1, close)),
      });
    }
  }
  // getter 形状（`String get _rustTtsUrl => …;`）没有括号 ⇒ 单独扫。
  const gre = /\bget\s+([A-Za-z_][A-Za-z0-9_]*)\s*=>/g;
  while ((m = gre.exec(code)) !== null) {
    let i = m.index + m[0].length, depth = 0;
    while (i < code.length) {
      const ch = code[i];
      if (ch === "'" || ch === '"') { i = skipDartString(code, i); continue; }
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') { if (depth > 0) depth -= 1; }
      else if (ch === ';' && depth === 0) break;
      i += 1;
    }
    out.push({ name: m[1], start: m.index, end: i, body: code.slice(m.index + m[0].length, i), params: [] });
  }
  return out;
}

/**
 * 每一个「打 HTTP 的一发」。
 *
 * ⚠️ 两族形状都要认，少认一族 ⇒ 分母缺一族：
 *   ① `_http.post(url, headers: …)` —— 具名参数里有 headers；
 *   ② `http.Request('POST', uri)` ＋ `request.headers.addAll(…)` ——
 *      Dart 的 `http.Request` 没有 `headers:` 参数，凭据挂在**下一跳**
 *      （与「读到 ≠ 生效」同族：这一族的钥匙不在同一格里）。
 */
export function dartHttpSites(code, pairs) {
  const sites = [];
  const re = /(?<![A-Za-z0-9_.])([A-Za-z_][A-Za-z0-9_]*)\.(get|post|put|delete|patch|head)\(/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    if (!DART_HTTP_RECEIVERS.has(m[1])) continue;
    const open = m.index + m[0].length - 1;
    const close = dartMatchDelim(code, open, pairs);
    if (close < 0) continue;
    sites.push({
      start: m.index, receiver: m[1], method: m[2].toUpperCase(), open, close,
      body: code.slice(open + 1, close), shape: 'named',
    });
  }
  const rre = /(?<![A-Za-z0-9_.])([A-Za-z_][A-Za-z0-9_]*)\.Request\(/g;
  while ((m = rre.exec(code)) !== null) {
    if (!DART_HTTP_RECEIVERS.has(m[1])) continue;
    const open = m.index + m[0].length - 1;
    const close = dartMatchDelim(code, open, pairs);
    if (close < 0) continue;
    const args = dartTopLevelArgs(code.slice(open + 1, close));
    const methodLit = (args[0] || '').match(/['"]([A-Za-z]+)['"]/);
    sites.push({
      start: m.index, receiver: m[1], method: (methodLit ? methodLit[1] : 'GET').toUpperCase(),
      open, close, body: args.slice(1).join(','), shape: 'request',
    });
  }
  return sites;
}

/**
 * 一本 .dart 的**解析上下文** —— 括号表／函数区间／行号一次建，后面多处用。
 * ⚠️ 每处调用各自重算函数区间 ⇒ 平方级 ⇒ 闸跑不完（本刀第一版的真撞）。
 */
export function dartCtx(rel, raw) {
  const code = stripComments(raw, { nested: true });
  const pairs = dartBracketPairs(code);
  const fns = dartFnRanges(code, pairs);
  const fnByName = new Map();
  for (const f of fns) if (!fnByName.has(f.name)) fnByName.set(f.name, f);
  // ⚠️ **站点表只算一次，且偏移是「整份文件」的偏移** ——
  // 按 `fn.body` 重扫 ⇒ 每一发的位置是 body 相对 ⇒ 作用域／门／行号
  // 落在**错的函数**（真现场：prefrontal_client.dart `_request` 的 `$path`
  // 被另一个函数的字面量喂饱）。通形：**位置是契约的一部分 —— 两套坐标系
  // 混用，尺子看起来正常，读数全是错的。**
  return {
    rel, code, pairs, fns, fnByName, lineOf: makeLineIndex(code), condCache: new Map(),
    sites: dartHttpSites(code, pairs),
  };
}

/** 位置落在**哪个**函数体内（嵌套取最内层 ⇒ 闭包可见性按「祖先函数」判）。 */
export function dartFnOf(ctx, idx) {
  let best = null;
  for (const f of ctx.fns) {
    if (f.start <= idx && idx <= f.end) {
      if (!best || (f.end - f.start) < (best.end - best.start)) best = f;
    }
  }
  return best;
}

/** 变量／getter 的真表达式（跨行也要取全 —— 按第一个换行截断 ⇒ 尺子钝）。
 *
 * ⚠️ **同名变量住在另一个函数里** —— 第一版按整份文件搜第一个命中 ⇒
 * 跨函数串值：`probePeer` 里的 `$url` 被 `discoverPeers` 里的
 * `final url = 'http://localhost:60080'` 喂饱 ⇒ 路由读成另一条真路由 ⇒
 * **假读数比假红更坑**（它可能把一条真缺口读成「已带钥匙」）。
 * 通形：**追变量只能追「这一发看得见」的那一份 —— 作用域也是契约的一部分。**
 */
export function dartResolveLocal(ctx, name, at = null) {
  const code = ctx.code;
  const cur = at === null ? null : dartFnOf(ctx, at);
  // ⚠️ **名字若是这一发所在函数的参数 ⇒ 它是运行时值，不许追赋值。**
  // `_request<T>(String method, String path, {…})` 里的 `$path` 曾被**另一本文件／
  // 另一个函数**里的 `final path = '/hippocampus/api/memory'` 喂饱 ⇒
  // 路径那一格看起来有字面锚 ⇒ helper 进不了 helper 表 ⇒
  // **它的调用点整族逃出分母**（真现场 prefrontal_client.dart 的 `_request`
  // 四处分支被读成「未进门型表」＝假读数）。
  // 通形：**追变量前先问「这个名字在这一发里是什么」** —— 参数不是常量。
  if (cur && cur.params.includes(name)) return null;
  for (const re of [
    new RegExp('\\b(?:final\\s+|const\\s+)?' + name + '\\s*=[^=]', 'g'),
    new RegExp('\\bget\\s+' + name + '\\s*=>', 'g'),
  ]) {
    for (const m of [...code.matchAll(re)]) {
      if (cur) {
        const decl = dartFnOf(ctx, m.index);
        // 文件／类级别（不在任何函数里）⇒ 可见；
        // 同一个函数或**祖先**函数里 ⇒ 可见；另一个函数里 ⇒ 不可见。
        // ⚠️ **类级 getter／方法本身不是「另一个函数里的同名局部」** ——
        // `static String get _rustTtsUrl => 'http://127.0.0.1:…/v1/audio/speech';`
        // 的声明那一格在函数表里（⟪dartFnOf⟫ 返回它自己，⟪start⟫ 正是声明的位置）
        // ⇒ 旧判据「不在这一发所在函数内 ⇒ 跳过」把**类级那一格**当成别人的局部
        // ⇒ 真现场 tts_engine.dart:673 追不到 base ⇒ 路径 null ⇒
        // 「判不了」＝**假读数**（那一发明明挂 ⟪_doorHeaders⟫，面与门都看得见）。
        // 通形：**作用域判据坐在函数表上 —— 「表里有这一格」不等于「这一格在别的函数里」。**
        if (decl && decl !== cur && decl.start !== m.index &&
            !(decl.start <= cur.start && decl.end >= cur.end)) continue;
      }
      let i = m.index + m[0].length, depth = 0;
      while (i < code.length) {
        const ch = code[i];
        if (ch === "'" || ch === '"') { i = skipDartString(code, i); continue; }
        if (ch === '(' || ch === '[' || ch === '{') { depth += 1; i += 1; continue; }
        if (ch === ')' || ch === ']' || ch === '}') { if (depth > 0) depth -= 1; i += 1; continue; }
        if (ch === ';' && depth === 0) return code.slice(m.index + m[0].length, i).trim();
        i += 1;
      }
      return code.slice(m.index + m[0].length).trim();
    }
  }
  return null;
}

/** 这一发的 URL 表达式（`Uri.parse(…)` 剥一层；变量追回真表达式）。 */
export function dartUrlExpr(ctx, site) {
  const args = dartTopLevelArgs(site.body);
  let expr = args[0] || '';
  const parse = /^Uri\.parse\((.*)\)$/.exec(expr.trim());
  if (parse) expr = parse[1].trim();
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(expr)) {
    const resolved = dartResolveLocal(ctx, expr, site.start);
    if (resolved) expr = resolved;
  }
  return expr;
}

/**
 * `Uri.parse(BASE).replace(queryParameters: { 'name': name, … })` ——
 * 查询那一格是**字面量字符串**，而尺子按「字符串字面量拼成路径」读 ⇒
 * 真现场 weather_client.dart:342 读成 `GET /namecount1formatjsonlanguagezh`
 * ＝ **假读数**（尺子把查询参数当成路径段）。
 * 通形：**同一表达式里几格各有含义，切分要按语义，不是按「所有字面量」。**
 */
export function dartUrlOnly(expr) {
  const m = /\bqueryParameters\s*:/.exec(expr || '');
  return m ? expr.slice(0, m.index) : (expr || '');
}

/**
 * 插值里的变量**本身是另一个字符串字面量** ——
 * `String get base => '${_endpoint.baseUrl}/v1';` ⇒ `'$base/models'`
 * ⇒ 不展开 ⇒ 路径丢掉 `/v1` ⇒ 与门表对不上 ⇒ 那一格被记成
 * 「未进门型表」＝**假读数**（真现场 brain_face_client.dart:82 打的是
 * `GET /v1/models`〔read 门〕，却被读成 `/models`）。
 * 通形：**路径住在变量里时，尺子要追回变量的值，不是只认字面量。**
 */
/**
 * ⚠️ **只在字符串外替换** —— 路径字面量里的每一段不是标识符。
 * 真现场：`_client.request('POST', '/api/group/create', body: {…})` 里
 * `group` 前面是 `/`（不是引号）⇒ 旧尺子把它当标识符 ⇒ 隔壁 `final group =
 * GroupInfo.fromJson(response['data'])` 喂饱 ⇒ 路径读成
 * `/api/GroupInfo.fromJson(await _client.request(` ＝**假读数**。
 * 通形：**「名字出现在文本里」不等于「这一格是那个变量」 —— 作用域判据要先
 * 问「它在引号里吗」。**
 */
function replaceOutsideDartStrings(text, re, cb) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "'" || ch === '"') {
      const end = skipDartString(text, i);
      out += text.slice(i, end);
      i = end;
      continue;
    }
    let j = i;
    while (j < text.length && text[j] !== "'" && text[j] !== '"') j += 1;
    out += text.slice(i, j).replace(re, cb);
    i = j;
  }
  return out;
}

/**
 * 路径段也可以是**同文件那个函数返回值** ——
 * `Uri.parse('$baseUrl${aguiStreamPath(conversationId)}')` 里
 * ⟪aguiStreamPath⟫ 就在同一本文件，函数体是 ⟪return '/shadow/v1/conversations/…/ag-ui:stream';⟫
 * ⇒ 不追这一跳 ⇒ 路径段折叠成 ⟪{}⟫ ⇒ 连字面锚都没有 ⇒
 * 真现场 agui_client.dart:194 被记成「判不了」＝**假读数**
 * （那一发挂 ⟪readHeaders⟫，读门 ∪ admin 两把都递）。
 *
 * ⚠️ **只认「函数体就是一个 ⟪return⟫ 字面量」** —— 别的形状（条件分支／拼接／
 * 运行时值）不猜；猜出来的路径比看不见更坑（通形：**追到字面量才算追完，追不到要说「追不到」**）。
 * 作用域判据与 ⟪dartResolveLocal⟫ 同一把尺（参数不是函数；别的函数里的同名函数不算）。
 */
export function dartFnReturnLiteral(ctx, name, at = null) {
  const code = ctx.code;
  const cur = at === null ? null : dartFnOf(ctx, at);
  // ⚠️ 名字若是这一发所在函数的**参数** ⇒ 它是运行时值，不许追（同 ⟪dartResolveLocal⟫）。
  if (cur && cur.params.includes(name)) return null;
  for (const m of [...code.matchAll(new RegExp('\\b' + name + '\\s*(?:<[^<>]*>)?\\s*\\([^()]*\\)\\s*(?:async\\s*)?\\{', 'g'))]) {
    const decl = dartFnOf(ctx, m.index);
    if (cur && decl && decl !== cur && decl.start !== m.index &&
        !(decl.start <= cur.start && decl.end >= cur.end)) continue;
    const ret = /^\s*return\s+(['"`])((?:[^\\]|\\.)*?)\1\s*;/.exec(code.slice(m.index + m[0].length, m.index + m[0].length + 400));
    if (ret) return ret[2];
  }
  return null;
}

export function dartExpandVars(ctx, expr, at = null) {
  let out = expr;
  for (let guard = 0; guard < 5; guard += 1) {
    const before = out;
    out = out.replace(
      /\$\{\s*([A-Za-z_][A-Za-z0-9_]*)(\s*\([^{}]*\))?\s*\}|\$([A-Za-z_][A-Za-z0-9_]*)/g,
      (mm, name, call, bare) => {
        const n = name || bare;
        const value = call ? dartFnReturnLiteral(ctx, n, at) : dartResolveLocal(ctx, n, at);
        if (!value) return mm;
        if (call) return value;              // 函数体那个字面量**的内容**（外层引号还在）
        const lit = /^\s*(['"`])((?:[^\\]|\\.)*?)\1\s*$/.exec(value);
        if (!lit) return mm;
        return lit[2];
      },
    );
      // ⚠️ **地址也可能住在常量名里**（不在插值中）：
    // `Uri.parse(kWeatherGeocodingBase).replace(queryParameters: …)` ⇒
    // 不展开 ⇒ 写死的外部 host 看不见 ⇒ 「别的面」那一格失明 ⇒
    // 第三方 API（天气／CDN）被算进大脑分母＝**假读数**。
    // 边界：不在字符串里（引号后）、不是属性访问（`.` 后）、不是函数调用（`(` 前）。
    // ⚠️ **「不在字符串里」必须由尺子自己算** —— 旧写法用 `(?<!['"])` 的
    // 零宽断言当「在引号外」的判据：`'/api/group/create'` 里 `group` 前面是 `/`
    // ⇒ 断言放行 ⇒ 隔壁同名局部被塞进**路径字面量内部** ⇒ 假读数。
    out = replaceOutsideDartStrings(out, /(?<![A-Za-z0-9_.$'"])([A-Za-z_][A-Za-z0-9_]*)(?!\s*\()/g, (mm, name) => {
      const value = dartResolveLocal(ctx, name, at);
      if (!value) return mm;
      const lit = /^\s*(['"`])((?:[^\\]|\\.)*?)\1\s*$/.exec(value);
      if (lit) return lit[1] + lit[2] + lit[1];
      // ⚠️ **值本身是表达式**（`final uri = Uri.parse(kBase).replace(queryParameters: …)`）
      // —— 只追到「字面量」才算追完的话，这一格看不见：helper 调用点写的是
      // `_fetchJson(uri)`，而地址住在**同函数里那个局部变量的表达式**里
      // ⇒ 真现场 weather_client.dart 两处调用点读成「判不了」＝**假读数**
      // （写死外部 host 那一格经 helper 这一跳看不见）。
      // inline 进去后，下一轮 guard 会展开里面的常量名（`kWeatherGeocodingBase`）。
      // 通形：**变量不是叶子 —— 只认字面量的尺子，追到一半就停。**
      // ⚠️ **上限本身是钝口**：真现场 weather_client.dart:286 的 `uri` 表达式
      // 712 字符（多行多参数）＞旧上限 600 ⇒ 追到一半就停 ⇒ 同一文件里
      // :234 看得见外部 host、:286 读成「判不了」＝**同一形状两个读数**。
      // 通形：**尺子的长度限制也是读数的一部分 —— 上限要对照真现场，不能凭感觉。**
      if (value.length <= 2000 && /['"`]/.test(value) && /[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(value)) return value;
      return mm;
  });
    if (out === before) break;
  }
  return out;
}

/**
 * 把 Dart 的 URL 表达式还原成**门表形状的路径**：
 * `'$_baseUrl/api/sessions/$id/export'` ⇒ `/api/sessions/{}/export`
 * （插值段 ⇒ `{}`，`concreteize` 换成 `*`）。
 */
export function dartPathOf(expr) {
  if (!expr) return null;
  expr = dartUrlOnly(expr);
  let text = '';
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === "'" || ch === '"') {
      const end = skipDartString(expr, i);
      const triple = expr[i + 1] === ch && expr[i + 2] === ch;
      let raw = expr.slice(i + (triple ? 3 : 1), end - (triple ? 3 : 1));
      // ⚠️ 「先归面，再判门」：插值段里有两种东西 ——
      //   ① **地址**（`$_endpoint.baseUrl`／`$base`／`$peer`）⇒ 它是 host，不是路径；
      //   ② **路径里的变量**（`$id`／`$sessionId`）⇒ 折叠成 `{}`。
      // 把 ① 也折叠成 `{}` ⇒ 路径变成 `/{}{}/models` ⇒ 与门表对不上 ⇒
      // **整格判不了**（真现场：`GET /v1/models` 被读成 `/{}/v1/models`）。
      raw = raw.replace(
        /\$\{([^{}]*)\}|\$([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)/g,
        (mm, inner, ident) => {
          // ⚠️ 地址也可以是**方法调用**（`${baseUrl()}/api/x`／`${peer.baseUrl()}/v1`）
          // ⇒ 名字尾巴是 `()`，不带它判 ⇒ `baseUrl()` 不是「地址词」 ⇒
          // 路径变成 `/{}/api/encephalon/notifications` ⇒ 与门表对不上 ⇒
          // **真现场被记成「未进门型表」**＝假读数（尺子看不见它声称量的东西）。
          const id = (inner || ident || '').trim().replace(/\(\s*\)$/, '');
          const root = id.split('.')[0].toLowerCase();
          const leaf = id.split('.').pop().toLowerCase();
          // ⚠️ **名字结尾**是地址词（`$_localUrl`／`$brainBaseUrl`／`$peer.baseUrl`）
          // ⇒ 它是 host，不是路径段。第一版只认逐字 `baseurl` ⇒
          // `$_localUrl/api/sessions/{}/export` 被读成 `/{}/api/sessions/{}/export`
          // ⇒ 与门表对不上 ⇒ 那一格被记成「未进门型表」＝**假读数**
          // （真缺陷 session_transfer_service.dart:126 因此逃过判定）。
          const HOSTISH = /(baseurl|base|url|host|endpoint|peer|origin|addr|server)$/;
          if (HOSTISH.test(root) || HOSTISH.test(leaf)) return '';
          return '{}';
        },
      );
      text += raw;
      i = end;
      continue;
    }
    i += 1;
  }
  if (!text) return null;
  text = text.replace(/^https?:\/\/[^/]+/i, '');
  const q = text.indexOf('?');
  if (q >= 0) text = text.slice(0, q);
  if (!text.startsWith('/')) text = '/' + text;
  // ⚠️ **没有字面锚 ⇒ 判不了，不是「未进门型表」** ——
  // 「未进表」是一句断言（服务端默认关，该不该进表由 check-door-policy 判）；
  // 而路径那一格**全部**是运行时值（折叠成 `/{}/{}{}`）时，尺子连路由都没看见。
  // 把「看不见」记成「未进表」＝假读数（真现场：documents_client 的 helper
  // 调用点一族曾被记成 10 条「未进门型表」）。
  // 通形：**「判不了」与「判成红」必须逐字不同形** —— 与闸的 EXIT 1／EXIT 2 同一族。
  if (!text.replace(/\{\}/g, '').replace(/\//g, '')) return null;
  return text === '/' ? null : text;
}

/**
 * 「先归面，再判门」 —— Dart 版。
 * 写死**非回环 host** ⇒ 别的面（天气 API／CDN／第三方进程）⇒ 不进分母；
 * 否则这一发打的是**大脑面**（内嵌端脑或局域网上的另一台大脑 —— 同一张面、
 * 同一套门）。
 */
export function dartFace(expr) {
  const hosts = [...(expr || '').matchAll(/https?:\/\/([A-Za-z0-9.-]+)/gi)].map((mm) => mm[1]);
  const external = hosts.filter((h) => h !== 'localhost' && h !== '127.0.0.1');
  if (external.length) return { face: 'other', why: '写死外部 host：' + external[0] };
  return { face: 'brain' };
}

/** 这一发的 `headers:` 那一格（括号配平取整个，不按第一个逗号截断）。 */
export function dartHeadersText(code, site, pairs) {
  if (site.shape === 'request') {
    const after = code.slice(site.close, site.close + 1200);
    // ⚠️ **Dart 级联形状（`..headers.addAll(…)`）也必须认** ——
    // 真现场（移动端 Dart 腿三处）：
    //   shadow-mobile/lib/services/benchmark/device_benchmark.dart:494
    //     `final request = http.Request('POST', …) ..headers.addAll(doorHeaders()) …`
    //   shadow-mobile/lib/services/companion_vad.dart:113  `..headers.addAll(AsrEngine.doorHeaders())`
    //   shadow-mobile/lib/services/vad_self_test.dart:377   `..headers.addAll(_headers(token))`
    // 三处**真的递了钥匙**，但旧尺子只认「带 receiver 的标识符」形状
    // （`request.headers.addAll(…)`）⇒ ⇒ 这三处的 headersText 恒为 `""`（BLIND）
    // ⇒ ⇒ ⇒ **三个真绿被读成假红**（真现场三处都被报成「这一跳没递任何头」）。
    // 通形：**同一语义有两种语法形状，判据必须两种都量** ——
    // 只量「带 receiver」那一种 ⇒ 级联那一种从尺子底下溜走（假红）。
    const m = after.match(/\.\.headers\.addAll\(|\b([A-Za-z_][A-Za-z0-9_]*)\.headers\.addAll\(/);
    if (!m) return '';
    const open = site.close + m.index + m[0].length - 1;
    const close = dartMatchDelim(code, open, pairs);
    return close < 0 ? '' : code.slice(open + 1, close);
  }
  const body = site.body;
  let depth = 0, i = 0, found = -1;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "'" || ch === '"') { i = skipDartString(body, i); continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
    else if (depth === 0 && body.startsWith('headers:', i)) { found = i + 8; break; }
    i += 1;
  }
  if (found < 0) return '';
  while (found < body.length && /\s/.test(body[found])) found += 1;
  if (body[found] === '{') {
    const end = dartMatchDelim(body, found);
    return end < 0 ? body.slice(found) : body.slice(found, end + 1);
  }
  let d = 0, j = found;
  while (j < body.length) {
    const ch = body[j];
    if (ch === "'" || ch === '"') { j = skipDartString(body, j); continue; }
    if (ch === '(' || ch === '[' || ch === '{') d += 1;
    else if (ch === ')' || ch === ']' || ch === '}') { if (d > 0) d -= 1; }
    else if (ch === ',' && d === 0) break;
    j += 1;
  }
  return body.slice(found, j).trim();
}

/**
 * 「这一条 key 是不是挂在条件里」 —— Dart 的集合字面量条件条目
 * （`if (token != null)\n  'X-Admin-Token': token,`）**没有花括号**，
 * 所以「条件块区间」那一族尺子对它完全钝。
 * 通形：**同一语义有两种语法形状，判据必须两种都量**（只量带括号的那一种，
 * ⇒ 「条件递」会被读成「恒挂」⇒ 尺子假绿）。
 */
export function dartEntryConditional(body, index) {
  const lineStart = body.lastIndexOf('\n', index) + 1;
  if (/\bif\s*\(/.test(body.slice(lineStart, index))) return true;
  // 条件**跨行**（`if (k != null &&\n    k.isNotEmpty)\n  'X-Shadow-Key': k,`）
  // ⇒ 守卫的右括号在上方某行收尾。只退一行 ⇒ 真现场
  // `documents_client.dart` 的 admin 头被读成「恒挂」＝尺子假绿。
  // 通形：**语法形状跨行时，判据不能按「行」算，要按配平算。**
  let k = index - 1;
  while (k >= 0 && /\s/.test(body[k])) k -= 1;
  if (k < 0 || body[k] !== ')') return false;
  let depth = 0, j = k;
  while (j >= 0) {
    const ch = body[j];
    if (ch === ')') depth += 1;
    else if (ch === '(') { depth -= 1; if (depth === 0) break; }
    j -= 1;
  }
  if (j <= 0) return false;
  // 「那个右括号属于 `if (`」 —— 不是别的调用（`jsonDecode(...)`）的收尾。
  return /\bif\s*$/.test(body.slice(Math.max(0, j - 12), j));
}

/** 构建器体里的「条件块」区间（Dart 版，与 rustConditionRanges 同一判据形状）。 */
export function dartConditionRanges(body) {
  const out = [];
  const re = /\bif\s*\(/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const brace = body.indexOf('{', m.index);
    if (brace < 0) continue;
    const end = dartMatchDelim(body, brace);
    if (end < 0) continue;
    out.push({ start: brace, end, cond: body.slice(m.index + 3, brace).trim() });
  }
  return out;
}

/**
 * 钥匙那一格的**形状**：直接写头名／展开构建器／裸变量（追赋值）。
 * 返回 [{header, kind, conditional, via, ok, why}] —— 递归追变量，
 * 但 `seen` 防环（`headers = headers` 这种自引用会把尺子卡死）。
 */
// 「把门骗开」的钥匙值有**两种形状**，只量第一种会让第二种溜走：
//   ❶ `''` —— 字面量，恒空；
//   ❷ `x ?? ''`／`x || ''`／`x ?: ''` —— **拿不到时**恒空（正是移动端
//      这一族修掉的写法：「拿不到就不带那个头」的反面）。
// `verify_admin_token` 的 `ct_eq` 对「空」与「空」相等 ⇒ 两种都等于把门骗开。
function dartEmptyishValue(value) {
  if (/^['"]{2}$/.test(value)) return '空串字面量';
  if (/(?:\?\?|\|\||\?:)\s*['"]{2}/.test(value)) return '拿不到时塞空串兜底';
  return null;
}

/**
 * 追名字时「**这一发看得见的那一份**」：
 *   ① `at` 落在某个同名函数体内（嵌套／局部构建器）⇒ 那一份；
 *   ② 否则本文件的第一份定义；③ 否则跨文件索引。
 *
 * ⚠️ 真撞（反向验证 V1 逮到）：真现场 `prefrontal_client.dart` 里
 * `requestHeaders` 有**三份**定义 —— `_request<T>@127`（两把钥匙都在条件里）、
 * `request@589` 与 `requestList@636`（只有 Content-Type）。按「名字」追 ⇒
 * helper 调用点配到**隔壁函数**的钥匙 ⇒ 一条「没递任何凭据」的真缺口读成
 * 「⚠️ 条件递」＝**假读数比假红更坑**：假红是噪音，假读数把真缺口写成
 * 已接受契约。通形：**追变量／追构建器追的是「这一发的作用域里」的那一份
 * —— 名字不是契约，作用域才是**（与「参数不是常量」同一族）。
 */
function dartVisibleFn(ctx, name, at = null) {
  if (at !== null) {
    for (const f of ctx.fns) {
      if (f.name === name && f.start <= at && at <= f.end) return f;
    }
  }
  return ctx.fnByName.get(name) || null;
}

export function dartCredentialShape(ctx, text, seen = new Set(), at = null) {
  const t = (text || '').trim();
  if (!t) return [];
  const out = [];
  const headerRe = /['"](X-Admin-Token|X-Shadow-Key|X-Internal-Token|X-Admin-Key)['"]/g;
  let m;
  while ((m = headerRe.exec(t)) !== null) {
    const header = m[1];
    const kind = /admin/i.test(header) ? 'admin' : /internal/i.test(header) ? 'internal' : 'shadow';
    let conditional = false;
    const cond = t.slice(0, m.index);
    if (/\bif\s*\(/.test(cond)) conditional = true;
    // ⚠️ **空串字面量＝把门骗开**（`verify_admin_token` 的 `ct_eq` 对
    // 「空」与「空」相等）⇒ 「递了一个头」不等于「递了一把钥匙」。
    // 旧版只看头名 ⇒ `{'X-Admin-Token': ''}` 判绿 ⇒ 尺子假绿。
    const value = t.slice(m.index + m[0].length + 1, m.index + m[0].length + 60)
      .split(/[,\n;}]|\s(?=[)}])/)[0].trim();
    const emptyish = dartEmptyishValue(value);
    out.push({
      header, kind, conditional, via: 'inline map', ok: !emptyish,
      why: emptyish ? `钥匙值是${emptyish} ⇒ 门被 ct_eq 骗开` : '',
    });
  }
  // 展开／调用构建器：`..._doorHeaders()`、`_headers(jsonBody: true)`
  //
  // ⚠️ **词元表不是判据**：真现场 `reminder_inbox.dart:144` 的构建器叫
  // `headers()`（不带下划线），不在表里 ⇒ 那一发被读成「没递任何头」＝
  // **假红**；而同一发在真机上两把钥匙都递。通形：**表是词汇表，追真值
  // 才是判据 —— 只认表里的名字，尺子对表外的名字完全失明。**
  const callRe = /(?:\.\.\.\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  while ((m = callRe.exec(t)) !== null) {
    const name = m[1];
    if (name === 'Uri' || name === 'json' || name === 'Map' || name === 'await') continue;
    if (seen.has(name)) continue;
    const fn = dartVisibleFn(ctx, name, at)
      || (DART_GLOBAL_BUILDERS && DART_GLOBAL_BUILDERS.get(name))
      || (DART_ALL_FNS && DART_ALL_FNS.get(name));
    if (!fn) {
      if (DART_AMBIGUOUS_FNS.has(name)) {
        out.push({ via: name + '()', unresolved: true, why: `构建器 ${name}() 有多份定义 ⇒ 不许猜哪一份 ⇒ 这一格判不了` });
      }
      // ⚠️ **`...X()` 那一格追不到定义 ⇒ 「判不了」，不是「没递任何头」** ——
      // 真现场 agui_client.dart:190-198：
      //   `final Map<String,String> headers = <String,String>{ 'Content-Type': …, ...await readHeaders() };`
      //   `req.headers.addAll(headers);`
      // `readHeaders` 是**注入的**函数（构造参数／字段），定义在别的类里 ⇒
      // 旧版 `continue` ⇒ out 空 ⇒ 这一发读成「这一跳没递任何头」＝**假红**，
      // 而它的凭据**确实**来自那一跳（只是静态追不到）。
      // 「展开」这一格尤其危险：`...` 就是 Dart 里递头集合的标准写法，
      // 尺子对它失明 ⇒ 看不见的那格被写成缺陷。
      // 通形：**「追不到」与「没有」是两个句子 —— 后者是缺陷，前者是尺子的盲区。**
      // ⚠️ 展开的标记**不能**读 `m[0]`：`...await readHeaders()` 里
      // `...` 与调用之间隔着 `await` ⇒ 正则的可选组跨不过它 ⇒ `m[0]` 只有
      // `readHeaders(`。读**调用点之前那一截文本**才分得开（与「段切分的
      // 标记要落在代码上」同一课：标记的位置不等于标记的内容）。
      const isSpread = /\.\.\.\s*(?:await\s*)$/.test(t.slice(0, m.index));
      if (isSpread) {
        out.push({
          via: name + '()', unresolved: true,
          why: `headers 里展开（...）了 ${name}()，扫描面里追不到它的定义 ⇒ 不许猜它递什么 ⇒ 这一格判不了`,
        });
      }
      continue; // 表外、也没有定义、且不是展开 ⇒ 不是构建器，不追
    }
    seen.add(name);
    const pairs = dartBuilderPairs(ctx, name, seen, at);
    if (!pairs) { out.push({ via: name + '()', unresolved: true, why: '构建器 ' + name + '() 的函数体找不到（跨仓／跨文件没扫到）⇒ 这一格判不了' }); continue; }
    if (pairs.length === 0) {
      // ⚠️ **追到了构建器，但它没有凭据** —— 这与「追不到」是两格：
      // 前者是缺陷（这一发确实不带钥匙），后者是尺子的盲区。
      // 旧版把两者都写成「判不了」⇒ 真缺陷被盲区掩盖。
      out.push({
        via: name + '()', ok: false,
        why: `构建器 ${name}() 追到了真定义，但它递的头里**没有凭据** ⇒ 门一上必 401`,
      });
      continue;
    }
    for (const p of pairs) out.push({ ...p, via: name + '()' });
  }
  // ⚠️ **递的是一个追不到定义的函数调用** —— 这一格是「静态判不了」，
  // 不是「没递钥匙」。旧版：表外的名字且没有定义 ⇒ out 为空 ⇒ 站点读成
  // 「这一跳没递任何头」＝**假红**（把尺子的盲区写成缺陷 ⇒ 真红被假红稀释）。
  if (out.length === 0 && /^[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(t)) {
    const name = t.match(/^[A-Za-z_][A-Za-z0-9_]*/)[0];
    out.push({
      via: name + '()', unresolved: true,
      why: `headers 递的是 ${name}()，扫描面里找不到它的定义 ⇒ 不许猜它递什么 ⇒ 这一格判不了`,
    });
  }
  // 裸变量：`headers: requestHeaders` ⇒ 追它的赋值
  // ⚠️ **必须带 `at`** —— 没有作用域 ⇒ 追到隔壁函数那份同名 map（见上面
  // dartVisibleFn 的注释）⇒ 真缺口读成「条件递」。
  if (out.length === 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(t)) {
    const assign = dartResolveLocal(ctx, t, at);
    if (assign) {
      for (const p of dartCredentialShape(ctx, assign, seen, at)) out.push({ ...p, via: t + '（追赋值）' });
    } else {
      out.push({ via: t, unresolved: true, why: 'headers 的值是运行时值 ⇒ 静态判不了这一格' });
    }
  }
  return out;
}

/**
 * 一个读门构建器（`Map<String,String> _doorHeaders() { … }`）能递哪几把钥匙。
 *
 * ⚠️ **构建器可以住在别的文件**（移动端那一族：`_doorHeaders()` 定义在
 * asr_engine.dart，调用点在别的类里）⇒ 找不到 ⇒ 「判不了」而不是「没递」，
 * 不许装绿，也不许判红。
 */
/** scanDartLeg 建好的跨文件构建器索引 —— 「构建器住在别的文件」这一格
 * 过去只能判「判不了」；有了索引才真判得住（找不到仍是「判不了」）。 */
let DART_GLOBAL_BUILDERS = null;

/**
 * ⚠️ **词元表以外的构建器** —— 真现场 `reminder_inbox.dart:131` 的
 * `Map<String,String> headers()`（两把钥匙都在条件里）不在表里，
 * 只认表 ⇒ 那一发读成「没递任何头」＝**假红**。
 * ⇒ 追**可解析的真函数**才是判据；同名多份 ⇒ 不许猜哪一份 ⇒ 「判不了」。
 * （同名多份的名单也照实报告，不许静默跳过。）
 */
let DART_ALL_FNS = null;
let DART_AMBIGUOUS_FNS = new Set();

export function dartBuilderPairs(ctx, name, seen = new Set(), at = null) {
  seen.add(name);
  const fn = dartVisibleFn(ctx, name, at)
    || (DART_GLOBAL_BUILDERS ? DART_GLOBAL_BUILDERS.get(name) : null)
    || (DART_ALL_FNS ? DART_ALL_FNS.get(name) : null);
  if (!fn) return null;
  if (!fn.conds) fn.conds = dartConditionRanges(fn.body);
  const conds = fn.conds;
  const pairs = [];
  const re = /['"](X-Admin-Token|X-Shadow-Key|X-Internal-Token|X-Admin-Key)['"]\s*:/g;
  let m;
  while ((m = re.exec(fn.body)) !== null) {
    const header = m[1];
    const kind = /admin/i.test(header) ? 'admin' : /internal/i.test(header) ? 'internal' : 'shadow';
    // 条件块里 ⇒ 「钥匙拿不到时这一发不带这一头」
    const insideCond = conds.some((c) => m.index >= c.start && m.index <= c.end);
    const conditional = insideCond || dartEntryConditional(fn.body, m.index);
    // ⚠️ 偏移量有牙：`m[0]` 含引号和冒号（`'X-Admin-Token':`），
    // 用 `m[1].length + 2` 落在**冒号**上 ⇒ 读到的「值」是 `:` ⇒
    // `{'X-Admin-Token': ''}` 判绿 ⇒ 假绿（与内联 map 同一族教训）。
    // ⚠️ 值到哪儿为止 —— `{'X-Admin-Token': ''}` 的「值」后面紧跟着
    // `};` ⇒ 只按逗号切会得到 `''};` ⇒ 空串字面量**读不出来** ⇒ 假绿。
    const value = fn.body.slice(m.index + m[0].length + 1, m.index + m[0].length + 60)
      .split(/[,\n;}]|\s(?=[)}])/)[0].trim();
    const emptyish = dartEmptyishValue(value);
    pairs.push({
      header, kind, conditional, ok: !emptyish,
      why: emptyish ? `${emptyish} ⇒ 门被 ct_eq 骗开`
                   : conditional ? '挂在条件里（拿不到就不带）' : '恒挂',
    });
  }
  // `h['X-Admin-Token'] = token;` 形状（构建器先建 map 再填）
  const setRe = /\[\s*['"](X-Admin-Token|X-Shadow-Key|X-Internal-Token|X-Admin-Key)['"]\s*\]\s*=/g;
  while ((m = setRe.exec(fn.body)) !== null) {
    const header = m[1];
    const kind = /admin/i.test(header) ? 'admin' : /internal/i.test(header) ? 'internal' : 'shadow';
    const insideCond = conds.some((c) => m.index >= c.start && m.index <= c.end);
    const conditional = insideCond || dartEntryConditional(fn.body, m.index);
    const value = fn.body.slice(m.index + m[0].length, m.index + m[0].length + 60).split(';')[0].trim();
    const emptyish = dartEmptyishValue(value);
    pairs.push({
      header, kind, conditional, ok: !emptyish,
      why: emptyish ? `赋值的是${emptyish} ⇒ 门被 ct_eq 骗开`
                   : conditional ? '挂在条件里（拿不到就不带）' : '恒挂',
    });
  }
  // ⚠️ **构建器转手** —— `headers() => {..._auth()}`：钥匙住在另一份构建器里。
  // 不递归 ⇒ 这一族读成「构建器没有凭据」＝假红；递归 ⇒ 要防环（seen）。
  if (pairs.length === 0) {
    for (const nm of fn.body.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      const inner = nm[1];
      if (inner === name || seen.has(inner)) continue;
      const sub = dartBuilderPairs(ctx, inner, seen, at);
      if (sub && sub.length) pairs.push(...sub.map((p) => ({ ...p, via: `${name}() → ${inner}()` })));
    }
  }
  return pairs;
}

/**
 * 「这一发能不能过这道门」 —— Dart 版，顺序就是牙（与 Rust 版同一排序）：
 *   ① 有一把真钥匙且**恒挂** ⇒ 过；
 *   ② 有一把**恒挂的空串** ⇒ 红 —— 先于「条件递」判；
 *   ③ 钥匙只挂在条件里 ⇒ ⚠️「条件递」：钥匙拿不到时这一发不带凭据 ⇒ 必 401,
 *      但「拿不拿得到」是可达性那一半的事（桌面 web 的已接受契约同族）⇒ **照实报告，不判红**；
 *   ④ 递的头这道门不认 ⇒ 红；
 *   ⑤ 追不到真值 ⇒ 「判不了」（不判红也不装绿）；
 *   ⑥ 递的头不是凭据（只有 Content-Type）⇒ 红。
 */
export function dartAttachesPass(attaches, accepts) {
  if (!attaches.length) return { ok: false, why: '这一跳没递任何头 ⇒ 门一上必 401' };
  const acceptSet = new Set(accepts);
  for (const a of attaches) {
    if (a.kind && acceptSet.has(a.kind) && a.ok && !a.conditional) {
      return { ok: true, why: `${a.via} 递 ${a.header}（真钥匙，且恒挂）` };
    }
  }
  // ⚠️ **顺序就是牙**（第二版教训）：旧顺序把「条件递」排在空串之前 ⇒
  // 「一把条件递的真钥匙 ＋ 一把恒挂的空串」读成 ⚠️ 条件递 ⇒
  // 空串那一格**完全失明**（真缺陷长得像已接受契约）。
  // 空串不是钥匙，是钥匙的**空壳**：这一发看起来带凭据，实际带 0 字节。
  for (const a of attaches) {
    if (a.kind && !a.ok && !a.unresolved) {
      return { ok: false, why: `${a.via} 递 ${a.header} —— ${a.why}` };
    }
  }
  for (const a of attaches) {
    if (a.unresolved) return { ok: false, unknown: true, why: a.why };
  }
  for (const a of attaches) {
    if (a.kind && acceptSet.has(a.kind) && a.conditional) {
      return { ok: false, conditional: true, why: `${a.via} 递 ${a.header} —— 挂在条件里 ⇒ 钥匙拿不到时这一发**不带凭据**` };
    }
  }
  for (const a of attaches) {
    if (a.kind && !acceptSet.has(a.kind)) {
      return { ok: false, why: `递的是 ${a.header}（经由 ${a.via}），这道门只认 ${[...acceptSet].join('/')} ⇒ 必 401` };
    }
  }
  return { ok: false, why: '递的头不是凭据 ⇒ 必 401' };
}

/**
 * 扫移动端 Dart 腿。
 *
 * ⚠️ **两遍**：`_request(method, path)` 这一族**路径住在调用点**，
 * 凭据住在**构建器** ⇒ 只按站点判 ⇒ 「路径来自参数」那一格永远判不了。
 * 第一遍建 helper registry（含它的凭据形状），第二遍判**调用点**的路由
 * （与 Rust 腿的 helper 同一形状 —— 抄一次就会漂一次，所以两族共用同一判据顺序）。
 */
export function scanDartLeg(sources, entries) {
  const red = [], unknown = [], conditional = [], green = [], other = [], unlisted = [], builders = [];
  // 带 receiver 的同名方法（非 HTTP 词元表对象）不算这一族调用 ⇒ 照实自报
  const skipped = [];
  // 测试区「故意不带钥匙」的负控那一发 ⇒ 照实自报，不判红
  const negative = [];

  const parsed = sources.map((src) => dartCtx(src.rel, src.raw));

  // ⚠️ 构建器可以住在**别的文件** —— 没有跨文件索引 ⇒ 那一格只能判「判不了」；
  // 有索引才真判得住。
  //
  // ⚠️ **一份索引、一种单位** —— 旧版有两套索引（一份按词元表、一份按真现场），
  // 两份各自报一次 ⇒ 同一个 `_doorHeaders` 出现两行，一行是**字节偏移**
  // (`@5544`)、一行是**行号** (`@195`) ⇒ 读数自相矛盾 ⇒ 通形:**同一格量的东西
  // 只允许一个来源、一个单位**，否则「报告」本身成了噪声。
  DART_GLOBAL_BUILDERS = new Map();
  const ambiguousBuilders = [];

  // ⚠️ **词元表之外还有真构建器** —— 真现场 `reminder_inbox.dart:131` 的
  // `Map<String,String> headers()`（两把钥匙都在条件里）不在表里 ⇒ 只按表判
  // ⇒ 那一发读成「没递任何头」＝**假红**。
  // ⇒ 索引**全部**可解析的函数：同名多份 ⇒ 不许猜 ⇒ 「判不了」＋照实报告。
  DART_ALL_FNS = new Map();
  DART_AMBIGUOUS_FNS = new Set();
  const allDefs = new Map();
  for (const p of parsed) {
    for (const fn of p.fns) {
      if (!allDefs.has(fn.name)) allDefs.set(fn.name, []);
      allDefs.get(fn.name).push({ p, fn });
    }
  }
  for (const [name, defs] of allDefs) {
    if (defs.length === 1) DART_ALL_FNS.set(name, defs[0].fn);
    else DART_AMBIGUOUS_FNS.add(name);
  }

  // 「钥匙构建器」单独报 —— 第 2 跳的牙在这里。名字来自**真现场**
  // （出现在 `headers:` 那一格的函数名），不是来自词汇表；
  // 一份构建器只报一次（报在它的**定义**处），不许每引用文件重复。
  const builderNames = new Set(DART_READ_DOOR_BUILDERS);
  for (const p of parsed) {
    const useRe = /headers:\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    let mm;
    while ((mm = useRe.exec(p.code)) !== null) builderNames.add(mm[1]);
  }
  for (const name of builderNames) {
    if (DART_AMBIGUOUS_FNS.has(name)) {
      const defs = allDefs.get(name);
      // 「多份同名」本身不是缺陷 —— 缺陷是**跨文件调用时猜哪一份**。
      // ⇒ 量「每一处调用点所在的文件自己有没有定义」：都有 ⇒ 这一格判得住；
      // 有文件用它而自己没有定义 ⇒ 那一处才是真盲区。
      const using = [];
      for (const p of parsed) {
        if (new RegExp(`headers:\\s*${name}\\s*\\(`).test(p.code)) using.push(p);
      }
      ambiguousBuilders.push({
        name,
        where: defs.map((d) => `${d.p.rel}@${d.p.lineOf(d.fn.start)}`).join('，'),
        safe: using.every((p) => p.fns.some((f) => f.name === name)),
        dangling: using.filter((p) => !p.fns.some((f) => f.name === name)).map((p) => p.rel),
      });
      continue;
    }
    const defs = allDefs.get(name);
    if (!defs || !defs.length) continue;
    const { p, fn } = defs[0];
    const pairs = dartBuilderPairs(p, name);
    if (!pairs || !pairs.some((x) => x.kind)) continue;
    builders.push({
      rel: p.rel, line: p.lineOf(fn.start), name,
      ok: pairs.some((x) => x.kind && x.ok && !x.conditional),
      // ⚠️ **「条件递」不是「坏构建器」** —— 真红只有一格：钥匙**塞空串**
      // （空串与空串 `ct_eq` 相等 ⇒ 门被骗开）或**没有凭据**。挂在条件里
      // 只是「拿不到就不带」⇒ 照实报告，不阻断（与站点那一族的口径一致）。
      broken: pairs.some((x) => x.kind && !x.ok),
      allConditional: pairs.filter((x) => x.kind).every((x) => x.conditional),
      headers: pairs.map((x) => x.header).join(', '),
      why: pairs.map((x) => x.conditional ? `${x.header} 挂在条件里` : `${x.header} 恒挂`).join('；'),
    });
  }

  // helper registry：URL 的路径段来自参数 ⇒ 它的「站点」是调用点
  const helpers = new Map();
  for (const p of parsed) {
    for (const fn of p.fns) {
      const pathParam = fn.params.find((nm) => /\b(path|route|endpoint|uri|url)\b/i.test(nm));
      if (!pathParam) continue;
      // ⚠️ **筛整份文件的站点表，不是重扫 fn.body** —— 重扫得到的偏移是 body 相对，
      // 与 helper 的 start／end（整份文件坐标）不在同一坐标系 ⇒
      // 「这一发在不在 helper 体内」判错 ⇒ 调用点一族被跳过 / 内部那一发重复判。
      const sites = p.sites.filter((s) => s.start >= (fn.bodyStart ?? fn.start) && s.start <= fn.end);
      for (const site of sites) {
        const expr = dartUrlExpr(p, site);
        const path = dartPathOf(dartExpandVars(p, expr, site.start));
        // ⚠️ 路径那一格**全部**是参数 ⇒ 尺子连字面锚都没有（dartPathOf 判不了）
        // ⇒ 这正是 helper 的形状：路由住在**调用点**的参数里。
        // 第一版要求 `path.includes('{')` ⇒ 这一族进不了 helper 表 ⇒
        // 四处调用点被记成「未进门型表」＝假读数。
        if (path && !path.includes('{')) continue;
        // 路径那一格是参数 ⇒ helper
        // ⚠️ `site.start` 是作用域锚 —— helper 体内那一发的同名变量若与
        // 隔壁函数的变量撞名，追赋值必须追**这一发看得见**的那一份。
        const attaches = dartCredentialShape(p, dartHeadersText(p.code, site, p.pairs), new Set(), site.start);
        // ⚠️ **按「文件＋名字」登记，不是按名字** —— `_request` 在移动端三本文件里
        // 各自有定义（documents／ontology／prefrontal）⇒ 按名字登记 ⇒ 最后一份
        // 覆盖前三份 ⇒ 另两本的**内部那一发**既不被跳过（defRel 对不上）、
        // 调用点又配到**别人的**钥匙 ⇒ **假读数**。通形：**同名 helper 的归属
        // 跟文件走，跟名字不走**（与「同名多份构建器」同一族）。
        helpers.set(p.rel + '::' + fn.name, {
          name: fn.name, defRel: p.rel, defLine: p.lineOf(fn.start),
          start: fn.start, end: fn.end, method: site.method, attaches, pathParam,
        });
        break;
      }
    }
  }

  const push = (bucket, rec) => bucket.push(rec);

  // ⚠️ **负控那一发** —— 「不带凭据」正是这一发的**目的**。真现场
  // integration_test/account_export_test.dart:82：
  //   final unkeyed = await http.get(Uri.parse(identityUrl));
  //   expect(unkeyed.statusCode, anyOf(401, 403), reason: '…不带 key 必须被拒');
  // 尺子只读请求形状、不读断言 ⇒ 把负控读成**真红**（假红比真红更贵：
  // 连坐解除那天刚把 26 步救活，一条假红又能把它们埋回去）。
  // 配对靠「断言里的变量名出现在这一发里」，不靠「邻近」 ⇒ 通形:**判据要读
  // 这一发的目的，不只读它的形状**（与「判存在性 ≠ 判那一位」同族）。
  const isNegativeControl = (p, at) => {
    // 「测试区」按**目录形状**认，不是按 rel 的开头 —— 真表里的 rel 是
    // `shadow-mobile/integration_test/…`（带仓名前缀）⇒ 只认开头会漏掉整族。
    if (!/(^|\/)(integration_test|test)\//.test(p.rel)) return false;
    const tail = p.code.slice(at, Math.min(at + 600, p.code.length));
    const mm = tail.match(/expect\(\s*([A-Za-z_][A-Za-z0-9_]*)\.statusCode\s*,\s*(?:anyOf\(\s*40[13]\s*,\s*40[13]\s*\)|40[13])/);
    if (!mm) return false;
    // 这一发的**结果变量**＝往左同一句里的赋值目标；断言的主语必须是它。
    // 没有赋值目标 ⇒ 不许猜 ⇒ 不判负控（fail-closed：留在红桶让人看见）。
    const head = p.code.slice(Math.max(0, at - 200), at);
    const assign = /(?:final|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:await\s+)?$/m.exec(head);
    return !!assign && assign[1] === mm[1];
  };

  const classify = (bucketOk, bucketBad, p, at, rel, line, method, path, call, attaches) => {
    const verdict = dartAttachesPass(attaches, call.accepts);
    if (verdict.ok) push(bucketOk, { rel, line, route: method + ' ' + path, door: call.door, how: verdict.why });
    else if (verdict.conditional) push(conditional, { rel, line, route: method + ' ' + path, door: call.door, why: verdict.why });
    else if (verdict.unknown) push(unknown, { rel, line, route: method + ' ' + path, why: verdict.why });
    else if (isNegativeControl(p, at)) {
      push(negative, {
        rel, line, route: method + ' ' + path, door: call.door,
        why: '测试区负控：紧接一条「必须被拒」断言 ⇒「不带钥匙」正是这一发的目的',
      });
    } else push(bucketBad, { rel, line, route: method + ' ' + path, door: call.door, why: verdict.why });
  };

  // ── 站点 A：helper 的调用点（跨文件） ──
  for (const helper of helpers.values()) {
    const callRe = new RegExp('(?<![A-Za-z0-9_])' + helper.name + '\\s*\\(', 'g');
    for (const p of parsed) {
      let m;
      while ((m = callRe.exec(p.code)) !== null) {
        if (p.rel === helper.defRel && m.index >= helper.start && m.index <= helper.end) continue;
        // 本文件**自己**有同名 helper ⇒ 这一发归它判，不许配到另一本的钥匙
        if (p.rel !== helper.defRel && p.fnByName.has(helper.name)) continue;
        // ⚠️ **带 receiver 的同名方法不是这一族调用** —— 真现场
        // `Permission.microphone.request()`／`Permission.camera.request()`
        // （permission_handler 的 API）被「helper 名字」正则命中 ⇒
        // **四处假站点**进了分母（读成「判不了」＝分母虚高）。
        // 只有 receiver 在 HTTP 词元表里（`_client.request(...)`）才算这一族；
        // 其余照实自报（skipped），不许静默消失。
        // 通形：**名字命中 ≠ 这一发是那个函数 —— 对象决定归属。**
        let rj = m.index - 1;
        while (rj >= 0 && /\s/.test(p.code[rj])) rj -= 1;
        if (rj >= 0 && p.code[rj] === '.') {
          let rk = rj - 1;
          while (rk >= 0 && /[A-Za-z0-9_]/.test(p.code[rk])) rk -= 1;
          const receiver = p.code.slice(rk + 1, rj);
          if (!DART_HTTP_RECEIVERS.has(receiver)) {
            skipped.push({ rel: p.rel, line: p.lineOf(m.index), receiver, name: helper.name });
            continue;
          }
        }
        const line = p.lineOf(m.index);
        const open = m.index + m[0].length - 1;
        const close = dartMatchDelim(p.code, open, p.pairs);
        if (close < 0) continue;
        const args = dartTopLevelArgs(p.code.slice(open + 1, close));
        // ⚠️ 路由住在**哪一格**不能靠「第一个能折叠成路径的参数」——
        // `request('POST', '/api/group/create', body: {'name': 'x'})` 里
        // `'POST'` 折叠成 `/POST`、`'name'` 折叠成 `/name` ⇒
        // **路由那一格被 method／body 喂饱**（尺子假绿，通形＝「判据被邻近参数喂饱」）。
        const isMethodLit = (a) => /^\s*['"]?(GET|POST|PUT|DELETE|PATCH|HEAD)['"]?\s*$/i.test(a);
        // `Uri.parse('/api/x')`／`Uri.parse('${base}/api/x')` —— 剥一层再判路径。
        const unwrap = (a) => {
          const mm = /^\s*Uri\.(?:parse|tryParse)\((.*)\)\s*$/.exec(a);
          return mm ? mm[1].trim() : a;
        };
        // ⚠️ **「哪一格是 URL」按语义认，不是按「第一个带引号的参数」** ——
        // ① 先展开再判形状：`_fetchJson(uri)` 里 `uri` 字面上没有引号，
        //    地址住在**同函数那个局部变量的表达式**里 ⇒ 第一版读成「判不了」
        //    ＝假读数（真现场 weather_client.dart 两处调用点）；
        // ② 形状判据要挡住 body 的字面量：`{'name': 'x'}` 折叠成 `/name`
        //    ⇒ 路由那一格被邻近参数喂饱。
        // 通形：**形状判据要看展开后的真表达式，不看写下来的 token。**
        const urlLike = (e) =>
          /https?:\/\//i.test(e) ||
          /(['"`])\/[^'"']/.test(e) ||
          /\$\{[^}]*(?:baseurl|base|url|host|endpoint|peer|origin|addr|server)[^}]*\}\//.test(e) ||
          /\$[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*\//.test(e);
        const urlCands = args.filter((a) => !isMethodLit(a))
          .map((a) => dartExpandVars(p, unwrap(a), m.index))
          .filter(urlLike);
        // 「先归面，再判门」 —— helper 的调用点**也要归面**：
        // 第一版只判门 ⇒ 天气／CDN 等第三方 API 经 helper 调用点这一跳
        // **逃进大脑分母**（真现场 weather_client.dart `_fetchJson(Uri uri)`
        // 的调用点写死 `https://api.open-meteo.com/…`）。
        // 通形：**分母的门是同一套，面也是同一套 —— 只补门不补面＝半只尺子。**
        const litPath = urlCands.map(dartPathOf).find((x) => x);
        const methodLit = args.filter(isMethodLit).map((a) => a.replace(/['"]/g, '')).find((x) => /^(GET|POST|PUT|DELETE|PATCH|HEAD)$/.test(x || ''));
        const method = (methodLit || helper.method).toUpperCase();
        if (!litPath) {
          push(unknown, { rel: p.rel, line, route: method + ' (路径认不出)', why: 'helper 调用点的路径是运行时值 ⇒ 静态判不了路由' });
          continue;
        }
        const faceExpr = urlCands.find((e) => dartPathOf(e) === litPath) || urlCands[0];
        const face = dartFace(faceExpr);
        if (face.face === 'other') {
          push(other, { rel: p.rel, line, route: method + ' ' + litPath, why: face.why + '（经 helper 调用点这一跳）' });
          continue;
        }
        const call = doorOfCall(litPath, method, entries);
        if (call.door === 'closed') {
          push(unlisted, { rel: p.rel, line, route: method + ' ' + litPath, why: '未进门型表 ⇒ 服务端默认关；该不该进表由 check-door-policy 判' });
          continue;
        }
        if (!call.accepts || call.accepts.length === 0) {
          push(green, { rel: p.rel, line, route: method + ' ' + litPath, door: call.door, how: '这道门不收钥匙（open）' });
          continue;
        }
        classify(green, red, p, m.index, p.rel, line, method, litPath, call, helper.attaches);
      }
    }
  }

  // ── 站点 B：直接打大脑的一发 ──
  let scanned = 0;
  for (const p of parsed) {
    for (const site of dartHttpSites(p.code, p.pairs)) {
      // 在 helper 定义体内的这一发已经在「调用点」那一半判过 ⇒ 不重复判
      const isHelperSite = [...helpers.values()].some((h) => h.defRel === p.rel && site.start >= h.start && site.start <= h.end);
      if (isHelperSite) continue;
      scanned += 1;
      const expr = dartExpandVars(p, dartUrlExpr(p, site), site.start);
      const face = dartFace(expr);
      if (face.face === 'other') { push(other, { rel: p.rel, line: p.lineOf(site.start), route: site.method + ' ' + (dartPathOf(expr) || '(路径认不出)'), why: face.why }); continue; }
      const path = dartPathOf(expr);
      if (!path) { push(unknown, { rel: p.rel, line: p.lineOf(site.start), route: site.method + ' (路径认不出)', why: 'URL 是运行时值／认不出路径 ⇒ 静态判不了路由' }); continue; }
      const call = doorOfCall(path, site.method, entries);
      if (call.door === 'closed') { push(unlisted, { rel: p.rel, line: p.lineOf(site.start), route: site.method + ' ' + path, why: '未进门型表 ⇒ 服务端默认关；该不该进表由 check-door-policy 判' }); continue; }
      if (!call.accepts || call.accepts.length === 0) { push(green, { rel: p.rel, line: p.lineOf(site.start), route: site.method + ' ' + path, door: call.door, how: '这道门不收钥匙（open）' }); continue; }
      const attaches = dartCredentialShape(p, dartHeadersText(p.code, site, p.pairs), new Set(), site.start);
      classify(green, red, p, site.start, p.rel, p.lineOf(site.start), site.method, path, call, attaches);
    }
  }

  return { red, unknown, conditional, green, other, unlisted, negative, builders, ambiguousBuilders, scanned, skipped };
}
