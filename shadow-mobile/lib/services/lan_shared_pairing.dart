/// 局域网共享 · 第 1 刀 —— **配对与能力项的数据形状**（契约 §6.3 ⑤⑥⑦）。
///
/// ## 这一份是「一份形状两处用」
///
/// 授权表（grants）在契约里有两处用（A 侧存、B 侧拿着看）⇒ ⇒ 形状必须
/// 逐字一致 ⇒ ⇒ 于是**一个 Dart 类**（[LanGrants]）两处用。
///
/// ## 记忆 v1 **只给读**（契约 §7 不变量 4）
///
/// [LanGrants.memoryModes] 只允许 read ⇒ ⇒ 序列化时**过滤**掉别的
/// ⇒ ⇒ 界面就算塞了 write，落盘的那份也没有它。
library;

/// 能力词表（契约 §4.2 —— 大脑仓 Capability::ALL 那 11 枚，**拼写不许自造**）。
const List<String> lanCapabilityWords = <String>[
  'llm',
  'asr',
  'tts',
  'vad',
  'rerank',
  'embedding',
  'vision',
  'forecast',
  'image_gen',
  'video_gen',
  'translation',
];

/// 共享面**本刀真的提供**的能力（契约 §4.2 的能力摘要 ＝ served_capabilities()）。
///
/// ⚠️ 契约 §4.2 明写：能力摘要来自 served_capabilities()，**不是** as_route()
/// ⇒ ⇒ 摘要里只有**真正落地**的那几枚 ⇒ ⇒ 第 1 刀**只有 `llm`** 落地
/// （其余九枚是「留位」，`video_gen` 是「不暴露」）
/// ⇒ ⇒ 授权表里写上没落地的那几枚 ＝ **过授**（授权了、路由调不动）。
const List<String> lanExposedCapabilities = <String>['llm'];

/// **留位**的那些能力词（契约 §4.2 表里第 2–9 行 ＋ 第 11 行）。
///
/// ⚠️ **有路由 ≠ 本刀通了** ⇒ ⇒ 界面只标「留位」并锁上（不许勾、不许写进授权表）。
const List<String> lanReservedCapabilities = <String>[
  'asr',
  'tts',
  'vad',
  'rerank',
  'embedding',
  'vision',
  'forecast',
  'image_gen',
  'translation',
];

/// 能力词 → 共享面路由（契约 §4.2 那一列）。
///
/// ⚠️ 这一刀**只落地推理那一条**（/lan/infer）⇒ ⇒ 其余能力词是**留位**
/// ⇒ ⇒ 勾了它们当前**调不动**（那一格如实说，不假装）。
const Map<String, String> lanCapabilityRoutes = <String, String>{
  'llm': '/lan/infer',
  'asr': '/lan/infer',
  'tts': '/lan/infer',
  'vad': '/lan/infer',
  'rerank': '/lan/infer',
  'embedding': '/lan/infer',
  'vision': '/lan/infer',
  'forecast': '/lan/infer',
  'image_gen': '/lan/infer',
  'translation': '/lan/infer',
};

/// 这一刀**真的通了**的能力词（路由存在 ＋ 本刀落地 ⇒ ⇒ 勾了就能调）。
///
/// ⚠️ **只留 `llm`**（契约 §4.2 第 1 行唯一「✅ 落地」那一行）⇒ ⇒
/// 认领请求里的 `requested` 也跟着这一枚走（不许请求没落地的那几枚）。
const List<String> lanRoutableCapabilities = <String>['llm'];

/// **授权表**（契约 §6.3 ⑦）—— 四个键一个不少。
class LanGrants {
  /// 模型推理这一档的能力词。
  final List<String> inferenceCapabilities;

  /// 模型文件分发这一档（**第 3 刀**才落地 ⇒ ⇒ 这一刀留空）。
  final List<String> fileModelIds;

  /// 记忆区（**第 2 刀**才落地 ⇒ ⇒ 这一刀留空）。
  final List<String> memoryZones;

  /// 记忆区的模式 —— **v1 只允许 read**（契约 §7 不变量 4）。
  final List<String> memoryModes;

  /// 逐个 agent（**第 3 刀**才落地 ⇒ ⇒ 这一刀留空）。
  final List<String> agentNames;

  const LanGrants({
    this.inferenceCapabilities = const <String>[],
    this.fileModelIds = const <String>[],
    this.memoryZones = const <String>[],
    this.memoryModes = const <String>[],
    this.agentNames = const <String>[],
  });

  /// 从 JSON 读（**宽容**：缺列就当没有，不许抛）。
  factory LanGrants.fromJson(Map<String, dynamic> json) {
    final inference = json['inference'];
    final files = json['files'];
    final memory = json['memory'];
    final agents = json['agents'];
    return LanGrants(
      inferenceCapabilities: _stringList(
        inference is Map ? inference['capabilities'] : null,
      ),
      fileModelIds: _stringList(files is Map ? files['model_ids'] : null),
      memoryZones: _stringList(memory is Map ? memory['zones'] : null),
      memoryModes: _stringList(memory is Map ? memory['modes'] : null),
      agentNames: _stringList(agents is Map ? agents['names'] : null),
    );
  }

  /// 写成 JSON —— **字段名与契约逐字同形**。
  ///
  /// ⚠️ **记忆模式过滤**：只留 read ⇒ ⇒ 写模式**落不了盘**（契约 §7 不变量 4）。
  Map<String, dynamic> toJson() => <String, dynamic>{
        'inference': <String, dynamic>{
          'capabilities': inferenceCapabilities,
        },
        'files': <String, dynamic>{
          'model_ids': fileModelIds,
        },
        'memory': <String, dynamic>{
          'zones': memoryZones,
          'modes': memoryModes.where((m) => m == 'read').toList(),
        },
        'agents': <String, dynamic>{
          'names': agentNames,
        },
      };

  /// 复制一份（改了哪一档就是哪一档）。
  LanGrants copyWith({
    List<String>? inferenceCapabilities,
    List<String>? fileModelIds,
    List<String>? memoryZones,
    List<String>? memoryModes,
    List<String>? agentNames,
  }) {
    return LanGrants(
      inferenceCapabilities: inferenceCapabilities ?? this.inferenceCapabilities,
      fileModelIds: fileModelIds ?? this.fileModelIds,
      memoryZones: memoryZones ?? this.memoryZones,
      memoryModes: memoryModes ?? this.memoryModes,
      agentNames: agentNames ?? this.agentNames,
    );
  }
}

List<String> _stringList(dynamic raw) {
  if (raw is! List) return <String>[];
  return raw.map((e) => e.toString()).toList();
}

/// **配对票据**（契约 §2.5 下发给 B 的那张凭据 —— **含那把密钥**）。
///
/// ⚠️ **这一格只在原生侧落盘**（Keystore 裹住）⇒ ⇒ Dart 侧拿到的是
/// **不含密钥**的那几格（[LanPairTicket]）。
class LanPairTicket {
  final String pairId;
  final String peerDeviceId;
  final String peerInstanceName;
  final LanGrants grants;
  final String issuedAt;
  final String expiresAt;
  final Map<String, dynamic> networkScope;

  const LanPairTicket({
    required this.pairId,
    required this.peerDeviceId,
    required this.peerInstanceName,
    required this.grants,
    required this.issuedAt,
    required this.expiresAt,
    this.networkScope = const <String, dynamic>{},
  });

  factory LanPairTicket.fromJson(Map<String, dynamic> json) {
    final grants = json['grants'];
    return LanPairTicket(
      pairId: (json['pair_id'] as String?) ?? '',
      peerDeviceId: (json['peer_device_id'] as String?) ?? '',
      peerInstanceName: (json['peer_instance_name'] as String?) ?? '',
      grants: grants is Map
          ? LanGrants.fromJson(Map<String, dynamic>.from(grants))
          : const LanGrants(),
      issuedAt: (json['issued_at'] as String?) ?? '',
      expiresAt: (json['expires_at'] as String?) ?? '',
      networkScope: json['network_scope'] is Map
          ? Map<String, dynamic>.from(json['network_scope'] as Map)
          : const <String, dynamic>{},
    );
  }
}

/// **认领**（契约 §6.3 ⑤）—— 本机待确认的那一条。
class LanPairClaim {
  final String claimId;
  final String codeMasked;
  final String peerDeviceId;
  final String peerName;
  final List<String> requested;
  final String state;
  final String createdAt;
  final String expiresAt;

  const LanPairClaim({
    required this.claimId,
    required this.codeMasked,
    required this.peerDeviceId,
    required this.peerName,
    required this.requested,
    required this.state,
    required this.createdAt,
    required this.expiresAt,
  });

  factory LanPairClaim.fromJson(Map<String, dynamic> json) {
    return LanPairClaim(
      claimId: (json['claim_id'] as String?) ?? '',
      codeMasked: (json['code_masked'] as String?) ?? '',
      peerDeviceId: (json['peer_device_id'] as String?) ?? '',
      peerName: (json['peer_name'] as String?) ?? '',
      requested: _stringList(json['requested']),
      state: (json['state'] as String?) ?? '',
      createdAt: (json['created_at'] as String?) ?? '',
      expiresAt: (json['expires_at'] as String?) ?? '',
    );
  }
}

/// **配对**（契约 §6.3 ⑥）—— 授权表的一行（**不含凭据**）。
class LanPairGrant {
  final String pairId;
  final String peerDeviceId;
  final String peerInstanceName;
  final LanGrants grants;
  final String issuedAt;
  final String expiresAt;
  final String? revokedAt;
  final String state;

  const LanPairGrant({
    required this.pairId,
    required this.peerDeviceId,
    required this.peerInstanceName,
    required this.grants,
    required this.issuedAt,
    required this.expiresAt,
    this.revokedAt,
    required this.state,
  });

  factory LanPairGrant.fromJson(Map<String, dynamic> json) {
    final grants = json['grants'];
    return LanPairGrant(
      pairId: (json['pair_id'] as String?) ?? '',
      peerDeviceId: (json['peer_device_id'] as String?) ?? '',
      peerInstanceName: (json['peer_instance_name'] as String?) ?? '',
      grants: grants is Map
          ? LanGrants.fromJson(Map<String, dynamic>.from(grants))
          : const LanGrants(),
      issuedAt: (json['issued_at'] as String?) ?? '',
      expiresAt: (json['expires_at'] as String?) ?? '',
      revokedAt: json['revoked_at'] as String?,
      state: (json['state'] as String?) ?? '',
    );
  }
}

/// **审计一条**（契约 §5.1 的九格）。
class LanAuditRecord {
  final String at;
  final String actor;
  final String action;
  final String? capability;
  final String result;
  final String? reason;
  final Map<String, dynamic> network;
  final String? pairId;
  final String? requestId;
  final String? model;

  const LanAuditRecord({
    required this.at,
    required this.actor,
    required this.action,
    required this.result,
    this.capability,
    this.reason,
    this.network = const <String, dynamic>{},
    this.pairId,
    this.requestId,
    this.model,
  });

  factory LanAuditRecord.fromJson(Map<String, dynamic> json) {
    return LanAuditRecord(
      at: (json['at'] as String?) ?? '',
      actor: (json['actor'] as String?) ?? '',
      action: (json['action'] as String?) ?? '',
      capability: json['capability'] as String?,
      result: (json['result'] as String?) ?? '',
      reason: json['reason'] as String?,
      network: json['network'] is Map
          ? Map<String, dynamic>.from(json['network'] as Map)
          : const <String, dynamic>{},
      pairId: json['pair_id'] as String?,
      requestId: json['request_id'] as String?,
      model: json['model'] as String?,
    );
  }
}

/// **消费侧的推理结果**（契约 §6.3 ⑨）。
class LanInferResult {
  final String requestId;
  final String capability;
  final String model;
  final Map<String, dynamic> output;
  final Map<String, dynamic> usage;
  final int latencyMs;
  final String servedBy;

  const LanInferResult({
    required this.requestId,
    required this.capability,
    required this.model,
    required this.output,
    required this.usage,
    required this.latencyMs,
    required this.servedBy,
  });

  factory LanInferResult.fromJson(Map<String, dynamic> json) {
    final output = json['output'];
    final usage = json['usage'];
    return LanInferResult(
      requestId: (json['request_id'] as String?) ?? '',
      capability: (json['capability'] as String?) ?? '',
      model: (json['model'] as String?) ?? '',
      output: output is Map ? Map<String, dynamic>.from(output) : const <String, dynamic>{},
      usage: usage is Map ? Map<String, dynamic>.from(usage) : const <String, dynamic>{},
      latencyMs: (json['latency_ms'] as num?)?.toInt() ?? 0,
      servedBy: (json['served_by'] as String?) ?? '',
    );
  }
}
