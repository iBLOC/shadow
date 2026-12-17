import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/companion_loop_provider.dart';
import 'package:shadow_mobile/services/companion_vad.dart';

/// **假的 VAD** —— 喂什么就回什么区间。
///
/// ⚠️ **为什么要有它**：真引擎只会给「真答案」⇒ ⇒ 判据要造的几种形状
/// （没段／段顶到末尾／段太短／上一句的残留）它**给不出来**
/// ⇒ ⇒ 这一层假实现是**判据能存在**的前提。
class _FakeProbe implements CompanionVadProbe {
  /// **每次问回来的区间**（按次序用；用完最后一条）。
  final List<List<CompanionSegment>> answers;

  /// **这一问要抛**（模拟「VAD 那张面打不通」）。
  final Object? throwWith;

  int calls = 0;
  final List<Completer<void>> _waiters = <Completer<void>>[];

  _FakeProbe({this.answers = const [], this.throwWith});

  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async {
    calls++;
    for (final w in _waiters) {
      if (!w.isCompleted) w.complete();
    }
    if (throwWith != null) throw throwWith!;
    if (answers.isEmpty) return const [];
    final i = calls - 1;
    return i < answers.length ? answers[i] : answers.last;
  }

  /// **等第 [n] 次问回来**（判据不许靠「等一会儿」）。
  Future<void> waitForCalls(int n) async {
    while (calls < n) {
      final c = Completer<void>();
      _waiters.add(c);
      await c.future;
    }
  }
}

/// **一段假 PCM**（16 kHz／单声道／16 bit）。
Uint8List _pcm(int samples) {
  final out = Uint8List(samples * 2);
  for (var i = 0; i < samples; i++) {
    out[i * 2] = (i % 251) & 0xff;
  }
  return out;
}

/// **端点判定那一格** —— 判「这一句说完了没」＋ 裁出那一句。
void main() {
  group('端点判定（真 VAD 那一档）', () {
    test('有端点 ⇒ ⇒ 切出那一句（字节与切口对齐）', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.0, 0.5)],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(
        probe: probe,
        clockMs: () => now,
      );
      // 喂 1.2 s ⇒ ⇒ 语音段在 0.5 s 处结束 ⇒ ⇒ 后面静默 0.7 s ⇒ ⇒ 端点到了。
      for (var i = 0; i < 12; i++) {
        watcher.onChunk(_pcm(1600));
        now += 100;
      }
      final endpoint = await watcher.poll();
      expect(endpoint, isNotNull);
      // ⚠️ **切口 = 语音段的终点** ⇒ ⇒ 0.5 s ⇒ ⇒ 16000 字节。
      expect(endpoint!.pcm.length, 8000 * 2);
      expect(endpoint.startSec, closeTo(0.0, 1e-9));
      expect(endpoint.endSec, closeTo(0.5, 1e-6));
    });

    test('还在说（语音段顶到末尾）⇒ ⇒ 不切', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.2, 1.2)],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);
      for (var i = 0; i < 12; i++) {
        watcher.onChunk(_pcm(1600));
        now += 100;
      }
      expect(await watcher.poll(), isNull);
    });

    test('太短不算一句（咳嗽／碰麦）⇒ ⇒ 不切', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.0, 0.1)],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);
      for (var i = 0; i < 12; i++) {
        watcher.onChunk(_pcm(1600));
        now += 100;
      }
      expect(await watcher.poll(), isNull);
    });

    test('上一句的残留段 ⇒ ⇒ 不当成新的一句（不重复交付）', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.0, 0.5)],
      ]);
      var now = 0;
      final watcher = CompanionEndpointWatcher(probe: probe, clockMs: () => now);
      for (var i = 0; i < 12; i++) {
        watcher.onChunk(_pcm(1600));
        now += 100;
      }
      expect(await watcher.poll(), isNotNull);
      // ⚠️ **再来一次** ⇒ ⇒ 同一段残留 ⇒ ⇒ 不许再切一刀。
      expect(await watcher.poll(), isNull);
    });
  });

  group('陪伴回路（麦克风常开 ⇒ ⇒ VAD 切句 ⇒ ⇒ 自动续听）', () {
    test('一句说完 ⇒ ⇒ 关麦、交出去 ⇒ ⇒ **麦克风自己又开了**（多轮那一格）', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.0, 0.5)],
      ]);
      var now = 0;
      final opened = <int>[];
      final closed = <int>[];
      final sent = <Uint8List>[];
      final secondOpen = Completer<void>();
      final sentDone = Completer<Uint8List>();
      final notifier = CompanionLoopNotifier(
        probe: probe,
        watcher: CompanionEndpointWatcher(probe: probe, clockMs: () => now),
        openMic: () async {
          opened.add(now);
          if (opened.length == 2 && !secondOpen.isCompleted) secondOpen.complete();
          return true;
        },
        closeMic: () async {
          closed.add(now);
        },
        sendUtterance: (pcm) async {
          sent.add(pcm);
          if (!sentDone.isCompleted) sentDone.complete(pcm);
          return true;
        },
        // ⚠️ **订阅归回路自己**（2026-12-17）—— 这一格判据不关心 PCM 那一格。
        attachAudioFeed: (_) {},
      );

      expect(await notifier.start(), isTrue);
      expect(opened.length, 1, reason: '进陪伴 ⇒ ⇒ 麦克风常开');

      // 喂 1.2 s 的 PCM ⇒ ⇒ 端点到了 ⇒ ⇒ 交出去 ⇒ ⇒ 自动再开麦。
      for (var i = 0; i < 12; i++) {
        notifier.handleChunk(_pcm(1600));
        now += 100;
      }
      await probe.waitForCalls(1);
      final sentPcm = await sentDone.future;
      await secondOpen.future;
      // ⚠️ **再等一拍** —— `openMic` 回来之后，回路还有一步要落态
      // ⇒ ⇒ 判据不许在半路上断言（那会判「判据自己」的错）。
      await Future<void>.delayed(Duration.zero);

      expect(closed.length, 1, reason: '交出去之前先关麦 ⇒ ⇒ 不录自己的朗读');
      expect(sent.length, 1);
      expect(sentPcm.length, 8000 * 2, reason: '交出去的是**裁过的那一句**');
      expect(
        opened.length,
        2,
        reason: '★ 这一轮走完之后，麦克风**自己又开了** ⇒ ⇒ 这才是陪伴（不是发一条）',
      );
      expect(notifier.state.turns, 1);
      expect(notifier.state.phase, CompanionPhase.listening);
    });

    test('交出去 ⇒ ⇒ **等这一轮走完**才重新开麦（不录自己的朗读）', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.0, 0.5)],
      ]);
      var now = 0;
      // ⚠️ **动作次序** —— 关麦 ⇒ ⇒ 交出去 ⇒ ⇒ 等回复 ⇒ ⇒ 才再开麦。
      final order = <String>[];
      var openCount = 0;
      final replyDone = Completer<void>();
      final sentStarted = Completer<void>();
      final secondOpen = Completer<void>();
      final notifier = CompanionLoopNotifier(
        probe: probe,
        watcher: CompanionEndpointWatcher(probe: probe, clockMs: () => now),
        openMic: () async {
          openCount++;
          order.add('open');
          if (openCount == 2 && !secondOpen.isCompleted) secondOpen.complete();
          return true;
        },
        closeMic: () async {
          order.add('close');
        },
        sendUtterance: (pcm) async {
          order.add('send');
          if (!sentStarted.isCompleted) sentStarted.complete();
          // ⚠️ **这一轮还没走完**（回复在路上）⇒ ⇒ 回路得在这儿等。
          await replyDone.future;
          order.add('replied');
          return true;
        },
        // ⚠️ **订阅归回路自己**（2026-12-17）—— 这一格判据不关心 PCM 那一格。
        attachAudioFeed: (_) {},
      );

      expect(await notifier.start(), isTrue);
      expect(order, ['open'], reason: '进陪伴 ⇒ ⇒ 麦克风常开');

      for (var i = 0; i < 12; i++) {
        notifier.handleChunk(_pcm(1600));
        now += 100;
      }
      await probe.waitForCalls(1);
      await sentStarted.future;

      // ⚠️ **回复还没来 ⇒ ⇒ 麦克风不许开** ⇒ ⇒ 不录自己的朗读
      // ⇒ ⇒ （这一格是「不录回声」的实现侧，不许靠嘴说）。
      expect(
        order,
        ['open', 'close', 'send'],
        reason: '关麦 ⇒ ⇒ 交出去 ⇒ ⇒ 才轮得到「等回复」',
      );
      expect(
        openCount,
        1,
        reason: '★ 这一轮还没走完 ⇒ ⇒ 麦克风不许重新开（否则录进去的是它自己的朗读）',
      );
      expect(notifier.state.phase, CompanionPhase.sending);

      // ⚠️ **回复到了 ⇒ ⇒ 麦克风自己又开了** ⇒ ⇒ 陪伴接着转。
      replyDone.complete();
      await secondOpen.future.timeout(const Duration(seconds: 5));
      // ⚠️ **再等一拍** —— `openMic` 回来之后，回路还有一步才落态（waiting → listening）
      // ⇒ ⇒ 判据不许在半路上断言（判红过一次：阶段还是 waiting）。
      await Future<void>.delayed(Duration.zero);
      expect(order, ['open', 'close', 'send', 'replied', 'open']);
      expect(notifier.state.turns, 1);
      expect(notifier.state.phase, CompanionPhase.listening);
    });

    test('朗读没停 ⇒ ⇒ 麦克风不许开（不录 agent 自己的声音）', () async {
      final probe = _FakeProbe(answers: [
        [const CompanionSegment(0.0, 0.5)],
      ]);
      var now = 0;
      var openCount = 0;
      final playbackReached = Completer<void>();
      final playbackDone = Completer<void>();
      final secondOpen = Completer<void>();
      final notifier = CompanionLoopNotifier(
        probe: probe,
        watcher: CompanionEndpointWatcher(probe: probe, clockMs: () => now),
        openMic: () async {
          openCount++;
          if (openCount == 2 && !secondOpen.isCompleted) secondOpen.complete();
          return true;
        },
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        // ⚠️ **订阅归回路自己**（2026-12-17）—— 这一格判据不关心 PCM 那一格。
        attachAudioFeed: (_) {},
        // ⚠️ **朗读还没停** ⇒ ⇒ 回路得在这儿等。
        awaitPlayback: () async {
          if (!playbackReached.isCompleted) playbackReached.complete();
          await playbackDone.future;
        },
      );

      expect(await notifier.start(), isTrue);
      for (var i = 0; i < 12; i++) {
        notifier.handleChunk(_pcm(1600));
        now += 100;
      }
      await probe.waitForCalls(1);
      await playbackReached.future;
      // ⚠️ **再等一拍** —— 判据不许在半路上断言（那会判「判据自己」的错）
      // ⇒ ⇒ 这一拍是让「不等朗读就开麦」那种实现**露出来**。
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(
        openCount,
        1,
        reason: '★ 朗读还在放 ⇒ ⇒ 麦克风不许开（否则录进去的是 agent 自己的声音 ⇒ ⇒ 下一轮把它当成用户的话）',
      );

      playbackDone.complete();
      await secondOpen.future.timeout(const Duration(seconds: 5));
      await Future<void>.delayed(Duration.zero);
      expect(openCount, 2, reason: '朗读停了 ⇒ ⇒ 麦克风才重新开');
      expect(notifier.state.turns, 1);
    });

    test('麦克风没开起来 ⇒ ⇒ 说真话（不谎称「在听」）', () async {
      final probe = _FakeProbe();
      final notifier = CompanionLoopNotifier(
        probe: probe,
        openMic: () async => false,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        // ⚠️ **订阅归回路自己**（2026-12-17）—— 这一格判据不关心 PCM 那一格。
        attachAudioFeed: (_) {},
      );
      expect(await notifier.start(), isFalse);
      expect(notifier.state.phase, CompanionPhase.idle);
      expect(notifier.state.error, isNotNull);
    });

    test('VAD 那一面打不通 ⇒ ⇒ 说真话（不静默失灵）', () async {
      final probe = _FakeProbe(throwWith: 'VAD 断了');
      var now = 0;
      final notifier = CompanionLoopNotifier(
        probe: probe,
        watcher: CompanionEndpointWatcher(probe: probe, clockMs: () => now),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        // ⚠️ **订阅归回路自己**（2026-12-17）—— 这一格判据不关心 PCM 那一格。
        attachAudioFeed: (_) {},
      );
      await notifier.start();
      notifier.handleChunk(_pcm(1600));
      now += 500;
      notifier.handleChunk(_pcm(1600));
      now += 500;
      await probe.waitForCalls(1);
      await Future<void>.delayed(Duration.zero);
      expect(notifier.state.error, isNotNull);
      expect(notifier.state.turns, 0);
    });
  });

  group('大脑没在服务那一格（纯函数）', () {
    test('大脑起来了 ⇒ ⇒ 不出声（失败不许提前发生）', () {
      expect(
        companionBrainDown(
          brainFailed: false,
          brainStopped: false,
          brainStoppedByUser: false,
        ),
        CompanionBrainDown.none,
      );
    });

    test('大脑没能起来 ⇒ ⇒ 那一格是「failed」（带原因）', () {
      expect(
        companionBrainDown(
          brainFailed: true,
          brainStopped: false,
          brainStoppedByUser: false,
        ),
        CompanionBrainDown.failed,
      );
    });

    test('⚠️ **「停了」有两种** ⇒ ⇒ 光看 stopped **不许**说「被停掉了」', () {
      // ⚠️ stopped **也是初始态**（App 刚起来、大脑还没拉起来）⇒ ⇒
      // ⇒ ⇒ 那一格若只看它 ⇒ ⇒ 一进陪伴就说「大脑被停掉了」⇒ ⇒ 那是撒谎。
      expect(
        companionBrainDown(
          brainFailed: false,
          brainStopped: true,
          brainStoppedByUser: false,
        ),
        CompanionBrainDown.none,
        reason: '还没起来 ≠ 用户喊停过',
      );
    });

    test('用户喊停过 ⇒ ⇒ 那一格是「stoppedByUser」（要用户自己去开）', () {
      expect(
        companionBrainDown(
          brainFailed: false,
          brainStopped: true,
          brainStoppedByUser: true,
        ),
        CompanionBrainDown.stoppedByUser,
      );
    });

    test('启动失败**优先于**「喊停过」（失败那一档带原因，更具体）', () {
      expect(
        companionBrainDown(
          brainFailed: true,
          brainStopped: true,
          brainStoppedByUser: true,
        ),
        CompanionBrainDown.failed,
      );
    });
  });
}