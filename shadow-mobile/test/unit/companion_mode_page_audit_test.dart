import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/services/video_frame_collector.dart';
import 'package:shadow_mobile/services/visual_snapshot_pusher.dart';

/// **陪伴模式页面「第二轮缺陷普查」**的单元判据（2026-12-19 这一刀）。
///
/// ## 这一族在测什么
///
/// ❶ **「退出陪伴」不许被相机那一段卡死** —— 以前 closeVideoConversation
///    是**裸 await** ⇒ ⇒ 相机插件一抛 ⇒ ⇒ 异常甩给调用方 ⇒ ⇒ 而
///    startMessageMode **没有** try/catch ⇒ ⇒ ⇒ mode 那一行**永远执行不到**
///    ⇒ ⇒ **用户被卡在陪伴模式里**（点了退出没反应、零提示）⇒ ⇒ 失败长得
///    像成功那一族；
/// ❷ **失败要说真话** —— 相机没还回去 ⇒ ⇒ 界面**不许**写「已关」；
/// ❸ **上一段那已经不成立的旧错 ⇒ ⇒ 收走**（不许说一个已经不成立的失败）；
/// ❹ **失败文案走 l10n** —— 麦克风权限被拒那一格以前是**硬编码英文**；
/// ❺ **两条退出入口走「那一份」** —— 不许再各写各的。
class _FakeCollector extends VideoFrameCollector {
  /// **开相机那一档要回什么**。
  final VideoCollectorOpenStatus openStatus;

  /// **还相机那一档要不要抛**。
  final bool failRelease;

  int releaseCalls = 0;
  int stopCalls = 0;

  _FakeCollector({
    this.openStatus = VideoCollectorOpenStatus.ok,
    this.failRelease = false,
  });

  @override
  bool get isInitialized => true;

  @override
  bool get isMirrored => true;

  /// ⚠️ **单测里没有平台通道** —— 真实现会去问相机 ⇒ ⇒ 这里**替掉**
  /// ⇒ ⇒ 否则「视频还开着 ⇒ ⇒ 再进陪伴」那一格会炸在相机上（判据自己的错）。
  @override
  Future<bool> initialize() async => true;

  @override
  Future<VideoCollectorOpenStatus> openFront({
    CameraHolder holder = CameraHolder.chat,
  }) async {
    return openStatus;
  }

  @override
  Future<List<VideoFrame>> stopCapturing() async {
    stopCalls += 1;
    return <VideoFrame>[];
  }

  @override
  Future<CameraHolder?> releaseCamera({
    CameraHolder holder = CameraHolder.monitor,
  }) async {
    releaseCalls += 1;
    if (failRelease) throw StateError('camera busy');
    return null;
  }
}

/// **造一套「假采集器 ＋ 假推帧器」**（推帧定时器拉到一小时 ⇒ ⇒ 不许在用例里自己响）。
({_FakeCollector collector, VisualSnapshotPusher pusher, ConversationModeNotifier notifier})
_build({
  VideoCollectorOpenStatus openStatus = VideoCollectorOpenStatus.ok,
  bool failRelease = false,
  bool pusherFails = false,
}) {
  final _FakeCollector collector = _FakeCollector(
    openStatus: openStatus,
    failRelease: failRelease,
  );
  final VisualSnapshotPusher pusher = VisualSnapshotPusher(
    grabFrame: () async => Uint8List.fromList(<int>[1]),
    post: (Map<String, dynamic> body) async {
      if (pusherFails) throw StateError('401');
      return <String, dynamic>{'accepted': true};
    },
    interval: const Duration(hours: 1),
  );
  final ConversationModeNotifier notifier = ConversationModeNotifier(
    videoCollector: collector,
    snapshotPusher: pusher,
  );
  return (collector: collector, pusher: pusher, notifier: notifier);
}

void main() {
  group('❶ 「退出陪伴」不许被相机那一段卡死', () {
    test('相机还不回去 ⇒ ⇒ **仍然翻回打字态** ＋ **失败说真话**', () async {
      final parts = _build(failRelease: true);
      addTearDown(parts.notifier.dispose);

      await parts.notifier.startConversationMode();
      await parts.notifier.toggleCamera();
      expect(parts.notifier.state.videoState, VideoState.on);

      final bool clean = await parts.notifier.startMessageMode();

      expect(
        parts.notifier.state.mode,
        ConversationMode.message,
        reason: '★ 退出陪伴**不许**被相机那一段卡死 ⇒ ⇒ 以前这里抛异常 ⇒ ⇒ '
            'mode 那一行永远执行不到 ⇒ ⇒ 用户被卡在陪伴模式里（点了退出没'
            '反应、零提示）⇒ ⇒ 失败长得像成功',
      );
      expect(
        clean,
        isFalse,
        reason: '相机没还回去 ⇒ ⇒ 不许说「干净退出」',
      );
      expect(
        parts.notifier.state.errorMessage,
        isNotNull,
        reason: '失败要说真话（不许静默）',
      );
      expect(
        parts.notifier.state.errorMessage,
        contains('camera busy'),
        reason: '原因要带出来（不许只写一句「失败了」）',
      );
      expect(
        parts.notifier.state.videoState,
        isNot(VideoState.off),
        reason: '★ 相机**没还回去** ⇒ ⇒ 界面**不许**写「已关」（说假话那一族）',
      );
    });

    test('相机还回去了 ⇒ ⇒ 干净退出 ＋ 那一档写成「已关」', () async {
      final parts = _build();
      addTearDown(parts.notifier.dispose);

      await parts.notifier.startConversationMode();
      await parts.notifier.toggleCamera();
      final bool clean = await parts.notifier.startMessageMode();

      expect(clean, isTrue, reason: '相机还回去了 ⇒ ⇒ 干净退出');
      expect(parts.notifier.state.videoState, VideoState.off);
      expect(parts.collector.releaseCalls, 1);
      expect(parts.notifier.state.errorMessage, isNull);
    });

    test('closeVideoConversation 失败 ⇒ ⇒ **不甩异常**（返回 false）', () async {
      final parts = _build(failRelease: true);
      addTearDown(parts.notifier.dispose);

      await parts.notifier.toggleCamera();
      await expectLater(
        parts.notifier.closeVideoConversation(),
        completes,
        reason: '⚠️ 以前这里是**裸 await** ⇒ ⇒ 异常一路甩给调用方 ⇒ ⇒ '
            '调用方（startMessageMode）**没有** try/catch ⇒ ⇒ ⇒ 整个「退出陪伴」'
            '被顶掉 ⇒ ⇒ 现在**不许**甩',
      );
      expect(
        await parts.notifier.closeVideoConversation(),
        isFalse,
        reason: '还相机失败 ⇒ ⇒ 返回值要说真话',
      );
    });
  });

  group('❸ 上一段那已经不成立的旧错 ⇒ ⇒ 收走', () {
    test('视频那一档是关的 ⇒ ⇒ 再进陪伴 ⇒ ⇒ 旧错**收走**', () async {
      final parts = _build(openStatus: VideoCollectorOpenStatus.cameraBusy);
      addTearDown(parts.notifier.dispose);

      await parts.notifier.toggleCamera();
      expect(
        parts.notifier.state.errorMessage,
        isNotNull,
        reason: '相机被占着 ⇒ ⇒ 那一格说真话',
      );
      expect(parts.notifier.state.videoState, VideoState.off);

      await parts.notifier.startMessageMode();
      await parts.notifier.startConversationMode();

      expect(
        parts.notifier.state.errorMessage,
        isNull,
        reason: '★ 视频那一档**已经关了** ⇒ ⇒ 那句「相机不可用」**已经不成立**'
            '⇒ ⇒ 留着 ⇒ ⇒ 界面说了一个**已经不成立的失败**（说假话那一族）',
      );
    });

    test('视频那一档**还开着** ⇒ ⇒ 那句错**现在**还成立 ⇒ ⇒ **不许**清', () async {
      final parts = _build(pusherFails: true);
      addTearDown(parts.notifier.dispose);

      await parts.notifier.toggleCamera();
      await parts.pusher.pushOnce();
      expect(parts.notifier.state.videoState, VideoState.on);
      expect(parts.notifier.state.errorMessage, isNotNull);

      await parts.notifier.startConversationMode();

      expect(
        parts.notifier.state.errorMessage,
        isNotNull,
        reason: '视频**还开着** ⇒ ⇒ 那句失败**现在**还成立 ⇒ ⇒ 不许被清掉',
      );
    });
  });

  group('❹ 失败文案走 l10n（不许硬编码英文）', () {
    test('麦克风权限被拒 ⇒ ⇒ 走 l10n 键', () {
      final String src = File(
        'lib/providers/chat_provider.dart',
      ).readAsStringSync();
      expect(
        src.contains("'Microphone permission denied'"),
        isFalse,
        reason: '⚠️ 这一句以前是**硬编码英文** ⇒ ⇒ 中文界面下顶部那条红横幅冒的'
            '是英文 ⇒ ⇒ 违反本仓既有规矩「说真话也要说对语言的真话」',
      );
      expect(
        src.contains('currentL10n().micPermissionDenied'),
        isTrue,
        reason: '要走 l10n',
      );
    });

    test('新加的三条键在**两个语言面**都在', () {
      for (final String p in <String>[
        'lib/l10n/app_zh.arb',
        'lib/l10n/app_en.arb',
      ]) {
        final String src = File(p).readAsStringSync();
        expect(src.contains('"micPermissionDenied"'), isTrue, reason: p);
        expect(
          src.contains('"companionModeCameraReleaseFailed"'),
          isTrue,
          reason: p,
        );
        expect(src.contains('"companionModeExitFailed"'), isTrue, reason: p);
      }
    });
  });

  group('❺ 两条退出入口走「那一份」', () {
    test('共享的退出入口在 ＋ 两条入口都调它', () {
      expect(
        File('lib/widgets/chat/companion_mode_exit.dart').existsSync(),
        isTrue,
        reason: '退出陪伴必须**一份实现**（以前两条入口各写各的 ⇒ ⇒ 一边 await '
            '一边不 await ⇒ ⇒ 失败那一声谁也没接住）',
      );
      final String bar = File(
        'lib/widgets/chat/long_conversation_bar.dart',
      ).readAsStringSync();
      final String entry = File(
        'lib/widgets/chat/companion_mode_entry.dart',
      ).readAsStringSync();
      expect(bar.contains('exitCompanionMode(ref)'), isTrue);
      expect(entry.contains('exitCompanionMode(ref)'), isTrue);
      expect(
        bar.contains('.startMessageMode()'),
        isFalse,
        reason: '陪伴条上那枚键盘钮不许再自己调 startMessageMode',
      );
      expect(
        entry.contains('.startMessageMode()'),
        isFalse,
        reason: '右上角那枚头像不许再自己调 startMessageMode',
      );
    });

    test('失败要递到**聊天那条的横幅**（陪伴条拆了 ⇒ ⇒ 写那儿＝没写）', () {
      final String chat = File(
        'lib/providers/chat_provider.dart',
      ).readAsStringSync();
      expect(
        chat.contains('void reportFailure('),
        isTrue,
        reason: '退出陪伴失败那一格要有一句「递到横幅」的缝',
      );
      final String exit = File(
        'lib/widgets/chat/companion_mode_exit.dart',
      ).readAsStringSync();
      expect(
        exit.contains('reportFailure('),
        isTrue,
        reason: '共享入口要真的把失败递出去（不许静默）',
      );
    });
  });
}
