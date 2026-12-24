import 'dart:async';

import 'package:a2ui_core/a2ui_core.dart';
import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../asr_engine.dart';
import '../../generated/l10n/app_localizations.dart';
import '../../providers/a2ui_provider.dart';
import '../../providers/encephalon_provider.dart';
import '../../router/app_router.dart';
import '../../services/asr/asr_readiness.dart';
import '../../services/a2ui/local_notice_service.dart';
import '../../services/a2ui/notice_surface.dart';
import '../../tts_engine.dart';

/// **语音告警卡** —— 出声/转写失败时**用 A2UI 渲染**的那一块。
///
/// ## 为什么是 A2UI
///
/// ⚠️ **失败常常正是因为大脑不在**（「大脑没起来」「Android 内置 TTS 没
/// 初始化」⇒ ⇒ 那条路就是大脑）⇒ ⇒ 让大脑来画这条告警 ⇒ ⇒ **它自己出
/// 来** ⇒ ⇒ 「失败长得像成功」。⇒ ⇒ 客户端**自己当 agent** 产一块 A2UI
/// v1.0 的面（同一套官方协议 / 同一套目录 / 同一个官方渲染器）
/// ⇒ ⇒ 大脑在不在都画得出来。
///
/// ## 为什么不是「压在设备最上方的那条横幅」
///
/// ⚠️ 2026-12-04 用户逐字：「这个app告警在设备最上方 兼容性太差了」
/// ⇒ ⇒ 真机读数（平板 MIX4 同款）：那条横幅挂在 MaterialApp.builder 的
/// Column **顶上** ⇒ ⇒ **压在系统状态栏那一行上**（截图逐字可见：告警
/// 文字与时间/电量/信号叠在一起）⇒ ⇒ 状态栏不可读、系统栏与自绘栏打架。
/// ⇒ ⇒ 这一块现在**停在内容之下、系统导航栏之上**（见 [NoticeDock]）
/// ⇒ ⇒ 既不压状态栏，也不盖输入框。
///
/// ## 失败不许消失
///
/// ⚠️ A2UI 那一格若画不出来（协议层拒收）⇒ ⇒ **回落成纯文本**（同一条
/// 消息、同一批出口）⇒ ⇒ 但**不许装成功**（不许什么都不画）。
class VoiceNoticeCard extends ConsumerStatefulWidget {
  const VoiceNoticeCard({super.key, this.onNavigate});

  /// **快捷入口的出口**（可注入 ⇒ ⇒ 判据不必真跳路由 ⇒ ⇒ 也便于换导航栈）。
  ///
  /// ⚠️ 默认为**全局 [appRouter]** —— 这一块停在 Navigator **之上**
  /// ⇒ ⇒ 它在 Router 之上 ⇒ ⇒ context.go 找不到 Router
  /// ⇒ ⇒ 只能用那个顶层实例。
  final void Function(String route)? onNavigate;

  @override
  ConsumerState<VoiceNoticeCard> createState() => _VoiceNoticeCardState();
}

/// **这一条是哪一族**。
enum _NoticeKind {
  /// 出声失败（没播出来）。
  tts,

  /// 转写失败（没听清）。
  asr,

  /// 因为静音而跳过（**不是失败**）。
  skip,

  /// **降级出声**（2026-12-05）—— 配置的语音模型本机跑不动 ⇒ 回退系统
  /// 语音**出声了**。不是失败（有声音，不弹红条），也不是跳过（声音真
  /// 出来了）⇒ 第三种：「选了 A、跑了 B」要说清是谁、为什么。
  downgrade,
}

/// **一条通知的内容** —— 几行字 ＋ 几枚出口。
class _Notice {
  final List<String> lines;
  final List<NoticeAction> actions;

  const _Notice({required this.lines, required this.actions});
}

class _VoiceNoticeCardState extends ConsumerState<VoiceNoticeCard> {
  StreamSubscription<String>? _ttsSub;
  StreamSubscription<String>? _skipSub;
  StreamSubscription<String>? _downgradeSub;
  StreamSubscription<String>? _asrSub;

  /// **「刚才那条失败不算了」那条流** —— 配置变了 ⇒ ⇒ 屏上这一块自己收掉。
  StreamSubscription<int>? _asrInvalidSub;

  StreamSubscription<A2uiRendererAction>? _actionSub;

  /// 这一条是什么（null ⇒ 没有告警）。
  _NoticeKind? _kind;

  /// **没出声/没听清的原话**（不重包 ⇒ 处置完全不同）。
  String? _reason;

  /// 出声失败属于哪一族（决定给不给「去选模型」那一枚出口）。
  TtsFailureKind? _ttsKind;

  /// ASR 那一族的归因（决定给不给出口）。
  AsrFailureKind? _asrKind;

  /// **「这台大脑的 asr 档现在指向谁」** —— 出口的第三格。
  ///
  /// ⚠️ **读不到 ⇒ ⇒ null** ⇒ ⇒ 回落成「两个出口都指向那两页」
  /// ⇒ ⇒ 绝不给用户一个「跳过去没有那页」的出口。
  AsrReadiness? _asrReadiness;

  /// **l10n** —— 第一次 didChangeDependencies 时抓住（initState 里拿不到）。
  AppLocalizations? _l10n;

  /// **A2UI 画出来没有** —— false ⇒ 回落成纯文本（但**不许消失**）。
  bool _surfaceDrawn = false;

  @override
  void initState() {
    super.initState();
    // ⚠️ **补上已经发生的那一次** —— 这一块是后挂的 ⇒ ⇒ 之前的失败它没
    // 听见 ⇒ ⇒ 不补 ⇒ ⇒ 启动时那次失败永远看不见（真机：App 一起來就
    // 挂着那条告警 ⇒ ⇒ 就是这一格补的）。
    final ttsFailure = TtsEngine.lastFailure;
    final skip = TtsEngine.lastSkip;
    final downgrade = TtsEngine.lastDowngrade;
    final asrFailure = AsrEngine.lastFailure;
    if (ttsFailure != null) {
      _kind = _NoticeKind.tts;
      _reason = ttsFailure;
      _ttsKind = TtsEngine.lastFailureKind;
    } else if (skip != null) {
      _kind = _NoticeKind.skip;
      _reason = skip;
    } else if (downgrade != null) {
      _kind = _NoticeKind.downgrade;
      _reason = downgrade;
      _ttsKind = null;
    } else if (asrFailure != null) {
      _kind = _NoticeKind.asr;
      _reason = asrFailure;
      _asrKind = AsrEngine.lastFailureKind;
    }

    // ⚠️ **补读那条路径也要读判据** —— 卡片是**后挂**的 ⇒ ⇒ 它在
    // initState 里补上**已经发生**的那一次失败 ⇒ ⇒ 那一格若不读 ⇒ ⇒
    // 「还差哪一格」永远是空的 ⇒ ⇒ 出口**少了那一枚** ⇒ ⇒ 用户看到的出口
    // **不完整**（真机：App 启动时卡片补读旧失败就是这一格）。
    if (_kind == _NoticeKind.asr &&
        (_asrKind == AsrFailureKind.noEngineRegistered ||
            _asrKind == AsrFailureKind.modelNotRegistered)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _readAsrReadiness();
      });
    }

    _ttsSub = TtsEngine.failures.listen((reason) {
      if (!mounted) return;
      _kind = _NoticeKind.tts;
      _reason = reason;
      _ttsKind = TtsEngine.lastFailureKind;
      _asrKind = null;
      _asrReadiness = null;
      _publish();
    });

    // ⚠️ **「因为静音而跳过」单独一条流** —— 它**不是失败** ⇒ ⇒ 混进
    // 失败流 ⇒ ⇒ 用户会以为 TTS 坏了。
    _skipSub = TtsEngine.skips.listen((reason) {
      if (!mounted) return;
      _kind = _NoticeKind.skip;
      _reason = reason;
      _ttsKind = null;
      _asrKind = null;
      _asrReadiness = null;
      _publish();
    });

    // ⚠️⚠️ **「降级出声」单独一条流**（2026-12-05）—— 它**不是失败**
    // （有声音，不弹红条）也不是跳过（声音真出来了）⇒ 混进失败流 ⇒ ⇒
    // 用户以为 TTS 坏了；一声不吭 ⇒ ⇒ 用户把系统语音听成「配置生效了」。
    _downgradeSub = TtsEngine.downgrades.listen((reason) {
      if (!mounted) return;
      _kind = _NoticeKind.downgrade;
      _reason = reason;
      _ttsKind = null;
      _asrKind = null;
      _asrReadiness = null;
      _publish();
    });

    // ⚠️ **语音输入的失败也进同一块卡** —— 「听不清」和「没播出来」是同一
    // 件用户要处理的事（都不许静默）⇒ ⇒ 但**文案要分开**（原话不同）。
    _asrSub = AsrEngine.failures.listen((reason) {
      if (!mounted) return;
      _kind = _NoticeKind.asr;
      _reason = reason;
      _ttsKind = null;
      // ⚠️ **归因跟着失败一起到**（静态那一格在 add 之前就写好了
      // ⇒ ⇒ 这里读到的一定是这一条的归因）。
      _asrKind = AsrEngine.lastFailureKind;
      _publish();
      // ⚠️ **配置缺口那一族 ⇒ ⇒ 读一次「这台大脑的 asr 档指向谁」**
      // ⇒ ⇒ 出口才说得清「还差哪一格」。
      if (_asrKind == AsrFailureKind.noEngineRegistered ||
          _asrKind == AsrFailureKind.modelNotRegistered) {
        _readAsrReadiness();
      } else {
        _asrReadiness = null;
      }
    });

    // ⚠️ **「那条失败不再是当前事实」也进这条卡** —— 配置已经就绪了 ⇒ ⇒
    // 屏上那一块必须**自己收掉**（不许等下一次失败来盖住它 ⇒ ⇒ 用户会
    // 一直看着一条已经不成立的告警）。
    _asrInvalidSub = AsrEngine.invalidations.listen((_) {
      if (!mounted) return;
      // ⚠️ **只收「配置缺口族」那一类** —— 真失败族（HTTP 500 那种）不许
      // 因为旁边发生了一次作废就跟着消失 ⇒ ⇒ **不许把真错误一起吞掉**。
      if (_kind != _NoticeKind.asr) return;
      if (_asrKind != AsrFailureKind.noEngineRegistered &&
          _asrKind != AsrFailureKind.modelNotRegistered) {
        return;
      }
      _clearNotice();
    });

    // ⚠️ **A2UI 面里的按钮动作** —— 官方处理器把 action 解成
    // A2uiRendererAction，只从这一个回调出去 ⇒ ⇒ 不接 ⇒ 卡片上的按钮
    // 看得见、点了没反应（假按钮）。
    _actionSub = ref.read(localNoticeServiceProvider).actionStream.listen((
      action,
    ) {
      if (!mounted) return;
      final route = _routeFor(action.name);
      if (route == null) return;
      _go(route);
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final l10n = AppLocalizations.of(context);
    if (l10n == null || _l10n != null) return;
    _l10n = l10n;
    // ⚠️ **不许在 build 期 setState** ⇒ ⇒ 推到下一帧再画面。
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _publish();
    });
  }

  @override
  void dispose() {
    _ttsSub?.cancel();
    _skipSub?.cancel();
    _downgradeSub?.cancel();
    _asrSub?.cancel();
    _asrInvalidSub?.cancel();
    _actionSub?.cancel();
    super.dispose();
  }

  /// **把当前这一条画成一块 A2UI 面**。
  void _publish() {
    final l10n = _l10n;
    if (l10n == null || !mounted) return;
    final notice = _compose(l10n);
    if (notice == null) {
      setState(() => _surfaceDrawn = false);
      return;
    }
    final service = ref.read(localNoticeServiceProvider);
    final drawn = service.show(
      LocalNoticeService.voiceNoticeSurfaceId,
      buildNoticeSurface(
        surfaceId: LocalNoticeService.voiceNoticeSurfaceId,
        lines: notice.lines,
        actions: notice.actions,
      ),
    );
    setState(() => _surfaceDrawn = drawn);
  }

  /// **这一条要说的话 ＋ 给的出口**。
  _Notice? _compose(AppLocalizations l10n) {
    final reason = _reason;
    final kind = _kind;
    if (reason == null || reason.isEmpty || kind == null) return null;
    switch (kind) {
      case _NoticeKind.asr:
        return _Notice(
          lines: <String>[
            l10n.asrFailed(reason),
            // ⚠️ **还差哪一格** —— 判据读到了、且云腿没接上 ⇒ ⇒ 说清
            // 「指档」是前提 ⇒ ⇒ 不然用户加完供应商回来还是那个错。
            if (_needTierPick) l10n.asrTierNotSet,
          ],
          actions: _asrActions(l10n),
        );
      case _NoticeKind.skip:
        return _Notice(
          lines: <String>[l10n.ttsSkipped(reason)],
          actions: const <NoticeAction>[],
        );
      case _NoticeKind.tts:
        return _Notice(
          lines: <String>[l10n.ttsSpeakFailed(reason)],
          actions: _ttsActions(l10n),
        );
      case _NoticeKind.downgrade:
        return _Notice(
          lines: <String>[l10n.ttsDowngraded(reason)],
          // ⚠️ **「换一个跑得动的」就是真解**（voxcpm-0.5b 那一族）——
          // 降级永远给这一枚出口（不是配置缺口才给：配置了但装不下，
          // 换模型那一步就是用户接下来要做的）。
          actions: _ttsActions(l10n, includePickModel: true),
        );
    }
  }

  /// **ASR 那一族的出口** —— 只有**配置缺口**才给。
  ///
  /// ⚠️ **真失败族不给** —— 「转写失败（HTTP 500）」那种跳去添加模型
  /// **帮不上忙** ⇒ ⇒ 给了就是**假出口**。
  List<NoticeAction> _asrActions(AppLocalizations l10n) {
    if (!_showShortcuts) return const <NoticeAction>[];
    return <NoticeAction>[
      NoticeAction(
        name: actionCloudProviders,
        label: l10n.asrAddCloudProvider,
      ),
      NoticeAction(
        name: actionModelStore,
        label: l10n.asrDownloadLocalModel,
      ),
      // ⚠️ **云腿没接上 ⇒ ⇒ 多给一枚「指档」出口** —— 那一格（把 asr 档
      // 指到那枚云模型）做完，加供应商才有意义。
      if (_needTierPick)
        NoticeAction(
          name: actionCapabilityTiers,
          label: l10n.asrPickVoiceModel,
        ),
    ];
  }

  /// **出声失败那一族的出口**。
  ///
  /// ⚠️ **「语音设置」那一枚永远给** —— 出声失败无论哪一族，用户总得能
  /// 走到选引擎的地方（那不是假出口：那一页永远存在，且就是这一族该去
  /// 的地方）。
  /// ⚠️ **设备上没有可用的内置引擎 ⇒ ⇒ 那是配置缺口** ⇒ ⇒ 再给一枚
  /// 「去选语音合成模型」（那一枚才是真解）。
  /// ⚠️ **降级那一族永远给那一枚**（[includePickModel]）—— 配置了但本机
  /// 装不下 ⇒ 「换一个跑得动的」就是用户接下来要做的。
  List<NoticeAction> _ttsActions(
    AppLocalizations l10n, {
    bool includePickModel = false,
  }) {
    return <NoticeAction>[
      NoticeAction(
        name: actionVoiceSettings,
        label: l10n.voiceNoticeOpenSettings,
      ),
      if (includePickModel ||
          _ttsKind == TtsFailureKind.deviceEngineUnavailable)
        NoticeAction(
          name: actionCapabilityTiers,
          label: l10n.voiceNoticePickTtsModel,
        ),
    ];
  }

  /// **要不要给「去配置」的出口** —— 只有**配置缺口**那一族才给。
  bool get _showShortcuts =>
      _kind == _NoticeKind.asr &&
      (_asrKind == AsrFailureKind.noEngineRegistered ||
          _asrKind == AsrFailureKind.modelNotRegistered);

  /// **云腿没接上 ⇒ ⇒ 多给一枚「指档」出口**。
  bool get _needTierPick {
    final readiness = _asrReadiness;
    return _showShortcuts &&
        readiness != null &&
        !readiness.cloudExitCompletes;
  }

  /// **读一次「这台大脑的 asr 档指向谁」** —— 出口的第三格。
  ///
  /// ⚠️ **读不到 ⇒ ⇒ null** ⇒ ⇒ 横幅回落成「两个出口都指向那两页」
  /// ⇒ ⇒ 绝不给用户一个「跳过去没有那页」的出口。
  Future<void> _readAsrReadiness() async {
    try {
      final raw = await ref.read(encephalonClientProvider).readAsrReadiness();
      if (!mounted) return;
      setState(() {
        _asrReadiness =
            raw == null ? null : asrReadiness(raw.tierModelId, raw.cloudModelIds);
      });
      // ⚠️ **出口变了 ⇒ ⇒ 面要重画**（那一枚「指档」才出现）。
      _publish();
    } catch (_) {
      // ⚠️ **判不了 ≠ 没有** —— 读不到就说读不到。
      if (mounted) setState(() => _asrReadiness = null);
    }
  }

  /// **动作名 ⇒ 路由**（钮上的字是承诺，路由才是它兑现的地方）。
  static String? _routeFor(String actionName) {
    switch (actionName) {
      case actionCloudProviders:
        return AppRoutes.manageProviders;
      case actionModelStore:
        return AppRoutes.manageModels;
      case actionCapabilityTiers:
        return AppRoutes.manageAgents;
      case actionVoiceSettings:
        return AppRoutes.settings;
      default:
        return null;
    }
  }

  /// **跳到那个页面**，并把这一条收掉。
  void _go(String route) {
    final cb = widget.onNavigate;
    if (cb != null) {
      cb(route);
    } else {
      appRouter.go(route);
    }
    // ⚠️ **跳走了就把这一条收掉** —— 用户已经跟着出口去了新页 ⇒ ⇒ 这一条
    // 「去配置」的话**已经过期** ⇒ ⇒ 留着＝旧出口追着人跑。
    //
    // ⚠️ **连引擎那一格一起清**（同「手动关掉」）—— 不许下一次卡片重建
    // 又把它弹回来。
    _acknowledgeEngineState();
    if (mounted) {
      _clearNotice();
    }
  }

  /// **关掉这一条**（手动）。
  void _dismiss() {
    // ⚠️ **先记「用户看过了」再收界面** —— 引擎那一格的族别要看
    // `_kind`（收了就没了）。
    _acknowledgeEngineState();
    _clearNotice();
  }

  /// **把屏上这一块收掉**（清面 ＋ 清本地状态）。
  void _clearNotice() {
    ref
        .read(localNoticeServiceProvider)
        .clear(LocalNoticeService.voiceNoticeSurfaceId);
    if (!mounted) return;
    setState(() {
      _surfaceDrawn = false;
      _kind = null;
      _reason = null;
      _asrKind = null;
      _ttsKind = null;
    });
  }

  /// **「这一条用户已经看过了」** ⇒ ⇒ 引擎那一格也要记下来。
  ///
  /// ⚠️ **为什么必须记** —— 只收界面 ⇒ ⇒ 引擎那边还留着 ⇒ ⇒ 下一次卡片
  /// 重建（换页 / 冷启 / 路由变化）它**又自己回来** ⇒ ⇒ **「持续弹出」**
  /// ⇒ ⇒ 用户关不掉。
  ///
  /// ⚠️ **按族清，不是一锅端** —— 停泊区一次只显示一条 ⇒ ⇒ 其余各族可
  /// 能还压着一条**从没显示过**的 ⇒ ⇒ 顺手清掉 ⇒ ⇒ 那一条就永远不出
  /// 来了 ⇒ ⇒ **真失败不许被吞掉**。
  void _acknowledgeEngineState() {
    switch (_kind) {
      case _NoticeKind.asr:
        AsrEngine.clearFailure();
      case _NoticeKind.tts:
        TtsEngine.clearFailure();
      case _NoticeKind.skip:
        TtsEngine.clearSkip();
      case _NoticeKind.downgrade:
        TtsEngine.clearDowngrade();
      case null:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = _l10n;
    if (l10n == null) return const SizedBox.shrink();
    final notice = _compose(l10n);
    if (notice == null) return const SizedBox.shrink();
    final isDark = Theme.of(context).brightness == Brightness.dark;
    // ⚠️ **「静音跳过」用琥珀色**（中性）⇒ ⇒ 红色是「出事了」⇒ ⇒ 用户
    // 不会以为 TTS 坏了。
    final skip = _kind == _NoticeKind.skip;
    final bg = skip
        ? (isDark ? const Color(0xFF3A2F1D) : const Color(0xFFFFF3D6))
        : (isDark ? const Color(0xFF3A1D1D) : const Color(0xFFFFE5E5));
    final fg = skip
        ? (isDark ? const Color(0xFFFFD08A) : const Color(0xFF8A5A00))
        : (isDark ? const Color(0xFFFFB4AB) : const Color(0xFF93000A));
    final surface = ref
        .watch(localNoticeServiceProvider)
        .surfaceById(LocalNoticeService.voiceNoticeSurfaceId);
    // ⚠️ **A2UI 画出来了没有** —— 画不出来 ⇒ ⇒ 回落成纯文本（但**不许
    // 消失**）⇒ ⇒ 这一格不许装作成功。
    final drawn = _surfaceDrawn && surface != null;
    return Material(
      color: bg,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(_iconFor(_kind), size: 18, color: fg),
            const SizedBox(width: 8),
            Expanded(child: _body(notice, drawn ? surface : null)),
            IconButton(
              // ⚠️ **不许用 tooltip:** —— 这一块停在 Navigator **之上**
              // ⇒ ⇒ 子树里没有 Overlay 祖先 ⇒ ⇒ Tooltip 在 build 时就找
              // Overlay ⇒ ⇒ 一次出错＝整个 App 红屏（2026-11-20 真机砖机
              // 取证）⇒ ⇒ 只用 Semantics（读屏语义保留，悬浮气泡放弃）。
              icon: Semantics(
                label: MaterialLocalizations.of(context).closeButtonTooltip,
                child: Icon(Icons.close, size: 16, color: fg),
              ),
              onPressed: _dismiss,
              visualDensity: VisualDensity.compact,
            ),
          ],
        ),
      ),
    );
  }

  /// **这一族的图标**。
  IconData _iconFor(_NoticeKind? kind) {
    switch (kind) {
      case _NoticeKind.asr:
        return Icons.mic_off_outlined;
      case _NoticeKind.skip:
        return Icons.volume_mute_outlined;
      case _NoticeKind.tts:
        return Icons.volume_off_outlined;
      // ⚠️ **降级不是故障**（有声音）—— 不用 volume_off（那是在说「坏了」），
      // 用 swap（换了个引擎说话）。
      case _NoticeKind.downgrade:
        return Icons.swap_horizontal_circle_outlined;
      case null:
        return Icons.volume_off_outlined;
    }
  }

  /// **那一块面** —— A2UI 画出来了就画它；没画出来 ⇒ ⇒ **回落成纯文本**
  /// （同一条消息、同一批出口 ⇒ ⇒ 但**不许消失**）。
  Widget _body(_Notice notice, SurfaceModel<ComponentImplementation>? surface) {
    if (surface != null) {
      // ⚠️ **给这棵子树一个 Overlay 祖先** —— 官方 Button 在 props 校验不
      // 过时会包一层 Tooltip ⇒ ⇒ Tooltip 在 build 期就要找 Overlay ⇒ ⇒
      // 这一块停在 Navigator **之上** ⇒ ⇒ 没有 Overlay 祖先 ⇒ ⇒ 一次
      // 校验失败＝**整棵树 ErrorWidget**（2026-11-20 真机砖机取证）⇒ ⇒
      // 自己挂一个 ⇒ ⇒ 最坏情况降级成「一个气泡」，不是「整个 App 红屏」。
      final service = ref.read(localNoticeServiceProvider);
      return Overlay(
        initialEntries: <OverlayEntry>[
          OverlayEntry(
            // ⚠️ **这一条要能撑起 Overlay 的尺寸** —— 通知卡这一格的高度
            // 是由内容决定的（父级给的是**无上界**的约束）⇒ ⇒ 不许它撑
            // ⇒ ⇒ Overlay 会报「infinite constraints」⇒ ⇒ 整格画不出来。
            canSizeOverlay: true,
            builder: (context) {
              // ⚠️ **每次重建都现取当前那块面** —— Overlay 的 initialEntries
              // 只在第一次建 ⇒ ⇒ 入口里若闭包旧面 ⇒ ⇒ 面换了界面不换。
              final current = service.surfaceById(
                LocalNoticeService.voiceNoticeSurfaceId,
              );
              return current == null
                  ? const SizedBox.shrink()
                  : A2uiSurface(surface: current);
            },
          ),
        ],
      );
    }
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        for (final line in notice.lines)
          Text(line, style: TextStyle(color: scheme.onSurface, fontSize: 13)),
        for (final action in notice.actions)
          TextButton(
            onPressed: () {
              final route = _routeFor(action.name);
              if (route != null) _go(route);
            },
            style: TextButton.styleFrom(
              foregroundColor: scheme.error,
              padding: const EdgeInsets.symmetric(horizontal: 4),
              minimumSize: const Size(0, 28),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: Text(action.label, style: const TextStyle(fontSize: 12)),
          ),
      ],
    );
  }
}

/// **动作名** —— 界面层按它决定去哪儿。
const String actionCloudProviders = 'openCloudProviders';
const String actionModelStore = 'openModelStore';
const String actionCapabilityTiers = 'openCapabilityTiers';
const String actionVoiceSettings = 'openVoiceSettings';
