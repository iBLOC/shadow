import 'package:flutter/material.dart';

/// **错误出口** —— 「一次失败怎么呈现给用户」的那**一个**出口。
///
/// ## 这一层为什么存在
///
/// ⚠️ 病根不在某一次调用，而在**渲染方式** —— 2026-12-23 实读：移动端的
///    失败提示有 11 类形态，其中最大的一类是 Material `SnackBar`
///    （**从屏幕底部升起** ＋ 4 秒自走）⇒ ⇒ 用户逐字：「这个错误弹窗从
///    下方弹出这个交互太差」。
/// ⚠️ 而**统一入口本来就在**（`ErrorReporter.notify` ／ `notifyMessenger`，
///    28 个调用点）⇒ ⇒ 只是它渲染的那两行**逐字是** `showSnackBar`
///    ⇒ ⇒ 「从下方升起」这条病根**长在统一入口自己身上**。
///
/// ⇒ ⇒ 这一层把「呈现」从「记」里剥出来：**记**还是 `ErrorReporter` 的活，
///    **呈现**归这里 ⇒ ⇒ 两者不再互相顶牛。
///
/// ## 这一层是**薄抽象**（将来换实现只改一个文件）
///
/// ⚠️ 底层是 astryx_ui 的 toast 家族（见 `widgets/error_toast_host.dart`）
///    ⇒ ⇒ 但**业务代码只认 [ErrorExit]** ⇒ ⇒ 将来那一族换了控件
///    （或者我们改用别的库），**只改那一个文件**。
///
/// ## 装上之前 ⇒ ⇒ 失败不许丢
///
/// ⚠️ 宿主挂在 App 根部 ⇒ ⇒ **启动那一段**（`runApp` 之前）的失败还没有
///    宿主 ⇒ ⇒ 这里**先暂存** ⇒ ⇒ 宿主装上那一刻**排空**
///    ⇒ ⇒ 「失败长得像成功」的那一族少了一个来源。
enum ErrorExitKind {
  /// **失败** —— 用户必须看见、并且能处置 ⇒ ⇒ 驻留 ＋ 可关。
  error,

  /// **中性／成功** —— 只是「确认一下」⇒ ⇒ 会自己走。
  notice,
}

/// 一条要呈现的消息。
@immutable
class ErrorExitRequest {
  const ErrorExitRequest({
    required this.message,
    this.kind = ErrorExitKind.error,
  });

  /// 给用户看的那句话。
  final String message;

  /// 这一条是**失败**还是**确认**。
  final ErrorExitKind kind;
}

/// **后端** —— 「呈现」这件事的落地方式（astryx toast 是其中一种）。
abstract class ErrorExitBackend {
  void show(ErrorExitRequest request);
}

/// **错误出口** —— 全站一个。
class ErrorExit {
  ErrorExit._();

  static ErrorExitBackend? _backend;

  /// **装上之前的那些** —— 宿主装好就排空。
  static final List<ErrorExitRequest> _pending = <ErrorExitRequest>[];

  /// **暂存上限** —— 满了丢最旧的（新的更相关）。
  static const int pendingLimit = 20;

  /// **宿主装上了没有**。
  static bool get isInstalled => _backend != null;

  /// **暂存了几条**（测试读数用）。
  @visibleForTesting
  static int get pendingCount => _pending.length;

  /// **装宿主** —— 装上那一刻把暂存的那些排空。
  static void install(ErrorExitBackend backend) {
    _backend = backend;
    _flush();
  }

  /// **卸宿主** —— 只卸**自己那一个**（别把后装的卸掉）。
  static void uninstall(ErrorExitBackend backend) {
    if (identical(_backend, backend)) _backend = null;
  }

  /// **呈现一条消息** —— 全站唯一的「弹给用户看」入口。
  ///
  /// ## 两条路：宿主在 ⇒ ⇒ 新出口；宿主不在 ⇒ ⇒ **退路**
  ///
  /// ⚠️ **为什么要有退路** —— 「宿主没装」只发生在两种树上：单测，
  ///    与**没挂宿主**的那种复用页面 ⇒ ⇒ 那两种树上若什么都不弹 ⇒ ⇒
  ///    「失败长得像成功」又回来了 ⇒ ⇒ 退路是旧的 Material `SnackBar`
  ///    （**不静默**）⇒ ⇒ 真机上（根部永远挂着宿主）走的一定是新出口。
  ///
  /// ⚠️ **退路用哪一个 messenger** —— 有 [messenger] 就用它；没有就用
  ///    [context] 里那个 ⇒ ⇒ 「await 之后再碰 context」那个坑因此不用
  ///    每个调用点自己躲（原来那些调用点**提前把 messenger 取好**正是
  ///    为躲这个坑 ⇒ ⇒ 这里沿用它）。
  static void show(
    String message, {
    ErrorExitKind kind = ErrorExitKind.error,
    BuildContext? context,
    ScaffoldMessengerState? messenger,
  }) {
    final text = message.trim();
    // ⚠️ **空消息不许弹** —— 空 toast 是噪音，不是信息。
    if (text.isEmpty) return;
    final request = ErrorExitRequest(message: text, kind: kind);
    final backend = _backend;
    if (backend != null) {
      try {
        backend.show(request);
      } catch (e) {
        // ⚠️ **呈现失败不许连坐 App** ⇒ ⇒ 落回控制台。
        debugPrint('[ErrorExit] 后端抛错：$e');
      }
      return;
    }
    // ⚠️ **宿主没装 ⇒ ⇒ 退路**（旧行为，不静默）。
    final fallback =
        messenger ??
        (context != null ? ScaffoldMessenger.maybeOf(context) : null);
    if (fallback != null) {
      fallback.showSnackBar(SnackBar(content: Text(text)));
      return;
    }
    // ⚠️ **连退路也没有** ⇒ ⇒ 先暂存 ⇒ ⇒ 宿主装上之后排空 ⇒ ⇒ 不丢。
    if (_pending.length >= pendingLimit) _pending.removeAt(0);
    _pending.add(request);
    debugPrint('[ErrorExit] 宿主未装 ⇒ ⇒ 暂存（${_pending.length} 条）：$text');
  }

  static void _flush() {
    if (_pending.isEmpty) return;
    final pending = List<ErrorExitRequest>.from(_pending);
    _pending.clear();
    for (final request in pending) {
      try {
        _backend?.show(request);
      } catch (e) {
        debugPrint('[ErrorExit] 排空时后端抛错：$e');
      }
    }
  }

  /// **全清**（测试用 —— 免得漏到别的用例里）。
  @visibleForTesting
  static void reset() {
    _backend = null;
    _pending.clear();
  }
}
