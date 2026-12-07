import 'package:flutter/material.dart';

import '../../generated/l10n/app_localizations.dart';

/// 删除一枚已下载本地模型的**确认对话框** —— 本地模型页与下载抽屉
/// **共用这一份**（两份实现会各问各的 ⇒ 漂）。
///
/// ⚠️ 服务端 `DELETE /v1/models/{engine}/{id}` 是 `remove_dir_all`
/// **真删盘上目录** ⇒ 不可逆一格必须问一次；返回 true ＝ 用户确认。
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
