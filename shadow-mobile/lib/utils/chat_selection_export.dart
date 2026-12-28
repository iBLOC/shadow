// ─────────────────────────────────────────────────────────────────────────────
// 多选 → 「复制为聊天记录 JSON」—— **导出器（客户端这一半）**。
//
// ## 它与既有 schema 的关系（**不许造第三套并存的真相源**）
//
// 既有：shadow.chat.conversation（v1）—— 桌面 lib/chatDebugJson.ts，移动端
// lib/utils/chat_debug_json.dart。**schema 名字的唯一真相源**在
// chat_debug_json.dart 的 kChatDebugConversationSchema ⇒ ⇒ 本文件**import 它**
// ⇒ ⇒ 不再写一遍那个字符串常量。
//
// 本刀：**沿用同一族 schema，出新版（v2）** ⇒ schema 名字**不变**，
// schema_version **1 → 2**（v2 相对 v1 **改了字段**：时间戳键统一 ＋ 多选语义
// ⇒ 按既有规矩「改了/删了字段才升」）。
//
// ## 迁移说明（v1 → v2）
//
// · v1 桌面用 messages[].timestamp、移动用 messages[].created_at —— 两端本来
//   就不一致 ⇒ v2 **统一为 created_at**（RFC3339 UTC，与正本同名，§13.2）；
// · v2 新增 selection、conversation.selected_count，每条消息新增
//   id／session_id／seq／speaker／artifact_ids／reply_to／source／cited_by；
// · v1 的 conversation 信封**保留**；
// · **唯一的破坏点**：依赖 timestamp 的消费方需改读 created_at。
//
// ## 纪律
//
// · **字段名与正本逐字一致**（§14.7：客户端不许自己拼平行字段）；
// · reply_to **由服务端导出器算**（§13.2 缺口③）⇒ ⇒ 本文件**不自己算**
//   ⇒ 该字段**可为 null**，**不臆造**；
// · cited_by **只写客户端确实收到过的检索事实** ⇒ 没发生过 ⇒ **空数组**；
// · **排序**：seq 升序（§14.7）；无 seq ⇒ 时间升序、同时间按**稳定序**
//   ⇒ ⇒ **同一组 id 两次导出逐字节相同**（§14.8 判据⑫）。
//
// ## 桌面孪生
//
// shadow-desktop/src/lib/chatSelectionExport.ts —— **同一份契约**。
// ─────────────────────────────────────────────────────────────────────────────

import 'dart:convert';

import 'chat_debug_json.dart';
import 'chat_timeline.dart';

/// 一次检索引用的事实（**只写确实发生过的**）。
class RecallCitationFact {
  /// 用户当时问的那句。
  final String question;

  /// 检索结果的三态（§14.4）。
  final String outcome;

  /// 这次检索发生的时间（RFC3339 UTC）。
  final String at;

  const RecallCitationFact({
    required this.question,
    required this.outcome,
    required this.at,
  });

  /// 回到 JSON —— 键名与桌面端逐字相同。
  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'question': question,
      'outcome': outcome,
      'at': at,
    };
  }
}

/// 一条被检索引用过的消息（**按消息 id 归集**）。
class CitedByFact {
  final String messageId;

  final List<RecallCitationFact> facts;

  const CitedByFact({required this.messageId, required this.facts});
}

/// 导出用的消息格（正本字段名 ＋ 关联元数据）。
class ExportableMessage {
  /// 正本那一格。
  final CanonicalMessage canonical;

  /// 图片引用（正本 artifact_ids）。
  final List<String> artifactIds;

  /// 回复目标（**服务端导出器算**；客户端不算 ⇒ 可为 null）。
  final String? replyTo;

  /// 被检索引用的事实（空数组 ＝ 没发生过）。
  final List<RecallCitationFact> citedBy;

  /// 稳定序（**同时间**时用它定序 ⇒ ⇒ 导出可复现）。
  final int stableIndex;

  const ExportableMessage({
    required this.canonical,
    this.artifactIds = const <String>[],
    this.replyTo,
    this.citedBy = const <RecallCitationFact>[],
    required this.stableIndex,
  });

  String get id => canonical.id;

  String get sessionId => canonical.sessionId;

  String get role => canonical.role;

  String get content => canonical.content;

  String get createdAt => canonical.createdAt;

  int? get seq => canonical.seq;

  String? get speaker => canonical.speaker;
}

/// 正本时间（RFC3339 UTC）—— 缺 created_at 时给个**空的**而不是假时间。
String? isoOrNull(String? value) {
  if (value == null || value.isEmpty) return null;
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return null;
  return parsed.toUtc().toIso8601String();
}

/// 多选导出的**排序**（§14.7：按 seq 升序）。
///
/// ⚠️ 无 seq 时按**时间**升序；同时间按**稳定序**（界面顺序）⇒ ⇒
/// **同一组 id 两次导出逐字节相同**。
List<ExportableMessage> sortForExport(List<ExportableMessage> messages) {
  final copy = List<ExportableMessage>.of(messages);
  copy.sort((a, b) {
    final sa = a.seq;
    final sb = b.seq;
    if (sa != null && sb != null && sa != sb) return sa.compareTo(sb);
    final ta = DateTime.tryParse(a.createdAt)?.millisecondsSinceEpoch ?? 0;
    final tb = DateTime.tryParse(b.createdAt)?.millisecondsSinceEpoch ?? 0;
    if (ta != tb) return ta.compareTo(tb);
    return a.stableIndex.compareTo(b.stableIndex);
  });
  return copy;
}

/// 造一份 v2 导出（**对象**，不是拼起来的字符串 ⇒ ⇒ 能被别的工具直接消费）。
///
/// [selected] 被勾选的消息（**全选**时传全部）；
/// [allCount] 这一段一共多少条（message_count）；
/// [citedBy] **确实发生过的**检索事实（没发生过 ⇒ 传空 ⇒ 每条的 cited_by
/// 就是**空数组**，不编）。
Map<String, dynamic> buildChatSelectionExport({
  required List<ExportableMessage> selected,
  required int allCount,
  String? sessionId,
  String? agent,
  String? title,
  String? createdAt,
  String? updatedAt,
  List<CitedByFact> citedBy = const <CitedByFact>[],
  DateTime? copiedAt,
  String mode = 'selected',
}) {
  final factsById = <String, List<RecallCitationFact>>{};
  for (final fact in citedBy) {
    final list = factsById.putIfAbsent(fact.messageId, () => <RecallCitationFact>[]);
    list.addAll(fact.facts);
  }
  final ordered = sortForExport(selected);
  return <String, dynamic>{
    // ⚠️ schema 名字**沿用**（唯一真相源在 chat_debug_json.dart）⇒ ⇒
    // **不新增第三个 schema 名**。
    'schema': kChatDebugConversationSchema,
    'schema_version': kChatSelectionSchemaVersion,
    'source': kChatDebugSourceMobile,
    'copied_at': (copiedAt ?? DateTime.now()).toUtc().toIso8601String(),
    'selection': <String, dynamic>{
      'mode': mode,
      'message_ids': ordered.map((m) => m.id).toList(),
      'count': ordered.length,
    },
    'conversation': <String, dynamic>{
      'session_id': sessionId,
      'agent': agent,
      'title': title,
      'message_count': allCount,
      'selected_count': ordered.length,
      'created_at': isoOrNull(createdAt),
      'updated_at': isoOrNull(updatedAt),
    },
    'messages': ordered.map((m) {
      return <String, dynamic>{
        'id': m.id,
        'session_id': m.sessionId,
        'role': m.role,
        'content': m.content,
        'created_at': isoOrNull(m.createdAt) ?? m.createdAt,
        'seq': m.seq,
        'speaker': m.speaker,
        'artifact_ids': m.artifactIds,
        // ⚠️ **客户端不算 reply_to**（§13.2 缺口③）⇒ 原样带出（可为 null）。
        'reply_to': m.replyTo,
        'cited_by': (factsById[m.id] ?? const <RecallCitationFact>[])
            .map((f) => f.toJson())
            .toList(),
        'source': <String, dynamic>{
          'kind': 'conversation',
          'session_id': m.sessionId,
          'message_id': m.id,
        },
      };
    }).toList(),
  };
}

/// 导出 → JSON 文本（**给人贴回去**的那一份）。
String chatSelectionExportToJson(Map<String, dynamic> exported) {
  return const JsonEncoder.withIndent('  ').convert(exported);
}
