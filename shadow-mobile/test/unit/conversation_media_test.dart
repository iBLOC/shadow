import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/conversation_media.dart';

/// 一份图的载荷（**base64**，与 `AttachmentEncoder` 同一形状）。
Map<String, String> img(String artifactId, {int bytes = 1024}) =>
    <String, String>{
      'media_type': 'image/jpeg',
      'data': List<String>.filled(bytes * 4 ~/ 3, 'A').join(),
      'filename': '$artifactId.jpg',
      'artifactId': artifactId,
    };

void main() {
  group('会话媒体（媒体留在上下文里）', () {
    test('这段对话带过的图，下一轮要一起带上', () {
      final ConversationMedia media = ConversationMedia();
      media.remember(<Map<String, String>>[img('a1')]);
      final List<Map<String, String>> carried = media.carried();
      expect(carried.length, 1, reason: '上一轮那张图必须还在下一轮');
      expect(carried.first['artifactId'], 'a1');
    });

    test('同一张图不许记两遍', () {
      final ConversationMedia media = ConversationMedia();
      media.remember(<Map<String, String>>[img('a1')]);
      media.remember(<Map<String, String>>[img('a1')]);
      expect(media.length, 1);
      expect(media.carried().length, 1);
    });

    test('文本类附件不带走（内联进 prompt ⇒ 每一轮都带就顶爆上下文）', () {
      final ConversationMedia media = ConversationMedia();
      media.remember(<Map<String, String>>[
        <String, String>{
          'media_type': 'text/plain',
          'data': 'aGk=',
          'filename': 'note.txt',
        },
      ]);
      expect(media.carried(), isEmpty);
    });

    test('预算：最多几张（最近的先留）', () {
      final ConversationMedia media = ConversationMedia(maxCount: 3);
      for (int i = 0; i < 6; i++) {
        media.remember(<Map<String, String>>[img('a$i')]);
      }
      final List<Map<String, String>> carried = media.carried();
      expect(carried.length, 3);
      expect(
        carried.last['artifactId'],
        'a5',
        reason: '留的必须是**最近**的那几张',
      );
    });

    test('预算：字节有上限（超了就不带）', () {
      final ConversationMedia media = ConversationMedia(maxBytes: 1024);
      media.remember(<Map<String, String>>[img('a1', bytes: 4096)]);
      expect(media.carried(), isEmpty, reason: '一张就超预算 ⇒ 不带');
    });

    test('这一轮已经带过的那张图，不许再带一遍', () {
      final ConversationMedia media = ConversationMedia();
      media.remember(<Map<String, String>>[img('a1')]);
      final List<Map<String, String>> carried = media.carried(
        excludeArtifactIds: <String>{'a1'},
      );
      expect(carried, isEmpty, reason: '带两遍就是白跑一趟字节');
    });

    test('换会话 ⇒ 上一段带过的图不属于下一段', () {
      final ConversationMedia media = ConversationMedia();
      media.remember(<Map<String, String>>[img('a1')]);
      media.clear();
      expect(media.carried(), isEmpty);
    });
  });
}
