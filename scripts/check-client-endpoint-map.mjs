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
 * - **表里标 missing 且服务端确实没有** ⇒ 只报告，不失败。
 *   ⚠️ 2026-11-29（另刀）：这一格**分家** —— 「调用点存在」≠「调用点可达」：
 *   🔴 真缺口（宿主函数有生产调用方 ⇒ 用户真的打）／🧨 死链（宿主函数零生产
 *   调用方 ⇒ 用户打不到，登记它等于骗读者）／🧪 只在测试里活／❓ 判不了
 *   （宿主形状抽不出 ⇒ 自报盲区，不许把「没量到」写成「死链」）。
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
    encephalon: sibling(REPO, 'encephalon'),
    selfTest: false,
    dump: null,
    discover: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--source') opts.source = resolve(argv[++i]);
    else if (argv[i] === '--neuron') opts.neuron = resolve(argv[++i]);
    else if (argv[i] === '--hippocampus') opts.hippocampus = resolve(argv[++i]);
    else if (argv[i] === '--encephalon') opts.encephalon = resolve(argv[++i]);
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
  // ⚠️ 2026-11-29：开头那个 `${…}` 被**整段丢掉**（base 前缀，pathOf 也剥它）——
  // 丢掉之后字面量里再也看不见 base ⇒ ⇒ 「这一发打的是**外部域**」这一格
  // 判不出来 ⇒ ⇒ 会造出一条假登记（`GET /{param}/resolve/main/{param}`）。
  // 所以把开头插值**留一份**：`base`。
  let base = null;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') { content += text[i + 1] === undefined ? '' : text[i + 1]; i += 2; atStart = false; continue; }
    if (ch === BT) return { end: i, content: content, base: base };
    if (ch === '$' && text[i + 1] === '{') {
      const region = scanBalancedRegion(text, i + 1);
      const raw = text.slice(i, region.end + 1);
      const expr = raw.slice(2, raw.length - 1).trim();
      const isQuery = isBareIdent(expr) && isQueryStringIdent(text, expr, start);
      if (atStart && !base && isBareIdent(expr)) base = expr;
      if (!atStart && raw.indexOf('?') < 0 && !isQuery) content += '{param}';
      i = region.end + 1;
      atStart = false;
      continue;
    }
    content += ch;
    atStart = false;
    i++;
  }
  return { end: text.length - 1, content: content, base: base };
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
      literals.push({ start: i, end: tpl.end, quote: BT, content: tpl.content, base: tpl.base });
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

// ---------------------------------------------------------------------------
// Rust 侧（桌面端**宿主腿** shadow-desktop/src-tauri/src）—— 2026-11-29 另刀
// ---------------------------------------------------------------------------
// ⚠️ **不能复用 scanSource**：它把 `'` 当引号 —— TS/Dart 成立，Rust 不成立。
// 真现场 provider_manager.rs:476 `Arc<'_, AppState>`：那个撇号按「下一个撇号
// 收尾」切分 ⇒ ⇒ **10664 个字符**（整段生产代码）被 mask 成「字面量内部」
// ⇒ ⇒ 那以下每一个真调用点都被判「在字符串里」⇒ ⇒ 凭空消失，而表看起来像
// 「宿主没改」。（与 2026-11-01 那次 Dart 撇号吞 686 字符**同一课**：
// ⇒ 换语言不换坑 —— 字面量扫描器每加一种语言都要重新量一次撇号那一格。）
function rustScanSource(text) {
  const mask = new Uint8Array(text.length);
  const literals = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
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
    // 原始字符串 r"..." / r#"..."# —— 内容逐字，不处理转义
    if (c === 'r' && (text[i + 1] === '"' || text[i + 1] === '#')) {
      const hashes = text[i + 1] === '#' ? 1 : 0;
      const open = i + 1 + hashes;
      if (text[open] !== '"') { i++; continue; }
      const closer = '"' + '#'.repeat(hashes);
      const end = text.indexOf(closer, open + 1);
      if (end === -1) { i = open + 1; continue; }
      const content = text.slice(open + 1, end);
      for (let k = i; k <= end + hashes - 1 && k < mask.length; k++) mask[k] = 1;
      literals.push({ start: i, end: end + hashes - 1, quote: 'r', content: content });
      i = end + hashes;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let content = '';
      while (j < text.length) {
        if (text[j] === '\\') { content += text[j + 1] === undefined ? '' : text[j + 1]; j += 2; continue; }
        if (text[j] === '"') break;
        content += text[j];
        j++;
      }
      for (let k = i; k <= j && k < mask.length; k++) mask[k] = 1;
      literals.push({ start: i, end: j, quote: '"', content: content });
      i = j + 1;
      continue;
    }
    // Rust 的撇号只有两种正当形状：字符字面量 `'a'` / `'\n'`。
    // 其余（`Arc<'_, AppState>`、`&'a str`）是**生命周期** ⇒ 不是字面量。
    if (c === "'") {
      // ⚠️ 2026-11-29（本刀真撞）：字符字面量**闭合撇号的位置**取决于有没有转义 ——
      // `'a'` 跨 3 格（i..i+2），`'\n'` 跨 4 格（i..i+3）。一刀切 `stop = i + 3`
      // ⇒ 多遮一格：真现场 lib.rs 的 `trim_end_matches('/')` 被遮成 `'/')`，
      // 把**闭合括号**当作字面量内容 ⇒ matchParenBalanced 找不到闭合
      // ⇒ 一条能静态钉的 URL 被报成「运行时值」（尺子钝，不是代码钝）。
      const close = text[i + 1] === '\\' ? i + 3 : i + 2;
      const isCharLit = text[close] === "'";
      if (isCharLit) {
        const stop = close;
        for (let k = i; k <= stop && k < mask.length; k++) mask[k] = 1;
        // ⚠️ 字面量只遮罩，**不进 literals 表**：`'/'` 的内容是 `/`，
        // 若把它当作 URL 字面量，真现场 `format!("{}/v1/models", base.trim_end_matches('/'))`
        // 会被拼成 `{}/v1/models/` —— 一条路径被多出一个斜杠（形状对不上 ⇒ 假 stale）。
        i = stop + 1;
        continue;
      }
      i++;
      continue;
    }
    i++;
  }
  return { literals, mask };
}

/** Rust 的**生产与测试住在同一个文件**里（`#[cfg(test)] mod tests { … }`）
 *  ⇒ path-based 的 isTestClientFile 对 Rust 失效 ⇒ 测试区要按**区间**判。
 *  ⚠️ 不判这一格 ⇒ 测试区里打「假端脑」（裸 TcpListener）的调用点会被数成
 *  「生产调用方」⇒ 死链自称「有人在用」（与「名字出现 ≠ 有人调用」同族）。 */
function rustTestRanges(text, mask) {
  const ranges = [];
  for (let i = 0; i < text.length; i++) {
    if (mask[i]) continue;
    if (!text.startsWith('#[cfg(test)]', i)) continue;
    let j = i + 12;
    while (j < text.length && text[j] !== '{') j++;
    if (j >= text.length) continue;
    let depth = 0;
    for (let k = j; k < text.length; k++) {
      if (mask[k]) continue;
      if (text[k] === '{') depth++;
      else if (text[k] === '}') {
        depth--;
        if (depth === 0) { ranges.push([j, k]); i = k; break; }
      }
    }
  }
  return ranges;
}

/** Rust format! 的占位符 `{}` / `{name}` ⇒ {param}（与 TS `${…}`／Dart `$name` 同一口径）。 */
function normalizeRustPath(p) {
  return p.split('?')[0].replace(/\{[^}]*\}/g, '{param}');
}

const RUST_BRAIN_HELPERS = {
  brain_get: 'GET',
  brain_head: 'HEAD',
  brain_post: 'POST',
  brain_post_secret: 'POST',
  brain_put: 'PUT',
  brain_delete: 'DELETE',
};

/** 宿主腿的 base 是不是**大脑面**（端脑 60080）？
 *  ⚠️ 判据钉在「base 表达式」那一格，不钉整行 —— `format!("http://{}/session", inst.port)`
 *  也是回环地址，但那是**另一个本地进程**（opencode），不是大脑。 */
function rustBaseIsBrain(baseArg) {
  return /brain_base\(\)|DEFAULT_ADDR|BIND_ADDR|brain_face_base|runtime_addr|runtime_base_url/.test(baseArg);
}

/**
 * `format!` 里的**占位符**是不是大脑面（2026-12-10 随机端口那一刀）。
 *
 * ⚠️ **为什么需要它**：端口随机之后，Rust 侧那个地址来自
 * `brain_face::runtime_addr()` ⇒ ⇒ 真现场那格长这样：
 * `let url = format!("http://{addr}/shadow/v1/identity");` ⇒ ⇒ **占位符**才是
 * base ⇒ ⇒ 只认「format! 的实参」的话 ⇒ ⇒ 这一格会掉进「别的进程／运行时
 * base」⇒ ⇒ 表里那条调用点**消失**⇒ ⇒ 「表里的行客户端已经不打它了」
 * ⇒ ⇒ **假红**（表其实没错，是尺子认不出新形状）。
 *
 * ⇒ ⇒ 判据：在**同一个函数体**里找那个变量的赋值 ⇒ ⇒ 它是不是大脑面那个。
 */
function rustPlaceholdersAreBrain(text, mask, fmt, callIndex, scopeFloor) {
  const names = [];
  const re = /\{([A-Za-z_$][A-Za-z0-9_$]*)\}/g;
  let m;
  while ((m = re.exec(fmt)) !== null) names.push(m[1]);
  if (!names.length) return false;
  const from = scopeFloor >= 0 ? scopeFloor : 0;
  const scope = text.slice(from, callIndex);
  for (const name of names) {
    // ⚠️ 赋值语句**可能跨行**（真现场：`let addr = crate::brain_face::runtime_addr()`\r\n    //    `.ok_or_else(…)?;`）⇒ ⇒ 那一格**不许**只吃一行。
    const bindRe = new RegExp('(?:let|const)\\s+' + name + '\\s*=\\s*([^;]+);', 'g');
    let last = null;
    let bm;
    while ((bm = bindRe.exec(scope)) !== null) last = bm;
    if (last && rustBaseIsBrain(last[1])) return true;
  }
  return false;
}

/** 调用点的**最外层**花括号块起点（函数体／impl 体）。
 *  用途：同名变量在**别的函数**里绑定时，「找最近的 `let url = format!(`」
 *  不能跨出这个块 —— 否则一条不存在的调用点会被登记进表。 */
function rustEnclosingBlockStart(text, mask, pos) {
  const stack = [];
  for (let i = 0; i < pos; i++) {
    if (mask[i]) continue;
    if (text[i] === '{') stack.push(i);
    else if (text[i] === '}') stack.pop();
  }
  return stack.length ? stack[0] : -1;
}

function extractRustCallSites(text, external) {
  const { mask, literals } = rustScanSource(text);
  const ranges = rustTestRanges(text, mask);
  const inTest = (pos) => ranges.some(([a, b]) => pos >= a && pos <= b);
  const sites = [];

  // ① helper 族：brain_get(base, "/path"[, body]) …
  const helperRe = /(?<![A-Za-z0-9_])(brain_get|brain_head|brain_post_secret|brain_post|brain_put|brain_delete)\s*\(/g;
  let m;
  while ((m = helperRe.exec(text)) !== null) {
    if (mask[m.index]) continue;
    const head = text.slice(Math.max(0, m.index - 4), m.index);
    if (head.trim().endsWith('fn')) continue; // 定义本身不算调用点
    const open = m.index + m[0].length - 1;
    const close = matchParenBalanced(text, open, mask);
    if (close < 0) continue;
    if (inTest(m.index)) {
      if (external) external.push('Rust ' + m[1] + '(…) 在 #[cfg(test)] 区（打的是**假端脑**，不进三面账）');
      continue;
    }
    const baseEnd = firstTopLevelComma(text, open + 1, close, mask);
    const pathEnd = firstTopLevelComma(text, baseEnd + 1, close, mask);
    const baseArg = text.slice(open + 1, baseEnd).replace(/\s+/g, ' ').trim();
    const pathLits = literals.filter((l) => l.start > baseEnd && l.start < pathEnd);
    if (pathLits.length === 0) {
      if (external) external.push('Rust ' + m[1] + ' 的路径是运行时值：' + text.slice(baseEnd + 1, pathEnd).replace(/\s+/g, ' ').slice(0, 50));
      continue;
    }
    const path = normalizeRustPath(pathLits.map((l) => l.content).join(''));
    if (!path.startsWith('/')) continue;
    if (!rustBaseIsBrain(baseArg)) {
      if (external) external.push('Rust ' + m[1] + ' ' + path + ' 的 base 不是大脑面：' + baseArg.slice(0, 40));
      continue;
    }
    sites.push({ method: RUST_BRAIN_HELPERS[m[1]], path: path, at: m.index });
  }

  // ② 裸 reqwest：client.get(format!("http://{}/path", DEFAULT_ADDR))
  //    ／ client.post(&url)（url 在同一文件里由 format! 绑定）
  // ⚠️ 接收者**必须是真的客户端**：Rust 里 `.get(` 是 HashMap／serde_json::Value
  // 的日常方法（provider_manager.rs 一个文件就有 24 处字典访问）⇒ 裸搜 `\.get(`
  // 会把字典访问喂进分母；而真请求常**跨行链式**（`client` 换行再 `.post(&url)`）
  // ⇒ 不认跨行又漏掉真腿。两头都说谎 ⇒ 先钉「哪个变量是 reqwest 客户端」。
  const clientNames = new Set();
  const clientBindRe = /(?<![A-Za-z0-9_])(\w+)\s*=\s*(?:reqwest::)?Client(?:::(?:new|builder))?\s*\(/g;
  let cb;
  while ((cb = clientBindRe.exec(text)) !== null) {
    if (mask[cb.index]) continue;
    clientNames.add(cb[1]);
  }
  const rawRe = /(?<![A-Za-z0-9_])(\w+)\s*\.\s*(get|post|put|delete|patch|head)\s*\(/g;
  while ((m = rawRe.exec(text)) !== null) {
    if (mask[m.index]) continue;
    if (!clientNames.has(m[1])) continue;   // 字典访问／别的对象 ⇒ 不是请求
    const open = m.index + m[0].length - 1;
    const close = matchParenBalanced(text, open, mask);
    if (close < 0) continue;
    if (inTest(m.index)) {
      if (external) external.push('Rust ' + m[1] + '.' + m[2] + '(...) 在 #[cfg(test)] 区（打的是假端脑，不进三面账）');
      continue;
    }
    const argEnd = firstTopLevelComma(text, open + 1, close, mask);
    const arg = text.slice(open + 1, argEnd).replace(/\s+/g, ' ').trim();
    // 变量形态：let url = format!("…", …) —— 往前找**同一文件**里的绑定
    let lit = literals.filter((l) => l.start > open && l.start < argEnd);
    let bindingArgs = '';
    if (lit.length === 0) {
      const name = arg.replace(/^&/, '').trim();
      if (isBareIdent(name)) {
        // ⚠️ 2026-11-29（本刀真撞）：真文件 lib.rs 有两格 `let url = format!(…)`
        // —— 848（identity，DEFAULT_ADDR）与 1226（`{}/v1/models`，api_base 运行时）。
        // 「找**第一个**同名绑定」会把 1228 那次 GET 记成 `/shadow/v1/identity`
        // ⇒ ⇒ 表里登记一条**代码里不存在**的调用点（尺子喂假绿）。
        // ⇒ 正解：取**调用点之前最近**的那格绑定，且它必须住在**同一个函数体**里
        // （跨函数同名变量 ⇒ 拒绝，如实报「运行时值」）。
        const bindRe = new RegExp('let\\s+' + name + '\\s*=\\s*format!\\s*\\(');
        const scopeFloor = rustEnclosingBlockStart(text, mask, m.index);
        let bindPos = -1;
        let from = 0;
        for (;;) {
          const p = text.indexOf(name, from);
          if (p < 0) break;
          from = p + name.length;
          if (mask[p]) continue;
          if (p > m.index) break;                       // 绑定在调用点之后 ⇒ 不是这一格
          if (scopeFloor >= 0 && p < scopeFloor) continue; // 别的函数里的同名变量
          if (bindRe.test(text.slice(Math.max(0, p - 10), p + name.length + 24))) bindPos = p;
        }
        if (bindPos >= 0) {
          const bindOpen = text.indexOf('(', bindPos + name.length);
          const bindClose = matchParenBalanced(text, bindOpen, mask);
          if (bindClose >= 0) {
            lit = literals.filter((l) => l.start > bindOpen && l.start < bindClose);
            bindingArgs = text.slice(bindOpen + 1, bindClose);
          }
        }
      }
    }
    if (lit.length === 0) {
      // 字面量抽不出 ⇒ **如实说**「这一格看不见」——静默跳过＝把「没扫」写成「没有」
      if (external) external.push('Rust ' + m[1] + '.' + m[2] + ' 的 URL 是运行时值（静态钉不了）：' + arg.slice(0, 40));
      continue;
    }
    const joined = lit.map((l) => l.content).join('');
    let path;
    if (joined.includes('://')) {
      const afterScheme = joined.split('://')[1];
      path = afterScheme.includes('/') ? '/' + afterScheme.split('/').slice(1).join('/') : '/';
    } else if (joined.replace(/^\{[^}]*\}/, '').startsWith('/')) {
      // `format!("{}/v1/models", api_base…)` —— base 是运行时变量，
      // 路径那一格仍是字面量 ⇒ 剥掉开头的占位符再判
      path = joined.replace(/^\{[^}]*\}/, '');
    } else {
      if (external) external.push('Rust ' + m[1] + '.' + m[2] + ' 的 URL 形状抽不出：' + joined.slice(0, 40));
      continue;
    }
    const argsText = bindingArgs || text.slice(open + 1, close);
    // ⚠️ **占位符那一格**（2026-12-10 随机端口那一刀）—— `format!("http://{addr}/…")`
    //    ⇒ ⇒ base 在**占位符**那个变量上 ⇒ ⇒ 只认实参的话这一格会**假红**。
    const callScopeFloor = rustEnclosingBlockStart(text, mask, m.index);
    const placeholderIsBrain = rustPlaceholdersAreBrain(text, mask, joined, m.index, callScopeFloor);
    if (rustBaseIsBrain(argsText) || placeholderIsBrain) {
      sites.push({ method: m[2].toUpperCase(), path: normalizeRustPath(path), at: m.index });
    } else {
      if (external) external.push('Rust ' + m[1] + '.' + m[2] + ' 打的是**别的进程／运行时 base**：' + joined.slice(0, 60));
    }
  }
  return sites;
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
/** 找到 `ident =` 声明**赋值号之后**的位置（找不到 ⇒ null）。
 *  与 findDartAssign 分工：后者取字面量，前者取「RHS 开头」——
 *  `Uri.parse(kBase)` 这种 RHS 开头没有字面量，只能靠这一格。 */
function dartAssignAt(text, ident, before) {
  const re = new RegExp('(?:final|var|const|late)\\s+' + ident + '\\s*=\\s*', 'g');
  let m, last = null;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= before) break;
    last = m;
  }
  if (!last) return null;
  return { start: last.index + last[0].length };
}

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
    const gap = text.slice(lits[k - 1].end + 1, lits[k].start);
    // ⚠️ 2026-11-29：查询串尾巴 —— `'/shadow/v1/conversations' + (query ? '?' + query : '')`
    // 照字面拼 ⇒ ⇒ 造出 `/shadow/v1/conversations{param}` —— 一个**根本不存在的段**
    // （真发出去的只有 `/shadow/v1/conversations`）。路径停在第一个 `?` 前，
    // 尾巴是查询 ⇒ ⇒ 比看不见更坏：表里有条假的。
    if (gap.includes('?') || lits[k].content.startsWith('?')) break;
    if (gap.trim()) joined += '{param}';
    joined += lits[k].content;
  }
  return joined;
}

/** 拼 URL 的 base 若是**字面量外部域**（真形状：
 *  `const HF_MIRROR = 'https://huggingface.co'` … `fetch(`${HF_MIRROR}/${repo}/resolve/main/${file}`)`），
 *  这一发打的是**别人家的服务器**（模型下载、天气 API）⇒ ⇒ 不在「客户端 ↔ 大脑三面」
 *  的账范围之内 ⇒ ⇒ 不造登记（造一条假登记比看不见更坏），**如实报告**为外部调用点。
 *  ⚠️ 已知盲点：base 住在**另一文件**或**运行期配置**时判不出 —— 只判同文件字面量。 */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '0.0.0.0']);

/** base 那一格是谁：字面量里直接写 host，或 `${base}`／`$base` 的 base 在同文件
 *  有个字面量值。判不出（住在另一文件／运行期配置）⇒ 返回 null ⇒ 当作三面之内。 */
function hostOfUrl(text, literals, joined, baseIdent) {
  const direct = /https?:\/\/([A-Za-z0-9.-]+)/.exec(joined);
  if (direct) return direct[1];
  let ident = baseIdent;
  if (!ident) {
    // Dart 的裸插值 `$base`（TS 的 `${…}` 由 scanTemplate 记进 base）
    const m = /^\$([A-Za-z_][\w$]*)/.exec(joined);
    if (m) ident = m[1];
  }
  if (!ident) return null;
  const lit = assignLiteralNear(text, ident, literals);
  if (!lit) return null;
  const h = /https?:\/\/([A-Za-z0-9.-]+)/.exec(lit.content);
  return h ? h[1] : null;
}

/** ⚠️ 不能用「下一个字面量」当 base 的值：`const base = env.BRAIN_URL;` 后面
 *  隔几行出现一个外部镜像字面量，就会把**产品调用**误判成外部。
 *  所以要求字面量紧贴赋值号（≤120 字符）—— 够不着就判不出（判不出 ⇒ 当作
 *  三面之内，比凭空扣一个「外部」帽子上更安全）。 */
function assignLiteralNear(text, ident, literals) {
  const re = new RegExp('(?:const|let|var)\\s+' + ident + '\\s*=\\s*', 'g');
  let m, last = null;
  while ((m = re.exec(text)) !== null) last = m;
  if (!last) return null;
  const after = last.index + last[0].length;
  for (const l of literals) {
    if (l.start < after) continue;
    if (l.start - after > 120) break;
    return l;
  }
  return null;
}

function externalHostOf(text, literals, joined, baseIdent) {
  const host = hostOfUrl(text, literals, joined, baseIdent);
  if (!host) return null;
  return LOOPBACK_HOSTS.has(host) ? null : host;
}

/** 外部那一格的**读数**：`scanTemplate` 把 base 剥进 `base` 字段 ⇒ ⇒ `joined` 只剩
 *  尾巴（`?{param}`）⇒ ⇒ 报告写成 `api.open-meteo.com ?{param}` —— 读者看不出真发
 *  出去的 URL 是什么（与「送到≠生效」同族：**报告要落在真正发出去的那一条**）。
 *  尾巴以 `?` 开头或为空 ⇒ 补回 base 字面量。 */
function externalLine(text, literals, joined, baseIdent) {
  const host = externalHostOf(text, literals, joined, baseIdent);
  if (!host) return null;
  let shown = joined;
  if (!shown || shown.startsWith('?')) {
    const lit = baseIdent ? assignLiteralNear(text, baseIdent, literals) : null;
    if (lit) shown = lit.content + shown;
  }
  return host + ' ' + shown;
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
function extractDartCallSites(text, external) {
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
      // ⚠️ 2026-11-29（另刀）：宿主前缀**还有第二种写法** —— Dart 的 `${baseUrl()}/…`
      //（真形状 reminder_inbox.dart：`Uri.parse('${baseUrl()}/api/telencephalon/notifications')`）
      // ⇒ ⇒ 归一化后开头是 `{param}` ⇒ 不是 `/` ⇒ 整条调用点**永远盲**
      //（提醒那一族两条真调用点此前看不见正是这一格 —— 与「裸 `$baseUrl`」同一族，
      // 只是写法不同，尺子只认一种写法就等于看不见另一种）。
      // ⚠️ 只剥「标识符（可带**空**括号）」这种**宿主形状**：`${Uri.encodeComponent(id)}`
      // 带点带参数 ⇒ 不匹配 ⇒ 不误剥 —— 剥掉一段真路径前缀比看不见更坏（造出假路径）。
      const interpBase = (x) => {
        const m = /^\$\{([A-Za-z_][\w$]*)\s*(?:\(\s*\))?\}(?=\/)/.exec(x);
        return m ? m[1] : null;
      };
      const stripBase = (x) => x
        .replace(/^\$[A-Za-z_][\w$]*(?=\/)/, '')
        .replace(/^\$\{[A-Za-z_][\w$]*(?:\s*\(\s*\))?\}(?=\/)/, '');
      const baseOf = (x) => (/^\$([A-Za-z_][\w$]*)/.exec(x) || [])[1] || interpBase(x);
      const pathLits = literals.filter((l) => l.start > pathStart && l.start < pathEnd);
      let joined = null;
      let baseIdent = null;
      if (pathLits.length > 0) {
        const rawJoined = joinPathLiterals(text, pathLits);
        // base 被 stripBase 剥掉 ⇒ ⇒ 之后再也看不见它 ⇒ ⇒ 外部域判不出来 ⇒
        // 所以**剥之前**先记下这一格。
        baseIdent = baseOf(rawJoined) || pathLits[0].base || null;
        joined = stripBase(rawJoined);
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
        // ⚠️ 2026-11-29（另刀）：真形状 `Uri.parse(kWeatherForecastBase).replace(...)`
        // —— 括号里是**标识符**（const 域名），字面量不在括号里；
        // 直接找 `uri =` 后面的第一个字面量抓到的是 queryParameters 的键
        //（'latitude'）⇒ ⇒ 整条调用点盲（天气那一族此前看不见正是这一格）。
        // 先认 `Uri.parse(<ident>)` 那一格，再追那个标识符的声明。
        let target = null;
        const decl = dartAssignAt(text, ident, at);
        if (decl) {
          const head = text.slice(decl.start, Math.min(decl.start + 200, at));
          const pm = /^Uri\.parse\(\s*([A-Za-z_][\w$]*)\s*\)/.exec(head);
          if (pm) target = findDartAssign(text, pm[1], decl.start, literals);
        }
        if (!target) target = findDartAssign(text, ident, at, literals);
        if (!target) continue;
        const found = target;
        baseIdent = baseIdent || found.base || baseOf(found.content) || null;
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
      // ⚠️ 2026-11-29：外部域（天气 API / 模型下载镜像）不在三面账内 ⇒
      // 不造登记，如实报告（与 TS 侧同一口径，见 externalHostOf）。
      const extLine = externalLine(text, literals, joined, baseIdent);
      if (extLine) {
        if (external) external.push(extLine);
        continue;
      }
      const p = normalizeDartPath(joined);
      if (p.indexOf('/') !== 0) continue;
      // `at` ＝ 调用点左括号的位置 ⇒ 可达性分析要知道「这一发住在哪个函数里」
      sites.push({ method: method, path: p, at: open });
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

/** 客户端文件（TS / Dart / Rust 宿主腿）里**真的在发**的请求。
 *  `external` 若传入 ⇒ 收集「打到**外部域／别的进程**的调用点」（如实报告，不进三面账）。 */
function extractCallSites(file, external) {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.dart')) return extractDartCallSites(text, external);
  if (file.endsWith('.rs')) return extractRustCallSites(text, external);
  return extractTsCallSites(text, external);
}

// ---------------------------------------------------------------------------
// 调用点的**可达性**：「调用点存在」与「调用点可达」是两格
// ---------------------------------------------------------------------------
// ⚠️ 2026-11-29（另刀）：23 条 `missing` 里，有的真是「服务端没有对应面，用户
// 真的打」（产品决定）；有的住在**零生产调用方**的函数里（死链：代码存在，
// 没有任何路径走到它）——后者**用户根本打不到**，把它记进「需要产品决定」
// 是分母说谎：真缺口与死链在报告里长得一模一样（与「送到≠生效」「在册≠可达」
// 同族：报告要落在**那一格**的真形状）。
//
// 量法（无 AST，只有括号深度包含）：
// ① 从调用点往回扫，找到**最近一个命名函数**的体左括号（控制流 `if (x) {`
//    被词表过滤；匿名箭头没有名字 ⇒ 继续往外）；
// ② 在客户端**生产树**数这个名字的真调用（定义与接口签名不算）；
// ③ 在**测试树**数这个名字的真调用。
// ⇒ ⇒ 生产 >0 ＝ 可达；生产 0·测试 >0 ＝ 只在测试里活；0/0 ＝ 死链。
// ⚠️ 宿主前缀/接口签名形状：`issue(url): Promise<void>;`（接口签名）与
// `issue: async () => {`（属性定义）都不是调用 —— 把签名当调用会让死链
// 假装成「有人在用」。
const CONTROL_WORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'try', 'else', 'finally', 'do', 'return', 'await']);

function matchingOpenParen(text, close, mask) {
  let d = 0;
  for (let i = close; i >= 0; i--) {
    if (mask[i]) continue;
    if (text[i] === ')') d++;
    else if (text[i] === '(') { d--; if (d === 0) return i; }
  }
  return -1;
}

function identEndingAt(text, k) {
  let e = k;
  while (e >= 0 && isIdentChar(text[e])) e--;
  return text.slice(e + 1, k + 1);
}

/** 这一块 `{` 的**函数头**：往回扫到第一个参数表的右圆括号。
 *  ⚠️ 不能只看 `{` 前面那一个字符 —— TS 的返回类型注解
 *  （`async issue(u: string): Promise<void> {`）把 `{` 前面那一格填成了 `>`，
 *  只认 `)`／`=>` 的尺子对**整个桌面端客户端**失明（实测 27 条调用点宿主全 null）。
 *  边界：遇到 `;` 或花括号 ⇒ 这不是同一个函数头（对象字面量／`else {`／顶层）。 */
function blockHeadName(text, mask, brace) {
  let j = brace - 1;
  while (j >= 0) {
    if (mask[j]) { j--; continue; }
    const ch = text[j];
    if (ch === ';') return null;
    if (ch === '}') {
      // ⚠️ 函数头的**返回类型注解**可以是对象字面量形状：
      // `async prepareMigration(id): Promise<{ ready: boolean; size: number }> {`
      // ⇒ ⇒ 裸扫到 `}` 就放弃 ⇒ 整个带返回类型的方法**没有宿主**（实测 27 条里 4 条 null）。
      // 跳过配对的 `{`，继续往回找参数表。
      const open = matchingOpenBrace(text, j, mask);
      if (open < 0) return null;
      j = open - 1;
      continue;
    }
    if (ch === '{') return null; // 对象字面量／`else {`：这不是函数头
    if (ch !== ')') { j--; continue; }
    const op = matchingOpenParen(text, j, mask);
    if (op < 0) return null;
    let k = op - 1;
    while (k >= 0 && (isSpaceChar(text[k]) || mask[k])) k--;
    // `run: async () => {`／`fire() async {` —— `async` 是修饰词不是名字
    if (k >= 4 && text.slice(k - 4, k + 1) === 'async') {
      k -= 5;
      while (k >= 0 && (isSpaceChar(text[k]) || mask[k])) k--;
    }
    // `const issueCert = (url) => {` —— `=` 是赋值，不是名字的一部分
    if (text[k] === '=') {
      k--;
      while (k >= 0 && (isSpaceChar(text[k]) || mask[k])) k--;
    }
    // `requestCertificate: async (url) => {` —— 对象字面量里的**函数属性**
    // （zustand store 的真现场：certificateStore.ts）。名字在 `:` 左边；
    // 不认这一格 ⇒ ⇒ 那一格永远是「判不了」，而「判不了」会被读者当成「没问题」。
    if (text[k] === ':') {
      k--;
      while (k >= 0 && (isSpaceChar(text[k]) || mask[k])) k--;
    }
    const name = identEndingAt(text, k);
    if (!name || CONTROL_WORDS.has(name) || name === 'function') return null;
    return name;
  }
  return null;
}

function matchingOpenBrace(text, close, mask) {
  let d = 0;
  for (let i = close; i >= 0; i--) {
    if (mask[i]) continue;
    if (text[i] === '}') d++;
    else if (text[i] === '{') { d--; if (d === 0) return i; }
  }
  return -1;
}

/** 调用点 `at` 住在哪个**命名函数**里？找不到 ⇒ null（顶层/判不了）。 */
function enclosingFunctionName(text, mask, at) {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    if (mask[i]) continue;
    const ch = text[i];
    if (ch === '}') { depth++; continue; }
    if (ch !== '{') continue;
    if (depth > 0) { depth--; continue; }
    // depth 0 的左括号：这一块的体包含 `at`。它是不是**函数**的体？
    const name = blockHeadName(text, mask, i);
    if (name) return name;
    // 匿名箭头／控制流／对象字面量 ⇒ 往外找
  }
  return null;
}

/** `name` 在 `pos` 处的出现是什么：定义／接口签名／调用（含引用）。 */
function refKind(text, mask, pos, name) {
  let i = pos + name.length;
  while (i < text.length && (isSpaceChar(text[i]) || mask[i])) i++;
  if (text[i] === ':') {
    // `issue: async () => {` ＝ 属性定义；`onTap: handler` ＝ 引用（也是使用）
    let j = i + 1;
    while (j < text.length && (isSpaceChar(text[j]) || mask[j])) j++;
    if (text.slice(j, j + 5) === 'async') {
      j += 5;
      while (j < text.length && (isSpaceChar(text[j]) || mask[j])) j++;
    }
    if (text[j] === '(') return 'def';
    return 'use';
  }
  if (text[i] === '=') {
    // `const issueCert = (url) => { ... }` ＝ **定义**（不是调用）；
    // `handler = onPeer` ＝ 引用（算使用）。把定义当调用会让死链假装「有人在用」。
    let j = i + 1;
    while (j < text.length && (isSpaceChar(text[j]) || mask[j])) j++;
    if (text[j] === '(') {
      const closeDef = matchParen(text, j, mask);
      if (closeDef >= 0) {
        let k = closeDef + 1;
        while (k < text.length && (isSpaceChar(text[k]) || mask[k])) k++;
        if (text[k] === '=' && text[k + 1] === '>') return 'def';
      }
    }
    return 'use';
  }
  if (text[i] !== '(') return 'use';
  const close = matchParenBalanced(text, i, mask);
  if (close < 0) return 'use';   // 括号不配对 ⇒ 形状判不了，不许猜成「调用」
  let j = close + 1;
  while (j < text.length && (isSpaceChar(text[j]) || mask[j])) j++;
  if (text[j] === ':') return 'sig'; // `issue(url): Promise<void>;`
  if (text[j] === '=' && text[j + 1] === '>') return 'def';
  if (text[j] === '{') return 'def';
  if (text.slice(j, j + 5) === 'async') {
    let k = j + 5;
    // ⚠️ 2026-11-29：Dart 的**生成器**写 `async* {` —— 只认 `async {`
    // ⇒ ⇒ 定义行被判成「调用」⇒ ⇒ 死链自称「有人在用」（真现场：
    // prefrontal_client.dart 的 chatCompletionsStream）。
    while (k < text.length && (isSpaceChar(text[k]) || text[k] === '*')) k++;
    if (text[k] === '{') return 'def';
  }
  return 'call';
}

/** 配对括号；不配对 ⇒ -1（matchParen 的「取到文件尾」兜底在判形状时是危险的）。 */
function matchParenBalanced(text, open, mask) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (mask[i]) continue;
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** 名字 `name` 的真调用次数，按生产／测试分家。
 *  ⚠️ 2026-11-29：**按语言分家** —— Dart 里的 `exportSession(...)` 调的是
 *  Dart 自己的方法，不可能调桌面端那个 TS 方法。不分家 ⇒ ⇒ 同名跨端撞车
 *  ⇒ ⇒ 死链被喂成「live」（真现场：desktop prefrontalClient.exportSession
 *  的「生产调用方 1」其实是 mobile session_transfer_service 自己的方法）。
 *  已知盲区（如实记）：同一语言内跨文件的同名函数仍可能混计。 */
function countNameCalls(index, name, lang, hostFile) {
  let prod = 0;
  let test = 0;
  let self = 0;
  for (const e of index) {
    if (lang && e.lang !== lang) continue;
    let from = 0;
    for (;;) {
      const pos = e.text.indexOf(name, from);
      if (pos < 0) break;
      from = pos + name.length;
      if (e.mask[pos]) continue;
      if (pos > 0 && isIdentChar(e.text[pos - 1])) continue;
      if (pos + name.length < e.text.length && isIdentChar(e.text[pos + name.length])) continue;
      const kind = refKind(e.text, e.mask, pos, name);
      if (kind !== 'call' && kind !== 'use') continue;
      // ⚠️ 2026-11-29（同一刀的第二格）：**自引用不算调用方**。
      // 真现场：group_service.dart 的 `createGroup` 是个包装器，体内那一行
      // `_service.createGroup(...)` 是委托给内层客户端 —— 把它数成「生产调用方」
      // ⇒ ⇒ 一个**没人调**的包装器也能自称「可达」（与「送到≠生效」同族：
      // 名字出现 ≠ 有人调用它）。
      if (hostFile && e.file === hostFile && enclosingFunctionName(e.text, e.mask, pos) === name) {
        self++;
        continue;
      }
      // ⚠️ 2026-11-29（另刀）：Rust 的测试区住在**同一个文件**里（#[cfg(test)]）
      // ⇒ 路径-based 的 isTest 判不到 ⇒ 区间判（真现场 provider_manager.rs 的
      // fake_brain 测试打的是裸 TcpListener，不是大脑）。
      const inRustTest = e.lang === 'rust' && e.testRanges.some(([a, b]) => pos >= a && pos <= b);
      if (e.isTest || inRustTest) test++;
      else prod++;
    }
  }
  return { prod, test, self };
}

/** missing 那一格的**分家**：live／dead／test-only／unknown（自检与主流程共用同一份口径）。 */
function classifyMissing(site, text, mask, refIndex, lang, file) {
  if (!site || site.at === undefined) return { bucket: 'unknown', host: null, prod: 0, test: 0, self: 0 };
  const host = enclosingFunctionName(text, mask, site.at);
  if (!host) return { bucket: 'unknown', host: null, prod: 0, test: 0, self: 0 };
  const c = countNameCalls(refIndex, host, lang, file);
  const bucket = c.prod > 0 ? 'live' : c.test > 0 ? 'test-only' : 'dead';
  return { bucket, host, prod: c.prod, test: c.test, self: c.self };
}

/** 可达性的**分母**：客户端生产树 ＋ 测试树的全集（不是「表里登记过的文件」）。 */
function buildRefIndex() {
  const TEST_ROOTS = ['shadow-mobile/test', 'shadow-desktop/tests'];
  const index = [];
  const blindTestRoots = [];
  for (const root of [...CLIENT_ROOTS, ...TEST_ROOTS]) {
    const dir = join(REPO, root);
    if (!existsSync(dir)) {
      if (TEST_ROOTS.includes(root)) blindTestRoots.push(root);
      continue;
    }
    for (const full of walkClientFiles(dir)) {
      const rel = full.slice(REPO.length + 1).replace(/\\/g, '/');
      const text = readFileSync(full, 'utf8');
      // ⚠️ 2026-11-29（另刀）：Rust 的**生产与测试在同一个文件里** ⇒ 测试区按
      // `#[cfg(test)]` 区间判（isTestClientFile 只看路径，对 Rust 失效）。
      const sc = rel.endsWith('.rs') ? rustScanSource(text) : scanSource(text);
      index.push({
        file: rel,
        text,
        mask: sc.mask,
        lang: rel.endsWith('.rs') ? 'rust' : rel.endsWith('.dart') ? 'dart' : 'ts',
        isTest: isTestClientFile(rel),
        testRanges: rel.endsWith('.rs') ? rustTestRanges(text, sc.mask) : [],
      });
    }
  }
  return { index, blindTestRoots };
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
  const defRe = /(?:private\s+)?async\s+(request\w*)\s*<[^>]*>\([^)]*\)[^{]*\{/g;
  let m2;
  let first = null;
  const prefixes = new Map();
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
    if (!pre) continue;
    prefixes.set(m2[1], pre[1]);
    if (!first) first = { start: m2.index, end: close, prefix: pre[1] };
  }
  if (!first) return null;
  first.prefixes = prefixes;
  return first;
}

/** ⚠️ 2026-11-29（另刀）：**真调用点常常不写 `fetch(`** ——
 *  ❶ 别名：`const fetchImpl = options.fetchImpl ?? fetch;` … `await fetchImpl(url, …)`
 *     （a2uiClient.ts / brainProbe.ts / agui/client.ts —— 注入 fetch 是为了判据，
 *      生产走全局 fetch ⇒ ⇒ 只认字面 `fetch(` ⇒ ⇒ **整个客户端的调用面看不见**）
 *  ❶ 包裹方法：`private async requestJson(endpoint, init) { … fetch(url) … }`
 *     … `this.requestJson('/api/documents', { method: 'POST' })`（documentsClient.ts）
 *  ⇒ ⇒ 判据：**函数体里真的有 fetch(/this.request( 的那一个，就是发请求的那一个**。
 *  已知盲点（如实记）：别名/包裹的 URL 来自**另一文件**（构造参数传入）时够不着。 */
function findFetchHelpers(text, mask) {
  const names = new Set();
  // 别名：右侧是「fetch 的引用」（不是一次 fetch 调用）
  const aliasRe = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[^;()\n]*\bfetch\b/g;
  let m3;
  while ((m3 = aliasRe.exec(text)) !== null) {
    if (mask[m3.index]) continue;
    names.add(m3[1]);
  }
  // ⚠️ 2026-11-29（另刀）：**字段型**别名 —— 真形状 weatherClient.ts：
  //   `private readonly fetchImpl: typeof fetch` … `this.fetchImpl = opts.fetchImpl ?? (…)=>fetch(…)`
  //   … `await this.fetchImpl(url, { signal })`
  // ⇒ ⇒ 只认 `const x = … fetch` ⇒ ⇒ 这一族的调用面**永远看不见**。
  // 判据取**声明那一格**：字段类型写 `typeof fetch` ＝「它就是 fetch」的铁证，
  // 不需要猜右侧的表达式（右侧常常是 `opts.x ?? (input, init) => fetch(input, init)`，
  // 带括号带箭头，`[^;()\n]*` 那种朴素正则根本扫不到）。
      const fieldRe = /([A-Za-z_$][\w$]*)\s*:\s*typeof\s+fetch\b/g;
  while ((m3 = fieldRe.exec(text)) !== null) {
    if (mask[m3.index]) continue;
    names.add(m3[1]);
  }
  // 包裹方法：函数体里真的发 fetch / this.request
  const defRe = /(?:private\s+)?async\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\([^)]*\)[^{]*\{/g;
  while ((m3 = defRe.exec(text)) !== null) {
    if (mask[m3.index]) continue;
    const open = m3.index + m3[0].length - 1;
    let depth = 0, close = -1;
    for (let i = open; i < text.length; i++) {
      if (mask[i]) continue;
      if (text[i] === '{') depth++;
      else if (text[i] === '}') { depth--; if (depth === 0) { close = i; break; } }
    }
    if (close < 0) continue;
    let reachesFetch = false;
    for (let i = open; i < close; i++) {
      if (mask[i]) continue;
      if (text.startsWith('fetch(', i) && !isIdentChar(text[i - 1])) { reachesFetch = true; break; }
      if (text.startsWith('this.request(', i)) { reachesFetch = true; break; }
      // ⚠️ 2026-11-29（另刀）：**间接**发请求 —— 真形状 weatherClient.ts：
      //   `private async fetchJson(url) { … response = await this.fetchImpl(url, { signal }) }`
      //   而 `fetchImpl` 是 `typeof fetch` 字段 ⇒ ⇒ 「函数体里有没有 `fetch(`」这一判
      //   **只认裸调用** ⇒ ⇒ 包裹那一层永远进不了 helper 集 ⇒ ⇒ 它的调用点（open-meteo
      //   两条真请求）仍盲 —— 与「别名只认 const」同一族：**每一跳都要单独认**。
      if (text.startsWith('this.', i)) {
        const nm = firstIdent(text.slice(i + 5));
        if (nm && names.has(nm) && text[i + 5 + nm.length] === '(') { reachesFetch = true; break; }
      }
    }
    if (reachesFetch) names.add(m3[1]);
  }
  return names;
}

/** 表达式里 `?`／`:`／`||`／`??` 把**备选分支**隔开 —— 每条分支的字面量是**另一条**
 *  真路径；把三元拼成一条 ⇒ 造出**根本不存在的 URL**（比看不见更坏：表里有条假的）。
 *  字面量内部由 mask 屏蔽，所以模板里的 `${…}` 不会被切开。 */
function splitBranches(text, mask, from, end) {
  const parts = [];
  let start = from, i = from;
  while (i < end) {
    if (mask[i]) { i++; continue; }
    if (text[i] === '?' || text[i] === ':') { parts.push({ from: start, to: i }); i += 1; start = i; }
    else if (text.startsWith('||', i)) { parts.push({ from: start, to: i }); i += 2; start = i; }
    else i++;
  }
  parts.push({ from: start, to: end });
  return parts.filter((p) => p.to > p.from);
}

/** `doFetch(this.baseUrl + aguiStreamPath(id), …)` —— 路径住在**同文件 helper 的 return**里。
 *  ⚠️ 一条 return 一个表达式；三元／|| 的**每条分支**各自一条路径。
 *  找不到 ⇒ 盲（不凭空造调用点）。 */
function resolveHelperPaths(text, mask, literals, name, external) {
  const defRe = new RegExp('(?:function\\s+|const\\s+|let\\s+)' + name + '\\s*(?:<[^>]*>)?\\([^)]*\\)[^{]*\\{');
  const dm = defRe.exec(text);
  if (!dm) return [];
  const open = dm.index + dm[0].length - 1;
  let depth = 0, close = -1;
  for (let i = open; i < text.length; i++) {
    if (mask[i]) continue;
    if (text[i] === '{') depth++;
    else if (text[i] === '}') { depth--; if (depth === 0) { close = i; break; } }
  }
  if (close < 0) return [];
  const out = [];
  const retRe = /\breturn\b/g;
  let rm;
  while ((rm = retRe.exec(text)) !== null) {
    if (rm.index <= open || rm.index >= close || mask[rm.index]) continue;
    // 表达式结束 = 深度 0 的 ';'
    let end = rm.index + 6, d = 0;
    for (let i = rm.index + 6; i < close; i++) {
      if (mask[i]) continue;
      const c = text[i];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') d--;
      else if (c === ';' && d === 0) { end = i; break; }
    }
    for (const br of splitBranches(text, mask, rm.index + 6, end)) {
      const lits = literals.filter((l) => l.start >= br.from && l.start < br.to);
      if (!lits.length) continue;
      const joined = joinPathLiterals(text, lits);
      const line = externalLine(text, literals, joined, lits[0].base);
      if (line) {
        if (external) external.push(line);
        continue;
      }
      const p = pathOf(joined);
      if (p) out.push(p);
    }
  }
  return out;
}

/** 第一个参数那一格里**真正发出去的路径**：
 *  ❶ 字面量（相邻字面量拼接 ⇒ 整条路径，中间有表达式 ⇒ {param}）；
 *  ❶ 变量 ⇒ 往前找赋值，**递归**解析 RHS（`const url = brainProbeUrl(…)` ——
 *     路径不在赋值那一格，住在 helper 的 return）；
 *  ❸ helper 调用 ⇒ 追同文件定义。
 *  递归深度限 3：只防环，不猜。 */
function pathsFromExpr(text, mask, literals, from, to, depth, external) {
  if (depth > 3 || to <= from) return [];
  const lits = literals.filter((l) => l.start >= from && l.start < to);
  if (lits.length > 0) {
    const joined = joinPathLiterals(text, lits);
    const line = externalLine(text, literals, joined, lits[0].base);
    if (line) {
      if (external) external.push(line);
      return [];
    }
    const p = pathOf(joined);
    if (p) return [p];
  }
  const seg = text.slice(from, to);
  const ident = /^\s*([A-Za-z_$][\w$]*)/.exec(seg);
  if (ident) {
    // ⚠️ 必须带 'g' —— 无 g 的 exec 每次从头扫，同一个匹配返回两次 ⇒ 死循环
    const re = new RegExp('(?:const|let|var)\\s+' + ident[1] + '\\s*=\\s*', 'g');
    let am, last = null;
    while ((am = re.exec(text)) !== null) {
      if (am.index >= from) break;
      last = am;
    }
    if (last) {
      const rhsStart = last.index + last[0].length;
      // ⚠️ 2026-11-29（另刀）：本仓 TS **不写分号**（ASI）⇒ ⇒ 「右半边一直到 `;`」
      // 这一判据把 `const url = `${GEOCODING_BASE}?${params.toString()}`` 的右半边
      // 判成**空**（找不到分隔符 ⇒ end = rhsStart）⇒ ⇒ 变量型调用点（weatherClient
      // 的 open-meteo 两条真请求）永远盲 —— 「分隔符不存在」≠「右半边是空」。
      // 无分号时取**深度归零后的第一个换行**为语句边界；圆／方／花括号都计入深度，
      // 所以跨行的表达式（多行对象、链式调用）不会被切错；行尾是运算符 ⇒ 表达式
      // 还没结束 ⇒ 那一行不是边界。
      let end = -1, d = 0;
      for (let i = rhsStart; i < from; i++) {
        if (mask[i]) continue;
        const c = text[i];
        if (c === '(' || c === '[' || c === '{') d++;
        else if (c === ')' || c === ']' || c === '}') d--;
        else if (d === 0 && (c === ';' || c === '\n')) {
          if (c === '\n') {
            const prev = text.slice(rhsStart, i).trim().slice(-1);
            if ('.,?:&|+-*/'.includes(prev)) continue;
          }
          end = i;
          break;
        }
      }
      if (end < 0) end = from;
      const rhs = pathsFromExpr(text, mask, literals, rhsStart, Math.min(end, from), depth + 1, external);
      if (rhs.length) return rhs;
    }
  }
  const hm = /([A-Za-z_$][\w$]*)\s*\(/.exec(seg);
  if (hm) return resolveHelperPaths(text, mask, literals, hm[1], external);
  return [];
}

function extractTsCallSites(text, external) {
  const scanned = scanSource(text);
  const literals = scanned.literals;
  const mask = scanned.mask;
  const sites = [];
  const wrapper = findRequestWrapper(text);
  const helpers = findFetchHelpers(text, mask);
  const helperRe = [...helpers]
    .filter((n) => n !== 'request' && n !== 'fetch')
    .map((n) => '(?<![A-Za-z0-9_$])' + n.replace(/\$/g, '\\$') + '(?![A-Za-z0-9_$])')
    .join('|');
  // ⚠️ 2026-11-29：`this.requestJson(` —— 若只写 `this\.request`，正则**先**匹配
  // `this.request`， lastIndex 跳到 `Json` 前面，helper 词元再也赶不上 ⇒ ⇒
  // 包裹方法族**永远看不见**。所以 `this.request` 必须吃完整标识符（`this.request\w*`）。
  // ⚠️ `fetch` 后面必须**不是标识符字符** —— 否则它吃掉 `fetchImpl` 的前四个字符，
  // lastIndex 跳到 `Impl` 前面，helper 词元再也赶不上（与 `this.request` 同一课）。
  const callRe = new RegExp('(this\\.request\\w*|fetch(?![A-Za-z0-9_$])' + (helperRe ? '|' + helperRe : '') + ')', 'g');
  let m;
  while ((m = callRe.exec(text)) !== null) {
    if (mask[m.index]) continue;
    // 包裹体内的 fetch 是 `this.request` 的**实现**，不是独立调用点
    if (wrapper && m.index > wrapper.start && m.index < wrapper.end) continue;
    // 定义那一行本身（`async requestJson(` / `function requestX(`）不是调用点
    const before = text.slice(Math.max(0, m.index - 12), m.index);
    if (/async\s+$/.test(before) || /function\s+$/.test(before)) continue;
    const name = m[0].startsWith('this.') ? m[0].slice(5) : m[0];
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
    const argEnd = firstTopLevelComma(text, open + 1, close, mask) ?? close;
    const paths = pathsFromExpr(text, mask, literals, open + 1, argEnd, 0, external);
    if (paths.length === 0) continue;
    const method = (/method:\s*'([A-Za-z]+)'/.exec(span) || [])[1] || 'GET';
    for (const raw of paths) {
      let p = raw;
      if (!p) continue;
      // 包裹方法把面前缀写在 url 模板里 ⇒ ⇒ 登记路径必须补回前缀，
      // 否则表里的 `/api/memory` 与真发出去的 `/hippocampus/api/memory` 对不上。
      const prefix = name === 'request' ? (wrapper ? wrapper.prefix : null) : (wrapper && wrapper.prefixes.get(name)) || null;
      if (prefix && !p.startsWith(prefix)) p = prefix + p;
      // `at` ＝ 调用点左括号的位置 ⇒ 可达性分析要知道「这一发住在哪个函数里」
      sites.push({ method: method.toUpperCase(), path: normalizeClientPath(p), at: open });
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
// 不带 URL，不重复量。
// ⚠️ 2026-11-29（另刀）：TS 侧**包裹方法**（`this.requestJson(...)`）与
// **fetch 别名**（`const doFetch = opts.fetchImpl ?? fetch`）也已收 ——
// 判据＝「函数体里真的发 `fetch(`/`this.request(` 的那个就是发请求的那个」。
// 仍**看不见**的（如实记，不装绿）：URL 是**构造字段**或住在另一文件
//（shadow_key_sse_transport.dart 的 `url` 由 provider 传入）；**外部域**那一格
// 不在三面账内 ⇒ ⇒ 不登记，但**如实报告**（见下面 externalHostOf）。
// ⚠️ 2026-11-29（另刀）：**第三族客户端** —— 桌面端的 TS 层只是**一半**：
// 真发请求的还有 Tauri 宿主腿（src-tauri/src：provider_manager.rs 的
// brain_* helper 族、external_tools.rs 的 reveal、lib.rs 的 identity_import），
// 它们打的是同一张大脑面。不进分母 ⇒ 「每个调用点都在表里」对宿主腿**是假话**
// （与「分母要自己发现」同一课 —— 桌面端那一格曾被另刀补过，这次补的是 Rust 腿）。
const CLIENT_ROOTS = ['shadow-mobile/lib', 'shadow-desktop/src', 'shadow-desktop/src-tauri/src'];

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
    else if (/\.(dart|ts|tsx|rs)$/.test(entry)) out.push(full);
  }
  return out;
}

/**
 * 发现**所有**真的在发请求的客户端文件（相对仓根）。
 *
 * ⚠️ 判据 = 「这个文件里抽得出调用点」⇒ ⇒ 本地 SQLite / 纯 UI 文件不算。
 */
/** 「发请求的形状」词元表 —— 回答**尺子自己的问题**：这个文件**有没有**请求，
 *  而不是抽取器**能不能**抽出请求。
 *  ⚠️ 用 mask 过滤：注释里的 `fetch(` 不算，否则每份带注释的客户端都被判「看不见」。 */
/** ⚠️ 2026-11-29（另刀）：词元必须带**边界** —— 裸 `dio.` 命中 `audio.play()`
 *  （au**dio.**），裸 `_request` 命中 `_requestHandler`（a2a_client.dart 的委托回调，
 *  它**不发**请求，只是把 transport 递进去）⇒ ⇒ 盲区清单被**假盲**灌水 ⇒
 *  ⇒ 「看不见」的名单本身说谎：读者以为 9 个文件有请求抽不出来，实际其中 3 个
 *  压根没有请求（与「词元表扩一格先查误伤面」同一课 —— 表每一格都要量一次误伤面）。
 *  返回 Map（词元 → 次数）：盲区报告要能说出**是哪一族词元**触发的。 */
const REQUEST_SHAPE_PATTERNS = [
  /(?<![A-Za-z0-9_$])fetch\(/g,
  /(?<![A-Za-z0-9_$])_http\./g,
  /(?<![A-Za-z0-9_$])http\.(?:Request|get|post|put|patch|delete|head)\(/g,
  /(?<![A-Za-z0-9_$])dio\./g,
  /(?<![A-Za-z0-9_$])requestJson\(/g,
  // ⚠️ `send(` 要带**接收者**：a2a_client.dart 里 `Future<void> send(...)` 是
  // **本地方法定义**（它把请求递给委托回调），裸 `send(` 会把它当成发请求。
  /(?<![A-Za-z0-9_$])[A-Za-z_$][\w$]*\.send\(/g,
  /XMLHttpRequest/g,
  /(?<![A-Za-z0-9_$])_request\(/g,
  // ⚠️ 2026-11-29（另刀）：Rust 宿主腿的形状。接收者**必须带名字** ——
  // 裸 `.get(` 会命中 `vec.get(i)`／`map.get(k)`（它们不发请求）⇒ 盲区名单
  // 被假盲灌水（同一课：词元表每一格都要量一次误伤面）。
  /(?<![A-Za-z0-9_])reqwest::/g,
  /(?<![A-Za-z0-9_])brain_(?:get|head|post|put|delete)\(/g,
  // Rust 的链式写法常**跨行**（`client` 换行再 `.post(&url)`）⇒ 接收者与点之间要有 \s*
  /(?<![A-Za-z0-9_])(?:client|req|request)\s*\.\s*(?:get|post|put|delete|patch|head)\(/g,
];
/** Rust 的 `X.send(` 不是请求形状（见 requestShapeTokens 的注释）⇒ 词元表在 Rust 里
 *  要摘掉这一格；其余语言（Dart／TS）的 `X.send(` 仍是真形状（真现场
 *  shadow_key_sse_transport.dart 的 `_client.send(req)`）。 */
const RUST_SEND_NOT_REQUEST = /\.send\($/;
function requestShapeTokens(text, mask, lang) {
  const seen = new Map();
  for (const re of REQUEST_SHAPE_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (mask[m.index]) continue;
      // ⚠️ 2026-11-29（本刀真撞）：Rust 里 `.send()` **不是**「发一次带 URL 的请求」——
      // reqwest 的 URL 住在 `.get()`／`.post()`（那一格已数过），`.send()` 只是把
      // **已组装的请求**发出去；tungstenite／websocket 的 `send` 发的是**帧**。
      // ⇒ ⇒ 按通用 `X.send(` 词元判，真现场 ws_client.rs（129／262 两处）被列进
      // 「看不见」名单，而那个文件**根本不发 HTTP 请求** ⇒ ⇒ 假盲灌水
      // （同一课：词元表每一格都要量一次误伤面）。
      if (lang === 'rust' && RUST_SEND_NOT_REQUEST.test(m[0])) continue;
      seen.set(m[0], (seen.get(m[0]) || 0) + 1);
    }
  }
  return seen;
}
function shapeTotal(shape) {
  let n = 0;
  for (const c of shape.values()) n += c;
  return n;
}
/** 盲区清单的**分类** —— 同一个「看不见」可以是两种原因：
 *  ① 第一个参数里没有字面量 ⇒ URL 是**运行时值**（CDN 链接／blob／service-worker
 *     透传）⇒ 静态表本来也登记不了 ⇒ 这是尺子结构上的视野边界，不是缺陷；
 *  ② 第一个参数**有字面量**却抽不出 ⇒ 抽取器仍有盲点 ⇒ 那是**真债**。
 *  两者在日志里长得一模一样 ⇒ ⇒ 分开说，否则真债会被「结构性局限」掩住
 *  （与「送到≠生效」「在册≠可达」同族：报告要落在**那一格**的真形状）。 */
const HTTP_METHOD_WORDS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
/** 字面量**是不是路径形状**。
 *  ⚠️ 2026-11-29（本刀真撞）：Rust 宿主腿的真现场 `write.send(Message::Text(msg.into()))`
 *  ＋ `client.send("test message".to_string())`（ws_client.rs:129／:262 —— websocket 帧）
 *  括号里**有字面量**却抽不出 ⇒ ⇒ 按「有字面量却抽不出」判，它被报成「抽取器漏（真债）」；
 *  而那一格是**载荷**不是 URL（reqwest 的 URL 住在 `.get()`／`.post()`，`.send()` 只是
 *  「把已组装好的请求发出去」；tungstenite 的 `send` 发的是帧）⇒ ⇒ **假真债**：
 *  真债名单被灌水，读者会去修一个根本不存在的洞（与「假盲灌水」同一课 ——
 *  每一格判据都要量一次误伤面）。 ⇒ ⇒ 第三格分开说：「字面量是载荷」≠「抽取器漏」。 */
function isPathShaped(s) {
  const t = s.trim();
  return t.startsWith('/') || t.includes('://');
}
function blindShapeSplit(text, lang) {
  // ⚠️ 2026-11-29（另刀）：Rust 的字面量扫描**不能**复用 scanSource（撇号那一格
  // 在 Rust 里是生命周期／字符字面量，见 rustScanSource 的注释）⇒ 语言分家。
  const { mask, literals } = lang === 'rust' ? rustScanSource(text) : scanSource(text);
  const runtime = [];
  const structural = [];
  const payload = [];
  for (const re of REQUEST_SHAPE_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (mask[m.index]) continue;
      if (lang === 'rust' && RUST_SEND_NOT_REQUEST.test(m[0])) continue;  // 见 RUST_SEND_NOT_REQUEST
      let open = m.index;
      while (open < text.length && text[open] !== '(') open++;
      const close = open < text.length ? matchParen(text, open, mask) : -1;
      if (close < 0) { structural.push(m[0]); continue; }
      const arg1End = firstTopLevelComma(text, open + 1, close, mask);
      const arg1Lits = literals.filter((l) => l.start > open && l.start < arg1End);
      // ⚠️ 方法字面量那一格**不是路径**：`http.Request('POST', Uri.parse(url))`
      //（真现场 shadow_key_sse_transport.dart:80）第一个参数是 `'POST'`
      // ⇒ ⇒ 按「括号里有字面量」判会把它报成「抽取器漏」⇒ ⇒ **假真债**。
      // ⇒ ⇒ 路径那一格在第二个参数（与抽取器自己的 `_request('GET','path')` 同一口径）。
      let pathFrom = open + 1;
      let pathTo = arg1End;
      if (arg1Lits.length === 1 && HTTP_METHOD_WORDS.has(arg1Lits[0].content.trim().toUpperCase())) {
        pathFrom = arg1End;
        pathTo = firstTopLevelComma(text, arg1End + 1, close, mask);
      }
      const litsHere = literals.filter((l) => l.start >= pathFrom && l.start < pathTo);
      if (litsHere.some((l) => isPathShaped(l.content))) structural.push(m[0]);
      else if (litsHere.length > 0) payload.push(m[0]);   // 字面量存在，但那一格是载荷
      else runtime.push(m[0]);
    }
  }
  return { runtime, structural, payload };
}

/** 扫客户端树，**同时**交出两件事：
 *  found ＝ 抽取器真看得见（有调用点／有外部域）的文件；
 *  blind ＝ 有发请求的形状、抽取器**一条都抽不出来**的文件。
 *  ⚠️ 2026-11-29（另刀）：视野边界要**写在读数里** —— 「扫过了但看不见」与
 *  「没扫」在日志里长得一模一样；沉默的尺子比判红的尺子更危险。
 *  （blind 不阻断：它是**尺子的盲区清单**，不是客户端的缺陷；但它必须说出来。） */
function scanClientRoots() {
  const found = new Set();
  const blind = [];
  let blindRuntime = 0;
  let blindStructural = 0;
  let blindPayload = 0;
  for (const root of CLIENT_ROOTS) {
    for (const full of walkClientFiles(join(REPO, root))) {
      const rel = full.slice(REPO.length + 1).replace(/\\/g, '/');
      if (isTestClientFile(rel)) continue;
      let sites, ext;
      try {
        ext = [];
        sites = extractCallSites(full, ext);
      } catch (e) {
        continue;
      }
      // ⚠️ 2026-11-29（另刀）：判据不能只看「三面之内」——
      // 一个文件**只**打外部域（天气 API／模型下载镜像）时 sites 是 0，
      // 不发现它 ⇒ ⇒ 外部域那一格**永远进不了报告** ⇒ ⇒ 「不登记」与「没扫」
      // 在日志里长得一模一样（与「判不了要自喊」同族）。
      if (sites.length > 0 || ext.length > 0) { found.add(rel); continue; }
      const text = readFileSync(full, 'utf8');
      const lang = rel.endsWith('.rs') ? 'rust' : rel.endsWith('.dart') ? 'dart' : 'ts';
      const shape = requestShapeTokens(text, (lang === 'rust' ? rustScanSource(text) : scanSource(text)).mask, lang);
      const total = shapeTotal(shape);
      if (total > 0) {
        const split = blindShapeSplit(text, lang);
        const why = split.structural.length > 0
          ? '⚠️ 其中 ' + split.structural.length + ' 处括号里**有字面量**却抽不出 ⇒ 抽取器仍有盲点（真债）'
          : split.payload.length > 0
            ? '其中 ' + split.payload.length + ' 处括号里的字面量是**载荷**（websocket 帧／请求 body），不是 URL ⇒ 词元误伤，不是抽取器漏'
            : 'URL 全是**运行时值**（CDN／blob／透传）⇒ 静态表登记不了（视野边界，不是缺陷）';
        blind.push(rel + '  (' + total + ' 处抽不出来：' +
          [...shape.keys()].sort().join('、') + ' —— ' + why + ')');
        blindRuntime += split.runtime.length;
        blindStructural += split.structural.length;
        blindPayload += split.payload.length;
      }
    }
  }
  return { found: [...found].sort(), blind, blindRuntime, blindStructural, blindPayload };
}

function discoverClientFiles() {
  return scanClientRoots().found;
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
  // ⚠️ 2026-11-29（另刀）：**大脑自己注册的那几格也在同一张面上**。
  // 客户端打 `/model/defaults`（GET/PUT），这条路由住在**大脑**的
  // `encephalon/src/surface.rs`（`model_defaults_router` merge），不在端脑仓
  // ⇒ ⇒ 三面账的服务端侧只解析端脑仓 ⇒ ⇒ 那四条调用点被判 `missing`
  // ⇒ ⇒ 「服务端没有对应面」是**尺子视野**造成的假缺口（与「判据源搬家、
  // 闸没搬家」同族：端脑面只是**一张 router**，注册者不止端脑仓）。
  // 读不到大脑仓 ⇒ 不装绿，**自报盲区**（那一格没量到 ≠ 那一格没有）。
  let brainRoutes = null;
  if (existsSync(join(opts.encephalon, 'src'))) {
    brainRoutes = new Set();
    for (const f of walkRs(join(opts.encephalon, 'src'))) {
      for (const r of routesIn(f)) brainRoutes.add(r.method + ' ' + normalizeRoutePath(r.path));
    }
    for (const k of brainRoutes) telencephalon.add(k);
  }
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
    brain: brainRoutes, // null ⇒ 大脑仓不在位 ⇒ 那一格没量到（要自报，不装绿）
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

  // ⚠️ 2026-11-29（另刀）：钉住「真调用点不写 `fetch(`」这一族 ——
  // 桌面端三个客户端（documentsClient／agui／a2ui／brainProbe）发请求的方式是
  // ❶ 包裹方法 `this.requestJson('/api/documents', …)`（面前缀写在包裹体里）
  // ❷ 注入的 fetch 别名 `const doFetch = opts.fetchImpl ?? fetch;`
  // ❸ 路径住在**同文件 helper 的 return**（含三元分支）
  // ⇒ ⇒ 只认字面 `fetch(` ⇒ ⇒ **整个客户端的调用面看不见**，而闸照样全绿
  //（与「尺子看不见比尺子判红更危险」同族）。
  const wrapperSnippet = [
    'class C {',
    '  private async requestJson<T>(',
    '    endpoint: string,',
    '    init: { method?: string } = {},',
    '  ): Promise<T> {',
    '    const url = ' + BT + D + '{this.getBaseUrl()}/hippocampus' + D + '{endpoint}' + BT + ';',
    "    return fetch(url, { method: init.method ?? 'GET' });",
    '  }',
    "  async a() { return this.requestJson('/api/documents', { method: 'POST' }); }",
    '  async b() { return this.requestJson(' + BT + D + '{tenant}/api/documents/' + D + '{id}' + BT + ', {}); }',
    '}',
  ].join(String.fromCharCode(10));
  const wrapperExt = [];
  const wrapperSites = extractTsCallSites(wrapperSnippet, wrapperExt);
  check('TS 包裹方法（requestJson）：调用点抽得出（恰好两条）', wrapperSites.length === 2);
  check('TS 包裹方法：面前缀补回（不是蒸发）', wrapperSites.some((s) => s.method === 'POST' && s.path === '/hippocampus/api/documents'));
  check('TS 包裹方法：带插值的调用点也补前缀', wrapperSites.some((s) => s.method === 'GET' && s.path === '/hippocampus/api/documents/{param}'));
  check('TS 包裹方法：包裹体里的 fetch 不造伪调用点', !wrapperSites.some((s) => s.path === '/hippocampus/{param}'));

  const aliasSnippet = [
    'class C {',
    '  async run(opts: { fetchImpl?: typeof fetch }) {',
    '    const doFetch = opts.fetchImpl ?? fetch;',
    "    return doFetch('http://127.0.0.1:60080/api/flows', { method: 'POST' });",
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const aliasSites = extractTsCallSites(aliasSnippet);
  check('TS fetch 别名：调用点抽得出', aliasSites.some((s) => s.method === 'POST' && s.path === '/api/flows'));
  check('TS fetch 别名：别名定义行本身不算调用点', aliasSites.length === 1);

  const helperSnippet = [
    'function pathFor(id: string, kind: string) {',
    '  return id ? ' + BT + D + '{id}/api/a' + BT + ' : ' + BT + '/api/b/' + D + '{kind}' + BT + ';',
    '}',
    "const url = pathFor(x, 'y');",
    'fetch(url);',
  ].join(String.fromCharCode(10));
  const helperSites = extractTsCallSites(helperSnippet);
  check('TS helper 三元：两条分支各自一条真路径', helperSites.length === 2 && helperSites.some((s) => s.path === '/api/b/{param}'));
  check('TS helper 三元：不拼成一条根本不存在的 URL', !helperSites.some((s) => s.path.indexOf('/api/a') >= 0 && s.path.indexOf('/api/b') >= 0));

  const querySnippet = [
    "fetch('/api/tasks?tenantId=' + t);",
    'fetch(' + BT + '/api/tasks' + D + '{query}' + BT + ');',
  ].join(String.fromCharCode(10));
  const querySites = extractTsCallSites(querySnippet);
  check('TS 查询尾巴：拼接不造出带 query 的假路径', querySites.some((s) => s.path === '/api/tasks') && !querySites.some((s) => s.path.indexOf('?') >= 0));

  // ⚠️ 2026-11-29（另刀）：**可达**这一格 —— 桌面端确有「这一发打的是外部域」的调用点
  //（下载镜像 huggingface.co／天气 API）。它们不在端脑／海马体／neuron 三面账内，
  // ⇒ ⇒ 造一条假登记比看不见更坏；判据＝**如实报告**，不登记、不阻断。
  const extSnippet = [
    "const MIRROR = 'https://hf-mirror.com';",
    "const BASE = 'http://127.0.0.1:60080';",
    'const envBase = process.env.BRAIN_URL;',
    'fetch(' + BT + D + '{MIRROR}/resolve/main/x.gguf' + BT + ');',
    'fetch(' + BT + D + '{BASE}/api/abc' + BT + ');',
    'fetch(' + BT + D + '{envBase}/api/def' + BT + ');',
  ].join(String.fromCharCode(10));
  const extSites = [];
  const extOut = [];
  const extReported = extractTsCallSites(extSnippet, extOut);
  check('外部域：字面外部 base ⇒ 不造登记（同文件另两条仍登记）', extReported.length === 2 && !extReported.some((s) => s.path.indexOf('resolve') >= 0));
  check('外部域：外部 base ⇒ 如实报告 1 条', extOut.length === 1 && extOut[0].indexOf('hf-mirror.com') >= 0);
  check('回环 base ⇒ 仍在三面之内（不误判成外部）', extReported.some((s) => s.path === '/api/abc'));
  check('base 住在运行期配置 ⇒ 判不出 ⇒ 不凭空扣「外部」帽子', extReported.some((s) => s.path === '/api/def') && !extOut.some((e) => e.indexOf('envBase') >= 0));

  const dartExtSnippet = [
    'class C {',
    "  static const kWeatherBase = 'https://api.open-meteo.com';",
    '  Future<void> go() async {',
    '    final uri = Uri.parse(kWeatherBase).replace(',
    "      path: '/v1/forecast',",
    '      queryParameters: { latitude: 1 },',
    '    );',
    '    await _http.get(uri).timeout(Duration(seconds: 5));',
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const dartExt = [];
  const dartOut = [];
  const dartReported = extractDartCallSites(dartExtSnippet, dartOut);
  check('Dart Uri.parse(<const 域名>)：不凭空造调用点（此前抓到 queryParameters 的键）', dartReported.length === 0);
  check('Dart Uri.parse(<const 域名>)：外部域如实报告', dartOut.length === 1 && dartOut[0].indexOf('api.open-meteo.com') >= 0);

  // ⚠️ 2026-11-29（另刀）：钉住「**插值里的 host 前缀**」这一格 —— 真形状
  //   reminder_inbox.dart:143  Uri.parse('${baseUrl()}/api/telencephalon/notifications')
  //   :144  _http.get(uri, headers: headers())
  // 旧判据的剥前缀正则写坏（`(?:\(\s*))` 把括号组**闭合**成匹配错位的那一枚括号）
  // ⇒ ⇒ `${baseUrl()}/…` 这一族**整条失明** ⇒ ⇒ 两条真调用点**凭空消失**，
  //    表看起来像「客户端没改」（与「尺子看不见比尺子判红更危险」同族）。
  const interpSnippet = [
    'class C {',
    '  Future<void> a() async {',
    "    final uri = Uri.parse('${baseUrl()}/api/telencephalon/notifications');",
    "    final r = await _http.get(uri, headers: _headers());",
    "    final uri2 = Uri.parse('${baseUrl()}/api/telencephalon/notifications/ack');",
    "    await _http.post(uri2, headers: {..._headers(), 'Content-Type': 'application/json'}, body: jsonEncode({'ids': ids}));",
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const interpSites = extractDartCallSites(interpSnippet);
  check('Dart：`${host()}/…` 插值前缀认得（两条真调用点都在）',
    interpSites.length === 2
    && interpSites.some((s) => s.method === 'GET' && s.path === '/api/telencephalon/notifications')
    && interpSites.some((s) => s.method === 'POST' && s.path === '/api/telencephalon/notifications/ack'));
  // **负控**：`${helper(arg)}` 不是 host —— 剥它等于**造**一条根本不存在的路径，
  // 比看不见更坏（判据只认「标识符 + 空括号」这一形状）。
  const interpTrap = extractDartCallSites([
    'class C {',
    '  Future<void> a() async {',
    "    await _http.get('${Uri.encodeComponent(id)}/api/x');",
    '  }',
    '}',
  ].join(String.fromCharCode(10)));
  check('Dart：`${helper(arg)}` 不是 host ⇒ 不剥前缀、不造假路径', interpTrap.length === 0);

  // ⚠️ 2026-11-29（另刀）：钉住「每一跳都要单独认」——真形状 weatherClient.ts：
  //   `private readonly fetchImpl: typeof fetch;` … `await this.fetchImpl(url, { signal })`
  //   而调用点写的是 `this.fetchJson(url)`（**间接**：fetchJson 的体里才碰 fetchImpl）
  // ⇒ ⇒ 只认 `const x = … fetch`（别名）／只认函数体里裸 `fetch(`（包裹）
  // ⇒ ⇒ open-meteo 那两条真请求**永远看不见**。
  // 同一文件的另一格：本仓 TS **不写分号**（ASI）⇒ ⇒ 「右半边直到 `;`」把
  // `const url = `${GEOCODING_BASE}?${params.toString()}`` 的右半边判成**空**
  // ⇒ ⇒ 变量型调用点盲 ——「分隔符不存在」≠「右半边是空」。
  const fieldSnippet = [
    "const GEOCODING_BASE = 'https://geocoding-api.open-meteo.com/v1/search';",
    'class C {',
    '  private readonly fetchImpl: typeof fetch;',
    '  C(opts: { fetchImpl?: typeof fetch }) {',
    '    this.fetchImpl = opts.fetchImpl ?? ((input, init) => fetch(input, init));',
    '  }',
    '  private async fetchJson(url: string) {',
    '    const response = await this.fetchImpl(url, { signal: controller.signal });',
    '    return response.json();',
    '  }',
    '  async a() {',
    '    const params = new URLSearchParams({ q: name });',
    '    const url = ' + BT + D + '{GEOCODING_BASE}?' + D + '{params.toString()}' + BT,
    '    return this.fetchJson(url);',
    '  }',
    '}',
  ].join(String.fromCharCode(10));
  const fieldExt = [];
  const fieldSites = extractTsCallSites(fieldSnippet, fieldExt);
  check('TS 字段型别名（`x: typeof fetch`）＋间接包裹 ⇒ 调用点够得着',
    fieldExt.length >= 1 && !fieldSites.some((s) => s.path.indexOf('search') >= 0));
  check('TS：ASI（无分号）变量右半边解析得出 ⇒ 外部域报告是**真 URL**（不是只剩尾巴）',
    fieldExt.some((e) => e === 'geocoding-api.open-meteo.com https://geocoding-api.open-meteo.com/v1/search?{param}'));
  check('TS：外部域那一格不造登记（三面之内仍 0 条）', fieldSites.length === 0);

  // ⚠️ 2026-11-29（另刀）：**尺子自己的视野**要进读数 —— 「扫过了但看不见」与
  // 「没扫」在日志里长得一模一样；沉默的尺子比判红的尺子更危险。
  const shapeOnly = [
    'class C {',
    "  // await fetch('/api/x') —— 只是注释",
    '  void y() {}',
    '}',
  ].join(String.fromCharCode(10));
  check('盲区词元表：注释里的 fetch( 不算（否则每份带注释的客户端都被判「看不见」）',
    shapeTotal(requestShapeTokens(shapeOnly, scanSource(shapeOnly).mask)) === 0);
  // ⚠️ 2026-11-29（另刀）：词元**边界** —— 真现场里 tts.ts 的 8 处「发请求的形状」
  // 全部来自 `audio.play()`（au**dio.**），a2a_client.dart 的 5 处全部来自
  // `_requestHandler`（委托回调 —— 它**不发**请求，只把 transport 递进去）
  // ⇒ ⇒ 盲区名单被**假盲**灌水：读者以为 9 个文件抽不出来，其中 3 个压根没有请求。
  const boundaryTrap = [
    'class A {',
    '  DelegateCallback? _requestHandler;',
    '  void p() { audio.play(); audio.pause(); }',
    '  void q() { this._requestHandler = h; }',
    '  Future<void> send(A2AMessage m) async { await send(m); }',
    '}',
  ].join(String.fromCharCode(10));
  check('盲区词元表：`audio.play()`／`_requestHandler`／裸 `send(` 不是请求（假盲归零）',
    shapeTotal(requestShapeTokens(boundaryTrap, scanSource(boundaryTrap).mask)) === 0);
  check('盲区词元表：带接收者的 `_client.send(` 仍算形状（边界不是一刀切）',
    shapeTotal(requestShapeTokens('await _client.send(req);', [0]) ) === 1);
  const boundaryReal = [
    "  final r = await _http.get(Uri.parse('$baseUrl/api/x'));",
    '  const resp = await fetch(url);',
    '  await dio.post(path, data: body);',
  ].join(String.fromCharCode(10));
  check('盲区词元表：真形状仍被数到（_http.／fetch(／dio. 三族恰好 3 处）',
    shapeTotal(requestShapeTokens(boundaryReal, scanSource(boundaryReal).mask)) === 3);
  // 盲区**分类**那一格：「看不见」可以是视野边界，也可以是抽取器漏 —— 两格分开钉。
  const runtimeUrl = 'final r = await _http.get(Uri.parse(url));\nawait _client.send(req, body);';
  const rtSplit = blindShapeSplit(runtimeUrl);
  check('盲区分类：第一个参数是**变量** ⇒ 归「运行时值」（2 处），不误判成抽取器漏',
    rtSplit.runtime.length === 2 && rtSplit.structural.length === 0);
  const litUrl = "await client.send('/api/telemetry', body);";
  const stSplit = blindShapeSplit(litUrl);
  check('盲区分类：第一个参数**有字面量**却抽不出 ⇒ 归「抽取器漏」（真债，不掩成视野边界）',
    stSplit.structural.length === 1 && stSplit.runtime.length === 0);
  // 负控：方法字面量不是路径（真现场 `http.Request('POST', Uri.parse(url))`）。
  const methodWord = "final r = await http.Request('POST', Uri.parse(url));";
  const mwSplit = blindShapeSplit(methodWord);
  check('盲区分类：`Request(\'POST\', Uri.parse(url))` 的 \'POST\' 不是路径 ⇒ 归运行时值，不误报真债',
    mwSplit.runtime.length === 1 && mwSplit.structural.length === 0);
  const roots = scanClientRoots();
  check('尺子视野：假盲不进名单（tts.ts 的 `audio.`／a2a_client 的委托回调）',
    !roots.blind.some((b) => b.startsWith('shadow-desktop/src/lib/tts.ts')) &&
    !roots.blind.some((b) => b.startsWith('shadow-mobile/lib/agents/a2a/a2a_client.dart')));
  check('尺子视野：抽得出的文件不进盲区名单（reminder_inbox 已修）',
    !roots.blind.some((b) => b.startsWith('shadow-mobile/lib/services/reminder_inbox.dart')));
  check('尺子视野：盲区名单不是恒零（读数有负控）', roots.blind.length > 0);

  // ⚠️ 2026-11-29（另刀）：**第三族客户端**（Tauri Rust 宿主腿 shadow-desktop/src-tauri/src）
  // 进分母 ⇒ 尺子要有 Rust 自己的夹具 —— 通用扫描器在 Rust 里**结构性**失明：
  // 撇号是生命周期／字符字面量，测试区住在**同一个文件**里（#[cfg(test)]），
  // `.get(` 是 HashMap 的日常方法。每一格都要钉一次，否则宿主腿的 9 条调用点
  // 要么看不见、要么被吞（与「判不了要自喊」同族：分母的来源必须可验证）。
  const RNL = String.fromCharCode(10);
  const rustSrc = [
    'fn brain_get(base: &str, path: &str) -> String { String::new() }',   // 定义 ≠ 调用点
    'async fn sync() -> Result<()> {',
    '  let client = reqwest::Client::new();',
    '  let url = format!("http://{}/models/providers/{}", DEFAULT_ADDR, id);',
    '  client',
    '    .get(&url)',
    '    .send()',
    '    .await?;',
    '  brain_post(brain_base(), "/models/providers/preview", body);',
    '  brain_put(brain_base(), format!("/models/providers/{}", id), body);',
    '  let map = HashMap::new();',
    '  let k = map.get("key");',
    '  Ok(())',
    '}',
    '#[cfg(test)]',
    'mod tests {',
    '  #[tokio::test]',
    '  async fn t() {',
    '    let client = reqwest::Client::new();',
    '    client.get(format!("http://{}/shadow/v1/identity", DEFAULT_ADDR)).await.unwrap();',
    '  }',
    '}',
  ].join(RNL);
  const rustExt = [];
  const rustSites = extractRustCallSites(rustSrc, rustExt);
  check('Rust：helper 族 + 跨行链式（client 换行再 .get(&url)）都抽得出（3 条）', rustSites.length === 3);
  check('Rust：`fn brain_get(…)` 是**定义**，不算调用点（否则分母被定义灌水）',
    !rustSites.some((s) => s.path === '' || s.path === 'base'));
  check('Rust：`{}` 占位符 ⇒ {param}（与 TS ${…}／Dart $name 同一口径）',
    rustSites.filter((s) => s.path === '/models/providers/{param}').length === 2);
  check('Rust：HashMap 的 `map.get("key")` 不是请求（接收者必须是真客户端）',
    rustSites.every((s) => s.path.startsWith('/models')) && !rustSites.some((s) => s.path === 'key'));
  check('Rust：#[cfg(test)] 区里的假端脑调用不进分母（测试区按区间判，isTestClientFile 对 Rust 失效）',
    rustExt.some((e) => e.indexOf('#[cfg(test)]') >= 0) && !rustSites.some((s) => s.path === '/shadow/v1/identity'));

  // 「找**第一个**同名绑定」会把后一次 GET 记成前一条路径 ⇒ 表里登记一条
  // **代码里不存在**的调用点（真现场 lib.rs:848 identity vs :1226 models）。
  const rustNearSrc = [
    'let client = reqwest::Client::new();',
    'let url = format!("http://{}/models/providers", DEFAULT_ADDR);',
    'let url = format!("http://{}/models/providers/{}", DEFAULT_ADDR, id);',
    'client.get(&url).await?;',
  ].join(RNL);
  const nearSites = extractRustCallSites(rustNearSrc, []);
  check('Rust：同名变量取**调用点之前最近**的绑定（取第一个＝登记一条不存在的调用点）',
    nearSites.length === 1 && nearSites[0].path === '/models/providers/{param}');
  const rustCrossFn = [
    'fn other() { let url = format!("http://{}/secret/path", DEFAULT_ADDR); }',
    'fn main() { let client = reqwest::Client::new(); client.get(&url).await?; }',
  ].join(RNL);
  const crossExt = [];
  check('Rust：跨函数的同名变量不许喂调用点（跨函数 ⇒ 如实报「运行时值」）',
    extractRustCallSites(rustCrossFn, crossExt).length === 0 &&
    crossExt.some((e) => e.indexOf('运行时值') >= 0));

  // 撇号那一格的两条真撞：生命周期不遮代码；字符字面量的**闭合位置**取决于转义。
  const rustLifetimeSrc = [
    'let client = reqwest::Client::new();',
    "let st: Arc<'_, AppState> = state.clone();",
    'client.get(format!("http://{}/models/providers", DEFAULT_ADDR)).await?;',
  ].join(RNL);
  check('Rust：生命周期 `Arc<\'_, AppState>` 不是字面量（否则后面的代码被遮成盲区）',
    extractRustCallSites(rustLifetimeSrc, []).length === 1);
  const rustCharExt = [];
  const rustCharSrc = [
    'let client = reqwest::Client::new();',
    "let url = format!(\"{}/v1/models\", api_base.trim_end_matches('/'));",
    'client.get(&url).await?;',
  ].join(RNL);
  check('Rust：字符字面量只遮罩、不进 URL 表（`trim_end_matches(\'/\')` 多遮一格会把括号吞掉 ⇒ 尺子钝）',
    extractRustCallSites(rustCharSrc, rustCharExt).length === 0 &&
    rustCharExt.some((e) => e.indexOf('{}/v1/models') >= 0 && e.indexOf('{}/v1/models/') < 0));
  const rustRawExt = [];
  const rustRawSrc = [
    'let client = reqwest::Client::new();',
    'client.post(format!("http://{}/models/providers/preview", DEFAULT_ADDR), r#"{"path":"/api/inside"}"#).await?;',
  ].join(RNL);
  check('Rust：原始字符串 r#"…"# 是**载荷**，不是路径（raw body 里的 /api/inside 不造调用点）',
    extractRustCallSites(rustRawSrc, rustRawExt).length === 1);
  check('Rust：helper 的路径是运行时值 ⇒ 如实报告，不静默跳过（「没扫」≠「没有」）',
    extractRustCallSites('brain_post(brain_base(), runtime_path.clone(), body);', []).length === 0 &&
    (() => { const e = []; extractRustCallSites('brain_post(brain_base(), runtime_path.clone(), body);', e); return e.some((x) => x.indexOf('运行时值') >= 0); })());

  // ⚠️ 2026-11-29（本刀真撞）：Rust 的 `X.send(` **不是**请求形状（reqwest 的 URL 住在
  // `.get()`／`.post()`；tungstenite 的 `send` 发的是 websocket 帧）⇒ 真现场
  // ws_client.rs 被列进「看不见」名单，而那个文件**根本不发 HTTP 请求** ⇒ 假盲灌水。
  const rustSendSrc = 'write.send(Message::Text(msg.into()));' + RNL + 'client.get(&url).await?;';
  check('盲区词元表：Rust 里 `write.send(` 不算请求形状（只数 .get/.post 那一格）',
    shapeTotal(requestShapeTokens(rustSendSrc, rustScanSource(rustSendSrc).mask, 'rust')) === 1);
  check('盲区词元表：Dart 的 `_client.send(` 仍算形状（摘格只针对 Rust，不一刀切）',
    shapeTotal(requestShapeTokens('_client.send(req);', [0], 'dart')) === 1);
  // 第三格：括号里有字面量，但那一格是**载荷**（帧／body）⇒ 不是抽取器漏。
  const payloadSrc = 'await client.send("ping-event-frame", token);';
  const plSplit = blindShapeSplit(payloadSrc, 'ts');
  check('盲区分类：字面量存在但不是路径形状 ⇒ 归「词元误伤」，不冒充「抽取器漏（真债）」',
    plSplit.payload.length === 1 && plSplit.structural.length === 0 && plSplit.runtime.length === 0);
  check('尺子视野：Rust 宿主腿文件不进盲区名单（ws_client 的 send 是帧，不是请求）',
    !roots.blind.some((b) => b.indexOf('src-tauri/src/ws_client.rs') >= 0));

  // ⚠️ 2026-11-02：钉住「客户端文件是**自己发现**的」——
  // 原来闸只扫表里登记过的文件 ⇒ ⇒ 新写的客户端文件**永远漏报**。
  const discovered = roots.found;   // 同一遍扫描：found／blind 是一次扫描的两格读数
  const groupService = 'shadow-mobile/lib/services/group_service.dart';
  check('客户端文件能被自己发现（不止表里登记的那些）', discovered.length > 2);
  check('移动端 group_service 也在被发现的范围里', discovered.indexOf(groupService) >= 0);
  // ⚠️ 2026-11-29：发现范围扩到桌面端 ⇒ ⇒ 钉住「桌面端客户端真在范围内」
  // （2026-11-02 记的 ≈35 条桌面漏报正是这一格欠账）。
  check('桌面端客户端也在被发现的范围里', discovered.indexOf('shadow-desktop/src/lib/hippocampusClient.ts') >= 0);
  check('桌面端测试文件不算客户端', !discovered.some((f) => f.startsWith('shadow-desktop/src/') && (f.includes('/__tests__/') || f.includes('.test.'))));
  const groupSites = extractCallSites(join(REPO, groupService));
  check('group_service 的调用点抽得出（否则闸看不见它们）', groupSites.length > 0);

  // ⚠️ 2026-11-29（另刀）：`missing` 那一格**分家**的尺子要有牙 ——
  // 「调用点存在」≠「调用点可达」。夹具在**内存里**造现场（不碰共享工作树），
  // 每一格配一道「删掉那一行就应当变色」的变异（同一课：尺子有牙且不误伤）。
  const NL = String.fromCharCode(10);
  function reachFixture(lang, src, url, others) {
    const sc = lang === 'rust' ? rustScanSource(src) : scanSource(src);
    const at = src.indexOf(url);
    const hostFile = lang === 'dart' ? 'a.dart' : lang === 'rust' ? 'a.rs' : 'a.ts';
    const idx = [{ file: hostFile, text: src, mask: sc.mask, lang, isTest: false,
      testRanges: lang === 'rust' ? rustTestRanges(src, sc.mask) : [] }];
    for (const [f, s] of (others || [])) {
      const l = f.endsWith('.dart') ? 'dart' : f.endsWith('.rs') ? 'rust' : 'ts';
      const sc2 = l === 'rust' ? rustScanSource(s) : scanSource(s);
      idx.push({ file: f, text: s, mask: sc2.mask, lang: l, isTest: isTestClientFile(f),
        testRanges: l === 'rust' ? rustTestRanges(s, sc2.mask) : [] });
    }
    return classifyMissing({ method: 'GET', path: url, at }, src, sc.mask, idx, lang, hostFile);
  }
  const dartHost = [
    'class Api {',
    '  Future<void> fetchPeers() async {',
    "    await _http.get(Uri.parse('$baseUrl/api/peers'));",
    '  }',
    '}',
  ].join(NL);
  check('可达性：宿主函数有生产调用方 ⇒ live（不是「判不了」）',
    reachFixture('dart', dartHost + NL + 'void screen() { api.fetchPeers(); }', '/api/peers').bucket === 'live');
  check('可达性：删掉那行调用方 ⇒ dead —— 同一夹具只差一行（尺子有牙）',
    reachFixture('dart', dartHost, '/api/peers').bucket === 'dead');
  check('可达性：调用方只在测试树 ⇒ test-only（既不是 live 也不是 dead）',
    reachFixture('dart', dartHost, '/api/peers', [['shadow-mobile/test/peers_test.dart', 'void t() { api.fetchPeers(); }']]).bucket === 'test-only');
  check('可达性：注释里的同名调用不算调用方（mask 不喂假绿）',
    reachFixture('dart', dartHost + NL + '// api.fetchPeers(); ← 注释', '/api/peers').bucket === 'dead');
  // 宿主形状的四种真现场（每一种都实测过抽不出／误判）：
  check('宿主形状：调用点在 if 块里 ⇒ 宿主是方法名（`if` 不是函数）',
    reachFixture('dart', ['class Api {', '  Future<void> run() async {', '    if (ready) {', "      await _http.get(Uri.parse('$baseUrl/api/x'));", '    }', '  }', '}'].join(NL), '/api/x').host === 'run');
  check('宿主形状：调用点在 try 块里 ⇒ 宿主仍是方法名（`try` 不是函数）',
    reachFixture('dart', ['class Api {', '  Future<void> run() async {', '    try {', "      await _http.get(Uri.parse('$baseUrl/api/y'));", '    } catch (e) { }', '  }', '}'].join(NL), '/api/y').host === 'run');
  check('宿主形状：匿名箭头不吞宿主 —— 往外找到命名函数（`forEach((n) => {…})`）',
    reachFixture('ts', ['async function main() {', "  [1,2].forEach((n) => { fetch('/api/anon' + n); });", '}'].join(NL), '/api/anon').host === 'main');
  check('宿主形状：对象字面量里的函数属性也是宿主（zustand store 的真现场）',
    reachFixture('ts', ['const store = {', '  issue: async (url: string) => {', "    await fetch('/api/cert/issue');", '  },', '};'].join(NL), '/api/cert/issue').host === 'issue');
  check('计数不喂饱自己：接口签名 `issue(url): Promise<void>;` 不算调用方（定义≠使用）',
    reachFixture('ts', ['interface Face {', '  issue(url: string): Promise<void>;', '}', 'const face: Face = {', '  issue: async (url: string) => {', "    await fetch('/api/cert/issue');", '  },', '};'].join(NL), '/api/cert/issue').bucket === 'dead');
  check('计数不喂饱自己：Dart 生成器 `async* {` 的定义行不算调用方（真现场 chatCompletionsStream 曾被判 live）',
    reachFixture('dart', ['class Api {', '  Stream<String> chat({', '    required String text,', '  }) async* {', "    yield _http.get(Uri.parse('$baseUrl/api/chat/completions'));", '  }', '}'].join(NL), '/api/chat/completions').bucket === 'dead');
  check('可达性按语言分家：Dart 里的同名调用不是桌面端 TS 方法的调用方（真现场 exportSession）',
    reachFixture('ts', ['class Client {', '  async exportSession(id: string): Promise<unknown> {', "    await fetch('/api/sessions/export');", '  }', '}'].join(NL), '/api/sessions/export', [['shadow-mobile/lib/widgets/dialog.dart', 'void d() { transfer.exportSession(id); }']]).bucket === 'dead');
  check('判不了要自喊：没有宿主函数（文件顶层的调用）⇒ unknown，不许写成 dead 或 live',
    reachFixture('dart', "final probe = _http.get(Uri.parse('$baseUrl/api/top'));", '/api/top').bucket === 'unknown');
  // 自引用那一格（真现场：group_service 的包装器体内 `_service.createGroup(...)`）：
  const wrapperSrc = [
    'class Wrapper {',
    '  Future<void> createGroup(String pin) async {',
    "    return _inner.createGroup(pin, Uri.parse('$baseUrl/api/group/create'));",
    '  }',
    '}',
  ].join(NL);
  check('计数不喂饱自己：包装器体内对内层客户端的同名委托不算调用方 ⇒ dead（自引用 1 处）',
    (() => {
      const v = reachFixture('dart', wrapperSrc, '/api/group/create');
      return v.bucket === 'dead' && v.self === 1 && v.prod === 0;
    })());
  check('自引用分家：外部调用方 + 体内委托 ⇒ live，生产 1／自引用 1（两个数不许混成一个）',
    (() => {
      const v = reachFixture('dart', wrapperSrc + NL + 'void screen() { wrapper.createGroup("x"); }', '/api/group/create');
      return v.bucket === 'live' && v.prod === 1 && v.self === 1;
    })());

  // 真文件上的锚点（读数来自真树，不是夹具）：
  const realIdx = buildRefIndex().index;
  function reachReal(file, url) {
    const text = readFileSync(join(REPO, file), 'utf8');
    const lang = file.endsWith('.dart') ? 'dart' : file.endsWith('.rs') ? 'rust' : 'ts';
    const sc = lang === 'rust' ? rustScanSource(text) : scanSource(text);
    const sites = extractCallSites(join(REPO, file), []);
    const site = sites.find((x) => x.path === url);
    return classifyMissing(site, text, sc.mask, realIdx, lang, file);
  }
  check('真现场：certificateStore 的 requestCertificate 只有测试调用 ⇒ test-only（不是「真缺口」）',
    reachReal('shadow-desktop/src/stores/certificateStore.ts', '/api/v1/shadow/cert/issue').bucket === 'test-only');
  check('真现场：group_service 的 createGroup 有生产调用方 ⇒ live（用户真打）',
    reachReal('shadow-mobile/lib/services/group_service.dart', '/api/group/create').bucket === 'live');
  check('真现场：createGroup 的「生产调用方 2」里有一格是体内委托 —— 自引用数出来（1）／外部调用方 1',
    (() => {
      const v = reachReal('shadow-mobile/lib/services/group_service.dart', '/api/group/create');
      return v.self === 1 && v.prod === 1;
    })());
  check('真现场：discoveryClient 的 startDiscovery 只有测试调用 ⇒ test-only（六条同族）',
    reachReal('shadow-desktop/src/lib/discoveryClient.ts', '/api/discovery/start').bucket === 'test-only');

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
  const ext = [];
  const sites = extractCallSites(full, ext);
  // ⚠️ 2026-11-29：一个文件的产品调用点为零，**可能**是因为它那一发打的是外部域
  // （天气 API / 下载镜像）—— 那不是「抽取器坏了」。只有「两边都 0」才可疑。
  if (sites.length === 0 && ext.length === 0) {
    console.error('抽出 0 个调用点 —— 抽取器坏了，不是「没有」。');
    process.exit(2);
  }
  console.log(opts.dump + ' ⇒ ' + sites.length + ' 个调用点（三面之内）');
  for (const s of sites) console.log('  ' + s.method + ' ' + s.path);
  if (ext.length) {
    console.log('  —— 外部域调用点 ' + ext.length + ' 条（不在三面账内，如实报告）');
    for (const e of ext) console.log('  ' + e);
  }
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
  const scan = scanClientRoots();
  const files = [...new Set([...rows.map((r) => r.file), ...scan.found])];
  const extracted = new Map();
  const texts = new Map(); // rel → { text, mask }（可达性分析用）
  const externalSites = [];
  let totalSites = 0;
  for (const f of files) {
    const full = join(REPO, f);
    if (!existsSync(full)) {
      console.error('对照表指向的客户端文件不存在: ' + f);
      process.exit(1);
    }
    const ext = [];
    const text = readFileSync(full, 'utf8');
    const lang = f.endsWith('.dart') ? 'dart' : f.endsWith('.rs') ? 'rust' : 'ts';
    const sites = lang === 'dart' ? extractDartCallSites(text, ext)
      : lang === 'rust' ? extractRustCallSites(text, ext)
      : extractTsCallSites(text, ext);
    extracted.set(f, sites);
    texts.set(f, { text, mask: (lang === 'rust' ? rustScanSource(text) : scanSource(text)).mask, lang });
    totalSites += sites.length;
    for (const e of ext) externalSites.push(f + '  ' + e);
  }
  if (totalSites === 0) {
    console.error('客户端解析出 0 个调用点 —— 这不是「全对」，是解析器坏了。');
    process.exit(2);
  }

  // ⚠️ 2026-11-29（另刀）：**可达性分母** ＝ 客户端生产树 ＋ 测试树的全集
  //（不是「表里登记过的文件」——同一课：分母要自己发现，否则「零调用方」
  // 只是「我没扫到»）。测试目录不在位 ⇒ 自报盲区，不许把「没扫」写成「死链」。
  const { index: refIndex, blindTestRoots } = buildRefIndex();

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
  // ⚠️ 2026-11-29（另刀）：`missing` 这一格**分家** —— 「调用点存在」与
  // 「调用点可达」是两格：住在**零生产调用方**的函数里 = 死链；只在测试里
  // 被调 = 测试专用；生产有调用方 = 真缺口（用户真的打）。把三者塞进同一句
  // 「需要产品决定」会让分母说谎（与「送到≠生效」「在册≠可达」同族）。
  const gapLive = [];
  const gapDead = [];
  const gapTestOnly = [];
  const gapUnknown = [];
  for (const r of rows) {
    if (r.status !== 'missing') continue;
    const key = r.method + ' ' + normalizeRoutePath(r.path);
    let found = false;
    for (const face of ['telencephalon', 'hippocampus', 'neuron']) {
      if (universes[face].has(key)) {
        lying.push(r.file + '  ' + r.method + ' ' + r.path + '  ⇒ 表说「没有」，但 ' + face + ' 上有同路径的路由');
        found = true;
        break;
      }
    }
    if (found) continue;
    const sites = extracted.get(r.file) || [];
    const site = sites.find((s) => s.method === r.method && s.path === r.path);
    const t = texts.get(r.file);
    if (!site || !t || site.at === undefined) {
      gapUnknown.push(r.file + '  ' + r.method + ' ' + r.path);
      continue;
    }
    const v = classifyMissing(site, t.text, t.mask, refIndex, t.lang || (r.file.endsWith('.dart') ? 'dart' : 'ts'), r.file);
    const counts = '（生产调用方 ' + v.prod + '／测试 ' + v.test + (v.self > 0 ? '／自引用 ' + v.self + ' 处不算' : '') + '）';
    const line = r.file + '  ' + r.method + ' ' + r.path + (v.host ? '   宿主函数 ' + v.host + ' ' + counts : '   （宿主函数形状抽不出）');
    if (v.bucket === 'live') gapLive.push(line);
    else if (v.bucket === 'test-only') gapTestOnly.push(line);
    else if (v.bucket === 'dead') gapDead.push(line);
    else gapUnknown.push(line);
  }

  const byStatus = {};
  for (const r of rows) byStatus[r.status] = (byStatus[r.status] || 0) + 1;

  console.log('对照表：' + MAP_PATH);
  console.log('  ' + rows.length + ' 条登记 · ' + byStatus.aligned + ' aligned / ' + byStatus.outer + ' outer / ' + byStatus.differs + ' differs / ' + byStatus.missing + ' missing');
  console.log('客户端侧：' + files.length + ' 个文件 · ' + totalSites + ' 个调用点');
  console.log('服务端侧：端脑面 ' + universes.telencephalon.size + ' 条（含大脑注册 ' + (universes.brain ? universes.brain.size : 0) + ' 条） · hippocampus ' + universes.hippocampus.size + ' 条 · neuron ' + universes.neuron.size + ' 条');
  // ⚠️ 2026-11-29（另刀）：「端脑面」不等于「端脑仓」——**大脑（encephalon）自己**
  // 也注册路由（/model/defaults 等），只解析端脑仓 ⇒ 那几条调用点被判 missing
  // ⇒ ⇒ 假缺口。大脑仓不在位时**自喊**，不装绿（与「判不了要自喊」同族）。
  if (!universes.brain) {
    console.log('  ⚠️ 大脑仓不在位（--encephalon） ⇒ 大脑注册的那张面**没量到** ⇒ missing 那一格可能偏大（不阻断，但读数不完整）');
  }

  const problems = [];
  if (unregistered.length) { console.log(''); console.log('❌ 客户端有调用点、但表里没登记：'); for (const p of unregistered) console.log('  ' + p); problems.push('unregistered'); }
  if (stale.length) { console.log(''); console.log('❌ 表里的行客户端已经不打它了（表不许过期）：'); for (const p of stale) console.log('  ' + p); problems.push('stale'); }
  if (wrongServer.length) { console.log(''); console.log('❌ 表里说服务端有、但服务端实际没有：'); for (const p of wrongServer) console.log('  ' + p); problems.push('wrong-server'); }
  if (lying.length) { console.log(''); console.log('❌ 表说「端脑没有」、但端脑其实有同路径的路由（表说谎了）：'); for (const p of lying) console.log('  ' + p); problems.push('lying'); }
  if (gapLive.length || gapDead.length || gapTestOnly.length || gapUnknown.length) {
    console.log('');
    console.log('⚠️ ' + (gapLive.length + gapDead.length + gapTestOnly.length + gapUnknown.length) +
      ' 条调用点在服务端**没有对应面** —— 这一格**分家**（不阻断）：');
    console.log('  「服务端没有面」与「调用点住在哪儿」是两格：住在**零生产调用方**的函数里 = 死链（用户打不到）；' +
      '只在测试里被调 = 测试专用；生产有调用方 = 真缺口（用户真的打）。');
    console.log('  已知盲区（如实记，不阻断）：① 跨端按语言分家，但**同一语言内跨文件的同名函数**仍可能混计；' +
      '② 宿主形状抽不出 ⇒ 归「判不了」，不许猜成「死链」；' +
      '③ 自引用只认「宿主函数自己体内」——宿主体内**嵌套函数**里的同名调用仍可能混计。');
    if (gapLive.length) {
      console.log('  🔴 真缺口（可达，' + gapLive.length + ' 条）：');
      for (const p of gapLive) console.log('    ' + p);
    }
    if (gapDead.length) {
      console.log('  🧨 死链（宿主函数生产零调用方，' + gapDead.length + ' 条）：');
      for (const p of gapDead) console.log('    ' + p);
    }
    if (gapTestOnly.length) {
      console.log('  🧪 只在测试里活（生产打不到，' + gapTestOnly.length + ' 条）：');
      for (const p of gapTestOnly) console.log('    ' + p);
    }
    if (gapUnknown.length) {
      console.log('  ❓ 判不了（宿主形状抽不出／调用点没抓到，' + gapUnknown.length + ' 条）：');
      for (const p of gapUnknown) console.log('    ' + p);
    }
    if (blindTestRoots.length) {
      console.log('  ⚠️ 测试面不在扫描视野（' + blindTestRoots.join('、') + '） ⇒ 上面的「生产/测试」计数偏保守（不阻断）');
    }
  }
  // ⚠️ 2026-11-29（另刀）：「外部域那一发」必须**说出来**，不能静默 ——
  // 不登记是对的（三面账只记端脑／海马体／neuron），但「不登记」与「不报告」
  // 在日志里长得一模一样 ⇒ ⇒ 尺子的视野边界要写在读数里（与「判不了要自喊」同族）。
  if (externalSites.length) {
    console.log('');
    console.log('ℹ 外部域调用点 ' + externalSites.length + ' 条（base 是字面外部域名 ⇒ 不在三面账内，**如实报告**不阻断）：');
    for (const p of externalSites) console.log('  ' + p);
  }
  // ⚠️ 2026-11-29（另刀）：**尺子的视野边界要写在读数里**。
  // 一个文件有发请求的形状、抽取器一条都抽不出来 ⇒ ⇒ 它既不进表也不进报告，
  // 日志里与「这个文件没有请求」逐字同形 ⇒ ⇒ 假绿。自报不阻断，但不许沉默。
  if (scan.blind.length) {
    console.log('');
    console.log('ℹ 抽取器**看不见**的文件 ' + scan.blind.length + ' 个（有发请求的形状、抽不出调用点 ⇒ 尺子的盲区，不阻断）：');
    for (const p of scan.blind) console.log('  ' + p);
    console.log('  盲区分类：运行时值型 ' + scan.blindRuntime + ' 处（静态表登记不了）／' +
      '抽取器漏型 ' + scan.blindStructural + ' 处（真债，要另刀）／' +
      '载荷误伤型 ' + scan.blindPayload + ' 处（括号里的字面量是 body／websocket 帧，不是 URL ⇒ 词元表误伤，不是抽取器漏）');
  }
  console.log('');
  if (problems.length === 0) {
    console.log('✔ 客户端的每个调用点都在表里，表里的每条映射都对得上服务端 ⇒ 没有「静默打错服务」。');
    process.exit(0);
  }
  console.log('⇒ ⇒ 修 scripts/client-endpoint-map.txt（或改客户端），别让表过期。');
  process.exit(1);
}
