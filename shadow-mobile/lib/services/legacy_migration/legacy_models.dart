import 'dart:convert';

/// **旧包（`com.ibloc.debug`）迁移包** —— 中立数据模型。
///
/// ## 为什么中间要有这一层「中立格式」
///
/// 旧包是**另一个产品世代**：它的私有目录里是一套**通话风控原型**的数据
/// （SQLite 表 `call_records`／`verdicts`／`speaker_identities` ＋ 898 段
/// mp3 录音 ＋ 1 段声纹登记音频）；而新包是**个人助理**——它的本地持久化是
/// `shadow.db`（agent_settings／skills／mcp_servers／app_settings／
/// model_metadata）＋ 端脑的**会话存储**（`<filesDir>/shadow/conversations.json`）。
///
/// ⇒ ⇒ **两边没有任何一张表是同一张** ⇒ ⇒ 直接搬文件 ⇒ ⇒ 新包读不到
/// ⇒ ⇒ 「搬过去了」与「搬过去就能用」是两件事。
///
/// ⇒ 所以中间必须有**中立格式**（`records.jsonl` ＋ `manifest.json`）：
/// **PC 侧**只做「把旧库的原始行抽出来」（不做产品判断）⇒ ⇒ **App 侧**
/// 按自己的口径落地（做产品判断）。两头的职责**不混在一起**。
///
/// ## 为什么是 JSONL 而不是 JSON 数组
///
/// 1637 条记录 ⇒ ⇒ 单个 JSON 数组要么**全量进内存**、要么解析失败**整包报废**；
/// JSONL 是**逐行**的 ⇒ ⇒ 读一半坏一半不拖垮整批，且追加便宜。

/// **一条通话记录** —— 旧包 `call_records` 表的一行（已规范化）。
class LegacyCallRecord {
  /// 旧库里的自增 id（保留 ⇒ ⇒ 与旧包逐项对得上）。
  final int legacyId;

  /// 通话发生时间（毫秒时间戳）。
  final int callTimeMs;

  /// INCOMING／OUTGOING／MISSED／REJECTED。
  final String direction;

  /// 对方号码。
  final String number;

  /// 联系人姓名（旧包里多数是空串）。
  final String contactName;

  /// 通话时长（毫秒；旧包里常常是 0）。
  final int durationMs;

  /// 旧包的处置状态（NO_RECORDING／PENDING／SUCCESS）。
  final String analysisStatus;

  /// 旧包的流水线阶段（VAD／ASR／LLM；多数是空）。
  final String llmStage;

  /// 转写正文（**大部分记录是空的** ⇒ ⇒ 真正的「内容」很稀疏）。
  final String transcript;

  /// 风控判定（旧库 `verdicts` 表，按 call_time ＋ number 关联）。
  final LegacyVerdict? verdict;

  /// 劝阻话术（旧包的 `persuasion_script` 列）。
  final String persuasionScript;

  /// 录音文件名（相对迁移包的 `recordings/` 目录）。
  final List<String> recordingFiles;

  /// 旧库记的录音总字节。
  final int recordingSize;

  const LegacyCallRecord({
    required this.legacyId,
    required this.callTimeMs,
    required this.direction,
    required this.number,
    required this.contactName,
    required this.durationMs,
    required this.analysisStatus,
    required this.llmStage,
    required this.transcript,
    required this.verdict,
    required this.persuasionScript,
    required this.recordingFiles,
    required this.recordingSize,
  });

  factory LegacyCallRecord.fromJson(Map<String, dynamic> json) {
    final rawFiles = json['recording_files'];
    final verdictJson = json['verdict'];
    return LegacyCallRecord(
      legacyId: _asInt(json['legacy_id']),
      callTimeMs: _asInt(json['call_time_ms']),
      direction: _asString(json['direction']),
      number: _asString(json['number']),
      contactName: _asString(json['contact_name']),
      durationMs: _asInt(json['duration_ms']),
      analysisStatus: _asString(json['analysis_status']),
      llmStage: _asString(json['llm_stage']),
      transcript: _asString(json['transcript']),
      verdict: verdictJson is Map
          ? LegacyVerdict.fromJson(Map<String, dynamic>.from(verdictJson))
          : null,
      persuasionScript: _asString(json['persuasion_script']),
      recordingFiles: rawFiles is List
          ? rawFiles.map((e) => e.toString()).toList()
          : const [],
      recordingSize: _asInt(json['recording_size']),
    );
  }

  /// **这条记录有没有「内容」** —— 有转写或有录音 ⇒ ⇒ 值得单独看。
  bool get hasContent =>
      transcript.trim().isNotEmpty || recordingFiles.isNotEmpty;
}

/// **风控判定** —— 旧库 `verdicts` 表的一行。
class LegacyVerdict {
  final int legacyId;
  final int callTimeMs;
  final String number;

  /// 1 = 判为诈骗；0 = **不一定是「正常」**（旧库里大量是「正在分析...」占位）。
  final int isFraud;

  /// 风险分（0–100；旧库里大量是 0）。
  final int riskScore;

  /// 类别（NONE／具体类型）。
  final String category;

  /// 判定理由（旧库里大量是「正在分析...」）。
  final String reason;

  /// 命中的关键词。
  final String keywords;

  /// 判定时的转写。
  final String transcript;

  const LegacyVerdict({
    required this.legacyId,
    required this.callTimeMs,
    required this.number,
    required this.isFraud,
    required this.riskScore,
    required this.category,
    required this.reason,
    required this.keywords,
    required this.transcript,
  });

  factory LegacyVerdict.fromJson(Map<String, dynamic> json) {
    return LegacyVerdict(
      legacyId: _asInt(json['legacy_id']),
      callTimeMs: _asInt(json['call_time_ms']),
      number: _asString(json['number']),
      isFraud: _asInt(json['is_fraud']),
      riskScore: _asInt(json['risk_score']),
      category: _asString(json['category']),
      reason: _asString(json['reason']),
      keywords: _asString(json['keywords']),
      transcript: _asString(json['transcript']),
    );
  }

  /// **这条判定是不是「占位」** —— 旧库把「正在分析...」也当成判定写了进去。
  ///
  /// ⇒ ⇒ 迁到新包时**不能**把它当成一条真判定 ⇒ ⇒ 界面要标出来。
  bool get isPlaceholder =>
      reason.trim() == '正在分析...' ||
      (riskScore == 0 && category.trim() == 'NONE');
}

/// **一条声纹登记** —— 旧包 `speaker_identities` 表的一行 ＋ 它指向的音频。
class LegacyVoiceprint {
  final String speakerId;
  final String label;
  final String phone;

  /// 相对迁移包的路径（如 `voiceprints/call_8362_sp0.wav`）。
  final String file;

  final int bytes;
  final String sha256;

  /// **旧包里的向量到底存下来没有** —— 实测 `embedding_json` 是**空串**
  /// ⇒ ⇒ 向量没留下 ⇒ ⇒ 迁移只能靠**重新登记那段音频**。
  final bool embeddingPresent;

  const LegacyVoiceprint({
    required this.speakerId,
    required this.label,
    required this.phone,
    required this.file,
    required this.bytes,
    required this.sha256,
    required this.embeddingPresent,
  });

  factory LegacyVoiceprint.fromJson(Map<String, dynamic> json) {
    return LegacyVoiceprint(
      speakerId: _asString(json['speaker_id']),
      label: _asString(json['label']),
      phone: _asString(json['phone']),
      file: _asString(json['file']),
      bytes: _asInt(json['bytes']),
      sha256: _asString(json['sha256']),
      embeddingPresent: json['embedding_present'] == true,
    );
  }
}

/// **迁移包里的一件产物** —— 路径 ＋ 字节 ＋ sha256（PC 侧算的）。
class LegacyArtifact {
  final String path;
  final int bytes;
  final String sha256;

  const LegacyArtifact({
    required this.path,
    required this.bytes,
    required this.sha256,
  });

  factory LegacyArtifact.fromJson(Map<String, dynamic> json) {
    return LegacyArtifact(
      path: _asString(json['path']),
      bytes: _asInt(json['bytes']),
      sha256: _asString(json['sha256']),
    );
  }
}

/// **迁移包的清单** —— `manifest.json`。
class LegacyBundleManifest {
  /// 格式版本（往后演进时靠它判「这份包这一版 App 读不读得懂」）。
  final int bundleVersion;

  /// 生成时间（ISO-8601）。
  final String createdAt;

  /// **包的唯一标识** —— 幂等靠它：同一份包导两次不会导两遍。
  final String bundleId;

  /// 旧包名。
  final String sourcePackage;
  final String sourceVersionName;
  final int sourceVersionCode;

  /// **条数口径**（PC 侧实测出来的，不是猜的）。
  final Map<String, int> counts;

  /// **逐件产物的校验和**（PC 侧算的 sha256 ⇒ ⇒ 设备侧可复核）。
  final List<LegacyArtifact> artifacts;

  /// **数据文件**（records.jsonl / voiceprints.json）的**逐字校验和**。
  ///
  /// ⚠️ 为什么它们要**单列**：artifacts 只覆盖**媒体**（录音／声纹音频）
  /// ⇒ ⇒ 而 1637 条记录与声纹清单**本来没有**逐字校验和 ⇒ ⇒ 设备侧只能
  /// 「数条数」⇒ ⇒ **数得对不代表字节没坏** ⇒ ⇒ 这两格补上 ⇒ ⇒ 落地后
  /// 能逐字比（键 ＝ 文件名）。
  final Map<String, LegacyArtifact> files;

  /// **明确不迁的东西 ＋ 理由**（模型权重那一族）—— 写进清单 ⇒ ⇒
  /// 「没迁」是**有据可查的**，不是「忘了」。
  final Map<String, String> excluded;

  const LegacyBundleManifest({
    required this.bundleVersion,
    required this.createdAt,
    required this.bundleId,
    required this.sourcePackage,
    required this.sourceVersionName,
    required this.sourceVersionCode,
    required this.counts,
    required this.artifacts,
    required this.files,
    required this.excluded,
  });

  factory LegacyBundleManifest.fromJson(Map<String, dynamic> json) {
    final rawCounts = json['counts'];
    final rawArtifacts = json['artifacts'];
    final rawFiles = json['files'];
    final rawExcluded = json['excluded'];
    return LegacyBundleManifest(
      bundleVersion: _asInt(json['bundle_version'], fallback: 1),
      createdAt: _asString(json['created_at']),
      bundleId: _asString(json['bundle_id']),
      sourcePackage: _asString(json['source_package']),
      sourceVersionName: _asString(json['source_version_name']),
      sourceVersionCode: _asInt(json['source_version_code']),
      counts: rawCounts is Map
          ? rawCounts.map((k, v) => MapEntry(k.toString(), _asInt(v)))
          : const {},
      artifacts: rawArtifacts is List
          ? rawArtifacts
                .whereType<Map>()
                .map((e) => LegacyArtifact.fromJson(Map<String, dynamic>.from(e)))
                .toList()
          : const [],
      files: rawFiles is Map
          ? rawFiles.map(
              (k, v) => MapEntry(
                k.toString(),
                LegacyArtifact.fromJson(Map<String, dynamic>.from(v as Map)),
              ),
            )
          : const {},
      excluded: rawExcluded is Map
          ? rawExcluded.map((k, v) => MapEntry(k.toString(), v.toString()))
          : const {},
    );
  }

  int countOf(String key) => counts[key] ?? 0;

  Map<String, dynamic> toJson() => {
        'bundle_version': bundleVersion,
        'created_at': createdAt,
        'bundle_id': bundleId,
        'source_package': sourcePackage,
        'source_version_name': sourceVersionName,
        'source_version_code': sourceVersionCode,
        'counts': counts,
        'artifacts': artifacts
            .map((a) => {'path': a.path, 'bytes': a.bytes, 'sha256': a.sha256})
            .toList(),
        'files': files.map(
          (k, v) => MapEntry(
            k,
            {'path': v.path, 'bytes': v.bytes, 'sha256': v.sha256},
          ),
        ),
        'excluded': excluded,
      };
}

/// **一次导入的结果** —— 写进报告文件的那份。
class LegacyImportReport {
  final bool ok;
  final String bundleId;
  final int recordsImported;
  final int recordingsImported;
  final int recordingBytes;
  final int voiceprintsImported;

  /// 归档落点（App 私有目录里那份）。
  final String archivePath;

  /// 报告落点（**外部目录**那份 ⇒ ⇒ adb 读得到 ⇒ ⇒ 不 root 也能验收）。
  final String reportPath;

  /// 真因（失败时说清楚；**不写空壳**）。
  final String? error;

  /// 逐件产物的落地读数（源侧 sha256 ＋ 落地后 sha256 ＋ 是否一致）。
  final List<Map<String, dynamic>> artifacts;

  /// **两个数据文件**（records.jsonl / voiceprints.json）的落地读数。
  ///
  /// ⚠️ 为什么与 artifacts 分开：**媒体**与**数据**是两种东西 ⇒ ⇒
  /// 「898 段录音都对」**不代表**「1637 条记录也对」⇒ ⇒ 两格分开记、
  /// 分开判。
  final List<Map<String, dynamic>> dataFiles;

  final String startedAt;

  const LegacyImportReport({
    required this.ok,
    required this.bundleId,
    required this.recordsImported,
    required this.recordingsImported,
    required this.recordingBytes,
    required this.voiceprintsImported,
    required this.archivePath,
    required this.reportPath,
    required this.error,
    required this.artifacts,
    required this.dataFiles,
    required this.startedAt,
  });

  factory LegacyImportReport.fromJson(Map<String, dynamic> json) {
    final rawArtifacts = json['artifacts'];
    final rawDataFiles = json['data_files'];
    return LegacyImportReport(
      ok: json['ok'] == true,
      bundleId: _asString(json['bundle_id']),
      recordsImported: _asInt(json['records_imported']),
      recordingsImported: _asInt(json['recordings_imported']),
      recordingBytes: _asInt(json['recording_bytes']),
      voiceprintsImported: _asInt(json['voiceprints_imported']),
      archivePath: _asString(json['archive_path']),
      reportPath: _asString(json['report_path']),
      error: json['error']?.toString(),
      artifacts: rawArtifacts is List
          ? rawArtifacts
                .whereType<Map>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
          : const [],
      dataFiles: rawDataFiles is List
          ? rawDataFiles
                .whereType<Map>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList()
          : const [],
      startedAt: _asString(json['started_at']),
    );
  }

  Map<String, dynamic> toJson() => {
        'ok': ok,
        'bundle_id': bundleId,
        'records_imported': recordsImported,
        'recordings_imported': recordingsImported,
        'recording_bytes': recordingBytes,
        'voiceprints_imported': voiceprintsImported,
        'archive_path': archivePath,
        'report_path': reportPath,
        'error': error,
        'artifacts': artifacts,
        'data_files': dataFiles,
        'started_at': startedAt,
      };
}

/// **归档完整性** —— 「导进去的东西还在不在」。
///
/// ## 为什么要有这一格
///
/// ⚠️ **首启重建数据目录**是这一刀最容易翻车的地方（用户裁定：
/// 「先装新包再导数据 ⇒ ⇒ 首启逻辑若会无条件重建数据目录，必须先解决
/// 这一条再导数据」）—— 本包的处置是：
///
/// * 导入**不是**首启自动做的（是设置页里用户点一下）⇒ ⇒ 导入**永远发生在
///   首启之后** ⇒ ⇒ 与「首启建身份密钥／建会话存储」**没有先后竞争**。
/// * 归档落在**本包私有目录**下的一份**独立目录**（`legacy_archive/`）⇒ ⇒
///   与端脑的会话存储、`shadow.db` **互不相干** ⇒ ⇒ 首启动它们时
///   **碰不到**归档。
/// * 这一格负责**证明**「归档没被动过」⇒ ⇒ 谁动了它，界面上立刻红。
class LegacyArchiveIntegrity {
  /// 归档**完整**吗（条数、件数、报告状态三样都对得上）。
  final bool intact;

  /// 盘上实际的记录条数。
  final int recordsOnDisk;

  /// 清单里声称的记录条数。
  final int recordsExpected;

  /// 盘上实际的媒体件数（录音 ＋ 声纹音频）。
  final int mediaOnDisk;

  /// 报告里声称的媒体件数。
  final int mediaExpected;

  /// **两个数据文件的字节与清单是否仍一致**。
  ///
  /// ⚠️ **条数对得上 ≠ 内容没坏** ⇒ ⇒ 这一格专门盯**字节**。
  final bool dataFilesOk;

  /// 不完整时的真因（完整时是 null）。
  final String? reason;

  const LegacyArchiveIntegrity({
    required this.intact,
    required this.recordsOnDisk,
    required this.recordsExpected,
    required this.mediaOnDisk,
    required this.mediaExpected,
    required this.dataFilesOk,
    required this.reason,
  });
}

/// **读回来的归档** —— 给界面用（读的是**落盘后**那份，不是内存里的）。
class LegacyArchive {
  final LegacyBundleManifest manifest;
  final LegacyImportReport report;
  final int recordCount;

  const LegacyArchive({
    required this.manifest,
    required this.report,
    required this.recordCount,
  });
}

// ── 小工具：JSON 读出来的值类型不可信 ⇒ ⇒ 一律走这几个「软取值」──────

int _asInt(Object? v, {int fallback = 0}) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? fallback;
  return fallback;
}

String _asString(Object? v) {
  if (v == null) return '';
  if (v is String) return v;
  return v.toString();
}

/// **读一行 JSONL** —— 坏行返回 null（**不许**让整批报废）。
Map<String, dynamic>? decodeRecordLine(String line) {
  final trimmed = line.trim();
  if (trimmed.isEmpty) return null;
  try {
    final decoded = jsonDecode(trimmed);
    if (decoded is! Map) return null;
    return Map<String, dynamic>.from(decoded);
  } catch (_) {
    return null;
  }
}
