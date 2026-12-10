#!/usr/bin/env node
/**
 * 「移动端 OpenUI Lang 产物」闸 —— 官方那一族进包的**字节**与**边界**
 * ============================================================================
 *
 * ## 它钉什么
 *
 * ⚠️ 移动端的 OpenUI Lang 走的是**路线②**：官方 `@openuidev/react-lang` ＋
 *   `@openuidev/lang-core` 1.3.0 **在 WebView 里跑**（官方没有 Dart 绑定）
 *   ⇒ ⇒ 那份 TS 运行时**被打包成静态资源**（`shadow-mobile/assets/openui/`）
 *   ⇒ ⇒ Dart 侧 `rootBundle.loadString` 取出来 ⇒ ⇒ 内联进 HTML ⇒ ⇒
 *   WebView 里零外部请求。
 *
 * ⇒ ⇒ 于是**产物本身**成了一个新的攻击面 ＋ 一个新的漂移面：
 *   · **攻击面**：产物里混进一个 Node 内建（`require("fs")`）⇒ ⇒ 在 WebView
 *     里炸 ⇒ ⇒ 或者混进一个 CDN ⇒ ⇒ 内网／离线环境里那一拉必然失败 ⇒ ⇒
 *     「面没画出来」会**长得像「模型没产出程序」**。
 *   · **漂移面**：改了 TS 源码却没重打包 ⇒ ⇒ 进 APK 的还是旧字节 ⇒ ⇒
 *     协议漂了**没人知道**；产物被**手改** ⇒ ⇒ 同样没人知道。
 *
 * ## 七条
 *
 *   R1 **零 Node 内建** —— 产物（bundle）里**不许**出现 Node 内建模块的
 *      require/import 形状，也**不许**出现 `__dirname`／`__filename`／
 *      `process.binding(`。
 *      ⚠️ 判据**按模块名精确匹配**（不是子串）⇒ ⇒ `openssl-probe` 那种
 *      「名字里有 openssl」的包**不会**被误判。
 *   R2 **零 CDN / 零外部资源** —— 三个运行期文件里**不许**出现 jsdelivr／
 *      unpkg／cdnjs／esm.sh／skypack；`index.html` 里**每一个** `src=`／
 *      `href=` 都**必须**是相对本地路径（不许有协议头、不许有 `//`）。
 *   R3 **版本钉死** —— 官方两枚**必须**是 1.3.0（manifest ＋ package.json
 *      两处都要），不许漂。
 *   R4 **产物是最新的** —— manifest 里逐字记的**源哈希**必须与当前源码
 *      一致（改了源码没重打包 ⇒ ⇒ 红）；**产物哈希**必须与产物一致
 *      （手改产物 ⇒ ⇒ 红）；字节数也要对得上。
 *   R5 **运行期静态资源齐全** —— `assets/openui/` 里那五份**必须都在**；
 *      `index.html`／`openui.css` 两份**必须与源逐字一致**（Dart 侧读的是
 *      assets 里那一份 ⇒ ⇒ 不一致 ⇒ ⇒ 改的是源、跑的是另一份）。
 *   R6 **提示词那一段只有一处** —— 官方提示词与「这一轮要附的那一段」
 *      由**官方生成器**出（`web/openui_lang/program.ts`）⇒ ⇒ 落成产物里的
 *      `openui.prompt.json` ⇒ ⇒ Dart 侧**只读** ⇒ ⇒ **不许**在 Dart 侧
 *      再抄一份（抄了 ⇒ ⇒ 两份漂 ⇒ ⇒ 测出来的产线率**不是**生产那个数）。
 *   R7 **与 A2UI 那一路互不污染** —— OpenUI 那一族**零** A2UI 引用；
 *      A2UI 那一族**零** OpenUI 引用 ⇒ ⇒ 两条路**没有共享可变状态**。
 *
 * ## 用法
 *
 *   node scripts/check-openui-lang-bundle.mjs              # 判
 *   node scripts/check-openui-lang-bundle.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 7;

/** 产物目录（相对仓根）。 */
const ASSETS_DIR = 'shadow-mobile/assets/openui';
/** 源目录（相对仓根）。 */
const SRC_DIR = 'shadow-mobile/web/openui_lang';

/** 官方包的版本 —— 钉死（不许漂）。 */
const OFFICIAL_VERSIONS = {
  '@openuidev/lang-core': '1.3.0',
  '@openuidev/react-lang': '1.3.0',
};

/** Node 内建模块名（**精确匹配** ⇒ ⇒ 「名字里含 fs」的包不会被误判）。 */
const NODE_BUILTINS = [
  'assert', 'buffer', 'child_process', 'cluster', 'console', 'constants',
  'crypto', 'dgram', 'diagnostics_channel', 'dns', 'domain', 'events',
  'fs', 'http', 'http2', 'https', 'inspector', 'module', 'net', 'os',
  'path', 'perf_hooks', 'process', 'punycode', 'querystring', 'readline',
  'repl', 'stream', 'string_decoder', 'sys', 'timers', 'tls', 'trace_events',
  'tty', 'url', 'util', 'v8', 'vm', 'worker_threads', 'zlib',
];

/** CDN 域名（**不许**出现在运行期文件里）。 */
const CDN_HOSTS = [
  'cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'esm.sh',
  'skypack.dev', 'cdn.skypack.dev', 'ga.jspm.io',
];

export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

export function sha256(src) {
  return createHash('sha256').update(src).digest('hex');
}

/**
 * 产物里的 Node 内建引用 —— **按模块名精确匹配**。
 *
 * ⚠️ **不许用子串**（`openssl-probe` 那种「名字里含 fs」的包会被误伤）
 * ⇒ ⇒ 只认「require/import 后面紧跟那个模块名」这一种形状。
 */
export function nodeBuiltinHits(src) {
  if (!src) return [];
  const found = [];
  for (const name of NODE_BUILTINS) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const shapes = [
      new RegExp('require\\s*\\(\\s*["\']' + escaped + '["\']'),
      new RegExp('require\\s*\\(\\s*["\']node:' + escaped + '["\']'),
      new RegExp('from\\s*["\']' + escaped + '["\']'),
      new RegExp('from\\s*["\']node:' + escaped + '["\']'),
      new RegExp('import\\s*\\(\\s*["\']' + escaped + '["\']'),
      new RegExp('import\\s*["\']' + escaped + '["\']'),
    ];
    for (const re of shapes) {
      if (re.test(src)) {
        found.push(name);
        break;
      }
    }
  }
  return found;
}

/** Node 专属的全局量（产物里**不许**有）。 */
export function nodeGlobalHits(src) {
  if (!src) return [];
  const found = [];
  for (const needle of ['__dirname', '__filename', 'process.binding(', 'process.dlopen(']) {
    if (hits(src, needle) > 0) found.push(needle);
  }
  return found;
}

/**
 * Dart 专用的剥注释 —— **只剥行注释**。
 *
 * ⚠️ **为什么不给 Dart 剥块注释**：Dart 的文档注释 `///` 里**可以写着**
 *   「斜杠 ＋ 星号」这个字面量 ⇒ ⇒ 用 Rust 那套剥块注释的正则去剥 Dart
 *   ⇒ ⇒ 块注释正则从那儿一路找到**下一个块注释结束符** ⇒ ⇒ 跨**文件**吞掉
 *   上百万字符 ⇒ ⇒ 闸报「没有这一格」而其实有。
 */
export function stripDartComments(src) {
  if (!src) return '';
  return src
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** HTML 剥注释 —— 注释里**写着**「不许引 CDN」不算「引了 CDN」。 */
export function stripHtmlComments(src) {
  if (!src) return '';
  return src.replace(/<!--[\s\S]*?-->/g, ' ');
}

/** CDN 命中。 */
export function cdnHits(src) {
  if (!src) return [];
  return CDN_HOSTS.filter((host) => hits(src, host) > 0);
}

/**
 * `index.html` 里**每一个** `src=`／`href=` 都**必须**是相对本地路径。
 *
 * ⚠️ 相对路径**不许**以 `//` 开头（那是协议相对 URL ⇒ ⇒ 外部资源）。
 */
export function externalResourceRefs(html) {
  if (!html) return [];
  const found = [];
  const re = /\b(src|href)\s*=\s*["']([^"']*)["']/g;
  let m = re.exec(html);
  while (m !== null) {
    const value = m[2];
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) || value.startsWith('//')) {
      found.push(value);
    }
    m = re.exec(html);
  }
  return found;
}

/**
 * 纯函数：所有源的内容 ＋ 哈希 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const bundle = sources.bundle || '';
  // ⚠️ **HTML 剥注释** —— 「不许引 CDN」那句话**写在注释里** ⇒ ⇒ 那是**规矩**
  //    不是**犯规** ⇒ ⇒ 尺子要量**行为**，不是量**散文**。
  const indexHtml = stripHtmlComments(sources.indexHtml || '');
  const css = sources.css || '';
  const manifest = sources.manifest || null;
  const prompt = sources.prompt || null;
  const packageJson = sources.packageJson || null;
  const dartProtocol = sources.dartProtocol || '';
  const dartSurface = sources.dartSurface || '';
  const programTs = sources.programTs || '';
  const a2uiFiles = sources.a2uiFiles || {};
  const openUiFiles = sources.openUiFiles || {};

  // R1 —— 产物里零 Node 内建（**逐文件**扫 ⇒ ⇒ 不许只看那一份 bundle）
  {
    for (const [name, content] of [
      ['openui.bundle.js', bundle],
      ['index.html', indexHtml],
      ['openui.css', css],
    ]) {
      const builtins = nodeBuiltinHits(content);
      if (builtins.length > 0) {
        add('R1', ASSETS_DIR + '/' + name,
          '产物里出现了 Node 内建模块：' + builtins.join('、') +
          ' ⇒ ⇒ 它在 WebView 里必然炸（WebView 没有 Node）');
      }
      const globals = nodeGlobalHits(content);
      if (globals.length > 0) {
        add('R1', ASSETS_DIR + '/' + name,
          '产物里出现了 Node 专属全局量：' + globals.join('、') +
          ' ⇒ ⇒ 它在 WebView 里必然炸');
      }
    }
  }

  // R2 —— 零 CDN / 零外部资源
  {
    for (const [name, content] of [
      ['openui.bundle.js', bundle],
      ['index.html', indexHtml],
      ['openui.css', css],
    ]) {
      const hosts = cdnHits(content);
      if (hosts.length > 0) {
        add('R2', ASSETS_DIR + '/' + name,
          '运行期文件里出现了 CDN：' + hosts.join('、') +
          ' ⇒ ⇒ 内网／离线环境里那一拉必然失败 ⇒ ⇒「面没画出来」会长得像「模型没产出程序」');
      }
    }
    const externals = externalResourceRefs(indexHtml);
    if (externals.length > 0) {
      add('R2', ASSETS_DIR + '/index.html',
        'index.html 里引用了外部资源：' + externals.join('、') +
        ' ⇒ ⇒ 零 CDN 的契约破了');
    }
  }

  // R3 —— 版本钉死
  {
    if (!manifest || typeof manifest.officialVersions !== 'object') {
      add('R3', ASSETS_DIR + '/openui.manifest.json',
        'manifest 里没有 officialVersions ⇒ ⇒ 官方那一族的版本**没钉住**');
    } else {
      for (const [name, want] of Object.entries(OFFICIAL_VERSIONS)) {
        const got = manifest.officialVersions[name];
        if (got !== want) {
          add('R3', ASSETS_DIR + '/openui.manifest.json',
            name + ' 版本漂了：期望 ' + want + '，实际 ' + String(got));
        }
      }
    }
    if (!packageJson || !packageJson.dependencies) {
      add('R3', SRC_DIR + '/package.json',
        'package.json 里没有 dependencies ⇒ ⇒ 版本没钉住');
    } else {
      for (const [name, want] of Object.entries(OFFICIAL_VERSIONS)) {
        const got = packageJson.dependencies[name];
        if (got !== want) {
          add('R3', SRC_DIR + '/package.json',
            name + ' 版本漂了：期望 ' + want + '，实际 ' + String(got));
        }
      }
    }
  }

  // R4 —— 产物是最新的
  {
    if (!manifest) {
      add('R4', ASSETS_DIR + '/openui.manifest.json',
        'manifest 不在 ⇒ ⇒ 判不了「产物是不是最新的」');
    } else {
      const sourceSha = sources.sourceSha256 || {};
      const recorded = manifest.sourceSha256 || {};
      for (const [name, want] of Object.entries(sourceSha)) {
        const got = recorded[name];
        if (got !== want) {
          add('R4', SRC_DIR + '/' + name,
            '源码变了但产物没重打包（manifest 里记的哈希对不上）⇒ ⇒ 进 APK 的还是旧字节 ⇒ ⇒ 协议漂了没人知道');
        }
      }
      const bundleSha = sha256(bundle);
      if (manifest.bundleSha256 !== bundleSha) {
        add('R4', ASSETS_DIR + '/openui.bundle.js',
          '产物被手改过（manifest 里记的哈希对不上）⇒ ⇒ 进 APK 的字节不是构建出来的');
      }
      const bytes = typeof bundle === 'string' ? Buffer.byteLength(bundle, 'utf8') : -1;
      if (typeof manifest.bundleBytes === 'number' && manifest.bundleBytes !== bytes) {
        add('R4', ASSETS_DIR + '/openui.bundle.js',
          '产物字节数与 manifest 记的对不上（' + manifest.bundleBytes + ' vs ' + bytes + '）');
      }
    }
  }

  // R5 —— 运行期静态资源齐全且与源逐字一致
  {
    const required = [
      'index.html', 'openui.bundle.js', 'openui.css',
      'openui.manifest.json', 'openui.prompt.json',
    ];
    const present = sources.assetFiles || [];
    for (const name of required) {
      if (!present.includes(name)) {
        add('R5', ASSETS_DIR,
          '运行期资源少了 ' + name + ' ⇒ ⇒ Dart 侧 rootBundle 取它时**响亮地失败** ⇒ ⇒ 面根本画不出来');
      }
    }
    for (const name of ['index.html', 'openui.css']) {
      const src = sources.sourceFiles ? sources.sourceFiles[name] : undefined;
      const asset = sources.assetFilesContent ? sources.assetFilesContent[name] : undefined;
      if (src !== undefined && asset !== undefined && src !== asset) {
        add('R5', ASSETS_DIR + '/' + name,
          'assets 里那一份与 web/openui_lang/ 里那一份**不一致** ⇒ ⇒ 改的是源、跑的是另一份');
      }
    }
  }

  // R6 —— 提示词那一段只有一处
  {
    if (!prompt || typeof prompt.systemPrompt !== 'string' ||
        typeof prompt.instruction !== 'string') {
      add('R6', ASSETS_DIR + '/openui.prompt.json',
        '产物里没有 systemPrompt／instruction ⇒ ⇒ 官方提示词那一段没落进包');
    } else {
      if (prompt.instruction.indexOf(prompt.systemPrompt) < 0) {
        add('R6', ASSETS_DIR + '/openui.prompt.json',
          'instruction 里**不含** systemPrompt ⇒ ⇒ 那一段与官方提示词对不上');
      }
      if (prompt.systemPrompt.length < 500) {
        add('R6', ASSETS_DIR + '/openui.prompt.json',
          'systemPrompt 短得不像话（' + prompt.systemPrompt.length +
          ' 字符）⇒ ⇒ 官方生成器那一族大概没跑成');
      }
    }
    // ⚠️ **Dart 侧不许自抄那一段** —— 自抄 ⇒ ⇒ 两份会漂 ⇒ ⇒
    //    测出来的产线率**不是**生产那个数。
    const selfCopied =
      hits(dartProtocol, 'Answer this turn as an OpenUI Lang program') > 0;
    if (selfCopied) {
      add('R6', 'shadow-mobile/lib/services/openui/openui_protocol.dart',
        'Dart 侧**自己抄了一份**官方提示词 ⇒ ⇒ 那一份与官方生成器产出的会漂 ⇒ ⇒ 产线率读数失真');
    }
    if (hits(dartProtocol, "decoded['instruction']") === 0 &&
        hits(dartProtocol, "decoded['systemPrompt']") === 0) {
      add('R6', 'shadow-mobile/lib/services/openui/openui_protocol.dart',
        'Dart 侧没有**读**产物里的 instruction ⇒ ⇒ 那一段不是从官方生成器来的');
    }
    if (hits(programTs, 'openUiTurnInstruction') === 0) {
      add('R6', SRC_DIR + '/program.ts',
        'program.ts 里没有 openUiTurnInstruction ⇒ ⇒ 那一段的出处不见了');
    }
  }

  // R7 —— 与 A2UI 那一路互不污染
  {
    for (const [name, content] of Object.entries(openUiFiles)) {
      // ⚠️ **剥注释** —— 那一族的**文档**里写着「与 A2UI 的边界」那张表 ⇒ ⇒
      //    那是**说明**，不是**依赖** ⇒ ⇒ 尺子要量**代码**。
      const code = stripDartComments(content);
      if (hits(code, 'a2ui') > 0 || hits(code, 'A2ui') > 0) {
        add('R7', name,
          'OpenUI 那一族的**代码**里出现了 A2UI 的引用 ⇒ ⇒ 两条路**不是**互不污染的了');
      }
    }
    for (const [name, content] of Object.entries(a2uiFiles)) {
      const code = stripDartComments(content);
      if (hits(code, 'openui') > 0 || hits(code, 'OpenUi') > 0 ||
          hits(code, 'OpenUI') > 0) {
        add('R7', name,
          'A2UI 那一族的**代码**里出现了 OpenUI 的引用 ⇒ ⇒ 两条路**不是**互不污染的了');
      }
    }
    if (hits(dartSurface, 'addJavaScriptChannel') === 0) {
      add('R7', 'shadow-mobile/lib/services/openui/openui_surface.dart',
        'OpenUI 那一面没有 JS channel ⇒ ⇒ 官方渲染结果回不来 ⇒ ⇒ 官方判据那一格永远是空的');
    }
  }

  return findings;
}

/** 判据源 —— **每个文件一个 key**。 */
const SOURCE_FILES = {
  bundle: ASSETS_DIR + '/openui.bundle.js',
  indexHtml: ASSETS_DIR + '/index.html',
  css: ASSETS_DIR + '/openui.css',
  manifest: ASSETS_DIR + '/openui.manifest.json',
  prompt: ASSETS_DIR + '/openui.prompt.json',
  packageJson: SRC_DIR + '/package.json',
  dartProtocol: 'shadow-mobile/lib/services/openui/openui_protocol.dart',
  dartSurface: 'shadow-mobile/lib/services/openui/openui_surface.dart',
  programTs: SRC_DIR + '/program.ts',
};

/** 参与「源码哈希」的那些文件（改了它们 ⇒ ⇒ 产物就该重打）。 */
const HASHED_SOURCES = [
  'entry.tsx', 'host.tsx', 'catalog.tsx', 'program.ts', 'vocab.ts',
  'index.html', 'openui.css',
];

function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, rel] of Object.entries(SOURCE_FILES)) {
    const path = join(REPO_ROOT, rel);
    if (!existsSync(path)) {
      missing.push(rel);
      continue;
    }
    const raw = readFileSync(path, 'utf8');
    sources[key] = key === 'manifest' || key === 'prompt' || key === 'packageJson'
      ? JSON.parse(raw)
      : raw;
  }
  const sourceSha256 = {};
  for (const name of HASHED_SOURCES) {
    const path = join(REPO_ROOT, SRC_DIR, name);
    if (!existsSync(path)) {
      missing.push(SRC_DIR + '/' + name);
      continue;
    }
    sourceSha256[name] = sha256(readFileSync(path, 'utf8'));
  }
  const assetFiles = [];
  const assetFilesContent = {};
  const assetsPath = join(REPO_ROOT, ASSETS_DIR);
  if (!existsSync(assetsPath)) {
    missing.push(ASSETS_DIR);
  } else {
    for (const name of [
      'index.html', 'openui.bundle.js', 'openui.css',
      'openui.manifest.json', 'openui.prompt.json',
    ]) {
      const path = join(assetsPath, name);
      if (existsSync(path)) {
        assetFiles.push(name);
        assetFilesContent[name] = readFileSync(path, 'utf8');
      }
    }
  }
  const sourceFiles = {};
  for (const name of ['index.html', 'openui.css']) {
    const path = join(REPO_ROOT, SRC_DIR, name);
    if (existsSync(path)) sourceFiles[name] = readFileSync(path, 'utf8');
  }
  const openUiFiles = {};
  const openUiDir = join(REPO_ROOT, 'shadow-mobile/lib/services/openui');
  if (existsSync(openUiDir)) {
    for (const name of [
      'openui.dart', 'openui_protocol.dart', 'openui_report.dart',
      'openui_session.dart', 'openui_surface.dart',
    ]) {
      const path = join(openUiDir, name);
      if (existsSync(path)) {
        openUiFiles['shadow-mobile/lib/services/openui/' + name] =
          readFileSync(path, 'utf8');
      }
    }
  }
  const a2uiFiles = {};
  for (const rel of [
    'shadow-mobile/lib/providers/a2ui_provider.dart',
    'shadow-mobile/lib/widgets/chat/a2ui_inline_block.dart',
  ]) {
    const path = join(REPO_ROOT, rel);
    if (existsSync(path)) a2uiFiles[rel] = readFileSync(path, 'utf8');
  }
  return {
    sources: {
      ...sources,
      sourceSha256,
      assetFiles,
      assetFilesContent,
      sourceFiles,
      openUiFiles,
      a2uiFiles,
    },
    missing,
  };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
function goodFixtures() {
  const bundle = 'var x=1;\n';
  const indexHtml = [
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="utf-8" />',
    '    <link rel="stylesheet" href="openui.css" />',
    '  </head>',
    '  <body>',
    '    <div id="openui-root"></div>',
    '    <script src="openui.bundle.js"></script>',
    '  </body>',
    '</html>',
  ].join(NL);
  const css = ':root { --oc-bg: #fff; }\n';
  const systemPrompt = 'x'.repeat(800);
  const manifest = {
    officialVersions: { ...OFFICIAL_VERSIONS },
    bundleBytes: Buffer.byteLength(bundle, 'utf8'),
    bundleSha256: sha256(bundle),
    sourceSha256: {
      'entry.tsx': sha256('entry'),
      'host.tsx': sha256('host'),
      'catalog.tsx': sha256('catalog'),
      'program.ts': sha256('program'),
      'vocab.ts': sha256('vocab'),
      'index.html': sha256('index'),
      'openui.css': sha256('css'),
    },
  };
  return {
    bundle,
    indexHtml,
    css,
    manifest,
    prompt: {
      systemPrompt,
      instruction: 'Answer this turn as an OpenUI Lang program.\n' + systemPrompt,
    },
    packageJson: { dependencies: { ...OFFICIAL_VERSIONS } },
    dartProtocol: [
      "final Object? instruction = decoded['instruction'];",
    ].join(NL),
    dartSurface: [
      'controller.addJavaScriptChannel(',
    ].join(NL),
    programTs: [
      'export function openUiTurnInstruction(): string {',
    ].join(NL),
    sourceSha256: {
      'entry.tsx': sha256('entry'),
      'host.tsx': sha256('host'),
      'catalog.tsx': sha256('catalog'),
      'program.ts': sha256('program'),
      'vocab.ts': sha256('vocab'),
      'index.html': sha256('index'),
      'openui.css': sha256('css'),
    },
    assetFiles: [
      'index.html', 'openui.bundle.js', 'openui.css',
      'openui.manifest.json', 'openui.prompt.json',
    ],
    assetFilesContent: { 'index.html': indexHtml, 'openui.css': css },
    sourceFiles: { 'index.html': indexHtml, 'openui.css': css },
    openUiFiles: {
      'shadow-mobile/lib/services/openui/openui.dart': "export 'openui.dart';",
    },
    a2uiFiles: {
      'shadow-mobile/lib/providers/a2ui_provider.dart': 'class A2uiAgentService {}',
    },
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  // ⚠️ **R1／R2 的变异必须「重打包过」** —— 产物变了 ⇒ ⇒ manifest 里的
  // 哈希与字节数**跟着变** ⇒ ⇒ 于是 R4 那一格仍绿 ⇒ ⇒ 每条变异**恰好**
  // 命中自己那一条（否则「一条变异红两条」就分不清是哪条判据在响）。
  const rebuild = (bundle) => ({
    manifest: {
      ...good.manifest,
      bundleBytes: Buffer.byteLength(bundle, 'utf8'),
      bundleSha256: sha256(bundle),
    },
  });
  const mutations = [
    {
      name: 'M-R1 产物里混进了 Node 内建',
      apply: () => {
        const bundle = good.bundle + 'require("fs");\n';
        return { bundle, ...rebuild(bundle) };
      },
      rule: 'R1',
    },
    {
      name: 'M-R2 产物里混进了 CDN',
      apply: () => {
        const bundle = good.bundle + 'var u="https://cdn.jsdelivr.net/npm/x.js";\n';
        return { bundle, ...rebuild(bundle) };
      },
      rule: 'R2',
    },
    {
      name: 'M-R3 官方那一族的版本漂了',
      apply: () => ({
        manifest: {
          ...good.manifest,
          officialVersions: { ...OFFICIAL_VERSIONS, '@openuidev/react-lang': '1.2.0' },
        },
      }),
      rule: 'R3',
    },
    {
      name: 'M-R4 改了源码却没重打包',
      apply: () => ({
        sourceSha256: { ...good.sourceSha256, 'catalog.tsx': sha256('catalog-changed') },
      }),
      rule: 'R4',
    },
    {
      name: 'M-R5 运行期资源少了 openui.css',
      apply: () => ({
        assetFiles: good.assetFiles.filter((n) => n !== 'openui.css'),
      }),
      rule: 'R5',
    },
    {
      name: 'M-R6 Dart 侧自己抄了一份官方提示词',
      apply: () => ({
        dartProtocol: good.dartProtocol +
          '\n// Answer this turn as an OpenUI Lang program for the mobile client.',
      }),
      rule: 'R6',
    },
    {
      name: 'M-R7 OpenUI 那一族里引了 A2UI',
      apply: () => ({
        openUiFiles: {
          'shadow-mobile/lib/services/openui/openui.dart':
            "import '../a2ui_provider.dart';",
        },
      }),
      rule: 'R7',
    },
  ];

  const cleanFindings = evaluate({ ...good });
  if (cleanFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of cleanFindings) console.log('     [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  console.log('  ✅ 干净夹具全绿');

  let failed = 0;
  const total = mutations.length;
  for (const m of mutations) {
    const sources = { ...good, ...m.apply() };
    const findings = evaluate(sources);
    const rules = new Set(findings.map((f) => f.rule));
    const only = rules.size === 1 && rules.has(m.rule);
    if (!only) {
      failed++;
      console.log('  ❌ ' + m.name + '：期望恰好 ' + m.rule + ' 一条红，实得 [' + [...rules].join(', ') + ']');
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.detail);
    } else {
      console.log('  ✅ ' + m.name + ' ⇒ 恰好 ' + m.rule + ' 一条红');
    }
  }
  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 「移动端 OpenUI Lang 产物」闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 「移动端 OpenUI Lang 产物」闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
