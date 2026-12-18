import 'package:flutter/material.dart';

import '../../generated/l10n/app_localizations.dart';

/// 删除一枚已下载本地模型的**确认对话框** —— 本地模型页与下载抽屉
/// **共用这一份**（两份实现会各问各的 ⇒ 漂）。
///
/// ⚠️ **删除由 neuron 执行**（2026-12-18「客户端只消费 neuron 模型面」
/// 那一刀）：服务端走 `POST /v1/models/delete`（**删除面**）⇒ ⇒
/// 客户端**不碰盘上的文件** ⇒ ⇒ 也不再有「客户端自己删一份」的第二套逻辑。
/// ⚠️ **回执三态** —— `deleted`（删掉了）／`not_installed`（本来就没装 ＝
/// **幂等成功**）／`partial`（删了一部分 ＝ 失败）⇒ ⇒ 界面按这三态分型
/// 透出，不许合成一句「删除失败」。
/// ⚠️ 不可逆一格必须问一次；返回 true ＝ 用户确认。
Future<bool> confirmNeuronModelDelete(
  BuildContext context,
  AppLocalizations l10n,
  String modelId,
) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(l10n.providersDeleteTitle),
      content: Text(l10n.providersDeleteBody(modelId)),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(false),
          child: Text(l10n.commonCancel),
        ),
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(true),
          style: TextButton.styleFrom(
            foregroundColor: Theme.of(ctx).colorScheme.error,
          ),
          child: Text(l10n.providersDeleteConfirm),
        ),
      ],
    ),
  );
  return confirmed == true;
}
