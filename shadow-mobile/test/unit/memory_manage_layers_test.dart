import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/screens/memory_screen.dart';
import 'package:shadow_mobile/services/documents/documents_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';

/// ⚠️ **热／冷的判据**（2026-11-25）——
///
/// 热层 `hot.lance` **没有** `embedding` 列 ⇒ ⇒ 热层的行没有向量；
/// 冷层 `memory.lance` 的 `embedding` 列**非空** ⇒ ⇒ 冷层的行必有
/// 向量 ⇒ ⇒ 「有没有向量」就是「在哪一层」。
///
/// ⇒ ⇒ 这一格是**事实**，不是界面上的一个猜测标签。
void main() {
  group('记忆的热／冷两层', () {
    test('没有向量的行是热层，有向量的行是冷层', () {
      final hot = MemoryResponse.fromJson(<String, dynamic>{
        'id': 'a',
        'content': '刚写进来的',
        'created_at': '2026-11-25T00:00:00Z',
        'embedding': null,
      });
      final cold = MemoryResponse.fromJson(<String, dynamic>{
        'id': 'b',
        'content': '已经进向量空间的',
        'created_at': '2026-11-25T00:00:00Z',
        'embedding': <double>[0.1, 0.2],
      });

      expect(hot.hasVector, isFalse);
      expect(cold.hasVector, isTrue);
    });

    test('列表按层分开数（同一份列表拆成两层）', () {
      final state = MemoryState(
        memories: <MemoryInfo>[
          MemoryInfo(
            id: '1',
            content: '热的',
            dimension: 'User',
            createdAt: DateTime.utc(2026, 11, 25),
            isHot: true,
          ),
          MemoryInfo(
            id: '2',
            content: '冷的',
            dimension: 'User',
            createdAt: DateTime.utc(2026, 11, 25),
          ),
        ],
      );

      expect(state.hotMemories.length, 1);
      expect(state.coldMemories.length, 1);
      expect(state.hotMemories.first.id, '1');
      expect(state.coldMemories.first.id, '2');
    });

    test('MemoryInfo 从回包里认层', () {
      final info = MemoryInfo.fromJson(<String, dynamic>{
        'id': 'x',
        'content': 'c',
        'dimension': 'User',
        'created_at': '2026-11-25T00:00:00Z',
        'embedding': null,
      });
      expect(info.isHot, isTrue);
    });
  });

  group('文档面：两个来源事实', () {
    test('正文来源与向量来源从 metadata 里读出来', () {
      final doc = LibraryDocument.fromJson(<String, dynamic>{
        'id': 'd1',
        'tenant_id': 'default',
        'name': '图.png',
        'mime': 'image/png',
        'size': 12,
        'text': '',
        'metadata': <String, dynamic>{
          'kind': 'artifact',
          'textSource': 'ocr',
          'vectorSource': 'hashBagFallback',
        },
      });

      expect(doc.textSource, 'ocr');
      expect(doc.vectorSource, 'hashBagFallback');
    });

    test('没记来源就是 null（不是「没有正文」）', () {
      final doc = LibraryDocument.fromJson(<String, dynamic>{
        'id': 'd2',
        'name': 'x.md',
        'metadata': <String, dynamic>{'kind': 'file'},
      });

      expect(doc.textSource, isNull);
      expect(doc.vectorSource, isNull);
    });
  });

  group('文档面：三通道搜索', () {
    test('三段各回各的（互不可比）', () {
      final results = LibrarySearchResults.fromJson(<String, dynamic>{
        'keyword': <Map<String, dynamic>>[
          <String, dynamic>{
            'document': <String, dynamic>{'id': 'a', 'name': '季度.md'},
            'score': 0.86,
            'channel': 'keyword',
          },
        ],
        'content': <Map<String, dynamic>>[
          <String, dynamic>{
            'document': <String, dynamic>{'id': 'b', 'name': '预算.md'},
            'score': 0.28,
            'channel': 'content',
          },
        ],
        'vector': <Map<String, dynamic>>[],
      });

      expect(results.keyword.length, 1);
      expect(results.content.length, 1);
      expect(results.vector.length, 0);
      expect(results.total, 2);
      expect(results.keyword.first.document.name, '季度.md');
      expect(results.content.first.score, closeTo(0.28, 1e-6));
    });

    test('老服务端没有 content 那一段 ⇒ 降级不崩', () {
      final results = LibrarySearchResults.fromJson(<String, dynamic>{
        'keyword': <Map<String, dynamic>>[],
        'vector': <Map<String, dynamic>>[],
      });

      expect(results.content, isEmpty);
      expect(results.isEmpty, isTrue);
    });
  });
}
