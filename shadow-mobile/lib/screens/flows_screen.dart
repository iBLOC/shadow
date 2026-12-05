import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../generated/l10n/app_localizations.dart';
import '../providers/flow_provider.dart';
import '../services/error_reporter.dart';
import '../services/telencephalon/telencephalon_client.dart';

class FlowsScreen extends ConsumerStatefulWidget {
  const FlowsScreen({super.key});

  @override
  ConsumerState<FlowsScreen> createState() => _FlowsScreenState();
}

class _FlowsScreenState extends ConsumerState<FlowsScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(flowsProvider.notifier).refresh());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(flowsProvider);

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text(l10n.telencephalonFlows),
          bottom: TabBar(
            tabs: [
              Tab(text: l10n.active),
              Tab(text: l10n.drafts),
            ],
          ),
          actions: [
            IconButton(
              icon: const Icon(Icons.refresh),
              onPressed: () => ref.read(flowsProvider.notifier).refresh(),
            ),
          ],
        ),
        body: RefreshIndicator(
          onRefresh: () => ref.read(flowsProvider.notifier).refresh(),
          child: TabBarView(
            children: [
              _FlowsList(flows: state.flows, status: state.status, error: state.error),
              _DraftsList(drafts: state.drafts, status: state.status, error: state.error),
            ],
          ),
        ),
      ),
    );
  }
}

class _FlowsList extends ConsumerWidget {
  final List<FlowMeta> flows;
  final FlowsStatus status;
  final String? error;
  const _FlowsList({required this.flows, required this.status, this.error});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (status == FlowsStatus.loading && flows.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (status == FlowsStatus.error && flows.isEmpty) {
      return ListView(children: [
        Padding(padding: const EdgeInsets.all(24), child: Text('Error: ${error ?? "unknown"}')),
      ]);
    }
    if (flows.isEmpty) {
      return ListView(children: const [
        Padding(padding: EdgeInsets.all(24), child: Text('No flows registered in telencephalon yet.')),
      ]);
    }
    return ListView.builder(
      itemCount: flows.length,
      itemBuilder: (ctx, i) {
        final flow = flows[i];
        return ListTile(
          title: Text(flow.name),
          subtitle: Text('v${flow.version}  •  ${flow.tags.join(", ")}'),
          trailing: const Icon(Icons.play_arrow),
          onTap: () => _showRunDialog(context, ref, flow),
        );
      },
    );
  }

  void _showRunDialog(BuildContext context, WidgetRef ref, FlowMeta flow) {
    // ⚠️ 这个方法**不在 build 里** ⇒ ⇒ build 那个局部 `l10n` 看不到
    // ⇒ ⇒ 这里自己取一份（`AppLocalizations.of(context)`）。
    final l10n = AppLocalizations.of(context)!;
    final inputsController = TextEditingController(text: '{}');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Run flow: ${flow.name}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Inputs (JSON object):'),
            TextField(controller: inputsController, maxLines: 4),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                final inputs = inputsController.text.trim().isEmpty
                    ? <String, dynamic>{}
                    : Map<String, dynamic>.from(
                        jsonDecode(inputsController.text) as Map,
                      );
                // ⚠️ **直传 id，不传 name**（2026-11-24 真机实测的修法）：
                //   旧实现传 name ⇒ ⇒ 客户端要**按名解析** ⇒ ⇒ 解析不到时
                //   **静默跑列表第一条** ⇒ ⇒ 「点 A 跑 B」而界面说「运行完成」。
                // ⇒ ⇒ 列表里**本来就有 id** ⇒ ⇒ 直接用它 ⇒ ⇒ 解析那一环
                //   **根本不存在** ⇒ ⇒ 那副面孔从根上消失。
                final result = await ref.read(flowsProvider.notifier).runFlow(flow.id, inputs);
                if (context.mounted) {
                  if (result.isPaused) {
                    // ⚠️ **暂停要能回答**（2026-11-20）—— 只显示「在等什么」
                    //   却**不许回答** ⇒ ⇒ 那一轮永远配不回来 ⇒ ⇒
                    //   「暂停长得像能续跑，其实配不回对」。
                    // ⇒ ⇒ 弹框里给「回答／放弃」两个动作 ＋ 那枚 id
                    //   **逐字**带回去（官方那把钥匙）。
                    final interruptId = result.requestedInput?.id ?? '';
                    final answerController = TextEditingController();
                    showDialog(
                      context: context,
                      builder: (dialogCtx) => AlertDialog(
                        title: Text(l10n.flowRunPaused),
                        content: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(result.requestedInput?.message ?? ''),
                            if (interruptId.isNotEmpty) Text('id: $interruptId'),
                            TextField(
                              controller: answerController,
                              decoration: InputDecoration(
                                hintText: l10n.flowAnswerPlaceholder,
                              ),
                              maxLines: 3,
                            ),
                          ],
                        ),
                        actions: [
                          TextButton(
                            onPressed: () async {
                              Navigator.pop(dialogCtx);
                              await _respondToPause(
                                context,
                                ref,
                                flow.id,
                                interruptId,
                                'cancelled',
                              );
                            },
                            child: Text(l10n.flowAbandon),
                          ),
                          FilledButton(
                            onPressed: () async {
                              Navigator.pop(dialogCtx);
                              await _respondToPause(
                                context,
                                ref,
                                flow.id,
                                interruptId,
                                'resolved',
                                answerController.text,
                              );
                            },
                            child: Text(l10n.flowAnswer),
                          ),
                        ],
                      ),
                    );
                    return;
                  }
                  showDialog(
                    context: context,
                    builder: (_) => AlertDialog(
                      // ⚠️ **暂停不是失败**（P3）—— 它有**自己的结局**
                      // ⇒ ⇒ 这里把「在等什么」与**官方那枚 id** 说清楚
                      // ⇒ ⇒ 而不是把 `outputs` 弹成 `null`。
                      title: Text(
                        result.isCancelled
                            ? l10n.flowRunCancelled
                            : l10n.flowRunCompleted,
                      ),
                      content: Text(
                        result.isCancelled
                            ? l10n.flowRunCancelled
                            : describeFlowOutputs(result.outputs, l10n),
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(context),
                          child: Text(l10n.commonOk),
                        ),
                      ],
                    ),
                  );
                }
              } catch (e) {
                if (context.mounted) {
                  ErrorReporter.notify(
                    context,
                    tag: 'flows_screen',
                    message: 'Run failed: $e',
                    error: e,
                  );
                }
              }
            },
            child: const Text('Run'),
          ),
        ],
      ),
    );
  }

  /// **回答一次暂停**（2026-11-20）—— 官方 `ResumeEntry` 家族。
  ///
  /// ⚠️ 那枚 `interruptId` **逐字**来自暂停那一次（官方那把钥匙）⇒ ⇒
  /// 现编一枚 ⇒ ⇒ 服务端 404（「答的不是那一次」）。
  /// ⚠️ 回答之后还是**三值**（可能再暂停 ⇒ 界面继续等）。
  ///
  /// ⚠️ **`ref` 显式传进来**：这是 `ConsumerWidget` ⇒ ⇒ `ref` 只在
  ///   `build` 里可用 ⇒ ⇒ 异步回调里拿不到（analyze 当场报
  ///   `Undefined name 'ref'`）。
  Future<void> _respondToPause(
    BuildContext context,
    WidgetRef ref,
    String flowIdOrName,
    String interruptId,
    String status, [
    String answer = '',
  ]) async {
    final l10n = AppLocalizations.of(context)!;
    try {
      final result = await ref
          .read(flowsProvider.notifier)
          .resumeFlow(flowIdOrName, interruptId, status, payload: answer);
      if (!context.mounted) return;
      if (result.isPaused) {
        // **再停一次** —— 一次 run 可以问多轮 ⇒ ⇒ 用**新的**那枚继续等。
        await _respondToPause(
          context,
          ref,
          flowIdOrName,
          result.requestedInput?.id ?? '',
          'resolved',
          answer,
        );
        return;
      }
      showDialog(
        context: context,
        builder: (_) => AlertDialog(
          title: Text(
            result.isCancelled ? l10n.flowRunCancelled : l10n.flowRunCompleted,
          ),
          content: Text(
            result.isCancelled
                ? l10n.flowRunCancelled
                : (result.outputs ?? {}).toString(),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('OK'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (context.mounted) {
        ErrorReporter.notify(
          context,
          tag: 'flows_screen',
          message: 'Resume failed: $e',
          error: e,
        );
      }
    }
  }
}

class _DraftsList extends ConsumerWidget {
  final List<FlowDefinition> drafts;
  final FlowsStatus status;
  final String? error;
  const _DraftsList({required this.drafts, required this.status, this.error});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (status == FlowsStatus.loading && drafts.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (drafts.isEmpty) {
      return ListView(children: const [
        Padding(padding: EdgeInsets.all(24), child: Text('No draft flows.')),
      ]);
    }
    return ListView.builder(
      itemCount: drafts.length,
      itemBuilder: (ctx, i) {
        final draft = drafts[i];
        return ListTile(
          title: Text(draft.name),
          subtitle: Text('v${draft.version}  (draft)'),
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              IconButton(
                icon: const Icon(Icons.check, color: Colors.green),
                tooltip: 'Promote',
                onPressed: () => ref.read(flowsProvider.notifier).promoteDraft(draft.id),
              ),
              IconButton(
                icon: const Icon(Icons.delete, color: Colors.red),
                tooltip: 'Reject',
                onPressed: () => ref.read(flowsProvider.notifier).rejectDraft(draft.id),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// 运行结果弹窗里的那句话 —— **给人看的**。
///
/// ⚠️ 以前是 `(outputs ?? {}).toString()` ⇒ ⇒ 空产出时弹窗正文就是一个
/// `{}`（2026-11-26 真机走查逮到），非空时是 Dart 的 `{a: 1}`（还不是
/// JSON）。空产出要说成一句话；有产出给缩进过的 JSON。
String describeFlowOutputs(
  Map<String, dynamic>? outputs,
  AppLocalizations l10n,
) {
  if (outputs == null || outputs.isEmpty) {
    return l10n.flowRunCompletedNoOutput;
  }
  return const JsonEncoder.withIndent('  ').convert(outputs);
}
