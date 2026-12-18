import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../services/encephalon/encephalon_mobile_provider.dart';
import 'startup_face.dart';

/// **大脑就绪门** —— 覆盖**每一个页面**的那道门（2026-11-23）。
///
/// ## 它是什么
///
/// App 一起来，嵌入式大脑要**十几秒**才起得来（抽 Flutter 资源 ＋ 加载
/// 150MB 的 `.so` ＋ boot 脑面）⇒ ⇒ 这一段里**每一个页面**的接口请求
/// 都在往一个没人监听的端口上打 ⇒ ⇒ 连接被拒 ⇒ ⇒ 页面上冒出一片红
/// ⇒ ⇒ **用户体验很差**（用户逐字：「大脑启动的 loading 应该覆盖每一个
/// 页面，在大脑启动前所有页面的接口请求都会报错，用户体验很差」）。
///
/// ⇒ ⇒ 所以门**不画在某个页面上**，而是**画在 App 根部**
/// （`main.dart` 的 `MaterialApp.router.builder`）⇒ ⇒ **每一个页面**
/// 都被它盖住 ⇒ ⇒ 而且——
///
/// ⚠️ **不是「盖住」，是「换掉」** —— 盖住的话，那些页面**照样会被构建**
/// ⇒ ⇒ 它们的 `initState` 照样跑 ⇒ ⇒ 请求**照样发出去** ⇒ ⇒ 只是被
/// 遮住了而已（**失败照样发生，只是不许你看** ⇒ ⇒ 那是骗人的）。
/// ⇒ ⇒ 门在就绪之前**根本不把 child 放进 widget 树**
/// ⇒ ⇒ 页面**没被构建** ⇒ ⇒ 请求**压根没发出去**。
///
/// ## 门开了那一下（2026-12-18）
///
/// 就绪 ⇒ ⇒ 页面**立刻**进树（请求不等动画），启动画面改成一层**退场层**
/// 盖在页面之上、淡出 [kStartupExitDuration] 才摘 —— 那一下它**不接事件**、
/// **对读屏隐身**、不画按钮、不换字。与桌面端 `AppInitializer` 是同一个交接。
/// 系统要求「减少动效」⇒ ⇒ 不演淡出，门一开就只剩页面。
///
/// ## 四态（不许只有一态）
///
/// · **启动中** ⇒ 彗星扫轨 ＋ 一句话（用户在等，得让他知道在等什么）；
/// · **正在停** ⇒ 同上，但说的是实话（「正在停止」）；
/// · **起不来** ⇒ 整圈**静止**读状态色 ＋ **原话说出来** ＋ 一个「重试」
///   （不装还在启动）；
/// · **用户喊停过** ⇒ 「**大脑已停止**」＋ 一个「启动大脑」
///   （**不许**一直转圈 —— 用户自己喊的停，转圈＝骗人）。
enum BrainStartupPhase {
  /// 大脑就绪 ⇒ ⇒ 放行。
  ready,

  /// 正在启动（或**还没开始启动**）⇒ ⇒ 转圈。
  starting,

  /// 正在停 ⇒ ⇒ 说实话。
  stopping,

  /// 起不来 ⇒ ⇒ 原话 ＋ 重试。
  failed,

  /// 用户喊停过 ⇒ ⇒ 说实话 ＋ 「启动大脑」。
  stoppedByUser,
}

/// **状态 → 门该画哪一态**（纯函数 ⇒ ⇒ 判据直接钉）。
///
/// ⚠️ **「还没开始启动」与「用户喊停过」都是 `stopped`** —— 分不清
/// ⇒ ⇒ 一种画成转圈、另一种也画成转圈 ⇒ ⇒ 用户喊停之后整个 App 卡在
/// 「启动中」⇒ ⇒ **界面在骗人**。分靠 `stoppedByUser` 那一格。
BrainStartupPhase brainStartupPhaseOf(EncephalonMobileState s) {
  switch (s.status) {
    case EncephalonMobileStatus.running:
      return BrainStartupPhase.ready;
    case EncephalonMobileStatus.error:
      return BrainStartupPhase.failed;
    case EncephalonMobileStatus.stopping:
      return BrainStartupPhase.stopping;
    case EncephalonMobileStatus.starting:
      return BrainStartupPhase.starting;
    case EncephalonMobileStatus.stopped:
      return s.stoppedByUser
          ? BrainStartupPhase.stoppedByUser
          : BrainStartupPhase.starting;
  }
}

/// 门要用的那一格（**含动作**）—— 状态 ＋ 原话 ＋ 「开始」的回调。
class BrainStartupGateState {
  final BrainStartupPhase phase;

  /// 起不来时**服务端/异常的原话** —— 不换成一句自己编的文案。
  final String? message;

  /// 「重试」／「启动大脑」按钮点的那个动作。
  final Future<void> Function() onStart;

  const BrainStartupGateState({
    required this.phase,
    required this.onStart,
    this.message,
  });
}

/// 门的那一格 —— **单独一个 provider**（判据可以覆写它）。
///
/// ⚠️ **为什么不直接 watch `encephalonMobileProvider`** —— 真 provider 的
/// 构造器**会去启动大脑**（`_init()` → `ensureStarted()`）⇒ ⇒ 判据环境里
/// 那是「起不来」⇒ ⇒ 假红 ⇒ ⇒ 而且它会拉起真的网络调用。
/// ⇒ ⇒ 单独开一个 provider ⇒ ⇒ 判据**只覆写这一个** ⇒ ⇒ 真 provider
/// **根本不会被构造**（production 路径照旧走真的）。
final brainStartupGateStateProvider = Provider<BrainStartupGateState>((ref) {
  final s = ref.watch(encephalonMobileProvider);
  final notifier = ref.read(encephalonMobileProvider.notifier);
  return BrainStartupGateState(
    phase: brainStartupPhaseOf(s),
    message: s.errorMessage,
    onStart: () async {
      // ⚠️ **用户喊停过 ⇒ ⇒ 点「启动大脑」＝ 用户明确要它跑起来**
      // ⇒ ⇒ 解除「用户主动停过」的标记（那是 `start()` 干的事）
      // ⇒ ⇒ **不许**用 `ensureStarted()`（它守着「用户喊停必须赢」那条规则
      // ⇒ ⇒ 会直接返回 false ⇒ ⇒ 按钮点了没反应）。
      if (s.status == EncephalonMobileStatus.stopped) {
        await notifier.start();
      } else {
        await notifier.ensureStarted();
      }
    },
  );
});

/// 退场层那两道开关的 key —— 判据拿它验「不接事件」「对读屏隐身」。
const Key kStartupFacePointerKey = ValueKey('brain-startup-face-pointer');
const Key kStartupFaceSemanticsKey = ValueKey('brain-startup-face-semantics');

/// **大脑就绪门** —— App 根部的那个换页开关。
class BrainStartupGate extends ConsumerStatefulWidget {
  final Widget child;

  const BrainStartupGate({super.key, required this.child});

  @override
  ConsumerState<BrainStartupGate> createState() => _BrainStartupGateState();
}

class _BrainStartupGateState extends ConsumerState<BrainStartupGate>
    with SingleTickerProviderStateMixin {
  /// 退场那一把尺 —— 门开了之后，脸盖在页面之上淡出的 320ms。
  late final AnimationController _exit = AnimationController(
    vsync: this,
    duration: kStartupExitDuration,
  );

  /// 门开了、脸还在淡出 —— 这一下页面已经在下面挂好了。
  bool _leaving = false;

  @override
  void dispose() {
    _exit.dispose();
    super.dispose();
  }

  /// 门「关 → 开」的那一下 ⇒ ⇒ 起退场。
  void _beginExit() {
    if (!mounted) return;
    // ⚠️ 系统要求「减少动效」⇒ ⇒ 不演淡出：门一开就只剩页面。
    if (MediaQuery.disableAnimationsOf(context)) return;
    _exit.stop();
    setState(() => _leaving = true);
    _exit.forward(from: 0).whenComplete(() {
      if (mounted && _leaving) setState(() => _leaving = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    // ⚠️ **只在「关 → 开」那一下起退场** —— 在 build 里起动画会撞上
    // 「build 期间不许 setState」，所以挂在监听上。
    ref.listen<BrainStartupGateState>(brainStartupGateStateProvider, (
      previous,
      next,
    ) {
      if (next.phase == BrainStartupPhase.ready) {
        if (previous?.phase != BrainStartupPhase.ready) _beginExit();
      } else if (_leaving) {
        // 退场还没走完门又关上了 ⇒ ⇒ 那张脸回去当整屏，不演了。
        _exit.stop();
        setState(() => _leaving = false);
      }
    });

    final gate = ref.watch(brainStartupGateStateProvider);
    final l10n = AppLocalizations.of(context)!;
    final animate = !MediaQuery.disableAnimationsOf(context);
    final open = gate.phase == BrainStartupPhase.ready;

    final (title, detail, detailIsRaw, tone, actionLabel) = _leaving
        // ⚠️ **退场那一下不换字** —— 「启动中」的脸淡走，不闪一句读不完的。
        ? (
            l10n.brainStartupStarting,
            l10n.brainStartupHint,
            false,
            StartupTone.working,
            null,
          )
        : switch (gate.phase) {
            BrainStartupPhase.starting => (
              l10n.brainStartupStarting,
              l10n.brainStartupHint,
              false,
              StartupTone.working,
              null,
            ),
            BrainStartupPhase.stopping => (
              l10n.brainStartupStopping,
              l10n.brainStartupHint,
              false,
              StartupTone.working,
              null,
            ),
            BrainStartupPhase.failed => (
              l10n.brainStartupFailed,
              gate.message ?? l10n.brainStartupUnknownError,
              true,
              StartupTone.broken,
              l10n.brainStartupRetry,
            ),
            BrainStartupPhase.stoppedByUser => (
              l10n.brainStartupStopped,
              l10n.brainStartupStoppedHint,
              false,
              StartupTone.halted,
              l10n.brainStartupStart,
            ),
            BrainStartupPhase.ready => (
              l10n.brainStartupStarting,
              l10n.brainStartupHint,
              false,
              StartupTone.working,
              null,
            ),
          };

    return Stack(
      fit: StackFit.expand,
      children: [
        // ⚠️ **就绪 ⇒ 把 child 放进树里** —— 页面这时候才被构建
        // ⇒ ⇒ 它的接口请求这时候才发出去。
        // ⚠️ 脸永远排在它**后面** ⇒ ⇒ 关 → 开那一下，脸那一格的 element
        // 原地不动（它的动效不会重演一遍入场）。
        // 门开着、也不在退场 ⇒ ⇒ **不留那张脸**。
        if (open) widget.child,
        if (!open || _leaving)
          Positioned.fill(
          child: IgnorePointer(
            key: kStartupFacePointerKey,
            // 退场层不接事件 ⇒ ⇒ 底下的页面立刻可以点。
            ignoring: _leaving,
            child: ExcludeSemantics(
              key: kStartupFaceSemanticsKey,
              // 退场层对读屏隐身 ⇒ ⇒ 读屏只念页面。
              excluding: _leaving,
              child: StartupFace(
                tone: tone,
                title: title,
                detail: detail,
                detailIsRaw: detailIsRaw,
                actionLabel: actionLabel,
                onAction: actionLabel == null ? null : () => gate.onStart(),
                animate: animate,
                exit: _leaving ? _exit : null,
              ),
            ),
          ),
        ),
      ],
    );
  }
}
