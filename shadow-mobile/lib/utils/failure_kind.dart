import '../generated/l10n/app_localizations.dart';

/// **失败的那一族** —— 跨面共用（记忆／任务／人格／会话都走它）。
///
/// ⚠️ **为什么是「一族」而不是「每面一族」** —— 「没配」「没有」「不成立」
///    「重了」「坏了」是**大脑层**的失败 ⇒ ⇒ 与是哪一面无关 ⇒ ⇒
///    **一份枚举** ⇒ ⇒ 三四个面**不会各说各的**。
///
/// ⚠️⚠️ **两套码空间 ⇒ ⇒ 同一个族** —— 海马体面给的是**字符串族码**
///    （`not_found` 那种）⇒ ⇒ 端脑面给的是**数字码**（4040 那种）
///    ⇒ ⇒ 两套码**各有一张「码 ⇒ 族」映射表**（跨语言没法共享一份源码）
///    ⇒ ⇒ 但**归到的族是同一族** ⇒ ⇒ 界面文案**只有一套**
///    ⇒ ⇒ 通形:**码空间可以多，族不该多**。
enum FailureKind {
  /// 这一面**没配好**（后端没起／缺配置）。
  notConfigured,

  /// 这一格**没有东西**。
  notFound,

  /// 这条请求**不成立**。
  invalidInput,

  /// **重了**（已经有一样的东西）。
  conflict,

  /// 大脑那边**出错了**。
  serverError,

  /// **读不到**，且说不出是哪一族（不认识那一族的码 ⇒ ⇒ 兜底）。
  unknown,
}

/// 族 ⇒ 界面那一格的话。
///
/// ⚠️ **没有族 ⇒ ⇒ 没有话**（`null`）⇒ ⇒ 调用方保留**老句子**
///    ⇒ ⇒ 零破坏面（一个字都不改）⇒ ⇒ 「没有机器码」与「不认识那一族」
///    是**两件事**。
/// ⚠️ **不认识那一族** ⇒ ⇒ `FailureKind.unknown`（说「读不到」，**不撒谎**）。
/// 失败那一格的**行** —— 族在前、原文在后。
///
/// ⚠️ **没有族 ⇒ ⇒ 只有原文一行**（老句子一字不改 ⇒ ⇒ 零破坏面）⇒ ⇒
///    「没有机器码」与「不认识那一族」是**两件事**。
/// ⚠️ **有族 ⇒ ⇒ 两行**（族一句 ＋ 原文一句）⇒ ⇒ 界面**分得清因**，
///    而**原文不许被替掉**（排查要靠它）。
List<String> failureLines(
  AppLocalizations l10n,
  FailureKind? kind,
  String original,
) {
  final label = failureKindLabel(l10n, kind);
  if (label == null) return [original];
  return [label, original];
}

String? failureKindLabel(AppLocalizations l10n, FailureKind? kind) {
  if (kind == null) return null;
  switch (kind) {
    case FailureKind.notConfigured:
      return l10n.failureKindNotConfigured;
    case FailureKind.notFound:
      return l10n.failureKindNotFound;
    case FailureKind.invalidInput:
      return l10n.failureKindInvalidInput;
    case FailureKind.conflict:
      return l10n.failureKindConflict;
    case FailureKind.serverError:
      return l10n.failureKindServerError;
    case FailureKind.unknown:
      return l10n.failureKindUnknown;
  }
}

/// ⚠️⚠️ **「没有模型可跑」那一族不是码、是话** ——
///
/// neuron 的那一格回的是 **404 ＋
/// `{"error":{"type":"no_engine_for_model","message":"no engine
/// registered for model '…'"}}`**，而 `"code": null` ⇒ 端脑的**数字码**
/// 取不到 ⇒ 走不了「码 ⇒ 族」那张表 ⇒ 这一条**只能认字面**。
///
/// 它经两条路落进聊天的错误文本（形状都认）：
/// ① **RUN_ERROR 事件**裹着的服务端原话（`no engine registered for
///    model`）—— AG-UI 200、回合中途失败的那条路（真机读数：只发图
///    不打字那一轮就是这个形状）；
/// ② **非 2xx 的状态行**裹着原始 JSON 体（`no_engine_for_model`）——
///    `ag-ui 404: {…}` 那条路。
///
/// ⚠️ **为什么只认这两个字面**：它们是 neuron 的 `api_error.rs`
/// 自报的（`NoEngineForModel` 的 Display ＋ `error_type()`）——
/// 服务端改词会先红这一格的判据，不许客户端猜第三种形状。
bool failureMeansNoModel(String rawError) =>
    rawError.contains('no_engine_for_model') ||
    rawError.contains('no engine registered for model');
