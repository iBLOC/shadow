import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/companion_vad.dart';
import 'package:shadow_mobile/services/companion_vad_provisioner.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

/// **假的 VAD 面** —— 「盘上没有 ⇒ ⇒ 回『模型没装』；装上了 ⇒ ⇒ 回区间」。
///
/// ⚠️ **真机那一句原话**（2026-12-16 真机读数）：
/// `model_not_registered: ModelNotRegistered: silero-vad`
class _FakeProbe implements CompanionVadProbe {
  int calls = 0;

  /// **那枚模型装上了没有**。
  bool installed = false;

  /// **要抛的错**（null ＝ 按 installed 走）。
  CompanionVadException? throwWith;

  _FakeProbe({this.throwWith});

  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async {
    calls++;
    final forced = throwWith;
    if (forced != null) throw forced;
    if (!installed) {
      throw CompanionVadException(
        'VAD 那张面回了 500：model_not_registered: ModelNotRegistered: silero-vad',
        kind: CompanionVadFailureKind.modelNotRegistered,
      );
    }
    return const [CompanionSegment(0.0, 0.5)];
  }
}

/// **一段假 PCM**。
Uint8List _pcm() => Uint8List(32);

/// **目录里那一枚**（neuron 目录行的 id 形状＝`engine/model`）。
NeuronCatalogEntry _vadEntry({
  bool available = false,
  int? sizeBytes,
  int? fileCount,
}) => NeuronCatalogEntry(
  id: 'vad/silero-vad',
  engine: 'vad',
  available: available,
  sizeBytes: sizeBytes,
  fileCount: fileCount,
  defaultRepo: 'hf-mirror:csukuangfj/vad',
  engineImpl: 'sherpa',
);

/// **自愈那一层**（2026-12-16 真机一刀的判据）。
void main() {
  group('VAD 失败分类', () {
    test('「模型没装」与「别的错」分得开', () {
      expect(
        classifyCompanionVadStatus(
          500,
          '{"error":"model_not_registered: ModelNotRegistered: silero-vad"}',
        ),
        CompanionVadFailureKind.modelNotRegistered,
      );
      expect(
        classifyCompanionVadStatus(500, '{"error":"boom"}'),
        CompanionVadFailureKind.rejected,
      );
    });

    test('「连不上」与「回包坏」也各归各', () {
      expect(
        CompanionVadException('x', kind: CompanionVadFailureKind.unreachable).kind,
        CompanionVadFailureKind.unreachable,
      );
      expect(
        CompanionVadException(
          'x',
          kind: CompanionVadFailureKind.decodeFailed,
        ).kind,
        CompanionVadFailureKind.decodeFailed,
      );
    });
  });

  group('自愈（备货）那一层', () {
    test('模型没装 ⇒ ⇒ 备货一次 ⇒ ⇒ 备好了再问就通', () async {
      final probe = _FakeProbe();
      var provisions = 0;
      final auto = CompanionVadAutoProbe(
        inner: probe,
        provision: () async {
          provisions++;
          await Future<void>.delayed(const Duration(milliseconds: 10));
          probe.installed = true;
          return true;
        },
      );

      // ❶ 第一次问 ⇒ ⇒ 回「正在备货」（**不是**失败）。
      await expectLater(
        auto.detect(_pcm()),
        throwsA(
          isA<CompanionVadException>().having(
            (e) => e.kind,
            'kind',
            CompanionVadFailureKind.provisioning,
          ),
        ),
      );

      // ❷ 等备货那一拍过去。
      await Future<void>.delayed(const Duration(milliseconds: 60));

      // ❸ 再问 ⇒ ⇒ 通了（**重问**那一次是真的又打了一面）。
      final segs = await auto.detect(_pcm());
      expect(segs.length, 1);
      expect(probe.calls, 2);
      expect(provisions, 1);
    });

    test('备货不成 ⇒ ⇒ 说「没装」⇒ ⇒ 不再下第二次', () async {
      final probe = _FakeProbe();
      var provisions = 0;
      final auto = CompanionVadAutoProbe(
        inner: probe,
        provision: () async {
          provisions++;
          return false;
        },
      );

      await expectLater(
        auto.detect(_pcm()),
        throwsA(
          isA<CompanionVadException>().having(
            (e) => e.kind,
            'kind',
            CompanionVadFailureKind.provisioning,
          ),
        ),
      );
      await Future<void>.delayed(const Duration(milliseconds: 30));

      // ⚠️ **备过了没成 ⇒ ⇒ 说「没装」**（不是「正在下」⇒ ⇒ 界面不会
      // 一辈子转圈）。
      await expectLater(
        auto.detect(_pcm()),
        throwsA(
          isA<CompanionVadException>().having(
            (e) => e.kind,
            'kind',
            CompanionVadFailureKind.modelNotRegistered,
          ),
        ),
      );
      await expectLater(
        auto.detect(_pcm()),
        throwsA(
          isA<CompanionVadException>().having(
            (e) => e.kind,
            'kind',
            CompanionVadFailureKind.modelNotRegistered,
          ),
        ),
      );
      // ⚠️ **只下过一次** ⇒ ⇒ 不许反复下。
      expect(provisions, 1);
    });

    test('不是「模型没装」的错 ⇒ ⇒ 不备货（重试只是白等）', () async {
      var provisions = 0;
      final auto = CompanionVadAutoProbe(
        inner: _FakeProbe(
          throwWith: CompanionVadException(
            'VAD 那张面打不通：Connection refused',
            kind: CompanionVadFailureKind.unreachable,
          ),
        ),
        provision: () async {
          provisions++;
          return true;
        },
      );
      await expectLater(
        auto.detect(_pcm()),
        throwsA(
          isA<CompanionVadException>().having(
            (e) => e.kind,
            'kind',
            CompanionVadFailureKind.unreachable,
          ),
        ),
      );
      expect(provisions, 0);
    });
  });

  group('备货器（产品链那一段）', () {
    test('盘上真的有 ⇒ ⇒ 不用下', () async {
      var downloads = 0;
      final provisioner = CompanionVadProvisioner(
        loadCatalog: () async => [_vadEntry(available: true, sizeBytes: 1807522)],
        startDownload: (_) async => downloads++,
        jobs: () => const <NeuronPullJob>[],
        delay: (_) async {},
      );
      expect(await provisioner.ensureReady(), isTrue);
      expect(downloads, 0);
    });

    test('「available 但盘上是空的」⇒ ⇒ 不算数 ⇒ ⇒ 照下', () async {
      // ⚠️ 真机读数 2025-11-25：available=true 而 size_bytes=0 ⇒ ⇒ 空目录。
      var downloads = 0;
      final provisioner = CompanionVadProvisioner(
        loadCatalog: () async => [_vadEntry(available: true, sizeBytes: 0)],
        startDownload: (_) async => downloads++,
        jobs: () => const <NeuronPullJob>[],
        delay: (_) async {},
        timeout: const Duration(milliseconds: 50),
      );
      expect(await provisioner.ensureReady(), isFalse);
      expect(downloads, 1);
    });

    test('没有 ⇒ ⇒ 下 ⇒ ⇒ 等任务完成 ⇒ ⇒ 成', () async {
      var downloads = 0;
      var polls = 0;
      final provisioner = CompanionVadProvisioner(
        loadCatalog: () async => [_vadEntry()],
        startDownload: (_) async => downloads++,
        jobs: () {
          polls++;
          // ⚠️ **第一拍还没完，第二拍才完**（真下载就是这样：先 pending）。
          return polls < 2
              ? const [
                  NeuronPullJob(
                    jobId: 'job-1',
                    status: 'in_progress',
                    reference: 'hf-mirror:csukuangfj/vad',
                    engine: 'vad',
                    bytesDownloaded: 10,
                  ),
                ]
              : const [
                  NeuronPullJob(
                    jobId: 'job-1',
                    status: 'completed',
                    reference: 'hf-mirror:csukuangfj/vad',
                    engine: 'vad',
                    bytesDownloaded: 1807522,
                  ),
                ];
        },
        delay: (_) async {},
      );
      expect(await provisioner.ensureReady(), isTrue);
      expect(downloads, 1);
      expect(polls, greaterThanOrEqualTo(2));
    });

    test('任务失败 ⇒ ⇒ 不成（不许说成「好了」）', () async {
      final provisioner = CompanionVadProvisioner(
        loadCatalog: () async => [_vadEntry()],
        startDownload: (_) async {},
        jobs: () => const [
          NeuronPullJob(
            jobId: 'job-2',
            status: 'failed',
            reference: 'hf-mirror:csukuangfj/vad',
            engine: 'vad',
            bytesDownloaded: 0,
          ),
        ],
        delay: (_) async {},
      );
      expect(await provisioner.ensureReady(), isFalse);
    });

    test('目录里没有那一枚 ⇒ ⇒ 不成（不许乱下）', () async {
      var downloads = 0;
      final provisioner = CompanionVadProvisioner(
        loadCatalog: () async => const <NeuronCatalogEntry>[],
        startDownload: (_) async => downloads++,
        jobs: () => const <NeuronPullJob>[],
        delay: (_) async {},
      );
      expect(await provisioner.ensureReady(), isFalse);
      expect(downloads, 0);
    });
  });
}
