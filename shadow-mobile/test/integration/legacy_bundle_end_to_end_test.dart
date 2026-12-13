import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/legacy_migration/legacy_import_service.dart';

/// **真实迁移包的端到端检查** —— 用**真包**跑一遍**真服务**。
///
/// ## 它验的是哪一格
///
/// ⚠️ 设备侧那一跳（手机上的文件系统 ＋ 用户的点按）**还没跑** ⇒ ⇒
/// 这一格是**在主机上**把**手机上那个同一个服务**、**同一份真数据**
/// （1637 条记录 ＋ 898 段录音 ＋ 160 MB）跑一遍 ⇒ ⇒
/// 「逻辑层有没有坑」先排掉 ⇒ ⇒ 剩下要验的只剩
/// 「Android 的文件层 ＋ 人点的那一下」。
///
/// ## 怎么跑
///
/// 设环境变量 **LEGACY_BUNDLE_DIR** 指向迁移包目录；没设就**跳过**
/// ⇒ ⇒ CI 上不会红。
void main() {
  test('真实迁移包 ⇒ 导入 ⇒ 逐件与 PC 清单对齐', () async {
    final bundlePath = Platform.environment['LEGACY_BUNDLE_DIR'];
    if (bundlePath == null || bundlePath.isEmpty) {
      markTestSkipped('没设 LEGACY_BUNDLE_DIR ⇒ 这一格在主机上跑不了');
      return;
    }
    final bundle = Directory(bundlePath);
    expect(
      await bundle.exists(),
      isTrue,
      reason: '迁移包不在：' + bundlePath,
    );

    final tmp = await Directory.systemTemp.createTemp('legacy-e2e');
    final archive = Directory('${tmp.path}/archive');
    final report = File('${tmp.path}/report.json');
    final svc = LegacyImportService(
      bundleDirOverride: bundle,
      archiveDirOverride: archive,
      externalReportOverride: report,
    );

    final detected = await svc.detectBundle();
    expect(detected, isNotNull, reason: '读不到迁移包');
    final manifest = detected!;

    final res = await svc.importBundle();
    expect(res.ok, isTrue, reason: res.error);
    expect(res.recordsImported, manifest.countOf('call_records'));
    expect(res.recordingsImported, manifest.countOf('recording_files'));
    expect(res.voiceprintsImported, manifest.countOf('voiceprint_files'));

    // 逐件：**源侧 ＝ 落地侧 ＝ PC 侧清单**
    for (final a in res.artifacts) {
      expect(a['match'], isTrue, reason: '拷贝对不上：' + a['path'].toString());
      expect(
        a['match_manifest'],
        isTrue,
        reason: '与 PC 清单对不上：' + a['path'].toString(),
      );
    }
    // 两个数据文件也要逐字
    for (final d in res.dataFiles) {
      expect(
        d['match_manifest'],
        isTrue,
        reason: '数据文件对不上：' + d['path'].toString(),
      );
    }

    // 重新读回来 ⇒ ⇒ 归档还是完整的
    final integrity = await svc.checkIntegrity();
    expect(integrity, isNotNull);
    expect(integrity!.intact, isTrue, reason: integrity.reason);

    // 报告落在「外部目录」那份 ⇒ ⇒ adb 读得到
    expect(await report.exists(), isTrue);
    final back = jsonDecode(await report.readAsString()) as Map;
    expect(back['ok'], isTrue);
    expect((back['artifacts'] as List).length, res.artifacts.length);

    // ── 真实读数 ──
    print('=== 真实迁移包端到端读数 ===');
    print('bundle_id=' + manifest.bundleId);
    print('记录 ' + res.recordsImported.toString() +
        ' 条 · 录音 ' + res.recordingsImported.toString() +
        ' 段 · 声纹 ' + res.voiceprintsImported.toString() + ' 段');
    print('录音字节 ' + res.recordingBytes.toString());
    print('逐件对齐 ' + res.artifacts.length.toString() +
        '/' + res.artifacts.length.toString());
    print('数据文件对齐 ' + res.dataFiles.length.toString() +
        '/' + res.dataFiles.length.toString());
    print('归档完整性 intact=' + integrity.intact.toString() +
        ' 记录 ' + integrity.recordsOnDisk.toString() +
        ' 媒体 ' + integrity.mediaOnDisk.toString());

    await tmp.delete(recursive: true);
  });
}
