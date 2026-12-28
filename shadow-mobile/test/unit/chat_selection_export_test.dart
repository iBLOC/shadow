import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/utils/chat_debug_json.dart';
import 'package:shadow_mobile/utils/chat_selection_export.dart';
import 'package:shadow_mobile/utils/chat_timeline.dart';

/// **多选 → 复制为聊天记录 JSON（v2 信封）—— 判据**。
///
/// ⚠️ **schema 名的唯一真相源**在 lib/utils/chat_debug_json.dart ⇒ ⇒ 这里
/// **import 它**、**断言它**，不许另写一份字符串。
void main() {
  CanonicalMessage msg(
    String id, {
    int? seq,
    String createdAt = '2026-12-28T00:00:00Z',
    String role = 'user',
  }) {
    return CanonicalMessage(
      id: id,
      sessionId: 's-1',
      role: role,
      content: '内容-$id',
      createdAt: createdAt,
      seq: seq,
    );
  }

  ExportableMessage exportable(
    CanonicalMessage m, {
    int stableIndex = 0,
    List<RecallCitationFact> citedBy = const <RecallCitationFact>[],
  }) {
    return ExportableMessage(
      canonical: m,
      artifactIds: m.artifactIds ?? const <String>[],
      citedBy: citedBy,
      stableIndex: stableIndex,
    );
  }

  group('v2 信封：schema 沿用（不新增第三个）', () {
    test('schema ＝ 既有那一族；version ＝ 2（常量在 chat_debug_json.dart）', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[exportable(msg('a'))],
        allCount: 1,
      );
      expect(exported['schema'], kChatDebugConversationSchema);
      expect(exported['schema'], 'shadow.chat.conversation');
      expect(exported['schema_version'], kChatSelectionSchemaVersion);
      expect(exported['schema_version'], 2);
      expect(exported['source'], kChatDebugSourceMobile);
    });

    test('信封字段齐全（逐字）', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[exportable(msg('a'))],
        allCount: 3,
        sessionId: 's-1',
        agent: 'temporal',
      );
      expect(
        exported.keys.toSet(),
        <String>{
          'schema',
          'schema_version',
          'source',
          'copied_at',
          'selection',
          'conversation',
          'messages',
        },
      );
      final selection = exported['selection'] as Map<String, dynamic>;
      expect(selection['mode'], 'selected');
      expect(selection['message_ids'], <String>['a']);
      expect(selection['count'], 1);
      final conversation = exported['conversation'] as Map<String, dynamic>;
      expect(conversation['session_id'], 's-1');
      expect(conversation['agent'], 'temporal');
      expect(conversation['message_count'], 3);
      expect(conversation['selected_count'], 1);
      expect(conversation['created_at'], isNull);
      expect(conversation['updated_at'], isNull);
    });

    test('每条消息的字段齐全 ＋ reply_to 不臆造', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[exportable(msg('a', seq: 4))],
        allCount: 1,
      );
      final messages = exported['messages'] as List<dynamic>;
      final first = messages.single as Map<String, dynamic>;
      expect(
        first.keys.toSet(),
        <String>{
          'id',
          'session_id',
          'role',
          'content',
          'created_at',
          'seq',
          'speaker',
          'artifact_ids',
          'reply_to',
          'cited_by',
          'source',
        },
      );
      expect(first['id'], 'a');
      expect(first['created_at'], '2026-12-28T00:00:00.000Z');
      expect(first['seq'], 4);
      expect(first['speaker'], isNull);
      expect(first['artifact_ids'], <String>[]);
      expect(first['reply_to'], isNull);
      final source = first['source'] as Map<String, dynamic>;
      expect(source['kind'], 'conversation');
      expect(source['session_id'], 's-1');
      expect(source['message_id'], 'a');
    });
  });

  group('cited_by：只写确实发生过的检索事实', () {
    test('没发生过 ⇒ 空数组（不编）', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[exportable(msg('a'))],
        allCount: 1,
      );
      final messages = exported['messages'] as List<dynamic>;
      final first = messages.single as Map<String, dynamic>;
      expect(first['cited_by'], <dynamic>[]);
    });

    test('发生过 ⇒ 写进去（question／outcome／at）', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[exportable(msg('a'))],
        allCount: 1,
        citedBy: <CitedByFact>[
          CitedByFact(
            messageId: 'a',
            facts: <RecallCitationFact>[
              const RecallCitationFact(
                question: '我们昨天聊了什么',
                outcome: 'hits',
                at: '2026-12-28T01:00:00.000Z',
              ),
            ],
          ),
        ],
      );
      final messages = exported['messages'] as List<dynamic>;
      final first = messages.single as Map<String, dynamic>;
      final cited = first['cited_by'] as List<dynamic>;
      expect(cited.length, 1);
      final fact = cited.single as Map<String, dynamic>;
      expect(fact['question'], '我们昨天聊了什么');
      expect(fact['outcome'], 'hits');
      expect(fact['at'], '2026-12-28T01:00:00.000Z');
    });
  });

  group('排序 ＋ 可复现', () {
    test('按 seq 升序；无 seq ⇒ 时间升序 ＋ 稳定序', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[
          exportable(msg('c', seq: 3), stableIndex: 0),
          exportable(msg('a', seq: 1), stableIndex: 1),
          exportable(msg('b', seq: 2), stableIndex: 2),
        ],
        allCount: 3,
      );
      final messages = exported['messages'] as List<dynamic>;
      expect(
        messages.map((e) => (e as Map<String, dynamic>)['id']).toList(),
        <String>['a', 'b', 'c'],
      );
    });

    test('无 seq ⇒ 同时间按稳定序（界面顺序）', () {
      final exported = buildChatSelectionExport(
        selected: <ExportableMessage>[
          exportable(msg('second'), stableIndex: 1),
          exportable(msg('first'), stableIndex: 0),
        ],
        allCount: 2,
      );
      final messages = exported['messages'] as List<dynamic>;
      expect(
        messages.map((e) => (e as Map<String, dynamic>)['id']).toList(),
        <String>['first', 'second'],
      );
    });

    test('同一组 id 两次导出 ⇒ messages 段逐字节相同', () {
      final selected = <ExportableMessage>[
        exportable(msg('b', seq: 2), stableIndex: 0),
        exportable(msg('a', seq: 1), stableIndex: 1),
      ];
      final first = buildChatSelectionExport(
        selected: selected,
        allCount: 2,
        copiedAt: DateTime.utc(2026, 12, 28, 1),
      );
      final second = buildChatSelectionExport(
        selected: selected,
        allCount: 2,
        copiedAt: DateTime.utc(2026, 12, 28, 2),
      );
      expect(
        jsonEncode(first['messages']),
        jsonEncode(second['messages']),
      );
      // ⚠️ copied_at 是**唯一**的墙钟字段 ⇒ ⇒ 它可以不同。
      expect(first['copied_at'], isNot(second['copied_at']));
      expect(chatSelectionExportToJson(first), isA<String>());
    });
  });
}
