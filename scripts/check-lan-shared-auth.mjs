#!/usr/bin/env node
/**
 * 局域网共享授权闸 —— **白名单三维（设备 × 网段 × SSID）**
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户逐字（2026-12-13）：「不使用零信任网络，亦可以允许设备选择白名单设备
 * 和白名单 网段 wifi网络下 可以看白名单SSID 考虑到用户可能不了解网络基础
 * 所以要尽可能的自动化和开箱即用」。
 *
 * ⇒ ⇒ 本刀把「**三维白名单**」钉成**唯一真相源**：
 *   ❶ 共享授权的判定是**合取** —— 三维**同时**满足才放行，任一维不满足即不共享；
 *   ❷ **默认拒绝** —— 空表 / 未配对的对端 / 读不到的维度 ⇒ 一律拒绝；
 *   ❸ **降级必须显式** —— 「读不到 SSID ⇒ 按网段判定」只允许发生在**条目自己
 *      声明了不要求 SSID** 的场合，不许在判定里偷偷放宽；
 *   ❹ **自动化** —— 用户不许手输网段；SSID 与网段由系统自动识别、由系统自动
 *      建议、一键把「当前网络 + 当前对端」加进白名单；
 *   ❺ **独立 LAN 面** —— 脑面仍然只听回环；共享面另起监听、另拿端口、**默认关**。
 *
 * ## 为什么要有这道闸
 *
 * 「白名单」这种主张写在文档里没人核 ⇒ ⇒ 一次「改成任一维通过即可」就悄悄
 * 把闸变成筛子 ⇒ ⇒ **失败长得像成功**（界面还显示「已配对」，实际谁都能进）。
 * ⇒ ⇒ 所以判据**读源码**（去注释后的代码），把主张变成会红的断言。
 *
 * ## 读哪些源
 *
 *   · 大脑仓（跨仓，判据源在那儿）：src/lan_shared/{auth,identity,face}.rs、
 *     src/mds_discovery/advertise.rs、config.example.yaml
 *   · 桌面宿主（Rust）：shadow-desktop/src-tauri/src/{lan_shared/**,mdns.rs,
 *     encephalon_http.rs,lib.rs}
 *   · 桌面端（TS）：shadow-desktop/src/lib/lanSharedClient.ts、
 *     shadow-desktop/src/components/settings/LanSharedCard.tsx、i18n 两份
 *   · 移动端（Dart + Kotlin + Manifest）：shadow-mobile/lib/**、
 *     shadow-mobile/android/app/src/main/**
 *   · 设计稿两份：docs/superpowers/architecture/2026-12-11-lan-brain-mesh-and-
 *     shared-authorization.md（主稿）+ 2026-12-13-lan-shared-auth-foundation.md
 *
 * ## 用法
 *
 *   node scripts/check-lan-shared-auth.mjs                     # 判
 *   node scripts/check-lan-shared-auth.mjs --brain <目录>      # 指定大脑仓（本地
 *                                                               # 用工作树时必给）
 *   node scripts/check-lan-shared-auth.mjs --self-test          # 判据自检（含变异）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments, stripTestModules } from './lib/strip-comments.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 46;

/** 三维的三个词元 —— **两端必须逐字同形**。 */
export const DIMENSIONS = ['device', 'cidr', 'ssid'];

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/** 去注释（行注释 + 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。 */
export function stripAll(src) {
  return stripComments(String(src || ''), { nested: true, rust: true });
}

/** 读一个文件（读不到 ⇒ 空串；调用方自己判「判不了」）。 */
function readIfExists(path) {
  try {
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  } catch {
    return '';
  }
}

/** 递归收一个目录下的所有文件，拼成一段（按路径排序 ⇒ ⇒ 读数稳定）。 */
function readDirAll(dir, exts) {
  if (!existsSync(dir)) return '';
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && (!exts || exts.some((x) => e.name.endsWith(x)))) {
        out.push('// -- ' + relative(dir, p).split('\\').join('/') + ' --' + NL + readIfExists(p));
      }
    }
  };
  walk(dir);
  return out.sort().join(NL);
}

/** 取依赖名（Cargo 的 [dependencies] 段里每一行「名字 = ...」）。 */
export function depNames(cargoToml) {
  const names = [];
  let inDeps = false;
  for (const raw of String(cargoToml || '').split(NL)) {
    const line = raw.trim();
    if (/^\[[^\]]*\]/.test(line)) {
      inDeps = /^\[dependencies\]/.test(line) || /^\[target\..*\.dependencies\]/.test(line);
      continue;
    }
    if (!inDeps || !line || line.startsWith('#')) continue;
    const m = /^([A-Za-z0-9_.-]+)\s*=/.exec(line);
    if (m) names.push(m[1]);
  }
  return names;
}


// ---------------------------------------------------------------------------
// 判据（纯函数 ⇒ ⇒ 自检能喂合成夹具 ⇒ ⇒ 自检不会恒绿）
// ---------------------------------------------------------------------------

/** 每条判据：{ id, group, what, file, check(sources) ⇒ 失败原因数组 } */
export const RULES = [
  // ── A 组：白名单三维（唯一真相源） ──────────────────────────────────────
  {
    id: 'A1',
    group: 'A',
    what: '白名单条目在两端都是同一组字段（设备 × 网段 × SSID）',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [['大脑仓', s.brainAuth], ['移动端', s.dartLan]]) {
        for (const field of ['peer_device_id', 'cidr', 'ssid', 'require', 'enabled']) {
          if (hits(src, field) === 0) bad.push(label + ' 的白名单条目里没有 ' + field + ' 这一列');
        }
      }
      return bad;
    },
  },
  {
    id: 'A2',
    group: 'A',
    what: 'require 的取值只有 device / cidr / ssid 三枚',
    file: '大脑仓 src/lan_shared/identity.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [['大脑仓', s.brainIdentity], ['移动端', s.dartLan]]) {
        for (const d of DIMENSIONS) {
          if (hits(src, d) === 0) bad.push(label + ' 的维度词表里没有 ' + d);
        }
      }
      return bad;
    },
  },
  {
    id: 'A3',
    group: 'A',
    what: '判定是合取：三维的判定都在同一处，且没有「任一维过就放行」的短路',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [['大脑仓', s.brainAuth], ['移动端', s.dartLan]]) {
        if (hits(src, 'peer_device_id') === 0 || hits(src, 'cidr') === 0 || hits(src, 'ssid') === 0) {
          bad.push(label + ' 的判定里没有把三维都读进来');
        }
        // ⚠️ **只抓「允许路径」里的 OR** —— 「这一维读不到 ⇒ 拒绝」那种 || 是
        //    正确的 fail-closed 写法，不该判红 ⇒ ⇒ 所以必须同时出现「允许」的词。
        //    ⚠️ 扫**整份源码**而不是只扫 decide 的函数体 —— 判定逻辑可能拆在
        //    另一个函数里（例如 eval_entry）⇒ ⇒ 扫窄了会漏。
        for (const line of src.split(NL)) {
          if (line.indexOf('||') < 0) continue;
          const distinct = ['peer_device_id', 'cidr', 'ssid'].filter((t) => line.indexOf(t) >= 0);
          if (distinct.length < 2) continue;
          const allowish = ['Allowed', 'allowed', 'allow', 'return true', 'is_allowed']
            .some((w) => line.indexOf(w) >= 0);
          if (!allowish) continue;
          bad.push(label + ' 的允许路径里用 || 把 ' + distinct.join(' 与 ') + ' 连起来 ⇒ 那是「任一维过就放行」');
          break;
        }
      }
      return bad;
    },
  },
  {
    id: 'A4',
    group: 'A',
    what: '默认拒绝：空表 / 未知对端 / 停用条目 ⇒ 一律拒绝',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [['大脑仓', s.brainAuth], ['移动端', s.dartLan]]) {
        const emptyMark = hits(src, 'is_empty') > 0 || hits(src, '.isEmpty') > 0 ||
          hits(src, 'length == 0') > 0 || hits(src, 'isEmpty()') > 0;
        if (!emptyMark) bad.push(label + ' 没有「表是空的」这一格 ⇒ 空表可能不拒绝');
        const noEntry = hits(src, 'NoEntry') > 0 || hits(src, 'no_entry') > 0 || hits(src, 'noEntry') > 0;
        if (!noEntry) bad.push(label + ' 没有「对端没有条目」这一格 ⇒ 未配对的对端可能放行');
      }
      return bad;
    },
  },
  {
    id: 'A5',
    group: 'A',
    what: '读不到的维度 ⇒ 拒绝（fail-closed），不是放行',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [['大脑仓', s.brainAuth], ['移动端', s.dartLan]]) {
        const mark = hits(src, 'IdentityUnavailable') > 0 || hits(src, 'identity_unavailable') > 0 ||
          hits(src, 'identityUnavailable') > 0;
        if (!mark) bad.push(label + ' 没有「这一维读不到」的拒绝分支 ⇒ 缺维可能被当成通过');
      }
      return bad;
    },
  },
  {
    id: 'A6',
    group: 'A',
    what: '自动建议只按实际拿得到的维度生成 require（不硬编码三维）',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      if (hits(s.brainAuth, 'ssid.is_some()') === 0) {
        bad.push('大脑仓的自动建议没有按「SSID 拿得到吗」来决定要不要 SSID 这一维');
      }
      if (hits(s.dartLan, 'ssid != null') === 0 && hits(s.dartLan, 'ssid.isNotEmpty') === 0) {
        bad.push('移动端的自动建议没有按「SSID 拿得到吗」来决定要不要 SSID 这一维');
      }
      return bad;
    },
  },
  {
    id: 'A7',
    group: 'A',
    what: '白名单条目里不含凭据（表是授权，不是钥匙）',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [['大脑仓', s.brainAuth], ['移动端', s.dartLan]]) {
        const head = src.slice(0, 4000).toLowerCase();
        for (const w of ['pair_secret', 'pairsecret', 'admin_token', 'admintoken', 'private_key']) {
          if (head.indexOf(w) >= 0) bad.push(label + ' 的条目结构里出现了 ' + w + ' ⇒ 授权表里存了凭据');
        }
      }
      return bad;
    },
  },
  {
    id: 'A8',
    group: 'A',
    what: '两端的白名单表是同一份 JSON 形状（字段名逐字一致）',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const field of ['entries', 'peer_device_id', 'cidr', 'ssid', 'require', 'enabled']) {
        const inRust = hits(s.brainAuth, field) > 0 || hits(s.brainIdentity, field) > 0;
        const inDart = hits(s.dartLan, field) > 0;
        if (inRust !== inDart) {
          bad.push('字段 ' + field + ' 两端不同形（大脑仓 ' + (inRust ? '有' : '无') +
            ' / 移动端 ' + (inDart ? '有' : '无') + '）');
        }
      }
      return bad;
    },
  },

  // ── B 组：独立 LAN 面 ─────────────────────────────────────────────────
  {
    id: 'B1',
    group: 'B',
    what: '脑面仍然只绑回环 + 端口 0（共享面不许顶掉它）',
    file: 'shadow-desktop/src-tauri/src/encephalon_http.rs',
    check(s) {
      const bad = [];
      const lines = String(s.deskHttp || '').split(NL);
      const line = lines.find((l) => l.indexOf('pub const BIND_ADDR') >= 0) ||
        lines.find((l) => l.indexOf('pub const DEFAULT_ADDR') >= 0) || '';
      if (!line) bad.push('读不到脑面的绑定地址常量 ⇒ 这一格判不了');
      else {
        if (line.indexOf('Ipv4Addr::LOCALHOST') < 0) bad.push('脑面的默认地址不再是回环');
        if (!/, 0\)/.test(line)) bad.push('脑面的默认端口不再是 0（系统当场分配）');
      }
      if (hits(stripAll(s.deskHttp), 'Ipv4Addr::UNSPECIFIED') > 0) bad.push('脑面里又有宽绑字面量');
      return bad;
    },
  },
  {
    id: 'B2',
    group: 'B',
    what: '共享面另起监听、另拿端口（不是脑面那张面的第二个路由）',
    file: '桌面端 src/lan_shared/face.rs + 大脑仓 src/lan_shared/face.rs',
    check(s) {
      const bad = [];
      const src = s.deskLanFace + NL + s.brainFace;
      if (hits(src, 'start_shared_face') === 0 && hits(src, 'SharedFaceHandle') === 0) {
        bad.push('两端都找不到「共享面自己的句柄」⇒ 共享面可能没有独立的监听');
      }
      if (hits(src, ', 0') === 0) {
        bad.push('共享面的监听没有用端口 0（系统当场分配）⇒ 写死的端口会撞上别人的面');
      }
      return bad;
    },
  },
  {
    id: 'B3',
    group: 'B',
    what: '共享面的路由不许并进 build_brain_face（两面向导不许互相污染）',
    file: '大脑仓 src/surface.rs',
    check(s) {
      const bad = [];
      const body = String(s.brainSurface || '');
      const seg = (body.split('build_brain_face')[1] || '').split(/pub fn |fn /)[0];
      for (const leak of ['lan_shared', 'build_shared_face', '/lan/']) {
        if (hits(seg, leak) > 0) bad.push('build_brain_face 里出现了 ' + leak + ' ⇒ 共享面混进脑面了');
      }
      return bad;
    },
  },
  {
    id: 'B4',
    group: 'B',
    what: '共享面的宽绑必须带既有逃生阀标记 bind-exposure:（仓内纪律）',
    file: '桌面端 src/lan_shared/face.rs + 大脑仓 src/lan_shared/face.rs',
    check(s) {
      const bad = [];
      for (const [label, src] of [['桌面宿主', s.deskLanFace], ['大脑仓', s.brainFace]]) {
        // ⚠️ **测试模块不进产物** ⇒ ⇒ 测试里的 "0.0.0.0" 字面量不是「源码默认值」
        //    ⇒ ⇒ 与仓内宽绑闸（check-bind-exposure.mjs）同口径。
        // ⚠️ **不能用「去注释后」的文本去找标记** —— 标记本身就是注释 ⇒ ⇒ 会被剥掉
        //    ⇒ ⇒ 这里扫**原文**（只去测试模块），但**纯注释行**不算源码。
        const lines = stripTestModules(String(src || '')).split(NL);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].trim().startsWith('//')) continue;
          if (/0\.0\.0\.0|Ipv4Addr::UNSPECIFIED/.test(lines[i])) {
            const prev = i > 0 ? lines[i - 1] : '';
            if (lines[i].indexOf('bind-exposure:') < 0 && prev.indexOf('bind-exposure:') < 0) {
              bad.push(label + ' 的宽绑没有 bind-exposure: 标记 ⇒ 仓内宽绑闸会红');
            }
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'B5',
    group: 'B',
    what: '共享默认关：默认值为 false',
    file: '桌面端 src/lan_shared/** + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      const off = hits(s.deskLan, 'enabled: false') > 0 || hits(s.deskLan, '= false') > 0 ||
        hits(s.deskLan, 'Default for') > 0;
      if (!off) bad.push('桌面宿主找不到「共享默认关」的那一格');
      if (hits(s.dartLan, 'false') === 0) bad.push('移动端找不到「共享默认关」的那一格');
      return bad;
    },
  },
  {
    id: 'B6',
    group: 'B',
    what: '两端都能启停且显式可见（桌面端有卡片、移动端有开关、桌面端有命令）',
    file: '桌面端 LanSharedCard.tsx + 移动端设置页 + lanSharedClient.ts',
    check(s) {
      const bad = [];
      if (hits(s.tsCard, 'lan_shared') === 0 && hits(s.tsCard, 'lanShared') === 0) {
        bad.push('桌面端没有共享设置的卡片');
      }
      if (hits(s.mobileSettings, 'lan_shared') === 0 && hits(s.mobileSettings, 'lanShared') === 0) {
        bad.push('移动端设置页没有共享那一格');
      }
      for (const cmd of ['lan_shared_set_enabled', 'lan_shared_status']) {
        if (hits(s.tsClient, cmd) === 0) bad.push('桌面端客户端没有调用 ' + cmd + ' ⇒ 「显式可见」不成立');
      }
      return bad;
    },
  },

  // ── C 组：网络身份采集与自报 ───────────────────────────────────────────
  {
    id: 'C1',
    group: 'C',
    what: '身份三件套在位：device.id / SSID / 网段（三处实现都要有）',
    file: '大脑仓 identity.rs + 桌面端 lan_shared/identity.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      for (const [label, src] of [
        ['大脑仓', s.brainIdentity],
        ['桌面宿主', s.deskLanIdentity],
        ['移动端', s.dartLan],
      ]) {
        for (const field of ['device_id', 'ssid', 'cidr']) {
          if (hits(src, field) === 0) bad.push(label + ' 的身份结构里没有 ' + field);
        }
      }
      return bad;
    },
  },
  {
    id: 'C2',
    group: 'C',
    what: '桌面端自动识别 SSID 与网段（用户不许手输）',
    file: 'shadow-desktop/src-tauri/src/lan_shared/identity.rs',
    check(s) {
      const bad = [];
      if (hits(s.deskLanIdentity, 'netsh') === 0) bad.push('桌面端没有用 netsh 取 SSID ⇒ 那一维读不到');
      if (hits(s.deskLanIdentity, 'Get-NetIPAddress') === 0 && hits(s.deskLanIdentity, 'ConvertTo-Json') === 0) {
        bad.push('桌面端没有网段采集路径（Get-NetIPAddress / ConvertTo-Json）');
      }
      return bad;
    },
  },
  {
    id: 'C3',
    group: 'C',
    what: 'Android 权限例外有界：邻近 Wi-Fi 无条件；位置权限只到 API 32',
    file: 'shadow-mobile/android/app/src/main/AndroidManifest.xml',
    check(s) {
      const bad = [];
      const mf = String(s.manifest || '');
      if (hits(mf, 'ACCESS_NEARBY_WIFI_DEVICES') === 0) {
        bad.push('Manifest 里没有 ACCESS_NEARBY_WIFI_DEVICES ⇒ Android 13+ 读不到 SSID');
      }
      const locLine = (mf.split(NL).find((l) => l.indexOf('ACCESS_FINE_LOCATION') >= 0) || '').trim();
      if (!locLine) {
        bad.push('Manifest 里没有 ACCESS_FINE_LOCATION 的例外声明 ⇒ ≤12 的降级路径写不进去');
      } else if (locLine.indexOf('maxSdkVersion') < 0) {
        bad.push('ACCESS_FINE_LOCATION 没有 maxSdkVersion 限制 ⇒ Android 13+ 也会拿到位置权限（超出例外范围）');
      } else if (!/maxSdkVersion\s*=\s*"?3?2"?/.test(locLine)) {
        bad.push('ACCESS_FINE_LOCATION 的 maxSdkVersion 不是 32 ⇒ 例外范围不是「≤12」');
      }
      return bad;
    },
  },
  {
    id: 'C4',
    group: 'C',
    what: '移动端拒绝位置权限 ⇒ 降级成按网段判定（不是放行，也不是崩）',
    file: 'shadow-mobile/android/app/src/main/kotlin/** + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      const kt = String(s.kotlin || '');
      if (hits(kt, 'ACCESS_NEARBY_WIFI_DEVICES') === 0 && hits(kt, 'ACCESS_FINE_LOCATION') === 0) {
        bad.push('Kotlin 侧没有提这两个权限 ⇒ 读 SSID 的路径没接线');
      }
      if (hits(kt, 'getSSID') === 0 && hits(kt, 'ssid') === 0) {
        bad.push('Kotlin 侧没有取 SSID 的那一格');
      }
      if (hits(kt, 'null') === 0) bad.push('Kotlin 侧没有「拿不到 ⇒ null」的分支 ⇒ 拒绝权限会崩');
      return bad;
    },
  },
  {
    id: 'C5',
    group: 'C',
    what: 'mDNS TXT 不含凭据（广播面不漏秘密）',
    file: 'shadow-desktop/src-tauri/src/mdns.rs + 大脑仓 src/mds_discovery/advertise.rs',
    check(s) {
      const bad = [];
      for (const [label, src] of [['桌面宿主', s.deskMdns], ['大脑仓', s.brainMdnsAdvertise]]) {
        const head = String(src || '').slice(0, 6000).toLowerCase();
        for (const w of ['admin_token', 'pair_secret', 'shared_key']) {
          if (head.indexOf(w) >= 0) bad.push(label + ' 的自报那一段里出现了 ' + w);
        }
      }
      return bad;
    },
  },
  {
    id: 'C6',
    group: 'C',
    what: '自报的端口来自真监听，不是常量',
    file: 'shadow-desktop/src-tauri/src/lan_shared/**',
    check(s) {
      const bad = [];
      if (hits(s.deskLan, 'advertise') === 0) bad.push('桌面宿主没有自报的那一格');
      if (hits(s.deskLan, 'local_addr') === 0 && hits(s.deskLan, '.port()') === 0) {
        bad.push('自报用的端口没有来自真监听');
      }
      return bad;
    },
  },
  {
    id: 'C7',
    group: 'C',
    what: '自报默认关：只有开关为真时才自报',
    file: 'shadow-desktop/src-tauri/src/lan_shared/**',
    check(s) {
      const bad = [];
      const src = String(s.deskLan || '');
      if (hits(src, 'enabled') === 0) bad.push('桌面宿主的自报路径上没有「开关」这一格');
      if (hits(src, 'advertise') > 0) {
        const idx = src.indexOf('advertise');
        const before = src.slice(Math.max(0, idx - 500), idx);
        if (hits(before, 'enabled') === 0) {
          bad.push('自报调用点前面没有开关守卫 ⇒ 可能在没开共享时也在广播');
        }
      }
      return bad;
    },
  },
  {
    id: 'C8',
    group: 'C',
    what: '共享走 mDNS 那条路复用既有栈（不许新起一个 DNS-SD 实现）',
    file: 'shadow-desktop/src-tauri/Cargo.toml + src/mdns.rs',
    check(s) {
      const bad = [];
      if (hits(s.deskCargo, 'mdns-sd') === 0) bad.push('桌面端的 mDNS 依赖不见了 ⇒ 那条栈被换掉了');
      if (hits(s.deskMdns, 'mdns_sd') === 0) bad.push('src/mdns.rs 不用 mdns_sd 了 ⇒ 另起了一套实现');
      return bad;
    },
  },
  {
    id: 'C9',
    group: 'C',
    what: '不新增第三方依赖（mDNS / 网段判定不许引新 crate）',
    file: '桌面端 Cargo.toml + 大脑仓 Cargo.toml',
    check(s) {
      const bad = [];
      const suspects = ['mdns', 'dns-sd', 'zeroconf', 'if-addrs', 'network-interface', 'ipnetwork', 'ipnet', 'dns_sd'];
      for (const [label, src] of [
        ['桌面端 Cargo.toml', s.deskCargo],
        ['大脑仓 Cargo.toml', s.brainCargo],
      ]) {
        for (const name of depNames(src)) {
          if (suspects.indexOf(name) >= 0) bad.push(label + ' 里出现了疑似新依赖 ' + name);
        }
      }
      return bad;
    },
  },

  // ── D 组：口径与文档 ───────────────────────────────────────────────────
  {
    id: 'D1',
    group: 'D',
    what: '设计稿把三维白名单写成唯一真相源（设备 × 网段 × SSID）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    check(s) {
      const bad = [];
      const doc = s.docMain + NL + s.docNew;
      if (hits(doc, '唯一真相源') === 0) bad.push('设计稿里没有「唯一真相源」这句锚');
      for (const d of DIMENSIONS) {
        if (hits(doc, d) === 0) bad.push('设计稿里没有 ' + d + ' 这一维');
      }
      return bad;
    },
  },
  {
    id: 'D2',
    group: 'D',
    what: '设计稿写明换网语义＝冻结 + 自动恢复',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    check(s) {
      const bad = [];
      const doc = s.docMain + NL + s.docNew;
      if (hits(doc, '冻结') === 0) bad.push('设计稿里没有「冻结」这一格');
      if (hits(doc, '自动恢复') === 0 && hits(doc, '自动复原') === 0) bad.push('设计稿里没有「自动恢复」这一格');
      return bad;
    },
  },
  {
    id: 'D3',
    group: 'D',
    what: '设计稿写明自动化 / 开箱即用（自动识别、自动建议、一键加入）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    check(s) {
      const bad = [];
      const doc = s.docMain + NL + s.docNew;
      if (hits(doc, '开箱即用') === 0) bad.push('设计稿里没有「开箱即用」这一格');
      if (hits(doc, '一键') === 0) bad.push('设计稿里没有「一键」这一格');
      if (hits(doc, '自动识别') === 0 && hits(doc, '自动建议') === 0) bad.push('设计稿里没有「自动识别／自动建议」这一格');
      return bad;
    },
  },
  {
    id: 'D4',
    group: 'D',
    what: '设计稿写明 Android 权限例外（范围、影响面、拒绝后的降级路径）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    check(s) {
      const bad = [];
      const doc = s.docMain + NL + s.docNew;
      if (hits(doc, 'ACCESS_NEARBY_WIFI_DEVICES') === 0) bad.push('设计稿里没有写邻近 Wi-Fi 权限这一档');
      if (hits(doc, 'ACCESS_FINE_LOCATION') === 0) bad.push('设计稿里没有写位置权限这个例外');
      if (hits(doc, 'maxSdkVersion') === 0 && hits(doc, 'API 32') === 0 && hits(doc, '≤12') === 0) {
        bad.push('设计稿里没有写清例外的版本范围');
      }
      if (hits(doc, '降级') === 0) bad.push('设计稿里没有写降级路径');
      return bad;
    },
  },
  {
    id: 'D5',
    group: 'D',
    what: '设计稿写明闸的重锚口径（哪些 MUST_NOT 保留、哪些放行、哪些改成默认关）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    check(s) {
      const bad = [];
      const doc = s.docMain + NL + s.docNew;
      if (hits(doc, '重锚') === 0) bad.push('设计稿里没有「重锚」这一格');
      if (hits(doc, 'MUST_NOT') === 0 && hits(doc, '保留') === 0) bad.push('设计稿里没有写清哪些 MUST_NOT 保留');
      return bad;
    },
  },
  {
    id: 'D6',
    group: 'D',
    what: '设计稿写明落地页口径（规划中的不许写成已支持）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    check(s) {
      const bad = [];
      const doc = s.docMain + NL + s.docNew;
      if (hits(doc, '规划中') === 0) bad.push('设计稿里没有「规划中」这一档');
      if (hits(doc, '落地页') === 0) bad.push('设计稿里没有落地页口径');
      return bad;
    },
  },
  {
    id: 'D7',
    group: 'D',
    what: '换网不许删条目（授权冻结，不是立即撤销）',
    file: '大脑仓 src/lan_shared/auth.rs + 移动端 lan_shared.dart',
    check(s) {
      const bad = [];
      // ⚠️ **「撤销」不许被「换网」触发** ⇒ ⇒ 判据看的是**同一条**里
      //    「撤销 ＋ 网络维度」同时出现（换了网就撤 ⇒ 那就是违反裁定）；
      //    而「用户显式吊销那一把」是契约 §3.3 明写的行为 ⇒ ⇒ 不许误伤。
      for (const [label, src] of [['大脑仓', s.brainAuth], ['移动端', s.dartLan]]) {
        for (const line of String(src).split(NL)) {
          const lower = line.toLowerCase();
          const revokes = lower.indexOf('revoke') >= 0 || lower.indexOf('remove_entry') >= 0;
          if (!revokes) continue;
          const touchesNetwork =
            lower.indexOf('ssid') >= 0 ||
            lower.indexOf('cidr') >= 0 ||
            lower.indexOf('network') >= 0 ||
            lower.indexOf('identity') >= 0 ||
            lower.indexOf('leave') >= 0;
          if (touchesNetwork) {
            bad.push(label + ' 里有「离开网络即撤销」的路径 ⇒ 与「冻结 + 自动恢复」的裁定相反');
          }
        }
      }
      return bad;
    },
  },
  // ── E 组（移动端这一侧）：配对与凭据 ───────────────────────────────
  //
  // ⚠️ **契约 §8.2 那 12 条里，属于「大脑仓那一侧」的那几条**（E10 的 nonce
  //    去重缓存、E11 的共享面入口闸）**由大脑仓自己的闸落**
  //    （scripts/check-lan-shared-inference.mjs）⇒ ⇒ 这一组只落**移动端**
  //    自己能证明的那几条 ⇒ ⇒ 判据数只许增，不许把大脑那一侧的重写一遍。
  {
    id: 'E4',
    group: 'E',
    what: '配对码一次性 ＋ TTL 不许超过 120 秒（移动端本地状态机）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    check(s) {
      const bad = [];
      const src = s.kotlinLan;
      if (hits(src, 'PAIR_CODE_TTL_SECONDS = 120L') === 0) {
        bad.push('移动端的配对码 TTL 常量不是 120 秒');
      }
      if (hits(src, 'coerceIn(1L, PAIR_CODE_TTL_SECONDS)') === 0) {
        bad.push('移动端没有把 TTL 夹到 120（契约 §2.2：不许延长）');
      }
      if (hits(src, 'code_used') === 0) {
        bad.push('移动端没有「码用掉即废」那一格');
      }
      if (hits(src, '"code_used", true') === 0) {
        bad.push('移动端没有把码标成已用（一次性）');
      }
      return bad;
    },
  },
  {
    id: 'E5',
    group: 'E',
    what: '请求头五枚齐全（device-id / pair-id / timestamp / nonce / pair-sig）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    check(s) {
      const bad = [];
      for (const header of [
        'x-shadow-device-id',
        'x-shadow-pair-id',
        'x-shadow-timestamp',
        'x-shadow-nonce',
        'x-shadow-pair-sig',
      ]) {
        if (hits(s.kotlinLan, header) === 0) bad.push('移动端没有 ' + header + ' 这一枚头');
      }
      return bad;
    },
  },
  {
    id: 'E6',
    group: 'E',
    what: '签名字符串含 body 摘要（改了 body 签名必变）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    check(s) {
      const bad = [];
      const src = s.kotlinLan;
      if (hits(src, 'bodySha256') === 0) bad.push('移动端的签名字符串里没有 body 摘要');
      if (hits(src, 'EMPTY_BODY_SHA256') === 0) bad.push('移动端没有空体摘要那一枚常量');
      if (hits(src, 'SHA-256') === 0) bad.push('移动端没有算 body 摘要');
      return bad;
    },
  },
  {
    id: 'E7',
    group: 'E',
    what: '签名字符串含 query（改 query 不改 body 不能绕过）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    check(s) {
      const bad = [];
      const src = s.kotlinLan;
      if (hits(src, 'canonicalQuery') === 0) bad.push('移动端没有 canonical_query 那一格');
      if (hits(src, 'percentEncode') === 0) bad.push('移动端没有 query 的百分号编码');
      return bad;
    },
  },
  {
    id: 'E8',
    group: 'E',
    what: '签名字符串是九段、按固定顺序（v1 / method / path / query / body / ts / nonce / pair / device）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    check(s) {
      const bad = [];
      const src = s.kotlinLan;
      const segments = [
        'SIGNING_VERSION',
        'method.uppercase',
        'path,',
        'query,',
        'bodySha256,',
        'timestamp.toString()',
        'nonce,',
        'pairId,',
        'peerDeviceId,',
      ];
      let cursor = -1;
      for (const segment of segments) {
        const at = src.indexOf(segment, cursor + 1);
        if (at < 0) {
          bad.push('签名字符串里找不到这一段：' + segment);
          return bad;
        }
        cursor = at;
      }
      return bad;
    },
  },
  {
    id: 'E9',
    group: 'E',
    what: '时间窗有界（|now - timestamp| <= 120 秒）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    check(s) {
      const bad = [];
      if (hits(s.kotlinLan, 'TIMESTAMP_WINDOW_SECONDS = 120L') === 0) {
        bad.push('移动端没有那枚 120 秒的时间窗常量');
      }
      return bad;
    },
  },
  {
    id: 'E11',
    group: 'E',
    what: '密钥为空 ⇒ 一律拒绝（fail-closed，不许「空即放行」）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    check(s) {
      const bad = [];
      const src = s.kotlinLan;
      if (hits(src, 'CREDENTIAL_MISSING') === 0) {
        bad.push('移动端没有「缺凭据」那个拒绝路径');
      }
      if (hits(src, 'secret.isNullOrEmpty()') === 0) {
        bad.push('移动端没有「密钥为空 ⇒ 拒绝」那一格');
      }
      return bad;
    },
  },
  {
    id: 'E12',
    group: 'E',
    what: '密钥不进日志（共享那一族不许把密钥/HMAC/票据全文打出来）',
    file: 'shadow-mobile android/.../lan/** + shadow-mobile/lib/**',
    check(s) {
      const bad = [];
      const lines = String(s.kotlinLan).split(NL).concat(String(s.dartPairing).split(NL));
      for (const line of lines) {
        const lower = line.toLowerCase();
        const isLog = lower.indexOf('log.') >= 0 || lower.indexOf('print(') >= 0;
        if (!isLog) continue;
        if (lower.indexOf('secret') >= 0 || lower.indexOf('pair_sig') >= 0) {
          bad.push('这一行把凭据打出来了：' + line.trim());
        }
      }
      return bad;
    },
  },

  // ── F 组（移动端这一侧）：能力与审计 ───────────────────────────────
  {
    id: 'F1',
    group: 'F',
    what: '共享面只挂 /lan/*（不许把共享推理做成对外通用推理 API）',
    file: 'shadow-mobile android/.../lan/LanSharedPairingSurface.kt',
    check(s) {
      const bad = [];
      // ⚠️ **只扫代码**（去注释）—— 注释里提到 /shadow/v1/identity 那一格
      //    是「端脑的身份从哪儿取」，**不是**共享面挂了那条路由。
      const src = stripAll(String(s.kotlinLan));
      for (const leak of ['/v1/chat', '/v1/embeddings', '/hippocampus/', '/shadow/v1/']) {
        if (hits(src, leak) > 0) bad.push('移动端共享面里出现了 ' + leak + ' ⇒ 不是 /lan/* 那一族');
      }
      if (hits(src, '/lan/pair/claim') === 0) {
        bad.push('移动端共享面没有 /lan/pair/claim 这一条');
      }
      return bad;
    },
  },
  {
    id: 'F3',
    group: 'F',
    what: '能力词表与大脑仓 Capability::ALL 同源（11 枚）＋ video_gen 不暴露',
    file: 'shadow-mobile/lib/services/lan_shared_pairing.dart',
    check(s) {
      const bad = [];
      const src = String(s.dartPairing);
      const words = [
        'llm', 'asr', 'tts', 'vad', 'rerank', 'embedding',
        'vision', 'forecast', 'image_gen', 'video_gen', 'translation',
      ];
      for (const word of words) {
        if (hits(src, "'" + word + "'") === 0) bad.push('移动端能力词表里没有 ' + word);
      }
      // ⚠️ video_gen 那一格是硬的：它没有那条路 ⇒ ⇒ 不许列进「共享面真的提供」。
      const exposed = (src.match(/lanExposedCapabilities[\s\S]{0,800}?\]/) || [''])[0];
      if (hits(exposed, 'video_gen') > 0) bad.push('video_gen 被列进了「共享面真的提供」那一档');
      if (hits(src, "lanCapabilityRoutes") === 0) bad.push('移动端没有能力到路由的映射表');
      return bad;
    },
  },
  {
    id: 'F6',
    group: 'F',
    what: '记忆 v1 只给读（授权表里的记忆模式只允许 read）',
    file: 'shadow-mobile/lib/services/lan_shared_pairing.dart',
    check(s) {
      const bad = [];
      const src = String(s.dartPairing);
      if (hits(src, "memoryModes.where((m) => m == 'read')") === 0) {
        bad.push('移动端的授权表没有把记忆模式过滤成只读');
      }
      if (hits(src, "'zones'") === 0) bad.push('移动端的授权表里没有 memory.zones 那一格');
      if (hits(src, "'modes'") === 0) bad.push('移动端的授权表里没有 memory.modes 那一格');
      return bad;
    },
  },
  {
    id: 'F7',
    group: 'F',
    what: '审计字段齐（at / actor / action / capability / result / reason / network / pair_id / request_id）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    check(s) {
      const bad = [];
      const src = String(s.kotlinLan);
      for (const field of [
        '"at"', '"actor"', '"action"', '"capability"', '"result"',
        '"reason"', '"network"', '"pair_id"', '"request_id"',
      ]) {
        if (hits(src, field) === 0) bad.push('移动端的审计里少了 ' + field + ' 这一格');
      }
      return bad;
    },
  },
  {
    id: 'F9',
    group: 'F',
    what: '审计里不许有凭据（secret / 签名 / 明文码）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    check(s) {
      const bad = [];
      const src = String(s.kotlinLan);
      const start = src.indexOf('private fun audit(');
      if (start < 0) {
        bad.push('读不到移动端那个写审计的函数');
        return bad;
      }
      const ends = ['\n    }', '\n  }']
        .map((p) => src.indexOf(p, start))
        .filter((i) => i > start);
      const end = ends.length ? Math.min.apply(null, ends) : src.length;
      const body = src.slice(start, end);
      for (const word of ['secret', 'pair_secret', 'pair_sig', 'nonce']) {
        if (body.toLowerCase().indexOf(word) >= 0) {
          bad.push('审计那一段里出现了 ' + word + ' ⇒ 审计不许含凭据');
        }
      }
      return bad;
    },
  },

  // ── G 组（移动端这一侧）：两端调用面 ───────────────────────────────
  {
    id: 'G2',
    group: 'G',
    what: '移动端 lanShared 的 op 名单两端一致（Dart 侧清单 ＝ Kotlin 侧分支）',
    file: 'shadow-mobile lib/services/lan_shared.dart + android/.../lan/LanSharedBridge.kt',
    check(s) {
      const bad = [];
      const kotlinOps = new Set();
      const whenAt = String(s.kotlinLan).indexOf('when (op)');
      if (whenAt < 0) {
        bad.push('Kotlin 侧读不到那个 op 分派');
        return bad;
      }
      const whenBody = String(s.kotlinLan).slice(whenAt, whenAt + 4000);
      const pattern = /"([A-Za-z][A-Za-z0-9]*)"\s*->/g;
      let match;
      while ((match = pattern.exec(whenBody)) !== null) kotlinOps.add(match[1]);
      if (kotlinOps.size === 0) {
        bad.push('Kotlin 侧的 op 分派里一条分支都没读到');
        return bad;
      }
      const dart = String(s.dartLan) + NL + String(s.dartPairing);
      const dartOps = new Set();
      const dartPattern = /_(?:op|native)\('([A-Za-z][A-Za-z0-9]*)'/g;
      let dartMatch;
      while ((dartMatch = dartPattern.exec(dart)) !== null) dartOps.add(dartMatch[1]);
      for (const op of kotlinOps) {
        if (dart.indexOf("'" + op + "'") < 0) {
          bad.push('Kotlin 侧有 ' + op + ' 这一条，Dart 侧没有 ⇒ 两端 op 名单不同形');
        }
      }
      for (const op of dartOps) {
        if (!kotlinOps.has(op)) {
          bad.push('Dart 侧调了 ' + op + '，Kotlin 侧没有这一条 ⇒ 那一跳会 MissingPluginException');
        }
      }
      return bad;
    },
  },
  {
    id: 'G3',
    group: 'G',
    what: '两端共用的 JSON 键名逐字一致（授权表 / 认领 / 票据 / 审计）',
    file: 'shadow-mobile lib/** + android/.../lan/**',
    check(s) {
      const bad = [];
      const dart = String(s.dartLan) + NL + String(s.dartPairing);
      const kotlin = String(s.kotlinLan);
      for (const key of [
        'peer_device_id', 'pair_id', 'claim_id', 'code_masked',
        'peer_instance_name', 'grants', 'device_id', 'expires_at',
        'issued_at', 'state', 'requested',
      ]) {
        if (hits(dart, key) === 0) bad.push('Dart 侧没有 ' + key + ' 这一格');
        if (hits(kotlin, key) === 0) bad.push('Kotlin 侧没有 ' + key + ' 这一格');
      }
      return bad;
    },
  },
  {
    id: 'G4',
    group: 'G',
    what: '移动端有配对入口 UI（能发起、能输码、能确认、能吊销）',
    file: 'shadow-mobile/lib/widgets/settings/lan_shared_settings_group.dart + lib/screens/lan_shared_pairing_screen.dart',
    check(s) {
      const bad = [];
      const screen = String(s.dartPairing);
      if (hits(screen, 'LanSharedPairingScreen') === 0) {
        bad.push('移动端没有那一页配对面');
      }
      for (const action of ['pairBegin', 'pairClaim', 'pairDecide', 'pairRevoke']) {
        if (hits(screen, action) === 0) {
          bad.push('配对面里没有 ' + action + ' 那一格');
        }
      }
      return bad;
    },
  },
];


// ---------------------------------------------------------------------------
// 收源
// ---------------------------------------------------------------------------

/** 收齐判据源。⚠️ **读不到就是读不到**（不许用空串当「没问题」）⇒ ⇒
 *  调用方据「关键源缺失」判退出码 2。 */
export function collect(brainRoot) {
  const deskSrc = join(REPO, 'shadow-desktop', 'src-tauri', 'src');
  const brainSrc = join(brainRoot, 'src');
  const s = {};
  s.brainAuth = readIfExists(join(brainSrc, 'lan_shared', 'auth.rs'));
  s.brainIdentity = readIfExists(join(brainSrc, 'lan_shared', 'identity.rs'));
  s.brainFace = readIfExists(join(brainSrc, 'lan_shared', 'face.rs'));
  s.brainSurface = readIfExists(join(brainSrc, 'surface.rs'));
  s.brainMdnsAdvertise = readIfExists(join(brainSrc, 'mds_discovery', 'advertise.rs'));
  s.brainConfig = readIfExists(join(brainRoot, 'config.example.yaml'));
  s.brainCargo = readIfExists(join(brainRoot, 'Cargo.toml'));
  s.deskHttp = readIfExists(join(deskSrc, 'encephalon_http.rs'));
  s.deskMdns = readIfExists(join(deskSrc, 'mdns.rs'));
  s.deskLib = readIfExists(join(deskSrc, 'lib.rs'));
  s.deskLan = readDirAll(join(deskSrc, 'lan_shared'), ['.rs']);
  s.deskLanFace = s.deskLan;
  s.deskLanIdentity = s.deskLan;
  s.deskCargo = readIfExists(join(REPO, 'shadow-desktop', 'src-tauri', 'Cargo.toml'));
  s.tsClient = readIfExists(join(REPO, 'shadow-desktop', 'src', 'lib', 'lanSharedClient.ts'));
  s.tsCard = readDirAll(join(REPO, 'shadow-desktop', 'src', 'components', 'settings'), ['.tsx']);
  s.i18nZh = readIfExists(join(REPO, 'shadow-desktop', 'src', 'i18n', 'zh-CN.json'));
  s.i18nEn = readIfExists(join(REPO, 'shadow-desktop', 'src', 'i18n', 'en-US.json'));
  s.dartLan = readDirAll(join(REPO, 'shadow-mobile', 'lib'), ['.dart']);
  s.mobileSettings = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'screens', 'settings_screen.dart'));
  s.manifest = readIfExists(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'));
  s.kotlin = readDirAll(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main'), ['.kt']);
  // ⚠️ **第 1 刀（移动端）那两份源** —— E/F/G 三组里属于本端的那几条读它们。
  s.kotlinLan = readDirAll(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'lan'), ['.kt']);
  s.dartPairing = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'services', 'lan_shared_pairing.dart')) + NL + readIfExists(join(REPO, 'shadow-mobile', 'lib', 'screens', 'lan_shared_pairing_screen.dart'));
  s.docMain = readIfExists(join(REPO, 'docs', 'superpowers', 'architecture', '2026-12-11-lan-brain-mesh-and-shared-authorization.md'));
  s.docNew = readIfExists(join(REPO, 'docs', 'superpowers', 'architecture', '2026-12-13-lan-shared-auth-foundation.md'));
  return s;
}

/** 关键源（缺了就「判不了」，而不是「没问题」）。 */
const CRITICAL = [
  ['brainAuth', '大脑仓 src/lan_shared/auth.rs'],
  ['brainIdentity', '大脑仓 src/lan_shared/identity.rs'],
  ['brainFace', '大脑仓 src/lan_shared/face.rs'],
  ['deskHttp', 'shadow-desktop/src-tauri/src/encephalon_http.rs'],
  ['deskMdns', 'shadow-desktop/src-tauri/src/mdns.rs'],
  ['deskLan', 'shadow-desktop/src-tauri/src/lan_shared/'],
  ['dartLan', 'shadow-mobile/lib/（含 lan_shared.dart）'],
  ['kotlinLan', 'shadow-mobile/android/.../lan/*.kt（第 1 刀原生那一跳）'],
  ['dartPairing', 'shadow-mobile/lib/services/lan_shared_pairing.dart ＋ lib/screens/lan_shared_pairing_screen.dart'],
  ['manifest', 'shadow-mobile/android/app/src/main/AndroidManifest.xml'],
  ['docMain', '设计稿主稿'],
  ['docNew', '设计稿第 0 刀专章'],
];

/** 纯函数：各源 ⇒ ⇒ 结论。零 I/O ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。 */
export function evaluate(sources) {
  const findings = [];
  for (const rule of RULES) {
    let bad;
    try {
      bad = rule.check(sources) || [];
    } catch (e) {
      bad = ['判据自己抛了：' + (e && e.message ? e.message : String(e))];
    }
    for (const detail of bad) findings.push({ rule: rule.id, group: rule.group, file: rule.file, detail });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// 自检（变异 ⇒ 必须判红）
// ---------------------------------------------------------------------------

/** 一份「全都对」的合成源。 */
function goodSources() {
  const s = {};
  s.brainAuth = [
    'pub struct WhitelistEntry { pub id: String, pub peer_device_id: String, pub cidr: Option<Cidr>, pub ssid: Option<String>, pub require: Vec<Dimension>, pub enabled: bool }',
    'pub enum DenyReason { NoEntry, PeerMismatch, CidrMismatch, SsidMismatch, IdentityUnavailable(String) }',
    'fn decide(&self, peer_device_id: &str, network: &NetworkIdentity) -> AuthDecision {',
    '  if self.entries.is_empty() { return Denied(NoEntry); }',
    '  for e in &self.entries {',
    '    if !e.enabled { continue; }',
    '    if e.peer_device_id != peer_device_id { continue; }',
    '    if e.require.contains(&Dimension::Cidr) { match (network.cidr, e.cidr) { (Some(a), Some(b)) => { if !b.contains(a) { continue; } }, _ => return Denied(IdentityUnavailable("cidr".into())) } }',
    '    if e.require.contains(&Dimension::Ssid) { match (network.ssid.as_ref(), e.ssid.as_ref()) { (Some(a), Some(b)) => { if a != b { continue; } }, _ => return Denied(IdentityUnavailable("ssid".into())) } }',
    '    return Allowed(e.id.clone());',
    '  }',
    '  Denied(NoEntry)',
    '}',
    'fn suggest_entry(&self, peer_device_id: &str, network: &NetworkIdentity) -> WhitelistEntry {',
    '  let mut require = vec![Dimension::Device];',
    '  if network.cidr.is_some() { require.push(Dimension::Cidr); }',
    '  if network.ssid.is_some() { require.push(Dimension::Ssid); }',
    '  WhitelistEntry { id: "p-0001".into(), peer_device_id: peer_device_id.into(), cidr: network.cidr, ssid: network.ssid.clone(), require, enabled: true }',
    '}',
  ].join(NL);
  s.brainIdentity = [
    'pub enum NetKind { Wifi, Ethernet, Cellular, Vpn, Unknown }',
    'pub struct NetworkIdentity { pub device_id: String, pub ssid: Option<String>, pub cidr: Option<Cidr>, pub kind: NetKind }',
    'pub enum Dimension { Device, Cidr, Ssid }',
    "impl Dimension { pub fn as_str(&self) -> &str { match self { Dimension::Device => \"device\", Dimension::Cidr => \"cidr\", Dimension::Ssid => \"ssid\" } } }",
  ].join(NL);
  s.brainFace = [
    'pub fn start_shared_face(table: AuthTable, provider: Arc<dyn NetworkIdentityProvider>) -> Result<SharedFaceHandle, String> {',
    '  let listener = tokio::net::TcpListener::bind(("0.0.0.0", 0)).await?; // bind-exposure: 共享面按设计暴露到局域网',
    '  let addr = listener.local_addr()?;',
    '  Ok(SharedFaceHandle { addr })',
    '}',
  ].join(NL);
  s.brainSurface = 'pub fn build_brain_face(state: &mut AppState) -> Router { Router::new().route("/v1/chat/completions", post(chat)) }';
  s.brainMdnsAdvertise = 'pub fn brain_announcement(device_id: &str, instance_name: &str, port: u16) -> ServiceInstance { ServiceInstance::new("instance_type", "encephalon_id") }';
  s.brainConfig = 'mds_discovery:' + NL + '  enabled: false' + NL;
  s.brainCargo = '[dependencies]' + NL + 'serde = "1"' + NL;
  s.deskHttp = 'pub const BIND_ADDR: SocketAddr = SocketAddr::new(Ipv4Addr::LOCALHOST.into(), 0);';
  s.deskMdns = 'use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};' + NL + 'pub const BRAIN_SERVICE_TYPE: &str = "_ibloc-brain._tcp";';
  s.deskLib = 'mod lan_shared;';
  s.deskLan = [
    'pub struct SharedFaceHandle { pub addr: SocketAddr }',
    'pub fn start(...) { let addr = listener.local_addr().unwrap(); if !sharing_enabled() { return; } advertise_brain(port); }',
    'let sharing_enabled: bool = false;',
  ].join(NL);
  s.deskLanFace = s.deskLan;
  s.deskLanIdentity = [
    'fn collect_ssid() -> Option<String> { let out = Command::new("netsh").args(["wlan", "show", "interfaces"]).output().ok()?; parse(out) }',
    'fn collect_cidr() -> Option<Cidr> { let out = Command::new("powershell").args(["-Command", "Get-NetIPAddress | ConvertTo-Json"]).output().ok()?; parse(out) }',
    'fn device_id() -> String { "device-abc".into() }',
  ].join(NL);
  s.deskCargo = '[dependencies]' + NL + 'mdns-sd = "0.11"' + NL;
  s.tsClient = 'export async function lanSharedStatus() { return invoke("lan_shared_status"); }' + NL +
    'export async function lanSharedSetEnabled(e: boolean) { return invoke("lan_shared_set_enabled", { enabled: e }); }';
  s.tsCard = 'export function LanSharedCard() { return <div onClick={() => lanSharedSetEnabled(true)}>lan_shared</div>; }';
  s.i18nZh = '{ "settings": { "lanShared": "局域网大脑共享" } }';
  s.i18nEn = '{ "settings": { "lanShared": "LAN brain sharing" } }';
  s.dartLan = [
    'class LanSharedEntry { final String peerDeviceId; final String? cidr; final String? ssid; final List<String> require; final bool enabled; }',
    'bool sharingEnabled = false;',
    "String? decide(String peerDeviceId, LanIdentity identity) {",
    "  if (entries.isEmpty) return 'no_entry';",
    '  for (final e in entries) {',
    '    if (!e.enabled) continue;',
    '    if (e.peerDeviceId != peerDeviceId) continue;',
    "    if (e.require.contains('cidr')) { if (identity.cidr == null || e.cidr == null) return 'identity_unavailable'; if (!inCidr(identity.cidr!, e.cidr!)) continue; }",
    "    if (e.require.contains('ssid')) { if (identity.ssid == null || e.ssid == null) return 'identity_unavailable'; if (identity.ssid != e.ssid) continue; }",
    "    return 'allowed';",
    '  }',
    "  return 'no_entry';",
    '}',
    "LanSharedEntry suggest(String peerDeviceId, LanIdentity identity) { final req = <String>['device']; if (identity.cidr != null) req.add('cidr'); if (identity.ssid != null) req.add('ssid'); return LanSharedEntry(peerDeviceId: peerDeviceId, cidr: identity.cidr, ssid: identity.ssid, require: req, enabled: true); }",
    "Map<String, dynamic> toJson() => {'peer_device_id': peerDeviceId, 'cidr': cidr, 'ssid': ssid, 'require': require, 'enabled': enabled};",
    "Future<void> _ops() async {",
    "  await _op('setEnabled');",
    "  await _op('status');",
    "  await _op('list');",
    "  await _op('addCurrentPeer');",
    "  await _op('remove');",
    "  await _op('browse');",
    "  await _op('pairBegin');",
    "  await _op('pairClaims');",
    "  await _op('pairDecide');",
    "  await _op('pairList');",
    "  await _op('pairRevoke');",
    "  await _op('peerInfer');",
    "  await _op('pairClaim');",
    "  await _op('pairTicketList');",
    "  await _op('pairTicketDelete');",
    "  await _op('pairAudit');",
    "}",
  ].join(NL);
  s.mobileSettings = "import 'lan_shared.dart';" + NL + 'LanSharedSettingsGroup(),';
  s.manifest = [
    '<manifest>',
    '  <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '  <uses-permission android:name="android.permission.ACCESS_NEARBY_WIFI_DEVICES" />',
    '  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="32" />',
    '</manifest>',
  ].join(NL);
  s.kotlin = [
    'fun currentSsid(): String? { val info = wifi.connectionInfo; return info?.ssid }',
    'fun currentCidr(): String? { return null }',
    'fun deviceId(): String? { return null }',
    'val PERM = "ACCESS_NEARBY_WIFI_DEVICES"',
  ].join(NL);
  s.kotlinLan = [
    'class LanSharedBridge {',
    '  const val PAIR_CODE_TTL_SECONDS = 120L',
    '  const val TIMESTAMP_WINDOW_SECONDS = 120L',
    '  const val EMPTY_BODY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"',
    '  const val HEADER_DEVICE_ID = "x-shadow-device-id"',
    '  const val HEADER_PAIR_ID = "x-shadow-pair-id"',
    '  const val HEADER_TIMESTAMP = "x-shadow-timestamp"',
    '  const val HEADER_NONCE = "x-shadow-nonce"',
    '  const val HEADER_PAIR_SIG = "x-shadow-pair-sig"',
    '  fun canonicalString(method: String, path: String, query: String, bodySha256: String, timestamp: Long, nonce: String, pairId: String, peerDeviceId: String): String {',
    '    return listOf(',
    '      SIGNING_VERSION,',
    '      method.uppercase(Locale.US),',
    '      path,',
    '      query,',
    '      bodySha256,',
    '      timestamp.toString(),',
    '      nonce,',
    '      pairId,',
    '      peerDeviceId,',
    '    ).joinToString(LF)',
    '  }',
    '  fun canonicalQuery(query: Map<String, List<String>>): String { return percentEncode(query) }',
    '  fun percentEncode(value: String): String { return value }',
    '  fun bodySha256(body: ByteArray): String { MessageDigest.getInstance("SHA-256").digest(body) }',
    '  val ttl = requested.toLong().coerceIn(1L, PAIR_CODE_TTL_SECONDS)',
    '  pending.put("code_used", true)',
    '  if (secret.isNullOrEmpty()) { result.error("CREDENTIAL_MISSING", "这一对没有密钥", null) }',
    '  val route = "/lan/pair/claim"',
    '    private fun audit(action: String, actor: String, result: String, reason: String?, pairId: String?, capability: String? = null, requestId: String? = null, model: String? = null) {',
    '      record.put("at", isoOf(System.currentTimeMillis()))',
    '      record.put("actor", actor)',
    '      record.put("action", action)',
    '      record.put("capability", capability)',
    '      record.put("result", result)',
    '      record.put("reason", reason)',
    '      record.put("network", network)',
    '      record.put("pair_id", pairId)',
    '      record.put("request_id", requestId)',
    '      record.put("model", model)',
    '    }',
    '  fun handle(call: MethodCall, result: Result) {',
    '    when (op) {',
    '      "setEnabled" -> {}',
    '      "status" -> {}',
    '      "list" -> {}',
    '      "addCurrentPeer" -> {}',
    '      "remove" -> {}',
    '      "browse" -> {}',
    '      "pairBegin" -> {}',
    '      "pairClaims" -> {}',
    '      "pairDecide" -> {}',
    '      "pairList" -> {}',
    '      "pairRevoke" -> {}',
    '      "peerInfer" -> {}',
    '      "pairClaim" -> {}',
    '      "pairTicketList" -> {}',
    '      "pairTicketDelete" -> {}',
    '      "pairAudit" -> {}',
    '    }',
    '  }',
    '  record.put("peer_device_id", peerDeviceId)',
    '  record.put("pair_id", pairId)',
    '  record.put("device_id", deviceId)',
    '  record.put("expires_at", expiresAt)',
    '  record.put("issued_at", issuedAt)',
    '  record.put("state", state)',
    '  record.put("grants", grants)',
    '  record.put("peer_instance_name", peerInstanceName)',
    '  claim.put("claim_id", claimId)',
    '  claim.put("code_masked", maskCode(code))',
    '  body.put("requested", requested)',
  ].join(NL);
  s.dartPairing = [
    "const List<String> lanCapabilityWords = <String>['llm', 'asr', 'tts', 'vad', 'rerank', 'embedding', 'vision', 'forecast', 'image_gen', 'video_gen', 'translation'];",
    "const List<String> lanExposedCapabilities = <String>['llm', 'asr', 'tts', 'vad', 'rerank', 'embedding', 'vision', 'forecast', 'image_gen', 'translation'];",
    "const Map<String, String> lanCapabilityRoutes = <String, String>{'llm': '/lan/infer', 'embedding': '/lan/infer'};",
    "Map<String, dynamic> toJson() => {'memory': {'zones': memoryZones, 'modes': memoryModes.where((m) => m == 'read')}};",
    "class LanPairingView { final String peer_device_id = ''; final String pair_id = ''; final String claim_id = ''; final String code_masked = ''; final String peer_instance_name = ''; final String device_id = ''; final String expires_at = ''; final String issued_at = ''; final String state = ''; final List<String> requested = const []; final Map<String, dynamic> grants = const {}; }",
    "class LanSharedPairingScreen extends ConsumerStatefulWidget { const LanSharedPairingScreen({super.key}); }",
    "Future<void> pairBegin() async { await _op('pairBegin'); }",
    "Future<void> pairClaim() async { await _op('pairClaim'); }",
    "Future<void> pairDecide() async { await _op('pairDecide'); }",
    "Future<void> pairRevoke() async { await _op('pairRevoke'); }",
  ].join(NL);  s.docMain = '白名单三维：唯一真相源（设备 device × 网段 cidr × Wi-Fi ssid）。换网语义：冻结 + 自动恢复。自动化与开箱即用：一键加入、自动识别、自动建议。';
  s.docNew = '权限例外：Android 13+ 用 ACCESS_NEARBY_WIFI_DEVICES；≤12（API 32）需要 ACCESS_FINE_LOCATION，maxSdkVersion=32。拒绝 ⇒ 降级为按网段判定。闸的重锚口径：MUST_NOT 保留哪些、放行哪些、默认关哪些。落地页口径：第 1/2/3 刀仍是规划中。';
  return s;
}

/** 每条判据一个变异：喂进去必须判红。 */
function mutations() {
  const good = goodSources();
  const muts = [];
  const mut = (rule, patch, why) => muts.push({ rule, why, sources: patch({ ...good }) });

  mut('A1', (s) => { s.brainAuth = s.brainAuth.split('peer_device_id').join('peer_id'); s.dartLan = s.dartLan.split('peer_device_id').join('peer_id').split('peerDeviceId').join('peerId'); return s; }, '两端字段改名');
  mut('A2', (s) => { s.brainIdentity = s.brainIdentity.split('ssid').join('wifi'); s.dartLan = s.dartLan.split('ssid').join('wifi'); return s; }, '维度词表改了');
  mut('A3', (s) => { s.brainAuth = s.brainAuth.replace('if e.peer_device_id != peer_device_id { continue; }', 'if e.peer_device_id == peer_device_id || e.ssid == network.ssid.clone().unwrap_or_default() { return Allowed(e.id.clone()); }'); return s; }, '设备维度被短路成任一维通过');
  mut('A4', (s) => { s.brainAuth = s.brainAuth.replace('if self.entries.is_empty() { return Denied(NoEntry); }', ''); s.dartLan = s.dartLan.replace("if (entries.isEmpty) return 'no_entry';", ''); return s; }, '默认拒绝那一格被删');
  mut('A5', (s) => { s.brainAuth = s.brainAuth.split('IdentityUnavailable').join('Ok'); s.dartLan = s.dartLan.split('identity_unavailable').join('ok'); return s; }, '缺维不再拒绝');
  mut('A6', (s) => { s.brainAuth = s.brainAuth.replace('if network.ssid.is_some() { require.push(Dimension::Ssid); }', 'require.push(Dimension::Ssid);'); s.dartLan = s.dartLan.replace("if (identity.ssid != null) req.add('ssid');", "req.add('ssid');"); return s; }, '自动建议硬编码三维');
  mut('A7', (s) => { s.brainAuth = s.brainAuth.replace('pub enabled: bool', 'pub enabled: bool, pub pair_secret: String'); return s; }, '条目里塞凭据');
  mut('A8', (s) => { s.dartLan = s.dartLan.split('require').join('dims'); return s; }, '两端字段不同形');
  mut('B1', (s) => { s.deskHttp = 'pub const BIND_ADDR: SocketAddr = SocketAddr::new(Ipv4Addr::UNSPECIFIED.into(), 60080);'; return s; }, '脑面改成宽绑 + 写死端口');
  mut('B2', (s) => { s.deskLanFace = 'pub fn start() {}'; s.brainFace = 'pub fn start() {}'; return s; }, '共享面没有独立监听');
  mut('B3', (s) => { s.brainSurface = 'pub fn build_brain_face(state: &mut AppState) -> Router { Router::new().route("/lan/status", get(status)).route("/v1/chat", post(chat)) }'; return s; }, '共享面混进脑面');
  mut('B4', (s) => { s.deskLanFace = 'let l = TcpListener::bind(("0.0.0.0", 0)).await;'; s.brainFace = 'let l = TcpListener::bind(("0.0.0.0", 0)).await;'; return s; }, '宽绑没有逃生阀标记');
  mut('B5', (s) => { s.deskLan = s.deskLan.replace('let sharing_enabled: bool = false;', 'let sharing_enabled: bool = true;'); s.dartLan = s.dartLan.replace('bool sharingEnabled = false;', 'bool sharingEnabled = true;'); return s; }, '共享默认开');
  mut('B6', (s) => { s.tsCard = 'export function LanSharedCard() { return null; }'; s.tsClient = 'export const x = 1;'; s.mobileSettings = '// nothing'; return s; }, '两端都没有可见的开关');
  mut('C1', (s) => { s.dartLan = s.dartLan.split('ssid').join('wifi'); return s; }, '移动端没有 SSID 这一维');
  mut('C2', (s) => { s.deskLanIdentity = 'fn device_id() -> String { "device-abc".into() }'; return s; }, '桌面端没有自动识别');
  mut('C3', (s) => { s.manifest = s.manifest.replace(' android:maxSdkVersion="32"', ''); return s; }, '位置权限没有版本上限');
  mut('C4', (s) => { s.kotlin = 'fun currentSsid(): String { return "x" }'; return s; }, 'Kotlin 没有拿不到就 null 的分支');
  mut('C5', (s) => { s.deskMdns = s.deskMdns + NL + 'fn txt() { ("admin_token", token) }'; return s; }, 'TXT 里带凭据');
  mut('C6', (s) => { s.deskLan = s.deskLan.split('local_addr').join('const_port'); return s; }, '自报端口不是真监听');
  mut('C7', (s) => { s.deskLan = 'fn start() { advertise_brain(60080); }'; return s; }, '自报没有开关守卫');
  mut('C8', (s) => { s.deskCargo = s.deskCargo.split('mdns-sd').join('other-dns'); s.deskMdns = s.deskMdns.split('mdns_sd').join('other_dns'); return s; }, '另起了一套 DNS-SD');
  mut('C9', (s) => { s.brainCargo = s.brainCargo + NL + 'mdns = "0.1"'; return s; }, '新增了第三方依赖');
  mut('D1', (s) => { s.docMain = '局域网共享设计'; s.docNew = ''; return s; }, '设计稿没有写唯一真相源');
  mut('D2', (s) => { s.docMain = s.docMain.replace('冻结', '').replace('自动恢复', ''); return s; }, '设计稿没有写换网语义');
  mut('D3', (s) => { s.docMain = s.docMain.replace('开箱即用', '').replace('一键', ''); return s; }, '设计稿没有写自动化');
  mut('D4', (s) => { for (const k of ['docMain', 'docNew']) s[k] = s[k].replace('ACCESS_NEARBY_WIFI_DEVICES', '').replace('ACCESS_FINE_LOCATION', ''); return s; }, '设计稿没有写权限例外');
  mut('D5', (s) => { for (const k of ['docMain', 'docNew']) s[k] = s[k].replace('重锚', ''); return s; }, '设计稿没有写闸的重锚口径');
  mut('D6', (s) => { for (const k of ['docMain', 'docNew']) s[k] = s[k].replace('规划中', '').replace('落地页', ''); return s; }, '设计稿没有写落地页口径');
  mut('D7', (s) => { s.brainAuth = s.brainAuth + NL + 'fn revoke_on_leave(ssid: &str) { self.entries.clear(); }'; return s; }, '离开网络即撤销');
  // ── 第 1 刀（移动端）那几条的变异 ──────────────────────────────────────
  mut('E4', (s) => { s.kotlinLan = s.kotlinLan.split('PAIR_CODE_TTL_SECONDS = 120L').join('PAIR_CODE_TTL_SECONDS = 600L'); return s; }, '配对码 TTL 改成 600 秒');
  mut('E5', (s) => { s.kotlinLan = s.kotlinLan.split('const val HEADER_NONCE = "x-shadow-nonce"').join('const val HEADER_NONCE = "x-shadow-xxxx"'); return s; }, '少一枚头');
  mut('E6', (s) => { s.kotlinLan = s.kotlinLan.split('bodySha256').join('nothingDigest'); return s; }, '签名串里去掉 body 摘要');
  mut('E7', (s) => { s.kotlinLan = s.kotlinLan.split('canonicalQuery').join('noQueryAtAll'); return s; }, '签名串里去掉 query');
  mut('E8', (s) => { s.kotlinLan = s.kotlinLan.split('bodySha256,' + NL + '      timestamp.toString(),').join('timestamp.toString(),' + NL + '      bodySha256,'); return s; }, '签名串两段对调');
  mut('E9', (s) => { s.kotlinLan = s.kotlinLan.split('TIMESTAMP_WINDOW_SECONDS = 120L').join('TIMESTAMP_WINDOW_SECONDS = 3600L'); return s; }, '时间窗改成 3600 秒');
  mut('E11', (s) => { s.kotlinLan = s.kotlinLan.split('CREDENTIAL_MISSING').join('CREDENTIAL_WHATEVER'); return s; }, '没有「密钥为空 ⇒ 拒绝」那一格');
  mut('E12', (s) => { s.kotlinLan = s.kotlinLan + NL + 'Log.w(TAG, "secret " + secret)'; return s; }, '把密钥打进日志');
  mut('F1', (s) => { s.kotlinLan = s.kotlinLan.split('/lan/pair/claim').join('/v1/chat/completions'); return s; }, '共享面挂上 /v1/*');
  mut('F3', (s) => { s.dartPairing = s.dartPairing.split("'image_gen'").join("'imagegen'"); return s; }, '能力词拼错');
  mut('F6', (s) => { s.dartPairing = s.dartPairing.split("memoryModes.where((m) => m == 'read')").join('memoryModes'); return s; }, '记忆模式不再只给读');
  mut('F7', (s) => { s.kotlinLan = s.kotlinLan.split('"request_id"').join('"rid"'); return s; }, '审计少一格');
  mut('F9', (s) => { s.kotlinLan = s.kotlinLan.split('record.put("at", isoOf(System.currentTimeMillis()))').join('record.put("at", isoOf(System.currentTimeMillis())); record.put("pair_secret", "x")'); return s; }, '审计里塞进凭据');
  mut('G2', (s) => { s.kotlinLan = s.kotlinLan.split('"pairAudit" ->').join('"pairAuditX" ->'); return s; }, 'Kotlin 少接一个 op');
  mut('G3', (s) => { s.dartLan = s.dartLan.split('peer_device_id').join('peerDeviceId'); s.dartPairing = s.dartPairing.split('peer_device_id').join('peerDeviceId'); return s; }, 'Dart 侧字段改名');
  mut('G4', (s) => { s.dartPairing = s.dartPairing.split('LanSharedPairingScreen').join('NothingScreen'); return s; }, '配对入口那一页没了');
  return muts;
}

function selfTest() {
  let failed = 0;
  let total = 0;
  const check = (name, ok) => {
    total++;
    if (!ok) failed++;
    console.log('  ' + (ok ? '✅' : '❌') + ' ' + name);
  };

  console.log('判据自检（基线 + 变异）：');

  const good = goodSources();
  const baseFindings = evaluate(good);
  check('基线源零红（' + baseFindings.length + ' 条红）', baseFindings.length === 0);
  for (const f of baseFindings) console.log('     ↳ ' + f.rule + ' ' + f.detail);

  const muts = mutations();
  for (const m of muts) {
    const findings = evaluate(m.sources);
    const hit = findings.some((f) => f.rule === m.rule);
    check('变异「' + m.why + '」⇒ 判据 ' + m.rule + ' 判红', hit);
    if (!hit) {
      for (const f of findings) console.log('     ↳ 实红的是 ' + f.rule + '：' + f.detail);
    }
  }

  check('每条判据都有变异用例（' + muts.length + '/' + RULE_COUNT + '）', muts.length === RULE_COUNT);
  check('判据条数与 RULE_COUNT 一致（' + RULES.length + '）', RULES.length === RULE_COUNT);

  console.log('判据自检：' + (total - failed) + '/' + total + ' 条通过');
  console.log(failed ? '❌ 自检有 ' + failed + ' 条红' : '✅ 自检全过');
  process.exit(failed ? 1 : 0);
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = { brain: join(REPO, '..', 'encephalon'), selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--brain') opts.brain = resolve(argv[++i]);
    else if (argv[i] === '--self-test') opts.selfTest = true;
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法: node scripts/check-lan-shared-auth.mjs [--brain <大脑仓目录>] [--self-test]');
      process.exit(0);
    } else {
      console.error('不认识的参数: ' + argv[i]);
      process.exit(2);
    }
  }
  // ⚠️ **兄弟仓两种布局都要认**（CI 上检出到仓根之下）⇒ ⇒ 仓外优先、仓内兜底。
  if (!existsSync(opts.brain) && existsSync(join(REPO, 'encephalon'))) {
    opts.brain = join(REPO, 'encephalon');
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) {
    selfTest();
    return;
  }
  const sources = collect(opts.brain);
  const missing = CRITICAL.filter(([k]) => !sources[k] || String(sources[k]).trim() === '');
  if (missing.length > 0) {
    console.error('❌ 判据源没读全 ⇒ 判不了（退出码 2）：');
    for (const [k, what] of missing) console.error('   缺: ' + what + '（' + k + '）');
    console.error('   大脑仓位置: ' + opts.brain);
    console.error('   （本地用工作树时: --brain <工作树目录>）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  const groups = {};
  for (const f of findings) groups[f.group] = (groups[f.group] || 0) + 1;
  console.log('判据源：');
  console.log('  大脑仓: ' + opts.brain);
  console.log('  桌面端: ' + join(REPO, 'shadow-desktop'));
  console.log('  移动端: ' + join(REPO, 'shadow-mobile'));
  console.log('判据条数：' + RULES.length + '（A 三维 ' + RULES.filter((r) => r.group === 'A').length +
    ' ／ B 独立面 ' + RULES.filter((r) => r.group === 'B').length +
    ' ／ C 身份与自报 ' + RULES.filter((r) => r.group === 'C').length +
    ' ／ D 口径 ' + RULES.filter((r) => r.group === 'D').length + '）');
  if (findings.length === 0) {
    console.log('');
    console.log('✔ 三维白名单的三维都在位、默认拒绝、缺维 fail-closed、共享面独立且默认关、');
    console.log('  自报只带非凭据信息、设计稿口径与实现对齐。');
    process.exit(0);
  }
  console.log('');
  console.error('❌ ' + findings.length + ' 条判据红（' +
    Object.keys(groups).sort().map((g) => g + ' 组 ' + groups[g]).join(' ／ ') + '）：');
  for (const f of findings) {
    console.error('  ' + f.rule + '  ' + f.file);
    console.error('     ↳ ' + f.detail);
  }
  process.exit(1);
}

main();
