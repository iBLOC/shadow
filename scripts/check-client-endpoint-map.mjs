#!/usr/bin/env node
/**
 * 客户端调用点 ↔ 端脑路由 **对照表**的完整性闸。
 *
 * ## 为什么要有这个闸
 *
 * 端脑面上有 126 条路由；桌面端那个 PrefrontalClient 有 29 个调用点
 * （2026-11-01 实测）。两边**从来没有人对过账** ⇒ ⇒ 客户端打
 * /api/agents（端脑上是 /api/telencephalon/agents）这种事
 * ⇒ **没有任何机器会报错** ⇒ ⇒ 用户看到的是「功能坏了」。
 *
 * ⚠️ 这不是假设 —— 2026-11-01 实测：同一个客户端里，
 * 任务板打的 /hippocampus/api/tasks（**路径对得上** ⇒ 通的），
 * 而 agent 列表打的 /api/agents（**404**）⇒ ⇒ 一屏里一半能用一半不能用。
 *
 * ## 比什么
 *
 * - **客户端侧**：解析桌面端客户端文件里**真的**在发的请求（路径 + 方法）。
 * - **服务端侧**：端脑**实际合并进 router** 的那批路由（surfaceRoutes）
 *   ＋ 两张 outer 面（neuron 在根、hippocampus nest 在 /hippocampus）。
 * - **表侧**：scripts/client-endpoint-map.txt。
 *
 * ## 判定
 *
 * - **客户端有调用点、表里没登记** ⇒ 退出码 1（新调用点漏登记）。
 * - **表里有过期行**（客户端已经不打它了）⇒ 退出码 1（表不许过期）。
 * - **表里说服务端有、但服务端实际没有** ⇒ 退出码 1（端脑改了路由 ⇒ 表过期）。
 * - **表里标 missing、但服务端其实有同路径的路由** ⇒ 退出码 1（表说谎了）。
 * - **表里标 missing 且服务端确实没有** ⇒ 只报告，不失败
 *   （需要产品决定，不是机器能判的）。
 * - **防假绿**：客户端解析出 0 个调用点 ⇒ 退出码 2。
 *
 * ## 用法
 *
 *   node scripts/check-client-endpoint-map.mjs
 *   node scripts/check-client-endpoint-map.mjs --source C:\Projects\iBLOC\telencephalon
 */
import { sibling } from './lib/sibling-repo.mjs';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { surfaceRoutes, routesIn } from './lib/telencephalon-routes.mjs';
// ⚠️ 路径归一化**共用一份**（scripts/lib/response-shape.mjs）⇒ ⇒ 别再各抄一份
//    —— 抄一份就会漂（两处对「什么算同一个路径」的判断一旦不同 ⇒ 表与闸各说各话）。
import { isIdentChar, normalizeClientPath, normalizeDartPath } from './lib/response-shape.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const MAP_PATH = join(HERE, 'client-endpoint-map.txt');
const BT = String.fromCharCode(96);
const D = '$';

/** 空白字符 / 裸标识符（两个小工具，顺带避开正则里的反斜杠）。 */
function isSpaceChar(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c === 32 || c === 9 || c === 10 || c === 13;
}
function isBareIdent(s) {
  if (!s) return false;
  const f = s.charCodeAt(0);
  if (!((f >= 97 && f <= 122) || (f >= 65 && f <= 90) || f === 95 || f === 36)) return false;
  for (let i = 1; i < s.length; i++) if (!isIdentChar(s[i])) return false;
  return true;
}

/**
 * 往前找 const/let/var <name> = <初始化表达式> ⇒ 返回初始化表达式的文本。
 *
 * ⚠️ 启发式：只看「文本上最后一次声明」，不判作用域
 * ⇒ ⇒ 同一个名字在两个函数里含义不同时会认错
 * ⇒ ⇒ 但本仓客户端里查询串变量只有一个名字（qs），不踩这个坑。
 */
function findDeclaration(text, name, before) {
  const limit = before < 0 ? text.length : before;
  let found = -1;
  let i = 0;
  const kws = ['const', 'let', 'var'];
  while (i < limit) {
    let matched = false;
    for (let ki = 0; ki < kws.length; ki++) {
      const kw = kws[ki];
      if (!text.startsWith(kw, i)) continue;
      if (isIdentChar(i > 0 ? text[i - 1] : ' ')) continue;
      let j = i + kw.length;
      while (j < limit && isSpaceChar(text[j])) j++;
      if (!text.startsWith(name, j)) continue;
      if (isIdentChar(text[j + name.length] || ' ')) continue;
      let k = j + name.length;
      while (k < limit && isSpaceChar(text[k])) k++;
      if (text[k] !== '=' || text[k + 1] === '=') continue;
      found = k + 1;
      matched = true;
      break;
    }
    if (matched) { i = found; continue; }
    i++;
  }
  if (found < 0) return null;
  const semi = text.indexOf(';', found);
  return text.slice(found, semi < 0 || semi > limit ? limit : semi);
}

/**
 * 一个**裸标识符**动态段是不是查询串（标识符单独出现的那种形态）。
 *
 * ⚠️ 为什么单独立一条规则（2026-11-01 实测）：
 * 桌面端有两处查询串**不写在模板字面量里**：
 *   const qs = limit ? (问号 limit=…) : '';   ⇒ 声明里有问号
 *   const qs = params.toString();             ⇒ URLSearchParams 的 toString()
 * 而模板处写的是**裸标识符**（既不是调用、也不是问号判断）
 * ⇒ ⇒ 老规则只看「动态段里有没有问号」⇒ 认不出
 * ⇒ ⇒ 把它当成路径参数 ⇒ 路径变成 /…/tail/{param} ⇒ 与服务端路由对不上。
 *
 * ⇒ ⇒ 判据：把标识符**解析回它的声明** ⇒ 声明里带问号 ⇒ 查询串；
 * 声明是 <URLSearchParams>.toString() ⇒ 也是查询串；
 * 解析不出来 ⇒ **保守当成路径参数**（宁可假红，不要假绿）。
 */
function isQueryStringIdent(text, name, before) {
  const decl = findDeclaration(text, name, before);
  if (decl === null) return false;
  if (decl.indexOf('?') >= 0) return true;
  const marker = '.toString()';
  const at = decl.indexOf(marker);
  if (at >= 0) {
    const recv = decl.slice(0, at).trim();
    if (recv && recv.indexOf('.') < 0 && recv.indexOf('(') < 0) {
      const recvDecl = findDeclaration(text, recv, before);
      if (recvDecl && recvDecl.indexOf('URLSearchParams') >= 0) return true;
    }
  }
  return false;
}

function parseArgs(argv) {
  const opts = {
    source: sibling(REPO, 'telencephalon'),
    neuron: sibling(REPO, 'neuron'),
    hippocampus: sibling(REPO, 'hippocampus'),
    selfTest: false,
    dump: null,
    discover: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--source') opts.source = resolve(argv[++i]);
    else if (argv[i] === '--neuron') opts.neuron = resolve(argv[++i]);
    else if (argv[i] === '--hippocampus') opts.hippocampus = resolve(argv[++i]);
    else if (argv[i] === '--self-test') opts.selfTest = true;
    else if (argv[i] === '--dump') opts.dump = argv[++i];
    else if (argv[i] === '--discover') opts.discover = true;
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法: node scripts/check-client-endpoint-map.mjs [--source <端脑>] [--neuron <neuron 仓>] [--hippocampus <海马体仓>] [--self-test] [--dump <客户端文件>]');
      process.exit(0);
    } else {
      console.error('不认识的参数: ' + argv[i]);
      process.exit(2);
    }
  }
  return opts;
}

// ---------------------------------------------------------------------------
// 客户端侧：解析「真的在发的请求」
// ---------------------------------------------------------------------------

/** 跳过一个简单引号字符串（' 或 "）⇒ 返回结束引号之后的下标。 */
function skipSimpleString(text, i) {
  const quote = text[i];
  let j = i + 1;
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') { j += 2; continue; }
    if (ch === quote) return j + 1;
    j++;
  }
  return text.length;
}

/**
 * 扫一个模板字面量 ⇒ ⇒ **动态段**（${…}）不许把内容原样抄进来。
 *
 * ⚠️ 为什么要专门扫：模板里可以**再嵌模板**
 * （`/api/flows${qs ? \`?${qs}\` : ''}`）⇒ ⇒ 朴素的「遇到反引号就结束」
 * 会把后面整段源码吞成字面量 ⇒ ⇒ 路径变成垃圾（`/api/flows${qs `）
 * ⇒ ⇒ 一半调用点的路径**凭空错掉**（2026-11-01 实测）。
 *
 * 动态段的处理规则：
 * - **开头**的那个动态段 = base（${this.getBaseUrl()}）⇒ ⇒ 丢掉；
 * - 含 `?` 的动态段 = 查询串 ⇒ ⇒ 丢掉；
 * - 其余 = 路径参数 ⇒ ⇒ 记成 `{param}`。
 */
function scanTemplate(text, start) {
  let content = '';
  let i = start + 1;
  let atStart = true;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') { content += text[i + 1] === undefined ? '' : text[i + 1]; i += 2; atStart = false; continue; }
    if (ch === BT) return { end: i, content: content };
    if (ch === '$' && text[i + 1] === '{') {
      const region = scanBalancedRegion(text, i + 1);
      const raw = text.slice(i, region.end + 1);
      const expr = raw.slice(2, raw.length - 1).trim();
      const isQuery = isBareIdent(expr) && isQueryStringIdent(text, expr, start);
      if (!atStart && raw.indexOf('?') < 0 && !isQuery) content += '{param}';
      i = region.end + 1;
      atStart = false;
      continue;
    }
    content += ch;
    atStart = false;
    i++;
  }
  return { end: text.length - 1, content: content };
}

/** 从 '{' 开始按花括号深度找配对的 '}'（跳过里面的字符串与嵌套模板）。 */
function scanBalancedRegion(text, open) {
  let depth = 0;
  let i = open;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "'" || ch === '"') { i = skipSimpleString(text, i); continue; }
    if (ch === BT) { const t = scanTemplate(text, i); i = t.end + 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return { end: i }; }
    i++;
  }
  return { end: text.length - 1 };
}

/** 扫一遍源码：抽出字符串字面量（' / " / 模板）＋ 标出「注释与字面量」的位置。 */
function scanSource(text) {
  const literals = [];
  const mask = new Uint8Array(text.length);
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    // ⚠️ **先跳注释** —— 否则注释里的撇号会把后面整段吞成字面量
    // （2026-11-01 实测：一次撇号吞掉 686 个字符 ⇒ 括号配对全乱 ⇒
    // ⇒ 一半调用点凭空消失 ⇒ ⇒ 表看起来像「客户端改了」）。
    if (c === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      const stop = nl === -1 ? text.length : nl;
      for (let k = i; k < stop; k++) mask[k] = 1;
      i = stop;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      for (let k = i; k < stop; k++) mask[k] = 1;
      i = stop;
      continue;
    }
    if (c === "'" || c === '"') {
      const quote = c;
      let j = i + 1;
      let content = '';
      while (j < text.length) {
        const ch = text[j];
        if (ch === '\\') { content += text[j + 1] === undefined ? '' : text[j + 1]; j += 2; continue; }
        if (ch === quote) break;
        // ⚠️ 2026-11-29：`${…}` 里的**嵌套引号** —— Dart 的
        // `'…triples' '${suffix.isEmpty ? '' : '?$suffix'}'` 按「下一个引号」
        // 朴素切分 ⇒ ⇒ 一条字符串裂成四段 ⇒ ⇒ 拼接判据拼出垃圾，而 `}` 后面那
        // 个引号还会开一条**吞掉代码**的假「字符串」。遇到 `${` 就扫到配对的
        // `}`（跳过内部引号），把插值**逐字**放进 content（normalizeDartPath 会换成 {param}）。
        if (ch === '$' && text[j + 1] === '{') {
          let depth = 1;
          let k = j + 2;
          while (k < text.length && depth > 0) {
            const c2 = text[k];
            if (c2 === '{') depth++;
            else if (c2 === '}') depth--;
            else if (c2 === "'" || c2 === '"') {
              const q = c2;
              k++;
              while (k < text.length && text[k] !== q) {
                if (text[k] === '\\') k++;
                k++;
              }
            }
            k++;
          }
          content += text.slice(j, k);
          j = k;
          continue;
        }
        content += ch;
        j++;
      }
      for (let k = i; k <= j && k < mask.length; k++) mask[k] = 1;
      literals.push({ start: i, end: j, quote: quote, content: content });
      i = j + 1;
      continue;
    }
    if (c === BT) {
      const tpl = scanTemplate(text, i);
      for (let k = i; k <= tpl.end && k < mask.length; k++) mask[k] = 1;
      literals.push({ start: i, end: tpl.end, quote: BT, content: tpl.content });
      i = tpl.end + 1;
      continue;
    }
    i++;
  }
  return { literals: literals, mask: mask };
}

function lexStrings(text) {
  return scanSource(text).literals;
}

/** 字面量内容 ⇒ 路径候选（去掉 ${base} 前缀；不是路径就 null）。 */
function pathOf(content) {
  let s = content.trim();
  s = s.replace(/^\$\{[^}]*\}/, '');
  // ⚠️ 2026-11-29：裸整 URL 字面量（`fetch('http://host/api/x')`）——
  // 剥掉 scheme+host 后那一格才是路径 ⇒ ⇒ 不剥 ⇒ ⇒ 这一形状**永远失明**。
  s = s.replace(/^https?:\/\/[^/]+(?=\/)/, '');
  if (!s.startsWith('/')) return null;
  return s;
}

/** 路由路径归一化：路径参数一律 ⇒ {}（用来比路由，两边同形）。 */
function normalizeRoutePath(p) {
  return normalizeClientPath(p).replace(/\{[^}]*\}/g, '{}');
}

/** 找与 open 括号配对的右括号（跳过字符串字面量）。 */
function matchParen(text, open, mask) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (mask[i]) continue;
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return i; }
  }
  return text.length - 1;
}

/** 往前找 const <name> = <字面量>（fetch(url) 这种变量形态）。 */
function findAssign(text, name, before, literals) {
  const re = new RegExp('(?:const|let|var)\\s+' + name + '\\s*=\\s*', 'g');
  let m;
  let last = null;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= before) break;
    last = m;
  }
  if (!last) return null;
  const after = last.index + last[0].length;
  for (const l of literals) {
    if (l.start >= after && l.start < before) return l;
  }
  return null;
}

/** 一个客户端文件里**真的在发**的请求（路径 + 方法）。 */
/** Dart 客户端的调用名 ⇒ 方法（`_request` 的方法是第一个参数，单独处理）。 */
const DART_CALLS = [
  { name: '_request', method: null },
  { name: '_get', method: 'GET' },
  { name: '_post', method: 'POST' },
  { name: '_put', method: 'PUT' },
  { name: '_delete', method: 'DELETE' },
  { name: '_patch', method: 'PATCH' },
  { name: '_adminGet', method: 'GET' },
  { name: '_adminPost', method: 'POST' },
  { name: '_adminDelete', method: 'DELETE' },
  // ⚠️ 2026-11-02：公共 `request` / `requestList` 也是**真的在发**的形态
  // （移动端 `group_service.dart` 直接调 `client.request('POST', '/api/group/join')`）
  // ⇒ ⇒ 不认它们 ⇒ ⇒ 那批调用点**永远漏报**（闸说「客户端的每个调用点都在表里」，
  // 而它压根没看见过它们）。
  { name: 'request', method: null },
  { name: 'requestList', method: null },
  // ⚠️ 2026-11-15：**回二进制**的那一族（`_postBytes`）—— 端脑的
  // `voice/synthesize` 回的是 `audio/mpeg` 字节（不能走会 jsonDecode 的
  // 那条）⇒ ⇒ 它是**真的在发**的形态 ⇒ ⇒ 不认它 ⇒ ⇒ 那条调用点**永远
  // 漏报**（闸说「客户端的每个调用点都在表里」，而它压根没看见过它）。
  { name: '_postBytes', method: 'POST' },
  // ⚠️ 2026-11-20：资料库那一刀 —— 文档面的**取回**也是**回二进制**
  // （`GET /api/documents/{tenant}/{id}/content` 回的是文件内容本身，
  // 带 Content-Type，不是 JSON ⇒ 不能走会 jsonDecode 的那条）
  // ⇒ ⇒ 同族：`{ name: '_getBytes', method: 'GET' }`。
  // ⇒ ⇒ 不认它 ⇒ ⇒ 那条调用点**永远漏报**（与 `_postBytes` 同一条教训）。
  { name: '_getBytes', method: 'GET' },
  // ⚠️ 2026-11-29：裸 `_http.*` 那一族 —— 移动端端脑客户端有一串
  // `_http.get(url, headers: _headers())` 直接发（不走 json 包装）
  // ⇒ ⇒ 不认它们 ⇒ ⇒ 那 7 条调用点**永远漏报**。
  // ⚠️ 2026-11-29（另刀）：`_http.send(req)` 的盲点收在**构造那一格** ——
  // `http.Request('POST', uri)` 正是 URL 逐字写出来的那一行 ⇒ ⇒ 认构造词元，
  // 「先组装 Request 再 send」这一族全部恢复（移动端 4 处真构造点）。
  // `send(req)` 本身仍不带 URL（它不是调用点的那一格）——不重复量。
  // 仍然盲、如实记：URL 是**构造字段**（shadow_key_sse_transport.dart）或
  // 住在另一文件的 provider ⇒ ⇒ 跨文件静态追踪够不着，不装作抽得出。
  { name: 'http.Request', method: null },
  { name: '_http.get', method: 'GET' },
  { name: '_http.post', method: 'POST' },
  { name: '_http.put', method: 'PUT' },
  { name: '_http.delete', method: 'DELETE' },
  { name: '_http.patch', method: 'PATCH' },
];

/** 取一段文本里的第一个标识符（跳过空白）。 */
function firstIdent(s) {
  let i = 0;
  while (i < s.length && isSpaceChar(s[i])) i++;
  if (i >= s.length || !isIdentChar(s[i])) return null;
  const start = i;
  while (i < s.length && isIdentChar(s[i])) i++;
  return s.slice(start, i);
}

/** Dart 的赋值形态：`final path = …` / `var path = …` / `String path = …`。 */
function findDartAssign(text, name, before, literals) {
  const kws = ['final', 'var', 'const', 'late', 'String'];
  let found = -1;
  let from = 0;
  for (;;) {
    const at = text.indexOf(name, from);
    if (at < 0 || at >= before) break;
    from = at + name.length;
    let k = at + name.length;
    while (k < text.length && isSpaceChar(text[k])) k++;
    if (text[k] !== '=' || text[k + 1] === '=') continue;
    // 往前读一个词：只有关键字 / 类型名才算「声明」
    let j = at - 1;
    while (j >= 0 && isSpaceChar(text[j])) j--;
    const wordEnd = j + 1;
    while (j >= 0 && isIdentChar(text[j])) j--;
    const word = text.slice(j + 1, wordEnd);
    if (kws.indexOf(word) < 0) continue;
    found = k + 1;
  }
  if (found < 0) return null;
  for (const l of literals) {
    if (l.start > found && l.start < before) return l;
  }
  return null;
}

/** 参数区里**第一个深度 1 的逗号**（字面量内部由 mask 屏蔽）——切「第一个参数」的边界。 */
function firstTopLevelComma(text, from, close, mask) {
  let depth = 0;
  for (let i = from; i < close; i++) {
    if (mask[i]) continue;
    const c = text[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) return i;
  }
  return close;
}

/** 把**路径参数段**里的字面量拼成整条路径 —— Dart 相邻字面量 `'a' 'b'` 是隐式拼接。
 *  两段字面量之间**只有空白** ⇒ ⇒ 逐字相连；中间有**表达式**（`'a' + x`）⇒ ⇒ 用 {param} 占位。
 *  ⚠️ 2026-11-29：抽取器只取**第一段** ⇒ ⇒ 真调用点被截断成 `/admin/visual-tasks/`
 *  （尾巴 `${taskId}/frames` 蒸发）⇒ ⇒ 表里那条「登记」与真发出去的路径对不上。 */
function joinPathLiterals(text, lits) {
  let joined = lits[0].content;
  for (let k = 1; k < lits.length; k++) {
    // 隔开的「空白」要看**引号之间**那段 —— end 指向收尾引号本身，
    // slice(end, start) 会把引号喂进 trim ⇒ ⇒ 真拼接被误判成「中间有表达式」。
    if (text.slice(lits[k - 1].end + 1, lits[k].start).trim()) joined += '{param}';
    joined += lits[k].content;
  }
  return joined;
}

/** `${helperName(...)}` —— 路径住在 helper 的 return 里（真形状：
 *  agui_client.dart `Uri.parse('$baseUrl${aguiStreamPath(id)}')`，
 *  helper 在**同一文件**：`String aguiStreamPath(String id) { return '/shadow/…'; }`）。
 *  ⚠️ 启发式：取定义之后 400 字符内第一个以 `/` 开头的字面量；
 *  找不到 ⇒ ⇒ 盲（不凭空造调用点）。 */
function resolveDartHelperPath(text, literals, name) {
  const at = text.indexOf('String ' + name + '(');
  if (at < 0) return null;
  for (const l of literals) {
    if (l.start <= at) continue;
    if (l.start - at > 400) break;
    if (l.content.trim().charAt(0) === '/') return l.content;
  }
  return null;
}

/** 一个 Dart 客户端文件里**真的在发**的请求。 */
function extractDartCallSites(text) {
  const scanned = scanSource(text);
  const literals = scanned.literals;
  const mask = scanned.mask;
  const sites = [];
  for (const call of DART_CALLS) {
    let from = 0;
    for (;;) {
      const at = text.indexOf(call.name, from);
      if (at < 0) break;
      from = at + call.name.length;
      if (mask[at]) continue;
      const prev = at > 0 ? text[at - 1] : ' ';
      if (isIdentChar(prev)) continue;
      let i = from;
      while (i < text.length && isSpaceChar(text[i])) i++;
      if (text[i] === '<') {
        let depth = 0;
        while (i < text.length) {
          if (text[i] === '<') depth++;
          else if (text[i] === '>') { depth--; if (depth === 0) { i++; break; } }
          i++;
        }
        while (i < text.length && isSpaceChar(text[i])) i++;
      }
      if (text[i] !== '(') continue;
      const open = i;
      const close = matchParen(text, open, mask);
      // ⚠️ 2026-11-29：路径参数是**一段**，不是「第一个字面量」 ——
      // `'…/visual-tasks/' '${Uri.encodeComponent(id)}/frames'` 只取第一段
      // ⇒ ⇒ 截断的路径进表 ⇒ ⇒ 表与真调用点对不上（真发出去的尾巴蒸发）。
      const arg1End = firstTopLevelComma(text, open + 1, close, mask);
      let method = call.method;
      let pathStart = open;
      let pathEnd = arg1End;
      if (call.method === null) {
        // `_request('GET', 'path')` ⇒ 第一个参数是方法，第二个参数是路径
        const methodLits = literals.filter((l) => l.start > open && l.start < arg1End);
        if (methodLits.length === 0) continue;
        method = methodLits[0].content.trim().toUpperCase();
        if (!/^[A-Z]+$/.test(method)) continue;
        pathStart = arg1End;
        pathEnd = firstTopLevelComma(text, arg1End + 1, close, mask);
      }
      // ⚠️ 2026-11-29（另刀）：Dart 的宿主前缀是裸 `$baseUrl`（TS 模板 `${...}`
      // 已被 pathOf 剥）⇒ ⇒ `$baseUrl/api/x` 归一化成 `{param}/api/x` ⇒ 开头不是
      // `/` ⇒ 被拒 ⇒ ⇒ 「宿主变量拼 URL」的调用点**永远盲**（prefrontal_client
      // 的构造点此前看不见正是这一格）。剥掉开头的 `$ident/`，剩下就是路径。
      const stripBase = (x) => x.replace(/^\$[A-Za-z_][\w$]*(?=\/)/, '');
      const pathLits = literals.filter((l) => l.start > pathStart && l.start < pathEnd);
      let joined = null;
      if (pathLits.length > 0) {
        joined = stripBase(joinPathLiterals(text, pathLits));
        // ⚠️ 2026-11-29：`${helper(...)}` —— 路径住在 helper 的 return 里
        //（agui_client.dart `Uri.parse('$baseUrl${aguiStreamPath(id)}')`）⇒ ⇒ 追同文件定义
        if (joined.trim().charAt(0) !== '/') {
          const hm = /\$\{([A-Za-z_][\w$]*)\(/.exec(joined);
          const viaHelper = hm ? resolveDartHelperPath(text, literals, hm[1]) : null;
          if (viaHelper) joined = viaHelper;
        }
      }
      if (!joined || joined.trim().charAt(0) !== '/') {
        // 变量形态：`_get(path)` / `http.Request('POST', uri)` ⇒ 找声明
        const seg = text.slice(pathStart + 1, pathEnd);
        let s = 0;
        while (s < seg.length && isSpaceChar(seg[s])) s++;
        const ident = firstIdent(seg.slice(s));
        if (!ident) continue;
        const found = findDartAssign(text, ident, at, literals);
        if (!found) continue;
        // 声明本身也可能是拼接：从找到的字面量往后，**只被空白隔开**的都连上
        joined = found.content;
        let runEnd = found.end;
        for (const l of literals) {
          if (l.start <= runEnd) continue;
          if (text.slice(runEnd + 1, l.start).trim()) break;
          joined += l.content;
          runEnd = l.end;
        }
        joined = stripBase(joined);
      }
      const p = normalizeDartPath(joined);
      if (p.indexOf('/') !== 0) continue;
      sites.push({ method: method, path: p });
    }
  }
  const seen = new Set();
  return sites.filter((s) => {
    const k = s.method + ' ' + s.path;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** 客户端文件（TS / Dart）里**真的在发**的请求。 */
function extractCallSites(file) {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.dart')) return extractDartCallSites(text);
  return extractTsCallSites(text);
}
/**
 * ⚠️ 2026-11-29：「一张面一个 base」的包裹方法把**面前缀**写在 url 模板里
 * （`const url = `${base}/hippocampus${endpoint}``）⇒ ⇒ 抽取器只看**参数字面量**
 * ⇒ ⇒ 记录成 `/api/memory`（前缀蒸发）⇒ ⇒ 真发出去的是 `/hippocampus/api/memory`
 * ⇒ ⇒ 表里的登记与真请求**对不上**，而闸看不见（与「送到≠生效」同族）。
 * ⇒ ⇒ 找到包裹体的前缀，把 `this.request(...)` 的登记路径补回；包裹体里的
 * `fetch` 本身不是独立调用点（它是 `this.request` 的实现）⇒ ⇒ 跳过，不造伪调用点。
 * 已知盲点（如实记）：一文件里多个不同前缀的包裹，只认**第一个**匹配。
 */
function findRequestWrapper(text) {
  const mask = scanSource(text).mask;
  const defRe = /(?:private\s+)?async\s+request\w*\s*<[^>]*>\([^)]*\)[^{]*\{/g;
  let m2;
  while ((m2 = defRe.exec(text)) !== null) {
    const open = m2.index + m2[0].length - 1;
    // 包裹体按**花括号深度**切（matchParen 只配圆括号，不能借用它找函数体）
    let depth = 0, close = -1;
    for (let i = open; i < text.length; i++) {
      if (mask[i]) continue;
      if (text[i] === '{') depth++;
      else if (text[i] === '}') { depth--; if (depth === 0) { close = i; break; } }
    }
    if (close < 0) continue;
    const body = text.slice(open, close);
    const pre = /`\$\{[^{}]*\}(\/[A-Za-z0-9_\/-]+)\$\{[A-Za-z_$][\w$]*\}`/.exec(body);
    if (pre) return { start: m2.index, end: close, prefix: pre[1] };
  }
  return null;
}

function extractTsCallSites(text) {
  const scanned = scanSource(text);
  const literals = scanned.literals;
  const mask = scanned.mask;
  const sites = [];
  const wrapper = findRequestWrapper(text);
  const callRe = /(this\.request|fetch)/g;
  let m;
  while ((m = callRe.exec(text)) !== null) {
    if (mask[m.index]) continue;
    // 包裹体内的 fetch 是 `this.request` 的**实现**，不是独立调用点
    if (wrapper && m.index > wrapper.start && m.index < wrapper.end) continue;
    let i = m.index + m[0].length;
    while (i < text.length && /\s/.test(text[i])) i++;
    // ⚠️ 泛型参数可能**嵌套**（this.request<ApiEnvelope<SessionResponse[]>>(…)）
    // ⇒ ⇒ 必须按深度跳 —— <[^>]*> 会停在第一个 > 上 ⇒ 整条调用点漏掉。
    if (text[i] === '<') {
      let depth = 0;
      while (i < text.length) {
        if (text[i] === '<') depth++;
        else if (text[i] === '>') { depth--; if (depth === 0) { i++; break; } }
        i++;
      }
      while (i < text.length && /\s/.test(text[i])) i++;
    }
    if (text[i] !== '(') continue;
    const open = i;
    const close = matchParen(text, open, mask);
    const span = text.slice(open, close + 1);
    let lit = null;
    for (const l of literals) {
      if (l.start > open && l.start < close && pathOf(l.content) !== null) { lit = l; break; }
    }
    if (!lit) {
      const ident = /^\s*([A-Za-z_$][\w$]*)/.exec(span.slice(1));
      if (ident) lit = findAssign(text, ident[1], m.index, literals);
    }
    if (!lit) continue;
    let p = pathOf(lit.content);
    if (!p) continue;
    // 包裹方法把面前缀写在 url 模板里 ⇒ ⇒ 登记路径必须补回前缀，
    // 否则表里的 `/api/memory` 与真发出去的 `/hippocampus/api/memory` 对不上。
    if (wrapper && m[0] === 'this.request' && !p.startsWith(wrapper.prefix)) p = wrapper.prefix + p;
    const method = (/method:\s*'([A-Za-z]+)'/.exec(span) || [])[1] || 'GET';
    sites.push({ method: method.toUpperCase(), path: normalizeClientPath(p) });
  }
  const seen = new Set();
  return sites.filter((s) => {
    const k = s.method + ' ' + s.path;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------------------------------------------------------------------------
// 表侧
// ---------------------------------------------------------------------------

const FACES = new Set(['telencephalon', 'hippocampus', 'neuron', 'none']);
const STATUS = new Set(['aligned', 'outer', 'differs', 'missing']);

function parseMap(text) {
  const rows = [];
  const errors = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const parts = t.split(/\s+/);
    if (parts.length !== 7) {
      errors.push('line ' + (i + 1) + ': expected 7 fields, got ' + parts.length + ' :: ' + t);
      return;
    }
    if (!STATUS.has(parts[3])) { errors.push('line ' + (i + 1) + ': unknown status ' + parts[3]); return; }
    if (!FACES.has(parts[4])) { errors.push('line ' + (i + 1) + ': unknown face ' + parts[4]); return; }
    rows.push({
      file: parts[0],
      method: parts[1],
      path: parts[2],
      status: parts[3],
      face: parts[4],
      serverMethod: parts[5],
      serverPath: parts[6],
      line: i + 1,
    });
  });
  return { rows, errors };
}

// ---------------------------------------------------------------------------
// 客户端侧：**自己发现**，不靠表里的登记
// ---------------------------------------------------------------------------

/**
 * 客户端源码树 —— 表里的文件只是「已登记的」，**不是全部**。
 *
 * ⚠️ 2026-11-02 实测：闸原来用 `rows.map(r => r.file)` 决定扫哪些文件
 * ⇒ ⇒ **只扫表里登记过的** ⇒ ⇒ 一个**新写的**客户端文件（移动端
 * `services/group_service.dart`）**永远看不见** ⇒ ⇒ 「客户端的每个调用点
 * 都在表里」这句话**只在已登记的文件内成立** ⇒ ⇒ **漏报**。
 */
// ⚠️ 2026-11-02：**发现范围目前只覆盖移动端**（shadow-mobile/lib 全树）⇒ ⇒
// 桌面端仍只扫「表里登记过的文件」⇒ ⇒ 桌面端**还有漏报**（实测 ≈35 条：
// discoveryClient / hippocampusClient / openaiClient / ModelsPage /
// certificateStore / resonanceStore 等）⇒ ⇒ 桌面端此刻有 200+ 文件在飞
// ⇒ ⇒ 现在给它们登记 = **给在飞改动埋雷**（对方一改 ⇒ 表立刻过期 ⇒ 闸红）
// ⇒ ⇒ 2026-11-29：这一格**收账** —— 桌面端发现范围扩到 `shadow-desktop/src`
// （测试文件仍由 isTestClientFile 排除），新看见的 46 条调用点**逐条登记**
// ⇒ ⇒ 实测 53 条新调用点（桌面 46 ＋ 移动端裸 `_http.*` 7）⇒ 闸真跑 EXIT=0。
//
// ⚠️ 另：抽取器只认**字面量路径出现在参数或 url 赋值里**的形态
// （Dart：_request 家族 + request/requestList + 裸 `_http.*`；TS：`this.request` / `fetch`）
// ⇒ ⇒ ⚠️ 2026-11-29（另刀）：`http.Request('POST', uri)` **构造那一格已认** ——
// 「先组装 Request 再 `_http.send(req)`」这一族从构造点恢复；`send(req)` 本身
// 不带 URL，不重复量。仍**看不见**的：URL 是**构造字段**或住在另一文件
//（shadow_key_sse_transport.dart 的 `url` 由 provider 传入）；TS 的
// `this.requestJson(...)`（callRe 只认 `this.request` 后紧跟 `(`）
// ⇒ ⇒ 如实记为已知盲点，不装绿。
const CLIENT_ROOTS = ['shadow-mobile/lib', 'shadow-desktop/src'];

/** 测试文件不算客户端（它们的 fetch 是断言，不是产品发出去的请求）。 */
function isTestClientFile(rel) {
  return (
    rel.includes('/__tests__/') ||
    rel.includes('/test/') ||
    rel.includes('/tests/') ||
    rel.includes('.test.') ||
    rel.includes('.spec.') ||
    rel.endsWith('_test.dart')
  );
}

function walkClientFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkClientFiles(full, out);
    else if (/\.(dart|ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

/**
 * 发现**所有**真的在发请求的客户端文件（相对仓根）。
 *
 * ⚠️ 判据 = 「这个文件里抽得出调用点」⇒ ⇒ 本地 SQLite / 纯 UI 文件不算。
 */
function discoverClientFiles() {
  const found = new Set();
  for (const root of CLIENT_ROOTS) {
    for (const full of walkClientFiles(join(REPO, root))) {
      const rel = full.slice(REPO.length + 1).replace(/\\/g, '/');
      if (isTestClientFile(rel)) continue;
      let sites;
      try {
        sites = extractCallSites(full);
      } catch (e) {
        continue;
      }
      if (sites.length > 0) found.add(rel);
    }
  }
  return [...found].sort();
}

// ---------------------------------------------------------------------------
// 服务端侧：三张面
// ---------------------------------------------------------------------------

function walkRs(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkRs(full, out);
    else if (entry.endsWith('.rs')) out.push(full);
  }
  return out;
}

function setOf(routes) {
  const s = new Set();
  for (const r of routes) s.add(r.method + ' ' + normalizeRoutePath(r.path));
  return s;
}

function buildUniverses(opts) {
  // ⚠️ **端脑源码不在位 ⇒ ⇒ 判不了（退出码 2），不是「没有问题」**
  //    （2026-11-11 真 CI 实测：兄弟仓没检出时，下面那行**抛 ENOENT 崩掉**
  //    ⇒ ⇒ 崩溃的退出码是 1 ⇒ ⇒ CI 当成「有问题」⇒ ⇒ **「读不到」被写成了「有问题」**。
  //    ⇒ ⇒ 这一格该说的是「我没验成」，不是「我验过了，没问题」。）
  if (!existsSync(join(opts.source, 'src', 'api', 'mod.rs'))) {
    console.error('判不了：端脑源码不在位（' + opts.source + '）⇒ ⇒ 这一格**没验成**，不是「没问题」。');
    console.error('   ⇒ ⇒ CI 上需要检出兄弟仓（iBLOC/telencephalon）—— 见 .github/workflows/unwired-gates.yml');
    process.exit(2);
  }
  const telencephalon = setOf(surfaceRoutes(opts.source));
  const hippoRoutes = [];
  for (const f of walkRs(join(opts.hippocampus, 'hippocampus-server', 'src'))) {
    for (const r of routesIn(f)) hippoRoutes.push({ method: r.method, path: '/hippocampus' + r.path });
  }
  const neuronRoutes = [];
  for (const f of walkRs(join(opts.neuron, 'src', 'server'))) {
    for (const r of routesIn(f)) neuronRoutes.push({ method: r.method, path: r.path });
  }
  return {
    telencephalon: telencephalon,
    hippocampus: setOf(hippoRoutes),
    neuron: setOf(neuronRoutes),
  };
}

// ---------------------------------------------------------------------------
// 判据自检
// ---------------------------------------------------------------------------

function selfTest() {
  let failed = 0;
  let total = 0;
  const check = (name, ok) => {
    total++;
    if (!ok) failed++;
    console.log('  ' + (ok ? '✅' : '❌') + ' ' + name);
  };
  console.log('判据自检：');

  const SID = D + '{sessionId}';
  check('模板插值归一化成 {param}', normalizeClientPath('/api/sessions/' + SID) === '/api/sessions/{param}');
  check('路由路径参数归一化成 {}', normalizeRoutePath('/api/sessions/{session_id}') === '/api/sessions/{}');
  check('查询串去掉', normalizeClientPath('/hippocampus/api/tasks?tenantId=x') === '/hippocampus/api/tasks');

  const snippet = [
    'class C {',
    '  async a() { return this.request' + BT + '/api/sessions/' + D + '{id}' + BT + ', { method: ' + "'POST'" + ' }); }',
    '  async b() { const url = ' + BT + D + '{this.getBaseUrl()}/hippocampus/api/tasks' + BT + '; return fetch(url, { method: ' + "'DELETE'" + ' }); }',
    '  async c() { return this.request' + BT + D + '{this.getBaseUrl()}' + D + '{endpoint}' + BT + ', {}); }',
    '}',
  ].join('\n');
  const lit = lexStrings(snippet);
  check('字面量抽得出（含模板）', lit.length === 5);
  check('模板里的 base 前缀被剥掉', pathOf(D + '{this.getBaseUrl()}/hippocampus/api/tasks') === '/hippocampus/api/tasks');
  check('非路径字面量不误判', pathOf(D + '{this.getBaseUrl()}' + D + '{endpoint}') === null);

  // ⚠️⚠️ **Dart 侧**（移动端两个客户端）—— 夹具必须与真实输入**同形**：
  //   ① 直接字面量 ② $name 插值 ③ **变量形态**（先 final path = … 再 _request(… path)）
  // ⇒ ③ 这一支漏了 ⇒ ⇒ 那个调用点**凭空消失** ⇒ ⇒ 表看起来像「客户端改了」。
  const dartSnippet = [
    "class C {",
    "  Future<void> a() async {",
    "    await _request<List<dynamic>>('GET', '/api/providers');",
    "    await _request('DELETE', '/api/providers/$name');",
    "    final path =",
    "      '/hippocampus/api/memory?x=1';",
    "    await _request<List<dynamic>>('GET', path);",
    "  }",
    "}",
  ].join(String.fromCharCode(10));
  const dartSites = extractDartCallSites(dartSnippet);
  check('Dart：抽得出调用点', dartSites.length === 3);
  check('Dart：$name 插值 ⇒ {param}', dartSites.some((s) => s.method === 'DELETE' && s.path === '/api/providers/{param}'));
  check('Dart：变量形态的路径 ⇒ 查回声明', dartSites.some((s) => s.method === 'GET' && s.path === '/hippocampus/api/memory'));
  check('Dart：查询串去掉', dartSites.every((s) => s.path.indexOf('?') < 0));

  // ⚠️ 2026-11-03：钉住「**PATCH** 也抽得出」——
  // 端脑的「改单个叶区配置」走的是 PATCH
  // （`PATCH /api/telencephalon/agents/{name}/config`）
  // ⇒ ⇒ 抽取器不认 PATCH ⇒ ⇒ 那个调用点**凭空消失**
  // ⇒ ⇒ 表看起来像「客户端没改」⇒ ⇒ 闸说「全对」而其实**看不见它**。
  const patchSnippet = [
    'class C {',
    '  Future<void> a() async {',
    "    await _patch('/api/telencephalon/agents/$name/config', {'config': {}});",
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const patchSites = extractDartCallSites(patchSnippet);
  check('Dart：PATCH 调用点抽得出', patchSites.length === 1);
  check(
    'Dart：PATCH 路径 ⇒ {param}',
    patchSites.some(
      (s) => s.method === 'PATCH' && s.path === '/api/telencephalon/agents/{param}/config',
    ),
  );

  // ⚠️ 2026-11-29：钉住「**相邻字面量拼接**」——真调用点正是这个形状：
  //   `_post('/api/telencephalon/admin/visual-tasks/' '${Uri.encodeComponent(taskId)}/frames', body)`
  // 只取第一段 ⇒ ⇒ 路径截断成 `/admin/visual-tasks/` ⇒ ⇒ 表里那条「登记」与真发
  // 的路径对不上，而闸看不出来（尺子量的是自己见过的形状，不是真发出去的形状）。
  // 同时钉住 `${…}` **嵌套引号**：`'…triples' '${suffix.isEmpty ? '' : '?$suffix'}'` ——
  // 朴素引号扫描把这条裂成四段，`}` 后那个引号开一条吞代码的假「字符串」。
  const joinSnippet = [
    'class C {',
    '  Future<void> a() async {',
    "    await _post('/api/telencephalon/admin/visual-tasks/' '${Uri.encodeComponent(taskId)}/frames', {});",
    "    await _get('/hippocampus/api/ontology/${Uri.encodeComponent(tenant)}/triples'",
    "      '${suffix.isEmpty ? '' : '?$suffix'}',",
    "    await _delete('/hippocampus/api/memory/$id');",
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const joinSites = extractDartCallSites(joinSnippet);
  check('Dart：相邻字面量拼接（路径不截断）', joinSites.some((s) => s.method === 'POST' && s.path === '/api/telencephalon/admin/visual-tasks/{param}/frames'));
  check('Dart：${…} 里的引号不吞尾巴', joinSites.some((s) => s.method === 'GET' && s.path === '/hippocampus/api/ontology/{param}/triples{param}'));
  check('Dart：拼接不凭空造出第三个调用点', joinSites.length === 3);

  // ⚠️ 2026-11-29：钉住「包裹方法把**面前缀**写在 url 模板里」——
  // 桌面端 hippocampusClient / documentsClient / ontologyClient 的调用点只递
  // `/api/memory`，前缀住在包裹体的 `${base}/hippocampus${endpoint}` ⇒ ⇒
  // 抽取器不补前缀 ⇒ ⇒ 登记路径**前缀蒸发**，真发出去的路径与表对不上，
  // 而闸「全绿」（尺子量的是它见过的形状，不是真发出去的形状 —— 与「送到≠生效」同族）。
  const wrapSnippet = [
    'class C {',
    '  private async request<T>(',
    '    endpoint: string,',
    '    init: { method?: string } = {},',
    '  ): Promise<T> {',
    '    const url = ' + BT + D + '{this.getBaseUrl()}/hippocampus' + D + '{endpoint}' + BT + ';',
    '    return fetch(url, { method: init.method ?? ' + "'GET'" + ' });',
    '  }',
    '  async a() { return this.request(' + BT + D + '{tenant}/api/memory' + BT + ', { method: ' + "'POST'" + ' }); }',
    "  async b() { return this.request('/api/memory/" + D + '{id}' + "', {}); }",
    "  async c() { return this.request('/hippocampus/api/documents', {}); }",
    '}',
  ].join(String.fromCharCode(10));
  const wrapSites = extractTsCallSites(wrapSnippet);
  check('TS 包裹：调用点路径补回前缀', wrapSites.some((s) => s.method === 'POST' && s.path === '/hippocampus/api/memory'));
  check('TS 包裹：带插值的调用点也补前缀', wrapSites.some((s) => s.method === 'GET' && s.path === '/hippocampus/api/memory/{param}'));
  check('TS 包裹：已带前缀的调用点不重复加前缀', wrapSites.some((s) => s.method === 'GET' && s.path === '/hippocampus/api/documents'));
  check('TS 包裹：包裹体里的 fetch 不造伪调用点', !wrapSites.some((s) => s.path === '/hippocampus/{param}'));
  check('TS 包裹：不凭空造调用点（恰好三条）', wrapSites.length === 3);

  // ⚠️ 2026-11-29：钉住「裸 `_http.*` 也抽得出」——移动端端脑客户端直接
  // `_http.get(url, headers: …)` 发（不走 json 包装）；`_http.send(req)`
  // （整 Request 先组装好）认不了 ⇒ ⇒ 钉住「不凭空造」。
  const rawDartSnippet = [
    'class C {',
    '  Future<void> a() async {',
    "    final r = await _http.get('/api/flows', headers: _headers());",
    "    await _http.post('/v1/models/pull', body: {});",
    "    await _http.delete('/models/providers/$id', headers: _headers());",
    "    await _http.send(Request(url: 'http://x/whatever'));",
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const rawSites = extractDartCallSites(rawDartSnippet);
  check('Dart：裸 _http.get/_http.post/_http.delete 抽得出', rawSites.length === 3);
  check('Dart：裸 _http 的方法认得', rawSites.some((s) => s.method === 'GET' && s.path === '/api/flows') && rawSites.some((s) => s.method === 'POST' && s.path === '/v1/models/pull'));
  check('Dart：裸 _http 的 $id 插值归一化', rawSites.some((s) => s.method === 'DELETE' && s.path === '/models/providers/{param}'));
  check('Dart：_http.send 认不了 ⇒ 不凭空造调用点', !rawSites.some((s) => s.path === '/whatever' || s.path.indexOf('whatever') >= 0));

  // ⚠️ 2026-11-29（另刀）：钉住 `http.Request('POST', uri)` 构造族 ——
  // 宿主变量 / helper 插值 / 多行嵌套三种真形状必须抽得出；
  // 「URL 是字段」与「只在注释里」两格必须**不**凭空造调用点。
  const reqSnippet = [
    'class C {',
    "  String streamPath(String id) { return '/shadow/v1/conversations/${Uri.encodeComponent(id)}/ag-ui:stream'; }",
    '  Future<void> go(String baseUrl) async {',
    "    final uri = Uri.parse('$baseUrl/api/chat/completions');",
    "    final req = http.Request('POST', uri);",
    "    await client.send(req);",
    "    http.Request('POST', Uri.parse('$baseUrl${streamPath(id)}')).send();",
    '    final request = http.Request(',
    "      'POST',",
    "      await _u('/shadow/v1/conversations/${Uri.encodeComponent(cid)}/messages:stream'),",
    '    );',
    "    await _http.send(request);",
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const reqSites = extractDartCallSites(reqSnippet);
  check('http.Request：宿主变量 + 路径 ⇒ 抽得出', reqSites.some((s) => s.method === 'POST' && s.path === '/api/chat/completions'));
  check('http.Request：`${helper(...)}` 插值 ⇒ 追同文件定义', reqSites.some((s) => s.method === 'POST' && s.path === '/shadow/v1/conversations/{param}/ag-ui:stream'));
  check('http.Request：多行构造 + 嵌套 _u ⇒ 抽得出', reqSites.some((s) => s.method === 'POST' && s.path === '/shadow/v1/conversations/{param}/messages:stream'));
  const reqBlind = [
    'class C {',
    '  final String url;',
    '  C(this.url);',
    "  Future<void> go() async { http.Request('POST', Uri.parse(url)).send(); }",
    "  /// 另一刀：http.Request('POST', '/api/incomment') 只是注释",
    '}',
  ].join(String.fromCharCode(10));
  const reqBlindSites = extractDartCallSites(reqBlind);
  check('http.Request：URL 是字段 / 只在注释里 ⇒ 不凭空造调用点', reqBlindSites.length === 0);

  // ⚠️ 2026-11-29：钉住「裸整 URL 字面量」那一格 —— pathOf 曾只认
  // `${...}` 开头或 `/` 开头 ⇒ ⇒ `fetch('http://host/api/x')` 这种**整 URL**
  // 字面量失明 ⇒ ⇒ 剥 scheme+host 的那一格要有牙（反向验证探针逮到的形状）。
  const bareUrlSnippet = [
    'class C {',
    "  async a() { return (await fetch('http://127.0.0.1:60080/api/xyz', { method: 'PUT' })).json(); }",
    "  async b() { return fetch('http://127.0.0.1:60080'); }",
    '}',
  ].join(String.fromCharCode(10));
  const bareSites = extractTsCallSites(bareUrlSnippet);
  check('TS 裸整 URL：路径抽得出（不失明）', bareSites.some((s) => s.method === 'PUT' && s.path === '/api/xyz'));
  check('TS 裸整 URL：没有路径 ⇒ 不凭空造调用点', !bareSites.some((s) => s.path === '/' || s.path === ''));

  // ⚠️ 2026-11-02：钉住「客户端文件是**自己发现**的」——
  // 原来闸只扫表里登记过的文件 ⇒ ⇒ 新写的客户端文件**永远漏报**。
  const discovered = discoverClientFiles();
  const groupService = 'shadow-mobile/lib/services/group_service.dart';
  check('客户端文件能被自己发现（不止表里登记的那些）', discovered.length > 2);
  check('移动端 group_service 也在被发现的范围里', discovered.indexOf(groupService) >= 0);
  // ⚠️ 2026-11-29：发现范围扩到桌面端 ⇒ ⇒ 钉住「桌面端客户端真在范围内」
  // （2026-11-02 记的 ≈35 条桌面漏报正是这一格欠账）。
  check('桌面端客户端也在被发现的范围里', discovered.indexOf('shadow-desktop/src/lib/hippocampusClient.ts') >= 0);
  check('桌面端测试文件不算客户端', !discovered.some((f) => f.startsWith('shadow-desktop/src/') && (f.includes('/__tests__/') || f.includes('.test.'))));
  const groupSites = extractCallSites(join(REPO, groupService));
  check('group_service 的调用点抽得出（否则闸看不见它们）', groupSites.length > 0);

  console.log('  自检：' + (total - failed) + '/' + total);
  console.log(failed ? '❌ 自检有 ' + failed + ' 条红' : '✅ 自检全过');
  process.exit(failed ? 1 : 0);
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

const opts = parseArgs(process.argv.slice(2));
if (opts.selfTest) {
  selfTest();
} else if (opts.discover) {
  // --discover：**自己发现**客户端文件 ⇒ 看看「表里没登记的」还有谁
  const files = discoverClientFiles();
  console.log('发现 ' + files.length + ' 个客户端文件：');
  for (const f of files) console.log('  ' + f);
} else if (opts.dump) {
  // --dump：让抽取器**自证**（2026-11-01 教训：数出来的条数必须能自己看）
  const full = resolve(REPO, opts.dump);
  if (!existsSync(full)) { console.error('文件不存在: ' + full); process.exit(2); }
  const sites = extractCallSites(full);
  if (sites.length === 0) { console.error('抽出 0 个调用点 —— 抽取器坏了，不是「没有」。'); process.exit(2); }
  console.log(opts.dump + ' ⇒ ' + sites.length + ' 个调用点');
  for (const s of sites) console.log('  ' + s.method + ' ' + s.path);
  process.exit(0);
} else {
  if (!existsSync(MAP_PATH)) {
    console.error('读不到对照表: ' + MAP_PATH);
    process.exit(2);
  }
  const { rows, errors } = parseMap(readFileSync(MAP_PATH, 'utf8'));
  if (errors.length > 0) {
    console.log('对照表本身有问题：');
    for (const e of errors) console.log('  ✘ ' + e);
    process.exit(1);
  }

  const universes = buildUniverses(opts);
  if (universes.telencephalon.size === 0) {
    console.error('在 ' + opts.source + ' 里解析出 0 条端脑路由 —— 解析器坏了，不是「全对」。');
    process.exit(2);
  }

  // ⚠️ 2026-11-02：**不只扫表里登记的文件** —— 表里没有的新客户端文件
  // （例如移动端 `services/group_service.dart`）必须自己被发现 ⇒ ⇒ 否则
  // 「客户端的每个调用点都在表里」是**假话**（漏报）。
  const files = [...new Set([...rows.map((r) => r.file), ...discoverClientFiles()])];
  const extracted = new Map();
  let totalSites = 0;
  for (const f of files) {
    const full = join(REPO, f);
    if (!existsSync(full)) {
      console.error('对照表指向的客户端文件不存在: ' + f);
      process.exit(1);
    }
    const sites = extractCallSites(full);
    extracted.set(f, sites);
    totalSites += sites.length;
  }
  if (totalSites === 0) {
    console.error('客户端解析出 0 个调用点 —— 这不是「全对」，是解析器坏了。');
    process.exit(2);
  }

  const unregistered = [];
  for (const [f, sites] of extracted) {
    for (const s of sites) {
      const hit = rows.find((r) => r.file === f && r.method === s.method && r.path === s.path);
      if (!hit) unregistered.push(f + '  ' + s.method + ' ' + s.path);
    }
  }

  const stale = [];
  for (const r of rows) {
    const sites = extracted.get(r.file) || [];
    if (!sites.some((s) => s.method === r.method && s.path === r.path)) {
      stale.push(r.file + '  ' + r.method + ' ' + r.path + '   (表第 ' + r.line + ' 行)');
    }
  }

  const wrongServer = [];
  for (const r of rows) {
    if (r.status === 'missing') continue;
    const u = universes[r.face];
    if (!u) { wrongServer.push('未知面 ' + r.face + '（表第 ' + r.line + ' 行）'); continue; }
    if (!u.has(r.serverMethod + ' ' + normalizeRoutePath(r.serverPath))) {
      wrongServer.push(r.file + '  ' + r.method + ' ' + r.path + '  ⇒ ' + r.face + ' 上没有 ' + r.serverMethod + ' ' + r.serverPath);
    }
  }

  const lying = [];
  const realGaps = [];
  for (const r of rows) {
    if (r.status !== 'missing') continue;
    const key = r.method + ' ' + normalizeRoutePath(r.path);
    let found = false;
    for (const face of ['telencephalon', 'hippocampus', 'neuron']) {
      if (universes[face].has(key)) {
        lying.push(r.file + '  ' + r.method + ' ' + r.path + '  ⇒ 表说「端脑没有」，但 ' + face + ' 上有同路径的路由');
        found = true;
        break;
      }
    }
    if (!found) realGaps.push(r.file + '  ' + r.method + ' ' + r.path);
  }

  const byStatus = {};
  for (const r of rows) byStatus[r.status] = (byStatus[r.status] || 0) + 1;

  console.log('对照表：' + MAP_PATH);
  console.log('  ' + rows.length + ' 条登记 · ' + byStatus.aligned + ' aligned / ' + byStatus.outer + ' outer / ' + byStatus.differs + ' differs / ' + byStatus.missing + ' missing');
  console.log('客户端侧：' + files.length + ' 个文件 · ' + totalSites + ' 个调用点');
  console.log('服务端侧：端脑 ' + universes.telencephalon.size + ' 条 · hippocampus ' + universes.hippocampus.size + ' 条 · neuron ' + universes.neuron.size + ' 条');

  const problems = [];
  if (unregistered.length) { console.log(''); console.log('❌ 客户端有调用点、但表里没登记：'); for (const p of unregistered) console.log('  ' + p); problems.push('unregistered'); }
  if (stale.length) { console.log(''); console.log('❌ 表里的行客户端已经不打它了（表不许过期）：'); for (const p of stale) console.log('  ' + p); problems.push('stale'); }
  if (wrongServer.length) { console.log(''); console.log('❌ 表里说服务端有、但服务端实际没有：'); for (const p of wrongServer) console.log('  ' + p); problems.push('wrong-server'); }
  if (lying.length) { console.log(''); console.log('❌ 表说「端脑没有」、但端脑其实有同路径的路由（表说谎了）：'); for (const p of lying) console.log('  ' + p); problems.push('lying'); }
  if (realGaps.length) {
    console.log('');
    console.log('⚠️ ' + realGaps.length + ' 条调用点在服务端**没有对应面** ⇒ 需要产品决定（不阻断）：');
    for (const p of realGaps) console.log('  ' + p);
  }
  console.log('');
  if (problems.length === 0) {
    console.log('✔ 客户端的每个调用点都在表里，表里的每条映射都对得上服务端 ⇒ 没有「静默打错服务」。');
    process.exit(0);
  }
  console.log('⇒ ⇒ 修 scripts/client-endpoint-map.txt（或改客户端），别让表过期。');
  process.exit(1);
}
