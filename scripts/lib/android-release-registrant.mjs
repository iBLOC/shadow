#!/usr/bin/env node
/**
 * 「dev 插件被注册进 release 构建」那一族 —— **纯函数**（判据与自检共用一份）。
 * ============================================================================
 *
 * ## 这一族是什么（2026-12-18 真撞）
 *
 * Flutter 工具把插件注册写进**源码树**里那份
 * `android/app/src/main/java/io/flutter/plugins/GeneratedPluginRegistrant.java`
 * （生成物，被 `.gitignore` 挡着）⇒ ⇒ 跑一次 `flutter test` 就会把它**重写**成
 * **含 dev 插件**的样子（`integration_test` 是 dev 依赖）⇒ ⇒ 紧接着的
 * `flutter build apk --release` 去**编这份源码树里的文件** ⇒ ⇒
 * `compileReleaseJavaWithJavac` 报「找不到符号 `dev.flutter.plugins.integration_test`」
 * ⇒ ⇒ **release 构建直接红**。
 *
 * ⚠️ 而 dev 插件的 Android 模块**只在 debug 变体**的 classpath 上
 * ⇒ ⇒ release 变体**编不出**那个类 ⇒ ⇒ 这一格是**必然红**，不是偶发。
 *
 * ## 判据认的是**形状**
 *
 * 每个插件块都自带一行
 * `Log.e(TAG, "Error registering plugin <名字>, …")`
 * ⇒ ⇒ 插件名从**它自己的形状**里读（不靠猜，也不靠人维护名单）⇒ ⇒
 * ⇒ 「是不是 dev 依赖」从 `pubspec.yaml` 的 `dev_dependencies:` 块里读。
 */

/** 从 `pubspec.yaml` 里取出 `dev_dependencies:` 那一块的包名清单。 */
export function devDependencyNames(pubspecText) {
  const lines = String(pubspecText || '').split(/\r?\n/);
  const names = [];
  let inBlock = false;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '');
    const trimmed = line.trim();
    if (!inBlock) {
      if (/^dev_dependencies\s*:\s*$/.test(trimmed)) {
        inBlock = true;
      }
      continue;
    }
    if (trimmed === '') continue;
    // ⚠️ **块结束**：下一个顶格的键（缩进 0 且带冒号）⇒ ⇒ 停。
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*:/.test(raw)) break;
    const m = /^\s{2}([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(line);
    if (m) names.push(m[1]);
  }
  return names;
}

/** 从 registrant 里读出「它注册了哪些插件」（按它自己的 `Log.e` 那行读名字）。 */
export function registeredPluginNames(registrantText) {
  const names = [];
  const re = /Error registering plugin ([^,\s]+),/g;
  let m;
  while ((m = re.exec(String(registrantText || ''))) !== null) {
    names.push(m[1]);
  }
  return names;
}

/** 一块「注册插件」的 try/catch 在文本里的行范围（找不到 ⇒ null）。 */
export function pluginBlockRange(lines, name) {
  const marker = 'Error registering plugin ' + name + ',';
  const hit = lines.findIndex((l) => l.includes(marker));
  if (hit < 0) return null;
  // ⚠ 2026-12-19 真撞：老写法停在「`try {` 的**下一行**」⇒ ⇒ 摘完留下一个
  //    **孤儿 `try {`** ⇒ ⇒ Java 编不过（缺右花括号）⇒ ⇒ 而判定还照样放绿
  //    ⇒ ⇒ **失败长得像成功**。
  let start = hit - 1;
  while (start >= 0) {
    const trimmed = lines[start].trim();
    if (trimmed === 'try {') break;
    // ⚠ 撞到上一块的收尾 ⇒ ⇒ 本块没有 `try {` ⇒ ⇒ 形状不认识（不许瞎删）。
    if (trimmed === '}') return null;
    start--;
  }
  if (start < 0) return null;
  let end = hit;
  while (end < lines.length && lines[end].trim() !== '}') end++;
  if (end >= lines.length) return null;
  return { start, end };
}

/**
 * 把 dev 插件的注册块**摘掉**（幂等）。
 *
 * ⚠️ 摘不掉就**如实说**（`unresolved` 非空）⇒ ⇒ 不许悄悄写出一份半吊子文件。
 */
export function stripDevPluginRegistrations(registrantText, devNames) {
  const dev = new Set(devNames || []);
  const removed = [];
  const unresolved = [];
  const lines = String(registrantText || '').split(/\r?\n/);
  const drop = new Set();
  for (const name of registeredPluginNames(registrantText)) {
    if (!dev.has(name)) continue;
    const range = pluginBlockRange(lines, name);
    if (!range) {
      unresolved.push(name);
      continue;
    }
    for (let i = range.start; i <= range.end; i++) drop.add(i);
    removed.push(name);
  }
  const kept = lines.filter((_, i) => !drop.has(i));
  return {
    text: kept.join('\n'),
    removed,
    unresolved,
  };
}

/**
 * 注册块的**形状**是否配平 —— 「`try {`／`catch`／注册条目」三者对得上。
 *
 * ⚠ 为什么要有这一格（2026-12-19 真撞）：`--fix` 摘块摘坏了 ⇒ ⇒ 文件里留下
 * 一个**孤儿 `try {`** ⇒ ⇒ Java 编不过 ⇒ ⇒ 而**判定只看「有没有 dev 插件」**
 * ⇒ ⇒ **照样放绿** ⇒ ⇒ 到出包那一刻才炸。
 * ⇒ ⇒ 这一格让「形状坏了」在**判定层**就红。
 */
export function registrantShapeIssues(registrantText) {
  const text = String(registrantText || '');
  const lines = text.split(/\r?\n/);
  const tries = lines.filter((l) => l.trim() === 'try {').length;
  const catches = lines.filter((l) => l.trim().startsWith('} catch (')).length;
  const registered = registeredPluginNames(text).length;
  const issues = [];
  if (tries !== catches) {
    issues.push('`try {`(' + tries + ') 与 `catch`(' + catches + ') 不配平');
  }
  if (tries !== registered) {
    issues.push('`try {`(' + tries + ') 与注册条目(' + registered + ') 不配平');
  }
  return issues;
}
/** 判据本体：两份文本 ⇒ 结论。 */
export function judgeRegistrant({ registrantText, pubspecText }) {
  const devNames = devDependencyNames(pubspecText);
  const registered = registeredPluginNames(registrantText);
  const dev = new Set(devNames);
  const devRegistered = registered.filter((n) => dev.has(n));
  const shapeIssues = registrantShapeIssues(registrantText);
  return {
    ok: devRegistered.length === 0 && shapeIssues.length === 0,
    devNames,
    registered,
    devRegistered,
    shapeIssues,
  };
}