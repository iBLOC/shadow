import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

import 'legacy_models.dart';

/// **旧包数据迁移** —— 把 `com.ibloc.debug` 的本地数据落进**本包**。
///
/// ## 路径（为什么是这一条）
///
/// * **源**＝旧包私有目录（`/data/user/0/com.ibloc.debug`）⇒ ⇒ **只有
///   `run-as` 读得到**（旧包是 debuggable 的）⇒ ⇒ PC 侧用
///   `adb exec-out run-as … cat` 抽出来。
/// * **中转**＝**本包的外部目录**（`getExternalStorageDirectory()`）
///   ⇒ ⇒ App 读自己的外部目录**不需要任何运行时权限**
///   ⇒ ⇒ adb（shell）也能读写它 ⇒ ⇒ **设备侧验收不需要 root**。
/// * **落点**＝**本包的私有目录**（`getApplicationDocumentsDirectory()` 下的
///   `legacy_archive/`）⇒ ⇒ 数据归本包所有 ⇒ ⇒ 卸载前一直在。
///
/// ## 为什么不走端脑的会话导入面
///
/// 端脑**有** `POST /shadow/v1/conversations/{id}/import`（见
/// `encephalon/src/api/shadow.rs`）——但它**装不下这批数据**：
///
/// * 会话存储有硬上限 `CONVERSATION_CAP = 1024`，而 `prune_oldest` **只在
///   `create_conversation` 里被调用** ⇒ ⇒ 导入 1637 条不会当场裁剪，
///   **但用户下一次新建会话就会裁** ⇒ ⇒ `live_budget = 1024 − archived`
///   ⇒ ⇒ 归档的那批越多，**活着的会话被删得越狠** ⇒ ⇒ 拿它装旧数据 =
///   **埋一颗删用户对话的地雷**。
/// * 移动端 release 构建**没有海马体**（实测 `libencephalon.so` 的 97 个动态
///   符号里 **lance 相关 0 个**）⇒ ⇒ 长期记忆面 `/hippocampus/*` 压根不存在
///   ⇒ ⇒ 没有「写进记忆」这条路可走。
///
/// ⇒ ⇒ 所以这批数据落到**本包自己的归档**（文件 ＋ JSONL）⇒ ⇒ **只读、可数、
/// 可逐项核对**，且**不会**碰到端脑那条有上限的路。
class LegacyImportService {
  /// 迁移包在**外部目录**里的目录名（PC 侧按这个名字推）。
  static const String bundleDirName = 'legacy-import';

  /// **落点注入**（单测用）—— 指到临时目录 ⇒ ⇒ 生产行为**一字不变**。
  ///
  /// ⚠️ 为什么要有这一格：导入这一段是「拷文件 ＋ 算 sha256 ＋ 写报告」
  /// ⇒ ⇒ **纯文件操作** ⇒ ⇒ 本来就能在主机上跑 ⇒ ⇒ 不必上真机才验。
  final Directory? bundleDirOverride;
  final Directory? archiveDirOverride;
  final File? externalReportOverride;

  /// **额外的候选落点**（单测用）⇒ ⇒ 可以验「第一个目录是空的、第二个
  /// 目录才是真包」这一格。
  final List<Directory> extraBundleDirs;

  const LegacyImportService({
    this.bundleDirOverride,
    this.archiveDirOverride,
    this.externalReportOverride,
    this.extraBundleDirs = const [],
  });

  /// 归档在**私有目录**里的目录名。
  static const String archiveDirName = 'legacy_archive';

  static const String manifestFileName = 'manifest.json';
  static const String recordsFileName = 'records.jsonl';
  static const String voiceprintsFileName = 'voiceprints.json';
  static const String reportFileName = 'import_report.json';

  /// **外部目录里的报告文件名** ⇒ ⇒ adb 读得到 ⇒ ⇒ 不 root 也能验收。
  static const String externalReportFileName = 'legacy-import-report.json';

  /// **迁移包的落点**（外部目录）。
  ///
  /// ⚠️ **外部目录可能拿不到**（设备上没有可用的外部存储）⇒ ⇒ 返回 null
  /// ⇒ ⇒ 调用方**说真话**（「读不到迁移包」）⇒ ⇒ **不许**静默换个地方落盘
  /// ⇒ ⇒ 否则「导不进去」会长得像「导成功了」。
  Future<Directory?> bundleDir() async {
    if (bundleDirOverride != null) return bundleDirOverride;
    final external = await getExternalStorageDirectory();
    if (external == null) return null;
    return Directory('${external.path}/$bundleDirName');
  }

  /// **兜底落点**（字面路径）⇒ ⇒ 路径前缀变了也认得。
  ///
  /// ⚠️ **为什么需要字面兜底**：path_provider 给的是
  /// /storage/emulated/0/Android/data/com.ibloc.shadow/files ⇒ ⇒ 在
  /// 部分 ROM／挂载点下实际可达的可能是 /sdcard/… ⇒ ⇒ 只认一个前缀
  /// ＝ 认死 ⇒ ⇒ 这里把两种常见前缀都列上。
  static const List<String> legacyFallbackBundlePaths = [
    '/sdcard/Android/data/com.ibloc.shadow/files/legacy-import',
    '/storage/emulated/0/Android/data/com.ibloc.shadow/files/legacy-import',
  ];

  /// **本包支持的迁移包格式版本** —— 清单版本比这个新 ⇒ ⇒ **不硬读**
  /// ⇒ ⇒ 如实说「这份包这个 App 读不懂」⇒ ⇒ 不把半懂的数据导进去
  /// ⇒ ⇒ （半懂比不懂贵：半懂会写出一份**半份的真相**）。
  static const int supportedBundleVersion = 2;

  /// **迁移包的候选落点** —— 逐个试。
  ///
  /// ⚠️ **为什么要多几个**：
  /// * **装包会动这个目录** —— 安装正式包时 Android 会**重建**本包的
  ///   外部数据目录 ⇒ ⇒ 之前用 shell 预置的迁移包**可能已被清掉**；
  /// * **前缀会变** —— /storage/emulated/0/… ⇄ /sdcard/…；
  /// ⇒ ⇒ **只认一个路径 ＝ 认死** ⇒ ⇒ 逐个找 ⇒ ⇒ 找到第一个带清单的
  /// 就用它 ⇒ ⇒ 全都找不到就**如实说找不到**（并把试过的路径列出来）。
  Future<List<Directory>> bundleCandidates() async {
    final out = <Directory>[];
    final primary = await bundleDir();
    if (primary != null) out.add(primary);
    for (final d in extraBundleDirs) {
      out.add(d);
    }
    for (final p in legacyFallbackBundlePaths) {
      out.add(Directory(p));
    }
    final seen = <String>{};
    return out.where((d) => seen.add(d.path)).toList(growable: false);
  }

  /// **真正找到迁移包的那个目录** —— 第一个**带清单**的候选。
  Future<Directory?> resolveBundleDir() async {
    for (final dir in await bundleCandidates()) {
      try {
        if (await File('${dir.path}/$manifestFileName').exists()) return dir;
      } catch (_) {
        // 读不到就换下一个 ⇒ ⇒ 不在这一格崩。
      }
    }
    return null;
  }

  /// **归档的落点**（私有目录）。
  Future<Directory> archiveDir() async {
    if (archiveDirOverride != null) return archiveDirOverride!;
    final docs = await getApplicationDocumentsDirectory();
    return Directory('${docs.path}/$archiveDirName');
  }

  /// **报告的落点**（外部目录 ⇒ adb 读得到）。
  ///
  /// ⚠️ 拿不到外部目录 ⇒ ⇒ null ⇒ ⇒ 报告改落**归档目录**（仍然读得到，
  /// 只是 adb 读不到 ⇒ ⇒ 那时要说清楚）。
  Future<File?> externalReportFile() async {
    if (externalReportOverride != null) return externalReportOverride;
    final external = await getExternalStorageDirectory();
    if (external == null) return null;
    return File('${external.path}/$externalReportFileName');
  }

  /// **有没有待导入的迁移包** —— 读的是**清单**，不是猜目录在不在。
  Future<LegacyBundleManifest?> detectBundle() async {
    try {
      final dir = await resolveBundleDir();
      if (dir == null) return null;
      final file = File('${dir.path}/$manifestFileName');
      if (!await file.exists()) return null;
      final decoded = jsonDecode(await file.readAsString());
      if (decoded is! Map) return null;
      return LegacyBundleManifest.fromJson(Map<String, dynamic>.from(decoded));
    } catch (_) {
      return null;
    }
  }

  /// **读回已落地的归档** —— 界面用（读的是盘上那份）。
  Future<LegacyArchive?> readArchive() async {
    try {
      final dir = await archiveDir();
      final manifestFile = File('${dir.path}/$manifestFileName');
      final reportFile = File('${dir.path}/$reportFileName');
      final recordsFile = File('${dir.path}/$recordsFileName');
      if (!await manifestFile.exists() || !await reportFile.exists()) {
        return null;
      }
      final manifest = LegacyBundleManifest.fromJson(
        Map<String, dynamic>.from(
          jsonDecode(await manifestFile.readAsString()) as Map,
        ),
      );
      final report = LegacyImportReport.fromJson(
        Map<String, dynamic>.from(
          jsonDecode(await reportFile.readAsString()) as Map,
        ),
      );
      // ⚠️ **逐行数**（不是数 chunk）⇒ ⇒ 计数与「条」对得上。
      var count = 0;
      if (await recordsFile.exists()) {
        await for (final line in recordsFile
            .openRead()
            .transform(utf8.decoder)
            .transform(const LineSplitter())) {
          if (line.trim().isNotEmpty) count++;
        }
      }
      return LegacyArchive(
        manifest: manifest,
        report: report,
        recordCount: count,
      );
    } catch (_) {
      return null;
    }
  }

/// **读回归档里的记录** —— 逐行解析（坏行跳过，不让整批报废）。
  Future<List<LegacyCallRecord>> readRecords() async {
    final out = <LegacyCallRecord>[];
    try {
      final file = File('${(await archiveDir()).path}/$recordsFileName');
      if (!await file.exists()) return out;
      await for (final line in file
          .openRead()
          .transform(utf8.decoder)
          .transform(const LineSplitter())) {
        final json = decodeRecordLine(line);
        if (json == null) continue;
        out.add(LegacyCallRecord.fromJson(json));
      }
    } catch (_) {
      return out;
    }
    return out;
  }

  /// **归档完整性** —— 「导进去的东西还在不在」。
  ///
  /// ⚠️ **这是对「首启会不会把数据冲掉」的回答**：不是靠嘴说「不会」，
  /// 而是**每次打开设置页都重新数一遍** ⇒ ⇒ 谁动了它，当场红。
  ///
  /// * 记录条数 ＝ 清单里的 `call_records`
  /// * 媒体件数 ＝ 报告里的逐件产物数
  /// * 报告本身 `ok == true`
  Future<LegacyArchiveIntegrity?> checkIntegrity() async {
    try {
      final dir = await archiveDir();
      final manifestFile = File('${dir.path}/$manifestFileName');
      final reportFile = File('${dir.path}/$reportFileName');
      final recordsFile = File('${dir.path}/$recordsFileName');
      if (!await manifestFile.exists()) return null;

      final manifest = LegacyBundleManifest.fromJson(
        Map<String, dynamic>.from(
          jsonDecode(await manifestFile.readAsString()) as Map,
        ),
      );

      var records = 0;
      if (await recordsFile.exists()) {
        await for (final line in recordsFile
            .openRead()
            .transform(utf8.decoder)
            .transform(const LineSplitter())) {
          if (line.trim().isNotEmpty) records++;
        }
      }

      var media = 0;
      for (final sub in const ['recordings', 'voiceprints']) {
        final d = Directory('${dir.path}/$sub');
        if (await d.exists()) {
          media += await d.list().length;
        }
      }

      LegacyImportReport? report;
      if (await reportFile.exists()) {
        try {
          report = LegacyImportReport.fromJson(
            Map<String, dynamic>.from(
              jsonDecode(await reportFile.readAsString()) as Map,
            ),
          );
        } catch (_) {
          report = null;
        }
      }

      // ⚠️ **数据文件也要逐字比** ⇒ ⇒ 「条数对得上」≠「内容没坏」
      //    ⇒ ⇒ 这一格专门盯**字节** ⇒ ⇒ 谁改了归档里的记录，当场红。
      var dataFilesOk = true;
      for (final name in const [recordsFileName, voiceprintsFileName]) {
        final want = manifest.files[name]?.sha256;
        if (want == null) continue;
        final f = File('${dir.path}/$name');
        if (!await f.exists()) {
          dataFilesOk = false;
          break;
        }
        final landed = sha256.convert(await f.readAsBytes()).toString();
        if (landed != want) {
          dataFilesOk = false;
          break;
        }
      }

      final expectedRecords = manifest.countOf('call_records');
      final expectedMedia = report?.artifacts.length ?? 0;
      final ok = report != null &&
          report.ok &&
          records == expectedRecords &&
          media == expectedMedia &&
          dataFilesOk;

      String? reason;
      if (report == null) {
        reason = '归档里没有导入报告';
      } else if (!report.ok) {
        reason = report.error ?? '上一次导入没有成功';
      } else if (records != expectedRecords) {
        reason = '记录条数对不上（盘上 $records 条，清单写的是 $expectedRecords 条）';
      } else if (media != expectedMedia) {
        reason = '件数对不上（盘上 $media 件，报告写的是 $expectedMedia 件）';
      } else if (!dataFilesOk) {
        reason = '数据文件的字节与清单对不上（内容被改过）';
      }

      return LegacyArchiveIntegrity(
        intact: ok,
        recordsOnDisk: records,
        recordsExpected: expectedRecords,
        mediaOnDisk: media,
        mediaExpected: expectedMedia,
        dataFilesOk: dataFilesOk,
        reason: reason,
      );
    } catch (e) {
      return LegacyArchiveIntegrity(
        intact: false,
        recordsOnDisk: 0,
        recordsExpected: 0,
        mediaOnDisk: 0,
        mediaExpected: 0,
        dataFilesOk: false,
        reason: '$e',
      );
    }
  }

  /// **导入** —— 把迁移包落成归档。
  ///
  /// * **幂等**：同一份包（[LegacyBundleManifest.bundleId] 相同）导第二次
  ///   ⇒ ⇒ 直接说「已导入过」⇒ ⇒ 不会导两遍。
  /// * **不删旧包**：这个服务**只读**迁移包 ⇒ ⇒ 旧包 `com.ibloc.debug` 的
  ///   私有目录**一个字节都不会被碰**。
  Future<LegacyImportReport> importBundle({
    void Function(int done, int total)? onProgress,
    bool force = false,
  }) async {
    final startedAt = DateTime.now().toIso8601String();
    final candidates = await bundleCandidates();
    final bundle = await resolveBundleDir();
    final archive = await archiveDir();
    final externalReport = await externalReportFile();

    Future<void> writeReport(LegacyImportReport report) async {
      final payload =
          const JsonEncoder.withIndent('  ').convert(report.toJson());
      // ⚠️ **归档目录先建好** ⇒ ⇒ 「没有迁移包」那一格**也写得下报告**
      // ⇒ ⇒ 失败也要有读数（不然「失败了但什么痕迹都没有」＝ 查不了）。
      if (!await archive.exists()) await archive.create(recursive: true);
      // ⚠️ 报告**先落外部目录**（adb 读得到 ⇒ ⇒ 不 root 也能验收），
      // 再落归档目录（外部目录拿不到时，至少还有这一份）。
      if (externalReport != null) {
        await externalReport.writeAsString(payload, flush: true);
      }
      await File('${archive.path}/$reportFileName')
          .writeAsString(payload, flush: true);
    }

    final reportPath =
        externalReport?.path ?? '${archive.path}/$reportFileName';

    try {
      // ⚠️ **找不到迁移包时要说真话** ⇒ ⇒ 「这台设备没有外部存储」与
      //    「有外部存储、但那儿没有包」是**两格** ⇒ ⇒ 分开说
      //    ⇒ ⇒ 别把「包不在」说成「设备没存储」。
      if (bundle == null) {
        final report = LegacyImportReport(
          ok: false,
          bundleId: '',
          recordsImported: 0,
          recordingsImported: 0,
          recordingBytes: 0,
          voiceprintsImported: 0,
          archivePath: archive.path,
          reportPath: reportPath,
          error: candidates.isEmpty
              ? '读不到迁移包（这台设备没有可用的外部存储目录）'
              : '没有找到迁移包（试过：${candidates.map((d) => d.path).join('、')}）',
          artifacts: const [],
          dataFiles: const [],
          startedAt: startedAt,
        );
        await writeReport(report);
        return report;
      }
      // ⚠️ **这里不再判「清单在不在」** —— resolveBundleDir() 返回的
      //    那个目录**已经**验过有清单 ⇒ ⇒ 再判一次是**死码**
      //    ⇒ ⇒ 死码会带一句**另一套说法**的话 ⇒ ⇒ 哪天消息分叉了，
      //    读报告的人会被带到错误的解释上 ⇒ ⇒ 删掉。
      final manifestFile = File('${bundle.path}/$manifestFileName');

      final manifest = LegacyBundleManifest.fromJson(
        Map<String, dynamic>.from(
          jsonDecode(await manifestFile.readAsString()) as Map,
        ),
      );

      // ⚠️ **格式版本闸** —— 清单比这个 App 认得的版本新 ⇒ ⇒ **不硬读**
      // ⇒ ⇒ 如实说「读不懂」⇒ ⇒ 不把半懂的数据导进去。
      if (manifest.bundleVersion > supportedBundleVersion) {
        final report = LegacyImportReport(
          ok: false,
          bundleId: manifest.bundleId,
          recordsImported: 0,
          recordingsImported: 0,
          recordingBytes: 0,
          voiceprintsImported: 0,
          archivePath: archive.path,
          reportPath: reportPath,
          error: '这份迁移包的格式（v${manifest.bundleVersion}）比这个 App 认得的（v$supportedBundleVersion）新 ⇒ ⇒ 不硬读',
          artifacts: const [],
          dataFiles: const [],
          startedAt: startedAt,
        );
        await writeReport(report);
        return report;
      }

      // ── 幂等闸 ──
      final existing = await readArchive();
      if (!force &&
          existing != null &&
          existing.manifest.bundleId.isNotEmpty &&
          existing.manifest.bundleId == manifest.bundleId) {
        final report = LegacyImportReport(
          ok: true,
          bundleId: manifest.bundleId,
          recordsImported: existing.recordCount,
          recordingsImported: existing.report.recordingsImported,
          recordingBytes: existing.report.recordingBytes,
          voiceprintsImported: existing.report.voiceprintsImported,
          archivePath: archive.path,
          reportPath: reportPath,
          error: null,
          artifacts: existing.report.artifacts,
          dataFiles: existing.report.dataFiles,
          startedAt: startedAt,
        );
        await writeReport(report);
        return report;
      }

      // ── 落盘 ──
      await archive.create(recursive: true);
      final recordingsDir = Directory('${archive.path}/recordings');
      final voiceprintsDir = Directory('${archive.path}/voiceprints');
      await recordingsDir.create(recursive: true);
      await voiceprintsDir.create(recursive: true);

      // 记录文件（**逐字节**拷 ⇒ ⇒ 落地后能与 PC 侧清单的 sha256 逐字比；
      // 边拷边流 ⇒ ⇒ 1637 行也不进内存）
      //
      // ⚠️ **为什么不逐行重写**：逐行读出来再 writeln 出去 ⇒ ⇒ 行尾符
      // 可能被换掉 ⇒ ⇒ 落地字节与 PC 侧**不再逐字相同** ⇒ ⇒ 校验和
      // 就没得比了 ⇒ ⇒ 改成**原样搬字节**，条数另外数。
      final recordsSrc = File('${bundle.path}/$recordsFileName');
      final recordsDst = File('${archive.path}/$recordsFileName');
      var records = 0;
      if (await recordsSrc.exists()) {
        final sink = recordsDst.openWrite();
        await sink.addStream(recordsSrc.openRead());
        await sink.flush();
        await sink.close();
        // ⚠️ **逐行数**（不是数 chunk）⇒ ⇒ 计数与「条」对得上。
        await for (final line in recordsDst
            .openRead()
            .transform(utf8.decoder)
            .transform(const LineSplitter())) {
          if (line.trim().isNotEmpty) records++;
        }
      }

      // 声纹清单
      final vpSrc = File('${bundle.path}/$voiceprintsFileName');
      if (await vpSrc.exists()) {
        await vpSrc.copy('${archive.path}/$voiceprintsFileName');
      }

      // 录音 ＋ 声纹音频：**逐件拷 ＋ 逐件算 sha256** ⇒ ⇒ 报告里每一件
      // 都带着「源侧 sha256 ＋ 落地后 sha256」⇒ ⇒ 两边逐字可比。
      final artifacts = <Map<String, dynamic>>[];
      var recordingBytes = 0;
      final mediaDirs = <(String, Directory)>[
        ('recordings', recordingsDir),
        ('voiceprints', voiceprintsDir),
      ];
      var total = 0;
      for (final entry in manifest.artifacts) {
        if (entry.path.startsWith('recordings/') ||
            entry.path.startsWith('voiceprints/')) {
          total++;
        }
      }

      // ⚠️ **PC 侧清单的逐件校验和** ⇒ ⇒ 落地后能拿它**逐字**比
      // ⇒ ⇒ 「设备上的字节」＝「PC 写出去的字节」这一格**可证**
      // ⇒ ⇒ （只比设备源侧 vs 设备落地侧 ⇒ ⇒ 证的是「拷贝没坏」，
      //      **证不了**「推过来的那份没坏」⇒ ⇒ 两个都要比。）
      final manifestHashes = <String, String>{
        for (final a in manifest.artifacts) a.path: a.sha256,
      };

      var done = 0;
      for (final (prefix, dir) in mediaDirs) {
        final srcDir = Directory('${bundle.path}/$prefix');
        if (!await srcDir.exists()) continue;
        await for (final entity in srcDir.list()) {
          if (entity is! File) continue;
          final name = entity.path.split(Platform.pathSeparator).last;
          final dst = File('${dir.path}/$name');
          await entity.copy(dst.path);
          final srcHash = sha256.convert(await entity.readAsBytes()).toString();
          final dstHash = sha256.convert(await dst.readAsBytes()).toString();
          final len = await dst.length();
          if (prefix == 'recordings') recordingBytes += len;
          final rel = '$prefix/$name';
          final want = manifestHashes[rel];
          artifacts.add({
            'path': rel,
            'bytes': len,
            'sha256_source': srcHash,
            'sha256_landed': dstHash,
            'sha256_manifest': want,
            'match': srcHash == dstHash,
            'match_manifest': want == null ? null : dstHash == want,
          });
          done++;
          onProgress?.call(done, total);
        }
      }

      // 清单落进归档（这样归档是自包含的 ⇒ ⇒ 离线也能读懂）
      await File('${archive.path}/$manifestFileName').writeAsString(
        const JsonEncoder.withIndent('  ').convert(manifest.toJson()),
        flush: true,
      );

      // ⚠️ **两个数据文件也要逐字比** ⇒ ⇒ 「记录条数对得上」≠
      //    「记录内容没坏」⇒ ⇒ 两格分开验、分开记。
      final dataFiles = <Map<String, dynamic>>[];
      for (final name in const [recordsFileName, voiceprintsFileName]) {
        final f = File('${archive.path}/$name');
        final landed =
            await f.exists() ? sha256.convert(await f.readAsBytes()).toString() : null;
        final want = manifest.files[name]?.sha256;
        dataFiles.add({
          'path': name,
          'bytes': landed == null ? 0 : await f.length(),
          'sha256_landed': landed,
          'sha256_manifest': want,
          'match_manifest': want == null ? null : landed == want,
        });
      }

      // ── 总判定 ──
      final expectedRecords = manifest.countOf('call_records');
      final expectedMedia = total;
      final badMedia = artifacts.where((a) => a['match'] != true).toList();
      final badVsManifest =
          artifacts.where((a) => a['match_manifest'] == false).toList();
      final badData =
          dataFiles.where((d) => d['match_manifest'] == false).toList();

      String? error;
      if (records != expectedRecords) {
        error = '记录条数对不上（落地 $records 条，清单写的是 $expectedRecords 条）';
      } else if (artifacts.length != expectedMedia) {
        error = '媒体件对不上（落地 ${artifacts.length} 件，清单写的是 $expectedMedia 件）';
      } else if (badMedia.isNotEmpty) {
        error = '有 ${badMedia.length} 件在拷贝时对不上（第一处：${badMedia.first['path']}）';
      } else if (badVsManifest.isNotEmpty) {
        error = '有 ${badVsManifest.length} 件与 PC 侧清单的 sha256 对不上（第一处：${badVsManifest.first['path']}）';
      } else if (badData.isNotEmpty) {
        error = '数据文件与 PC 侧清单的 sha256 对不上（${badData.first['path']}）';
      }

      final report = LegacyImportReport(
        ok: error == null,
        bundleId: manifest.bundleId,
        recordsImported: records,
        recordingsImported: artifacts
            .where((a) => a['path'].toString().startsWith('recordings/'))
            .length,
        recordingBytes: recordingBytes,
        voiceprintsImported: artifacts
            .where((a) => a['path'].toString().startsWith('voiceprints/'))
            .length,
        archivePath: archive.path,
        reportPath: reportPath,
        error: error,
        artifacts: artifacts,
        dataFiles: dataFiles,
        startedAt: startedAt,
      );
      await writeReport(report);
      return report;
    } catch (e) {
      final report = LegacyImportReport(
        ok: false,
        bundleId: '',
        recordsImported: 0,
        recordingsImported: 0,
        recordingBytes: 0,
        voiceprintsImported: 0,
        archivePath: archive.path,
        reportPath: reportPath,
        error: '$e',
        artifacts: const [],
        dataFiles: const [],
        startedAt: startedAt,
      );
      await writeReport(report);
      return report;
    }
  }
}
