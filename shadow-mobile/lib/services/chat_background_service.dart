import 'dart:io';
import 'dart:typed_data';

import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';

/// 聊天背景图的落盘。
///
/// image_picker 给的是**临时 / 缓存**路径 —— 重启或清缓存后就没了；
/// 背景图要跨重启生效，所以选完立刻复制一份进应用文档目录，
/// 配置里存的是这份**稳定副本**的路径。
///
/// 压缩不在这里做：`pickImage(maxWidth/maxHeight/imageQuality)`
/// 在选图那一刻就压好了（长边 1920 / 质量 85），这里只管搬。
class ChatBackgroundService {
  ChatBackgroundService._();

  static const String _baseName = 'chat_background';

  /// 把选来的图片复制进应用文档目录，返回稳定路径。
  static Future<String> copyToAppDirectory(XFile image) async {
    final docs = await getApplicationDocumentsDirectory();
    final name = image.name;
    final dot = name.lastIndexOf('.');
    final ext = (dot >= 0 && dot < name.length - 1)
        ? name.substring(dot)
        : '.jpg';
    final target = File('${docs.path}/$_baseName$ext');
    await image.saveTo(target.path);
    return target.path;
  }

  /// 把一段**图片字节**存进应用文档目录，返回稳定路径。
  ///
  /// ⚠️ **为什么不在这里压缩**：压缩是 image_picker 那一侧的事（选图时
  /// 就压好了）⇒ ⇒ 这里只管**搬** ⇒ ⇒ 同一份实现对「相册选的图」与
  /// 「对话里生成的图」一视同仁。
  static Future<String> saveImageBytes(
    List<int> bytes, {
    String extension = '.png',
  }) async {
    final docs = await getApplicationDocumentsDirectory();
    final target = File('${docs.path}/$_baseName$extension');
    await target.writeAsBytes(bytes);
    return target.path;
  }

  /// 把一段**视频字节**存进应用文档目录，返回稳定路径。
  ///
  /// ⚠️ **为什么要搬进来**：CDN 直链**有时效** ⇒ ⇒ 直接拿链接当背景
  /// ⇒ ⇒ 几天后背景自己没了 ⇒ ⇒ 必须落一份**自己的**。
  static Future<String> saveVideoBytes(
    List<int> bytes, {
    String extension = '.mp4',
  }) async {
    final docs = await getApplicationDocumentsDirectory();
    final target = File('${docs.path}/$_baseName$extension');
    await target.writeAsBytes(bytes);
    return target.path;
  }

  /// 删掉旧背景文件（换图 / 恢复默认时清尾巴）。
  ///
  /// 删不掉不算失败 —— 新背景已经生效，旧文件留着只是占点磁盘。
  static Future<void> deleteIfExist(String? path) async {
    if (path == null || path.isEmpty) return;
    try {
      final file = File(path);
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {
      // 旧文件删不掉不阻塞新状态。
    }
  }

  /// 「用户刚发的那张图」⇒ 稳定背景副本（2026-12-04）。
  ///
  /// ## 资料库优先、缓存兜底
  ///
  /// ⚠️ 图在**发出那一刻**就归档进了资料库（artifactId，字节在应用文档面）
  /// ⇒ ⇒ 那份**跨缓存清理有效**；进程内记的缓存路径（`scaled_…jpg`）是
  /// 弱的那份 —— 缓存目录随时可能被系统清掉 ⇒ ⇒ **顺序不能反**。
  ///
  /// ⚠️ 归档失败 / 旧轮没有引用 ⇒ 缓存那份照旧能兜住；两份都取不到 ⇒
  /// **响亮失败**（带原因）——「背景没设」绝不许长得像「设好了」，模型
  /// 拿到这句还能改走相册那条路（`content_uri`）。
  ///
  /// ⚠️ `fetchArtifact` / `persist` 都**可注入** ⇒ ⇒ 单测不碰资料库、
  /// 不碰文档目录（持久那一半在生产接线里就是 [saveImageBytes]）。
  static Future<String> resolveFromConversation({
    required List<String> artifactIds,
    required String? cachePath,
    required Future<AttachedImageBytes?> Function(String id) fetchArtifact,
    required Future<String> Function(Uint8List bytes, String extension) persist,
  }) async {
    for (final id in artifactIds) {
      final AttachedImageBytes? doc;
      try {
        doc = await fetchArtifact(id);
      } catch (_) {
        continue; // 这份取不出 ⇒ 试下一份，最后还有缓存兜底。
      }
      if (doc == null) continue;
      return await persist(doc.bytes, _extensionForMime(doc.mime));
    }
    if (cachePath != null && cachePath.isNotEmpty) {
      try {
        final file = File(cachePath);
        if (await file.exists()) {
          final bytes = await file.readAsBytes();
          return await persist(bytes, _extensionFromPath(cachePath));
        }
      } catch (_) {
        // 缓存那份读不出 ⇒ 落到下面的响亮失败，不吞。
      }
    }
    throw StateError(
      'no image was attached in this conversation — ask the user to send '
      'the picture, or use content_uri from photos_list_recent',
    );
  }

  /// mime ⇒ 扩展名（认得常见的两种，认不出按 jpg 落）。
  static String _extensionForMime(String mime) {
    final normalized = mime.split(';').first.trim().toLowerCase();
    return normalized == 'image/png' ? '.png' : '.jpg';
  }

  /// 路径 ⇒ 扩展名（没有扩展名按 jpg 落）。
  static String _extensionFromPath(String path) {
    final dot = path.lastIndexOf('.');
    return (dot >= 0 && dot < path.length - 1) ? path.substring(dot) : '.jpg';
  }
}

/// 资料库里取回的那份图（字节 ＋ 类型）。
class AttachedImageBytes {
  final Uint8List bytes;
  final String mime;

  const AttachedImageBytes(this.bytes, this.mime);
}
