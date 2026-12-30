#!/usr/bin/env node
/**
 * 桌面端**发行入口** —— 「发行档切 GPU 档」的那一格。
 *
 * # 这条不变量是什么
 *
 * 「neuron 支持 GPU／FlashAttention」这句话，只有在**真正发出去的那个二进制**
 * 里真带着 CUDA／FA 时才成立。
 *
 * 实测（2026-11-25 之前）：发布工作流的 desktop job 跑的是 pnpm tauri build
 * ⇒ ⇒ **不带任何 feature** ⇒ ⇒ 发出去的三个平台全是 CPU 档
 * ⇒ ⇒ GPU 与 FA 那两条路在**出厂二进制里根本不存在**（不是「慢」，是「没有」）。
 *
 * # 这个脚本做什么
 *
 * · **档位只许从渠道表取**（scripts/neuron-channels.json）⇒ ⇒ 发行链不许硬编码
 *   feature ⇒ ⇒ 表与发行不许各说各的（闸 G19 钉住）。
 * · **构建期前置条件要先查**（GPU 档要 nvcc）⇒ ⇒ 查不到 ⇒ ⇒ **退 CPU 档并出声**
 *   ⇒ ⇒ **不许假装着 GPU 档**（那会让发行产物与表对不上，而且没人知道）。
 * · **Windows 上要把 MSVC 环境注进来**（nvcc 要 cl.exe ＋ INCLUDE/LIB）
 *   ⇒ ⇒ 不注入就是「nvcc fatal: Cannot find compiler 'cl.exe' in PATH」。
 * · **CUDA 13.x 的两个上游 bug 要绕**（NVCC_PREPEND_FLAGS）⇒ ⇒ 不绕就是
 *   空错误信息（nvcc 死在 CCCL 头文件的 #error C1189）。
 *
 * # 用法
 *
 *   node scripts/release-desktop.mjs --dry-run     # 只报决策，不构建
 *   node scripts/release-desktop.mjs                # 真构建
 *   node scripts/release-desktop.mjs --json         # 机器可读（闸／CI 用）
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP = join(ROOT, 'shadow-desktop');
const TABLE_PATH = join(ROOT, 'scripts', 'neuron-channels.json');

const PLATFORM = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const AS_JSON = argv.includes('--json');

function fail(msg) {
  if (AS_JSON) console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
  else console.error('[release-desktop] ❌ ' + msg);
  process.exit(1);
}

if (!existsSync(TABLE_PATH)) fail('读不到渠道表 ' + TABLE_PATH);
let table;
try {
  table = JSON.parse(readFileSync(TABLE_PATH, 'utf8'));
} catch (e) {
  fail('渠道表读不成：' + e.message);
}
const channels = (table && table.channels) || [];

/** 一个可执行文件在不在 PATH 里？ */
function probeWhere(name, env) {
  const probe = process.platform === 'win32'
    ? spawnSync('cmd', ['/c', 'where ' + name], { encoding: 'utf8', env })
    : spawnSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8', env });
  const out = (probe.stdout || '').trim();
  return { ok: probe.status === 0 && out.length > 0, detail: out.split(/\r?\n/)[0] || '' };
}

/** libclang 在不在？（llama-cpp-rs 的 bindgen 要它 —— 缺了在 build.rs 就挂） */
function probeLibclang() {
  if (process.env.LIBCLANG_PATH && existsSync(process.env.LIBCLANG_PATH)) {
    return { ok: true, detail: 'LIBCLANG_PATH=' + process.env.LIBCLANG_PATH };
  }
  const names = process.platform === 'win32' ? ['libclang.dll'] : ['libclang.so', 'libclang.so.1'];
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(process.platform === 'win32' ? ';' : ':')) {
    if (!dir) continue;
    for (const n of names) {
      const p = join(dir, n);
      if (existsSync(p)) return { ok: true, detail: p };
    }
  }
  const cfg = probeWhere('llvm-config');
  return { ok: cfg.ok, detail: cfg.ok ? cfg.detail : 'PATH 里没有 libclang（也没有 llvm-config）' };
}

/**
 * CUDA 大版本对不对？（2026-12-28 desktop-gpu 档修通那一刀加的）
 *
 * ⚠⚠️ **为什么必须有它** —— 渠道表 `desktop-gpu` 的 `requires` 里写着「CUDA 13」
 *   （CUDA 大版本下限必须进判据：随包那 5 件 CUDA dll 是 CUDA 13 一代 ⇒ ⇒ 构建机
 *   编出来的必须是同一代 ⇒ ⇒ 不许多代混装）。而这一段的匹配器**只认**那几个原子词
 *   （nvcc／cmake／ninja／libclang／工具链）⇒ ⇒ 「CUDA 13」若没有专门的探针 ⇒ ⇒
 *   走 `!probes.length` 那条 **fail-closed** 分支 ⇒ ⇒ 判「不认识的前置条件」⇒ ⇒
 *   **desktop-gpu 档被判不满足** ⇒ ⇒ 发行入口**退到 desktop-cpu** ⇒ ⇒
 *   **GPU 档在发行链上根本发不出去**（2026-12-28 实测出来的洞）。
 * ⇒ ⇒ 所以这里补一个探针：跑 `nvcc --version` 读出**大版本号**，与要求里的
 *   「CUDA N」比对 ⇒ ⇒ **大版本进得了判据** ⇒ ⇒ 装到 CUDA 14／12 时判得出来。
 *
 * ⚠ **fail-closed**（同上一段的口径）：**读不到 nvcc 的版本** ⇒ ⇒ 判不满足
 *   （不许把「不知道」当「满足」）。
 */
function probeCudaMajor(minMajor) {
  const probe = spawnSync('nvcc', ['--version'], { encoding: 'utf8' });
  const out = ((probe.stdout || '') + '\n' + (probe.stderr || '')).trim();
  const m = out.match(/release\s+(\d+)\.(\d+)/i) || out.match(/V(\d+)\.(\d+)/i);
  if (!m) {
    return {
      ok: false,
      detail: '读不到 nvcc 的版本号（nvcc 不在 PATH，或 --version 没给出 release X.Y）',
    };
  }
  const major = Number(m[1]);
  const minor = Number(m[2]);
  if (major < minMajor) {
    return {
      ok: false,
      detail: 'CUDA ' + major + '.' + minor + ' < 要求的 ' + minMajor + ' 一代',
    };
  }
  return { ok: true, detail: 'CUDA ' + major + '.' + minor + '（≥ ' + minMajor + ' 一代）' };
}

/** C++ 工具链在不在？（Windows 上＝装了 C++ 工具的 Visual Studio；别的平台＝c++／g++） */
function probeCxx() {
  if (process.platform === 'win32') {
    const vs = vsInstallPath();
    if (vs) return { ok: true, detail: vs };
    return { ok: false, detail: '没找到装了 C++ 工具的 Visual Studio（vswhere 查不到）' };
  }
  for (const c of ['c++', 'g++', 'clang++']) {
    const r = probeWhere(c);
    if (r.ok) return { ok: true, detail: r.detail };
  }
  return { ok: false, detail: 'PATH 里没有 c++／g++／clang++' };
}

/**
 * 构建期前置条件满足吗？
 *
 * ⚠ **2026-12-10 扩了一档**：这一刀让**每个引擎都进每个渠道** ⇒ ⇒ 而
 * llamacpp 那一档**构建期要 cmake ＋ C++ 工具链 ＋ libclang** ⇒ ⇒ 若这里
 * 只会认「nvcc」⇒ ⇒ 那条前置条件会被当成「不认识」⇒ ⇒ **每一档都判不满足**
 * ⇒ ⇒ 发行链直接瘫掉 ⇒ ⇒ ⇒ 而「瘫掉」长得像「门坏了」⇒ ⇒ ⇒ 真因被藏起来。
 * ⇒ ⇒ 所以：**需求串里点名的每一件，都要真的在**；一件都不认识 ⇒ ⇒ 判不满足
 * （**fail-closed**：不认识 ≠ 当它满足）。
 */
function requirementMet(req) {
  const text = String(req).toLowerCase();
  // ⚠⚠️ **否定句不许进 requires**（2026-12-20 真机实测）——
  //   关键词匹配器把整句当成「一袋 AND 要求」⇒ ⇒ 一句「libclang 不是前提〔…〕」
  //   会让 libclang **变成硬要求**⇒ ⇒ 而那句自己写明它**不是**前提
  //   ⇒ ⇒ 于是发行入口在**任何没装 libclang 的机器上**都判「没有一条渠道能发行」
  //   ⇒ ⇒ 2026-12-20 实测：cmake ✔／ninja ✔／C++ 工具链 ✔ 三样都在
  //   ⇒ ⇒ 只被 libclang 判死 ⇒ ⇒ **整条发行链瘫掉**。
  //   ⇒ ⇒ 否定说明请写进 note；requires 只许写**原子需求词**。
  if (/不是前提|不需要|无需|not required/.test(text)) {
    return {
      ok: false,
      detail:
        '这一条把否定写进了 requires（关键词匹配器会把否定句里的词当硬要求）' +
        '⇒ ⇒ 请把否定说明挪进 note，requires 只写原子需求词',
    };
  }
  const probes = [];
  if (text.includes('nvcc')) probes.push(['nvcc', probeWhere('nvcc')]);
  if (text.includes('cmake')) probes.push(['cmake', probeWhere('cmake')]);
  if (text.includes('ninja')) probes.push(['ninja', probeWhere('ninja')]);
  if (text.includes('libclang')) probes.push(['libclang', probeLibclang()]);
  if (text.includes('工具链')) probes.push(['C++ 工具链', probeCxx()]);
  // ⚠ **CUDA 大版本**（2026-12-28）—— 形如「CUDA 13」⇒ ⇒ 读 nvcc --version 的大版本比对
  const cudaMajor = text.match(/cuda\s+(\d+)/);
  if (cudaMajor) probes.push(['CUDA ' + cudaMajor[1], probeCudaMajor(Number(cudaMajor[1]))]);
  if (!probes.length) {
    return { ok: false, detail: '不认识的前置条件：' + req + '（不许当它满足 —— fail-closed）' };
  }
  const missing = probes.filter(([, p]) => !p.ok);
  if (missing.length) {
    return {
      ok: false,
      detail: missing.map(([n, p]) => n + ' **不在**（' + (p.detail || '查不到') + '）').join('；'),
    };
  }
  return { ok: true, detail: probes.map(([n, p]) => n + ' ✔（' + (p.detail || '') + '）').join('；') };
}

/** 这一档能不能在这个平台上发？（平台的 GPU 后端与这一档的后端必须一致） */
function platformFits(ch) {
  const list = ch.platforms || [];
  if (!list.length) return { ok: false, detail: '这一档没写 platforms ⇒ ⇒ 判不了它能在哪儿发' };
  if (!list.includes(PLATFORM)) {
    const backends = list.map((p) => (table.platforms && table.platforms[p] ? table.platforms[p].gpu_backend : '?')).join('/');
    return { ok: false, detail: '这一档只发 ' + list.join('/') + '（后端 ' + backends + '），当前平台是 ' + PLATFORM };
  }
  if (ch.gpu_backend) {
    const want = table.platforms && table.platforms[PLATFORM] && table.platforms[PLATFORM].gpu_backend;
    if (want && want !== ch.gpu_backend) {
      return { ok: false, detail: '当前平台的 GPU 后端是 ' + want + '，而这一档的后端是 ' + ch.gpu_backend + ' ⇒ ⇒ 对不上' };
    }
  }
  return { ok: true, detail: PLATFORM + ' 在这一档的 platforms 里（后端 ' + (ch.gpu_backend || 'cpu') + '）' };
}

const candidates = channels.filter((c) => c.host === 'desktop');
if (!candidates.length) fail('渠道表里没有 desktop 的渠道');

// ⚠ **GPU 档优先** —— 先问「能不能发 GPU 档」，不行才退 CPU 档。
const ordered = candidates.slice().sort((a, b) => {
  const ga = a.gpu_backend && a.gpu_backend !== 'cpu' ? 0 : 1;
  const gb = b.gpu_backend && b.gpu_backend !== 'cpu' ? 0 : 1;
  return ga - gb;
});

let chosen = null;
let degraded = null;
const notes = [];

for (const ch of ordered) {
  const fit = platformFits(ch);
  if (!fit.ok) { notes.push(ch.id + '：' + fit.detail); continue; }
  const rel = ch.release;
  if (!rel) { notes.push(ch.id + '：没有 release 段 ⇒ ⇒ 不作发行档'); continue; }
  const unmet = [];
  for (const r of rel.requires || []) {
    const m = requirementMet(r);
    if (!m.ok) unmet.push(r + '（' + m.detail + '）');
  }
  if (unmet.length) {
    notes.push(ch.id + '：构建期前置条件不满足 —— ' + unmet.join('、'));
    // ⚠ 退档的目标是**渠道表点名的那个 CPU 渠道**，不是「这一档自己」。
    const targetId = String(rel.missing_requirement_behavior || '').replace(/^fallback-to-/, '').replace(/-and-say-so$/, '');
    const target = candidates.find((c) => c.id === targetId);
    if (target && !degraded) {
      // ⚠⚠️ **退档的目标自己也得编得过** —— 2026-12-10 实测：这一刀让每个引擎都进
      //   每个渠道 ⇒ ⇒ desktop-cpu 现在也要 cmake ＋ C++ 工具链 ＋ libclang ⇒ ⇒
      //   ⇒ 一台没有 CMake 的机器上，GPU 档退到 CPU 档 ⇒ ⇒ 而 CPU 档**也编不过**
      //   ⇒ ⇒ 若这里不查，退档就会把「编不出来的档」当成退路 ⇒ ⇒ **静默编出
      //   一个缺腿的产物** ⇒ ⇒ ⇒ 失败长得像成功。
      const targetUnmet = [];
      for (const r of (target.release && target.release.requires) || []) {
        const m = requirementMet(r);
        if (!m.ok) targetUnmet.push(r + '（' + m.detail + '）');
      }
      if (targetUnmet.length) {
        notes.push(target.id + '：**退档目标自己的前置条件也不满足** —— ' + targetUnmet.join('、') + ' ⇒ ⇒ 不许拿它当退路（会静默编出一个缺腿的产物）');
      } else {
        degraded = { target, unmet, from: ch.id };
      }
    }
    continue;
  }
  chosen = ch;
  break;
}

if (!chosen && degraded) chosen = degraded.target;
if (!chosen) fail('没有一条渠道能在当前平台发行（' + notes.join('；') + '）');

const features = chosen.features || [];
const cmd = (chosen.release && chosen.release.command) || 'pnpm tauri build';

const decision = {
  ok: true,
  platform: PLATFORM,
  channel: chosen.id,
  gpu_backend: chosen.gpu_backend || 'cpu',
  features,
  command: cmd,
  degraded: !!degraded,
  degraded_reason: degraded
    ? (degraded.from + ' 的构建期前置条件不满足（' + degraded.unmet.join('、') + '）⇒ ⇒ 按渠道表退到 ' + chosen.id)
    : null,
  notes,
};

if (AS_JSON) {
  console.log(JSON.stringify(decision, null, 2));
} else {
  console.log('[release-desktop] 平台：' + PLATFORM);
  for (const n of notes) console.log('[release-desktop] · ' + n);
  if (degraded) {
    console.log('[release-desktop] ⚠️ **退 CPU 档** —— ' + decision.degraded_reason);
    console.log('[release-desktop] ⚠️ 这一档**没有** CUDA／FA（GPU 那条路在出厂二进制里根本不存在）');
  } else {
    console.log('[release-desktop] 决定：**' + chosen.id + '**（后端 ' + decision.gpu_backend + '，features = ' + (features.join(',') || '空') + '）');
  }
  console.log('[release-desktop] 命令：' + cmd);
}

if (DRY) {
  console.log('[release-desktop] --dry-run ⇒ ⇒ 不构建。');
  process.exit(0);
}

// ---- Windows：把 MSVC 环境注进来（nvcc 要 cl.exe） ----
function vsInstallPath() {
  if (process.env.SHADOW_VS_PATH) return process.env.SHADOW_VS_PATH;
  const vswhere = join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  if (existsSync(vswhere)) {
    const res = spawnSync(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { encoding: 'utf8' });
    if (res.status === 0 && (res.stdout || '').trim()) return res.stdout.trim();
  }
  return null;
}

function msvcEnv() {
  if (process.platform !== 'win32') return {};
  const root = vsInstallPath();
  if (!root) return {};
  const vcvars = join(root, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  if (!existsSync(vcvars)) return {};
  // ⚠⚠️ **路径必须放进环境变量**（2026-12-20 真机实测）——
  //   直接把带引号的路径塞进 spawnSync 的参数 ⇒ ⇒ node 会把内层引号转义成 \"
  //   ⇒ ⇒ cmd 收到的是 \"C:\...\vcvars64.bat\" ⇒ ⇒ cmd 把它当成命令名
  //   ⇒ ⇒ 「'…' 不是内部或外部命令」⇒ ⇒ **注入静默失败**（res.status !== 0）
  //   ⇒ ⇒ 脚本接着「没找到 MSVC 环境」往下编 ⇒ ⇒ 出来的产物没有 C++ 工具链。
  //   实测两写法对照：A＝原写法 rc=1（env 行数=1）；B＝环境变量传路径 rc=0
  //   （env 行数=115，where cl.exe ⇒ VC\Tools\MSVC\14.52.37025\bin\Hostx64\x64\cl.exe）。
  const res = spawnSync('cmd', ['/c', 'call %SHADOW_VCVARS64% >nul && set'], {
    encoding: 'utf8',
    env: { ...process.env, SHADOW_VCVARS64: '"' + vcvars + '"' },
  });
  if (res.status !== 0) return {};
  const env = {};
  for (const line of (res.stdout || '').split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i <= 0) continue;
    env[line.slice(0, i)] = line.slice(i + 1);
  }
  return env;
}

const extraEnv = {};
if (process.platform === 'win32') {
  const m = msvcEnv();
  const injected = Object.keys(m).length;
  if (injected) {
    Object.assign(extraEnv, m);
    console.log('[release-desktop] MSVC 环境已注入（cl.exe 在 PATH 里）');
  }
  // ⚠⚠️ **注入失败不许降级往下编**（2026-12-20）——
  //   原来只打一行「⚠️ 没找到 MSVC 环境」就继续 ⇒ ⇒ 编译期第一处 cc crate 才炸
  //   （或者更糟：编出一个缺腿的产物）⇒ ⇒ **没有工具链的产物不算产物**
  //   ⇒ ⇒ 这里硬停并出声（失败要说清是哪一件缺了）。
  if (!injected && !probeWhere('cl.exe', { ...process.env, ...extraEnv }).ok) {
    fail(
      'MSVC 环境注入失败（vcvars64 调不起来，或 cl.exe 不在 PATH）⇒ ⇒ **不构建** —— ' +
      '没有 C++ 工具链的桌面端产物不算产物（llama.cpp 的 build.rs 自己编 C++）',
    );
  }
  // ⚠️ CUDA 13.x 的两个上游 bug（candle-kernels 的 build.rs 缺 /Zc:preprocessor；
  //    mistral.rs 的 marlin 内核缺 <string>）⇒ ⇒ 不注入就是空错误信息。
  if (!process.env.NVCC_PREPEND_FLAGS) {
    extraEnv.NVCC_PREPEND_FLAGS = '-include string -Xcompiler /Zc:preprocessor';
    console.log('[release-desktop] NVCC_PREPEND_FLAGS 已注入（CUDA 13.x 的两个上游 bug 的本地绕法）');
  }
}

// ---- 发行前：把内置权重拉进 resources/（「零配置」的闭环那一半） ----
//
// ⚠️ 「用户零配置」⇒ ⇒ **发行机也不配置** ⇒ ⇒ 拉取必须**自动发生**；
// ⚠️ 权重是 4.4 MB 二进制 ⇒ ⇒ **不入库** ⇒ ⇒ 发行构建前必须先把它拉下来；
// ⚠️ 对不上 sha256 ⇒ ⇒ 拉取器**不装坏字节**并以退出码 2 失败 ⇒ ⇒
//    这里必须**失败退出** ⇒ ⇒ 「宁可没有包，不发一个没有权重的包」。
const bundled = chosen.bundled_models || [];
if (bundled.length) {
  console.log('[release-desktop] 拉内置权重（' + bundled.length + ' 个）……');
  const fetchRes = spawnSync('node', [join(ROOT, 'scripts', 'fetch-bundled-models.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: false,
  });
  if (fetchRes.status !== 0) {
    console.error("[release-desktop] ❌ 内置权重拉取／校验失败 ⇒ ⇒ **不构建**（宁可没有包，不发一个没有权重的包）");
    process.exit(fetchRes.status === null ? 1 : fetchRes.status);
  }
}

const res = spawnSync(cmd, {
  cwd: DESKTOP,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, ...extraEnv },
});
process.exit(res.status === null ? 1 : res.status);
