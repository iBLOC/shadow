import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/chat_turn_control.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';

import 'agui_fakes.dart';

/// 「停止 / 排队 / 打断」那一族的判据 —— 钉的是**行为**，不是「跑过就算」。
///
/// ⚠️ **为什么这族要单独钉**：用户逐字提的那几件事以前**一件都不成立**：
/// · 长按消息的「撤销」在生成期间是**写死的空操作**
///   （`undoMessage` 第一行 `if (state.isLoading) return;`）⇒ ⇒ 点了没反应；
/// · 等待期间**整个输入条被禁**⇒ ⇒ 连字都打不了 ⇒ ⇒ 发下一条更是没门；
/// · 没有**终止按钮**⇒ ⇒ 想停只能杀进程；
/// · 没有**队列**⇒ ⇒ 「排队」与「打断」两族语义不存在。
///
/// ⇒ ⇒ 这一族钉四件事：**真终止**（这一发真的断了）、**进队列**
/// （不是静默丢）、**打断**（先取消再发）、**停止后自动发队首**。
///
/// ⚠️ **为什么那些「开跑」的消息不 await**：`_submit` 会**等那一轮跑完**
/// （生产里界面是 fire-and-forget ⇒ ⇒ 用户不等）⇒ ⇒ 判据里 await 就会
/// 吊死（`holdOpen` 那一轮永远不结束）⇒ ⇒ 判据改成「发出去 ＋ 等一小
/// 会」⇒ ⇒ 量的是**行为**（取消了没有／发出去了没有），不是「等它跑完」。
void main() {
  ChatNotifier notifierWith(FakeAguiBrain brain) {
    return ChatNotifier(
      MockTts(),
      // ⚠️ **同一个假的大脑** ⇒ ⇒ 「取消」那一跳（`ag-ui:cancel`）也走它
      // ⇒ ⇒ 那一格才量得到「大脑真的被叫停了」。
      ToolMockClient(client: brain),
      aguiHttpClient: brain,
    );
  }

  group('停止：那一轮真的停了', () {
    test('⚠️ 停止 ⇒ ⇒ 大脑的取消端点被调了 ＋ 那一发真的断了 ＋ 灯灭了', () async {
      // ⚠️ `holdOpen` ⇒ ⇒ 这一轮**一直开着** ⇒ ⇒ 「正在飞」那一格成立
      // ⇒ ⇒ 否则这一轮秒完 ⇒ ⇒ 「停止」根本没机会按。
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('说到一半')],
        ],
        holdOpen: true,
      );
      final ChatNotifier notifier = notifierWith(brain);

      unawaited(notifier.generateResponse('帮我写个总结'));
      // ⚠️ **等它真的开跑**（第一条 delta 到了才算「在飞」）。
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(notifier.state.isLoading, isTrue, reason: '这一轮应当在飞');

      await notifier.stopCurrentTurn();
      await Future<void>.delayed(const Duration(milliseconds: 120));

      expect(
        brain.cancelCalls,
        1,
        reason: '停止 ⇒ ⇒ 必须叫大脑取消（它要落库）',
      );
      expect(
        brain.streamCancelled,
        isTrue,
        reason: '那一发必须**真的断了**（停在界面上的不算 ⇒ ⇒ 那一格看这里）',
      );
      expect(
        notifier.state.isLoading,
        isFalse,
        reason: '停止之后「正在回复」的灯必须灭（否则指示灯说假话）',
      );
    });

    test('⚠️ 被停的半截回复 ⇒ ⇒ **标出来**（界面不许说它跑完了）', () async {
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('说到一半')],
        ],
        holdOpen: true,
      );
      final ChatNotifier notifier = notifierWith(brain);

      unawaited(notifier.generateResponse('帮我写个总结'));
      await Future<void>.delayed(const Duration(milliseconds: 80));
      await notifier.stopCurrentTurn();
      await Future<void>.delayed(const Duration(milliseconds: 150));

      // ⚠️ **凡是带「说到一半」的助手气泡** ⇒ ⇒ 它必须是「已停止」。
      //
      // ⚠️ **为什么还要先断言「有那么一条」**：只判「凡是…都必须是」⇒ ⇒
      // **一条都没有的时候也绿** ⇒ ⇒ 那是**空过的判据** ⇒ ⇒
      // 「那一轮根本没收口」那一族缺陷会从它底下溜过去。
      final List<ChatMessageModel> halves = notifier.state.messages
          .where((ChatMessageModel m) =>
              m.role == ChatRole.assistant && m.content.contains('说到一半'))
          .toList();
      expect(
        halves,
        isNotEmpty,
        reason: '被停的那一轮要**留下半截**（用户看得见它）',
      );
      for (final ChatMessageModel m in halves) {
        expect(
          m.stopped,
          isTrue,
          reason: '被停的半截回复必须**标出来** ⇒ ⇒ 否则界面会让人以为它跑完了',
        );
      }
    });

    test('⚠️ 正常跑完的那一轮 ⇒ ⇒ **不许**被标成「已停止」', () async {
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('说完了'), aguiFinished()],
        ],
      );
      final ChatNotifier notifier = notifierWith(brain);

      await notifier.generateResponse('帮我写个总结');

      expect(
        notifier.state.messages.any((ChatMessageModel m) => m.stopped),
        isFalse,
        reason: '正常跑完 ⇒ ⇒ 不许标「已停止」⇒ ⇒ 否则每一轮都像被停过',
      );
    });
  });

  group('等待期再发一条', () {
    test('⚠️ 排队模式 ⇒ ⇒ 进队列（**不是**静默丢掉）', () async {
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('第一句')],
        ],
        holdOpen: true,
      );
      final ChatNotifier notifier = notifierWith(brain);

      unawaited(notifier.generateResponse('第一句'));
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(notifier.state.isLoading, isTrue);

      // ⚠️ **等待期再发一条** ⇒ ⇒ 以前这里是**静默丢**
      // （`if (state.isLoading) return;`）⇒ ⇒ 用户按了发送**什么都不发生**。
      await notifier.generateResponse('第二句');

      expect(
        notifier.state.pendingQueue.length,
        1,
        reason: '等待期再发 ⇒ ⇒ 必须**进队列** ⇒ ⇒ 不许静默丢',
      );
      expect(
        notifier.state.pendingQueue.first.text,
        '第二句',
        reason: '队列里那一格就是用户按发送的那句',
      );
      expect(
        brain.roundCount,
        1,
        reason: '排队 ⇒ ⇒ 第二句还不该发出去',
      );

      await notifier.stopCurrentTurn();
      await Future<void>.delayed(const Duration(milliseconds: 120));
    });

    test('⚠️ 打断模式 ⇒ ⇒ 先取消当前轮 ＋ 再发新消息（队列不动）', () async {
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('第一句')],
        ],
        holdOpen: true,
      );
      final ChatNotifier notifier = notifierWith(brain);
      notifier.changeSendMode(ChatSendMode.interrupt);

      unawaited(notifier.generateResponse('第一句'));
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(notifier.state.isLoading, isTrue);

      unawaited(notifier.generateResponse('插话的那句'));
      await Future<void>.delayed(const Duration(milliseconds: 200));

      expect(
        brain.cancelCalls,
        1,
        reason: '打断 ⇒ ⇒ 必须先取消当前轮（它要落库 ⇒ ⇒ 模型接得上上一句）',
      );
      expect(
        brain.roundCount,
        2,
        reason: '打断 ⇒ ⇒ 取消完成之后**新消息才发** ⇒ ⇒ 不许两轮并发',
      );
    });

    test('⚠️ 停止之后 ⇒ ⇒ 队首**自动发**（用户 2026-11-26 裁定）', () async {
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('第一句')],
        ],
        holdOpen: true,
      );
      final ChatNotifier notifier = notifierWith(brain);

      unawaited(notifier.generateResponse('第一句'));
      await Future<void>.delayed(const Duration(milliseconds: 80));
      await notifier.generateResponse('排队的第二句');
      expect(notifier.state.pendingQueue.length, 1);

      await notifier.stopCurrentTurn();
      // ⚠️ **等那一轮真的收口**（队列是在收口那一刻才发队首的）。
      await Future<void>.delayed(const Duration(milliseconds: 250));

      expect(
        brain.roundCount,
        2,
        reason: '停止之后 ⇒ ⇒ 队首**自动发**（否则那句话永远发不出去）',
      );
    });

    test('⚠️ 队列里那条「立即发送」⇒ ⇒ 推入打断（取消当前轮 → 先发它）', () async {
      final FakeAguiBrain brain = FakeAguiBrain(
        rounds: <List<String>>[
          <String>[aguiText('第一句')],
        ],
        holdOpen: true,
      );
      final ChatNotifier notifier = notifierWith(brain);

      unawaited(notifier.generateResponse('第一句'));
      await Future<void>.delayed(const Duration(milliseconds: 80));
      await notifier.generateResponse('要插队的那句');
      final String queuedId = notifier.state.pendingQueue.first.id;

      unawaited(notifier.promoteQueued(queuedId));
      await Future<void>.delayed(const Duration(milliseconds: 250));

      expect(
        brain.cancelCalls,
        1,
        reason: '「立即发送」⇒ ⇒ 必须先取消当前轮（推入打断）',
      );
      expect(
        brain.roundCount,
        2,
        reason: '「立即发送」⇒ ⇒ 取消完成之后**它才发**',
      );
      expect(
        notifier.state.pendingQueue.length,
        0,
        reason: '被推入打断的那一条已经发出去了 ⇒ ⇒ 不该还在队列里',
      );
    });
  });
}
