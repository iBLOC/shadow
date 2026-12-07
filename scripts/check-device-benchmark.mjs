#!/usr/bin/env node
/**
 * 「**本机模型评估（端脑档）**」这条链的接缝闸（2026-12-06）。
 *
 * ## 为什么这道闸存在（这一族的病根）
 *
 * ⚠️ 旧评估器（services/mnn/mnn_runtime.dart 的 MnnModelEvaluator）在真机上
 * **永远返回「本机还没有可评估的模型」** ⇒ ⇒ 用户点「本机模型评估」什么都不会
 * 发生。病根三处：① 盘上布局是 {files}/models/{engine}/{model}，而旧评估器把
 * 一级子目录当模型；② 旧评估器只认 MNN 格式（config.json + llm.mnn），端脑
 * 下载的是 safetensors / onnx / mpk；③ 旧评估器测的是 MNN-LLM，而 App 的真实
 * 推理栈是**端脑（neuron）**。
 *
 * ⇒ ⇒ 这一族最贵的失败形态是「**静默退回旧路**」：界面照旧有按钮、点下去也
 * 「跑了」，但列不出模型 / 报不出速度 ⇒ ⇒ 用户看到的还是「没有功能」。
 *
 * ## 这一条链有 **六段**，少一段就出假数字
 *
 * ❶ **端脑档必须存在且被界面调用**（不许界面只跑 MNN 档）。
 * ❷ **不许自己决定模型根目录**（盘上有什么问端脑；自己扫目录 = 退回旧路）。
 * ❸ **速度只用引擎自报的 token 数**（usage.completion_tokens）⇒ ⇒ **不许**
 *    拿字符数除四折一个（那是「看起来像样但不是真的」的速度）。
 * ❹ **没自报 token 数就没有速度**（留空，不是猜一个）。
 * ❺ **失败照实**（端脑的原话带出去；不许把 HTTP 错误换成空结果）。
 * ❻ **只测盘上真有的**（目录里有、还没下载的那几枚不占一格）。
 *
 * ## 用法
 *
 *   node scripts/check-device-benchmark.mjs              # 判
 *   node scripts/check-device-benchmark.mjs --self-test  # 自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（读不到文件 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NL = String.fromCharCode(10);

const RUNNER_REL = join('shadow-mobile', 'lib', 'services', 'benchmark', 'device_benchmark.dart');
const SHEET_REL = join('shadow-mobile', 'lib', 'widgets', 'brain', 'model_benchmark_sheet.dart');
const TEST_REL = join('shadow-mobile', 'test', 'unit', 'device_benchmark_test.dart');

export const RULE_COUNT = 6;

function readIn(rel) {
  const p = join(REPO_ROOT, rel);
  if (!existsSync(p)) return '';
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
}

/** 一段文本里出现次数（字面，不走正则）。 */
function hits(text, needle) {
  if (!text) return 0;
  return text.split(needle).length - 1;
}

/**
 * 判读。
 *
 * @param {{runner: string, sheet: string, test: string}} s 三个文件的内容
 * @returns {{id: string, file: string, why: string}[]} 落点（红的判据）
 */
export function judge(s) {
  const out = [];
  const add = (id, file, why) => out.push({ id, file, why });

  if (!s.runner || !s.sheet) {
    add('N1', RUNNER_REL, '端脑档评估器（或那张 sheet）不在仓里 ⇒ ⇒ 这一族没有任何实现');
    return out;
  }

  // ❶ 端脑档必须被界面调用。
  if (hits(s.sheet, 'DeviceBenchmarkRunner') === 0) {
    add('N1', SHEET_REL, '界面没有调端脑档评估器 ⇒ ⇒ 按钮点下去还是旧路（永远「没有可评估的模型」）');
  }

  // ❷ 不许自己决定模型根目录。
  if (hits(s.runner, 'getApplicationSupportDirectory') > 0 || hits(s.runner, 'resolveModelRoot') > 0) {
    add('N2', RUNNER_REL, '评估器自己拼模型根目录 ⇒ ⇒ 盘上布局一旦不是那一套 ⇒ ⇒ 一枚模型都列不出来（退回旧路的形状）');
  }
  if (hits(s.runner, 'catalogLoader') === 0) {
    add('N2', RUNNER_REL, '评估器不问端脑目录面 ⇒ ⇒ 盘上有什么没人说了算');
  }

  // ❸ 速度只用引擎自报的 token 数。
  if (hits(s.runner, 'completion_tokens') === 0) {
    add('N3', RUNNER_REL, '没有读引擎自报的 token 数 ⇒ ⇒ 速度那一格只能靠猜');
  }
  if (hits(s.runner, 'length / 4') > 0 || hits(s.runner, 'length/4') > 0) {
    add('N3', RUNNER_REL, '拿字符数除四折速度 ⇒ ⇒ 那是一个**看起来像样但不是真的**速度（这一族最贵的假数字）');
  }

  // ❹ 没自报 token 数就没有速度。
  if (hits(s.runner, 'completionTokens') === 0) {
    add('N4', RUNNER_REL, '没有「端脑没报 token 数就不记速度」那一格 ⇒ ⇒ 无 usage 时也会编一个速度出来');
  }

  // ❺ 失败照实。
  if (hits(s.runner, 'HTTP ') === 0) {
    add('N5', RUNNER_REL, 'HTTP 失败没有把状态码与原话带出去 ⇒ ⇒ 失败会被画成「没有模型」');
  }
  if (hits(s.runner, '_Reply.failed(') === 0) {
    add('N5', RUNNER_REL, '连接失败那一格没有落成一次失败 ⇒ ⇒ 请求打不通会被当成「没跑」');
  }

  // ❻ 只测盘上真有的。
  if (hits(s.runner, 'isOnDisk') === 0) {
    add('N6', RUNNER_REL, '没有「只测盘上真有的」这一道筛 ⇒ ⇒ 目录里有、还没下载的那几枚会占一格');
  }

  return out;
}

/** 自检：每条判据各造一处坏法 ⇒ ⇒ 恰好命中自己那条。 */
export function selfTest() {
  const good = {
    runner: readIn(RUNNER_REL),
    sheet: readIn(SHEET_REL),
    test: readIn(TEST_REL),
  };
  const results = [];
  const check = (name, cond) => results.push({ name, ok: !!cond });

  check('基线是绿的', judge(good).length === 0);

  const cases = [
    ['N1', { ...good, sheet: '// 界面里没有那个评估器' }],
    ['N2', { ...good, runner: good.runner + NL + "final root = getApplicationSupportDirectory();" }],
    ['N3', { ...good, runner: good.runner + NL + 'final approx = text.length / 4;' }],
    ['N4', { ...good, runner: good.runner.replaceAll('completionTokens', 'tokensAlt') }],
    ['N5', { ...good, runner: good.runner.replaceAll('HTTP ', '') }],
    ['N6', { ...good, runner: good.runner.replaceAll('isOnDisk', 'onDisk') }],
  ];

  for (const [id, mutated] of cases) {
    const found = judge(mutated);
    const hitIds = new Set(found.map((f) => f.id));
    check(
      '坏法 ' + id + ' 恰好命中自己那条（且只命中那条）',
      hitIds.size === 1 && hitIds.has(id),
    );
  }

  const passed = results.filter((r) => r.ok).length;
  for (const r of results) {
    console.log((r.ok ? '✔ ' : '✘ ') + r.name);
  }
  console.log('自检：' + passed + '/' + results.length);
  return passed === results.length && results.length > 0;
}

function main(argv) {
  if (argv.includes('--self-test')) {
    process.exit(selfTest() ? 0 : 1);
  }
  const runner = readIn(RUNNER_REL);
  const sheet = readIn(SHEET_REL);
  if (!runner || !sheet) {
    console.error('❌ 读不到 ' + RUNNER_REL + ' ／ ' + SHEET_REL + ' ⇒ ⇒ 判不了（≠ 没问题）');
    process.exit(2);
  }
  const findings = judge({ runner, sheet, test: readIn(TEST_REL) });
  if (findings.length === 0) {
    console.log('✔ 本机模型评估（端脑档）：' + RULE_COUNT + ' 条判据全绿');
    process.exit(0);
  }
  console.error('❌ 本机模型评估（端脑档）：' + findings.length + ' 条判据红');
  for (const f of findings) {
    console.error('   · ' + f.id + '  ' + f.file + '  ' + f.why);
  }
  process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2));
}
