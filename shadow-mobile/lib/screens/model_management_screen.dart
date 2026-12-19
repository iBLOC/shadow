import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/neuron_pull_provider.dart';
import '../services/encephalon/encephalon_mobile_provider.dart';
import '../services/error_reporter.dart';
import '../services/encephalon/encephalon_client.dart';
import '../services/models/neuron_model_surface.dart';
import '../theme/app_colors.dart';
import '../widgets/glass_card.dart';
import '../widgets/brain/model_benchmark_sheet.dart';
import '../widgets/models/capability_labels.dart';
import '../widgets/models/neuron_delete_confirm.dart';
import '../widgets/models/neuron_download_sheet.dart';
import '../widgets/models/neuron_inference_test.dart';

/// **本地模型页**（2026-12-04 重做；用户逐字：「重构本地模型页面作为
/// 卡片列表只展示本地已经成功下载的模型和下载中的模型 支持的模型通过
/// 下载按钮展开卡片列表抽屉用户点击下载按钮下载」）。
///
/// ## 这一页现在是什么
///
/// **卡片列表 ＝ 盘上真有的本地模型 ＋ 正在下载的任务**，两面都从
/// [neuronPullProvider]（neuron 目录 `/v1/models` ＋ 任务面
/// `/v1/models/pull`）来 —— 那是**盘上事实**的那张脸（`isOnDisk` 连
/// 「零字节＋零文件」的空目录都不认）。
///
/// **支持的模型（含还没下载的）不在这页** —— 它们住在右下角**下载
/// 按钮**展开的抽屉（[NeuronDownloadSheet]）里：挑一个 → 下载 → 完成后
/// 回到这页（盘上真有了，卡片自然出现）。
///
/// ## 摘掉了什么
///
/// · **云端引导卡**（「云端模型在供应商页」那一张跳转卡）—— 用户逐字
///   要它退场；云模型是**供应商页**那一格的事，本地模型页不再指路。
/// · **全供应商目录卡**（`_ProvidersCatalogCard`）—— 它把云端供应商的
///   模型也列在这页 ⇒ 与「本地」两个口径混在一张卡里 ⇒ 摘；云端模型
///   的读面在供应商页。
class ModelManagementScreen extends ConsumerStatefulWidget {
  const ModelManagementScreen({super.key});

  @override
  ConsumerState<ModelManagementScreen> createState() =>
      _ModelManagementScreenState();
}

class _ModelManagementScreenState extends ConsumerState<ModelManagementScreen> {
  /// 正在推理测试的那几枚（`engine/model`）—— 按钮转圈用。
  final Set<String> _testing = {};

  @override
  void initState() {
    super.initState();
    // ⚠️ 不许在 initState 的同步栈里碰 provider/网络 —— 排微任务
    // （下载抽屉同一条规矩）。
    Future.microtask(() {
      if (!mounted) return;
      ref.read(neuronPullProvider.notifier).load();
    });
  }

  /// 下载按钮 ＝ **支持的模型抽屉**：挑一个 → 下载 → 参数不需要用户配
  /// （notifier 自动落默认值）。关掉抽屉再对一遍账（刚跑完的任务这时
  /// 已翻绿，卡片自然出现）。
  Future<void> _openDownloadSheet() async {
    await NeuronDownloadSheet.show(context);
    if (mounted) {
      await ref.read(neuronPullProvider.notifier).load();
    }
  }

  /// 删除一枚已下载模型：确认 → DELETE（真删盘上目录）→ 刷目录。
  /// 失败 SnackBar 说真话（不许画成「删掉了」）。
  Future<void> _delete(NeuronCatalogEntry entry) async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmNeuronModelDelete(
      context,
      l10n,
      entry.modelId,
    );
    if (confirmed != true || !mounted) return;
    try {
      await ref.read(neuronPullProvider.notifier).delete(entry);
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.notify(
        context,
        tag: 'model_management_screen',
        message: '${l10n.providersDeleteFailed}：$e',
        error: e,
        // ⚠️ **显式分组** —— 原文每次都不一样（异常文本）⇒ ⇒ 归一化管不了
        // ⇒ ⇒ 「同一个模型删不掉」合一行，**别的模型仍是另一行**。
        dedupGroup: 'model-delete:${entry.modelId}',
      );
    }
  }

  /// 取消一个下载任务。失败 SnackBar 说真话。
  Future<void> _cancel(String jobId) async {
    try {
      await ref.read(neuronPullProvider.notifier).cancel(jobId);
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.notify(
        context,
        tag: 'model_management_screen',
        message: e.toString(),
        error: e,
      );
    }
  }

  /// **推理测试**一枚已下载模型（2026-12-04 用户逐字：「增加一个推理测试
  /// 的功能」）—— 四态照实在 [runNeuronInferenceTest] 里；这里只管转圈
  /// 标记（同一枚不许连点）。
  Future<void> _testInference(NeuronCatalogEntry entry) async {
    if (_testing.contains(entry.id)) return;
    setState(() => _testing.add(entry.id));
    try {
      await runNeuronInferenceTest(context, ref, entry);
    } finally {
      if (mounted) setState(() => _testing.remove(entry.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final pull = ref.watch(neuronPullProvider);

    // notifier 没有 context ⇒ 它攒的话（ASR 注册失败等）由界面弹。
    ref.listen<NeuronPullState>(neuronPullProvider, (prev, next) {
      final notice = next.notice;
      if (notice != null && prev?.notice != notice) {
        ErrorReporter.notify(
          context,
          tag: 'model_management_screen',
          message: notice,
        );
        ref.read(neuronPullProvider.notifier).clearNotice();
      }
    });

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text(l10n.modelsLocal),
        actions: <Widget>[
          // 本机模型评估（**大脑档**）—— 盘上有什么问大脑，再走大脑真发一次，
          // 测「这台设备上它多快」⇒ ⇒ 画像喂 recommend-model.mjs。
          //
          // ⚠️ 2026-12-07：这一枚**曾经**还并着「MNN 档」（宿主自拼
          // 「模型 × 后端」矩阵）⇒ ⇒ 宿主侧 MNN 直连链整条退役后，**只留大脑档**
          // ⇒ ⇒ 逐后端 × 加速开关的测量归 benchmark 那条线（走 neuron 的 pin 入口）。
          IconButton(
            icon: const Icon(Icons.speed),
            tooltip: l10n.modelBenchmark,
            onPressed: () {
              showModalBottomSheet<void>(
                context: context,
                isScrollControlled: true,
                builder: (BuildContext sheetContext) {
                  return const FractionallySizedBox(
                    heightFactor: 0.75,
                    child: ModelBenchmarkSheet(),
                  );
                },
              );
            },
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _openDownloadSheet,
        tooltip: l10n.providersDownloadModels,
        child: const Icon(Icons.download),
      ),
      body: Column(
        children: [
          const _BrainStatusBar(),
          Expanded(
            child: _LocalModelsList(
              pull: pull,
              onDelete: _delete,
              onCancel: _cancel,
              onTestInference: _testInference,
              testing: _testing,
            ),
          ),
        ],
      ),
    );
  }
}

/// 本地模型的卡片列表 —— **只**两段：下载中的任务 ＋ 盘上真有的模型。
class _LocalModelsList extends ConsumerWidget {
  final NeuronPullState pull;

  /// 删除（确认框 ＋ 失败 SnackBar 在页面那份实现里 —— 与抽屉共用
  /// 确认框，但 SnackBar 的 context 是各自的）。
  final void Function(NeuronCatalogEntry entry) onDelete;

  /// 取消一个下载任务（失败 SnackBar 在页面那份实现里）。
  final void Function(String jobId) onCancel;

  /// **推理测试**（2026-12-04「增加一个推理测试的功能」）＋ 正在测的那批
  /// （按钮转圈用）。
  final void Function(NeuronCatalogEntry entry) onTestInference;
  final Set<String> testing;

  const _LocalModelsList({
    required this.pull,
    required this.onDelete,
    required this.onCancel,
    required this.onTestInference,
    required this.testing,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final catalog = pull.catalog;

    // ⚠️ **读不到 ≠ 没有** —— 目录取不到（大脑没起来／钥匙不对）必须
    // 说真话 ＋ 给重试，不许画成「没有本地模型」。
    if (pull.error != null) {
      return _ErrorView(error: pull.error!);
    }
    if (catalog == null) {
      return const Center(child: CircularProgressIndicator());
    }

    final downloading = pull.activeJobs;
    // 已下载 ＝ 盘上真有，且**没有**在重新下载（重下中的那条归「下载中」，
    // 不许两段同时出现同一枚模型）。
    final downloaded = catalog
        .where((e) => e.isOnDisk && pull.jobFor(e) == null)
        .toList(growable: false);

    if (downloading.isEmpty && downloaded.isEmpty) {
      // 空态要说**真话** ＋ 指路（下载按钮里有支持的模型目录）。
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.inventory_2_outlined,
                size: 48,
                color: AppColors.darkTextSecondary.withValues(alpha: 0.6),
              ),
              const SizedBox(height: 16),
              Text(
                l10n.providersDownloadNoLocal,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 8),
              Text(
                l10n.modelsLocalEmptyHint,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (downloading.isNotEmpty) ...[
          _SectionHeader(l10n.modelsDownloading),
          for (final job in downloading)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _DownloadingCard(
                job: job,
                entry: pull.entryForJob(job),
                onCancel: () => onCancel(job.jobId),
              ),
            ),
        ],
        if (downloaded.isNotEmpty) ...[
          _SectionHeader(l10n.modelsDownloaded),
          for (final e in downloaded)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _DownloadedCard(
                entry: e,
                // ⚠️ **类型来自 neuron's 类型面** —— 客户端**不许**用目录
                //    条目自带的那份能力词自己判（那一格里可能写着
                //    engine_impl ⇒ ⇒ 那不是类型）。
                typeWords: neuronTypeWords(
                  pull.categories,
                  e.id,
                  capabilities: e.capabilities,
                ),
                deleting: pull.deleting.contains(e.id),
                onDelete: () => onDelete(e),
                testing: testing.contains(e.id),
                onTestInference: () => onTestInference(e),
              ),
            ),
        ],
      ],
    );
  }
}

/// 分区标题（下载中／已下载）。
class _SectionHeader extends StatelessWidget {
  final String text;

  const _SectionHeader(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 4, bottom: 8),
      child: Text(
        text,
        style: Theme.of(context).textTheme.titleSmall?.copyWith(
              color: AppColors.darkTextSecondary,
            ),
      ),
    );
  }
}

/// 下载中的一枚任务卡 —— 进度 ＋ 已收字节 ＋ 取消。
class _DownloadingCard extends StatelessWidget {
  final NeuronPullJob job;
  final NeuronCatalogEntry? entry;
  final VoidCallback onCancel;

  const _DownloadingCard({
    required this.job,
    required this.entry,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final total = job.totalBytes;
    double? progress;
    if (total != null && total > 0) {
      progress = (job.bytesDownloaded / total).clamp(0.0, 1.0).toDouble();
    }
    return GlassCard(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    // 条目对不上（目录里还没有它）⇒ 用任务的 reference，
                    // 不许画成空行。
                    entry?.modelId ?? job.reference,
                    style: const TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                InkWell(
                  onTap: onCancel,
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: Text(
                      l10n.commonCancel,
                      style: TextStyle(
                        fontSize: 11,
                        color: theme.colorScheme.error,
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            LinearProgressIndicator(value: progress),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Text(
                    total == null
                        ? l10n.providersDownloadReceived(job.bytesDownloaded)
                        : l10n.providersDownloadProgress(
                            job.bytesDownloaded,
                            total,
                          ),
                    style: theme.textTheme.labelSmall,
                  ),
                ),
                // ⚠️ **百分比**（服务端算的）⇒ ⇒ 算不出就不显示（不编）。
                if (job.percentLabel != null)
                  Text(
                    job.percentLabel!,
                    style: theme.textTheme.labelSmall,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// 一枚已下载模型卡 —— 绿勾 ＋ 模型名 ＋ 引擎/主源/大小/吃什么 ＋ 删除。
class _DownloadedCard extends StatelessWidget {
  final NeuronCatalogEntry entry;

  /// **类型词**（来自 neuron's 类型面）—— 空 ＝ 类型面没给（界面不画）。
  final List<String> typeWords;

  final bool deleting;
  final VoidCallback onDelete;

  /// **推理测试**（2026-12-04「增加一个推理测试的功能」）—— 正在测的
  /// 这一枚转圈；结果四态照实（弹窗在 [runNeuronInferenceTest]）。
  final bool testing;
  final VoidCallback onTestInference;

  const _DownloadedCard({
    required this.entry,
    required this.typeWords,
    required this.deleting,
    required this.onDelete,
    required this.testing,
    required this.onTestInference,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final meta = <String>[
      // ⚠️ **引擎档亮出来**（同一个模型不同引擎要下载的文件不一样）；
      // 空 ＝ 目录没说 ⇒ 不画。
      if (entry.engineImpl.isNotEmpty) entry.engineImpl,
      // 主源（modelscope / hf-mirror / huggingface）——「国内模型从魔搭
      // 社区下载」在 UI 上要看得见。
      if (entry.source.isNotEmpty) entry.source,
      if (entry.sizeBytes != null) neuronFmtBytes(entry.sizeBytes),
      // 类型（llm / asr / …）—— **来自 neuron's 类型面**；用户语言；
      // 认不出的原样显示（不吞）。
      for (final c in typeWords) catalogCapabilityLabel(l10n, c),
    ];
    return GlassCard(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            const Icon(Icons.check_circle, size: 20, color: AppColors.success),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    entry.modelId,
                    style: const TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                  if (meta.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(
                        meta.join(' · '),
                        style: theme.textTheme.bodySmall,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            // **推理测试**（2026-12-04 用户逐字：「增加一个推理测试的功能」）
            // —— 下载完成 ≠ 模型能用 ⇒ 「选中之前先验一把」。结果四态
            // 照实（弹窗在 [runNeuronInferenceTest]：✅ 耗时＋细节／❌
            // neuron 原话／已顺带注册）。
            InkWell(
              onTap: testing ? null : onTestInference,
              child: Padding(
                padding: const EdgeInsets.all(6),
                child: testing
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(
                        l10n.providersTestInference,
                        style: TextStyle(
                          fontSize: 11,
                          color: theme.colorScheme.primary,
                        ),
                      ),
              ),
            ),
            const SizedBox(width: 4),
            // 删除（真删盘上目录 ⇒ 不可逆一格必须问一次 —— 确认框在
            // 页面的 `_delete` 里）。
            deleting
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : InkWell(
                    onTap: onDelete,
                    child: Padding(
                      padding: const EdgeInsets.all(6),
                      child: Text(
                        l10n.providersDeleteAction,
                        style: TextStyle(
                          fontSize: 11,
                          color: theme.colorScheme.error,
                        ),
                      ),
                    ),
                  ),
          ],
        ),
      ),
    );
  }
}

/// 目录读不到的那一格 —— 原因 ＋ 重试（说真话，不画成「没有模型」）。
class _ErrorView extends ConsumerWidget {
  final String error;

  const _ErrorView({required this.error});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.cloud_off, size: 40, color: AppColors.error),
            const SizedBox(height: 12),
            Text(
              l10n.commonErrorDetail(error),
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () => ref.read(neuronPullProvider.notifier).load(),
              icon: const Icon(Icons.refresh, size: 18),
              label: Text(l10n.commonRefresh),
            ),
          ],
        ),
      ),
    );
  }
}

/// 嵌入式大脑的状态条。
///
/// ⚠️ 这里**曾经**是 `_EngineStatusBar`，显示的是**本地 LiteRT 引擎**：
/// `isLitertReady` / `currentAgent.model.displayName` /
/// `mode == ChatMode.litert ? 'LiteRT' : 'MNN'`。
///
/// 本地 LiteRT 与宿主侧 MNN 都已退役之后：
///   - `isLitertReady` **恒为假** ⇒ 那根条**永远**显示「引擎未运行」；
///   - `currentAgent` / `ChatMode` 这两个字段本身都不存在了。
///
/// 现在显示的是**真正在跑的那个东西** —— 嵌入式大脑（脑面 + 推理）。
/// 它是移动端唯一的推理来源，状态条得说实话。
class _BrainStatusBar extends ConsumerWidget {
  const _BrainStatusBar();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final brain = ref.watch(encephalonMobileProvider);
    final l10n = AppLocalizations.of(context)!;

    final running = brain.status == EncephalonMobileStatus.running;
    final statusText = switch (brain.status) {
      EncephalonMobileStatus.running => l10n.encephalonStatusRunning,
      EncephalonMobileStatus.starting => l10n.encephalonStatusStarting,
      EncephalonMobileStatus.stopping => l10n.encephalonStatusStopping,
      EncephalonMobileStatus.error => l10n.encephalonStatusError,
      EncephalonMobileStatus.stopped => l10n.encephalonStatusStopped,
    };
    final color = brain.status == EncephalonMobileStatus.error
        ? AppColors.error
        : running
        ? AppColors.success
        : AppColors.darkTextSecondary;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        border: Border(
          bottom: BorderSide(
            color: running ? AppColors.success.withValues(alpha: 0.3) : AppColors.darkBorder,
          ),
        ),
      ),
      child: Row(
        children: [
          Icon(
            running ? Icons.play_circle_filled : Icons.circle_outlined,
            color: color,
            size: 20,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.settingsEncephalonEmbedded,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: color,
                  ),
                ),
                Text(
                  running && brain.agentPort != null
                      ? '$statusText • ${l10n.encephalonPort(brain.agentPort!)}'
                      : statusText,
                  style: TextStyle(
                    fontSize: 11,
                    color: AppColors.darkTextSecondary,
                  ),
                ),
              ],
            ),
          ),
          if (running)
            Chip(
              label: Text(
                statusText,
                style: const TextStyle(fontSize: 10, color: Colors.white),
              ),
              backgroundColor: AppColors.success,
              padding: EdgeInsets.zero,
              materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
        ],
      ),
    );
  }
}
