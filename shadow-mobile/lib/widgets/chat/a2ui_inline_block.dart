import 'dart:async';

import 'package:a2ui_core/a2ui_core.dart' show A2uiRendererAction;
import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../providers/a2ui_provider.dart';
import '../../providers/telencephalon_provider.dart';
import '../../router/app_router.dart';
import '../../services/a2ui/task_confirm_action.dart';
import '../../services/client_tools/client_tool_registry.dart';
import '../../services/error_reporter.dart';

/// **对话里内联**的 A2UI 那一块 —— 画在**承载这次工具调用的那条消息里**。
///
/// ## 它画两样东西
///
/// ① **给模型看、也给用户看的那一句**（`report`）——
///    用户看得见它 ⇒ ⇒ 它走**真的 l10n**（不是硬编码中文）。
/// ② **那块界面本身**（surface）—— 组件树，**不是**一句文字。
///
/// ## 它为什么在这儿
///
/// 端脑的 A2UI 产出面 `POST /a2a` **只**按固定视图（`tasks` / `agents`）
/// 渲染 ⇒ ⇒ 它**进不了对话**（不读对话上下文、不进模型）。
///
/// 而「**模型在对话里点名要界面**」这条路是通的 —— 客户端工具
/// `show_a2ui_surface`（模型点名 ⇒ 设备取回 surface）
/// ⇒ ⇒ 界面**画在它被点名的那句话下面**
/// ⇒ ⇒ **不是顶部面板、不是另开一页**。
///
/// ## 界面从哪来
///
/// `A2uiSurface` 画的是 **processor 里的定义** ⇒ ⇒
/// 消息**必须先喂进 processor**（`A2uiAgentService.ingestSurfaceEvents`）
/// ⇒ ⇒ surface 才存在 ⇒ ⇒ 这里才画得出组件树。
class A2uiInlineBlock extends ConsumerWidget {
  /// 这次工具调用（报告那句 + 画出来的 surface 都在它身上）。
  final ToolCallModel call;

  const A2uiInlineBlock({super.key, required this.call});

  /// 内联插槽的标记 —— 测试按它找（桌面端是 `data-testid`，
  /// 同一个名字 ⇒ 两端的用例说的是同一件事）。
  static const Key inlineKey = ValueKey('a2ui-inline-surface');

  /// 工具结果里那一句「给模型看的话」—— **用户也看得见**。
  ///
  /// ⚠️ 只有**非空**的字符串才算 ⇒ 空句 / 不是字符串 ⇒ **不画**
  /// ⇒ ⇒ 界面不许显示一句空话。
  static String? reportOf(ToolCallModel call) {
    final result = call.result;
    if (result is! Map) return null;
    final report = result['report'];
    if (report is String && report.trim().isNotEmpty) return report;
    return null;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = reportOf(call);
    final surfaceIds = call.a2uiSurfaceIds;
    if (report == null && surfaceIds.isEmpty) return const SizedBox.shrink();
    return Column(
      key: inlineKey,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (report != null) _ReportLine(report: report),
        if (surfaceIds.isNotEmpty)
          A2uiSurfacesBlock(surfaceIds: surfaceIds),
      ],
    );
  }
}

/// 那一句摘要。
class _ReportLine extends StatelessWidget {
  final String report;

  const _ReportLine({required this.report});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 8, left: 4),
      child: Text(
        report,
        style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
      ),
    );
  }
}

/// 那几块面 —— **按 id 画**（谁画出来的那块面，谁负责画它）。
///
/// ⚠️ **必须是同一个 service 实例** —— 消息喂进的是**那个** processor
/// ⇒ ⇒ 换一个 service ⇒ 换了一个空 processor ⇒ 画出来是空白。
///
/// ⚠️ **按钮的出口也归这一层**（2026-12-01）：官方 A2UI 的 Button 把
/// `action` 解成 `A2uiRendererAction`，service 把它广播出来 ⇒ ⇒ 这里按
/// `name` 决定去哪儿。不接 ⇒ 卡片上的按钮看得见、点了没反应（假按钮）。
class A2uiSurfacesBlock extends ConsumerStatefulWidget {
  final List<String> surfaceIds;

  const A2uiSurfacesBlock({super.key, required this.surfaceIds});

  @override
  ConsumerState<A2uiSurfacesBlock> createState() => _A2uiSurfacesBlockState();
}

class _A2uiSurfacesBlockState extends ConsumerState<A2uiSurfacesBlock> {
  StreamSubscription<A2uiRendererAction>? _actions;

  /// **已经办完、撤掉的面** ⇒ ⇒ 卡上的按钮点过之后，卡**自己走掉**
  /// ⇒ ⇒ 用户看得见「这件事办完了」（不弹提示 ⇒ ⇒ 预期内的交互不加横幅）。
  final Set<String> _dismissed = <String>{};

  @override
  void initState() {
    super.initState();
    final service = ref.read(a2uiAgentServiceProvider);
    _actions = service.actionStream.listen((action) {
      if (!mounted) return;
      if (action.name == 'openModelSettings') {
        context.push(AppRoutes.models);
        return;
      }
      // ⚠️ **确认卡的按钮**（2026-12-09）—— 端脑那张带「确认／取消」的卡
      // ⇒ ⇒ 不接这一格 ⇒ ⇒ 按钮看得见、点了没反应（**假按钮**）。
      final command = taskConfirmCommandOf(action);
      if (command != null) {
        unawaited(_confirmTask(command, action.surfaceId));
      }
    });
  }

  /// **真的去端脑确认／取消** —— 失败要出声（成功不打扰：用户自己点的）。
  Future<void> _confirmTask(TaskConfirmCommand command, String surfaceId) async {
    // ⚠️ **messenger 先取好** ⇒ ⇒ await 之后再碰 context 是危险的（lint 也红）。
    final messenger = ScaffoldMessenger.maybeOf(context);
    try {
      await ref
          .read(telencephalonClientProvider)
          .confirmTask(command.taskId, confirmed: command.confirmed);
      if (!mounted) return;
      setState(() => _dismissed.add(surfaceId));
    } catch (e) {
      if (!mounted) return;
      final what = command.confirmed ? '确认' : '取消';
      if (messenger != null) {
        ErrorReporter.notifyMessenger(
          messenger,
          tag: 'a2ui.taskConfirm',
          message: '任务$what失败 · Task $what failed: $e',
          error: e,
        );
      } else {
        ErrorReporter.report(
          tag: 'a2ui.taskConfirm',
          error: e,
          summary: '任务$what失败',
        );
      }
    }
  }

  @override
  void dispose() {
    _actions?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final service = ref.watch(a2uiAgentServiceProvider);
    // ⚠️ **办完的那张卡不再画** ⇒ ⇒ 用户看得见「这件事办完了」。
    final visible = widget.surfaceIds
        .where((id) => !_dismissed.contains(id))
        .toList(growable: false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final surfaceId in visible)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: _A2uiSurfaceView(
              service: service,
              surfaceId: surfaceId,
            ),
          ),
      ],
    );
  }
}

/// 一个 surface —— 官方 `A2uiSurface` 渲染器。
///
/// ⚠️ **找不到这个 surface ⇒ 画空白，而不是崩** ——
/// 「工具成功了、界面却是空的」是**失败长得像成功** ⇒ ⇒ 宁可什么都不画，
/// 也不能画一个「看起来正常」的空面板。
class _A2uiSurfaceView extends StatelessWidget {
  final A2uiAgentService service;
  final String surfaceId;

  const _A2uiSurfaceView({required this.service, required this.surfaceId});

  @override
  Widget build(BuildContext context) {
    final surface = service.surfaceById(surfaceId);
    if (surface == null) return const SizedBox.shrink();
    return A2uiSurface(surface: surface);
  }
}
