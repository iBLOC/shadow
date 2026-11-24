#!/usr/bin/env node
/**
 * flow 轨迹真相探针 —— 「端脑把一次真跑记成了什么」这一刀的可复跑仪器
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-24 真机取证（手机 → 端脑 → 真轨迹那一族）拿到的三格**判决**：
 *
 *   · `user_input` **有字** ⇒ ⇒ 端脑 `run` 把送进去的 inputs **原样**记成
 *     一个 JSON 字符串（`describe_inputs`）⇒ ⇒ 「端脑吞输入」那一格**已被
 *     推翻**（历史那几行 NULL 是**那几次跑本来就没带 inputs**）；
 *   · **flow 名字零命中** ⇒ ⇒ 轨迹行里**只有** `flow_id`（uuid）⇒ ⇒
 *     「这次跑的是哪条 flow」这件事**在轨迹行里查不到** ⇒ ⇒ 欠账；
 *   · `trajectory` **一列两形状** ⇒ ⇒ fixture 行是**数组**（`[{step,ok}]`），
 *     flow 行是**对象**（含 `output`／`nodeInfo`）⇒ ⇒ 客户端若按单一形状
 *     解析服务端轨迹行 ⇒ ⇒ 必炸。
 *
 * ⚠️ 为什么要有这个探针：上面三格里，**后两格只有「真跑一次」才看得见**
 * ⇒ ⇒ 源码读不出来、夹具写不出来 ⇒ ⇒ 没有这台仪器 ⇒ ⇒ 它们就只是「欠账」，
 * 一轮轮被抄进账本而**永远没有答案** ⇒ ⇒ 探针的作用是**把欠账变成读数**。
 *
 * ## 它判什么（判红的那几条）
 *
 *   T1 `/api/flows` 至少列出一条注册的真 flow（读门）
 *   T2 `POST /api/flows/{id}/run` 回包 `status` **逐字**是 `completed`
 *   T3 一次真跑**落 ≥2 行**轨迹（**每节点一行**：`answer_1` ＋ `__flow_end__`）
 *   T4 新增行的 `user_input` **能 JSON.parse** 且**逐字段等于**送出的 inputs
 *      ⇒ ⇒ 这一格钉「user_input 是真形状，不是空的、也不是散文」
 *   T5 新增行的 `flow_id` **等于**那条 flow 的 id
 *   T6 新增行的 `trajectory` 是**对象**且带 `output`（flow 行形状）
 *
 * ## 它**只报告**、不判红的那两条（⇒ ⇒ 判红要动别的表，本刀不越界）
 *
 *   R1 **flow 名字在轨迹行里零命中** ⇒ ⇒ 已知缺口 ⇒ ⇒ 判红前得先在
 *      `scripts/lib/state-surface-registry.mjs` 的 KNOWN_DEBT 里登记
 *      （那本表**在兄弟在飞面** ⇒ ⇒ 本刀不碰 ⇒ ⇒ 只报告）；
 *   R2 `/api/flows/{id}/executions` **不按 flow_id 过滤**（回的是全部）
 *      ⇒ ⇒ 端脑行为 ⇒ ⇒ 只报告。
 *
 * ## 用法
 *
 *   node scripts/probe-flow-trace-truth.mjs --device 192.168.31.193:42847
 *   node scripts/probe-flow-trace-truth.mjs --device <serial> --port 45669
 *   node scripts/probe-flow-trace-truth.mjs --self-test      # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（设备不在／端脑不通 ⇒ ≠ 没问题）。
 *
 * ⚠️ **钥匙只进内存**：脚本把 `files/shadow.key` / `files/admin.key` 读进
 * 变量就完了 ⇒ ⇒ **不打印、不落盘、不写进报告** ⇒ ⇒ 报告里只有
 * 「拿到了／没拿到」⇒ ⇒ 且**绝不**把钥匙写进日志或账本。
 *
 * ⚠️ **它会真的跑一次 flow** ⇒ ⇒ 是写路径 ⇒ ⇒ 只在**自己那台设备**上跑。
 */

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import http from 'node:http';

const DEFAULT_PORT = 45669;
const PKG = 'com.ibloc.shadow';
const HTTP_TIMEOUT_MS = 8000;
const ADB_TIMEOUT_MS = 15000;

function argOf(name, fallback = null) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) {
    return process.argv[i + 1];
  }
  return fallback;
}

// ── adb ──────────────────────────────────────────────────────────────────────

function adb(device, args, timeout = ADB_TIMEOUT_MS) {
  const r = spawnSync('adb', ['-s', device, ...args], {
    encoding: 'utf8',
    timeout,
    killSignal: 'SIGKILL',
  });
  return {
    code: r.status,
    stdout: (r.stdout ?? '').trim(),
    stderr: (r.stderr ?? '').trim(),
    timedOut: r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGKILL',
  };
}

/** 取设备上的门闩 —— **只回「有没有」**，钥匙本体留在调用方内存里。 */
function readDoorKey(device, relPath) {
  const r = adb(device, ['shell', 'run-as', PKG, 'cat', relPath]);
  if (r.code !== 0) return null;
  const v = r.stdout.trim();
  return v.length > 0 ? v : null;
}

// ── 端脑 HTTP ───────────────────────────────────────────────────────────────

/**
 * 一次端脑请求 —— ⚠️ **用 node:http 而不是 fetch**。
 *
 * ⚠️ 为什么：`fetch`（undici）默认**keep-alive** ⇒ ⇒ 脚本退出时 socket 还挂着
 * ⇒ ⇒ `process.exit()` 撞 libuv 的 `UV_HANDLE_CLOSING` 断言（真机实跑读数：
 * 退出码 3221226505）⇒ ⇒ **「跑完了但退出码不可信」** ⇒ ⇒ node:http 默认
 * 不 keep-alive ⇒ ⇒ 退出干净。
 */
function call(port, path, { method = 'GET', shadowKey = null, adminToken = null, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (shadowKey) headers['X-Shadow-Key'] = shadowKey;
    if (adminToken) headers['X-Admin-Token'] = adminToken;
    const payload = body === null ? null : JSON.stringify(body);
    if (payload !== null) headers['Content-Length'] = Buffer.byteLength(payload);
    const req = http.request(
      { host: '127.0.0.1', port, path, method, headers, timeout: HTTP_TIMEOUT_MS },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { text += c; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(text); } catch { json = null; }
          resolve({ status: res.statusCode, json, text });
        });
      },
    );
    req.on('timeout', () => { req.destroy(new Error('timeout ' + HTTP_TIMEOUT_MS + 'ms')); });
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

// ── 判据（纯函数 ⇒ 自检能用夹具钉） ──────────────────────────────────────────

/**
 * @param {object} p
 * @param {object|null} p.flow         端脑列出的那条 flow（{id,name,…}）
 * @param {object} p.inputs             送进去的 inputs
 * @param {object|null} p.runJson       run 回包
 * @param {string[]} p.beforeIds        跑之前的轨迹行 id
 * @param {object[]} p.after            跑之后的轨迹行
 * @returns {{checks: {id:string,ok:boolean,note:string}[], reports: {id:string,note:string}[]}}
 */
/**
 * **端脑的 `describe_inputs` 口径**（`telencephalon/src/flow/tracer/inputs.rs`）——
 * 探针**照抄**它 ⇒ ⇒ 否则会把「一种合法形状」当成唯一形状 ⇒ ⇒ 真机必红。
 *
 * · 字符串 ⇒ ⇒ 原样；对象 ⇒ ⇒ **单键取那个值** ／ **多键压成一行 JSON**（空 ⇒ 没有）；
 * · 数组／数字／布尔 ⇒ ⇒ 压成一行 JSON。
 */
export function normalizeInputs(inputs) {
  if (typeof inputs === 'string') return inputs.trim() === '' ? null : inputs;
  if (inputs === null || inputs === undefined) return null;
  if (Array.isArray(inputs)) return JSON.stringify(inputs);
  if (typeof inputs === 'number' || typeof inputs === 'boolean') return String(inputs);
  const keys = Object.keys(inputs);
  if (keys.length === 0) return null;
  if (keys.length === 1) {
    const v = inputs[keys[0]];
    if (typeof v === 'string') return v.trim() === '' ? null : v;
    if (v === null || v === undefined) return null;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return JSON.stringify(v);
  }
  return JSON.stringify(inputs);
}
export function judge({ flow, inputs, runJson, beforeIds, after }) {
  const checks = [];
  const reports = [];
  const before = new Set(beforeIds ?? []);
  const added = (after ?? []).filter((r) => !before.has(r.id));

  // T1 —— 至少一条注册的真 flow
  checks.push({
    id: 'T1',
    ok: !!flow && typeof flow.id === 'string' && flow.id.length > 0,
    note: flow ? `flow=${flow.name} id=${flow.id}` : 'GET /api/flows 没列出可用 flow',
  });

  // T2 —— run 回包逐字 completed
  const status = runJson?.status;
  checks.push({
    id: 'T2',
    ok: status === 'completed',
    note: `run.status=${JSON.stringify(status ?? null)}`,
  });

  // T3 —— 一次真跑落 ≥2 行（每节点一行）
  checks.push({
    id: 'T3',
    ok: added.length >= 2,
    note: `新增轨迹行 ${added.length} 行（期望 ≥2：每节点一行）`,
  });

  // T4 —— user_input **逐字等于端脑口径的归一化值**
  //   （⚠️ 口径抄 `telencephalon/src/flow/tracer/inputs.rs::describe_inputs`：
  //    单键对象 ⇒ 取那个值 ／ 多键对象 ⇒ 压一行 JSON ⇒ ⇒ **两种都是合法形状**
  //    ⇒ ⇒ 判据不许把其中一种当唯一 ⇒ ⇒ 否则真机必红 —— 这一刀真撞过：
  //    探针送单键 inputs ⇒ 端脑记的是**裸值** ⇒ ⇒ 旧判据（要求能 JSON.parse）红。）
  const expected = normalizeInputs(inputs);
  const uiRows = added.filter((r) => typeof r.user_input === 'string' && r.user_input.length > 0);
  let t4ok = added.length > 0 && uiRows.length === added.length;
  let t4note = `新增行里带 user_input 的 ${uiRows.length}/${added.length} 行`;
  if (expected === null) {
    t4ok = false;
    t4note = `送出的 inputs 按端脑口径是「没有」⇒ ⇒ 期望 user_input 为空`;
  } else if (uiRows.length > 0) {
    const first = uiRows[0];
    const allMatch = uiRows.every((r) => r.user_input === expected);
    const shape = expected.trim().startsWith('{') ? '多键 JSON 形状' : '单键裸值形状';
    t4ok = t4ok && allMatch;
    t4note = allMatch
      ? `user_input 逐字等于端脑口径的归一化值（${shape}，${uiRows.length}/${added.length} 行）；回显原文 = ${first.user_input}`
      : `user_input 与端脑口径的归一化值不一致：期望 ${expected} ／ 实得 ${first.user_input.slice(0, 80)}`;
  }
  checks.push({ id: 'T4', ok: t4ok, note: t4note });

  // T5 —— flow_id 对得上
  const ids = new Set(added.map((r) => r.flow_id));
  const t5ok = !!flow && added.length > 0 && [...ids].every((v) => v === flow.id);
  checks.push({
    id: 'T5',
    ok: t5ok,
    note: `新增行的 flow_id=${[...ids].join(',') || '（无）'}（期望 ${flow?.id ?? '—'}）`,
  });

  // T6 —— flow 行的 trajectory 是对象且带 output
  const flowRows = added.filter((r) => r.trajectory && typeof r.trajectory === 'object' && !Array.isArray(r.trajectory));
  const withOutput = flowRows.filter((r) => r.trajectory.output !== undefined);
  const t6ok = added.length > 0 && flowRows.length === added.length && withOutput.length === added.length;
  checks.push({
    id: 'T6',
    ok: t6ok,
    note: `新增行里 trajectory 是对象且带 output 的 ${withOutput.length}/${added.length} 行`,
  });

  // R1 —— flow 名字零命中（**只报告**）
  const blob = JSON.stringify(added);
  const nameHit = !!flow && flow.name && blob.includes(flow.name);
  reports.push({
    id: 'R1',
    note: nameHit
      ? `flow 名字「${flow.name}」在新增轨迹行里**命中**了（缺口已补？）`
      : `flow 名字「${flow?.name ?? '—'}」在新增轨迹行里**零命中** ⇒ ⇒ 「这次跑的是哪条 flow」在轨迹行里查不到（已知缺口 ⇒ ⇒ 判红前先登记 KNOWN_DEBT）`,
  });

  // R2 —— executions 不过滤 flow_id（**只报告**）
  reports.push({
    id: 'R2',
    note: '（`/api/flows/{id}/executions` 是否按 flow_id 过滤 —— 见脚本实跑段落的实测值）',
  });

  // 双形状提示（**只报告**）：fixture 行是数组、flow 行是对象
  const arrays = (after ?? []).filter((r) => Array.isArray(r.trajectory)).length;
  const objects = (after ?? []).filter((r) => r.trajectory && typeof r.trajectory === 'object' && !Array.isArray(r.trajectory)).length;
  reports.push({
    id: 'R3',
    note: `trajectory 一列两形状：数组 ${arrays} 行 ／ 对象 ${objects} 行 ⇒ ⇒ 客户端按单一形状解析必炸`,
  });

  return { checks, reports };
}

function render({ checks, reports }) {
  const lines = [];
  for (const c of checks) {
    lines.push(`${c.ok ? '✔' : '✘'} ${c.id} ${c.note}`);
  }
  for (const r of reports) {
    lines.push(`· ${r.id} （只报告）${r.note}`);
  }
  const red = checks.filter((c) => !c.ok).length;
  lines.push(`—— ${checks.length - red} 过 / ${red} 红（另有 ${reports.length} 条只报告）`);
  return lines.join('\n');
}

// ── 自检（夹具 ⇒ 尺子要自证它真的在钉东西） ────────────────────────────────

function selfTest() {
  const flow = { id: '11111111-2222-4333-8444-555555555555', name: 'device_echo_flow' };
  const inputs = { message: 'probe-self-test' };
  const base = {
    flow,
    inputs,
    runJson: { status: 'completed' },
    beforeIds: [],
    after: [
      {
        id: 'r1',
        flow_id: flow.id,
        user_input: inputs.message,
        trajectory: { output: { message: 'probe-self-test' }, nodeInfo: { path: 'answer_1' } },
      },
      {
        id: 'r2',
        flow_id: flow.id,
        user_input: inputs.message,
        trajectory: { output: { message: 'probe-self-test' }, nodeInfo: { path: '__flow_end__' } },
      },
    ],
  };

  const good = judge(base);
  const goodRed = good.checks.filter((c) => !c.ok);
  if (goodRed.length !== 0) {
    console.error('自检失败：好夹具不该红 —— ' + goodRed.map((c) => c.id).join(','));
    return 1;
  }

  // 负控 ① —— user_input 是散文（不是 JSON）⇒ ⇒ T4 必须**恰好红 1**
  const badText = judge({
    ...base,
    after: base.after.map((r) => ({ ...r, user_input: '真机带输入跑一次 · hello' })),
  });
  const badTextRed = badText.checks.filter((c) => !c.ok).map((c) => c.id);
  if (badTextRed.length !== 1 || badTextRed[0] !== 'T4') {
    console.error(`自检失败：user_input 非 JSON 时应当恰好红 T4 一条 —— 实际 ${badTextRed.join(',') || '（零红）'}`);
    return 1;
  }

  // 负控 ② —— 只落一行（每节点一行那一格破了）⇒ ⇒ T3 恰好红 1
  const oneRow = judge({ ...base, after: [base.after[0]] });
  const oneRowRed = oneRow.checks.filter((c) => !c.ok).map((c) => c.id);
  if (oneRowRed.length !== 1 || oneRowRed[0] !== 'T3') {
    console.error(`自检失败：只落一行时应当恰好红 T3 一条 —— 实际 ${oneRowRed.join(',') || '（零红）'}`);
    return 1;
  }

  // 负控 ③ —— flow_id 对不上 ⇒ ⇒ T5 恰好红 1
  const wrongId = judge({
    ...base,
    after: base.after.map((r) => ({ ...r, flow_id: '00000000-0000-0000-0000-000000000009' })),
  });
  const wrongIdRed = wrongId.checks.filter((c) => !c.ok).map((c) => c.id);
  if (wrongIdRed.length !== 1 || wrongIdRed[0] !== 'T5') {
    console.error(`自检失败：flow_id 对不上时应当恰好红 T5 一条 —— 实际 ${wrongIdRed.join(',') || '（零红）'}`);
    return 1;
  }

  // 负控 ④ —— **多键 inputs ⇒ 口径是「一行 JSON」** ⇒ ⇒ 散文要红 1，正确 JSON 要绿
  const multiInputs = { topic: 'probe', message: 'multi' };
  const multiBase = {
    ...base,
    inputs: multiInputs,
    after: base.after.map((r) => ({ ...r, user_input: JSON.stringify(multiInputs) })),
  };
  const multiGood = judge(multiBase);
  if (multiGood.checks.filter((c) => !c.ok).length !== 0) {
    console.error('自检失败：多键 inputs 的好夹具不该红');
    return 1;
  }
  const multiBad = judge({
    ...multiBase,
    after: base.after.map((r) => ({ ...r, user_input: '散文不是 JSON' })),
  });
  const multiBadRed = multiBad.checks.filter((c) => !c.ok).map((c) => c.id);
  if (multiBadRed.length !== 1 || multiBadRed[0] !== 'T4') {
    console.error(`自检失败：多键 inputs 给散文时应当恰好红 T4 一条 —— 实际 ${multiBadRed.join(',') || '（零红）'}`);
    return 1;
  }

  console.log('自检：6/6（2 个好夹具全绿 ＋ 4 条负控各自恰好红 1）');
  return 0;
}

// ── 实跑 ────────────────────────────────────────────────────────────────────

async function probe() {
  const device = argOf('device');
  const port = Number(argOf('port', String(DEFAULT_PORT)));
  const wantFlow = argOf('flow', null);

  if (!device) {
    console.error('✘ 判不了：没给 --device（真机探针要一台自己那台设备）');
    return 2;
  }

  const devs = adb('devices', ['devices'], 20000);
  if (devs.stdout && !devs.stdout.includes(device)) {
    console.error(`✘ 判不了：设备 ${device} 不在 adb 列表里`);
    return 2;
  }

  const shadowKey = readDoorKey(device, 'files/shadow.key');
  const adminToken = readDoorKey(device, 'files/admin.key');
  if (!shadowKey) {
    console.error('✘ 判不了：设备上取不到 files/shadow.key（App 没起？包名不对？）');
    return 2;
  }
  console.log(`· 门闩：影子锁 ${shadowKey ? '已拿到' : '没有'} ／ admin token ${adminToken ? '已拿到' : '没有'}`);

  const fwd = adb(device, ['forward', `tcp:${port}`, `tcp:${port}`], 20000);
  if (fwd.code !== 0) {
    console.error(`✘ 判不了：端口转发失败 —— ${fwd.stderr || fwd.stdout}`);
    return 2;
  }

  let flows;
  try {
    flows = await call(port, '/api/flows', { shadowKey });
  } catch (e) {
    console.error(`✘ 判不了：端脑读面不通（${e?.message ?? e}）`);
    return 2;
  }
  if (flows.status !== 200 || !Array.isArray(flows.json)) {
    console.error(`✘ 判不了：GET /api/flows → ${flows.status} ${flows.text.slice(0, 120)}`);
    return 2;
  }
  const list = flows.json.map((e) => (e && e.flow ? e.flow : e)).filter((e) => e && e.id);
  console.log(`· 端脑注册了 ${list.length} 条 flow`);
  if (list.length === 0) {
    console.error('✘ 判不了：端脑没注册任何 flow（探针没法跑）');
    return 2;
  }
  const flow = wantFlow ? list.find((f) => f.name === wantFlow) ?? list[0] : list[0];
  console.log(`· 选中 flow：${flow.name}（${flow.id}）`);

  let before;
  try {
    before = await call(port, '/api/flows/traces?limit=200', { shadowKey });
  } catch (e) {
    console.error(`✘ 判不了：轨迹读面不通（${e?.message ?? e}）`);
    return 2;
  }
  const beforeRows = Array.isArray(before.json) ? before.json : [];
  const beforeIds = beforeRows.map((r) => r.id).filter(Boolean);
  console.log(`· 跑之前：${beforeRows.length} 行轨迹`);

  const inputs = { message: `probe-flow-trace-truth · ${new Date().toISOString()}` };
  let run;
  try {
    run = await call(port, `/api/flows/${encodeURIComponent(flow.id)}/run`, {
      method: 'POST',
      shadowKey,
      adminToken,
      body: { inputs },
    });
  } catch (e) {
    console.error(`✘ 判不了：run 请求没回来（${e?.message ?? e}）`);
    return 2;
  }
  console.log(`· run → ${run.status}`);
  if (run.status !== 200) {
    console.error(`✘ 红：run 回包 ${run.status} —— ${run.text.slice(0, 200)}`);
    return 1;
  }

  let after;
  try {
    after = await call(port, '/api/flows/traces?limit=200', { shadowKey });
  } catch (e) {
    console.error(`✘ 判不了：跑完读不到轨迹（${e?.message ?? e}）`);
    return 2;
  }
  const afterRows = Array.isArray(after.json) ? after.json : [];

  // R2 的实测值：executions 是否按 flow_id 过滤
  try {
    const ex = await call(port, `/api/flows/${encodeURIComponent(flow.id)}/executions`, { shadowKey });
    const exRows = Array.isArray(ex.json) ? ex.json : [];
    const other = exRows.filter((r) => r.flow_id && r.flow_id !== flow.id).length;
    console.log(`· R2 实测：/api/flows/{id}/executions 回 ${exRows.length} 行，其中 ${other} 行属于别的 flow ⇒ ⇒ ${other > 0 ? '不过滤' : '过滤了'}`);
  } catch {
    console.log('· R2 实测：executions 读不通（不判）');
  }

  const beforeSet = new Set(beforeIds);
  const addedRows = afterRows.filter((r) => !beforeSet.has(r.id));
  console.log(`· 轨迹行数：跑之前 ${beforeRows.length} 行 ⇒ 跑之后 ${afterRows.length} 行（新增 ${addedRows.length} 行）`);
  for (const r of addedRows) {
    const nodeId = r.trajectory && typeof r.trajectory === "object" && !Array.isArray(r.trajectory) ? (r.trajectory.node_id ?? r.trajectory.nodeInfo?.path) : "(数组形状)";
    console.log(`  · 新增行 created_at=${r.created_at} flow_id=${r.flow_id} node=${nodeId}`);
    console.log(`    user_input 回显 = ${r.user_input}`);
    console.log(`    trajectory 形状 = ${Array.isArray(r.trajectory) ? "数组" : "对象"} ／ output = ${JSON.stringify(r.trajectory?.output ?? null)}`);
  }
  const verdict = judge({ flow, inputs, runJson: run.json, beforeIds, after: afterRows });
  const reportPath = argOf("report", null);
  if (reportPath) {
    const report = {
      device,
      port,
      flow: { id: flow.id, name: flow.name },
      inputs,
      runStatus: run.status,
      runOutcome: run.json?.status ?? null,
      tracesBefore: beforeRows.length,
      tracesAfter: afterRows.length,
      addedRows: addedRows.map((r) => ({
        id: r.id,
        created_at: r.created_at,
        flow_id: r.flow_id,
        user_input: r.user_input,
        trajectoryShape: Array.isArray(r.trajectory) ? "array" : "object",
        output: r.trajectory?.output ?? null,
        node_id: r.trajectory?.node_id ?? r.trajectory?.nodeInfo?.path ?? null,
      })),
      checks: verdict.checks,
      reports: verdict.reports,
    };
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(`· 报告已落盘：${reportPath}`);
  }
  console.log(render(verdict));
  const red = verdict.checks.filter((c) => !c.ok).length;
  return red === 0 ? 0 : 1;
}

// ── 入口 ────────────────────────────────────────────────────────────────────

const isSelfTest = process.argv.includes('--self-test');
const code = isSelfTest ? selfTest() : await probe();
// ⚠️ **不许** `process.exit(code)` ⇒ ⇒ undici/fetch 的 keep-alive socket 还挂着
// ⇒ ⇒ libuv 撞 `UV_HANDLE_CLOSING` 断言（真机实跑读数：退出码 3221226505）
// ⇒ ⇒ 「跑完了但退出码不可信」⇒ ⇒ 用 exitCode 让事件循环自然收尾。
process.exitCode = code;