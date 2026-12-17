/**
 * 源码里的**字符串字面量**扫描器（Dart / TS 通用）—— 纯函数 · 零 I/O。
 *
 * ## 为什么需要它
 *
 * 「模型看到的那段文字」在两端的**源码形态不一样**：
 *   · 移动端 Dart —— 相邻字面量**隐式**拼接；
 *   · 桌面端 TS   —— 加号**显式**拼接。
 * ⇒ ⇒ 比「源码文本」没有意义（同一句话两种拼法）
 * ⇒ ⇒ 要比就得比**物化之后的那一句**。
 *
 * ⇒ ⇒ 本文件负责：把源码里那些**字面量**扫出来并**物化**成一句。
 *
 * ## 它量的是什么
 *
 * ⚠️ **只量字面量** —— 注释里的字样、字符串里的字样**都不算**
 * ⇒ ⇒ 「注释里提了一句 additionalRules」不能当成「真接上了」
 * ⇒ ⇒ 这是本仓判据的老口径（判据落在**位置上**，不落在字面上）。
 *
 * ## 它不是什么
 *
 * ⚠️ **不是解析器** —— 它不认 Dart/TS 的完整语法，只认四样东西：
 *   行注释、块注释、单双引号字符串、R 前缀的原始字符串。
 * ⇒ ⇒ 够用即可（我们要找的都是「一个字面量从哪开始、到哪结束」）。
 */

/** 解一个转义序列（换行 / 制表 / 反斜杠 / unicode …）。 */
function decodeEscape(s, i) {
  const c = s[i + 1];
  if (c === undefined) return { value: '', next: i + 1 };
  switch (c) {
    case 'n':
      return { value: '\n', next: i + 2 };
    case 't':
      return { value: '\t', next: i + 2 };
    case 'r':
      return { value: '\r', next: i + 2 };
    case 'b':
      return { value: '\b', next: i + 2 };
    case 'f':
      return { value: '\f', next: i + 2 };
    case 'v':
      return { value: '\v', next: i + 2 };
    case '0':
      return { value: '\0', next: i + 2 };
    case 'u': {
      if (s[i + 2] === '{') {
        const end = s.indexOf('}', i + 3);
        const hex = end > 0 ? s.slice(i + 3, end) : '';
        if (/^[0-9a-fA-F]+$/.test(hex)) {
          return { value: String.fromCodePoint(parseInt(hex, 16)), next: end + 1 };
        }
      }
      const hex = s.slice(i + 2, i + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        return { value: String.fromCharCode(parseInt(hex, 16)), next: i + 6 };
      }
      return { value: 'u', next: i + 2 };
    }
    default:
      return { value: c, next: i + 2 };
  }
}

/**
 * 扫一份源码 ⇒ ⇒ { strings, mask }。
 *
 * · strings —— 每个字面量的 { start, end, value }（按出现顺序）；
 * · mask    —— 每个字符的归属（'code' / 'string' / 'comment'）。
 */
export function scanSource(src) {
  const s = String(src ?? '');
  const n = s.length;
  const strings = [];
  const mask = new Array(n).fill('code');
  let i = 0;
  while (i < n) {
    const ch = s[i];
    if (ch === '/' && s[i + 1] === '/') {
      let j = i + 2;
      while (j < n && s[j] !== '\n') j++;
      for (let k = i; k < j; k++) mask[k] = 'comment';
      i = j;
      continue;
    }
    if (ch === '/' && s[i + 1] === '*') {
      let j = i + 2;
      while (j < n && !(s[j] === '*' && s[j + 1] === '/')) j++;
      j = Math.min(j + 2, n);
      for (let k = i; k < j; k++) mask[k] = 'comment';
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      // ⚠️ Dart 的原始字符串前缀（r'...'）—— 反斜杠**不是**转义。
      const isRaw =
        ch === "'" &&
        i > 0 &&
        (s[i - 1] === 'r' || s[i - 1] === 'R') &&
        !/[A-Za-z0-9_$]/.test(i >= 2 ? s[i - 2] : ' ');
      const start = i;
      if (isRaw) mask[i - 1] = 'string';
      i++;
      let value = '';
      while (i < n) {
        const c = s[i];
        if (!isRaw && c === '\\') {
          const esc = decodeEscape(s, i);
          value += esc.value;
          i = esc.next;
          continue;
        }
        if (c === ch) {
          i++;
          break;
        }
        if (!isRaw && c === '\n') break; // 未闭合（不是合法源码）⇒ 到此收口
        value += c;
        i++;
      }
      for (let k = start; k < i; k++) mask[k] = 'string';
      strings.push({ start, end: i, value });
      continue;
    }
    i++;
  }
  return { strings, mask };
}

/** 跳过空白与注释 ⇒ ⇒ 返回下一个**要紧**字符的位置。 */
export function skipTrivia(src, mask, fromIndex) {
  let i = fromIndex;
  while (i < src.length) {
    if (mask[i] === 'comment') {
      i++;
      continue;
    }
    if (mask[i] === 'code' && /\s/u.test(src[i])) {
      i++;
      continue;
    }
    break;
  }
  return i;
}

/** 找第一个**代码位**上匹配给定正则的地方（注释/字符串里的不算）⇒ ⇒ 找不到给 null。 */
export function findCodeMatch(src, mask, re) {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const r = new RegExp(re.source, flags);
  let m;
  while ((m = r.exec(src)) !== null) {
    if (mask[m.index] === 'code') return m;
    if (m.index === r.lastIndex) r.lastIndex += 1;
  }
  return null;
}

/** 找**所有**代码位上匹配给定正则的地方（注释/字符串里的不算）。 */
export function findAllCodeMatches(src, mask, re) {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const r = new RegExp(re.source, flags);
  const out = [];
  let m;
  while ((m = r.exec(src)) !== null) {
    if (mask[m.index] === 'code') out.push(m);
    if (m.index === r.lastIndex) r.lastIndex += 1;
  }
  return out;
}

/** 从 fromIndex 起找**代码位**上的第一个指定字符。 */
export function findCodeChar(src, mask, fromIndex, ch) {
  for (let i = fromIndex; i < src.length; i++) {
    if (src[i] === ch && mask[i] === 'code') return i;
  }
  return -1;
}

/** 配对括号（跳过字符串与注释）⇒ ⇒ 给出配对的收尾位置；找不到给 -1。 */
export function matchBracket(src, mask, openIndex) {
  const open = src[openIndex];
  const close = open === '[' ? ']' : open === '{' ? '}' : ')';
  let depth = 0;
  for (let i = openIndex; i < src.length; i++) {
    if (mask[i] !== 'code') continue;
    const c = src[i];
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** 把 [from, to) 按**顶层**分隔符切开 ⇒ ⇒ 每段的 [start, end) 偏移。 */
export function splitTopLevel(src, mask, from, to, sep) {
  const parts = [];
  let depth = 0;
  let start = from;
  for (let i = from; i < to; i++) {
    if (mask[i] !== 'code') continue;
    const c = src[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === sep && depth === 0) {
      parts.push([start, i]);
      start = i + 1;
    }
  }
  parts.push([start, to]);
  return parts;
}

/** 取一段源码里**所有字面量**（按出现顺序）。 */
export function literalsIn(strings, from, to) {
  const out = [];
  for (const s of strings) {
    if (s.start >= from && s.end <= to) out.push(s);
  }
  return out;
}

/** 物化：把若干个字面量拼成**一句**。 */
export function materialize(literals) {
  return literals.map((l) => l.value).join('');
}

/**
 * 取锚点之后**紧邻**的字面量值（可由加号串起来）。
 *
 * ⚠️ **紧邻**是刻意的 —— 「description 后面**不是**字面量」这一格
 * 正是**组件目录闸**要认的（props 里的 description: z.string().optional()
 * 不是组件描述）⇒ ⇒ 隔着别的代码就不算数。
 */
export function literalValueAfter(src, mask, strings, fromIndex) {
  const i = skipTrivia(src, mask, fromIndex);
  const first = strings.find((s) => s.start === i);
  if (!first) return null;
  let value = first.value;
  let pos = first.end;
  for (;;) {
    const j = skipTrivia(src, mask, pos);
    if (j >= src.length || src[j] !== '+' || mask[j] !== 'code') break;
    const k = skipTrivia(src, mask, j + 1);
    const next = strings.find((s) => s.start === k);
    if (!next) break;
    value += next.value;
    pos = next.end;
  }
  return value;
}

/**
 * 取锚点之后的一段**代码**（字面量与注释被抹白）⇒ ⇒ 取到下一个逗号或右括号为止。
 * ⇒ ⇒ 用来判「这一格真的引用了那个常量吗」。
 */
export function codeSnippetAfter(src, mask, fromIndex, maxLen = 120) {
  const out = [];
  let i = fromIndex;
  while (i < src.length && out.length < maxLen) {
    const c = src[i];
    if (mask[i] === 'comment' || mask[i] === 'string') {
      out.push(' ');
      i++;
      continue;
    }
    if (c === ',' || c === ')') break;
    out.push(c);
    i++;
  }
  return out.join('').replace(/\s+/gu, ' ').trim();
}
