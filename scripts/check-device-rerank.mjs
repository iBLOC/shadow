#!/usr/bin/env node
// 真机 rerank 承重判据：直打端脑 `/v1/rerank`（不经 UI）⇒ ⇒ 验三件事：
//   ❶ 端脑**不许**说 `NoRegisteredModel`（加载面没修好）
//   ❷ **排序对**（相关文档排第一）
//   ❸ **分数量级对**（相关 ≳ 0.9 ／ 弱相关 ∈ (0.3, 0.95) ／ 无关 ≲ 0.01）
//   ❹ **逐值对得上上游**（同一份权重、transformers fp32 的读数，容差 5e-3）
//
// 用法：
//   node scripts/check-device-rerank.mjs --serial ee6b4832
//
// 退出码：0＝量到了且对得上；1＝量到了但对不上；2＝判不了（设备/端脑/权重不在）。
//
// ⚠️ **为什么不经 UI**：UI 那条路要等「开始评估」跑完（4 分钟上限）⇒ ⇒ 手机上加载
// 2.25 GB 权重要更久 ⇒ ⇒ 那个上限先到 ⇒ ⇒ 判红在「等太久」而不是「rerank 行不行」。
//
// ⚠️ **为什么凭据从 `run-as` 读、而不是走 App**：MIUI 的安装弹窗若 12 秒内不点
// 「继续安装」⇒ ⇒ 安装被判取消 ⇒ ⇒ **连包带数据一起卸载** ⇒ ⇒ 任何「重装包」的
// 验证都会**毁掉被验证的对象**（2.25 GB 权重）⇒ ⇒ 这一刀改成「run-as 读 key ＋
// 桌面直打」⇒ ⇒ **不碰 App 数据**。

import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
function arg(name, dflt) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}

const SERIAL = arg('--serial', 'ee6b4832');
const PKG = arg('--package', 'com.ibloc.shadow');
const PORT_ARG = arg('--port', '');

function adb(argsList) {
  return execFileSync('adb', ['-s', SERIAL, ...argsList], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
}

function die2(msg) {
  console.error('判不了：' + msg);
  process.exit(2);
}

function die1(msg) {
  console.error('FAIL：' + msg);
  process.exit(1);
}

// ── ❶ 凭据（run-as；release 包在这台 MIX 4 上也可用）────────────────────────
let shadowKey = '';
let adminToken = '';
try {
  shadowKey = adb(['shell', 'run-as ' + PKG + ' cat files/shadow.key']).trim();
  adminToken = adb(['shell', 'run-as ' + PKG + ' cat files/admin.key']).trim();
} catch (e) {
  die2('读不到 App 凭据（run-as 失败 ⇒ 这一格判不了）：' + String(e.message).slice(0, 400));
}
if (!shadowKey || !adminToken) die2('凭据为空 ⇒ 这一格判不了');

// ── ❷ 端脑端口（从 logcat 读「Encephalon started on port N」）──────────────
let port = PORT_ARG;
if (!port) {
  let log = '';
  try {
    log = adb(['logcat', '-d']);
  } catch (e) {
    die2('读 logcat 失败：' + String(e.message).slice(0, 200));
  }
  const hits = [...log.matchAll(/Encephalon started on port (\d+)/g)];
  if (!hits.length) die2('logcat 里没有「Encephalon started on port N」⇒ 端脑没起来');
  port = hits[hits.length - 1][1];
}
console.log('[device-rerank] serial=' + SERIAL + ' port=' + port);

// ── ❸ 用例（docs 顺序＝相关／弱相关／无关；golden＝上游 transformers fp32）──
const CASES = [
  {
    name: 'en',
    query: 'What is the capital of China?',
    docs: [
      'Beijing is the capital of China.',
      'Shanghai is a municipality in China.',
      'Apples are a fruit.',
    ],
    golden: [0.9987142078, 0.5388829033, 0.0000372911],
  },
  {
    name: 'cn',
    query: '中国的首都在哪里',
    docs: [
      '中国的首都是北京。',
      '上海是中国的直辖市。',
      '苹果是一种水果。',
    ],
    golden: [0.9959716126, 0.6944067273, 0.0000374428],
  },
];

const TOL = 5e-3;
const problems = [];

for (const c of CASES) {
  const body = JSON.stringify({
    model: 'bge-reranker-base',
    query: c.query,
    documents: c.docs,
    top_n: c.docs.length,
  });
  const t0 = Date.now();
  let raw = '';
  try {
    raw = adb([
      'shell',
      'curl -s -m 300 -X POST -H \'Content-Type: application/json\' ' +
        '-H \'X-Shadow-Key: ' + shadowKey + '\' ' +
        '-H \'X-Admin-Token: ' + adminToken + '\' ' +
        '--data-binary \'' + body + '\' ' +
        'http://127.0.0.1:' + port + '/v1/rerank',
    ]);
  } catch (e) {
    die2('打 /v1/rerank 失败：' + String(e.message).slice(0, 400));
  }
  const ms = Date.now() - t0;
  console.log('[device-rerank] ' + c.name + ' ms=' + ms + ' body=' + raw.slice(0, 700));

  if (raw.includes('NoRegisteredModel')) {
    problems.push(c.name + '：端脑仍然说 NoRegisteredModel ⇒ ⇒ 加载面没修好');
    continue;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    die1(c.name + '：回包不是 JSON（原话）：' + raw.slice(0, 700));
  }
  const data = parsed && Array.isArray(parsed.data) ? parsed.data : [];
  if (!data.length) {
    problems.push(c.name + '：回包没有 data（原话）：' + raw.slice(0, 700));
    continue;
  }
  const score = (idx) => {
    const hit = data.find((e) => e.index === idx);
    return hit ? Number(hit.relevance_score) : NaN;
  };
  const scores = [0, 1, 2].map(score);
  console.log('[device-rerank] ' + c.name + ' scores=' + JSON.stringify(scores));

  // ❹ 排序：相关文档排第一
  const top = data[0] && data[0].index;
  if (top !== 0) problems.push(c.name + '：排第一的不是相关文档（top index=' + top + '）');
  // ❺ 分数量级三档
  if (!(scores[0] > 0.9)) problems.push(c.name + '：相关文档分数 ' + scores[0] + ' 不大于 0.9');
  if (!(scores[1] > 0.3 && scores[1] < 0.95))
    problems.push(c.name + '：弱相关文档分数 ' + scores[1] + ' 不在 (0.3, 0.95)（塌了 or 顶满了）');
  if (!(scores[2] < 0.01)) problems.push(c.name + '：无关文档分数 ' + scores[2] + ' 不小于 0.01');
  // ❻ 逐值对照上游
  c.golden.forEach((g, i) => {
    const d = Math.abs(scores[i] - g);
    if (!(d <= TOL))
      problems.push(c.name + '：idx=' + i + ' 设备=' + scores[i] + ' 上游=' + g + ' 差 ' + d + ' 超 ' + TOL);
  });
}

if (problems.length) {
  for (const p of problems) console.error('FAIL：' + p);
  console.error(problems.length + ' 处对不上');
  process.exit(1);
}
console.log('OK：排序对 ＋ 分数量级对 ＋ 逐值对得上上游');
process.exit(0);
