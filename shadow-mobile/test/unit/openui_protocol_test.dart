import 'package:flutter_test/flutter_test.dart';
import 'package:open_intelligent_ui_core/open_intelligent_ui_core.dart';
import 'package:shadow_mobile/services/openui/openui_program.dart';
import 'package:shadow_mobile/services/openui/openui_protocol.dart';
import 'package:shadow_mobile/services/openui/openui_widgets.dart';

/// **协议层那一格** —— 「这段程序画不画得出来」由**协议层**说。
///
/// ⚠️ 这一组判据钉的是**官方语义**（没有 `root =` ⇒ ⇒ 画不出来）
/// ⇒ ⇒ 与桌面端那份（`createStreamingParser(library.toJSONSchema())`，
/// **不传 rootName**）**同一条规则**。
void main() {
  OpenUiProgramSession sessionFor() {
    final OpenUiLibrary library = buildOpenUiLibrary();
    final OpenUiBuilderLookup builders = composeBuilders(
      <Map<String, OpenUiBuilder>>[openUiComponentBuilders()],
    );
    return OpenUiProgramSession(library: library, builders: builders);
  }

  test('显式的 `root =` ⇒ ⇒ 画得出来', () {
    final OpenUiProgramSession session = sessionFor();
    session.update('root = TaskCard("Ship", null, "pending", "low")');

    expect(session.canRender, isTrue);
    expect(session.reasons, isEmpty);
  });

  test('⚠️ **社区 session 的 no-root 回退 ⇒ ⇒ 协议层不许它画出来**', () {
    final OpenUiProgramSession session = sessionFor();
    session.update('orphan = TaskCard("O", null, "pending", "low")');

    // ⚠️ **负控**：社区那份**真的回退出了根**（⇒ ⇒ 那个分歧是真的，
    // ⇒ ⇒ 不是「社区其实也画不出来」的自说自话）。
    expect(session.session.root, isNotNull);
    // ⇒ ⇒ 但协议层按**官方语义**否掉它（没有显式 `root =`）。
    expect(session.canRender, isFalse);
  });

  test('⚠️ 组件不认识 ⇒ ⇒ 画不出来', () {
    final OpenUiProgramSession session = sessionFor();
    session.update('root = NotAComponent("x")');

    expect(session.canRender, isFalse);
  });

  test('⚠️ 必填字段缺 ⇒ ⇒ 画不出来', () {
    final OpenUiProgramSession session = sessionFor();
    session.update('root = TaskCard(null, "只有描述")');

    expect(session.canRender, isFalse);
  });

  test('⚠️ 根不是一个组件（`root = 42`）⇒ ⇒ 画不出来', () {
    final OpenUiProgramSession session = sessionFor();
    session.update('root = 42');

    expect(session.canRender, isFalse);
  });

  test('流式途中的半截程序 ⇒ ⇒ 结构先出来（官方口径）', () {
    final OpenUiProgramSession session = sessionFor();
    session.update('root = TaskCard("Half');

    expect(session.canRender, isTrue);
  });
}