/**
 * 剥注释 —— 把注释**抹成空格**（保留换行 ⇒ 行号不变）⇒ 后面只在「代码」上找模式。
 *
 * ⚠️ 为什么必须剥：源码里**到处是注释**，其中**恰好**写着被查的那些字样
 * （例如 `dev-admin-key` 在注释里出现 4 处、`0.0.0.0` 在注释里出现多处）
 * ⇒ 不剥就是一堆误报 ⇒ 闸门会被当成噪音关掉。
 *
 * ⚠️ **Rust 的块注释可嵌套，TS/Dart 的不可** ⇒ 同一对块注释记号（斜杠星 /
 * 星斜杠）在两种语言里含义不同 ⇒ 这里用 `nested` 参数区分
 * （这个坑本仓已踩过一次，见 AGENTS.md ㊺ 条）。
 *
 * ⚠️ **Rust 的 `'` 不是字符串引号** —— 它是**生命周期**（`&'a str`）。
 * 把 `'` 一律当引号 ⇒ 会从生命周期一路吞到下一个 `'` ⇒ 代码结构被吃乱
 * ⇒ 函数体边界失配 ⇒ 正则在超长片段上反复跑 ⇒ 平方级变慢。
 * ⇒ 只有**真的像字符字面量**（`'x'` / `'\n'`）才当引号。
 *
 * 这个模块是**共享**的：`check-auth-backdoors.mjs`（认证后门闸）与
 * `check-bind-exposure.mjs`（宽绑定闸）共用同一份实现 ——
 * ⚠️ 之前把 `stripComments` 放在认证闸里并 `import` 它 ⇒ **认证闸的
 * `main()` 在导入时被一起执行了**（闸门跑闸门）⇒ ⇒ 抽成独立模块。
 */

/**
 * 拷一份字符串字面量（`'…'`／`"…"`）：内容**原样保留**（转义与换行照抄）。
 * 返回结束后的下标（未闭合 ⇒ 跑到文件尾）。
 */
function copyQuoted(src, start, emit) {
  const n = src.length;
  const quote = src[start];
  emit(quote);
  let i = start + 1;
  while (i < n) {
    if (src[i] === '\\') { emit(src.slice(i, i + 2)); i += 2; continue; }
    emit(src[i] === '\n' ? '\n' : src[i]);
    if (src[i] === quote) return i + 1;
    i++;
  }
  return i;
}

/**
 * 拷一份**模板字符串**（`` `…` ``）：文本段**原样保留**——里面的 `//` 不是注释
 * （真现场 `discoveryClient.ts:80` 的 `` `http://${host}:${port}/health` ``：
 * 旧版不认反引号 ⇒ URL 从 `//` 起被当行注释截断 ⇒ 尺子看见半个 URL，
 * 还说它「不是字面量/模板」——它明明是）。`${…}` 插值段里是**代码**：
 * 注释照旧抹成空格（长度与行数不变），插值里的字符串／嵌套模板递归跳。
 * 返回结束后的下标（未闭合 ⇒ 跑到文件尾）。
 */
function copyTemplate(src, start, emit) {
  const n = src.length;
  emit('`');
  let i = start + 1;
  while (i < n) {
    const ch = src[i];
    if (ch === '\\') { emit(src.slice(i, i + 2)); i += 2; continue; }
    if (ch === '`') { emit('`'); return i + 1; }
    if (ch === '$' && src[i + 1] === '{') {
      emit('${');
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        const c = src[i];
        if (c === '\\') { emit(src.slice(i, i + 2)); i += 2; continue; }
        if (c === "'" || c === '"') { i = copyQuoted(src, i, emit); continue; }
        if (c === '`') { i = copyTemplate(src, i, emit); continue; }
        if (c === '/' && src[i + 1] === '/') {
          while (i < n && src[i] !== '\n') { emit(' '); i++; }
          continue;
        }
        if (c === '/' && src[i + 1] === '*') {
          emit('  '); i += 2;
          while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
            emit(src[i] === '\n' ? '\n' : ' ');
            i++;
          }
          if (i < n) { emit('  '); i += 2; }
          continue;
        }
        if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (depth === 0) { emit('}'); i++; break; }
        }
        emit(c === '\n' ? '\n' : c);
        i++;
      }
      continue;
    }
    emit(ch === '\n' ? '\n' : ch);
    i++;
  }
  return i;
}

/**
 * @param {string} src 源文件内容
 * @param {{nested?: boolean, rust?: boolean}} opts
 *   `nested` = 块注释可嵌套（Rust）；`rust` = 按 Rust 的词法规则处理引号。
 * @returns {string} 注释被抹成空格后的代码（长度与行数不变）
 */
export function stripComments(src, { nested, rust, mobile }) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === '/' && next === '/') {
      while (i < n && src[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      let depth = 1;
      out += '  ';
      i += 2;
      while (i < n && depth > 0) {
        if (nested && src[i] === '/' && src[i + 1] === '*') {
          depth++;
          out += '  ';
          i += 2;
          continue;
        }
        if (src[i] === '*' && src[i + 1] === '/') {
          depth--;
          out += '  ';
          i += 2;
          continue;
        }
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      continue;
    }
    if (ch === 'r' && rust) {
      // ⚠️⚠️ **Rust 的 raw string**（r"..." / r#"..."#）—— 引号**不配对**
      // ⇒ ⇒ 不认识它 ⇒ ⇒ 从第一个 `"` 一路吞到下一个 `"` ⇒ ⇒
      // ⇒ ⇒ **后面所有的引号全部错位** ⇒ ⇒ 注释误判 ＋ 字符串误判
      // ⇒ ⇒ 连带 `stripTestModules` 找错花括号 ⇒ ⇒ **整个测试模块没被抹掉**
      // ⇒ ⇒ 那就是「测试里的假密钥被判成真落盘点」⇒ ⇒ 假红。
      const rawEnd = rawStringEnd(src, i);
      if (rawEnd >= 0) {
        out += src.slice(i, rawEnd);
        i = rawEnd;
        continue;
      }
    }
    if (mobile && ch === '"' && src[i + 1] === '"' && src[i + 2] === '"') {
      // ⚠️ **三引号字符串**（Dart 的 '''…''' ＝ 多行字符串；Kotlin 的 """…""" ＝ 原生字符串）
      //    ⇒ ⇒ 里面的 // 不是注释 ⇒ ⇒ 整段原样拷走。
      out += '"""';
      i += 3;
      while (i < n) {
        if (src[i] === '\\') { out += src.slice(i, i + 2); i += 2; continue; }
        if (src[i] === '"' && src[i + 1] === '"' && src[i + 2] === '"') { out += '"""'; i += 3; break; }
        out += src[i] === '\n' ? '\n' : src[i];
        i++;
      }
      continue;
    }
    if (ch === '"') {
      // 字符串字面量：原样保留，但**跳过**里面的注释符号
      out += ch;
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          out += src.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (src[i] === '"') {
          out += '"';
          i++;
          break;
        }
        out += src[i] === '\n' ? '\n' : src[i];
        i++;
      }
      continue;
    }
    if (ch === '`' && !rust) {
      // ⚠️ **模板字符串那一站**（TS）—— `` `…` `` 里的 `//` 不是注释。
      // 旧版不认反引号 ⇒ 模板里带 `//`（写全 URL 的那族：`` `http://…` ``）
      // 从 `//` 起整行被抹掉 ⇒ 尺子看见半个 URL 还说「不是字面量/模板」；
      // 更坏的是同一行里模板**后面**的代码也被抹掉 ⇒ 那一发**整个**失明。
      // 内容原样保留（`copyTemplate`）；`${…}` 插值里是代码 ⇒ 注释照旧剥。
      // ⚠️ `rust` 时反引号不是字符串记号 ⇒ 不进这一站（Rust 行为逐字不变）。
      i = copyTemplate(src, i, (s) => { out += s; });
      continue;
    }
    if (mobile && ch === "'" && src[i + 1] === "'" && src[i + 2] === "'") {
      // ⚠️ Dart 的 '''…'''（多行字符串）⇒ ⇒ 里面的 // 不是注释。
      out += "'''";
      i += 3;
      while (i < n) {
        if (src[i] === '\\') { out += src.slice(i, i + 2); i += 2; continue; }
        if (src[i] === "'" && src[i + 1] === "'" && src[i + 2] === "'") { out += "'''"; i += 3; break; }
        out += src[i] === '\n' ? '\n' : src[i];
        i++;
      }
      continue;
    }
    if (ch === "'") {
      if (rust) {
        const isChar =
          (src[i + 1] !== undefined && src[i + 2] === "'") ||
          (src[i + 1] === '\\' && src[i + 2] !== undefined);
        if (!isChar) {
          out += "'";
          i++;
          continue;
        }
      }
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          out += src.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          out += quote;
          i++;
          break;
        }
        out += src[i] === '\n' ? '\n' : src[i];
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * 抹掉 `#[cfg(test)]` 块 —— **测试代码不进产物** ⇒ 它里面的字面量
 * **不是**「源码默认值」。
 *
 * ⚠️ 为什么必须做：Rust 的单元测试**住在同一个文件里** ⇒ 闸扫
 * 「源码级宽绑定」时会把测试里的 `parse_bind("0.0.0.0:…")`
 * 这类**调用**算进去 ⇒ ⇒ 假红 ⇒ ⇒ 「闸红了」会被归错因
 * （本仓已踩：synapse `src/net/bind.rs` 的测试让闸多报 5 条 ⇒
 * 「9 条红」一度被说成「14 条红」）。
 *
 * 做法：找到 `#[cfg(...)]`（**内含 test**）之后的第一对花括号，
 * **整块抹成空格**（保留换行 ⇒ 行号不变 ⇒ 报出的行号仍对得上原文件）。
 *
 * ⚠️ 只抹**块**：`#[cfg(test)] let x = …;` 这种没有花括号 ⇒ 不抹
 * （它是行内语句，仍会被正常扫描）。
 */
export function stripTestModules(src) {
  const ranges = [];
  const re = /#\[cfg\(([^)]*)\)\]/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (!/\btest\b/.test(m[1])) continue;
    const open = nextBrace(src, m.index + m[0].length);
    if (open < 0) continue;
    const close = matchBrace(src, open);
    if (close < 0) continue;
    ranges.push([m.index, close + 1]);
    re.lastIndex = close + 1;
  }
  if (ranges.length === 0) return src;
  let out = '';
  let pos = 0;
  for (const [a, b] of ranges) {
    out += src.slice(pos, a);
    out += src.slice(a, b).replace(/[^\n]/g, ' ');
    pos = b;
  }
  return out + src.slice(pos);
}

/**
 * **Rust 的 raw string** 结束位置（`r"..."` / `r#"..."#` / `br"..."`）。
 *
 * @param {string} src 源码
 * @param {number} i  **指向 `r`**（不是引号）
 * @returns {number} 结束后的下标；**不是** raw string ⇒ ⇒ -1
 *
 * ⚠️ **为什么必须有它** —— raw string 里的 `"` **不配对** ⇒ ⇒ 不认识它 ⇒ ⇒
 * 从第一个引号一路吞到下一个引号 ⇒ ⇒ **后面所有引号全部错位** ⇒ ⇒
 * 注释误判 ＋ 字符串误判 ⇒ ⇒ 连带 `stripTestModules` 找错花括号。
 * ⚠️ **字节串**（br"..."）也要认 ⇒ ⇒ `r` 前面那个 `b` 不算标识符字符。
 */
export function rawStringEnd(src, i) {
  const n = src.length;
  let h = i + 1;
  let hashes = 0;
  while (h < n && src[h] === '#') { hashes++; h++; }
  // raw string 的**开始**必须是 `"` ⇒ ⇒ 否则它不是 raw string。
  if (h >= n || src[h] !== '"') return -1;

  // 从那个 `"` 往后找**结束**：`"` ＋ 同样多的 `#`。
  let q = h + 1;
  for (;;) {
    q = src.indexOf('"', q);
    if (q < 0) return -1;
    let c = q + 1;
    let seen = 0;
    while (c < n && src[c] === '#') { seen++; c++; }
    if (seen >= hashes) return c;
    q += 1;
  }
}

/**
 * 跳过字符串字面量（返回它后面的下标）。
 *
 * ⚠️ **raw string 要先判** —— 它的引号不配对 ⇒ ⇒ 按普通串处理 ⇒ ⇒
 * 会一路吞到下一个引号 ⇒ ⇒ 后面全错位。
 */
export function skipString(src, i) {
  const n = src.length;
  // i 指向开头的 `"` ⇒ ⇒ **向前**看是不是 raw string 的引号。
  let h = i - 1;
  let hashes = 0;
  while (h >= 0 && src[h] === '#') { hashes++; h--; }
  if (h >= 0 && src[h] === 'r') {
    // ⚠️ `r` 前面不能是标识符字符（`foo_r"..."` 不是 raw string）。
    let ok = h === 0 || !/[A-Za-z0-9_]/.test(src[h - 1]);
    // ⚠️ **字节串** `br"..."` ⇒ ⇒ `r` 前面那个 `b` 不算标识符字符。
    if (!ok && h >= 2 && src[h - 1] === 'b') {
      ok = h === 2 || !/[A-Za-z0-9_]/.test(src[h - 2]);
    }
    if (ok) {
      const end = rawStringEnd(src, h);
      if (end >= 0) return end;
    }
  }
  i += 1;
  while (i < n) {
    if (src[i] === '\\') { i += 2; continue; }
    if (src[i] === '"') return i + 1;
    i += 1;
  }
  return n;
}

/** 跳过字符字面量**或**生命周期标记（Rust 的 `'` 不是引号 ⇒ 两者要分开）。 */
export function skipCharOrLifetime(src, i) {
  const n = src.length;
  if (src[i + 1] === '\\') {
    let j = i + 2;
    while (j < n) {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === "'") return j + 1;
      j += 1;
    }
    return n;
  }
  if (src[i + 2] === "'") return i + 3;
  return i + 1;
}

/** 从 `from` 起找下一个花括号；先遇到 `;` ⇒ 不是块（返回 -1）。 */
function nextBrace(src, from) {
  const n = src.length;
  let i = from;
  while (i < n) {
    const ch = src[i];
    if (ch === '"') { i = skipString(src, i); continue; }
    if (ch === "'") { i = skipCharOrLifetime(src, i); continue; }
    if (ch === '{') return i;
    if (ch === ';') return -1;
    i += 1;
  }
  return -1;
}

/**
 * 配对（跳过字符串/字符字面量 ⇒ 里面的括号不算）。
 *
 * 支持 `{`/`}`、`(`/`)`、`[`/`]`。
 *
 * ⚠️ **一处实现** —— 公布地址闸与 `stripTestModules` 共用这一份
 * ⇒ ⇒ 别在闸里再抄一份括号扫描器（抄的那份迟早与这份漂）。
 */
export function matchDelim(src, open) {
  const n = src.length;
  const openCh = src[open];
  const closeCh =
    openCh === '{' ? '}' : openCh === '(' ? ')' : openCh === '[' ? ']' : null;
  if (!closeCh) return -1;
  let depth = 0;
  let i = open;
  while (i < n) {
    const ch = src[i];
    if (ch === '"') { i = skipString(src, i); continue; }
    if (ch === "'") { i = skipCharOrLifetime(src, i); continue; }
    if (ch === openCh) { depth += 1; i += 1; continue; }
    if (ch === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
      i += 1;
      continue;
    }
    i += 1;
  }
  return -1;
}

/** 花括号配对（跳过字符串/字符字面量 ⇒ 里面的括号不算）。 */
export function matchBrace(src, open) {
  return matchDelim(src, open);
}

/**
 * 行号换算：给「代码里的偏移」找「原文件里的行号」。
 */
export function makeLineIndex(code) {
  const starts = [0];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '\n') starts.push(i + 1);
  }
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}
/**
 * **位置视图**：逐字符标出「代码 / 注释 / 字符串 / 正则」⇒ ⇒ 判据可以问
 *   「这一格**是代码吗**」。
 *
 * ⚠️ **为什么要有它**（2026-12-03 实测撞到）—— 判据要在源码里找某个
 *   **关键字**（`import`／`from`）⇒ ⇒ 而**注释里**与**字符串里**的同名
 *   字样**不算**：
 *   · **注释** —— 文档注释里那句「用法：import { sibling } from
 *     './lib/sibling-repo.mjs';」被当成**真 import** ⇒ ⇒ 依赖闭包多出
 *     一个**不存在的**路径 ⇒ ⇒ 读不到 ⇒ ⇒ fail-closed；
 *   · **字符串** —— 自检用例把一段**源码文本**当夹具喂进来
 *     （`"import { x } from './lib/x.mjs';"`）⇒ ⇒ 同病第二面。
 *
 * ⚠️ **判据落在「位置」上，不落在「字面」上** —— 真 import 与假 import 的
 *   **唯一区别**是**关键字在不在代码位置**（说明符路径本身是字符串，那是对的）。
 *
 * ⚠️ **为什么它必须自己认正则**（2026-12-03 实测撞到）—— 本文件的
 *   `stripComments` **不需要**认正则（它只抹注释 ⇒ ⇒ 正则里的 `//` 本来就
 *   不该是注释）⇒ ⇒ 但**位置视图**必须认 ⇒ ⇒ 否则正则里的**引号**会被
 *   当成字符串开头 ⇒ ⇒ **后面整片代码被标成「字符串」** ⇒ ⇒ 实测一道闸
 *   51 KB 里只有 3.9 KB 被认成代码 ⇒ ⇒ 真 `process.exit(2)` 被判成「不在
 *   代码位」⇒ ⇒ 凭空多出一条债。
 *   ⇒ ⇒ 所以这里**自己扫正则**（复用 `copyQuoted`／`copyTemplate` 定位
 *   字符串与模板的**真实范围** ⇒ ⇒ 不另写第二份引号扫描）。
 *
 * ⚠️ **四种格子**：`code`（代码）／`comment`（注释）／`string`（字符串与模板
 *   整段，含 `${…}` 插值 ⇒ ⇒ 插值里不可能有声明关键字 ⇒ ⇒ 不丢判据）／
 *   `regex`（正则字面量 ⇒ ⇒ 里面的字样是**模式**，不是调用）。
 */
export function codeMask(src) {
  const text = String(src || '');
  const n = text.length;
  const mask = new Array(n).fill('code');
  if (n === 0) return mask;
  let i = 0;
  while (i < n) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && text[i] !== '\n') { mask[i] = 'comment'; i += 1; }
      continue;
    }
    if (ch === '/' && next === '*') {
      mask[i] = 'comment'; mask[i + 1] = 'comment'; i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) { mask[i] = 'comment'; i += 1; }
      if (i < n) { mask[i] = 'comment'; mask[i + 1] = 'comment'; i += 2; }
      continue;
    }
    // ⚠️ **正则字面量**（在字符串之前判：正则是**代码位**的东西）。
    if (ch === '/' && regexAllowedHere(text, i)) {
      const end = regexEnd(text, i);
      if (end > 0) { for (let k = i; k < end; k++) mask[k] = 'regex'; i = end; continue; }
    }
    if (ch === '"' || ch === "'") {
      const end = copyQuoted(text, i, () => {});
      for (let k = i; k < end; k++) mask[k] = 'string';
      i = end;
      continue;
    }
    if (ch === '`') {
      const end = copyTemplate(text, i, () => {});
      for (let k = i; k < end; k++) mask[k] = 'string';
      i = end;
      continue;
    }
    mask[i] = 'code'; i += 1;
  }
  return mask;
}

/**
 * **`` 行注释族`的位置视图 —— YAML / TOML / PowerShell / Kconfig(.conf)。
 *
 * ⚠️ **为什么要有这一份（2026-12-21 实测撞到）**：`codeMask` 只认 `//` 与**块注释**（C 家族那种）
 *   ⇒ ⇒ YAML／TOML／PowerShell／`.conf` 里的 `` 注释在它眼里**全是「代码位」**
 *   ⇒ ⇒ 那些注释里的字样会被判成**活代码残留**（假红）⇒ ⇒ 尺子误红 ⇒ ⇒ 尺子被关掉。
 *   ⇒ ⇒ 所以另开一份**只多认 `` 行注释**的位置视图（其余口径与 `codeMask` 逐条相同）。
 * ⚠️ `` 的两条口径（YAML／TOML 的真规则）：
 *   ① `` 只在**行首**或**前面是空白**时才是注释（⇒ ⇒ `color:#fff` 里的 `` 是值）；
 *   ② 字符串里的 `` 不是注释（⇒ ⇒ 扫描从左到右，字符串整段吃掉）。
 * ⚠️ **为什么不改 `codeMask` 本身**：它是**共享**实现（认证后门闸／宽绑定闸都用）
 *   ⇒ ⇒ 改默认行为 ⇒ ⇒ 别人的读数会变 ⇒ ⇒ 这里只**加**一份，不动它。
 */
export function hashCodeMask(src) {
  const text = String(src || '');
  const n = text.length;
  const mask = new Array(n).fill('code');
  const mark = (from, to, kind) => {
    for (let k = from; k < to && k < n; k++) mask[k] = kind;
  };
  let i = 0;
  let lineStart = true;
  while (i < n) {
    const ch = text[i];
    if (ch === '\n') { lineStart = true; i += 1; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r') { i += 1; continue; }
    if (ch === '#' && (lineStart || /\s/.test(text[i - 1] || ''))) {
      let j = i;
      while (j < n && text[j] !== '\n') { mask[j] = 'comment'; j += 1; }
      i = j;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      let j = i;
      while (j < n && text[j] !== '\n') { mask[j] = 'comment'; j += 1; }
      i = j;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      let j = i + 2;
      while (j < n && !(text[j] === '*' && text[j + 1] === '/')) { j += 1; }
      const end = Math.min(j + 2, n);
      mark(i, end, 'comment');
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = copyQuoted(text, i, () => {});
      mark(i, end, 'string');
      i = end;
      lineStart = false;
      continue;
    }
    lineStart = false;
    i += 1;
  }
  return mask;
}

/**
 * **Rust 视角**的位置视图 —— 逐字符标出「代码 / 注释 / 字符串」。
 *
 * ⚠️ **为什么 JS 那份（`codeMask`）不能直接用**（2026-12-08 实测撞到）——
 *   ① `codeMask` 按 **JS** 的词法写：`'` 一律当字符串引号 ⇒ ⇒ 而 Rust 的 `'` 是
 *      **生命周期**（`&'a str`）⇒ ⇒ 生命周期后面那一片代码会被标成「字符串」
 *      ⇒ ⇒ 判据在那一段里**什么都看不见** ⇒ ⇒ **假绿**。
 *   ② `codeMask` **不认 Rust 的 raw string**（`r#"…"#`）⇒ ⇒ 它的引号**不配对**
 *      ⇒ ⇒ 从第一个 `"` 一路吞到下一个 `"` ⇒ ⇒ **后面所有引号全部错位**
 *      ⇒ ⇒ 后面整片代码被当成字符串 ⇒ ⇒ 同上。
 *   ⇒ ⇒ 所以 Rust 那一族**必须有自己的位置视图**（本函数）。
 *
 * Rust 与 JS 的差别（本份逐条对上）：
 *   · 块注释**可嵌套**（JS 不可）；
 *   · **raw string**（`r"…"` / `r#"…"#` / `br"…"` / `br#"…"#`）引号**不配对**；
 *   · **字节串**（`b"…"`）；
 *   · `'` 要分开认：**字符字面量**（`'x'` / `'\n'`）是字符串位，**生命周期**
 *     （`&'a str`）是代码位。
 *
 * @param {string} src 源码
 * @returns {string[]} 每格一个记号：'code' / 'comment' / 'string'
 */
export function rustCodeMask(src) {
  const text = String(src || '');
  const n = text.length;
  const mask = new Array(n).fill('code');
  const mark = (from, to, kind) => {
    for (let k = from; k < to && k < n; k++) mask[k] = kind;
  };
  let i = 0;
  while (i < n) {
    const ch = text[i];
    const next = i + 1 < n ? text[i + 1] : undefined;
    if (ch === '/' && next === '/') {
      let j = i;
      while (j < n && text[j] !== '\n') { mask[j] = 'comment'; j += 1; }
      i = j;
      continue;
    }
    if (ch === '/' && next === '*') {
      // ⚠️ **Rust 的块注释可嵌套** ⇒ ⇒ 深度计数。
      let depth = 1;
      mask[i] = 'comment'; mask[i + 1] = 'comment';
      let j = i + 2;
      while (j < n && depth > 0) {
        if (text[j] === '/' && text[j + 1] === '*') {
          depth += 1; mask[j] = 'comment'; mask[j + 1] = 'comment'; j += 2; continue;
        }
        if (text[j] === '*' && text[j + 1] === '/') {
          depth -= 1; mask[j] = 'comment'; mask[j + 1] = 'comment'; j += 2; continue;
        }
        mask[j] = 'comment'; j += 1;
      }
      i = j;
      continue;
    }
    // ⚠️ **raw string 要先认**（它的引号不配对 ⇒ ⇒ 认错就整片错位）。
    if (ch === 'r' || (ch === 'b' && next === 'r')) {
      const rAt = ch === 'r' ? i : i + 1;
      const prev = rAt > 0 ? text[rAt - 1] : undefined;
      const prevOk =
        rAt === 0 ||
        !/[A-Za-z0-9_]/.test(prev) ||
        // `br"…"` —— `b` 不算标识符字符 ⇒ ⇒ 允许。
        (prev === 'b' && (rAt === 1 || !/[A-Za-z0-9_]/.test(text[rAt - 2])));
      if (prevOk) {
        const end = rawStringEnd(text, rAt);
        if (end >= 0) { mark(i, end, 'string'); i = end; continue; }
      }
    }
    if (ch === '"' || (ch === 'b' && next === '"')) {
      const qAt = ch === 'b' ? i + 1 : i;
      const end = skipString(text, qAt);
      mark(i, end, 'string');
      i = end;
      continue;
    }
    if (ch === "'") {
      // ⚠️ **字符字面量 vs 生命周期** —— 只有**真的像字面量**才算字符串位。
      const isChar =
        (next !== undefined && text[i + 2] === "'") ||
        (next === '\\' && text[i + 2] !== undefined);
      if (isChar) {
        const end = skipCharOrLifetime(text, i);
        mark(i, end, 'string');
        i = end;
        continue;
      }
      i += 1; // 生命周期 ⇒ 代码位
      continue;
    }
    i += 1;
  }
  return mask;
}

/**
 * 这里**能不能**是一个正则字面量（`/` 是除号还是正则的开头 ⇒ ⇒ JS 的老歧义）。
 *
 * ⚠️ 判法（保守）：看**前一个有效记号** ——
 *   · 标识符／数字／`)`／`]` ⇒ ⇒ **除号**（除非那个标识符是允许正则的
 *     关键字：return / typeof / case / in / of / instanceof / new / delete /
 *     void / do / else / yield / await / throw）；
 *   · 其余（`=`、`(`、`[`、`{`、`,`、`:`、`;`、运算符…）⇒ ⇒ **正则**。
 */
function regexAllowedHere(text, i) {
  let p = i - 1;
  while (p >= 0 && /\s/.test(text[p])) p -= 1;
  if (p < 0) return true;
  const ch = text[p];
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let s = p;
    while (s >= 0 && /[A-Za-z0-9_$]/.test(text[s])) s -= 1;
    const word = text.slice(s + 1, p + 1);
    return [
      'return', 'typeof', 'case', 'in', 'of', 'instanceof', 'new', 'delete',
      'void', 'do', 'else', 'yield', 'await', 'throw',
    ].includes(word);
  }
  if (ch === ')' || ch === ']') return false;
  if (ch === '*' || ch === '/' || ch === '%') return false;
  return true;
}

/**
 * 正则字面量的**结束**（`/` 之后跟 flags）⇒ ⇒ 找不到就返回 -1（当除号处理）。
 *
 * ⚠️ **正则不能跨行**（JS 语法如此）⇒ ⇒ 遇到换行就放弃 ⇒ ⇒ 这是防误判的
 *   安全阀：把除号误当正则时，代价不至于吞掉整片代码。
 */
function regexEnd(text, i) {
  const n = text.length;
  let k = i + 1;
  let inClass = false;
  while (k < n) {
    const ch = text[k];
    if (ch === '\n') return -1;
    if (ch === '\\') { k += 2; continue; }
    if (inClass) {
      if (ch === ']') inClass = false;
      k += 1;
      continue;
    }
    if (ch === '[') { inClass = true; k += 1; continue; }
    if (ch === '/') {
      k += 1;
      while (k < n && /[a-z]/i.test(text[k])) k += 1;
      return k;
    }
    k += 1;
  }
  return -1;
}
