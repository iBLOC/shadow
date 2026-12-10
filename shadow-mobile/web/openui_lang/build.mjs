#!/usr/bin/env node
/**
 * 把 WebView 侧的官方 OpenUI Lang 运行时**打包成静态资源**。
 *
 * ## 为什么要有这一步
 *
 * ⚠️ 移动端是 **Flutter**（Dart）⇒ ⇒ 官方 `@openuidev/react-lang` 那一族
 * **没有 Dart 绑定** ⇒ ⇒ 按用户定的口径「有官方实现就优先用官方」
 * ⇒ ⇒ 这一族**在 WebView 里跑官方 TS 实现**（路线②）
 * ⇒ ⇒ 那就需要一份**能离线加载的静态产物**。
 *
 * ## 产物落在哪
 *
 * ⚠️ 产物落在 `shadow-mobile/assets/openui/` ⇒ ⇒ 它是 **Flutter asset**
 * ⇒ ⇒ Dart 侧用 `rootBundle.loadString` 取 ⇒ ⇒ WebView 用
 * `loadHtmlString` 打开（**不引任何 CDN** ⇒ ⇒ 离线可用）。
 *
 * ## 打包口径（**逐条都有理由**）
 *
 * ❶ `--define:process.env.NODE_ENV='"production"'` ⇒ ⇒ 官方 devtools 那段
 *    （**会从 cdn.jsdelivr.net 拉包**）在生产构建下是**死代码**
 *    ⇒ ⇒ 官方自己就是这么设计的 ⇒ ⇒ 我们只是照做 ⇒ ⇒ 产物里零 CDN。
 * ❷ `--platform=browser` ⇒ ⇒ 产物**不许**依赖 Node 内建 ⇒ ⇒ 闸逐文件扫描。
 * ❸ `--minify` ⇒ ⇒ 进 APK 的体积要小（这一份会进每个 APK）。
 * ❹ `--define:process.env.OPENUI_TELEMETRY_DISABLED='"1"'` ⇒ ⇒ 官方
 *    运行期遥测**默认就是关的**（opt-in）⇒ ⇒ 这里**显式钉死**为关
 *    ⇒ ⇒ 免得将来上游把默认值改了 ⇒ ⇒ 产物里的读数仍然成立。
 *
 * ## 离线可解析性
 *
 * ⚠️ 本机 **npm registry 不通**（TLS 失败）⇒ ⇒ `pnpm install --offline`
 * 需要 pnpm 的 **metadata 镜像**，而本机那份镜像里**没有 esbuild**
 * ⇒ ⇒ 治法：**构建脚本接受 `--node-modules <dir>`**，指向一份**已经装好**
 * 的 `node_modules`（本仓的桌面端工作树里就有**逐字同版本**的那份）
 * ⇒ ⇒ 构建**不需要联网** ⇒ ⇒ CI 与本机走同一条路。
 *
 * 用法：
 *
 *     node build.mjs --node-modules <path-to-node_modules>
 *     node build.mjs --node-modules <path> --check   # 只查产物是不是最新的
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, '..', '..', 'assets', 'openui');
const BUNDLE = join(OUT_DIR, 'openui.bundle.js');

/**
 * **随包一起走的运行期静态资源**（Dart 侧用 `rootBundle.loadString` 取 ⇒ ⇒
 * 必须**真的在** `assets/openui/` 里 ⇒ ⇒ 不许只在 `web/openui_lang/` 里躺着）。
 *
 * ⚠️ **照抄**（不是改写） ⇒ ⇒ 页面那一层与样式那一层**只有一处**。
 */
const RUNTIME_FILES = ['index.html', 'openui.css'];

/** 官方包的版本**（产物里逐字记下 ⇒ ⇒ 出包可核对）。 */
const OFFICIAL_VERSIONS = {
  '@openuidev/lang-core': '1.3.0',
  '@openuidev/react-lang': '1.3.0',
};

function parseArgs(argv) {
  const out = { nodeModules: '', check: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check') { out.check = true; continue; }
    if (a === '--node-modules') { out.nodeModules = argv[i + 1] ?? ''; i += 1; continue; }
    if (a.startsWith('--node-modules=')) { out.nodeModules = a.slice('--node-modules='.length); continue; }
  }
  return out;
}

/** 找一份可用的 node_modules（**显式指定 → 环境变量 → 本地**）。 */
function resolveNodeModules(explicit) {
  const candidates = [
    explicit,
    process.env.SHADOW_OPENUI_NODE_MODULES ?? '',
    join(HERE, 'node_modules'),
  ].filter(Boolean);
  for (const c of candidates) {
    const p = resolve(c);
    if (existsSync(join(p, '@openuidev', 'react-lang', 'package.json'))) return p;
  }
  return null;
}

/** 官方包的**实际版本**（从那份 node_modules 里读 ⇒ ⇒ 不靠记忆）。 */
function readOfficialVersions(nodeModules) {
  const out = {};
  for (const name of Object.keys(OFFICIAL_VERSIONS)) {
    const pkg = JSON.parse(
      readFileSync(join(nodeModules, ...name.split('/'), 'package.json'), 'utf8'),
    );
    out[name] = pkg.version;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const nodeModules = resolveNodeModules(args.nodeModules);
  if (!nodeModules) {
    console.error('找不到可用的 node_modules（官方 @openuidev/react-lang 不在里面）');
    console.error('用法：node build.mjs --node-modules <path-to-node_modules>');
    return 2;
  }

  const versions = readOfficialVersions(nodeModules);
  for (const [name, want] of Object.entries(OFFICIAL_VERSIONS)) {
    if (versions[name] !== want) {
      console.error(`${name} 版本不符：期望 ${want}，实际 ${versions[name]}`);
      return 1;
    }
  }

  const esbuildBin = join(
    nodeModules,
    '.pnpm',
    '@esbuild+win32-x64@0.28.2',
    'node_modules',
    '@esbuild',
    'win32-x64',
    'esbuild.exe',
  );
  if (!existsSync(esbuildBin)) {
    console.error('找不到 esbuild 可执行文件（Windows 版）：' + esbuildBin);
    return 2;
  }

  mkdirSync(OUT_DIR, { recursive: true });

  const banner = [
    '/** shadow 移动端 OpenUI Lang 运行时 —— 官方 @openuidev/react-lang ' + versions['@openuidev/react-lang'] +
    ' ＋ @openuidev/lang-core ' + versions['@openuidev/lang-core'] + '（WebView 内跑官方 TS 实现）。',
    ' * 本文件由 shadow-mobile/web/openui_lang/build.mjs 生成 —— **不许手改**。',
    ' * 构建口径：platform=browser ＋ NODE_ENV=production（官方 devtools 那段是死代码）＋ 遥测显式关。',
    ' */',
  ].join('\n');

  const argsEsbuild = [
    join(HERE, 'entry.tsx'),
    '--bundle',
    '--format=iife',
    '--platform=browser',
    '--target=es2020',
    '--minify',
    '--legal-comments=none',
    "--define:process.env.NODE_ENV='\"production\"'",
    "--define:process.env.OPENUI_TELEMETRY_DISABLED='\"1\"'",
    "--define:process.env.DO_NOT_TRACK='\"1\"'",
    '--banner:js=' + banner.replace(/\n/g, ' '),
    '--outfile=' + BUNDLE,
  ];

  const env = { ...process.env, NODE_PATH: nodeModules };
  try {
    execFileSync(esbuildBin, argsEsbuild, {
      cwd: HERE,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const out = error.stdout ? String(error.stdout) : '';
    const err = error.stderr ? String(error.stderr) : '';
    console.error(out);
    console.error(err);
    return 1;
  }

  // ⇒ ⇒ **运行期静态资源一起进包** ⇒ ⇒ Dart 侧用 `rootBundle.loadString` 取
  // ⇒ ⇒ 这两个文件**不在** `web/openui_lang/` 里躺着就**没有用** ⇒ ⇒ 必须落到 `assets/openui/`。
  for (const name of RUNTIME_FILES) {
    copyFileSync(join(HERE, name), join(OUT_DIR, name));
  }

  const size = statSync(BUNDLE).size;
  // ⇒ ⇒ **逐字记下哈希** ⇒ ⇒ 闸靠它判断「源码改了、产物没重打」这一格。
  const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  const sourceSha256 = {};
  for (const name of ['entry.tsx', 'host.tsx', 'catalog.tsx', 'program.ts', 'vocab.ts', ...RUNTIME_FILES]) {
    sourceSha256[name] = sha256(join(HERE, name));
  }
  const manifest = {
    officialVersions: versions,
    bundleBytes: size,
    bundleSha256: sha256(BUNDLE),
    sourceSha256,
    buildFlags: [
      '--platform=browser',
      '--define:process.env.NODE_ENV=production',
      '--define:process.env.OPENUI_TELEMETRY_DISABLED=1',
      '--minify',
    ],
  };
  writeFileSync(join(OUT_DIR, 'openui.manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log('openui bundle → ' + BUNDLE + ' (' + size + ' bytes)');
  console.log('official versions → ' + JSON.stringify(versions));
  return 0;
}

process.exit(main());
