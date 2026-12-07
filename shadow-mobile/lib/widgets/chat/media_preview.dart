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
///
/// ⚠️ **长按动作是「注入」进来的**（[onLongPress]）⇒ ⇒ 这一页**不依赖**
/// 动作表那一张皮（动作表反过来依赖本文件 ⇒ ⇒ 直接 import 会成环）
/// ⇒ ⇒ 由调用方（聊天里的图 / 资料库的格子）自己接上那一条路。
/// ⇒ ⇒ **「预览只有这一份」与「动作只有一条路」两条纪律同时成立**。
Future<void> openImagePreview(
  BuildContext context, {
  Uint8List? bytes,
  String? path,
  Future<void> Function(BuildContext context)? onLongPress,
}) {
  return Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => ImagePreviewPage(
        bytes: bytes,
        path: path,
        onLongPress: onLongPress,
      ),
    ),
  );
}

/// 全屏图片页：黑底、可缩放（[InteractiveViewer]）、单击或 ✕ 关闭。
///
/// ⚠️ **单击只关闭、绝不「再开一层」** ⇒ ⇒ 这一页是**唯一**的预览皮
/// （资料库那一格曾经自己写了一个全屏框、框里再套一张能点的图 ⇒ ⇒
/// 点一下看两层 ⇒ ⇒ 「预览两次」那一族；治法＝**只走这一页**）。
class ImagePreviewPage extends StatelessWidget {
  final Uint8List? bytes;
  final String? path;

  /// 长按这一页 ⇒ ⇒ 调它（存相册 / 分享……）。**不注入就没有长按**。
  final Future<void> Function(BuildContext context)? onLongPress;

  const ImagePreviewPage({
    super.key,
    this.bytes,
    this.path,
    this.onLongPress,
  });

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
              // ⚠️ **手势层在 InteractiveViewer 里面** —— 放在**外面**的话，
              // InteractiveViewer 自己的缩放识别器会在手势场里**先赢**
              // （它抬手时也会 resolve 成 accepted）⇒ ⇒ 外层的单击
              // 永远收不到 ⇒ ⇒ 「点一下关不掉」。
              // 放**里面** ⇒ ⇒ 我们的单击／长按**更深** ⇒ ⇒ 抬手时先赢；
              // 而**移动／双指**那一支（缩放）仍在祖先处 ⇒ ⇒ 拖动照样
              // 缩放（那时单击／长按会被手势场判负 ⇒ ⇒ 拖完不会误关）。
              child: InteractiveViewer(
                maxScale: 6,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  // 单击 ⇒ 关闭（点哪儿都行 —— 这一层铺满视口）。
                  onTap: () => Navigator.of(context).maybePop(),
                  // ⚠️ **长按 ⇒ 动作**（存相册 / 分享）—— **由调用方注入**
                  // ⇒ ⇒ 这一页自己不认识动作表（免得两边互相 import 成环）。
                  // ⚠️ **长按与缩放不抢手势**：长按 ＝ 原地按住不动 ⇒ ⇒
                  // 移动那一支（InteractiveViewer 自己）在位移超阈值时先赢。
                  onLongPress: onLongPress == null
                      ? null
                      : () => onLongPress!(context),
                  // ⚠️ **这一层必须铺满视口** —— `Center` 在松约束下
                  // **缩到孩子那么大**（图片多大就多大）⇒ ⇒ 手势层也
                  // 只剩那么大 ⇒ ⇒ 点图片旁边的黑底**没反应**。
                  // ⇒ `SizedBox.expand` 把手势层铺满 ⇒ ⇒ 点哪儿都算。
                  child: SizedBox.expand(
                    child: Center(child: image),
                  ),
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

// ── 视频首帧封面 ──────────────────────────────────────────────────────────

/// **视频首帧封面** —— 用**第一帧**当封面（2026-11-26 用户逐字：「视频使用
/// 首帧作为封面」）。
///
/// ⚠️ **为什么不用「一个带播放键的方块」**：那不叫封面 ⇒ ⇒ 用户看不到
/// 这段视频讲的是什么 ⇒ ⇒ 认不出是哪一段 ⇒ ⇒ 「预览」这一格等于没有
/// 预览。
///
/// ⚠️ **为什么停在第 0 帧**：封面是封面 ⇒ ⇒ **不自动播**（自动播会在
/// 消息流里自己动起来 ⇒ ⇒ 一堆消息滚过去像幻灯片）⇒ ⇒ 初始化完就把
/// 位置钉在开头。
///
/// ⚠️ **失败要说出来** —— 取不到首帧（文件没了 / 编码不支持 / 插件不在）
/// ⇒ ⇒ 画一块**写明原因**的占位 ⇒ ⇒ 不许画一张纯黑当封面。
class VideoPosterFrame extends StatefulWidget {
  /// 本机文件（用户发进来的视频）。
  final String? path;

  /// 远端直链（工具产出的视频）。
  final String? url;

  final double width;
  final double height;
  final BorderRadius borderRadius;

  const VideoPosterFrame({
    super.key,
    this.path,
    this.url,
    this.width = 180,
    this.height = 240,
    this.borderRadius = const BorderRadius.all(Radius.circular(12)),
  });

  @override
  State<VideoPosterFrame> createState() => _VideoPosterFrameState();
}

class _VideoPosterFrameState extends State<VideoPosterFrame> {
  VideoPlayerController? _controller;
  String? _error;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    try {
      final local = widget.path;
      final remote = widget.url;
      if ((local == null || local.isEmpty) &&
          (remote == null || remote.isEmpty)) {
        setState(() => _error = 'no video source');
        return;
      }
      final controller =
          (local != null && local.isNotEmpty)
          ? VideoPlayerController.file(File(local))
          : VideoPlayerController.networkUrl(Uri.parse(remote!));
      await controller.initialize();
      if (!mounted) {
        controller.dispose();
        return;
      }
      setState(() {
        _controller = controller;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = '$e');
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    final scheme = Theme.of(context).colorScheme;
    Widget child;
    if (controller != null) {
      // ⚠️ **按视频自己的比例**画（不拉伸）⇒ ⇒ 封面不变形。
      final aspect = controller.value.aspectRatio;
      child = AspectRatio(
        aspectRatio: (aspect.isFinite && aspect > 0) ? aspect : 16 / 9,
        child: VideoPlayer(controller),
      );
    } else if (_error != null) {
      child = _PosterError(text: _error!);
    } else {
      child = const Center(
        child: SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      );
    }
    return SizedBox(
      width: widget.width,
      height: widget.height,
      child: ClipRRect(
        borderRadius: widget.borderRadius,
        child: ColoredBox(
          color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
          child: Center(child: child),
        ),
      ),
    );
  }
}

/// **首帧取不到时的占位** —— 写明原因（不许纯黑假装有封面）。
class _PosterError extends StatelessWidget {
  final String text;

  const _PosterError({required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(8),
      child: Center(
        child: Text(
          text,
          textAlign: TextAlign.center,
          maxLines: 3,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
            fontSize: 11,
          ),
        ),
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

/// **聊天背景视频** —— 循环、静音、铺满整页。
///
/// ⚠️ **为什么静音**：背景是**装饰**，出声会盖住对话（更盖住朗读）
/// ⇒ ⇒ 视频当背景**永远**不出声。
///
/// ⚠️ **放不了就不放** —— 退回默认渐变底 ⇒ ⇒ 不许黑屏（背景没了也
/// 不该让对话页变成一块黑）。
class ChatVideoBackground extends StatefulWidget {
  final String path;

  const ChatVideoBackground({super.key, required this.path});

  @override
  State<ChatVideoBackground> createState() => _ChatVideoBackgroundState();
}

class _ChatVideoBackgroundState extends State<ChatVideoBackground> {
  VideoPlayerController? _controller;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    try {
      final controller = VideoPlayerController.file(File(widget.path));
      await controller.initialize();
      await controller.setLooping(true);
      await controller.setVolume(0);
      await controller.play();
      if (!mounted) {
        controller.dispose();
        return;
      }
      setState(() => _controller = controller);
    } catch (_) {
      // ⚠️ **放不了就不放** —— 聊天页退回默认渐变底（不黑屏）。
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    if (controller == null) return const SizedBox.shrink();
    return FittedBox(
      fit: BoxFit.cover,
      child: SizedBox(
        width: controller.value.size.width,
        height: controller.value.size.height,
        child: VideoPlayer(controller),
      ),
    );
  }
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
///
/// ⚠️ **首帧当封面**（2026-11-26 用户逐字：「视频使用首帧作为封面」）
/// ⇒ ⇒ 工具产出的视频也走**同一份**首帧实现（`VideoPosterFrame`）⇒ ⇒
/// 两处渲染点**不会各画一个样子**。
///
/// ⚠️ **归档那份优先** —— CDN 直链有时效 ⇒ ⇒ 取回字节落到临时目录再
/// 取首帧 ⇒ ⇒ 链接过期了封面还在。
class VideoPreviewTile extends ConsumerStatefulWidget {
  final VideoPreviewSource source;
  final VideoControllerFactory? controllerFactory;

  const VideoPreviewTile({
    super.key,
    required this.source,
    this.controllerFactory,
  });

  @override
  ConsumerState<VideoPreviewTile> createState() => _VideoPreviewTileState();
}

class _VideoPreviewTileState extends ConsumerState<VideoPreviewTile> {
  /// 归档那份取回后的本地文件（首帧从它取）。
  String? _localPath;
  String? _error;

  @override
  void initState() {
    super.initState();
    _resolveLocal();
  }

  Future<void> _resolveLocal() async {
    final artifactId = widget.source.artifactId;
    if (artifactId == null || artifactId.isEmpty) return;
    try {
      final content = await ref
          .read(documentsClientProvider)
          .download(artifactId);
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/shadow-video-poster-$artifactId.mp4');
      await file.writeAsBytes(content.bytes);
      if (!mounted) return;
      setState(() => _localPath = file.path);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = AppLocalizations.of(context);
    final local = _localPath;
    return GestureDetector(
      onTap: () => openVideoPreview(
        context,
        widget.source,
        controllerFactory: widget.controllerFactory,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Stack(
            children: [
              VideoPosterFrame(
                path: local,
                url: local == null ? widget.source.url : null,
                width: 240,
                height: 135,
                borderRadius: const BorderRadius.all(Radius.circular(8)),
              ),
              Positioned.fill(
                child: Center(
                  child: Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.black.withValues(alpha: 0.45),
                    ),
                    child: const Icon(
                      Icons.play_arrow,
                      color: Colors.white,
                      size: 24,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            l10n?.videoTapToPlay ?? 'Tap to play video',
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            overflow: TextOverflow.ellipsis,
          ),
          // ⚠️ **取回失败要说出来** —— 不许一块空白当封面（那等于
          // 「视频没了」，而真相是「封面没取到」）。
          if (_error != null)
            Text(
              _error!,
              style: TextStyle(fontSize: 11, color: scheme.error),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
        ],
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
