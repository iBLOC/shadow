import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:video_player/video_player.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../services/documents/documents_client.dart';

/// **全屏预览 —— 对话里的图与视频共用这一处**（2026-11-20 用户逐字：
/// 「对话内容中的图片 视频支持单击全屏预览」）。
///
/// ⚠️ **为什么单独一个文件**：渲染点有四处（图片气泡、工具卡 b64 图、
/// 资料库 artifact 图、视频气泡 / 工具卡视频块）⇒ ⇒ 预览**只有这一份**
/// ⇒ ⇒ 抄第二份迟早漂（与 `LongPressImage`「两处来源汇成一条动作路」
/// 同一家法）。
///
/// ⚠️ **三态都画**（失败长得像成功那一族的对立面）：加载中 ⇒ 转圈；
/// 取不回／放不了 ⇒ **原话说出来**（不是一张黑屏占位）；就绪 ⇒ 播。

// ── 图片 ──────────────────────────────────────────────────────────────

/// 打开一张图的全屏预览。`bytes`（工具产出 / 资料库取回）与 `path`
/// （用户自己发进来的文件）**两处来源汇成这一个入口**。
Future<void> openImagePreview(
  BuildContext context, {
  Uint8List? bytes,
  String? path,
}) {
  return Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => ImagePreviewPage(bytes: bytes, path: path),
    ),
  );
}

/// 全屏图片页：黑底、可缩放（[InteractiveViewer]）、单击或 ✕ 关闭。
class ImagePreviewPage extends StatelessWidget {
  final Uint8List? bytes;
  final String? path;

  const ImagePreviewPage({super.key, this.bytes, this.path});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    Widget image;
    if (bytes != null) {
      image = Image.memory(
        bytes!,
        fit: BoxFit.contain,
        errorBuilder: (_, e, _) => _PreviewError(text: '$e'),
      );
    } else if (path != null) {
      final file = File(path!);
      image = file.existsSync()
          // ⚠️ **文件没了要说出来**（清缓存 / 换机）——不许画一张破图占位
          // 假装还在。
          ? Image.file(
              file,
              fit: BoxFit.contain,
              errorBuilder: (_, e, _) => _PreviewError(text: '$e'),
            )
          : _PreviewError(
              text: l10n?.previewFileMissing ?? 'file is gone: $path',
            );
    } else {
      image = _PreviewError(text: l10n?.previewNoSource ?? 'no image source');
    }
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Stack(
          children: [
            Positioned.fill(
              // 单击空白 ⇒ 关闭（缩放/平移由 InteractiveViewer 自己接，
              // 不与单击抢手势）。
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => Navigator.of(context).maybePop(),
                child: InteractiveViewer(
                  maxScale: 6,
                  child: Center(child: image),
                ),
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                onPressed: () => Navigator.of(context).maybePop(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PreviewError extends StatelessWidget {
  final String text;

  const _PreviewError({required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Text(
        text,
        style: const TextStyle(color: Colors.white70, fontSize: 13),
        textAlign: TextAlign.center,
      ),
    );
  }
}

// ── 视频 ──────────────────────────────────────────────────────────────

/// 视频来源的**三种形状**（一处枚举，四处渲染点共用）：
/// · [path] —— 本机文件（用户发进来的视频）；
/// · [url] —— 远端直链（generate_video 的 CDN，**有时效**）；
/// · [artifactId] —— 资料库产物（字节在文档面 ⇒ 先取回再播；
///   **优先于 url**——链接过期就永远取不回，归档过就走归档那一份）。
class VideoPreviewSource {
  final String? path;
  final String? url;
  final String? artifactId;

  const VideoPreviewSource({this.path, this.url, this.artifactId});

  /// 有没有可播的东西（processing 形状 ⇒ 没有 ⇒ 不许给可点的块）。
  bool get playable =>
      (artifactId != null && artifactId!.isNotEmpty) ||
      (url != null && url!.isNotEmpty) ||
      (path != null && path!.isNotEmpty);
}

/// **从工具结果里解出视频预览源**（纯函数 ⇒ 判据直接钉）。
///
/// ⚠️ **优先 [VideoPreviewSource.artifactId]**：`generate_video` 的 CDN
/// 链接**有时效**（资料库那一刀的逐字理由）⇒ ⇒ 归档过就走归档那一份
/// （字节在文档面，永不过期）；没归档成功才退回 url（**如实**：链接
/// 哪天过期就播不了，而 `archiveErrorText` 那行小字已经说过了）。
///
/// 解不出（没有 `video` 格／processing 形状／字段空）⇒ `null`
/// ⇒ ⇒ 卡片**不给可点的块**（点不开的块比没有块更糟）。
VideoPreviewSource? videoSourceOfToolResult(Object? result) {
  if (result is! Map) return null;
  final video = result['video'];
  if (video is! Map) return null;
  final source = VideoPreviewSource(
    artifactId: video['artifactId'] as String?,
    url: video['url'] as String?,
  );
  return source.playable ? source : null;
}

/// **控制器工厂（可注入）**——判据给一个假的，就能在不起真播放器的
/// 情况下钉住「三态各自都画」；生产不传 ⇒ 走真 [VideoPlayerController]。
typedef VideoControllerFactory =
    Future<VideoPlayerController> Function(VideoPreviewSource resolved);

Future<VideoPlayerController> _defaultControllerFactory(
  VideoPreviewSource src,
) async {
  final controller = (src.url != null && src.url!.isNotEmpty)
      ? VideoPlayerController.networkUrl(Uri.parse(src.url!))
      : VideoPlayerController.file(File(src.path!));
  await controller.initialize();
  return controller;
}

/// 打开一段视频的全屏播放页。
Future<void> openVideoPreview(
  BuildContext context,
  VideoPreviewSource source, {
  VideoControllerFactory? controllerFactory,
}) {
  return Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => VideoPreviewPage(
        source: source,
        controllerFactory: controllerFactory,
      ),
    ),
  );
}

/// 工具卡 / 气泡里那块**可点的视频**——单击 ⇒ 全屏预览。
class VideoPreviewTile extends StatelessWidget {
  final VideoPreviewSource source;
  final VideoControllerFactory? controllerFactory;

  const VideoPreviewTile({
    super.key,
    required this.source,
    this.controllerFactory,
  });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = AppLocalizations.of(context);
    return GestureDetector(
      onTap: () => openVideoPreview(
        context,
        source,
        controllerFactory: controllerFactory,
      ),
      child: Container(
        height: 72,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            Icon(Icons.play_circle_outline, size: 28, color: scheme.primary),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                l10n?.videoTapToPlay ?? 'Tap to play video',
                style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 全屏视频页：黑底、真播放器、底部控制条（播放/暂停 ＋ 进度 ＋ 时间）。
class VideoPreviewPage extends ConsumerStatefulWidget {
  final VideoPreviewSource source;
  final VideoControllerFactory? controllerFactory;

  const VideoPreviewPage({
    super.key,
    required this.source,
    this.controllerFactory,
  });

  @override
  ConsumerState<VideoPreviewPage> createState() => _VideoPreviewPageState();
}

class _VideoPreviewPageState extends ConsumerState<VideoPreviewPage> {
  VideoPlayerController? _controller;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    try {
      var src = widget.source;
      // 资料库产物 ⇒ **先取字节**（落临时文件再播）——取回失败 ⇒ 如实说，
      // 不许黑屏假装在播。
      if (src.artifactId != null && src.artifactId!.isNotEmpty) {
        final content = await ref
            .read(documentsClientProvider)
            .download(src.artifactId!);
        final dir = await getTemporaryDirectory();
        final file = File(
          '${dir.path}/shadow-artifact-${src.artifactId}.mp4',
        );
        await file.writeAsBytes(content.bytes);
        src = VideoPreviewSource(path: file.path);
      } else if ((src.path == null || src.path!.isEmpty) &&
          (src.url == null || src.url!.isEmpty)) {
        throw StateError('no playable source');
      }
      final factory = widget.controllerFactory ?? _defaultControllerFactory;
      final controller = await factory(src);
      if (!mounted) {
        controller.dispose();
        return;
      }
      setState(() {
        _controller = controller;
        _loading = false;
      });
      controller.addListener(_onControllerChanged);
      controller.play();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  void _onControllerChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _controller?.removeListener(_onControllerChanged);
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Stack(
          children: [
            Positioned.fill(
              child: Center(
                child: _loading
                    ? const CircularProgressIndicator()
                    : _error != null
                    // ⚠️ **放不了要说出来**（链接过期 / 产物被删 /
                    // 编解码不支持）——不是一张黑屏。
                    ? Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          _error!,
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 13,
                          ),
                          textAlign: TextAlign.center,
                        ),
                      )
                    // 类型上「没在加载、没报错、也没有控制器」是到不了的
                    // 状态 ⇒ ⇒ 但仍要说真话（不许黑屏假装在播）。
                    : controller == null
                    ? _PreviewError(
                        text:
                            AppLocalizations.of(context)?.previewNoSource ??
                            'nothing to preview',
                      )
                    : VideoPlayer(controller),
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                onPressed: () => Navigator.of(context).maybePop(),
              ),
            ),
            if (controller != null)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: _VideoControls(controller: controller),
              ),
          ],
        ),
      ),
    );
  }
}

class _VideoControls extends StatelessWidget {
  final VideoPlayerController controller;

  const _VideoControls({required this.controller});

  String _fmt(Duration d) {
    final m = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    final value = controller.value;
    return Container(
      color: Colors.black.withValues(alpha: 0.5),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: Row(
        children: [
          IconButton(
            icon: Icon(
              value.isPlaying ? Icons.pause_circle_outline : Icons.play_circle_outline,
              color: Colors.white,
            ),
            onPressed: () => value.isPlaying ? controller.pause() : controller.play(),
          ),
          Expanded(
            child: VideoProgressIndicator(
              controller,
              allowScrubbing: true,
              colors: const VideoProgressColors(
                playedColor: Colors.white,
                bufferedColor: Colors.white30,
                backgroundColor: Colors.white12,
              ),
            ),
          ),
          Text(
            '${_fmt(value.position)} / ${_fmt(value.duration)}',
            style: const TextStyle(color: Colors.white70, fontSize: 12),
          ),
        ],
      ),
    );
  }
}
