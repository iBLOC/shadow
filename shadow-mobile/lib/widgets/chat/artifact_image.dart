import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../services/documents/documents_client.dart';
import 'image_action_sheet.dart';

/// **按引用渲染的一张归档产物图** —— 重开会话时那张图只有 `artifactId`
/// （字节在资料库里，不在会话历史里）⇒ 这里从文档面把字节取回来画。
///
/// ⚠️ **三态都画**（失败长得像成功那一族的对立面）：
/// · 取回中 ⇒ 占位（不闪不跳）；
/// · 取不回（产物被删 / blob 面没配 / 端脑不可达）⇒ **原话说出来**
///   （不是一张破图占位，也不是静默消失）；
/// · 取回 ⇒ 赁 [LongPressImage]（长按 ⇒ 存相册 / 分享，与现场生成的图
///   **同一条动作路**）。
class ArtifactImageTile extends ConsumerWidget {
  final String artifactId;

  const ArtifactImageTile({super.key, required this.artifactId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    return FutureBuilder<LibraryContent>(
      future: ref
          .watch(documentsClientProvider)
          .download(artifactId),
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return const SizedBox(
            height: 160,
            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
          );
        }
        if (snap.hasError) {
          return Container(
            height: 72,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHighest.withValues(alpha: 0.4),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              children: [
                Icon(Icons.image_not_supported_outlined,
                    size: 20, color: scheme.onSurfaceVariant),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${snap.error}',
                    style:
                        TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          );
        }
        return LongPressImage(bytes: snap.data!.bytes);
      },
    );
  }
}
