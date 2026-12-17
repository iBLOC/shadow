import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/conversation_media.dart';

/// 一份图的载荷（**base64**，与 `AttachmentEncoder` 同一形状）。
///
/// ⚠️ **每张图的字节必须不同** —— 身份判的是**字节**（见
/// `ConversationMedia.identityOf`）⇒ ⇒ 六张「不同的图」共用同一串字节
/// ⇒ ⇒ 它们就成了同一张 ⇒ ⇒ **判据自己骗自己**。
Map<String, String> img(String artifactId, {int bytes = 1024}) {
  final int len = bytes * 4 ~/ 3;
  final String unit = artifactId.isEmpty ? 'A' : artifactId;
  final String data = List<String>.filled((len / unit.length).ceil(), unit)
      .join()
      .substring(0, len);
  return <String, String>{
    'media_type': 'image/jpeg',
    'data': data,
    'filename': '$artifactId.jpg',
    'artifactId': artifactId,
  };
}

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

    // ⚠️ **下面三条是 2026-12-17 那个真缺陷的牙口** —— 旧的尺只认
    //    `artifactId`，而它是**可选**的 ⇒ ⇒ 归档没发生 ⇒ ⇒ 判不出
    //    「同一张」⇒ ⇒ 同一张图被带两遍 ⇒ ⇒ **失败长得像成功**。
    test('**同一张**按**字节**判（载荷里没有 artifactId 也认得出）', () {
      // ⚠️ **这一条是牙口本身** —— 把「是不是同一张」退回到按
      //    `artifactId` 判 ⇒ ⇒ 两张**没有** artifactId 的图就都成了
      //    「同一张」（空串 == 空串）⇒ ⇒ 一张被悄悄丢掉 ⇒ ⇒ 这条当场红。
      final Map<String, String> a = <String, String>{
        'media_type': 'image/jpeg',
        'data': 'QUJD',
        'filename': 'A.jpg',
      };
      final Map<String, String> same = <String, String>{
        'media_type': 'image/jpeg',
        'data': 'QUJD',
        'filename': 'A-副本.jpg',
      };
      final Map<String, String> other = <String, String>{
        'media_type': 'image/jpeg',
        'data': 'WFla',
        'filename': 'B.jpg',
      };
      expect(
        ConversationMedia.isSame(a, same),
        isTrue,
        reason: '字节逐字相同 ⇒ ⇒ 就是同一张图',
      );
      expect(
        ConversationMedia.isSame(a, other),
        isFalse,
        reason: '两张不同的图不许被当成同一张（否则会悄悄丢一张）',
      );
    });

    test('**没有 artifactId** 时，同一张图照样不许记两遍', () {
      final ConversationMedia media = ConversationMedia();
      final Map<String, String> noId = <String, String>{
        'media_type': 'image/jpeg',
        'data': 'QUJD',
        'filename': 'IMG_1.jpg',
      };
      media.remember(<Map<String, String>>[noId]);
      media.remember(<Map<String, String>>[noId]);
      expect(
        media.length,
        1,
        reason: '同一张图不许记两遍（哪怕载荷里没有 artifactId）',
      );
    });

    test('**没有 artifactId** 时，两张**不同**的图都要留着（负控）', () {
      // ⚠️ **负控** —— 只断「摘了的」不断「留的」⇒ ⇒ 尺子看不见
      //    「误合并」那一侧（两张不同的图被当成一张 ⇒ ⇒ 悄悄丢一张）。
      final ConversationMedia media = ConversationMedia();
      media.remember(<Map<String, String>>[
        <String, String>{
          'media_type': 'image/jpeg',
          'data': 'QUJD',
          'filename': 'A.jpg',
        },
        <String, String>{
          'media_type': 'image/jpeg',
          'data': 'WFla',
          'filename': 'B.jpg',
        },
      ]);
      expect(media.length, 2, reason: '两张不同的图都要留在上下文里');
      expect(media.carried().length, 2);
    });

    test('**没有 artifactId** 时，这一轮刚带过的那张图，不许再带一遍', () {
      final ConversationMedia media = ConversationMedia();
      final Map<String, String> noId = <String, String>{
        'media_type': 'image/jpeg',
        'data': 'QUJD',
        'filename': 'IMG_1.jpg',
      };
      media.remember(<Map<String, String>>[noId]);
      final List<Map<String, String>> carried = media.carried(
        excludePayloads: <Map<String, String>>[noId],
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
