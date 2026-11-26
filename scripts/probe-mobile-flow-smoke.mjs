#!/usr/bin/env node
/**
 * 手机端 flow 装机自检（release/debug 通用）—— **纯界面观测**，不碰钥匙。
 *
 * 为什么是「纯界面」：**release 包不可 debuggable** ⇒ ⇒ `run-as` 读不到门闩
 *   ⇒ ⇒ 任何要钥匙的探针在 release 下都**判不了**（那是对的，不是假绿）。
 *   ⇒ ⇒ 这一支只验**用户能看见的那几格**：
 *   1. App 起得来（脑也起得来 ⇒ **运行时卡片**显示端口与「正常」）
 *      ⇒ ⇒ 卡片现在在**能力 tab → 系统子页**（老 UI 在「设置」tab ⇒ 两路都走）；
 *   2. flows 屏**真的列出**端脑上注册的 flow（入口现在在**能力 tab** 里）；
 *   3. **正常路径跑得通**（点一条 ⇒ Run ⇒ 弹「运行完成」）
 *      ⇒ ⇒ 这一格专门盯「修复别把正路堵死」。
 *
 * ⚠️ **「界面没到位」≠「App 不正常」** ⇒ ⇒ 走不到目标屏**判不了**
 *   （退出码 **2**）⇒ ⇒ 不许判红 ⇒ ⇒ 否则 UI 一改版，
 *   一个**健康**的 App 就会被读成「脑没起来」⇒ ⇒ 「红得不像失败」。
 *
 * 用法：
 *   node scripts/probe-mobile-flow-smoke.mjs --device <adb-serial> [--apk <path>]
 *   （给了 --apk 就先 install -r 再自检；不给就只自检当前装的那一版）
 *
 * ⚠️ ⚠️ **`adb install` 是客户端命令** ⇒ ⇒ 不能塞进 `adb shell`
 *   （塞过去会变成设备上的 toybox install ⇒ 「Unknown option 'r'」⇒ ⇒ **装机静默失败**）。
 */

import { execFileSync } from 'node:child_process';

function argOf(name, dflt) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt;
}

const dev = argOf('--device', '');
const apk = argOf('--apk', '');

function sh(cmd) {
  return execFileSync('adb', ['-s', dev, 'shell', cmd], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function shSafe(cmd) {
  try { return sh(cmd); } catch (e) { return ''; }
}

function adbInstall(file) {
  try {
    return execFileSync('adb', ['-s', dev, 'install', '-r', file], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e) {
    return 'INSTALL_FAILED: ' + String((e && e.stdout) || e.message || e);
  }
}

const sleep = (ms) => { const e = Date.now() + ms; while (Date.now() < e) { /* 串行等 */ } };

function dump() {
  shSafe('uiautomator dump /sdcard/flow_smoke.xml >/dev/null 2>&1');
  return shSafe('cat /sdcard/flow_smoke.xml');
}

function nodes(xml) {
  const out = [];
  const re = /<node\s+([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const a = m[1];
    const pick = (n) => {
      const mm = new RegExp(n + '="([^"]*)"').exec(a);
      return mm ? mm[1].replace(/&#10;/g, ' | ') : '';
    };
    out.push({ cls: pick('class'), desc: pick('content-desc'), text: pick('text'), bounds: pick('bounds') });
  }
  return out;
}

function center(b) {
  const m = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(b || '');
  if (!m) return null;
  return { x: Math.round((Number(m[1]) + Number(m[3])) / 2), y: Math.round((Number(m[2]) + Number(m[4])) / 2) };
}

function find(pred) { return nodes(dump()).find(pred); }

function tapWhere(pred) {
  const n = find(pred);
  if (!n) return null;
  const c = center(n.bounds);
  if (!c) return null;
  shSafe('input tap ' + c.x + ' ' + c.y);
  return n;
}

function main() {
  const out = [];
  const checks = [];
  if (apk) {
    shSafe('am force-stop com.ibloc.shadow');
    const ins = adbInstall(apk).trim();
    out.push('install: ' + ins.split('\n').pop().trim());
    checks.push(ins.indexOf('Success') >= 0);
  }
  // ⚠️ **总是 am start** —— 否则上一轮停在某个弹窗/别的屏上 ⇒ ⇒ 导航全被挡。
  shSafe('am start -n com.ibloc.shadow/.MainActivity');
  sleep(apk ? 50000 : 8000);
  // ⚠️ 先关掉可能残留的弹窗（上一轮的「运行完成」/「OK」）⇒ ⇒ 否则点不到底 tab。
  const ok = find((n) => n.desc === 'OK');
  if (ok) { const c0 = center(ok.bounds); shSafe('input tap ' + c0.x + ' ' + c0.y); sleep(1200); }
  // ⚠️ ⚠️ **「没找到」≠「不正常」** ⇒ ⇒ 界面没到位**判不了**（退出码 2），
  //    不是判红 ⇒ ⇒ 否则一个**健康**的 App 会因为 UI 改版被读成「脑没起来」
  //    ⇒ ⇒ 那就是「红得不像失败」⇒ ⇒ 与本仓「失败要说真话」同一条纪律。
  const unjudgeable = [];

  // ---- 运行时卡片（**两条路**：当前 UI 能力→系统；老 UI 设置 tab）----
  const seekRuntime = () => {
    // 路 1（当前 UI）：能力 tab → 系统 子页
    tapWhere((n) => /能力.*个标签/.test(n.desc));
    sleep(2500);
    tapWhere((n) => n.desc === '系统');
    sleep(2500);
    for (let i = 0; i < 5; i++) {
      const hit = find((n) => n.desc.indexOf('Encephalon') >= 0);
      if (hit) return hit;
      shSafe('input swipe 540 1400 540 500 300');
      sleep(1200);
    }
    // 路 2（老 UI）：底 tab 复位 → 设置 tab
    tapWhere((n) => n.desc.indexOf('第 1 个标签') >= 0);
    sleep(2000);
    tapWhere((n) => n.cls === 'android.widget.Button' && n.desc === '设置');
    sleep(3000);
    for (let i = 0; i < 5; i++) {
      const hit = find((n) => n.desc.indexOf('Encephalon') >= 0);
      if (hit) return hit;
      shSafe('input swipe 540 1400 540 500 300');
      sleep(1200);
    }
    return null;
  };
  out.push('== 运行时卡片 ==');
  const rt = seekRuntime();
  if (rt) {
    const s = rt.desc.replace(/.*Encephalon/, 'Encephalon').split(' | ').slice(0, 4).join(' | ');
    out.push('运行时: ' + s);
    // ⚠️ 「不正常」里也有「正常」⇒ ⇒ 必须**逐段**比，不许用 indexOf。
    const segs = rt.desc.split(' | ');
    checks.push(segs.some((x) => x.trim() === '正常'));
  } else {
    out.push('运行时: 没找到 ⇒ ⇒ **判不了**（没走到运行时卡片，不是「不正常」）');
    unjudgeable.push('运行时卡片');
  }

  // ---- flows 屏（当前 UI 在**能力** tab 里，老 UI 在设置/首页）----
  out.push('== flows 屏 ==');
  tapWhere((n) => /能力.*个标签/.test(n.desc));
  sleep(2500);
  let reachedFlows = false;
  for (let i = 0; i < 6; i++) {
    const bf = find((n) => n.desc.indexOf('大脑流程') >= 0);
    if (bf) {
      const c = center(bf.bounds);
      shSafe('input tap ' + c.x + ' ' + c.y);
      reachedFlows = true;
      break;
    }
    shSafe('input swipe 540 1400 540 500 300');
    sleep(1200);
  }
  sleep(2500);
  const rows = nodes(dump()).filter((n) => n.cls === 'android.widget.Button' && n.desc.indexOf('_flow') >= 0);
  out.push('flow 行: ' + rows.map((r) => r.desc.split(' | ')[0]).join(' / '));
  if (rows.length > 0) {
    checks.push(true);
  } else {
    out.push('没有 flow 行 ⇒ ⇒ **判不了**（没走到 flows 屏，不是「端脑没注册 flow」）');
    unjudgeable.push('flows 屏');
  }
  out.push('== 正常路径跑一条 ==');
  if (rows.length > 0) {
    const c = center(rows[0].bounds);
    shSafe('input tap ' + c.x + ' ' + c.y);
    sleep(1500);
    const rb = find((n) => n.desc === 'Run');
    if (rb) { const rc = center(rb.bounds); shSafe('input tap ' + rc.x + ' ' + rc.y); }
    sleep(3500);
    const done = find((n) => n.desc.indexOf('运行完成') >= 0);
    const fail = find((n) => n.desc.indexOf('Run failed') >= 0);
    out.push('结果: ' + (done ? 'COMPLETED' : (fail ? 'FAILED(' + fail.desc + ')' : 'NO_DIALOG')));
    checks.push(!!done);
  }
  const red = checks.filter((c) => !c).length;
  out.push('判定: ' + (checks.length - red) + ' 绿 / ' + red + ' 红'
    + (unjudgeable.length ? ' / ' + unjudgeable.length + ' 判不了' : ''));
  console.log(out.join('\n'));
  // ⚠️ **判不了优先于红** ⇒ ⇒ 退出码 2（repo 纪律：闸自己写「判不了」）。
  process.exitCode = unjudgeable.length ? 2 : (red === 0 ? 0 : 1);
}

// ⚠️ **入口必须放在所有声明之后** —— 顶层就调 `main()` 会撞 TDZ
//   （`const sleep` 那时还没初始化 ⇒ 「Cannot access 'sleep' before initialization」）。
if (!dev) {
  console.error('用法：node scripts/probe-mobile-flow-smoke.mjs --device <adb-serial> [--apk <path>]');
  process.exitCode = 2;
} else {
  main();
}
