import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/companion_vad.dart';

/// **假 VAD** —— 它知道**绝对**时间轴 ⇒ ⇒ 回的是**窗口坐标**的语音区间。
///
/// ⚠️ **为什么要绝对坐标** —— 送去问 VAD 的窗口会滚动 ⇒ ⇒ 同一段语音在窗口里
/// ⇒ ⇒ 的坐标**随时间变** ⇒ ⇒ 假 VAD 必须跟着算 ⇒ ⇒ 否则量出来的是假的。
class _FakeVad implements CompanionVadProbe {
  _FakeVad(this.fed, this.spans);

  /// **一共喂进去多少样本**（探针据此算窗口起点）。
  final List<int> fed;

  /// **语音区间**（绝对样本号）：[start, end)。
  final List<List<int>> spans;

  int calls = 0;

  static const int sr = 16000;

  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async {
    calls++;
    final windowSamples = pcm.length ~/ 2;
    final windowStart = fed[0] - windowSamples;
    final out = <CompanionSegment>[];
    for (final s in spans) {
      if (s[1] <= windowStart) continue; // 已滚出窗口
      if (s[0] >= fed[0]) continue; // 还没开始（**未来**）
      final a = (s[0] - windowStart) / sr;
      final b = (s[1] - windowStart) / sr;
      out.add(CompanionSegment(a, b));
    }
    return out;
  }
}

/// **一段 PCM**（16 kHz／单声道／16 bit）。
Uint8List _pcm(int samples) {
  final out = Uint8List(samples * 2);
  for (var i = 0; i < samples; i++) {
    out[i * 2] = (i % 251) & 0xff;
  }
  return out;
}

/// **这一组判据在钉什么**（2026-12-17）
///
/// ⇒ ⇒ 「**陪伴模式显示 vad 开启，但说什么都收不到回应**」那一族的**另一半**：
/// ⇒ ⇒ 端点判定**切出来了** ⇒ ⇒ 但交付给 ASR 的**不是那一句** ⇒ ⇒ 而是
/// ⇒ ⇒ 「麦克风打开以来的全部音频」⇒ ⇒ 大半是静音 ⇒ ⇒ ASR 读不出内容。
/// ⇒ ⇒ 而「按住说话」那条路喂的正好是**干净的那一段** ⇒ ⇒ 两条路**不是一回事**。
void main() {
  group('交付的那一句（喂给 ASR 的到底是一段什么音频）', () {
    test('★ 交付的＝**语音段本身**（含预卷），不是「麦克风打开以来的全部」', () async {
      final fed = [0];
      // 语音在第 3.0..3.5 秒。
      final probe = _FakeVad(fed, [
        [3 * 16000, 35 * 16000 ~/ 10],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);

      // 喂 3 秒静音 ⇒ ⇒ 说 0.5 秒 ⇒ ⇒ 再 0.8 秒静音（过 hangover 那一关）。
      for (var i = 0; i < 43; i++) {
        watcher.onChunk(_pcm(1600));
        fed[0] += 1600;
        now += 100;
      }

      final endpoint = await watcher.poll();
      expect(endpoint, isNotNull, reason: '端点应该切得出来');

      final seconds = endpoint!.pcm.length / 2 / 16000;
      expect(
        seconds,
        closeTo(0.7, 0.05),
        reason: '★ 交付的必须是「0.5 秒那句 ＋ 0.2 秒预卷」⇒ ⇒ 而**不是**'
            '「麦克风打开以来的 3.5 秒」（那里面 3 秒是静音）',
      );
      expect(
        endpoint.startSec,
        closeTo(2.8, 0.01),
        reason: '交付的起点＝语音段起点 **减预卷**（字头不许切掉）',
      );
      expect(endpoint.endSec, closeTo(3.5, 0.01), reason: '交付的终点＝语音段终点');
    });

    test('预卷在（字头不被切掉）', () async {
      final fed = [0];
      final probe = _FakeVad(fed, [
        [2 * 16000, 25 * 16000 ~/ 10],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);

      for (var i = 0; i < 33; i++) {
        watcher.onChunk(_pcm(1600));
        fed[0] += 1600;
        now += 100;
      }

      final endpoint = await watcher.poll();
      expect(endpoint, isNotNull);
      // 语音 2.0..2.5 s ⇒ ⇒ 预卷 0.2 s ⇒ ⇒ 交付 1.8..2.5 s。
      expect(endpoint!.startSec, closeTo(1.8, 0.01), reason: '预卷 200ms');
      expect(endpoint.pcm.length / 2 / 16000, closeTo(0.7, 0.05));
    });

    test('两句 ⇒ ⇒ 各交各的（不重复、不含上一句）', () async {
      final fed = [0];
      final probe = _FakeVad(fed, [
        [3 * 16000, 35 * 16000 ~/ 10],
        [8 * 16000, 85 * 16000 ~/ 10],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);

      // 第一句：3 秒静音 ⇒ ⇒ 0.5 秒语音 ⇒ ⇒ 0.8 秒静音。
      for (var i = 0; i < 43; i++) {
        watcher.onChunk(_pcm(1600));
        fed[0] += 1600;
        now += 100;
      }
      final first = await watcher.poll();
      expect(first, isNotNull, reason: '第一句应该切得出来');
      expect(first!.pcm.length / 2 / 16000, closeTo(0.7, 0.05));

      // 第二句：再喂 5.0 秒（第二句在第 8.0..8.5 秒 ⇒ ⇒ 后面还要 0.8 秒静音
      // ⇒ ⇒ 才过得了 hangover 那一关）。
      for (var i = 0; i < 50; i++) {
        watcher.onChunk(_pcm(1600));
        fed[0] += 1600;
        now += 100;
      }
      final second = await watcher.poll();
      expect(second, isNotNull, reason: '第二句应该切得出来');
      expect(
        second!.pcm.length / 2 / 16000,
        closeTo(0.7, 0.05),
        reason: '★ 第二句不许把第一句一起交出去（那会让 agent 听到两遍）',
      );
      expect(second.startSec, closeTo(7.8, 0.01));
      expect(second.endSec, closeTo(8.5, 0.01));
    });

    test('长句不丢头（跨轮记住句首）', () async {
      final fed = [0];
      // 一句 5 秒的话（比 4 秒的窗口还长）⇒ ⇒ 句首会滚出窗口。
      final probe = _FakeVad(fed, [
        [1 * 16000, 6 * 16000],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);

      // 按真回路的节奏喂 ＋ 每 400 ms 问一次（说话中不会切，但**句首会被记住**）。
      CompanionEndpoint? endpoint;
      for (var i = 0; i < 68; i++) {
        watcher.onChunk(_pcm(1600));
        fed[0] += 1600;
        now += 100;
        if (i % 4 == 3) {
          final cut = await watcher.poll();
          if (cut != null) endpoint = cut;
        }
      }
      final tail = await watcher.poll();
      if (tail != null) endpoint = tail;
      expect(endpoint, isNotNull, reason: '长句说完之后应该切得出来');
      expect(
        endpoint!.startSec,
        closeTo(0.8, 0.05),
        reason: '★ 句首不许丢（窗口只有 4 秒 ⇒ ⇒ 靠「跨轮记住句首」保住它）',
      );
      expect(
        endpoint.pcm.length / 2 / 16000,
        closeTo(5.2, 0.1),
        reason: '整句都要交（5 秒 ＋ 0.2 秒预卷）',
      );
    });
  });
}
