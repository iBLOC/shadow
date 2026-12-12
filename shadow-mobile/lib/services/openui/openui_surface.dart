/// OpenUI Lang 的**面** —— 一段程序 ⇒ 一块界面。
///
/// ## 这一层只做一件事
///
/// 把「一段 OpenUI Lang 程序文本」画成界面。
///
/// ## 谁负责什么
///
/// ⚠️ **解析不是我们做的** —— `ai_sdk_openui`（官方 lang-core 的纯 Dart 移植）
/// 负责解析、状态、查询、动作；`open_intelligent_ui_core` 的 `OpenUiView`
/// 负责把解析后的树画出来、把事件路由出去。
/// ⇒ ⇒ **我们只出两样**：组件目录（业务组件）＋ 这两个 builder。
///
/// ⚠️ **面长在对话消息里** —— 与 A2UI 那块面**同一个位置**（消息气泡下面）
/// ⇒ ⇒ 「模型点名要的那块界面，就画在它被点名的那一句话下面」。
library;

import 'package:flutter/material.dart';
// ⚠️ open_intelligent_ui_core **重新导出** ai_sdk_openui ⇒ ⇒ 这里只导一个就够
// （导两个会触发 unnecessary_import）。
import 'package:open_intelligent_ui_core/open_intelligent_ui_core.dart';

import 'openui_program.dart';
import 'openui_widgets.dart';

/// 一段 OpenUI Lang 程序 ⇒ 一块面。
///
/// ⚠️ **失败要说真话**：程序解析不出根（`root` 不存在／组件不认识／必填字段缺）
/// ⇒ ⇒ 这一块**不画任何东西**（空白），**不假装成功**。
/// ⇒ ⇒ 判定口径在 `OpenUiSurfaceBlock.build` 里：根为 null ⇒ 画一个
/// 「这段不是一段能画的程序」的提示（**可读**），而不是静默消失。
class OpenUiSurfaceBlock extends StatefulWidget {
  const OpenUiSurfaceBlock({super.key, required this.program});

  /// 那段程序文本（**原样**：不裁剪、不改写）。
  final String program;

  @override
  State<OpenUiSurfaceBlock> createState() => _OpenUiSurfaceBlockState();
}

class _OpenUiSurfaceBlockState extends State<OpenUiSurfaceBlock> {
  late final OpenUiLibrary _library;
  late final OpenUiSession _session;
  late final OpenUiBuilderLookup _builders;
  bool _hasRoot = false;

  @override
  void initState() {
    super.initState();
    _library = buildOpenUiLibrary();
    _builders = composeBuilders(<Map<String, OpenUiBuilder>>[
      openUiComponentBuilders(),
    ]);
    _session = OpenUiSession(
      intelligentUiFor(_builders, library: _library),
    );
    _feed(widget.program);
  }

  @override
  void didUpdateWidget(covariant OpenUiSurfaceBlock oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.program != widget.program) _feed(widget.program);
  }

  /// 把文本喂进解析器（**整段**喂 ⇒ ⇒ 解析器自己管流式那套）。
  void _feed(String program) {
    _session.update(program, streaming: false);
    // ⚠️ **根为 null ＝ 这段程序画不出来**（组件不认识／必填字段缺／没有 root）
    // ⇒ ⇒ 界面**如实说**画不出来，而不是假装成功。
    //
    // ⚠️⚠️ **社区移植的 session 层有一处与官方不同**（2026-12-10 实测）：
    //   官方（lang-core 1.3.0）：程序里没有 `root =` ⇒ ⇒ 解析器报 `no-root`
    //   **且根为 null** ⇒ ⇒ 桌面端**什么都不画**；
    //   社区的 session：根会**回退**到第一条值语句 ⇒ ⇒ 界面会画出一张卡。
    // ⇒ ⇒ 这里**显式兜住**：有 `no-root` ⇒ ⇒ 一律当「画不出来」。
    //   （解析器层两边是一致的 —— 父仓 `scripts/check-openui-port-parity.mjs`
    //    对拍钉着；分歧只在 session 这一层。）
    final hasNoRoot = _session.errors.any(
      (e) => e.code == OpenUiErrorCode.noRoot,
    );
    _hasRoot = _session.root != null && !hasNoRoot;
  }

  @override
  Widget build(BuildContext context) {
    if (!_hasRoot) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Text(
          '这段不是一段能画的 OpenUI 程序',
          style: TextStyle(
            fontSize: 12,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
      );
    }
    return OpenUiView(session: _session, builders: _builders);
  }
}
