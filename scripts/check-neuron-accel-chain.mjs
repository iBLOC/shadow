#!/usr/bin/env node
/**
 * GPU／FlashAttention 出厂链闸 —— 「GPU 那条路」进得了产品吗？
 *
 * # 这条不变量是什么
 *
 * 「neuron 支持 GPU／FlashAttention-2」这句话，**只有在出厂链上真有一条
 * feature 能到达 `neuron/cuda`／`neuron/flash-attn`** 时才成立。
 *
 * 实测（2026-11-25，出厂图）：
 *   桌面端 → 大脑（encephalon）→ 端脑（telencephalon）→ neuron
 * 整条链**止于 `candle`**（CPU）⇒ ⇒ **GPU 与 FA 那两条路在出厂二进制里
 * 根本不存在** —— 不是「慢」，是「没有」⇒ ⇒ 「neuron 支持 GPU」这句产品话
 * **从来没在产品里成立过**（源码里有、编译不进产品）。
 *
 * # 规则
 *   G1～G4  FA 那一档必须**逐跳**转发到 neuron（桌面 → 大脑 → 端脑 → neuron）。
 *   G5～G7  CUDA 那一档必须**逐跳**转发到 neuron。
 *   G8     **每跳的 FA 都必须蕴含 CUDA** —— FA2 的内核是 CUDA-only ⇒ ⇒
 *          「开了 FA 却没开 CUDA」＝ 编得过、跑不起来。
 *   G9     出厂**默认档不许带** GPU／FA（四跳都查）—— 构建期要 nvcc ⇒ ⇒
 *          带了就没有 CUDA toolkit 的机器（与 CI runner）全都编不过。
 *   G10    桌面端**无条件**依赖大脑时，也不许顺手把 GPU 档带进去。
 *   G11    移动端档（encephalon 的 mobile*）不许带 GPU／FA ——
 *          Android 交叉编译没有 CUDA。
 *   G12    移动端打包脚本不许带 GPU 档。
 *   G13～G20 渠道／发行层（持有方唯一、逐跳转发、渠道表、发行入口、平台×后端、gap）。
 *   G21    凡是「无条件编 GPU 档」的 CI job，必须**接上 CUDA 工具链 ＋ 断言
 *          nvcc** —— `--all-features` 必然带 neuron's `flash-attn` ⇒ ⇒ 没有
 *          nvcc 就编不过 ⇒ ⇒ 「把 GPU 档从扫描里去掉」是**静默缩小**覆盖面。
 *   G25    凡是「编 llamacpp 档」的 CI job，必须**接上 llama.cpp 的构建工具链**
 *          （cmake ＋ libclang）**并断言它真的在** —— 缺一个就在 build.rs
 *          阶段挂 ⇒ ⇒ **连 Rust 层的错误都到不了**（刀 15）。
 *
 * # 本闸判哪一层
 *
 * **声明层** —— 用 `cargo metadata --no-deps` 读**cargo 自己看到的** feature 表
 * （不是文本匹配）⇒ ⇒ 判的是 cargo 的口径。
 * ⚠ **解析层**（真正 resolve 之后的图）**不在本闸的判据里** ⇒ ⇒ 那一格由
 * `cargo tree -e features -i neuron` 的读数承担 ⇒ ⇒ **判不了时那一格另记**
 * ⇒ ⇒ **不许拿声明层冒充解析层**（与 N18 同一条纪律）。
 *
 * # 退出码
 *   0 = 全绿；1 = 有红条（含「判不了」—— 判不了不是绿）。
 */
import { existsSync, readFileSync, readdirSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const SELF = fileURLToPath(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IBLOC = join(ROOT, '..');

const GPU = ['cuda', 'flash-attn'];

const REPOS = {
  neuron: { dir: 'neuron', manifest: 'Cargo.toml', crate: 'neuron' },
  telencephalon: { dir: 'telencephalon', manifest: 'Cargo.toml', crate: 'telencephalon' },
  encephalon: { dir: 'encephalon', manifest: 'Cargo.toml', crate: 'encephalon' },
  desktop: { dir: 'shadow-desktop', manifest: 'src-tauri/Cargo.toml', crate: 'shadow-desktop' },
};

function repoRoot(name) {
  const outside = join(IBLOC, name);
  if (existsSync(outside)) return outside;
  const inside = join(ROOT, name);
  if (existsSync(inside)) return inside;
  return null;
}

/** 用 cargo 自己看到的 feature 表（不是文本匹配）。读不出来 ⇒ null（判不了）。 */
function cargoView(key) {
  const spec = REPOS[key];
  const root = repoRoot(spec.dir);
  if (!root) return null;
  const manifest = join(root, spec.manifest);
  if (!existsSync(manifest)) return null;
  const res = spawnSync(
    'cargo',
    ['metadata', '--offline', '--no-deps', '--format-version', '1', '--manifest-path', manifest],
    {
      encoding: 'utf8',
      timeout: 180000,
      env: { ...process.env, CARGO_TERM_COLOR: 'never' },
    },
  );
  if (res.status !== 0 || !res.stdout) return null;
  let meta;
  try {
    meta = JSON.parse(res.stdout);
  } catch {
    return null;
  }
  const pkg = meta.packages.find((p) => p.name === spec.crate) ?? meta.packages[0];
  if (!pkg) return null;
  return { name: pkg.name, features: pkg.features || {}, deps: pkg.dependencies || [] };
}

const views = {};
for (const key of Object.keys(REPOS)) views[key] = cargoView(key);

const results = [];
function check(id, desc, fn) {
  let r;
  try {
    r = fn();
  } catch (e) {
    r = { ok: false, detail: '判据自己炸了：' + e.message };
  }
  const detail = r.detail ?? '';
  // ⚠ 「判不了」要与「真有问题」分开 —— 前者退出码 2，后者退出码 1。
  const cannot = !!r.cannot || detail.includes('判不了');
  results.push({ id, desc, ok: !!r.ok, cannot, detail });
}

function need(key) {
  const v = views[key];
  if (!v) {
    throw new Error('判不了：cargo 读不到 ' + REPOS[key].dir + ' 的 manifest');
  }
  return v;
}

function feat(v, name) {
  const f = v.features[name];
  return Array.isArray(f) ? f : null;
}

function has(list, needles, who) {
  const missing = needles.filter((n) => !list.includes(n));
  return missing.length === 0
    ? { ok: true, detail: who + ' = ' + (list.join(', ') || '空') }
    : { ok: false, detail: who + ' 里缺 ' + missing.join(' / ') + '（实际：' + (list.join(', ') || '空') + '）' };
}

function featureOf(key, name) {
  const v = need(key);
  const f = feat(v, name);
  if (!f) {
    return { ok: false, detail: REPOS[key].dir + ' 根本没有「' + name + '」这一档 ⇒ ⇒ 那条路进不了产品' };
  }
  return { ok: true, list: f, who: REPOS[key].dir + ' 的 ' + name + ' 档' };
}

// ---- 渠道表（机器可读；**唯一**的真相） ----
//
// 「neuron 打包」的正解不是给 neuron 加包装脚本，而是**大脑按渠道产出不同产物**
// ⇒ ⇒ 渠道 ⇒ 大脑的档 ⇒ 端脑的档 ⇒ neuron 的档，逐跳转发。
// ⇒ ⇒ 本表把「渠道 ⇒ 档 ⇒ neuron's feature」写成**机器可读**的一份 ⇒ ⇒
// 闸拿它跟各仓 manifest **对账** ⇒ ⇒ 表与代码不许各说各的。
const CHANNEL_TABLE = join(ROOT, 'scripts', 'neuron-channels.json');
let channelTable = null;
if (existsSync(CHANNEL_TABLE)) {
  try {
    channelTable = JSON.parse(readFileSync(CHANNEL_TABLE, 'utf8'));
  } catch {
    channelTable = null;
  }
}

// crate 名 ⇒ REPOS 的键（解析器要按 crate 名走）。
const KEY_OF_CRATE = {};
for (const [key, spec] of Object.entries(REPOS)) KEY_OF_CRATE[spec.crate] = key;

/**
 * 沿 feature 转发边走，算「这个渠道最终打开了 neuron's 哪些档」（**声明层**）。
 *
 * 起点 = 宿主自己的档（渠道点名的 ＋ 默认档，除非渠道说 --no-default-features）
 *        ＋ 宿主**无条件**依赖里点到的那些档。
 * 每一步：
 *   `dep:x`      ⇒ 依赖，不是档 ⇒ 跳过；
 *   `x/feat`      ⇒ 转发到另一个包的档（`x?/feat` 是弱转发，**照样**算 —— 弱转发在
 *                         「这个包已经开着」时生效，而我们走的就是开着的那条边）；
 *   裸名字               ⇒ 宿主自己的另一个档。
 *
 * ⚠ 这是**声明层**的算术（cargo metadata --no-deps 看到的 feature 表）⇒ ⇒
 * 它判的是「转发链在不在」；真正 resolve 之后的图是**解析层**，**另记**
 * （不许拿声明层冒充解析层）。
 */
function resolveNeuronFeatures(hostKey, featNames, noDefault) {
  const neuronFeatures = new Set();
  const seen = new Set();
  const stack = [];
  const push = (pkgKey, featName) => {
    const k = pkgKey + '/' + featName;
    if (seen.has(k)) return;
    seen.add(k);
    stack.push([pkgKey, featName]);
  };

  const hostView = need(hostKey);
  const start = [...featNames];
  if (!noDefault) {
    for (const f of feat(hostView, 'default') || []) start.push(f);
  }
  for (const f of start) push(hostKey, f);
  // 宿主无条件依赖里点到的档（桌面端对大脑的 features＝["telencephalon","hippocampus","ziti"]）
  for (const dep of hostView.deps) {
    const depKey = KEY_OF_CRATE[dep.name];
    if (!depKey) continue;
    for (const f of dep.features || []) push(depKey, f);
  }

  while (stack.length) {
    const [pkgKey, featName] = stack.pop();
    if (pkgKey === 'neuron') {
      neuronFeatures.add(featName);
      continue;
    }
    const v = views[pkgKey];
    if (!v) continue;
    const list = v.features[featName];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item.startsWith('dep:')) continue;
      const slash = item.indexOf('/');
      if (slash > 0) {
        const target = item.slice(0, slash).replace(/\?$/, '');
        const targetKey = KEY_OF_CRATE[target];
        if (!targetKey) continue;
        push(targetKey, item.slice(slash + 1));
      } else {
        push(pkgKey, item);
      }
    }
  }
  return [...neuronFeatures].sort();
}

// ---- G1～G4：FA 逐跳 ----
check('G1', '桌面端 FA 档 ⇒ 转发给大脑', () => {
  const f = featureOf('desktop', 'flash-attn');
  if (!f.ok) return f;
  return has(f.list, ['encephalon/flash-attn'], f.who);
});
check('G2', '大脑 FA 档 ⇒ 转发给端脑', () => {
  const f = featureOf('encephalon', 'flash-attn');
  if (!f.ok) return f;
  return has(f.list, ['telencephalon/flash-attn'], f.who);
});
check('G3', '端脑 FA 档 ⇒ 转发给 neuron', () => {
  const f = featureOf('telencephalon', 'flash-attn');
  if (!f.ok) return f;
  return has(f.list, ['neuron/flash-attn'], f.who);
});
check('G4', 'neuron 自己的 FA 档蕴含 CUDA', () => {
  const f = featureOf('neuron', 'flash-attn');
  if (!f.ok) return f;
  return has(f.list, ['cuda'], f.who);
});

// ---- G5～G7：CUDA 逐跳 ----
check('G5', '桌面端 CUDA 档 ⇒ 转发给大脑', () => {
  const f = featureOf('desktop', 'cuda');
  if (!f.ok) return f;
  return has(f.list, ['encephalon/cuda'], f.who);
});
check('G6', '大脑 CUDA 档 ⇒ 转发给端脑', () => {
  const f = featureOf('encephalon', 'cuda');
  if (!f.ok) return f;
  return has(f.list, ['telencephalon/cuda'], f.who);
});
check('G7', '端脑 CUDA 档 ⇒ 转发给 neuron', () => {
  const f = featureOf('telencephalon', 'cuda');
  if (!f.ok) return f;
  return has(f.list, ['neuron/cuda'], f.who);
});

// ---- G8：每跳的 FA 都蕴含 CUDA ----
check('G8', '每跳的 FA 档都**显式**蕴含 CUDA', () => {
  const bad = [];
  for (const key of ['desktop', 'encephalon', 'telencephalon']) {
    const f = featureOf(key, 'flash-attn');
    if (!f.ok) { bad.push(f.detail); continue; }
    if (!f.list.includes('cuda')) bad.push(REPOS[key].dir + ' 的 flash-attn 档没有显式写 cuda');
  }
  return bad.length ? { ok: false, detail: bad.join('；') } : { ok: true, detail: '三跳的 FA 档都显式蕴含 cuda' };
});

// ---- G9：出厂默认档不带 GPU ----
check('G9', '出厂**默认档**不带 GPU／FA（四跳）', () => {
  const bad = [];
  for (const key of Object.keys(REPOS)) {
    const v = need(key);
    const def = feat(v, 'default') || [];
    const hit = def.filter((f) => GPU.includes(f));
    if (hit.length) bad.push(REPOS[key].dir + ' 的 default 带 ' + hit.join(','));
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') + ' ⇒ ⇒ 没有 nvcc 的机器就编不过了' }
    : { ok: true, detail: '四跳的 default 都不带 GPU／FA ⇒ ⇒ 没有 CUDA toolkit 的机器仍编得过' };
});

// ---- G10：桌面端无条件依赖不许带 GPU ----
check('G10', '桌面端无条件依赖大脑时也不许带 GPU 档', () => {
  const v = need('desktop');
  const dep = v.deps.find((d) => d.name === 'encephalon');
  if (!dep) return { ok: false, detail: '桌面端没有依赖 encephalon ⇒ ⇒ 链子断了' };
  const hit = (dep.features || []).filter((f) => GPU.includes(f));
  return hit.length
    ? { ok: false, detail: '桌面端对 encephalon 的无条件 features 带 ' + hit.join(',') + ' ⇒ ⇒ 默认构建就要 nvcc' }
    : { ok: true, detail: '桌面端对 encephalon 的 features = ' + ((dep.features || []).join(', ') || '空') };
});

// ---- G11：移动端档 ----
check('G11', '移动端档（mobile*）不带 GPU／FA', () => {
  const v = need('encephalon');
  const bad = [];
  for (const [name, list] of Object.entries(v.features)) {
    if (!name.startsWith('mobile')) continue;
    const hit = (list || []).filter((f) => GPU.includes(f));
    if (hit.length) bad.push(name + ' 带 ' + hit.join(','));
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') + ' ⇒ ⇒ Android 交叉编译没有 CUDA' }
    : { ok: true, detail: 'encephalon 的 mobile* 档都不带 GPU／FA' };
});

// ---- G12：移动端打包脚本 ----
check('G12', '移动端打包脚本不带 GPU 档', () => {
  const p = join(ROOT, 'scripts', 'build-android-ci.sh');
  if (!existsSync(p)) return { ok: false, detail: '找不到 scripts/build-android-ci.sh ⇒ ⇒ 判不了' };
  const txt = readFileSync(p, 'utf8');
  if (!txt.includes('--no-default-features')) {
    return { ok: false, detail: '移动端打包没有 --no-default-features ⇒ ⇒ 出厂默认会渗进来' };
  }
  const ms = txt.match(/FEATURES="[^"]*"/g) || [];
  const hit = ms.filter((s) => GPU.some((g) => s.includes(g)));
  return hit.length
    ? { ok: false, detail: '移动端 FEATURES 里出现 GPU 档：' + hit.join(' ') }
    : { ok: true, detail: '移动端 FEATURES = ' + ms.join(' ') };
});

// ---- G13：neuron 的依赖边只许从持有方来 ----
//
// 「neuron 只有大脑能引用」是**绝对禁止** ⇒ ⇒ 它必须被**钉住**，不然它是
// 一句口头纪律。
//
// ⚠ **范围＝CI 检出的那 14 个仓**（与 check-neuron-ownership.mjs 的
// 「ibloc-siblings」清单一致）⇒ ⇒ 本机的**验证副本／旧副本／草稿**不在
// 范围里 ⇒ ⇒ 那些仓里的 neuron 边是**化石**（它们若复活就是第二套运行时）
// ⇒ ⇒ 那些另记（见父仓账本），**不许**拿它们当「活仓违规」。
//
// ⚠ 某个仓**不在本机** ⇒ ⇒ 那一格**未覆盖**（出声，**不判红**）——
// 「没查」不是「已判无问题」，但也不是「有违规」。
const CI_CHECKOUT_REPOS = [
  'amygdala', 'diencephalon', 'encephalon', 'hengjian', 'hippocampus',
  'lance-graph', 'neuron', 'occipital', 'parietal', 'prefrontal', 'synapse',
  'telencephalon', 'temporal', 'ziti-rust',
];
const OWNER_CRATES = new Set(['telencephalon', 'encephalon']);

function manifestsOf(repoName) {
  const root = join(IBLOC, repoName);
  if (!existsSync(root)) return null;
  const out = [];
  const collect = (dir, depth) => {
    if (depth > 3) return;
    let ents;
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name === 'target' || e.name === 'node_modules' || e.name === '.git') continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) collect(p, depth + 1);
      else if (e.isFile() && e.name === 'Cargo.toml') out.push(p);
    }
  };
  collect(root, 0);
  return out.length ? out : null;
}

function cargoMetaDeps(manifestPath) {
  const res = spawnSync(
    'cargo',
    ['metadata', '--offline', '--no-deps', '--format-version', '1', '--manifest-path', manifestPath],
    { encoding: 'utf8', timeout: 180000, env: { ...process.env, CARGO_TERM_COLOR: 'never' } },
  );
  if (res.status !== 0 || !res.stdout) return null;
  try {
    const meta = JSON.parse(res.stdout);
    return meta.packages.map((p) => ({
      name: p.name,
      deps: (p.dependencies || []).filter(
        (d) => d.name === 'neuron' || d.rename === 'neuron' || d.rename === 'neuron_lib',
      ),
    }));
  } catch {
    return null;
  }
}

check('G13', 'neuron 的依赖边**只许**从持有方来（端脑／大脑）', () => {
  const bad = [];
  const uncovered = [];
  for (const repo of CI_CHECKOUT_REPOS) {
    const manifests = manifestsOf(repo);
    if (!manifests) { uncovered.push(repo); continue; }
    for (const m of manifests) {
      const pkgs = cargoMetaDeps(m);
      if (!pkgs) { uncovered.push(repo + '（读不到 ' + m.replace(IBLOC + '\\', '') + '）'); continue; }
      for (const p of pkgs) {
        if (p.deps.length && !OWNER_CRATES.has(p.name)) {
          bad.push(
            repo + ' 的 ' + p.name + ' 直接依赖了 neuron（' +
            p.deps.map((d) => d.name + (d.features && d.features.length ? '[' + d.features.join(',') + ']' : '')).join(',') +
            '）⇒ ⇒ **消费者不许有 neuron 依赖边**（那是第二个推理宿主的入口）',
          );
        }
      }
    }
  }
  if (bad.length) return { ok: false, detail: bad.join('；') };
  return {
    ok: true,
    detail: 'CI 检出的 ' + CI_CHECKOUT_REPOS.length + ' 个仓里，neuron 的边只有持有方那条' +
      (uncovered.length ? '（未覆盖：' + uncovered.join('、') + ' ⇒ ⇒ 那一格**未覆盖**，不判红）' : ''),
  };
});

check('G14', '桌面端的 GPU 档必须**经大脑**（不许直连 neuron）', () => {
  const v = need('desktop');
  const bad = [];
  for (const name of ['cuda', 'flash-attn']) {
    const list = feat(v, name);
    if (!list) continue;
    const direct = list.filter((x) => x.startsWith('neuron/'));
    if (direct.length) bad.push(name + ' 档直连了 ' + direct.join(','));
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') + ' ⇒ ⇒ 桌面端只许经大脑那一跳' }
    : { ok: true, detail: '桌面端的 cuda／flash-attn 都只经 encephalon 转发' };
});

// ---- G15／G16：渠道表 ↔ manifest 对账 ----
check('G15', '渠道表与各仓 manifest 对得上（渠道 ⇒ neuron 打开的档）', () => {
  if (!channelTable || !Array.isArray(channelTable.channels) || !channelTable.channels.length) {
    return { ok: false, detail: '读不到 scripts/neuron-channels.json（或它没有渠道）⇒ ⇒ **判不了**——判不了不是绿' };
  }
  const bad = [];
  for (const ch of channelTable.channels) {
    const host = ch.host;
    if (!REPOS[host]) { bad.push(ch.id + '：宿主 ' + host + ' 不在已知的仓清单里'); continue; }
    const v = need(host);
    for (const f of ch.features || []) {
      if (!feat(v, f)) bad.push(ch.id + '：宿主 ' + host + ' 根本没有「' + f + '」这一档');
    }
    const got = resolveNeuronFeatures(host, ch.features || [], !!ch.no_default_features);
    const want = [...(ch.neuron_features || [])].sort();
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      bad.push(ch.id + '：表里写 neuron 打开的档 = [' + want.join(',') + ']，但沿转发边算出来是 [' + got.join(',') + ']');
    }
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: channelTable.channels.length + ' 个渠道逐个对上了（声明层）' };
});

check('G16', '每个渠道都有**入口**（档位 ＋ 产物），不许有渠道没出口', () => {
  if (!channelTable || !Array.isArray(channelTable.channels)) {
    return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
  }
  const bad = [];
  for (const ch of channelTable.channels) {
    if (!ch.id) bad.push('有一个渠道没有 id');
    if (!ch.host_artifact) bad.push((ch.id || '?') + '：没写产物是什么');
    if (!ch.note) bad.push((ch.id || '?') + '：没写注意事项');
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: channelTable.channels.length + ' 个渠道都有产物与注记' };
});

// ---- G17：内置权重「渠道 ⇒ 清单 ⇒ 打包映射」三处对账 ----
const bundledManifest = (() => {
  try {
    return JSON.parse(readFileSync(join(ROOT, 'scripts', 'neuron-bundled-models.json'), 'utf8'));
  } catch {
    return null;
  }
})();
const tauriConf = (() => {
  try {
    return JSON.parse(readFileSync(join(ROOT, 'shadow-desktop', 'src-tauri', 'tauri.conf.json'), 'utf8'));
  } catch {
    return null;
  }
})();

check('G17', '内置权重：渠道 ⇒ 清单 ⇒ 打包映射，三处对得上（「零配置」＝权重真在包里）', () => {
  if (!bundledManifest || !Array.isArray(bundledManifest.models)) {
    return { ok: false, detail: '读不到 scripts/neuron-bundled-models.json ⇒ ⇒ **判不了**——判不了不是绿' };
  }
  if (!channelTable || !Array.isArray(channelTable.channels)) {
    return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
  }
  const byId = new Map(bundledManifest.models.map((m) => [m.id, m]));
  const bad = [];

  // (a) 渠道声明的 id 必须都在清单里
  for (const ch of channelTable.channels) {
    for (const id of ch.bundled_models || []) {
      if (!byId.has(id)) bad.push(ch.id + '：声明的内置权重 ' + id + ' 不在清单里');
    }
  }

  // (b) 开了 face-embedding 的渠道必须**声明**那些权重（少一项＝「零配置」不成立）
  const faceIds = bundledManifest.models
    .filter((m) => m.feature === 'face-embedding')
    .map((m) => m.id);
  for (const ch of channelTable.channels) {
    const on =
      (ch.features || []).includes('face-embedding') ||
      (ch.neuron_features || []).includes('face-embedding');
    if (!on) continue;
    const have = ch.bundled_models || [];
    const missing = faceIds.filter((id) => !have.includes(id));
    if (missing.length) {
      bad.push(ch.id + '：开了 face-embedding 却没带 ' + missing.join(',') + ' ⇒ ⇒ 「零配置」不成立');
    }
  }

  // (c) 清单里的 channels 反向引用必须与渠道表一致（不许各说各的）
  for (const m of bundledManifest.models) {
    const declared = [...(m.channels || [])].sort();
    const actual = channelTable.channels
      .filter((ch) => (ch.bundled_models || []).includes(m.id))
      .map((ch) => ch.id)
      .sort();
    if (JSON.stringify(declared) !== JSON.stringify(actual)) {
      bad.push(m.id + '：清单说 [' + declared.join(',') + ']，渠道表说 [' + actual.join(',') + ']');
    }
  }

  // (d) 每条都必须钉死 sha256 / bytes / 许可 / 上游
  for (const m of bundledManifest.models) {
    if (!/^[0-9A-F]{64}$/i.test(m.sha256 || '')) bad.push(m.id + '：sha256 没钉死');
    if (!Number.isInteger(m.bytes) || m.bytes <= 0) bad.push(m.id + '：bytes 不对');
    if (!m.license) bad.push(m.id + '：没写许可（内置进安装包 ＝ 随产品分发）');
    if (!m.upstream || !m.url) bad.push(m.id + '：没写上游来源');
  }

  // (e) 桌面渠道带的权重 ⇒ 必须出现在 Tauri 的 bundle.resources 里
  const res = tauriConf && tauriConf.bundle && tauriConf.bundle.resources;
  if (!res) {
    bad.push('tauri.conf.json 的 bundle.resources 没有 ⇒ ⇒ 桌面端发行包不带权重 ⇒ ⇒ 「零配置」不成立');
  } else {
    const toPaths = new Set(Object.values(res));
    for (const ch of channelTable.channels) {
      if (ch.host !== 'desktop') continue;
      for (const id of ch.bundled_models || []) {
        const m = byId.get(id);
        if (!m) continue;
        if (!toPaths.has(m.file)) {
          bad.push(ch.id + '：权重 ' + id + '（' + m.file + '）没进 tauri 的 bundle.resources');
        }
      }
    }
  }

  // (f) 发行构建前必须有「拉权重」这个动作（**而且发行入口必须真的调它**）
  //
  // ⚠️ **文件在 ≠ 会被调用** —— 上一版只查文件在不在 ⇒ ⇒ 发行入口可以完全
  //    不调它 ⇒ ⇒ 权重不会被拉进 resources/ ⇒ ⇒ 发出去的包**没有权重**
  //    ⇒ ⇒ 「用户零配置」就是**假话**。
  const fetcher = join(ROOT, 'scripts', 'fetch-bundled-models.mjs');
  if (!existsSync(fetcher)) {
    bad.push('scripts/fetch-bundled-models.mjs 不在 ⇒ ⇒ 发行构建没有拉权重的动作');
  } else {
    const relEntry = join(ROOT, 'scripts', 'release-desktop.mjs');
    if (!existsSync(relEntry)) {
      bad.push('找不到 scripts/release-desktop.mjs ⇒ ⇒ 判不了发行链有没有拉权重');
    } else {
      const txt = readFileSync(relEntry, 'utf8');
      const at = txt.indexOf('fetch-bundled-models.mjs');
      const buildAt = txt.indexOf('spawnSync(cmd');
      if (at < 0) {
        bad.push('发行入口没有调用 fetch-bundled-models.mjs ⇒ ⇒ 权重不会被拉进 resources/ ⇒ ⇒ 发出去的包没有权重');
      } else if (buildAt >= 0 && at > buildAt) {
        bad.push('发行入口在**构建之后**才拉权重 ⇒ ⇒ 构建时权重还不在 ⇒ ⇒ 打出来的包还是没有权重');
      }
    }
  }

  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: bundledManifest.models.length + ' 个权重 × ' + channelTable.channels.length + ' 个渠道，三处对得上（声明层）' };
});


// ---- G18：带 GPU 的渠道必须写清平台与后端 ----
//
// ⚠ **GPU 不是一个跨平台的档** —— Windows／Linux 是 CUDA，macOS 是 Metal
// ⇒ ⇒ 渠道表把「GPU 档」写成一行跨三平台的承诺，就是**假话**
// ⇒ ⇒ 每个带 GPU 的渠道必须写清 platforms ＋ gpu_backend，且与平台表相符。
check('G18', '带 GPU 的渠道必须写清 platforms ＋ gpu_backend（GPU 不是跨平台的一个档）', () => {
  if (!channelTable || !Array.isArray(channelTable.channels)) return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
  const plat = channelTable.platforms || {};
  const bad = [];
  for (const ch of channelTable.channels) {
    if (!ch.platforms || !ch.platforms.length) { bad.push(ch.id + '：没写 platforms'); continue; }
    for (const p of ch.platforms) {
      if (!plat[p]) { bad.push(ch.id + '：平台 ' + p + ' 不在顶层的 platforms 表里'); continue; }
      const backend = plat[p].gpu_backend;
      if (ch.gpu_backend && backend && backend !== 'cpu' && backend !== 'none' && ch.gpu_backend !== backend) {
        bad.push(ch.id + '：后端写 ' + ch.gpu_backend + '，而平台 ' + p + ' 的后端是 ' + backend);
      }
    }
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: channelTable.channels.length + ' 个渠道都写了 platforms（顶层平台表 ' + Object.keys(plat).length + ' 项）' };
});

// ---- G19：发行命令启用的档 == 渠道声明的档 ----
//
// ⚠ **发行链不许硬编码 feature** —— 档位的唯一出处是渠道表
// ⇒ ⇒ 表与发行不许各说各的（否则「表说带 FA、发行没带」就是那种没人发现的漂移）。
check('G19', '发行命令启用的档 == 渠道声明的档（表与发行链不许各说各的）', () => {
  if (!channelTable || !Array.isArray(channelTable.channels)) return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
  const bad = [];
  for (const ch of channelTable.channels) {
    const rel = ch.release;
    if (!rel) {
      if (ch.host === 'desktop') bad.push(ch.id + '：桌面端的渠道必须有 release 段（这一档怎么发出去）');
      continue;
    }
    if (!rel.command) { bad.push(ch.id + '：有 release 段却没有 command'); continue; }
    if (!rel.requires) bad.push(ch.id + '：release 段没写 requires（构建期前置条件）');
    if (!rel.missing_requirement_behavior) bad.push(ch.id + '：release 段没写 missing_requirement_behavior（缺前置条件时怎么办）');
    const m = rel.command.match(/--features[= ]+([^ ]+)/);
    const got = m ? m[1].split(',').map((s) => s.trim()).filter(Boolean).sort() : [];
    const want = [...(ch.features || [])].sort();
    if (m) {
      // 形状 ①：命令**直接列档** ⇒ ⇒ 字面相等。
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        bad.push(ch.id + '：渠道声明的档是 [' + want.join(',') + ']，而发行命令启用的是 [' + got.join(',') + ']');
      }
    } else if (rel.profile) {
      // 形状 ②：命令**指向一个 profile**（档位由 profile 蕴含）⇒ ⇒
      //   命令启用的是「profile 蕴含的那一坨」⇒ ⇒ 不许比字符串 ⇒ ⇒
      //   「profile 有没有被表声明」由这一格判；「profile 蕴含的那些档
      //   **真的启用**了没有」由 **G29** 判（经 manifest 的 feature 图解析）。
      //   ⚠ **2026-11-26**：移动端**一直是这个形状** ⇒ ⇒ 而这一格原先只
      //   认形状 ① ⇒ ⇒ 移动端**从来没被判过** ⇒ ⇒ 「表说带、实际没编」。
      if (!want.includes(rel.profile)) {
        bad.push(
          ch.id + '：发行命令用的 profile「' + rel.profile + '」不在渠道声明的档 [' +
            want.join(',') + '] 里 ⇒ ⇒ 表与发行链各说各话',
        );
      }
    } else {
      bad.push(ch.id + '：发行命令既没有 --features 也没有 profile ⇒ ⇒ 这一档的构建路径判不了');
    }
  }
  const sp = join(ROOT, 'scripts', 'release-desktop.mjs');
  if (!existsSync(sp)) {
    bad.push('找不到 scripts/release-desktop.mjs ⇒ ⇒ 发行入口判不了');
  } else {
    const txt = readFileSync(sp, 'utf8');
    if (/--features[= ]+['"]?[a-z][a-z0-9-]/.test(txt)) {
      bad.push('发行入口脚本里出现了硬编码的 feature ⇒ ⇒ 档位必须只从渠道表取');
    }
    if (!txt.includes('neuron-channels.json')) {
      bad.push('发行入口脚本不读渠道表 ⇒ ⇒ 档位没有唯一出处');
    }
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: '发行命令与渠道声明逐个对上了；发行入口的档位只从表取' };
});

// ---- G20：known_gaps 里记的「没接」必须真的没接 ----
//
// ⚠ **gap 也可能是假话** —— 「这一格没接」这句话，若那一格**已经接上了**，
// 表就过期了 ⇒ ⇒ 逐跳核对 manifest。
check('G20', 'known_gaps 里记的「没接」必须**真的没接**（不许偷偷接了却还记成 gap）', () => {
  // ⚠ **表读不出来 ≠ 表里没有 gap** —— 前者是「判不了」，后者才是「没有」。
  // （2026-11-25 实测：一次未转义的引号把整张表写坏了 ⇒ G15–G19 判「判不了」，
  //   而这一条却因为 known_gaps 取不到而**假绿** ⇒ ⇒ 假绿比假红更坏。）
  if (!channelTable) {
    return { ok: false, detail: '渠道表读不出来 ⇒ ⇒ 判不了（判不了不是绿）' };
  }
  const gaps = channelTable.known_gaps;
  if (!Array.isArray(gaps)) return { ok: true, detail: '渠道表没有 known_gaps' };
  const bad = [];
  for (const g of gaps) {
    for (const hop of g.missing_hops || []) {
      const v = views[hop.repo];
      if (!v) { bad.push(g.id + '：' + hop.repo + ' 读不到 manifest ⇒ ⇒ 判不了'); continue; }
      if (feat(v, hop.feature)) {
        bad.push(g.id + '：' + hop.repo + ' 已经有「' + hop.feature + '」这一档了 ⇒ ⇒ 表过期了（gap 已经接上）');
      }
    }
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: gaps.length + ' 个 gap 逐跳核对：确实还没接' };
});

// ---- G21：凡是「无条件编 GPU 档」的 CI job，必须接上 CUDA 工具链 ＋ 断言 nvcc ----
//
// ⚠ **GPU 档在 CI 里从来没被真编过**（刀 13 实测，2026-11-25）：
// `--all-features` **必然**带 neuron's `flash-attn` ⇒ ⇒ candle 的 **CUDA 内核
// 要真编** ⇒ ⇒ 没有 nvcc 就**编不过** ⇒ ⇒ 而 ubuntu runner 上的 nvcc
// **默认不在 PATH 上**（镜像自带的工具链不会自动接上）。
//
// ⇒ ⇒ 「把 GPU 档从扫描里去掉」能变绿，但那是**静默缩小**覆盖面 ⇒ ⇒
// ⇒ ⇒ 正确做法是**接上工具链 ＋ 断言它真的在** ⇒ ⇒ 本闸钉的就是这一格。
//
// ⚠ 本闸是**文本层**的（本仓没有 YAML 解析器）⇒ ⇒ 它判的是「那个 job 的脚本里
// **有没有**接工具链 ＋ 断言 nvcc」⇒ ⇒ 真正的「编得过」由**流水线读数**承担
// ⇒ ⇒ **不许拿本闸冒充流水线读数**。
function ciWorkflowFiles(dir) {
  const out = [];
  const wf = join(dir, '.github', 'workflows');
  if (!existsSync(wf)) return out;
  for (const f of readdirSync(wf)) {
    if (f.endsWith('.yml') || f.endsWith('.yaml')) out.push(join(wf, f));
  }
  return out;
}

/**
 * 把一个 workflow 切成 job 块 —— **只认 `jobs:` 段里的 2 空格键**。
 *
 * ⚠ 粗解析会把 `on:` 下的 `pull_request:`／`push:` 也当成 job
 *   ⇒ ⇒ 「这个 job 跑 cargo」是假的 ⇒ ⇒ 这一格必须**按段**解析。
 * ⚠ 注释整行剥掉 —— YAML 注释里出现 `cargo`／`path =` **不算数**。
 */
function yamlJobBlocks(text) {
  const lines = text.split(/\r?\n/).filter((l) => !/^\s*#/.test(l));
  const jobs = [];
  let cur = null;
  let inJobs = false;
  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) { inJobs = true; continue; }
    if (!inJobs) continue;
    if (/^\S/.test(line)) { inJobs = false; cur = null; continue; }
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (m) { cur = { id: m[1], lines: [] }; jobs.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  return jobs;
}

/**
 * 这个 job **真的跑 cargo 命令**吗？—— 不是「文件里出现过 cargo 这个词」。
 *
 * ⚠ `CARGO_TERM_COLOR: always` 是环境变量，不是命令 ⇒ ⇒ 不能算。
 * ⚠ 注释行在 yamlJobBlocks 里已经剥掉 ⇒ ⇒ 这里只看正文。
 */
function jobRunsCargo(body) {
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (/^[A-Z][A-Z0-9_]*\s*:/.test(t)) continue; // 环境变量赋值
    if (/\bcargo\s/.test(t)) return true;
  }
  return false;
}

check('G21', '编 GPU 档的 CI job 必须接上 CUDA 工具链 ＋ 断言 nvcc（不许用「去掉 GPU 档」换绿）', () => {
  const roots = [
    { name: 'neuron', dir: repoRoot('neuron') },
    { name: 'telencephalon', dir: repoRoot('telencephalon') },
    { name: 'encephalon', dir: repoRoot('encephalon') },
    { name: '父仓', dir: ROOT },
  ];
  const bad = [];
  let scanned = 0;
  for (const r of roots) {
    if (!r.dir) continue;
    for (const file of ciWorkflowFiles(r.dir)) {
      const text = readFileSync(file, 'utf8');
      for (const job of yamlJobBlocks(text)) {
        const body = job.lines.join('\n');
        // 这个 job **无条件**编 GPU 档吗？（--all-features 必然带；或显式点名）
        const compilesGpu =
          /--all-features/.test(body) ||
          /--features[^\n]*\b(cuda|flash-attn)\b/.test(body);
        if (!compilesGpu) continue;
        scanned++;
        const connects = /nvcc/.test(body) && /GITHUB_PATH/.test(body);
        const asserts =
          /command -v nvcc/.test(body) ||
          /which nvcc/.test(body) ||
          /nvcc --version/.test(body);
        if (!connects || !asserts) {
          bad.push(
            r.name + ' 的 ' + file.slice(file.lastIndexOf('\\') + 1) + ' / ' + job.id +
            ' job 编 GPU 档却没有' + (connects ? '断言 nvcc' : '接上 CUDA 工具链／断言 nvcc')
          );
        }
      }
    }
  }
  if (scanned === 0) {
    return { ok: false, detail: '一个编 GPU 档的 CI job 都没扫到 ⇒ ⇒ 这一格判不了（不许当绿）' };
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: scanned + ' 个编 GPU 档的 CI job 都接上了 CUDA 工具链并断言了 nvcc' };
});

// ---- G22：会解析依赖的 CI job ⇒ ⇒ path 依赖的兄弟仓必须检出成同级 ----
//
// ⚠ **这是刀 14 量到的真因**（2026-11-25）：neuron's CI 此前是**裸 checkout**
//   （本仓躺在工作区根）⇒ ⇒ 而它有两个**路径依赖**指进兄弟仓 synapse
//   （`../synapse/crates/{privacy,modalities}`）⇒ ⇒ `actions/checkout` **拒绝
//   工作区之外的路径**（父仓 release.yml 的注释记着这条）⇒ ⇒ ⇒ 兄弟仓检不出来
//   ⇒ ⇒ ⇒ **4 个 job 全死在依赖解析**（连 `cargo fmt` 那格也死 —— 它要跑
//   `cargo metadata` ⇒ ⇒ 同样解析依赖）⇒ ⇒ 真因逐字是
//   `no matching package named 'synapse-privacy' found`。
//
// ⇒ ⇒ **本闸钉的是那条拓扑纪律**：凡是会解析依赖的 CI job，必须
//   （a）把**本仓检出到工作区的子目录**（否则 `../<兄弟>` 指错一层），
//   （b）把**每一个 path 依赖的兄弟仓检出成同级**（`path: <兄弟>`）。
//
// ⚠ 本闸是**文本层**的（本仓没有 YAML 解析器）⇒ ⇒ 它判的是「脚本里写了什么」
//   ⇒ ⇒ 真正的「解析得过」由**流水线读数**承担 ⇒ ⇒ 不许拿本闸冒充流水线读数。
function pathDepSiblings(manifestPath) {
  if (!existsSync(manifestPath)) return null;
  const txt = readFileSync(manifestPath, 'utf8');
  const set = new Set();
  // ⚠ **注释整行剥掉** —— 端脑的清单里有一行注释写着
  //   「Replaces `geniculate = { path = "../geniculate" }`」（早已不存在的旧依赖）
  //   ⇒ ⇒ 不剥注释就会把两个**早就没有的**兄弟仓当成真依赖 ⇒ ⇒ 闸会红在假账上。
  const lines = txt.split(/\r?\n/).filter((l) => !/^\s*#/.test(l));
  for (const line of lines) {
    for (const m of line.matchAll(/path\s*=\s*"([^"]+)"/g)) {
      const p = m[1].replace(/\\/g, '/');
      if (/\.(rs|toml|json|md)$/.test(p)) continue;
      if (/^(src|examples|benches|tests)\//.test(p)) continue;
      const up = /\.\.\/([A-Za-z0-9_-]+)/.exec(p);
      if (up) { set.add(up[1]); continue; }
      // 绝对路径（Windows 形态）⇒ ⇒ 取末段目录名 —— 那一格在 Linux runner 上
      // 本来就不存在 ⇒ ⇒ 但**兄弟仓仍要检出**（否则连 manifest 都读不到）。
      if (/^[A-Za-z]:\//.test(p)) {
        const seg = p.split('/').filter(Boolean);
        const last = seg[seg.length - 1];
        if (last && /^[A-Za-z0-9_-]+$/.test(last)) set.add(last);
      }
    }
  }
  return [...set];
}

check('G22', '会解析依赖的 CI job 必须把 path 依赖的兄弟仓检出成同级（否则 cargo 连 manifest 都读不到）', () => {
  const roots = [
    { name: 'neuron', dir: repoRoot('neuron'), manifest: 'Cargo.toml', self: 'neuron' },
    { name: 'telencephalon', dir: repoRoot('telencephalon'), manifest: 'Cargo.toml', self: 'telencephalon' },
    { name: 'encephalon', dir: repoRoot('encephalon'), manifest: 'Cargo.toml', self: 'encephalon' },
    // ⚠ 父仓只查**发行链**那一份工作流 —— 父仓其余工作流走的是
    //   **composite action**（`./shadow/.github/actions/ibloc-siblings`）⇒ ⇒
    //   兄弟仓由那个 action 统一检出 ⇒ ⇒ 不在本闸这条「文本层」的判据范围。
    { name: '父仓', dir: ROOT, manifest: 'shadow-desktop/src-tauri/Cargo.toml', self: 'shadow', only: ['release.yml'] },
  ];
  const bad = [];
  let scanned = 0;
  for (const r of roots) {
    if (!r.dir) continue;
    const sibs = pathDepSiblings(join(r.dir, r.manifest));
    if (!sibs || sibs.length === 0) {
      bad.push(r.name + '：读不出它的 path 依赖兄弟仓 ⇒ ⇒ 这一格判不了');
      continue;
    }
    for (const file of ciWorkflowFiles(r.dir)) {
      const wf = file.slice(file.lastIndexOf('\\') + 1);
      if (r.only && !r.only.includes(wf)) continue;
      const text = readFileSync(file, 'utf8');
      for (const job of yamlJobBlocks(text)) {
        const body = job.lines.join('\n');
        // 这个 job 会**解析依赖**吗？（凡真跑 cargo 的都算：`cargo fmt` 也会
        // 跑 `cargo metadata` ⇒ ⇒ 它同样要兄弟仓在位。）
        if (!jobRunsCargo(body)) continue;
        scanned++;
        if (!new RegExp('path:\\s*' + r.self + '\\s*$', 'm').test(body)) {
          bad.push(
            r.name + ' 的 ' + wf + ' / ' + job.id +
            ' job 跑 cargo，但本仓没被检出到子目录（path: ' + r.self + '）⇒ ⇒ ../<兄弟> 会指错一层'
          );
        }
        for (const sib of sibs) {
          if (!new RegExp('path:\\s*' + sib + '\\s*$', 'm').test(body)) {
            bad.push(
              r.name + ' 的 ' + wf + ' / ' + job.id +
              ' job 跑 cargo，但没检出兄弟仓 ' + sib + '（path: ' + sib + '）⇒ ⇒ 依赖解析必败'
            );
          }
        }
      }
    }
  }
  if (scanned === 0) {
    return { ok: false, detail: '一个跑 cargo 的 CI job 都没扫到 ⇒ ⇒ 这一格判不了（不许当绿）' };
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: scanned + ' 个跑 cargo 的 CI job 都把 path 依赖的兄弟仓检出成同级' };
});

// ---- G23：降级阶梯的第三档（MoE 专家下沉）必须**接到执行者** ----
//
// ⚠ 这一格判的是**源码级**的「决策 → 执行 → 读回」三段都在：
//   · accel 层有第三档的词汇（ExpertPlacement）与两个判据；
//   · llamacpp 腿**取了事实**（resolve_expert_placement）、**执行了**
//     （add_cpu_moe_override）、**读回了**（classify_expert_placement ＋
//     tensor_buft_override_patterns）。
// ⇒ ⇒ 「决策层写了、执行层没接」这一族（上一刀撞出来的那一族）会红。
function g23SourceCheck(neuronRoot) {
  if (!neuronRoot) {
    return { ok: false, cannot: true, detail: '判不了：找不到 neuron 仓' };
  }
  const accelPath = join(neuronRoot, 'src', 'accel.rs');
  const legPath = join(neuronRoot, 'src', 'llm', 'llamacpp_runtime.rs');
  if (!existsSync(accelPath) || !existsSync(legPath)) {
    return {
      ok: false,
      cannot: true,
      detail: '判不了：读不到 neuron 的 accel.rs / llamacpp_runtime.rs',
    };
  }
  const accel = readFileSync(accelPath, 'utf8');
  const leg = readFileSync(legPath, 'utf8');
  const need = [
    ['accel.rs：ExpertPlacement 词汇', accel, /enum ExpertPlacement/],
    ['accel.rs：第三档判据 resolve_expert_placement', accel, /fn resolve_expert_placement/],
    ['accel.rs：读回翻译 classify_expert_placement', accel, /fn classify_expert_placement/],
    ['llamacpp 腿：取事实（resolve_expert_placement 调用）', leg, /resolve_expert_placement\(/],
    ['llamacpp 腿：执行（add_cpu_moe_override 调用）', leg, /add_cpu_moe_override\(/],
    ['llamacpp 腿：读回（classify_expert_placement 调用）', leg, /classify_expert_placement\(/],
    ['llamacpp 腿：读回 override 模式', leg, /tensor_buft_override_patterns\(/],
  ];
  const missing = need.filter(([, text, re]) => !re.test(text)).map(([label]) => label);
  return missing.length
    ? {
        ok: false,
        detail:
          '缺：' + missing.join('；') +
          ' ⇒ ⇒ 「决策层写了、执行层没接」这一族会红',
      }
    : {
        ok: true,
        detail:
          'accel 层有第三档的词汇＋判据＋读回翻译；llamacpp 腿取了事实、执行了 override、并读回了模式',
      };
}

check(
  'G23',
  'llamacpp 腿必须把 accel 层的「专家下沉」那一档接上（决策 → 执行 → 读回）',
  () => g23SourceCheck(repoRoot('neuron')),
);

// ---- 自检：退化副本必须让 G23 变红（否则这盏灯证明不了自己会红）----
function runSelfTest() {
  const realRoot = repoRoot('neuron');
  const real = g23SourceCheck(realRoot);
  if (!realRoot) {
    console.error('self-test: 找不到 neuron 仓 ⇒ 判不了');
    return 2;
  }
  const tmp = mkdtempSync(join(tmpdir(), 'accel-chain-selftest-'));
  try {
    mkdirSync(join(tmp, 'src', 'llm'), { recursive: true });
    copyFileSync(join(realRoot, 'src', 'accel.rs'), join(tmp, 'src', 'accel.rs'));
    const legSrc = readFileSync(join(realRoot, 'src', 'llm', 'llamacpp_runtime.rs'), 'utf8');
    // ⚠ **退化要彻底** —— 「拆一半」会造出一个假的绿灯（上一刀的教训）。
    // ⚠ 标记里**不带引号**（奇数引号规则）⇒ ⇒ 不会被判据自己匹配上。
    const mutants = [
      ['拆掉执行（add_cpu_moe_override）', legSrc.replaceAll('add_cpu_moe_override', '<<G23-MUT-EXEC>>')],
      ['拆掉读回（classify_expert_placement）', legSrc.replaceAll('classify_expert_placement', '<<G23-MUT-READBACK>>')],
      ['拆掉取事实（resolve_expert_placement）', legSrc.replaceAll('resolve_expert_placement', '<<G23-MUT-FACTS>>')],
    ];
    let passed = 0;
    let broken = 0;
    for (const [label, mutated] of mutants) {
      writeFileSync(join(tmp, 'src', 'llm', 'llamacpp_runtime.rs'), mutated, 'utf8');
      const r = g23SourceCheck(tmp);
      if (r.ok) {
        console.error('self-test: 退化副本「' + label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      } else {
        passed++;
      }
    }
    if (!real.ok) {
      console.error('self-test: 基线就不绿（' + real.detail + '）⇒ ⇒ 判据有问题');
      broken++;
    }
    console.log(
      'self-test: 基线 ' + (real.ok ? '绿' : '红') +
        ' ／ 退化副本 ' + passed + '/' + mutants.length + ' 变红' +
        (broken ? '（基线不绿 ⇒ 另算）' : ''),
    );
    return passed === mutants.length && real.ok ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- G24：「这一档跑得起来吗」必须**同时**在策略层与运行时落地 ----
//
// ⚠ **这是刀 15 的真因**（2026-11-25 真机读数）：qwen3 族 ＋ CUDA ＋ 编了
//   `flash-attn` ＋ f32 ⇒ ⇒ **加载成功**（显存真占着 2 460 MiB）⇒ ⇒ 然后炸在
//   forward pass（`flash-attn is only supported for f16/bf16 (F32)`）⇒ ⇒
//   「装得下」不等于「跑得起来」⇒ ⇒ 降级判据**缺第二条腿**。
//
// ⇒ ⇒ 本闸钉的是那条纪律：
//   (a) **单一真相源** —— 判据住在 `accel.rs`（`dtype_runnable_for_arch`）；
//   (b) **策略层用它筛候选**（不许只判「装得下」）；
//   (c) **运行时在物化权重之前用它兜底**（不许「先加载上，炸了再说」——
//        那是「加载成功、生成炸」，服务会倒在最不该倒的地方）。
//
// ⚠ 本闸是**文本层**的 ⇒ ⇒ 真正的「跑得起来」由**真机读数**承担 ⇒ ⇒
//   不许拿本闸冒充真机读数。
function g24RunnableDtypeCheck(neuronRoot) {
  if (!neuronRoot) {
    return { ok: false, cannot: true, detail: '判不了：找不到 neuron 仓' };
  }
  const accelPath = join(neuronRoot, 'src', 'accel.rs');
  const legPath = join(neuronRoot, 'src', 'llm', 'candle_runtime.rs');
  if (!existsSync(accelPath) || !existsSync(legPath)) {
    return {
      ok: false,
      cannot: true,
      detail: '判不了：读不到 neuron 的 accel.rs / candle_runtime.rs',
    };
  }
  const accel = readFileSync(accelPath, 'utf8');
  const leg = readFileSync(legPath, 'utf8');
  const missing = [];
  if (!/fn dtype_runnable_for_arch/.test(accel)) {
    missing.push('accel.rs：dtype_runnable_for_arch（单一真相源）');
  }
  if (!/dtype_runnable_for_arch\(\s*&model\.arch/.test(accel)) {
    missing.push('accel.rs：策略层用它筛候选（不许只判「装得下」）');
  }
  if (!/dtype_runnable_for_arch\(/.test(leg)) {
    missing.push('candle_runtime.rs：运行时兜底调用同一个判据');
  }
  // ⚠ **顺序**：兜底必须在**物化权重之前**。
  const guardAt = leg.indexOf('dtype_runnable_for_arch(');
  const loadAt = leg.indexOf('from_mmaped_safetensors');
  if (loadAt < 0) {
    missing.push('candle_runtime.rs：读不到物化权重的调用点（⇒ 这一格判不了）');
  } else if (guardAt >= 0 && guardAt > loadAt) {
    missing.push('candle_runtime.rs：兜底落在**物化权重之后**（⇒ 「先加载上，炸了再说」）');
  }
  return missing.length
    ? { ok: false, detail: '缺：' + missing.join('；') }
    : {
        ok: true,
        detail: '判据住在 accel.rs；策略层用它筛候选；运行时在物化权重之前用它兜底',
      };
}

check(
  'G24',
  '「这一档跑得起来吗」必须同时落在策略层与运行时，且运行时那格在物化权重之前',
  () => g24RunnableDtypeCheck(repoRoot('neuron')),
);

// ---- 自检：退化副本必须让 G24 变红（否则这盏灯证明不了自己会红）----
function runG24SelfTest() {
  const realRoot = repoRoot('neuron');
  if (!realRoot) {
    console.error('g24 self-test: 找不到 neuron 仓 ⇒ 判不了');
    return 2;
  }
  const real = g24RunnableDtypeCheck(realRoot);
  const tmp = mkdtempSync(join(tmpdir(), 'accel-chain-g24-'));
  try {
    mkdirSync(join(tmp, 'src', 'llm'), { recursive: true });
    const accelSrc = readFileSync(join(realRoot, 'src', 'accel.rs'), 'utf8');
    const legSrc = readFileSync(join(realRoot, 'src', 'llm', 'candle_runtime.rs'), 'utf8');
    const mutants = [
      [
        '拆掉运行时的兜底',
        accelSrc,
        legSrc.replaceAll('crate::accel::dtype_runnable_for_arch(', 'crate::accel::<<G24-MUT-GUARD>>('),
      ],
      [
        '拆掉策略层的筛选',
        // ⚠⚠️ **2026-12-06 修（存量红）**：原来的替换串**写死 LF**
        // (`'dtype_runnable_for_arch(\n            &model.arch,'`) ⇒ ⇒ 而 Windows
        // 上 checkout 出来的 `accel.rs` 是 **CRLF**（git 的 autocrlf）⇒ ⇒
        // ⇒ 那次替换**根本没打中** ⇒ ⇒ 退化副本与基线逐字相同 ⇒ ⇒ 判据
        // 照样绿 ⇒ ⇒ **这盏灯证明不了自己会红**（自检恰好在抓这一条）。
        // ⇒ ⇒ 改成**行尾无关**的正则 ⇒ ⇒ LF／CRLF 两种 checkout 都打中。
        accelSrc.replace(
          /dtype_runnable_for_arch\(\r?\n(\s*)&model\.arch,/,
          (_m, indent) => `<<G24-MUT-STRATEGY>>(\r\n${indent}&model.arch,`,
        ),
        legSrc,
      ],
    ];
    // ⚠ **顺序**那一格的退化：把兜底调用**整体挪到**物化权重之后。
    {
      const gIdx = legSrc.indexOf('crate::accel::dtype_runnable_for_arch(');
      const gEnd = legSrc.indexOf(') {', gIdx) + 1;
      const callBlock = legSrc.slice(gIdx, gEnd);
      const without = legSrc.slice(0, gIdx) + '<<G24-MOVED>>' + legSrc.slice(gEnd);
      const lIdx = without.indexOf('from_mmaped_safetensors');
      const lEnd = without.indexOf(')', lIdx) + 1;
      mutants.push([
        '把兜底挪到物化权重之后',
        accelSrc,
        without.slice(0, lEnd) + ' ' + callBlock + without.slice(lEnd),
      ]);
    }
    let passed = 0;
    for (const [label, accelText, legText] of mutants) {
      writeFileSync(join(tmp, 'src', 'accel.rs'), accelText, 'utf8');
      writeFileSync(join(tmp, 'src', 'llm', 'candle_runtime.rs'), legText, 'utf8');
      const r = g24RunnableDtypeCheck(tmp);
      if (r.ok) {
        console.error('g24 self-test: 退化副本「' + label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      } else {
        passed++;
      }
    }
    if (!real.ok) {
      console.error('g24 self-test: 基线就不绿（' + real.detail + '）⇒ ⇒ 判据有问题');
      return 1;
    }
    console.log(
      'g24 self-test: 基线 ' + (real.ok ? '绿' : '红') +
        ' ／ 退化副本 ' + passed + '/' + mutants.length + ' 变红',
    );
    return passed === mutants.length ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- G25：llamacpp 档必须**编得出** ⇒ ⇒ CI 必须接上 llama.cpp 的构建工具链 ----
//
// ⚠ **这是刀 15 的真因**（2026-11-25 源码级 + 编译级读数）：neuron 的
//   `llamacpp` 腿**从来没被编过** —— 它躺在 36 个 API 漂移错误里（那套 API
//   在 crates.io 的 0.1.161 与上游 git master 上**都不存在**）⇒ ⇒ 而 CI
//   **也从来没编过它** ⇒ ⇒ 两道门都关着：
//   ① `--all-features` 那格**先**要 CUDA 工具链（刀 13 接的）、**后**要
//      llama.cpp 的 **cmake ＋ libclang**（`llama-cpp-sys-2` 的 build.rs 用
//      cmake 编 llama.cpp、用 bindgen 要 libclang）⇒ ⇒ 缺一个就在
//      **build.rs 阶段**挂 ⇒ ⇒ **Rust 层的错误根本到不了**；
//   ② 就算工具链齐了，那 36 个错也会把那一格染红 ⇒ ⇒ 「源码里有」不等于
//      「编得过」。
//
// ⇒ ⇒ 本闸钉的是**第一道门**：凡是编 llamacpp 档的 CI job，必须
//   （a）**接上** llama.cpp 的构建工具链（cmake ＋ libclang），
//   （b）**断言它真的在**（不许「装了就当在」）。
//
// ⚠ 本闸是**文本层**的（本仓没有 YAML 解析器）⇒ ⇒ 真正的「编得过」由
//   **流水线读数**承担 ⇒ ⇒ **不许拿本闸冒充流水线读数**。
function g25LlamaCppToolchainCheck(neuronRoot) {
  if (!neuronRoot) {
    return { ok: false, cannot: true, detail: '判不了：找不到 neuron 仓' };
  }
  // 判据源：neuron 自己的 feature 表（cargo 口径）—— 没有这一档 ⇒ 判不了。
  const v = views.neuron;
  if (!v) {
    return { ok: false, cannot: true, detail: '判不了：读不到 neuron 的 manifest' };
  }
  if (!feat(v, 'llamacpp')) {
    return { ok: false, cannot: true, detail: '判不了：neuron 没有「llamacpp」这一档' };
  }
  const bad = [];
  let scanned = 0;
  for (const file of ciWorkflowFiles(neuronRoot)) {
    const text = readFileSync(file, 'utf8');
    for (const job of yamlJobBlocks(text)) {
      const body = job.lines.join('\n');
      // 这个 job **真的编** llamacpp 档吗？（--all-features 必然带；或显式点名）
      const compiles =
        /--all-features/.test(body) || /--features[^\n]*\bllamacpp\b/.test(body);
      if (!compiles) continue;
      scanned++;
      // ⚠ 判据要按「它真的在做那件事」写 —— 「文本里提到 libclang」不算数
      //   ⇒ ⇒ **接上**＝装（apt／镜像自带）；**断言**＝把路径真的找出来。
      const connects = /libclang/.test(body) && /(apt-get|apt |llvm|clang)/.test(body);
      const asserts =
        /libclang\.so/.test(body) || /llvm-config/.test(body) || /LIBCLANG_PATH/.test(body);
      const hasCmake = /cmake/.test(body);
      const name = file.slice(file.lastIndexOf('\\') + 1) + ' / ' + job.id;
      if (!connects || !asserts) {
        bad.push(
          name + ' job 编 llamacpp 档却没有' +
          (connects ? '断言 libclang' : '接上 llama.cpp 构建工具链／断言 libclang')
        );
      } else if (!hasCmake) {
        bad.push(name + ' job 编 llamacpp 档但脚本里没有 cmake（build.rs 用 cmake 编 llama.cpp）');
      }
    }
  }
  if (scanned === 0) {
    return { ok: false, cannot: true, detail: '一个编 llamacpp 档的 CI job 都没扫到 ⇒ ⇒ 这一格判不了（不许当绿）' };
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : { ok: true, detail: scanned + ' 个编 llamacpp 档的 CI job 都接上了 llama.cpp 构建工具链并断言了 libclang/cmake' };
}

check(
  'G25',
  '编 llamacpp 档的 CI job 必须接上 llama.cpp 构建工具链（cmake ＋ libclang）＋ 断言（否则在 build.rs 就挂，连 Rust 错都到不了）',
  () => g25LlamaCppToolchainCheck(repoRoot('neuron')),
);

// ---- G26：声纹内置链（渠道声明 ⇒ 清单 ⇒ 打包位 ⇒ 运行时找得到） ----
//
// ⚠️ **为什么单独一条**：G15 判「渠道 ⇒ neuron 的档」那条**转发链**
//    （三跳都转了没有）；G17 判**人脸那批**权重的清单与映射 ⇒ ⇒ 但
//    **声纹**这一格此前是**零规则** ⇒ ⇒ 「没接」**不会红** ⇒ ⇒
//    正是那族「看不见的缺口」。
//
// ⚠️ **判的是行为，不是文件在不在**：
//    · 「权重在清单里」≠「这个渠道会带它」；
//    · 「渠道声明了」≠「发行链会把它拉进来」；
//    · 「APK 的 assets 里有」≠「App 起来时 neuron 找得到」。
check(
  'G26',
  '声纹内置链：渠道声明 ⇒ 清单有它 ⇒ 打包位有它 ⇒ 运行时找得到（且**不带 onnxruntime.dll**）',
  () => {
    const bad = [];
    if (!channelTable || !Array.isArray(channelTable.channels)) {
      return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
    }
    if (!bundledManifest || !Array.isArray(bundledManifest.models)) {
      return { ok: false, detail: '读不到 scripts/neuron-bundled-models.json ⇒ ⇒ 判不了' };
    }
    const spkModels = bundledManifest.models.filter((m) => m.feature === 'speaker-embedding');
    if (!spkModels.length) {
      bad.push('清单里**没有** feature=speaker-embedding 的权重 ⇒ ⇒ 渠道声明了也没东西可带');
    }
    const onChannels = channelTable.channels.filter(
      (ch) =>
        (ch.features || []).includes('speaker-embedding') ||
        (ch.neuron_features || []).includes('speaker-embedding'),
    );
    if (!onChannels.length) {
      bad.push('**没有任何渠道**声明 speaker-embedding ⇒ ⇒ 声纹不在任何出厂产物里');
    }
    // (0) **产品硬要求**：**每个出厂档都必须含声纹** ⇒ ⇒ 下面这几条渠道
    //     **必须声明**它 —— 用户 2026-11-25 逐字拍板：「移动端声纹是必要的」。
    //     ⚠ **为什么必须显式写这一格**：下面的 (a)～(d) 全是「**声明了** ⇒
    //     ⇒ 才检查」⇒ ⇒ 渠道表把 mobile 的声明**摘掉** ⇒ ⇒ 整块 (d) 不执行
    //     ⇒ ⇒ 闸还绿 ⇒ ⇒ 「移动端没声纹」变成**看不见的缺口**。
    //     ⇒ ⇒ 方向反了：**要求存在**的那一格，不许由「存在」自己触发。
    //     ⚠ **豁免**：standalone-server **不要求**声纹（它连人脸那一档也
    //     没有 ⇒ ⇒ 打包路径与桌面端不同）⇒ ⇒ 那是**产品决策待定**，不是漏写。
    for (const id of ['desktop-cpu', 'desktop-gpu', 'mobile-android']) {
      if (!onChannels.some((ch) => ch.id === id)) {
        bad.push(
          '渠道 ' + id + ' **没有声明** speaker-embedding ⇒ ⇒ 这一档出厂就没有声纹' +
            '（产品硬要求：每个出厂档都含声纹；移动端由用户 2026-11-25 拍板）',
        );
      }
    }
    // (a) 声明了 ⇒ 必须带那份权重（「零配置」＝权重真在包里）
    for (const ch of onChannels) {
      const have = ch.bundled_models || [];
      for (const m of spkModels) {
        if (!have.includes(m.id)) {
          bad.push(ch.id + '：声明了 speaker-embedding 却没带权重 ' + m.id + ' ⇒ ⇒ 「内置」不成立');
        }
      }
    }
    // (b) neuron's 声纹档**不许**拖 onnxruntime 进来
    //     ⇒ ⇒ 纯 Rust ⇒ ⇒ 发行包**不必带 onnxruntime.dll**（18 MB／渠道；
    //     移动端还要 arm64 的 .so）⇒ ⇒ 「零配置」在打包这一格才成立。
    const neuronManifest = join(repoRoot('neuron') || '', 'Cargo.toml');
    if (!existsSync(neuronManifest)) {
      return { ok: false, detail: '读不到 neuron 的 Cargo.toml ⇒ ⇒ 判不了' };
    }
    const neuronText = readFileSync(neuronManifest, 'utf8');
    const spkLine = neuronText.match(/^speaker-embedding\s*=\s*\[(.*?)\]/m);
    if (!spkLine) {
      bad.push('neuron/Cargo.toml 里**没有** speaker-embedding 这一档');
    } else if (/dep:ort/.test(spkLine[1])) {
      bad.push(
        'neuron 的 speaker-embedding 拖了 dep:ort ⇒ ⇒ 发行包要带 onnxruntime.dll' +
          '（18 MB／渠道；移动端还要 arm64 的 .so）⇒ ⇒ 「零配置」在打包这一格不成立',
      );
    }
    // (c) 桌面渠道 ⇒ tauri 的 bundle.resources 必须映射它
    //     （G17(e) 已按渠道逐条查过 ⇒ 这一格只补「桌面渠道真的声明了声纹」这一面）
    const res = tauriConf && tauriConf.bundle && tauriConf.bundle.resources;
    for (const ch of onChannels) {
      if (ch.host !== 'desktop') continue;
      if (!res) {
        bad.push('tauri.conf.json 的 bundle.resources 没有 ⇒ ⇒ 桌面端发行包不带权重');
        break;
      }
      const toPaths = new Set(Object.values(res));
      for (const m of spkModels) {
        if (!toPaths.has(m.file)) {
          bad.push(ch.id + '：权重 ' + m.id + '（' + m.file + '）没进 tauri 的 bundle.resources');
        }
      }
    }
    // (d) 移动渠道 ⇒ APK 的 assets 位 ＋ Kotlin 的拷贝 ＋ 发行链的拉取 ＋ 大脑的指路
    const mobile = onChannels.find((ch) => ch.id === 'mobile-android');
    if (mobile) {
      const kt = join(
        ROOT,
        'shadow-mobile',
        'android',
        'app',
        'src',
        'main',
        'kotlin',
        'com',
        'ibloc',
        'shadow',
        'BuiltinModels.kt',
      );
      if (!existsSync(kt)) {
        bad.push(
          'shadow-mobile 的 BuiltinModels.kt 不在 ⇒ ⇒ APK 的 assets 永远到不了 filesDir' +
            ' ⇒ ⇒ 移动端声纹找不到权重',
        );
      } else {
        const text = readFileSync(kt, 'utf8');
        for (const m of spkModels) {
          if (!text.includes(m.file)) {
            bad.push('BuiltinModels.kt 里**没有**点名 ' + m.file + ' ⇒ ⇒ 那份权重不会被拷出去');
          }
        }
      }
      const wf = join(ROOT, '.github', 'workflows', 'release.yml');
      if (!existsSync(wf)) {
        bad.push('读不到 .github/workflows/release.yml ⇒ ⇒ 判不了');
      } else {
        const text = readFileSync(wf, 'utf8');
        const pulls = /fetch-bundled-models\.mjs/.test(text);
        const pointsAtAssets = /android\/app\/src\/main\/assets/.test(text);
        const namesWeight = spkModels.some((m) => text.includes(m.id));
        if (!pulls) {
          bad.push('release.yml 里**没有**「拉内置权重」这一步 ⇒ ⇒ APK 里没有权重（权重不入库）');
        }
        if (!pointsAtAssets) {
          bad.push('release.yml 里的拉取**没有**指向 APK 的 assets 位 ⇒ ⇒ 权重拉了也进不了包');
        }
        if (!namesWeight) {
          bad.push('release.yml 的拉取**没有**点名那份声纹权重 ⇒ ⇒ 拉的是别的（人脸那三条）');
        }
      }
      const embed = join(repoRoot('telencephalon') || '', 'src', 'neuron_embed.rs');
      if (!existsSync(embed)) {
        bad.push('读不到端脑的 neuron_embed.rs ⇒ ⇒ 判不了');
      } else if (!/NEURON_MODELS_DIR/.test(readFileSync(embed, 'utf8'))) {
        bad.push(
          '端脑没有把 models 目录指给 neuron（NEURON_MODELS_DIR）⇒ ⇒ 权重躺在 filesDir 里没人看',
        );
      }
    }
    return bad.length
      ? { ok: false, detail: bad.join('；') }
      : {
          ok: true,
          detail:
            onChannels.length +
            ' 个渠道声明了声纹：清单/打包位/运行时指路都对得上，且**不带 onnxruntime.dll**',
        };
  },
);

// ---- G29：渠道声明的档 ⇒ ⇒ **构建路径真的启用**它（不许只比字符串）----
//
// ⚠ **为什么单独一条**（2026-11-26 实测）：G19 判的是「发行命令里
//    `--features` 的**字面** == 渠道声明的档」⇒ ⇒ 那只覆盖**命令直接列档**
//    的形状 ⇒ ⇒ 而移动端那条命令**不列档**（它指向一个 profile：
//    `cargo build --no-default-features --features mobile-memory`）
//    ⇒ ⇒ 移动端**根本没有被 G19 判过**。
//    ⇒ ⇒ 于是出了这一刀：**渠道表说「移动端带声纹」，而实际编译用的
//    profile（`mobile-base`）里**没有** `speaker-embedding`** ⇒ ⇒ 那一格
//    **根本没编** ⇒ ⇒ 真机 `.so` 里没有声纹 ⇒ ⇒ 「出厂档」在**产物**上
//    不成立 ⇒ ⇒ 而**所有闸都是绿的**。
//
// ⚠ **判的是「启用」，不是「字符串相等」**：profile 会**蕴含**一坨档
//    （`mobile-memory` ⇒ ⇒ `mobile` ⇒ ⇒ `mobile-base` ⇒ ⇒ …）⇒ ⇒
//    ⇒ ⇒ 所以要问的是「渠道声明的每一档，**落在**构建路径蕴含的那一坨里吗」
//    ⇒ ⇒ ⇒ **经 manifest 的 feature 图解析**（cargo 自己看到的 feature 表）
//    ⇒ ⇒ ⇒ 不许拿字符串相等冒充「真会启用」。
//
// ⚠ **「没有发行路径」不许静默跳过**：渠道没有 release 段 ⇒ ⇒ 那一档
//    **判不了** ⇒ ⇒ **出声**（与 G13 的「未覆盖」同形）⇒ ⇒ 不判红，
//    也不装作判过了。
function g29ReadSource(spec) {
  // spec ＝ 「ROOT 下的相对路径」或「仓名:仓内路径」（兄弟仓用后者）。
  if (spec.includes(':')) {
    const idx = spec.indexOf(':');
    const repo = spec.slice(0, idx);
    const rest = spec.slice(idx + 1).split('/');
    const root = repoRoot(repo);
    if (!root) return null;
    const p = join(root, ...rest);
    return existsSync(p) ? readFileSync(p, 'utf8') : null;
  }
  const p = join(ROOT, ...spec.split('/'));
  return existsSync(p) ? readFileSync(p, 'utf8') : null;
}

/** 把宿主自己的 feature 图展开：只算**宿主自己的**档（`pkg/feat` 是别包的）。 */
function g29ResolveHostFeatures(hostFeatures, names) {
  const enabled = new Set();
  const unknown = [];
  const seen = new Set();
  const stack = [...names];
  while (stack.length) {
    const n = stack.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    const list = hostFeatures[n];
    if (!Array.isArray(list)) {
      unknown.push(n);
      continue;
    }
    enabled.add(n);
    for (const item of list) {
      if (item.startsWith('dep:')) continue;
      if (item.includes('/')) continue;
      stack.push(item);
    }
  }
  return { enabled, unknown };
}

/** 一个渠道的判决（**纯函数**）—— 吃「表 + 宿主 feature 表 + 脚本正文」。 */
function g29ChannelVerdict(ch, hostFeatures, scriptTexts) {
  const errors = [];
  const rel = ch.release;
  if (!rel) return { skipped: true, errors };
  const m = (rel.command || '').match(/--features[= ]+([^ ]+)/);
  let buildNames = [];
  let shape = '';
  if (m) {
    buildNames = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    shape = '命令直接列档';
  } else if (rel.profile) {
    buildNames = [rel.profile];
    shape = '命令指向 profile「' + rel.profile + '」';
  } else {
    return { errors: ['有 release 段却既没有 --features 也没有 profile ⇒ ⇒ 这一档的构建路径判不了'] };
  }
  const { enabled, unknown } = g29ResolveHostFeatures(hostFeatures, buildNames);
  for (const f of ch.features || []) {
    if (unknown.includes(f)) {
      errors.push(
        '渠道声明「' + f + '」，但宿主的 manifest 里**根本没有**这一档 ⇒ ⇒ 那不是「没启用」，是「不存在」',
      );
      continue;
    }
    if (!enabled.has(f)) {
      errors.push(
        '渠道声明「' + f + '」，但构建路径（' + shape + '）**没有启用**它' +
          ' ⇒ ⇒ 编出来的产物里**没有那一格** ⇒ ⇒ 「出厂档」那句话在产物上不成立',
      );
    }
  }
  // 表里那个 profile 必须**真的在构建脚本里** ⇒ ⇒ 不许虚构一个档位名
  const needle = rel.profile || (buildNames[0] || '');
  for (const src of rel.features_source || []) {
    const text = scriptTexts[src];
    if (text == null) {
      errors.push('读不到构建脚本 ' + src + ' ⇒ ⇒ 判不了');
      continue;
    }
    if (needle && !text.includes(needle)) {
      errors.push(
        '构建脚本 ' + src + ' 里**没有**「' + needle + '」⇒ ⇒ 表里那个档位名在脚本里' +
          '不存在 ⇒ ⇒ 这一档是虚构的',
      );
    }
  }
  return { errors, enabled, shape };
}

/** 逐渠道跑（**纯函数**）—— 判据与自检共用。 */
function g29Run(channels, featureTables, readSource) {
  const bad = [];
  const uncovered = [];
  for (const ch of channels) {
    const hostFeatures = featureTables[ch.host];
    if (!hostFeatures) {
      bad.push(ch.id + '：读不到宿主 ' + ch.host + ' 的 feature 表 ⇒ ⇒ 判不了');
      continue;
    }
    if (ch.release === null) {
      // 表里**明写**了「今天没有发行路径」⇒ ⇒ 那不是「判不了」，是**声明**
      uncovered.push(ch.id);
      continue;
    }
    if (!ch.release) {
      bad.push(
        ch.id +
          '：既没有发行段，也没明写「今天没有发行路径」⇒ ⇒ 这一格**没有被对账**却装作判过了',
      );
      continue;
    }
    const scriptTexts = {};
    for (const src of ch.release.features_source || []) scriptTexts[src] = readSource(src);
    const verdict = g29ChannelVerdict(ch, hostFeatures, scriptTexts);
    for (const e of verdict.errors) bad.push(ch.id + '：' + e);
  }
  return { bad, uncovered };
}

check(
  'G29',
  '渠道声明的档 ⇒ ⇒ **构建路径真的启用**它（经 manifest 的 feature 图解析，不许只比字符串）',
  () => {
    if (!channelTable || !Array.isArray(channelTable.channels)) {
      return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
    }
    const tables = {};
    for (const key of ['desktop', 'encephalon']) {
      if (views[key]) tables[key] = views[key].features;
    }
    const { bad, uncovered } = g29Run(channelTable.channels, tables, g29ReadSource);
    if (bad.length) return { ok: false, detail: bad.join('；') };
    const cov = uncovered.length
      ? '；⚠️ **未覆盖**（表里明写「今天没有发行路径」⇒ ⇒ 那一档今天不是出厂档）：' +
        uncovered.join(' / ')
      : '';
    return {
      ok: true,
      detail: '渠道声明的档逐条对上了构建路径（经 manifest 的 feature 图解析）' + cov,
    };
  },
);

// ---- G30：Android 打包必须把 sherpa 的原生库拷进 APK（否则端脑 dlopen 失败）----
//
// ⚠ **为什么单独一条**（2026-12-06 实测）：`sherpa-onnx-sys` 在 Android／iOS
//   **强制共享链接**（build.rs 的 `resolve_link_mode`：android/ios ⇒ shared）
//   ⇒ ⇒ 端脑的 `.so` 会 DT_NEEDED **libsherpa-onnx-c-api.so** ⇒ ⇒ 而那份
//   `.so` 自己又 NEEDED **libonnxruntime.so**（实测：llvm-readelf -d）⇒ ⇒
//   ⇒ ⇒ **两件都必须进 APK 的 jniLibs** ⇒ ⇒ 缺一件 ⇒ ⇒ dlopen 端脑直接失败
//   ⇒ ⇒ Kotlin 把 UnsatisfiedLinkError catch 掉 ⇒ ⇒ **App 起得来、但没有脑**
//   ⇒ ⇒ 失败长得像成功。
//
// ⚠ **crate 自带的拷贝逻辑只认 Tauri 目录**（`gen/android/app/src/main/jniLibs`）
//   ⇒ ⇒ 本工程是 Flutter ⇒ ⇒ 那一步只会打一行「skipping」⇒ ⇒ **必须由打包
//   脚本自己拷** ⇒ ⇒ 这一格钉的是「打包脚本里真有那一步」。
//
// ⚠ **两份打包脚本都要钉**（`build-android-ci.sh` 与 `build-android.ps1`）⇒ ⇒
//   只改一份 ⇒ ⇒ 本地编的包与 CI 编的包不一样 ⇒ ⇒ 「两条路径同形」才成立。
check(
  'G30',
  '渠道声明 sherpa ⇒ ⇒ **两个 Android 打包脚本都必须把 sherpa 的原生库拷进 APK**（sherpa-onnx-sys 在 Android 强制共享链接 ⇒ ⇒ 缺 libsherpa-onnx-c-api.so ／ libonnxruntime.so ⇒ ⇒ dlopen 端脑失败 ⇒ ⇒ App 起得来但没有脑）',
  () => {
    if (!channelTable || !Array.isArray(channelTable.channels)) {
      return { ok: false, detail: '读不到渠道表 ⇒ ⇒ 判不了' };
    }
    const sherpaChannels = channelTable.channels.filter(
      (ch) => (ch.neuron_features || []).includes('sherpa'),
    );
    if (!sherpaChannels.length) {
      return { ok: true, detail: '没有渠道声明 sherpa ⇒ ⇒ 这一格不适用' };
    }
    const scripts = [
      'scripts/build-android-ci.sh',
      'encephalon:scripts/build-android.ps1',
    ];
    const bad = [];
    for (const ch of sherpaChannels) {
      // ⚠ 只有**走 Android 打包**的渠道才需要拷 .so（桌面端是静态链接，
      // 不需要；独立服务器同理）。
      if (!(ch.platforms || []).includes('android')) continue;
      for (const src of scripts) {
        const text = g29ReadSource(src);
        if (text == null) {
          bad.push(ch.id + '：读不到 ' + src + ' ⇒ ⇒ 判不了');
          continue;
        }
        for (const needle of ['libsherpa-onnx-c-api.so', 'libonnxruntime.so']) {
          if (!text.includes(needle)) {
            bad.push(
              ch.id + '：' + src + ' 里没有「' + needle + '」⇒ ⇒ 那一件不会进 APK' +
                ' ⇒ ⇒ dlopen 端脑会失败 ⇒ ⇒ App 起得来但没有脑（失败长得像成功）',
            );
          }
        }
      }
    }
    return bad.length
      ? { ok: false, detail: bad.join('；') }
      : { ok: true, detail: sherpaChannels.length + ' 个声明 sherpa 的渠道 ⇒ ⇒ 两个 Android 打包脚本都拷了那两件 .so' };
  },
);
// ---- G26 自检：退化副本必须让 G26 变红（否则这盏灯证明不了自己会红）----
//
// ⚠ **为什么用「整棵子树 + 真跑闸」而不是「进程内换一份源」**：
//    自检要证的是「**真文件被改坏** ⇒ ⇒ 闸会不会红」⇒ ⇒ 必须让**真闸**
//    在**退化副本**上真跑一遍 ⇒ ⇒ 把子树复制到临时目录、**闸脚本自己也复制
//    进去**（闸的 ROOT＝脚本所在目录的上一级 ⇒ ⇒ 复制过去就自动指向副本）
//    ⇒ ⇒ **真源文件一个字节都不动**（共享工作树铁律）。
// ⚠ **断言要具体**：光断言「红了」不够 ⇒ ⇒ 每个退化还要断言**红的原因**
//    就是那一条（否则「源读不到 ⇒ 判不了」也会红 ⇒ ⇒ 那是**假红**）。
function g26SelfTestCases() {
  return [
    {
      label: '渠道表摘掉移动端的声纹声明',
      expect: '没有声明',
      apply: (dir) => {
        const p = join(dir, 'scripts', 'neuron-channels.json');
        const t = JSON.parse(readFileSync(p, 'utf8'));
        const ch = t.channels.find((c) => c.id === 'mobile-android');
        ch.features = ch.features.filter((f) => f !== 'speaker-embedding');
        ch.neuron_features = ch.neuron_features.filter((f) => f !== 'speaker-embedding');
        ch.bundled_models = ch.bundled_models.filter((f) => f !== 'campplus');
        writeFileSync(p, JSON.stringify(t, null, 2), 'utf8');
        const q = join(dir, 'scripts', 'neuron-bundled-models.json');
        const bm = JSON.parse(readFileSync(q, 'utf8'));
        for (const m of bm.models) {
          if (Array.isArray(m.channels)) m.channels = m.channels.filter((c) => c !== 'mobile-android');
        }
        writeFileSync(q, JSON.stringify(bm, null, 2), 'utf8');
      },
    },
    {
      label: '清单里那份权重不认声纹这一档',
      expect: 'feature=speaker-embedding',
      apply: (dir) => {
        const q = join(dir, 'scripts', 'neuron-bundled-models.json');
        const bm = JSON.parse(readFileSync(q, 'utf8'));
        for (const m of bm.models) if (m.id === 'campplus') m.feature = 'face-embedding';
        writeFileSync(q, JSON.stringify(bm, null, 2), 'utf8');
      },
    },
    {
      label: '桌面端的打包位没有映射那份权重',
      expect: 'bundle.resources',
      apply: (dir) => {
        const p = join(dir, 'shadow-desktop', 'src-tauri', 'tauri.conf.json');
        const t = JSON.parse(readFileSync(p, 'utf8'));
        delete t.bundle.resources['resources/models/campplus.onnx'];
        writeFileSync(p, JSON.stringify(t, null, 2), 'utf8');
      },
    },
    {
      label: 'APK 的拷贝不点名那份权重',
      expect: 'BuiltinModels.kt',
      apply: (dir) => {
        const p = join(dir, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'BuiltinModels.kt');
        writeFileSync(p, readFileSync(p, 'utf8').replaceAll('models/campplus.onnx', '<<G26-MUT-ASSET>>'), 'utf8');
      },
    },
    {
      label: '发行链不拉那份权重',
      expect: 'release.yml',
      apply: (dir) => {
        const p = join(dir, '.github', 'workflows', 'release.yml');
        writeFileSync(p, readFileSync(p, 'utf8').replaceAll('campplus', '<<G26-MUT-WEIGHT>>'), 'utf8');
      },
    },
    {
      label: '端脑没有把 models 目录指给 neuron',
      expect: 'NEURON_MODELS_DIR',
      apply: (dir) => {
        const p = join(dir, 'telencephalon', 'src', 'neuron_embed.rs');
        writeFileSync(p, readFileSync(p, 'utf8').replaceAll('NEURON_MODELS_DIR', '<<G26-MUT-DIR>>'), 'utf8');
      },
    },
    {
      label: 'neuron 的声纹档拖了 onnxruntime',
      expect: 'dep:ort',
      apply: (dir) => {
        const p = join(dir, 'neuron', 'Cargo.toml');
        writeFileSync(
          p,
          readFileSync(p, 'utf8').replace(
            'speaker-embedding = ["dep:tract-onnx", "dep:rustfft"]',
            'speaker-embedding = ["dep:tract-onnx", "dep:rustfft", "dep:ort"]',
          ),
          'utf8',
        );
      },
    },
  ];
}

function runG26SelfTest() {
  const neuronRoot = repoRoot('neuron');
  const telRoot = repoRoot('telencephalon');
  if (!neuronRoot || !telRoot) {
    console.error('g26 self-test: 找不到 neuron／telencephalon 仓 ⇒ ⇒ 判不了');
    return 2;
  }
  const parent = mkdtempSync(join(tmpdir(), 'accel-chain-g26-'));
  try {
    // 搭一份「同布局」的副本：闸脚本的 ROOT＝它所在目录的上一级 ⇒ ⇒ 复制过去即指向副本
    const build = (name) => {
      const dir = join(parent, name);
      const fake = join(dir, 'fake-root');
      mkdirSync(join(fake, 'scripts'), { recursive: true });
      mkdirSync(join(fake, 'shadow-desktop', 'src-tauri'), { recursive: true });
      mkdirSync(join(fake, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow'), { recursive: true });
      mkdirSync(join(fake, '.github', 'workflows'), { recursive: true });
      mkdirSync(join(fake, 'neuron'), { recursive: true });
      mkdirSync(join(fake, 'telencephalon', 'src'), { recursive: true });
      copyFileSync(CHANNEL_TABLE, join(fake, 'scripts', 'neuron-channels.json'));
      copyFileSync(join(ROOT, 'scripts', 'neuron-bundled-models.json'), join(fake, 'scripts', 'neuron-bundled-models.json'));
      copyFileSync(join(ROOT, 'shadow-desktop', 'src-tauri', 'tauri.conf.json'), join(fake, 'shadow-desktop', 'src-tauri', 'tauri.conf.json'));
      copyFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), join(fake, '.github', 'workflows', 'release.yml'));
      copyFileSync(join(ROOT, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'BuiltinModels.kt'), join(fake, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'BuiltinModels.kt'));
      copyFileSync(join(neuronRoot, 'Cargo.toml'), join(fake, 'neuron', 'Cargo.toml'));
      copyFileSync(join(telRoot, 'src', 'neuron_embed.rs'), join(fake, 'telencephalon', 'src', 'neuron_embed.rs'));
      copyFileSync(SELF, join(fake, 'scripts', 'check-neuron-accel-chain.mjs'));
      return fake;
    };
    const runGate = (fake) => {
      const res = spawnSync(process.execPath, [join(fake, 'scripts', 'check-neuron-accel-chain.mjs')], {
        encoding: 'utf8',
        timeout: 300000,
      });
      return res.stdout || '';
    };
    const g26Line = (out) => {
      const lines = out.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (/^\[(PASS|FAIL)\] G26\b/.test(lines[i])) {
          return { head: lines[i].trim(), detail: (lines[i + 1] || '').trim() };
        }
      }
      return null;
    };
    // 基线：**未退化**的副本必须绿（否则下面的「红了」没有意义）
    const baseOut = runGate(build('base'));
    const baseLine = g26Line(baseOut);
    if (!baseLine || !baseLine.head.startsWith('[PASS] G26')) {
      console.error('g26 self-test: 基线就不绿（' + (baseLine ? baseLine.detail : '闸没吐出 G26 那行') + '）⇒ ⇒ 判据有问题');
      return 1;
    }
    let passed = 0;
    const cases = g26SelfTestCases();
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      const dir = build('mut-' + i);
      c.apply(dir);
      const line = g26Line(runGate(dir));
      if (!line || !line.head.startsWith('[FAIL] G26')) {
        console.error('g26 self-test: 退化副本「' + c.label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
        continue;
      }
      if (!line.detail.includes(c.expect)) {
        console.error('g26 self-test: 退化副本「' + c.label + '」红了，但红的**原因不对**（要「' + c.expect + '」，实得「' + line.detail + '」）⇒ ⇒ 那是假红');
        continue;
      }
      passed++;
    }
    console.log('g26 self-test: 基线 绿 ／ 退化副本 ' + passed + '/' + cases.length + ' 变红');
    return passed === cases.length ? 0 : 1;
  } catch (e) {
    console.error('g26 self-test: 判不了（' + e.message + '）⇒ ⇒ 副本树没搭起来');
    return 2;
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}
// ---- 自检：退化副本必须让 G25 变红（否则这盏灯证明不了自己会红）----
function runG25SelfTest() {
  const realRoot = repoRoot('neuron');
  if (!realRoot) {
    console.error('g25 self-test: 找不到 neuron 仓 ⇒ 判不了');
    return 2;
  }
  const real = g25LlamaCppToolchainCheck(realRoot);
  const tmp = mkdtempSync(join(tmpdir(), 'accel-chain-g25-'));
  try {
    mkdirSync(join(tmp, '.github', 'workflows'), { recursive: true });
    const src = join(realRoot, '.github', 'workflows', 'rust.yml');
    const text = readFileSync(src, 'utf8');
    // ⚠ **退化要彻底** —— 「拆一半」会造出假的绿灯（刀 13 的教训）。
    // ⚠ 标记里**不带引号**（奇数引号规则）⇒ ⇒ 不会被判据自己匹配上。
    const mutants = [
      ['拆掉 libclang 工具链（接上＋断言整块）', text.replaceAll('libclang', '<<G25-MUT-LIBCLANG>>')],
      [
        '拆掉 libclang 的断言（只留装）',
        text
          .replaceAll('libclang.so', '<<G25-MUT-ASSERT-SO>>')
          .replaceAll('LIBCLANG_PATH', '<<G25-MUT-ASSERT-ENV>>'),
      ],
      ['拆掉 cmake', text.replaceAll('cmake', '<<G25-MUT-CMAKE>>')],
    ];
    let passed = 0;
    for (const [label, mutated] of mutants) {
      writeFileSync(join(tmp, '.github', 'workflows', 'rust.yml'), mutated, 'utf8');
      const r = g25LlamaCppToolchainCheck(tmp);
      if (r.ok) {
        console.error('g25 self-test: 退化副本「' + label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      } else {
        passed++;
      }
    }
    if (!real.ok) {
      console.error('g25 self-test: 基线就不绿（' + real.detail + '）⇒ ⇒ 判据有问题');
      return 1;
    }
    console.log(
      'g25 self-test: 基线 ' + (real.ok ? '绿' : '红') +
        ' ／ 退化副本 ' + passed + '/' + mutants.length + ' 变红',
    );
    return passed === mutants.length ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- G27：llama.cpp 那条腿的**加速设备后端**必须接上，且第三档必须先问执行者 ----
//
// ⚠⚠️ **刀 17 的真因（2026-11-25，源码级 + 声明级实测）**：
//   neuron's `llamacpp` 档**从来没编进 llama.cpp 的 CUDA 后端** ⇒ ⇒
//   实测（`cargo tree -e features -i llama-cpp-sys-2 --features llamacpp,cuda`）：
//   那条 feature 链给 `llama-cpp-sys-2` 开出的 feature 集里**只有 `common`
//   ＋ `mtmd`，没有 `cuda`** ⇒ ⇒ `GGML_CUDA` 没开 ⇒ ⇒ build 出来的
//   llama.cpp **一个 GPU 后端都没有** ⇒ ⇒
//   ⇒ ⇒ 于是「降级阶梯的第三档」（专家在系统内存、**其余在显存**）在 neuron
//   ⇒ ⇒ 里**只剩一半** ⇒ ⇒ `with_n_gpu_layers(u32::MAX)` 是个**空指令** ⇒ ⇒
//   ⇒ ⇒ 「显存」那一半**无处安放**。
//
// ⚠⚠️ **第二条、更深的那条** —— 策略层与执行者**脱钩**：
//   策略层说的「显存」是 **candle 测的**（`caps.vram_bytes`，机器的事实）；
//   而「llama.cpp 这个 build 有没有 GPU 后端」是**执行者那个 build 的事实**
//   ⇒ ⇒ 两个**可以脱钩**（机器有 24 GiB 的卡，但这个 build 没编 CUDA）⇒ ⇒
//   ⇒ ⇒ 脱钩时策略层照样算出「其余在显存」，而执行者那边根本没有那一侧 ⇒ ⇒
//   ⇒ ⇒ **「显存」是假话** ⇒ ⇒ ⇒ 所以判据必须落成**执行者自己报的能力**
//   ⇒ ⇒ ⇒（llama.cpp 的 `LlamaBackend::supports_gpu_offload()`）。
//
// ⇒ ⇒ 本闸钉三件事：
//   ① **接线** —— neuron 的 `cuda` 档必须把 cuda 转给 llama.cpp（`?` 语法
//      ⇒ ⇒ `llamacpp` 没开时不拖 CUDA 进来 ⇒ ⇒ 「默认档不带 GPU」这条纪律
//      不受影响）；
//   ② **前提判据** —— 第三档的策略层必须**先问执行者**有没有加速设备后端
//      ⇒ ⇒ 没有 ⇒ ⇒ 不许说「其余在显存」⇒ ⇒ 退 Host（整盘在主机）；
//   ③ **CI 工具链** —— 编 llamacpp ＋ CUDA 档的 CI job 必须接上 CUDA 工具链
//      ＋ 断言 nvcc（否则在 build.rs 阶段就挂 ⇒ ⇒ 连 Rust 错都到不了）。
//
// ⚠ 本闸是**声明层＋文本层**的 ⇒ ⇒ 真正的「编得过」由**流水线读数**承担
//   ⇒ ⇒ **不许拿本闸冒充流水线读数**。
function g27LlamaCppGpuBackendCheck(neuronRoot) {
  if (!neuronRoot) {
    return { ok: false, cannot: true, detail: '判不了：找不到 neuron 仓' };
  }
  // ---- 判据源 ①：neuron 的 feature 表（cargo 口径） ----
  const v = views.neuron;
  if (!v) {
    return { ok: false, cannot: true, detail: '判不了：读不到 neuron 的 manifest' };
  }
  if (!feat(v, 'llamacpp')) {
    return { ok: false, cannot: true, detail: '判不了：neuron 没有「llamacpp」这一档' };
  }
  const cudaFeat = feat(v, 'cuda');
  if (!cudaFeat) {
    return { ok: false, cannot: true, detail: '判不了：neuron 没有「cuda」这一档' };
  }
  // ① 接线：`llama-cpp-2?/cuda` 必须在 cuda 档里（`?` 语法 ⇒ 「不开
  //    llamacpp 时不拖 CUDA 进来」⇒ ⇒ 默认档不带 GPU 的纪律不受影响）。
  // ⚠ **判据源是 Cargo.toml 的文本**，不是 `cargo metadata` —— 后者读的是
  //   **真实仓库**，退化副本改不动它 ⇒ ⇒ ⇒ 那条退化路径就证明不了这盏灯
  //   会红 ⇒ ⇒ ⇒ 「接线」这一格必须能从**文件**读出来。
  const manifestPath = join(neuronRoot, 'Cargo.toml');
  if (!existsSync(manifestPath)) {
    return { ok: false, cannot: true, detail: '判不了：读不到 neuron 的 Cargo.toml' };
  }
  const manifest = readFileSync(manifestPath, 'utf8');
  const cudaLine = manifest
    .split('\n')
    .map((l) => l.trim())
    .find((l) => /^cuda\s*=\s*\[/.test(l));
  const wiresCuda = !!cudaLine && /llama-cpp-2\?\/cuda/.test(cudaLine);
  //
  // ⚠ **双源判据** —— ① 文本（可被退化副本改动 ⇒ ⇒ 自检能退化它）；
  //   ② **cargo 自己解析的 feature 表**（`views.neuron.features.cuda`，实测含
  //   `llama-cpp-2?/cuda`）⇒ ⇒ ⇒ **cargo 亲自认了这条转发** ⇒ ⇒ ⇒
  //   ⇒ ⇒ ⇒ 只靠文本匹配是不够的（写法一变就骗过去了）⇒ ⇒ ⇒ 两个源都要成立。
  const cudaFeatFromCargo = feat(v, 'cuda') || [];
  const wiresCudaByCargo = cudaFeatFromCargo.some((f) => /llama-cpp-2\?\/cuda/.test(f));
  const bad = [];
  if (!wiresCuda) {
    bad.push(
      'neuron 的 cuda 档没有把 cuda 转给 llama.cpp（缺 `llama-cpp-2?/cuda`）' +
        ' ⇒ ⇒ llama.cpp 那条腿**没有加速设备后端** ⇒ ⇒ 第三档的「其余在显存」那一半无处安放'
    );
  }
  if (!wiresCudaByCargo) {
    bad.push(
      'cargo 自己解析的 feature 表里，neuron 的 cuda 档**没有** `llama-cpp-2?/cuda`' +
        ' ⇒ ⇒ 即使文本看着对，cargo 也不认这条转发 ⇒ ⇒ ⇒ 这一格不许当绿'
    );
  }

  // ---- 判据源 ②：源码（策略层前提 ＋ 执行者读回） ----
  const accelPath = join(neuronRoot, 'src', 'accel.rs');
  const legPath = join(neuronRoot, 'src', 'llm', 'llamacpp_runtime.rs');
  if (!existsSync(accelPath) || !existsSync(legPath)) {
    return {
      ok: false,
      cannot: true,
      detail: '判不了：读不到 neuron 的 accel.rs / llamacpp_runtime.rs',
    };
  }
  const accel = readFileSync(accelPath, 'utf8');
  const leg = readFileSync(legPath, 'utf8');
  // ② 前提判据：策略层必须**收下**执行者报的能力（形参 ＋ 用它分档）。
  const need = [
    ['accel.rs：第三档判据收下「执行者有没有加速设备后端」这个事实', accel, /executor_has_gpu: bool/],
    ['accel.rs：没有加速设备后端 ⇒ ⇒ 不许说「其余在显存」（退 Host）', accel, /if !executor_has_gpu \{\s*return ExpertPlacement::Host;/],
    ['llamacpp 腿：读回执行者的能力（supports_gpu_offload）', leg, /supports_gpu_offload\(\)/],
    ['llamacpp 腿：把读回的能力传进策略层', leg, /resolve_expert_placement\(caps, is_moe, weight_bytes, executor_has_gpu\)/],
  ];
  const missing = need.filter(([, text, re]) => !re.test(text)).map(([label]) => label);
  if (missing.length) {
    bad.push('缺：' + missing.join('；') + ' ⇒ ⇒ 第三档会说出「其余在显存」而执行者没有那一侧');
  }

  // ---- 判据源 ③：CI（编 llamacpp ＋ CUDA 档的 job 必须接上 CUDA 工具链） ----
  let scanned = 0;
  for (const file of ciWorkflowFiles(neuronRoot)) {
    const text = readFileSync(file, 'utf8');
    for (const job of yamlJobBlocks(text)) {
      const body = job.lines.join('\n');
      const compiles =
        /--all-features/.test(body) || /--features[^\n]*\bllamacpp\b/.test(body);
      if (!compiles) continue;
      // 只判**同时**编 GPU 档的那些（`--all-features` 必然带 cuda）。
      const alsoGpu = /--all-features/.test(body) || /--features[^\n]*\bcuda\b/.test(body);
      if (!alsoGpu) continue;
      scanned++;
      const connects = /nvcc/.test(body) && /(apt-get|apt |cuda)/.test(body);
      const asserts = /command -v nvcc|nvcc --version/.test(body);
      const name = file.slice(file.lastIndexOf('\\') + 1) + ' / ' + job.id;
      if (!connects || !asserts) {
        bad.push(
          name + ' job 编 llamacpp ＋ GPU 档却没有' +
          (connects ? '断言 nvcc' : '接上 CUDA 工具链／断言 nvcc')
        );
      }
      // ⚠⚠️ **刀 17：架构必须钉版**（刀 17 撞出来的）—— llama.cpp 的 CUDA
      //   **默认架构表是十个**（`50-virtual…121a-real`）⇒ ⇒ 在 CI 上是**小时级**
      //   ⇒ ⇒ ⇒ **会超时** ⇒ ⇒ ⇒ 而 CI runner 上**没有 GPU** ⇒ ⇒ ⇒ 编十个架构
      //   ⇒ ⇒ ⇒ **纯属浪费**（产物不会在 runner 上跑）⇒ ⇒ ⇒ 必须钉一个。
      //
      // ⚠ **判据源是 workflow 的 env 段，不是某个 job 的正文** —— 因为
      //   `--all-features` 那两条 job 也编 llama.cpp 的 CUDA ⇒ ⇒ 只在一条 job
      //   里钉 ⇒ ⇒ 那两条仍是十个架构 ⇒ ⇒ ⇒ 所以钉版必须**在 workflow 级**。
      if (!/CMAKE_CUDA_ARCHITECTURES\s*[:=]/.test(text)) {
        bad.push(
          name + ' job 编 llamacpp ＋ GPU 档但 workflow 没有钉 CMAKE_CUDA_ARCHITECTURES' +
            ' ⇒ ⇒ llama.cpp 的 CUDA 会按默认的**十个**架构编 ⇒ ⇒ 小时级 ⇒ ⇒ 会超时'
        );
      }
      // ⚠⚠️ **刀 17：candle-kernels 的 CUDA 13 绕法**（刀 17 撞出来的）——
      //   candle-kernels@66a8cf1（neuron 钉的那个 rev）的 build.rs **少了 CUDA 13
      //   需要的 `/Zc:preprocessor`** ⇒ ⇒ nvcc 在 MSVC 传统预处理器下 `#error C1189`
      //   **硬报错** ⇒ ⇒ ⇒ 而**报错是空的** ⇒ ⇒ ⇒ 仓里早有绕法（`scripts/cuda-build.bat`）
      //   ⇒ ⇒ ⇒ 但 **CI 里没有** ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ 所以编 cuda 档的 CI job 缺它就**必红**
      //   ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ （红在**别人的欠账**上 ⇒ ⇒ ⇒ 而那一格是**编译级**判据）。
      if (!/NVCC_PREPEND_FLAGS\s*[:=]/.test(text)) {
        bad.push(
          name + ' job 编 llamacpp ＋ GPU 档但 workflow 没有 NVCC_PREPEND_FLAGS' +
            ' ⇒ ⇒ candle-kernels 的 CUDA 内核会在 build.rs 阶段死（CUDA 13 的 /Zc:preprocessor 缺口）' +
            ' ⇒ ⇒ ⇒ 红在别人的欠账上 ⇒ ⇒ 而这一格是编译级判据'
        );
      }
    }
  }
  if (scanned === 0) {
    return {
      ok: false,
      cannot: true,
      detail: '一个编 llamacpp ＋ GPU 档的 CI job 都没扫到 ⇒ ⇒ 这一格判不了（不许当绿）',
    };
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : {
        ok: true,
        detail:
          'cuda 档已把 cuda 转给 llama.cpp（`llama-cpp-2?/cuda`）；第三档先问执行者' +
          '（supports_gpu_offload）再分档；' +
          scanned + ' 个编 llamacpp ＋ GPU 档的 CI job 都接上了 CUDA 工具链并断言了 nvcc' +
          '；workflow 级已钉 CUDA 架构与 NVCC 绕法',
      };
}

check(
  'G27',
  'llama.cpp 那条腿必须**接上加速设备后端**（cuda 档转发 llama-cpp-2?/cuda）＋ 第三档必须先问执行者有没有那个后端（不许拿机器的显存替执行者说话）＋ CI 接上 CUDA 工具链并断言 nvcc ＋ **钉住 CUDA 架构**（否则 llama.cpp 按默认的十个架构编 ⇒ ⇒ 小时级 ⇒ ⇒ 超时）＋ **带 candle-kernels 的 CUDA 13 绕法**（NVCC_PREPEND_FLAGS）',
  () => g27LlamaCppGpuBackendCheck(repoRoot('neuron')),
);
// ---- 自检：退化副本必须让 G27 变红（否则这盏灯证明不了自己会红）----
function runG27SelfTest() {
  const realRoot = repoRoot('neuron');
  if (!realRoot) {
    console.error('g27 self-test: 找不到 neuron 仓 ⇒ 判不了');
    return 2;
  }
  const real = g27LlamaCppGpuBackendCheck(realRoot);
  const tmp = mkdtempSync(join(tmpdir(), 'accel-chain-g27-'));
  try {
    mkdirSync(join(tmp, '.github', 'workflows'), { recursive: true });
    mkdirSync(join(tmp, 'src', 'llm'), { recursive: true });
    const accelSrc = readFileSync(join(realRoot, 'src', 'accel.rs'), 'utf8');
    const legSrc = readFileSync(join(realRoot, 'src', 'llm', 'llamacpp_runtime.rs'), 'utf8');
    const wfSrc = readFileSync(join(realRoot, '.github', 'workflows', 'rust.yml'), 'utf8');
    const cargoSrc = readFileSync(join(realRoot, 'Cargo.toml'), 'utf8');
    // ⚠ **退化要彻底** —— 「拆一半」会造出假的绿灯（刀 13 的教训）。
    // ⚠ 标记里**不带引号**（奇数引号规则）⇒ ⇒ 不会被判据自己匹配上。
    const mutants = [
      [
        '拆掉 CUDA 接线（cuda 档不再转给 llama.cpp）',
        {
          accel: accelSrc,
          leg: legSrc,
          wf: wfSrc,
          cargo: cargoSrc.replaceAll('llama-cpp-2?/cuda', '<<G27-MUT-WIRE>>'),
        },
      ],
      [
        '拆掉前提判据（策略层不再问执行者有没有后端）',
        {
          accel: accelSrc.replaceAll('executor_has_gpu: bool', '<<G27-MUT-PARAM>>'),
          leg: legSrc,
          wf: wfSrc,
          cargo: null,
        },
      ],
      [
        '拆掉执行者读回（supports_gpu_offload 不再被问）',
        {
          accel: accelSrc,
          leg: legSrc.replaceAll('supports_gpu_offload()', '<<G27-MUT-READBACK>>'),
          wf: wfSrc,
          cargo: null,
        },
      ],
      [
        '拆掉 CI 的 nvcc 断言',
        {
          accel: accelSrc,
          leg: legSrc,
          wf: wfSrc
            .replaceAll('command -v nvcc', '<<G27-MUT-ASSERT>>')
            .replaceAll('nvcc --version', '<<G27-MUT-VERSION>>'),
          cargo: null,
        },
      ],
      [
        '拆掉 CUDA 架构钉版（回到默认的十个架构）',
        {
          accel: accelSrc,
          leg: legSrc,
          wf: wfSrc.replaceAll('CMAKE_CUDA_ARCHITECTURES', '<<G27-MUT-ARCH>>'),
          cargo: null,
        },
      ],
      [
        '拆掉 NVCC 绕法（candle-kernels 的 CUDA 13 缺口会必红）',
        {
          accel: accelSrc,
          leg: legSrc,
          wf: wfSrc.replaceAll('NVCC_PREPEND_FLAGS', '<<G27-MUT-NVCC>>'),
          cargo: null,
        },
      ],
    ];
    let passed = 0;
    for (const [label, m] of mutants) {
      writeFileSync(join(tmp, 'src', 'accel.rs'), m.accel, 'utf8');
      writeFileSync(join(tmp, 'src', 'llm', 'llamacpp_runtime.rs'), m.leg, 'utf8');
      writeFileSync(join(tmp, '.github', 'workflows', 'rust.yml'), m.wf, 'utf8');
      if (m.cargo !== null) writeFileSync(join(tmp, 'Cargo.toml'), m.cargo, 'utf8');
      const r = g27LlamaCppGpuBackendCheck(tmp);
      if (r.ok) {
        console.error('g27 self-test: 退化副本「' + label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      } else {
        passed++;
      }
    }
    if (!real.ok) {
      console.error('g27 self-test: 基线就不绿（' + real.detail + '）⇒ ⇒ 判据有问题');
      return 1;
    }
    console.log(
      'g27 self-test: 基线 ' + (real.ok ? '绿' : '红') +
        ' ／ 退化副本 ' + passed + '/' + mutants.length + ' 变红',
    );
    return passed === mutants.length ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- G28：neuron 的 `tokenizers` 依赖**不许带默认 features**（刀 18 的真因）----
//
// ⚠⚠️ **真因（2026-11-26，链接级实测）**：Windows 上
//   `cargo test --features llamacpp --lib` **死在链接层**
//   （`LNK2038`／`LNK1319`：RuntimeLibrary 的 MT_StaticRelease 与
//   MD_DynamicRelease 不匹配）⇒ ⇒ 而 Rust 侧零 error ⇒ ⇒ ⇒ **失败长得像
//   「代码写错了」，实际是两个 native 依赖的 CRT 不一致**：
//   ① `esaxx-rs` 的 build.rs 用 `cc::Build::….static_crt(true)` 编 C++
//      ⇒ ⇒ 那些 .obj 是 **/MT**；
//   ② `llama-cpp-sys-2` 的 CMake 默认 **/MD**。
//
// ⇒ ⇒ **谁把 esaxx 的 C++ 编进来的？** —— `tokenizers` 的 `esaxx_fast` feature
//   （＝ `esaxx-rs/cpp`）⇒ ⇒ 而 `tokenizers` 的**默认 features 里就有它**
//   ⇒ ⇒ ⇒ ⇒ neuron's `tokenizers = { version = "0.22", optional = true }`
//   ⇒ ⇒ ⇒ ⇒ 带默认 features ⇒ ⇒ ⇒ ⇒ ⇒ ⇒ **全图唯一**开着它的地方。
// ⇒ ⇒ ⚠ **上游 candle 是干净的**：它的工作区声明
//   `tokenizers = { version = "0.23.1", default-features = false }`
//   ⇒ ⇒ 那条腿**不开** `esaxx_fast` ⇒ ⇒ ⇒ ⇒ ⇒ 所以本仓改一行就够。
// ⇒ ⇒ ⚠ **代价要说清**：`esaxx_fast` 只是 tokenizers 里 BPE 预分词的**快路径**
//   ⇒ ⇒ ⇒ ⇒ 纯 Rust 的兜底路径一直都在 ⇒ ⇒ ⇒ ⇒ **功能不变**，只是慢一点。
//
// ⇒ ⇒ 本闸钉两件事（**双源**，与 G27 同纪律）：
//   ① **文本**：neuron Cargo.toml 里 `tokenizers` 那一行必须
//      `default-features = false` **且** 不得出现 `esaxx_fast`；
//   ② **cargo 自己解析的依赖表**：neuron → tokenizers 的
//      `uses_default_features` 必须是 false ⇒ ⇒ ⇒ cargo 亲自认了这件事。
function g28CrtDisciplineCheck(neuronRoot) {
  if (!neuronRoot) {
    return { ok: false, cannot: true, detail: '判不了：找不到 neuron 仓' };
  }
  const v = views.neuron;
  if (!v) {
    return { ok: false, cannot: true, detail: '判不了：读不到 neuron 的 manifest' };
  }
  const manifestPath = join(neuronRoot, 'Cargo.toml');
  if (!existsSync(manifestPath)) {
    return { ok: false, cannot: true, detail: '判不了：读不到 neuron 的 Cargo.toml' };
  }
  const manifest = readFileSync(manifestPath, 'utf8');
  const tokLine = manifest
    .split('\n')
    .map((l) => l.trim())
    .find((l) => /^tokenizers\s*=/.test(l));
  const bad = [];
  if (!tokLine) {
    bad.push('neuron 的 Cargo.toml 里没有 tokenizers 这一行 ⇒ ⇒ 这一格判不了');
  } else {
    if (!/default-features\s*=\s*false/.test(tokLine)) {
      bad.push(
        'neuron 的 tokenizers 依赖**带着默认 features** ⇒ ⇒ 默认 features 里有 `esaxx_fast`' +
          ' ⇒ ⇒ esaxx-rs 的 /MT C++ 被编出来 ⇒ ⇒ 与 llama.cpp 的 /MD 撞 ⇒ ⇒' +
          ' ⇒ ⇒ Windows 上 LNK2038/LNK1319 ⇒ ⇒ llamacpp 档的判据级**死在链接层**'
      );
    }
    if (/esaxx_fast/.test(tokLine)) {
      bad.push(
        'neuron 的 tokenizers 依赖**显式开了 `esaxx_fast`** ⇒ ⇒ 同样把 esaxx-rs 的 /MT C++' +
          ' 编进来 ⇒ ⇒ 同样的链接层冲突'
      );
    }
  }
  // ---- 判据源 ②：cargo 自己解析的依赖表（`uses_default_features`）----
  const tokDep = (v.deps || []).find((d) => d.name === 'tokenizers');
  if (!tokDep) {
    bad.push('cargo 自己解析的依赖表里找不到 neuron → tokenizers ⇒ ⇒ 这一格不许当绿');
  } else {
    if (tokDep.uses_default_features !== false) {
      bad.push(
        'cargo 自己解析的依赖表里，neuron → tokenizers 的 `uses_default_features` 不是 false' +
          ' ⇒ ⇒ cargo 亲自认了「默认 features 开着」⇒ ⇒ 这一格不许当绿'
      );
    }
    if ((tokDep.features || []).some((f) => String(f).includes('esaxx_fast'))) {
      bad.push(
        'cargo 自己解析的依赖表里，neuron → tokenizers 显式要了 `esaxx_fast`' +
          ' ⇒ ⇒ 同一格不许当绿'
      );
    }
  }
  // ---- 判据源 ③：CI 那条 job 必须**编这个探针**（否则它会悄悄烂掉）----
  //
  // ⚠⚠️ **刀 18 补记：形状也要钉** —— 探针那一格是**在 Windows 上真跑**的 ⇒ ⇒
  //    ⇒ 所以它**必须**走 `llamacpp,llamacpp-cuda`（candle 的 CUDA 不开 ⇒ ⇒
  //    ⇒ candle-kernels 压根不在依赖图里 ⇒ ⇒ 那个 /MT 的 `libmoe.a` 不存在）⇒ ⇒
  //    ⇒ ⇒ 而 `llamacpp,cuda` 那一档在 Windows 上**链不过**（/MT 撞 /MD）⇒ ⇒ ⇒
  //    ⇒ ⇒ 钉死这一格 ⇒ ⇒ 免得 CI 的绿灯（ubuntu 上没有 CRT 这一层）掩盖它。
  const wfPath = join(neuronRoot, '.github', 'workflows', 'rust.yml');
  if (!existsSync(wfPath)) {
    bad.push('判不了：读不到 neuron 的 workflow ⇒ ⇒ 这一格不许当绿');
  } else {
    const wf = readFileSync(wfPath, 'utf8');
    if (!/--example\s+moe_cpu_moe_probe/.test(wf)) {
      bad.push(
        'CI 里没有编 `moe_cpu_moe_probe` 这个探针 ⇒ ⇒ 它会悄悄烂掉' +
          ' ⇒ ⇒ 「neuron 进程级」那一格在 CI 上永远没有读数'
      );
    }
    if (!/--features\s+llamacpp,llamacpp-cuda\s+--example\s+moe_cpu_moe_probe/.test(wf)) {
      bad.push(
        'CI 里编探针那一步**不是** `--features llamacpp,llamacpp-cuda --example moe_cpu_moe_probe`' +
          ' ⇒ ⇒ 那一档把 candle 的 CUDA 也开着 ⇒ ⇒ candle-kernels 的 libmoe.a（/MT）' +
          ' ⇒ ⇒ 与 llama.cpp（/MD）撞 ⇒ ⇒ **Windows 上链不过**（LNK2038）⇒ ⇒ ⇒' +
          ' ⇒ ⇒ ⇒ 而 CI 跑在 ubuntu ⇒ ⇒ ⇒ ⇒ 那里的绿灯**掩盖**了它 ⇒ ⇒ ⇒ ⇒' +
          ' ⇒ ⇒ ⇒ ⇒ 「neuron 进程级」那一格在 Windows 上永远没有读数'
      );
    }
  }
  // ---- 判据源 ④：`llamacpp-cuda` 这一档必须**声明出来**（Windows 上可链的那一档）----
  //
  // ⚠ **为什么这一格承重** —— `llamacpp-cuda = ["llama-cpp-2?/cuda"]` 是「只要
  //    llama.cpp 的 GPU 后端、不要 candle 的」那条路的**唯一入口** ⇒ ⇒ 少了它 ⇒ ⇒
  //    ⇒ Windows 上就只剩「candle CUDA ＋ llama CUDA」那一条 ⇒ ⇒ ⇒ 那一档**链不过**
  //    ⇒ ⇒ ⇒ ⇒ 探针（以及任何要 llama.cpp GPU 的 Windows 产物）永远编不出来。
  if (!/^llamacpp-cuda\s*=\s*\[[^\]]*llama-cpp-2\?\/cuda/m.test(manifest)) {
    bad.push(
      'neuron 的 Cargo.toml 里没有 `llamacpp-cuda = ["llama-cpp-2?/cuda"]` 这一档' +
        ' ⇒ ⇒ 「只要 llama.cpp 的 CUDA、不要 candle 的 CUDA」那条路**不存在**' +
        ' ⇒ ⇒ 在 Windows 上就只剩「candle CUDA ＋ llama CUDA」⇒ ⇒ 那个 /MT 的' +
        ' ⇒ ⇒ libmoe.a 与 llama.cpp 的 /MD 撞 ⇒ ⇒ LNK2038 ⇒ ⇒ 探针永远编不出来'
    );
  }
  return bad.length
    ? { ok: false, detail: bad.join('；') }
    : {
        ok: true,
        detail:
          'neuron 的 tokenizers 依赖已关掉默认 features 且未开 `esaxx_fast`' +
          '（文本 ＋ cargo 依赖表双源成立）⇒ ⇒ esaxx-rs 的 /MT C++ 不会被编出来' +
          ' ⇒ ⇒ 与 llama.cpp 的 /MD 不再撞 ⇒ ⇒ llamacpp 档的判据级能链接了',
      };
}

check(
  'G28',
  'neuron 的 `tokenizers` 依赖**不许带默认 features**（默认 features 里的 `esaxx_fast` ⇒ ⇒ esaxx-rs 的 /MT C++ ⇒ ⇒ 与 llama.cpp 的 /MD 撞 ⇒ ⇒ Windows 上 LNK2038/LNK1319 ⇒ ⇒ llamacpp 档的判据级死在链接层）＋ 也不许显式开 `esaxx_fast` ＋ **必须声明 `llamacpp-cuda` 那一档**（只给 llama.cpp 开 CUDA ⇒ ⇒ candle-kernels 那个 /MT 的 libmoe.a 压根不在依赖图里 ⇒ ⇒ Windows 上才链得过）＋ CI 那条 job 必须**用那一档编这个探针**（否则它会悄悄烂掉 ⇒ ⇒ 「neuron 进程级」那一格永远没有读数）',
  () => g28CrtDisciplineCheck(repoRoot('neuron')),
);
// ---- 自检：退化副本必须让 G28 变红（否则这盏灯证明不了自己会红）----
function runG28SelfTest() {
  const realRoot = repoRoot('neuron');
  if (!realRoot) {
    console.error('g28 self-test: 找不到 neuron 仓 ⇒ 判不了');
    return 2;
  }
  const real = g28CrtDisciplineCheck(realRoot);
  const tmp = mkdtempSync(join(tmpdir(), 'accel-chain-g28-'));
  try {
    const cargoSrc = readFileSync(join(realRoot, 'Cargo.toml'), 'utf8');
    const tokLine = cargoSrc
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^tokenizers\s*=/.test(l));
    if (!tokLine) {
      console.error('g28 self-test: 基线里找不到 tokenizers 依赖行 ⇒ ⇒ 判据有问题');
      return 1;
    }
    // ⚠ 退化要**彻底**（刀 13 的教训）——「拆一半」会造出假的绿灯。
    // ⚠ 标记里**不带引号**（奇数引号规则）⇒ ⇒ 不会被判据自己匹配上。
    const wfSrc = readFileSync(join(realRoot, '.github', 'workflows', 'rust.yml'), 'utf8');
    mkdirSync(join(tmp, '.github', 'workflows'), { recursive: true });
    const mutants = [
      {
        label: '把 tokenizers 改回带默认 features（esaxx_fast 又回来了）',
        cargo: cargoSrc.replace(tokLine, 'tokenizers = { version = "0.22", optional = true }'),
        wf: wfSrc,
      },
      {
        label: '显式把 esaxx_fast 加回 features（哪怕 default-features = false）',
        cargo: cargoSrc.replace(
          tokLine,
          tokLine.replace('"onig", "progressbar"', '"onig", "progressbar", "esaxx_fast"'),
        ),
        wf: wfSrc,
      },
      {
        label: 'CI 里不再编这个探针（它会悄悄烂掉）',
        cargo: cargoSrc,
        wf: wfSrc.replaceAll('--example moe_cpu_moe_probe', '--example <<G28-MUT-PROBE>>'),
      },
      {
        label: 'CI 里编探针的那一步改回 `llamacpp,cuda`（Windows 上链不过 ⇒ ⇒ 绿灯会掩盖它）',
        cargo: cargoSrc,
        wf: wfSrc.replaceAll(
          '--features llamacpp,llamacpp-cuda --example moe_cpu_moe_probe',
          '--features llamacpp,cuda --example moe_cpu_moe_probe',
        ),
      },
      {
        label: '把 `llamacpp-cuda` 这一档整个删掉（Windows 上可链的那条路就没了）',
        cargo: cargoSrc.replace(/^llamacpp-cuda\s*=.*$/m, '<<G28-MUT-FEATURE>>'),
        wf: wfSrc,
      },
    ];
    let passed = 0;
    for (const m of mutants) {
      writeFileSync(join(tmp, 'Cargo.toml'), m.cargo, 'utf8');
      writeFileSync(join(tmp, '.github', 'workflows', 'rust.yml'), m.wf, 'utf8');
      const r = g28CrtDisciplineCheck(tmp);
      if (r.ok) {
        console.error('g28 self-test: 退化副本「' + m.label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      } else {
        passed++;
      }
    }
    if (!real.ok) {
      console.error('g28 self-test: 基线就不绿（' + real.detail + '）⇒ ⇒ 判据有问题');
      return 1;
    }
    console.log(
      'g28 self-test: 基线 ' + (real.ok ? '绿' : '红') +
        ' ／ 退化副本 ' + passed + '/' + mutants.length + ' 变红',
    );
    return passed === mutants.length ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- G29 自检：退化副本必须让 G29 变红（否则这盏灯证明不了自己会红）----
//
// ⚠ **退化的是「输入」而不是「文件」**：G29 判的是「经 manifest 的 feature
//    图解析」⇒ ⇒ 那张图是 cargo 给的 ⇒ ⇒ 退化它最直接（把 profile 蕴含里
//    那一档摘掉）⇒ ⇒ **真文件那一次**（改 encephalon 的 manifest ⇒ ⇒ 看闸
//    红 ⇒ ⇒ 再逐字节复原）由收口时单独做一遍。
function runG29SelfTest() {
  if (!channelTable || !Array.isArray(channelTable.channels)) {
    console.error('g29 self-test: 读不到渠道表 ⇒ ⇒ 判不了');
    return 2;
  }
  const tables = {};
  for (const key of ['desktop', 'encephalon']) {
    if (!views[key]) {
      console.error('g29 self-test: 读不到 ' + key + ' 的 manifest ⇒ ⇒ 判不了');
      return 2;
    }
    tables[key] = views[key].features;
  }
  const readSource = g29ReadSource;
  const base = g29Run(channelTable.channels, tables, readSource);
  if (base.bad.length) {
    console.error('g29 self-test: 基线就不绿（' + base.bad.join('；') + '）⇒ ⇒ 判据有问题');
    return 1;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const cases = [
    {
      label: '宿主 profile 里去掉声纹那一档（真事故：表说带、profile 不带）',
      expect: '没有启用',
      apply: (chans, tbls) => {
        const mb = tbls.encephalon['mobile-base'];
        tbls.encephalon['mobile-base'] = mb.filter((x) => x !== 'speaker-embedding');
      },
    },
    {
      label: '构建脚本里没有那个 profile（表里的档位名是虚构的）',
      expect: '里**没有**',
      apply: (chans, tbls, srcs) => {
        for (const k of Object.keys(srcs)) {
          srcs[k] = srcs[k].replaceAll('mobile-memory', '<<G29-MUT-PROFILE>>');
        }
      },
    },
    {
      label: '渠道表把 profile 指向宿主根本没有的档',
      expect: '没有启用',
      apply: (chans) => {
        for (const ch of chans) {
          if (ch.id === 'mobile-android' && ch.release) ch.release.profile = 'mobile-ghost';
        }
      },
    },
  ];
  let passed = 0;
  for (const c of cases) {
    const chans = clone(channelTable.channels);
    const tbls = clone(tables);
    const srcs = {};
    for (const ch of chans) {
      for (const s of (ch.release && ch.release.features_source) || []) srcs[s] = readSource(s);
    }
    c.apply(chans, tbls, srcs);
    const r = g29Run(chans, tbls, (s) => (s in srcs ? srcs[s] : readSource(s)));
    if (!r.bad.length) {
      console.error('g29 self-test: 退化副本「' + c.label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      continue;
    }
    if (!r.bad.join('；').includes(c.expect)) {
      console.error(
        'g29 self-test: 退化副本「' + c.label + '」红了，但红的**原因不对**（要「' +
          c.expect + '」，实得「' + r.bad.join('；') + '」）⇒ ⇒ 那是假红',
      );
      continue;
    }
    passed++;
  }
  console.log('g29 self-test: 基线 绿 ／ 退化副本 ' + passed + '/' + cases.length + ' 变红');
  return passed === cases.length ? 0 : 1;
}
// ---- G30 自检：退化副本必须让 G30 变红（否则这盏灯证明不了自己会红）----
//
// ⚠ **退化的是「打包脚本的正文」**（不是改 manifest）⇒ ⇒ 因为 G30 判的
//   就是那份正文里有没有那一步 ⇒ ⇒ 退化它最直接 ⇒ ⇒ **真源文件一个字节
//   都不动**（共享工作树铁律）。
function runG30SelfTest() {
  if (!channelTable || !Array.isArray(channelTable.channels)) {
    console.error('g30 self-test: 读不到渠道表 ⇒ ⇒ 判不了');
    return 2;
  }
  const scripts = ['scripts/build-android-ci.sh', 'encephalon:scripts/build-android.ps1'];
  const base = {};
  for (const s of scripts) base[s] = g29ReadSource(s);
  const cases = [
    {
      label: 'CI 打包脚本不拷 sherpa 的 C API 库（真事故：APK 缺那一件 ⇒ ⇒ dlopen 端脑失败）',
      expect: 'libsherpa-onnx-c-api.so',
      mutate: (srcs) => {
        srcs['scripts/build-android-ci.sh'] = srcs['scripts/build-android-ci.sh'].replaceAll(
          'libsherpa-onnx-c-api.so',
          '<<G30-MUT-API>>',
        );
      },
    },
    {
      label: '本地打包脚本不拷 onnxruntime（c-api 自己也 NEEDED 它 ⇒ ⇒ 缺一件就失败）',
      expect: 'libonnxruntime.so',
      mutate: (srcs) => {
        srcs['encephalon:scripts/build-android.ps1'] = srcs['encephalon:scripts/build-android.ps1'].replaceAll(
          'libonnxruntime.so',
          '<<G30-MUT-ORT>>',
        );
      },
    },
  ];
  let passed = 0;
  for (const c of cases) {
    const srcs = { ...base };
    c.mutate(srcs);
    const chans = channelTable.channels;
    const bad = [];
    for (const ch of chans) {
      if (!(ch.neuron_features || []).includes('sherpa')) continue;
      if (!(ch.platforms || []).includes('android')) continue;
      for (const src of scripts) {
        const text = srcs[src];
        if (text == null) { bad.push(ch.id + '：读不到 ' + src); continue; }
        for (const needle of ['libsherpa-onnx-c-api.so', 'libonnxruntime.so']) {
          if (!text.includes(needle)) {
            bad.push(ch.id + '：' + src + ' 里没有「' + needle + '」');
          }
        }
      }
    }
    if (!bad.length) {
      console.error('g30 self-test: 退化副本「' + c.label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      continue;
    }
    if (!bad.join('；').includes(c.expect)) {
      console.error(
        'g30 self-test: 退化副本「' + c.label + '」红了，但红的**原因不对**（要「' +
          c.expect + '」，实得「' + bad.join('；') + '」）⇒ ⇒ 那是假红',
      );
      continue;
    }
    passed++;
  }
  console.log('g30 self-test: 退化副本 ' + passed + '/' + cases.length + ' 变红');
  return passed === cases.length ? 0 : 1;
}
// ---- G31：KWS 内置链（渠道声明 ⇒ 清单 ⇒ assets 位 ⇒ 安装面 ⇒ 发行链 ⇒ 唤醒词表入库） ----
//
// ⚠️ **为什么单独一条** —— G17 判「清单 ↔ 渠道表 ↔ Tauri resources」三处对账
//    ⇒ ⇒ 但**移动端**那一格是「APK 的 assets ＋ Kotlin 的拷贝 ＋ 发行链的拉取」
//    ⇒ ⇒ 那一族此前**零规则** ⇒ ⇒ 「没接」**不会红** ⇒ ⇒ 正是那族
//    「看不见的缺口」（与 G26 那条同形：声纹那一格当初也是这样）。
//
// ⚠️ **判的是行为，不是文件在不在**：
//   · 「清单里有」≠「这个渠道会带它」；
//   · 「渠道声明了」≠「发行链会把它拉进 assets」；
//   · 「assets 里那份」≠「App 起来时 neuron 找得到」（引擎要**同目录**）；
//   · 「三件图都在」≠「引擎建得起来」（**唤醒词表**缺了 ⇒ ⇒ 回空指针 ⇒ ⇒
//     「没配关键词」与「没人喊」长得一模一样）。
const MOBILE_ASSETS = 'shadow-mobile/android/app/src/main/assets';

/** git 索引里**已跟踪**的文件（相对仓根）—— 「入库」这一格的事实源。 */
function gitTrackedPaths(relDir) {
  const res = spawnSync('git', ['ls-files', '--', relDir], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 60000,
  });
  // ⚠️⚠️ **空输出是合法答案** —— 「那个目录下**没有**已入库的文件」
  //    ⇒ ⇒ 那是一句**事实**（⇒ ⇒ 正是「没入库」那一格要读的东西）
  //    ⇒ ⇒ 把它当「读不到」⇒ ⇒ **判不了** ⇒ ⇒ 红的原因**不对**
  //    ⇒ ⇒ （真机实测踩到：兄弟一次 reset 把索引清空 ⇒ ⇒ 这一格从红
  //    ⇒ ⇒ 变成「判不了」⇒ ⇒ 红的**原因**被换掉了 ⇒ ⇒ 假「判不了」）
  if (res.status !== 0 || res.stdout === null || res.stdout === undefined) return null;
  return res.stdout
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function g31Run({ channelTable: chans, bundledManifest: man, releaseText, ktText, trackedPaths }) {
  const bad = [];
  if (!chans || !Array.isArray(chans.channels)) return { bad: ['读不到渠道表 ⇒ ⇒ 判不了'] };
  if (!man || !Array.isArray(man.models)) return { bad: ['读不到内置权重清单 ⇒ ⇒ 判不了'] };
  const kwsModels = man.models.filter((m) => m.feature === 'kws');
  if (!kwsModels.length) {
    bad.push('清单里**没有** feature=kws 的权重 ⇒ ⇒ 渠道声明了也没东西可带');
    return { bad };
  }
  const mobile = chans.channels.find((ch) => ch.id === 'mobile-android');
  if (!mobile) {
    bad.push('渠道表里没有 mobile-android ⇒ ⇒ 判不了');
    return { bad };
  }
  // (a) 渠道声明 ⇒ 「零配置」＝权重真在包里
  const have = mobile.bundled_models || [];
  for (const m of kwsModels) {
    if (!have.includes(m.id)) {
      bad.push('mobile-android：没声明 KWS 权重 ' + m.id + ' ⇒ ⇒ 「零配置」不成立');
    }
  }
  // (a2) **语言这一维** —— 一个族＝一种语言 ＋ 每种语言一张产品词表
  //
  // ⚠️ **为什么这一维要钉** —— 这一族的 tokens.txt 里是**声母＋韵母**（拼音）
  // ⇒ ⇒ **一张产品词表不能混两种语言**（一张表共用一份 tokens.txt）⇒ ⇒
  // 加一族英文权重 ⇒ ⇒ **必须**另配一张英文词表 ⇒ ⇒ 否则那张表的 token
  // 编不出来 ⇒ ⇒ 引擎建不起来 ⇒ ⇒ ⇒ 「加一族」这件事**不许悄悄少一半**。
  const byFamily = new Map();
  for (const m of kwsModels) {
    const fd = m.family_dir || m.id;
    if (!byFamily.has(fd)) byFamily.set(fd, []);
    byFamily.get(fd).push(m);
  }
  const langs = new Map();
  for (const [fd, entries] of byFamily) {
    const name = entries[0].family || fd;
    const famLangs = new Set(entries.map((m) => m.lang || ''));
    if (famLangs.has('')) {
      for (const m of entries) {
        if (!m.lang) {
          bad.push(m.id + '：没写 lang ⇒ ⇒ 「这一族是哪种语言」在清单里看不见 ⇒ ⇒ 闸判不了');
        }
      }
    } else if (famLangs.size > 1) {
      bad.push(
        '这一族（' + name + '）写了两种 lang（' + [...famLangs].join(' ＋ ') +
          '）⇒ ⇒ 一族一种语言 ⇒ ⇒ 说清是哪一种',
      );
    }
    const lang = entries[0].lang;
    if (lang) {
      if (!langs.has(lang)) langs.set(lang, { families: new Set(), tables: 0 });
      const slot = langs.get(lang);
      slot.families.add(name);
      slot.tables += entries.filter((m) => /(^|\/)keywords\.txt$/.test(m.file)).length;
    }
    // ⚠️ **每一族都必须带 tokens.txt** —— 它就是那一族的「**语言字典**」
    // ⇒ ⇒ 没有它 ⇒ ⇒ 「这张词表配的是不是这一族的语言」**判不了**。
    if (!entries.some((m) => /(^|\/)tokens\.txt$/.test(m.file))) {
      bad.push(
        '这一族（' + name + '）**没有** tokens.txt（建模单元词表）⇒ ⇒ ' +
          '「这张词表配的是不是这一族的语言」判不了',
      );
    }
  }
  for (const [lang, slot] of langs) {
    if (slot.families.size > 1) {
      bad.push(
        '同一个语言（' + lang + '）带了两族（' + [...slot.families].join(' ＋ ') +
          '）⇒ ⇒ 挑一份 ⇒ ⇒ 两份权重白占包体',
      );
    }
    if (slot.tables === 0) {
      bad.push(
        '这个语言（' + lang + '）**没有**产品词表（keywords.txt）⇒ ⇒ 引擎建不起来' +
          '（实测：KeywordSpotter::create 回空指针）',
      );
    } else if (slot.tables > 1) {
      bad.push('这个语言（' + lang + '）有 ' + slot.tables + ' 张产品词表 ⇒ ⇒ 一族一张 ⇒ ⇒ 多出来的那张是重复');
    }
  }
  // (b) 同一族的东西必须**同在一个目录**（引擎要它们在一起）
  const dirs = new Set();
  // ⚠️ **两个集合不是一回事** —— dirs 是**目录名**（设备上的模型 id）；
  //    dirPaths 是**完整相对路径**（assets 里的位置）⇒ ⇒ (d) 那一格判的
  //    是「它在不在安装面枚举的那个根下面」⇒ ⇒ 拿目录名去判会**假红**。
  const dirPaths = new Set();
  for (const m of kwsModels) {
    if (!m.family_dir) {
      bad.push(m.id + '：没写 family_dir ⇒ ⇒ 安装面不知道往哪儿拷');
      continue;
    }
    const dirName = m.family_dir.split('/').pop();
    dirs.add(dirName);
    dirPaths.add(m.family_dir);
    if (!dirName.startsWith('sherpa-onnx-kws-')) {
      bad.push(
        m.id + '：家族目录名 ' + dirName + ' 不被 neuron 认（neuron 的族前缀是 sherpa-onnx-kws-）' +
          '⇒ ⇒ 那一族不会被注册',
      );
    }
    if (!m.file.startsWith(m.family_dir + '/')) {
      bad.push(m.id + '：文件不在家族目录 ' + m.family_dir + ' 里 ⇒ ⇒ 引擎建不起来（它要同目录）');
    }
  }
  // (c) 唤醒词表**必须入库**（产品资产；权重不入库，但它必须随包走）
  const kw = kwsModels.find((m) => /(^|\/)keywords\.txt$/.test(m.file));
  if (!kw) {
    bad.push(
      '清单里**没有**唤醒词表（keywords.txt）⇒ ⇒ 引擎建不起来' +
        '（实测：KeywordSpotter::create 回空指针）',
    );
  } else {
    // ⚠️ **两分要分开判** —— 「工作树面」（文件在不在盘上）与「提交树面」
    //    （它**入库**没有）⇒ ⇒ 两件事 ⇒ ⇒ CI 从**提交树面**出包 ⇒ ⇒
    //    ⇒ 入库那一格才是「出厂包里有没有它」的事实源。
    const disk = join(ROOT, MOBILE_ASSETS, kw.file);
    if (!existsSync(disk)) {
      bad.push(
        '产品的唤醒词表在工作树面上**都不在**（' + disk + '）⇒ ⇒ 出厂包里没有它',
      );
    } else if (
      Array.isArray(trackedPaths) &&
      !trackedPaths.includes(MOBILE_ASSETS + '/' + kw.file)
    ) {
      bad.push(
        '产品的唤醒词表**还没入库**（文件在工作树面，索引面没有）⇒ ⇒ **CI 从提交树面出包**' +
          ' ⇒ ⇒ 提交之后这一格才转绿',
      );
    }
  }
  // (d) 安装面：必须**枚举**家族根 ＋ **整树**拷 ⇒ ⇒ 不写死某一族
  //
  // ⚠️ **为什么是「枚举」而不是「点名」** —— 加一族（**另一种语言**）⇒ ⇒
  // 只改**清单与发行链** ⇒ ⇒ 安装面**一个字都不用改** ⇒ ⇒ 那一族自动被
  // 装上 ⇒ ⇒ 「多语言」落在**清单**里（清单有闸逐条对账）⇒ ⇒ 不落在代码里。
  for (const d of dirPaths) {
    if (!d.startsWith('models/kws/')) {
      bad.push(
        '这一族（' + d + '）不在 KWS 家族根（models/kws/）下面 ⇒ ⇒ 安装面**枚举**不到它' +
          ' ⇒ ⇒ 不会被拷出去',
      );
    }
  }
  if (!ktText) {
    bad.push('读不到 BuiltinModels.kt ⇒ ⇒ 判不了');
  } else {
    // ⚠️⚠️ **查带引号的整串** —— 查**子串** ⇒ ⇒ "models/kws-legacy" 里**含**
    //    "models/kws" ⇒ ⇒ 自检那个退化副本（把家族根改掉）**照样绿**
    //    ⇒ ⇒ 那是**假绿**（实测踩到：退化副本 9/10 ⇒ ⇒ 「闸不灵」）⇒ ⇒
    //    ⇒ 查的是**那个常量字面量**本身。
    if (!ktText.includes('"models/kws"')) {
      bad.push(
        'BuiltinModels.kt 里**没有**KWS 家族根（"models/kws"）⇒ ⇒ 那几族不会被拷出去',
      );
    }
    if (!/assets\.list\(/.test(ktText)) {
      bad.push(
        'BuiltinModels.kt 里**没有**枚举／树拷贝（assets.list）⇒ ⇒ 只会拷单文件 ⇒ ⇒ KWS 那一族拷不全',
      );
    }
  }
  // (e) 发行链：每一件 KWS 权重都必须**被点名**（--only 是逐个 id 写的）
  if (!releaseText) {
    bad.push('读不到 .github/workflows/release.yml ⇒ ⇒ 判不了');
  } else {
    if (!/android\/app\/src\/main\/assets/.test(releaseText)) {
      bad.push('release.yml 里的拉取**没有**指向 APK 的 assets 位 ⇒ ⇒ 权重拉了也进不了包');
    }
    for (const m of kwsModels) {
      if (!releaseText.includes(m.id)) {
        bad.push('release.yml 的拉取**没有**点名 ' + m.id + ' ⇒ ⇒ 出厂包里没有它');
      }
    }
  }
  return { bad };
}

check(
  'G31',
  'KWS 内置链：渠道声明 ⇒ 清单 ⇒ assets 位 ⇒ 安装面整树拷贝 ⇒ 发行链点名 ⇒ 唤醒词表入库（「零配置」＝权重真在包里）',
  () => {
    const ktPath = join(
      ROOT,
      'shadow-mobile',
      'android',
      'app',
      'src',
      'main',
      'kotlin',
      'com',
      'ibloc',
      'shadow',
      'BuiltinModels.kt',
    );
    const wfPath = join(ROOT, '.github', 'workflows', 'release.yml');
    const ktText = existsSync(ktPath) ? readFileSync(ktPath, 'utf8') : null;
    const releaseText = existsSync(wfPath) ? readFileSync(wfPath, 'utf8') : null;
    const tracked = gitTrackedPaths(MOBILE_ASSETS);
    if (!tracked) {
      return { ok: false, detail: 'git ls-files 读不到 ' + MOBILE_ASSETS + ' ⇒ ⇒ 判不了' };
    }
    const r = g31Run({
      channelTable,
      bundledManifest,
      releaseText,
      ktText,
      trackedPaths: tracked,
    });
    const n = (bundledManifest.models || []).filter((m) => m.feature === 'kws').length;
    return r.bad.length
      ? { ok: false, detail: r.bad.join('；') }
      : {
          ok: true,
          detail:
            n + ' 件 KWS 出厂字节：渠道声明 ⇒ 清单 ⇒ 安装面整树拷贝 ⇒ 发行链点名 ⇒ 唤醒词表入库，对得上',
        };
  },
);

// ---- G31 自检：退化副本必须让 G31 变红（否则这盏灯证明不了自己会红）----
//
// ⚠️ **退化的是「输入」**（渠道表／清单／发行链正文／安装面正文／索引面）
// ⇒ ⇒ **真源文件一个字节都不动**（共享工作树铁律）。
function runG31SelfTest() {
  if (!channelTable || !Array.isArray(channelTable.channels)) {
    console.error('g31 self-test: 读不到渠道表 ⇒ ⇒ 判不了');
    return 2;
  }
  const ktPath = join(
    ROOT,
    'shadow-mobile',
    'android',
    'app',
    'src',
    'main',
    'kotlin',
    'com',
    'ibloc',
    'shadow',
    'BuiltinModels.kt',
  );
  const wfPath = join(ROOT, '.github', 'workflows', 'release.yml');
  const ktText = existsSync(ktPath) ? readFileSync(ktPath, 'utf8') : null;
  const releaseText = existsSync(wfPath) ? readFileSync(wfPath, 'utf8') : null;
  const tracked = gitTrackedPaths(MOBILE_ASSETS);
  if (!tracked) {
    console.error('g31 self-test: git ls-files 读不到 ' + MOBILE_ASSETS + ' ⇒ ⇒ 判不了');
    return 2;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const base = g31Run({
    channelTable: clone(channelTable),
    bundledManifest: clone(bundledManifest),
    releaseText,
    ktText,
    trackedPaths: tracked,
  });
  if (base.bad.length) {
    console.error('g31 self-test: 基线就不绿（' + base.bad.join('；') + '）⇒ ⇒ 判据有问题');
    return 1;
  }
  const cases = [
    {
      label: '渠道表把 KWS 那几件从声明里摘掉（真事故：出厂包里没有权重）',
      expect: '没声明',
      apply: (s) => {
        const mob = s.channelTable.channels.find((c) => c.id === 'mobile-android');
        mob.bundled_models = mob.bundled_models.filter((id) => !id.startsWith('kws-'));
      },
    },
    {
      label: '发行链不再点名其中一件（--only 少一个 ⇒ ⇒ 那件不进包）',
      expect: '点名 kws-joiner',
      apply: (s) => {
        s.releaseText = s.releaseText.replace('kws-joiner', '');
      },
    },
    {
      label: '安装面不再整树拷贝（只会拷单文件）',
      expect: '树拷贝',
      apply: (s) => {
        // ⚠️ **replaceAll** —— 只替换第一处 ⇒ ⇒ 第二处还在 ⇒ ⇒ 闸照样绿
        //    ⇒ ⇒ 那是**假绿**（上一版就栽在这儿）⇒ ⇒ 必须全部替换。
        s.ktText = s.ktText.replaceAll('assets.list(', 'assets.NOPE(');
      },
    },
    {
      label: '安装面不再**枚举**家族根（写死一族 ⇒ ⇒ 加一族就得改代码）',
      expect: 'KWS 家族根',
      apply: (s) => {
        // ⚠️ **replaceAll** ＋ **带引号** —— 只改一处 ⇒ ⇒ 另一处还在 ⇒ ⇒ 假绿。
        s.ktText = s.ktText.replaceAll('"models/kws"', '"models/kws-legacy"');
      },
    },
    {
      label: '家族目录名不被 neuron 认（那一族不会被注册）',
      expect: '不被 neuron 认',
      apply: (s) => {
        for (const m of s.bundledManifest.models) {
          if (m.feature !== 'kws') continue;
          m.family_dir = 'models/kws/some-other-family';
          m.file = 'models/kws/some-other-family/' + m.file.split('/').pop();
        }
      },
    },
    {
      label: '产品的唤醒词表不入库（出厂包里可能没有它 ⇒ ⇒ 引擎建不起来）',
      expect: '没入库',
      apply: (s) => {
        s.trackedPaths = s.trackedPaths.filter((p) => !p.endsWith('keywords.txt'));
      },
    },
    {
      label: '某一族没写 lang（语言这一维在清单里看不见 ⇒ ⇒ 闸判不了）',
      expect: '没写 lang',
      apply: (s) => {
        for (const m of s.bundledManifest.models) {
          if (m.id === 'kws-encoder') delete m.lang;
        }
      },
    },
    {
      label: '同一个语言带了两族（真事故：两份权重白占包体）',
      expect: '同一个语言',
      apply: (s) => {
        for (const m of s.bundledManifest.models) {
          if (m.id !== 'kws-encoder') continue;
          m.family = 'kws-other-family';
          m.family_dir = 'models/kws/kws-other-family';
          m.file = 'models/kws/kws-other-family/' + m.file.split('/').pop();
        }
      },
    },
    {
      label: '这个语言没有产品词表（引擎建不起来）',
      expect: '没有**产品词表',
      apply: (s) => {
        for (const m of s.bundledManifest.models) {
          if (m.id !== 'kws-keywords') continue;
          m.file = m.file.replace('keywords.txt', 'keywords_en.txt');
        }
      },
    },
    {
      label: '这个语言有两张产品词表（重复 ⇒ ⇒ 一族一张）',
      expect: '张产品词表',
      apply: (s) => {
        const src = s.bundledManifest.models.find((m) => m.id === 'kws-keywords');
        if (!src) return;
        s.bundledManifest.models.push({ ...src, id: 'kws-keywords-2' });
      },
    },
  ];
  let passed = 0;
  for (const c of cases) {
    const s = {
      channelTable: clone(channelTable),
      bundledManifest: clone(bundledManifest),
      releaseText,
      ktText,
      trackedPaths: tracked.slice(),
    };
    c.apply(s);
    const r = g31Run(s);
    if (!r.bad.length) {
      console.error('g31 self-test: 退化副本「' + c.label + '」**没有让闸变红** ⇒ ⇒ 闸不灵');
      continue;
    }
    if (!r.bad.join('；').includes(c.expect)) {
      console.error(
        'g31 self-test: 退化副本「' + c.label + '」红了，但红的**原因不对**（要「' +
          c.expect + '」，实得「' + r.bad.join('；') + '」）⇒ ⇒ 那是假红',
      );
      continue;
    }
    passed++;
  }
  console.log('g31 self-test: 基线 绿 ／ 退化副本 ' + passed + '/' + cases.length + ' 变红');
  return passed === cases.length ? 0 : 1;
}
if (process.argv.includes('--self-test')) {
  const g23Code = runSelfTest();
  const g24Code = runG24SelfTest();
  const g25Code = runG25SelfTest();
  const g26Code = runG26SelfTest();
  const g27Code = runG27SelfTest();
  const g28Code = runG28SelfTest();
  const g29Code = runG29SelfTest();
  const g30Code = runG30SelfTest();
  const g31Code = runG31SelfTest();
  process.exit(
    g23Code === 0 && g24Code === 0 && g25Code === 0 && g26Code === 0 && g27Code === 0 && g28Code === 0 && g29Code === 0 && g30Code === 0 && g31Code === 0 ? 0 : 1,
  );
}

// ---- 输出 ----
let failed = 0;
for (const r of results) {
  console.log((r.ok ? '[PASS] ' : '[FAIL] ') + r.id + '  ' + r.desc);
  console.log('       ' + r.detail);
  if (!r.ok) failed++;
}
console.log('');
const cannot = results.filter((r) => r.cannot);
if (cannot.length) {
  console.log(
    '⚠ 有 ' + cannot.length + ' 条**判不了**（' + cannot.map((r) => r.id).join(' ／ ') +
      '）⇒ ⇒ 退出码 2 —— 判不了不是绿，也不是红（源没读全与真有问题要分开）',
  );
}
// ⚠ **退出码语义固定**：0 = 全绿；1 = 有红条；2 = 有「判不了」⇒ ⇒
// 「源没读全」与「真有问题」必须分得开。
// ⚠️ 这里**必须写成分支 + 字面 exit(2)**：纪律闸的 D5 认的是「字面 exit(2)」
//   或「exit(函数) 且该函数 return 2」⇒ ⇒ 写成三元式
//   （`process.exit(cannot.length ? 2 : ...)`）⇒ ⇒ 纪律闸把本闸记成
//   「没有那一档」⇒ ⇒ **纪律是可执行的**（不合纪律当场被抓住）。
if (cannot.length > 0) {
  // ⚠️ **不许在这里打「OK —— 全绿」**：有「判不了」就不许说全绿
  //   （本闸自己的规矩：判不了不是绿，也不是红 ⇒ ⇒ 只说「判不了」＋退出码 2）。
  console.log(
    '⚠ 判不了 —— ' + results.length + ' 条里 ' + cannot.length + ' 条**判不了**、' + failed +
    ' 条红 ⇒ ⇒ 退出码 2（判不了不是绿，也不是红）',
  );
  process.exit(2);
}
if (failed === 0) {
  console.log('OK —— ' + results.length + ' 条全绿（声明层：cargo 自己看到的 feature 表）');
  process.exit(0);
}
console.log('FAIL —— ' + failed + '/' + results.length + ' 条红（含「判不了」—— 判不了不是绿）');
process.exit(1);
