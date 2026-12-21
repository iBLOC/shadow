#!/usr/bin/env node
/**
 * 「WASM 运行时多端兼容 ＋ ABI 版本握手」那一族 —— 机器判据闸。
 * ============================================================================
 *
 * ## 这道闸钉的是什么
 *
 * 用户逐字：「wasm 运行时迁入大脑需要多端兼容」＋「不兼容组件要明确拒绝，
 * 而不是静默少一个叶区」。
 *
 * | 口径 | 判据 |
 * |---|---|
 * | **握手实现在仓里** | synapse 有 src/wasm/abi.rs（不是只在文档里） |
 * | **契约常量在位** | 导出名 synapse_abi_version ＋ 支持版本号常量 |
 * | **缺导出 ⇒ 判不兼容** | 有 MissingExport 这一档（不许当「老镜像」放行） |
 * | **版本不符 ⇒ 判不兼容** | 有 UnsupportedVersion 这一档（错里带两个数） |
 * | **装载前接线** | 装载路径真的调了 ABI 校验（不许「有定义没接线」） |
 * | **值段接线** | 实例化后真的调了 synapse_abi_version() 并比较（不许只查导出存在） |
 * | **按 target 裁剪** | wasmtime 声明在排除 wasm32／arm／x86 的 target 表里 ＋ optional |
 * | **各端开关可判** | feature wasm-runtime 在 default（默认不许关掉） |
 * | **不支持端是桩** | 有 runtime_stub.rs（显式报错，不是「编译期消失」） |
 * | **客侧过得了握手** | mcp-wasm 导出 synapse_abi_version（家族自产组件不许被自家闸拒） |
 * | **先握手后注册叶区** | 大脑安装面在注册 LobeKind::Wasm **之前**校验 |
 *
 * ## 用法
 *
 *   node scripts/check-wasm-abi-handshake.mjs              # 判
 *   node scripts/check-wasm-abi-handshake.mjs --self-test  # 自检（对抗式变异）
 *   node scripts/check-wasm-abi-handshake.mjs --root <dir>  # 指定 shadow 仓根
 *   node scripts/check-wasm-abi-handshake.mjs --synapse <dir> --mcp-wasm <dir> --encephalon <dir>
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（读不到源 ⇒ ≠ 没问题）。
 */

import { readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 11;

/** 纯字符串计数（**禁正则** —— 正则会把「注释里写了」也算成「代码里有」）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

function readIfExists(p) {
  try { return readFileSync(p, 'utf8'); } catch { return null; }
}

function isDir(p) {
  try { return statSync(p).isDirectory(); } catch { return false; }
}

/** 家族根 —— 兄弟仓（synapse／mcp-wasm／encephalon）都在它下面。 */
export function familyRoot(shadowRoot) {
  const cands = [];
  if (process.env.LEDGER_FAMILY_ROOT) cands.push(resolve(process.env.LEDGER_FAMILY_ROOT));
  cands.push(resolve(shadowRoot, '..'), resolve(shadowRoot, '../..'), resolve(shadowRoot, '../../..'));
  for (const c of cands) {
    if (isDir(join(c, 'synapse'))) return c;
  }
  return resolve(shadowRoot, '..');
}

/** 找某个仓（先看显式路径，再看家族根，再看 shadow 仓根）。 */
export function findRepo(name, shadowRoot, explicit) {
  if (explicit) return isDir(explicit) ? explicit : null;
  const root = familyRoot(shadowRoot);
  for (const c of [join(root, name), join(shadowRoot, name)]) {
    if (isDir(c)) return c;
  }
  return null;
}

/** 读这一族要判的面 —— 读不到就记成 null（「判不了」不是「没问题」）。 */
export function readWorld(opts) {
  const synapse = findRepo('synapse', opts.shadowRoot, opts.synapse);
  const mcpWasm = findRepo('mcp-wasm', opts.shadowRoot, opts.mcpWasm);
  const encephalon = findRepo('encephalon', opts.shadowRoot, opts.encephalon);
  const w = {
    synapse, mcpWasm, encephalon,
    cargo: null, abi: null, runtime: null, mod: null, stub: null, guest: null, install: null,
  };
  if (synapse) {
    w.cargo = readIfExists(join(synapse, 'Cargo.toml'));
    w.abi = readIfExists(join(synapse, 'src', 'wasm', 'abi.rs'));
    w.runtime = readIfExists(join(synapse, 'src', 'wasm', 'runtime.rs'));
    w.mod = readIfExists(join(synapse, 'src', 'wasm', 'mod.rs'));
    w.stub = readIfExists(join(synapse, 'src', 'wasm', 'runtime_stub.rs'));
  }
  if (mcpWasm) w.guest = readIfExists(join(mcpWasm, 'src', 'lib.rs'));
  if (encephalon) w.install = readIfExists(join(encephalon, 'src', 'api', 'wasm_install.rs'));
  return w;
}

const has = (w, k) => typeof w[k] === 'string' && w[k].length > 0;

/** 判据本体 —— 只看**事实**，不看你怎么写。 */
export function judge(w) {
  const R = [];
  const push = (id, ok, detail) => R.push({ id, ok, detail });

  push('R01-握手实现', has(w, 'abi'),
    has(w, 'abi') ? 'synapse/src/wasm/abi.rs 在位' : '读不到 synapse/src/wasm/abi.rs');

  push('R02-契约常量',
    has(w, 'abi') && hits(w.abi, 'synapse_abi_version') > 0 && hits(w.abi, 'SUPPORTED_ABI_VERSION') > 0,
    '导出名 synapse_abi_version ＋ 支持版本号常量');

  push('R03-缺导出判不兼容',
    has(w, 'abi') && hits(w.abi, 'MissingExport') > 0,
    'MissingExport 这一档在位（缺导出符号 ⇒ 不许放行）');

  push('R04-版本不符判不兼容',
    has(w, 'abi') && hits(w.abi, 'UnsupportedVersion') > 0
      && hits(w.abi, 'found') > 0 && hits(w.abi, 'supported') > 0,
    'UnsupportedVersion 这一档在位（错里带 found／supported 两个数）');

  push('R05-装载前接线',
    has(w, 'runtime') && hits(w.runtime, 'abi::check_exports') > 0,
    '装载路径真的调了 ABI 静态校验（不许「有定义没接线」）');

  push('R06-值段接线',
    has(w, 'runtime') && hits(w.runtime, 'abi::check_version') > 0,
    '实例化后真的调了 synapse_abi_version() 并比较（不许只查导出存在）');

  push('R07-按target裁剪',
    has(w, 'cargo') && hits(w.cargo, 'target_arch = "wasm32", target_arch = "arm", target_arch = "x86"') > 0
      && hits(w.cargo, 'wasmtime = {') > 0 && hits(w.cargo, 'optional = true') > 0,
    'wasmtime 声明在排除 wasm32／arm／x86 的 target 表里 ＋ optional');

  push('R08-各端开关可判',
    has(w, 'cargo') && hits(w.cargo, 'wasm-runtime = ["dep:wasmtime"]') > 0
      && hits(w.cargo, 'default = ["wasm-runtime"]') > 0,
    'feature wasm-runtime 在 default（默认不许关掉 ⇒ 那就是静默降级）');

  push('R09-不支持端是桩',
    has(w, 'stub') && has(w, 'mod') && hits(w.mod, 'runtime_stub.rs') > 0 && hits(w.stub, 'unavailable') > 0,
    '有 runtime_stub.rs 且装载返回可读原因（不是「编译期消失」）');

  push('R10-客侧过得了握手',
    has(w, 'guest') && hits(w.guest, 'synapse_abi_version') > 0 && hits(w.guest, 'no_mangle') > 0
      && (() => {
        const i = w.guest.indexOf('synapse_abi_version');
        if (i < 0) return false;
        const tail = w.guest.slice(i, i + 220);
        return /(^|[^0-9])1([^0-9]|$)/.test(tail);
      })(),
    'mcp-wasm 导出 synapse_abi_version 且返回 1');

  push('R11-先握手后注册叶区', (() => {
    if (!has(w, 'install')) return false;
    const iCheck = Math.max(w.install.indexOf('handshake'), w.install.indexOf('load_module_from_bytes'));
    const iReg = w.install.indexOf('LobeKind::Wasm');
    return iCheck >= 0 && iReg >= 0 && iCheck < iReg;
  })(), '安装面：校验在注册 LobeKind::Wasm 之前（不许「先注册、后消失」）');

  return R;
}

/** 对抗式变异 —— 每一条判据都要**被逮到**。 */
export const MUTATIONS = [
  { id: 'R01-握手实现', label: '把 abi.rs 抽掉', apply: (w) => { w.abi = null; } },
  { id: 'R02-契约常量', label: '导出名被改掉', apply: (w) => { w.abi = w.abi.split('synapse_abi_version').join('abi_version'); } },
  { id: 'R03-缺导出判不兼容', label: 'MissingExport 这一档被删', apply: (w) => { w.abi = w.abi.split('MissingExport').join('NoSuchVariant'); } },
  { id: 'R04-版本不符判不兼容', label: 'UnsupportedVersion 这一档被删', apply: (w) => { w.abi = w.abi.split('UnsupportedVersion').join('NoSuchVariant'); } },
  { id: 'R05-装载前接线', label: '装载路径不再调校验', apply: (w) => { w.runtime = w.runtime.split('abi::check_exports').join('noop'); } },
  { id: 'R06-值段接线', label: '实例化后不再查版本', apply: (w) => { w.runtime = w.runtime.split('abi::check_version').join('noop'); } },
  { id: 'R07-按target裁剪', label: 'target 裁剪表被抹掉', apply: (w) => { w.cargo = w.cargo.split('target_arch = "wasm32", target_arch = "arm", target_arch = "x86"').join('target_arch = "x86_64"'); } },
  { id: 'R08-各端开关可判', label: '默认关掉 wasm-runtime', apply: (w) => { w.cargo = w.cargo.split('default = ["wasm-runtime"]').join('default = []'); } },
  { id: 'R09-不支持端是桩', label: '桩被删掉', apply: (w) => { w.stub = null; w.mod = w.mod.split('runtime_stub.rs').join('runtime_real.rs'); } },
  { id: 'R10-客侧过得了握手', label: '客侧不导出该符号', apply: (w) => { w.guest = w.guest.split('synapse_abi_version').join('nothing_here'); } },
  { id: 'R11-先握手后注册叶区', label: '注册跑在校验前面', apply: (w) => { w.install = w.install.split('handshake').join('x').split('load_module_from_bytes').join('x'); } },
];

function cloneWorld(w) {
  const c = {};
  for (const k of Object.keys(w)) c[k] = typeof w[k] === 'string' ? w[k] : w[k];
  return c;
}

/** 自检：真文件当底 ＋ 逐条变异 ⇒ ⇒ 每条判据都必须被逮到。 */
export function selfTest(w) {
  const base = judge(w);
  const red = base.filter((r) => !r.ok);
  if (red.length) {
    console.log('❌ 底座不绿（' + red.length + ' 条红）⇒ ⇒ 演练判不了（先修底座）');
    for (const r of red) console.log('   ✗ ' + r.id + ' —— ' + r.detail);
    return 2;
  }
  console.log('底座：' + base.length + '/' + base.length + ' 绿');
  let caught = 0;
  for (const m of MUTATIONS) {
    const c = cloneWorld(w);
    m.apply(c);
    const res = judge(c);
    const hit = res.find((r) => r.id === m.id);
    const ok = hit && !hit.ok;
    if (ok) caught++;
    console.log((ok ? '  ✓ ' : '  ✗ ') + '变异「' + m.label + '」⇒ ⇒ ' + m.id + ' ⇒ ⇒ ' + (ok ? '判红（被逮到）' : '**没被逮到**'));
  }
  console.log('自检：' + caught + '/' + MUTATIONS.length + ' 枚变异被逮到');
  return caught === MUTATIONS.length ? 0 : 1;
}

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

function main() {
  const shadowRoot = argOf('--root') ? resolve(argOf('--root')) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const w = readWorld({
    shadowRoot,
    synapse: argOf('--synapse'),
    mcpWasm: argOf('--mcp-wasm'),
    encephalon: argOf('--encephalon'),
  });
  console.log('本闸守：WASM 运行时的多端兼容 ＋ ABI 版本握手（不许「静默少一个叶区」）');
  console.log('仓：synapse=' + (w.synapse || '(读不到)') + '｜mcp-wasm=' + (w.mcpWasm || '(读不到)') + '｜encephalon=' + (w.encephalon || '(读不到)'));
  // ⚠ **「判不了」只认「仓都找不到」** ⇒ ⇒ 「仓在、但那个文件还没有」（＝ 改前的
  //    状态）**必须判红**，不许退化成「判不了」⇒ ⇒ 否则「改前红」那一格永远
  //    拿不到，尺子就成了「看不见但可能存在」。
  if (!w.synapse || !w.mcpWasm || !w.encephalon) {
    console.error('❌ 判不了（退出码 2）：三个仓里有读不到的 ⇒ ≠ 没问题');
    return 2;
  }
  if (process.argv.includes('--self-test')) return selfTest(w);
  const res = judge(w);
  for (const r of res) console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.id + ' —— ' + r.detail);
  const green = res.filter((r) => r.ok).length;
  console.log('WASM_ABI_HANDSHAKE ' + green + '/' + RULE_COUNT);
  if (green !== RULE_COUNT) {
    console.error('阻断：' + (RULE_COUNT - green) + ' 条判据红');
    return 1;
  }
  return 0;
}

process.exit(main());