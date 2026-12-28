// ─────────────────────────────────────────────────────────────────────────────
// 聊天记录时间线 —— **界面那一层**（顶部状态行 ＋ 更早的消息 ＋ 引用栏）。
//
// ## 它守什么
//
// · **顶部状态行**：三态 ＋ 到顶（规格 §5.3）—— 「正在取更早的…」「没有更早的
//   了」「历史没取到：{error} ＋ 重试」；
// · **更早的消息**：正本读口给的那一段（**正本原样**：id／role／content／
//   created_at）；
// · **引用栏**：「引用了这些」—— 每条引用＝**正本一条消息**（时间 ＋ 片段）
//   ⇒ **可点**＝跳到时间线上那一条并高亮（§5.2）。
//
// ⚠️ **前端不造状态机**（§3.4）：这里只照 lib/utils/chat_timeline.dart
// 给的状态画 ⇒ ⇒ 翻页语义、页边界、已到顶**全部**来自服务端。
//
// ## 桌面孪生
//
// shadow-desktop 的聊天页（同一份契约，同一批文案键）。
// ─────────────────────────────────────────────────────────────────────────────

import 'package:flutter/material.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../theme/app_colors.dart';
import '../../utils/chat_timeline.dart';

/// 问句检索那一栏的**事实**（界面照它画）。
///
/// ⚠️ [unavailableReason] 非空 ⇒ ⇒ **未就绪**（端点 404／未实现／形状不认识）
/// ⇒ ⇒ 界面**不显示引用栏**、**不显示空引用**（§5.5）。
class RecallCitation {
  /// 用户当时问的那句。
  final String question;

  /// hits／no_history／no_match（**未就绪时是空串**）。
  final String outcome;

  /// 命中的那些（每条＝正本一条消息）。
  final List<RecallHit> hits;

  /// 逐源跳过的检索源（降级要如实暴露）。
  final List<String> degradedSources;

  /// 未就绪的原因（not_implemented／bad_shape／failed）—— 空串 ＝ 就绪。
  final String unavailableReason;

  const RecallCitation({
    required this.question,
    required this.outcome,
    this.hits = const <RecallHit>[],
    this.degradedSources = const <String>[],
    this.unavailableReason = '',
  });

  /// **未就绪**（这一格答不了）。
  bool get isUnavailable => unavailableReason.isNotEmpty;

  /// 有引用可点。
  bool get hasHits => !isUnavailable && hits.isNotEmpty;
}

/// 顶部那一行 —— **三态 ＋ 到顶**的**唯一**口径（规格 §5.3）。
class TimelineTopLineBar extends StatelessWidget {
  final TimelineTopLine line;

  /// 「重试」—— 读口失败时那条**可点**的失败条（**不是**红框弹窗）。
  final VoidCallback? onRetry;

  final bool isDark;

  const TimelineTopLineBar({
    super.key,
    required this.line,
    this.onRetry,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final muted = isDark
        ? AppColors.darkTextSecondary
        : AppColors.lightTextSecondary;
    switch (line) {
      case TimelineTopLineNone():
        return const SizedBox.shrink();
      case TimelineTopLineLoading():
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const SizedBox(
                width: 12,
                height: 12,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              const SizedBox(width: 8),
              Text(
                l10n.chatTimelineLoadingOlder,
                style: TextStyle(fontSize: 12, color: muted),
              ),
            ],
          ),
        );
      case TimelineTopLineAtTop():
        // ⚠️ 「没有更早的了」**不是错误**（§5.3）⇒ ⇒ 安静的一行。
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Center(
            child: Text(
              l10n.chatTimelineNoHistory,
              style: TextStyle(fontSize: 12, color: muted),
            ),
          ),
        );
      case TimelineTopLineError():
        final message = (line as TimelineTopLineError).message;
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: Text(
                  l10n.chatTimelineLoadFailed(message),
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ),
              if (onRetry != null)
                TextButton(
                  onPressed: onRetry,
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    visualDensity: VisualDensity.compact,
                  ),
                  child: Text(
                    l10n.chatTimelineRetry,
                    style: TextStyle(fontSize: 12, color: muted),
                  ),
                ),
            ],
          ),
        );
    }
  }
}

/// 一条**正本消息**（更早的那一段）—— 时间线上的一行。
///
/// ⚠️ **正本原样**：id／role／content／created_at —— 前端**不排序、不改写**。
class TimelineMessageRow extends StatelessWidget {
  final CanonicalMessage message;

  final bool isDark;

  /// **高亮**（定位到这一条时短暂亮一下）。
  final bool highlighted;

  /// 多选态下被勾选。
  final bool selected;

  /// 多选态开着（开着 ⇒ 显示勾选框 ＋ 点一下就切勾选）。
  final bool selectionMode;

  /// 点一下切勾选（多选态）。
  final VoidCallback? onToggleSelection;

  const TimelineMessageRow({
    super.key,
    required this.message,
    required this.isDark,
    this.highlighted = false,
    this.selected = false,
    this.selectionMode = false,
    this.onToggleSelection,
  });

  /// HH:mm —— 与活消息那一格同一条口径。
  String _timeOf(String createdAt) {
    final parsed = DateTime.tryParse(createdAt);
    if (parsed == null) return '';
    final local = parsed.toLocal();
    final h = local.hour.toString().padLeft(2, '0');
    final m = local.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }

  @override
  Widget build(BuildContext context) {
    final isUser = message.role == kRoleUser;
    final time = _timeOf(message.createdAt);
    final body = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          time,
          style: TextStyle(
            fontSize: 10,
            color: isDark
                ? AppColors.darkTextSecondary
                : AppColors.lightTextSecondary,
          ),
        ),
        const SizedBox(height: 2),
        Text(message.content),
      ],
    );
    final bubble = Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: highlighted
            ? AppColors.primary.withValues(alpha: isDark ? 0.22 : 0.12)
            : (isDark ? AppColors.darkSurface : AppColors.lightSurface),
        borderRadius: BorderRadius.circular(12),
      ),
      child: body,
    );
    final row = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (selectionMode)
          Padding(
            padding: const EdgeInsets.only(right: 6, top: 2),
            child: Checkbox(
              value: selected,
              onChanged: onToggleSelection == null
                  ? null
                  : (bool? _) => onToggleSelection!(),
              visualDensity: VisualDensity.compact,
              materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
          ),
        Expanded(
          child: isUser
              ? Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Flexible(child: bubble),
                    const SizedBox(width: 40),
                  ],
                )
              : Row(
                  children: [
                    Flexible(child: bubble),
                    const SizedBox(width: 40),
                  ],
                ),
        ),
      ],
    );
    if (selectionMode && onToggleSelection != null) {
      return GestureDetector(
        onTap: onToggleSelection,
        child: row,
      );
    }
    return row;
  }
}

/// 引用栏 —— 「引用了这些」（规格 §5.2）。
class RecallCitationPanel extends StatelessWidget {
  final RecallCitation citation;

  /// **正在检索**（那一档还没回来）—— 诚实地说出来，别装成「没找到」。
  final bool pending;

  /// 点一条引用 ⇒ 定位到时间线上那一条（**落不到就不许静默**）。
  final void Function(RecallHit hit)? onLocate;

  /// 这一条**在不在已加载的窗口里**（落不到 ⇒ 诚实地说「还没加载到」）。
  final bool Function(String messageId)? isLoaded;

  final bool isDark;

  const RecallCitationPanel({
    super.key,
    required this.citation,
    this.pending = false,
    this.onLocate,
    this.isLoaded,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final muted = isDark
        ? AppColors.darkTextSecondary
        : AppColors.lightTextSecondary;

    if (pending) {
      // ⚠️ **正在检索** ⇒ ⇒ 一行说清楚，**不假装**有答案。
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Text(
          l10n.chatTimelineRecallPending,
          style: TextStyle(fontSize: 12, color: muted),
        ),
      );
    }

    if (citation.isUnavailable) {
      // ⚠️ **未就绪**（§5.5）：一行诚实说明 ＋ 引导往上翻 ⇒ ⇒ **不显示**
      // 引用栏、**不显示**空引用。
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.chatTimelineRecallUnavailable,
              style: TextStyle(fontSize: 12, color: muted),
            ),
            const SizedBox(height: 2),
            Text(
              l10n.chatTimelineRecallUnavailableHint,
              style: TextStyle(fontSize: 12, color: muted),
            ),
          ],
        ),
      );
    }

    if (citation.outcome == RecallOutcome.noMatch) {
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Text(
          l10n.chatTimelineRecallNoMatch,
          style: TextStyle(fontSize: 12, color: muted),
        ),
      );
    }

    if (citation.outcome == RecallOutcome.noHistory) {
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Text(
          l10n.chatTimelineRecallNoHistory,
          style: TextStyle(fontSize: 12, color: muted),
        ),
      );
    }

    if (!citation.hasHits) {
      // ⚠️ 三态之外没有第四种（outcome=hits ＋ 空 hits 是**非法格**，解析层
      // 已经判红）⇒ ⇒ 走到这里就**什么都不画**（不假装有引用）。
      return const SizedBox.shrink();
    }

    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.chatTimelineRecallHitsTitle,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: muted,
            ),
          ),
          if (citation.degradedSources.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                l10n.chatTimelineRecallDegraded,
                style: TextStyle(fontSize: 11, color: muted),
              ),
            ),
          for (final hit in citation.hits)
            _CitationRow(
              hit: hit,
              isDark: isDark,
              onLocate: onLocate == null ? null : () => onLocate!(hit),
              loaded: isLoaded == null ? true : isLoaded!(hit.messageId),
            ),
        ],
      ),
    );
  }
}

/// 一条引用 —— **正本一条消息**（时间 ＋ 片段）⇒ 可点。
class _CitationRow extends StatelessWidget {
  final RecallHit hit;

  final bool isDark;

  final VoidCallback? onLocate;

  /// 在不在已加载的窗口里。
  final bool loaded;

  const _CitationRow({
    required this.hit,
    required this.isDark,
    this.onLocate,
    required this.loaded,
  });

  String _timeOf(String createdAt) {
    final parsed = DateTime.tryParse(createdAt);
    if (parsed == null) return '';
    final local = parsed.toLocal();
    final h = local.hour.toString().padLeft(2, '0');
    final m = local.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final muted = isDark
        ? AppColors.darkTextSecondary
        : AppColors.lightTextSecondary;
    return InkWell(
      onTap: onLocate,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  _timeOf(hit.createdAt),
                  style: TextStyle(fontSize: 10, color: muted),
                ),
                const SizedBox(width: 8),
                Text(
                  l10n.chatTimelineCitedByRecall,
                  style: TextStyle(fontSize: 10, color: muted),
                ),
              ],
            ),
            const SizedBox(height: 2),
            Text(
              hitSnippet(hit),
              style: TextStyle(fontSize: 12, color: muted),
            ),
            if (!loaded)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  l10n.chatTimelineNotLoadedYet,
                  style: TextStyle(fontSize: 11, color: muted),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
