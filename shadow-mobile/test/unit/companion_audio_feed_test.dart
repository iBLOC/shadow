import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/l10n/current_l10n.dart';
import 'package:shadow_mobile/providers/companion_loop_provider.dart';
import 'package:shadow_mobile/services/companion_vad.dart';

/// **假 VAD** —— 永远说「这一段没人说话」。
///
/// ⚠️ **这一份判据不测端点** —— 端点那一格另有判据（companion_loop_test.dart）。
/// ⇒ ⇒ 这一份只问一件事：**麦克风那一格的数据进不进来、回不回应**。
class _SilentProbe implements CompanionVadProbe {
  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async => const [];
}

/// **假麦克风** —— 记下回路挂没挂订阅。
///
/// ⚠️ **为什么要有它** —— 那个 PCM 回调是**一根线**（录音器 ⇒ ⇒ 回路）。
/// ⇒ ⇒ 谁挂、谁摘、摘了之后回路知不知道 ⇒ ⇒ 都要**看得见**才能判。
class _Feed {
  /// **当前挂着的回调**（null ＝ 没人听）。
  void Function(Uint8List)? callback;

  /// **挂过几次**（非空）。
  int attaches = 0;

  /// **摘过几次**。
  int detaches = 0;

  /// **回路挂订阅**（回路调它）。
  void attach(void Function(Uint8List)? cb) {
    callback = cb;
    if (cb == null) {
      detaches++;
    } else {
      attaches++;
    }
  }

  /// **模拟「别处把这个回调摘了」** —— 2026-12-17 那个洞的现场。
  void stolen() => attach(null);

  /// **喂一块 PCM**（模拟原生那条流在送数据）。
  void feed(Uint8List chunk) => callback?.call(chunk);
}

/// **包根**（这一格要读 lib/）。
///
/// ⚠️ **找包根有两条路** —— `flutter test` 里工作目录**就是**包根（实测），
/// ⇒ ⇒ 但那条路**只当第一手**；⇒ ⇒ 第二手是脚本自己的位置（`Platform.script`
/// ⇒ ⇒ 指到包里的 main.dart ⇒ ⇒ 它的上一级就是包根）⇒ ⇒ 两条都不中 ⇒ ⇒
/// ⇒ ⇒ **出声判不了**（不许当绿）。
///
/// ⚠️ **不许用 `Isolate.resolvePackageUri`** —— `flutter test` 的那个 isolate
/// ⇒ ⇒ **不支持**它（实测：Unsupported operation）⇒ ⇒ 用它＝判据自己崩。
Directory _packageRoot() {
  final starts = <String>[Directory.current.path];
  try {
    final script = Platform.script;
    if (script.scheme == 'file') starts.add(script.toFilePath());
  } catch (_) {
    // ⚠️ **拿不到脚本位置就算了** —— 下面还有工作目录那一手。
  }
  for (final start in starts) {
    var dir = Directory(start);
    for (var i = 0; i < 10; i++) {
      if (File('${dir.path}${Platform.pathSeparator}pubspec.yaml').existsSync()) {
        return dir;
      }
      final parent = dir.parent;
      if (parent.path == dir.path) break;
      dir = parent;
    }
  }
  throw StateError('找不到包根 ⇒ ⇒ 源码契约那一格判不了（不许当绿）');
}

/// **这一组判据在钉什么**（2026-12-17）
///
/// ⇒ ⇒ 「**陪伴模式显示 vad 开启，但说什么都收不到回应**」那一族：
/// ⇒ ⇒ **麦克风那一格的数据进不来** ⇒ ⇒ 端点永远判不出来 ⇒ ⇒ 界面还在写
/// ⇒ ⇒ 「我在听」⇒ ⇒ **零错误、零回应**（失败长得像成功）。
void main() {
  group('麦克风那一格（订阅归回路自己）', () {
    test('进陪伴 ⇒ ⇒ 订阅挂上了', () async {
      final feed = _Feed();
      final notifier = CompanionLoopNotifier(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        attachAudioFeed: feed.attach,
      );

      await notifier.start();

      expect(
        feed.attaches,
        1,
        reason: '进陪伴 ⇒ ⇒ 订阅必须挂上（否则麦克风那一格的数据没人接）',
      );
      expect(
        feed.callback,
        isNotNull,
        reason: '挂着的必须是一个真回调',
      );

      await notifier.stop();
    });

    test('退陪伴 ⇒ ⇒ 订阅摘了（麦关了不许还在收）', () async {
      final feed = _Feed();
      final notifier = CompanionLoopNotifier(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        attachAudioFeed: feed.attach,
      );

      await notifier.start();
      await notifier.stop();

      expect(feed.detaches, 1, reason: '退陪伴 ⇒ ⇒ 订阅必须摘掉');
      expect(feed.callback, isNull);
    });

    test(
      '★ 退出再进 ⇒ ⇒ 订阅**又**挂上了（这一条正对着 2026-12-17 那个洞）',
      () async {
        final feed = _Feed();
        final notifier = CompanionLoopNotifier(
          probe: _SilentProbe(),
          openMic: () async => true,
          closeMic: () async {},
          sendUtterance: (pcm) async => true,
          attachAudioFeed: feed.attach,
        );

        await notifier.start();
        await notifier.stop();
        await notifier.start();

        expect(
          feed.attaches,
          2,
          reason: '★ 再进陪伴 ⇒ ⇒ 必须**再挂一次**（旧版只在 provider 构造时挂一次 ⇒ ⇒ '
              '被别处摘掉之后**永远不挂回去** ⇒ ⇒ 第二次进陪伴模式就静默失聪）',
        );
        expect(feed.callback, isNotNull);

        await notifier.stop();
      },
    );

    test('订阅被别处摘掉 ⇒ ⇒ 回路**说出真话**（不许静默失聪）', () async {
      var nowMs = 1000;
      final feed = _Feed();
      final notifier = CompanionLoopNotifier(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        attachAudioFeed: feed.attach,
        nowMs: () => nowMs,
      );

      await notifier.start();
      expect(
        notifier.state.error,
        isNull,
        reason: '刚进来还没有失败',
      );

      // ⚠️ **模拟现场** —— 别处把这个回调摘了（聊天页那个遗留监听干过这件事）。
      feed.stolen();

      // ⇒ ⇒ 一个字节都进不了回路 ⇒ ⇒ 界面还在写「我在听」⇒ ⇒ 那就是静默失聪。
      nowMs += 7000;
      notifier.checkAudioLiveness();

      expect(
        notifier.state.error,
        isNotNull,
        reason: '★ 麦克风哑了 ⇒ ⇒ 必须说出真话（不许继续装「我在听」）',
      );
      expect(
        notifier.state.error,
        currentL10n().companionModeAudioStalled,
        reason: '说的必须是**那一句**（不是随便一句失败）',
      );
      expect(
        notifier.state.phase,
        CompanionPhase.listening,
        reason: '麦克风确实开着（那一格不许说假话）',
      );

      await notifier.stop();
    });

    test('数据回来了 ⇒ ⇒ 「哑了」那一行自己收走（失败说得住，但不许赖着）', () async {
      var nowMs = 1000;
      final feed = _Feed();
      final notifier = CompanionLoopNotifier(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        attachAudioFeed: feed.attach,
        nowMs: () => nowMs,
      );

      await notifier.start();
      nowMs += 7000;
      notifier.checkAudioLiveness();
      expect(notifier.state.error, isNotNull);

      feed.feed(Uint8List(2048));

      expect(
        notifier.state.error,
        isNull,
        reason: '数据回来了 ⇒ ⇒ 那一行失败必须收走',
      );
      expect(notifier.chunksSeen, 1, reason: '收到几块 ⇒ ⇒ 是证据');

      await notifier.stop();
    });

    test('探针定时器自己也会喊（不靠谁去叫它）', () async {
      var nowMs = 1000;
      final feed = _Feed();
      final notifier = CompanionLoopNotifier(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        attachAudioFeed: feed.attach,
        nowMs: () => nowMs,
        livenessCheckPeriod: const Duration(milliseconds: 20),
      );

      await notifier.start();
      nowMs += 7000;
      await Future<void>.delayed(const Duration(milliseconds: 150));

      expect(
        notifier.state.error,
        isNotNull,
        reason: '★ 定时器那一格必须自己喊（产品面没人会去手动调它）',
      );

      await notifier.stop();
    });
  });

  group('源码契约（那个回调只有一个主人）', () {
    test('除了陪伴回路自己，不许有第二处碰它', () {
      final root = _packageRoot();
      final lib = Directory(
        '${root.path}${Platform.pathSeparator}lib',
      );
      expect(
        lib.existsSync(),
        isTrue,
        reason: '找不到 lib 目录 ⇒ ⇒ 这一格判不了（不许当绿）',
      );

      final offenders = <String>[];
      for (final entity in lib.listSync(recursive: true)) {
        if (entity is! File) continue;
        final p = entity.path.replaceAll('\\', '/');
        if (!p.endsWith('.dart')) continue;
        final text = entity.readAsStringSync();
        if (!text.contains('setAudioChunkCallback')) continue;
        // ⚠️ **定义处不算** —— 那是那根线的**声明**，不是**伸手去碰**。
        if (text.contains('void setAudioChunkCallback(')) continue;
        // ⚠️ **主人** —— 陪伴回路自己（挂与摘都在它那儿）。
        if (p.endsWith('/providers/companion_loop_provider.dart')) continue;
        offenders.add(p);
      }

      expect(
        offenders,
        isEmpty,
        reason: '★ 那个 PCM 回调只允许陪伴回路自己碰（别处一碰 ⇒ ⇒ 回路失聪，'
            '而界面还在说「我在听」⇒ ⇒ 失败长得像成功）',
      );
    });
  });
}
