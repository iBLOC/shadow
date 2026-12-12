#!/usr/bin/env node
/**
 * Android OpenSSL 依赖图闸 —— 「系统 OpenSSL 那一族不许进安卓图」
 * ============================================================================
 *
 * ## 它钉什么
 *
 * Android 只有 BoringSSL、没有 OpenSSL ⇒ ⇒ 安卓那张依赖图里只要出现
 * openssl-sys ⇒ ⇒ 交叉编译必挂，而且挂得很晚、挂得很不透明：
 * openssl-sys 的 build script 找不到 Android 的 OpenSSL ⇒ ⇒
 * 「pkg-config has not been configured to support cross-compilation」。
 *
 * ## 为什么已经有一道闸还要这一道（这就是本闸存在的理由）
 *
 * · neuron/tests/android_openssl_gate.rs（2026-12-10 那一刀落的）判的是
 *   **neuron 仓自己的 manifest ＋ 自己的 Cargo.lock** ⇒ ⇒ 它自己的文档写着：
 *   「安卓那张图的读数是 cargo tree --target（图级读数，不是判据）」。
 * · 而**真正编出手机那份 .so 的是大脑仓**（encephalon/scripts/build-android.ps1
 *   ／ shadow/scripts/build-android-ci.sh）⇒ ⇒ 它那张图**没人判**。
 * · ⚠️ 而且 **Cargo.lock 判不了安卓**：lock 是**所有平台**的并集 ⇒ ⇒ 桌面端
 *   本来就该有的 native-tls（schannel 那一族）也在 lock 里 ⇒ ⇒ 「lock 里有
 *   native-tls」在两张图上含义不同 ⇒ ⇒ 只有 **target 图**能判。
 * · ⚠️ 而 **host 图判不了安卓**（本闸的第一课）：cargo tree --target all 与
 *   宿主机那张图里**确实有** native-tls ⇒ ⇒ 因为桌面端就该有 ⇒ ⇒ 拿它当
 *   安卓的判据 ⇒ ⇒ **会指错人**（真凶是 litert-lm 0.1 漏写
 *   default-features = false，**不是** mistralrs）⇒ ⇒ 本闸只认 --target 那一张。
 *
 * ## 规则（9 条）
 *
 *   A1~A5  安卓图里那五个 OpenSSL 家族成员**逐个不许在**
 *          ⚠️ **精确包名**（不是子串）⇒ ⇒ openssl-probe / openssl-macros
 *          不误伤（子串陷阱：那两个包里一个 OpenSSL 都没有）
 *   A6     移动端档位不许与真构建脱节（ps1 的默认档 ＋ CI 那两档推导）
 *   A7     构建脚本不许导出**全局** CC / CXX（只许 target-scoped）
 *          ⇒ ⇒ 否则宿主自己的 openssl-sys 会被误当成交叉编译
 *   A8     目标三元组不许漂（闸用的 == 两个构建脚本里的）
 *   A9     CI 接线用的兄弟仓钉法必须与 release.yml **同 ref**
 *          ⇒ ⇒ 否则判的是另一张图（出包用的那一份）
 *
 * ## 用法
 *
 *   node scripts/check-android-openssl-deps.mjs              # 判
 *   node scripts/check-android-openssl-deps.mjs --self-test  # 判据自检（N/N）
 *   node scripts/check-android-openssl-deps.mjs --print-tree  # 把那张图落盘（取证）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（判不了 ≠ 没问题）。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 9;

/** 安卓图里不许在的 OpenSSL 家族成员（**精确包名** ⇒ ⇒ 子串不算）。 */
export const FORBIDDEN = [
  { id: 'A1', pkg: 'openssl-sys', why: 'Android 只有 BoringSSL ⇒ ⇒ 这一个的 build script 找不到 Android 的 OpenSSL ⇒ ⇒ 交叉编译必挂' },
  { id: 'A2', pkg: 'openssl', why: 'openssl（安全封装那一层）会拖 openssl-sys ⇒ ⇒ 它在 ⇒ ⇒ 那一族就回来了' },
  { id: 'A3', pkg: 'native-tls', why: '拖 openssl-sys 的那个（reqwest 的 default-tls 走到它）' },
  { id: 'A4', pkg: 'hyper-tls', why: 'reqwest 的 native-tls 桥 ⇒ ⇒ 它在 ⇒ ⇒ 说明 default-tls 被点亮了' },
  { id: 'A5', pkg: 'tokio-native-tls', why: 'native-tls 的 tokio 适配层 ⇒ ⇒ 与 A3 同族' },
];

/** 树形前缀字符（cargo tree 的框线）⇒ ⇒ 只剥**开头**那一段 ⇒ ⇒ 包名里的 '-' 不受影响。 */
const PREFIX_CHARS = ['│', '├', '└', '─', '|', '+', '-', ' ', '\t'];

/** 从一行树里取出**节点包名**（第一段非空白词）⇒ ⇒ 精确 ⇒ ⇒ 不做子串匹配。 */
export function nodeName(line) {
  const t = String(line).trim();
  let i = 0;
  while (i < t.length && PREFIX_CHARS.includes(t[i])) i += 1;
  const rest = t.slice(i);
  if (!rest) return '';
  const sp = rest.indexOf(' ');
  return (sp >= 0 ? rest.slice(0, sp) : rest).trim();
}

/** 那张图里**出现过**的包名集合。 */
export function treePackageNames(tree) {
  const names = new Set();
  for (const raw of String(tree).split(NL)) {
    const n = nodeName(raw);
    if (n) names.add(n);
  }
  return names;
}

/** manifest 里有没有某一条 feature 定义（**逐行**判 ⇒ ⇒ 不吃正则）。 */
export function hasFeatureLine(cargo, name) {
  for (const raw of String(cargo).split(NL)) {
    const line = raw.trim();
    if (!line.startsWith(name)) continue;
    if (line.slice(name.length).trim().startsWith('=')) return true;
  }
  return false;
}

/** 档位推导 —— **与 shadow/scripts/build-android-ci.sh 同一套逻辑**（不许抄第二份语义）。 */
export function deriveProfile(cargo) {
  if (hasFeatureLine(cargo, 'mobile-memory')) return 'mobile-memory';
  if (hasFeatureLine(cargo, 'mobile') && hasFeatureLine(cargo, 'hippocampus')) return 'mobile,hippocampus';
  return null;
}

function singleQuoted(line) {
  const a = line.indexOf("'");
  if (a < 0) return null;
  const b = line.indexOf("'", a + 1);
  if (b < 0) return null;
  return line.slice(a + 1, b);
}

/** ps1 里的目标三元组：[string]$Target = 'aarch64-linux-android' */
export function extractPs1Target(text) {
  for (const raw of String(text).split(NL)) {
    const line = raw.trim();
    if (!line.startsWith('[string]$Target')) continue;
    return singleQuoted(line) || '';
  }
  return '';
}

/** ps1 里的默认档位：[string]$Profile = 'mobile-memory' */
export function extractPs1Profile(text) {
  for (const raw of String(text).split(NL)) {
    const line = raw.trim();
    if (!line.startsWith('[string]$Profile')) continue;
    return singleQuoted(line) || '';
  }
  return '';
}

/** sh 里的目标三元组：TARGET="${TARGET:-aarch64-linux-android}" */
export function extractShTarget(text) {
  for (const raw of String(text).split(NL)) {
    const line = raw.trim();
    if (!line.startsWith('TARGET=')) continue;
    const q = singleQuoted(line);
    if (q) return q;
    const d = line.indexOf(':-');
    if (d < 0) return '';
    const rest = line.slice(d + 2);
    const end = rest.indexOf('}');
    return (end >= 0 ? rest.slice(0, end) : rest).trim();
  }
  return '';
}
/** 构建脚本里**全局**的 CC / CXX 导出（target-scoped 的不算）⇒ ⇒ 宿主自己的
 *  openssl-sys 会被误当成交叉编译 ⇒ ⇒ 「pkg-config ... cross-compilation」。 */
export function globalCcExports(text) {
  const hits = [];
  for (const raw of String(text).split(NL)) {
    const line = raw.trim();
    if (!line) continue;
    let name = '';
    if (line.startsWith('$env:')) {
      const i = line.indexOf('=');
      if (i > 0) name = line.slice(5, i).trim();
    } else if (line.startsWith('export ')) {
      const i = line.indexOf('=');
      if (i > 0) name = line.slice(7, i).trim();
    } else {
      const i = line.indexOf('=');
      if (i > 0) {
        const head = line.slice(0, i).trim();
        if (head.length > 0 && head === head.toUpperCase() && !head.includes(' ')) name = head;
      }
    }
    if (name === 'CC' || name === 'CXX') hits.push(line);
  }
  return hits;
}

/** 两个 workflow 里「检出兄弟仓」的 (仓库, ref) 对。 */
export function checkoutRefs(text) {
  const out = [];
  let cur = null;
  for (const raw of String(text).split(NL)) {
    const line = raw.trim();
    if (line.startsWith('repository:')) {
      if (cur) out.push(cur);
      cur = { repo: line.slice('repository:'.length).trim(), ref: '' };
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('ref:')) cur.ref = line.slice('ref:'.length).trim();
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * 纯函数：一份「安卓图 ＋ 两份构建脚本 ＋ 两份 workflow」⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const names = treePackageNames(sources.tree || '');
  for (const f of FORBIDDEN) {
    if (names.has(f.pkg)) {
      add(f.id, '安卓依赖图（--target ' + (sources.target || '?') + '）',
        f.pkg + ' 在安卓那张图里 ⇒ ⇒ ' + f.why);
    }
  }

  // A6 —— 移动端档位不许与真构建脱节
  const derived = deriveProfile(sources.cargo || '');
  if (!derived) {
    add('A6', 'encephalon/Cargo.toml',
      '这份 manifest 里推不出移动端档位（mobile-memory / mobile+hippocampus 都没有）⇒ ⇒ 判的不是出包那张图 ⇒ ⇒ 停下');
  } else if (sources.profile !== derived) {
    add('A6', '安卓构建档位',
      '闸用的档位是「' + (sources.profile || '（空）') + '」而 manifest 推出的是「' + derived +
      '」⇒ ⇒ 判的不是真构建那张图');
  }
  const ps1Profile = extractPs1Profile(sources.ps1 || '');
  if (derived && ps1Profile !== derived) {
    add('A6', 'encephalon/scripts/build-android.ps1',
      '本地构建的默认档位是「' + (ps1Profile || '（没读出来）') + '」而 manifest 推出的是「' + derived +
      '」⇒ ⇒ 两边对不上 ⇒ ⇒ 闸判的那张图与真构建那张不是同一张');
  }
  const sh = sources.sh || '';
  if (sh.indexOf('mobile-memory') < 0 || sh.indexOf('mobile,hippocampus') < 0) {
    add('A6', 'scripts/build-android-ci.sh',
      'CI 那份脚本里没有那两档推导（mobile-memory / mobile,hippocampus）⇒ ⇒ 档位判定与 CI 脱节');
  }

  // A7 —— 不许导出全局 CC / CXX
  const ccSources = [
    ['encephalon/scripts/build-android.ps1', sources.ps1 || ''],
    ['scripts/build-android-ci.sh', sh],
  ];
  for (const pair of ccSources) {
    const hits = globalCcExports(pair[1]);
    if (hits.length > 0) {
      add('A7', pair[0], '导出了全局 CC/CXX（' + hits.length +
        ' 处）⇒ ⇒ 宿主自己的 openssl-sys 会被误当成交叉编译 ⇒ ⇒ 只许 target-scoped 的（CC_aarch64_linux_android）');
    }
  }

  // A8 —— 目标三元组不许漂
  const ps1Target = extractPs1Target(sources.ps1 || '');
  if (sources.target && ps1Target !== sources.target) {
    add('A8', 'encephalon/scripts/build-android.ps1',
      '本地构建的目标是「' + (ps1Target || '（没读出来）') + '」而闸用的是「' + sources.target +
      '」⇒ ⇒ 判的不是那张图');
  }
  const shTarget = extractShTarget(sh);
  if (sources.target && shTarget !== sources.target) {
    add('A8', 'scripts/build-android-ci.sh',
      'CI 那份脚本的目标是「' + (shTarget || '（没读出来）') + '」而闸用的是「' + sources.target +
      '」⇒ ⇒ 判的不是出包那张图');
  }

  // A9 —— CI 接线用的钉法必须与 release.yml 同 ref
  const mine = checkoutRefs(sources.myWorkflow || '');
  const theirs = checkoutRefs(sources.releaseWorkflow || '');
  for (const m of mine) {
    if (!m.repo || !m.ref) continue;
    const hit = theirs.some((t) => t.repo === m.repo && t.ref === m.ref);
    if (!hit) {
      add('A9', '.github/workflows/android-openssl-deps.yml',
        '这个仓的钉法（' + m.repo + ' @ ' + m.ref.slice(0, 12) +
        '…）在 release.yml 里找不到同一个 ref ⇒ ⇒ 判的图与出包的图不是同一张');
    }
  }

  return findings;
}
/** 合成夹具（自检用）—— 每一份都只含本闸关心的那几行。 */
function fixture(overrides) {
  const base = {
    tree: [
      '│   ├── rustls v0.23.0',
      '│   ├── openssl-probe v0.2.2',
      '│   ├── openssl-macros v0.10.0',
      '│   └── ring v0.17.0',
    ].join(NL),
    cargo: [
      'mobile = ["mobile-base"]',
      'mobile-memory = ["mobile", "hippocampus"]',
    ].join(NL),
    ps1: [
      "    [string]$Target = 'aarch64-linux-android',",
      "    [string]$Profile = 'mobile-memory'",
      'Set-Item -Path "env:CC_$targetSuffix" -Value $clang',
    ].join(NL),
    sh: [
      'TARGET="${TARGET:-aarch64-linux-android}"',
      'export CC_aarch64_linux_android="$CLANG"',
      'export CXX_aarch64_linux_android="$CLANGXX"',
      "if grep -qE '^mobile-memory[[:space:]]*=' \"$CARGO_MANIFEST\"; then",
      '  FEATURES="mobile-memory"',
      'elif grep -qE \'^mobile[[:space:]]*=\' "$CARGO_MANIFEST"; then',
      '  FEATURES="mobile,hippocampus"',
      'fi',
    ].join(NL),
    profile: 'mobile-memory',
    target: 'aarch64-linux-android',
    myWorkflow: [
      '          repository: iBLOC/neuron',
      '          ref: 1111111111111111111111111111111111111111',
    ].join(NL),
    releaseWorkflow: [
      '          repository: iBLOC/neuron',
      '          ref: 1111111111111111111111111111111111111111',
    ].join(NL),
  };
  return Object.assign(base, overrides || {});
}

function selfTest() {
  const compliant = fixture();
  const withPkg = (pkg) => compliant.tree + NL + '│   └── ' + pkg + ' v1.0.0';
  const shapes = [
    { name: '合规（安卓图里没有 OpenSSL 那一族、档位与脚本对得上、钉法与 release.yml 同）', expect: [], src: compliant },
    { name: 'openssl-sys 进了安卓图', expect: ['A1'], src: fixture({ tree: withPkg('openssl-sys') }) },
    { name: 'openssl（封装那一层）进了安卓图', expect: ['A2'], src: fixture({ tree: withPkg('openssl') }) },
    { name: 'native-tls 进了安卓图', expect: ['A3'], src: fixture({ tree: withPkg('native-tls') }) },
    { name: 'hyper-tls 进了安卓图', expect: ['A4'], src: fixture({ tree: withPkg('hyper-tls') }) },
    { name: 'tokio-native-tls 进了安卓图', expect: ['A5'], src: fixture({ tree: withPkg('tokio-native-tls') }) },
    {
      name: '子串陷阱：只有 openssl-probe / openssl-macros（它们包里一个 OpenSSL 都没有）',
      expect: [],
      src: compliant,
    },
    {
      name: 'manifest 推不出移动端档位（那一档没了）',
      expect: ['A6'],
      src: fixture({ cargo: 'default = ["telencephalon"]' }),
    },
    {
      name: '本地构建的默认档位与 manifest 推出来的那一档对不上',
      expect: ['A6'],
      src: fixture({ ps1: compliant.ps1.replace("Profile = 'mobile-memory'", "Profile = 'mobile'") }),
    },
    {
      name: 'CI 那份脚本里没有那两档推导',
      expect: ['A6'],
      src: fixture({ sh: 'TARGET=\"${TARGET:-aarch64-linux-android}\"' + NL + 'FEATURES=mobile-memory' }),
    },
    {
      name: '构建脚本导出了全局 CC（宿主自己的 openssl-sys 会被误当成交叉编译）',
      expect: ['A7'],
      src: fixture({ sh: compliant.sh + NL + 'export CC=\"/usr/bin/cc\"' }),
    },
    {
      name: '本地构建的目标三元组漂了',
      expect: ['A8'],
      src: fixture({ ps1: compliant.ps1.replace('aarch64-linux-android', 'x86_64-linux-android') }),
    },
    {
      name: 'CI 那份脚本的目标三元组漂了',
      expect: ['A8'],
      src: fixture({ sh: compliant.sh.replace('aarch64-linux-android', 'x86_64-linux-android') }),
    },
    {
      name: 'CI 接线的钉法与 release.yml 不是同一个 ref（判的是另一张图）',
      expect: ['A9'],
      src: fixture({ myWorkflow: '          repository: iBLOC/neuron' + NL + '          ref: 2222222222222222222222222222222222222222' }),
    },
  ];

  let total = 0;
  let failed = 0;
  for (const shape of shapes) {
    total += 1;
    const findings = evaluate(shape.src);
    const got = findings.map((f) => f.rule);
    const ok = shape.expect.length === 0
      ? findings.length === 0
      : shape.expect.every((r) => got.includes(r));
    if (!ok) failed += 1;
    console.log((ok ? '✔' : '✘') + ' ' + shape.name + ' ⇒ 期望 [' + shape.expect.join(',') + ']，实际 [' + got.join(',') + ']');
    for (const f of findings) {
      console.log('    · [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
    }
  }
  console.log('自检 ' + (total - failed) + '/' + total + ' 绿');
  return failed === 0 ? 0 : 1;
}
/** 读判据源（读不到 ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2，不假装绿）。 */
export function readSources(repoRoot) {
  const encRoot = sibling(repoRoot, 'encephalon');
  const files = {
    cargo: join(encRoot, 'Cargo.toml'),
    ps1: join(encRoot, 'scripts', 'build-android.ps1'),
    sh: join(repoRoot, 'scripts', 'build-android-ci.sh'),
    myWorkflow: join(repoRoot, '.github', 'workflows', 'android-openssl-deps.yml'),
    releaseWorkflow: join(repoRoot, '.github', 'workflows', 'release.yml'),
  };
  const missing = [];
  const out = { cargo: '', ps1: '', sh: '', myWorkflow: '', releaseWorkflow: '' };
  for (const key of Object.keys(files)) {
    if (!existsSync(files[key])) {
      missing.push(files[key]);
      continue;
    }
    out[key] = readFileSync(files[key], 'utf8');
  }
  return { out, missing, encRoot };
}

/**
 * 跑 cargo tree 量那张图。
 * ⚠️ **不需要 NDK** —— cargo tree 只解依赖图，不编译 ⇒ ⇒ 这道闸在 CI 上
 *   不用装 Android NDK ⇒ ⇒ 几秒钟 ⇒ ⇒ 而真构建要十分钟。
 */
export function runTree(manifest, target, profile, cwd) {
  const args = [
    'tree',
    '--manifest-path', manifest,
    '--target', target,
    '--no-default-features',
    '--features', profile,
  ];
  const r = spawnSync('cargo', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  return {
    status: r.status === undefined ? null : r.status,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    error: r.error ? r.error.message : '',
  };
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) {
    process.exit(selfTest());
  }

  const { out, missing, encRoot } = readSources(REPO_ROOT);
  if (missing.length > 0) {
    console.error('⚠ 判不了：源没读全（读不到 ≠ 没问题）');
    for (const m of missing) console.error('  · 缺：' + m);
    process.exit(2);
  }

  const profile = deriveProfile(out.cargo);
  if (!profile) {
    console.error('⚠ 判不了：这份 manifest 里推不出移动端档位（mobile-memory / mobile+hippocampus 都没有）');
    process.exit(2);
  }
  const target = extractPs1Target(out.ps1);
  if (!target) {
    console.error('⚠ 判不了：读不出构建脚本里的目标三元组');
    process.exit(2);
  }

  console.log('· manifest : ' + join(encRoot, 'Cargo.toml'));
  console.log('· 档位     : ' + profile + '　目标：' + target);
  console.log('· 量图     : cargo tree（不需要 NDK ⇒ 几秒钟）…');

  const t = runTree(join(encRoot, 'Cargo.toml'), target, profile, encRoot);
  if (t.status !== 0) {
    console.error('⚠ 判不了：cargo tree 跑不起来（退出码 ' + t.status + '）⇒ ⇒ 这一格**没验成**');
    if (t.stderr) console.error(t.stderr.split(NL).slice(0, 5).join(NL));
    process.exit(2);
  }
  const names = treePackageNames(t.stdout);
  if (names.size < 5) {
    console.error('⚠ 判不了：那张图几乎是空的（' + names.size + ' 个节点）⇒ ⇒ 判不了 ≠ 没问题');
    process.exit(2);
  }
  console.log('· 图       : ' + names.size + ' 个包节点');

  if (argv.includes('--print-tree')) {
    const dir = join(REPO_ROOT, '.local');
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'android-deps-tree.txt'), t.stdout, 'utf8');
      console.log('· 落盘     : .local/android-deps-tree.txt');
    } catch (e) {
      console.error('（图没落盘成：' + e.message + '）');
    }
  }

  const findings = evaluate({
    tree: t.stdout,
    cargo: out.cargo,
    ps1: out.ps1,
    sh: out.sh,
    profile,
    target,
    myWorkflow: out.myWorkflow,
    releaseWorkflow: out.releaseWorkflow,
  });
  if (findings.length === 0) {
    console.log('✔ Android OpenSSL 依赖图闸：' + RULE_COUNT + '/' + RULE_COUNT + ' 绿');
    console.log('  · 安卓图里那五个 OpenSSL 家族成员（openssl-sys／openssl／native-tls／hyper-tls／tokio-native-tls）都不在');
    console.log('  · 档位与目标三元组与两份构建脚本逐字一致；构建脚本只导出 target-scoped 的 CC');
    console.log('  · CI 接线用的兄弟仓钉法与 release.yml 同 ref ⇒ ⇒ 判的就是出包那张图');
    process.exit(0);
  }
  console.error('✘ Android OpenSSL 依赖图闸：' + findings.length + ' 条红');
  for (const f of findings) {
    console.error('  · [' + f.rule + '] ' + f.file + ' ⇒ ' + f.detail);
  }
  process.exit(1);
}

main();
