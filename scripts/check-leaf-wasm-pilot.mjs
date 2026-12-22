#!/usr/bin/env node
/**
 * 「叶区 WASM 试点·第一刀（A 档两格）」—— 机器判据闸
 * ============================================================================
 *
 * ## 它守什么（两族）
 *
 *   **A 族：不兼容组件被静默接受**
 *   用户 2026-12-11 逐字：「不兼容组件要明确拒绝，而不是静默少一个叶区」。
 *   这一族守的是**真实安装/运行路径**上的那句拒绝：
 *     - ABI 握手本体在位（静态段 + 值段）；
 *     - 装载路径与执行路径都接了线；
 *     - 安装面**先握手后落库**（注意：2026-12-21 那刀把握手接进了安装面，
 *       但**位置在落库之后** => 不兼容的镜像已经被写进 DB 与 fs mirror
 *       => list_installed_handler 照样列出它 => 仍是「静默接受」的变种）；
 *     - 不兼容 => **400 + 可读原因**（不是静默跳过、不是少一个叶区）。
 *
 *   **B 族：没有埋点/频率数据却宣称某叶区低频**
 *   「哪些叶区频次低、值得先 WASM 化」这句话**今天没有读数支撑**
 *   => 这一族守的是**宣称与读数的绑定**：
 *     - 频次观测面在位（synapse 侧）+ 接线在**真实派发 seam**（不是测试里）；
 *     - 读数面存在（HTTP 端点）；
 *     - **任何「低频」断言都必须带数据来源或显式标注「未测到+缺什么数据」**。
 *
 * ## B 族怎么判「宣称低频」（这是本闸最要紧的一格）
 *
 *   判据面 = **仓内文档**（docs/superpowers/architecture/）里的**低频断言**。
 *   凡写着「低频叶区」/「频次低」/「低频的叶区」这类**结论性措辞**的段落
 *   => 必须在**同一段落里**出现下列两者之一：
 *     - **数据来源**（读数面：HTTP 端点路径 或 频次面文件路径），或
 *     - **显式未测到标注**（「未测到」+「缺什么数据」）。
 *   既没有来源、也没说未测到 => **判红**（那是「虚报低频」）。
 *
 * ## 为什么不用正则（家族纪律）
 *
 *   正则会把「注释里写了」也算成「代码里有」
 *   => 代码面判定用**纯字符串计数**（hits()），文档面判定用**段落扫描**。
 *
 * ## 用法
 *
 *   node scripts/check-leaf-wasm-pilot.mjs                  # 判
 *   node scripts/check-leaf-wasm-pilot.mjs --self-test      # 自检（对抗式变异）
 *   node scripts/check-leaf-wasm-pilot.mjs --synapse <dir> --encephalon <dir>
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（读不到源 => != 没问题）。
 */

import { readFileSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 本仓根（闸文件所在仓的根）=> 换工作树也判得到。 */
const REPO_ROOT_FOR_GIT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * **基点（史证边界）—— 钉死的常量**。
 *
 * ⚠️⚠️ **为什么不能取「master 尖端」**（2026-12-22 实测踩到的那一格）：
 *   基点 ＝ master 尖端 ⇒ ⇒ **本件合进 master 之后**，master 里已经有本件
 *   ⇒ ⇒ 「基点里不存在」这条判据会把本件判成「不是新增」
 *   ⇒ ⇒ 文档面**变成空** ⇒ ⇒ B06 **恒绿**（尺子失明，**比红更危险**）。
 * ⇒ ⇒ 所以基点钉成**一个常量**（＝本刀落笔时 master 的尖端 `c291a990`）：
 *   ① 史证（基点里就有的文档）**自动被排除**（不许逼改史证）；
 *   ② 本件与**之后**新增的文档**永远在判据面里**（合线之后也一样）。
 *
 * ⚠️ **基点解析不到 ⇒ 退出码 2「判不了」**（≠ 没问题）——
 *   宁可判不了，也不许把「读不到基点」当成「没有新断言」。
 */
const PINNED_BASELINE = 'c291a990c646d31b518a515e42e395638db7020b';

/** 判据条数（自检与「N/N」读数都用它 => 不许手写一个会漂的数）。 */
export const RULE_COUNT = 13;

/** 纯字符串计数（禁正则 —— 正则会把「注释里写了」也算成「代码里有」）。 */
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

/** 家族根 —— 兄弟仓（synapse / encephalon）都在它下面。 */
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

/**
 * **文档面：低频断言的「段落」切分**。
 *
 * 为什么按段落而不是按行：断言与它的数据来源常在相邻几行
 * => 按行判会误红 => 按**空行分隔的块**判（markdown 的自然段落）。
 */
export function lowFrequencyClaims(docsText) {
  const claims = [];
  if (!docsText) return claims;
  const blocks = docsText.split(/\n\s*\n/);
  for (const block of blocks) {
    // 结论性措辞（逐字钉住，避免把「低频运维项」这类无关措辞算进来）：
    // 「低频叶区」/「频次低」/「低频的叶区」 => 说的是**叶区低频**这件事。
    const isClaim =
      hits(block, '低频叶区') > 0 ||
      hits(block, '频次低') > 0 ||
      hits(block, '低频的叶区') > 0;
    if (!isClaim) continue;
    // 同一段落里必须出现「数据来源」或「显式未测到标注」之一。
    const hasSource =
      hits(block, '/api/encephalon/admin/lobes/frequency') > 0 ||
      hits(block, 'lobe/frequency') > 0 ||
      hits(block, 'frequency.rs') > 0;
    const hasNotMeasured =
      hits(block, '未测到') > 0 &&
      (hits(block, '缺什么数据') > 0 || hits(block, '缺') > 0);
    claims.push({ block, hasSource, hasNotMeasured, ok: hasSource || hasNotMeasured });
  }
  return claims;
}

/** 读这一族要判的面 —— 读不到就记成 null（「判不了」不是「没问题」）。 */
export function readWorld(opts) {
  const synapse = findRepo('synapse', opts.shadowRoot, opts.synapse);
  const encephalon = findRepo('encephalon', opts.shadowRoot, opts.encephalon);
  const w = {
    synapse, encephalon,
    abi: null, runtime: null, install: null, mcpWasm: null,
    freq: null, freqMod: null, apiMod: null,
    dispatch: null, flowDispatch: null, shadowApi: null, freqApi: null,
    docsText: null,
  };
  if (synapse) {
    w.abi = readIfExists(join(synapse, 'src', 'wasm', 'abi.rs'));
    w.runtime = readIfExists(join(synapse, 'src', 'wasm', 'runtime.rs'));
    w.freq = readIfExists(join(synapse, 'src', 'lobe', 'frequency.rs'));
    w.freqMod = readIfExists(join(synapse, 'src', 'lobe', 'mod.rs'));
  }
  if (encephalon) {
    w.install = readIfExists(join(encephalon, 'src', 'api', 'wasm_install.rs'));
    w.dispatch = readIfExists(join(encephalon, 'src', 'lobes', 'mod.rs'));
    w.flowDispatch = readIfExists(join(encephalon, 'src', 'flow', 'adapter', 'lobe_dispatch.rs'));
    w.shadowApi = readIfExists(join(encephalon, 'src', 'api', 'shadow.rs'));
    w.freqApi = readIfExists(join(encephalon, 'src', 'api', 'lobe_frequency.rs'));
    w.apiMod = readIfExists(join(encephalon, 'src', 'api', 'mod.rs'));
  }
  const mcp = findRepo('mcp-wasm', opts.shadowRoot, opts.mcpWasm);
  if (mcp) w.mcpWasm = readIfExists(join(mcp, 'src', 'lib.rs'));
  // 文档面：本仓的架构文档目录（低频断言住在那里）。
  //
  // ⚠️⚠️ **只收「基点之后新增的文档」**（家族先例：带日期的既有决策件是**史证**，
  // 见 scripts/lib/endbrain-residue-registry.mjs:157「带日期的决策/实测记录 ⇒ 史证」）
  // ⇒ ⇒ **不许逼改史证**（改史＝把历史记录改假）。
  // ⇒ ⇒ 判据面＝「基点之后谁新写了低频断言」⇒ ⇒ 那正是本闸要抓的「虚报低频」。
  const archDir = join(opts.shadowRoot, 'docs', 'superpowers', 'architecture');
  if (isDir(archDir)) {
    const parts = [];
    for (const f of readdirSync(archDir).sort()) {
      if (!f.endsWith('.md')) continue;
      const full = join(archDir, f);
      if (!opts.docsAll && !isNewSince(opts.baseline, full)) continue;
      const t = readIfExists(full);
      if (t) parts.push(t);
    }
    w.docsText = parts.join('\n\n');
  }
  return w;
}

/**
 * **这份文档是不是「基点之后新增的」** —— 判据：它的路径在基点 commit 的
 * 提交树里**不存在** ⇒ ⇒ 就是新增的。
 *
 * ⚠️ **为什么用「基点里不存在」而不是「基点之后改过」**：
 * 「改过」会把史证的后续补节也算进来（那些补节里也可能引用旧结论）⇒ ⇒ 误红。
 * 「基点里不存在」= **纯新增** ⇒ ⇒ 只抓新写的断言 ⇒ ⇒ 不碰史证。
 *
 * ⚠️ **基点本身解析不到 ⇒ 不许当成「不是新增」**（2026-12-22 修）——
 *   旧**注释**写的是「读不到 git ⇒ 一律当『不是新增』」，但旧**代码**是
 *   `catch { return true; }`（＝当「新增」）⇒ ⇒ 注释与代码**相反**⇒ ⇒
 *   基点读不到时会把**全部**文档（含史证）判成新增 ⇒ ⇒ **误红**（逼改史证）。
 *   ⇒ ⇒ 现在分成两件事：基点**解析**用 [`baselineResolves`]（读不到 ⇒ 退出码 2
 *   「判不了」）；基点**解析得到**之后，单个路径查不到才是真「新增」。
 */
export function baselineResolves(baselineCommit) {
  if (!baselineCommit) return false;
  try {
    execFileSync('git', ['cat-file', '-e', baselineCommit + '^{commit}'], {
      cwd: REPO_ROOT_FOR_GIT, stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function isNewSince(baselineCommit, fileAbs) {
  if (!baselineCommit) return false;
  const rel = relative(resolve(REPO_ROOT_FOR_GIT), fileAbs).replace(/\\/g, '/');
  try {
    execFileSync('git', ['cat-file', '-e', baselineCommit + ':' + rel], {
      cwd: REPO_ROOT_FOR_GIT, stdio: 'ignore',
    });
    return false; // 基点里就有 ⇒ ⇒ 不是新增
  } catch {
    return true; // 基点里没有 ⇒ ⇒ 新增
  }
}

const has = (w, k) => typeof w[k] === 'string' && w[k].length > 0;

/** 判据本体 —— 只看**事实**，不看你怎么写。 */
export function judge(w) {
  const R = [];
  const push = (id, ok, detail) => R.push({ id, ok, detail });

  // ── A 族：不兼容组件被静默接受 ──
  push('A01-握手本体在位',
    has(w, 'abi') && hits(w.abi, 'synapse_abi_version') > 0 && hits(w.abi, 'SUPPORTED_ABI_VERSION') > 0,
    'synapse/src/wasm/abi.rs 有导出名与支持版本号');

  push('A02-两档不兼容可判',
    has(w, 'abi') && hits(w.abi, 'MissingExport') > 0 && hits(w.abi, 'UnsupportedVersion') > 0,
    'MissingExport（缺导出）与 UnsupportedVersion（版本不符）两档都在');

  push('A03-装载前接线',
    has(w, 'runtime') && hits(w.runtime, 'abi::check_exports') > 0,
    '装载路径真的调了 ABI 静态校验');

  push('A04-值段接线',
    has(w, 'runtime') && hits(w.runtime, 'abi::check_version') > 0,
    '实例化后真的调了 synapse_abi_version() 并比较');

  push('A05-安装面先握手后落库', (() => {
    if (!has(w, 'install')) return false;
    const iHandshake = Math.max(
      w.install.indexOf('load_module_from_bytes'),
      w.install.indexOf('handshake'),
    );
    const iInsert = w.install.indexOf('wasm_store.insert');
    const iMirror = w.install.indexOf('write_mirror');
    // 三个位置都必须存在，且握手都排在落库与落盘之前
    // => 不兼容镜像一个字节都写不进去（2026-12-21 那刀把握手接在落库之后
    // => 那是真缺口，本判据正是抓住它的那一格）。
    if (iHandshake < 0 || iInsert < 0 || iMirror < 0) return false;
    return iHandshake < iInsert && iHandshake < iMirror;
  })(), '安装面：握手在「落库」与「落盘」之前（不兼容镜像不写进 DB/mirror）');

  push('A06-拒绝可读',
    has(w, 'install') && hits(w.install, 'WASM ABI incompatible') > 0 && hits(w.install, 'BAD_REQUEST') > 0,
    '不兼容 => 400 + 一句可读原因（不是静默跳过）');

  push('A07-客侧过得了握手',
    has(w, 'mcpWasm') && hits(w.mcpWasm, 'synapse_abi_version') > 0 && hits(w.mcpWasm, 'no_mangle') > 0,
    'mcp-wasm 导出 synapse_abi_version（家族自产组件不许被自家闸拒）');

  // ── B 族：没有埋点/频率数据却宣称某叶区低频 ──
  push('B01-频次面在位',
    has(w, 'freq') && hits(w.freq, 'pub fn record') > 0 && hits(w.freq, 'pub fn snapshot') > 0,
    'synapse/src/lobe/frequency.rs 有 record（写）+ snapshot（读）');

  push('B02-频次面导出',
    has(w, 'freqMod') && hits(w.freqMod, 'pub mod frequency') > 0,
    'synapse/src/lobe/mod.rs 导出 frequency（不许写完不接线）');

  push('B03-频次面记四件事',
    has(w, 'freq') &&
      hits(w.freq, 'calls') > 0 && hits(w.freq, 'last_called_at_ms') > 0 &&
      hits(w.freq, 'last_duration_ms') > 0 && hits(w.freq, 'total_duration_ms') > 0,
    '频次面记：调用次数／最近一次时间／最近一次耗时／累计耗时');

  push('B04-接线在真实派发seam', (() => {
    const seams = [w.dispatch, w.flowDispatch, w.shadowApi];
    if (!seams.every((s) => typeof s === 'string' && s.length > 0)) return false;
    // 三处真实 seam 都要有「频次::record」接线（不许只在一处或只在测试里）。
    return seams.every((s) => hits(s, 'lobe::frequency::record') > 0);
  })(), '三处真实派发 seam（按 skill 派发／工作流面／对话主路径）都接了频次');

  push('B05-读数面存在',
    has(w, 'freqApi') && hits(w.freqApi, '/api/encephalon/admin/lobes/frequency') > 0 &&
      has(w, 'apiMod') && hits(w.apiMod, 'lobe_frequency::router') > 0,
    '读数面：HTTP 端点在位且挂进 router（不是写了不接）');

  push('B06-低频断言有数据来源或显式未测到', (() => {
    const claims = lowFrequencyClaims(w.docsText);
    if (!claims.length) return true; // 没有低频断言 => 此刻无事可判（不是红）
    return claims.every((c) => c.ok);
  })(), '文档里的每条「低频」断言都带读数来源，或显式标注「未测到+缺什么数据」');

  return R;
}

/** 对抗式变异 —— 每一条判据都要**被逮到**。 */
export const MUTATIONS = [
  { id: 'A01-握手本体在位', label: '把 abi.rs 抽掉', apply: (w) => { w.abi = null; } },
  { id: 'A02-两档不兼容可判', label: 'UnsupportedVersion 这一档被删', apply: (w) => { w.abi = w.abi.split('UnsupportedVersion').join('NoSuchVariant'); } },
  { id: 'A03-装载前接线', label: '装载路径不再调静态校验', apply: (w) => { w.runtime = w.runtime.split('abi::check_exports').join('noop'); } },
  { id: 'A04-值段接线', label: '实例化后不再查版本', apply: (w) => { w.runtime = w.runtime.split('abi::check_version').join('noop'); } },
  { id: 'A05-安装面先握手后落库', label: '握手挪回落库之后', apply: (w) => {
      // 把「握手」整块挪到「落库」之后 => 正是 2026-12-21 那刀的真缺口。
      const hStart = w.install.indexOf('// ⚠⚠ **先握手，后落库**');
      const hEnd = w.install.indexOf('state.wasm_store.insert');
      if (hStart < 0 || hEnd < 0) { w.install = w.install.split('load_module_from_bytes').join('x'); return; }
      const block = w.install.slice(hStart, hEnd);
      const rest = w.install.slice(0, hStart) + w.install.slice(hEnd);
      const insertAt = rest.indexOf('state.wasm_store.insert');
      const tail = rest.indexOf('if let Err(e) = crate::wasm::fs_mirror::write_mirror');
      const at = tail >= 0 ? tail : insertAt;
      w.install = rest.slice(0, at) + block + rest.slice(at);
  } },
  { id: 'A06-拒绝可读', label: '拒绝不再带可读原因', apply: (w) => { w.install = w.install.split('WASM ABI incompatible').join('rejected'); } },
  { id: 'A07-客侧过得了握手', label: '客侧不导出该符号', apply: (w) => { w.mcpWasm = w.mcpWasm.split('synapse_abi_version').join('nothing_here'); } },
  { id: 'B01-频次面在位', label: '频次面被抽掉', apply: (w) => { w.freq = null; } },
  { id: 'B02-频次面导出', label: 'frequency 模块不再导出', apply: (w) => { w.freqMod = w.freqMod.split('pub mod frequency').join('// removed'); } },
  { id: 'B03-频次面记四件事', label: '频次面少记「最近一次时间」', apply: (w) => { w.freq = w.freq.split('last_called_at_ms').join('when'); } },
  { id: 'B04-接线在真实派发seam', label: '对话主路径的接线被摘掉', apply: (w) => { w.shadowApi = w.shadowApi.split('lobe::frequency::record').join('// no record'); } },
  { id: 'B05-读数面存在', label: '读数端点不再挂进 router', apply: (w) => { w.apiMod = w.apiMod.split('lobe_frequency::router').join('// not merged'); } },
  { id: 'B06-低频断言有数据来源或显式未测到', label: '文档里那条低频断言失去来源也失去未测到标注', apply: (w) => {
      if (!w.docsText) { w.docsText = 'x'; return; }
      w.docsText = w.docsText
        .split('/api/encephalon/admin/lobes/frequency').join('')
        .split('frequency.rs').join('')
        .split('lobe/frequency').join('')
        .split('未测到').join('')
        .split('缺什么数据').join('');
  } },
];

function cloneWorld(w) {
  const c = {};
  for (const k of Object.keys(w)) c[k] = typeof w[k] === 'string' ? w[k] : w[k];
  return c;
}

/** 自检：真文件当底 + 逐条变异 => 每条判据都必须被逮到。 */
export function selfTest(w) {
  const base = judge(w);
  const red = base.filter((r) => !r.ok);
  if (red.length) {
    console.log('❌ 底座不绿（' + red.length + ' 条红）=> 演练判不了（先修底座）');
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
    console.log((ok ? '  ✓ ' : '  ✗ ') + '变异「' + m.label + '」=> ' + m.id + ' => ' + (ok ? '判红（被逮到）' : '**没被逮到**'));
  }
  console.log('自检：' + caught + '/' + MUTATIONS.length + ' 枚变异被逮到');
  return caught === MUTATIONS.length ? 0 : 1;
}

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

/**
 * **默认基点** —— 钉死的常量 [`PINNED_BASELINE`]（**不是** master 尖端）。
 *
 * ⚠️ **为什么钉死**（2026-12-22 实测踩到）：
 *   取 master 尖端 ⇒ ⇒ 本件合进 master 之后文档面**变成空** ⇒ ⇒ B06 **恒绿**
 *   ⇒ ⇒ 尺子失明比红更危险 ⇒ ⇒ 基点必须是**一个常量**（史证边界固定，
 *   本件与之后的文档永远在判据面里）。
 *
 * ⚠️ **解析不到 ⇒ main() 里退出码 2**（判不了 ≠ 没问题）。
 */
function defaultBaseline() {
  return PINNED_BASELINE;
}

function main() {
  const shadowRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  // ⚠️ **基点** —— 「哪些文档是本刀之后新增的」那一格的判据依据。
  // ⇒ ⇒ 默认取本仓 master 的尖端（史证＝基点里就有的文档）⇒ ⇒ 显式可覆盖。
  const baseline = argOf('--baseline') || defaultBaseline();
  const w = readWorld({
    shadowRoot,
    synapse: argOf('--synapse'),
    encephalon: argOf('--encephalon'),
    mcpWasm: argOf('--mcp-wasm'),
    baseline,
  });
  console.log('本闸守：叶区 WASM 试点第一刀（A 档两格）—— ①不兼容组件不许被静默接受 ②宣称低频必须有数据');
  console.log('仓：synapse=' + (w.synapse || '(读不到)') + '｜encephalon=' + (w.encephalon || '(读不到)'));
  // 「判不了」只认「仓都找不到」=> 「仓在、但那一格还没有」（＝改前的状态）
  // => **必须判红**，不许退化成「判不了」=> 否则「改前红」那一格永远拿不到。
  // ⚠️ **三个兄弟仓缺一个 ⇒ ⇒ 「判不了」（退出码 2），不许退化成「判红」** ——
  //   2026-12-22 实测逮到（CI 布局本地模拟那一遍）：mcp-wasm 读不到时，
  //   A07（客侧过得了握手）会判**红** ⇒ ⇒ 那是把「**读不到**」当成
  //   「**客侧没导出**」⇒ ⇒ **假红**（尺子自己造的）⇒ ⇒ 现在补上这一格。
  if (!w.synapse || !w.encephalon || !w.mcpWasm) {
    console.error('❌ 判不了（退出码 2）：兄弟仓里有读不到的（synapse／encephalon／mcp-wasm）⇒ ⇒ 「读不到」≠「那个仓没导出」⇒ ⇒ ≠ 没问题');
    return 2;
  }
  // ⚠️ **基点读不到 ⇒ 判不了**（退出码 2）—— 因为那会让文档面为空 ⇒ ⇒
  // ⇒ B06 变成恒绿 ⇒ ⇒ 「恒绿」比「红」更危险（尺子失明）⇒ ⇒ 宁可退出码 2。
  if (!baseline) {
    console.error('❌ 判不了（退出码 2）：读不到基点 commit（--baseline 或钉死的常量）=> ≠ 没问题');
    return 2;
  }
  // ⚠️ **基点解析不到 ⇒ 判不了**（≠ 没问题）——
  //   解析不到时，单个路径的 `cat-file` 也会失败 ⇒ ⇒ 每个文档都会被当成
  //   「新增」⇒ ⇒ **史证被误判**（那正是「逼改史证」）⇒ ⇒ 宁可退出码 2。
  if (!baselineResolves(baseline)) {
    console.error('❌ 判不了（退出码 2）：基点 commit 解析不到（' + baseline + '）⇒ ⇒ 文档面会失真 ⇒ ≠ 没问题');
    return 2;
  }
  console.log('基点（史证边界）：' + baseline);
  if (process.argv.includes('--self-test')) return selfTest(w);
  const res = judge(w);
  for (const r of res) console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.id + ' —— ' + r.detail);
  const green = res.filter((r) => r.ok).length;
  console.log('LEAF_WASM_PILOT ' + green + '/' + RULE_COUNT);
  if (green !== RULE_COUNT) {
    console.error('阻断：' + (RULE_COUNT - green) + ' 条判据红');
    return 1;
  }
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('check-leaf-wasm-pilot.mjs')) {
  process.exit(main());
}