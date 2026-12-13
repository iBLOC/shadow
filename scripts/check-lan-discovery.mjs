#!/usr/bin/env node
/**
 * 局域网大脑发现闸 —— **负向锚**（2026-12-04 翻锚）
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户逐字（2026-12-04）：「只有有了零信任才有 设备发现 否则就只有本机
 * 局域网发现是十分不安全的删除这个功能」。
 *
 * ⇒ ⇒ 原来这条链（桌面自报 `_ibloc-brain._tcp` ＋ 手机发现 ＋ 明文 HTTP 贴
 * admin token）**整条删除**；设备发现那一格改成**只在零信任开启时可用**。
 *
 * ⚠️ 闸也跟着**翻锚**（判据钉纪律，不钉「哪种写法」）：从「这条链每一格都
 * 在」翻成「这条链每一格都**不在**」＋「设备发现两处都受零信任门控」。
 * 不翻会怎样：删干净之后旧闸必红 ⇒ 下一个人会以为「闸坏了」而不是
 * 「锚过期了」⇒ ⇒ 判据过期的方向必须对着裁定翻。
 *
 * ## 十条
 *
 *   N1  桌面脑面**只绑回环**，且端口是**系统当场分配**的（常量 ＝ 回环 ＋ **端口 0**；**宽绑整条摘掉**）
 *   N2  桌面**默认**不自报（**2026-12-13 再翻锚**：自报只发生在用户显式开启共享
 *       之后）—— 脑面上不许挂自报；mdns.rs 里若出现自报 ⇒ 必须有「默认关」的守卫
 *       ＋ 共享面那一族在位
 *   N3  ⚠️ **共鸣那条 browse 还在**（`browse_services` / `RESONANCE_SERVICE_TYPE`
 *       —— 防止「删自报」顺手把共享发现路径一起删了）
 *   N4  桌面**配置面整条不在**（Rust 配置模块、TS 配置、卡片三个文件查无；
 *       lib.rs 没有那两条命令；两端 i18n 没有 `lanDiscovery`）
 *   N5  移动端**选择器整条不在**（那张卡的文件查无；mdns 没有 brain 常量；
 *       设置页没有那个 widget）
 *   N6  移动端**配置槽没有 `encephalonBackendSource`**，且存量 `lan` 配置
 *       被**作废**（读到就清空凭据 —— 明文 HTTP 发 admin token 的旧配置留着
 *       就是继续漏）
 *   N7  内嵌大脑**没有「让位」分支**（那一族随配置槽一起退场）
 *   N8  移动端设置页：设备发现那一行**受零信任门控**（读 zitiConfigProvider；
 *       `off` / 读不到 / 加载中 ⇒ 不画）
 *   N9  移动端发现页**自己再门一次**（深链进来也不给扫、不给手动添加）
 *   N10 桌面发现页**同样门控**
 *   N11 共享面**独立** ＋ **默认关**（**只在共享面已落地时判**）
 *   N12 共享面的宽绑必须带 `bind-exposure:` 标记（既有宽绑纪律）
 *   N13 自报 TXT **不含凭据**（既有 check-secret-plaintext.mjs 的纪律）
 *
 * ## 用法
 *
 *   node scripts/check-lan-discovery.mjs              # 判
 *   node scripts/check-lan-discovery.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 13;

/**
 * 退场的那个服务类型 —— 只当**负向锚**用（判「查无」）。
 *
 * ⚠️ 留着导出是为了兼容可能 import 它的邻居；它**不再**是任何一端的活常量。
 */
export const BRAIN_SERVICE_TYPE = '_ibloc-brain._tcp';

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/** 某个词元第一次出现的位置（没有 ⇒ -1）。 */
function indexOf(src, needle) {
  if (!src || !needle) return -1;
  return src.indexOf(needle);
}

/**
 * 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。
 *
 * ⚠️ 行注释的起点不能是 URL 协议头里的 `//`（`check-lobe-dispatch.mjs`
 * 自检逮出来的同族坑）⇒ ⇒ 找 `//` 时跳过前一个字符是 `:` 的那一处。
 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      let idx = -1;
      for (let i = 0; i + 1 < line.length; i++) {
        if (line[i] === '/' && line[i + 1] === '/' && line[i - 1] !== ':') {
          idx = i;
          break;
        }
      }
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 取包含 needle 的**第一行**（原始行）。 */
function lineContaining(src, needle) {
  for (const line of (src || '').split(NL)) {
    if (line.indexOf(needle) >= 0) return line;
  }
  return null;
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const desktopHttp = sources.desktopHttp || '';
  const desktopHttpCode = stripComments(desktopHttp);
  const desktopMdns = sources.desktopMdns || '';
  const desktopMdnsCode = stripComments(desktopMdns);
  const desktopLib = sources.desktopLib || '';
  const desktopLibCode = stripComments(desktopLib);
  const desktopI18nZh = sources.desktopI18nZh || '';
  const desktopI18nEn = sources.desktopI18nEn || '';
  const desktopDiscovery = sources.desktopDiscovery || '';
  const mobileMdns = sources.mobileMdns || '';
  const mobileMdnsCode = stripComments(mobileMdns);
  const mobileAppConfig = sources.mobileAppConfig || '';
  const mobileAppConfigCode = stripComments(mobileAppConfig);
  const mobileEmbedded = sources.mobileEmbedded || '';
  const mobileEmbeddedCode = stripComments(mobileEmbedded);
  const mobileSettings = sources.mobileSettings || '';
  const mobileDiscovery = sources.mobileDiscovery || '';
  // ⚠️ **共享面那一族是可选源** —— 不存在 ⇒ N11／N12 不适用（不是判绿）。
  const deskLan = sources.deskLan || '';

  // N1 —— 桌面脑面只绑回环，且端口是**系统当场分配**的（宽绑整条摘掉）
  {
    // ⚠️ **常量名两个都认**（`DEFAULT_ADDR` → `BIND_ADDR`）⇒ ⇒ 闸钉的是**纪律**
    //    （回环 ＋ 端口 0），不是「哪种写法」⇒ ⇒ 改名不红，改**语义**才红。
    const defaultLine =
      lineContaining(desktopHttp, 'pub const BIND_ADDR') ||
      lineContaining(desktopHttp, 'pub const DEFAULT_ADDR');
    if (!defaultLine) {
      add('N1', 'shadow-desktop/src-tauri/src/encephalon_http.rs',
        '读不到脑面的绑定地址常量（BIND_ADDR / DEFAULT_ADDR）⇒ ⇒ 这一格判不了');
    } else if (defaultLine.indexOf('Ipv4Addr::LOCALHOST') < 0) {
      add('N1', 'shadow-desktop/src-tauri/src/encephalon_http.rs',
        '默认地址常量不再是**回环** ⇒ ⇒ 「随手起一台桌面端」＝ 把脑面放到局域网上');
    } else if (!/, 0\)/.test(defaultLine)) {
      add('N1', 'shadow-desktop/src-tauri/src/encephalon_http.rs',
        '默认地址常量不再是**端口 0** ⇒ ⇒ 一个写死的端口必然有概率落在**别人的**脑面上（本机实测 60080 上就坐着一台真的端脑面）⇒ ⇒ 随机化是**必需**的');
    }
    if (hits(desktopHttpCode, 'Ipv4Addr::UNSPECIFIED') > 0) {
      add('N1', 'shadow-desktop/src-tauri/src/encephalon_http.rs',
        '宽绑字面量又回来了 ⇒ ⇒ 局域网发现整条已删（用户裁定：十分不安全）⇒ ⇒ 脑面不许再放到 0.0.0.0');
    }
    if (hits(desktopHttpCode, 'lan_discovery_config::load_enabled()') > 0) {
      add('N1', 'shadow-desktop/src-tauri/src/encephalon_http.rs',
        'serve 还在读局域网发现开关 ⇒ ⇒ 那个配置模块已经退场');
    }
  }

  // N2 —— 桌面**默认**不自报（**2026-12-13 再翻锚**）
  //
  // ⚠️ **为什么又翻一次**：用户新裁定（2026-12-13，逐字）允许「白名单设备 ＋
  //    白名单网段 ＋ 白名单 SSID」三维同时满足就共享 ⇒ ⇒ 「桌面**永远**不许自报」
  //    这条锚**过期了** ⇒ ⇒ 锚要按新裁定翻（不然新写的发现面把闸跑红，而红的意思
  //    会被误读成「用户裁定的删除被回退」）。
  //
  // ⇒ ⇒ **翻成什么**：**「默认不许自报；自报只发生在用户显式开启共享之后」**
  //    —— 纪律没变（默认关），变的只是「能不能有这个能力」。
  {
    // ① 脑面（那张回环的面）上**不许**挂自报 —— 共享面另起监听 ⇒ 自报不归脑面管。
    if (hits(desktopHttpCode, 'advertise_brain') > 0) {
      add('N2', 'shadow-desktop/src-tauri/src/encephalon_http.rs',
        '脑面上又挂了自报 ⇒ ⇒ 共享面另起监听，自报不归脑面管');
    }
    // ② mdns.rs 里若出现大脑自报那一族 ⇒ 必须有「默认关 ＋ 显式开启才自报」的守卫，
    //    且共享面那一族必须在位（不许只剩一个自报函数、没有闸）。
    const hasAdvertise =
      hits(desktopMdnsCode, 'advertise_brain') > 0 || hits(desktopMdnsCode, 'BRAIN_SERVICE_TYPE') > 0;
    if (hasAdvertise) {
      if (!deskLan) {
        add('N2', 'shadow-desktop/src-tauri/src/lan_shared/',
          'mdns.rs 里有大脑自报 ⇒ ⇒ 但共享面那一族（src/lan_shared/）不在位 ⇒ ⇒ 自报没有闸');
      } else {
        const guard = ['sharing_enabled', 'sharingEnabled', 'lan_shared_set_enabled', 'lanShared'];
        if (!guard.some((g) => hits(deskLan, g) > 0)) {
          add('N2', 'shadow-desktop/src-tauri/src/lan_shared/',
            '自报那一族在位，但找不到「默认关 ＋ 显式开启才自报」的守卫 ⇒ ⇒ 它会在用户没开共享时也在广播');
        }
      }
    }
  }

  // N3 —— 共鸣那条 browse 还在（防误删）
  {
    if (hits(desktopMdnsCode, 'browse_services(') === 0 || hits(desktopMdnsCode, 'RESONANCE_SERVICE_TYPE') === 0) {
      add('N3', 'shadow-desktop/src-tauri/src/mdns.rs',
        '共鸣那条共享发现路径不见了 ⇒ ⇒ 删自报时把 browse 一起删了（那条是自己的设备组网在用）');
    }
  }

  // N4 —— 桌面配置面整条不在
  {
    const gone = [
      ['shadow-desktop/src-tauri/src/lan_discovery_config.rs', sources.lanConfigRsExists],
      ['shadow-desktop/src/lib/lanDiscoveryConfig.ts', sources.lanConfigTsExists],
      ['shadow-desktop/src/components/settings/LanDiscoveryCard.tsx', sources.lanCardExists],
    ];
    for (const [rel, exists] of gone) {
      if (exists) {
        add('N4', rel, '这个文件又回来了 ⇒ ⇒ 局域网发现整条已删（用户裁定）');
      }
    }
    if (hits(desktopLibCode, 'lan_discovery_config') > 0) {
      add('N4', 'shadow-desktop/src-tauri/src/lib.rs',
        'lib.rs 里还有 lan_discovery_config 的 mod／命令注册 ⇒ ⇒ 那两条命令已退场');
    }
    if (hits(desktopI18nZh, 'lanDiscovery') > 0 || hits(desktopI18nEn, 'lanDiscovery') > 0) {
      add('N4', 'shadow-desktop/src/i18n/{zh-CN,en-US}.json',
        '词表里还有 settings.lanDiscovery ⇒ ⇒ 死键（那一格已经不存在了）');
    }
  }

  // N5 —— 移动端选择器整条不在
  {
    if (sources.mobileGroupExists) {
      add('N5', 'shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart',
        '那张卡又回来了 ⇒ ⇒ 局域网发现整条已删（用户裁定）');
    }
    for (const banned of ['brainServiceType', 'brainBaseUrl', "'role'"]) {
      if (hits(mobileMdnsCode, banned) > 0) {
        add('N5', 'shadow-mobile/lib/services/mdns_discovery.dart',
          'mdns 里还有 "' + banned + '" ⇒ ⇒ 「扫到一台大脑 ⇒ 变出端脑地址」那一格已退场');
      }
    }
    if (hits(mobileSettings, 'LanBrainSettingsGroup') > 0) {
      add('N5', 'shadow-mobile/lib/screens/settings_screen.dart',
        '设置页还挂着局域网大脑那一组');
    }
  }

  // N6 —— 移动端配置槽没有 encephalonBackendSource，且存量 lan 配置作废
  {
    // ⚠️ 判的是**槽**（字段 / getter / setter），不是那个键名本身 ——
    // `_applyConfig` 里读旧配置那一行**必须**还在（它就是「作废」那一格）。
    for (const banned of ['setEncephalonBackendSource(', 'get encephalonBackendSource', '_encephalonBackendSource']) {
      if (hits(mobileAppConfigCode, banned) > 0) {
        add('N6', 'shadow-mobile/lib/services/app_config_service.dart',
          '配置槽又回来了（' + banned + '）⇒ ⇒ 「这个地址是谁定的」那一格随局域网发现退场');
      }
    }
    if (hits(mobileAppConfigCode, '_legacyLanPurged') === 0 || hits(mobileAppConfigCode, "'lan'") === 0) {
      add('N6', 'shadow-mobile/lib/services/app_config_service.dart',
        '存量 lan 配置的**作废**那一格不见了 ⇒ ⇒ 旧配置里的明文 HTTP 地址与 admin token 会被继续用');
    }
  }

  // N7 —— 内嵌大脑没有「让位」分支
  {
    if (hits(mobileEmbeddedCode, 'encephalonBackendSource') > 0) {
      add('N7', 'shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart',
        '「局域网后端让位」分支又回来了 ⇒ ⇒ 那一族随配置槽一起退场');
    }
  }

  // N8 —— 移动端设置页：设备发现那一行受零信任门控
  {
    const missing = ['zitiConfigProvider', 'discoveryAllowed', 'ZitiMode.off'].filter(
      (t) => hits(mobileSettings, t) === 0,
    );
    if (missing.length > 0) {
      add('N8', 'shadow-mobile/lib/screens/settings_screen.dart',
        '设备发现那一行**没有**零信任门控（缺 ' + missing.join(' / ') + '）⇒ ⇒ 用户裁定：只有开了零信任才有设备发现');
    }
  }

  // N9 —— 移动端发现页自己再门一次（深链也拦）
  {
    const missing = ['zitiConfigProvider', 'discoveryRequiresZiti', 'allowed'].filter(
      (t) => hits(mobileDiscovery, t) === 0,
    );
    if (missing.length > 0) {
      add('N9', 'shadow-mobile/lib/screens/discovery_screen.dart',
        '发现页**自己**没有门控（缺 ' + missing.join(' / ') + '）⇒ ⇒ /discovery 是可深链的路由，只靠入口那一行不画是不够的');
    }
  }

  // N10 —— 桌面发现页同样门控
  {
    // ⚠️ 钉**纪律**不钉写法：① 必须真的去读零信任配置（不是写死一个开关）
    // ② 不可用时必须把**为什么**说出来（不许一片空白）。
    if (hits(desktopDiscovery, 'getZitiClientConfig') === 0) {
      add('N10', 'shadow-desktop/src/pages/DiscoveryPage.tsx',
        '桌面发现页没有读零信任配置 ⇒ ⇒ 两端同一句裁定：零信任没开就只有本机');
    }
    if (hits(desktopDiscovery, 'zeroTrustRequired') === 0) {
      add('N10', 'shadow-desktop/src/pages/DiscoveryPage.tsx',
        '桌面发现页不可用时**没有说清为什么** ⇒ ⇒ 空白页会被当成「坏了」');
    }
    if (hits(desktopI18nZh, 'zeroTrustRequired') === 0 || hits(desktopI18nEn, 'zeroTrustRequired') === 0) {
      add('N10', 'shadow-desktop/src/i18n/{zh-CN,en-US}.json',
        '门控那句说明缺一端词表 ⇒ ⇒ 那一格会显示另一种语言（或裸 key）');
    }
  }

  // N11 —— 共享面**独立** ＋ **默认关**（2026-12-13 新增）
  //
  // ⚠️ **只在共享面已落地时判** —— 还没落地 ⇒ 这三条**不适用**（不是「判绿」）。
  //    但只要 mdns.rs 出现了自报，N2 就会要求共享面在位 ⇒ ⇒ 不会出现
  //    「只剩一个自报函数、闸被顺手删了」那个洞。
  if (deskLan) {
    if (hits(deskLan, 'SharedFaceHandle') === 0 && hits(deskLan, 'start_shared_face') === 0 &&
        hits(deskLan, 'shared_face') === 0) {
      add('N11', 'shadow-desktop/src-tauri/src/lan_shared/',
        '共享面没有自己的监听/句柄 ⇒ ⇒ 它可能只是脑面那张面的第二个路由（⇒ 脑面就不是只听回环了）');
    }
    const off = /enabled\s*[:=]\s*false/.test(deskLan) ||
      /sharing_enabled/.test(deskLan) || /sharingEnabled/.test(deskLan);
    if (!off) {
      add('N11', 'shadow-desktop/src-tauri/src/lan_shared/',
        '共享面没有「默认关」的写法 ⇒ ⇒ 用户没显式开启也会在局域网里出现');
    }
  }

  // N12 —— 共享面的宽绑必须带既有逃生阀标记（2026-12-13 新增）
  if (deskLan) {
    const lines = deskLan.split(NL);
    for (let i = 0; i < lines.length; i++) {
      if (/0\.0\.0\.0|Ipv4Addr::UNSPECIFIED/.test(lines[i])) {
        const prev = i > 0 ? lines[i - 1] : '';
        if (lines[i].indexOf('bind-exposure:') < 0 && prev.indexOf('bind-exposure:') < 0) {
          add('N12', 'shadow-desktop/src-tauri/src/lan_shared/',
            '共享面的宽绑没有 bind-exposure: 标记 ⇒ ⇒ 仓内宽绑闸会红（宽绑必须是**显式**决定）');
        }
      }
    }
  }

  // N13 —— 自报 TXT **不含凭据**（2026-12-13 新增）
  {
    const head = desktopMdnsCode.slice(0, 8000).toLowerCase();
    for (const w of ['admin_token', 'pair_secret', 'shared_key']) {
      if (head.indexOf(w) >= 0) {
        add('N13', 'shadow-desktop/src-tauri/src/mdns.rs',
          '自报那一段里出现了 ' + w + ' ⇒ ⇒ 广播面不漏秘密（既有 check-secret-plaintext.mjs 的纪律）');
      }
    }
  }

  return findings;
}

/** 必须读得到的源（读不到 ⇒ 判不了）。 */
const REQUIRED = [
  { key: 'desktopHttp', rel: 'shadow-desktop/src-tauri/src/encephalon_http.rs' },
  { key: 'desktopMdns', rel: 'shadow-desktop/src-tauri/src/mdns.rs' },
  { key: 'desktopLib', rel: 'shadow-desktop/src-tauri/src/lib.rs' },
  { key: 'desktopI18nZh', rel: 'shadow-desktop/src/i18n/zh-CN.json' },
  { key: 'desktopI18nEn', rel: 'shadow-desktop/src/i18n/en-US.json' },
  { key: 'desktopDiscovery', rel: 'shadow-desktop/src/pages/DiscoveryPage.tsx' },
  { key: 'mobileMdns', rel: 'shadow-mobile/lib/services/mdns_discovery.dart' },
  { key: 'mobileAppConfig', rel: 'shadow-mobile/lib/services/app_config_service.dart' },
  { key: 'mobileEmbedded', rel: 'shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart' },
  { key: 'mobileSettings', rel: 'shadow-mobile/lib/screens/settings_screen.dart' },
  { key: 'mobileDiscovery', rel: 'shadow-mobile/lib/screens/discovery_screen.dart' },
];

/** 必须**不存在**的文件（存在 ⇒ 红）。 */
const MUST_NOT_EXIST = [
  { key: 'lanConfigRsExists', rel: 'shadow-desktop/src-tauri/src/lan_discovery_config.rs' },
  { key: 'lanConfigTsExists', rel: 'shadow-desktop/src/lib/lanDiscoveryConfig.ts' },
  { key: 'lanCardExists', rel: 'shadow-desktop/src/components/settings/LanDiscoveryCard.tsx' },
  { key: 'mobileGroupExists', rel: 'shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart' },
];

/** 递归收一个目录下的文件，拼成一段（读不到 ⇒ 空串）。 */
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
        out.push(readFileSync(p, 'utf8'));
      }
    }
  };
  walk(dir);
  return out.sort().join(NL);
}

function readSources() {
  const sources = {};
  const missing = [];
  for (const spec of REQUIRED) {
    const path = join(REPO_ROOT, spec.rel);
    if (!existsSync(path)) {
      missing.push(spec.rel);
      continue;
    }
    sources[spec.key] = readFileSync(path, 'utf8');
  }
  for (const spec of MUST_NOT_EXIST) {
    sources[spec.key] = existsSync(join(REPO_ROOT, spec.rel));
  }
  // ⚠️ **共享面那一族是「可选源」** —— 它还没落地时 N11／N12 **不适用**
  //    （不是「判绿」，是「不适用」）；但只要 mdns.rs 出现了自报，N2 就会要求它在位。
  sources.deskLan = readDirAll(join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'lan_shared'), ['.rs']);
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
export function goodFixtures() {
  return {
    desktopHttp: [
      'pub const BIND_ADDR: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0);',
      'pub async fn serve() {',
      '    let listener = brain_face::bind_until_owned(BIND_ADDR).await?;',
      '    axum::serve(listener, app).await',
      '}',
    ].join(NL),
    desktopMdns: [
      'use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};',
      'pub const RESONANCE_SERVICE_TYPE: &str = "_shadow._tcp";',
      'pub async fn browse_services(service_type: &str, timeout: Duration) -> Result<Vec<DiscoveredService>, String> {',
      '    let daemon = ServiceDaemon::new()?;',
      '    let receiver = daemon.browse(&local_type(service_type))?;',
      '    Ok(Vec::new())',
      '}',
      'pub async fn discover_resonance() -> Result<Vec<DiscoveredService>, String> { browse_services(RESONANCE_SERVICE_TYPE, D4).await }',
    ].join(NL),
    desktopLib: [
      'mod mdns;',
      'mod encephalon_http;',
      '            encephalon_http::start,',
    ].join(NL),
    desktopI18nZh: '{ "discovery": { "zeroTrustRequired": "需要先开启零信任" } }',
    desktopI18nEn: '{ "discovery": { "zeroTrustRequired": "Zero-trust must be enabled first" } }',
    desktopDiscovery: [
      "import { getZitiClientConfig } from '../lib/zitiClientConfig';",
      'const [zeroTrustEnabled, setZeroTrustEnabled] = useState<boolean | null>(null);',
      'useEffect(() => { if (!available) return; void refreshDevices(); }, [available]);',
      "      <h2>{t('discovery.zeroTrustRequired')}</h2>",
      "      <p>{t('discovery.zeroTrustRequiredHint')}</p>",
    ].join(NL),
    mobileMdns: [
      "import 'package:flutter/services.dart';",
      'class MdnsDiscoveryService {',
      "  static const MethodChannel _channel = MethodChannel('com.ibloc.shadow/mdns');",
      "  static Future<List<DiscoveredService>> discoverResonance({int timeoutSeconds = 5}) async {",
      "    return discover(serviceType: '_shadow._tcp', timeoutSeconds: timeoutSeconds);",
      '  }',
      '}',
    ].join(NL),
    mobileAppConfig: [
      '  bool _legacyLanPurged = false;',
      '  void _applyConfig(Map<String, dynamic> config) {',
      "    if (config['encephalonBackendSource'] == 'lan') {",
      '      _encephalonBaseUrl = null;',
      '      _encephalonAdminToken = null;',
      '      _encephalonShadowKey = null;',
      '      _legacyLanPurged = true;',
      '    }',
      '  }',
    ].join(NL),
    mobileEmbedded: [
      "import '../app_config_service.dart';",
      '  void _pointClientsAtAgentSurface(int? agentPort) {',
      '    if (agentPort == null || agentPort <= 0) {',
      '      _waitForAgentSurfaceAndTakeOver();',
      '      return;',
      '    }',
      "    final url = 'http://127.0.0.1:$agentPort';",
      '    _ref.read(encephalonProvider.notifier).takeOverByAgentSurface(url);',
      '  }',
    ].join(NL),
    mobileSettings: [
      "import '../providers/ziti_config_provider.dart';",
      "import '../services/ziti_config_service.dart';",
      '    final zitiAsync = ref.watch(zitiConfigProvider);',
      '    final discoveryAllowed = zitiAsync.maybeWhen(',
      '      data: (config) => config.mode != ZitiMode.off,',
      '      orElse: () => false,',
      '    );',
      '    if (discoveryAllowed) _NavRow(onTap: () => context.push(AppRoutes.discovery)),',
    ].join(NL),
    mobileDiscovery: [
      "import '../providers/ziti_config_provider.dart';",
      '    final zitiAsync = ref.watch(zitiConfigProvider);',
      '    final allowed = zitiAsync.maybeWhen(data: (c) => c.mode != ZitiMode.off, orElse: () => false);',
      '    Text(l10n.discoveryRequiresZiti),',
      '      floatingActionButton: allowed ? FloatingActionButton(onPressed: _add) : null,',
    ].join(NL),
    deskLan: [
      'pub struct SharedFaceHandle { pub addr: SocketAddr }',
      'pub fn start_shared_face() -> Result<SharedFaceHandle, String> {',
      '    let l = TcpListener::bind(("0.0.0.0", 0)).await?; // bind-exposure: 共享面按设计暴露到局域网',
      '}',
      'let sharing_enabled: bool = false;',
    ].join(NL),
    lanConfigRsExists: false,
    lanConfigTsExists: false,
    lanCardExists: false,
    mobileGroupExists: false,
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-N1 宽绑又回来了',
      key: 'desktopHttp',
      text: good.desktopHttp.replace(
        'bind_until_owned(BIND_ADDR)',
        'bind_until_owned(SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 0))',
      ),
      rule: 'N1',
    },
    {
      // ⚠️ **端口写死**是这一族里最危险的一种 ⇒ ⇒ 端口 0（系统当场分配）
      //    是**必需**的 ⇒ ⇒ 这一格必须**有分辨力**（改回 60080 ⇒ ⇒ 必红）。
      name: 'M-N1b 端口又写死了（不再由系统当场分配）',
      key: 'desktopHttp',
      text: good.desktopHttp.replace(
        'Ipv4Addr::LOCALHOST), 0);',
        'Ipv4Addr::LOCALHOST), 60080);',
      ),
      rule: 'N1',
    },
    {
      name: 'M-N2 自报又回来了',
      key: 'desktopHttp',
      text: good.desktopHttp.replace(
        '    axum::serve(listener, app).await',
        '    let _ad = crate::mdns::advertise_brain(60080, vec![]).ok();' + NL + '    axum::serve(listener, app).await',
      ),
      rule: 'N2',
    },
    {
      name: 'M-N3 共鸣那条 browse 被顺手删了',
      key: 'desktopMdns',
      text: good.desktopMdns
        .split(NL)
        .filter((line) => line.indexOf('browse_services(') < 0)
        .join(NL),
      rule: 'N3',
    },
    {
      name: 'M-N4 桌面配置模块又回来了',
      key: 'lanConfigRsExists',
      text: true,
      rule: 'N4',
    },
    {
      name: 'M-N5 手机端大脑服务类型常量又回来了',
      key: 'mobileMdns',
      text: good.mobileMdns.replace(
        '  static const MethodChannel',
        "  static const brainServiceType = '_ibloc-brain._tcp';" + NL + '  static const MethodChannel',
      ),
      rule: 'N5',
    },
    {
      name: 'M-N6 配置槽 encephalonBackendSource 又回来了',
      key: 'mobileAppConfig',
      text: good.mobileAppConfig + NL + '  String? _encephalonBackendSource;' + NL + '  String? get encephalonBackendSource => _encephalonBackendSource;',
      rule: 'N6',
    },
    {
      name: 'M-N7 内嵌大脑的「让位」分支又回来了',
      key: 'mobileEmbedded',
      text: good.mobileEmbedded.replace(
        '    if (agentPort == null || agentPort <= 0) {',
        "    if (cfg.encephalonBackendSource == 'lan') { return; }" + NL + '    if (agentPort == null || agentPort <= 0) {',
      ),
      rule: 'N7',
    },
    {
      name: 'M-N8 设置页那一行的门控被摘了',
      key: 'mobileSettings',
      text: good.mobileSettings
        .split(NL)
        .filter((line) => line.indexOf('discoveryAllowed') < 0)
        .join(NL),
      rule: 'N8',
    },
    {
      name: 'M-N9 发现页自己的门控被摘了',
      key: 'mobileDiscovery',
      text: good.mobileDiscovery
        .split(NL)
        .filter((line) => line.indexOf('discoveryRequiresZiti') < 0 && line.indexOf('allowed') < 0)
        .join(NL),
      rule: 'N9',
    },
    {
      name: 'M-N2b 自报在位但没有「默认关」的守卫',
      key: 'desktopMdns',
      text: good.desktopMdns + NL + 'pub async fn advertise_brain(port: u16) -> Result<(), String> { Ok(()) }',
      patch: (s) => { s.deskLan = ''; },
      rule: 'N2',
    },
    {
      name: 'M-N11 共享面没有「默认关」的写法',
      key: 'deskLan',
      text: good.deskLan.replace('let sharing_enabled: bool = false;', 'let flag_on: bool = true;'),
      rule: 'N11',
    },
    {
      name: 'M-N12 共享面的宽绑没有 bind-exposure: 标记',
      key: 'deskLan',
      text: good.deskLan.replace(' // bind-exposure: 共享面按设计暴露到局域网', ''),
      rule: 'N12',
    },
    {
      name: 'M-N13 自报 TXT 里带上了凭据',
      key: 'desktopMdns',
      text: good.desktopMdns + NL + 'fn txt() { ("admin_token", "x") }',
      rule: 'N13',
    },
    {
      name: 'M-N10 桌面发现页的门控被摘了',
      key: 'desktopDiscovery',
      text: good.desktopDiscovery
        .split(NL)
        .filter((line) => line.indexOf('getZitiClientConfig') < 0 && line.indexOf('zeroTrustRequired') < 0)
        .join(NL),
      rule: 'N10',
    },
  ];

  // 干净夹具必须全绿。
  const cleanFindings = evaluate({ ...good });
  if (cleanFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of cleanFindings) console.log('     [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  console.log('  ✅ 干净夹具全绿');

  let failed = 0;
  const total = mutations.length;
  for (const m of mutations) {
    const sources = { ...good };
    if (m.key) sources[m.key] = m.text;
    if (m.patch) m.patch(sources);
    const findings = evaluate(sources);
    const rules = new Set(findings.map((f) => f.rule));
    const only = rules.size === 1 && rules.has(m.rule);
    if (!only) {
      failed++;
      console.log('  ❌ ' + m.name + '：期望恰好 ' + m.rule + ' 一条红，实得 [' + [...rules].join(', ') + ']');
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.detail);
    } else {
      console.log('  ✅ ' + m.name + ' ⇒ 恰好 ' + m.rule + ' 一条红');
    }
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
    console.error('❌ 判不了：判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 局域网发现闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ 局域网发现闸绿（负向锚）：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
