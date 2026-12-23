import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../generated/l10n/app_localizations.dart';
import '../services/documents/documents_client.dart';
import '../services/error_exit.dart';
import '../theme/app_colors.dart';
import '../widgets/chat/image_action_sheet.dart';
import '../widgets/chat/media_preview.dart';
import '../widgets/glass_app_bar.dart';
import '../widgets/library/report_viewer_screen.dart';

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

/// **资料库的四档** —— 文档 / 图片 / 视频 / 报告。
///
/// ⚠️ **互斥且穷尽** —— 一行**只**落一档 ⇒ ⇒ 四档条数加起来
/// **等于**总数。「报告」不许同时算进「文档」。
enum LibraryCategory { all, documents, images, videos, reports }

/// **把一份列表分进四档**（纯函数 ⇒ ⇒ 判据能直接测）。
///
/// ⚠️ **一个地方只有这一份** —— 屏上的分档与判据同源
/// ⇒ ⇒ 不会「界面跟判据走了」。
List<LibraryDocument> bucketByCategory(
  List<LibraryDocument> docs,
  LibraryCategory category,
) {
  switch (category) {
    case LibraryCategory.all:
      return docs;
    case LibraryCategory.documents:
      return docs.where((d) => d.isDocument).toList();
    case LibraryCategory.images:
      return docs.where((d) => d.isImage).toList();
    case LibraryCategory.videos:
      return docs.where((d) => d.isVideo).toList();
    case LibraryCategory.reports:
      return docs.where((d) => d.isReport).toList();
  }
}

class _LibraryScreenState extends ConsumerState<LibraryScreen> {
  List<LibraryDocument>? _items;
  String? _error;
  LibraryCategory _category = LibraryCategory.all;
  /// 缩略图字节缓存（一次会话内不重复下载同一张图）。
  final Map<String, Uint8List> _thumbCache = <String, Uint8List>{};
  /// **预览重入闸** —— 全屏预览开着的时候不许再开第二层。
  bool _previewOpen = false;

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
        // ⚠️ **列的是**「文件与产物**」全部**（不只是产物）。
        //
        // 为什么改了：分档是**文档 / 图片 / 视频 / 报告**⇒ ⇒ 这是**文件**的
        // 分类，不是「产物」的分类 ⇒ ⇒ 而手机上**没有「资源管理」那一面**
        // （桌面端才有）⇒ ⇒ 若只收产物，**用户传上来的报告永远看不到**
        // ⇒ ⇒ 那个分档会永远是空的 ⇒ ⇒ 一个永远空的分档就是假功能。
        //
        // 且每行都带着**自己的 kind**（产物 / 文件）⇒ ⇒ 两者不会在屏上混成一个。
        _items = docs;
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

  List<LibraryDocument> get _filtered =>
      bucketByCategory(_items ?? const <LibraryDocument>[], _category);

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scheme = Theme.of(context).colorScheme;
    final images = _filtered.where((d) => d.isImage).toList();
    final videos = _filtered.where((d) => d.isVideo).toList();
    final docs = _filtered.where((d) => d.isDocument).toList();
    final reports = _filtered.where((d) => d.isReport).toList();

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
                // ⚠️ **Wrap 不是 Row** —— 五个 chip 在窄屏上**必须能换行**
                // ⇒ ⇒ 否则最右那个（报告）被挤出屏外 ⇒ ⇒ 那一类点不到。
                child: Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    _categoryChip(
                        l10n, LibraryCategory.all, l10n.libraryFilterAll),
                    _categoryChip(l10n, LibraryCategory.documents,
                        l10n.libraryFilterDocuments),
                    _categoryChip(
                        l10n, LibraryCategory.images, l10n.libraryFilterImages),
                    _categoryChip(
                        l10n, LibraryCategory.videos, l10n.libraryFilterVideos),
                    _categoryChip(l10n, LibraryCategory.reports,
                        l10n.libraryFilterReports),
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
                            : _filtered.isEmpty
                                // ⚠️ **「这一类空」与「整个库空」不是一件事**
                                // ⇒ ⇒ 切到「报告」一档、而库里还有图片 ⇒ ⇒ 那是
                                // 「这一类还是空的」，不是「你的文件都没了」。
                                ? _categoryEmptyState(context, l10n, scheme)
                                : RefreshIndicator(
                                onRefresh: _reload,
                                child: CustomScrollView(
                                  physics:
                                      const AlwaysScrollableScrollPhysics(),
                                  slivers: [
                                    if (reports.isNotEmpty)
                                      SliverPadding(
                                        padding:
                                            const EdgeInsets.fromLTRB(16, 8, 16, 0),
                                        sliver: SliverList.builder(
                                          itemCount: reports.length,
                                          itemBuilder: (context, i) => _fileTile(
                                              context, l10n, scheme, reports[i],
                                              isReport: true),
                                        ),
                                      ),
                                    if (docs.isNotEmpty)
                                      SliverPadding(
                                        padding:
                                            const EdgeInsets.fromLTRB(16, 8, 16, 0),
                                        sliver: SliverList.builder(
                                          itemCount: docs.length,
                                          itemBuilder: (context, i) => _fileTile(
                                              context, l10n, scheme, docs[i],
                                              isReport: false),
                                        ),
                                      ),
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

  Widget _categoryChip(
    AppLocalizations l10n,
    LibraryCategory value,
    String label,
  ) {
    return ChoiceChip(
      label: Text(label),
      selected: _category == value,
      onSelected: (_) => setState(() => _category = value),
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

  /// **「这一类还是空的」** —— 与「整个库还是空的」不同。
  Widget _categoryEmptyState(
    BuildContext context,
    AppLocalizations l10n,
    ColorScheme scheme,
  ) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Text(
          l10n.libraryEmptyCategory,
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
        ),
      ),
    );
  }

  // ---- 报告／文档条目 -------------------------------------------------------

  /// **一份报告或文档** —— 名字 ＋ 大小 ＋ **能做什么**。
  ///
  /// ⚠️ **能做什么按格式说** ⇒ ⇒ 纯文本族（HTML／Markdown／…）⇒ ⇒ App 里直接看；
  /// **别的格式**（PDF 那些）⇒ ⇒ 看不了 ⇒ ⇒ 只给「下载到本机」
  /// ⇒ ⇒ **不许**给一个点了没反应的眼睛。
  Widget _fileTile(
    BuildContext context,
    AppLocalizations l10n,
    ColorScheme scheme,
    LibraryDocument doc, {
    required bool isReport,
  }) {
    final canPreview = doc.isTextual;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          Icon(
            isReport
                ? Icons.description_outlined
                : Icons.insert_drive_file_outlined,
            size: 28,
          ),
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
                  '${doc.mime} · ${_sizeLabel(doc.size)} · '
                  '${doc.isArtifact ? l10n.libraryKindArtifact : l10n.libraryKindFile}',
                  style:
                      TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
          if (canPreview)
            IconButton(
              tooltip: isReport
                  ? l10n.libraryOpenReport
                  : l10n.libraryOpenDocument,
              icon: const Icon(Icons.open_in_new, size: 20),
              onPressed: () => _openDocument(context, doc),
            )
          else
            IconButton(
              tooltip: l10n.libraryDownloadFile,
              icon: const Icon(Icons.download_outlined, size: 20),
              onPressed: () => _downloadToDevice(context, doc),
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

  /// **打开一份报告／文档** —— App 里一个 webview。
  void _openDocument(BuildContext context, LibraryDocument doc) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ReportViewerScreen(document: doc),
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

  /// **全屏看图** —— **只有一层预览**（2026-12-04 用户逐字：「资料库中
  /// 的图片点击可以预览两次」）。
  ///
  /// ⚠️ **病根是「两张皮」**：这一页原先自己写了一个 `showDialog` 的
  /// 全屏框，框里又塞了 `LongPressImage` ⇒ ⇒ 而 `LongPressImage` 的
  /// **单击 ⇒ 再开一层**预览 ⇒ ⇒ 点一下看两层、关掉一层又露出下一层
  /// ⇒ ⇒ 「预览两次」那一族。
  /// ⇒ ⇒ 治法＝**只走共享那一层**（`openImagePreview` ⇒ 对话里也是
  /// 它）⇒ ⇒ **预览只有一份**（抄第二份迟早漂）。
  ///
  /// ⚠️ **长按动作不丢**：共享那层支持注入长按 ⇒ ⇒ 存相册／分享仍在。
  Future<void> _viewImage(BuildContext context, LibraryDocument doc) async {
    // ⚠️ **重入闸** —— 这一格是 `async`（先 `await _bytesOf`）⇒ ⇒
    // 连点两下**各自**会推一条路由 ⇒ ⇒ 那还是「预览两次」那一族
    // ⇒ ⇒ 预览开着的时候**不许再开第二层**。
    if (_previewOpen) return;
    _previewOpen = true;
    try {
      final bytes = await _bytesOf(context, doc);
      if (bytes == null || !context.mounted) return;
      await openImagePreview(
        context,
        bytes: bytes,
        onLongPress: (ctx) => showImageActionsForBytes(ctx, bytes),
      );
    } finally {
      // ⚠️ **预览关掉了才放行**（`openImagePreview` 的 Future 在路由
      // 被摘掉时才落定）⇒ ⇒ 闸不早放、也不晚放。
      _previewOpen = false;
    }
  }

  /// **取字节** —— 缩略图缓存里有就用；没有就**当场取回**。
  ///
  /// ⚠️ 以前这一格是 `if (bytes == null) return;` ⇒ ⇒ 点一个还没加载完
  /// 的格子**什么都不发生** ⇒ ⇒ 「点了没反应」那一族 ⇒ ⇒ 现在**当场
  /// 取回**；取不回 ⇒ ⇒ **原话说出来**（不许静默吞掉）。
  Future<Uint8List?> _bytesOf(
    BuildContext context,
    LibraryDocument doc,
  ) async {
    final cached = _thumbCache[doc.id];
    if (cached != null) return cached;
    try {
      final content = await ref.read(documentsClientProvider).download(doc.id);
      if (!mounted) return null;
      setState(() => _thumbCache[doc.id] = content.bytes);
      return content.bytes;
    } catch (e) {
      if (!context.mounted) return null;
      ErrorExit.show('$e', kind: ErrorExitKind.error, context: context);
      return null;
    }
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
            onPressed: () => _downloadToDevice(context, doc),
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

  /// **下载到本机** —— 任何一档（视频／报告／PDF）都行。
  ///
  /// ⚠️ **名字不空就原样用** ⇒ ⇒ 不自作主张改名（下载后的文件名
  /// 要与索引行里的名字一致）。
  Future<void> _downloadToDevice(
      BuildContext context, LibraryDocument doc) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final content =
          await ref.read(documentsClientProvider).download(doc.id);
      final docs = await getApplicationDocumentsDirectory();
      final dir = Directory(p.join(docs.path, 'library'));
      if (!dir.existsSync()) dir.createSync(recursive: true);
      final name = doc.name.isEmpty
          ? 'file-${DateTime.now().millisecondsSinceEpoch}'
          : doc.name;
      final file = File(p.join(dir.path, name));
      await file.writeAsBytes(content.bytes, flush: true);
      messenger.showSnackBar(SnackBar(
        content: Text(l10n?.libraryDownloadedTo(file.path) ?? file.path),
      ));
    } catch (e) {
      ErrorExit.show('$e', kind: ErrorExitKind.error, messenger: messenger);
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
    // ⚠️ **提前把 messenger 取好** —— 下面有 await ⇒ ⇒ 不许再碰 context。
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
        ErrorExit.show(note, kind: ErrorExitKind.error, messenger: messenger);
      }
    } catch (e) {
      ErrorExit.show('$e', kind: ErrorExitKind.error, messenger: messenger);
    }
  }
}
