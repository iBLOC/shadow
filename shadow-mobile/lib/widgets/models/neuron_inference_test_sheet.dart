/// **推理测试**抽屉 —— 挑一枚**已下载**的模型，发一次最小真推理。
///
/// ⚠️ 2026-12-07：这一格**曾经**是「本机模型评估」那一屏 —— 宿主自己
/// 枚举本机模型 × 逐后端测速 ⇒ ⇒ 宿主自建后端矩阵已退役 ⇒ ⇒ 现在只发
/// neuron's 推理测试（四态照实在 `runNeuronInferenceTest`：✅ 耗时＋细节／
/// ❌ neuron 原话／已顺带注册）。
///
/// ⚠️ **只列盘上真有的**（`isOnDisk`）—— 目录里登记但没下下来的那枚，
/// 测了必然是「权重不在」⇒ ⇒ 那不是这一格要回答的问题。
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/neuron_pull_provider.dart';

/// 挑一枚模型 —— **只**管挑，测试由调用方发（弹窗要挂在 Scaffold 的
/// messenger 上 ⇒ ⇒ 抽屉自己先关，测试由页面那份 context 发）。
class NeuronInferenceTestSheet extends ConsumerWidget {
  const NeuronInferenceTestSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final pull = ref.watch(neuronPullProvider);
    final catalog = pull.catalog;

    // ⚠️ **读不到 ≠ 没有** —— 目录取不到（大脑没起来／钥匙不对）必须
    // 说真话，不许画成「没有可测的模型」。
    if (pull.error != null) {
      return _ErrorView(error: pull.error!);
    }
    if (catalog == null) {
      return const Center(child: CircularProgressIndicator());
    }

    final downloaded = catalog
        .where((e) => e.isOnDisk && pull.jobFor(e) == null)
        .toList(growable: false);

    return SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 8, 8),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    l10n.providersTestInference,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
          if (downloaded.isEmpty)
            Padding(
              padding: const EdgeInsets.all(24),
              child: Center(
                child: Text(
                  l10n.providersDownloadNoLocal,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ),
            )
          else
            Flexible(
              child: ListView(
                shrinkWrap: true,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: <Widget>[
                  for (final e in downloaded)
                    ListTile(
                      dense: true,
                      title: Text(
                        e.modelId,
                        style: const TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 13,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                      trailing: Text(
                        l10n.providersTestInference,
                        style: TextStyle(
                          fontSize: 12,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                      // ⚠️ **抽屉自己关掉**，测试由页面那份 context 发
                      // （弹窗要挂在 Scaffold 的 messenger 上）。
                      onTap: () => Navigator.of(context).pop(e),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// 目录读不到的那一格 —— 原因照实说（不许画成「没有模型」）。
class _ErrorView extends StatelessWidget {
  final String error;

  const _ErrorView({required this.error});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          l10n.commonErrorDetail(error),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodyMedium,
        ),
      ),
    );
  }
}
