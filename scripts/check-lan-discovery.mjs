#!/usr/bin/env node
/**
 * 局域网大脑发现闸 —— 「桌面自报 ＋ 手机发现」这条链的门面
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-19 这一刀把「手机连局域网大脑」落成三段：
 *
 *   · **桌面自报**：`lan-discovery.json` 开关（默认**关**）⇒ 脑面宽绑
 *     `0.0.0.0:60080`（暴露面闸逃生阀同行放行）⇒ **绑成功后** mDNS
 *     自报 `_ibloc-brain._tcp`（TXT 只有 role/ver，无密）；
 *   · **手机发现**：设置页「局域网大脑」扫同一服务类型 ⇒ 探活
 *     （骑已登记的 `GET /.well-known/agent.json` 行）⇒ 贴凭据 ⇒ 落
 *     `AppConfigService` 既有配置槽；
 *   · **内嵌让位**：`telencephalonBackendSource == 'lan'` ⇒ 内嵌大脑
 *     不再每次启动把指针拽回本机随机端口。
 *
 * ⚠️ 为什么要有闸：这条链上每一格单独看都「绿」—— 回环常量还在、
 * 自报函数在、选择器在 —— 但**默认态被翻成宽绑**、**自报挪到绑前**、
 * **凭据被字面量顶掉**、**让位判断被删**，任何一件都编译照样过 ⇒ ⇒
 * 失败又会长得像成功（手机扫到了却连不上 ／ 连上了却开着门）。
 *
 * ## 八条
 *
 *   D1 默认绑定仍是回环 ＋ 宽绑行带 `bind-exposure:` 逃生阀（**同一行**）
 *   D2 服务类型两端逐字一致（`_ibloc-brain._tcp`），手机端用常量扫
 *   D3 自报严格排在绑定成功之后，且被开关门住
 *   D4 自报 TXT 只放非密属性（role/ver；token/key/secret 不许出现）
 *   D5 手机端落槽走 `AppConfigService`（不许字面量直写 client ＋ 不许写死地址）
 *   D6 接管让位认 `backendSource == 'lan'`（位置在接管之前）
 *   D7 桌面前端走真命令（get/set 都在；保存走 `safeInvokeOrThrow` 不吞错）
 *   D8 Tauri 命令已注册进 invoke_handler
 *   D9 **发现路径是共享的**（用户裁定：局域网发现不绑共鸣、用于自己的设备组网；
 *      **共鸣复用这一条**）⇒ ⇒ 按服务类型参数化 ＋ **那条 shell-out 不许回来**
 *
 * ## 用法
 *
 *   node scripts/check-lan-discovery.mjs              # 判
 *   node scripts/check-lan-discovery.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 9;

/** 两个端必须逐字一致的服务类型。 */
export const BRAIN_SERVICE_TYPE = '_ibloc-brain._tcp';

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 某个词元第一次出现的位置（没有 ⇒ -1）。 */
function indexOf(src, needle) {
  if (!needle) return -1;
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

/** 所有判据都要出现的词元（一条判据 = 一组必须都在的词元）。 */
function requireAll(src, tokens) {
  return tokens.filter((t) => hits(src, t) === 0);
}

/** 取包含 needle 的**第一行**（原始行 —— 逃生阀判定要连注释一起看）。 */
function lineContaining(src, needle) {
  for (const line of src.split(NL)) {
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
  const desktopConfig = sources.desktopConfig || '';
  const desktopConfigCode = stripComments(desktopConfig);
  const desktopLib = sources.desktopLib || '';
  const desktopLibTs = sources.desktopLibTs || '';
  const desktopCard = sources.desktopCard || '';
  const mobileMdns = sources.mobileMdns || '';
  const mobileGroup = sources.mobileGroup || '';
  const mobileGroupCode = stripComments(mobileGroup);
  const mobileAppConfig = sources.mobileAppConfig || '';
  const mobileEmbeddedProvider = sources.mobileEmbeddedProvider || '';
  const mobileEmbeddedCode = stripComments(mobileEmbeddedProvider);

  // D1 —— 默认绑定仍是回环 ＋ 宽绑行带逃生阀（同一行）
  {
    const defaultLine = lineContaining(desktopHttp, 'pub const DEFAULT_ADDR');
    if (
      !defaultLine ||
      defaultLine.indexOf('Ipv4Addr::LOCALHOST') < 0 ||
      defaultLine.indexOf('60080') < 0
    ) {
      add('D1', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
        '默认地址常量不再是「回环 60080」⇒ ⇒ 「随手起一台桌面端」＝ 把脑面放到局域网上 ⇒ ⇒ 默认姿态必须回环');
    }
    const wideLines = desktopHttp
      .split(NL)
      .filter((line) => line.indexOf('Ipv4Addr::UNSPECIFIED') >= 0);
    if (wideLines.length === 0) {
      add('D1', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
        '局域网绑定那一行不见了 ⇒ ⇒ 开关开了也不宽绑 ⇒ ⇒ 手机永远发现不了这台桌面');
    }
    for (const line of wideLines) {
      // ⚠️ 逃生阀判定看**原始行**（标记本身就是注释 ⇒ 剥完就没了）——
      // check-bind-exposure.mjs 的口径：同一行写 `bind-exposure: <理由>` ⇒ 放行。
      if (line.indexOf('bind-exposure:') < 0) {
        add('D1', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
          '宽绑字面量那行没有同行 `bind-exposure:` 逃生阀 ⇒ ⇒ 暴露面闸会判红 ＋ 下一个人看不出这是显式决定');
      }
    }
    if (hits(desktopHttpCode, 'crate::lan_discovery_config::load_enabled()') === 0) {
      add('D1', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
        'serve 不读局域网发现开关 ⇒ ⇒ 宽绑/自报没有「显式决定」这层门');
    }
  }

  // D2 —— 服务类型两端逐字一致 ＋ 手机端用常量扫
  {
    // ⚠️ 判**声明行**（`pub const` / `static const`）—— 判「第一个出现的行」
    // 会抓到模块文档注释里那处引用（本刀真跑当场自曝的形状错）。
    const rsLine = lineContaining(desktopMdns, 'pub const BRAIN_SERVICE_TYPE');
    const dartLine = lineContaining(mobileMdns, 'static const brainServiceType');
    if (
      !rsLine ||
      rsLine.indexOf('"' + BRAIN_SERVICE_TYPE + '"') < 0
    ) {
      add('D2', 'shadow-desktop/src-tauri/src/mdns.rs',
        '桌面端服务类型常量不是 "' + BRAIN_SERVICE_TYPE + '" ⇒ ⇒ 手机扫的是另一个名字 ⇒ ⇒ 永远扫不到');
    }
    if (
      !dartLine ||
      dartLine.indexOf("'" + BRAIN_SERVICE_TYPE + "'") < 0
    ) {
      add('D2', 'shadow-mobile/lib/services/mdns_discovery.dart',
        '手机端服务类型常量不是 ' + BRAIN_SERVICE_TYPE + ' ⇒ ⇒ 与桌面端对不上 ⇒ ⇒ 永远扫不到');
    }
    if (hits(mobileGroupCode, 'MdnsDiscoveryService.brainServiceType') === 0) {
      add('D2', 'shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart',
        '选择器没有用服务类型常量扫描（手抄字面量 ⇒ 两端一漂就扫不到）');
    }
  }

  // D3 —— 自报严格排在绑定成功之后 ＋ 被开关门住
  {
    if (hits(desktopHttpCode, 'crate::mdns::advertise_brain(') === 0) {
      add('D3', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
        'serve 里没有自报调用 ⇒ ⇒ 手机永远发现不了这台桌面');
    }
    const bindAt = indexOf(desktopHttpCode, 'bind_until_owned(');
    const adAt = indexOf(desktopHttpCode, 'crate::mdns::advertise_brain(');
    if (bindAt < 0 || adAt < 0 || adAt < bindAt) {
      add('D3', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
        '自报排在绑定之前 ⇒ ⇒ 会广告一张不存在的脸（手机扫到了却连不上 ⇒ 失败长得像「桌面坏了」）');
    }
    if (hits(desktopHttpCode, 'let _brain_ad = if lan_enabled {') === 0) {
      add('D3', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
        '自报没有被 `lan_enabled` 门住 ⇒ ⇒ 开关关着也自报 ＝ 把脑面存在这件事广播出去');
    }
  }

  // D4 —— 自报 TXT 只放非密属性
  {
    const adAt = indexOf(desktopHttpCode, 'crate::mdns::advertise_brain(');
    const serveAt = indexOf(desktopHttpCode, 'axum::serve(');
    const txtBlock = adAt >= 0 && serveAt > adAt
      ? desktopHttpCode.slice(adAt, serveAt)
      : '';
    if (txtBlock) {
      for (const banned of ['token', 'key', 'secret']) {
        if (txtBlock.toLowerCase().indexOf(banned) >= 0) {
          add('D4', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
            '自报 TXT 附近出现 "' + banned + '" ⇒ ⇒ TXT 是局域网广播面（secret-plaintext 闸专门扫这一格）');
        }
      }
      if (hits(txtBlock, '"role"') === 0 || hits(txtBlock, '"ver"') === 0) {
        add('D4', 'shadow-desktop/src-tauri/src/telencephalon_http.rs',
          '自报 TXT 少了 role/ver ⇒ ⇒ 手机端没法凭广播内容认「这是端脑」');
      }
    }
    const mdnsTxt = lineContaining(desktopMdnsCode, 'advertise_brain');
    if (!mdnsTxt) {
      add('D4', 'shadow-desktop/src-tauri/src/mdns.rs',
        'mdns.rs 里没有 advertise_brain ⇒ ⇒ 自报实现不见了');
    }
  }

  // D5 —— 手机端落槽走 AppConfigService（不许字面量直写）
  {
    const missing = requireAll(mobileGroupCode, [
      'AppConfigService()',
      '.setTelencephalonBaseUrl(',
      '.setTelencephalonAdminToken(',
      '.setTelencephalonShadowKey(',
      '.setTelencephalonBackendSource(',
      'setConfiguredEndpoint(',
      'releaseAgentSurface()',
    ]);
    if (missing.length > 0) {
      add('D5', 'shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart',
        '落槽链缺件：' + missing.join(' / ') + ' ⇒ ⇒ 「选了、存了、重启就丢」那一族');
    }
    if (hits(mobileGroupCode, 'service.brainBaseUrl') === 0) {
      add('D5', 'shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart',
        '地址不是从发现结果取（service.brainBaseUrl）⇒ ⇒ 落槽的是猜/写死的地址');
    }
    for (const banned of ['http://127.0.0.1:60080', 'http://localhost']) {
      if (hits(mobileGroupCode, banned) > 0) {
        add('D5', 'shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart',
          '选择器里写死了地址 ' + banned + ' ⇒ ⇒ 「选 A 连 B」那一族');
      }
    }
    const cfgMissing = requireAll(mobileAppConfig, [
      '_telencephalonBackendSource',
      'telencephalonBackendSource',
      'setTelencephalonBackendSource',
    ]);
    if (cfgMissing.length > 0) {
      add('D5', 'shadow-mobile/lib/services/app_config_service.dart',
        '配置槽缺「谁定的这个地址」字段：' + cfgMissing.join(' / ') + ' ⇒ ⇒ 让位判断没有依据');
    }
  }

  // D6 —— 接管让位认 backendSource == 'lan'（位置在接管之前）
  {
    const missing = requireAll(mobileEmbeddedCode, [
      'telencephalonBackendSource',
      "'lan'",
    ]);
    if (missing.length > 0) {
      add('D6', 'shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart',
        '接管不认 backendSource：缺 ' + missing.join(' / ') + ' ⇒ ⇒ 内嵌每次启动把指针拽回本机 ⇒ 「选了等于没选」');
    }
    const deferAt = indexOf(mobileEmbeddedCode, 'telencephalonBackendSource');
    const takeOverAt = indexOf(mobileEmbeddedCode, 'takeOverByAgentSurface(');
    if (deferAt < 0 || takeOverAt < 0 || takeOverAt < deferAt) {
      add('D6', 'shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart',
        '让位判断排在接管之后 ⇒ ⇒ 先拽回再判断 ＝ 等于没让位');
    }
  }

  // D7 —— 桌面前端走真命令（get/set 都在；保存不吞错）
  {
    const libMissing = requireAll(desktopLibTs, [
      "'lan_discovery_get_config'",
      "'set_lan_discovery_enabled'",
      'safeInvokeOrThrow',
    ]);
    if (libMissing.length > 0) {
      add('D7', 'shadow-desktop/src/lib/lanDiscoveryConfig.ts',
        '前端面缺件：' + libMissing.join(' / ') + ' ⇒ ⇒ 开关没接到 Rust 侧 ／ 保存吞错＝「点了没反应」');
    }
    const cardMissing = requireAll(desktopCard, [
      'setLanDiscoveryEnabled(',
      'getLanDiscoveryConfig(',
    ]);
    if (cardMissing.length > 0) {
      add('D7', 'shadow-desktop/src/components/settings/LanDiscoveryCard.tsx',
        '开关卡缺件：' + cardMissing.join(' / ') + ' ⇒ ⇒ 界面上没有真能保存的开关');
    }
  }

  // D8 —— Tauri 命令已注册
  {
    const missing = requireAll(desktopLib, [
      'lan_discovery_config::lan_discovery_get_config',
      'lan_discovery_config::set_lan_discovery_enabled',
    ]);
    if (missing.length > 0) {
      add('D8', 'shadow-desktop/src-tauri/src/lib.rs',
        '命令没注册进 invoke_handler：' + missing.join(' / ') + ' ⇒ ⇒ 前端调用会「命令不存在」');
    }
    const cmdMissing = requireAll(desktopConfigCode, [
      'pub fn lan_discovery_get_config',
      'pub fn set_lan_discovery_enabled',
    ]);
    if (cmdMissing.length > 0) {
      add('D8', 'shadow-desktop/src-tauri/src/lan_discovery_config.rs',
        'Tauri 命令实现缺件：' + cmdMissing.join(' / '));
    }
  }

  // D9 —— **发现路径是共享的**（用户裁定 2026-11-19：局域网发现不绑共鸣，
  //      主要用于自己的设备组网；**共鸣只有网页版** ⇒ App 端的共鸣面已摘
  //      〔2026-11-20〕，这条路径的 App 端用途＝**设备组网**：
  //      桌面「设备发现」页与移动端发现服务仍扫 `_shadow._tcp`）
  {
    // ❶ 两个用途**共用同一套实现** ⇒ ⇒ 按服务类型参数化（不许各造一套）。
    const sharedMissing = requireAll(desktopMdnsCode, [
      'pub async fn browse_services(',
      'pub fn advertise(',
      'service_type: &str',
      'pub const BRAIN_SERVICE_TYPE',
      'pub const RESONANCE_SERVICE_TYPE',
    ]);
    if (sharedMissing.length > 0) {
      add('D9', 'shadow-desktop/src-tauri/src/mdns.rs',
        '发现路径**不是共享的**：缺 ' + sharedMissing.join(' / ')
        + ' ⇒ ⇒ 设备组网与大脑发现各造了一套 ⇒ ⇒ 改一处漏一处');
    }
    // ❷ **负控**：那条 shell-out（avahi／dns-sd）**不许回来** ——
    //    它在 Windows 上恒返回空 ⇒ ⇒ 设备发现那条路是死的。
    for (const legacy of ['avahi-browse', 'avahi-resolve', 'dns-sd']) {
      if (hits(desktopMdnsCode, legacy) > 0) {
        add('D9', 'shadow-desktop/src-tauri/src/mdns.rs',
          '又出现 shell-out 的 `' + legacy + '` ⇒ ⇒ Windows 上恒返回空 ⇒ ⇒ 设备发现那条路是死的');
      }
    }
  }

  return findings;
}

/**
 * 跨仓判据源 —— **每个文件一个 key**。
 */
const SOURCE_FILES = {
  desktopHttp: { repo: null, files: ['shadow-desktop/src-tauri/src/telencephalon_http.rs'] },
  desktopMdns: { repo: null, files: ['shadow-desktop/src-tauri/src/mdns.rs'] },
  desktopConfig: { repo: null, files: ['shadow-desktop/src-tauri/src/lan_discovery_config.rs'] },
  desktopLib: { repo: null, files: ['shadow-desktop/src-tauri/src/lib.rs'] },
  desktopLibTs: { repo: null, files: ['shadow-desktop/src/lib/lanDiscoveryConfig.ts'] },
  desktopCard: { repo: null, files: ['shadow-desktop/src/components/settings/LanDiscoveryCard.tsx'] },
  mobileMdns: { repo: null, files: ['shadow-mobile/lib/services/mdns_discovery.dart'] },
  mobileGroup: { repo: null, files: ['shadow-mobile/lib/widgets/settings/lan_brain_settings_group.dart'] },
  mobileAppConfig: { repo: null, files: ['shadow-mobile/lib/services/app_config_service.dart'] },
  mobileEmbeddedProvider: { repo: null, files: ['shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart'] },
};

function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, spec] of Object.entries(SOURCE_FILES)) {
    for (const rel of spec.files) {
      const path = join(REPO_ROOT, rel);
      if (!existsSync(path)) {
        missing.push(rel);
        continue;
      }
      sources[key] = readFileSync(path, 'utf8');
    }
  }
  return { sources, missing };
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
function goodFixtures() {
  return {
    desktopHttp: [
      'pub const DEFAULT_ADDR: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 60080);',
      'pub async fn serve(stack: &Embedded, dir: Option<String>, face: BrainFaceHandle) {',
      '    if encephalon::ziti_client::is_client_mode() {',
      '        return;',
      '    }',
      '    let lan_enabled = crate::lan_discovery_config::load_enabled();',
      '    let bind_addr = if lan_enabled {',
      '        SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), DEFAULT_ADDR.port()) // bind-exposure: 局域网发现显式开启（lan-discovery.json enabled），门策略照旧，默认仍回环',
      '    } else {',
      '        DEFAULT_ADDR',
      '    };',
      '    let listener = brain_face::bind_until_owned(&face, bind_addr, Duration::from_secs(BIND_RETRY_SECS)).await;',
      '    let bound_addr = listener.local_addr().unwrap_or(bind_addr);',
      '    let face_addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), bound_addr.port());',
      '    let brain_face = build_face(stack, dir, face_addr).await?;',
      '    brain_face.note_bound(face_addr).await;',
      '    let _brain_ad = if lan_enabled {',
      '        match crate::mdns::advertise_brain(',
      '            bound_addr.port(),',
      '            vec![',
      '                ("role".to_string(), "telencephalon".to_string()),',
      '                ("ver".to_string(), "1".to_string()),',
      '            ],',
      '        ) { Ok(ad) => Some(ad), Err(_e) => None }',
      '    } else {',
      '        None',
      '    };',
      '    axum::serve(listener, brain_face.router).await;',
      '}',
    ].join(NL),
    desktopMdns: [
      'use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};',
      'pub const BRAIN_SERVICE_TYPE: &str = "_ibloc-brain._tcp";',
      'pub const RESONANCE_SERVICE_TYPE: &str = "_shadow._tcp";',
      'pub struct Advertisement { _daemon: ServiceDaemon, pub fullname: String }',
      'pub async fn browse_services(service_type: &str, timeout: Duration) -> Result<Vec<DiscoveredService>, String> {',
      '    let daemon = ServiceDaemon::new()?;',
      '    let receiver = daemon.browse(&local_type(service_type))?;',
      '    Ok(Vec::new())',
      '}',
      'pub fn advertise(service_type: &str, instance: &str, host_label: &str, port: u16, txt: &[(String, String)]) -> Result<Advertisement, String> {',
      '    let daemon = ServiceDaemon::new()?;',
      '    let service = ServiceInfo::new(&local_type(service_type), instance, host_label, "", port, txt)?;',
      '    daemon.register(service)?;',
      '    Ok(Advertisement { _daemon: daemon, fullname })',
      '}',
      'pub fn advertise_brain(port: u16, txt: &[(String, String)]) -> Result<Advertisement, String> {',
      '    advertise(BRAIN_SERVICE_TYPE, &instance, &host_label, port, txt)',
      '}',
      'pub async fn discover_resonance() -> Result<Vec<DiscoveredService>, String> { browse_services(RESONANCE_SERVICE_TYPE, D4).await }',
    ].join(NL),
    desktopConfig: [
      'use serde::{Deserialize, Serialize};',
      '#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]',
      'pub struct LanDiscoveryConfig {',
      '    #[serde(default)]',
      '    pub enabled: bool,',
      '}',
      'pub fn load_enabled() -> bool { load_enabled_with(&default_config_path().unwrap_or_default()) }',
      '#[tauri::command]',
      'pub fn lan_discovery_get_config() -> LanDiscoveryConfig {',
      '    default_config_path().and_then(|p| load_from(&p)).unwrap_or_default()',
      '}',
      '#[tauri::command]',
      'pub fn set_lan_discovery_enabled(enabled: bool) -> Result<LanDiscoveryConfig, String> {',
      '    let cfg = LanDiscoveryConfig { enabled };',
      '    save_to(&path, &cfg)?;',
      '    Ok(cfg)',
      '}',
    ].join(NL),
    desktopLib: [
      'mod lan_discovery_config;',
      '            lan_discovery_config::lan_discovery_get_config,',
      '            lan_discovery_config::set_lan_discovery_enabled,',
    ].join(NL),
    desktopLibTs: [
      "import { safeInvoke, safeInvokeOrThrow } from './tauriSafe';",
      'export async function getLanDiscoveryConfig(): Promise<LanDiscoveryConfig> {',
      "  const cfg = await safeInvoke<unknown>('lan_discovery_get_config', undefined, DEFAULT_LAN_DISCOVERY_CONFIG);",
      '  return { enabled: Boolean(r.enabled) };',
      '}',
      'export async function setLanDiscoveryEnabled(enabled: boolean): Promise<LanDiscoveryConfig> {',
      "  const saved = await safeInvokeOrThrow<unknown>('set_lan_discovery_enabled', { enabled });",
      '  return { enabled: Boolean(r.enabled) };',
      '}',
    ].join(NL),
    desktopCard: [
      "import { getLanDiscoveryConfig, setLanDiscoveryEnabled, type LanDiscoveryConfig } from '../../lib/lanDiscoveryConfig';",
      '  useEffect(() => {',
      '    getLanDiscoveryConfig().then((cfg) => setConfig(cfg));',
      '  }, []);',
      '  const handleSave = useCallback(async () => {',
      '    const next = await setLanDiscoveryEnabled(config.enabled);',
      '    setConfig(next);',
      '  }, [config]);',
    ].join(NL),
    mobileMdns: [
      "import 'dart:async';",
      'class MdnsDiscoveryService {',
      "  static const MethodChannel _channel = MethodChannel('com.ibloc.shadow/mdns');",
      "  static const brainServiceType = '_ibloc-brain._tcp';",
      '  static Future<List<DiscoveredService>> discover({required String serviceType, int timeoutSeconds = 5}) async {',
      "    final result = await _channel.invokeMethod<List<dynamic>>('discoverMdns', {'serviceType': serviceType, 'timeout': timeoutSeconds * 1000});",
      '    return result.map((e) => DiscoveredService.fromMap(e as Map<dynamic, dynamic>)).toList();',
      '  }',
      '}',
    ].join(NL),
    mobileGroup: [
      "import '../../services/app_config_service.dart';",
      "import '../../services/mdns_discovery.dart';",
      "import '../../services/telencephalon/telencephalon_client.dart';",
      '  Future<void> _scan() async {',
      '    final found = await MdnsDiscoveryService.discover(',
      '      serviceType: MdnsDiscoveryService.brainServiceType,',
      '      timeoutSeconds: 5,',
      '    );',
      '  }',
      '  Future<void> _connect() async {',
      '    final url = service.brainBaseUrl;',
      '    final cfg = AppConfigService();',
      '    await cfg.setTelencephalonBaseUrl(url);',
      '    await cfg.setTelencephalonAdminToken(token);',
      '    await cfg.setTelencephalonShadowKey(shadow);',
      "    await cfg.setTelencephalonBackendSource('lan');",
      '    notifier.setConfiguredEndpoint(url, token, shadowKey: shadow);',
      '    notifier.releaseAgentSurface();',
      '  }',
    ].join(NL),
    mobileAppConfig: [
      '  String? _telencephalonBackendSource;',
      '  String? get telencephalonBackendSource => _telencephalonBackendSource;',
      '  Future<void> setTelencephalonBackendSource(String? source) async {',
      '    _telencephalonBackendSource = (source == null || source.isEmpty || source == \'embedded\') ? null : source;',
      '    await _saveConfig();',
      '  }',
      '    _telencephalonBackendSource = config[\'telencephalonBackendSource\'] as String?;',
    ].join(NL),
    mobileEmbeddedProvider: [
      "import '../app_config_service.dart';",
      '  void _pointClientsAtAgentSurface(int? agentPort) {',
      "    final cfg = AppConfigService();",
      "    if (cfg.telencephalonBackendSource == 'lan' &&",
      '        (cfg.telencephalonBaseUrl?.isNotEmpty ?? false)) {',
      "      _log.info('局域网后端生效 —— 内嵌大脑接管让位');",
      '      return;',
      '    }',
      '    if (agentPort == null || agentPort <= 0) {',
      '      _waitForAgentSurfaceAndTakeOver();',
      '      return;',
      '    }',
      '    final url = \'http://127.0.0.1:$agentPort\';',
      '    _ref.read(telencephalonProvider.notifier).takeOverByAgentSurface(',
      '      url,',
      '      shadowKey: shadowKey,',
      '      adminToken: adminToken,',
      '    );',
      '  }',
    ].join(NL),
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-D1 宽绑行丢了逃生阀',
      key: 'desktopHttp',
      text: good.desktopHttp.replace(
        ' DEFAULT_ADDR.port()) // bind-exposure: 局域网发现显式开启（lan-discovery.json enabled），门策略照旧，默认仍回环',
        ' DEFAULT_ADDR.port())',
      ),
      rule: 'D1',
    },
    {
      name: 'M-D2 手机端服务类型改了名',
      key: 'mobileMdns',
      text: good.mobileMdns.split(BRAIN_SERVICE_TYPE).join('_ibrain._tcp'),
      rule: 'D2',
    },
    {
      name: 'M-D3 自报挪到绑定之前',
      key: 'desktopHttp',
      text: good.desktopHttp
        .replace(/ {4}let _brain_ad = if lan_enabled \{[\s\S]*?^ {4}\};\n/m, '')
        .replace(
          '    let listener = brain_face::bind_until_owned(',
          '    let _ad = crate::mdns::advertise_brain(60080, vec![("role".to_string(), "telencephalon".to_string()), ("ver".to_string(), "1".to_string())]).ok();\n    let listener = brain_face::bind_until_owned(',
        ),
      rule: 'D3',
    },
    {
      name: 'M-D4 TXT 里塞了 admin_token',
      key: 'desktopHttp',
      text: good.desktopHttp.replace(
        '("ver".to_string(), "1".to_string()),',
        '("ver".to_string(), "1".to_string()),\n                ("admin_token".to_string(), "x".to_string()),',
      ),
      rule: 'D4',
    },
    {
      name: 'M-D5 落槽改成写死地址',
      key: 'mobileGroup',
      text: good.mobileGroup.replace('final url = service.brainBaseUrl;', "final url = 'http://127.0.0.1:60080';"),
      rule: 'D5',
    },
    {
      name: 'M-D6 让位判断被删',
      key: 'mobileEmbeddedProvider',
      text: good.mobileEmbeddedProvider
        .split(NL)
        .filter((line) => line.indexOf('telencephalonBackendSource') < 0 && line.indexOf("'lan'") < 0 && line.indexOf('AppConfigService') < 0)
        .join(NL),
      rule: 'D6',
    },
    {
      name: 'M-D7 前端保存改吞错',
      key: 'desktopLibTs',
      text: good.desktopLibTs.split('safeInvokeOrThrow').join('safeInvoke'),
      rule: 'D7',
    },
    {
      name: 'M-D8 命令注册被删',
      key: 'desktopLib',
      text: good.desktopLib.replace(/ {12}lan_discovery_config::.*\n/g, ''),
      rule: 'D8',
    },
    {
      name: 'M-D9 那条 shell-out 又回来了',
      key: 'desktopMdns',
      text: good.desktopMdns.replace(
        '    let daemon = ServiceDaemon::new()?;',
        '    let daemon = ServiceDaemon::new()?;\n    let _out = Command::new("avahi-browse").arg("-r").output();',
      ),
      rule: 'D9',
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
    const sources = { ...good, [m.key]: m.text };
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
  console.log('✅ 局域网发现闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

main();
