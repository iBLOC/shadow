import 'package:flutter/material.dart';

/// **「＋」附件入口** —— 相册／文件／拍照。
///
/// ## 为什么抽出来
///
/// ⚠️ 打字那条输入框与长对话条**都要**这个入口 ⇒ ⇒ 若各写一份 ⇒ ⇒ 菜单项、
/// 手势、提示文案**迟早会漂** ⇒ ⇒ ⇒ 通形：**两个界面用同一个能力 ⇒ ⇒ 抽成
/// 一个组件**，不许写两份。
///
/// ## 「＋」**只支持单击**
///
/// ⚠️ `PopupMenuButton` 的结构是 `Tooltip(→ InkWell(onTap))` ⇒ ⇒ `Tooltip`
/// 的长按识别器**比** `onTap` **先赢下手势竞技场** ⇒ ⇒ 长按「＋」不弹菜单，
/// 但会弹一句 Tooltip 提示 ⇒ ⇒ 自己开菜单（`showMenu`），标签改用
/// `Semantics`（设备上仍是 Button cd=[文件]）。
class AttachmentPlusButton extends StatelessWidget {
  /// 能不能用（会话身份不确定／正在加载时为假）。
  final bool enabled;

  /// 「相册」那一项的文案。
  final String galleryLabel;

  /// 「文件」那一项的文案。
  final String fileLabel;

  /// 「拍照」那一项的文案 —— **可空** ⇒ 为空时菜单里**没有**拍照那一项。
  ///
  /// ⚠️ 为什么可空：打字那条输入框**已经有**一枚「📷」钮（轻触＝拍照、
  /// 长按＝录像）⇒ ⇒ 再在「＋」菜单里放一个「拍照」＝**同一件事两个入口**
  /// ⇒ ⇒ 一份实现不许两份 ⇒ ⇒ 只有**长对话条**（没有输入框、没有📷）才需要
  /// 它 ⇒ ⇒ 那个面才传这一项。
  final String? photoLabel;

  final VoidCallback? onPickImage;
  final VoidCallback? onPickFile;
  final VoidCallback? onTakePhoto;

  const AttachmentPlusButton({
    super.key,
    required this.enabled,
    required this.galleryLabel,
    required this.fileLabel,
    this.photoLabel,
    this.onPickImage,
    this.onPickFile,
    this.onTakePhoto,
  });

  Future<void> _openPlusMenu(BuildContext buttonContext) async {
    final buttonBox = buttonContext.findRenderObject() as RenderBox?;
    final overlayBox =
        Overlay.of(buttonContext).context.findRenderObject() as RenderBox?;
    if (buttonBox == null || overlayBox == null) {
      // ⚠️ **说真话**（别静悄悄变成「点了没反应」）。
      debugPrint('AttachmentPlusButton: 「＋」菜单开不了（拿不到位置）');
      return;
    }
    final buttonRect = buttonBox.localToGlobal(Offset.zero) & buttonBox.size;
    final overlayRect = overlayBox.localToGlobal(Offset.zero) & overlayBox.size;
    // ⚠️ **「拍照」是可选项** —— 只有**长对话条**（没有输入框、没有📷钮）
    // 才需要它 ⇒ ⇒ 打字条那一面**不传** ⇒ ⇒ 菜单里不出现第二份拍照入口。
    final items = <PopupMenuEntry<String>>[
      _menuItem('gallery', Icons.photo_library, galleryLabel),
      _menuItem('file', Icons.insert_drive_file, fileLabel),
      if (photoLabel != null)
        _menuItem('photo', Icons.camera_alt, photoLabel!),
    ];
    final value = await showMenu<String>(
      context: buttonContext,
      // ⚠️ 位置跟 `PopupMenuButton` 内部那条路**一样**（按钮矩形相对 overlay）
      // ⇒ ⇒ 菜单照旧弹在钮的下方 ⇒ ⇒ 观感不变。
      position: RelativeRect.fromRect(buttonRect, overlayRect),
      items: items,
    );
    // ⚠️ 菜单弹出期间这个 widget 可能已经不在树上了 ⇒ ⇒ 不许再回调。
    if (!buttonContext.mounted) return;
    switch (value) {
      case 'gallery':
        onPickImage?.call();
      case 'file':
        onPickFile?.call();
      case 'photo':
        onTakePhoto?.call();
      default:
        break;
    }
  }

  PopupMenuItem<String> _menuItem(
    String value,
    IconData icon,
    String label,
  ) {
    return PopupMenuItem<String>(
      value: value,
      child: Row(
        children: [
          Icon(icon),
          const SizedBox(width: 8),
          Text(label),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // ⚠️ **只支持单击** ⇒ ⇒ 这个钮上**不许**挂 `Tooltip`（它的长按会弹提示）
    // ⇒ ⇒ 标签改用 `Semantics`（设备上仍是 Button cd=[文件]）。
    //
    // ⚠️ **长按只被吞掉**：什么都不发生（不许弹菜单、也不许弹提示）。
    return Builder(
      builder: (buttonContext) => Semantics(
        button: true,
        label: fileLabel,
        // ⚠️ 读屏用户双击 ⇒ ⇒ 也得有这个动作 ⇒ ⇒ 不许只靠触摸。
        onTap: enabled ? () => _openPlusMenu(buttonContext) : null,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: enabled ? () => _openPlusMenu(buttonContext) : null,
          onLongPress: enabled
              ? () {
                  debugPrint(
                    'AttachmentPlusButton: 长按「＋」⇒ 什么都不做（只支持单击）',
                  );
                }
              : null,
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Icon(
              Icons.add,
              // ⚠️ 「＋」与「📷」在**同一个圆角框**里 ⇒ ⇒ 颜色得一致
              // （一个灰一个蓝看着像两件东西）。
              color: enabled ? theme.colorScheme.primary : theme.disabledColor,
            ),
          ),
        ),
      ),
    );
  }
}