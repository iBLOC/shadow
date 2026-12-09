import 'dart:io';

import 'package:flutter/material.dart';

/// 「影子」的那张脸 —— 对话页右上角那一枚。
///
/// ## 形态分两档（方案见 `docs/superpowers/specs/2026-12-09-avatar-system-design.md`）
///
/// · **这一档** ＝ 一枚**小的**（32 px）⇒ ⇒ 用 2D 静态图（512×512 方图裁成圆）。
/// · **另一档** ＝ 数字人屏幕（全屏、嘴型跟 TTS 同步）⇒ ⇒ 那一档才用 VRM。
///
/// ⚠️ 40 px 的 3D 模型在对话页右上角是个糊团 ⇒ ⇒ VRM **不进**这一格。
/// 但这一格**没有写死成「一张图片」**：形态由 renderer 决定 ⇒ ⇒ 将来加 renderer
/// （vrm／动画）时，调用方（chat_screen）**一个字都不用改**。
///
/// ## 资产纪律
///
/// 这张图是**投影产物**：`brand/gen-avatar.mjs` 从 `brand/avatar/` 的原画投出来的
/// ⇒ ⇒ 改了原画忘了重投影 ⇒ ⇒ `node brand/gen-avatar.mjs --check` 当场红。
class AvatarFace extends StatelessWidget {
  const AvatarFace({
    super.key,
    this.size = 32,
    this.label,
    this.filePath,
  });

  /// 直径（px）。
  final double size;

  /// 读屏念出来的那句话。
  final String? label;

  /// **用户自定义形象**的落盘路径（null = 用投影进来的默认那张脸）。
  ///
  /// ⚠️ 这一格是「允许用户自定义形象」的**接缝**，不是功能：
  /// ⇒ 挑图入口（选图 → 复制落盘 → 写配置）还没建 ⇒ ⇒ 现在产品里恒为 null。
  /// ⇒ 接缝先钉住 ⇒ ⇒ 将来加 picker 时**只改调用方**，这个 widget 不用动。
  final String? filePath;

  /// 资产路径 —— 与 `brand/gen-avatar.mjs` 的端侧投影一一对应。
  static const String assetPath = 'assets/brand/shadow-avatar.png';

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: label ?? 'Shadow',
      image: true,
      child: ClipOval(child: _image()),
    );
  }

  /// 自定义形象走**文件**（用户自己挑的那张），默认脸走**资产**（投影产物）。
  Widget _image() {
    final path = filePath;
    final ImageProvider provider = (path != null && path.isNotEmpty)
        ? FileImage(File(path))
        : AssetImage(assetPath);
    return Image(
      image: provider,
      width: size,
      height: size,
      fit: BoxFit.cover,
      // 图没加载出来（资产没进包／文件被清了／还在下载）⇒ ⇒ 退回一枚中性圆点
      // ⇒ ⇒ 对话页**不许**因此画崩（缺图不是崩溃的理由）。
      errorBuilder: (context, error, stackTrace) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: Theme.of(context).colorScheme.surfaceContainerHighest,
        ),
      ),
    );
  }
}
