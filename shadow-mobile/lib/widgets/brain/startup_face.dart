import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_tokens.g.dart';
import '../brand/shadow_mark.dart';

/// 这张脸的「语气」—— 决定那一圈怎么动、读什么色。
enum StartupTone {
  /// 在干活（启动中／停止中）⇒ ⇒ 彗星扫轨 ＋ 光晕呼吸。
  working,

  /// 起不来 ⇒ ⇒ 整圈**静止**、读状态色（动＝在干活，静＝停了）。
  broken,

  /// 用户自己喊停的 ⇒ ⇒ 整圈静止、**中性色**（那不是故障，不拿红色吓人）。
  halted,
}

/// 退场过渡的时长 —— **与桌面端同一个数**
/// （`shadow-desktop/src/components/StartupScreen.tsx` 的 `STARTUP_EXIT_MS`＝320；
/// 判据钉着两端相等）。
const Duration kStartupExitDuration = Duration(milliseconds: 320);

/// 蚀标边长（逻辑像素）—— 与 Android 启动底图那份（`shadow_launch_mark.xml`，
/// 80dp）**同尺寸**（判据钉着）。
const double kStartupMarkSize = 80;

/// 舞台边长 ＝ 蚀标 80 ＋ 两侧各 32 的轨道余量。
const double kStartupStageSize = 144;

/// 光晕边长 ＝ 舞台 144 ＋ 两侧各 104。
const double kStartupHaloSize = 352;

/// 舞台中心相对视口正中的**上提量** —— Android 启动底图用
/// `android:bottom="112dp"` 表达同一个偏移（112 ＝ 2 × 56）⇒ ⇒ 两张必须同位，
/// 否则 Flutter 一接手蚀标会「跳」一下（判据钉着这两个数）。
const double kStartupStageLift = 56;

/// 字标那一行离视口正中的距离（舞台下沿再留 20）。
const double kStartupLockupOffset = 36;

/// 状态区离视口正中的距离。
const double kStartupPanelOffset = 72;

/// 彗星绕一圈的时长（与桌面端 `--startup-orbit-period` 同一个数）。
const Duration kStartupOrbitPeriod = Duration(milliseconds: 2600);

/// 光晕呼吸一轮的时长（与桌面端 `--startup-breathe-period` 同一个数）。
const Duration kStartupBreathePeriod = Duration(milliseconds: 5200);

/// 矮窗（横屏手机）⇒ ⇒ 整组居中、不留绝对位。
const double _tallEnough = 600;

/// 下面四个 key 是给判据拿读数用的（「在不在动」「退到哪了」）——
/// 产品代码不读它们。
const Key kStartupHaloOpacityKey = ValueKey('startup-halo-opacity');
const Key kStartupHaloScaleKey = ValueKey('startup-halo-scale');
const Key kStartupLockupKey = ValueKey('startup-lockup');
const Key kStartupExitFadeKey = ValueKey('startup-exit-fade');

/// 入场：每一行升起 480ms，按行错开（字标 → 状态句 → 提示 → 按钮）。
const Duration _rise = Duration(milliseconds: 480);
const List<int> _riseStaggerMs = [140, 240, 320, 400];
const Duration _entranceTotal = Duration(milliseconds: 900);

const Curve _riseCurve = Cubic(0.22, 1, 0.36, 1);
const Curve _exitCurve = Cubic(0.4, 0, 1, 1);

/// 呼吸的曲线 —— 0 → 1 → 0 一轮，两端都缓（等价于 CSS 的 ease-in-out 来回）。
class _BreathCurve extends Curve {
  const _BreathCurve();

  @override
  double transformInternal(double t) => 0.5 - 0.5 * math.cos(2 * math.pi * t);
}

/// **启动画面的那张脸** —— 只负责「把现在的状态画出来」。
///
/// ⚠️ 「门开没开」不在这里判 —— 那是 `BrainStartupGate` 的事。
///
/// 与桌面端 `StartupScreen.tsx` 是同一张脸、同一组取舍：
///
/// · **蚀标钉在视口正中偏上**，状态区的行数怎么变它都不挪；
/// · **蚀标不参与入场动画** —— Android 启动底图画的也是它，同一个位置、
///   同一个尺寸 ⇒ ⇒ Flutter 一接手，观者看不到「换了一张」；
///   入场只演「后来才出现的东西」（轨道／光晕／字标／状态区）；
/// · **动＝在干活，静＝停了** —— 只有 [StartupTone.working] 才转圈、才呼吸；
/// · **颜色一个都不在这里造** —— 轨道读 `outlineVariant`、彗星与光晕读
///   `primary`（主色是反色）、起不来那一圈读 `error`、蚀标的「光」读主题色。
///
/// ⚠️ 系统要求「减少动效」⇒ ⇒ [animate] 传 false ⇒ ⇒ **一张都不演**
/// （文字照换、按钮照点；退场那一下由门直接摘掉，不演淡出）。
class StartupFace extends StatefulWidget {
  const StartupFace({
    super.key,
    required this.tone,
    required this.title,
    this.detail,
    this.detailIsRaw = false,
    this.actionLabel,
    this.onAction,
    this.animate = true,
    this.exit,
  });

  final StartupTone tone;

  /// 状态句（「大脑启动中...」／「大脑起不来」...）。
  final String title;

  /// 状态句下面那一行 —— 提示语，或者**原话**（见 [detailIsRaw]）。
  final String? detail;

  /// 那一行是不是服务端／异常的**原话** ⇒ ⇒ 用等宽字体、读错误色。
  final bool detailIsRaw;

  /// 「重试」／「启动大脑」的文案；不传 ⇒ 不画那个按钮。
  final String? actionLabel;

  final VoidCallback? onAction;

  /// 系统有没有要求「减少动效」—— false ⇒ ⇒ 全静止。
  final bool animate;

  /// 退场进度（0 → 1）—— 门开了，页面已经在下面挂好，这一张盖在上面淡出。
  /// 传了它 ⇒ ⇒ 沿用在干活的脸、不画按钮。
  final Animation<double>? exit;

  @override
  State<StartupFace> createState() => _StartupFaceState();
}

class _StartupFaceState extends State<StartupFace>
    with TickerProviderStateMixin {
  late final AnimationController _entrance = AnimationController(
    vsync: this,
    duration: _entranceTotal,
  );
  late final AnimationController _orbit = AnimationController(
    vsync: this,
    duration: kStartupOrbitPeriod,
  );
  late final AnimationController _breathe = AnimationController(
    vsync: this,
    duration: kStartupBreathePeriod,
  );

  /// 入场：光晕 900ms、轨道 600ms 淡入。
  late final Animation<double> _haloIn = CurvedAnimation(
    parent: _entrance,
    curve: const Interval(0, 1, curve: Curves.easeOut),
  );
  late final Animation<double> _orbitIn = CurvedAnimation(
    parent: _entrance,
    curve: const Interval(0, 600 / 900, curve: Curves.easeOut),
  );

  /// 入场：字标与状态区按行错开升起。
  late final List<Animation<double>> _rises = [
    for (final delayMs in _riseStaggerMs)
      CurvedAnimation(
        parent: _entrance,
        curve: Interval(
          delayMs / _entranceTotal.inMilliseconds,
          (delayMs + _rise.inMilliseconds) / _entranceTotal.inMilliseconds,
          curve: _riseCurve,
        ),
      ),
  ];

  /// 呼吸：不透明度 0.55 ↔ 1、缩放 0.92 ↔ 1.06（两端都缓，见 [_BreathCurve]）。
  late final Animation<double> _breath =
      _breathe.drive(CurveTween(curve: const _BreathCurve()));
  late final Animation<double> _breatheOpacity =
      _breath.drive(Tween<double>(begin: 0.55, end: 1));
  late final Animation<double> _breatheScale =
      _breath.drive(Tween<double>(begin: 0.92, end: 1.06));

  /// 退场那一下的缓动进度（0 → 1）；没在退场 ⇒ ⇒ 不取它。
  late final Animation<double> _exitEased = widget.exit!.drive(
    CurveTween(curve: _exitCurve),
  );

  @override
  void initState() {
    super.initState();
    _sync();
  }

  @override
  void didUpdateWidget(StartupFace oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  @override
  void dispose() {
    _entrance.dispose();
    _orbit.dispose();
    _breathe.dispose();
    super.dispose();
  }

  /// 哪些动效该跑、哪些该停 —— 只有两个开关：系统减没减少动效、在不在干活。
  void _sync() {
    if (widget.animate) {
      if (_entrance.status == AnimationStatus.dismissed) _entrance.forward();
    } else {
      // ⚠️ 减少动效 ⇒ ⇒ 入场**一步到位**（不是停在 0 —— 那会是一张空屏）。
      _entrance.value = 1;
    }
    final working = widget.animate && widget.tone == StartupTone.working;
    if (working) {
      if (!_orbit.isAnimating) _orbit.repeat();
      if (!_breathe.isAnimating) _breathe.repeat();
    } else {
      _orbit.stop();
      _breathe.stop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = AppColors.primary;
    // 影是中性墨色：亮底近黑、暗底 zinc-600（与桌面端 `.shadow-mark` 同口径）。
    final ink = isDark
        ? AppTokens.textLightSecondary
        : AppTokens.textLightPrimary;

    final Widget face = ColoredBox(
      color: isDark ? AppColors.darkBackground : AppColors.lightBackground,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final height = constraints.maxHeight;
          final compact = !height.isFinite || height < _tallEnough;
          final pad = MediaQuery.paddingOf(context);
          final stage = _buildStage(
            scheme: scheme,
            moon: isDark ? accent : ink,
            crescent: isDark ? ink : accent,
          );
          final lockup = _buildLockup(l10n, scheme);
          if (compact) {
            return _buildCompact(stage, lockup);
          }
          final width = constraints.maxWidth;
          return Stack(
            children: [
              Positioned(
                left: (width - kStartupStageSize) / 2,
                top: height / 2 - kStartupStageLift - kStartupStageSize / 2,
                child: stage,
              ),
              Positioned(
                top: height / 2 + kStartupLockupOffset,
                left: 24 + pad.left,
                right: 24 + pad.right,
                child: Center(child: lockup),
              ),
              Positioned(
                top: height / 2 + kStartupPanelOffset,
                left: 24 + pad.left,
                right: 24 + pad.right,
                bottom: 0,
                child: SingleChildScrollView(
                  padding: EdgeInsets.only(bottom: pad.bottom + 24),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 144),
                    child: _buildPanel(scheme),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );

    final exit = widget.exit;
    if (exit == null) return face;
    // ⚠️ 退场：整层淡出，蚀标那一片轻轻放大一点（像光散开）—— 与桌面端同款。
    return FadeTransition(
      key: kStartupExitFadeKey,
      opacity: ReverseAnimation(_exitEased),
      child: face,
    );
  }

  /// 舞台：光晕（最底）＋ 轨道 ＋ 蚀标（最上；它自己不动）。
  Widget _buildStage({
    required ColorScheme scheme,
    required Color moon,
    required Color crescent,
  }) {
    final exit = widget.exit;
    final stillRing = switch (widget.tone) {
      StartupTone.working => null,
      StartupTone.broken => scheme.error.withValues(alpha: 0.6),
      StartupTone.halted => scheme.outline,
    };
    // ⚠️ **只有「在干活」才呼吸** —— 停了的那两圈是静止的、光压暗到 0.45；
    // 减少动效时在干活的脸也不呼吸（光停在原样，不是停在呼吸的半截）。
    final breathing =
        widget.animate && widget.tone == StartupTone.working;
    final still = widget.tone != StartupTone.working;

    final Widget halo = SizedBox.square(
      dimension: kStartupHaloSize,
      child: DecoratedBox(
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: RadialGradient(
            colors: [
              scheme.primary.withValues(alpha: 0.16),
              scheme.primary.withValues(alpha: 0.05),
              scheme.primary.withValues(alpha: 0),
            ],
            stops: const [0, 0.45, 0.72],
          ),
        ),
      ),
    );

    final Widget stage = SizedBox.square(
      dimension: kStartupStageSize,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // 光晕比舞台大一圈多 ⇒ ⇒ 让它「溢出」舞台（不裁）。
          OverflowBox(
            minWidth: 0,
            maxWidth: kStartupHaloSize,
            minHeight: 0,
            maxHeight: kStartupHaloSize,
            child: FadeTransition(
              key: kStartupHaloOpacityKey,
              opacity: breathing
                  ? _breatheOpacity
                  : AlwaysStoppedAnimation<double>(still ? 0.45 : 1),
              child: ScaleTransition(
                key: kStartupHaloScaleKey,
                scale: breathing
                    ? _breatheScale
                    : const AlwaysStoppedAnimation<double>(1),
                child: FadeTransition(opacity: _haloIn, child: halo),
              ),
            ),
          ),
          // 轨道：细线 ＋ 彗星 —— 入场时整圈淡入。
          FadeTransition(
            opacity: _orbitIn,
            child: AnimatedBuilder(
              animation: _orbit,
              builder: (context, child) => StartupOrbit(
                size: kStartupStageSize,
                progress: _orbit.value,
                track: scheme.outlineVariant,
                comet: scheme.primary,
                stillRing: stillRing,
              ),
            ),
          ),
          ShadowMark(size: kStartupMarkSize, moon: moon, crescent: crescent),
        ],
      ),
    );

    if (exit == null) return stage;
    return AnimatedBuilder(
      animation: _exitEased,
      builder: (context, child) => Transform.scale(
        scale: 1 + 0.06 * _exitEased.value,
        child: child,
      ),
      child: stage,
    );
  }

  Widget _buildLockup(AppLocalizations l10n, ColorScheme scheme) {
    final nameSize = 14.0;
    final tracking = nameSize * 0.42;
    return _rised(
      0,
      // 末字母后面多出来的那一个字距会把整行拽偏 ⇒ ⇒ 左边补回来。
      Padding(
        key: kStartupLockupKey,
        padding: EdgeInsets.only(left: tracking),
        child: ExcludeSemantics(
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                l10n.layoutBrandName.toUpperCase(),
                style: TextStyle(
                  fontSize: nameSize,
                  height: 20 / nameSize,
                  fontWeight: FontWeight.w600,
                  letterSpacing: tracking,
                  color: scheme.onSurface,
                ),
              ),
              const SizedBox(width: 12),
              Text(
                l10n.layoutBrandSubtitle,
                style: TextStyle(
                  fontSize: nameSize,
                  height: 20 / nameSize,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPanel(ColorScheme scheme) {
    final broken = widget.tone == StartupTone.broken;
    final ink = broken ? scheme.onErrorContainer : scheme.onSurface;
    final (icon, iconColor) = switch (widget.tone) {
      StartupTone.working => (null, null),
      StartupTone.broken => (Icons.error_outline, ink),
      StartupTone.halted => (Icons.power_settings_new, scheme.onSurfaceVariant),
    };
    final detail = widget.detail;
    final actionLabel = widget.actionLabel;

    final textWidth = BoxConstraints(maxWidth: 360);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // ⚠️ **live region** —— 状态句换了，读屏念得出「变了」。
        _rised(
          1,
          Semantics(
            liveRegion: true,
            label: widget.title,
            excludeSemantics: true,
            child: ConstrainedBox(
              constraints: textWidth,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 18, color: iconColor),
                    const SizedBox(width: 8),
                  ],
                  Flexible(
                    child: Text(
                      widget.title,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: ink,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        if (detail != null) ...[
          const SizedBox(height: 8),
          _rised(
            2,
            ConstrainedBox(
              constraints: textWidth,
              child: Text(
                detail,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12,
                  height: 1.5,
                  color: broken ? scheme.onErrorContainer : scheme.onSurfaceVariant,
                  fontFamily: widget.detailIsRaw ? 'monospace' : null,
                ),
              ),
            ),
          ),
        ],
        if (actionLabel != null && widget.onAction != null) ...[
          const SizedBox(height: 20),
          _rised(
            3,
            FilledButton(
              onPressed: widget.onAction,
              child: Text(actionLabel),
            ),
          ),
        ],
      ],
    );
  }

  /// 矮窗（横屏手机）：整组居中、可滚 —— 绝对位在 360dp 高的屏上会把按钮挤出屏。
  Widget _buildCompact(Widget stage, Widget lockup) {
    return SafeArea(
      child: LayoutBuilder(
        builder: (context, constraints) => SingleChildScrollView(
          padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 24),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: math.max(0, constraints.maxHeight - 48),
            ),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  stage,
                  const SizedBox(height: 20),
                  lockup,
                  const SizedBox(height: 12),
                  // 文字的行数会变 ⇒ ⇒ 高度先留够，蚀标不跟着挪。
                  ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 150),
                    child: _buildPanel(Theme.of(context).colorScheme),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// 入场：这一行从下面 8dp 处升起、同时淡入；减少动效 ⇒ ⇒ 原样返回。
  Widget _rised(int index, Widget child) {
    if (!widget.animate) return child;
    final rise = _rises[index];
    return FadeTransition(
      opacity: rise,
      child: AnimatedBuilder(
        animation: rise,
        builder: (context, child) => Transform.translate(
          offset: Offset(0, 8 * (1 - rise.value)),
          child: child,
        ),
        child: child,
      ),
    );
  }
}

/// 轨道 —— 一圈细线（[track]）＋ 一颗扫过的彗星（[comet]，转圈本体）。
///
/// [stillRing] 传了色 ⇒ ⇒ 不画彗星，画一圈**静止**的整圈（起不来／喊停过）。
class StartupOrbit extends StatelessWidget {
  const StartupOrbit({
    super.key,
    required this.size,
    required this.progress,
    required this.track,
    required this.comet,
    this.stillRing,
  });

  final double size;

  /// 彗星绕到哪儿了（0 → 1 一圈）—— 判据拿它判「在不在动」。
  final double progress;

  final Color track;
  final Color comet;
  final Color? stillRing;

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: CustomPaint(
        size: Size.square(size),
        painter: _OrbitPainter(
          progress: progress,
          track: track,
          comet: comet,
          stillRing: stillRing,
        ),
      ),
    );
  }
}

class _OrbitPainter extends CustomPainter {
  const _OrbitPainter({
    required this.progress,
    required this.track,
    required this.comet,
    this.stillRing,
  });

  final double progress;
  final Color track;
  final Color comet;
  final Color? stillRing;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = size.shortestSide / 2;
    final stroke = Paint()
      ..isAntiAlias = true
      ..style = PaintingStyle.stroke;

    final still = stillRing;
    if (still != null) {
      canvas.drawCircle(center, radius - 1, stroke..color = still..strokeWidth = 2);
      return;
    }

    canvas.drawCircle(center, radius - 0.5, stroke..color = track..strokeWidth = 1);

    // 彗星＝转圈本体：亮的那头是「头」，往后渐隐的那段是「尾」。
    canvas.save();
    canvas.translate(center.dx, center.dy);
    canvas.rotate(progress * 2 * math.pi);
    // ⚠️ 「透明」要用彗星自己的色相（alpha 0）—— 用纯黑透明会渐出一圈灰边。
    final tail = comet.withValues(alpha: 0);
    canvas.drawCircle(
      Offset.zero,
      radius - 1,
      stroke
        ..strokeWidth = 2
        ..shader = SweepGradient(
          startAngle: 0,
          endAngle: 2 * math.pi,
          colors: [tail, tail, comet, tail],
          stops: const [0, 0.58, 0.94, 1],
        ).createShader(Rect.fromCircle(center: Offset.zero, radius: radius)),
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_OrbitPainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.track != track ||
      oldDelegate.comet != comet ||
      oldDelegate.stillRing != stillRing;
}
