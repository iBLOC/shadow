#!/usr/bin/env node
/**
 * 失败面探针 (2026-11-24) —— 「失败长得像成功」那一族的真机读数。
 *
 * 同一个操作（点某条 flow 跑一下）在端脑不同状态下有**三个结局**，
 * 而界面长得几乎一样：
 *   1. 端脑有同名 flow            => 跑对，界面「运行完成」。
 *   2. 端脑没有同名、但还有别的 flow => 静默跑别的，界面**也**是「运行完成」，
 *      零提示、零错误 —— 只有端脑轨迹里 flow_id != 用户点的那条才看得出来。
 *   3. 端脑一条 flow 都没有        => 抛 flow not found，界面 SnackBar「Run failed: …」，
 *      约 4 秒后无影无踪，而端脑轨迹**零增长** ⇒ ⇒ 事后连查都查不到。
 *
 * 机制链（每一环都钉到源码）：
 *   - 端脑 GET /api/flows?name=X **忽略 name 参数**（实测 ?name=zzz_no_such 仍回全量）
 *     ⇒ 客户端拿到的是**全量**列表，不是过滤后的。
 *   - 客户端 _resolveFlowIdByName：firstWhere((f) => f.name == name, orElse: () => flows.first)
 *     ⇒ 名字不在就**静默取第一条**。
 *   - 轨迹行**只存 flow_id，不存 flow 名字** ⇒ ⇒ 按名字检索轨迹必然零命中。
 *
 * 判据（真机行为级）：
 *   F1 失败提示**出现过**（逐字文本）。
 *   F2 失败提示**会消失**（出现之后仍有样本取不到它）。
 *   F3 端脑轨迹**零增长**（失败那一侧不留痕）。
 *   S1 静默面：界面显示「运行完成」且**没有任何失败提示**。
 *   S2 静默面：新增轨迹行的 flow_id **!= 用户点的那条**。
 *
 * 用法：
 *   node scripts/probe-flow-failure-surface.mjs --self-test
 *   node scripts/probe-flow-failure-surface.mjs --device <adb-serial> [--port <port>]
 *        [--report artifacts/ia-verify/flow-failure-surface-report.json]
 *
 * 本探针会**临时删掉端脑上的 flow**（为了制造失败面/静默面两个局面）
 *   ⇒ ⇒ 删前逐条备份到设备本地 /data/local/tmp/，finally 里**必定复原**
 *   ⇒ ⇒ 幂等：开机先复原（上一次崩了也能救回来）。
 * 钥匙只进内存（X-Shadow-Key / X-Admin-Token）⇒ ⇒ **绝不落报告、绝不落账本**。
 */

import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PKG = 'com.ibloc.shadow';
const Q = String.fromCharCode(34);
const TMP = '/data/local/tmp';

function argOf(name, dflt) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt;
}

function sh(dev, cmd) {
  return execFileSync('adb', ['-s', dev, 'shell', cmd], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function shSafe(dev, cmd) {
  try { return sh(dev, cmd); } catch (e) { return ''; }
}

function decodeEntities(s) {
  return String(s)
    .replace(/&#10;/g, '\n')
    .replace(/&quot;/g, Q)
    .replace(/&apos;/g, ' + String.fromCharCode(39) + ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function dumpTree(dev) {
  return shSafe(dev, 'uiautomator dump /sdcard/fs_probe.xml >/dev/null 2>&1; cat /sdcard/fs_probe.xml');
}

function parseNodes(xml) {
  const out = [];
  const re = /<node\s+([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const a = m[1];
    const pick = (n) => {
      const mm = new RegExp(n + '=' + Q + '([^' + Q + ']*)' + Q).exec(a);
      return mm ? decodeEntities(mm[1]) : '';
    };
    out.push({
      cls: pick('class'),
      desc: pick('content-desc'),
      text: pick('text'),
      bounds: pick('bounds'),
    });
  }
  return out;
}

function center(bounds) {
  const m = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(bounds || '');
  if (!m) return null;
  return {
    x: Math.round((Number(m[1]) + Number(m[3])) / 2),
    y: Math.round((Number(m[2]) + Number(m[4])) / 2),
  };
}

function findNode(nodes, pred) {
  for (const n of nodes) { if (pred(n)) return n; }
  return null;
}

function tapNode(dev, node) {
  const c = center(node.bounds);
  if (!c) return false;
  shSafe(dev, 'input tap ' + c.x + ' ' + c.y);
  return true;
}

function httpReq(opts) {
  return new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1',
      port: opts.port,
      path: opts.path,
      method: opts.method || 'GET',
      headers: opts.headers || {},
      agent: false,
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, text: body }));
    });
    req.on('error', (e) => resolve({ status: 0, text: String(e && e.message) }));
    req.setTimeout(6000, () => { req.destroy(); resolve({ status: 0, text: 'timeout' }); });
    req.end();
  });
}

async function httpJson(opts) {
  const r = await httpReq(opts);
  let json = null;
  try { json = JSON.parse(r.text); } catch (e) { json = null; }
  return { status: r.status, text: r.text, json };
}

// ============ 自检（判据自证：夹具会红） ============

function selfTest() {
  const cases = [];
  const okFail = [
    { t_ms: 1200, failed: true, failed_text: 'Run failed: boom', completed: false },
    { t_ms: 2400, failed: true, failed_text: 'Run failed: boom', completed: false },
    { t_ms: 3600, failed: false, failed_text: '', completed: false },
  ];
  const j1 = judgeFailure(okFail, 23, 23);
  cases.push({ name: 'F1 提示出现过', got: j1.F1_failed_shown, want: true });
  cases.push({ name: 'F2 提示会消失', got: j1.F2_failed_disappears, want: true });
  cases.push({ name: 'F3 端脑零痕迹', got: j1.F3_zero_trace_growth, want: true });
  const neverGone = [okFail[0], okFail[1], { t_ms: 3600, failed: true, failed_text: 'x', completed: false }];
  cases.push({ name: 'F2 负控（一直不消失 ⇒ 红）', got: judgeFailure(neverGone, 1, 1).F2_failed_disappears, want: false });
  cases.push({ name: 'F3 负控（轨迹增长 ⇒ 红）', got: judgeFailure(okFail, 23, 25).F3_zero_trace_growth, want: false });
  // 静默面：**修复后**必须「静默消失」⇒ ⇒ 判据是「不许有静默成功」「不许跑别的 flow」。
  const silentObserved = [{ t_ms: 1200, failed: false, failed_text: '', completed: true }];
  const jsOld = judgeSilent(silentObserved, 23, 25, 'id-A', [{ flow_id: 'id-B' }]);
  cases.push({ name: 'S1 静默已消失（说完成、无失败 ⇒ 红）', got: jsOld.S1_no_silent_success, want: false });
  cases.push({ name: 'S2 没有跑别的 flow（跑了 id-B ⇒ 红）', got: jsOld.S2_no_other_flow_ran, want: false });
  const failedNow = [{ t_ms: 1200, failed: true, failed_text: 'flow not found: x', completed: false }];
  cases.push({ name: 'S1 静默已消失（有失败提示 ⇒ 绿）', got: judgeSilent(failedNow, 23, 23, 'id-A', []).S1_no_silent_success, want: true });
  cases.push({ name: 'S2 没有跑别的 flow（零新增行 ⇒ 绿）', got: judgeSilent(failedNow, 23, 23, 'id-A', []).S2_no_other_flow_ran, want: true });
  let bad = 0;
  for (const c of cases) {
    const pass = c.got === c.want;
    if (!pass) bad++;
    console.log((pass ? '  ✔ ' : '  ✘ ') + c.name + ' (want=' + c.want + ' got=' + c.got + ')');
  }
  console.log('自检：' + (cases.length - bad) + ' 过 / ' + bad + ' 红');
  return bad === 0 ? 0 : 1;
}

// ============ 真机主流程 ============

async function runDevice(dev, portHint, reportPath) {
  const rk = readKey(dev, 'files/shadow.key');
  const admin = readKey(dev, 'files/admin.key');
  if (!rk || !admin) {
    console.error('✘ 判不了：读不到门闩（run-as 失败？）');
    return 2;
  }
  const brain = await findBrainPort(dev, rk, portHint);
  if (!brain) {
    console.error('✘ 判不了：找不到端脑面（扫了所有 127.0.0.1 监听端口都没有 /api/flows）');
    return 2;
  }
  console.log('· 端脑面：设备端口 ' + brain.devicePort + ' ／ 主机转发 ' + brain.hostPort);
  const port = brain.hostPort;

  // ---- 幂等复原：上一次崩了也能把端脑上的 flow 找回来 ----
  const known = shSafe(dev, 'ls ' + TMP + '/shadow_fs_backup_*.json 2>/dev/null').trim().split(/\s+/).filter(Boolean);
  for (const f of known) {
    const code = restoreFlow(dev, brain.devicePort, admin, f);
    console.log('· 幂等复原 ' + f.split('/').pop() + ' => ' + code);
  }

  const metas = await flowMetas(port, rk);
  if (metas.length < 1) {
    console.error('✘ 判不了：端脑上一条 flow 都没有（先让端脑注册 flow）');
    return 2;
  }
  console.log('· 端脑上的 flow：' + metas.map((m) => m.name).join(', '));

  // ---- App 先进 flows 屏（列表是**进屏时的快照**，之后端脑变了界面不会变） ----
  dismissStaleDialog(dev);
  if (!openFlowsScreen(dev)) {
    console.error('✘ 判不了：进不去 flows 屏（界面结构变了？）');
    return 2;
  }

  const backups = [];
  for (const m of metas) {
    const b = backupFlow(dev, brain.devicePort, admin, m.id);
    backups.push(b);
    console.log('· 备份 ' + m.name + ' => ' + b.path + ' (' + b.bytes + ')');
  }

  const report = {
    started_at: new Date().toISOString(),
    device: dev,
    brain_device_port: brain.devicePort,
    flows_seen: metas.map((m) => ({ name: m.name, id: m.id })),
    phases: {},
    verdict: null,
  };

  try {
    // ============ Phase F：失败面（端脑一条 flow 都没有 ⇒ 解析必落空） ============
    for (const m of metas) {
      console.log('· 删除 ' + m.name + ' => ' + delFlow(dev, brain.devicePort, admin, m.id));
    }
    const rowsF0 = (await traceRows(port, rk)).length;
    const target = metas[0];
    if (!tapFlowRow(dev, target.name)) { console.error('✘ 判不了：界面上找不到那条 flow'); return 2; }
    if (!tapRun(dev)) { console.error('✘ 判不了：找不到 Run 按钮'); return 2; }
    const samplesF = sampleTimeline(dev, 6);
    const rowsF1 = (await traceRows(port, rk)).length;
    const jf = judgeFailure(samplesF, rowsF0, rowsF1);
    report.phases.failure_surface = { target_flow: target.name, samples: samplesF, judge: jf };
    console.log('· 失败面：' + JSON.stringify(jf));
    dismissStaleDialog(dev);

    // ============ Phase S：静默面（端脑还剩别的 flow ⇒ 名字对不上就静默跑第一条） ============
    for (const b of backups) { restoreFlow(dev, brain.devicePort, admin, b.path); }
    console.log('· 已复原，进入静默面');
    const rowsS0 = (await traceRows(port, rk)).length;
    const delCode = delFlow(dev, brain.devicePort, admin, target.id);
    console.log('· 删除 ' + target.name + ' => ' + delCode + '（端脑上还有别的 flow）');
    if (!tapFlowRow(dev, target.name)) { console.error('✘ 判不了：界面上找不到那条 flow'); return 2; }
    if (!tapRun(dev)) { console.error('✘ 判不了：找不到 Run 按钮'); return 2; }
    const samplesS = sampleTimeline(dev, 3);
    const after = await traceRows(port, rk);
    const rowsS1 = after.length;
    const newRows = after.slice(rowsS0);
    const js = judgeSilent(samplesS, rowsS0, rowsS1, target.id, newRows);
    report.phases.silent_surface = { target_flow: target.name, samples: samplesS, judge: js };
    console.log('· 静默面：' + JSON.stringify(js));
    dismissStaleDialog(dev);

    const checks = [jf.F1_failed_shown, jf.F2_failed_disappears, jf.F3_zero_trace_growth, js.S1_no_silent_success, js.S2_no_other_flow_ran];
    const red = checks.filter((c) => !c).length;
    report.verdict = { total: checks.length, red: red, exit: red === 0 ? 0 : 1 };
    report.finished_at = new Date().toISOString();
    console.log('判定：' + (checks.length - red) + ' 绿 / ' + red + ' 红');
  } finally {
    for (const b of backups) {
      const code = restoreFlow(dev, brain.devicePort, admin, b.path);
      console.log('· 复原 ' + b.path.split('/').pop() + ' => ' + code);
    }
    const after = await flowMetas(port, rk);
    report.restored_flows = after.map((m) => m.name);
    console.log('· 端脑上的 flow（复原后）：' + after.map((m) => m.name).join(', '));
    if (reportPath) {
      try {
        fs.mkdirSync(path.dirname(reportPath), { recursive: true });
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
        console.log('· 报告：' + reportPath);
      } catch (e) { console.error('✘ 报告写不出去：' + e.message); }
    }
  }
  return report.verdict ? report.verdict.exit : 1;
}

async function main() {
  if (process.argv.indexOf('--self-test') >= 0) {
    process.exitCode = selfTest();
    return;
  }
  const dev = argOf('--device', '');
  if (!dev) {
    console.error('用法：node scripts/probe-flow-failure-surface.mjs --device <adb-serial> [--port <port>] [--report <path>]');
    console.error('      node scripts/probe-flow-failure-surface.mjs --self-test');
    process.exitCode = 2;
    return;
  }
  const code = await runDevice(dev, Number(argOf('--port', '0')), argOf('--report', 'artifacts/ia-verify/flow-failure-surface-report.json'));
  process.exitCode = code;
}

await main();

// ⚠️ **不许用 process.exit(code)** —— Node 的 fetch/undici keep-alive 会撞
//    libuv 的 UV_HANDLE_CLOSING 断言 ⇒ 退出码变成 3221226505（不是我们判的码）。
//    ⇒ 这里用 process.exitCode 让事件循环自然收尾。

// ============ 端脑层（只走 HTTP；钥匙只进内存） ============

function readKey(dev, file) {
  return shSafe(dev, 'run-as ' + PKG + ' cat ' + file).trim();
}

function listListeningPorts(dev) {
  const out = shSafe(dev, 'ss -ltn');
  const ports = [];
  const re = /127\.0\.0\.1\]?:(\d+)/g;
  let m;
  while ((m = re.exec(out)) !== null) {
    const p = Number(m[1]);
    if (p > 0 && ports.indexOf(p) < 0) ports.push(p);
  }
  return ports;
}

// ⚠️ `adb forward` 是**客户端**命令 ⇒ ⇒ 不能塞进 `adb shell` 里发
//   （发过去设备会说 `forward: inaccessible or not found`）。
function adbForward(dev, hostPort, devicePort) {
  try {
    execFileSync('adb', ['-s', dev, 'forward', 'tcp:' + hostPort, 'tcp:' + devicePort], { stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

// 端口是**动态**的（实测 45669 / 43945 / 36015 / 40927 各不相同）⇒ ⇒ 不许写死。
async function findBrainPort(dev, readKey, wanted) {
  const ports = listListeningPorts(dev);
  for (const p of ports) {
    const hostPort = 47000 + (p % 2000);
    if (!adbForward(dev, hostPort, p)) continue;
    const r = await httpJson({
      port: hostPort,
      path: '/api/flows',
      headers: { 'X-Shadow-Key': readKey },
    });
    if (r.status === 200 && Array.isArray(r.json)) {
      return { devicePort: p, hostPort: hostPort, count: r.json.length };
    }
  }
  return null;
}

async function flowMetas(port, rk) {
  const r = await httpJson({ port, path: '/api/flows', headers: { 'X-Shadow-Key': rk } });
  return Array.isArray(r.json) ? r.json : [];
}

async function traceRows(port, rk) {
  const r = await httpJson({ port, path: '/api/flows/traces?limit=200', headers: { 'X-Shadow-Key': rk } });
  return Array.isArray(r.json) ? r.json : [];
}

function curl(dev, cmd) {
  return shSafe(dev, 'curl -s -m 5 ' + cmd).trim();
}

function delFlow(dev, devicePort, admin, id) {
  const out = curl(dev, '-o /dev/null -w %{http_code} -X DELETE -H ' + Q + 'X-Admin-Token: ' + admin + Q + ' http://127.0.0.1:' + devicePort + '/api/flows/' + id);
  return out;
}

// 备份：**写到设备本地**（不进主机、不进报告）。
function backupFlow(dev, devicePort, admin, id) {
  const path = TMP + '/shadow_fs_backup_' + id + '.json';
  const url = 'http://127.0.0.1:' + devicePort + '/api/flows/' + id;
  const cmd = 'curl -s -m 5 -H ' + Q + 'X-Admin-Token: ' + admin + Q + ' ' + url + ' > ' + path;
  curl(dev, cmd);
  const bytes = shSafe(dev, 'wc -c ' + path).trim();
  return { id: id, path: path, bytes: bytes };
}

function restoreFlow(dev, devicePort, admin, path) {
  const url = 'http://127.0.0.1:' + devicePort + '/api/flows';
  const cmd = 'curl -s -m 8 -o /dev/null -w %{http_code} -X POST -H ' + Q + 'X-Admin-Token: ' + admin + Q + ' -H ' + Q + 'Content-Type: application/json' + Q + ' --data-binary @' + path + ' ' + url;
  return curl(dev, cmd);
}

// ============ 界面层（语义树驱动，不写死坐标） ============

function sleepMs(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { /* 同步等 */ }
}

function dismissStaleDialog(dev) {
  const n = findNode(parseNodes(dumpTree(dev)), (x) => x.desc === 'OK');
  if (!n) return false;
  tapNode(dev, n);
  sleepMs(900);
  return true;
}

function onFlowsScreen(dev) {
  const n = findNode(parseNodes(dumpTree(dev)), (x) => x.desc.indexOf('device_echo_flow') >= 0 || x.desc.indexOf('echo_flow') >= 0);
  return !!n;
}

// 设置页 → 往下滚 → 「大脑流程」→ /flows。
function openFlowsScreen(dev) {
  if (onFlowsScreen(dev)) return true;
  let n = findNode(parseNodes(dumpTree(dev)), (x) => x.desc.indexOf('第 1 个标签') >= 0);
  if (n) { tapNode(dev, n); sleepMs(1500); }
  n = findNode(parseNodes(dumpTree(dev)), (x) => x.cls === 'android.widget.Button' && x.desc === '设置');
  if (!n) return false;
  tapNode(dev, n);
  sleepMs(2000);
  for (let i = 0; i < 6; i++) {
    const hit = findNode(parseNodes(dumpTree(dev)), (x) => x.desc.indexOf('大脑流程') >= 0);
    if (hit) { tapNode(dev, hit); sleepMs(2200); return onFlowsScreen(dev); }
    shSafe(dev, 'input swipe 540 1400 540 500 300');
    sleepMs(900);
  }
  return false;
}

function tapFlowRow(dev, name) {
  const n = findNode(parseNodes(dumpTree(dev)), (x) => x.desc.indexOf(name) >= 0);
  if (!n) return false;
  tapNode(dev, n);
  sleepMs(1400);
  return true;
}

function tapRun(dev) {
  const n = findNode(parseNodes(dumpTree(dev)), (x) => x.desc === 'Run');
  if (!n) return false;
  tapNode(dev, n);
  return true;
}

// 按时刻采样：每一次 dump 都记下**真实时刻** ⇒ ⇒ 提示寿命是量出来的，不是看出来的。
function sampleTimeline(dev, count) {
  const t0 = Date.now();
  const samples = [];
  for (let i = 0; i < count; i++) {
    const nodes = parseNodes(dumpTree(dev));
    const failed = findNode(nodes, (x) => x.desc.indexOf('Run failed') >= 0);
    const done = findNode(nodes, (x) => x.desc.indexOf('运行完成') >= 0);
    samples.push({
      t_ms: Date.now() - t0,
      failed: !!failed,
      failed_text: failed ? failed.desc : '',
      completed: !!done,
    });
  }
  return samples;
}

// ============ 纯判据（自检与真机共用同一份实现） ============

function judgeFailure(samples, rowsBefore, rowsAfter) {
  const firstIdx = samples.findIndex((s) => s.failed);
  const lastIdx = samples.reduce((acc, s, i) => (s.failed ? i : acc), -1);
  // ⚠️ **负控逮到的坑**：slice 为空时 every 恒为 true ⇒ ⇒ 「一直不出现」
  //   会被误判成「会消失」。⇒ ⇒ 必须**真的存在**出现之后的取不到样本。
  const goneAfter = firstIdx >= 0 && lastIdx < samples.length - 1 && samples.slice(lastIdx + 1).every((s) => !s.failed);
  return {
    F1_failed_shown: firstIdx >= 0,
    F2_failed_disappears: firstIdx >= 0 && goneAfter,
    F3_zero_trace_growth: rowsAfter === rowsBefore,
    failed_text: firstIdx >= 0 ? samples[firstIdx].failed_text : '',
    first_seen_ms: firstIdx >= 0 ? samples[firstIdx].t_ms : -1,
    last_seen_ms: lastIdx >= 0 ? samples[lastIdx].t_ms : -1,
    rows_before: rowsBefore,
    rows_after: rowsAfter,
  };
}

function judgeSilent(samples, rowsBefore, rowsAfter, clickedId, newRows) {
  const anyFailed = samples.some((s) => s.failed);
  const anyCompleted = samples.some((s) => s.completed);
  const otherIds = [];
  for (const r of newRows) {
    if (r && r.flow_id && r.flow_id !== clickedId && otherIds.indexOf(r.flow_id) < 0) otherIds.push(r.flow_id);
  }
  // ⚠️ **事实**（这一面「静默跑错」到底发生没发生）——修复前为真，修复后为假。
  const silentSuccess = anyCompleted && !anyFailed;
  return {
    // ---- 事实（报告里留痕，不参与判红）----
    silent_success_observed: silentSuccess,
    observed_other_flow_ids: otherIds,
    new_trace_rows: newRows.length,
    clicked_flow_id: clickedId,
    rows_before: rowsBefore,
    rows_after: rowsAfter,
    // ---- 判据（修复后必须成立 ⇒ ⇒ 这探针就是一道**回归闸**）----
    S1_no_silent_success: !silentSuccess,
    S2_no_other_flow_ran: otherIds.length === 0,
  };
}


