#!/usr/bin/env node
// Recommend the best model per device, and a fleet-wide recommendation.
//
// Input : one or more device-model-profile JSON files (schema
//         shadow.device-model-profile/1, see
//         docs/superpowers/architecture/device-model-profile.schema.json)
// Output: a Markdown report on stdout.
//
//   node scripts/recommend-model.mjs <profile.json> [<profile.json> ...]
//   node scripts/recommend-model.mjs --dir <dir-with-profiles>
//   node scripts/recommend-model.mjs --self-test
//
// ── What this recommends, and what it does NOT ────────────────────────────
// The recommendation is computed from MEASURED throughput and model size.
// It says nothing about answer quality: no profile carries a quality score,
// so a faster smaller model is not necessarily a better model. The report
// states that limit on every table instead of implying a quality ranking.
//
// Failed runs are printed, never dropped: a backend that cannot start (QNN on
// a retail phone) must stay visible, otherwise the table would read as if
// that path had never been tried.

import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = 'shadow.device-model-profile/1';

function fail(msg) {
  console.error(`recommend-model: ${msg}`);
  process.exit(2);
}

function loadProfile(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    fail(`cannot read ${file}: ${e.message}`);
  }
  let p;
  try {
    p = JSON.parse(raw);
  } catch (e) {
    fail(`${file} is not valid JSON: ${e.message}`);
  }
  if (p.schema !== SCHEMA) {
    fail(`${file}: schema is ${p.schema}, expected ${SCHEMA}`);
  }
  if (!p.device || !Array.isArray(p.models)) {
    fail(`${file}: missing device{} or models[]`);
  }
  p.__file = file;
  return p;
}

function collectProfiles(args) {
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir') {
      const dir = args[++i];
      if (!dir || !fs.existsSync(dir)) fail(`--dir ${dir} does not exist`);
      for (const name of fs.readdirSync(dir).sort()) {
        if (name.endsWith('.json')) files.push(path.join(dir, name));
      }
    } else if (args[i].endsWith('.json')) {
      files.push(args[i]);
    } else {
      fail(`unexpected argument: ${args[i]}`);
    }
  }
  if (files.length === 0) fail('no profile files given (use --self-test to see the expected shape)');
  return files.map(loadProfile);
}

// A model is "usable" on a device if at least one backend produced a timed
// run with a decode rate. Everything else is reported but not recommended.
function bestRun(model) {
  const timed = (model.runs || []).filter(
    (r) => r.ok && typeof r.decode_tok_per_s === 'number' && r.decode_tok_per_s > 0,
  );
  if (timed.length === 0) return null;
  return timed.reduce((a, b) => (b.decode_tok_per_s > a.decode_tok_per_s ? b : a));
}

function deviceRows(profile) {
  const rows = [];
  for (const m of profile.models || []) {
    const best = bestRun(m);
    rows.push({
      id: m.id,
      format: m.format,
      sizeMb: m.size_mb,
      paramsB: m.params_b,
      quant: m.quant,
      best,
      backends: (m.runs || []).map((r) => ({
        backend: r.backend,
        ok: !!r.ok,
        decode: r.decode_tok_per_s ?? null,
        prefill: r.prefill_tok_per_s ?? null,
        load: r.load_ms ?? null,
        rss: r.peak_rss_mb ?? null,
        error: r.error ?? null,
      })),
    });
  }
  rows.sort((a, b) => (b.best?.decode_tok_per_s ?? -1) - (a.best?.decode_tok_per_s ?? -1));
  return rows;
}

function fmt(v, digits = 1) {
  if (v === null || v === undefined) return '-';
  if (typeof v !== 'number') return String(v);
  return v.toFixed(digits);
}

function render(profiles) {
  const out = [];
  out.push('# 设备 × 模型 评估与推荐');
  out.push('');
  out.push(`生成时间：${new Date().toISOString()}`);
  out.push('');
  out.push('> **口径**：本报告的排序只用**实测吞吐**与**模型体积**。');
  out.push('> 画像里没有质量分 ⇒ 「更快/更小」**不等于**「更好」。');
  out.push('> 失败的运行也列在表里（QNN 那类「起不来」的后端必须看得见）。');
  out.push('');

  // ---- per device -------------------------------------------------------
  for (const p of profiles) {
    const d = p.device;
    out.push(`## ${d.model || d.id}${d.brand ? ` (${d.brand})` : ''} · ${d.soc || '未知 SoC'}`);
    out.push('');
    const meta = [`设备 id: \`${d.id}\``];
    if (d.ram_mb) meta.push(`RAM ${d.ram_mb} MiB`);
    if (d.abi) meta.push(`ABI ${d.abi}`);
    if (p.captured_at) meta.push(`采集于 ${p.captured_at}`);
    out.push(meta.join(' · '));
    out.push('');

    // backends that could not even start
    const dead = Object.entries(p.backends || {}).filter(([, v]) => v && v.available === false);
    if (dead.length > 0) {
      out.push('**起不来的后端**（这是「失败长得像成功」的那一族，必须看得见）：');
      for (const [name, v] of dead) {
        out.push(`- \`${name}\` —— ${v.detail || 'no detail'}`);
      }
      out.push('');
    }

    const rows = deviceRows(p);
    if (rows.length === 0) {
      out.push('（这台设备上没有可评估的模型）');
      out.push('');
      continue;
    }

    out.push('| 模型 | 格式 | 体积 | 最快后端 | 解码 tok/s | 首 token ms | 峰值 RSS MB |');
    out.push('|---|---|---|---|---|---|---|');
    for (const r of rows) {
      if (!r.best) {
        out.push(`| ${r.id} | ${r.format} | ${fmt(r.sizeMb, 0)} MB | — | — | — | — |`);
        continue;
      }
      out.push(
        `| ${r.id} | ${r.format} | ${fmt(r.sizeMb, 0)} MB | \`${r.best.backend}\` | ${fmt(r.best.decode_tok_per_s)} | ${fmt(r.best.first_token_ms, 0)} | ${fmt(r.best.peak_rss_mb, 0)} |`,
      );
    }
    out.push('');

    // per-backend detail
    out.push('<details><summary>逐后端明细（含失败）</summary>');
    out.push('');
    out.push('| 模型 | 后端 | 结果 | 解码 tok/s | 预填充 tok/s | 载入 ms | 错误 |');
    out.push('|---|---|---|---|---|---|---|');
    for (const r of rows) {
      for (const b of r.backends) {
        out.push(
          `| ${r.id} | \`${b.backend}\` | ${b.ok ? 'OK' : 'FAIL'} | ${fmt(b.decode)} | ${fmt(b.prefill)} | ${fmt(b.load, 0)} | ${b.error ? b.error.replace(/\|/g, '\\|') : '-'} |`,
        );
      }
    }
    out.push('');
    out.push('</details>');
    out.push('');

    const winner = rows.find((r) => r.best);
    if (winner) {
      out.push(
        `**这台设备的最优模型：\`${winner.id}\`**（\`${winner.best.backend}\`，${fmt(winner.best.decode_tok_per_s)} tok/s，${fmt(winner.sizeMb, 0)} MB）`,
      );
    } else {
      out.push('**这台设备没有跑通的模型**（每个后端都失败 —— 错误见上表）');
    }
    out.push('');
  }

  // ---- fleet wide -------------------------------------------------------
  out.push('## 跨设备推荐');
  out.push('');

  const modelIds = new Set();
  for (const p of profiles) for (const m of p.models || []) modelIds.add(m.id);

  const fleet = [];
  for (const id of [...modelIds].sort()) {
    const perDevice = [];
    for (const p of profiles) {
      const m = (p.models || []).find((x) => x.id === id);
      if (!m) continue;
      const best = bestRun(m);
      perDevice.push({ device: p.device.model || p.device.id, decode: best?.decode_tok_per_s ?? null, backend: best?.backend ?? null, sizeMb: m.size_mb });
    }
    const timed = perDevice.filter((x) => x.decode !== null);
    fleet.push({
      id,
      covered: perDevice.length,
      timed: timed.length,
      devices: perDevice,
      minDecode: timed.length ? Math.min(...timed.map((x) => x.decode)) : null,
      maxDecode: timed.length ? Math.max(...timed.map((x) => x.decode)) : null,
      sizeMb: perDevice[0]?.sizeMb ?? null,
    });
  }
  fleet.sort((a, b) => (b.timed - a.timed) || ((b.minDecode ?? 0) - (a.minDecode ?? 0)));

  out.push('| 模型 | 跑通的设备数 | 覆盖设备数 | 最慢设备 tok/s | 最快设备 tok/s | 体积 |');
  out.push('|---|---|---|---|---|---|');
  for (const f of fleet) {
    out.push(
      `| ${f.id} | ${f.timed} | ${f.covered} | ${fmt(f.minDecode)} | ${fmt(f.maxDecode)} | ${fmt(f.sizeMb, 0)} MB |`,
    );
  }
  out.push('');

  const widest = fleet.find((f) => f.timed > 0);
  const fastest = fleet
    .filter((f) => f.timed > 0)
    .sort((a, b) => (b.maxDecode ?? 0) - (a.maxDecode ?? 0))[0];
  const smallest = fleet
    .filter((f) => f.timed > 0)
    .sort((a, b) => (a.sizeMb ?? Infinity) - (b.sizeMb ?? Infinity))[0];

  if (widest) {
    out.push(`- **通用首选**：\`${widest.id}\`（${widest.timed}/${widest.covered} 台设备跑通，最慢也有 ${fmt(widest.minDecode)} tok/s）`);
  }
  if (fastest) {
    out.push(`- **单台最快**：\`${fastest.id}\`（最快 ${fmt(fastest.maxDecode)} tok/s，出现在 ${fastest.devices.filter((x) => x.decode === fastest.maxDecode).map((x) => x.device).join('、')}）`);
  }
  if (smallest) {
    out.push(`- **体积优先**：\`${smallest.id}\`（${fmt(smallest.sizeMb, 0)} MB，${fmt(smallest.minDecode)} tok/s）`);
  }
  out.push('');
  out.push('> 再提醒一次：**这些是速度与体积的推荐，不是质量排名**。');
  out.push('> 要做质量排序，得给画像补一个质量分（例如同一组提示词上的困惑度或人工评分）。');
  out.push('');
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// self test: synthetic profiles, assert the report picks the right winners.
// ---------------------------------------------------------------------------
function selfTest() {
  const mk = (device, models) => ({ schema: SCHEMA, device, models });
  const p1 = mk(
    { id: 'dev-a', model: 'PHONE_A', soc: 'SM8350', abi: 'arm64-v8a', ram_mb: 8000 },
    [
      { id: 'fast', format: 'mnn', size_mb: 700, runs: [{ backend: 'cpu', ok: true, decode_tok_per_s: 45, load_ms: 800 }] },
      { id: 'slow', format: 'mnn', size_mb: 2000, runs: [{ backend: 'cpu', ok: true, decode_tok_per_s: 12, load_ms: 3000 }] },
      { id: 'broken', format: 'mnn', size_mb: 900, runs: [{ backend: 'qnn', ok: false, error: 'error 14001' }] },
    ],
  );
  const p2 = mk(
    { id: 'dev-b', model: 'PHONE_B', soc: 'SM8550', abi: 'arm64-v8a', ram_mb: 12000 },
    [
      { id: 'fast', format: 'mnn', size_mb: 700, runs: [{ backend: 'cpu', ok: true, decode_tok_per_s: 70, load_ms: 700 }] },
      { id: 'slow', format: 'mnn', size_mb: 2000, runs: [{ backend: 'cpu', ok: true, decode_tok_per_s: 20, load_ms: 2500 }] },
    ],
  );
  const report = render([p1, p2]);
  const checks = [
    ['per-device winner on A', report.includes('PHONE_A') && /PHONE_A[\s\S]*?最优模型：`fast`/.test(report)],
    ['per-device winner on B', /PHONE_B[\s\S]*?最优模型：`fast`/.test(report)],
    ['fleet-wide picks fast', report.includes('通用首选**：`fast`')],
    ['failed run stays visible', report.includes('14001')],
    ['smallest is listed', report.includes('体积优先')],
    ['quality caveat present', report.includes('不是质量排名')],
  ];
  let bad = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
    if (!ok) bad++;
  }
  // the "broken" model must never be recommended
  if (/最优模型：`broken`/.test(report)) {
    console.log('FAIL  broken model must never be the winner');
    bad++;
  } else {
    console.log('PASS  broken model never recommended');
  }
  console.log(bad === 0 ? '\nself-test: OK' : `\nself-test: ${bad} failure(s)`);
  process.exit(bad === 0 ? 0 : 1);
}

const argv = process.argv.slice(2);
if (argv.includes('--self-test')) {
  selfTest();
} else if (argv.length === 0) {
  fail('usage: node scripts/recommend-model.mjs <profile.json>... | --dir <dir> | --self-test');
} else {
  console.log(render(collectProfiles(argv)));
}
