#!/usr/bin/env node
/**
 * 发布链 · 移动端端脑运行时闸 —— 抓「这一步在 runner 上根本跑不起来」那一族。
 *
 * ## 病（2026-11-22 实测）
 *
 * 这一族失败**长得像成功**：发布链**绿灯**、APK **出包**了 ⇒ ⇒ 而装到手机上
 * **没有端脑运行时**（`.so` 不入 git ⇒ CI 不编就没人编）⇒ ⇒ Kotlin 把
 * `UnsatisfiedLinkError` **catch 掉** ⇒ ⇒ App 起得来、但**没有脑**。
 *
 * 而「编 .so」那一步一旦接上去，又会撞上**三处**独立的、**只有 runner 上
 * 才现形**的毛病（本地全绿）：
 *
 * ❶ **NDK 装在编 .so 之后** ⇒ ⇒ runner 镜像里没有那个 NDK 版本
 *    ⇒ ⇒ 编 .so 那步必炸 ⇒ ⇒ 整个 release job 在出包之前就死了。
 * ❷ **`shell: pwsh` 配 bash 语法**（`set +e` / `$?`）⇒ ⇒ PowerShell 把
 *    `set` 当 `Set-Variable` 的别名 ⇒ ⇒ 报错 ⇒ ⇒ 步骤必炸。
 * ❸ **兄弟仓那份构建脚本只跑得起来在 Windows 上**（`Join-Path` 里写死
 *    反斜杠、`$env:TEMP`、`$env:USERPROFILE`、`prebuilt\windows-x86_64`）
 *    ⇒ ⇒ Linux runner 上**第一道检查**就抛 ⇒ ⇒ 必炸。
 *
 * ⇒ ⇒ 三处**都在 workflow 里** ⇒ ⇒ 所以判据住在 workflow 面上。
 *
 * ## 闸门抓什么
 *
 * - **M1** 移动端那个 job 必须**自己编**那份 `.so`（调本仓的脚本）；
 * - **M2** **NDK 必须在编 .so 之前**（顺序判据 ⇒ ⇒ 量的是**位置**，不是有没有）；
 * - **M3** **不许**有「`shell: pwsh` + bash 语法」的步骤（那一族必炸）；
 * - **M4** 海马体那道产物闸必须在**上传产物之前**跑（跑在上传之后＝没门）；
 * - **M5** 本仓那份可移植脚本必须带着**三道出厂核验**（档位／面／符号）；
 * - **M6** 那份脚本**不许**再出现 Windows 专用路径（否则它在 Linux 上必炸）。
 *
 * ## 退出码
 *
 * 0 绿 ／ 1 有红 ／ 2 判不了（闸门自己坏了 ⇒ 不许当绿）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RELEASE_YML = join(REPO_ROOT, '.github', 'workflows', 'release.yml');
const BUILD_SCRIPT = join(REPO_ROOT, 'scripts', 'build-android-ci.sh');

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 6;

/** bash 专用语法（在 pwsh 里会炸的那几个）。 */
const BASH_ONLY = [
  'set -e',
  'set +e',
  'set -eu',
  'set -euo pipefail',
  'set -o pipefail',
];

/** Windows 专用路径（在 Linux/macOS 上要么空、要么指错地方）。 */
const WINDOWS_ONLY = [
  '$env:TEMP',
  '$env:USERPROFILE',
  '$env:LOCALAPPDATA',
  '$env:APPDATA',
];

/**
 * 把 release.yml 切成「步骤」—— 每一步 = 名字 ＋ 整段正文。
 *
 * ⚠️ **按 `- name:` 切**（而不是按 YAML 解析）⇒ ⇒ 本仓不引 YAML 依赖。
 * ⚠️ **同名步骤会出现在多个 job 里** ⇒ ⇒ 这里**只取最后一次**
 *    （移动端那个 job 在文件末尾 ⇒ ⇒ 桌面端/服务器那两个在前）。
 *
 * @param {string} text
 * @returns {{name:string, body:string, index:number}[]}
 */
export function splitSteps(text) {
  const lines = text.split(/\r?\n/);
  const starts = [];
  lines.forEach((l, i) => {
    const m = /^\s*- name:\s*(.+?)\s*$/.exec(l);
    if (m) starts.push({ name: m[1], index: i });
  });
  return starts.map((s, i) => ({
    name: s.name,
    index: s.index,
    body: lines.slice(s.index, starts[i + 1] ? starts[i + 1].index : lines.length).join('\n'),
  }));
}

/**
 * 移动端那个 job 的步骤区间（按标记切）。
 *
 * ⚠️ 标记用「Build the brain runtime」—— 它**只**出现在移动端那个 job。
 *
 * @param {string} text
 * @returns {{steps:{name:string,body:string,index:number}[], from:number, to:number}|null}
 */
export function mobileJob(text) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.includes('Build the brain runtime'));
  if (at < 0) return null;
  // ⚠️ **job 的键在 2 空格缩进**（`jobs:` 的下一层）⇒ ⇒ 往上找最近的那一行。
  const jobKey = /^ {2}[A-Za-z0-9_-]+:\s*$/;
  let from = 0;
  for (let i = at; i >= 0; i -= 1) {
    if (jobKey.test(lines[i])) { from = i; break; }
  }
  let to = lines.length;
  for (let i = at + 1; i < lines.length; i += 1) {
    if (jobKey.test(lines[i])) { to = i; break; }
  }
  const body = lines.slice(from, to).join('\n');
  return { steps: splitSteps(body), from, to };
}

/**
 * 判据主体 —— **纯函数**（输入文本 ⇒ 输出违规清单）⇒ ⇒ 自检喂合成夹具。
 *
 * @param {{yml:string, script:string|null}} input
 * @returns {{id:string, file:string, why:string}[]}
 */
/**
 * 剥掉 shell 注释 —— **判据只认代码**。
 *
 * ⚠️ 为什么必须剥：判据的词元（`$env:TEMP` 之类）会出现在**注释里**
 *   （这份脚本的抬头就写着「为什么不用兄弟仓那个 .ps1」⇒ ⇒ 里面点名了那些
 *   Windows 专用路径）⇒ ⇒ 不剥 ⇒ ⇒ **注释自己把判据判红了** ⇒ ⇒ 假红。
 *
 * ⚠️ 同族旧案：`embedded_hippocampus_target.rs` 那条判据也是同一件事
 *   （注释里出现同一个字面量 ⇒ ⇒ 把「代码真的没了」判成还在）。
 *
 * @param {string} text
 * @returns {string}
 */
export function stripShellComments(text) {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('#')) return '';
      const m = /(^|\s)#.*$/.exec(line);
      if (!m) return line;
      return line.slice(0, m.index + m[1].length);
    })
    .join('\n');
}
export function judge({ yml, script }) {
  const bad = [];
  const add = (id, file, why) => bad.push({ id, file, why });
  const job = mobileJob(yml);
  if (!job) {
    add('M1', '.github/workflows/release.yml', '找不到「Build the brain runtime」那一步 ⇒ ⇒ 移动端那个 job 不编 .so ⇒ ⇒ 发出去的 APK 没有端脑运行时');
    return bad;
  }
  const steps = job.steps;
  const find = (pred) => steps.find(pred);

  // ── M1 移动端那个 job 必须自己编 .so ──────────────────────────────
  const build = find((s) => s.body.includes('build-android-ci.sh'));
  if (!build) {
    add('M1', '.github/workflows/release.yml', '移动端那个 job 没有调 scripts/build-android-ci.sh ⇒ ⇒ .so（不入 git）没人编 ⇒ ⇒ APK 里没有端脑运行时');
  }

  // ── M2 NDK 必须在编 .so 之前（**顺序**判据）────────────────────────
  const ndk = find((s) => s.name.includes('Accept Android SDK licenses'));
  if (!ndk) {
    add('M2', '.github/workflows/release.yml', '没有「Accept Android SDK licenses and install the pinned NDK」那一步 ⇒ ⇒ runner 镜像里没有钉死的那版 NDK ⇒ ⇒ 编 .so 必炸');
  } else if (build && ndk.index > build.index) {
    add('M2', '.github/workflows/release.yml', 'NDK 那一步排在编 .so **之后** ⇒ ⇒ 编 .so 时 NDK 还没装 ⇒ ⇒ 必炸（实测：release job 在出包之前就死）');
  }

  // ── M3 不许「shell: pwsh + bash 语法」 ────────────────────────────
  for (const s of steps) {
    if (!/shell:\s*pwsh/.test(s.body)) continue;
    for (const needle of BASH_ONLY) {
      if (s.body.includes(needle)) {
        add('M3', '.github/workflows/release.yml', `步骤「${s.name}」写着 shell: pwsh，却用了 bash 语法「${needle}」⇒ ⇒ PowerShell 把它当 Set-Variable 的别名 ⇒ ⇒ 步骤必炸`);
      }
    }
  }

  // ── M4 海马体那道闸必须在上传产物之前 ────────────────────────────
  const hippo = find((s) => s.body.includes('check-apk-hippocampus.mjs'));
  const upload = find((s) => s.name.includes('Upload artifact'));
  if (!hippo) {
    add('M4', '.github/workflows/release.yml', '移动端那个 job 没有跑 check-apk-hippocampus.mjs ⇒ ⇒ 「包里到底有没有海马体」没人判 ⇒ ⇒ 两份都是旧的时一致性闸照样绿');
  } else if (upload && hippo.index > upload.index) {
    add('M4', '.github/workflows/release.yml', '海马体那道闸排在「Upload artifact」**之后** ⇒ ⇒ 产物已经传出去了 ⇒ ⇒ 那一格没有门');
  }

  // ── M5+M6 本仓那份可移植脚本 ──────────────────────────────────────
  if (script === null) {
    add('M5', 'scripts/build-android-ci.sh', '读不到 scripts/build-android-ci.sh ⇒ ⇒ 判不了 ⇒ ⇒ 不许当绿');
    return bad;
  }
  // ⚠️ **判据只认代码** ⇒ ⇒ 注释里的同名词元不算（见 stripShellComments）。
  const code = stripShellComments(script);
  for (const needle of ['mobile-memory', 'FaceContent::Full', 'hippocampus_server', 'llvm-strip']) {
    if (!code.includes(needle)) {
      add('M5', 'scripts/build-android-ci.sh', `可移植脚本里没有「${needle}」⇒ ⇒ 那道出厂核验缺了 ⇒ ⇒ 编错了也照样出包`);
    }
  }
  for (const needle of WINDOWS_ONLY) {
    if (code.includes(needle)) {
      add('M6', 'scripts/build-android-ci.sh', `可移植脚本里还有 Windows 专用路径「${needle}」⇒ ⇒ 在 Linux runner 上那格是空的/指错的 ⇒ ⇒ 必炸`);
    }
  }
  // ⚠️ 反斜杠字面量路径（`Join-Path` 那族的等价物）⇒ ⇒ 抓「写死的分隔符」
  if (/Join-Path[^)\n]*['"][^'"\n]*\\/.test(code)) {
    add('M6', 'scripts/build-android-ci.sh', '可移植脚本里有「Join-Path 配反斜杠字面量」⇒ ⇒ 在 Linux 上那格指不到东西');
  }
  return bad;
}

function selfTest() {
  const checks = [];
  const ok = (name, cond) => checks.push([name, !!cond]);

  // ── 夹具：一份**绿的** workflow（形状与真件同形）───────────────────
  const good = [
    'jobs:',
    '  mobile:',
    '    steps:',
    '      - name: Accept Android SDK licenses and install the pinned NDK',
    '        shell: bash',
    '        run: |',
    '          sdkmanager "ndk;30.0.14904198"',
    '      - name: Build the brain runtime (libencephalon.so, hippocampus)',
    '        shell: bash',
    '        run: bash shadow/scripts/build-android-ci.sh',
    '      - name: Verify the shipped APK carries the hippocampus',
    '        shell: bash',
    '        run: |',
    '          node shadow/scripts/check-apk-hippocampus.mjs --apk x.apk',
    '      - name: Upload artifact',
    '        uses: actions/upload-artifact@v7',
  ].join('\n');
  const goodScript = [
    'FEATURES=mobile-memory',
    'FaceContent::Full',
    'hippocampus_server',
    'llvm-strip',
  ].join('\n');

  ok('绿夹具：零违规', judge({ yml: good, script: goodScript }).length === 0);

  // ── M1：编 .so 那一步没了 ────────────────────────────────────────
  const noBuild = good.replace('        run: bash shadow/scripts/build-android-ci.sh\n', '');
  ok('M1：不编 .so ⇒ ⇒ 判红', judge({ yml: noBuild, script: goodScript }).some((b) => b.id === 'M1'));

  // ── M2：NDK 排在编 .so **之后** ⇒ ⇒ 判红（**顺序**那一格）──────
  const swapped = [
    'jobs:',
    '  mobile:',
    '    steps:',
    '      - name: Build the brain runtime (libencephalon.so, hippocampus)',
    '        shell: bash',
    '        run: bash shadow/scripts/build-android-ci.sh',
    '      - name: Accept Android SDK licenses and install the pinned NDK',
    '        shell: bash',
    '        run: |',
    '          sdkmanager "ndk;30.0.14904198"',
    '      - name: Upload artifact',
    '        uses: actions/upload-artifact@v7',
  ].join('\n');
  ok('M2：NDK 排在后面 ⇒ ⇒ 判红', judge({ yml: swapped, script: goodScript }).some((b) => b.id === 'M2'));

  // ── M3：shell: pwsh + bash 语法 ──────────────────────────────────
  const NL = String.fromCharCode(10);
  const pwshBash = good
    .replace(
      '        run: |' + NL + '          node shadow/scripts/check-apk-hippocampus.mjs --apk x.apk',
      '        run: |' + NL + '          set +e' + NL + '          node shadow/scripts/check-apk-hippocampus.mjs --apk x.apk',
    )
    .replace(
      '        shell: bash' + NL + '        run: |' + NL + '          set +e',
      '        shell: pwsh' + NL + '        run: |' + NL + '          set +e',
    );
  ok('M3：pwsh + bash 语法 ⇒ ⇒ 判红', judge({ yml: pwshBash, script: goodScript }).some((b) => b.id === 'M3'));

  // ── M4：海马体那道闸排在上传之后 ⇒ ⇒ 判红 ────────────────────────
  const afterUpload = [
    'jobs:',
    '  mobile:',
    '    steps:',
    '      - name: Build the brain runtime (libencephalon.so, hippocampus)',
    '        shell: bash',
    '        run: bash shadow/scripts/build-android-ci.sh',
    '      - name: Upload artifact',
    '        uses: actions/upload-artifact@v7',
    '      - name: Verify the shipped APK carries the hippocampus',
    '        shell: bash',
    '        run: |',
    '          node shadow/scripts/check-apk-hippocampus.mjs --apk x.apk',
  ].join('\n');
  ok('M4：闸排在上传之后 ⇒ ⇒ 判红', judge({ yml: afterUpload, script: goodScript }).some((b) => b.id === 'M4'));

  // ── M5/M6：脚本缺核验 / 带 Windows 路径 ⇒ ⇒ 判红 ─────────────────
  ok('M5：脚本缺出厂核验 ⇒ ⇒ 判红', judge({ yml: good, script: 'FEATURES=mobile-memory' }).some((b) => b.id === 'M5'));
  ok('M6：脚本带 $env:TEMP ⇒ ⇒ 判红', judge({ yml: good, script: goodScript + '\n$env:TEMP' }).some((b) => b.id === 'M6'));

  // ── 纯函数性 ─────────────────────────────────────────────────────
  ok('纯函数 ⇒ ⇒ 两次调用同结果', JSON.stringify(judge({ yml: good, script: goodScript })) === JSON.stringify(judge({ yml: good, script: goodScript })));

  let bad = 0;
  for (const [name, passed] of checks) {
    console.log((passed ? '  [PASS] ' : '  [FAIL] ') + name);
    if (!passed) bad += 1;
  }
  console.log('  自检：' + (checks.length - bad) + '/' + checks.length);
  if (bad > 0) {
    console.error('❌ 自检没过 ⇒ 闸门自己不可信');
    process.exit(1);
  }
  console.log('✅ 自检通过');
  process.exit(0);
}

function check() {
  if (!existsSync(RELEASE_YML)) {
    console.error('❌ 找不到 release.yml ⇒ 闸门自己坏了');
    process.exit(2);
  }
  const yml = readFileSync(RELEASE_YML, 'utf8');
  const script = existsSync(BUILD_SCRIPT) ? readFileSync(BUILD_SCRIPT, 'utf8') : null;
  const bad = judge({ yml, script });
  if (bad.length === 0) {
    console.log('✅ 发布链 · 移动端端脑运行时：' + RULE_COUNT + ' 条判据全绿');
    console.log('   （.so 由 CI 自己编 ✔｜NDK 在编 .so 之前 ✔｜没有 shell/语法错配 ✔');
    console.log('   ｜海马体那道闸在上传之前 ✔｜脚本自带出厂核验 ✔｜脚本可移植 ✔）');
    process.exit(0);
  }
  console.error('❌ 发布链 · 移动端端脑运行时：' + bad.length + ' 条红');
  for (const b of bad) {
    console.error('   [' + b.id + '] ' + b.file);
    console.error('      ⇒ ' + b.why);
  }
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) selfTest();
else check();
