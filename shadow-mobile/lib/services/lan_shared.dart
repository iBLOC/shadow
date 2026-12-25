/// 局域网大脑共享 —— **白名单三维（设备 × 网段 × SSID）** 的移动端那一半。
///
/// ## 这一份是什么
///
/// 「白名单三维」是共享授权的**唯一真相源**（大脑仓 Rust 那一侧是同一个形状）
/// ⇒ ⇒ **三维同时满足才放行**，任一维不满足即不共享。
/// 本文件是那份形状在 Dart 侧的**镜像**：同一组字段、同一套判定语义。
///
/// ## 判定式（与 Rust 侧逐字同形）
///
/// ```
/// 放行  ⟺  ∃ 条目 e ∈ 表，e.enabled
///        ∧ e.peer_device_id == 本次请求的对端 device_id
///        ∧ (cidr ∈ e.require ⇒ 当前网段拿得到 ∧ 当前网段 ∈ e.cidr)
///        ∧ (ssid  ∈ e.require ⇒ 当前 SSID 拿得到 ∧ 当前 SSID == e.ssid)
/// 否则  ⇒  拒绝（并给出为什么）
/// ```
///
/// 三条边界：
///
/// ❶ **合取** —— 三维同时满足才放行。
/// ❷ **默认拒绝** —— 表空 / 对端没条目 / 条目停用 / 维度读不到 ⇒ 一律拒绝。
/// ❸ **fail-closed** —— 条目 `require` 里列的维度**当前读不到** ⇒ 拒绝
///    （不是「跳过这一维」—— 跳过等于把白名单变成筛子）。
///
/// ## 降级的**唯一合法形态**
///
/// 「读不到 SSID ⇒ 只能按网段判定」**只允许**发生在**条目自己声明了不要求
/// SSID** 的场合 ⇒ ⇒ 也就是 [suggest] 生成条目时，`require` 只写**当前实际
/// 拿得到的维度** ⇒ ⇒ **降级被记在条目上**，看得见、可查、可改。
///
/// ## 自动化（用户不懂网络基础 ⇒ 不许让他手输网段）
///
/// [suggest] 按「当前拿得到哪几维」生成条目 ⇒ ⇒ **一键**加入，零输入。
library;

import 'dart:convert';

import 'package:flutter/services.dart';

import 'app_config_service.dart';
import 'lan_shared_pairing.dart';

/// 一条白名单条目 —— **一份授权**，不是一把钥匙（里面不许有凭据）。
class LanSharedEntry {
  /// 条目号（配对时生成）。
  final String id;

  /// **白名单设备**这一维：对端的 device_id（机器标识，不是用户标识）。
  final String peerDeviceId;

  /// **白名单网段**这一维（null = 这一维不参与判定）。
  final String? cidr;

  /// **白名单 Wi-Fi**这一维（null = 这一维不参与判定）。
  final String? ssid;

  /// 这条**要求哪几维** —— 取值只有 `device` / `cidr` / `ssid` 三枚。
  final List<String> require;

  /// 条目是否启用。
  final bool enabled;

  /// 人读标签（可空）。
  final String? note;

  const LanSharedEntry({
    required this.id,
    required this.peerDeviceId,
    this.cidr,
    this.ssid,
    this.require = const ['device'],
    this.enabled = true,
    this.note,
  });

  /// 从 JSON 读一条（**宽容**：缺列就当没有，不许抛）。
  factory LanSharedEntry.fromJson(Map<String, dynamic> json) {
    final req = (json['require'] as List?) ?? const ['device'];
    return LanSharedEntry(
      id: (json['id'] as String?) ?? '',
      peerDeviceId: (json['peer_device_id'] as String?) ?? '',
      cidr: json['cidr'] as String?,
      ssid: json['ssid'] as String?,
      require: req.map((e) => e.toString()).toList(),
      enabled: json['enabled'] is bool ? json['enabled'] as bool : true,
      note: json['note'] as String?,
    );
  }

  /// 写成 JSON —— **字段名与 Rust 侧逐字同形**。
  Map<String, dynamic> toJson() => {
        'id': id,
        'peer_device_id': peerDeviceId,
        'cidr': cidr,
        'ssid': ssid,
        'require': require,
        'enabled': enabled,
        'note': note,
      };

  /// 这条要求「设备」这一维吗？
  bool get requiresDevice => require.contains(dimDevice);

  /// 这条要求「网段」这一维吗？
  bool get requiresCidr => require.contains(dimCidr);

  /// 这条要求「SSID」这一维吗？
  bool get requiresSsid => require.contains(dimSsid);
}

/// 三枚维度词 —— **两端必须逐字同形**。
const String dimDevice = 'device';
const String dimCidr = 'cidr';
const String dimSsid = 'ssid';

/// 当前网络身份 —— 共享判定的输入。
class LanNetworkIdentity {
  /// 当前 Wi-Fi 名字（**读不到就是 null** —— 不许猜、不许编）。
  final String? ssid;

  /// 当前网段（CIDR，如 `192.168.1.0/24`；读不到 / 蜂窝 / VPN ⇒ null）。
  final String? cidr;

  /// 传输类型：`wifi` / `ethernet` / `cellular` / `vpn` / `unknown`。
  final String kind;

  /// 本机 device_id（**只有大脑知道**；读不到 ⇒ null）。
  final String? deviceId;

  const LanNetworkIdentity({
    this.ssid,
    this.cidr,
    this.kind = 'unknown',
    this.deviceId,
  });

  factory LanNetworkIdentity.fromJson(Map<String, dynamic> json) {
    return LanNetworkIdentity(
      ssid: json['ssid'] as String?,
      cidr: json['cidr'] as String?,
      kind: (json['kind'] as String?) ?? 'unknown',
      deviceId: json['device_id'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'ssid': ssid,
        'cidr': cidr,
        'kind': kind,
        'device_id': deviceId,
      };

  /// 这一维「拿得到」吗？（null / 空串 ⇒ 拿不到）
  bool get hasSsid => ssid != null && ssid!.isNotEmpty;

  /// 这一维「拿得到」吗？
  bool get hasCidr => cidr != null && cidr!.isNotEmpty;
}

/// 判定结果 —— **放行 / 拒绝 ＋ 为什么**。
class LanDecision {
  /// 放行了吗？
  final bool allowed;

  /// 为什么（拒绝时是原因码；放行时是 `allowed`）。
  final String reason;

  /// 放行的是哪一条（放行时才有）。
  final String? entryId;

  const LanDecision(this.allowed, this.reason, [this.entryId]);

  /// 拒绝 —— 表是空的 / 对端没条目。
  static const LanDecision noEntry = LanDecision(false, 'no_entry');

  /// 拒绝 —— 这一维读不到（fail-closed）。
  static const LanDecision identityUnavailable =
      LanDecision(false, 'identity_unavailable');

  /// 拒绝 —— 条目被停用。
  static const LanDecision entryDisabled = LanDecision(false, 'entry_disabled');
}

/// 白名单表 —— **一份 JSON**（形状与 Rust 侧逐字同形）。
class LanSharedTable {
  final List<LanSharedEntry> entries;

  const LanSharedTable({this.entries = const []});

  factory LanSharedTable.fromJson(Map<String, dynamic> json) {
    final raw = (json['entries'] as List?) ?? const [];
    return LanSharedTable(
      entries: raw
          .whereType<Map>()
          .map((e) => LanSharedEntry.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'entries': entries.map((e) => e.toJson()).toList(),
      };

  /// 表是空的？—— **空表 ⇒ 一律拒绝**。
  bool get isEmpty => entries.isEmpty;
}

/// 局域网共享服务 —— 白名单表的**读 / 写 / 判定**，加上**当前网络身份**的采集。
///
/// ## 共享面的开关：本地状态 ＋ 原生状态
///
/// 共享面**由内嵌原生大脑提供** ⇒ ⇒ Dart 侧**管 / 读**它 ⇒ ⇒ 走**既有那条**
/// 通道（`com.ibloc.shadow/encephalon_runtime`），方法名 `lanShared`。
///
/// ⚠️ **原生那一格可能还没落地** ⇒ ⇒ 调用失败**不许崩、不许假装成功**
/// ⇒ ⇒ 本地这一份（AppConfigService 的槽）仍然是**真的**（界面能显示开关
/// 开着、条目在不在）⇒ ⇒ 等原生那一格落地，两边对上即可。
class LanSharedService {
  LanSharedService._internal();

  static final LanSharedService _instance = LanSharedService._internal();

  /// 单例。
  static LanSharedService get instance => _instance;

  /// **既有那条**通道（不新起第二条 —— 仓内纪律：一个职责一条通道）。
  static const MethodChannel _channel =
      MethodChannel('com.ibloc.shadow/encephalon_runtime');

  AppConfigService get _config => AppConfigService();

  // ── 白名单表（本地槽） ────────────────────────────────────────────────

  /// 当前白名单表。
  LanSharedTable get table {
    final raw = _config.lanSharedEntries;
    return LanSharedTable(
      entries: raw.map(LanSharedEntry.fromJson).toList(),
    );
  }

  /// 共享开关开着吗？—— **默认关**（fail-closed：读不到配置 ⇒ 关）。
  bool get enabled => _config.lanSharedEnabled;

  /// 把表落盘。
  Future<void> saveTable(LanSharedTable table) async {
    await _config.setLanShared(
      enabled: enabled,
      entries: table.entries.map((e) => e.toJson()).toList(),
    );
  }

  /// 加一条（**一键**：条目由 [suggest] 自动生成，用户零输入）。
  ///
  /// ⚠️ **原生那一格是持有者**（Kotlin 侧落盘）⇒ ⇒ 这一格调原生 op ⇒ ⇒
  /// 原生失败**如实抛出去**（不许静默吞掉 ⇒ ⇒ 失败不许长得像成功）。
  Future<LanSharedEntry> addEntry(LanSharedEntry entry) async {
    final res = await _op('addCurrentPeer', <String, dynamic>{
      'peerDeviceId': entry.peerDeviceId,
      'peerName': entry.note,
    });
    final entries = _entriesOf(res);
    await _mirrorTable(entries);
    for (final item in entries) {
      if (item.peerDeviceId == entry.peerDeviceId) return item;
    }
    return entry;
  }

  /// 删一条（**用户显式撤销**这一格；换网**不走**这里）。
  Future<void> deleteEntry(String entryId) async {
    final res = await _op('remove', <String, dynamic>{'entryId': entryId});
    await _mirrorTable(_entriesOf(res));
  }

  /// 开关（**默认关**）—— **原生那一格是持有者**。
  ///
  /// ⚠️ **失败不许长得像成功**（第 0 刀那处「静默吞掉」正是那一跳断掉的元凶）
  /// ⇒ ⇒ 原生报错 ⇒ ⇒ 原样抛出去（界面说真话）。
  Future<void> setEnabled(bool value, {String? deviceId}) async {
    await _op('setEnabled', <String, dynamic>{
      'enabled': value,
      if (deviceId != null) 'deviceId': deviceId,
    });
    await _config.setLanShared(
      enabled: value,
      entries: _config.lanSharedEntries,
    );
  }

  // ── 网络身份 ───────────────────────────────────────────────────────────

  /// 当前网络身份（SSID / 网段 / 传输类型 / device_id）。
  ///
  /// ⚠️ **device_id 只有大脑知道** ⇒ ⇒ 原生那一格给 null ⇒ ⇒ 这一格由
  /// [deviceIdResolver]（界面侧拿脑面的 `/shadow/v1/identity` 补）⇒ ⇒
  /// **不需要新增 JNI 符号**。
  Future<LanNetworkIdentity> identity({
    Future<String?> Function()? deviceIdResolver,
  }) async {
    Map<String, dynamic>? raw;
    try {
      final res = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        'networkIdentity',
      );
      if (res != null) raw = Map<String, dynamic>.from(res);
    } on PlatformException {
      raw = null;
    } on MissingPluginException {
      raw = null;
    }
    final base = LanNetworkIdentity.fromJson(raw ?? const {});
    String? deviceId = base.deviceId;
    if (deviceId == null && deviceIdResolver != null) {
      try {
        deviceId = await deviceIdResolver();
      } catch (_) {
        deviceId = null;
      }
    }
    return LanNetworkIdentity(
      ssid: base.ssid,
      cidr: base.cidr,
      kind: base.kind,
      deviceId: deviceId,
    );
  }

  // ── 判定 ───────────────────────────────────────────────────────────────

  /// **判定**：这台对端能不能共享。
  ///
  /// 语义见文件头的判定式（**合取 ＋ 默认拒绝 ＋ 缺维 fail-closed**）。
  LanDecision decide(String peerDeviceId, LanNetworkIdentity identity) =>
      decideWithTable(table, peerDeviceId, identity);

  /// **判定（纯函数）** —— 表是入参 ⇒ ⇒ 单测不必碰配置文件。
  ///
  /// ⚠️ 语义见文件头的判定式（**合取 ＋ 默认拒绝 ＋ 缺维 fail-closed**）。
  static LanDecision decideWithTable(
    LanSharedTable table,
    String peerDeviceId,
    LanNetworkIdentity identity,
  ) {
    final entries = table.entries;
    // ⚠️ **空表 ⇒ 拒绝**（默认拒绝的第一格）。
    if (entries.isEmpty) return LanDecision.noEntry;

    for (final entry in entries) {
      // 停用的条目**不参与**判定（但它也不是「对端没条目」⇒ ⇒ 最后统一回
      // no_entry，不谎报别的原因）。
      if (!entry.enabled) continue;
      // **设备**这一维：机器标识**精确**匹配。
      if (entry.peerDeviceId != peerDeviceId) continue;
      // **网段**这一维：拿不到 ⇒ 拒绝（fail-closed）。
      if (entry.requiresCidr) {
        final current = identity.cidr;
        if (current == null) return LanDecision.identityUnavailable;
        final allowed = entry.cidr;
        if (allowed == null) return LanDecision.identityUnavailable;
        if (!cidrContains(allowed, current)) {
          continue;
        }
      }
      // **SSID** 这一维：拿不到 ⇒ 拒绝（fail-closed）。
      if (entry.requiresSsid) {
        final current = identity.ssid;
        if (current == null) return LanDecision.identityUnavailable;
        final allowed = entry.ssid;
        if (allowed == null) return LanDecision.identityUnavailable;
        if (current != allowed) {
          continue;
        }
      }
      return LanDecision(true, 'allowed', entry.id);
    }
    // 对端没有可用条目 ⇒ 拒绝。
    return LanDecision.noEntry;
  }

  /// **自动建议**：按「当前**实际拿得到**哪几维」生成条目 ⇒ ⇒ 一键、零输入。
  ///
  /// ⚠️ **降级被记在条目上**（`require`）⇒ ⇒ 判定函数本身永远 fail-closed。
  LanSharedEntry suggest(String peerDeviceId, LanNetworkIdentity identity) =>
      suggestFor(peerDeviceId, identity, table.entries);

  /// **自动建议（纯函数）** —— 按「当前**实际拿得到**哪几维」生成条目。
  static LanSharedEntry suggestFor(
    String peerDeviceId,
    LanNetworkIdentity identity,
    List<LanSharedEntry> existing,
  ) {
    final require = <String>[dimDevice];
    if (identity.cidr != null) require.add(dimCidr);
    if (identity.ssid != null) require.add(dimSsid);
    return LanSharedEntry(
      id: nextEntryId(existing),
      peerDeviceId: peerDeviceId,
      cidr: identity.cidr,
      ssid: identity.ssid,
      require: require,
      enabled: true,
    );
  }

  /// 下一个条目号（`p-0001` 那种**人读**的号）。
  static String nextEntryId(List<LanSharedEntry> entries) {
    var max = 0;
    for (final e in entries) {
      final m = RegExp(r'^p-(\d+)$').firstMatch(e.id);
      if (m == null) continue;
      final n = int.tryParse(m.group(1) ?? '') ?? 0;
      if (n > max) max = n;
    }
    return 'p-${(max + 1).toString().padLeft(4, '0')}';
  }

  // ── 原生那一格（共享面） ───────────────────────────────────────────────

  /// 调原生共享面 —— **方法名与载荷形状**（Rust 侧要照这个实现）。
  ///
  /// * 通道：`com.ibloc.shadow/encephalon_runtime`（**既有那条**）
  /// * 方法：`lanShared`
  /// * 载荷：`{"op": "<操作>", ...}`
  ///   · `status`        → `{"enabled": bool, "port": int?, "peers": [...]}`
  ///   · `setEnabled`    → 入参 `{"enabled": bool}` ⇒ `{"enabled": bool}`
  ///   · `list`          → `{"entries": [ ...条目... ]}`
  ///   · `addCurrentPeer` → 入参 `{"peerDeviceId": String}` ⇒ 同 `list`
  ///   · `remove`        → 入参 `{"entryId": String}` ⇒ 同 `list`
  ///   · `browse`        → 入参 `{"timeoutMs": int}` ⇒ `{"peers": [...]}`
  Future<Map<String, dynamic>> _native(
    String op, [
    Map<String, dynamic> args = const {},
  ]) async {
    final payload = <String, dynamic>{'op': op, ...args};
    final res = await _channel.invokeMethod<Map<dynamic, dynamic>>(
      'lanShared',
      payload,
    );
    if (res == null) return const {};
    return Map<String, dynamic>.from(res);
  }

  /// 原生共享面的状态（**原生还没落地 ⇒ 返回 null**，界面据此说「待接上」）。
  Future<Map<String, dynamic>?> nativeStatus() async {
    try {
      return await _native('status');
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    }
  }

  /// 原生那一格自报的对端（mDNS browse 复用既有那条栈）。
  Future<List<Map<String, dynamic>>> nativePeers({
    int timeoutMs = 3000,
  }) async {
    try {
      final res = await _native('browse', {'timeoutMs': timeoutMs});
      final raw = (res['peers'] as List?) ?? const [];
      return raw
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    } on PlatformException {
      return const [];
    } on MissingPluginException {
      return const [];
    }
  }

  // ── 第 1 刀：配对面 ＋ 消费面（契约 §6.2 的 op 名单） ──────────────────

  /// **调原生那一格**（**失败一律抛 LanSharedException** ⇒ ⇒ 不许静默吞掉）。
  Future<Map<String, dynamic>> _op(
    String op, [
    Map<String, dynamic> args = const {},
  ]) async {
    try {
      return await _native(op, args);
    } on PlatformException catch (e) {
      // ⚠️ **不许把裸异常倒给界面** —— 裸的那句长这样：
      //   「Unsupported value: '{"enabled":true,…}' of type 'class org.json.JSONObject'」
      //   ⇒ ⇒ 用户看不懂，也看不出是哪一格坏了 ⇒ ⇒ 映射成中文（代号那一格留着）。
      throw LanSharedException(e.code, lanNativeFailureText(e.code));
    } on MissingPluginException {
      throw const LanSharedException(
        'NATIVE_UNAVAILABLE',
        '这一格还没接上原生（大脑那一版还没有）',
      );
    }
  }

  /// 白名单表（**原生那一份**）—— 原生侧是唯一的持有者。
  Future<LanSharedTable> loadTable() async {
    final res = await _op('list');
    return LanSharedTable(entries: _entriesOf(res));
  }

  /// 共享面状态（原生那一份：开关 / 端口 / 本机地址 / 白名单对端）。
  Future<Map<String, dynamic>> sharedStatus() => _op('status');

  /// 共享开关此刻的真假 —— **原生那一格是持有者** ⇒ ⇒ 读它。
  ///
  /// ⚠️ 读不到（原生还没接上／那一格失败）⇒ ⇒ 返回 **null**
  /// ⇒ ⇒ 调用方自己决定退不退回本地镜像（**不许在这里编一个 false 出来**）。
  Future<bool?> nativeEnabled() async {
    try {
      final res = await _op('status');
      final value = res['enabled'];
      return value is bool ? value : null;
    } on LanSharedException {
      return null;
    }
  }

  /// 发起配对（生成一次性码，**本地**，不发网络）。
  Future<Map<String, dynamic>> pairBegin({int? ttlSeconds, String? deviceId}) {
    return _op('pairBegin', <String, dynamic>{
      if (ttlSeconds != null) 'ttlSeconds': ttlSeconds,
      if (deviceId != null) 'deviceId': deviceId,
    });
  }

  /// 待确认的认领（**本机这一侧**）。
  Future<List<LanPairClaim>> pairClaims() async {
    final res = await _op('pairClaims');
    final raw = res['claims'] as List? ?? const [];
    return raw
        .whereType<Map>()
        .map((e) => LanPairClaim.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 人工确认 ＋ 能力勾选（**这是「谁能用我的大脑」的唯一人工闸**）。
  Future<void> pairDecide(
    String claimId,
    String decision,
    LanGrants grants,
  ) async {
    await _op('pairDecide', <String, dynamic>{
      'claimId': claimId,
      'decision': decision,
      'grants': grants.toJson(),
    });
  }

  /// 已建立的配对（**授权表** —— 不含凭据）。
  Future<List<LanPairGrant>> pairList() async {
    final res = await _op('pairList');
    final raw = res['grants'] as List? ?? const [];
    return raw
        .whereType<Map>()
        .map((e) => LanPairGrant.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 吊销一把配对（**立即生效**，不等 TTL）。
  Future<void> pairRevoke(String pairId) async {
    await _op('pairRevoke', <String, dynamic>{'pairId': pairId});
  }

  /// **消费侧**：拿码去对端认领（认领 ⇒ 轮询 ⇒ 取票 ⇒ **原生侧落盘**）。
  Future<Map<String, dynamic>> pairClaim({
    required String host,
    required int port,
    required String code,
    required String deviceId,
    String? deviceName,
    List<String> requested = const <String>[],
  }) {
    return _op('pairClaim', <String, dynamic>{
      'host': host,
      'port': port,
      'code': code,
      'deviceId': deviceId,
      if (deviceName != null) 'deviceName': deviceName,
      'requested': requested,
    });
  }

  /// 本机存着的对端票据（**不含那把密钥** —— 密钥在 Keystore 里）。
  Future<List<LanPairTicket>> pairTicketList() async {
    final res = await _op('pairTicketList');
    final raw = res['tickets'] as List? ?? const [];
    return raw
        .whereType<Map>()
        .map((e) => LanPairTicket.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 忘掉本机这一边的票据（**连密钥一起删**）。
  Future<void> pairTicketDelete(String pairId) async {
    await _op('pairTicketDelete', <String, dynamic>{'pairId': pairId});
  }

  /// 本机落的审计（**只读、只读本机自己落的**）。
  Future<List<LanAuditRecord>> pairAudit({int limit = 100}) async {
    final res = await _op('pairAudit', <String, dynamic>{'limit': limit});
    final raw = res['records'] as List? ?? const [];
    return raw
        .whereType<Map>()
        .map((e) => LanAuditRecord.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// **消费侧请求客户端** —— 带每配对密钥、签名串、时间窗与 nonce 调对端。
  ///
  /// ⚠️ 签名那一格住在**原生侧**（Kotlin 那一份）⇒ ⇒ Dart 侧**不重复实现**
  /// 签名（一份实现 —— 契约 §6.1 的那条纪律）。
  /// **query** 与 **timestamp** —— 契约 §3.5 的签名字符串里那两段。
  ///
  /// ⚠️ **query 必须进签名**（否则「改 query 不改 body」就能绕过）⇒ ⇒ 传下去
  ///   ⇒ ⇒ 原生那一格把 query 算进签名串 ＋ 算进请求 URL（两边逐字一致）。
  /// ⚠️ **timestamp 是请求发起的那一刻**（不是复用旧的）⇒ ⇒ 原生那一格
  ///   会拿它对 120 秒窗口（契约 §3.6）判一次，落在窗外就说真话。
  Future<LanInferResult> peerInfer({
    required String peerDeviceId,
    required String capability,
    required Map<String, dynamic> body,
    Map<String, List<String>>? query,
    int? timestamp,
  }) async {
    final res = await _op('peerInfer', <String, dynamic>{
      'peerDeviceId': peerDeviceId,
      'capability': capability,
      'body': body,
      'query': ?query,
      'timestamp': ?timestamp,
    });
    final raw = res['result'];
    if (raw is Map) {
      return LanInferResult.fromJson(Map<String, dynamic>.from(raw));
    }
    final reason = (res['reason'] as String?) ?? 'peer_denied';
    throw LanSharedException(
      reason,
      lanReasonText(reason, (res['error'] as String?) ?? '对端拒绝了这次调用'),
    );
  }

  /// 把原生那份白名单表解析成条目。
  List<LanSharedEntry> _entriesOf(Map<String, dynamic> res) {
    final raw = res['entries'] as List? ?? const [];
    return raw
        .whereType<Map>()
        .map((e) => LanSharedEntry.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 把原生那份表**镜像**回本地配置（**配置导出那一格要看得见**）。
  Future<void> _mirrorTable(List<LanSharedEntry> entries) async {
    await _config.setLanShared(
      enabled: enabled,
      entries: entries.map((e) => e.toJson()).toList(),
    );
  }
}

/// 共享开关那一格显示什么 —— **原生那一格是持有者** ⇒ ⇒ 原生读得到就听原生的。
///
/// ⚠️ **为什么不是本地镜像说了算** —— 本地那一份只是**镜像**（配置导出那一格要看得见）
/// ⇒ ⇒ 原生已经开着、本地镜像还是关（原生那一格做完了、界面那一跳却失败）
/// ⇒ ⇒ 界面就会说「关」⇒ ⇒ **说谎**（而这台机器此刻正被局域网用着）。
///
/// ⚠️ 两边都读不到 ⇒ ⇒ 默认关（**fail-closed**：宁可说关，不许假装开着）。
bool resolveSharedEnabled({bool? nativeEnabled, bool? localEnabled}) {
  if (nativeEnabled != null) return nativeEnabled;
  if (localEnabled != null) return localEnabled;
  return false;
}

/// 原生那一格失败 ⇒ ⇒ **人读的那一句**（代号那一格留着，机器还能读）。
///
/// ⚠️ 已知代号映射成中文；未知代号只报代号 —— **不许把裸 Java 异常倒给界面**。
String lanNativeFailureText(String code) {
  switch (code) {
    case 'SHARED_FACE_START_FAILED':
      return '共享面起不来（监听没能绑上）';
    case 'OP_UNKNOWN':
      return '原生那一格不认这个操作';
    case 'OP_FAILED':
      return '原生那一格执行失败';
    case 'ENTRY_NOT_FOUND':
      return '白名单里没有这一条';
    case 'BAD_REQUEST':
      return '参数不对';
    case 'DECISION_INVALID':
      return '决定只能是批准或拒绝';
    case 'GRANTS_REQUIRED':
      return '批准时必须给出能力授权';
    case 'NATIVE_UNAVAILABLE':
      return '这一格还没接上原生（大脑那一版还没有）';
    default:
      return '原生那一格没接上（$code）';
  }
}

/// 局域网共享那一族的**失败**（**带机器代号 ＋ 中文原因**）。
///
/// ⚠️ 契约 §4.4 的两格形状 ⇒ ⇒ 界面能分清「哪一格失败、为什么」。
class LanSharedException implements Exception {
  /// 机器代号（契约 §4.4 那些 reason）。
  final String code;

  /// 中文原因（**人看的那一格**）。
  final String message;

  const LanSharedException(this.code, this.message);

  @override
  String toString() => 'LanSharedException(' + code + '): ' + message;
}

/// **网段包含**判定 —— **掩码比较**（前缀相同 ⇒ 同网段）。
///
/// ⚠️ 只认 IPv4（`a.b.c.d/len`）⇒ ⇒ 解析不出来就返回 false（**不放行**）。

/// **对端拒绝的原因 ⇒ 人能读的一句话**（契约 §4.4 的两格形状）。
///
/// ⚠️ **不许让用户看到裸 403** ⇒ ⇒ 已知 reason 一律映射成中文
/// （`identity_unavailable` 那几枚是契约 §4.4 A 组里的既有码）；
/// 未知 reason 才退回对端给的那句 error。
String lanReasonText(String reason, String fallback) {
  switch (reason) {
    case 'identity_unavailable':
      return '对方读不到当前网络身份（读不到 Wi-Fi 名称或网段）';
    case 'capability_not_granted':
      return '这项能力没有授权给对端';
    case 'capability_unavailable':
      return '对方此刻不服务这项能力';
    case 'timestamp_out_of_window':
      return '双方时钟差太大（超过 120 秒）';
    case 'replayed_nonce':
      return '这个请求被当成重放拒绝了（请重试）';
    case 'pair_revoked':
      return '这一把配对已被撤销';
    case 'pair_expired':
      return '这一把配对已过期';
    case 'pair_not_found':
      return '对方没有这一把配对';
    case 'no_entry':
    case 'cidr_mismatch':
    case 'ssid_mismatch':
      return '当前网络不在共享白名单';
    default:
      return fallback;
  }
}

bool cidrContains(String network, String address) {
  final net = _parseCidr(network);
  final addr = _parseCidr(address);
  if (net == null) return false;
  if (addr == null) return false;
  final mask = net.prefix == 0 ? 0 : (0xFFFFFFFF << (32 - net.prefix)) & 0xFFFFFFFF;
  return (net.address & mask) == (addr.address & mask);
}

/// 解析 `a.b.c.d/len` ⇒ (地址整数, 前缀长度)；解析不出来 ⇒ null。
({int address, int prefix})? _parseCidr(String raw) {
  final parts = raw.trim().split('/');
  if (parts.length != 2) return null;
  final octets = parts[0].split('.');
  if (octets.length != 4) return null;
  var value = 0;
  for (final o in octets) {
    final n = int.tryParse(o);
    if (n == null) return null;
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  final prefix = int.tryParse(parts[1]);
  if (prefix == null) return null;
  if (prefix < 0 || prefix > 32) return null;
  return (address: value, prefix: prefix);
}

/// 把一张表写成 JSON 字符串（落盘 / 传给原生那一格）。
String encodeLanSharedTable(LanSharedTable table) =>
    jsonEncode(table.toJson());

/// 从 JSON 字符串读一张表（**读坏了 ⇒ 空表 ⇒ 一律拒绝**）。
LanSharedTable decodeLanSharedTable(String raw) {
  try {
    final decoded = jsonDecode(raw);
    if (decoded is! Map) return const LanSharedTable();
    return LanSharedTable.fromJson(Map<String, dynamic>.from(decoded));
  } catch (_) {
    return const LanSharedTable();
  }
}
