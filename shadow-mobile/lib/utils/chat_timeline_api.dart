// ─────────────────────────────────────────────────────────────────────────────
// 聊天记录时间线 —— **网络胶水**（读口 + 检索口）。
//
// ## 它是什么
//
// 只做两件事：**按契约形状调那两个口** ＋ **严格解析回包**。
// ⚠️ **形状不认识 ⇒ 报错**（HistoryShapeError／RecallUnavailableError），
// **不许**把它当空列表／空结果（那是「失败长得像成功」那一族：§13.6）。
//
// ## 契约来源
//
// · 读口：GET /api/sessions/{session_id}/messages?limit=N[&before=&after=&at=]
//   （§13.3）⇒ ⇒ 回包信封 { items, next_cursor, prev_cursor, has_more,
//   degraded_sources }；
// · 检索口：POST /api/sessions/{session_id}/recall
//   body { question, from?, to?, budget? }（§14.2）⇒ ⇒ 回包
//   { outcome, hits, sources_used, degraded_sources }。
//
// ## 桌面孪生
//
// shadow-desktop/src/lib/chatTimelineApi.ts —— **同一份契约**。
// ─────────────────────────────────────────────────────────────────────────────

import '../services/encephalon/encephalon_client.dart';
import 'chat_timeline.dart';

/// 取一页聊天记录（§13.3）。
///
/// ⚠️ **limit 夹在 1..200**（§13.5：默认 50，上限 200）⇒ ⇒ 客户端**不许**让
/// 页大小变成一个可以撑爆内存的数。
///
/// ⚠️ **游标不透明**：[before]／[after]／[at] 原样传给服务端 ⇒ ⇒ 客户端
/// **不许构造、不许解析、不许改**（§13.3）。
Future<HistoryPage> loadHistoryPage(
  EncephalonClient client,
  String sessionId, {
  int limit = kHistoryPageLimit,
  String? before,
  String? after,
  String? at,
}) async {
  final raw = await client.fetchSessionHistory(
    sessionId,
    limit: limit,
    before: before,
    after: after,
    at: at,
  );
  return parseHistoryPage(raw);
}

/// 问句检索（§14.2）。
///
/// ⚠️ **404／未实现 ⇒ RecallUnavailableError(not_implemented)** ⇒ ⇒
/// **不许**当成「没找到相关内容」（那是两件事：§14.4）。
/// ⚠️ **回包形状不认识 ⇒ RecallUnavailableError(bad_shape)** ⇒ ⇒ 界面
/// 说「这一格还答不了」，**不假装能答**（§5.5）。
Future<RecallResponse> askRecall(
  EncephalonClient client,
  String sessionId,
  String question, {
  String? from,
  String? to,
  int? maxItems,
}) async {
  try {
    final raw = await client.recallSession(
      sessionId,
      question: question,
      from: from,
      to: to,
      maxItems: maxItems,
    );
    return parseRecallResponse(raw);
  } on RecallUnavailableError {
    rethrow;
  } on EncephalonException catch (e) {
    if (e.status == 404) {
      throw const RecallUnavailableError(
        RecallUnavailableReason.notImplemented,
        'recall endpoint is not implemented yet',
      );
    }
    throw RecallUnavailableError(RecallUnavailableReason.failed, e.message);
  }
}
