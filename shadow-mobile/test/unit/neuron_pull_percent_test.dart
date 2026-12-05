import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **百分比**（2026-12-05「下载要百分比／后台下载／断点续传」那一刀）——
/// 这一条钉的是「**服务端那份 JSON → 客户端那格百分比**」整条链。
///
/// ⚠️ **分母只有一个**（服务端算的「这份计划要下多少字节」）⇒ ⇒ 服务端给了
/// 就用它；服务端没给（老服务端）⇒ ⇒ 按字节自己算；两边都没有 ⇒ ⇒
/// **没有百分比**（**不许拿「已收字节」冒充** —— 假百分比比没有更坏：它说
/// 「快好了」，其实才下了一个头）。
void main() {
  group('NeuronPullJob 的百分比', () {
    test('服务端给了百分比 ⇒ 原样用（分母以服务端为准）', () {
      final job = NeuronPullJob.fromJson(const {
        'job_id': 'j1',
        'status': 'in_progress',
        'reference': 'modelscope:Qwen/Qwen3-0.6B',
        'engine': 'llm',
        'bytes_downloaded': 10,
        'total_bytes': 1000,
        'percent': 42.0,
      });
      expect(job.percent, 42.0);
      expect(job.progressPercent, 42.0);
      expect(job.percentLabel, '42%');
    });

    test('服务端没给 ⇒ 按字节自己算（分母＝total_bytes）', () {
      final job = NeuronPullJob.fromJson(const {
        'job_id': 'j2',
        'status': 'in_progress',
        'reference': 'modelscope:Qwen/Qwen3-0.6B',
        'engine': 'llm',
        'bytes_downloaded': 250,
        'total_bytes': 1000,
      });
      expect(job.percent, isNull);
      expect(job.progressPercent, 25.0);
      expect(job.percentLabel, '25%');
    });

    test('⚠️ 算不出 ⇒ 没有百分比（**不编**）', () {
      final job = NeuronPullJob.fromJson(const {
        'job_id': 'j3',
        'status': 'in_progress',
        'reference': 'modelscope:Qwen/Qwen3-0.6B',
        'engine': 'llm',
        'bytes_downloaded': 12345,
      });
      expect(job.totalBytes, isNull);
      expect(job.progressPercent, isNull);
      expect(job.percentLabel, isNull);
    });

    test('⚠️ 百分比不许越界（超过 100% 的脏数据不许把进度条画爆）', () {
      final job = NeuronPullJob.fromJson(const {
        'job_id': 'j4',
        'status': 'in_progress',
        'reference': 'x',
        'engine': 'llm',
        'bytes_downloaded': 999999,
        'total_bytes': 1000,
        'percent': 180.0,
      });
      expect(job.progressPercent, 100.0);
      expect(job.percentLabel, '100%');
    });
  });
}
