import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/legacy_migration/legacy_models.dart';

/// **旧包迁移的数据模型** —— 单测只钉「解析不许炸、不许把类型当真」。
void main() {
  group('LegacyCallRecord', () {
    test('一行 JSONL 解析成一条记录（类型软的）', () {
      final json = decodeRecordLine(
        '{"legacy_id":7,"call_time_ms":1785709146062,"direction":"INCOMING",'
        '"number":"17366304156","contact_name":"","duration_ms":0,'
        '"analysis_status":"SUCCESS","llm_stage":"VAD","transcript":"喂",'
        '"recording_files":["a.mp3"],"recording_size":21984,'
        '"verdict":{"legacy_id":3,"call_time_ms":1785709146062,"number":"17366304156",'
        '"is_fraud":1,"risk_score":80,"category":"冒充公检法","reason":"x",'
        '"keywords":"公安","transcript":"喂"}}',
      );
      expect(json, isNotNull);
      final record = LegacyCallRecord.fromJson(json!);
      expect(record.legacyId, 7);
      expect(record.callTimeMs, 1785709146062);
      expect(record.direction, 'INCOMING');
      expect(record.recordingFiles, ['a.mp3']);
      expect(record.verdict, isNotNull);
      expect(record.verdict!.riskScore, 80);
      expect(record.hasContent, isTrue);
    });

    test('**坏行不许拖垮整批** —— 返回 null', () {
      expect(decodeRecordLine('{not json'), isNull);
      expect(decodeRecordLine('[1,2,3]'), isNull);
      expect(decodeRecordLine('   '), isNull);
    });

    test('字段类型不对 ⇒ 落默认值，不抛', () {
      final record = LegacyCallRecord.fromJson({
        'legacy_id': 'not-an-int',
        'call_time_ms': null,
        'number': 17366304156,
        'recording_files': 'not-a-list',
      });
      expect(record.legacyId, 0);
      expect(record.callTimeMs, 0);
      expect(record.number, '17366304156');
      expect(record.recordingFiles, isEmpty);
      expect(record.hasContent, isFalse);
    });

    test('**没有转写也没有录音** ⇒ 不算「有内容」', () {
      final record = LegacyCallRecord.fromJson({
        'legacy_id': 1,
        'transcript': '   ',
        'recording_files': <String>[],
      });
      expect(record.hasContent, isFalse);
    });
  });

  group('LegacyVerdict', () {
    test('「正在分析...」是**占位**，不是真判定', () {
      final v = LegacyVerdict.fromJson({
        'legacy_id': 21,
        'is_fraud': 0,
        'risk_score': 0,
        'category': 'NONE',
        'reason': '正在分析...',
      });
      expect(v.isPlaceholder, isTrue);
    });

    test('有分数有类别的 ⇒ 不是占位', () {
      final v = LegacyVerdict.fromJson({
        'legacy_id': 5,
        'is_fraud': 1,
        'risk_score': 80,
        'category': '冒充公检法',
        'reason': '对方自称公检法',
      });
      expect(v.isPlaceholder, isFalse);
    });
  });

  group('LegacyBundleManifest', () {
    test('清单往返 ⇒ 不丢东西', () {
      final manifest = LegacyBundleManifest.fromJson({
        'bundle_version': 1,
        'bundle_id': 'abc',
        'source_package': 'com.ibloc.debug',
        'source_version_name': '0.20',
        'source_version_code': 20,
        'counts': {'call_records': 1637, 'recording_files': 898},
        'artifacts': [
          {'path': 'recordings/a.mp3', 'bytes': 10, 'sha256': 'ff'},
        ],
        'excluded': {'files/qwen3.5-2b-mnn': '可重新下载'},
      });
      expect(manifest.countOf('call_records'), 1637);
      expect(manifest.countOf('recording_files'), 898);
      expect(manifest.countOf('不存在的键'), 0);
      expect(manifest.artifacts.length, 1);
      expect(manifest.artifacts.first.path, 'recordings/a.mp3');
      expect(manifest.excluded['files/qwen3.5-2b-mnn'], '可重新下载');

      final round = LegacyBundleManifest.fromJson(manifest.toJson());
      expect(round.bundleId, 'abc');
      expect(round.countOf('call_records'), 1637);
      expect(round.artifacts.length, 1);
    });
  });

  group('LegacyImportReport', () {
    test('报告往返 ⇒ 失败那格也是真话（不写空壳）', () {
      final report = LegacyImportReport.fromJson({
        'ok': false,
        'bundle_id': '',
        'records_imported': 0,
        'error': '没有找到迁移包（/storage/...）',
        'artifacts': <dynamic>[],
        'started_at': '2026-12-13T16:00:00+08:00',
      });
      expect(report.ok, isFalse);
      expect(report.error, isNotNull);
      expect(report.error, contains('没有找到迁移包'));
      expect(report.recordsImported, 0);
    });

    test('逐件产物带「源侧 sha256 ＋ 落地侧 sha256 ＋ 是否一致」', () {
      final report = LegacyImportReport.fromJson({
        'ok': true,
        'artifacts': [
          {
            'path': 'recordings/a.mp3',
            'bytes': 21984,
            'sha256_source': 'aa',
            'sha256_landed': 'aa',
            'match': true,
          },
        ],
      });
      expect(report.artifacts.length, 1);
      expect(report.artifacts.first['match'], isTrue);
      expect(report.artifacts.first['sha256_source'],
          report.artifacts.first['sha256_landed']);
    });
  });

  group('LegacyVoiceprint', () {
    test('**向量没存下来**这一格要如实读出来', () {
      final vp = LegacyVoiceprint.fromJson({
        'speaker_id': 'call_8362_sp0',
        'label': '骗子',
        'file': 'voiceprints/call_8362_sp0.wav',
        'bytes': 1745708,
        'sha256': 'ff',
        'embedding_present': false,
      });
      expect(vp.embeddingPresent, isFalse);
      expect(vp.speakerId, 'call_8362_sp0');
    });
  });
}
