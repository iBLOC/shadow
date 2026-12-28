#!/usr/bin/env node
/**
 * desktop-gpu 档**构建期 CUDA 前置**闸 —— 「CUDA 版本」与「随包 CUDA dll」两族。
 * ============================================================================
 *
 * ## 它补的是哪一格（2026-12-28 desktop-gpu 出包那一刀实测出来的）
 *
 * 上一轮出包时 desktop-gpu 档在本机**编不过**（EXIT=101）⇒ ⇒ 根因查实是
 * `cuda-bindings` 在 **Windows MSVC ABI** 下把「全非负」的 CUDA 驱动枚举生成成
 * **有符号** `c_int`，而 CUDA 13.4 的 `cuda.h` 把 driver flags 形参声明成裸
 * `unsigned int` ⇒ ⇒ 两者错配 ⇒ ⇒ `cuda-core` 炸 17 个 `expected u32, found i32`。
 *
 * ⚠ **这件事暴露了渠道表上的一个真洞**：`release-desktop.mjs` 的 `requires` 匹配器
 *   只认「nvcc／cmake／ninja／libclang／C++ 工具链」这几个**原子词**
 *   ⇒ ⇒ **`nvcc` 在就算满足** ⇒ ⇒ **CUDA 大版本根本不在判据里**
 *   ⇒ ⇒ 发行 runner 装到 CUDA 14／12 时这一格**判不出来**
 *   ⇒ ⇒ 「GPU 档能在 CUDA 14 上编过」这句话今天是**没有判据支撑的**。
 *
 * ## 三族判据
 *
 *   C1 **CUDA 大版本下限写进渠道表**（`requires` 里不许只写「nvcc」）
 *      —— 渠道表必须写清 **支持的大版本**（CUDA 13 一代）＋ **为什么**。
 *   C2 **随包 CUDA dll 的口径**（`scripts/cuda-runtime-artifacts.json`）
 *      —— ① 那 5 件 CUDA dll **必须在清单里**（GPU 档要带走它们）；
 *      —— ② 清单里的 **sha256 与 bytes 必须两两自洽**（不许自相矛盾）；
 *      —— ③ **CUDA 大版本必须与 C1 的下限同代**（不许多代混装）。
 *   C3 **上游修法有出处**（本仓 vendored `cuda-bindings` 的那处改写）
 *      —— ① vendor 副本必须真的在改写那 9 个枚举（不许改坏成别的）；
 *      —— ② 改写处必须**写着上游出处**（不许变成「本机自创的偏方」）。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违反口径的条目）｜ 2 判不了（读不到源 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-desktop-gpu-cuda-prereq.mjs
 *   node scripts/check-desktop-gpu-cuda-prereq.mjs --self-test
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

const PATHS = {
  channels: join(ROOT, 'scripts', 'neuron-channels.json'),
  artifacts: join(ROOT, 'scripts', 'cuda-runtime-artifacts.json'),
  vendorBuild: join(ROOT, 'shadow-desktop', 'src-tauri', 'vendor', 'cuda-bindings', 'build.rs'),
  desktopToml: join(ROOT, 'shadow-desktop', 'src-tauri', 'Cargo.toml'),
};

/** 上游那 9 个「全非负」的 CUDA 驱动枚举 —— 与上游 d9430b0a 逐字一致。 */
export const POSITIVE_ENUMS = [
  'CUstream_flags_enum',
  'CUlaunchAttributeID_enum',
  'CUctx_flags_enum',
  'CUevent_flags_enum',
  'CUevent_wait_flags_enum',
  'cudaError_enum',
  'CUdevice_attribute_enum',
  'CUfunction_attribute_enum',
  'CUjit_option_enum',
];

/** 上游出处 —— 写进 vendor 副本的注释里，也写进本闸的判据。 */
export const UPSTREAM = {
  repo: 'NVIDIA/cuda-rust',
  commit: 'd9430b0a167a9a60ecdcc824bf8836cdd5708c50',
  pr: 1473,
  title: 'fix: standardize non-negative enum types for windows msvc',
  date: '2026-11-12',
};

/** 渠道表里的 GPU 档必须声明它支持的 CUDA 大版本（与随包 dll 同代）。 */
export const REQUIRED_CUDA_MAJOR = 13;

function readText(p) {
  if (!existsSync(p)) return null;
  return readFileSync(p, 'utf8');
}

function readJson(p) {
  const t = readText(p);
  if (t === null) return null;
  try { return JSON.parse(t); } catch { return null; }
}

/** C1 —— 渠道表必须写清 CUDA 大版本下限。 */
export function checkChannelCudaVersion(channels) {
  const failures = [];
  const gpu = (channels.channels || []).find((c) => c.id === 'desktop-gpu');
  if (!gpu) return { failures: ['渠道表里没有 desktop-gpu 这一档'] };
  const req = (gpu.release && gpu.release.requires) || [];
  const text = req.join(' ');
  const declared = /cuda\s*(\d+)/i.exec(text);
  if (!declared) {
    failures.push(
      'desktop-gpu 的 release.requires 里没有写 CUDA 大版本（现在只有「nvcc」）' +
        ' ⇒ ⇒ 「CUDA 13 能编过」这件事没有判据支撑 ⇒ ⇒ 发行 runner 装到别的版本时判不出来',
    );
  } else if (Number(declared[1]) !== REQUIRED_CUDA_MAJOR) {
    failures.push(
      'desktop-gpu 的 release.requires 写的 CUDA 大版本是 ' + declared[1] +
        ' ⇒ ⇒ 应当是 ' + REQUIRED_CUDA_MAJOR + '（与随包 CUDA 13 一代 dll 同代）',
    );
  }
  const setup = (gpu.release && gpu.release.runner_setup && gpu.release.runner_setup.windows) || '';
  if (!/--version|--version=|\d+\.\d+/.test(setup)) {
    failures.push(
      'desktop-gpu 的 runner_setup.windows 没有钉 CUDA 版本（现在是无版本的 ' +
        '「choco install cuda-toolkit」⇒ ⇒ 下一个发行 runner 会装到任意版本）',
    );
  }
  return { failures };
}

/** C2 —— 随包 CUDA dll 的口径。 */
export function checkBundledArtifacts(manifest) {
  const failures = [];
  if (!manifest) return { failures: ['读不到 scripts/cuda-runtime-artifacts.json'] };
  const models = manifest.models || [];
  const need = [
    'bin/onnxruntime_providers_cuda.dll',
    'bin/onnxruntime_providers_tensorrt.dll',
    'bin/cudart64_13.dll',
    'bin/cublas64_13.dll',
    'bin/cublasLt64_13.dll',
  ];
  const byFile = new Map(models.map((m) => [m.file, m]));
  for (const f of need) {
    const m = byFile.get(f);
    if (!m) {
      failures.push('随包清单里没有 ' + f + ' ⇒ ⇒ GPU 档带走 CUDA 运行物这一格缺件');
      continue;
    }
    if (!/^[0-9A-F]{64}$/.test(String(m.sha256 || ''))) {
      failures.push(f + ' 的 sha256 不是 64 位十六进制（不许写占位）');
    }
    if (!Number.isInteger(m.bytes) || m.bytes <= 0) {
      failures.push(f + ' 的 bytes 不是正整数');
    }
  }
  // 大版本同代：清单里的 CUDA dll 文件名带 _13 ⇒ ⇒ 必须与 C1 的下限同代。
  const majors = new Set();
  for (const m of models) {
    const hit = /cudart64_(\d+)\.dll/.exec(m.file || '');
    if (hit) majors.add(Number(hit[1]));
  }
  for (const m of majors) {
    if (m !== REQUIRED_CUDA_MAJOR) {
      failures.push(
        '随包 CUDA dll 的大版本是 ' + m + ' ⇒ ⇒ 与渠道表声明的 CUDA ' + REQUIRED_CUDA_MAJOR +
          ' 不同代 ⇒ ⇒ 构建机编出来的与随包带走的不是一套 CUDA',
      );
    }
  }
  return { failures };
}

/** C3 —— 上游修法有出处（vendor 副本里那处改写）。 */
export function checkVendorPatch(vendorBuild, desktopToml) {
  const failures = [];
  if (vendorBuild === null) {
    return { failures: ['读不到 vendor/cuda-bindings/build.rs'] };
  }
  for (const e of POSITIVE_ENUMS) {
    if (!vendorBuild.includes('"' + e + '"')) {
      failures.push('vendor 副本的枚举清单里没有 ' + e + ' ⇒ ⇒ 与上游那份不一致（不许改坏）');
    }
  }
  if (!vendorBuild.includes('::core::ffi::c_uint')) {
    failures.push('vendor 副本里没有把枚举改写成 ::core::ffi::c_uint ⇒ ⇒ 那处修法不见了');
  }
  if (!vendorBuild.includes(UPSTREAM.commit.slice(0, 12))) {
    failures.push(
      'vendor 副本里没有写上游出处（' + UPSTREAM.commit.slice(0, 12) + '）⇒ ⇒ 这处改写会变成「本机自创的偏方」',
    );
  }
  if (desktopToml !== null && !/cuda-bindings\s*=\s*\{\s*path\s*=\s*"vendor\/cuda-bindings"/.test(desktopToml)) {
    failures.push('shadow-desktop 的 Cargo.toml 里没有把 cuda-bindings 指到 vendor/cuda-bindings ⇒ ⇒ 改白改了');
  }
  return { failures };
}

function runAll(src) {
  const failures = [];
  if (src.channels === null || src.artifacts === null || src.vendorBuild === null) {
    return { failures: ['判据源读不全（判不了 ≠ 没问题）'], cannotJudge: true };
  }
  failures.push(...checkChannelCudaVersion(src.channels).failures);
  failures.push(...checkBundledArtifacts(src.artifacts).failures);
  failures.push(...checkVendorPatch(src.vendorBuild, src.desktopToml).failures);
  return { failures, cannotJudge: false };
}

/** 自检：每族判据都必须**有变异用例**（改坏必须会红）＋ 一条正控（干净必须不红）。 */
export function selfTest() {
  const cases = [];
  const base = {
    channels: { channels: [{ id: 'desktop-gpu', release: { requires: ['nvcc', 'cmake', 'ninja', 'C++ 工具链', 'CUDA 13'], runner_setup: { windows: 'choco install cuda-toolkit --version=13.4.1 -y --no-progress' } } }] },
    artifacts: { models: [
      { file: 'bin/onnxruntime_providers_cuda.dll', sha256: 'A'.repeat(64), bytes: 1 },
      { file: 'bin/onnxruntime_providers_tensorrt.dll', sha256: 'B'.repeat(64), bytes: 1 },
      { file: 'bin/cudart64_13.dll', sha256: 'C'.repeat(64), bytes: 1 },
      { file: 'bin/cublas64_13.dll', sha256: 'D'.repeat(64), bytes: 1 },
      { file: 'bin/cublasLt64_13.dll', sha256: 'E'.repeat(64), bytes: 1 },
    ] },
    vendorBuild: POSITIVE_ENUMS.map((e) => '"' + e + '"').join('\n') + '\n::core::ffi::c_uint\n' + UPSTREAM.commit.slice(0, 12),
    desktopToml: 'cuda-bindings = { path = "vendor/cuda-bindings" }',
  };

  const mut = (fn) => {
    const src = JSON.parse(JSON.stringify(base));
    fn(src);
    return runAll(src).failures.length > 0;
  };

  cases.push({ name: '正控：干净的一份必须不红', run: () => runAll(JSON.parse(JSON.stringify(base))).failures.length === 0 });
  cases.push({ name: 'C1 变异：requires 里拿掉 CUDA 版本 ⇒ 必须红', run: () => mut((s) => { s.channels.channels[0].release.requires = ['nvcc', 'cmake', 'ninja', 'C++ 工具链']; }) });
  cases.push({ name: 'C1 变异：runner_setup 拿掉版本钉 ⇒ 必须红', run: () => mut((s) => { s.channels.channels[0].release.runner_setup.windows = 'choco install cuda-toolkit -y --no-progress'; }) });
  cases.push({ name: 'C1 变异：CUDA 大版本写成 14 ⇒ 必须红', run: () => mut((s) => { s.channels.channels[0].release.requires = ['nvcc', 'CUDA 14']; }) });
  cases.push({ name: 'C2 变异：清单里拿掉一个 CUDA dll ⇒ 必须红', run: () => mut((s) => { s.artifacts.models = s.artifacts.models.filter((m) => m.file !== 'bin/cublasLt64_13.dll'); }) });
  cases.push({ name: 'C2 变异：sha256 写成占位 ⇒ 必须红', run: () => mut((s) => { s.artifacts.models[0].sha256 = 'TODO'; }) });
  cases.push({ name: 'C2 变异：CUDA dll 写成 12 一代 ⇒ 必须红', run: () => mut((s) => { s.artifacts.models = s.artifacts.models.map((m) => m.file === 'bin/cudart64_13.dll' ? { ...m, file: 'bin/cudart64_12.dll' } : m); }) });
  cases.push({ name: 'C3 变异：vendor 里的枚举清单少一个 ⇒ 必须红', run: () => mut((s) => { s.vendorBuild = s.vendorBuild.replace(/"CUctx_flags_enum"\n/, ''); }) });
  cases.push({ name: 'C3 变异：vendor 里没有上游出处 ⇒ 必须红', run: () => mut((s) => { s.vendorBuild = s.vendorBuild.replace(UPSTREAM.commit.slice(0, 12), 'hand-rolled'); }) });
  cases.push({ name: 'C3 变异：Cargo.toml 不指 vendor ⇒ 必须红', run: () => mut((s) => { s.desktopToml = 'nothing here'; }) });

  let bad = 0;
  for (const c of cases) {
    let ok = false;
    try { ok = !!c.run(); } catch { ok = false; }
    console.log((ok ? '[PASS] ' : '[FAIL] ') + c.name);
    if (!ok) bad++;
  }
  console.log('自检：' + (cases.length - bad) + '/' + cases.length + ' 通过' + (bad ? ' ⇒ ⇒ **有变异用例没被抓住 ⇒ ⇒ 尺子失能**' : ''));
  return bad === 0 ? 0 : 1;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const src = {
    channels: readJson(PATHS.channels),
    artifacts: readJson(PATHS.artifacts),
    vendorBuild: readText(PATHS.vendorBuild),
    desktopToml: readText(PATHS.desktopToml),
  };
  const res = runAll(src);
  if (res.cannotJudge) {
    console.error('[check-desktop-gpu-cuda-prereq] ⚠️ ' + res.failures.join('；'));
    process.exit(2);
  }
  if (res.failures.length) {
    console.error('[check-desktop-gpu-cuda-prereq] ❌ ' + res.failures.length + ' 条违反口径：');
    for (const f of res.failures) console.error('  · ' + f);
    process.exit(1);
  }
  console.log('[check-desktop-gpu-cuda-prereq] ✅ C1 CUDA 版本下限 ／ C2 随包 CUDA dll 口径 ／ C3 上游修法出处 —— 三族全绿');
  process.exit(0);
}

main();