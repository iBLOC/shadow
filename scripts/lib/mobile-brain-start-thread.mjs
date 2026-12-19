/**
 * 「阻塞 JNI 不许跑在 platform 主线程上」那一族 —— **纯函数**（判据与自检共用一份）。
 * ============================================================================
 *
 * ## 这一族是什么（2026-12-19 真机冷启动取证）
 *
 * 移动端起大脑那一下（`EncephalonRuntime.start` ⇒ `nativeStart`）是**同步** JNI：
 * boot 没完它不回 ⇒ ⇒ 而 MethodChannel 的处理器默认跑在 **platform 主线程**上
 * ⇒ ⇒ 主线程被**占死**（MIX 4 / Android 13 实测：主线程 R 态连续 **9.0 秒**，
 * `am start -W` ⇒ `TotalTime 9251ms`）。
 *
 * ⚠️ 后果是**静默**的：Flutter 一帧都画不出来（没有 traversal、没有 vsync）
 * ⇒ ⇒ 冷启动那整段时间屏幕上只有原生底图那张静态的标 ⇒ ⇒ 等主线程松开时
 * 大脑已经就绪 ⇒ ⇒ 启动动画只在退场里闪一下。**没有任何别的测试会红**
 * ⇒ ⇒ 所以要有这一道闸。
 *
 * ## 判据认的是**形状**（剥掉注释之后量）
 *
 * · 「在不在 IO 线程上」⇒ ⇒ 问的是**花括号祖先链**：这个调用点外层有没有一层
 *   `withContext(Dispatchers.IO) { … }` ⇒ ⇒ 不认关键词（写一行
 *   `// withContext(Dispatchers.IO)` 的注释骗不过）。
 * · 「是不是大脑那一下」⇒ ⇒ `.start(port`／`bootBrainBlocking(` 这几个**调用形状**
 *   ＋ `fun bootBrainBlocking` 这个**成员范围**。
 */
import {
  makeLineIndex,
  skipCharOrLifetime,
  skipString,
  stripComments,
} from './strip-comments.mjs';

/** `withContext(Dispatchers.IO) { … }` 那一层的块头（空白不敏感）。 */
const IO_BLOCK = /withContext\s*\(\s*Dispatchers\.IO\s*\)\s*$/;

/**
 * 全文的 `{`→`}` 配对 —— 跳过字符串/字符字面量（与 `matchBrace` 同一套跳法，
 * 不另抄一份引号扫描器）。
 *
 * @returns {Map<number, number>} 开括号偏移 ⇒ 闭括号偏移
 */
export function bracePairs(code) {
  const pairs = new Map();
  const stack = [];
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (ch === '"') {
      i = skipString(code, i);
      continue;
    }
    if (ch === "'") {
      i = skipCharOrLifetime(code, i);
      continue;
    }
    if (ch === '{') stack.push(i);
    else if (ch === '}' && stack.length > 0) pairs.set(stack.pop(), i);
    i += 1;
  }
  return pairs;
}

/** 开括号 `open` 的「块头」—— 上一个 `;`／`{`／`}` 之后那一段，压掉空白。 */
function headerOf(code, open) {
  let start = open;
  while (start > 0 && !';{}'.includes(code[start - 1])) start--;
  return code.slice(start, open).replace(/\s+/g, ' ').trim();
}

/**
 * 位置 `pos` 的花括号祖先链 —— 每一层开括号的块头，**由内向外**。
 *
 * @param {string} code 已剥注释的代码（偏移与原文一致）
 * @param {Map<number, number>} [pairs] `bracePairs(code)`（调用方复用 ⇒ 不必每次重扫）
 */
export function blockHeaders(code, pos, pairs = bracePairs(code)) {
  const headers = [];
  let limit = pos;
  for (;;) {
    let open = -1;
    for (let i = limit - 1; i >= 0; i--) {
      if (code[i] === '{' && (pairs.get(i) ?? -1) > pos) {
        open = i;
        break;
      }
    }
    if (open < 0) return headers;
    headers.push(headerOf(code, open));
    limit = open;
  }
}

/** `pos` 外层有没有一层 `withContext(Dispatchers.IO) { … }`。 */
export function insideIoDispatch(code, pos, pairs) {
  return blockHeaders(code, pos, pairs).some((h) => IO_BLOCK.test(h));
}

/** 所有 `re` 命中的**位置**。 */
export function allPositions(code, re) {
  const out = [];
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m;
  while ((m = g.exec(code)) !== null) {
    out.push(m.index);
    if (m.index === g.lastIndex) g.lastIndex++;
  }
  return out;
}

/**
 * `when` 分支 `"name" -> { … }` 的范围（找不到 ⇒ null）。
 * `start`／`end` 是那一对花括号的偏移。
 *
 * ⚠️ **必须在 `within`（一段成员文本）里找** —— 真文件里 `"stop"`／`"start"`
 * 有**多条**（TTS 通道、PCM 通道各有自己的 `when`）⇒ ⇒ 全文找第一个
 * ＝ 钉到**别人家**的分支（2026-12-19 实测：K5 红在第 629 行的
 * `ttsManager?.stop()`）。锚点是大脑通道的 setup 成员。
 */
export function whenBranchIn(within, name, offset = 0) {
  const m = new RegExp('"' + name + '"\\s*->\\s*\\{').exec(within);
  if (!m) return null;
  const open = offset + m.index + m[0].length - 1;
  const close = matchClose(within, m.index + m[0].length - 1);
  if (close < 0) return null;
  return { start: open, end: close + offset };
}

/** 成员函数 `fun <name>(` 的范围 —— 到下一个同级成员（四空格缩进）为止。 */
export function memberRange(code, name) {
  const at = code.search(new RegExp('\\bfun\\s+' + name + '\\s*\\('));
  if (at < 0) return null;
  const m =
    /\n {4}(?:@|private |override |internal |protected |public |fun |val |var |companion|inner |class |object )/.exec(
      code.slice(at),
    );
  const end = m ? at + m.index : code.length;
  return { start: at, end, text: code.slice(at, end) };
}

function matchClose(code, open) {
  // 与 `matchBrace` 同一条口径 —— 这里只是把它包成「配对表」的一次查表。
  return bracePairs(code).get(open) ?? -1;
}

/**
 * 判据本体：两份源码 ⇒ 结论。
 *
 * @param {string} kotlin `MainActivity.kt` 全文
 * @param {string} dart `lib/main.dart` 全文
 */
export function judgeBrainStartThread({ kotlin, dart }) {
  const code = stripComments(String(kotlin || ''), {});
  const line = makeLineIndex(code);
  const pairs = bracePairs(code);
  const dartCode = stripComments(String(dart || ''), { mobile: true });
  const checks = [];
  const push = (id, ok, detail, extra = {}) => checks.push({ id, ok, detail, ...extra });

  const host = memberRange(code, 'setupEncephalonRuntimeChannel');
  const anchor = host ? [host.start, host.text] : [0, code];
  const start = whenBranchIn(anchor[1], 'start', anchor[0]);
  const stop = whenBranchIn(anchor[1], 'stop', anchor[0]);
  const infer = whenBranchIn(anchor[1], 'infer', anchor[0]);
  const helper = memberRange(code, 'bootBrainBlocking');
  const missing = [
    !host && 'fun setupEncephalonRuntimeChannel 成员',
    !start && '"start" 分支',
    !stop && '"stop" 分支',
    !infer && '"infer" 分支',
    !helper && 'fun bootBrainBlocking 成员',
  ].filter(Boolean);
  if (missing.length > 0) {
    push(
      'shape',
      false,
      '形状不认识（找不到：' + missing.join('、') + '）⇒ ⇒ 这一格**判不了**（不是「没问题」）',
      { fatal: true },
    );
    return { checks, ok: false, judgeable: false };
  }

  const lines = (at) => at.map((p) => line(p)).join('、');

  // ── K1：`"start"` 分支里，起大脑那一下在 IO 线程上 ──────────────────────
  const bootCalls = allPositions(code, /bootBrainBlocking\s*\(/).filter(
    (p) => !/\bfun\s+$/.test(code.slice(Math.max(0, p - 24), p)),
  );
  const bootOutside = bootCalls.filter((p) => !insideIoDispatch(code, p, pairs));
  const bootInBranch = bootCalls.some((p) => p > start.start && p < start.end);
  push(
    'K1',
    bootCalls.length > 0 && bootInBranch && bootOutside.length === 0,
    bootCalls.length === 0
      ? '找不到 `bootBrainBlocking(` 的调用点'
      : !bootInBranch
        ? '`"start"` 分支不再经 `bootBrainBlocking` 起大脑'
        : bootOutside.length === 0
          ? '`"start"` 分支的起大脑调用外面有 `withContext(Dispatchers.IO)`'
          : '第 ' + lines(bootOutside) + ' 行的 `bootBrainBlocking(` 不在 IO 线程上',
  );

  // ── K2：那个同步函数里**真的**是起大脑那三步 ────────────────────────────
  const parts = [
    ['BuiltinModels.install(', /BuiltinModels\.install\s*\(/],
    ['.start(port', /\.start\s*\(\s*port\b/],
    ['HostSecrets.read(', /HostSecrets\.read\s*\(/],
  ];
  const absent = parts.filter(([, re]) => !re.test(helper.text)).map(([label]) => label);
  push(
    'K2',
    absent.length === 0,
    absent.length === 0
      ? '同步函数里装权重／起大脑／读回钥匙三步都在'
      : '同步函数里缺：' + absent.join('、'),
  );

  // ── K3：同步函数里**不答复**（答复属于主线程）────────────────────────────
  const replies = allPositions(helper.text, /result\.(success|error)\s*\(/);
  push(
    'K3',
    replies.length === 0,
    replies.length === 0
      ? '同步函数里不碰 `result`'
      : '第 ' + lines(replies.map((p) => helper.start + p)) + ' 行在 IO 线程上答复 Dart',
  );

  // ── K4：整份文件里起大脑只有这一处（不许在别处再开一条主线程的路）───────
  const starts = allPositions(code, /\.start\s*\(\s*port\b/);
  const stray = starts.filter((p) => p < helper.start || p >= helper.end);
  push(
    'K4',
    stray.length === 0,
    stray.length === 0
      ? '`.start(port` 只出现在同步函数里'
      : '第 ' + lines(stray) + ' 行在同步函数之外起大脑',
  );

  // ── K5／K6：停大脑、infer 同一条纪律 ─────────────────────────────────────
  const inBranchOnIo = (branch, re) => {
    const at = allPositions(code, re).filter((p) => p > branch.start && p < branch.end);
    return { at, off: at.filter((p) => !insideIoDispatch(code, p, pairs)) };
  };
  const stopCalls = inBranchOnIo(stop, /\.stop\s*\(\s*\)/);
  push(
    'K5',
    stopCalls.at.length > 0 && stopCalls.off.length === 0,
    stopCalls.at.length === 0
      ? '"stop" 分支里找不到 `.stop()`'
      : stopCalls.off.length === 0
        ? '停大脑在 IO 线程上'
        : '第 ' + lines(stopCalls.off) + ' 行的停大脑不在 IO 线程上',
  );
  const inferCalls = inBranchOnIo(
    infer,
    /EncephalonRuntime\.getInstance\(\)\s*\.\s*infer\s*\(/,
  );
  push(
    'K6',
    inferCalls.at.length > 0 && inferCalls.off.length === 0,
    inferCalls.at.length === 0
      ? '"infer" 分支里找不到 `infer(`'
      : inferCalls.off.length === 0
        ? 'infer 在 IO 线程上'
        : '第 ' + lines(inferCalls.off) + ' 行的 infer 不在 IO 线程上',
  );

  // ── K7：Dart 那头 —— `runApp` 在前、`ensureStarted` 在后（别挡住首屏）────
  const runAppAt = dartCode.search(/\brunApp\s*\(/);
  const startedAt = dartCode.search(/\.ensureStarted\s*\(\s*\)/);
  push(
    'K7',
    runAppAt >= 0 && startedAt > runAppAt,
    runAppAt < 0 || startedAt < 0
      ? '`main.dart` 里找不到 `runApp(` 或 `.ensureStarted()`'
      : startedAt > runAppAt
        ? '`runApp` 先于 `ensureStarted`'
        : '`ensureStarted` 排到了 `runApp` 前面',
  );

  return { checks, ok: checks.every((c) => c.ok), judgeable: true };
}
