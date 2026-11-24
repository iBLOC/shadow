#!/usr/bin/env node
/**
 * 顶叶时序预测闸 —— 「**顶叶能用时序大模型做数据预测**」这一刀的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 顶叶（parietal）拿着传感器数据，预测这件事就该在顶叶发生 ⇒ ⇒ 而且
 * 必须是**时序大模型**做的（不是移动平均、不是 ARIMA、不是「看起来像
 * 预测的一个常数」）。
 *
 * ⚠️ 为什么要有闸：这条链上**每一段都可以单独看起来对** ⇒ ⇒
 *   · 顶叶有 `chronos2_forecast` 技能（形状对）；
 *   · neuron 有 `/v1/forecast` 路由（形状对）；
 *   · neuron 的 `chronos2` 里有 candle 运行时（形状对）；
 *   ⇒ ⇒ 三段形状全对，而**真模型一颗权重都加载不了** ⇒ ⇒ 请求一律落到
 *   stub ⇒ ⇒ 「有预测能力」这件事**从来没成立过**。
 *   ⇒ ⇒ 唯一能钉住它的，是**逐段的形状 ＋ 负控**。
 *
 * ## 十一条
 *
 *   F1 技能面：顶叶声明 `chronos2_forecast` ＋ 注册进 LobeApp
 *   F2 取数面：顶叶**自己**从海马体取数（sensor_id / kind / lookback）
 *      ⇒ ⇒ 「数据预测」不是「调用方自己拼好数字再交给它」
 *   F3 时序面：按传感器取数 ＋ **按时间排序**（模型要的是时间先后）
 *   F4 记账面：响应必须带 source / model / method / points
 *      ⇒ ⇒ 「这次预测是不是大模型做的」在响应面就判得出来
 *   F5 **负控**：顶叶的预测面**不许**出现本地统计预测器
 *      ⇒ ⇒ 不许拿移动平均／ARIMA 冒充时序大模型
 *   F6 上游兼容运行时面：neuron 有 `bolt.rs`（真上游布局）＋ 注册表按布局分派
 *   F7 分位档位面：分位数**档位**不许丢（`Quantile(f64)` ＋ `quantile:N`）
 *   F8 失败语义面（顶叶）：neuron 不可用 ⇒ ⇒ **如实报错**，不许吞掉
 *   F9 桩不许冒充模型面（neuron）：stub 只许报错，不许返回数字
 *   F10 **真值对齐面**：上游 Python 真值夹具 ＋ 与它对数的测试 ＋ HTTP 面那条
 *      端到端 ⇒ ⇒ 「数值与上游一致」这一格的**守卫不许被悄悄删掉**
 *      （⚠️ CI 不跑 neuron 的 cargo test ⇒ ⇒ 守卫一删就没人发现）
 *   F11 **启动面**：顶叶的二进制必须**起得来** ⇒ ⇒ 全局 tracing 订阅器只能有
 *      一个主人 ＋ 必须有那条 spawn 真二进制的测试
 *
 * ## 用法
 *
 *   node scripts/check-parietal-forecast.mjs              # 判
 *   node scripts/check-parietal-forecast.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 11;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 负控只判**代码**。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      const idx = line.indexOf('//');
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 一条判据 = 一组必须都在的词元。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/** 本地统计预测器（顶叶自己有 MA / ES / ARIMA）⇒ ⇒ 负控词表。 */
export const LOCAL_PREDICTORS = [
  'moving_average',
  'exp_smoothing',
  'arima_111',
  'ensemble_forecast',
  'query::predict',
];

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const pf = sources.parietalForecast || '';
  const pm = sources.parietalMain || '';
  const pb = sources.parietalBootSmoke || '';
  const nb = sources.neuronBolt || '';
  const nr = sources.neuronRegistry || '';
  const nc = sources.neuronChronos2 || '';
  const nf = sources.neuronBoltFixture || '';
  const nh = sources.neuronHttpE2e || '';

  // F1 技能面
  {
    const missing = [
      ...requireAll(pf, ['chronos2_forecast']).map((t) => 'parietal/src/forecast.rs 缺 ' + t),
      // ⚠️ **钉「那个技能被注册进 LobeApp」，不钉构造器的名字** —— 2026-11-19
      // 真撞：顶叶的构造器从 `ForecastSkill::new` 变成 `ForecastSkill::with_models`
      // （因为它多接了一个「时序模型槽位」＋ 一个 LLM 通道）⇒ ⇒ 旧断言当场红
      // ⇒ ⇒ 那不是缺陷、只是**契约的形状变了** ⇒ ⇒ 尺子要跟着量新形状。
      ...requireAll(pm, ['ForecastSkill::']).map((t) => 'parietal/src/main.rs 缺 ' + t),
    ];
    if (missing.length) add('F1', 'parietal/src/forecast.rs', missing.join('；'));
  }

  // F2 取数面 —— 顶叶自己取数
  {
    const missing = requireAll(pf, ['sensor_id', 'lookback', 'list_recent']).map(
      (t) => '顶叶的预测面缺 ' + t + '（它必须能自己从海马体取数）'
    );
    if (missing.length) add('F2', 'parietal/src/forecast.rs', missing.join('；'));
  }

  // F3 时序面 —— 按传感器取数 ＋ 按时间排序
  {
    const problems = [];
    for (const t of ['recent_readings', 'sort_by_key']) {
      if (hits(pf, t) === 0) problems.push('顶叶的预测面缺 ' + t);
    }
    const sortIdx = pf.indexOf('sort_by_key');
    const fetchIdx = pf.indexOf('recent_readings');
    if (sortIdx > 0 && fetchIdx > 0 && sortIdx < fetchIdx) {
      problems.push('排序必须发生在取数之后（现在排序排在取数前面）');
    }
    if (problems.length) add('F3', 'parietal/src/forecast.rs', problems.join('；'));
  }

  // F4 记账面 —— 响应必须自报家门
  {
    const missing = requireAll(pf, [
      'pub source: String',
      'pub model: String',
      'pub method: String',
      'pub points: usize',
    ]).map((t) => '响应结构缺 ' + t + '（来源不记账 ⇒ ⇒ 「是不是大模型做的」判不出来）');
    if (missing.length) add('F4', 'parietal/src/forecast.rs', missing.join('；'));
  }

  // F5 负控 —— 顶叶的预测面不许拿本地统计预测冒充时序大模型
  {
    const code = stripComments(pf);
    const leaked = LOCAL_PREDICTORS.filter((t) => hits(code, t) > 0);
    if (leaked.length) {
      add(
        'F5',
        'parietal/src/forecast.rs',
        '预测面出现了本地统计预测器：' + leaked.join('、') + '（那不是时序大模型）'
      );
    }
  }

  // F6 上游兼容运行时面
  {
    const problems = [
      ...requireAll(nb, ['is_released_layout', 'BoltRuntime', 'quantile_curves']).map(
        (t) => 'neuron/src/chronos2/bolt.rs 缺 ' + t
      ),
      ...requireAll(nr, ['is_released_layout']).map(
        (t) => 'neuron/src/chronos2/registry.rs 缺 ' + t + '（注册表必须按布局分派）'
      ),
    ];
    if (problems.length) add('F6', 'neuron/src/chronos2/bolt.rs', problems.join('；'));
  }

  // F7 分位档位面
  {
    const missing = requireAll(nc, ['Quantile(f64)', 'quantile:']).map(
      (t) => 'neuron/src/chronos2/mod.rs 缺 ' + t + '（分位档位不许丢）'
    );
    if (missing.length) add('F7', 'neuron/src/chronos2/mod.rs', missing.join('；'));
  }

  // F8 失败语义面（顶叶）
  {
    const missing = requireAll(pf, ['chronos2 forecast failed']).map(
      (t) => '顶叶的预测面缺 ' + t + '（模型不可用时必须如实报错）'
    );
    if (missing.length) add('F8', 'parietal/src/forecast.rs', missing.join('；'));
  }

  // F9 桩不许冒充模型面（neuron）
  {
    const missing = requireAll(nc, ['NotImplemented']).map(
      (t) => 'neuron/src/chronos2/mod.rs 缺 ' + t + '（stub 只许报错，不许返回数字）'
    );
    if (missing.length) add('F9', 'neuron/src/chronos2/mod.rs', missing.join('；'));
  }

  // F10 真值对齐面 —— 「数值与上游一致」这一格的守卫不许被悄悄删掉
  {
    const problems = [];
    if (hits(nb, 'bolt_reference.json') === 0) {
      problems.push('neuron/src/chronos2/bolt.rs 不再引用上游真值夹具 bolt_reference.json');
    }
    if (hits(nb, 'matches_the_upstream_reference') === 0) {
      problems.push('neuron/src/chronos2/bolt.rs 缺「与上游真值对数」那条测试');
    }
    if (hits(nf, '"quantiles"') === 0) {
      problems.push('上游真值夹具 src/chronos2/testdata/bolt_reference.json 不在（或里面没有分位曲线）');
    }
    if (hits(nh, '/v1/forecast') === 0) {
      problems.push('neuron/tests/chronos2_http_e2e.rs 不在（或不再打 HTTP 面）');
    }
    if (hits(nh, 'bolt_reference.json') === 0) {
      problems.push('neuron/tests/chronos2_http_e2e.rs 不再与上游真值对数');
    }
    if (problems.length) add('F10', 'neuron/src/chronos2/bolt.rs', problems.join('；'));
  }

  // F11 启动面 —— 顶叶的二进制必须起得来
  {
    const problems = [];
    // ⚠️ 负控必须**先剥注释** ⇒ ⇒ 否则「这里不许再 fmt().init()」这句
    // 注释自己会把判据打红（负控撞上自己的病史说明）。
    const pmCode = stripComments(pm);
    const installsExporter = hits(pmCode, 'tracing_exporter::install()') > 0;
    const installsSubscriber =
      hits(pmCode, 'tracing_subscriber::fmt()') > 0 && hits(pmCode, '.init()') > 0;
    if (installsExporter && installsSubscriber) {
      problems.push(
        '全局 tracing 订阅器被装了两次（install() ＋ fmt().init()）⇒ ⇒ 叶区启动即 panic'
      );
    }
    if (hits(pb, 'CARGO_BIN_EXE_parietal') === 0) {
      problems.push(
        'parietal/tests/boot_smoke.rs 不在（或不再 spawn 真二进制）⇒ ⇒「起不来」没人发现'
      );
    }
    if (problems.length) add('F11', 'parietal/src/main.rs', problems.join('；'));
  }

  return findings;
}

/** 判据源（两个兄弟仓 ＋ 五个文件）。 */
const SOURCE_SPECS = [
  { key: 'parietalForecast', repo: 'parietal', rel: 'src/forecast.rs' },
  { key: 'parietalMain', repo: 'parietal', rel: 'src/main.rs' },
  // ⚠️ **optional ＝ 缺了要判红，不是判不了。**
  // 这几个文件**本身就是守卫** ⇒ ⇒ 守卫被删掉 ⇒ ⇒ 必须红 ⇒ ⇒ 不能滑进
  // 「判不了」那一档（「判不了」= 显眼但不阻断 ⇒ ⇒ 守卫没了也没人拦）。
  { key: 'parietalBootSmoke', repo: 'parietal', rel: 'tests/boot_smoke.rs', optional: true },
  { key: 'neuronBolt', repo: 'neuron', rel: 'src/chronos2/bolt.rs' },
  { key: 'neuronRegistry', repo: 'neuron', rel: 'src/chronos2/registry.rs' },
  { key: 'neuronChronos2', repo: 'neuron', rel: 'src/chronos2/mod.rs' },
  { key: 'neuronBoltFixture', repo: 'neuron', rel: 'src/chronos2/testdata/bolt_reference.json', optional: true },
  { key: 'neuronHttpE2e', repo: 'neuron', rel: 'tests/chronos2_http_e2e.rs', optional: true },
];

function readSources() {
  const sources = {};
  const missing = [];
  for (const spec of SOURCE_SPECS) {
    const repoRoot = sibling(REPO_ROOT, spec.repo);
    const full = join(repoRoot, spec.rel);
    if (!existsSync(full)) {
      if (spec.optional) {
        sources[spec.key] = '';
        continue;
      }
      missing.push(join(repoRoot, spec.rel));
      continue;
    }
    sources[spec.key] = readFileSync(full, 'utf8');
  }
  return { sources, missing };
}

/**
 * 自检 —— 合成夹具 ＋ 每条判据一道变异。
 * ⚠️ 夹具必须与真文件**同形**（同一批字面量）⇒ ⇒ 变异才真的生效。
 */
function selfTest() {
  const good = {
    parietalForecast: [
      'pub const SOURCE_NEURON_CHRONOS2: &str = "neuron/chronos2";',
      'pub struct ForecastSkillRequest {',
      '    pub series: Vec<f64>,',
      '    pub sensor_id: Option<String>,',
      '    pub kind: Option<String>,',
      '    pub lookback: Option<u32>,',
      '    pub horizon: u32,',
      '}',
      'pub struct ForecastSkillResponse {',
      '    pub source: String,',
      '    pub model: String,',
      '    pub method: String,',
      '    pub points: usize,',
      '    pub warning: Option<String>,',
      '    pub took_ms: u64,',
      '}',
      'async fn resolve_series(&self, req: &ForecastSkillRequest) -> Result<Vec<f64>, String> {',
      '    let lookback = req.lookback.unwrap_or(DEFAULT_LOOKBACK);',
      '    let mut readings = self.hippocampus.list_recent(lookback).await?;',
      '    let mut readings = self.hippocampus.recent_readings(sensor_id, lookback as usize).await?;',
      '    readings.sort_by_key(|r| r.timestamp);',
      '}',
      'fn skill_id(&self) -> &str { "chronos2_forecast" }',
      'format!("chronos2 forecast failed (neuron at {}): {e}", self.client.base_url())',
    ].join(NL),
    parietalMain: [
      '.skill(Arc::new(ForecastSkill::new(neuron_client, client.clone())))',
      'parietal::tracing_exporter::install();',
    ].join(NL),
    parietalBootSmoke: [
      'env!("CARGO_BIN_EXE_parietal")',
    ].join(NL),
    neuronBolt: [
      'pub fn is_released_layout(model_dir: impl AsRef<Path>) -> bool { true }',
      'pub struct BoltRuntime { }',
      'pub fn quantile_curves(&self, series: &[f64]) -> Result<Vec<Vec<f64>>, BoltError> { Ok(vec![]) }',
      '// 真值夹具：bolt_reference.json',
      'fn matches_the_upstream_reference_when_the_checkpoint_is_present() { }',
    ].join(NL),
    neuronBoltFixture: JSON.stringify({ cases: [{ name: 'x', quantiles: [1.0] }] }),
    neuronHttpE2e: '"/v1/forecast" // bolt_reference.json',
    neuronRegistry: [
      'if crate::chronos2::bolt::is_released_layout(&p) { }',
    ].join(NL),
    neuronChronos2: [
      'pub enum ForecastMethod { Mean, Median, Quantile(f64) }',
      'ForecastMethod::Quantile(q) => format!("quantile:{q}"),',
      'Err(Chronos2Error::NotImplemented(msg))',
    ].join(NL),
  };

  const mutations = [
    { rule: 'F1', label: 'F1（顶叶不再注册那个技能）', mutate: (s) => {
      s.parietalMain = s.parietalMain.replace('ForecastSkill::new(neuron_client, client.clone())', '');
    } },
    { rule: 'F2', label: 'F2（顶叶不再自己取数）', mutate: (s) => {
      s.parietalForecast = s.parietalForecast.replace('list_recent(lookback)', 'series()');
    } },
    { rule: 'F3', label: 'F3（取到的读数不再按时间排序）', mutate: (s) => {
      s.parietalForecast = s.parietalForecast.replace('readings.sort_by_key(|r| r.timestamp);', '');
    } },
    { rule: 'F4', label: 'F4（响应不再自报来源）', mutate: (s) => {
      s.parietalForecast = s.parietalForecast.replace('    pub points: usize,', '');
    } },
    { rule: 'F5', label: 'F5（本地统计预测器冒充时序大模型）', mutate: (s) => {
      s.parietalForecast = s.parietalForecast + NL + 'let v = moving_average(&series, 10);';
    } },
    { rule: 'F6', label: 'F6（注册表不再按布局分派）', mutate: (s) => {
      s.neuronRegistry = s.neuronRegistry.replace('is_released_layout(&p)', 'true');
    } },
    { rule: 'F7', label: 'F7（分位档位又丢了）', mutate: (s) => {
      s.neuronChronos2 = s.neuronChronos2.replace('Quantile(f64)', 'Quantile');
    } },
    { rule: 'F8', label: 'F8（模型不可用时不报错了）', mutate: (s) => {
      s.parietalForecast = s.parietalForecast.replace(
        'format!("chronos2 forecast failed (neuron at {}): {e}", self.client.base_url())',
        'Ok(default)'
      );
    } },
    { rule: 'F9', label: 'F9（stub 开始返回数字了）', mutate: (s) => {
      s.neuronChronos2 = s.neuronChronos2.replace('Err(Chronos2Error::NotImplemented(msg))', 'Ok(ForecastResponse { forecast: vec![0.0] })');
    } },
    { rule: 'F10', label: 'F10（上游真值那一格的守卫被删了）', mutate: (s) => {
      s.neuronBolt = s.neuronBolt.replace('// 真值夹具：bolt_reference.json', '');
      s.neuronBoltFixture = '';
    } },
    { rule: 'F11', label: 'F11（全局订阅器被装了两次）', mutate: (s) => {
      s.parietalMain = s.parietalMain + NL + 'tracing_subscriber::fmt().init();';
    } },
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  for (const { rule, label, mutate } of mutations) {
    const broken = JSON.parse(JSON.stringify(good));
    mutate(broken);
    const findings = evaluate(broken);
    const rules = Array.from(new Set(findings.map((f) => f.rule)));
    check(
      '变异 ' + label + ' 恰好被它自己逮到（且不牵连别条）',
      rules.length === 1 && rules[0] === rule
    );
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：顶叶／neuron 的判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);

  if (findings.length > 0) {
    console.error('❌ 顶叶时序预测闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 顶叶时序预测闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
