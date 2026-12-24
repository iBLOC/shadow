import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/widgets.dart';

import '../services/error_exit.dart';
import '../theme/astryx_bridge.dart';

/// **astryx 版的后端** —— 把一条消息翻译成 astryx 的 toast。
///
/// ## 为什么是 astryx 而不是 shadcn
///
/// ⚠️ 2026-12-23 实读（vendored `third_party/astryx_ui`）：
///    · `lib/src/components/overlay/toast.dart` 有**完整的一族** ——
///      `AstryxToast`（`type: neutral|error`）／`AstryxToastController`
///      （自带排队）／`AstryxToastScope`／`AstryxToastHost`；
///    · `AstryxToastHost` 用的是 **Overlay-free 的 `Stack`**
///      （源码注释原文「Uses an `Overlay`-free `Stack`」）⇒ ⇒ **不需要
///      Navigator／Scaffold** ⇒ ⇒ 可以挂在 App 根部；
///    · 关闭按钮是 `AstryxIconButton`（`action/icon_button.dart`）⇒ ⇒ 它的
///      `tooltip` 参数**没传** ⇒ ⇒ 不走 `AstryxTooltip`／
///      `AstryxAnchoredOverlay` ⇒ ⇒ **整张卡片没有 Overlay 依赖**
///      （这正是「没有 Overlay 祖先的子树里用 Tooltip 会让整棵 App 红屏」
///      那条坑的同一个门）。
/// ⇒ ⇒ 用户 2026-12-23 11:4x 拍板「移动端与桌面端风格同步是核心需求」
///    ⇒ ⇒ 桌面端 React 侧是 `@astryxdesign/core` ⇒ ⇒ 移动端就用**同一个**
///    astryx 的这一族（数值层本来就已经共用仓根 `design-tokens.json`）。
///
/// ## 三条语义（位置／驻留／连点）都在这里
///
/// ❶ **位置** —— `AstryxToastPosition.bottomEnd`（**右下角**）⇒ ⇒ 不是
///    「屏幕底部居中横幅」⇒ ⇒ 与桌面端 toast 惯例一致。
/// ❷ **驻留** —— 失败用 `Duration.zero` ⇒ ⇒ **不自动走**（失败不许被时间
///    悄悄收走）｜中性／成功用 3 秒 ⇒ ⇒ 它只是「确认一下」。
/// ❸ **可关** —— `dismissible: true` ⇒ ⇒ 有关闭按钮 ＋ 侧滑。
class AstryxToastErrorExitBackend implements ErrorExitBackend {
  AstryxToastErrorExitBackend(this.controller) {
    controller.addListener(_reconcile);
  }

  final AstryxToastController controller;

  /// **可见上限** —— astryx 内建（`AstryxToastController` 默认也是 5）。
  static const int maxVisible = 5;

  /// **待显示上限** —— 超出就丢**最旧**的那条 ⇒ ⇒ 最新的失败永远排得到。
  static const int maxPending = 10;

  /// **失败停多久** —— `Duration.zero` ＝ 不自动走。
  static const Duration errorStay = Duration.zero;

  /// **中性／成功停多久** —— 确认类，会自己走。
  static const Duration noticeStay = Duration(seconds: 3);

  final List<_Queued> _queued = <_Queued>[];

  /// **正在排队的条数**（＝ 还没轮到显示的）。
  @visibleForTesting
  int get pendingCount => _queued.where((e) => !e.seen).length;

  /// **一共推出去几条**（可见 ＋ 排队）。
  @visibleForTesting
  int get outstandingCount => _queued.length;

  /// **还排着的那几条的消息**（测试读数用 —— 「最新那条还在队列里」）。
  @visibleForTesting
  List<String> get outstandingMessages =>
      _queued.map((e) => e.toast.message).toList();

  bool _reconciling = false;

  @override
  void show(ErrorExitRequest request) {
    final toast = AstryxToast(
      message: request.message,
      type: request.kind == ErrorExitKind.error
          ? AstryxToastType.error
          : AstryxToastType.neutral,
      duration: request.kind == ErrorExitKind.error ? errorStay : noticeStay,
      dismissible: true,
    );
    // ⚠️ astryx 的控制器**自己排队**（超出可见上限的排在后面等）
    // ⇒ ⇒ 它给的句柄就是「关掉这一条」。
    final handle = controller.show(toast);
    _queued.add(_Queued(toast: toast, handle: handle));
    _reconcile();
  }

  /// **对账** —— 谁可见、谁被关了、排队的有几条。
  void _reconcile() {
    if (_reconciling) return;
    _reconciling = true;
    try {
      _sync();
    } finally {
      _reconciling = false;
    }
  }

  void _sync() {
    var visible = controller.visible.toSet();
    // ❶ **销掉已经被关掉的** —— 曾经可见过、现在不见了 ⇒ ⇒ 用户关掉了它。
    _queued.removeWhere((e) => e.seen && !visible.contains(e.toast));
    // ❷ **标出此刻可见的**。
    for (final e in _queued) {
      if (visible.contains(e.toast)) e.seen = true;
    }
    // ❸ **待显示超上限 ⇒ ⇒ 丢最旧的那条** ⇒ ⇒ 最新的永远排得到。
    final pending = _queued.where((e) => !e.seen).toList();
    while (pending.length > maxPending) {
      final victim = pending.removeAt(0);
      victim.handle();
      _queued.remove(victim);
    }
    // ❹ 丢掉之后可见集变了 ⇒ ⇒ 再标一次。
    visible = controller.visible.toSet();
    for (final e in _queued) {
      if (visible.contains(e.toast)) e.seen = true;
    }
  }

  void dispose() {
    controller.removeListener(_reconcile);
    _queued.clear();
  }
}

/// 一条已经推给 astryx 的消息 ＋ 它的「关掉」句柄。
class _Queued {
  _Queued({required this.toast, required this.handle});

  final AstryxToast toast;
  final VoidCallback handle;

  /// **可见过没有** —— 可见过、现在不见了 ⇒ ⇒ 被关了。
  bool seen = false;
}

/// **全局错误出口宿主** —— 挂在 App 根部（见 `main.dart`）。
///
/// ⚠️ **挂在根部是有讲究的** —— 它必须在 **astryx 主题作用域之内**
///    （否则 toast 没有主题、没有本地化）⇒ ⇒ 所以它自己带
///    `ShadowAstryxScope`（连同同一个 toast 控制器一起交给它）。
///
/// ⚠️ **根部那一层没有 Overlay 祖先** —— `MaterialApp.builder` 在
///    Navigator 之上 ⇒ ⇒ Material `SnackBar` 在那儿**活不了**（它依赖
///    当前页的 Scaffold）⇒ ⇒ 正好解释了「错误提示有时根本不弹」。
///    而 astryx 的 toast 宿主是 **Overlay-free Stack** ⇒ ⇒ 它才敢挂这儿。
class ErrorToastHost extends StatefulWidget {
  const ErrorToastHost({
    super.key,
    required this.accentSeed,
    required this.child,
  });

  final Color accentSeed;
  final Widget child;

  @override
  State<ErrorToastHost> createState() => _ErrorToastHostState();
}

class _ErrorToastHostState extends State<ErrorToastHost> {
  late final AstryxToastController _controller;
  late final AstryxToastErrorExitBackend _backend;

  @override
  void initState() {
    super.initState();
    _controller = AstryxToastController(
      maxVisible: AstryxToastErrorExitBackend.maxVisible,
    );
    _backend = AstryxToastErrorExitBackend(_controller);
    // ⚠️ **装宿主** ⇒ ⇒ 这一刻把「装之前攒下的那些失败」排空。
    ErrorExit.install(_backend);
  }

  @override
  void dispose() {
    ErrorExit.uninstall(_backend);
    _backend.dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ShadowAstryxScope(
      accentSeed: widget.accentSeed,
      // ⚠️ **同一个控制器** ⇒ ⇒ 全站只有一套 toast（作用域里的
      // `AstryxToastScope.of(context)` 与我们的后端指向同一个）。
      toastController: _controller,
      // ⚠️ **右下角** —— 不是「底部居中横幅」。
      toastPosition: AstryxToastPosition.bottomEnd,
      child: widget.child,
    );
  }
}
