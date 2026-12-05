import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/telencephalon_provider.dart';
import '../../services/error_reporter.dart';
import '../../services/telencephalon/telencephalon_client.dart';
import '../../theme/app_colors.dart';

/// **推理测试**（2026-12-04 用户逐字：「增加一个推理测试的功能」）——
/// 对一枚**已下载的本地模型**发一次最小真推理（端脑探针按族发：
/// 权重加载 ＋ 一次前向），四态照实：
///
/// ❶ **测试中**（SnackBar，立即出）；❷ **✅ 通过**（耗时 ＋ 细节：llm
/// 回复字数／embedding 维度／tts 字节数…）；❸ **❌ 失败**（neuron 的
/// **原话**照贴——404 `no_engine_for_model`／500 `load failed: …` 不许
/// 包成笼统失败）；❹ 成功且原本未注册 ⇒ **「已顺带注册」**。
///
/// ⚠️ 下载完成 ≠ 模型能用（权重可能损坏／这个 build 没编那一族引擎）
/// ⇒ 「选中之前先验一把」就是这一格存在的理由。
Future<void> runNeuronInferenceTest(
  BuildContext context,
  WidgetRef ref,
  NeuronCatalogEntry entry,
) async {
  final l10n = AppLocalizations.of(context)!;
  final messenger = ScaffoldMessenger.of(context);
  messenger.showSnackBar(
    SnackBar(content: Text(l10n.providersTestingInference)),
  );
  // ⚠️ **族取引擎档**（llm / tts / asr / …）——探针按族发不同的最小请求；
  // 引擎档空 ⇒ 退到能力表第一项；都空 ⇒ 照实报错。
  final capability = entry.engine.isNotEmpty
      ? entry.engine
      : (entry.capabilities.isNotEmpty ? entry.capabilities.first : '');
  final client = ref.read(telencephalonClientProvider);
  try {
    final outcome = await client.neuronTestModel(
      capability: capability,
      modelId: entry.modelId,
    );
    // ⚠️ **失败也进日志面** —— 失败只活在对话框里（关掉就没了）⇒ ⇒ 用户
    // 拿不走 ⇒ ⇒ 也得能发给 agent 修（弹窗那一格一个字不改）。
    if (!outcome.ok) {
      ErrorReporter.report(
        tag: 'neuron_inference_test',
        error: (outcome.error ?? '').isNotEmpty
            ? outcome.error!
            : l10n.providersTestFailed,
        summary: l10n.providersTestFailed,
      );
    }
    if (!context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Row(
          children: <Widget>[
            Icon(
              outcome.ok ? Icons.check_circle : Icons.error,
              size: 20,
              color: outcome.ok
                  ? AppColors.success
                  : Theme.of(dialogContext).colorScheme.error,
            ),
            const SizedBox(width: 8),
            Text(outcome.ok ? l10n.providersTestOk : l10n.providersTestFailed),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              entry.modelId,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            ),
            const SizedBox(height: 8),
            if (outcome.latencyMs != null)
              Text(l10n.providersTestLatency('${outcome.latencyMs}')),
            if (outcome.detail != null && outcome.detail!.isNotEmpty)
              Text(outcome.detail!),
            if (outcome.error != null && outcome.error!.isNotEmpty)
              Text(
                outcome.error!,
                style: TextStyle(
                  color: Theme.of(dialogContext).colorScheme.error,
                ),
              ),
            if (outcome.registered) Text(l10n.providersTestRegistered),
          ],
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(l10n.commonCancel),
          ),
        ],
      ),
    );
  } catch (e) {
    // 客户端层抛的（网络不通／非 200）⇒ 原话照贴，照样开弹窗。
    // ⚠️ **失败也进日志面**（弹窗关掉就没了 ⇒ ⇒ 用户拿不走）。
    ErrorReporter.report(
      tag: 'neuron_inference_test',
      error: e,
      summary: l10n.providersTestFailed,
    );
    if (!context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.providersTestFailed),
        content: Text('$e'),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(l10n.commonCancel),
          ),
        ],
      ),
    );
  }
}
