import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/proactive_delivery.dart';
import 'package:shadow_mobile/services/reminder_inbox.dart';

/// 一条通知（**按类型拼**）—— 与大脑那张收件箱的形状对齐。
ReminderNotification note({
  String id = 'p-1',
  String type = 'Proactive',
  String message = '「写文档」已完成。',
  String taskTitle = '写文档',
}) {
  return ReminderNotification(
    id: id,
    taskId: 'task-$id',
    taskTitle: taskTitle,
    type: type,
    message: message,
  );
}

/// **注入的投递面** —— 判据能看见「送到哪儿了」「送到了没有」。
class _Recorder {
  final List<String> appended = <String>[];
  final List<String> notified = <String>[];
  bool appendOk = true;
  bool notifyOk = true;
  bool appendThrows = false;
  bool notifyThrows = false;

  ProactiveDeliveryPorts ports() {
    return ProactiveDeliveryPorts(
      appendToConversation: (text) {
        if (appendThrows) throw StateError('会话内那一路炸了');
        if (!appendOk) return false;
        appended.add(text);
        return true;
      },
      notify: (text) async {
        if (notifyThrows) throw StateError('常驻通知那一路炸了');
        if (!notifyOk) return false;
        notified.add(text);
        return true;
      },
      notificationText: (body) => '主动消息：$body',
    );
  }
}

void main() {
  group('类型分流', () {
    test('只认主动消息那一族', () {
      expect(isProactiveNotification(note(type: 'Proactive')), isTrue);
      expect(isProactiveNotification(note(type: 'Reminder')), isFalse);
      expect(isProactiveNotification(note(type: 'Overdue')), isFalse);
      expect(isProactiveNotification(note(type: '')), isFalse);
    });

    test('主动消息走自己那条路，普通提醒走既有那条', () async {
      final proactiveCalls = <String>[];
      final reminderCalls = <String>[];

      await deliverNotification(
        note(id: 'a', type: 'Proactive'),
        deliverProactive: (n) async {
          proactiveCalls.add(n.id);
          return true;
        },
        deliverReminder: (n) async {
          reminderCalls.add(n.id);
          return true;
        },
      );
      expect(proactiveCalls, ['a']);
      expect(reminderCalls, isEmpty);

      await deliverNotification(
        note(id: 'b', type: 'Reminder'),
        deliverProactive: (n) async {
          proactiveCalls.add(n.id);
          return true;
        },
        deliverReminder: (n) async {
          reminderCalls.add(n.id);
          return true;
        },
      );
      expect(proactiveCalls, ['a']);
      expect(reminderCalls, ['b']);
    });
  });

  group('两件都要（会话内 ＋ 常驻通知）', () {
    test('两条路都走', () async {
      final rec = _Recorder();
      final ok = await ProactiveDelivery(ports: rec.ports()).deliver(note());

      expect(ok, isTrue);
      expect(rec.appended, ['「写文档」已完成。']);
      expect(rec.notified, ['主动消息：「写文档」已完成。']);
    });

    test('正文空 ⇒ 退回任务标题', () async {
      final rec = _Recorder();
      final ok = await ProactiveDelivery(ports: rec.ports())
          .deliver(note(message: '   ', taskTitle: '写文档'));

      expect(ok, isTrue);
      expect(rec.appended, ['写文档']);
    });

    test('两样都没有 ⇒ 送不出去（不确认）', () async {
      final rec = _Recorder();
      final ok = await ProactiveDelivery(ports: rec.ports())
          .deliver(note(message: '   ', taskTitle: '   '));

      expect(ok, isFalse);
      expect(rec.appended, isEmpty);
      expect(rec.notified, isEmpty);
    });
  });

  group('ack 语义（对齐桌面端：真的送到用户眼前才算数）', () {
    test('会话内那件送到 ⇒ 就算送到（常驻通知那一件没送到也认）', () async {
      final rec = _Recorder()..notifyOk = false;
      final ok = await ProactiveDelivery(ports: rec.ports()).deliver(note());

      expect(ok, isTrue);
      expect(rec.appended.length, 1);
    });

    test('常驻通知那件送到 ⇒ 就算送到（会话内那件没送到也认）', () async {
      final rec = _Recorder()..appendOk = false;
      final ok = await ProactiveDelivery(ports: rec.ports()).deliver(note());

      expect(ok, isTrue);
      expect(rec.notified.length, 1);
    });

    test('两件都没送到 ⇒ 不确认（那条留在大脑的待办里）', () async {
      final rec = _Recorder()
        ..appendOk = false
        ..notifyOk = false;
      final ok = await ProactiveDelivery(ports: rec.ports()).deliver(note());

      expect(ok, isFalse);
    });

    test('一路抛异常 ⇒ 不炸，另一路仍算数', () async {
      final rec = _Recorder()..appendThrows = true;
      final ok = await ProactiveDelivery(ports: rec.ports()).deliver(note());

      expect(ok, isTrue);
      expect(rec.notified.length, 1);
    });

    test('常驻通知那一路抛异常 ⇒ 会话内那一路仍算数', () async {
      final rec = _Recorder()..notifyThrows = true;
      final ok = await ProactiveDelivery(ports: rec.ports()).deliver(note());

      expect(ok, isTrue);
      expect(rec.appended.length, 1);
    });
  });

  group('重复投递（ack 失败 ⇒ 脑仓那一条还在待办里）', () {
    test('同一个 id 不落两次气泡，但这一轮仍算送到', () async {
      final rec = _Recorder();
      final delivery = ProactiveDelivery(ports: rec.ports());

      expect(await delivery.deliver(note(id: 'p-1')), isTrue);
      expect(await delivery.deliver(note(id: 'p-1')), isTrue);

      expect(rec.appended.length, 1, reason: '同一个 id 不许落两次气泡');
      expect(rec.notified.length, 2, reason: '常驻通知那一路是幂等的，允许重发');
    });

    test('没有 id 的那条不参与去重（否则第二条会被误吞）', () async {
      final rec = _Recorder();
      final delivery = ProactiveDelivery(ports: rec.ports());

      expect(await delivery.deliver(note(id: '')), isTrue);
      expect(await delivery.deliver(note(id: '')), isTrue);

      expect(rec.appended.length, 2);
    });
  });

  group('l10n 那一格（文案入库，不许在 Dart 里硬写）', () {
    test('两个语种都有「主动消息」那几个键', () async {
      for (final path in const [
        'lib/l10n/app_zh.arb',
        'lib/l10n/app_en.arb',
      ]) {
        final arb =
            jsonDecode(await File(path).readAsString()) as Map<String, dynamic>;
        expect(arb.containsKey('proactiveTitle'), isTrue, reason: path);
        expect(arb.containsKey('proactiveNotificationText'), isTrue, reason: path);
      }
    });

    test('投递面那几格不许把中文文案写死在 Dart 里', () async {
      final files = const [
        'lib/services/proactive_delivery.dart',
        'lib/widgets/chat_bubble.dart',
        'lib/widgets/chat/local_chat_view.dart',
        'lib/providers/chat_provider.dart',
        'lib/main.dart',
      ];
      // ⚠️ **日志行不是「文案」** —— 日志面板里的中文是仓里既有惯例
      //   （`reminder_inbox.dart` 那几行也是）⇒ ⇒ 先把 `log.x('…')` 那几处
      //   整段摘掉（单行／多行都摘）⇒ ⇒ 剩下的是真正给用户看的那一面。
      final logCall = RegExp(
        r'''_log\.\w+\(\s*('[^']*'|"[^"]*")\s*,?\s*\)''',
        multiLine: true,
      );
      for (final path in files) {
        final source = (await File(path).readAsString())
            .replaceAll(logCall, '');
        for (final line in source.split('\n')) {
          // ⚠️ **注释里可以写中文**（那是给人看的）⇒ ⇒ 先把行注释摘掉
          //   ⇒ ⇒ 这一格只判「**代码里**有没有硬写的中文文案」。
          final code = line.contains('//') ? line.split('//').first : line;
          expect(
            code,
            isNot(contains('主动消息')),
            reason: '$path 里把中文文案写死了（要进 arb）',
          );
        }
      }
    });
  });
}
