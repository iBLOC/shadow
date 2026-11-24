import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

import 'agui_fakes.dart';

/// 「大脑启动前发消息」那格判据（2026-11-20 用户逐字：「大脑启动前需要
/// 有一个 loading 不然用户发了消息就会报错」）。
///
/// 启动窗口里发的消息，就绪门会**等**大脑起来；等不到（超时／用户手动
/// 停着）⇒ 请求落到没人监听的端口 ⇒ connection refused。判据钉的是
/// **失败横幅的语义**：
/// - **大脑没在跑 ＋ 连接形状的失败** ⇒ 横幅点名真因（`errorBrainNotReady`，
///   「大脑还没就绪…」）——不是掩盖失败：横幅照样是失败，只是说清
///   用户能做的事（稍等再试）。
/// - **大脑在跑时的同样失败** ⇒ 原文照报（`errorGeneric`）——那才是
///   要修的东西，不许被友好文案盖掉。
void main() {
  /// 一个**保证没人监听**的端口：bind 一次随机口，拿到端口号立刻关掉。
  Future<String> closedPort() async {
    final server = await ServerSocket.bind('127.0.0.1', 0);
    final port = server.port;
    await server.close();
    return 'http://127.0.0.1:$port';
  }

  /// 等失败横幅落地（发送是异步的 ⇒ 轮询，不睡死等）。
  Future<void> waitForError(ChatNotifier notifier) async {
    for (var i = 0; i < 400; i++) {
      if (notifier.state.errorMessageL10nKey != null) return;
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }
    fail('2 秒内没等到失败横幅');
  }

  test('大脑没在跑 ＋ 连接失败 ⇒ 横幅点名真因（大脑还没就绪），不甩裸 Socket 错', () async {
    final notifier = ChatNotifier(
      MockTts(),
      TelencephalonClient(baseUrl: await closedPort()),
      // 大脑此刻**没在跑**（启动窗口／用户手动停）。
      brainRunningProvider: () => false,
    );

    await notifier.generateResponse('你好');
    await waitForError(notifier);

    expect(
      notifier.state.errorMessageL10nKey,
      ChatStateL10nKey.errorBrainNotReady,
      reason: '横幅必须落在「大脑还没就绪」那一档',
    );
    expect(
      notifier.state.errorMessage,
      isNot(contains('SocketException')),
      reason: '友好文案不许把裸的连接错误甩到用户脸上',
    );
    // 那条 system 气泡说**同一句**真话（界面可见的两处一致）。
    final last = notifier.state.messages.last;
    expect(last.role, ChatRole.system);
    expect(last.content, notifier.state.errorMessage);
  });

  test('孪生负控：大脑**在跑**时的连接失败 ⇒ 原文照报（不许被友好文案盖掉）', () async {
    final notifier = ChatNotifier(
      MockTts(),
      TelencephalonClient(baseUrl: await closedPort()),
      brainRunningProvider: () => true,
    );

    await notifier.generateResponse('你好');
    await waitForError(notifier);

    expect(
      notifier.state.errorMessageL10nKey,
      ChatStateL10nKey.errorGeneric,
      reason: '大脑在跑时的失败是真缺陷 ⇒ 必须报原文，不许归到「还没就绪」',
    );
    expect(notifier.state.errorMessage, contains('Error:'));
  });
}
