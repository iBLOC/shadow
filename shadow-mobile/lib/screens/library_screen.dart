import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../generated/l10n/app_localizations.dart';
import '../services/documents/documents_client.dart';
import '../theme/app_colors.dart';
import '../widgets/chat/image_action_sheet.dart';
import '../widgets/chat/media_preview.dart';
import '../widgets/glass_app_bar.dart';

/// **资料库** —— 生成的产物（图片／视频）归档的那一页。
///
/// ## 它是什么
///
/// 「聊天里生成的东西不该重生一次就丢一次」：`generate_image` /
/// `generate_video` 执行时把产物**当场归档**进海马体的文档面
/// （`kind=artifact`）⇒ 这一页把它列出来：能看、能存进相册、能删。
/// 重开会话时聊天里那张图也从**同一个**地方取回字节
/// （`widgets/chat/artifact_image.dart`）⇒ ⇒ **一个存储面，两个读者**。
///
/// ⚠️ **旧会话救不回来** —— 资料库上线**之前**生成的图，字节从未落盘
/// （当时只在内存里）⇒ ⇒ 它们不在这一页上，这不是缺陷，是历史。
///
/// ⚠️ **删除的三件事实分开说**（契约见 `documents_client.dart`）：
/// 索引行删了没、字节删了没、字节为什么没删 —— 不合成一句「删掉了」。
class LibraryScreen extends ConsumerStatefulWidget {
  const LibraryScreen({super.key});

  @override
  ConsumerState<LibraryScreen> createState() => _LibraryScreenState();
}

enum _LibraryFilter { all, images, videos }

class _LibraryScreenState extends ConsumerState<LibraryScreen> {
  List<LibraryDocument>? _items;
  String? _error;
  _LibraryFilter _filter = _LibraryFilter.all;
  /// 缩略图字节缓存（一次会话内不重复下载同一张图）。
  final Map<String, Uint8List> _thumbCache = <String, Uint8List>{};

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    try {
      final docs = await ref.read(documentsClientProvider).list(limit: 200);
      if (!mounted) return;
      setState(() {
        // ⚠️ 只收**产物**那一档 —— 用户自己传的资源（资源管理那一面）
        // 不该混进资料库（`kind` 是上传时写死的 `artifact`）。
        _items = docs.where((d) => d.kind == 'artifact').toList();
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _items = null;
      });
    }
  }

  List<LibraryDocument> get _filtered {
    final items = _items ?? const <LibraryDocument>[];
    return switch (_filter) {
      _LibraryFilter.all => items,
      _LibraryFilter.images => items.where((d) => d.isImage).toList(),
      _LibraryFilter.videos => items.where((d) => d.isVideo).toList(),
    };
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scheme = Theme.of(context).colorScheme;
    final images = _filtered.where((d) => d.isImage).toList();
    final videos = _filtered.where((d) => d.isVideo).toList();

    return Scaffold(
      appBar: GlassAppBar(
        title: l10n.libraryTitle,
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _reload),
        ],
      ),
      body: Container(
        decoration: BoxDecoration(
          gradient: isDark ? AppColors.darkGradient : AppColors.lightGradient,
        ),
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Row(
                  children: [
                    _filterChip(l10n, _LibraryFilter.all, l10n.libraryFilterAll),
                    const SizedBox(width: 8),
                    _filterChip(
                        l10n, _LibraryFilter.images, l10n.libraryFilterImages),
                    const SizedBox(width: 8),
                    _filterChip(
                        l10n, _LibraryFilter.videos, l10n.libraryFilterVideos),
                  ],
                ),
              ),
              Expanded(
                child: _error != null
                    ? _honestError(context, l10n, scheme)
                    : _items == null
                        ? const Center(child: CircularProgressIndicator())
                        : _items!.isEmpty
                            ? _emptyState(context, l10n, scheme)
                            : RefreshIndicator(
                                onRefresh: _reload,
                                child: CustomScrollView(
                                  physics:
                                      const AlwaysScrollableScrollPhysics(),
                                  slivers: [
                                    if (videos.isNotEmpty)
                                      SliverPadding(
                                        padding:
                                            const EdgeInsets.fromLTRB(16, 8, 16, 0),
                                        sliver: SliverList.builder(
                                          itemCount: videos.length,
                                          itemBuilder: (context, i) =>
                                              _videoTile(context, l10n, scheme, videos[i]),
                                        ),
                                      ),
                                    if (images.isNotEmpty)
                                      SliverPadding(
                                        padding: const EdgeInsets.all(16),
                                        sliver: SliverGrid(
                                          gridDelegate:
                                              const SliverGridDelegateWithMaxCrossAxisExtent(
                                            maxCrossAxisExtent: 130,
                                            mainAxisSpacing: 8,
                                            crossAxisSpacing: 8,
                                            childAspectRatio: 0.85,
                                          ),
                                          delegate: SliverChildBuilderDelegate(
                                            (context, i) => _imageTile(context, images[i]),
                                            childCount: images.length,
                                          ),
                                        ),
                                      ),
                                    const SliverToBoxAdapter(
                                        child: SizedBox(height: 24)),
                                  ],
                                ),
                              ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _filterChip(AppLocalizations l10n, _LibraryFilter value, String label) {
    return ChoiceChip(
      label: Text(label),
      selected: _filter == value,
      onSelected: (_) => setState(() => _filter = value),
    );
  }

  Widget _honestError(
    BuildContext context,
    AppLocalizations l10n,
    ColorScheme scheme,
  ) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.cloud_off_outlined, size: 40, color: scheme.error),
            const SizedBox(height: 12),
            Text(
              l10n.libraryLoadFailed(_error ?? ''),
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, color: scheme.onSurface),
            ),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _reload, child: Text(l10n.retry)),
          ],
        ),
      ),
    );
  }

  Widget _emptyState(
    BuildContext context,
    AppLocalizations l10n,
    ColorScheme scheme,
  ) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.photo_library_outlined,
                size: 48, color: scheme.onSurfaceVariant),
            const SizedBox(height: 12),
            Text(
              l10n.libraryEmpty,
              textAlign: TextAlign.center,
              style: TextStyle(
                  fontSize: 13, color: scheme.onSurfaceVariant, height: 1.5),
            ),
          ],
        ),
      ),
    );
  }

  // ---- 图片格子 -----------------------------------------------------------

  Widget _imageTile(BuildContext context, LibraryDocument doc) {
    final scheme = Theme.of(context).colorScheme;
    final cached = _thumbCache[doc.id];
    return GestureDetector(
      onTap: () => _viewImage(context, doc),
      onLongPress: () => _confirmDelete(context, doc),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (cached != null)
              Image.memory(cached, fit: BoxFit.cover)
            else
              FutureBuilder<Uint8List>(
                future: _thumbOf(doc),
                builder: (context, snap) {
                  if (snap.connectionState == ConnectionState.done &&
                      snap.hasData) {
                    return Image.memory(snap.data!, fit: BoxFit.cover);
                  }
                  if (snap.hasError) {
                    return Container(
                      color: scheme.surfaceContainerHighest,
                      alignment: Alignment.center,
                      padding: const EdgeInsets.all(6),
                      child: Text(
                        '${snap.error}',
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                            fontSize: 9, color: scheme.onSurfaceVariant),
                      ),
                    );
                  }
                  return Container(
                    color: scheme.surfaceContainerHighest,
                    child: const Center(
                      child: SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    ),
                  );
                },
              ),
            // 长按删除的提示（一次会话内告诉一次就够 —— 别把每个格子都糊满）。
            Positioned(
              right: 4,
              bottom: 4,
              child: Icon(Icons.touch_app_outlined,
                  size: 14, color: scheme.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }

  Future<Uint8List> _thumbOf(LibraryDocument doc) async {
    final content =
        await ref.read(documentsClientProvider).download(doc.id);
    if (mounted) setState(() => _thumbCache[doc.id] = content.bytes);
    return content.bytes;
  }

  /// 全屏看图 —— 长按 ⇒ 存相册 / 分享（与聊天里那张同一套动作）。
  void _viewImage(BuildContext context, LibraryDocument doc) {
    final bytes = _thumbCache[doc.id];
    if (bytes == null) return;
    showDialog<void>(
      context: context,
      useSafeArea: false,
      barrierColor: Colors.black87,
      builder: (dialogContext) => Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: Stack(
          children: [
            Center(
              child: InteractiveViewer(
                maxScale: 5,
                child: LongPressImage(bytes: bytes, fit: BoxFit.contain),
              ),
            ),
            Positioned(
              top: 40,
              right: 16,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                onPressed: () => Navigator.of(dialogContext).pop(),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ---- 视频条目 -----------------------------------------------------------

  Widget _videoTile(
    BuildContext context,
    AppLocalizations l10n,
    ColorScheme scheme,
    LibraryDocument doc,
  ) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          const Icon(Icons.videocam_outlined, size: 28),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  doc.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13),
                ),
                const SizedBox(height: 2),
                Text(
                  _sizeLabel(doc.size),
                  style: TextStyle(
                      fontSize: 11, color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
          // ✅ **播放**（2026-11-23）—— 这一格以前**只有下载、没有「看」**
          // ⇒ ⇒ 用户在资料库里看到视频**点不开** ⇒ ⇒ 「文件库里无法播放
          // 视频」的移动端那一半。
          // ⚠️ **复用那一个预览入口**（`media_preview.dart` 的
          // `openVideoPreview`）⇒ ⇒ 里面已有「按 artifactId 取回字节再播」
          // 的通道 ⇒ ⇒ **不另写第二套播放器**（抄第二份迟早漂）。
          IconButton(
            tooltip: l10n.libraryPlayVideo,
            icon: const Icon(Icons.play_circle_outline, size: 22),
            onPressed: () => openVideoPreview(
              context,
              VideoPreviewSource(artifactId: doc.id),
            ),
          ),
          // 「下载到本机」**留着**（不是唯一出路 —— 用户要拿别的播放器打开）。
          IconButton(
            tooltip: l10n.libraryDownloadVideo,
            icon: const Icon(Icons.download_outlined, size: 20),
            onPressed: () => _downloadVideo(context, doc),
          ),
          IconButton(
            tooltip: l10n.commonDelete,
            icon: Icon(Icons.delete_outline,
                size: 20, color: scheme.error.withValues(alpha: 0.8)),
            onPressed: () => _confirmDelete(context, doc),
          ),
        ],
      ),
    );
  }

  Future<void> _downloadVideo(BuildContext context, LibraryDocument doc) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final content =
          await ref.read(documentsClientProvider).download(doc.id);
      final docs = await getApplicationDocumentsDirectory();
      final dir = Directory(p.join(docs.path, 'library'));
      if (!dir.existsSync()) dir.createSync(recursive: true);
      final name = doc.name.isEmpty
          ? 'video-${DateTime.now().millisecondsSinceEpoch}.mp4'
          : doc.name;
      final file = File(p.join(dir.path, name));
      await file.writeAsBytes(content.bytes, flush: true);
      messenger.showSnackBar(SnackBar(
        content: Text(l10n?.libraryDownloadedTo(file.path) ?? file.path),
      ));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  String _sizeLabel(int size) {
    if (size < 1024) return '$size B';
    if (size < 1024 * 1024) return '${(size / 1024).toStringAsFixed(1)} KB';
    return '${(size / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  // ---- 删除（三件事实分开说） ----------------------------------------------

  Future<void> _confirmDelete(BuildContext context, LibraryDocument doc) async {
    final l10n = AppLocalizations.of(context);
    if (l10n == null) return;
    final messenger = ScaffoldMessenger.of(context);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.commonDelete),
        content: Text(l10n.commonDeleteConfirmNamed(doc.name)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(l10n.commonDelete),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      final result =
          await ref.read(documentsClientProvider).remove(doc.id);
      _thumbCache.remove(doc.id);
      await _reload();
      // ⚠️ **三件事实分开说**：行删了、字节删了没、为什么没删
      // —— 合成一句「删掉了」＝ 字节还在时用户被蒙在鼓里。
      final note = result.deleted
          ? (result.bytesDeleted
              ? null
              : (result.bytesError == null
                  ? null
                  : l10n.libraryDeleteBytesRemain(result.bytesError!)))
          : l10n.libraryDeleteFailed;
      if (note != null) {
        messenger.showSnackBar(SnackBar(content: Text(note)));
      }
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }
}
