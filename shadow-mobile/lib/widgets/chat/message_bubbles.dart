import 'dart:io';
import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../multimodal/multimodal.dart';
import 'media_preview.dart';

/// Voice message bubble
class VoiceMessageBubble extends StatelessWidget {
  final int? durationMs;
  final VoidCallback onPlay;

  const VoiceMessageBubble({
    super.key,
    required this.durationMs,
    required this.onPlay,
  });

  String get _durationText {
    if (durationMs == null) return 'Voice';
    final seconds = durationMs! ~/ 1000;
    if (seconds < 60) return '${seconds}s';
    return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkSurface : AppColors.lightSurface,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            icon: Icon(
              Icons.play_circle_fill,
              color: AppColors.primary,
              size: 40,
            ),
            onPressed: onPlay,
            tooltip: 'Play voice message',
          ),
          const SizedBox(width: 8),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Voice message',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: isDark ? Colors.white : Colors.black87,
                ),
              ),
              Text(
                _durationText,
                style: TextStyle(
                  fontSize: 12,
                  color: isDark ? Colors.white60 : Colors.black54,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Image message bubble
class ImageMessageBubble extends StatelessWidget {
  final String? imagePath;
  final VoidCallback? onTap;

  /// ⚠️ **长按** ⇒ ⇒ 「保存到相册 / 分享到微信」（2026-11-17）—— 用户
  /// 自己发进来的那张图**也能带走**（不是只有工具产出的图能）。
  final VoidCallback? onLongPress;

  const ImageMessageBubble({
    super.key,
    required this.imagePath,
    this.onTap,
    this.onLongPress,
  });

  @override
  Widget build(BuildContext context) {
    if (imagePath == null) {
      return GestureDetector(
        onTap: onTap,
        onLongPress: onLongPress,
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.grey[300],
            borderRadius: BorderRadius.circular(12),
          ),
          child: const Icon(Icons.broken_image, color: Colors.grey),
        ),
      );
    }

    final file = File(imagePath!);
    final fileExists = file.existsSync();

    return GestureDetector(
      onTap: onTap,
      onLongPress: onLongPress,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        // ⚠️ **按图片自己的比例画**（2026-11-26 用户逐字：「聊天列表的
        // 图片预览尺寸很奇怪应该直接适配图片尺寸」）⇒ ⇒ 原来这里写死
        // `width: 200, height: 200, fit: BoxFit.cover` ⇒ ⇒ **方形裁切**
        // ⇒ ⇒ 竖图被裁掉两头、横图被裁掉两边 ⇒ ⇒ 看不出那是什么图。
        //
        // ⇒ ⇒ 现在只给**上限**（最大 240×320）⇒ ⇒ `Image` 自己按原图
        // 比例缩放（`BoxFit.contain` ＋ 约束按长宽比缩 ⇒ ⇒ 比例**一点
        // 不变**）⇒ ⇒ 小图不小、大图不撑破。
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 240, maxHeight: 320),
          child: fileExists
              ? Image.file(
                  file,
                  fit: BoxFit.contain,
                  errorBuilder: (context, error, stackTrace) {
                    return const _MissingMediaBox(
                      icon: Icons.broken_image,
                    );
                  },
                )
              : const _MissingMediaBox(icon: Icons.image_not_supported),
        ),
      ),
    );
  }
}

/// **取不到画面时的占位** —— 写明「没有」而不是画一张破图假装还在。
class _MissingMediaBox extends StatelessWidget {
  final IconData icon;
  final String? label;

  const _MissingMediaBox({required this.icon, this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 200,
      height: 200,
      color: Colors.grey[300],
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: Colors.grey, size: 48),
            if (label != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  label!,
                  style: TextStyle(fontSize: 12, color: Colors.grey[700]),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Audio message bubble
class AudioMessageBubble extends StatelessWidget {
  final VoidCallback onPlay;

  const AudioMessageBubble({super.key, required this.onPlay});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkSurface : AppColors.lightSurface,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            icon: Icon(
              Icons.play_circle_fill,
              color: AppColors.primary,
              size: 40,
            ),
            onPressed: onPlay,
            tooltip: 'Play audio',
          ),
          const SizedBox(width: 8),
          Text(
            'Audio message',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w500,
              color: isDark ? Colors.white : Colors.black87,
            ),
          ),
        ],
      ),
    );
  }
}

/// Video message bubble
class VideoMessageBubble extends StatelessWidget {
  final String? videoPath;

  /// ⚠️ **单击 ⇒ ⇒ 全屏播放**（2026-11-20 用户逐字：「对话内容中的图片
  /// 视频支持单击全屏预览」）—— 这一格以前**连 tap 都没有**：用户发了
  /// 一段视频进来，界面上只有一块「Video」牌子，**点它什么也不发生**。
  final VoidCallback? onTap;

  const VideoMessageBubble({super.key, required this.videoPath, this.onTap});

  @override
  Widget build(BuildContext context) {
    // ⚠️ **没有文件** ⇒ ⇒ 说清楚（不许画一个空封面假装有）。
    final path = videoPath;
    if (path == null || path.isEmpty) {
      return const _MissingMediaBox(
        icon: Icons.videocam,
        label: 'Video (no file)',
      );
    }

    // ⚠️ **首帧当封面**（2026-11-26 用户逐字：「视频使用首帧作为封面」）
    // ⇒ ⇒ 原来这一格只有一块「Video」牌子 ⇒ ⇒ 用户根本不知道这段
    // 视频讲的是什么 ⇒ ⇒ 「预览」等于没有预览。
    return GestureDetector(
      onTap: onTap,
      child: Stack(
        children: [
          VideoPosterFrame(path: path, width: 180, height: 240),
          // ⚠️ **播放键** —— 告诉用户这一块能点（全屏播放）。
          Positioned.fill(
            child: Center(
              child: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: Colors.black.withValues(alpha: 0.45),
                ),
                child: const Icon(
                  Icons.play_arrow,
                  color: Colors.white,
                  size: 26,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// File message bubble
class FileMessageBubble extends StatelessWidget {
  final String? filePath;
  final String? fileName;

  const FileMessageBubble({super.key, required this.filePath, this.fileName});

  String get _displayName {
    if (fileName != null && fileName!.isNotEmpty) return fileName!;
    if (filePath == null) return 'File';
    return filePath!.split('/').last;
  }

  String get _fileExtension {
    final name = _displayName;
    final dotIndex = name.lastIndexOf('.');
    if (dotIndex == -1) return '';
    return name.substring(dotIndex + 1).toLowerCase();
  }

  IconData get _fileIcon {
    switch (_fileExtension) {
      case 'pdf':
        return Icons.picture_as_pdf;
      case 'doc':
      case 'docx':
        return Icons.description;
      case 'xls':
      case 'xlsx':
        return Icons.table_chart;
      case 'ppt':
      case 'pptx':
        return Icons.slideshow;
      case 'zip':
      case 'rar':
      case 'tar':
      case 'gz':
        return Icons.folder_zip;
      case 'mp3':
      case 'wav':
      case 'aac':
      case 'flac':
        return Icons.audio_file;
      case 'mp4':
      case 'avi':
      case 'mov':
      case 'mkv':
        return Icons.video_file;
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif':
      case 'webp':
      case 'bmp':
        return Icons.image;
      case 'txt':
      case 'md':
      case 'json':
      case 'xml':
      case 'html':
      case 'css':
      case 'js':
        return Icons.code;
      default:
        return Icons.insert_drive_file;
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkSurface : AppColors.lightSurface,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(_fileIcon, color: AppColors.primary, size: 40),
          const SizedBox(width: 8),
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  _displayName,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w500,
                    color: isDark ? Colors.white : Colors.black87,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                if (_fileExtension.isNotEmpty)
                  Text(
                    _fileExtension.toUpperCase(),
                    style: TextStyle(
                      fontSize: 12,
                      color: isDark ? Colors.white60 : Colors.black54,
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Attachment chip widget for multimodal inputs
class AttachmentChip extends StatelessWidget {
  final MultimodalInputType type;
  final String path;
  final VoidCallback onRemove;

  const AttachmentChip({
    super.key,
    required this.type,
    required this.path,
    required this.onRemove,
  });

  IconData get _icon {
    switch (type) {
      case MultimodalInputType.audio:
        return Icons.mic;
      case MultimodalInputType.image:
        return Icons.image;
      case MultimodalInputType.camera:
        return Icons.camera_alt;
      case MultimodalInputType.file:
        return Icons.insert_drive_file;
      case MultimodalInputType.voice:
        return Icons.voice_chat;
      case MultimodalInputType.video:
        return Icons.videocam;
    }
  }

  String get _label {
    final fileName = path.split('/').last;
    return fileName.length > 15 ? '${fileName.substring(0, 12)}...' : fileName;
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(right: 8),
      child: Chip(
        avatar: Icon(_icon, size: 18),
        label: Text(_label, style: const TextStyle(fontSize: 12)),
        deleteIcon: const Icon(Icons.close, size: 16),
        onDeleted: onRemove,
      ),
    );
  }
}
