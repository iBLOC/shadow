import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../asr_engine.dart';
import '../generated/l10n/app_localizations.dart';
import '../providers/telencephalon_provider.dart';
import '../services/asr/asr_readiness.dart';
import '../router/app_router.dart';
import '../theme/app_tokens.g.dart';
import '../tts_engine.dart';

/// **全局「没出声」横幅** —— 出声失败时，**任何页面**都看得见。
///
/// ## 为什么挂在 App 根部，而不是在对话页弹 SnackBar
///
/// - 出声**不止**发生在对话页（本地会话里点语音消息也会出声）⇒ ⇒
///   SnackBar 依赖**当前页有 Scaffold** ⇒ ⇒ 在别的页面失败就弹不出来
///   ⇒ ⇒ 那还是「失败长得像成功」。
/// - 失败是**用户要处理的事**（没配默认 TTS 模型 / 上游炸了 / 设备没有
///   内置 TTS 引擎）⇒ ⇒ **不自动消失** ⇒ ⇒ 等用户自己关掉。
/// - 真相源仍是 [TtsEngine.lastFailure] —— 关掉横幅**不等于**问题解决。
class TtsErrorBanner extends ConsumerStatefulWidget {
  const TtsErrorBanner({super.key, this.onNavigate});

  /// **快捷入口的出口**（可注入 ⇒ ⇒ 判据不必真跳路由 ⇒ ⇒ 也便于换导航栈）。
  ///
  /// ⚠️ 默认为**全局 [appRouter]** —— 横幅挂在 `MaterialApp.builder` 里
  /// ⇒ ⇒ 它在 Router **之上** ⇒ ⇒ `context.go` 找不到 Router
  /// ⇒ ⇒ 只能用那个顶层实例。
  final void Function(String route)? onNavigate;

  @override
  ConsumerState<TtsErrorBanner> createState() => _TtsErrorBannerState();
}

class _TtsErrorBannerState extends ConsumerState<TtsErrorBanner> {
  StreamSubscription<String>? _sub;
  StreamSubscription<String>? _asrSub;
  StreamSubscription<String>? _skipSub;
  String? _reason;

  /// **这一条是「配置缺口」还是「真失败」** ⇒ ⇒ 决定要不要给
  /// 「去添加模型／去添加云供应商」那两个入口。
  ///
  /// ⚠️ **只有配置缺口才给入口** —— 「转写失败（HTTP 500）」那种
  /// ⇒ ⇒ 跳去添加模型**帮不上忙** ⇒ ⇒ 给了就是**假出口**。
  AsrFailureKind? _asrKind;

  /// **「这台大脑的 asr 档现在指向谁」** —— 出口的第三格。
  ///
  /// ⚠️ **读不到 ⇒ ⇒ `null`** ⇒ ⇒ 横幅回落成「两个出口都指向那两页」
  /// ⇒ ⇒ 绝不给用户一个「跳过去没有那页」的出口。
  ///
  /// ⚠️ 与桌面端 `tts_error_banner` 对面那份 **逐字同源**（同一个判据源、
  /// 同一个「读不到就回落」口径）。
  AsrReadiness? _asrReadiness;

  /// 这一条是**听不清**（ASR）还是**没播出来**（TTS）⇒ ⇒ 文案不一样。
  bool _isAsr = false;

  /// 这一条是「**因为静音而跳过**」⇒ ⇒ **不是失败**（红色那一套是给
  /// 失败／ASR 的）⇒ ⇒ 另配色、另文案。
  bool _isSkip = false;

  @override
  void initState() {
    super.initState();
    // ⚠️ 补上**当前**已有的错误（横幅是后挂的 ⇒ 之前的失败它没听见）。
    _reason = TtsEngine.lastFailure ?? TtsEngine.lastSkip ?? AsrEngine.lastFailure;
    _isAsr = TtsEngine.lastFailure == null &&
        TtsEngine.lastSkip == null &&
        AsrEngine.lastFailure != null;
    _isSkip = TtsEngine.lastFailure == null && TtsEngine.lastSkip != null;
    _asrKind = _isAsr ? AsrEngine.lastFailureKind : null;
    // ⚠️⚠️ **补读那条路径也要读判据** —— 横幅是**后挂**的 ⇒ ⇒ 它在
    // initState 里补上**已经发生**的那一次失败 ⇒ ⇒ 那一格若不读 ⇒ ⇒
    // 「还差哪一格」永远是空的 ⇒ ⇒ 出口**少了那一枚** ⇒ ⇒ 用户看到的
    // 出口**不完整**（真机：App 启动时横幅补读旧失败就是这一格）。
    if (_isAsr &&
        (_asrKind == AsrFailureKind.noEngineRegistered ||
            _asrKind == AsrFailureKind.modelNotRegistered)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _readAsrReadiness();
      });
    }
    _sub = TtsEngine.failures.listen((reason) {
      if (!mounted) return;
      setState(() {
        _reason = reason;
        _isAsr = false;
        _isSkip = false;
        _asrKind = null;
      });
    });
    // ⚠️ **「因为静音而跳过」单独一条流** —— 它**不是失败** ⇒ ⇒ 混进
    // 失败流 ⇒ ⇒ 用户会以为 TTS 坏了。
    _skipSub = TtsEngine.skips.listen((reason) {
      if (!mounted) return;
      setState(() {
        _reason = reason;
        _isSkip = true;
        _isAsr = false;
        _asrKind = null;
      });
    });
    // ⚠️ **语音输入的失败也进同一块横幅** —— 「听不清」和「没播出来」是同一
    // 件用户要处理的事（都不许静默）⇒ ⇒ 但**文案要分开**（原话不同）。
    _asrSub = AsrEngine.failures.listen((reason) {
      if (!mounted) return;
      final kind = AsrEngine.lastFailureKind;
      setState(() {
        _reason = reason;
        _isAsr = true;
        // ⚠️ **归因跟着失败一起到**（静态那一格在 add 之前就写好了
        // ⇒ ⇒ 这里读到的一定是**这一条**的归因）。
        _asrKind = kind;
      });
      // ⚠️ **配置缺口那一族 ⇒ ⇒ 读一次「这台大脑的 asr 档指向谁」** ——
      // ⇒ ⇒ 出口才说得清「还差哪一格」（端脑的云腿要先解析出一个 id ⇒
      // ⇒ asr 档没指 ⇒ 加完供应商还是 `NoRegisteredModel`）。
      // ⚠️ **读不到 ⇒ ⇒ 回落 `null`** ⇒ ⇒ 判不了 ≠ 没有。
      if (kind == AsrFailureKind.noEngineRegistered ||
          kind == AsrFailureKind.modelNotRegistered) {
        _readAsrReadiness();
      } else {
        _asrReadiness = null;
      }
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _asrSub?.cancel();
    _skipSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final reason = _reason;
    if (reason == null || reason.isEmpty) return const SizedBox.shrink();
    final isDark = Theme.of(context).brightness == Brightness.dark;
    // ⚠️ **「静音跳过」用琥珀色**（中性）⇒ ⇒ 红色是「出事了」⇒ ⇒ 用户
    // 不会以为 TTS 坏了。
    final bg = _isSkip
        ? (isDark ? const Color(0xFF3A2F1D) : const Color(0xFFFFF3D6))
        : (isDark ? const Color(0xFF3A1D1D) : const Color(0xFFFFE5E5));
    final fg = _isSkip
        ? (isDark ? const Color(0xFFFFD08A) : const Color(0xFF8A5A00))
        : (isDark ? const Color(0xFFFFB4AB) : const Color(0xFF93000A));
    return Container(
      width: double.infinity,
      color: bg,
      padding: const EdgeInsets.fromLTRB(16, 10, 8, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.volume_off_outlined, size: 18, color: fg),
              const SizedBox(width: AppTokens.spaceSm),
              Expanded(
                child: Text(
                  // ⚠️ 上下文（译文）＋ 原因（原文）**两者都在** —— 原因不重包
                  // （HTTP 码 / 门 / 引擎没初始化，处置完全不同）。
                  l10n == null
                      ? (_isSkip
                            ? 'Read-aloud skipped: $reason'
                            : 'Speech failed: $reason')
                      : (_isSkip
                            ? l10n.ttsSkipped(reason)
                            : (_isAsr
                                  ? l10n.asrFailed(reason)
                                  : l10n.ttsSpeakFailed(reason))),
                  style: TextStyle(color: fg, fontSize: 13),
                ),
              ),
              IconButton(
                // ⚠️ **不许用 `tooltip:`**（与 config_save_error_banner 同一刀）：
                // 横幅挂在 `MaterialApp.builder` 的 Column 里 ⇒ 无 Overlay 祖先
                // ⇒ `Tooltip` 在 build 时就抛 ⇒ 一次出错＝整个 App 红屏。
                icon: Semantics(
                  label: MaterialLocalizations.of(context).closeButtonTooltip,
                  child: Icon(Icons.close, size: 16, color: fg),
                ),
                onPressed: () => setState(() => _reason = null),
              ),
            ],
          ),
          // ⚠️ **配置缺口 ⇒ 给两个能指路的入口**（用户逐字：
          // 「提示用户先去添加模型…并提供快捷键去添加」＋
          // 「用户可以选择去添加云供应商还是去下载本地模型」）。
          //
          // ⚠️ **只有配置缺口才给** ⇒ ⇒ 「转写失败（HTTP 500）」那种
          // ⇒ ⇒ 跳去添加模型**帮不上忙** ⇒ ⇒ 给了就是**假出口**。
          // ⚠️ **还差哪一格** —— 判据读到了、且云腿没接上 ⇒ ⇒ 说清「指档」是
          // 前提 ⇒ ⇒ 不然用户加完供应商回来还是那个错 ⇒ ⇒ 失败长得像成功。
          if (_needTierPick) ...[
            const SizedBox(height: 4),
            Text(
              l10n?.asrTierNotSet ??
                  'This brain has no speech-recognition tier set yet — pick one first, otherwise a provider will not be used',
              style: TextStyle(color: fg, fontSize: 12),
            ),
          ],
          if (_showShortcuts) ...[
            const SizedBox(height: 4),
            Row(
              children: [
                _ShortcutButton(
                  label: l10n?.asrAddCloudProvider ?? 'Add a cloud provider',
                  onTap: () => _go(_cloudRoute),
                ),
                const SizedBox(width: 8),
                _ShortcutButton(
                  label: l10n?.asrDownloadLocalModel ?? 'Download a local model',
                  onTap: () => _go(AppRoutes.manageModels),
                ),
                // ⚠️ **云腿没接上 ⇒ ⇒ 多给一枚「指档」出口** —— 那一格
                // （把 asr 档指到那枚云模型）**做完**，加供应商才有意义。
                if (_needTierPick) ...[
                  const SizedBox(width: 8),
                  _ShortcutButton(
                    label: l10n?.asrPickVoiceModel ??
                        'Pick a speech-recognition model',
                    onTap: () => _go(AppRoutes.manageAgents),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// **读一次「这台大脑的 asr 档指向谁」** —— 出口的第三格。
  ///
  /// ⚠️ **读不到 ⇒ ⇒ `null`** ⇒ ⇒ 横幅回落成「两个出口都指向那两页」
  /// ⇒ ⇒ 绝不给用户一个「跳过去没有那页」的出口。
  ///
  /// ⚠️ 与桌面端 `ConversationPage` 那一格 **逐字同源**。
  Future<void> _readAsrReadiness() async {
    try {
      final raw = await ref.read(telencephalonClientProvider).readAsrReadiness();
      if (!mounted) return;
      setState(() {
        _asrReadiness =
            raw == null ? null : asrReadiness(raw.tierModelId, raw.cloudModelIds);
      });
    } catch (_) {
      // ⚠️ **判不了 ≠ 没有** —— 读不到就说读不到。
      if (mounted) setState(() => _asrReadiness = null);
    }
  }

  /// ⚠️ **云出口落供应商页** —— 钮上的字就是它的承诺（真机读数 2026-11-25：
  /// 「档没指 ⇒ ⇒ 先指能力档页」那条判据**被推翻** ⇒ ⇒ 零供应商时那一格
  /// 无从指起 ⇒ ⇒ 顺序被说反了 ⇒ ⇒ 详见 `asr_readiness.dart` 的墓碑）。
  static const String _cloudRoute = AppRoutes.manageProviders;

  /// **云腿没接上 ⇒ ⇒ 多给一枚「指档」出口** —— 那一格（把 asr 档指到
  /// 那枚云模型）**做完**，加供应商那一步才有意义。
  bool get _needTierPick {
    final readiness = _asrReadiness;
    return _showShortcuts &&
        readiness != null &&
        !readiness.cloudExitCompletes;
  }

  /// **要不要给「去配置」的入口** —— 只有**配置缺口**那一族才给。
  bool get _showShortcuts =>
      _isAsr &&
      (_asrKind == AsrFailureKind.noEngineRegistered ||
          _asrKind == AsrFailureKind.modelNotRegistered);

  /// **跳到那个页面**。
  ///
  /// ⚠️ 默认走**全局 [appRouter]** —— 横幅挂在 `MaterialApp.builder` 里
  /// ⇒ ⇒ 它在 Router **之上** ⇒ ⇒ `context.go` 找不到 Router
  /// ⇒ ⇒ 只能用那个顶层实例（判据则用注入的出口，不真跳）。
  void _go(String route) {
    final cb = widget.onNavigate;
    if (cb != null) {
      cb(route);
    } else {
      appRouter.go(route);
    }
    // ⚠️ **跳走了就把这一条收掉** —— 横幅挂在 MaterialApp.builder 里
    // ⇒ ⇒ 它在 Router **之上** ⇒ ⇒ 用户已经跟着出口去了新页，
    // ⇒ ⇒ 这一条「去添加模型」的话**已经过期** ⇒ ⇒ 留着＝旧出口追着人跑
    // ⇒ ⇒ （桌面端那一侧同一刀已经**跳走前收掉** ⇒ ⇒ 两端一致）。
    if (mounted) {
      setState(() {
        _reason = null;
        _asrKind = null;
      });
    }
  }
}

/// **横幅里的快捷入口**（一枚小按钮）—— 点了就去那页。
class _ShortcutButton extends StatelessWidget {
  const _ShortcutButton({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return TextButton(
      onPressed: onTap,
      style: TextButton.styleFrom(
        foregroundColor: scheme.error,
        backgroundColor: scheme.error.withValues(alpha: 0.08),
        side: BorderSide(color: scheme.error.withValues(alpha: 0.45)),
        visualDensity: VisualDensity.compact,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
        minimumSize: const Size(0, 30),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      ),
      child: Text(label, style: const TextStyle(fontSize: 12)),
    );
  }
}
