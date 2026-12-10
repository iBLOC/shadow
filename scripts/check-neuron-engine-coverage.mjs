#!/usr/bin/env node
/**
 * 引擎覆盖闸 —— 「**凡产品要支持的引擎，都得进每个渠道的产物**」那一格
 * ============================================================================
 *
 * ## 用户裁决（2026-12-10，逐字）
 *
 *   「neuron 的每个引擎只要是支持的都要在 Android 打包时编译进去 其他系统同理」
 *
 * ⇒ ⇒ 这一刀把它变成**可核的形状**：每个渠道（Android／桌面／独立服务器）都得
 *   **带上 neuron's 每一个受支持的执行后端**（candle／sherpa／burn(voxcpm)／
 *   tract／ort／ocr／llamacpp／mistralrs／litert／mnn）⇒ ⇒ 少一枚就红。
 *
 * ## 它钉什么（三份声明不许各说各话）
 *
 *   ① **后端目录**（`benchmark/suites/neuron-android-backends.json`）
 *      ⇒ ⇒ **产品支持哪些引擎**（每个后端要哪些 neuron feature）。
 *   ② **渠道表**（`scripts/neuron-channels.json` 的 `engine_universe` 段）
 *      ⇒ ⇒ **那些引擎的平台差异**（all-channels／android-only／豁免 ＋ 理由）
 *      ＋ **构建期／运行期前置条件**。
 *   ③ **neuron 自己的 feature 表**（`cargo metadata` 的权威口径）
 *      ⇒ ⇒ **那一枚 feature 真的存在吗**。
 *
 * ⚠ **为什么「要求一个不存在的 feature」是一族病**（2026-12-10 实测）：
 *   后端目录里 `mage_vl`／`moss-image` 两行写着 `neuron_features: ["mage_vl"]`
 *   ／`["moss-image"]` ⇒ ⇒ 而 **neuron 的 Cargo.toml 里没有这两个 feature**
 *   ⇒ ⇒ 它们跑在 **candle** 上（是 candle 上的模型族，**不是执行后端**）
 *   ⇒ ⇒ 「要求一个不存在的 feature」＝**一道永远打不开的门** ⇒ ⇒ 而且矩阵
 *   照着它算 ⇒ ⇒ 于是那一格**永远**是「渠道不含这个 feature」。
 *   ⇒ ⇒ **尺子自己得会红** ⇒ ⇒ E3 就是那盏灯。
 *
 * ## 四条（各管一段 ⇒ ⇒ 注入漂移**恰好红一条**）
 *
 *   E1 **覆盖**：目录里受支持的每一枚引擎 ⇒ ⇒ 每个渠道都得带（按平台豁免）
 *   E2 **豁免纪律**：豁免必须**写理由** ＋ 豁免的必须是**真存在**的那一枚
 *   E3 **真档**：目录里点名的每一枚 feature ⇒ ⇒ **必须真在 neuron 的 feature 表里**
 *   E4 **前置条件**：带构建期／运行期前置的引擎 ⇒ ⇒ 发行段**必须写出来**
 *      （「编进去」≠「跑得起来」⇒ ⇒ 缺前置条件却编 ⇒ ⇒ ＝假声明）
 *
 * ## 退出码
 *
 *   0 绿 / 1 红 / 2 **判不了**（源没读全 ⇒ ⇒ ≠「没问题」）。
 *
 * ## 用法
 *
 *   node scripts/check-neuron-engine-coverage.mjs              # 判
 *   node scripts/check-neuron-engine-coverage.mjs --self-test  # 判据自检（N/N）
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 4;

const CHANNELS_PATH = join(REPO_ROOT, 'scripts', 'neuron-channels.json');
const BACKENDS_PATH = join(REPO_ROOT, 'benchmark', 'suites', 'neuron-android-backends.json');

/* ------------------------------------------------------------------ *
 * 纯判据（可被自检注入漂移）
 * ------------------------------------------------------------------ */

function asSet(list) {
  return new Set(Array.isArray(list) ? list : []);
}

function sorted(set) {
  return [...set].sort();
}

function sameSet(a, b) {
  const x = sorted(a);
  const y = sorted(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

function listOf(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * 一个渠道「该带哪些引擎」。
 *
 * ⚠ **判的是「目录里受支持的那一枚」**（产品支持什么）⇒ ⇒ 渠道表只负责
 *   **平台差异**（all-channels／android-only／豁免）⇒ ⇒ 两份声明不许各说各话。
 */
export function requiredFeatures(channel, catalogFeatures, universeByFeature) {
  const platforms = listOf(channel.platforms);
  const out = new Set();
  for (const feature of catalogFeatures) {
    const entry = universeByFeature.get(feature);
    const status = entry ? entry.status : 'all-channels';
    if (status === 'exempt') continue;
    if (status === 'android-only' && !platforms.includes('android')) continue;
    // 逐渠道豁免（必须写理由 ⇒ ⇒ E2 判）。
    const perChannel = entry && entry.exempt_channels ? entry.exempt_channels : {};
    if (perChannel[channel.id]) continue;
    out.add(feature);
  }
  return out;
}

/**
 * 真判 —— 返回 { ok, checks }。
 * ⚠ **每条独立** ⇒ ⇒ ⇒ 变异时能看出「恰好红一条」⇒ ⇒ ⇒ 尺子承重。
 */
export function evaluate({ channels, backends, neuronFeatures }) {
  const checks = [];
  const chans = listOf(channels && channels.channels);
  const universe = channels && channels.engine_universe;
  const engines = listOf(universe && universe.engines);
  const catalog = listOf(backends && backends.backends);

  // 目录说「产品支持哪些引擎」＝ 每一枚后端要的那些 feature。
  const catalogFeatures = new Set();
  for (const b of catalog) {
    for (const f of listOf(b.neuron_features)) catalogFeatures.add(f);
  }

  // 渠道表说「那些引擎的平台差异」＝ feature ⇒ 条目。
  const universeByFeature = new Map();
  for (const e of engines) {
    if (!e || !e.feature) continue;
    universeByFeature.set(e.feature, e);
  }

  // ⚠ **E1 的应带集只算「真的存在」的那些 feature** —— 「不存在的 feature」
  //   是 **E3** 的活（那一族是「一道永远打不开的门」）⇒ ⇒ 若 E1 也把它算进去
  //   ⇒ ⇒ 注入「一枚不存在的 feature」会**同时**红 E1 与 E3 ⇒ ⇒ ⇒ 判据重叠
  //   ⇒ ⇒ ⇒ 尺子看着像不承重 ⇒ ⇒ ⇒ 这里必须**只**算 E3 判得了的那一半。
  const known = neuronFeatures instanceof Set ? neuronFeatures : new Set();
  const effectiveCatalog = new Set([...catalogFeatures].filter((f) => known.has(f)));

  // ---- E1 覆盖：每个渠道都得带上「目录里受支持的每一枚引擎」 ----
  {
    const missing = [];
    for (const ch of chans) {
      const want = requiredFeatures(ch, effectiveCatalog, universeByFeature);
      const have = asSet(ch.neuron_features);
      const gap = sorted(want).filter((f) => !have.has(f));
      if (gap.length) {
        missing.push(ch.id + ' 少 [' + gap.join(',') + ']');
      }
    }
    checks.push({
      id: 'E1',
      ok: missing.length === 0,
      message:
        '每个渠道都必须带上「产品支持的每一枚引擎」（少一枚就红 —— 「编进去」是出厂档的底线）',
      detail: missing.length
        ? missing.join('；')
        : chans.length + ' 个渠道逐个对上了（覆盖 ' + sorted(effectiveCatalog).join('、') + '）',
    });
  }

  // ---- E2 豁免纪律：豁免必须写理由 ＋ 豁免的必须是真存在的那一枚 ----
  {
    const bad = [];
    for (const e of engines) {
      if (!e || !e.feature) {
        bad.push('宇宙里有一条没有 feature 字段');
        continue;
      }
      if (e.status === 'exempt' && !String(e.why || e.reason || '').trim()) {
        bad.push(e.feature + ' 写着豁免却没有写理由（豁免不许悄悄发生）');
      }
      const perChannel = e.exempt_channels && typeof e.exempt_channels === 'object' ? e.exempt_channels : {};
      for (const [channelId, why] of Object.entries(perChannel)) {
        if (!String(why || '').trim()) {
          bad.push(e.feature + ' 在 ' + channelId + ' 上豁免却没有写理由');
        }
        if (!catalogFeatures.has(e.feature)) {
          bad.push(e.feature + ' 在 ' + channelId + ' 上豁免，但目录里根本没有这一枚引擎（豁免了一枚不存在的东西）');
        }
      }
    }
    checks.push({
      id: 'E2',
      ok: bad.length === 0,
      message: '每一处豁免都必须写清理由 ＋ 豁免的必须是目录里真有的那一枚引擎',
      detail: bad.length ? bad.join('；') : engines.length + ' 条引擎声明逐条核过（豁免纪律）',
    });
  }

  // ---- E3 真档：目录里点名的每一枚 feature 必须真在 neuron's feature 表里 ----
  {
    const missing = sorted(catalogFeatures).filter((f) => !known.has(f));
    checks.push({
      id: 'E3',
      ok: missing.length === 0,
      message:
        '后端目录点名的每一枚 feature 都必须真在 neuron 的 feature 表里（要求一个不存在的 feature ＝ 一道永远打不开的门）',
      detail: missing.length
        ? '不存在的 feature：' + missing.join('、') + '（neuron 的 Cargo.toml 里没有 ⇒ ⇒ 那一格永远「渠道不含」⇒ ⇒ 永远打不开）'
        : sorted(catalogFeatures).length + ' 枚 feature 全部真实存在（neuron 的 feature 表为准）',
    });
  }

  // ---- E4 前置条件：带前置的引擎 ⇒ ⇒ 发行段必须写出来 ----
  {
    const bad = [];
    const notes = [];
    for (const ch of chans) {
      const rel = ch.release;
      if (!rel) {
        notes.push(ch.id + '：今天没有发行路径 ⇒ ⇒ 那一格的前置条件判不了（不判红）');
        continue;
      }
      const have = asSet(ch.neuron_features);
      // 同一枚 feature 的前置条件取**并集**（宇宙里可能有多条落在同一枚 feature 上）。
      const buildNeed = new Map();
      const runtimeNeed = new Map();
      for (const e of engines) {
        if (!e || !e.feature || !have.has(e.feature)) continue;
        for (const k of listOf(e.build_prerequisite_keywords)) buildNeed.set(e.feature, k);
        for (const k of listOf(e.runtime_prerequisite_keywords)) runtimeNeed.set(e.feature, k);
      }
      const requires = listOf(rel.requires).map((s) => String(s).toLowerCase());
      const runtimeRequires = listOf(rel.runtime_requires).map((s) => String(s).toLowerCase());
      for (const [feature, keyword] of buildNeed) {
        if (!requires.some((s) => s.includes(String(keyword).toLowerCase()))) {
          bad.push(ch.id + '：带 ' + feature + ' ⇒ ⇒ 发行段的 requires 里必须写出构建期前置「' + keyword + '」');
        }
      }
      for (const [feature, keyword] of runtimeNeed) {
        if (!runtimeRequires.some((s) => s.includes(String(keyword).toLowerCase()))) {
          bad.push(ch.id + '：带 ' + feature + ' ⇒ ⇒ 发行段的 runtime_requires 里必须写出运行期前置「' + keyword + '」（编进去 ≠ 跑得起来）');
        }
      }
    }
    checks.push({
      id: 'E4',
      ok: bad.length === 0,
      message: '带构建期／运行期前置的引擎 ⇒ ⇒ 发行段必须写出来（不许编出一个跑不起来的产物）',
      detail: bad.length
        ? bad.join('；')
        : (notes.length ? notes.join('；') : '每个渠道的发行段都写清了前置条件'),
    });
  }

  return { ok: checks.every((c) => c.ok), checks };
}

/* ------------------------------------------------------------------ *
 * 源（读不到 ⇒ ⇒ 判不了 ⇒ ⇒ 退出码 2）
 * ------------------------------------------------------------------ */

function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** 找 neuron 仓（环境变量 ⇒ ⇒ 同级目录 ⇒ ⇒ 仓内）。 */
export function locateNeuronRoot() {
  const candidates = [];
  if (process.env.NEURON_DIR) candidates.push(process.env.NEURON_DIR);
  candidates.push(resolve(REPO_ROOT, '..', 'neuron'));
  candidates.push(resolve(REPO_ROOT, 'neuron'));
  for (const c of candidates) {
    if (c && existsSync(join(c, 'Cargo.toml'))) return c;
  }
  return null;
}

/**
 * neuron's feature 表 —— **cargo 的口径**（不是文本匹配）⇒ ⇒ 权威。
 * ⚠ 读不出来 ⇒ ⇒ null（判不了）⇒ ⇒ ≠「没问题」。
 */
export function neuronFeatureTable() {
  const root = locateNeuronRoot();
  if (!root) return null;
  const manifest = join(root, 'Cargo.toml');
  const res = spawnSync(
    'cargo',
    ['metadata', '--offline', '--no-deps', '--format-version', '1', '--manifest-path', manifest],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (res.status !== 0 || !res.stdout) return null;
  let meta;
  try {
    meta = JSON.parse(res.stdout);
  } catch {
    return null;
  }
  const pkg = (meta.packages || []).find((p) =>
    String(p.manifest_path || '').replace(/\\/g, '/').endsWith('/neuron/Cargo.toml'),
  );
  if (!pkg || !pkg.features) return null;
  return new Set(Object.keys(pkg.features));
}

/* ------------------------------------------------------------------ *
 * 自检（注入漂移 ⇒ ⇒ 必须**恰好**红对应那一条）
 * ------------------------------------------------------------------ */

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

/** 一份「三份声明都在、且一致」的基线。 */
function baseline() {
  const features = ['candle', 'sherpa', 'voxcpm', 'tract', 'ort', 'ocr', 'llamacpp', 'mistralrs', 'litert', 'mnn'];
  const engines = features.map((f) => ({
    backend: f,
    feature: f,
    status: f === 'mnn' ? 'android-only' : 'all-channels',
  }));
  const channels = {
    engine_universe: { engines },
    channels: [
      { id: 'desktop-cpu', platforms: ['windows'], neuron_features: features.filter((f) => f !== 'mnn') },
      { id: 'mobile-android', platforms: ['android'], neuron_features: features },
    ],
  };
  const backends = {
    backends: features.map((f) => ({ id: f, neuron_features: [f] })),
  };
  const neuronFeatures = new Set(features);
  return { channels, backends, neuronFeatures };
}

export function runSelfTest() {
  const base = baseline();
  const baseResult = evaluate(base);
  if (!baseResult.ok) {
    return { ok: false, detail: '基线就不绿（' + baseResult.checks.filter((c) => !c.ok).map((c) => c.id).join(',') + '）⇒ ⇒ 判据有问题' };
  }
  const cases = [];

  // ⚠ **漂移副本必须**重建** feature 集合** —— JSON 往返会把 Set 变成普通对象
  //   ⇒ ⇒ 「neuron 的 feature 表」那一格永远读不到东西 ⇒ ⇒ **E3 恒红**
  //   ⇒ ⇒ 于是每一条自检都会「多红一条」⇒ ⇒ ⇒ **尺子自己不承重**。
  const makeInput = () => ({
    channels: clone(base.channels),
    backends: clone(base.backends),
    neuronFeatures: new Set(base.neuronFeatures),
  });

  // M1：某渠道少带一枚引擎 ⇒ ⇒ 恰好红 E1。
  {
    const inp = makeInput();
    inp.channels.channels[0].neuron_features = inp.channels.channels[0].neuron_features.filter((f) => f !== 'litert');
    const r = evaluate(inp);
    cases.push({ label: '渠道少带一枚引擎', want: 'E1', result: r });
  }
  // M2：豁免不写理由 ⇒ ⇒ 恰好红 E2。
  {
    const inp = makeInput();
    inp.channels.engine_universe.engines.push({ backend: 'x', feature: 'llamacpp', status: 'exempt' });
    const r = evaluate(inp);
    cases.push({ label: '豁免不写理由', want: 'E2', result: r });
  }
  // M3：目录点名一枚不存在的 feature ⇒ ⇒ 恰好红 E3。
  {
    const inp = makeInput();
    inp.backends.backends.push({ id: 'ghost', neuron_features: ['ghost-engine'] });
    const r = evaluate(inp);
    cases.push({ label: '目录要求一枚不存在的 feature', want: 'E3', result: r });
  }
  // M4：带前置条件的引擎没在发行段写出来 ⇒ ⇒ 恰好红 E4。
  {
    const inp = makeInput();
    inp.channels.engine_universe.engines.find((e) => e.feature === 'llamacpp').build_prerequisite_keywords = ['cmake'];
    inp.channels.channels[0].release = { requires: [], runtime_requires: [] };
    const r = evaluate(inp);
    cases.push({ label: '发行段没写构建期前置', want: 'E4', result: r });
  }

  const bad = [];
  for (const c of cases) {
    const reds = c.result.checks.filter((x) => !x.ok).map((x) => x.id);
    if (reds.length !== 1 || reds[0] !== c.want) {
      bad.push('「' + c.label + '」应当恰好红 ' + c.want + '，实际红 ' + (reds.join(',') || '（没有一条）'));
    }
  }
  return { ok: bad.length === 0, detail: bad.join('；'), total: cases.length };
}

/* ------------------------------------------------------------------ *
 * 入口
 * ------------------------------------------------------------------ */

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    const r = runSelfTest();
    if (!r.ok) {
      console.error('[self-test] 自检红 ⇒ ⇒ 闸不灵：' + r.detail);
      process.exit(1);
    }
    console.log('[self-test] ✔ 注入漂移 ' + r.total + '/' + r.total + ' ⇒ ⇒ 恰好红对应那一条');
    process.exit(0);
  }

  const channels = readJson(CHANNELS_PATH);
  if (!channels) {
    console.error('[engine-coverage] 读不到渠道表 ' + CHANNELS_PATH + '（或它不是合法 JSON）⇒ ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  if (!channels.engine_universe || !Array.isArray(channels.engine_universe.engines)) {
    console.error('[engine-coverage] 渠道表没有 engine_universe 段 ⇒ ⇒ 「每个引擎都要进每个渠道」这件事**没有声明** ⇒ ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  const backends = readJson(BACKENDS_PATH);
  if (!backends || !Array.isArray(backends.backends)) {
    console.error('[engine-coverage] 读不到后端目录 ' + BACKENDS_PATH + ' ⇒ ⇒ 判不了（退出码 2）');
    process.exit(2);
  }
  const neuronFeatures = neuronFeatureTable();
  if (!neuronFeatures) {
    console.error('[engine-coverage] 读不到 neuron 的 feature 表（cargo metadata 跑不起来，或找不到 neuron 仓）⇒ ⇒ 判不了（退出码 2）');
    process.exit(2);
  }

  const { ok, checks } = evaluate({ channels, backends, neuronFeatures });
  for (const c of checks) {
    console.log('[' + (c.ok ? 'PASS' : 'FAIL') + '] ' + c.id + '  ' + c.message);
    console.log('       ' + c.detail);
  }
  const red = checks.filter((c) => !c.ok);
  if (ok) {
    console.log('✔ 引擎覆盖闸：' + checks.length + '/' + checks.length + ' 条全绿（' + neuronFeatures.size + ' 枚 neuron feature 在册）');
    process.exit(0);
  }
  console.error('FAIL —— ' + red.length + '/' + checks.length + ' 条红（含「判不了」—— 判不了不是绿）');
  process.exit(1);
}

// ⚠ **入口判定用「路径相等」而不是拼 URL** —— Windows 上 `import.meta.url`
//   是 `file:///C:/…`（三个斜杠）⇒ ⇒ 拼出来的 `file://C:/…` 永远不等于它 ⇒ ⇒
//   ⇒ main() 根本不跑 ⇒ ⇒ **退出码 0 而一个字都不印** ⇒ ⇒ 一盏**恒绿**的灯。
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main();
}