#!/usr/bin/env node
/**
 * MoE 大内存运行能力链探针 —— 「Strata 那一套」在 neuron 今天到底有没有。
 *
 * # 这条不变量是什么
 *
 * 「让 MoE 模型跑在显存不够的机器上」这件事只有**一种**便宜的实现：
 * **专家张量留在系统内存，其余部分留在显存**（Strata 的招牌「专家下沉 ＋
 * 显存留热专家」是它的加强版）。neuron 能不能用上这一条，取决于三件事：
 *
 *   1. neuron's llamacpp 腿钉的那份 llama.cpp **有没有**「专家下沉」的实现；
 *   2. Rust 绑定**有没有把它导出**（导出了才能从 Rust 调）；
 *   3. neuron's llamacpp 腿**有没有真的调用**它。
 *
 * 这三条里，第 1 条已经在上游落地（`common_fit_params` 的 MoE 分支：
 * 装不下 ⇒ 专家张量整体挪到系统内存），第 2 条也已在绑定里导出
 * （`LlamaModelParams::fit_params`／`add_cpu_moe_override`）⇒ ⇒
 * **缺的常常只有第 3 条**（接线）。
 *
 * ⚠ **「上游还有更强的一格」** —— 显存热专家缓存（`llama_model_params.moe_cache_size`
 * ／ `moe_cache_cpu_share`，上游 master 有、标 [EXPERIMENTAL]）**不在**本探针的
 * 判据里（那是**上游仓库**的源码，不在本地）⇒ ⇒ 那一格的读数在
 * `docs/superpowers/architecture/2026-11-24-neuron-mtp-flashattn-strata-assessment.md` §⑫。
 *
 * # 退出码
 *   0 = 判据源读全了（读数成立；**不代表能力已被接上** —— 缺口单独列）；
 *   2 = 判据源不可读／零覆盖（**不许当绿**）。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IBLOC = join(ROOT, '..');
const NEURON = existsSync(join(IBLOC, 'neuron')) ? join(IBLOC, 'neuron') : join(ROOT, 'neuron');
const CARGO_HOME = process.env.CARGO_HOME || join(homedir(), '.cargo');

function readText(p) {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/** 从 Cargo.lock 里取某个包的名字与版本。 */
function lockedVersion(lockText, name) {
  const re = new RegExp('name = "' + name + '"\\s*\\nversion = "([^"]+)"');
  const m = lockText && lockText.match(re);
  return m ? m[1] : null;
}

/** 在 cargo registry 里找某包的源码目录（多 registry 时全找）。 */
function registrySrcDirs(pkg, version) {
  const srcRoot = join(CARGO_HOME, 'registry', 'src');
  if (!existsSync(srcRoot)) return [];
  const out = [];
  for (const reg of readdirSync(srcRoot)) {
    const d = join(srcRoot, reg, pkg + '-' + version);
    if (existsSync(d)) out.push(d);
  }
  return out;
}

/** 在 cargo git checkout 里找含指定文件的目录（mistral.rs 的检出目录名带 rev）。 */
function gitCheckoutDirs(markerRel) {
  const coRoot = join(CARGO_HOME, 'git', 'checkouts');
  if (!existsSync(coRoot)) return [];
  const out = [];
  for (const repo of readdirSync(coRoot)) {
    const repoDir = join(coRoot, repo);
    let revs = [];
    try {
      revs = readdirSync(repoDir);
    } catch {
      continue;
    }
    for (const rev of revs) {
      const d = join(repoDir, rev);
      if (existsSync(join(d, markerRel))) out.push(d);
    }
  }
  return out;
}

const rows = [];
function row(id, desc, fn) {
  let r;
  try {
    r = fn();
  } catch (e) {
    r = { state: 'unknown', detail: '读判据源时抛错：' + (e && e.message ? e.message : String(e)) };
  }
  rows.push({ id, desc, ...r });
}

// ---- L1/L2：依赖版本与判据源可读性 ----
const lockText = readText(join(NEURON, 'Cargo.lock'));
row('L1', 'neuron 钉的 llama-cpp-2 / llama-cpp-sys-2 版本', () => {
  if (!lockText) return { state: 'unknown', detail: '读不到 neuron/Cargo.lock' };
  const bind = lockedVersion(lockText, 'llama-cpp-2');
  const sys = lockedVersion(lockText, 'llama-cpp-sys-2');
  if (!bind || !sys) return { state: 'unknown', detail: 'Cargo.lock 里找不到 llama-cpp-2 / llama-cpp-sys-2' };
  return { state: 'ok', detail: 'llama-cpp-2 ' + bind + ' ／ llama-cpp-sys-2 ' + sys };
});

const bindV = lockedVersion(lockText || '', 'llama-cpp-2');
const sysV = lockedVersion(lockText || '', 'llama-cpp-sys-2');
const bindDir = bindV ? registrySrcDirs('llama-cpp-2', bindV)[0] : null;
const sysDir = sysV ? registrySrcDirs('llama-cpp-sys-2', sysV)[0] : null;

row('L2', '本地 cargo registry 里这两份源码在不在（判据源可读性）', () => {
  if (!bindDir || !sysDir) {
    return {
      state: 'unknown',
      detail: '本地 registry 里没有 llama-cpp-2-' + (bindV || '?') + ' ／ llama-cpp-sys-2-' + (sysV || '?') + ' ⇒ ⇒ 源码级那一格判不了',
    };
  }
  return { state: 'ok', detail: '绑定：' + bindDir + '\n       sys（含 vendored llama.cpp）：' + sysDir };
});

const LLAMA = sysDir ? join(sysDir, 'llama.cpp') : null;
const BIND = bindDir;

function llamaFile(rel) {
  if (!LLAMA) return null;
  const p = join(LLAMA, rel);
  return existsSync(p) ? readText(p) : null;
}

// ---- L3：专家整体留内存的旗标 ----
row('L3', '钉版 llama.cpp 有没有「专家留内存」（--cpu-moe / --n-cpu-moe）', () => {
  const arg = llamaFile(join('common', 'arg.cpp'));
  if (!arg) return { state: 'unknown', detail: '读不到钉版的 common/arg.cpp' };
  const cpuMoe = /"--cpu-moe"/.test(arg);
  const nCpuMoe = /"--n-cpu-moe"/.test(arg);
  const regex = (llamaFile(join('common', 'common.h')) || '').match(/LLM_FFN_EXPS_REGEX\s*=\s*"([^"]+)"/);
  return {
    state: cpuMoe || nCpuMoe ? 'ok' : 'unknown',
    detail:
      '--cpu-moe：' + (cpuMoe ? '有' : '无') +
      ' ／ --n-cpu-moe：' + (nCpuMoe ? '有' : '无') +
      ' ／ 专家正则：' + (regex ? regex[1] : '没找到'),
  };
});

// ---- L4：显存热专家缓存（上游 master 有；钉版大概率没有） ----
row('L4', '钉版 llama.cpp 有没有「显存热专家缓存」（moe_cache）', () => {
  if (!LLAMA) return { state: 'unknown', detail: '判据源不可读' };
  let hits = 0;
  const walk = (dir, depth) => {
    if (depth > 4 || hits > 0) return;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === '.git') continue;
        walk(p, depth + 1);
      } else if (/\.(cpp|h|cuh|cu|hpp)$/.test(e.name)) {
        const t = readText(p);
        if (t && /moe[ _-]cache/i.test(t)) {
          hits++;
          return;
        }
      }
      if (hits > 0) return;
    }
  };
  walk(LLAMA, 0);
  return {
    state: 'ok',
    detail:
      '钉版整棵 llama.cpp 子树里 moe_cache 命中 ' + hits + ' 处 ⇒ ⇒ ' +
      (hits === 0 ? '**钉版没有这一格**（上游 master 有 llama_model_params.moe_cache_size）' : '钉版已经有这一格'),
  };
});

// ---- L5/L6：自动布线（装不下 ⇒ 专家下沉） ----
row('L5', '钉版有没有 common_fit_params（自动布线）', () => {
  const fitH = llamaFile(join('common', 'fit.h'));
  const fitC = llamaFile(join('common', 'fit.cpp'));
  if (!fitH && !fitC) return { state: 'unknown', detail: '读不到钉版的 common/fit.{h,cpp}' };
  return {
    state: 'ok',
    detail:
      'common/fit.h：' + (fitH ? '在' : '不在') + ' ／ common/fit.cpp：' + (fitC ? '在' : '不在') +
      ' ／ common_fit_params：' + ((fitH || '').includes('common_fit_params') ? '有' : '没找到'),
  };
});

row('L6', '钉版的自动布线有没有「MoE 专家整体挪到系统内存」的分支', () => {
  const fitC = llamaFile(join('common', 'fit.cpp'));
  if (!fitC) return { state: 'unknown', detail: '读不到钉版的 common/fit.cpp' };
  const all = /pattern_moe_all/.test(fitC);
  const surplus = /global_surplus_cpu_moe/.test(fitC);
  const frac = /LAYER_FRACTION_MOE/.test(fitC);
  const yes = all && surplus;
  return {
    state: 'ok',
    detail:
      'pattern_moe_all（全体专家模式）：' + (all ? '有' : '无') +
      ' ／ global_surplus_cpu_moe（系统内存余量账）：' + (surplus ? '有' : '无') +
      ' ／ LAYER_FRACTION_MOE：' + (frac ? '有' : '无') +
      ' ⇒ ⇒ ' + (yes ? '**钉版就会把装不下的专家张量挪到系统内存**' : '钉版**没有**这条分支'),
  };
});

// ---- L7：MoE 架构支持 ----
row('L7', '钉版 llama.cpp 支持哪些 MoE 架构', () => {
  const m = llamaFile(join('src', 'llama-model.cpp'));
  if (!m) return { state: 'unknown', detail: '读不到钉版的 src/llama-model.cpp' };
  const found = ['qwen3moe', 'qwen3next', 'mixtral', 'deepseek2'].filter((k) => m.includes(k));
  return {
    state: found.length ? 'ok' : 'unknown',
    detail: found.length ? '架构类：' + found.join(' ／ ') : '一个 MoE 架构都没扫到 ⇒ ⇒ 那一格判不了',
  };
});

// ---- L8/L9：Rust 绑定导出了什么 ----
row('L8', 'Rust 绑定有没有导出「自动布线 / 专家下沉」', () => {
  if (!BIND) return { state: 'unknown', detail: '读不到本地绑定源码' };
  const p = join(BIND, 'src', 'model', 'params.rs');
  const t = readText(p);
  if (!t) return { state: 'unknown', detail: '读不到 ' + p };
  const fit = /pub fn fit_params/.test(t);
  const moe = /pub fn add_cpu_moe_override/.test(t);
  const buft = /pub fn add_cpu_buft_override/.test(t);
  return {
    state: 'ok',
    detail:
      'fit_params：' + (fit ? '有' : '无') +
      ' ／ add_cpu_moe_override：' + (moe ? '有' : '无') +
      ' ／ add_cpu_buft_override：' + (buft ? '有' : '无'),
  };
});

row('L9', 'Rust 绑定有没有导出「显存热专家缓存」（moe_cache）', () => {
  if (!BIND) return { state: 'unknown', detail: '读不到本地绑定源码' };
  const t = readText(join(BIND, 'src', 'model', 'params.rs')) || '';
  const has = /moe_cache/i.test(t);
  return {
    state: 'ok',
    detail: has ? '绑定里**有** moe_cache 字段' : '绑定里**没有** moe_cache ⇒ ⇒ 那一格要等 llama-cpp-2 发新版',
  };
});

// ---- L10：neuron 的 llamacpp 腿有没有真的调用 ----
row('L10', "neuron's llamacpp 腿有没有真的调用「自动布线 / 专家下沉」", () => {
  const p = join(NEURON, 'src', 'llm', 'llamacpp_runtime.rs');
  const t = readText(p);
  if (!t) return { state: 'unknown', detail: '读不到 neuron 的 src/llm/llamacpp_runtime.rs' };
  const fit = /fit_params/.test(t);
  const moe = /add_cpu_moe_override|add_cpu_buft_override/.test(t);
  const layers = /with_n_gpu_layers/.test(t);
  return {
    state: 'ok',
    detail:
      'fit_params 调用点：' + (fit ? '有' : '**0**') +
      ' ／ cpu-moe override 调用点：' + (moe ? '有' : '**0**') +
      ' ／ with_n_gpu_layers：' + (layers ? '有（今天唯一的加速旋钮）' : '无'),
  };
});

// ---- L11：candle 腿对 MoE 的态度 ----
row('L11', "neuron's candle 腿对 MoE 的态度", () => {
  const p = join(NEURON, 'src', 'llm', 'candle_arch.rs');
  const t = readText(p);
  if (!t) return { state: 'unknown', detail: '读不到 neuron 的 src/llm/candle_arch.rs' };
  const rejects = /qwen3moe/.test(t) && /not supported/.test(t);
  return {
    state: 'ok',
    detail: rejects ? '**明写拒绝**（MoE model_type ... is not supported ⇒ 只加载稠密因果 LM）' : '没有扫到 MoE 拒绝分支',
  };
});

// ---- L12：mistralrs 上游有没有 MoE 加载器 ----
row('L12', 'mistral.rs 上游有没有 MoE 加载器（mistralrs 腿）', () => {
  const dirs = gitCheckoutDirs(join('mistralrs-core', 'src', 'gguf', 'normal_registry.rs'));
  if (!dirs.length) return { state: 'unknown', detail: '本地没有 mistral.rs 的 cargo git checkout ⇒ ⇒ 那一格判不了' };
  const hits = [];
  for (const d of dirs) {
    const t = readText(join(d, 'mistralrs-core', 'src', 'gguf', 'normal_registry.rs'));
    if (t && /Qwen3Moe/.test(t)) hits.push(d.split(/[\\/]/).slice(-1)[0]);
  }
  return {
    state: hits.length ? 'ok' : 'unknown',
    detail: hits.length ? '检出目录里 NormalLoaderType::Qwen3Moe 命中（rev：' + hits.join(' ／ ') + '）' : '检出目录里没扫到 Qwen3Moe',
  };
});

// ---- 输出 ----
const unknown = rows.filter((r) => r.state === 'unknown');
console.log('MoE 大内存运行能力链探针 —— 本地钉版源码级读数');
console.log('neuron：' + NEURON);
console.log('');
for (const r of rows) {
  const tag = r.state === 'ok' ? '[READ] ' : '[UNKN] ';
  console.log(tag + r.id + '  ' + r.desc);
  console.log('       ' + r.detail);
}
console.log('');

const gaps = [];
if (rows.find((r) => r.id === 'L10').detail.indexOf('fit_params 调用点：**0**') >= 0) {
  gaps.push('neuron 的 llamacpp 腿没有调用 fit_params ⇒ 「装不下就把专家下沉」这一格在 neuron 里还没接线');
}
if (rows.find((r) => r.id === 'L9').detail.indexOf('绑定里**没有**') >= 0) {
  gaps.push('绑定里没有 moe_cache ⇒ 「显存留热专家」那一格在本地钉版上不存在（要等 llama-cpp-2 发新版）');
}
if (rows.find((r) => r.id === 'L11').detail.indexOf('明写拒绝') >= 0) {
  gaps.push("candle 腿明写拒绝 MoE ⇒ MoE 只能走 mistralrs 腿／llamacpp 腿");
}
console.log('缺口（' + gaps.length + ' 条）：');
for (const g of gaps) console.log('  - ' + g);
console.log('');
console.log('覆盖：' + (rows.length - unknown.length) + '/' + rows.length + ' 条读到了判据源');
if (unknown.length) {
  console.log('⚠ 有 ' + unknown.length + ' 条判不了（不是绿）：' + unknown.map((r) => r.id).join(' ／ '));
  process.exit(2);
}
console.log('VERDICT: READ —— 读数成立（**不代表能力已接上**，缺口见上）');
process.exit(0);
