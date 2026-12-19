import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/neuron_pull_provider.dart';
import '../../services/error_reporter.dart';
import '../../services/encephalon/encephalon_client.dart';
// ⚠️ **失败分型／删除回执** —— neuron 报什么就说什么（与桌面端逐字同源）。
import '../../services/models/neuron_model_surface.dart';
import '../../theme/app_colors.dart';
import 'capability_labels.dart';
import 'neuron_delete_confirm.dart';
import 'neuron_inference_test.dart';

/// neuron 本地模型**下载抽屉** —— 支持的模型目录（含未下载）＋ 发起下载
/// ＋ 进度。
///
/// ⚠️ **状态不在这里**（2026-12-04「本地模型页重做」刀）—— 目录＋任务＋
/// **「下不了的那族」里的一条** —— 名字来自 neuron's 的分类轴 ＋ 理由用
/// neuron's 的**原话**。
///
/// ⚠️ **客户端不许自己编一句** —— 「为什么下不了」那一格是 neuron's 的话
/// （旧大脑没有分类面时才退回支持面那两个原因字段）。
Widget _unavailableRow(
  BuildContext context,
  AppLocalizations l10n,
  NeuronPullState pull,
  NeuronSupportedEntry e,
) {
  return Padding(
    padding: const EdgeInsets.only(bottom: 6),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                e.modelId,
                style: const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 13,
                ),
              ),
            ),
            // ⚠️ **名字来自 neuron's 分类轴** —— 客户端不自己编一句。
            Text(
              neuronUnavailableBadge(
                l10n,
                pull.categories,
                id: e.id,
                supported: e.supported,
              ),
              style: const TextStyle(fontSize: 10),
            ),
          ],
        ),
        // ⚠️ **理由用 neuron's 的原话**（分类面给的优先）。
        Text(
          neuronUnavailableReasonFor(
            l10n,
            pull.categories,
            id: e.id,
            fallbackReason: e.unavailableReason,
          ),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    ),
  );
}

/// 轮询＋完成侧效整个搬进了 [neuronPullProvider]（本地模型页与抽屉
/// **同看一份** ⇒ 单一写者：两份轮询会把元数据落两遍、ASR 注册两遍）。
/// 这一份只管**渲染**与**对话框/SnackBar**（notifier 没有 context，
/// 确认框与报错话是界面那一格的事）。
///
/// ⚠️ 数据源是 neuron 目录（脑面挂载 /v1/models），不是 /models/providers
/// 内置条目的读视图 —— 那份没有发起下载要的 engine / default_repo。
///
/// ⚠️ 下载是**异步任务**（POST /v1/models/pull ⇒ 202 ＋ job_id）⇒ 轮询在
/// notifier 里 ≈2 秒一拍；关掉抽屉任务照跑（服务端在跑）；再进来会接上
/// 还在跑的任务（initState 那一遍 `load()` 就是干这个的）。
///
/// ## 「添加自持模型 ＝ 挑一个下载」（2026-11-12）
///
/// ⚠️ **参数不许用户手填** —— 下载成功的条目，notifier 拿
/// `catalogDownloadMetadata`（注册表命中 ⇒ 出厂默认全套；未命中 ⇒
/// 目录自带的能力词兜底）**自动落** `model_metadata` 表 ⇒ 用户
/// 「选一个 → 下载」就完事，没有参数表单这一步。
class NeuronDownloadSheet extends ConsumerStatefulWidget {
  const NeuronDownloadSheet({super.key});

  /// 弹出下载抽屉。
  static Future<void> show(BuildContext context) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => const Padding(
        padding: EdgeInsets.only(bottom: 8),
        child: NeuronDownloadSheet(),
      ),
    );
  }

  @override
  ConsumerState<NeuronDownloadSheet> createState() =>
      _NeuronDownloadSheetState();
}

class _NeuronDownloadSheetState extends ConsumerState<NeuronDownloadSheet> {
  /// 正在推理测试的那几枚（`engine/model`）—— 按钮转圈用。
  final Set<String> _testing = {};

  @override
  void initState() {
    super.initState();
    // ⚠️ 不许在 initState 的同步栈里碰 provider/网络 —— 排微任务
    // （本地模型页同一条规矩）。打开就是一遍**强制**重拉：接上还在跑
    // 的任务、把别人那面刚完成的进度接过来。
    Future.microtask(() {
      if (!mounted) return;
      ref.read(neuronPullProvider.notifier).load();
    });
  }

  /// **推理测试**一枚（结果四态照实在 [runNeuronInferenceTest]）——
  /// 同一枚不许连点。
  Future<void> _testInference(NeuronCatalogEntry entry) async {
    if (_testing.contains(entry.id)) return;
    setState(() => _testing.add(entry.id));
    try {
      await runNeuronInferenceTest(context, ref, entry);
    } finally {
      if (mounted) setState(() => _testing.remove(entry.id));
    }
  }

  /// 发起下载：notifier 抛错 ⇒ SnackBar 说真话（不许静默吞）。
  ///
  /// ⚠️ **源选择** —— 候选源由 **neuron 的源清单面**给（按优先级排 ＝
  /// 回退顺序）⇒ ⇒ 用户点哪一源就递哪个 `source`；**不点**就递空 ⇒ ⇒
  /// 让 **neuron** 按优先级回退（客户端**不许自己实现回退** —— 自己实现
  /// ⇒ ⇒ 两端一个通一个不通 ⇒ ⇒ 用户看到的「下不下来」取决于客户端的
  /// 实现细节）。
  Future<void> _download(NeuronCatalogEntry entry) async {
    try {
      final source = await _pickSource(entry);
      if (source == null) return;
      await ref.read(neuronPullProvider.notifier).download(entry, source: source);
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.notify(
        context,
        tag: 'neuron_download_sheet',
        message: e.toString(),
        error: e,
      );
    }
  }

  /// **源选择对话框** —— 返回**选中的源 id**（空串 ＝ 自动），null ＝ 用户
  /// 取消。
  Future<String?> _pickSource(NeuronCatalogEntry entry) {
    return showDialog<String>(
      context: context,
      builder: (ctx) => _SourcePickerDialog(entry: entry),
    );
  }

  /// 取消一个任务。
  Future<void> _cancel(String jobId) async {
    try {
      await ref.read(neuronPullProvider.notifier).cancel(jobId);
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.notify(
        context,
        tag: 'neuron_download_sheet',
        message: e.toString(),
        error: e,
      );
    }
  }

  /// 删除一枚已下载模型：确认 → **neuron's 删除面**（neuron 执行删除）
  /// → 刷目录。
  ///
  /// ⚠️ **回执三态** —— `not_installed` ＝ **本来就没装 ＝ 幂等成功**
  /// （说成失败 ⇒ ⇒ 用户以为要重试 ⇒ ⇒ 重试也是同一个结果）⇒ ⇒ 说成功。
  /// ⚠️ **失败要说真话**：服务端那行错误弹出来，不许画成「删掉了」。
  /// ⚠️ 注册表残留是已知边界：盘删了，已注册的引擎条目还在（使用时
  /// 报「找不到权重」——与「没下载就用」同一格）；重新下载同一模型
  /// 即可覆盖。
  Future<void> _delete(NeuronCatalogEntry entry) async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmNeuronModelDelete(
      context,
      l10n,
      entry.modelId,
    );
    if (confirmed != true) return;
    try {
      final report = await ref.read(neuronPullProvider.notifier).delete(entry);
      if (!mounted) return;
      ErrorReporter.notify(
        context,
        tag: 'neuron_download_sheet',
        message: neuronRemovalOutcomeLabel(l10n, report.outcome),
      );
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.notify(
        context,
        tag: 'neuron_download_sheet',
        message: '${l10n.providersDeleteFailed}：$e',
        error: e,
      );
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
          tag: 'neuron_download_sheet',
          message: notice,
        );
        ref.read(neuronPullProvider.notifier).clearNotice();
      }
    });

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.85,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 8, 12),
              child: Row(
                children: [
                  const Icon(Icons.download, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      l10n.providersDownloadModels,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close, size: 20),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Flexible(child: _buildBody(context, l10n, pull)),
          ],
        ),
      ),
    );
  }

  Widget _buildBody(
    BuildContext context,
    AppLocalizations l10n,
    NeuronPullState pull,
  ) {
    // 读不到 ⇒ 说真话（承「读不到 ≠ 没有」—— 不画成「没有模型」）。
    if (pull.error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.cloud_off, size: 40, color: AppColors.error),
              const SizedBox(height: 12),
              Text(
                l10n.commonErrorDetail(pull.error!),
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () =>
                    ref.read(neuronPullProvider.notifier).load(),
                icon: const Icon(Icons.refresh, size: 18),
                label: Text(l10n.commonRefresh),
              ),
            ],
          ),
        ),
      );
    }
    final catalog = pull.catalog;
    if (catalog == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (catalog.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            l10n.providersDownloadEmpty,
            style: Theme.of(context).textTheme.bodyMedium,
          ),
        ),
      );
    }
    final downloadedCount = catalog.where((e) => e.isOnDisk).length;
    // ⚠️⚠️ **三段式**（2026-12-06 用户逐字：「在下载模型时就给出建议…
    // 只推荐本设备能运行的模型 不推荐的折叠起来」）—— 账本判「本机装
    // 不下」的**未下载**条目从推荐/历史库里抽出来，收进第三段折叠区
    // （下载钮在该段内**禁用**＋副标题写明两个数——那一段是「看看就好」，
    // 不占推荐位）。已下载但装不下的条目**留在原位**（绿勾/删除/推理
    // 测试照常——那份已经在盘上，折叠它反而藏了「占着 9.2 GB 的东西」）。
    // 判据来自服务端目录的 `memory` 列（neuron 的账本说了算），客户端
    // 不维护第二份清单。
    bool tooBigForDevice(NeuronCatalogEntry e) =>
        !e.isOnDisk && (e.memory?.isBlocked ?? false);
    final recommended = catalog
        .where((e) => e.recommended && !tooBigForDevice(e))
        .toList(growable: false);
    final legacy = catalog
        .where((e) => !e.recommended && !tooBigForDevice(e))
        .toList(growable: false);
    final tooLarge =
        catalog.where(tooBigForDevice).toList(growable: false);
    // ⚠️ **「下不了的那族」** —— 来自 **支持面**（目录面没有这两族）。
    final unavailable = (pull.supported ?? const <NeuronSupportedEntry>[])
        .where((e) => !e.supported || !e.downloadable)
        .toList(growable: false);
    // ⚠️ **那一族按分类轴分节**（施工单 D8／M6）—— `local === false` 的三族
    //    （仅云端 API／硬件不够／架构不支持）**各自一节** ⇒ ⇒ 这三族
    //    **不进**本地档位，但**要露出来** ＋ 带 neuron's 的原话理由。
    //    ⚠️ **分类面没给分类的那些 ⇒ 留在旧的那一节**（不许静悄悄消失）。
    final unavailableLocal = <NeuronSupportedEntry>[];
    final unavailableFamilies = <String, List<NeuronSupportedEntry>>{};
    final familyOrder = <String>[];
    for (final e in unavailable) {
      final catId =
          (neuronCategoryOf(pull.categories, e.id)?.category ?? '').trim();
      final cat =
          catId.isEmpty ? null : neuronCategoryById(pull.categories, catId);
      if (cat != null && !cat.local) {
        unavailableFamilies
            .putIfAbsent(catId, () => <NeuronSupportedEntry>[])
            .add(e);
        if (!familyOrder.contains(catId)) familyOrder.add(catId);
      } else {
        unavailableLocal.add(e);
      }
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text(
            '${l10n.providersDownloadedOnly} $downloadedCount · ${catalog.length}',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
        // ⚠️ **类型面读不到** —— 说真话（分组退回旧口径，但**不许静悄悄
        //    换口径** ⇒ ⇒ 用户知道自己现在看的不是 neuron's 的类型）。
        if ((pull.categoriesError ?? '').isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              l10n.neuronTypeFaceUnavailable,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        if (recommended.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.providersDownloadRecommended,
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    color: AppColors.darkTextSecondary,
                  ),
            ),
          ),
          ..._tierSections(context, l10n, pull, recommended),
        ],
        if (legacy.isNotEmpty)
          Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: const EdgeInsets.only(left: 12, bottom: 8),
              initiallyExpanded: false,
              maintainState: true,
              title: Text(
                l10n.providersDownloadLegacy(legacy.length),
                style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      color: AppColors.darkTextSecondary,
                    ),
              ),
              subtitle: Text(
                l10n.providersDownloadLegacyHint,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              children: _tierSections(context, l10n, pull, legacy, inset: false),
            ),
          ),
        // ⚠️⚠️ **「装不下」折叠区** —— 默认收起（那一族本来就不是推荐）；
        // 展开看到的每行照样亮出「需要 ~X GB，本机预算 Y GB」＋ 下载钮
        // 禁用（同一把尺的另一个面：不藏，但也不摆在推荐位）。
        if (tooLarge.isNotEmpty)
          Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: const EdgeInsets.only(left: 12, bottom: 8),
              initiallyExpanded: false,
              maintainState: true,
              title: Text(
                l10n.providersDownloadTooLarge(tooLarge.length),
                style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      color: AppColors.darkTextSecondary,
                    ),
              ),
              subtitle: Text(
                l10n.providersDownloadTooLargeHint,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              children:
                  _tierSections(context, l10n, pull, tooLarge, inset: false),
            ),
          ),
        // ⚠️⚠️ **「下不了的那族」也要露出来** —— 2026-12-18「客户端只消费
        // neuron 模型面」那一刀：**支持面**（neuron `GET
        // /v1/models/supported`）比目录面多两类行 ——
        // ❶ runtime-only（OCR 那种「支持，但没有一键下载的办法」）
        // ❷ 明确不支持（带 `unsupported_reason`）
        // ⇒ ⇒ 目录面（只收可下载的）**压根没有这两族** ⇒ ⇒ 不读支持面 ⇒ ⇒
        // 用户以为「这产品没有 OCR」⇒ ⇒ 界面照着 neuron's 的原话显示原因。
        // ⚠️ **「下不了的那族」** —— 分类面**没给分类**的那些 ＋ 本地那一族
        //    （runtime-only 那种）⇒ ⇒ 留在旧的那一节。
        if (unavailableLocal.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 12, bottom: 4),
            child: Text(
              l10n.neuronUnavailableTitle,
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    color: AppColors.darkTextSecondary,
                  ),
            ),
          ),
          for (final e in unavailableLocal)
            _unavailableRow(context, l10n, pull, e),
        ],
        // ⚠️ **分类轴上 `local === false` 的族各自一节**（施工单 D8／M6）——
        //    三族（仅云端 API／硬件不够／架构不支持）**不进**本地档位，但
        //    **要露出来** ＋ 每条带 neuron's 的原话理由。
        for (final familyId in familyOrder) ...[
          Padding(
            padding: const EdgeInsets.only(top: 12, bottom: 4),
            child: Text(
              // ⚠️ **族名来自 neuron's 的分类轴** —— 客户端不自己编一句。
              neuronCategoryLabel(l10n, familyId),
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    color: AppColors.darkTextSecondary,
                  ),
            ),
          ),
          for (final e in
              unavailableFamilies[familyId] ?? const <NeuronSupportedEntry>[])
            _unavailableRow(context, l10n, pull, e),
        ],
      ],
    );
  }

  /// 一个档位（推荐 / 历史库）里的条目按**类型**分组渲染 ——
  /// 保持服务端顺序，组头是 neuron's 的类型词（原样，不翻译）。
  ///
  /// ⚠️ **类型只从 neuron's 类型面来** —— 客户端**不许**再按 `engine`
  ///    自己分组（那正是「Cloud 那一档」长出来的地方：`engine_impl` 的值
  ///    会被当成类型）⇒ ⇒ 类型面读不到 ⇒ ⇒ 退回旧口径（按 engine 分组）
  ///    ＋ 页面给一句提示（不许静悄悄换口径）。
  List<Widget> _tierSections(
    BuildContext context,
    AppLocalizations l10n,
    NeuronPullState pull,
    List<NeuronCatalogEntry> entries, {
    bool inset = true,
  }) {
    final face = pull.categories;
    final groups = <String, List<NeuronCatalogEntry>>{};
    for (final e in entries) {
      final typeId = neuronTypeOf(face, e.id);
      final key = face == null
          ? (e.engine.isEmpty ? '-' : e.engine)
          : (typeId.isEmpty ? l10n.neuronTypeUnknownGroup : typeId);
      groups.putIfAbsent(key, () => []).add(e);
    }
    return [
      for (final group in groups.keys)
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 12, bottom: 4),
              child: Text(
                group,
                style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      color: AppColors.darkTextSecondary,
                    ),
              ),
            ),
            for (final e in groups[group]!)
              Padding(
                // 历史库的 ExpansionTile 自带 childrenPadding ⇒ 不再垫一层。
                padding: EdgeInsets.only(left: inset ? 0 : 8, right: inset ? 0 : 8),
                child: _EntryTile(
                  entry: e,
                  job: pull.jobFor(e),
                  // ⚠️ **失败分型** —— neuron 报什么就说什么（空间不足 /
                  //    网络失败 / 校验失败 / 源不可达 / 其他）⇒ ⇒ 分型与
                  //    原话**分开亮**，不许合成一句「下载失败」。
                  failureLabel: _failureLabel(l10n, pull.jobFor(e)),
                  starting: pull.starting.contains(e.id),
                  onDownload: () => _download(e),
                  onCancel: () {
                    final job = pull.jobFor(e);
                    if (job != null) _cancel(job.jobId);
                  },
                  deleting: pull.deleting.contains(e.id),
                  onDelete: () => _delete(e),
                  deleteLabel: l10n.providersDeleteAction,
                  testing: _testing.contains(e.id),
                  onTestInference: () => _testInference(e),
                  testLabel: l10n.providersTestInference,
                  fmtBytes: neuronFmtBytes,
                  progressLabel: (received, total) => total == null
                      ? l10n.providersDownloadReceived(received)
                      : l10n.providersDownloadProgress(received, total),
                  doneLabel: l10n.providersDownloadDone,
                  failedLabel: l10n.providersDownloadFailed,
                  retryLabel: l10n.providersDownloadRetry,
                  cancelLabel: l10n.commonCancel,
                  downloadLabel: l10n.providersDownloadAction,
                  downloadingLabel: l10n.providersDownloading,
                  blockedLabel: l10n.modelMemoryBlockedLabel,
                ),
              ),
          ],
        ),
    ];
  }
}

/// 目录里的一条（行级 UI ＋ 该条目的任务状态）。
class _EntryTile extends StatelessWidget {
  final NeuronCatalogEntry entry;
  final NeuronPullJob? job;

  /// **失败分型的人话**（null ＝ 这一条没有分型可亮）。
  final String? failureLabel;
  final bool starting;
  final VoidCallback onDownload;
  final VoidCallback onCancel;

  /// 删除（已下载条目才有；2026-12-03「只有下载没有删除」那一刀）。
  final VoidCallback onDelete;
  final bool deleting;
  final String deleteLabel;

  /// **推理测试**（已下载条目才有；2026-12-04「增加一个推理测试的功能」）。
  final VoidCallback onTestInference;
  final bool testing;
  final String testLabel;
  final String Function(int?) fmtBytes;
  final String Function(int received, int? total) progressLabel;
  final String doneLabel;
  final String failedLabel;
  final String retryLabel;
  final String cancelLabel;
  final String downloadLabel;
  final String downloadingLabel;

  /// ⚠️⚠️ **「本机内存装不下」标签**（2026-12-05「选得进 ≠ 跑得动」刀）——
  /// 目录判读说这条模型这台机器装不下 ⇒ 下载钮**禁用** ＋ 副标题写明
  /// 「需要 ~X GB，本机预算 Y GB」（不让用户白烧 9.2 GB 流量下一枚永远
  /// 跑不动的模型）。
  final String blockedLabel;

  const _EntryTile({
    required this.entry,
    required this.job,
    required this.failureLabel,
    required this.starting,
    required this.onDownload,
    required this.onCancel,
    required this.onDelete,
    required this.deleting,
    required this.deleteLabel,
    required this.onTestInference,
    required this.testing,
    required this.testLabel,
    required this.fmtBytes,
    required this.progressLabel,
    required this.doneLabel,
    required this.failedLabel,
    required this.retryLabel,
    required this.cancelLabel,
    required this.downloadLabel,
    required this.downloadingLabel,
    required this.blockedLabel,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subtitle = <String>[
      // 主源亮出来（modelscope / hf-mirror / huggingface）—— 「国内
      // 模型从魔搭社区下载」在 UI 上要看得见，否则来源翻车只能猜。
      if (entry.source.isNotEmpty) entry.source,
      if (entry.sizeBytes != null) fmtBytes(entry.sizeBytes),
      // ⚠️ **输入模态**（2026-11-24）—— 这条模型**吃什么**（引擎自报 ⇒
      // 部署真相）⇒ **空 ＝ 引擎没说** ⇒ 什么都不画（不许拿空数组
      // 画一个空徽章 ⇒ 那是在骗人）。
      if (entry.inputModalities.isNotEmpty)
        entry.inputModalities.join(' / '),
      // ⚠️⚠️ **账本判「装不下」⇒ 写明那两个数**（2026-12-05）—— 下载钮
      // 同时禁用（判读与运行时同源 ⇒ 下了也永远跑不动）。
      if (entry.memory?.isBlocked == true)
        '$blockedLabel：${entry.memory!.note}',
    ];
    return ListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      title: Row(
        children: [
          Expanded(
            child: Text(
              entry.modelId,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
            ),
          ),
          // 引擎档徽标 —— 同一个模型在不同引擎下要下载的文件不一样
          // （candle 吃 safetensors、litert 吃 tflite…），挑的必须是
          // 「引擎 × 模型」，徽标让它可见。
          if (entry.engineImpl.isNotEmpty)
            Container(
              margin: const EdgeInsets.only(left: 8),
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: theme.colorScheme.secondaryContainer,
                borderRadius: BorderRadius.circular(6),
              ),
              child: Text(
                entry.engineImpl,
                style: TextStyle(
                  fontSize: 10,
                  color: theme.colorScheme.onSecondaryContainer,
                ),
              ),
            ),
        ],
      ),
      subtitle: subtitle.isEmpty
          ? null
          : Text(subtitle.join(' · '), style: theme.textTheme.bodySmall),
      trailing: _buildTrailing(context),
    );
  }

  Widget? _buildTrailing(BuildContext context) {
    final theme = Theme.of(context);
    final j = job;
    if (j != null) {
      // ⚠️ 任务在跑 ⇒ 进度条 ＋ 取消；终态 ⇒ 结果 ＋（失败时）重试。
      if (j.isActive) {
        final total = j.totalBytes;
        double? progress;
        if (total != null && total > 0) {
          progress = (j.bytesDownloaded / total).clamp(0.0, 1.0).toDouble();
        }
        return SizedBox(
          width: 148,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(child: LinearProgressIndicator(value: progress)),
                  const SizedBox(width: 6),
                  InkWell(
                    onTap: onCancel,
                    child: Padding(
                      padding: const EdgeInsets.all(4),
                      child: Text(
                        cancelLabel,
                        style: TextStyle(
                          fontSize: 11,
                          color: theme.colorScheme.error,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                // ⚠️ **百分比**（服务端算的：分母＝这份计划要下多少字节）
                // ⇒ ⇒ 算不出时退回「下载中」**不显示假百分比**。
                j.percentLabel ?? downloadingLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelSmall,
              ),
            ],
          ),
        );
      }
      if (j.isDone) {
        return _StatusChip(label: doneLabel, color: AppColors.success);
      }
      if (j.isFailed) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              failedLabel,
              style: TextStyle(fontSize: 11, color: theme.colorScheme.error),
            ),
            // ⚠️ **分型先亮**（空间不足 / 网络失败 / 校验失败 / 源不可达 /
            //    其他）⇒ ⇒ 用户知道自己该干什么（腾盘？换网？换源？）⇒ ⇒
            //    分型与原话**两句话**，不合成一句。
            if ((failureLabel ?? '').isNotEmpty)
              SizedBox(
                width: 180,
                child: Text(
                  failureLabel!,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.end,
                  style: theme.textTheme.labelSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                    color: theme.colorScheme.error,
                  ),
                ),
              ),
            // ⚠️ 失败要**说真话**：服务端那行错误（404 ／ 401 ／ 建目录
            // 失败 …）原样亮出来 —— 此前只画「下载失败」四个字，真原因
            // 只在日志里 ⇒ 「失败长得像成功」的反面：失败长得像谜语。
            if ((j.error ?? '').isNotEmpty)
              SizedBox(
                width: 180,
                child: Text(
                  j.error!,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.end,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.error.withValues(alpha: 0.8),
                  ),
                ),
              ),
            TextButton(
              onPressed: onDownload,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Text(retryLabel, style: const TextStyle(fontSize: 12)),
            ),
          ],
        );
      }
      // cancelled 或未知终态：按「未下载」落回下载按钮。
    }
    // ⚠️ **「已下载」只给盘上真有的** —— 真机读数：`available=true` 而
    // 那个目录是空的（size_bytes=0／file_count=0）⇒ 绿勾会说假话。
    if (entry.isOnDisk) {
      // ⚠️ 绿勾 ＋ 推理测试 ＋ 删除（2026-12-03「只有下载没有删除」；
      // 2026-12-04「增加一个推理测试的功能」）—— 删除走确认对话框
      // （真删盘上目录 ⇒ 不可逆一格必须问一次）；推理测试的结果四态
      // 照实（弹窗在 [runNeuronInferenceTest]）。
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.check_circle, size: 18, color: AppColors.success),
          const SizedBox(width: 4),
          InkWell(
            onTap: testing ? null : onTestInference,
            child: Padding(
              padding: const EdgeInsets.all(4),
              child: testing
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(
                      testLabel,
                      style: TextStyle(
                        fontSize: 11,
                        color: theme.colorScheme.primary,
                      ),
                    ),
            ),
          ),
          const SizedBox(width: 4),
          deleting
              ? const SizedBox(
                  width: 14,
                  height: 14,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : InkWell(
                  onTap: onDelete,
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: Text(
                      deleteLabel,
                      style: TextStyle(
                        fontSize: 11,
                        color: theme.colorScheme.error,
                      ),
                    ),
                  ),
                ),
        ],
      );
    }
    final canPull = entry.defaultRepo != null && entry.defaultRepo!.isNotEmpty;
    // ⚠️⚠️ **账本判「装不下」⇒ 下载钮禁用**（2026-12-05）—— 判读与运行时
    // 同源 ⇒ 下了也永远跑不动（voxcpm2 在 16 GB 机上要 ~10 GB、预算
    // 9.7 GB）。判不了（null）照旧放行。
    final blocked = entry.memory?.isBlocked ?? false;
    return starting
        ? const SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        : OutlinedButton(
            onPressed: canPull && !blocked ? onDownload : null,
            style: OutlinedButton.styleFrom(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: Text(downloadLabel, style: const TextStyle(fontSize: 12)),
          );
  }
}

/// **失败分型的人话**（null ＝ 这一条没有分型可亮）。
///
/// ⚠️ **分型与原话是两句话** —— 分型告诉用户「该干什么」（腾盘？换网？
/// 换源？），原话是 neuron's 自己的措辞 ⇒ ⇒ 合成一句 ⇒ 用户不知道自己
/// 该干什么 ⇒ ⇒ 失败长得像谜语。
String? _failureLabel(AppLocalizations l10n, NeuronPullJob? job) {
  if (job == null) return null;
  final s = neuronFailureKindLabel(l10n, job.failureKind);
  return s.isEmpty ? null : s;
}

/// **源选择对话框** —— 候选源由 **neuron 的源清单面**给。
///
/// ⚠️ **客户端不许自己试哪个源通** ⇒ ⇒ 这一格只**转述** neuron 的判读
/// （`reachable`）⇒ ⇒ 用户看到的「这一源取不到」是服务端说的。
class _SourcePickerDialog extends ConsumerStatefulWidget {
  final NeuronCatalogEntry entry;

  const _SourcePickerDialog({required this.entry});

  @override
  ConsumerState<_SourcePickerDialog> createState() =>
      _SourcePickerDialogState();
}

class _SourcePickerDialogState extends ConsumerState<_SourcePickerDialog> {
  List<NeuronModelSource>? _sources;
  String? _error;
  String _picked = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list =
          await ref.read(neuronPullProvider.notifier).sourcesFor(widget.entry);
      if (!mounted) return;
      setState(() => _sources = list);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return AlertDialog(
      title: Text(l10n.neuronDownloadPickSource),
      content: SizedBox(
        width: 320,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (_error != null)
                Text(
                  _error!,
                  style: TextStyle(fontSize: 11, color: AppColors.error),
                ),
              // ⚠️ **RadioGroup**（不是已废弃的 `groupValue`／`onChanged`）。
              RadioGroup<String>(
                groupValue: _picked,
                onChanged: (v) => setState(() => _picked = v ?? ''),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // ⚠️ **自动** ＝ 让 **neuron** 按优先级回退（客户端不排源）。
                    RadioListTile<String>(
                      value: '',
                      title: Text(l10n.neuronDownloadSourceAuto),
                      contentPadding: EdgeInsets.zero,
                    ),
                    for (final s in (_sources ?? const <NeuronModelSource>[]))
                      RadioListTile<String>(
                        value: s.sourceId,
                        title: Text(s.sourceId),
                        subtitle: Text(
                          s.reachable
                              ? s.repo
                              : '${s.repo} · ${l10n.neuronDownloadSourceUnreachable}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        contentPadding: EdgeInsets.zero,
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.commonCancel),
        ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(_picked),
          child: Text(l10n.providersDownloadAction),
        ),
      ],
    );
  }
}

/// 结果徽标（已完成）。
class _StatusChip extends StatelessWidget {
  final String label;
  final Color color;

  const _StatusChip({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(label, style: TextStyle(fontSize: 10, color: color)),
    );
  }
}
