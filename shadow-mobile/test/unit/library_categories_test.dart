import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/screens/library_screen.dart';
import 'package:shadow_mobile/services/documents/documents_client.dart';

/// **资料库四档的判据**（2026-11-25）
///
/// ⚠️ **四档互斥且穷尽** —— 文档 / 图片 / 视频 / 报告 ⇒ ⇒ 一行**只**落一档
/// ⇒ ⇒ 四档条数加起来**等于**总数。
/// 不许同一行在「报告」与「文档」里各算一次。
LibraryDocument _doc({
  required String id,
  required String name,
  required String mime,
  String kind = 'artifact',
  int size = 1024,
}) => LibraryDocument(
  id: id,
  tenantId: 'default',
  name: name,
  mime: mime,
  size: size,
  text: '',
  source: null,
  createdAt: DateTime.utc(2026, 11, 25),
  updatedAt: DateTime.utc(2026, 11, 25),
  kind: kind,
);

void main() {
  group('资料库：文档 / 图片 / 视频 / 报告', () {
    test('报告那一档看的是 mime，不是名字', () {
      final html = _doc(id: 'a', name: '报告.html', mime: 'text/html');
      final fake = _doc(
          id: 'b', name: 'report.html', mime: 'text/markdown');
      final pdf = _doc(id: 'c', name: 'r.pdf', mime: 'application/pdf');

      expect(html.isReport, isTrue);
      // ⚠️ **名字像报告、但格式不是** ⇒ ⇒ 报告那一档不收它。
      expect(fake.isReport, isFalse);
      expect(fake.isDocument, isTrue);
      expect(pdf.isReport, isFalse);
      expect(pdf.isDocument, isTrue);
    });

    test('四档互斥且穷尽（条数加起来＝总数）', () {
      final docs = <LibraryDocument>[
        _doc(id: '1', name: 'a.png', mime: 'image/png'),
        _doc(id: '2', name: 'b.mp4', mime: 'video/mp4'),
        _doc(id: '3', name: 'c.html', mime: 'text/html'),
        _doc(id: '4', name: 'd.md', mime: 'text/markdown'),
        _doc(id: '5', name: 'e.pdf', mime: 'application/pdf'),
      ];

      final images = bucketByCategory(docs, LibraryCategory.images);
      final videos = bucketByCategory(docs, LibraryCategory.videos);
      final reports = bucketByCategory(docs, LibraryCategory.reports);
      final documents = bucketByCategory(docs, LibraryCategory.documents);

      expect(images.length, 1);
      expect(videos.length, 1);
      expect(reports.length, 1);
      expect(documents.length, 2);
      expect(images.length + videos.length + reports.length + documents.length,
          docs.length);
      // ⚠️ **报告不在「文档」里再算一次** ⇒ ⇒ 否则屏上条数会撒谎。
      expect(documents.map((d) => d.id), isNot(contains('3')));
    });

    test('「全部」那一档就是全部（不去重）', () {
      final docs = <LibraryDocument>[
        _doc(id: '1', name: 'a.png', mime: 'image/png'),
        _doc(id: '2', name: 'c.html', mime: 'text/html'),
      ];
      expect(bucketByCategory(docs, LibraryCategory.all).length, 2);
    });

    test('能在 App 里直接看的那一档（纯文本族）', () {
      expect(_doc(id: '1', name: 'a.html', mime: 'text/html').isTextual, isTrue);
      expect(
          _doc(id: '2', name: 'b.md', mime: 'text/markdown').isTextual, isTrue);
      expect(_doc(id: '3', name: 'c.pdf', mime: 'application/pdf').isTextual,
          isFalse);
      expect(_doc(id: '4', name: 'd.png', mime: 'image/png').isTextual, isFalse);
    });

    test('产物与文件分开说（kind 是事实）', () {
      expect(_doc(id: '1', name: 'a.png', mime: 'image/png').isArtifact, isTrue);
      expect(
          _doc(id: '2', name: 'b.md', mime: 'text/markdown', kind: 'file')
              .isArtifact,
          isFalse);
    });
  });
}
