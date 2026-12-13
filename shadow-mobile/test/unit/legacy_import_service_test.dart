import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/legacy_migration/legacy_import_service.dart';

/// **导入这一段是纯文件操作** ⇒ ⇒ **主机上就能跑通** ⇒ ⇒ 不必上真机才验。
///
/// ⚠️ 验的是什么：
/// * 拷贝**真的逐件**发生了（落点存在 ＋ 字节逐字相同）；
/// * 报告里的 sha256 是**两边各算一次**（源侧 ＋ 落地侧）⇒ ⇒ 一致才算成；
/// * **幂等**：同一份包导两次不会导两遍；
/// * 没有包时**说真话**（`ok=false` ＋ 真因），不是「静默什么都不做」。
void main() {
  late Directory tmp;
  late Directory bundle;
  late Directory archive;
  late File externalReport;

  String sha256Of(List<int> bytes) => sha256.convert(bytes).toString();

  setUp(() async {
    tmp = await Directory.systemTemp.createTemp('legacy-import-test');
    bundle = Directory('${tmp.path}/bundle')..createSync(recursive: true);
    archive = Directory('${tmp.path}/archive');
    externalReport = File('${tmp.path}/external-report.json');

    Directory('${bundle.path}/recordings').createSync(recursive: true);
    Directory('${bundle.path}/voiceprints').createSync(recursive: true);

    File('${bundle.path}/recordings/a.mp3')
        .writeAsBytesSync(List<int>.generate(2048, (i) => i % 251));
    File('${bundle.path}/voiceprints/v.wav')
        .writeAsBytesSync(List<int>.generate(512, (i) => i % 97));

    final recBytes =
        File('${bundle.path}/recordings/a.mp3').readAsBytesSync();
    final vpBytes =
        File('${bundle.path}/voiceprints/v.wav').readAsBytesSync();

    final recordsText =
        '${jsonEncode({'legacy_id': 1, 'number': '17366304156', 'transcript': '喂'})}\n'
        '${jsonEncode({'legacy_id': 2, 'number': '15805480417', 'transcript': ''})}\n';
    File('${bundle.path}/records.jsonl').writeAsStringSync(recordsText);

    final vpText = jsonEncode([
      {
        'speaker_id': 'call_8362_sp0',
        'label': '骗子',
        'file': 'voiceprints/v.wav',
        'bytes': vpBytes.length,
        'sha256': sha256Of(vpBytes),
        'embedding_present': false,
      }
    ]);
    File('${bundle.path}/voiceprints.json').writeAsStringSync(vpText);
    File('${bundle.path}/manifest.json').writeAsStringSync(
      jsonEncode({
        'bundle_version': 1,
        'bundle_id': 'test-bundle-id',
        'source_package': 'com.ibloc.debug',
        'source_version_name': '0.20',
        'source_version_code': 20,
        'counts': {
          'call_records': 2,
          'recording_files': 1,
          'voiceprint_files': 1,
        },
        'artifacts': [
          {
            'path': 'recordings/a.mp3',
            'bytes': recBytes.length,
            'sha256': sha256Of(recBytes),
          },
          {
            'path': 'voiceprints/v.wav',
            'bytes': vpBytes.length,
            'sha256': sha256Of(vpBytes),
          },
        ],
        'files': {
          'records.jsonl': {
            'bytes': utf8.encode(recordsText).length,
            'sha256': sha256Of(utf8.encode(recordsText)),
          },
          'voiceprints.json': {
            'bytes': utf8.encode(vpText).length,
            'sha256': sha256Of(utf8.encode(vpText)),
          },
        },
        'excluded': {'files/qwen3.5-2b-mnn': '可重新下载'},
      }),
    );
  });

  tearDown(() async {
    if (await tmp.exists()) await tmp.delete(recursive: true);
  });

  LegacyImportService service() => LegacyImportService(
        bundleDirOverride: bundle,
        archiveDirOverride: archive,
        externalReportOverride: externalReport,
      );

  test('导入 ⇒ 逐件落地 ＋ 报告写在**外部目录**（adb 读得到）', () async {
    final report = await service().importBundle();

    expect(report.ok, isTrue);
    expect(report.error, isNull);
    expect(report.recordsImported, 2);
    expect(report.recordingsImported, 1);
    expect(report.voiceprintsImported, 1);
    expect(report.bundleId, 'test-bundle-id');

    expect(File('${archive.path}/records.jsonl').existsSync(), isTrue);
    expect(File('${archive.path}/manifest.json').existsSync(), isTrue);
    expect(File('${archive.path}/import_report.json').existsSync(), isTrue);
    expect(File('${archive.path}/recordings/a.mp3').existsSync(), isTrue);
    expect(File('${archive.path}/voiceprints/v.wav').existsSync(), isTrue);

    expect(
      File('${archive.path}/recordings/a.mp3').readAsBytesSync(),
      File('${bundle.path}/recordings/a.mp3').readAsBytesSync(),
    );

    expect(report.artifacts.length, 2);
    for (final a in report.artifacts) {
      expect(a['match'], isTrue);
      expect(a['sha256_source'], a['sha256_landed']);
      // ⚠️ **还要与 PC 侧清单逐字相同** ⇒ ⇒ 「拷贝没坏」＋「推过来的
      //    那份没坏」⇒ ⇒ 两格都要证。
      expect(a['match_manifest'], isTrue);
      expect(a['sha256_manifest'], isNotNull);
    }
    expect(report.dataFiles.length, 2);
    for (final d in report.dataFiles) {
      expect(d['match_manifest'], isTrue);
      expect(d['sha256_landed'], d['sha256_manifest']);
    }

    expect(externalReport.existsSync(), isTrue);
    final back = jsonDecode(await externalReport.readAsString()) as Map;
    expect(back['ok'], isTrue);
    expect(back['records_imported'], 2);
    expect(back['artifacts'], hasLength(2));
  });

  test('**幂等** —— 同一份包导两次不会导两遍', () async {
    final first = await service().importBundle();
    expect(first.ok, isTrue);
    final second = await service().importBundle();
    expect(second.ok, isTrue);
    expect(second.recordsImported, 2);
    final lines = await File('${archive.path}/records.jsonl').readAsLines();
    expect(lines.where((l) => l.trim().isNotEmpty).length, 2);
  });

  test('**多落点探测** —— 第一个目录是空的，第二个才是真包', () async {
    final empty = Directory('${tmp.path}/empty')..createSync(recursive: true);
    final svc = LegacyImportService(
      bundleDirOverride: empty,
      archiveDirOverride: archive,
      externalReportOverride: externalReport,
      extraBundleDirs: [bundle],
    );
    final detected = await svc.detectBundle();
    expect(detected, isNotNull);
    expect(detected!.bundleId, 'test-bundle-id');
    final report = await svc.importBundle();
    expect(report.ok, isTrue);
    expect(report.recordsImported, 2);
  });

  test('**落地字节与 PC 侧清单对不上 ⇒ 说真话**（ok=false ＋ 指名道姓）', () async {
    final mf = File('${bundle.path}/manifest.json');
    final m = jsonDecode(mf.readAsStringSync()) as Map;
    (m['artifacts'] as List).first['sha256'] = 'deadbeef';
    mf.writeAsStringSync(jsonEncode(m));

    final report = await service().importBundle();
    expect(report.ok, isFalse);
    expect(report.error, contains('sha256'));
    final bad = report.artifacts.firstWhere((a) => a['match_manifest'] == false);
    expect(bad['path'], 'recordings/a.mp3');
    expect(bad['sha256_landed'], isNot(bad['sha256_manifest']));
  });

  test('**没有包 ⇒ 说真话**（ok=false ＋ 真因），不是静默什么都不做', () async {
    await bundle.delete(recursive: true);
    final report = await service().importBundle();
    expect(report.ok, isFalse);
    expect(report.error, isNotNull);
    expect(report.error, contains('没有找到迁移包'));
    expect(report.recordsImported, 0);
    expect(externalReport.existsSync(), isTrue);
    final back = jsonDecode(await externalReport.readAsString()) as Map;
    expect(back['ok'], isFalse);
  });

  test('读回归档 ⇒ 条数与清单对得上', () async {
    await service().importBundle();
    final read = await service().readArchive();
    expect(read, isNotNull);
    expect(read!.recordCount, 2);
    expect(read.manifest.bundleId, 'test-bundle-id');
    expect(read.report.ok, isTrue);

    final records = await service().readRecords();
    expect(records.length, 2);
    expect(records.first.number, '17366304156');
    expect(records.first.transcript, '喂');
  });
  test('归档完整性 ⇒ 导入后是完整的；**有人动了它**就红', () async {
    await service().importBundle();
    final ok = await service().checkIntegrity();
    expect(ok, isNotNull);
    expect(ok!.intact, isTrue);
    expect(ok.recordsOnDisk, 2);
    expect(ok.recordsExpected, 2);
    expect(ok.mediaOnDisk, 2);
    expect(ok.mediaExpected, 2);
    expect(ok.reason, isNull);

    // ⚠️ 模拟「首启把数据目录重建了」⇒ ⇒ 归档里的记录被清空
    await File('${archive.path}/records.jsonl').writeAsString('');
    final broken = await service().checkIntegrity();
    expect(broken, isNotNull);
    expect(broken!.intact, isFalse);
    expect(broken.reason, isNotNull);
    expect(broken.recordsOnDisk, 0);
  });

  test('**条数对得上但字节被改过** ⇒ 完整性照样红', () async {
    await service().importBundle();
    // ⚠️ 改一个字节 ⇒ ⇒ 条数不变 ⇒ ⇒ 只有**逐字比**才抓得到。
    final f = File('${archive.path}/records.jsonl');
    f.writeAsStringSync(f.readAsStringSync().replaceFirst('喂', '嗨'));
    final broken = await service().checkIntegrity();
    expect(broken, isNotNull);
    expect(broken!.intact, isFalse);
    expect(broken.recordsOnDisk, 2);
    expect(broken.dataFilesOk, isFalse);
    expect(broken.reason, contains('字节'));
  });
}
