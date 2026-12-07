#!/usr/bin/env node
// 真机向量化承重判据：直打设备上的 neuron（`/v1/embeddings`）⇒ ⇒ 验五件事：
//   ❶ **端脑起得来**（不许 panic）—— 旧写法在异步上下文里 `Handle::block_on`
//      ⇒ ⇒ 一注册模型就在 boot 时崩（真机逐字：`Cannot start a runtime from
//      within a runtime`）。
//   ❷ **加载面找得到注册面那份目录** —— 盘上有权重就加载得到，不许再要
//      `NEURON_EMBEDDING_MODEL_PATH`。
//   ❸ **向量维度对**（384 / 768）⇒ ⇒ 不许两枚模型互相冒充。
//   ❹ **逐值对得上上游**（sentence-transformers fp32 的基准，容差 5e-3）。
//   ❺ **没有的模型要报错** —— 不许拿别的模型的向量顶替（静默错值那一族）。
//
// 用法：
//   node scripts/check-device-embedding.mjs --serial <serial> \
//        --models /data/local/tmp/emb-probe/models \
//        [--bin /data/local/tmp/emb-probe/neuron_server] [--port 18210]
//
// 退出码：0＝量到了且对得上；1＝量到了但对不上；2＝判不了（设备/产物/权重不在）。

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
function arg(name, dflt) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}

const SERIAL = arg('--serial', '');
const MODELS = arg('--models', '/data/local/tmp/emb-probe/models');
const BIN = arg('--bin', '/data/local/tmp/emb-probe/neuron_server');
const PORT = arg('--port', '18210');
const TEXT = 'hello world';
const TOL = 5e-3;

if (!SERIAL) {
  console.error('判不了：--serial 必填');
  process.exit(2);
}

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN_PATH = resolve(
  HERE,
  '..',
  'fixtures',
  'neuron-embedding-upstream-golden.json'
);
if (!existsSync(GOLDEN_PATH)) {
  console.error('判不了：上游基准夹具不在 ' + GOLDEN_PATH);
  process.exit(2);
}
const GOLDEN = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8'));

function adb(argsList) {
  return execFileSync('adb', ['-s', SERIAL, ...argsList], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
}
function adbTry(argsList) {
  try {
    return adb(argsList);
  } catch (e) {
    return '';
  }
}
function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}
function die1(msg) {
  console.error('FAIL：' + msg);
  process.exit(1);
}

// ── ❶ 起端脑（设备上的独立 neuron 实例）────────────────────────────────────
const LOG = '/data/local/tmp/emb-probe/check-server.log';
adb(['shell', 'mkdir -p /data/local/tmp/emb-probe']);
// ⚠️ **只杀自己那枚**（按二进制的名字）⇒ ⇒ 不误伤同一台机上别的会话的端脑。
adbTry(['shell', 'killall ' + BIN.split('/').pop()]);
adb([
  'shell',
  'cd /data/local/tmp/emb-probe && (env LD_LIBRARY_PATH=/data/local/tmp/emb-probe NEURON_MODEL_DIRS=' +
    MODELS +
    ' NEURON_HOST=127.0.0.1 NEURON_PORT=' +
    PORT +
    ' NEURON_EMBEDDING_RUNTIME=candle nohup ' +
    BIN +
    ' > ' +
    LOG +
    ' 2>&1 &) ; sleep 8',
]);
const boot = adbTry(['shell', 'cat ' + LOG]);
console.log('[device-embedding] boot log:\n' + boot.slice(0, 800));
if (/panicked at|Cannot start a runtime from within a runtime/.test(boot)) {
  die1('端脑在启动时 panic（加载面/注册面之外的那一格：启动即崩）');
}
if (!/NEURON_SERVER_READY/.test(boot)) {
  die2('端脑没起来（log 里没有 NEURON_SERVER_READY）');
}

// ── 请求体推到设备（避开 shell 引号地狱）────────────────────────────────────
function pushReq(name, body) {
  const local = '/data/local/tmp/emb-probe/req-' + name + '.json';
  const tmp = process.env.TEMP + '/emb-req-' + name + '.json';
  writeFileSync(tmp, JSON.stringify(body));
  adb(['push', tmp, local]);
  return local;
}

function embed(model, input) {
  const file = pushReq(model.replace(/[^a-zA-Z0-9._-]/g, '_'), { model, input });
  const raw = adbTry([
    'shell',
    'curl -s -m 300 -X POST -H \'Content-Type: application/json\' --data-binary @' +
      file +
      ' http://127.0.0.1:' +
      PORT +
      '/v1/embeddings',
  ]);
  return raw;
}

const problems = [];
const seen = {};

for (const [modelId, golden] of Object.entries(GOLDEN.models)) {
  const raw = embed(modelId, TEXT);
  console.log('[device-embedding] ' + modelId + ' raw=' + raw.slice(0, 200));
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    problems.push(modelId + '：回包不是 JSON（原话）：' + raw.slice(0, 400));
    continue;
  }
  if (parsed.error) {
    problems.push(
      modelId + '：端脑报错（原话）：' + JSON.stringify(parsed.error).slice(0, 400)
    );
    continue;
  }
  const vec = parsed.data && parsed.data[0] && parsed.data[0].embedding;
  if (!Array.isArray(vec)) {
    problems.push(modelId + '：回包没有向量（原话）：' + raw.slice(0, 400));
    continue;
  }
  // ❸ 维度
  if (vec.length !== golden.dim) {
    problems.push(
      modelId + '：维度 ' + vec.length + ' ≠ 上游的 ' + golden.dim + '（多半加载了别的权重）'
    );
    continue;
  }
  // ❹ 逐值
  let maxd = 0;
  for (let i = 0; i < golden.vector.length; i++) {
    maxd = Math.max(maxd, Math.abs(vec[i] - golden.vector[i]));
  }
  if (!(maxd <= TOL)) {
    problems.push(
      modelId + '：与上游逐值最大差 ' + maxd + ' 超 ' + TOL + '（池化口径/权重不对）'
    );
  }
  seen[modelId] = vec;
}

// ❺ 没有的模型要报错（不许拿别的模型的向量顶替）
const ghost = embed('no-such-embedding-model-xyz', TEXT);
if (!/error/.test(ghost)) {
  problems.push('不存在的模型没有报错（原话）：' + ghost.slice(0, 300));
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log('OK：起得来 ＋ 找得到权重 ＋ 维度对 ＋ 逐值对得上上游 ＋ 没有的模型会报错');
process.exit(0);
