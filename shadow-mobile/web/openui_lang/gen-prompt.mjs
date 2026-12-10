#!/usr/bin/env node
/**
 * 用**官方生成器**产出提示词与词表 —— 落成一份 JSON 随产物进包。
 *
 * ## 为什么要有这一步
 *
 * ⚠️ 官方提示词是 `library.prompt()`（官方生成器）出的 ⇒ ⇒ 它印进组件
 * 签名与语法规则 ⇒ ⇒ **手抄一份**必然漂 ⇒ ⇒ 漂了产线率归零而没人知道
 * 为什么 ⇒ ⇒ 这里**同一个官方生成器**产出成 JSON ⇒ ⇒ Dart 侧只**读**它。
 *
 * ## 产物
 *
 * `assets/openui/openui.prompt.json`：**官方系统提示词** ＋ **两份词表**
 * （Dart 侧判「这份程序合法吗」时要用 ⇒ ⇒ 与 WebView 侧**同一份**）。
 *
 * 用法：
 *
 *     node gen-prompt.mjs --node-modules <path-to-node_modules>
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '..', '..', 'assets', 'openui', 'openui.prompt.json');

function parseArgs(argv) {
  const out = { nodeModules: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--node-modules') { out.nodeModules = argv[i + 1] ?? ''; i += 1; continue; }
    if (a.startsWith('--node-modules=')) { out.nodeModules = a.slice('--node-modules='.length); continue; }
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const candidates = [
    args.nodeModules,
    process.env.SHADOW_OPENUI_NODE_MODULES ?? '',
    join(HERE, 'node_modules'),
  ].filter(Boolean);
  let nodeModules = null;
  for (const c of candidates) {
    const p = resolve(c);
    if (existsSync(join(p, '@openuidev', 'react-lang', 'package.json'))) { nodeModules = p; break; }
  }
  if (!nodeModules) {
    console.error('找不到可用的 node_modules（官方 @openuidev/react-lang 不在里面）');
    return 2;
  }

  const esbuildBin = join(
    nodeModules, '.pnpm', '@esbuild+win32-x64@0.28.2', 'node_modules', '@esbuild',
    'win32-x64', 'esbuild.exe',
  );
  if (!existsSync(esbuildBin)) {
    console.error('找不到 esbuild 可执行文件（Windows 版）：' + esbuildBin);
    return 2;
  }

  // ⚠️ **先打成一份 node 侧的 ESM** ⇒ ⇒ 用**官方生成器**跑一遍
  // ⇒ ⇒ 提示词是官方出的，不是手抄的。
  const tmp = join(HERE, '.gen-prompt.mjs');
  mkdirSync(HERE, { recursive: true });
  writeFileSync(
    tmp,
    [
      "import { openUiSystemPrompt, openUiTurnInstruction, OPENUI_ROOT_RULES } from './program.ts';",
      "import { openUiLibrary } from './catalog.tsx';",
      "import { OPENUI_TASK_STATUS_VALUES, OPENUI_TASK_PRIORITY_VALUES, OPENUI_AGENT_STATUS_VALUES } from './vocab';",
      "const payload = {",
      "  systemPrompt: openUiSystemPrompt(),",
      "  instruction: openUiTurnInstruction(),",
      "  rootRules: [...OPENUI_ROOT_RULES],",
      "  components: [...Object.keys(openUiLibrary.components)],",
      "  root: openUiLibrary.root,",
      "  taskStatusValues: [...OPENUI_TASK_STATUS_VALUES],",
      "  taskPriorityValues: [...OPENUI_TASK_PRIORITY_VALUES],",
      "  agentStatusValues: [...OPENUI_AGENT_STATUS_VALUES],",
      "};",
      "process.stdout.write(JSON.stringify(payload));",
    ].join('\n'),
    'utf8',
  );

  let out;
  try {
    execFileSync(esbuildBin, [
      tmp, '--bundle', '--format=esm', '--platform=node', '--target=node20',
      "--define:process.env.NODE_ENV='\"production\"'",
      '--outfile=' + tmp.replace(/\.mjs$/, '.built.mjs'),
    ], { cwd: HERE, env: { ...process.env, NODE_PATH: nodeModules }, stdio: ['ignore', 'pipe', 'pipe'] });
    out = execFileSync(process.execPath, [tmp.replace(/\.mjs$/, '.built.mjs')], {
      cwd: HERE,
      env: { ...process.env, NODE_PATH: nodeModules },
      encoding: 'utf8',
    });
  } catch (error) {
    console.error(error.stdout ? String(error.stdout) : '');
    console.error(error.stderr ? String(error.stderr) : '');
    return 1;
  } finally {
    for (const f of [tmp, tmp.replace(/\.mjs$/, '.built.mjs')]) {
      try { rmSync(f, { force: true }); } catch {}
    }
  }

  const payload = JSON.parse(out);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log('openui prompt → ' + OUT);
  console.log('components → ' + JSON.stringify(payload.components) + ' root=' + payload.root);
  console.log('systemPrompt chars → ' + payload.systemPrompt.length);
  return 0;
}

process.exit(main());
