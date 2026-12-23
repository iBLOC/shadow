import 'package:logging/logging.dart';

import 'reminder_inbox.dart';

final _log = Logger('ProactiveDelivery');

/// 大脑那面「主动消息」的**类型字面量**。
///
/// ⚠️ 与脑仓 `NotificationType::Proactive` 对齐 ⇒ ⇒ 与桌面端
/// `shadow-desktop/src/lib/proactiveInbox.ts` 里的
/// `PROACTIVE_NOTIFICATION_TYPE` **逐字同口径** ⇒ ⇒ 两端认的是同一种东西。
const String proactiveNotificationType = 'Proactive';

/// 这一条是不是「主动消息」。
///
/// ⚠️ **只认类型** —— 不看标题、不看正文 ⇒ ⇒ 客户端**不判**「该不该说」
/// （那是前额叶评估器的活）⇒ ⇒ 一条到了客户端 ⇒ ⇒ 前额叶已经判过「值得说」。
bool isProactiveNotification(ReminderNotification n) =>
    n.type.trim() == proactiveNotificationType;

/// 「主动消息」的**投递面**要用的那些口（**注入** ⇒ ⇒ 单测不碰通知通道、
/// 不碰 provider ⇒ ⇒ 判的是「送没送到用户眼前」这一格）。
class ProactiveDeliveryPorts {
  /// **会话内呈现** —— 返回 `true` ＝ 真落进对话流了。
  final bool Function(String text) appendToConversation;

  /// **常驻通知** —— 返回 `true` ＝ 真发出去了（参数是**通知正文**）。
  final Future<bool> Function(String text) notify;

  /// **通知正文**（l10n 套出来的）—— 「主动消息：<正文>」。
  final String Function(String body) notificationText;

  const ProactiveDeliveryPorts({
    required this.appendToConversation,
    required this.notify,
    required this.notificationText,
  });
}

/// 「主动消息」的**投递面** —— 移动端这一族。
///
/// ## 为什么是「**两件都要**」
///
/// 用户 2026-12-23 13:4x 逐字拍板：「两件都要」⇒ ⇒ **会话内那条**与
/// **常驻通知**都得出（手机上一个是聊天流、一个是通知栏 ⇒ ⇒ 两面都看得见）。
///
/// ⚠️ 桌面端那一份当时是「二选一」（窗口可见 ⇒ 会话内／窗口藏着 ⇒ 系统通知）
/// ⇒ ⇒ 那是**桌面端**那一刀（G6）的事 ⇒ ⇒ **本刀不动桌面端**。
///
/// ## ⚠️ ack 语义（对齐桌面端「真的送到用户眼前才算数」）
///
/// - **两件里有一件送到** ⇒ ⇒ 确认（ack）⇒ ⇒ 那条不再留在大脑的待办里；
/// - **两件都没送到** ⇒ ⇒ **不确认** ⇒ ⇒ 那条留在待办里 ⇒ ⇒ 下一轮再来。
///
/// ⚠️ **绝不确认掉一条用户没看到的消息**（失败长得像成功那一族）。
class ProactiveDelivery {
  ProactiveDelivery({required this.ports});

  final ProactiveDeliveryPorts ports;

  /// **已经落进对话流**的那几条（按通知 id）—— 防重复落气泡。
  ///
  /// ⚠️ **为什么需要它**：ack 失败（网络抖一下）⇒ ⇒ 脑仓那一条还在待办里
  /// ⇒ ⇒ 下一轮又拿到它 ⇒ ⇒ 不去重就是**同一个气泡落两次**（用户看得见
  /// 「影为什么把同一句话说了两遍」⇒ ⇒ 那比不送达更难看）。
  ///
  /// ⚠️ **只记「会话内那一路」** —— 常驻通知那一路是**幂等**的（改同一条
  /// 通知的正文）⇒ ⇒ 重复发没有副作用 ⇒ ⇒ 不必记。
  final Set<String> _inConversation = <String>{};

  /// 送到用户眼前 —— **只做投递，不做判断**。
  Future<bool> deliver(ReminderNotification n) async {
    final body = n.message.trim().isNotEmpty
        ? n.message.trim()
        : n.taskTitle.trim();
    // ⚠️ **没有正文 ⇒ ⇒ 送不出去** ⇒ ⇒ 不 ack（下一轮再来）。
    if (body.isEmpty) return false;

    var inConversation = false;
    var notified = false;

    // ⚠️ **第一件：会话内呈现** —— 插进**当前对话流**（桌面端同一条口径：
    //   桌面端 `appendProactiveToConversation` 也是往当前会话里插一条）。
    try {
      if (n.id.isEmpty || !_inConversation.contains(n.id)) {
        inConversation = ports.appendToConversation(body);
        if (inConversation && n.id.isNotEmpty) _inConversation.add(n.id);
      } else {
        // ⚠️ **上一轮已经落过了** ⇒ ⇒ 这一条**算送到了**（用户看得见）
        //   ⇒ ⇒ 这一轮只补常驻通知那一路。
        inConversation = true;
      }
    } catch (e) {
      _log.warning('主动消息落进对话流失败: $e');
    }

    // ⚠️ **第二件：常驻通知** —— 系统通知栏那一面。
    //
    // ⚠️ **常驻服务没开 ⇒ ⇒ 这一路送不出去**（与既有提醒路径同一条：
    //   `BackgroundRunService.showReminder` 送不出去就返回 false）
    //   ⇒ ⇒ 但**会话内那一路仍然算数** ⇒ ⇒ 照「两件里有一件送到就 ack」。
    try {
      notified = await ports.notify(ports.notificationText(body));
    } catch (e) {
      _log.warning('主动消息常驻通知失败: $e');
    }

    // ⚠️ **常驻那一路没送到、但会话内那一路送到了** ⇒ ⇒ 如实留一条读数
    //   （常驻服务没开是**常见**情形 ⇒ ⇒ 这一条不能没有痕迹）。
    if (!notified && inConversation) {
      _log.info(
        '主动消息：常驻通知那一路没送到（常驻服务没开？）⇒ ⇒ 会话内那一路已送达 ⇒ ⇒ 这一条仍按「送到」确认',
      );
    }

    // ⚠️ **两件里有一件送到就确认** —— 都送不出去 ⇒ ⇒ 留在大脑的待办里。
    return inConversation || notified;
  }
}

/// 按通知**类型**分流 —— 「主动消息」走自己的呈现路径，普通提醒走既有那条。
///
/// ⚠️ **客户端不判「该不该说」** —— 走到这里说明前额叶**评估通过**了
/// ⇒ ⇒ 客户端只管「送到用户眼前」（与桌面端 `App.tsx` 那个分支同一条口径）。
Future<bool> deliverNotification(
  ReminderNotification n, {
  required Future<bool> Function(ReminderNotification n) deliverProactive,
  required Future<bool> Function(ReminderNotification n) deliverReminder,
}) async {
  if (isProactiveNotification(n)) {
    return deliverProactive(n);
  }
  return deliverReminder(n);
}
