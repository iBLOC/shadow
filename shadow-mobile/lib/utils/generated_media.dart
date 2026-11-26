import 'dart:typed_data';

import '../providers/chat_provider.dart';
import '../services/client_tools/client_tool_registry.dart';
import '../widgets/chat/media_preview.dart';

/// **对话里刚生成的媒体**（图 / 视频）—— 聊天背景的**第二个来源**。
///
/// ⚠️ **为什么要有这一份**（2026-11-26 用户逐字：「设置聊天背景一定需要从
/// 相册获取这个这个不太好 聊天记录的上下文刚生成的图片或者视频都可以作为
/// 聊天背景」）：
/// - 背景**只**能从相册挑 ⇒ ⇒ 用户刚让模型画的那张图**用不上**；
/// - 要先存进相册、再去设置里挑、再选 ⇒ ⇒ 三步 ⇒ ⇒ 那不是「可以用」，
///   那是「你自己折腾去」。
///
/// ⇒ ⇒ 现在**对话里刚生成的那一份**直接能选 ⇒ ⇒ 一步。
class GeneratedMedia {
  /// 视频（否则是图片）。
  final bool isVideo;

  /// 图片：内存里的字节（刚生成、还没归档的那一份）。
  final Uint8List? bytes;

  /// 资料库（文档面）里的那一份 —— **跨重启还在**。
  final String? artifactId;

  /// 视频的 CDN 直链（**有时效** ⇒ ⇒ 落盘前要先取回字节）。
  final String? url;

  final String? mime;
  final String? name;

  const GeneratedMedia({
    required this.isVideo,
    this.bytes,
    this.artifactId,
    this.url,
    this.mime,
    this.name,
  });
}

/// 从对话消息里收出「工具产出的图 / 视频」。
///
/// ⚠️ **一份真源** —— 图片字节走 [imageAttachmentBytesOf]、归档引用走
/// [artifactImageRefsOf]、视频走 [videoSourceOfToolResult] ⇒ ⇒ 与工具卡
/// 画的是**同一份**判定 ⇒ ⇒ 背景里选到的与对话里看到的**是同一张**。
List<GeneratedMedia> generatedMediaOf(List<ChatMessageModel> messages) {
  final out = <GeneratedMedia>[];
  for (final message in messages) {
    final result = message.toolCall?.result;
    if (result == null) continue;
    // ⚠️ **归档优先** —— 资料库那份跨重启还在（内存里那份关掉就没了）。
    final refs = artifactImageRefsOf(result);
    if (refs.isNotEmpty) {
      for (final ref in refs) {
        final id = ref['id'];
        if (id is! String || id.isEmpty) continue;
        out.add(
          GeneratedMedia(
            isVideo: false,
            artifactId: id,
            mime: ref['mime'] as String?,
            name: ref['name'] as String?,
          ),
        );
      }
    } else {
      for (final bytes in imageAttachmentBytesOf(result)) {
        out.add(
          GeneratedMedia(isVideo: false, bytes: bytes, mime: 'image/png'),
        );
      }
    }
    final video = videoSourceOfToolResult(result);
    if (video != null) {
      out.add(
        GeneratedMedia(
          isVideo: true,
          artifactId: video.artifactId,
          url: video.url,
        ),
      );
    }
  }
  return out;
}